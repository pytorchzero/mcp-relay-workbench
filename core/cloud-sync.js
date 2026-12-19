/**
 * MCP Relay — Automatic Cloud Sync Engine (Zero external dependencies)
 * Supports two cloud persistence backends:
 *   1. GitHub Private Gist (with optional browser-native Web Crypto AES-256-GCM E2E encryption)
 *   2. Self-hosted Master mcp-relay-agent (GET/PUT /api/workbench/state)
 *
 * Automatically debounces local server/MCP/settings changes and saves to the cloud,
 * and auto-pulls latest cloud state on boot when enabled.
 */
(function (global) {
  'use strict';

  var CFG_STORAGE_KEY = 'mcp_relay_cloud_sync_cfg_v1';
  var DEFAULT_GIST_FILENAME = 'mcp-relay-workbench-cloud-state.json';
  var GIST_DESCRIPTION = 'MCP Relay Workbench — Cloud Synced Configuration (Private)';
  var DEBOUNCE_MS = 1500;
  var PBKDF2_ITERATIONS = 100000;

  global.MCPRelay = global.MCPRelay || {};

  var DEFAULT_CONFIG = {
    enabled: false,
    provider: 'gist', // 'gist' | 'agent'
    autoPush: true,
    autoPullOnBoot: true,
    gistToken: '',
    gistId: '',
    gistFilename: DEFAULT_GIST_FILENAME,
    passphrase: '',
    agentUrl: '',
    agentToken: '',
    lastSyncedAt: null,
    lastRevision: 0,
    lastDirection: null
  };

  var cfg = loadConfig();
  var runtimeStatus = {
    state: cfg.enabled ? 'idle' : 'disabled', // 'disabled' | 'idle' | 'syncing' | 'synced' | 'error'
    message: cfg.enabled ? '等待同步' : '未开启云同步',
    error: null,
    lastSyncedAt: cfg.lastSyncedAt || null,
    lastRevision: cfg.lastRevision || 0,
    lastDirection: cfg.lastDirection || null,
    dirty: false
  };

  var listeners = [];
  var debounceTimer = null;
  var suppressNextStoreEvent = false;
  var lastPushedFingerprint = '';
  var inFlightPromise = null;
  var pendingRepush = false;
  var clientId = 'wb-' + Math.random().toString(16).slice(2, 10);
  var attached = false;

  function loadConfig() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(CFG_STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return Object.assign({}, DEFAULT_CONFIG, parsed);
        }
      }
    } catch (_) {}
    return Object.assign({}, DEFAULT_CONFIG);
  }

  function saveConfig() {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(CFG_STORAGE_KEY, JSON.stringify(cfg));
      }
    } catch (_) {}
  }

  function emitStatus(patch) {
    if (patch && typeof patch === 'object') {
      Object.assign(runtimeStatus, patch);
    }
    var snap = getStatusSnapshot();
    var list = listeners.slice();
    for (var i = 0; i < list.length; i++) {
      try {
        list[i](snap, getConfigSnapshot());
      } catch (_) {}
    }
  }

  function getConfigSnapshot() {
    return Object.assign({}, cfg);
  }

  function getStatusSnapshot() {
    return Object.assign({}, runtimeStatus);
  }

  function getStore() {
    return global.MCPRelay && global.MCPRelay.store;
  }

  function extractSyncPayload(state) {
    if (!state || typeof state !== 'object') {
      return {
        activeServerId: null, servers: [], mcps: [], skills: [],
        agentRules: [], agentProfiles: [], vaultSecrets: [],
        cronJobs: [], alertWebhooks: [], catalogCustom: [],
        settings: {}
      };
    }
    return {
      activeServerId: state.activeServerId || null,
      servers: Array.isArray(state.servers) ? state.servers : [],
      mcps: Array.isArray(state.mcps) ? state.mcps : [],
      skills: Array.isArray(state.skills) ? state.skills : [],
      agentRules: Array.isArray(state.agentRules) ? state.agentRules : [],
      agentProfiles: Array.isArray(state.agentProfiles) ? state.agentProfiles : [],
      vaultSecrets: Array.isArray(state.vaultSecrets) ? state.vaultSecrets : [],
      cronJobs: Array.isArray(state.cronJobs) ? state.cronJobs : [],
      alertWebhooks: Array.isArray(state.alertWebhooks) ? state.alertWebhooks : [],
      catalogCustom: Array.isArray(state.catalogCustom) ? state.catalogCustom : [],
      settings: state.settings && typeof state.settings === 'object' ? state.settings : {}
    };
  }

  function computeFingerprint(state) {
    try {
      return JSON.stringify(extractSyncPayload(state));
    } catch (_) {
      return '';
    }
  }

  function normalizeBaseUrl(url) {
    return String(url || '').trim().replace(/\/+$/, '');
  }

  /* ---- Web Crypto AES-256-GCM E2E Encryption ---- */

  function bytesToBase64(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return global.btoa(bin);
  }

  function base64ToBytes(b64) {
    var bin = global.atob(String(b64 || ''));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  function hasSubtleCrypto() {
    return Boolean(global.crypto && global.crypto.subtle && typeof global.TextEncoder === 'function');
  }

  async function deriveAesKey(passphrase, saltBytes, iterations) {
    var enc = new global.TextEncoder();
    var keyMat = await global.crypto.subtle.importKey(
      'raw',
      enc.encode(passphrase),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return global.crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes,
        iterations: iterations || PBKDF2_ITERATIONS,
        hash: 'SHA-256'
      },
      keyMat,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function packEnvelope(payloadObj, passphrase) {
    var now = new Date().toISOString();
    var meta = {
      serversCount: (payloadObj.servers || []).length,
      mcpsCount: (payloadObj.mcps || []).length
    };
    var cleanPass = String(passphrase || '').trim();
    if (!cleanPass) {
      return {
        format: 'mcp-relay-cloud-v1',
        encrypted: false,
        updatedAt: now,
        meta: meta,
        state: payloadObj
      };
    }

    if (!hasSubtleCrypto()) {
      throw new Error('当前浏览器环境不支持 Web Crypto（需 HTTPS 或 localhost），请留空口令或改用 HTTPS 页面');
    }

    var salt = new Uint8Array(16);
    var iv = new Uint8Array(12);
    global.crypto.getRandomValues(salt);
    global.crypto.getRandomValues(iv);
    var key = await deriveAesKey(cleanPass, salt, PBKDF2_ITERATIONS);
    var plainBytes = new global.TextEncoder().encode(JSON.stringify(payloadObj));
    var cipherBuf = await global.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, plainBytes);

    return {
      format: 'mcp-relay-cloud-v1',
      encrypted: true,
      alg: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations: PBKDF2_ITERATIONS,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
      updatedAt: now,
      meta: meta
    };
  }

  async function unpackEnvelope(envelope, passphrase) {
    if (!envelope || typeof envelope !== 'object') {
      throw new Error('云端配置格式无效');
    }
    if (!envelope.encrypted) {
      var st = envelope.state || envelope;
      return { state: st, updatedAt: envelope.updatedAt || null };
    }

    var cleanPass = String(passphrase || '').trim();
    if (!cleanPass) {
      throw new Error('云端配置已端到端加密，请输入正确的解密口令');
    }
    if (!hasSubtleCrypto()) {
      throw new Error('当前浏览器环境不支持 Web Crypto 解密（需 HTTPS 或 localhost）');
    }

    try {
      var salt = base64ToBytes(envelope.salt);
      var iv = base64ToBytes(envelope.iv);
      var cipherBytes = base64ToBytes(envelope.ciphertext);
      var key = await deriveAesKey(cleanPass, salt, envelope.iterations || PBKDF2_ITERATIONS);
      var plainBuf = await global.crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, cipherBytes);
      var plainText = new global.TextDecoder().decode(plainBuf);
      return {
        state: JSON.parse(plainText),
        updatedAt: envelope.updatedAt || null
      };
    } catch (_) {
      throw new Error('解密失败：请检查端到端加密口令是否正确');
    }
  }

  /* ---- Provider 1: GitHub Private Gist ---- */

  function gistHeaders(token) {
    return {
      Authorization: 'Bearer ' + String(token || '').trim(),
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json'
    };
  }

  async function gistFindExistingId(token, filename) {
    var res = await global.fetch('https://api.github.com/gists?per_page=50', {
      method: 'GET',
      headers: gistHeaders(token)
    });
    if (!res.ok) {
      if (res.status === 401) throw new Error('GitHub Token 无效或已过期 (401)');
      if (res.status === 403) throw new Error('GitHub Token 缺少 gist 权限或触发限流 (403)');
      throw new Error('查询 GitHub Gist 列表失败 (HTTP ' + res.status + ')');
    }
    var list = await res.json();
    if (!Array.isArray(list)) return '';
    for (var i = 0; i < list.length; i++) {
      var g = list[i];
      if (g && g.files && Object.prototype.hasOwnProperty.call(g.files, filename)) {
        return g.id || '';
      }
    }
    return '';
  }

  async function gistTest(c) {
    var token = String(c.gistToken || '').trim();
    if (!token) throw new Error('请先填写含 gist 权限的 GitHub Token');
    var filename = String(c.gistFilename || DEFAULT_GIST_FILENAME).trim() || DEFAULT_GIST_FILENAME;

    var userRes = await global.fetch('https://api.github.com/user', {
      method: 'GET',
      headers: gistHeaders(token)
    });
    if (!userRes.ok) {
      if (userRes.status === 401) throw new Error('GitHub Token 鉴权失败 (401)');
      throw new Error('无法连接 GitHub API (HTTP ' + userRes.status + ')');
    }
    var user = await userRes.json();
    var targetId = String(c.gistId || '').trim();
    if (!targetId) {
      targetId = await gistFindExistingId(token, filename);
      if (targetId) {
        cfg.gistId = targetId;
        saveConfig();
      }
    }
    return {
      ok: true,
      detail: 'GitHub 账号 @' + (user.login || 'unknown') + (targetId ? (' · 已关联私有 Gist ' + targetId.slice(0, 8)) : ' · 首次保存将自动创建私有 Gist'),
      gistId: targetId
    };
  }

  async function gistPush(c, envelope) {
    var token = String(c.gistToken || '').trim();
    if (!token) throw new Error('请先填写 GitHub Token');
    var filename = String(c.gistFilename || DEFAULT_GIST_FILENAME).trim() || DEFAULT_GIST_FILENAME;
    var targetId = String(c.gistId || '').trim();
    if (!targetId) {
      targetId = await gistFindExistingId(token, filename);
    }

    var filesPayload = {};
    filesPayload[filename] = { content: JSON.stringify(envelope, null, 2) };

    var url = targetId
      ? 'https://api.github.com/gists/' + encodeURIComponent(targetId)
      : 'https://api.github.com/gists';
    var method = targetId ? 'PATCH' : 'POST';
    var body = targetId
      ? { description: GIST_DESCRIPTION, files: filesPayload }
      : { description: GIST_DESCRIPTION, public: false, files: filesPayload };

    var res = await global.fetch(url, {
      method: method,
      headers: gistHeaders(token),
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      if (res.status === 404 && targetId) {
        // Stale Gist ID — recreate cleanly
        cfg.gistId = '';
        saveConfig();
        return gistPush(Object.assign({}, c, { gistId: '' }), envelope);
      }
      if (res.status === 401) throw new Error('GitHub Token 无效 (401)');
      if (res.status === 403) throw new Error('GitHub Token 缺少 gist 写入权限 (403)');
      throw new Error('保存至 GitHub Gist 失败 (HTTP ' + res.status + ')');
    }
    var saved = await res.json();
    if (saved && saved.id) {
      cfg.gistId = saved.id;
      saveConfig();
    }
    return {
      ok: true,
      revision: (cfg.lastRevision || 0) + 1,
      updatedAt: (saved && saved.updated_at) || envelope.updatedAt || new Date().toISOString(),
      gistId: saved && saved.id
    };
  }

  async function gistPull(c) {
    var token = String(c.gistToken || '').trim();
    if (!token) throw new Error('请先填写 GitHub Token');
    var filename = String(c.gistFilename || DEFAULT_GIST_FILENAME).trim() || DEFAULT_GIST_FILENAME;
    var targetId = String(c.gistId || '').trim();
    if (!targetId) {
      targetId = await gistFindExistingId(token, filename);
      if (targetId) {
        cfg.gistId = targetId;
        saveConfig();
      }
    }
    if (!targetId) {
      return { exists: false, envelope: null, updatedAt: null, revision: 0 };
    }

    var res = await global.fetch('https://api.github.com/gists/' + encodeURIComponent(targetId), {
      method: 'GET',
      headers: gistHeaders(token)
    });
    if (res.status === 404) {
      return { exists: false, envelope: null, updatedAt: null, revision: 0 };
    }
    if (!res.ok) {
      throw new Error('读取 GitHub Gist 失败 (HTTP ' + res.status + ')');
    }
    var data = await res.json();
    var fileObj = data && data.files && data.files[filename];
    if (!fileObj) {
      return { exists: false, envelope: null, updatedAt: null, revision: 0 };
    }

    var content = fileObj.content;
    if (fileObj.truncated && fileObj.raw_url) {
      var rawRes = await global.fetch(fileObj.raw_url);
      content = await rawRes.text();
    }
    var envelope = JSON.parse(content);
    return {
      exists: true,
      envelope: envelope,
      updatedAt: (data && data.updated_at) || envelope.updatedAt || null,
      revision: (cfg.lastRevision || 0) + 1
    };
  }

  /* ---- Provider 2: Self-Hosted Master mcp-relay-agent ---- */

  function agentHeaders(token) {
    return {
      Authorization: 'Bearer ' + String(token || '').trim(),
      'Content-Type': 'application/json'
    };
  }

  async function agentTest(c) {
    var base = normalizeBaseUrl(c.agentUrl);
    var token = String(c.agentToken || '').trim();
    if (!base) throw new Error('请先填写主控 Agent 地址（如 https://mcp.example.com）');
    if (!token) throw new Error('请先填写主控 Agent Bearer Token');

    var healthRes = await global.fetch(base + '/api/health', {
      method: 'GET',
      headers: agentHeaders(token)
    });
    if (healthRes.status === 401) throw new Error('主控 Agent Token 鉴权失败 (401)');
    if (!healthRes.ok) throw new Error('连接主控 Agent 失败 (HTTP ' + healthRes.status + ')');
    var health = await healthRes.json();

    var stateRes = await global.fetch(base + '/api/workbench/state', {
      method: 'GET',
      headers: agentHeaders(token)
    });
    if (stateRes.status === 404) {
      throw new Error('该 Agent 版本过旧，请升级至支持 /api/workbench/state 的最新版本');
    }
    if (!stateRes.ok) throw new Error('检查云端状态接口失败 (HTTP ' + stateRes.status + ')');
    var stateMeta = await stateRes.json();

    return {
      ok: true,
      detail: '节点 ' + (health.hostname || base) + ' (v' + (health.agentVersion || '?') + ') · ' +
        (stateMeta.exists ? ('已存云端版本 r' + stateMeta.revision) : '尚无云端存档，首次保存将自动创建'),
      revision: stateMeta.revision || 0
    };
  }

  async function agentPush(c, envelope) {
    var base = normalizeBaseUrl(c.agentUrl);
    var token = String(c.agentToken || '').trim();
    if (!base || !token) throw new Error('请先完整填写主控 Agent 地址与 Bearer Token');

    var res = await global.fetch(base + '/api/workbench/state', {
      method: 'PUT',
      headers: agentHeaders(token),
      body: JSON.stringify({
        state: envelope,
        updatedAt: envelope.updatedAt || new Date().toISOString(),
        clientId: clientId
      })
    });
    if (res.status === 401) throw new Error('主控 Agent Token 鉴权失败 (401)');
    if (!res.ok) {
      var errTxt = '';
      try {
        var j = await res.json();
        errTxt = j && j.error ? ': ' + j.error : '';
      } catch (_) {}
      throw new Error('保存至主控服务器失败 (HTTP ' + res.status + ')' + errTxt);
    }
    var data = await res.json();
    return {
      ok: true,
      revision: Number(data.revision) || (cfg.lastRevision || 0) + 1,
      updatedAt: data.updatedAt || new Date().toISOString()
    };
  }

  async function agentPull(c) {
    var base = normalizeBaseUrl(c.agentUrl);
    var token = String(c.agentToken || '').trim();
    if (!base || !token) throw new Error('请先完整填写主控 Agent 地址与 Bearer Token');

    var res = await global.fetch(base + '/api/workbench/state', {
      method: 'GET',
      headers: agentHeaders(token)
    });
    if (res.status === 401) throw new Error('主控 Agent Token 鉴权失败 (401)');
    if (!res.ok) throw new Error('从主控服务器读取配置失败 (HTTP ' + res.status + ')');
    var data = await res.json();
    if (!data || !data.exists || !data.state) {
      return { exists: false, envelope: null, updatedAt: null, revision: 0 };
    }
    return {
      exists: true,
      envelope: data.state,
      updatedAt: data.updatedAt || null,
      revision: Number(data.revision) || 1
    };
  }

  /* ---- Unified Public Operations ---- */

  function isConfigured(c) {
    var target = c || cfg;
    if (target.provider === 'agent') {
      return Boolean(normalizeBaseUrl(target.agentUrl) && String(target.agentToken || '').trim());
    }
    return Boolean(String(target.gistToken || '').trim());
  }

  async function testConnection(overrideCfg) {
    var target = Object.assign({}, cfg, overrideCfg || {});
    emitStatus({ state: 'syncing', message: '测试云端连接…', error: null });
    try {
      var res = target.provider === 'agent'
        ? await agentTest(target)
        : await gistTest(target);
      emitStatus({
        state: cfg.enabled ? 'synced' : 'idle',
        message: cfg.enabled ? '云端连接正常' : '连接测试通过（未启用自动同步）',
        error: null
      });
      return res;
    } catch (err) {
      var msg = err && err.message ? err.message : '云端连接测试失败';
      emitStatus({ state: 'error', message: msg, error: msg });
      throw err;
    }
  }

  async function pushNow(opts) {
    var options = opts || {};
    var st = getStore();
    if (!st) throw new Error('Store 尚未初始化');

    if (!isConfigured(cfg)) {
      var errMsg = cfg.provider === 'agent'
        ? '请先配置主控 Agent 地址与 Token'
        : '请先配置 GitHub Token (含 gist 权限)';
      emitStatus({ state: 'error', message: errMsg, error: errMsg });
      throw new Error(errMsg);
    }

    if (inFlightPromise) {
      pendingRepush = true;
      return inFlightPromise;
    }

    var stateSnap = st.getState();
    var payload = extractSyncPayload(stateSnap);
    var fp = JSON.stringify(payload);

    emitStatus({ state: 'syncing', message: '正在保存到云端…', error: null, dirty: false });

    inFlightPromise = (async function () {
      try {
        var envelope = await packEnvelope(payload, cfg.passphrase);
        var res = cfg.provider === 'agent'
          ? await agentPush(cfg, envelope)
          : await gistPush(cfg, envelope);

        lastPushedFingerprint = fp;
        cfg.lastSyncedAt = res.updatedAt || new Date().toISOString();
        cfg.lastRevision = res.revision || (cfg.lastRevision || 0) + 1;
        cfg.lastDirection = 'push';
        saveConfig();

        emitStatus({
          state: 'synced',
          message: '云端已同步',
          error: null,
          dirty: false,
          lastSyncedAt: cfg.lastSyncedAt,
          lastRevision: cfg.lastRevision,
          lastDirection: 'push'
        });

        if (!options.silent && typeof st.appendConsoleLog === 'function') {
          st.appendConsoleLog({
            level: 'INFO',
            server: 'cloud-sync',
            source: cfg.provider,
            category: 'logs',
            message: '已自动保存工作台配置至云端（' + (payload.servers.length) + ' 台服务器，' + (payload.mcps.length) + ' 个 MCP' + (cfg.passphrase ? '，AES-256 加密' : '') + '）'
          });
        }
        return res;
      } catch (err) {
        var msg = err && err.message ? err.message : '云端保存失败';
        emitStatus({ state: 'error', message: msg, error: msg, dirty: true });
        throw err;
      } finally {
        inFlightPromise = null;
        if (pendingRepush && cfg.enabled && cfg.autoPush) {
          pendingRepush = false;
          scheduleAutoPush();
        }
      }
    })();

    return inFlightPromise;
  }

  async function pullNow(opts) {
    var options = opts || {};
    var st = getStore();
    if (!st) throw new Error('Store 尚未初始化');

    if (!isConfigured(cfg)) {
      var errMsg = cfg.provider === 'agent'
        ? '请先配置主控 Agent 地址与 Token'
        : '请先配置 GitHub Token (含 gist 权限)';
      emitStatus({ state: 'error', message: errMsg, error: errMsg });
      throw new Error(errMsg);
    }

    emitStatus({ state: 'syncing', message: '正在从云端拉取…', error: null });
    try {
      var pulled = cfg.provider === 'agent'
        ? await agentPull(cfg)
        : await gistPull(cfg);

      if (!pulled.exists || !pulled.envelope) {
        emitStatus({
          state: cfg.enabled ? 'idle' : 'disabled',
          message: '云端暂无存档',
          error: null
        });
        return { ok: true, exists: false };
      }

      var unpacked = await unpackEnvelope(pulled.envelope, cfg.passphrase);
      var remoteState = unpacked.state;
      if (!remoteState || typeof remoteState !== 'object') {
        throw new Error('云端配置内容为空');
      }

      suppressNextStoreEvent = true;
      try {
        st.importConfig(JSON.stringify(remoteState));
      } finally {
        suppressNextStoreEvent = false;
      }

      lastPushedFingerprint = computeFingerprint(st.getState());
      cfg.lastSyncedAt = pulled.updatedAt || unpacked.updatedAt || new Date().toISOString();
      cfg.lastRevision = pulled.revision || cfg.lastRevision || 1;
      cfg.lastDirection = 'pull';
      saveConfig();

      emitStatus({
        state: 'synced',
        message: '已从云端同步',
        error: null,
        dirty: false,
        lastSyncedAt: cfg.lastSyncedAt,
        lastRevision: cfg.lastRevision,
        lastDirection: 'pull'
      });

      var importedSnap = st.getState();
      if (!options.silent && typeof st.appendConsoleLog === 'function') {
        st.appendConsoleLog({
          level: 'SUCCESS',
          server: 'cloud-sync',
          source: cfg.provider,
          category: 'logs',
          message: '已从云端拉取配置：' + importedSnap.servers.length + ' 台服务器，' + importedSnap.mcps.length + ' 个 MCP'
        });
      }

      return {
        ok: true,
        exists: true,
        serversCount: importedSnap.servers.length,
        mcpsCount: importedSnap.mcps.length,
        updatedAt: cfg.lastSyncedAt
      };
    } catch (err) {
      var msg = err && err.message ? err.message : '云端拉取失败';
      emitStatus({ state: 'error', message: msg, error: msg });
      throw err;
    }
  }

  function scheduleAutoPush() {
    if (!cfg.enabled || !cfg.autoPush || !isConfigured(cfg)) return;
    clearTimeout(debounceTimer);
    emitStatus({ dirty: true });
    debounceTimer = setTimeout(function () {
      pushNow({ silent: true }).catch(function () {
        // Error state already surfaced via runtimeStatus & listeners
      });
    }, DEBOUNCE_MS);
  }

  function attachToStore() {
    if (attached) return;
    var st = getStore();
    if (!st || typeof st.subscribe !== 'function') return;
    attached = true;

    lastPushedFingerprint = computeFingerprint(st.getState());

    st.subscribe(function (nextState) {
      if (suppressNextStoreEvent) return;
      var skipReason = global.__mcpRelaySkipNextCloudAutoPush;
      if (skipReason) {
        clearTimeout(debounceTimer);
        if (cfg.enabled && isConfigured(cfg)) {
          emitStatus({
            state: 'idle',
            dirty: true,
            message: skipReason === 'demo'
              ? '演示沙箱不会自动覆盖云端'
              : '已保护云端备份（未自动覆盖空数据）'
          });
        }
        return;
      }
      // Never auto-overwrite real cloud backup while browsing Mock demo mode
      if (nextState && nextState.settings && nextState.settings.connectionMode === 'mock') {
        clearTimeout(debounceTimer);
        return;
      }
      var fp = computeFingerprint(nextState);
      if (fp === lastPushedFingerprint) return;
      if (cfg.enabled && cfg.autoPush && isConfigured(cfg)) {
        scheduleAutoPush();
      }
    });

    // Auto-pull latest cloud state on boot if enabled
    if (cfg.enabled && cfg.autoPullOnBoot && isConfigured(cfg)) {
      setTimeout(function () {
        pullNow({ silent: true }).then(function (res) {
          if (res && res.exists && global.MCPRelay.ui && typeof global.MCPRelay.ui.toast === 'function') {
            global.MCPRelay.ui.toast(
              '已从云端自动恢复配置（' + res.serversCount + ' 台服务器 · ' + res.mcpsCount + ' 个 MCP）',
              'info',
              2800
            );
          }
        }).catch(function () {
          // Status indicator shows sync error cleanly without blocking startup
        });
      }, 200);
    }
  }

  var cloudSync = {
    getConfig: getConfigSnapshot,
    getStatus: getStatusSnapshot,
    isConfigured: function () { return isConfigured(cfg); },
    updateConfig: function (patch) {
      if (patch && typeof patch === 'object') {
        Object.assign(cfg, patch);
        saveConfig();
      }
      if (!cfg.enabled) {
        clearTimeout(debounceTimer);
        emitStatus({ state: 'disabled', message: '未开启云同步', error: null, dirty: false });
      } else if (!isConfigured(cfg)) {
        emitStatus({ state: 'idle', message: '待填写云端凭据', error: null });
      } else if (runtimeStatus.state === 'disabled') {
        emitStatus({ state: 'idle', message: '已开启自动云同步', error: null });
      } else {
        emitStatus({});
      }
      return getConfigSnapshot();
    },
    subscribe: function (listener) {
      if (typeof listener !== 'function') return function () {};
      listeners.push(listener);
      return function () {
        var idx = listeners.indexOf(listener);
        if (idx >= 0) listeners.splice(idx, 1);
      };
    },
    testConnection: testConnection,
    pushNow: pushNow,
    pullNow: pullNow,
    attach: attachToStore,
    _crypto: { packEnvelope: packEnvelope, unpackEnvelope: unpackEnvelope }
  };

  global.MCPRelay.cloudSync = cloudSync;
})(window);
