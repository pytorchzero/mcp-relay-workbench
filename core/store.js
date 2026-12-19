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

  function sha256HexSync(message) {
    function rotr(n, x) { return (x >>> n) | (x << (32 - n)); }
    var K = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbef9a3f7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];
    // Fix K[27] constant (0xbf597fc7)
    K[27] = 0xbf597fc7;
    var bytes = [];
    for (var i = 0; i < message.length; i++) {
      var code = message.charCodeAt(i);
      if (code < 0x80) bytes.push(code);
      else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      else if (code >= 0xd800 && code <= 0xdbff && i + 1 < message.length) {
        var next = message.charCodeAt(++i);
        var cp = 0x10000 + (((code & 0x3ff) << 10) | (next & 0x3ff));
        bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      }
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
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (var j = 0; j < 64; j++) {
        var S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
        var ch = (e & f) ^ (~e & g);
        var temp1 = (h + S1 + ch + K[j] + W[j]) | 0;
        var S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + temp1) | 0;
        d = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }
      H[0]=(H[0]+a)|0; H[1]=(H[1]+b)|0; H[2]=(H[2]+c)|0; H[3]=(H[3]+d)|0;
      H[4]=(H[4]+e)|0; H[5]=(H[5]+f)|0; H[6]=(H[6]+g)|0; H[7]=(H[7]+h)|0;
    }
    return H.map(function (v) { return (v >>> 0).toString(16).padStart(8, '0'); }).join('');
  }

  function computeSkillHash(files) {
    var sorted = (Array.isArray(files) ? files : []).map(function (f) {
      return {
        path: String(f.path || '').replace(/\\/g, '/'),
        content: String(f.content || '').replace(/\r\n/g, '\n')
      };
    }).sort(function (a, b) {
      return a.path < b.path ? -1 : (a.path > b.path ? 1 : 0);
    });
    var buf = '';
    for (var i = 0; i < sorted.length; i++) {
      buf += sorted[i].path + '\0' + sorted[i].content + '\n';
    }
    return sha256HexSync(buf).slice(0, 12);
  }

  function createSkillObject(partial) {
    var p = partial || {};
    var slug = sanitizeSlug(p.slug || p.name || 'my-skill');
    var files = Array.isArray(p.files) && p.files.length > 0
      ? p.files.map(function (f) {
          return {
            path: String(f.path || 'SKILL.md').replace(/\\/g, '/').replace(/^\/+/, ''),
            content: String(f.content || ''),
            encoding: f.encoding === 'base64' ? 'base64' : 'utf8'
          };
        })
      : [{
          path: 'SKILL.md',
          encoding: 'utf8',
          content: '---\nname: ' + slug + '\nversion: ' + (p.version || '1.0.0') + '\ndescription: ' + (p.description || 'Custom AI Skill') + '\n---\n\n# ' + (p.name || slug) + '\n'
        }];
    var totalBytes = 0;
    for (var i = 0; i < files.length; i++) totalBytes += String(files[i].content || '').length;
    return {
      id: p.id || ('skill-' + slug + '-' + randomId('').slice(1, 5)),
      slug: slug,
      name: String(p.name || slug).trim() || slug,
      version: String(p.version || '1.0.0').trim() || '1.0.0',
      description: String(p.description || '').trim(),
      tags: Array.isArray(p.tags) ? p.tags.map(function (t) { return String(t).trim(); }).filter(Boolean) : [],
      files: files,
      hash: computeSkillHash(files),
      totalBytes: totalBytes,
      updatedAt: p.updatedAt || new Date().toISOString(),
      syncMap: p.syncMap && typeof p.syncMap === 'object' ? deepClone(p.syncMap) : {}
    };
  }

  function createCleanState() {
    if (global.MCPRelayMockData && typeof global.MCPRelayMockData.createEmptyState === 'function') {
      return global.MCPRelayMockData.createEmptyState();
    }
    return {
      version: 2,
      activeServerId: null,
      servers: [],
      mcps: [],
      skills: [],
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
      skills: Array.isArray(raw.skills) ? raw.skills : (base.skills || []),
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
        skills: deepClone(state.skills || []),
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
      if (!Array.isArray(parsed.servers) && !Array.isArray(parsed.mcps) && !Array.isArray(parsed.skills) && (!parsed.settings || typeof parsed.settings !== 'object')) {
        throw new Error('配置中缺少 servers、mcps、skills 或 settings 字段');
      }

      var next = normalizeState({
        activeServerId: parsed.activeServerId || state.activeServerId,
        servers: Array.isArray(parsed.servers) ? parsed.servers.map(createServerObject) : state.servers,
        mcps: Array.isArray(parsed.mcps) ? parsed.mcps : state.mcps,
        skills: Array.isArray(parsed.skills) ? parsed.skills.map(createSkillObject) : (state.skills || []),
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

    addSkill: function (skillPartial) {
      var created = createSkillObject(skillPartial);
      if (!Array.isArray(state.skills)) state.skills = [];
      var existingIdx = state.skills.findIndex(function (s) { return s.slug === created.slug; });
      if (existingIdx !== -1) {
        var prev = state.skills[existingIdx];
        created.id = prev.id;
        created.syncMap = Object.assign({}, prev.syncMap || {}, created.syncMap || {});
        state.skills[existingIdx] = created;
      } else {
        state.skills.unshift(created);
      }
      notify();
      return created;
    },

    updateSkill: function (skillId, patch) {
      if (!Array.isArray(state.skills)) return null;
      var idx = state.skills.findIndex(function (s) { return s.id === skillId || s.slug === skillId; });
      if (idx === -1) return null;
      var cur = state.skills[idx];
      var merged = Object.assign({}, cur, patch || {});
      if (patch && Array.isArray(patch.files)) {
        merged.hash = computeSkillHash(patch.files);
        var total = 0;
        for (var i = 0; i < patch.files.length; i++) total += String(patch.files[i].content || '').length;
        merged.totalBytes = total;
      }
      merged.updatedAt = new Date().toISOString();
      state.skills[idx] = merged;
      notify();
      return merged;
    },

    deleteSkill: function (skillId) {
      if (!Array.isArray(state.skills)) return;
      state.skills = state.skills.filter(function (s) { return s.id !== skillId && s.slug !== skillId; });
      notify();
    },

    upsertSkillSync: function (skillId, machineId, syncEntry) {
      if (!Array.isArray(state.skills)) return null;
      var idx = state.skills.findIndex(function (s) { return s.id === skillId || s.slug === skillId; });
      if (idx === -1) return null;
      var cur = state.skills[idx];
      var nextMap = Object.assign({}, cur.syncMap || {});
      if (syncEntry === null) {
        delete nextMap[machineId];
      } else {
        nextMap[machineId] = Object.assign({}, nextMap[machineId] || {}, syncEntry);
      }
      state.skills[idx] = Object.assign({}, cur, { syncMap: nextMap });
      notify();
      return state.skills[idx];
    },

    computeSkillHash: computeSkillHash,

    resetDemoData: function () {
      return store.loadDemoData();
    },

    applyAppearance: applyAppearance
  };

  global.MCPRelay.store = store;
})(window);
