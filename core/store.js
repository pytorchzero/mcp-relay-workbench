(function (global) {
  'use strict';

  var STORAGE_KEY = 'mcp_relay_workbench_state_v2';
  var MAX_CONSOLE_ENTRIES = 300;
  var MAX_MCP_LOGS = 250;
  var MAX_TRANSFERS = 50;

  global.MCPRelay = global.MCPRelay || {};

  function deepClone(obj) {
    if (obj === undefined) return undefined;
    return JSON.parse(JSON.stringify(obj));
  }

  function nowTimeLabel() {
    var d = new Date();
    var hh = String(d.getHours()).padStart(2, '0');
    var mm = String(d.getMinutes()).padStart(2, '0');
    var ss = String(d.getSeconds()).padStart(2, '0');
    return hh + ':' + mm + ':' + ss;
  }

  function randomId(prefix) {
    var rand = '';
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      var buf = new Uint8Array(6);
      global.crypto.getRandomValues(buf);
      for (var i = 0; i < buf.length; i++) {
        rand += buf[i].toString(16).padStart(2, '0');
      }
    } else {
      rand = Math.random().toString(16).slice(2, 14);
    }
    return (prefix || 'id') + '-' + rand;
  }

  function generateSecureToken(prefix) {
    var p = prefix || 'mcpr_live_';
    var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var out = '';
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      var arr = new Uint8Array(28);
      global.crypto.getRandomValues(arr);
      for (var i = 0; i < arr.length; i++) {
        out += chars[arr[i] % chars.length];
      }
    } else {
      for (var j = 0; j < 28; j++) {
        out += chars[Math.floor(Math.random() * chars.length)];
      }
    }
    return p + out;
  }

  function sanitizeSlug(name) {
    var base = String(name || 'mcp-service')
      .toLowerCase()
      .replace(/-mcp$/, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return base || 'mcp-service';
  }

  function buildEndpointUrl(server, slug) {
    if (!server) return '';
    var proto = server.gatewayProtocol === 'http' ? 'http' : 'https';
    var host = String(server.host || '127.0.0.1')
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '');
    var port = Number(server.gatewayPort) || 8443;
    return proto + '://' + host + ':' + port + '/mcp/' + sanitizeSlug(slug);
  }

  /* ---- Color & Appearance Helpers ---- */

  function parseHexColor(hex) {
    if (typeof hex !== 'string') return { r: 34, g: 211, b: 238, hex: '#22D3EE' };
    var cleaned = hex.trim().replace(/^#/, '');
    if (cleaned.length === 3) {
      cleaned = cleaned[0] + cleaned[0] + cleaned[1] + cleaned[1] + cleaned[2] + cleaned[2];
    }
    if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) {
      return { r: 34, g: 211, b: 238, hex: '#22D3EE' };
    }
    return {
      r: parseInt(cleaned.slice(0, 2), 16),
      g: parseInt(cleaned.slice(2, 4), 16),
      b: parseInt(cleaned.slice(4, 6), 16),
      hex: '#' + cleaned.toUpperCase()
    };
  }

  function lightenHex(rgb, amount) {
    var mix = function (c) {
      return Math.min(255, Math.round(c + (255 - c) * amount));
    };
    var toHex = function (n) {
      return n.toString(16).padStart(2, '0');
    };
    return '#' + (toHex(mix(rgb.r)) + toHex(mix(rgb.g)) + toHex(mix(rgb.b))).toUpperCase();
  }

  function darkenHex(rgb, amount) {
    var mix = function (c) { return Math.max(0, Math.round(c * (1 - amount))); };
    var toHex = function (n) { return n.toString(16).padStart(2, '0'); };
    return '#' + (toHex(mix(rgb.r)) + toHex(mix(rgb.g)) + toHex(mix(rgb.b))).toUpperCase();
  }

  var LIGHT_ACCENT_MAP = {
    '#22D3EE': '#0891B2',
    '#3B82F6': '#2563EB',
    '#D92672': '#BE185D',
    '#10B981': '#059669',
    '#F59E0B': '#D97706'
  };

  function relativeLuminance(rgb) {
    var channels = [rgb.r, rgb.g, rgb.b].map(function (v) {
      var s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  }

  function applyAppearance(settings) {
    if (!global.document || !global.document.documentElement) return;
    var root = global.document.documentElement;
    var s = settings || {};

    var theme = ['obsidian', 'carbon', 'plum', 'light'].indexOf(s.themeVariant) >= 0 ? s.themeVariant : 'obsidian';
    var isLight = theme === 'light';
    var density = ['compact', 'comfortable', 'spacious'].indexOf(s.density) >= 0 ? s.density : 'comfortable';
    var reducedMotion = Boolean(s.reducedMotion);

    root.setAttribute('data-theme', theme);
    root.setAttribute('data-density', density);
    root.setAttribute('data-reduced-motion', reducedMotion ? 'true' : 'false');
    root.style.colorScheme = isLight ? 'light' : 'dark';

    var baseRgb = parseHexColor(s.accentColor || '#22D3EE');
    var effectiveRgb = baseRgb;
    if (isLight) {
      if (LIGHT_ACCENT_MAP[baseRgb.hex]) {
        effectiveRgb = parseHexColor(LIGHT_ACCENT_MAP[baseRgb.hex]);
      } else if (relativeLuminance(baseRgb) > 0.34) {
        effectiveRgb = parseHexColor(darkenHex(baseRgb, 0.34));
      }
    }

    var hoverHex = isLight ? darkenHex(effectiveRgb, 0.14) : lightenHex(effectiveRgb, 0.14);
    var lum = relativeLuminance(effectiveRgb);
    var fgHex = lum > 0.34 ? '#061318' : '#FFFFFF';
    var soft = 'rgba(' + effectiveRgb.r + ', ' + effectiveRgb.g + ', ' + effectiveRgb.b + ', ' + (isLight ? '0.10' : '0.13') + ')';
    var border = 'rgba(' + effectiveRgb.r + ', ' + effectiveRgb.g + ', ' + effectiveRgb.b + ', ' + (isLight ? '0.32' : '0.36') + ')';
    var ring = 'rgba(' + effectiveRgb.r + ', ' + effectiveRgb.g + ', ' + effectiveRgb.b + ', ' + (isLight ? '0.22' : '0.25') + ')';

    root.style.setProperty('--accent', effectiveRgb.hex);
    root.style.setProperty('--accent-hover', hoverHex);
    root.style.setProperty('--accent-soft', soft);
    root.style.setProperty('--accent-border', border);
    root.style.setProperty('--accent-ring', ring);
    root.style.setProperty('--border-accent', border);
    root.style.setProperty('--accent-fg', fgHex);

    var monoChoice = String(s.monoFont || 'JetBrains Mono').trim();
    var monoStack = monoChoice === 'monospace'
      ? 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
      : "'" + monoChoice.replace(/'/g, '') + "', 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    root.style.setProperty('--font-mono', monoStack);

    var fontSize = Number(s.fontSize);
    if (!isFinite(fontSize) || fontSize < 11 || fontSize > 18) {
      fontSize = 13.5;
    }
    root.style.setProperty('--font-size-base', fontSize + 'px');
  }

  /* ---- State Sanitization & Hydration ---- */

  function createCleanState() {
    if (global.MCPRelayMockData && typeof global.MCPRelayMockData.createEmptyState === 'function') {
      return global.MCPRelayMockData.createEmptyState();
    }
    return {
      version: 2,
      activeServerId: null,
      servers: [],
      mcps: [],
      console: { activeTab: 'logs', collapsed: true, logs: [], transfers: [], diagnostics: [] },
      settings: {
        themeVariant: 'obsidian',
        accentColor: '#22D3EE',
        density: 'comfortable',
        monoFont: 'JetBrains Mono',
        fontSize: 13.5,
        sidebarCollapsed: false,
        showSparklines: true,
        reducedMotion: false,
        connectionMode: 'live',
        sshBridgeUrl: 'http://127.0.0.1:17320',
        defaultPage: 'mcp-hub',
        language: 'zh-CN',
        localMcpDir: '~/mcp-servers',
        healthPollIntervalSec: 30,
        requestTimeoutMs: 10000,
        notifyOnDeploy: true,
        notifyOnOffline: true,
        defaultTransport: 'stdio',
        defaultBridgeMode: 'auto-http',
        defaultProcessManager: 'systemd',
        autoCompressUpload: true,
        autoRollbackOnFail: true,
        ignorePatterns: '.git, node_modules, .venv, __pycache__, .DS_Store',
        maskSecretsByDefault: true,
        autoLockMinutes: 0
      }
    };
  }

  function createDemoFallbackState() {
    if (global.MCPRelayMockData && typeof global.MCPRelayMockData.createDemoState === 'function') {
      return global.MCPRelayMockData.createDemoState();
    }
    if (global.MCPRelayMockData && typeof global.MCPRelayMockData.createDefaultState === 'function') {
      return global.MCPRelayMockData.createDefaultState();
    }
    return createCleanState();
  }

  function normalizeState(raw) {
    var base = createCleanState();
    if (!raw || typeof raw !== 'object') return base;

    var merged = {
      version: 2,
      activeServerId: raw.activeServerId || null,
      servers: Array.isArray(raw.servers) ? raw.servers : base.servers,
      mcps: Array.isArray(raw.mcps) ? raw.mcps : base.mcps,
      console: {
        activeTab: (raw.console && raw.console.activeTab) || 'logs',
        collapsed: raw.console && typeof raw.console.collapsed === 'boolean' ? raw.console.collapsed : base.console.collapsed,
        logs: (raw.console && Array.isArray(raw.console.logs)) ? raw.console.logs : base.console.logs,
        transfers: (raw.console && Array.isArray(raw.console.transfers)) ? raw.console.transfers : base.console.transfers,
        diagnostics: (raw.console && Array.isArray(raw.console.diagnostics)) ? raw.console.diagnostics : base.console.diagnostics
      },
      settings: Object.assign({}, base.settings, raw.settings && typeof raw.settings === 'object' ? raw.settings : {})
    };

    var hasActive = merged.servers.some(function (s) { return s.id === merged.activeServerId; });
    if (!hasActive) {
      var defSrv = merged.servers.find(function (s) { return s.isDefault; }) || merged.servers[0];
      merged.activeServerId = defSrv ? defSrv.id : null;
    }

    return merged;
  }

  function loadInitialState() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        return normalizeState(JSON.parse(raw));
      }
    } catch (err) {
      // Fall back to clean production state when localStorage is unavailable or corrupt
    }
    return createCleanState();
  }

  function saveState(nextState) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      }
    } catch (err) {
      // Ignore storage quota or private-mode errors gracefully
    }
  }

  /* ---- Store Implementation ---- */

  var state = loadInitialState();
  var listeners = [];

  applyAppearance(state.settings);

  function notify() {
    saveState(state);
    var snapshot = state;
    var copy = listeners.slice();
    for (var i = 0; i < copy.length; i++) {
      try {
        copy[i](snapshot);
      } catch (err) {
        if (global.console && global.console.error) {
          global.console.error('[MCPRelay.store] subscriber error:', err);
        }
      }
    }
  }

  function createServerObject(partial) {
    var p = partial || {};
    var name = String(p.name || 'new-linux-node').trim();
    return {
      id: p.id || randomId('srv'),
      name: name,
      env: p.env || 'DEV',
      region: p.region || 'custom-region',
      description: p.description || '',
      isDefault: Boolean(p.isDefault),
      host: p.host !== undefined ? String(p.host) : '',
      sshPort: Number(p.sshPort) || 22,
      sshUser: p.sshUser || 'root',
      authType: p.authType || 'key',
      sshPrivateKey: p.sshPrivateKey || '',
      sshPassword: p.sshPassword || '',
      sshPassphrase: p.sshPassphrase || '',
      bastionEnabled: Boolean(p.bastionEnabled),
      bastionHost: p.bastionHost || '',
      bastionPort: Number(p.bastionPort) || 22,
      bastionUser: p.bastionUser || 'jump',
      connectTimeoutMs: Number(p.connectTimeoutMs) || 8000,
      gatewayProtocol: p.gatewayProtocol === 'http' ? 'http' : 'https',
      gatewayPort: Number(p.gatewayPort) || 8443,
      token: p.token !== undefined ? String(p.token) : generateSecureToken('mcpr_live_'),
      corsEnabled: p.corsEnabled !== undefined ? Boolean(p.corsEnabled) : true,
      customHeaders: p.customHeaders || '',
      deployRoot: p.deployRoot || '/opt/mcp-relay',
      processManager: p.processManager || state.settings.defaultProcessManager || 'systemd',
      nodePath: p.nodePath || '/usr/local/bin/node',
      pythonPath: p.pythonPath || '/usr/bin/python3',
      uvPath: p.uvPath || '/root/.local/bin/uv',
      globalEnv: p.globalEnv || 'NODE_ENV=production\nLOG_LEVEL=info',
      agentState: p.agentState || 'bare',
      agentVersion: p.agentVersion || '',
      bootstrapMethod: p.bootstrapMethod || 'systemd',
      latencyMs: p.latencyMs !== undefined ? p.latencyMs : null,
      runtimes: Object.assign(
        { node: null, python3: null, uv: null, docker: null, bridge: 'not_installed' },
        p.runtimes || {}
      ),
      diskFreeGb: p.diskFreeGb !== undefined ? p.diskFreeGb : null,
      lastCheckedAt: p.lastCheckedAt || null,
      lastDiagnostics: Array.isArray(p.lastDiagnostics) ? p.lastDiagnostics : []
    };
  }

  function createMcpObject(partial) {
    var p = partial || {};
    var serverId = p.serverId || state.activeServerId || (state.servers[0] && state.servers[0].id) || '';
    var srv = state.servers.find(function (s) { return s.id === serverId; });
    var name = String(p.name || 'custom-mcp').trim();
    var slug = sanitizeSlug(p.slug || name);
    var transport = p.transport || state.settings.defaultTransport || 'stdio';
    var bridgeMode = p.bridgeMode || state.settings.defaultBridgeMode || 'auto-http';
    var exposedProtocol = p.exposedProtocol;
    if (!exposedProtocol) {
      if (transport === 'stdio') {
        exposedProtocol = bridgeMode === 'auto-sse' ? 'stdio->SSE' : 'stdio->HTTP';
      } else if (transport === 'sse') {
        exposedProtocol = 'SSE';
      } else {
        exposedProtocol = 'Streamable HTTP';
      }
    }
    var tools = Array.isArray(p.tools) ? p.tools : [];
    var resources = Array.isArray(p.resources) ? p.resources : [];
    var prompts = Array.isArray(p.prompts) ? p.prompts : [];

    return {
      id: p.id || randomId('mcp'),
      slug: slug,
      name: name,
      version: p.version || '1.0.0',
      description: p.description || '',
      serverId: serverId,
      status: p.status || 'running',
      sourceType: p.sourceType || 'files',
      sourceLabel: p.sourceLabel || name,
      transport: transport,
      bridgeMode: bridgeMode,
      exposedProtocol: exposedProtocol,
      endpointUrl: p.endpointUrl || buildEndpointUrl(srv, slug),
      command: p.command || 'node',
      args: Array.isArray(p.args) ? p.args : [],
      env: p.env && typeof p.env === 'object' ? Object.assign({}, p.env) : {},
      processManager: p.processManager || (srv && srv.processManager) || 'systemd',
      autoRestart: p.autoRestart !== undefined ? Boolean(p.autoRestart) : true,
      pid: p.pid !== undefined ? p.pid : (p.status === 'stopped' ? null : 10000 + Math.floor(Math.random() * 40000)),
      toolsCount: p.toolsCount !== undefined ? p.toolsCount : tools.length,
      resourcesCount: p.resourcesCount !== undefined ? p.resourcesCount : resources.length,
      promptsCount: p.promptsCount !== undefined ? p.promptsCount : prompts.length,
      tools: tools,
      resources: resources,
      prompts: prompts,
      cpuPct: p.cpuPct !== undefined ? p.cpuPct : 2.4,
      memoryMb: p.memoryMb !== undefined ? p.memoryMb : 38,
      uptimeSec: p.uptimeSec !== undefined ? p.uptimeSec : 12,
      requests24h: p.requests24h !== undefined ? p.requests24h : 1,
      p95LatencyMs: p.p95LatencyMs !== undefined ? p.p95LatencyMs : 24,
      sparkline: Array.isArray(p.sparkline) && p.sparkline.length ? p.sparkline : [22, 24, 21, 25, 23, 26, 24, 22, 25, 24, 23, 24],
      deployedAt: p.deployedAt || new Date().toISOString(),
      lastError: p.lastError !== undefined ? p.lastError : null,
      logs: Array.isArray(p.logs) ? p.logs : []
    };
  }

  var store = {
    STORAGE_KEY: STORAGE_KEY,

    getState: function () {
      return state;
    },

    getServerById: function (serverId) {
      return state.servers.find(function (s) { return s.id === serverId; }) || null;
    },

    getActiveServer: function () {
      return state.servers.find(function (s) { return s.id === state.activeServerId; }) || state.servers[0] || null;
    },

    getMcpById: function (mcpId) {
      return state.mcps.find(function (m) { return m.id === mcpId; }) || null;
    },

    subscribe: function (listener) {
      if (typeof listener !== 'function') return function () {};
      listeners.push(listener);
      return function unsubscribe() {
        var idx = listeners.indexOf(listener);
        if (idx >= 0) listeners.splice(idx, 1);
      };
    },

    setActiveServer: function (serverId) {
      var exists = state.servers.some(function (s) { return s.id === serverId; });
      if (!exists) return null;
      if (state.activeServerId === serverId) return store.getServerById(serverId);
      state.activeServerId = serverId;
      notify();
      return store.getServerById(serverId);
    },

    addServer: function (serverPartial) {
      var created = createServerObject(serverPartial);
      if (created.isDefault || state.servers.length === 0) {
        created.isDefault = true;
        state.servers.forEach(function (s) { s.isDefault = false; });
      }
      state.servers.push(created);
      if (!state.activeServerId) {
        state.activeServerId = created.id;
      }
      notify();
      return created;
    },

    updateServer: function (serverId, patch) {
      var idx = state.servers.findIndex(function (s) { return s.id === serverId; });
      if (idx < 0) return null;
      var prev = state.servers[idx];
      var nextPatch = Object.assign({}, patch || {});

      if (nextPatch.isDefault === true) {
        state.servers.forEach(function (s) {
          if (s.id !== serverId) s.isDefault = false;
        });
      }

      var updated = Object.assign({}, prev, nextPatch, { id: prev.id });
      if (nextPatch.runtimes && typeof nextPatch.runtimes === 'object') {
        updated.runtimes = Object.assign({}, prev.runtimes || {}, nextPatch.runtimes);
      }
      state.servers[idx] = updated;

      // Sync hosted MCP endpoint URLs if gateway host/port/protocol changed
      var endpointChanged =
        prev.host !== updated.host ||
        prev.gatewayPort !== updated.gatewayPort ||
        prev.gatewayProtocol !== updated.gatewayProtocol;
      if (endpointChanged) {
        state.mcps.forEach(function (m) {
          if (m.serverId === updated.id) {
            m.endpointUrl = buildEndpointUrl(updated, m.slug || m.name);
          }
        });
      }

      notify();
      return updated;
    },

    cloneServer: function (serverId) {
      var source = store.getServerById(serverId);
      if (!source) return null;
      var cloned = deepClone(source);
      var baseName = source.name.replace(/-copy(-\d+)?$/, '');
      var candidate = baseName + '-copy';
      var counter = 2;
      while (state.servers.some(function (s) { return s.name === candidate; })) {
        candidate = baseName + '-copy-' + counter;
        counter++;
      }
      cloned.id = randomId('srv');
      cloned.name = candidate;
      cloned.isDefault = false;
      cloned.token = generateSecureToken('mcpr_live_');
      cloned.agentState = 'bare';
      cloned.agentVersion = '';
      cloned.latencyMs = null;
      cloned.lastCheckedAt = null;
      cloned.lastDiagnostics = [];
      state.servers.push(cloned);
      notify();
      return cloned;
    },

    deleteServer: function (serverId) {
      var idx = state.servers.findIndex(function (s) { return s.id === serverId; });
      if (idx < 0) return false;
      var removed = state.servers.splice(idx, 1)[0];
      state.mcps = state.mcps.filter(function (m) { return m.serverId !== serverId; });

      if (state.activeServerId === serverId) {
        var nextSrv = state.servers.find(function (s) { return s.isDefault; }) || state.servers[0];
        state.activeServerId = nextSrv ? nextSrv.id : null;
      }
      if (removed && removed.isDefault && state.servers.length > 0) {
        state.servers[0].isDefault = true;
      }
      notify();
      return true;
    },

    addMcp: function (mcpPartial) {
      var created = createMcpObject(mcpPartial);
      state.mcps.unshift(created);
      notify();
      return created;
    },

    updateMcp: function (mcpId, patch) {
      var idx = state.mcps.findIndex(function (m) { return m.id === mcpId; });
      if (idx < 0) return null;
      var prev = state.mcps[idx];
      var updated = Object.assign({}, prev, patch || {}, { id: prev.id });
      if (patch && Array.isArray(patch.tools) && patch.toolsCount === undefined) {
        updated.toolsCount = patch.tools.length;
      }
      if (patch && Array.isArray(patch.resources) && patch.resourcesCount === undefined) {
        updated.resourcesCount = patch.resources.length;
      }
      if (patch && Array.isArray(patch.prompts) && patch.promptsCount === undefined) {
        updated.promptsCount = patch.prompts.length;
      }
      state.mcps[idx] = updated;
      notify();
      return updated;
    },

    deleteMcp: function (mcpId) {
      var idx = state.mcps.findIndex(function (m) { return m.id === mcpId; });
      if (idx < 0) return false;
      state.mcps.splice(idx, 1);
      notify();
      return true;
    },

    appendMcpLog: function (mcpId, entry) {
      var mcp = store.getMcpById(mcpId);
      if (!mcp || !entry) return null;
      var logEntry = {
        ts: entry.ts || nowTimeLabel(),
        level: String(entry.level || 'INFO').toUpperCase(),
        source: entry.source || 'runtime',
        message: String(entry.message || '')
      };
      if (!Array.isArray(mcp.logs)) mcp.logs = [];
      mcp.logs.push(logEntry);
      if (mcp.logs.length > MAX_MCP_LOGS) {
        mcp.logs = mcp.logs.slice(mcp.logs.length - MAX_MCP_LOGS);
      }
      notify();
      return logEntry;
    },

    appendConsoleLog: function (entry) {
      if (!entry) return null;
      var cat = entry.category === 'diagnostics' ? 'diagnostics' : 'logs';
      var item = {
        id: entry.id || randomId('clog'),
        ts: entry.ts || nowTimeLabel(),
        level: String(entry.level || 'INFO').toUpperCase(),
        server: entry.server || 'workbench',
        source: entry.source || 'system',
        message: String(entry.message || '')
      };
      if (!Array.isArray(state.console[cat])) state.console[cat] = [];
      state.console[cat].push(item);
      if (state.console[cat].length > MAX_CONSOLE_ENTRIES) {
        state.console[cat] = state.console[cat].slice(state.console[cat].length - MAX_CONSOLE_ENTRIES);
      }
      notify();
      return item;
    },

    clearConsoleLogs: function (category) {
      if (!category || category === 'all') {
        state.console.logs = [];
        state.console.transfers = [];
        state.console.diagnostics = [];
      } else if (state.console[category] && Array.isArray(state.console[category])) {
        state.console[category] = [];
      }
      notify();
    },

    upsertTransfer: function (transferObj) {
      if (!transferObj) return null;
      var id = transferObj.id || randomId('tx');
      if (!Array.isArray(state.console.transfers)) state.console.transfers = [];
      var idx = state.console.transfers.findIndex(function (t) { return t.id === id; });
      var record = Object.assign(
        {
          id: id,
          name: 'package.zip',
          serverName: 'unknown',
          progress: 0,
          speed: '0 KB/s',
          status: 'uploading',
          startedAt: new Date().toISOString()
        },
        idx >= 0 ? state.console.transfers[idx] : {},
        transferObj,
        { id: id }
      );
      if (idx >= 0) {
        state.console.transfers[idx] = record;
      } else {
        state.console.transfers.unshift(record);
        if (state.console.transfers.length > MAX_TRANSFERS) {
          state.console.transfers = state.console.transfers.slice(0, MAX_TRANSFERS);
        }
      }
      notify();
      return record;
    },

    setConsoleState: function (patch) {
      if (!patch || typeof patch !== 'object') return;
      state.console = Object.assign({}, state.console, patch);
      notify();
    },

    updateSettings: function (patch) {
      if (!patch || typeof patch !== 'object') return state.settings;
      state.settings = Object.assign({}, state.settings, patch);
      applyAppearance(state.settings);
      notify();
      return state.settings;
    },

    exportConfig: function (options) {
      var opts = options || {};
      var maskSecrets = opts.maskSecrets !== undefined ? Boolean(opts.maskSecrets) : Boolean(state.settings.maskSecretsByDefault);
      var payload = {
        schema: 'mcp-relay-workbench-config',
        version: 1,
        exportedAt: new Date().toISOString(),
        masked: maskSecrets,
        activeServerId: state.activeServerId,
        servers: deepClone(state.servers),
        mcps: deepClone(state.mcps),
        settings: deepClone(state.settings)
      };

      if (maskSecrets) {
        var secretKeyPattern = /(token|secret|key|password|pass|auth)/i;
        payload.servers.forEach(function (srv) {
          if (srv.token) srv.token = '***MASKED_TOKEN***';
          if (srv.sshPrivateKey) srv.sshPrivateKey = '***MASKED_SSH_PRIVATE_KEY***';
          if (srv.sshPassword) srv.sshPassword = '***MASKED_SSH_PASSWORD***';
          if (srv.sshPassphrase) srv.sshPassphrase = '***MASKED_SSH_PASSPHRASE***';
        });
        payload.mcps.forEach(function (mcp) {
          if (mcp.env && typeof mcp.env === 'object') {
            Object.keys(mcp.env).forEach(function (k) {
              if (secretKeyPattern.test(k) && mcp.env[k]) {
                mcp.env[k] = '***MASKED***';
              }
            });
          }
        });
      }

      return JSON.stringify(payload, null, 2);
    },

    importConfig: function (jsonInput) {
      var parsed;
      if (typeof jsonInput === 'string') {
        try {
          parsed = JSON.parse(jsonInput);
        } catch (err) {
          throw new Error('JSON 解析失败：' + err.message);
        }
      } else if (jsonInput && typeof jsonInput === 'object') {
        parsed = jsonInput;
      } else {
        throw new Error('无效的配置导入格式');
      }

      if (!parsed || typeof parsed !== 'object') {
        throw new Error('配置根对象不能为空');
      }
      if (!Array.isArray(parsed.servers) && !Array.isArray(parsed.mcps) && (!parsed.settings || typeof parsed.settings !== 'object')) {
        throw new Error('配置中缺少 servers、mcps 或 settings 字段');
      }

      var next = normalizeState({
        activeServerId: parsed.activeServerId || state.activeServerId,
        servers: Array.isArray(parsed.servers) ? parsed.servers.map(createServerObject) : state.servers,
        mcps: Array.isArray(parsed.mcps) ? parsed.mcps : state.mcps,
        console: state.console,
        settings: Object.assign({}, state.settings, parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {})
      });

      state = next;
      applyAppearance(state.settings);
      notify();
      return {
        ok: true,
        serversCount: state.servers.length,
        mcpsCount: state.mcps.length
      };
    },

    clearAllData: function () {
      var clean = createCleanState();
      // Preserve user's visual appearance preferences while wiping servers/MCPs/logs
      var prev = state && state.settings ? state.settings : {};
      clean.settings.themeVariant = prev.themeVariant || clean.settings.themeVariant;
      clean.settings.accentColor = prev.accentColor || clean.settings.accentColor;
      clean.settings.density = prev.density || clean.settings.density;
      clean.settings.monoFont = prev.monoFont || clean.settings.monoFont;
      clean.settings.fontSize = prev.fontSize || clean.settings.fontSize;
      clean.settings.sidebarCollapsed = Boolean(prev.sidebarCollapsed);
      clean.settings.showSparklines = prev.showSparklines !== undefined ? Boolean(prev.showSparklines) : true;
      clean.settings.reducedMotion = Boolean(prev.reducedMotion);
      clean.settings.connectionMode = 'live';
      state = clean;
      applyAppearance(state.settings);
      notify();
      return state;
    },

    loadDemoData: function () {
      var demo = createDemoFallbackState();
      var prev = state && state.settings ? state.settings : {};
      demo.settings.themeVariant = prev.themeVariant || demo.settings.themeVariant;
      demo.settings.accentColor = prev.accentColor || demo.settings.accentColor;
      demo.settings.density = prev.density || demo.settings.density;
      demo.settings.monoFont = prev.monoFont || demo.settings.monoFont;
      demo.settings.fontSize = prev.fontSize || demo.settings.fontSize;
      demo.settings.sidebarCollapsed = Boolean(prev.sidebarCollapsed);
      demo.settings.reducedMotion = Boolean(prev.reducedMotion);
      demo.settings.connectionMode = 'mock';
      state = demo;
      applyAppearance(state.settings);
      notify();
      return state;
    },

    resetDemoData: function () {
      return store.loadDemoData();
    },

    applyAppearance: applyAppearance
  };

  global.MCPRelay.store = store;
})(window);
