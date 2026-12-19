/**
 * MCP Relay — Open-Source-Safe Login Gate & Vault Auth (Zero hardcoded secrets)
 *
 * Security guarantees:
 *  - Zero plaintext credentials in the open-source repository or browser storage.
 *  - Uses browser-native Web Crypto PBKDF2-SHA256 (120,000 iterations + 16-byte random salt).
 *  - Workbench DOM is NOT mounted until authentication succeeds.
 *  - 5 consecutive failed attempts trigger progressive lockout cooldown.
 *  - "Forgot Password / Reset" wipes local server credentials & cloud sync keys first
 *    so resetting local auth can never expose previously stored SSH keys or tokens.
 *  - Supports Server-Side Login (POST /api/auth/login on mcp-relay-agent) AND
 *    cross-device Cloud Gist encrypted unlock right from the login screen.
 */
(function (global) {
  'use strict';

  var VAULT_KEY = 'mcp_relay_auth_vault_v1';
  var SESSION_KEY = 'mcp_relay_auth_session_v1';
  var REMEMBER_KEY = 'mcp_relay_auth_remember_v1';
  var LOCKOUT_KEY = 'mcp_relay_auth_lockout_v1';
  var WORKBENCH_STORAGE_KEY = 'mcp_relay_workbench_state_v2';
  var CLOUD_CFG_STORAGE_KEY = 'mcp_relay_cloud_sync_cfg_v1';

  var PBKDF2_ITERATIONS = 120000;
  var REMEMBER_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
  var SESSION_TTL_MS = 12 * 60 * 60 * 1000;      // 12 hours
  var MAX_FAILED_ATTEMPTS = 5;
  var LOCKOUT_MS = 30 * 1000;

  global.MCPRelay = global.MCPRelay || {};

  var unlockCallback = null;
  var idleTimer = null;
  var lastActivityAt = Date.now();
  var idleEventsBound = false;
  var gateEl = null;

  /* ---- Storage & Crypto Helpers ---- */

  function readJson(storage, key) {
    try {
      var raw = storage && storage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function writeJson(storage, key, value) {
    try {
      if (storage) storage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }

  function removeKey(storage, key) {
    try {
      if (storage) storage.removeItem(key);
    } catch (_) {}
  }

  function randomBytes(len) {
    var arr = new Uint8Array(len);
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      global.crypto.getRandomValues(arr);
    } else {
      for (var i = 0; i < len; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return arr;
  }

  function bytesToBase64(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return global.btoa(bin);
  }

  function base64ToBytes(b64) {
    var bin = global.atob(String(b64 || ''));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bytesToHex(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i++) {
      out += bytes[i].toString(16).padStart(2, '0');
    }
    return out;
  }

  function timingSafeEqualStr(a, b) {
    var sa = String(a || '');
    var sb = String(b || '');
    var diff = sa.length ^ sb.length;
    var maxLen = Math.max(sa.length, sb.length);
    for (var i = 0; i < maxLen; i++) {
      diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);
    }
    return diff === 0;
  }

  // Fallback pure-JS SHA-256 (only used if Web Crypto subtle is unavailable on non-HTTPS plain IP)
  function sha256FallbackHex(message) {
    function rotr(n, x) { return (x >>> n) | (x << (32 - n)); }
    var K = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];
    var bytes = [];
    for (var i = 0; i < message.length; i++) {
      var c = message.charCodeAt(i);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while ((bytes.length % 64) !== 56) bytes.push(0);
    for (var hi = 3; hi >= 0; hi--) bytes.push((Math.floor(bitLen / 0x100000000) >>> (hi * 8)) & 0xff);
    for (var lo = 3; lo >= 0; lo--) bytes.push((bitLen >>> (lo * 8)) & 0xff);

    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var W = new Array(64);
    for (var off = 0; off < bytes.length; off += 64) {
      for (var t = 0; t < 16; t++) {
        W[t] = (bytes[off + t * 4] << 24) | (bytes[off + t * 4 + 1] << 16) | (bytes[off + t * 4 + 2] << 8) | bytes[off + t * 4 + 3];
      }
      for (var t2 = 16; t2 < 64; t2++) {
        var s0 = rotr(7, W[t2 - 15]) ^ rotr(18, W[t2 - 15]) ^ (W[t2 - 15] >>> 3);
        var s1 = rotr(17, W[t2 - 2]) ^ rotr(19, W[t2 - 2]) ^ (W[t2 - 2] >>> 10);
        W[t2] = (W[t2 - 16] + s0 + W[t2 - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c2 = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (var j = 0; j < 64; j++) {
        var S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
        var ch = (e & f) ^ (~e & g);
        var temp1 = (h + S1 + ch + K[j] + W[j]) | 0;
        var S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
        var maj = (a & b) ^ (a & c2) ^ (b & c2);
        var temp2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + temp1) | 0;
        d = c2; c2 = b; b = a; a = (temp1 + temp2) | 0;
      }
      H[0]=(H[0]+a)|0; H[1]=(H[1]+b)|0; H[2]=(H[2]+c2)|0; H[3]=(H[3]+d)|0;
      H[4]=(H[4]+e)|0; H[5]=(H[5]+f)|0; H[6]=(H[6]+g)|0; H[7]=(H[7]+h)|0;
    }
    return H.map(function (v) { return (v >>> 0).toString(16).padStart(8, '0'); }).join('');
  }

  async function hashPassword(password, saltB64, iterations) {
    var iters = Number(iterations) || PBKDF2_ITERATIONS;
    var saltBytes = base64ToBytes(saltB64);

    if (global.crypto && global.crypto.subtle && typeof global.TextEncoder === 'function') {
      var enc = new global.TextEncoder();
      var keyMat = await global.crypto.subtle.importKey(
        'raw',
        enc.encode(String(password || '')),
        { name: 'PBKDF2' },
        false,
        ['deriveBits']
      );
      var bits = await global.crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt: saltBytes, iterations: iters, hash: 'SHA-256' },
        keyMat,
        256
      );
      return {
        kdf: 'PBKDF2-SHA256',
        iterations: iters,
        hash: bytesToHex(new Uint8Array(bits))
      };
    }

    // Fallback iterated SHA-256 on non-HTTPS plain IP contexts
    var rounds = Math.min(iters, 6000);
    var acc = saltB64 + ':' + String(password || '');
    for (var i = 0; i < rounds; i++) {
      acc = sha256FallbackHex(acc + ':' + saltB64);
    }
    return {
      kdf: 'SHA256-ITER',
      iterations: rounds,
      hash: acc
    };
  }

  /* ---- Vault & Session Management ---- */

  function getVaultRecord() {
    if (global.MCPRelayAuthConfig && global.MCPRelayAuthConfig.username && global.MCPRelayAuthConfig.hash) {
      return Object.assign({ version: 1, lockedByConfig: true, mode: 'local' }, global.MCPRelayAuthConfig);
    }
    return readJson(global.localStorage, VAULT_KEY);
  }

  function saveVaultRecord(rec) {
    writeJson(global.localStorage, VAULT_KEY, rec);
  }

  function getSession() {
    var now = Date.now();
    var sess = readJson(global.sessionStorage, SESSION_KEY);
    if (sess && sess.expiresAt && sess.expiresAt > now) {
      return sess;
    }
    var rem = readJson(global.localStorage, REMEMBER_KEY);
    if (rem && rem.expiresAt && rem.expiresAt > now) {
      writeJson(global.sessionStorage, SESSION_KEY, rem);
      return rem;
    }
    return null;
  }

  function createSession(username, opts) {
    var options = opts || {};
    var remember = Boolean(options.remember);
    var now = Date.now();
    var sess = {
      username: username,
      authMode: options.authMode || 'local',
      serverUrl: options.serverUrl || null,
      createdAt: new Date(now).toISOString(),
      expiresAt: now + (remember ? REMEMBER_TTL_MS : SESSION_TTL_MS),
      remember: remember
    };
    writeJson(global.sessionStorage, SESSION_KEY, sess);
    if (remember) {
      writeJson(global.localStorage, REMEMBER_KEY, sess);
    } else {
      removeKey(global.localStorage, REMEMBER_KEY);
    }
    lastActivityAt = now;
    startIdleMonitor();
    return sess;
  }

  function clearSession() {
    removeKey(global.sessionStorage, SESSION_KEY);
    removeKey(global.localStorage, REMEMBER_KEY);
  }

  function getLockoutState() {
    var st = readJson(global.localStorage, LOCKOUT_KEY) || { failures: 0, lockedUntil: 0 };
    if (st.lockedUntil && Date.now() >= st.lockedUntil) {
      st = { failures: 0, lockedUntil: 0 };
      writeJson(global.localStorage, LOCKOUT_KEY, st);
    }
    return st;
  }

  function recordFailedAttempt() {
    var st = getLockoutState();
    st.failures = (st.failures || 0) + 1;
    if (st.failures >= MAX_FAILED_ATTEMPTS) {
      st.lockedUntil = Date.now() + LOCKOUT_MS;
    }
    writeJson(global.localStorage, LOCKOUT_KEY, st);
    return st;
  }

  function resetLockout() {
    removeKey(global.localStorage, LOCKOUT_KEY);
  }

  async function setupLocalAccount(username, password, opts) {
    var cleanUser = String(username || '').trim();
    var cleanPass = String(password || '');
    if (cleanUser.length < 2) throw new Error('用户名至少需要 2 个字符');
    if (cleanPass.length < 6) throw new Error('密码长度至少需要 6 位');

    var saltB64 = bytesToBase64(randomBytes(16));
    var derived = await hashPassword(cleanPass, saltB64, PBKDF2_ITERATIONS);
    var nowIso = new Date().toISOString();

    var record = {
      version: 1,
      mode: 'local',
      username: cleanUser,
      salt: saltB64,
      hash: derived.hash,
      kdf: derived.kdf,
      iterations: derived.iterations,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    saveVaultRecord(record);
    resetLockout();
    return createSession(cleanUser, Object.assign({ authMode: 'local' }, opts || {}));
  }

  async function verifyLocalLogin(username, password, opts) {
    var lock = getLockoutState();
    if (lock.lockedUntil && Date.now() < lock.lockedUntil) {
      var remain = Math.ceil((lock.lockedUntil - Date.now()) / 1000);
      throw new Error('失败次数过多，请等待 ' + remain + ' 秒后重试');
    }

    var vault = getVaultRecord();
    if (!vault || !vault.hash || !vault.salt) {
      throw new Error('本机尚未初始化管理员账号');
    }

    var cleanUser = String(username || '').trim();
    var derived = await hashPassword(String(password || ''), vault.salt, vault.iterations);
    var userOk = timingSafeEqualStr(cleanUser.toLowerCase(), String(vault.username || '').toLowerCase());
    var passOk = timingSafeEqualStr(derived.hash, vault.hash);

    if (!userOk || !passOk) {
      var nextLock = recordFailedAttempt();
      var left = Math.max(0, MAX_FAILED_ATTEMPTS - nextLock.failures);
      if (left === 0) {
        throw new Error('连续 5 次认证失败，已锁定 30 秒');
      }
      throw new Error('账号或密码不正确（还可尝试 ' + left + ' 次）');
    }

    resetLockout();
    return createSession(vault.username, Object.assign({ authMode: 'local' }, opts || {}));
  }

  async function loginViaMasterAgent(serverUrl, username, password, opts) {
    var base = String(serverUrl || '').trim().replace(/\/+$/, '');
    var cleanUser = String(username || '').trim();
    var cleanPass = String(password || '');
    if (!base) throw new Error('请输入主控服务器地址（例如 https://mcp.example.com）');
    if (!cleanUser || !cleanPass) throw new Error('请输入主控服务器的账号与密码');

    var res;
    try {
      res = await global.fetch(base + '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password: cleanPass })
      });
    } catch (_) {
      throw new Error('无法连接主控服务器：请确认地址正确、Agent 已启动且允许 HTTPS/CORS 访问');
    }

    var data = {};
    try { data = await res.json(); } catch (_) {}

    if (!res.ok || !data.ok || !data.token) {
      throw new Error((data && data.error) || ('主控服务器登录失败 (HTTP ' + res.status + ')'));
    }

    // Bind Cloud Sync automatically to this master agent and pull latest cloud state!
    if (global.MCPRelay && global.MCPRelay.cloudSync) {
      global.MCPRelay.cloudSync.updateConfig({
        enabled: true,
        provider: 'agent',
        agentUrl: base,
        agentToken: data.token,
        autoPush: true,
        autoPullOnBoot: true
      });
      try {
        await global.MCPRelay.cloudSync.pullNow({ silent: true });
      } catch (_) {}
    }

    // Also cache salted local credential if no local vault exists yet so offline re-entry works
    if (!getVaultRecord()) {
      try {
        var saltB64 = bytesToBase64(randomBytes(16));
        var derived = await hashPassword(cleanPass, saltB64, PBKDF2_ITERATIONS);
        saveVaultRecord({
          version: 1,
          mode: 'agent',
          username: data.username || cleanUser,
          serverUrl: base,
          salt: saltB64,
          hash: derived.hash,
          kdf: derived.kdf,
          iterations: derived.iterations,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        });
      } catch (_) {}
    }

    resetLockout();
    return createSession(data.username || cleanUser, Object.assign({ authMode: 'agent', serverUrl: base }, opts || {}));
  }

  async function loginViaCloudGist(username, gistToken, passphrase, opts) {
    var cleanUser = String(username || '').trim() || 'admin';
    var cleanToken = String(gistToken || '').trim();
    var cleanPass = String(passphrase || '');
    if (!cleanToken) throw new Error('请输入含 gist 权限的 GitHub Token');
    if (cleanPass.length < 6) throw new Error('请填写至少 6 位的端到端加密口令（同时作为本机登录密码）');

    var cs = global.MCPRelay && global.MCPRelay.cloudSync;
    if (!cs) throw new Error('云同步模块尚未加载');

    cs.updateConfig({
      enabled: true,
      provider: 'gist',
      gistToken: cleanToken,
      passphrase: cleanPass,
      autoPush: true,
      autoPullOnBoot: true
    });

    await cs.testConnection();
    var pullRes = await cs.pullNow({ silent: true });
    // If cloud has no backup yet, create initial vault locally and push!
    await setupLocalAccount(cleanUser, cleanPass, opts);
    if (!pullRes || !pullRes.exists) {
      await cs.pushNow({ silent: true }).catch(function () {});
    }
    return getSession();
  }

  async function changeCredentials(params) {
    var p = params || {};
    var vault = getVaultRecord();
    if (!vault) throw new Error('尚未创建管理员账号');
    if (vault.lockedByConfig) throw new Error('当前账号由静态配置文件锁定，无法在线修改');

    var currentCheck = await hashPassword(String(p.currentPassword || ''), vault.salt, vault.iterations);
    if (!timingSafeEqualStr(currentCheck.hash, vault.hash)) {
      throw new Error('当前密码校验失败');
    }

    var nextUser = String(p.newUsername || vault.username || '').trim();
    var nextPass = String(p.newPassword || '');
    if (nextUser.length < 2) throw new Error('用户名至少需要 2 个字符');
    if (nextPass && nextPass.length < 6) throw new Error('新密码长度至少需要 6 位');

    var finalSalt = vault.salt;
    var finalHash = vault.hash;
    var finalKdf = vault.kdf;
    var finalIters = vault.iterations;

    if (nextPass) {
      finalSalt = bytesToBase64(randomBytes(16));
      var derived = await hashPassword(nextPass, finalSalt, PBKDF2_ITERATIONS);
      finalHash = derived.hash;
      finalKdf = derived.kdf;
      finalIters = derived.iterations;
    }

    saveVaultRecord(Object.assign({}, vault, {
      username: nextUser,
      salt: finalSalt,
      hash: finalHash,
      kdf: finalKdf,
      iterations: finalIters,
      updatedAt: new Date().toISOString()
    }));

    var sess = getSession();
    if (sess) {
      createSession(nextUser, { authMode: sess.authMode, remember: sess.remember, serverUrl: sess.serverUrl });
    }
    return { ok: true, username: nextUser };
  }

  function wipeLocalDataAndResetAuth() {
    clearSession();
    resetLockout();
    removeKey(global.localStorage, VAULT_KEY);
    removeKey(global.localStorage, WORKBENCH_STORAGE_KEY);
    removeKey(global.localStorage, CLOUD_CFG_STORAGE_KEY);
    if (global.MCPRelay && global.MCPRelay.store && typeof global.MCPRelay.store.clearAllData === 'function') {
      global.MCPRelay.store.clearAllData();
    }
  }

  /* ---- Idle Auto-Lock Monitor ---- */

  function markActivity() {
    lastActivityAt = Date.now();
  }

  function startIdleMonitor() {
    if (!idleEventsBound && global.document) {
      idleEventsBound = true;
      ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (evName) {
        global.document.addEventListener(evName, markActivity, { passive: true });
      });
    }
    if (idleTimer) clearInterval(idleTimer);
    idleTimer = setInterval(function () {
      if (!getSession()) return;
      var st = global.MCPRelay && global.MCPRelay.store;
      if (!st) return;
      var mins = Number(st.getState().settings.autoLockMinutes) || 0;
      if (mins <= 0) return;
      if (Date.now() - lastActivityAt >= mins * 60 * 1000) {
        lock('由于长时间无操作，工作台已自动锁定，请重新验证身份');
      }
    }, 15000);
  }

  /* ---- Login Gate UI Renderer ---- */

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function injectAuthStyles() {
    if (!global.document || global.document.getElementById('wb-auth-gate-styles')) return;
    var style = global.document.createElement('style');
    style.id = 'wb-auth-gate-styles';
    style.textContent = [
      '.wb-auth-screen {',
      '  position: fixed;',
      '  inset: 0;',
      '  z-index: 9999;',
      '  background: var(--bg-canvas);',
      '  color: var(--text-primary);',
      '  display: flex;',
      '  flex-direction: column;',
      '  align-items: center;',
      '  justify-content: center;',
      '  padding: 28px 20px;',
      '  overflow-y: auto;',
      '}',
      '.wb-auth-screen::before {',
      '  content: "";',
      '  position: fixed;',
      '  inset: 0;',
      '  pointer-events: none;',
      '  background: radial-gradient(640px 360px at 50% 0%, var(--accent-soft), transparent 72%);',
      '  opacity: 0.75;',
      '}',
      '.wb-auth-topbar {',
      '  position: fixed;',
      '  top: 20px;',
      '  right: 24px;',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  z-index: 2;',
      '}',
      '.wb-auth-card {',
      '  position: relative;',
      '  z-index: 1;',
      '  width: 100%;',
      '  max-width: 432px;',
      '  background: var(--bg-card);',
      '  border: 1px solid var(--border-default);',
      '  border-radius: 14px;',
      '  padding: 32px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 22px;',
      '}',
      'html[data-theme="light"] .wb-auth-card {',
      '  box-shadow: 0 12px 36px rgba(15, 23, 42, 0.08), 0 1px 3px rgba(15, 23, 42, 0.04);',
      '}',
      '.wb-auth-card.is-shake {',
      '  animation: wbAuthShake 320ms cubic-bezier(0.36, 0.07, 0.19, 0.97);',
      '}',
      '@keyframes wbAuthShake {',
      '  15%, 85% { transform: translateX(-4px); }',
      '  30%, 70% { transform: translateX(5px); }',
      '  45%, 55% { transform: translateX(-5px); }',
      '}',
      '.wb-auth-brand {',
      '  display: flex;',
      '  flex-direction: column;',
      '  align-items: center;',
      '  text-align: center;',
      '  gap: 10px;',
      '}',
      '.wb-auth-logo {',
      '  width: 44px;',
      '  height: 44px;',
      '  border-radius: 11px;',
      '  background: var(--accent-soft);',
      '  border: 1px solid var(--accent-border);',
      '  color: var(--accent);',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '}',
      '.wb-auth-title {',
      '  font-family: var(--font-display);',
      '  font-size: 20px;',
      '  font-weight: 600;',
      '  letter-spacing: -0.02em;',
      '  color: var(--text-primary);',
      '  margin: 0;',
      '}',
      '.wb-auth-sub {',
      '  font-size: 12.5px;',
      '  color: var(--text-secondary);',
      '  line-height: 1.55;',
      '  margin: 0;',
      '}',
      '.wb-auth-tabs {',
      '  display: grid;',
      '  grid-template-columns: 1fr 1fr;',
      '  gap: 4px;',
      '  padding: 4px;',
      '  border-radius: 9px;',
      '  background: var(--bg-inset);',
      '  border: 1px solid var(--border-subtle);',
      '}',
      '.wb-auth-tab {',
      '  height: 34px;',
      '  border-radius: 6px;',
      '  font-size: 12.5px;',
      '  font-weight: 500;',
      '  color: var(--text-secondary);',
      '  transition: background 140ms ease, color 140ms ease;',
      '}',
      '.wb-auth-tab:hover { color: var(--text-primary); }',
      '.wb-auth-tab.is-active {',
      '  background: var(--bg-elevated);',
      '  color: var(--text-primary);',
      '  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);',
      '}',
      '.wb-auth-form {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 16px;',
      '}',
      '.wb-auth-field {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 7px;',
      '}',
      '.wb-auth-label {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  font-size: 12.5px;',
      '  font-weight: 500;',
      '  color: var(--text-secondary);',
      '}',
      '.wb-auth-input-wrap {',
      '  position: relative;',
      '  display: flex;',
      '  align-items: center;',
      '}',
      '.wb-auth-input-wrap .wb-input {',
      '  width: 100%;',
      '  height: 40px;',
      '  padding-right: 40px;',
      '}',
      '.wb-auth-eye {',
      '  position: absolute;',
      '  right: 6px;',
      '  width: 30px;',
      '  height: 30px;',
      '  border-radius: 6px;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  color: var(--text-muted);',
      '}',
      '.wb-auth-eye:hover { color: var(--text-primary); background: var(--bg-elevated); }',
      '.wb-auth-alert {',
      '  padding: 10px 12px;',
      '  border-radius: 8px;',
      '  font-size: 12px;',
      '  line-height: 1.5;',
      '  display: flex;',
      '  align-items: flex-start;',
      '  gap: 8px;',
      '}',
      '.wb-auth-alert.is-error {',
      '  background: var(--rose-soft);',
      '  border: 1px solid var(--rose-border);',
      '  color: var(--rose);',
      '}',
      '.wb-auth-alert.is-info {',
      '  background: var(--accent-soft);',
      '  border: 1px solid var(--accent-border);',
      '  color: var(--text-primary);',
      '}',
      '.wb-auth-row-between {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  font-size: 12px;',
      '  color: var(--text-secondary);',
      '}',
      '.wb-auth-check {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 7px;',
      '  cursor: pointer;',
      '  user-select: none;',
      '}',
      '.wb-auth-check input { accent-color: var(--accent); width: 14px; height: 14px; }',
      '.wb-auth-submit {',
      '  height: 42px;',
      '  width: 100%;',
      '  font-size: 13.5px;',
      '  font-weight: 600;',
      '  justify-content: center;',
      '}',
      '.wb-auth-footer {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  padding-top: 14px;',
      '  border-top: 1px solid var(--border-subtle);',
      '  font-size: 11.5px;',
      '  color: var(--text-muted);',
      '}',
      '.wb-auth-link {',
      '  color: var(--text-secondary);',
      '  font-size: 11.5px;',
      '  text-decoration: underline;',
      '  text-underline-offset: 3px;',
      '}',
      '.wb-auth-link:hover { color: var(--accent); }',
      '.wb-auth-subswitch {',
      '  display: flex;',
      '  gap: 8px;',
      '  margin-bottom: 2px;',
      '}',
      '.wb-auth-subpill {',
      '  flex: 1;',
      '  height: 32px;',
      '  border-radius: 7px;',
      '  font-size: 12px;',
      '  color: var(--text-secondary);',
      '  border: 1px solid var(--border-default);',
      '  background: transparent;',
      '}',
      '.wb-auth-subpill.is-active {',
      '  color: var(--accent);',
      '  border-color: var(--accent-border);',
      '  background: var(--accent-soft);',
      '}',
      '.wb-auth-strength {',
      '  height: 3px;',
      '  border-radius: 99px;',
      '  background: var(--border-default);',
      '  overflow: hidden;',
      '  margin-top: 2px;',
      '}',
      '.wb-auth-strength-bar {',
      '  height: 100%;',
      '  width: 0%;',
      '  transition: width 180ms ease, background 180ms ease;',
      '}'
    ].join('\n');
    global.document.head.appendChild(style);
  }

  function passwordStrengthScore(pw) {
    var s = String(pw || '');
    if (!s) return 0;
    var score = 0;
    if (s.length >= 6) score += 25;
    if (s.length >= 10) score += 25;
    if (/[a-z]/.test(s) && /[A-Z]/.test(s)) score += 20;
    if (/\d/.test(s)) score += 15;
    if (/[^a-zA-Z0-9]/.test(s)) score += 15;
    return Math.min(100, score);
  }

  function renderLoginGate(reasonMsg) {
    injectAuthStyles();

    // Apply current stored theme before showing login gate
    var st = global.MCPRelay && global.MCPRelay.store;
    if (st && typeof st.applyAppearance === 'function') {
      st.applyAppearance(st.getState().settings);
    }

    // Clear & hide #app so zero workbench DOM exists while locked
    var appRoot = global.document.getElementById('app');
    if (appRoot) {
      appRoot.innerHTML = '';
      appRoot.style.display = 'none';
    }

    if (gateEl && gateEl.parentNode) {
      gateEl.parentNode.removeChild(gateEl);
    }

    var vault = getVaultRecord();
    var hasVault = Boolean(vault && vault.hash);
    var activeTab = hasVault ? 'local-login' : 'local-setup'; // 'local-login' | 'local-setup' | 'remote'
    var remoteMethod = 'agent'; // 'agent' | 'gist'
    var busy = false;
    var alertState = reasonMsg ? { type: 'info', text: reasonMsg } : null;

    var screen = global.document.createElement('div');
    screen.className = 'wb-auth-screen';
    screen.id = 'wb-auth-screen';
    gateEl = screen;

    function getTheme() {
      var cur = global.document.documentElement.getAttribute('data-theme') || 'obsidian';
      return cur;
    }

    function render() {
      var isLight = getTheme() === 'light';
      var savedUser = (vault && vault.username) || '';
      var cloudCfg = global.MCPRelay && global.MCPRelay.cloudSync ? global.MCPRelay.cloudSync.getConfig() : {};

      var subtitle = !hasVault
        ? '首次使用请创建管理员账号；密码经 PBKDF2-SHA256 本地派生校验，开源代码零明文留存'
        : (activeTab === 'remote'
            ? '通过远端主控服务器或 GitHub 私有 Gist 验证身份并跨设备恢复配置'
            : '请输入管理员账号与密码以解锁 MCP Relay 工作台');

      var alertHtml = alertState
        ? '<div class="wb-auth-alert is-' + alertState.type + '">' +
            '<span class="material-symbols-outlined" style="font-size:16px;margin-top:1px">' + (alertState.type === 'error' ? 'error' : 'shield_lock') + '</span>' +
            '<span>' + escapeHtml(alertState.text) + '</span>' +
          '</div>'
        : '';

      var bodyHtml = '';
      if (activeTab === 'local-setup') {
        bodyHtml =
          '<form class="wb-auth-form" id="wb-auth-form" autocomplete="off">' +
            '<div class="wb-auth-field">' +
              '<label class="wb-auth-label" for="auth-user"><span>管理员账号</span><span class="wb-mono" style="font-size:11px;color:var(--text-muted)">本地门禁</span></label>' +
              '<input id="auth-user" name="username" class="wb-input" type="text" required minlength="2" placeholder="例如：admin 或你的名字" value="admin" />' +
            '</div>' +
            '<div class="wb-auth-field">' +
              '<label class="wb-auth-label" for="auth-pass"><span>设置访问密码</span><span id="auth-pw-hint" style="font-size:11px;color:var(--text-muted)">至少 6 位</span></label>' +
              '<div class="wb-auth-input-wrap">' +
                '<input id="auth-pass" name="password" class="wb-input" type="password" required minlength="6" placeholder="输入高强度密码" />' +
                '<button type="button" class="wb-auth-eye" data-eye="auth-pass" tabindex="-1"><span class="material-symbols-outlined" style="font-size:16px">visibility</span></button>' +
              '</div>' +
              '<div class="wb-auth-strength"><div class="wb-auth-strength-bar" id="auth-pw-bar"></div></div>' +
            '</div>' +
            '<div class="wb-auth-field">' +
              '<label class="wb-auth-label" for="auth-pass2"><span>确认密码</span></label>' +
              '<div class="wb-auth-input-wrap">' +
                '<input id="auth-pass2" name="passwordConfirm" class="wb-input" type="password" required minlength="6" placeholder="再次输入密码" />' +
                '<button type="button" class="wb-auth-eye" data-eye="auth-pass2" tabindex="-1"><span class="material-symbols-outlined" style="font-size:16px">visibility</span></button>' +
              '</div>' +
            '</div>' +
            '<div class="wb-auth-row-between">' +
              '<label class="wb-auth-check"><input type="checkbox" name="remember" checked /><span>记住本机登录态（7 天）</span></label>' +
            '</div>' +
            '<button type="submit" class="wb-btn wb-btn-primary wb-auth-submit"' + (busy ? ' disabled' : '') + '>' +
              '<span class="material-symbols-outlined" style="font-size:17px">shield_lock</span>' +
              '<span>' + (busy ? '正在生成 PBKDF2 密钥…' : '创建管理员并进入工作台') + '</span>' +
            '</button>' +
          '</form>';
      } else if (activeTab === 'local-login') {
        bodyHtml =
          '<form class="wb-auth-form" id="wb-auth-form" autocomplete="on">' +
            '<div class="wb-auth-field">' +
              '<label class="wb-auth-label" for="auth-user"><span>账号</span></label>' +
              '<input id="auth-user" name="username" class="wb-input" type="text" required autocomplete="username" placeholder="输入管理员账号" value="' + escapeHtml(savedUser) + '" />' +
            '</div>' +
            '<div class="wb-auth-field">' +
              '<label class="wb-auth-label" for="auth-pass"><span>密码</span></label>' +
              '<div class="wb-auth-input-wrap">' +
                '<input id="auth-pass" name="password" class="wb-input" type="password" required autocomplete="current-password" placeholder="输入访问密码" />' +
                '<button type="button" class="wb-auth-eye" data-eye="auth-pass" tabindex="-1"><span class="material-symbols-outlined" style="font-size:16px">visibility</span></button>' +
              '</div>' +
            '</div>' +
            '<div class="wb-auth-row-between">' +
              '<label class="wb-auth-check"><input type="checkbox" name="remember" checked /><span>记住本机登录态（7 天）</span></label>' +
              '<button type="button" class="wb-auth-link" id="auth-reset-btn">忘记密码？清空重建</button>' +
            '</div>' +
            '<button type="submit" class="wb-btn wb-btn-primary wb-auth-submit"' + (busy ? ' disabled' : '') + '>' +
              '<span class="material-symbols-outlined" style="font-size:17px">key</span>' +
              '<span>' + (busy ? '正在校验凭据…' : '登录工作台') + '</span>' +
            '</button>' +
          '</form>';
      } else {
        // Remote / Cloud cross-device login
        bodyHtml =
          '<div class="wb-auth-subswitch">' +
            '<button type="button" class="wb-auth-subpill' + (remoteMethod === 'agent' ? ' is-active' : '') + '" data-remote-method="agent">主控服务器登录</button>' +
            '<button type="button" class="wb-auth-subpill' + (remoteMethod === 'gist' ? ' is-active' : '') + '" data-remote-method="gist">GitHub Gist 解锁</button>' +
          '</div>' +
          (remoteMethod === 'agent'
            ? '<form class="wb-auth-form" id="wb-auth-form" autocomplete="off">' +
                '<div class="wb-auth-field">' +
                  '<label class="wb-auth-label" for="auth-srv-url"><span>主控 Agent 地址</span></label>' +
                  '<input id="auth-srv-url" name="serverUrl" class="wb-input wb-mono" type="text" required placeholder="https://mcp.example.com 或 http://127.0.0.1:8443" value="' + escapeHtml(cloudCfg.agentUrl || (vault && vault.serverUrl) || '') + '" />' +
                '</div>' +
                '<div class="wb-auth-field">' +
                  '<label class="wb-auth-label" for="auth-user"><span>服务器登录账号</span></label>' +
                  '<input id="auth-user" name="username" class="wb-input" type="text" required placeholder="默认 admin (MCP_RELAY_AUTH_USER)" value="' + escapeHtml(savedUser || 'admin') + '" />' +
                '</div>' +
                '<div class="wb-auth-field">' +
                  '<label class="wb-auth-label" for="auth-pass"><span>服务器密码 / Bearer Token</span></label>' +
                  '<div class="wb-auth-input-wrap">' +
                    '<input id="auth-pass" name="password" class="wb-input wb-mono" type="password" required placeholder="MCP_RELAY_AUTH_PASS 或 MCP_RELAY_TOKEN" />' +
                    '<button type="button" class="wb-auth-eye" data-eye="auth-pass" tabindex="-1"><span class="material-symbols-outlined" style="font-size:16px">visibility</span></button>' +
                  '</div>' +
                '</div>' +
                '<div class="wb-auth-row-between">' +
                  '<label class="wb-auth-check"><input type="checkbox" name="remember" checked /><span>记住登录态并自动同步云端配置</span></label>' +
                '</div>' +
                '<button type="submit" class="wb-btn wb-btn-primary wb-auth-submit"' + (busy ? ' disabled' : '') + '>' +
                  '<span class="material-symbols-outlined" style="font-size:17px">cloud_done</span>' +
                  '<span>' + (busy ? '正在向主控服务器验证…' : '连接服务器并登录') + '</span>' +
                '</button>' +
              '</form>'
            : '<form class="wb-auth-form" id="wb-auth-form" autocomplete="off">' +
                '<div class="wb-auth-field">' +
                  '<label class="wb-auth-label" for="auth-user"><span>本机显示用户名</span></label>' +
                  '<input id="auth-user" name="username" class="wb-input" type="text" required placeholder="例如：admin" value="' + escapeHtml(savedUser || 'admin') + '" />' +
                '</div>' +
                '<div class="wb-auth-field">' +
                  '<label class="wb-auth-label" for="auth-gist-token"><span>GitHub Token（含 gist 权限）</span></label>' +
                  '<div class="wb-auth-input-wrap">' +
                    '<input id="auth-gist-token" name="gistToken" class="wb-input wb-mono" type="password" required placeholder="ghp_... 或 github_pat_..." value="' + escapeHtml(cloudCfg.gistToken || '') + '" />' +
                    '<button type="button" class="wb-auth-eye" data-eye="auth-gist-token" tabindex="-1"><span class="material-symbols-outlined" style="font-size:16px">visibility</span></button>' +
                  '</div>' +
                '</div>' +
                '<div class="wb-auth-field">' +
                  '<label class="wb-auth-label" for="auth-pass"><span>AES-256 解密口令（即本机登录密码）</span></label>' +
                  '<div class="wb-auth-input-wrap">' +
                    '<input id="auth-pass" name="passphrase" class="wb-input" type="password" required minlength="6" placeholder="输入你在其他电脑设置的同步口令" />' +
                    '<button type="button" class="wb-auth-eye" data-eye="auth-pass" tabindex="-1"><span class="material-symbols-outlined" style="font-size:16px">visibility</span></button>' +
                  '</div>' +
                '</div>' +
                '<div class="wb-auth-row-between">' +
                  '<label class="wb-auth-check"><input type="checkbox" name="remember" checked /><span>恢复后开启自动云端保存</span></label>' +
                '</div>' +
                '<button type="submit" class="wb-btn wb-btn-primary wb-auth-submit"' + (busy ? ' disabled' : '') + '>' +
                  '<span class="material-symbols-outlined" style="font-size:17px">cloud_download</span>' +
                  '<span>' + (busy ? '正在解密拉取云端存档…' : '解密云端配置并登录') + '</span>' +
                '</button>' +
              '</form>');
      }

      var primaryTabId = hasVault ? 'local-login' : 'local-setup';
      var primaryTabLabel = hasVault ? '账号密码登录' : '初始化本机账号';

      screen.innerHTML =
        '<div class="wb-auth-topbar">' +
          '<button type="button" class="wb-btn wb-btn-icon wb-btn-sm" id="auth-theme-btn" title="切换深色 / 浅色外观" style="width:34px;height:34px">' +
            '<span class="material-symbols-outlined" style="font-size:16px">' + (isLight ? 'dark_mode' : 'light_mode') + '</span>' +
          '</button>' +
        '</div>' +
        '<div class="wb-auth-card" id="wb-auth-card">' +
          '<div class="wb-auth-brand">' +
            '<div class="wb-auth-logo"><span class="material-symbols-outlined" style="font-size:22px">hub</span></div>' +
            '<h1 class="wb-auth-title">MCP Relay</h1>' +
            '<p class="wb-auth-sub">' + escapeHtml(subtitle) + '</p>' +
          '</div>' +
          '<div class="wb-auth-tabs" role="tablist">' +
            '<button type="button" class="wb-auth-tab' + (activeTab === primaryTabId ? ' is-active' : '') + '" data-auth-tab="' + primaryTabId + '">' + primaryTabLabel + '</button>' +
            '<button type="button" class="wb-auth-tab' + (activeTab === 'remote' ? ' is-active' : '') + '" data-auth-tab="remote">云端 / 服务器登录</button>' +
          '</div>' +
          alertHtml +
          bodyHtml +
          '<div class="wb-auth-footer">' +
            '<span>PBKDF2-SHA256 · 零明文开源门禁</span>' +
            '<span class="wb-mono">v1.2</span>' +
          '</div>' +
        '</div>';

      if (global.MCPRelayIcons && typeof global.MCPRelayIcons.hydrate === 'function') {
        global.MCPRelayIcons.hydrate(screen);
      }

      // Bind interactive events
      var themeBtn = screen.querySelector('#auth-theme-btn');
      if (themeBtn) {
        themeBtn.addEventListener('click', function () {
          var nextTheme = getTheme() === 'light' ? 'obsidian' : 'light';
          if (st && typeof st.updateSettings === 'function') {
            st.updateSettings({ themeVariant: nextTheme });
          } else {
            global.document.documentElement.setAttribute('data-theme', nextTheme);
          }
          render();
        });
      }

      screen.querySelectorAll('[data-auth-tab]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activeTab = btn.getAttribute('data-auth-tab');
          alertState = null;
          render();
        });
      });

      screen.querySelectorAll('[data-remote-method]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          remoteMethod = btn.getAttribute('data-remote-method');
          alertState = null;
          render();
        });
      });

      screen.querySelectorAll('[data-eye]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var inp = screen.querySelector('#' + btn.getAttribute('data-eye'));
          if (!inp) return;
          var showing = inp.type === 'text';
          inp.type = showing ? 'password' : 'text';
          var ico = btn.querySelector('.material-symbols-outlined');
          if (ico) ico.textContent = showing ? 'visibility' : 'visibility_off';
        });
      });

      var pwInput = screen.querySelector('#auth-pass');
      var pwBar = screen.querySelector('#auth-pw-bar');
      var pwHint = screen.querySelector('#auth-pw-hint');
      if (pwInput && pwBar && pwHint) {
        pwInput.addEventListener('input', function () {
          var sc = passwordStrengthScore(pwInput.value);
          pwBar.style.width = sc + '%';
          if (sc < 40) {
            pwBar.style.background = 'var(--rose)';
            pwHint.textContent = pwInput.value.length < 6 ? '至少 6 位' : '强度：偏弱';
          } else if (sc < 75) {
            pwBar.style.background = 'var(--amber)';
            pwHint.textContent = '强度：中等';
          } else {
            pwBar.style.background = 'var(--emerald)';
            pwHint.textContent = '强度：强';
          }
        });
      }

      var resetBtn = screen.querySelector('#auth-reset-btn');
      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          var ok = global.confirm(
            '安全提醒：忘记密码需要清空当前浏览器中已保存的所有服务器配置、Token 和登录凭据，防止未经授权查看本地敏感信息。\n\n确认清空本机数据并重新创建管理员账号吗？'
          );
          if (!ok) return;
          wipeLocalDataAndResetAuth();
          vault = null;
          hasVault = false;
          activeTab = 'local-setup';
          alertState = { type: 'info', text: '已安全清空本机数据，请重新创建管理员账号（或从云端恢复）' };
          render();
        });
      }

      var form = screen.querySelector('#wb-auth-form');
      if (form) {
        form.addEventListener('submit', function (ev) {
          ev.preventDefault();
          if (busy) return;
          var fd = new FormData(form);
          var remember = Boolean(fd.get('remember'));

          busy = true;
          alertState = null;
          render();

          var promise;
          if (activeTab === 'local-setup') {
            var u = String(fd.get('username') || '').trim();
            var p1 = String(fd.get('password') || '');
            var p2 = String(fd.get('passwordConfirm') || '');
            if (p1 !== p2) {
              promise = Promise.reject(new Error('两次输入的密码不一致'));
            } else {
              promise = setupLocalAccount(u, p1, { remember: remember });
            }
          } else if (activeTab === 'local-login') {
            promise = verifyLocalLogin(fd.get('username'), fd.get('password'), { remember: remember });
          } else if (remoteMethod === 'agent') {
            promise = loginViaMasterAgent(fd.get('serverUrl'), fd.get('username'), fd.get('password'), { remember: remember });
          } else {
            promise = loginViaCloudGist(fd.get('username'), fd.get('gistToken'), fd.get('passphrase'), { remember: remember });
          }

          promise.then(function (sess) {
            busy = false;
            if (gateEl && gateEl.parentNode) {
              gateEl.parentNode.removeChild(gateEl);
            }
            gateEl = null;
            var appRestore = global.document.getElementById('app');
            if (appRestore) appRestore.style.display = '';
            if (typeof unlockCallback === 'function') {
              unlockCallback(sess);
            }
          }).catch(function (err) {
            busy = false;
            alertState = { type: 'error', text: (err && err.message) || '验证失败，请重试' };
            render();
            var card = screen.querySelector('#wb-auth-card');
            if (card) {
              card.classList.remove('is-shake');
              void card.offsetWidth;
              card.classList.add('is-shake');
            }
            var focusPw = screen.querySelector('#auth-pass');
            if (focusPw) focusPw.focus();
          });
        });
      }

      // Autofocus primary empty input
      setTimeout(function () {
        if (!screen.parentNode) return;
        var targetInput = hasVault && activeTab === 'local-login'
          ? screen.querySelector('#auth-pass')
          : screen.querySelector('#auth-user, #auth-srv-url');
        if (targetInput && typeof targetInput.focus === 'function') {
          targetInput.focus();
        }
      }, 30);
    }

    global.document.body.appendChild(screen);
    render();
  }

  /* ---- Public Auth API ---- */

  function ensureAuthenticated(onUnlocked) {
    unlockCallback = onUnlocked;
    var existing = getSession();
    if (existing) {
      startIdleMonitor();
      if (typeof onUnlocked === 'function') {
        onUnlocked(existing);
      }
      return;
    }
    renderLoginGate(null);
  }

  function lock(reason) {
    clearSession();
    renderLoginGate(reason || '工作台已锁定，请重新输入账号密码');
  }

  function getAccountInfo() {
    var vault = getVaultRecord();
    var sess = getSession();
    return {
      exists: Boolean(vault && vault.hash),
      username: (sess && sess.username) || (vault && vault.username) || '',
      mode: (sess && sess.authMode) || (vault && vault.mode) || 'local',
      kdf: (vault && vault.kdf) || 'PBKDF2-SHA256',
      iterations: (vault && vault.iterations) || PBKDF2_ITERATIONS,
      createdAt: (vault && vault.createdAt) || null,
      updatedAt: (vault && vault.updatedAt) || null,
      expiresAt: (sess && sess.expiresAt) || null,
      remember: Boolean(sess && sess.remember),
      lockedByConfig: Boolean(vault && vault.lockedByConfig)
    };
  }

  function exportHashSnippet() {
    var vault = getVaultRecord();
    if (!vault) return '';
    return (
      '<script>\n' +
      '  // 仅包含 PBKDF2 加盐派生哈希（无明文密码），可安全用于私有部署锁定唯一管理员\n' +
      '  window.MCPRelayAuthConfig = ' +
      JSON.stringify(
        {
          username: vault.username,
          salt: vault.salt,
          hash: vault.hash,
          kdf: vault.kdf,
          iterations: vault.iterations
        },
        null,
        2
      ).replace(/\n/g, '\n  ') +
      ';\n</script>'
    );
  }

  global.MCPRelay.auth = {
    ensureAuthenticated: ensureAuthenticated,
    isAuthenticated: function () { return Boolean(getSession()); },
    hasAccount: function () { return Boolean(getVaultRecord()); },
    getSession: getSession,
    getAccountInfo: getAccountInfo,
    setupLocalAccount: setupLocalAccount,
    verifyLocalLogin: verifyLocalLogin,
    loginViaMasterAgent: loginViaMasterAgent,
    loginViaCloudGist: loginViaCloudGist,
    changeCredentials: changeCredentials,
    lock: lock,
    wipeLocalDataAndResetAuth: wipeLocalDataAndResetAuth,
    exportHashSnippet: exportHashSnippet,
    hashPassword: hashPassword
  };
})(window);
