(function () {
  'use strict';

  if (typeof window === 'undefined') return;
  window.MCPRelay = window.MCPRelay || {};

  var STYLE_ID = 'page-servers-styles';
  var activeController = null;

  var EDITABLE_FIELDS = [
    'name',
    'env',
    'region',
    'description',
    'host',
    'sshPort',
    'sshUser',
    'authType',
    'sshPrivateKey',
    'sshPassword',
    'sshPassphrase',
    'bastionEnabled',
    'bastionHost',
    'bastionPort',
    'bastionUser',
    'connectTimeoutMs',
    'gatewayProtocol',
    'gatewayPort',
    'token',
    'corsEnabled',
    'customHeaders',
    'deployRoot',
    'processManager',
    'nodePath',
    'pythonPath',
    'uvPath',
    'globalEnv',
    'bootstrapMethod'
  ];

  var NUMERIC_FIELDS = {
    sshPort: true,
    bastionPort: true,
    connectTimeoutMs: true,
    gatewayPort: true
  };

  var BOOLEAN_FIELDS = {
    bastionEnabled: true,
    corsEnabled: true
  };

  var ENV_OPTIONS = ['PROD', 'STAGING', 'DEV', 'CUSTOM'];

  var PROCESS_MANAGERS = [
    { value: 'systemd', label: 'systemd (Linux 服务推荐)' },
    { value: 'pm2', label: 'PM2 (Node 进程托管)' },
    { value: 'docker', label: 'Docker Container' },
    { value: 'agent-supervisor', label: 'Agent 内置 Supervisor' }
  ];

  var BOOTSTRAP_METHODS = [
    { id: 'systemd', label: 'Systemd 一键脚本', icon: 'terminal', filename: 'bootstrap-systemd.sh' },
    { id: 'docker', label: 'Docker 容器', icon: 'deployed_code', filename: 'bootstrap-docker.sh' },
    { id: 'ssh-bridge', label: '本地 SSH Bridge', icon: 'cable', filename: 'bootstrap-ssh-bridge.sh' }
  ];

  var DEFAULT_DIAG_TEMPLATE = [
    { id: 'tcp', label: 'TCP 网关可达性', status: 'pending', latencyMs: null, detail: '等待检测' },
    { id: 'ssh', label: 'SSH 协议握手与指纹', status: 'pending', latencyMs: null, detail: '等待检测' },
    { id: 'auth', label: 'Bearer Token 鉴权', status: 'pending', latencyMs: null, detail: '等待检测' },
    { id: 'runtime', label: '远端运行时探测', status: 'pending', latencyMs: null, detail: '等待检测' },
    { id: 'daemon', label: 'MCP Relay Agent & Bridge', status: 'pending', latencyMs: null, detail: '等待检测' }
  ];

  var REMEDIATION_MAP = {
    tcp: '检查远端防火墙/安全组是否放行网关端口，并确认 Host 与端口正确；本地联调请确认协议为 http 且 agent/server.mjs 已启动。',
    ssh: '核对 SSH 端口、用户名与密钥/密码凭据；若需跳板机中转，请展开并启用 Bastion 配置，或检查本地 SSH Bridge 服务。',
    auth: '确认 Bearer Token 与远端 MCP_RELAY_TOKEN 完全一致；浏览器直连 Live 模式时请确认远端已开启 CORS 允许来源。',
    runtime: '远端缺少必要运行时（建议 Node.js >= 18、Python 3.10+ 或 uv），可在目标机安装或修正部署环境中的可执行路径。',
    storage: '确认 deployRoot 目录存在且运行用户具备读写权限，建议至少预留 2 GB 可用磁盘空间。',
    daemon: '该节点尚未运行 mcp-relay-agent 或桥接模块异常，请使用上方「远程节点初始化」脚本完成安装/重启后重新检测。'
  };

  var PRESET_TEMPLATES = [
    {
      id: 'bare-vps',
      title: 'Linux VPS (全新裸机)',
      badge: 'Bare 裸机',
      badgeTone: 'amber',
      icon: 'dns',
      summary: '全新 Ubuntu / Debian / Rocky 主机，创建后一键生成并执行 Bootstrap 初始化脚本',
      autoTest: false,
      scrollToBootstrap: true,
      defaults: function (existingServers, ui) {
        return {
          name: uniqueServerName('vps-node', existingServers),
          env: 'PROD',
          region: 'ap-southeast-1 (新加坡)',
          description: '全新 Linux VPS 裸机节点，待初始化 mcp-relay-agent',
          host: '203.0.113.20',
          sshPort: 22,
          sshUser: 'root',
          authType: 'key',
          sshPrivateKey: '',
          sshPassword: '',
          sshPassphrase: '',
          bastionEnabled: false,
          bastionHost: '',
          bastionPort: 22,
          bastionUser: 'jump',
          connectTimeoutMs: 8000,
          gatewayProtocol: 'https',
          gatewayPort: 8443,
          token: genToken(ui, 'mcpr_live_'),
          corsEnabled: true,
          customHeaders: '',
          deployRoot: '/opt/mcp-relay',
          processManager: 'systemd',
          nodePath: '/usr/local/bin/node',
          pythonPath: '/usr/bin/python3',
          uvPath: '/root/.local/bin/uv',
          globalEnv: 'NODE_ENV=production\nLOG_LEVEL=info',
          agentState: 'bare',
          agentVersion: '',
          bootstrapMethod: 'systemd',
          latencyMs: null,
          runtimes: {},
          diskFreeGb: null,
          lastCheckedAt: null,
          lastDiagnostics: []
        };
      }
    },
    {
      id: 'existing-agent',
      title: '已部署 Agent 节点 (直连测试)',
      badge: '直连 Agent',
      badgeTone: 'cyan',
      icon: 'cloud_done',
      summary: '远端已运行 mcp-relay-agent，填入网关地址与 Token 后直接握手并同步已托管 MCP',
      autoTest: true,
      scrollToBootstrap: false,
      defaults: function (existingServers, ui) {
        return {
          name: uniqueServerName('remote-agent', existingServers),
          env: 'STAGING',
          region: 'ap-east-1 (香港)',
          description: '已部署 mcp-relay-agent 的远端独立网关节点',
          host: '10.0.8.24',
          sshPort: 22,
          sshUser: 'ubuntu',
          authType: 'key',
          sshPrivateKey: '',
          sshPassword: '',
          sshPassphrase: '',
          bastionEnabled: false,
          bastionHost: '',
          bastionPort: 22,
          bastionUser: 'jump',
          connectTimeoutMs: 8000,
          gatewayProtocol: 'https',
          gatewayPort: 8443,
          token: genToken(ui, 'mcpr_stg_'),
          corsEnabled: true,
          customHeaders: 'X-Relay-Env: staging',
          deployRoot: '/opt/mcp-relay',
          processManager: 'systemd',
          nodePath: '/usr/local/bin/node',
          pythonPath: '/usr/bin/python3',
          uvPath: '/home/ubuntu/.local/bin/uv',
          globalEnv: 'NODE_ENV=staging\nLOG_LEVEL=info',
          agentState: 'bare',
          agentVersion: '',
          bootstrapMethod: 'systemd',
          latencyMs: null,
          runtimes: {},
          diskFreeGb: null,
          lastCheckedAt: null,
          lastDiagnostics: []
        };
      }
    },
    {
      id: 'local-agent',
      title: '本地测试节点 (127.0.0.1:8443)',
      badge: '1-Click 联调',
      badgeTone: 'emerald',
      icon: 'laptop_mac',
      summary: '直连本机 agent/server.mjs（HTTP 127.0.0.1:8443），开启 Live 模式即可实测真实部署与调用',
      autoTest: true,
      scrollToBootstrap: false,
      defaults: function (existingServers) {
        return {
          name: uniqueServerName('local-agent-dev', existingServers),
          env: 'DEV',
          region: 'localhost (本机联调)',
          description: '本地 mcp-relay-agent 联调测试节点（对应 agent/server.mjs）',
          host: '127.0.0.1',
          sshPort: 22,
          sshUser: 'local',
          authType: 'agent',
          sshPrivateKey: '',
          sshPassword: '',
          sshPassphrase: '',
          bastionEnabled: false,
          bastionHost: '',
          bastionPort: 22,
          bastionUser: 'jump',
          connectTimeoutMs: 5000,
          gatewayProtocol: 'http',
          gatewayPort: 8443,
          token: 'mcpr_local_dev_token',
          corsEnabled: true,
          customHeaders: '',
          deployRoot: '/tmp/mcp-relay',
          processManager: 'agent-supervisor',
          nodePath: 'node',
          pythonPath: 'python3',
          uvPath: 'uv',
          globalEnv: 'NODE_ENV=development\nLOG_LEVEL=debug',
          agentState: 'bare',
          agentVersion: '',
          bootstrapMethod: 'systemd',
          latencyMs: null,
          runtimes: {},
          diskFreeGb: null,
          lastCheckedAt: null,
          lastDiagnostics: []
        };
      }
    }
  ];

  // ---------------- Utility Helpers ----------------

  function esc(str) {
    if (window.MCPRelay && window.MCPRelay.ui && typeof window.MCPRelay.ui.escapeHtml === 'function') {
      return window.MCPRelay.ui.escapeHtml(str == null ? '' : String(str));
    }
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function genToken(ui, prefix) {
    var p = prefix || 'mcpr_live_';
    if (ui && typeof ui.generateToken === 'function') {
      return ui.generateToken(p);
    }
    if (window.MCPRelay && window.MCPRelay.ui && typeof window.MCPRelay.ui.generateToken === 'function') {
      return window.MCPRelay.ui.generateToken(p);
    }
    var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var out = p;
    for (var i = 0; i < 28; i++) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  }

  function formatRelTime(ui, iso) {
    if (!iso) return '尚未检测';
    if (ui && typeof ui.formatRelativeTime === 'function') {
      try {
        return ui.formatRelativeTime(iso);
      } catch (_) {}
    }
    var diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (isNaN(diffSec)) return '未知';
    if (diffSec < 10) return '刚刚';
    if (diffSec < 60) return diffSec + ' 秒前';
    if (diffSec < 3600) return Math.floor(diffSec / 60) + ' 分钟前';
    if (diffSec < 86400) return Math.floor(diffSec / 3600) + ' 小时前';
    return Math.floor(diffSec / 86400) + ' 天前';
  }

  function formatClockNow() {
    var d = new Date();
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  function safeToast(ui, msg, type, duration) {
    if (ui && typeof ui.toast === 'function') {
      ui.toast(msg, type || 'info', duration || 3200);
    }
  }

  function safeCopy(ui, text, label) {
    if (ui && typeof ui.copyText === 'function') {
      return ui.copyText(text, label || '已复制');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () {
        safeToast(ui, label || '已复制', 'success');
        return true;
      }).catch(function () {
        safeToast(ui, '复制失败，请手动复制', 'error');
        return false;
      });
    }
    safeToast(ui, '当前环境不支持剪贴板 API', 'warning');
    return Promise.resolve(false);
  }

  function safeConfirm(ui, opts) {
    if (ui && typeof ui.confirm === 'function') {
      return ui.confirm(opts);
    }
    return Promise.resolve(window.confirm((opts.title ? opts.title + '\n\n' : '') + (opts.message || '')));
  }

  function uniqueServerName(base, servers) {
    var list = servers || [];
    var taken = {};
    for (var i = 0; i < list.length; i++) {
      taken[String(list[i].name || '').toLowerCase()] = true;
    }
    if (!taken[base.toLowerCase()]) return base;
    for (var n = 2; n < 999; n++) {
      var candidate = base + '-' + (n < 10 ? '0' + n : n);
      if (!taken[candidate.toLowerCase()]) return candidate;
    }
    return base + '-' + Date.now();
  }

  function getGatewayBaseUrl(adapter, server) {
    if (adapter && typeof adapter.getServerGatewayBaseUrl === 'function') {
      try {
        var res = adapter.getServerGatewayBaseUrl(server);
        if (res) return res;
      } catch (_) {}
    }
    var proto = (server && server.gatewayProtocol) || 'https';
    var host = (server && server.host && String(server.host).trim()) || '<host>';
    var port = (server && server.gatewayPort) || 8443;
    return proto + '://' + host + ':' + port;
  }

  function getMcpExposedUrl(adapter, server, slug) {
    if (adapter && typeof adapter.getMcpExposedUrl === 'function') {
      try {
        var res = adapter.getMcpExposedUrl(server, slug);
        if (res) return res;
      } catch (_) {}
    }
    return getGatewayBaseUrl(adapter, server) + '/mcp/' + (slug || 'server');
  }

  function getBootstrapScript(adapter, server, method) {
    var m = method || (server && server.bootstrapMethod) || 'systemd';
    if (adapter && typeof adapter.generateBootstrapScript === 'function') {
      try {
        var out = adapter.generateBootstrapScript(server, m);
        if (out && String(out).trim()) return String(out);
      } catch (_) {}
    }
    var name = (server && server.name) || 'mcp-node';
    var host = (server && server.host) || '<your-server-ip>';
    var sshPort = (server && server.sshPort) || 22;
    var sshUser = (server && server.sshUser) || 'root';
    var port = (server && server.gatewayPort) || 8443;
    var token = (server && server.token) || '<YOUR_BEARER_TOKEN>';
    var root = (server && server.deployRoot) || '/opt/mcp-relay';
    var cors = server && server.corsEnabled === false ? '' : '*';

    if (m === 'docker') {
      return [
        '# 在目标服务器运行 mcp-relay-agent Docker 容器',
        'docker run -d --name mcp-relay-agent --restart unless-stopped \\',
        '  -p ' + port + ':' + port + ' \\',
        '  -v ' + root + ':' + root + ' \\',
        '  -e MCP_RELAY_NODE_NAME="' + name + '" \\',
        '  -e MCP_RELAY_PORT="' + port + '" \\',
        '  -e MCP_RELAY_TOKEN="' + token + '" \\',
        '  -e MCP_RELAY_DEPLOY_ROOT="' + root + '" \\',
        '  -e MCP_RELAY_CORS_ORIGIN="' + (cors || 'none') + '" \\',
        '  ghcr.io/mcp-relay/agent:latest'
      ].join('\n');
    }
    if (m === 'ssh-bridge') {
      return [
        '# 通过本地 SSH 端口转发建立安全网关通道（免公网暴露网关端口）',
        'ssh -N -p ' + sshPort + ' -L ' + port + ':127.0.0.1:' + port + ' ' + sshUser + '@' + host + ' \\',
        '  -o ServerAliveInterval=30 \\',
        '  -o ExitOnForwardFailure=yes',
        '',
        '# 远端若尚未启动 agent，可先在目标机执行：',
        'MCP_RELAY_PORT=' + port + ' MCP_RELAY_TOKEN="' + token + '" \\',
        '  MCP_RELAY_DEPLOY_ROOT="' + root + '" MCP_RELAY_CORS_ORIGIN="' + (cors || '*') + '" \\',
        '  node ' + root + '/agent/server.mjs'
      ].join('\n');
    }
    return [
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      '# 一键安装并启动 mcp-relay-agent (Systemd 托管 + stdio->HTTP/SSE 协议桥接)',
      'curl -fsSL https://get.mcprelay.dev/bootstrap.sh | sudo bash -s -- \\',
      '  --node-name "' + name + '" \\',
      '  --gateway-port ' + port + ' \\',
      '  --token "' + token + '" \\',
      '  --deploy-root "' + root + '" \\',
      '  --cors-origin "' + (cors || 'none') + '" \\',
      '  --systemd-enable'
    ].join('\n');
  }

  function getStatusMeta(agentState) {
    switch (agentState) {
      case 'ready':
        return { label: 'Agent Ready', short: 'Ready', badge: 'wb-badge-emerald', tone: 'emerald', dot: 'emerald' };
      case 'bare':
        return { label: '未初始化 Bare', short: 'Bare', badge: 'wb-badge-amber', tone: 'amber', dot: 'amber' };
      case 'degraded':
        return { label: '告警', short: '告警', badge: 'wb-badge-amber', tone: 'amber', dot: 'amber' };
      case 'offline':
      default:
        return { label: '离线', short: '离线', badge: 'wb-badge-rose', tone: 'rose', dot: 'rose' };
    }
  }

  function getEnvClass(env) {
    switch (String(env || '').toUpperCase()) {
      case 'PROD':
        return 'srv-env-prod';
      case 'STAGING':
        return 'srv-env-staging';
      case 'DEV':
        return 'srv-env-dev';
      default:
        return 'srv-env-custom';
    }
  }

  function getLatencyClass(latencyMs, agentState) {
    if (agentState === 'offline' || latencyMs == null || isNaN(Number(latencyMs))) {
      return 'srv-lat-offline';
    }
    var ms = Number(latencyMs);
    if (ms <= 80) return 'srv-lat-fast';
    if (ms <= 220) return 'srv-lat-mid';
    return 'srv-lat-slow';
  }

  function summarizePrivateKey(keyText) {
    var trimmed = String(keyText || '').trim();
    if (!trimmed) {
      return { empty: true, label: '未配置私钥', type: 'None', lines: 0, bytes: 0 };
    }
    var type = 'PEM Key';
    if (/OPENSSH PRIVATE KEY/i.test(trimmed)) type = 'OpenSSH Key';
    else if (/RSA PRIVATE KEY/i.test(trimmed)) type = 'RSA Key';
    else if (/EC PRIVATE KEY/i.test(trimmed)) type = 'ECDSA Key';
    else if (/ED25519/i.test(trimmed)) type = 'Ed25519 Key';
    var lines = trimmed.split(/\r?\n/).length;
    var bytes = trimmed.length;
    // Quick deterministic visual fingerprint snippet (non-secret display helper)
    var hash = 2166136261;
    for (var i = 0; i < trimmed.length; i++) {
      hash ^= trimmed.charCodeAt(i);
      hash = (hash * 16777619) >>> 0;
    }
    var fp = 'FP:' + hash.toString(16).padStart(8, '0').toUpperCase();
    return {
      empty: false,
      label: type + ' · ' + lines + ' 行 · ' + bytes + ' B',
      type: type,
      fingerprint: fp,
      lines: lines,
      bytes: bytes
    };
  }

  function downloadTextFile(filename, content) {
    try {
      var blob = new Blob([content], { type: 'text/x-shellscript;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);
      return true;
    } catch (_) {
      return false;
    }
  }

  function isValidHost(host) {
    var h = String(host || '').trim();
    if (!h || h.length > 253) return false;
    if (/\s/.test(h)) return false;
    // Allow IPv4, bracketed IPv6, localhost, or standard domain/hostname
    if (/^\[?[0-9a-fA-F:]+\]?$/.test(h) && h.indexOf(':') !== -1) return true;
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(h)) {
      var parts = h.split('.');
      for (var i = 0; i < parts.length; i++) {
        var n = Number(parts[i]);
        if (n < 0 || n > 255) return false;
      }
      return true;
    }
    return /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(h);
  }

  function isValidPort(val) {
    if (val === '' || val === null || val === undefined) return false;
    var n = Number(val);
    return Number.isInteger(n) && n >= 1 && n <= 65535;
  }

  function validateServerForDiagnostics(server) {
    var errors = [];
    var host = String(server.host || '').trim();
    var gwPortValid = isValidPort(server.gatewayPort);
    var sshPortValid = isValidPort(server.sshPort);
    var token = String(server.token || '').trim();

    if (!host) {
      errors.push({ step: 'tcp', field: 'host', message: 'Host / IP 不能为空' });
    } else if (!isValidHost(host)) {
      errors.push({ step: 'tcp', field: 'host', message: 'Host / IP 格式不合法："' + host + '"' });
    }

    if (!gwPortValid) {
      errors.push({ step: 'tcp', field: 'gatewayPort', message: '网关端口必须为 1–65535 之间的整数' });
    }

    if (!sshPortValid) {
      errors.push({ step: 'ssh', field: 'sshPort', message: 'SSH 端口必须为 1–65535 之间的整数' });
    }

    if (server.bastionEnabled) {
      if (!isValidHost(server.bastionHost)) {
        errors.push({ step: 'ssh', field: 'bastionHost', message: '已启用跳板机，但 Bastion Host 为空或非法' });
      }
      if (!isValidPort(server.bastionPort)) {
        errors.push({ step: 'ssh', field: 'bastionPort', message: '跳板机端口必须为 1–65535 之间的整数' });
      }
    }

    if (!token) {
      errors.push({ step: 'auth', field: 'token', message: 'Bearer Token 不能为空' });
    } else if (token.length < 6) {
      errors.push({ step: 'auth', field: 'token', message: 'Bearer Token 长度过短（至少 6 位字符）' });
    }

    if (errors.length === 0) {
      return { valid: true, errors: [], checks: null };
    }

    var byStep = {};
    for (var i = 0; i < errors.length; i++) {
      var e = errors[i];
      byStep[e.step] = byStep[e.step] ? byStep[e.step] + '；' + e.message : e.message;
    }

    var checks = [
      {
        id: 'tcp',
        label: 'TCP 网关可达性',
        status: byStep.tcp ? 'fail' : 'warn',
        latencyMs: 0,
        detail: byStep.tcp || '前置参数存在错误，已中止发起网络探测',
        remediation: byStep.tcp
          ? '请在「基础信息与 SSH 连接认证」和「MCP 统一网关与令牌」中填写合法的 Host IP/域名及 1–65535 网关端口。'
          : '修复下方校验失败的字段后重新点击「测试连接」。'
      },
      {
        id: 'ssh',
        label: 'SSH 协议握手与指纹',
        status: byStep.ssh ? 'fail' : 'warn',
        latencyMs: 0,
        detail: byStep.ssh || '等待合法基础连接参数后执行 SSH 校验',
        remediation: byStep.ssh
          ? '请修正 SSH 端口（默认 22）或检查跳板机 Bastion Host/Port 配置。'
          : ''
      },
      {
        id: 'auth',
        label: 'Bearer Token 鉴权',
        status: byStep.auth ? 'fail' : 'warn',
        latencyMs: 0,
        detail: byStep.auth || '等待前置连通性通过后校验令牌',
        remediation: byStep.auth
          ? '请点击「随机生成 Token」或粘贴远端 mcp-relay-agent 配置的 Bearer Token。'
          : ''
      },
      {
        id: 'runtime',
        label: '远端运行时探测',
        status: 'warn',
        latencyMs: 0,
        detail: '因前置配置校验未通过而跳过',
        remediation: ''
      },
      {
        id: 'daemon',
        label: 'MCP Relay Agent & Bridge',
        status: 'warn',
        latencyMs: 0,
        detail: '因前置配置校验未通过而跳过',
        remediation: ''
      }
    ];

    return { valid: false, errors: errors, checks: checks };
  }

  function extractEditableData(server) {
    var data = {};
    for (var i = 0; i < EDITABLE_FIELDS.length; i++) {
      var k = EDITABLE_FIELDS[i];
      var val = server ? server[k] : undefined;
      if (BOOLEAN_FIELDS[k]) {
        data[k] = Boolean(val);
      } else if (NUMERIC_FIELDS[k]) {
        data[k] = val === '' || val === null || val === undefined ? '' : Number(val);
      } else {
        data[k] = val == null ? '' : String(val);
      }
    }
    if (!data.env) data.env = 'PROD';
    if (!data.authType) data.authType = 'key';
    if (!data.gatewayProtocol) data.gatewayProtocol = 'https';
    if (!data.processManager) data.processManager = 'systemd';
    if (!data.bootstrapMethod) data.bootstrapMethod = 'systemd';
    return data;
  }

  function isDraftDifferentFromServer(draftData, server) {
    if (!draftData || !server) return false;
    var base = extractEditableData(server);
    for (var i = 0; i < EDITABLE_FIELDS.length; i++) {
      var k = EDITABLE_FIELDS[i];
      var a = draftData[k];
      var b = base[k];
      if (NUMERIC_FIELDS[k]) {
        if (String(a === '' ? '' : Number(a)) !== String(b === '' ? '' : Number(b))) return true;
      } else if (BOOLEAN_FIELDS[k]) {
        if (Boolean(a) !== Boolean(b)) return true;
      } else {
        if (String(a == null ? '' : a) !== String(b == null ? '' : b)) return true;
      }
    }
    return false;
  }

  function normalizeDiagCheck(raw, idx) {
    if (!raw || typeof raw !== 'object') {
      var tpl = DEFAULT_DIAG_TEMPLATE[idx] || { id: 'step-' + idx, label: '检测步骤 ' + (idx + 1) };
      return {
        id: tpl.id,
        label: tpl.label,
        status: 'pending',
        latencyMs: null,
        detail: String(raw || ''),
        remediation: ''
      };
    }
    var st = String(raw.status || 'pending').toLowerCase();
    if (st === 'ok' || st === 'done' || st === 'success') st = 'pass';
    else if (st === 'error' || st === 'failed') st = 'fail';
    else if (st === 'warning' || st === 'skipped') st = 'warn';

    var id = raw.id || (DEFAULT_DIAG_TEMPLATE[idx] ? DEFAULT_DIAG_TEMPLATE[idx].id : 'step-' + idx);
    var remediation = raw.remediation || '';
    if (!remediation && (st === 'fail' || st === 'warn')) {
      remediation = REMEDIATION_MAP[id] || '';
    }
    return {
      id: id,
      label: raw.label || (DEFAULT_DIAG_TEMPLATE[idx] ? DEFAULT_DIAG_TEMPLATE[idx].label : id),
      status: st,
      latencyMs: raw.latencyMs != null ? raw.latencyMs : (raw.durationMs != null ? raw.durationMs : null),
      detail: raw.detail || raw.message || '',
      remediation: remediation
    };
  }

  function normalizeBootstrapStep(raw, idx) {
    if (typeof raw === 'string') {
      return { id: 'bs-' + idx, label: raw, status: 'running', detail: '', durationMs: null };
    }
    var st = String((raw && raw.status) || 'running').toLowerCase();
    if (st === 'pass' || st === 'ok' || st === 'success') st = 'done';
    else if (st === 'fail' || st === 'failed') st = 'error';
    return {
      id: (raw && raw.id) || ('bs-' + idx),
      label: (raw && (raw.label || raw.title || raw.name)) || ('初始化步骤 ' + (idx + 1)),
      status: st,
      detail: (raw && (raw.detail || raw.message)) || '',
      durationMs: raw && (raw.durationMs != null ? raw.durationMs : raw.latencyMs != null ? raw.latencyMs : null)
    };
  }

  // ---------------- Scoped Styles ----------------

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.srv-page {',
      '  display: flex;',
      '  gap: var(--gap, 16px);',
      '  align-items: flex-start;',
      '  width: 100%;',
      '  min-height: calc(100vh - 148px);',
      '  color: var(--text-primary, #F1F5F9);',
      '  font-family: var(--font-body, Inter, sans-serif);',
      '}',
      '/* Left Panel: Independent Servers List */',
      '.srv-master {',
      '  width: 320px;',
      '  flex: 0 0 320px;',
      '  position: sticky;',
      '  top: 0;',
      '  max-height: calc(100vh - 140px);',
      '  display: flex;',
      '  flex-direction: column;',
      '  background: var(--bg-card, #171A23);',
      '  border: 1px solid var(--border-default, rgba(255,255,255,0.08));',
      '  border-radius: var(--radius-lg, 8px);',
      '  overflow: hidden;',
      '}',
      '.srv-master-head {',
      '  padding: 12px;',
      '  border-bottom: 1px solid var(--border-subtle, rgba(255,255,255,0.05));',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '  background: var(--bg-chrome, #0B0D12);',
      '}',
      '.srv-search-wrap {',
      '  position: relative;',
      '  display: flex;',
      '  align-items: center;',
      '}',
      '.srv-search-wrap .material-symbols-outlined {',
      '  position: absolute;',
      '  left: 9px;',
      '  font-size: 16px;',
      '  color: var(--text-muted, #64748B);',
      '  pointer-events: none;',
      '}',
      '.srv-search-input {',
      '  width: 100%;',
      '  padding: 7px 28px 7px 31px;',
      '  font-size: 12.5px;',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--bg-inset, #080A0E);',
      '  border: 1px solid var(--border-default, rgba(255,255,255,0.08));',
      '  color: var(--text-primary, #F1F5F9);',
      '  outline: none;',
      '  transition: border-color 140ms ease, box-shadow 140ms ease;',
      '}',
      '.srv-search-input:focus {',
      '  border-color: var(--border-accent, rgba(34,211,238,0.45));',
      '  box-shadow: 0 0 0 2px var(--accent-soft, rgba(34,211,238,0.14));',
      '}',
      '.srv-search-clear {',
      '  position: absolute;',
      '  right: 6px;',
      '  background: transparent;',
      '  border: none;',
      '  color: var(--text-muted, #64748B);',
      '  cursor: pointer;',
      '  padding: 2px;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  border-radius: 4px;',
      '}',
      '.srv-search-clear:hover { color: var(--text-primary, #F1F5F9); }',
      '.srv-env-pills {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '  flex-wrap: wrap;',
      '}',
      '.srv-env-pill {',
      '  padding: 3px 9px;',
      '  border-radius: var(--radius-sm, 5px);',
      '  font-size: 11px;',
      '  font-weight: 500;',
      '  font-family: var(--font-mono, monospace);',
      '  background: var(--bg-card, #171A23);',
      '  color: var(--text-secondary, #94A3B8);',
      '  border: 1px solid var(--border-default, rgba(255,255,255,0.08));',
      '  cursor: pointer;',
      '  transition: all 140ms ease;',
      '}',
      '.srv-env-pill:hover { color: var(--text-primary, #F1F5F9); background: var(--bg-elevated, #1F2430); }',
      '.srv-env-pill.is-active {',
      '  background: var(--accent-soft, rgba(34,211,238,0.12));',
      '  color: var(--accent, #22D3EE);',
      '  border-color: var(--border-accent, rgba(34,211,238,0.38));',
      '}',
      '.srv-master-meta {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  font-size: 11px;',
      '  color: var(--text-muted, #64748B);',
      '  font-family: var(--font-mono, monospace);',
      '}',
      '.srv-batch-bar {',
      '  padding: 8px 12px;',
      '  background: var(--accent-soft, rgba(34,211,238,0.1));',
      '  border-bottom: 1px solid var(--border-accent, rgba(34,211,238,0.3));',
      '  font-size: 11.5px;',
      '  color: var(--accent, #22D3EE);',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 6px;',
      '}',
      '.srv-list-body {',
      '  flex: 1;',
      '  overflow-y: auto;',
      '  padding: 10px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 8px;',
      '}',
      '.srv-item {',
      '  width: 100%;',
      '  text-align: left;',
      '  padding: 11px 12px;',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--bg-inset, #080A0E);',
      '  border: 1px solid var(--border-subtle, rgba(255,255,255,0.06));',
      '  border-left: 3px solid transparent;',
      '  cursor: pointer;',
      '  transition: background 140ms ease, border-color 140ms ease;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 6px;',
      '  color: inherit;',
      '}',
      '.srv-item:hover {',
      '  background: var(--bg-elevated, #1F2430);',
      '  border-color: var(--border-default, rgba(255,255,255,0.1));',
      '  border-left-color: var(--border-accent, rgba(34,211,238,0.35));',
      '}',
      '.srv-item.is-selected {',
      '  background: var(--bg-elevated, #1F2430);',
      '  border-color: var(--border-default, rgba(255,255,255,0.12));',
      '  border-left: 3px solid var(--accent, #22D3EE);',
      '}',
      '.srv-item-top {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '}',
      '.srv-item-name-row {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '  min-width: 0;',
      '}',
      '.srv-item-name {',
      '  font-family: var(--font-display, Geist, sans-serif);',
      '  font-weight: 600;',
      '  font-size: 13.5px;',
      '  color: var(--text-primary, #F1F5F9);',
      '  white-space: nowrap;',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '}',
      '.srv-star {',
      '  color: var(--amber, #F59E0B);',
      '  font-size: 14px !important;',
      '  flex-shrink: 0;',
      '}',
      '.srv-dirty-dot {',
      '  width: 6px;',
      '  height: 6px;',
      '  border-radius: 9999px;',
      '  background: var(--amber, #F59E0B);',
      '  flex-shrink: 0;',
      '}',
      '.srv-item-tags {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '  flex-wrap: wrap;',
      '}',
      '.srv-env-tag {',
      '  font-family: var(--font-mono, monospace);',
      '  font-size: 10px;',
      '  font-weight: 600;',
      '  padding: 1px 6px;',
      '  border-radius: 4px;',
      '  letter-spacing: 0.02em;',
      '}',
      '.srv-env-prod { background: var(--rose-soft, rgba(244,63,94,0.14)); color: var(--rose, #F43F5E); border: 1px solid rgba(244,63,94,0.28); }',
      '.srv-env-staging { background: var(--amber-soft, rgba(245,158,11,0.14)); color: var(--amber, #F59E0B); border: 1px solid rgba(245,158,11,0.28); }',
      '.srv-env-dev { background: var(--violet-soft, rgba(167,139,250,0.14)); color: var(--violet, #A78BFA); border: 1px solid rgba(167,139,250,0.28); }',
      '.srv-env-custom { background: var(--accent-soft, rgba(34,211,238,0.12)); color: var(--accent, #22D3EE); border: 1px solid var(--border-accent, rgba(34,211,238,0.3)); }',
      '.srv-item-meta {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  font-family: var(--font-mono, monospace);',
      '  font-size: 11.5px;',
      '  font-variant-numeric: tabular-nums;',
      '  color: var(--text-secondary, #94A3B8);',
      '}',
      '.srv-item-host {',
      '  white-space: nowrap;',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '}',
      '.srv-item-stats {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  flex-shrink: 0;',
      '}',
      '.srv-lat-fast { color: var(--emerald, #10B981); }',
      '.srv-lat-mid { color: var(--amber, #F59E0B); }',
      '.srv-lat-slow { color: var(--rose, #F43F5E); }',
      '.srv-lat-offline { color: var(--text-muted, #64748B); }',
      '.srv-master-foot {',
      '  padding: 10px 12px;',
      '  border-top: 1px solid var(--border-subtle, rgba(255,255,255,0.06));',
      '  background: var(--bg-chrome, #0B0D12);',
      '}',
      '.srv-add-quick-btn {',
      '  width: 100%;',
      '  justify-content: center;',
      '  border-style: dashed !important;',
      '}',
      '/* Right Panel: Selected Server Detail Workspace */',
      '.srv-detail {',
      '  flex: 1;',
      '  min-width: 0;',
      '  container-type: inline-size;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: var(--gap, 16px);',
      '}',
      '.srv-node-header {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 12px;',
      '  padding: 14px 16px;',
      '  background: var(--bg-card, #171A23);',
      '  border: 1px solid var(--border-default, rgba(255,255,255,0.08));',
      '  border-radius: var(--radius-lg, 8px);',
      '}',
      '.srv-node-title-group {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 5px;',
      '  min-width: 0;',
      '}',
      '.srv-node-title-row {',
      '  display: flex;',
      '  align-items: center;',
      '  flex-wrap: wrap;',
      '  gap: 8px;',
      '}',
      '.srv-node-name {',
      '  margin: 0;',
      '  font-family: var(--font-display, Geist, sans-serif);',
      '  font-size: 19px;',
      '  font-weight: 700;',
      '  letter-spacing: -0.015em;',
      '  color: var(--text-primary, #F1F5F9);',
      '}',
      '.srv-node-sub {',
      '  display: flex;',
      '  align-items: center;',
      '  flex-wrap: wrap;',
      '  gap: 8px;',
      '  font-family: var(--font-mono, monospace);',
      '  font-size: 11.5px;',
      '  color: var(--text-secondary, #94A3B8);',
      '}',
      '.srv-sep { color: var(--text-muted, #64748B); }',
      '.srv-node-actions {',
      '  display: flex;',
      '  align-items: center;',
      '  flex-wrap: wrap;',
      '  gap: 8px;',
      '}',
      '/* Dirty State Banner */',
      '.srv-dirty-bar {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  flex-wrap: wrap;',
      '  gap: 10px;',
      '  padding: 10px 14px;',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--amber-soft, rgba(245,158,11,0.12));',
      '  border: 1px solid rgba(245,158,11,0.35);',
      '  font-size: 12.5px;',
      '  color: var(--text-primary, #F1F5F9);',
      '}',
      '.srv-dirty-bar.is-hidden { display: none; }',
      '.srv-dirty-bar-msg {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '}',
      '.srv-dirty-bar-msg .material-symbols-outlined { color: var(--amber, #F59E0B); font-size: 18px; }',
      '/* Two Column Grids */',
      '.srv-grid-2 {',
      '  display: grid;',
      '  grid-template-columns: repeat(2, minmax(0, 1fr));',
      '  gap: var(--gap, 16px);',
      '  align-items: start;',
      '}',
      '@container (max-width: 820px) {',
      '  .srv-grid-2 { grid-template-columns: 1fr; }',
      '}',
      '@media (max-width: 1260px) {',
      '  .srv-grid-2 { grid-template-columns: 1fr; }',
      '}',
      '@media (max-width: 1020px) {',
      '  .srv-page { flex-direction: column; }',
      '  .srv-master { width: 100%; flex: none; position: static; max-height: 320px; }',
      '}',
      '/* Cards & Forms */',
      '.srv-card {',
      '  background: var(--bg-card, #171A23);',
      '  border: 1px solid var(--border-default, rgba(255,255,255,0.08));',
      '  border-radius: var(--radius-lg, 8px);',
      '  overflow: hidden;',
      '  transition: border-color 180ms ease, box-shadow 180ms ease;',
      '}',
      '.srv-card.is-highlighted {',
      '  border-color: var(--accent, #22D3EE);',
      '  box-shadow: 0 0 0 2px var(--accent-soft, rgba(34,211,238,0.22));',
      '}',
      '.srv-card-head {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  flex-wrap: wrap;',
      '  gap: 10px;',
      '  padding: 12px 16px;',
      '  border-bottom: 1px solid var(--border-subtle, rgba(255,255,255,0.06));',
      '}',
      '.srv-card-title {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  font-family: var(--font-display, Geist, sans-serif);',
      '  font-size: 13.5px;',
      '  font-weight: 600;',
      '  color: var(--text-primary, #F1F5F9);',
      '  margin: 0;',
      '}',
      '.srv-card-title .material-symbols-outlined {',
      '  font-size: 18px;',
      '  color: var(--accent, #22D3EE);',
      '}',
      '.srv-card-body {',
      '  padding: var(--card-pad, 16px);',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 13px;',
      '}',
      '.srv-card-foot {',
      '  padding: 11px 16px;',
      '  border-top: 1px solid var(--border-subtle, rgba(255,255,255,0.06));',
      '  background: var(--bg-chrome, #0B0D12);',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  flex-wrap: wrap;',
      '  gap: 10px;',
      '}',
      '.srv-form-row {',
      '  display: grid;',
      '  gap: 10px;',
      '}',
      '.srv-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
      '.srv-cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }',
      '.srv-cols-2-1 { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); }',
      '.srv-cols-1-2 { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); }',
      '.srv-field {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 5px;',
      '  min-width: 0;',
      '}',
      '.srv-label-row {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '}',
      '.srv-label {',
      '  font-size: 11.5px;',
      '  font-weight: 500;',
      '  color: var(--text-secondary, #94A3B8);',
      '}',
      '.srv-hint {',
      '  font-size: 11px;',
      '  color: var(--text-muted, #64748B);',
      '}',
      '.srv-divider {',
      '  height: 1px;',
      '  background: var(--border-subtle, rgba(255,255,255,0.06));',
      '  margin: 2px 0;',
      '}',
      '.srv-subsection-title {',
      '  font-size: 11.5px;',
      '  font-weight: 600;',
      '  letter-spacing: 0.02em;',
      '  color: var(--text-secondary, #94A3B8);',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '}',
      '.srv-subsection-title .material-symbols-outlined { font-size: 15px; color: var(--accent, #22D3EE); }',
      '/* Segmented Control */',
      '.srv-segmented {',
      '  display: grid;',
      '  grid-auto-flow: column;',
      '  grid-auto-columns: 1fr;',
      '  padding: 2px;',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--bg-inset, #080A0E);',
      '  border: 1px solid var(--border-default, rgba(255,255,255,0.08));',
      '  gap: 2px;',
      '}',
      '.srv-seg-btn {',
      '  border: 1px solid transparent;',
      '  background: transparent;',
      '  color: var(--text-secondary, #94A3B8);',
      '  font-size: 12px;',
      '  font-weight: 500;',
      '  padding: 5px 8px;',
      '  border-radius: 4px;',
      '  cursor: pointer;',
      '  transition: all 140ms ease;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  gap: 5px;',
      '}',
      '.srv-seg-btn:hover { color: var(--text-primary, #F1F5F9); }',
      '.srv-seg-btn.is-active {',
      '  background: var(--bg-elevated, #1F2430);',
      '  color: var(--accent, #22D3EE);',
      '  border-color: var(--border-accent, rgba(34,211,238,0.32));',
      '}',
      '/* Secret / Key Input Group */',
      '.srv-input-group {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '}',
      '.srv-secret-wrap {',
      '  position: relative;',
      '  flex: 1;',
      '  min-width: 0;',
      '  display: flex;',
      '  align-items: center;',
      '}',
      '.srv-secret-wrap .wb-input {',
      '  width: 100%;',
      '  padding-right: 32px;',
      '}',
      '.srv-eye-btn {',
      '  position: absolute;',
      '  right: 6px;',
      '  background: transparent;',
      '  border: none;',
      '  color: var(--text-muted, #64748B);',
      '  cursor: pointer;',
      '  padding: 3px;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  border-radius: 4px;',
      '}',
      '.srv-eye-btn:hover { color: var(--text-primary, #F1F5F9); background: var(--bg-elevated, #1F2430); }',
      '.srv-key-masked-box {',
      '  padding: 10px 12px;',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--bg-inset, #080A0E);',
      '  border: 1px solid var(--border-default, rgba(255,255,255,0.08));',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  font-family: var(--font-mono, monospace);',
      '  font-size: 11.5px;',
      '  color: var(--text-secondary, #94A3B8);',
      '}',
      '.srv-key-masked-preview {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 3px;',
      '  min-width: 0;',
      '}',
      '.srv-key-dots {',
      '  color: var(--text-muted, #64748B);',
      '  letter-spacing: 1px;',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '  white-space: nowrap;',
      '}',
      '.srv-agent-callout {',
      '  padding: 10px 12px;',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--accent-soft, rgba(34,211,238,0.08));',
      '  border: 1px solid var(--border-accent, rgba(34,211,238,0.26));',
      '  display: flex;',
      '  align-items: flex-start;',
      '  gap: 9px;',
      '  font-size: 12px;',
      '  color: var(--text-secondary, #94A3B8);',
      '  line-height: 1.5;',
      '}',
      '.srv-agent-callout .material-symbols-outlined { color: var(--accent, #22D3EE); font-size: 18px; margin-top: 1px; }',
      '/* Custom Toggle Switch */',
      '.srv-switch-row {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 12px;',
      '  padding: 9px 12px;',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--bg-inset, #080A0E);',
      '  border: 1px solid var(--border-default, rgba(255,255,255,0.08));',
      '}',
      '.srv-toggle {',
      '  position: relative;',
      '  width: 34px;',
      '  height: 18px;',
      '  border-radius: 9999px;',
      '  background: var(--bg-elevated, #1F2430);',
      '  border: 1px solid var(--border-default, rgba(255,255,255,0.14));',
      '  cursor: pointer;',
      '  flex-shrink: 0;',
      '  transition: background 160ms ease, border-color 160ms ease;',
      '  padding: 0;',
      '}',
      '.srv-toggle::after {',
      '  content: "";',
      '  position: absolute;',
      '  top: 2px;',
      '  left: 2px;',
      '  width: 12px;',
      '  height: 12px;',
      '  border-radius: 9999px;',
      '  background: var(--text-secondary, #94A3B8);',
      '  transition: transform 160ms ease, background 160ms ease;',
      '}',
      '.srv-toggle.is-on {',
      '  background: var(--accent, #22D3EE);',
      '  border-color: var(--accent, #22D3EE);',
      '}',
      '.srv-toggle.is-on::after {',
      '  transform: translateX(16px);',
      '  background: var(--accent-fg, #061318);',
      '}',
      '/* Collapsible Bastion Section */',
      '.srv-collapse {',
      '  border: 1px solid var(--border-subtle, rgba(255,255,255,0.07));',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--bg-inset, #080A0E);',
      '  overflow: hidden;',
      '}',
      '.srv-collapse-trigger {',
      '  width: 100%;',
      '  background: transparent;',
      '  border: none;',
      '  padding: 9px 12px;',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  color: var(--text-secondary, #94A3B8);',
      '  font-size: 12px;',
      '  font-weight: 500;',
      '  cursor: pointer;',
      '  transition: background 140ms ease, color 140ms ease;',
      '}',
      '.srv-collapse-trigger:hover { background: var(--bg-elevated, #1F2430); color: var(--text-primary, #F1F5F9); }',
      '.srv-collapse-body {',
      '  padding: 12px;',
      '  border-top: 1px solid var(--border-subtle, rgba(255,255,255,0.06));',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '}',
      '.srv-collapse-body.is-closed { display: none; }',
      '/* Gateway Base URL Preview */',
      '.srv-url-preview {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  padding: 8px 11px;',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--bg-inset, #080A0E);',
      '  border: 1px solid var(--border-accent, rgba(34,211,238,0.24));',
      '  font-family: var(--font-mono, monospace);',
      '  font-size: 12px;',
      '}',
      '.srv-url-preview-text {',
      '  color: var(--accent, #22D3EE);',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '  white-space: nowrap;',
      '}',
      '/* Bootstrap Card */',
      '.srv-bare-callout {',
      '  padding: 12px 14px;',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--amber-soft, rgba(245,158,11,0.1));',
      '  border: 1px solid rgba(245,158,11,0.34);',
      '  display: flex;',
      '  align-items: flex-start;',
      '  gap: 10px;',
      '  font-size: 12.5px;',
      '  line-height: 1.55;',
      '}',
      '.srv-bare-callout .material-symbols-outlined { color: var(--amber, #F59E0B); font-size: 20px; margin-top: 1px; }',
      '.srv-bare-callout strong { color: var(--text-primary, #F1F5F9); }',
      '.srv-bare-callout p { margin: 3px 0 0; color: var(--text-secondary, #94A3B8); font-size: 12px; }',
      '.srv-runtime-pills {',
      '  display: flex;',
      '  align-items: center;',
      '  flex-wrap: wrap;',
      '  gap: 6px;',
      '}',
      '.srv-rt-pill {',
      '  font-family: var(--font-mono, monospace);',
      '  font-size: 11px;',
      '  padding: 2px 8px;',
      '  border-radius: 5px;',
      '  border: 1px solid var(--border-default, rgba(255,255,255,0.08));',
      '  background: var(--bg-inset, #080A0E);',
      '  color: var(--text-muted, #64748B);',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '}',
      '.srv-rt-pill.is-ok {',
      '  color: var(--emerald, #10B981);',
      '  border-color: rgba(16,185,129,0.28);',
      '  background: var(--emerald-soft, rgba(16,185,129,0.1));',
      '}',
      '.srv-rt-pill.is-bridge {',
      '  color: var(--violet, #A78BFA);',
      '  border-color: rgba(167,139,250,0.3);',
      '  background: var(--violet-soft, rgba(167,139,250,0.12));',
      '}',
      '.srv-method-tabs {',
      '  display: flex;',
      '  align-items: center;',
      '  flex-wrap: wrap;',
      '  gap: 6px;',
      '}',
      '.srv-method-tab {',
      '  padding: 6px 12px;',
      '  border-radius: var(--radius-md, 6px);',
      '  font-size: 12px;',
      '  font-weight: 500;',
      '  background: var(--bg-inset, #080A0E);',
      '  border: 1px solid var(--border-default, rgba(255,255,255,0.08));',
      '  color: var(--text-secondary, #94A3B8);',
      '  cursor: pointer;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  transition: all 140ms ease;',
      '}',
      '.srv-method-tab:hover { color: var(--text-primary, #F1F5F9); background: var(--bg-elevated, #1F2430); }',
      '.srv-method-tab.is-active {',
      '  background: var(--accent-soft, rgba(34,211,238,0.12));',
      '  color: var(--accent, #22D3EE);',
      '  border-color: var(--border-accent, rgba(34,211,238,0.38));',
      '}',
      '.srv-code-shell {',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--bg-inset, #080A0E);',
      '  border: 1px solid var(--border-default, rgba(255,255,255,0.08));',
      '  overflow: hidden;',
      '}',
      '.srv-code-toolbar {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  padding: 7px 12px;',
      '  border-bottom: 1px solid var(--border-subtle, rgba(255,255,255,0.06));',
      '  background: rgba(255,255,255,0.02);',
      '}',
      '.srv-code-filename {',
      '  font-family: var(--font-mono, monospace);',
      '  font-size: 11px;',
      '  color: var(--text-muted, #64748B);',
      '}',
      '.srv-code-pre {',
      '  margin: 0;',
      '  padding: 13px 14px;',
      '  font-family: var(--font-mono, monospace);',
      '  font-size: 12px;',
      '  line-height: 1.65;',
      '  color: var(--text-primary, #F1F5F9);',
      '  overflow-x: auto;',
      '  white-space: pre;',
      '}',
      '.srv-bootstrap-actions {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  flex-wrap: wrap;',
      '  gap: 10px;',
      '}',
      '.srv-step-list {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 7px;',
      '}',
      '.srv-bs-step {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  padding: 8px 11px;',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--bg-inset, #080A0E);',
      '  border: 1px solid var(--border-subtle, rgba(255,255,255,0.06));',
      '  font-size: 12px;',
      '}',
      '/* Diagnostics Card */',
      '.srv-diag-row {',
      '  padding: 10px 12px;',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--bg-inset, #080A0E);',
      '  border: 1px solid var(--border-subtle, rgba(255,255,255,0.06));',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 6px;',
      '}',
      '.srv-diag-row.is-fail { border-color: rgba(244,63,94,0.32); }',
      '.srv-diag-row.is-warn { border-color: rgba(245,158,11,0.3); }',
      '.srv-diag-main {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '}',
      '.srv-diag-left {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  min-width: 0;',
      '}',
      '.srv-diag-title {',
      '  font-size: 12.5px;',
      '  font-weight: 500;',
      '  color: var(--text-primary, #F1F5F9);',
      '}',
      '.srv-diag-right {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  flex-shrink: 0;',
      '  font-family: var(--font-mono, monospace);',
      '  font-size: 11px;',
      '  font-variant-numeric: tabular-nums;',
      '}',
      '.srv-diag-detail {',
      '  font-family: var(--font-mono, monospace);',
      '  font-size: 11.5px;',
      '  color: var(--text-secondary, #94A3B8);',
      '  padding-left: 26px;',
      '  word-break: break-word;',
      '}',
      '.srv-diag-tip {',
      '  margin-left: 26px;',
      '  padding: 6px 9px;',
      '  border-radius: 5px;',
      '  background: var(--amber-soft, rgba(245,158,11,0.1));',
      '  border-left: 2px solid var(--amber, #F59E0B);',
      '  font-size: 11.5px;',
      '  color: var(--text-secondary, #94A3B8);',
      '  line-height: 1.45;',
      '}',
      '.srv-diag-row.is-fail .srv-diag-tip {',
      '  background: var(--rose-soft, rgba(244,63,94,0.1));',
      '  border-left-color: var(--rose, #F43F5E);',
      '}',
      '/* Deployed MCPs Card */',
      '.srv-mcp-row {',
      '  padding: 10px 12px;',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--bg-inset, #080A0E);',
      '  border: 1px solid var(--border-subtle, rgba(255,255,255,0.06));',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  transition: border-color 140ms ease, background 140ms ease;',
      '}',
      '.srv-mcp-row:hover {',
      '  border-color: var(--border-accent, rgba(34,211,238,0.34));',
      '  background: var(--bg-elevated, #1F2430);',
      '}',
      '.srv-mcp-info {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 4px;',
      '  min-width: 0;',
      '  flex: 1;',
      '}',
      '.srv-mcp-top {',
      '  display: flex;',
      '  align-items: center;',
      '  flex-wrap: wrap;',
      '  gap: 7px;',
      '}',
      '.srv-mcp-name {',
      '  font-family: var(--font-mono, monospace);',
      '  font-size: 12.5px;',
      '  font-weight: 600;',
      '  color: var(--text-primary, #F1F5F9);',
      '}',
      '.srv-mcp-endpoint {',
      '  font-family: var(--font-mono, monospace);',
      '  font-size: 11px;',
      '  color: var(--text-muted, #64748B);',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '  white-space: nowrap;',
      '}',
      '.srv-mcp-actions {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  flex-shrink: 0;',
      '}',
      '/* Modal Styles */',
      '.srv-modal-presets {',
      '  display: grid;',
      '  grid-template-columns: repeat(3, minmax(0, 1fr));',
      '  gap: 10px;',
      '  margin-bottom: 14px;',
      '}',
      '@media (max-width: 640px) {',
      '  .srv-modal-presets { grid-template-columns: 1fr; }',
      '}',
      '.srv-preset-card {',
      '  text-align: left;',
      '  padding: 11px;',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--bg-inset, #080A0E);',
      '  border: 1px solid var(--border-default, rgba(255,255,255,0.08));',
      '  cursor: pointer;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 6px;',
      '  color: inherit;',
      '  transition: border-color 140ms ease, background 140ms ease;',
      '}',
      '.srv-preset-card:hover { background: var(--bg-elevated, #1F2430); }',
      '.srv-preset-card.is-selected {',
      '  background: var(--bg-elevated, #1F2430);',
      '  border-color: var(--accent, #22D3EE);',
      '  box-shadow: 0 0 0 1px var(--accent-soft, rgba(34,211,238,0.28));',
      '}',
      '.srv-preset-title {',
      '  font-family: var(--font-display, Geist, sans-serif);',
      '  font-size: 12.5px;',
      '  font-weight: 600;',
      '  color: var(--text-primary, #F1F5F9);',
      '}',
      '.srv-preset-desc {',
      '  font-size: 11px;',
      '  line-height: 1.45;',
      '  color: var(--text-muted, #64748B);',
      '}',
      '.srv-modal-form {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 11px;',
      '}',
      '.srv-modal-checks {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  gap: 16px;',
      '  padding: 8px 10px;',
      '  border-radius: var(--radius-md, 6px);',
      '  background: var(--bg-inset, #080A0E);',
      '  border: 1px solid var(--border-subtle, rgba(255,255,255,0.06));',
      '  font-size: 12px;',
      '  color: var(--text-secondary, #94A3B8);',
      '}',
      '.srv-checkbox-label {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  cursor: pointer;',
      '}',
      '.srv-modal-foot {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: flex-end;',
      '  gap: 8px;',
      '  margin-top: 6px;',
      '  padding-top: 12px;',
      '  border-top: 1px solid var(--border-subtle, rgba(255,255,255,0.06));',
      '}',
      '@keyframes srvSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }',
      '.srv-spin { display: inline-block; animation: srvSpin 0.9s linear infinite; }'
    ].join('\n');
    document.head.appendChild(style);
  }

  // ---------------- Create Server Modal ----------------

  function openCreateServerModal(ctx, onCreated, initialPresetId) {
    var ui = ctx.ui;
    var store = ctx.store;
    var initialPreset = PRESET_TEMPLATES.find(function (p) { return p.id === initialPresetId; }) || PRESET_TEMPLATES[0];
    if (!ui || typeof ui.openModal !== 'function') {
      // Fallback if modal helper unavailable
      var existing = (store.getState().servers) || [];
      var fallback = initialPreset.defaults(existing, ui);
      var createdFallback = store.addServer(fallback);
      if (onCreated) onCreated(createdFallback, { scrollToBootstrap: true, autoTest: false });
      return;
    }

    var state = store.getState();
    var servers = state.servers || [];
    var selectedPresetId = initialPreset.id;
    var formModel = initialPreset.defaults(servers, ui);
    var autoTest = initialPreset.autoTest;
    var makeDefault = servers.length === 0;

    ui.openModal({
      title: '新增独立服务器节点',
      subtitle: '每个节点拥有独立的 SSH 凭据、统一网关端口与 Bearer Token 隔离配置',
      width: 660,
      render: function (bodyEl, close) {
        function renderModalContent() {
          var presetCardsHtml = PRESET_TEMPLATES.map(function (p) {
            var active = p.id === selectedPresetId ? ' is-selected' : '';
            var toneClass = 'wb-badge-' + p.badgeTone;
            return (
              '<button type="button" class="srv-preset-card' + active + '" data-preset="' + esc(p.id) + '">' +
                '<div class="wb-row" style="justify-content:space-between;align-items:center;gap:6px;">' +
                  '<span class="material-symbols-outlined" style="font-size:18px;color:var(--accent);">' + esc(p.icon) + '</span>' +
                  '<span class="wb-badge ' + toneClass + '">' + esc(p.badge) + '</span>' +
                '</div>' +
                '<div class="srv-preset-title">' + esc(p.title) + '</div>' +
                '<div class="srv-preset-desc">' + esc(p.summary) + '</div>' +
              '</button>'
            );
          }).join('');

          var localHint = selectedPresetId === 'local-agent'
            ? '<div class="srv-agent-callout">' +
                '<span class="material-symbols-outlined">info</span>' +
                '<div>在本机终端运行 <code class="wb-mono">node agent/server.mjs --port 8443 --token mcpr_local_dev_token</code>，并在顶部切换为 <strong>Live Mode</strong> 即可一键直连实测真实部署与工具调用。</div>' +
              '</div>'
            : '';

          bodyEl.innerHTML =
            '<div class="srv-modal-presets">' + presetCardsHtml + '</div>' +
            localHint +
            '<form id="srv-create-form" class="srv-modal-form" autocomplete="off">' +
              '<div class="srv-form-row srv-cols-2-1">' +
                '<div class="srv-field">' +
                  '<label class="srv-label">节点名称 *</label>' +
                  '<input class="wb-input wb-mono" name="name" required placeholder="例如：prod-tokyo-01" value="' + esc(formModel.name) + '" />' +
                '</div>' +
                '<div class="srv-field">' +
                  '<label class="srv-label">环境标签</label>' +
                  '<select class="wb-select" name="env">' +
                    ENV_OPTIONS.map(function (ev) {
                      return '<option value="' + ev + '"' + (formModel.env === ev ? ' selected' : '') + '>' + ev + '</option>';
                    }).join('') +
                  '</select>' +
                '</div>' +
              '</div>' +
              '<div class="srv-form-row srv-cols-3">' +
                '<div class="srv-field" style="grid-column:span 1;">' +
                  '<label class="srv-label">网关协议</label>' +
                  '<select class="wb-select wb-mono" name="gatewayProtocol">' +
                    '<option value="https"' + (formModel.gatewayProtocol === 'https' ? ' selected' : '') + '>https://</option>' +
                    '<option value="http"' + (formModel.gatewayProtocol === 'http' ? ' selected' : '') + '>http://</option>' +
                  '</select>' +
                '</div>' +
                '<div class="srv-field">' +
                  '<label class="srv-label">Host / IP / 域名 *</label>' +
                  '<input class="wb-input wb-mono" name="host" required placeholder="103.x.x.x 或 127.0.0.1" value="' + esc(formModel.host) + '" />' +
                '</div>' +
                '<div class="srv-field">' +
                  '<label class="srv-label">网关端口 *</label>' +
                  '<input class="wb-input wb-mono" name="gatewayPort" type="number" min="1" max="65535" required value="' + esc(formModel.gatewayPort) + '" />' +
                '</div>' +
              '</div>' +
              '<div class="srv-form-row srv-cols-2">' +
                '<div class="srv-field">' +
                  '<label class="srv-label">区域 / 机房</label>' +
                  '<input class="wb-input" name="region" placeholder="例如：ap-east-1 (香港)" value="' + esc(formModel.region) + '" />' +
                '</div>' +
                '<div class="srv-field">' +
                  '<label class="srv-label">SSH 用户名与端口</label>' +
                  '<div class="srv-input-group">' +
                    '<input class="wb-input wb-mono" name="sshUser" style="flex:1;" placeholder="root" value="' + esc(formModel.sshUser) + '" />' +
                    '<input class="wb-input wb-mono" name="sshPort" type="number" min="1" max="65535" style="width:82px;" value="' + esc(formModel.sshPort) + '" />' +
                  '</div>' +
                '</div>' +
              '</div>' +
              '<div class="srv-field">' +
                '<label class="srv-label">节点备注</label>' +
                '<input class="wb-input" name="description" placeholder="说明该节点的用途、承载的 MCP 类别等" value="' + esc(formModel.description) + '" />' +
              '</div>' +
              '<div class="srv-field">' +
                '<div class="srv-label-row">' +
                  '<label class="srv-label">独立 Bearer Token *</label>' +
                  '<span class="srv-hint">用于管理 API (/api/*) 与 MCP 网关 (/mcp/*) 鉴权</span>' +
                '</div>' +
                '<div class="srv-input-group">' +
                  '<input class="wb-input wb-mono" name="token" style="flex:1;" required value="' + esc(formModel.token) + '" />' +
                  '<button type="button" class="wb-btn" id="srv-modal-gen-token">' +
                    '<span class="material-symbols-outlined" style="font-size:15px;">casino</span><span>随机生成</span>' +
                  '</button>' +
                '</div>' +
              '</div>' +
              '<div class="srv-modal-checks">' +
                '<label class="srv-checkbox-label">' +
                  '<input type="checkbox" name="autoTest"' + (autoTest ? ' checked' : '') + ' />' +
                  '<span>创建后立即执行 5 步连接诊断</span>' +
                '</label>' +
                '<label class="srv-checkbox-label">' +
                  '<input type="checkbox" name="makeDefault"' + (makeDefault ? ' checked' : '') + ' />' +
                  '<span>设为默认部署目标</span>' +
                '</label>' +
              '</div>' +
              '<div id="srv-modal-err" style="display:none;color:var(--rose);font-size:12px;"></div>' +
              '<div class="srv-modal-foot">' +
                '<button type="button" class="wb-btn wb-btn-ghost" id="srv-modal-cancel">取消</button>' +
                '<button type="submit" class="wb-btn wb-btn-primary">' +
                  '<span class="material-symbols-outlined" style="font-size:16px;">add</span><span>创建独立服务器</span>' +
                '</button>' +
              '</div>' +
            '</form>';

          bodyEl.querySelectorAll('.srv-preset-card').forEach(function (btn) {
            btn.addEventListener('click', function () {
              var pid = btn.getAttribute('data-preset');
              var found = PRESET_TEMPLATES.find(function (p) { return p.id === pid; });
              if (!found) return;
              selectedPresetId = found.id;
              formModel = found.defaults((store.getState().servers) || [], ui);
              autoTest = found.autoTest;
              renderModalContent();
            });
          });

          var form = bodyEl.querySelector('#srv-create-form');
          var genBtn = bodyEl.querySelector('#srv-modal-gen-token');
          var cancelBtn = bodyEl.querySelector('#srv-modal-cancel');
          var errEl = bodyEl.querySelector('#srv-modal-err');

          if (genBtn) {
            genBtn.addEventListener('click', function () {
              var envVal = form.elements.env.value;
              var prefix = envVal === 'PROD' ? 'mcpr_live_' : (envVal === 'DEV' ? 'mcpr_dev_' : 'mcpr_stg_');
              form.elements.token.value = genToken(ui, prefix);
              formModel.token = form.elements.token.value;
            });
          }

          if (cancelBtn) {
            cancelBtn.addEventListener('click', function () { close(); });
          }

          form.addEventListener('submit', function (ev) {
            ev.preventDefault();
            var name = String(form.elements.name.value || '').trim();
            var host = String(form.elements.host.value || '').trim();
            var gwPort = Number(form.elements.gatewayPort.value);
            var sshPort = Number(form.elements.sshPort.value || 22);
            var token = String(form.elements.token.value || '').trim();

            if (!name) {
              errEl.textContent = '请填写节点名称。';
              errEl.style.display = 'block';
              form.elements.name.focus();
              return;
            }
            if (!isValidHost(host)) {
              errEl.textContent = '请填写有效的 Host IP 或域名（不含空格）。';
              errEl.style.display = 'block';
              form.elements.host.focus();
              return;
            }
            if (!isValidPort(gwPort) || !isValidPort(sshPort)) {
              errEl.textContent = '网关端口与 SSH 端口必须在 1–65535 之间。';
              errEl.style.display = 'block';
              return;
            }
            if (token.length < 6) {
              errEl.textContent = 'Bearer Token 长度至少 6 位字符。';
              errEl.style.display = 'block';
              form.elements.token.focus();
              return;
            }

            var wantDefault = Boolean(form.elements.makeDefault.checked);
            var wantAutoTest = Boolean(form.elements.autoTest.checked);
            var presetObj = PRESET_TEMPLATES.find(function (p) { return p.id === selectedPresetId; });

            var payload = Object.assign({}, formModel, {
              name: name,
              env: form.elements.env.value || 'PROD',
              gatewayProtocol: form.elements.gatewayProtocol.value || 'https',
              host: host,
              gatewayPort: gwPort,
              sshUser: String(form.elements.sshUser.value || 'root').trim() || 'root',
              sshPort: sshPort,
              region: String(form.elements.region.value || '').trim(),
              description: String(form.elements.description.value || '').trim(),
              token: token,
              isDefault: wantDefault
            });

            if (wantDefault) {
              var currentServers = (store.getState().servers) || [];
              currentServers.forEach(function (s) {
                if (s.isDefault) store.updateServer(s.id, { isDefault: false });
              });
            }

            var created = store.addServer(payload);
            if (wantDefault && created && created.id && typeof store.setActiveServer === 'function') {
              store.setActiveServer(created.id);
            }

            close();
            safeToast(ui, '已新增独立服务器「' + created.name + '」', 'success');
            if (onCreated) {
              onCreated(created, {
                autoTest: wantAutoTest,
                scrollToBootstrap: Boolean(presetObj && presetObj.scrollToBootstrap && !wantAutoTest)
              });
            }
          });
        }

        renderModalContent();
      }
    });
  }

  // ---------------- Main Page Controller ----------------

  function createController(container, ctx) {
    var store = ctx.store;
    var adapter = ctx.adapter;
    var ui = ctx.ui;
    var destroyed = false;
    var autoSaveTimer = null;

    var initialState = store.getState();
    var lastStoreActiveServerId = initialState.activeServerId || null;

    var uiState = {
      selectedServerId: pickInitialServerId(initialState, ctx.routeParams),
      searchQuery: '',
      envFilter: 'ALL',
      drafts: {},                  // serverId -> { data, dirty }
      revealedSecrets: {},         // `${serverId}:${field}` -> boolean
      bastionExpanded: {},         // serverId -> boolean
      bootstrapMethodByServer: {}, // serverId -> 'systemd' | 'docker' | 'ssh-bridge'
      diagRunByServer: {},         // serverId -> { running, checks, rttMs, updatedAt, error }
      bootstrapRunByServer: {},    // serverId -> { running, steps, ok, error }
      batchHealth: { running: false, total: 0, completed: 0 },
      autoSave: false,
      lastAutoSavedText: '',
      renderedFormServerId: null
    };

    function pickInitialServerId(state, routeParams) {
      var list = (state && state.servers) || [];
      if (routeParams && routeParams.serverId) {
        if (list.some(function (s) { return s.id === routeParams.serverId; })) {
          return routeParams.serverId;
        }
      }
      if (state && state.activeServerId && list.some(function (s) { return s.id === state.activeServerId; })) {
        return state.activeServerId;
      }
      var def = list.find(function (s) { return s.isDefault; });
      if (def) return def.id;
      return list.length > 0 ? list[0].id : null;
    }

    function getServers() {
      return (store.getState().servers) || [];
    }

    function getMcps() {
      return (store.getState().mcps) || [];
    }

    function getSettings() {
      return (store.getState().settings) || {};
    }

    function getServerById(id) {
      return getServers().find(function (s) { return s.id === id; }) || null;
    }

    function ensureDraft(server) {
      if (!server) return null;
      var entry = uiState.drafts[server.id];
      if (!entry) {
        entry = {
          data: extractEditableData(server),
          dirty: false
        };
        uiState.drafts[server.id] = entry;
      }
      return entry;
    }

    function getEffectiveServer(server) {
      if (!server) return null;
      var entry = ensureDraft(server);
      return Object.assign({}, server, entry.data);
    }

    function isSecretRevealed(serverId, field) {
      var key = serverId + ':' + field;
      if (uiState.revealedSecrets[key] !== undefined) {
        return Boolean(uiState.revealedSecrets[key]);
      }
      var settings = getSettings();
      return settings.maskSecretsByDefault === false;
    }

    function toggleSecretReveal(serverId, field) {
      var key = serverId + ':' + field;
      uiState.revealedSecrets[key] = !isSecretRevealed(serverId, field);
    }

    function getBootstrapMethod(server) {
      if (!server) return 'systemd';
      if (uiState.bootstrapMethodByServer[server.id]) {
        return uiState.bootstrapMethodByServer[server.id];
      }
      var entry = ensureDraft(server);
      return (entry && entry.data.bootstrapMethod) || server.bootstrapMethod || 'systemd';
    }

    function updateDraftField(serverId, field, value) {
      var server = getServerById(serverId);
      if (!server) return;
      var entry = ensureDraft(server);
      if (BOOLEAN_FIELDS[field]) {
        entry.data[field] = Boolean(value);
      } else if (NUMERIC_FIELDS[field]) {
        entry.data[field] = value === '' ? '' : Number(value);
      } else {
        entry.data[field] = value;
      }
      entry.dirty = isDraftDifferentFromServer(entry.data, server);

      // Lightweight in-place updates without destroying focused inputs
      renderDirtyBar();
      syncCardFooterState();
      syncGatewayPreviewAndScript();
      syncLeftCardDirtyDot(serverId);

      if (field === 'name' || field === 'env' || field === 'region') {
        renderNodeHeader();
      }
      if (field === 'bastionEnabled' || field === 'bastionHost' || field === 'bastionPort' || field === 'bastionUser') {
        syncBastionPreview();
      }

      if (uiState.autoSave && entry.dirty) {
        clearTimeout(autoSaveTimer);
        autoSaveTimer = setTimeout(function () {
          if (!destroyed) {
            saveDraft(serverId, { silent: true });
          }
        }, 650);
      }
    }

    function saveDraft(serverId, opts) {
      var silent = opts && opts.silent;
      var server = getServerById(serverId);
      if (!server) return false;
      var entry = ensureDraft(server);
      var d = entry.data;

      var name = String(d.name || '').trim();
      if (!name) {
        if (!silent) safeToast(ui, '节点名称不能为空', 'error');
        return false;
      }
      if (!isValidPort(d.sshPort)) {
        if (!silent) safeToast(ui, 'SSH 端口必须是 1–65535 之间的整数', 'error');
        return false;
      }
      if (!isValidPort(d.gatewayPort)) {
        if (!silent) safeToast(ui, '网关端口必须是 1–65535 之间的整数', 'error');
        return false;
      }
      var timeoutMs = Number(d.connectTimeoutMs || 8000);
      if (isNaN(timeoutMs) || timeoutMs < 500 || timeoutMs > 120000) {
        if (!silent) safeToast(ui, '连接超时必须在 500–120000 ms 之间', 'error');
        return false;
      }
      if (d.bastionEnabled && !isValidPort(d.bastionPort)) {
        if (!silent) safeToast(ui, '跳板机端口必须是 1–65535 之间的整数', 'error');
        return false;
      }

      var patch = {
        name: name,
        env: d.env || 'PROD',
        region: String(d.region || '').trim(),
        description: String(d.description || '').trim(),
        host: String(d.host || '').trim(),
        sshPort: Number(d.sshPort),
        sshUser: String(d.sshUser || 'root').trim() || 'root',
        authType: d.authType || 'key',
        sshPrivateKey: String(d.sshPrivateKey || ''),
        sshPassword: String(d.sshPassword || ''),
        sshPassphrase: String(d.sshPassphrase || ''),
        bastionEnabled: Boolean(d.bastionEnabled),
        bastionHost: String(d.bastionHost || '').trim(),
        bastionPort: Number(d.bastionPort || 22),
        bastionUser: String(d.bastionUser || 'jump').trim() || 'jump',
        connectTimeoutMs: timeoutMs,
        gatewayProtocol: d.gatewayProtocol || 'https',
        gatewayPort: Number(d.gatewayPort),
        token: String(d.token || '').trim(),
        corsEnabled: Boolean(d.corsEnabled),
        customHeaders: String(d.customHeaders || '').trim(),
        deployRoot: String(d.deployRoot || '/opt/mcp-relay').trim() || '/opt/mcp-relay',
        processManager: d.processManager || 'systemd',
        nodePath: String(d.nodePath || '').trim(),
        pythonPath: String(d.pythonPath || '').trim(),
        uvPath: String(d.uvPath || '').trim(),
        globalEnv: String(d.globalEnv || ''),
        bootstrapMethod: d.bootstrapMethod || 'systemd'
      };

      var updated = store.updateServer(serverId, patch) || Object.assign({}, server, patch);
      entry.data = extractEditableData(updated);
      entry.dirty = false;

      if (silent) {
        uiState.lastAutoSavedText = '已自动保存 ' + formatClockNow();
      } else {
        uiState.lastAutoSavedText = '已保存 ' + formatClockNow();
        safeToast(ui, '服务器「' + updated.name + '」配置已保存', 'success');
      }

      renderLeftList();
      renderNodeHeader();
      renderDirtyBar();
      syncCardFooterState();
      syncGatewayPreviewAndScript();
      renderDeployedMcpsCard();
      return true;
    }

    function revertDraft(serverId) {
      var server = getServerById(serverId);
      if (!server) return;
      uiState.drafts[serverId] = {
        data: extractEditableData(server),
        dirty: false
      };
      uiState.bootstrapMethodByServer[serverId] = server.bootstrapMethod || 'systemd';
      uiState.renderedFormServerId = null;
      renderRightWorkspace();
      renderLeftList();
      safeToast(ui, '已还原为上次保存的配置', 'info');
    }

    // ---------------- Build Static Shell Skeleton Once ----------------

    container.innerHTML =
      '<div class="srv-page">' +
        '<aside class="srv-master" aria-label="独立服务器列表">' +
          '<div class="srv-master-head">' +
            '<div class="srv-search-wrap">' +
              '<span class="material-symbols-outlined">search</span>' +
              '<input id="srv-search-input" class="srv-search-input" type="text" placeholder="搜索节点名称、Host、区域或备注..." />' +
              '<button id="srv-search-clear" class="srv-search-clear" type="button" title="清空搜索" style="display:none;">' +
                '<span class="material-symbols-outlined" style="font-size:15px;">close</span>' +
              '</button>' +
            '</div>' +
            '<div id="srv-env-pills" class="srv-env-pills"></div>' +
            '<div id="srv-master-meta" class="srv-master-meta"></div>' +
          '</div>' +
          '<div id="srv-batch-bar" class="srv-batch-bar" style="display:none;"></div>' +
          '<div id="srv-list-body" class="srv-list-body"></div>' +
          '<div class="srv-master-foot">' +
            '<button id="srv-add-quick-btn" type="button" class="wb-btn wb-btn-sm srv-add-quick-btn">' +
              '<span class="material-symbols-outlined" style="font-size:16px;">dns</span>' +
              '<span>+ 新增独立服务器</span>' +
            '</button>' +
          '</div>' +
        '</aside>' +
        '<section class="srv-detail" aria-label="服务器配置工作区">' +
          '<div id="srv-detail-empty" style="display:none;"></div>' +
          '<div id="srv-detail-workspace" style="display:flex;flex-direction:column;gap:var(--gap,16px);">' +
            '<div id="srv-node-header"></div>' +
            '<div id="srv-dirty-bar" class="srv-dirty-bar is-hidden"></div>' +
            '<div id="srv-cards-top" class="srv-grid-2"></div>' +
            '<div id="srv-card-bootstrap"></div>' +
            '<div id="srv-cards-bottom" class="srv-grid-2">' +
              '<div id="srv-diag-slot"></div>' +
              '<div id="srv-mcps-slot"></div>' +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>';

    var els = {
      searchInput: container.querySelector('#srv-search-input'),
      searchClear: container.querySelector('#srv-search-clear'),
      envPills: container.querySelector('#srv-env-pills'),
      masterMeta: container.querySelector('#srv-master-meta'),
      batchBar: container.querySelector('#srv-batch-bar'),
      listBody: container.querySelector('#srv-list-body'),
      addQuickBtn: container.querySelector('#srv-add-quick-btn'),
      detailEmpty: container.querySelector('#srv-detail-empty'),
      detailWorkspace: container.querySelector('#srv-detail-workspace'),
      nodeHeader: container.querySelector('#srv-node-header'),
      dirtyBar: container.querySelector('#srv-dirty-bar'),
      cardsTop: container.querySelector('#srv-cards-top'),
      cardBootstrap: container.querySelector('#srv-card-bootstrap'),
      diagSlot: container.querySelector('#srv-diag-slot'),
      mcpsSlot: container.querySelector('#srv-mcps-slot')
    };

    // Bind static left panel listeners once
    els.searchInput.addEventListener('input', function () {
      uiState.searchQuery = els.searchInput.value;
      els.searchClear.style.display = uiState.searchQuery ? 'inline-flex' : 'none';
      renderLeftList();
    });

    els.searchClear.addEventListener('click', function () {
      uiState.searchQuery = '';
      els.searchInput.value = '';
      els.searchClear.style.display = 'none';
      els.searchInput.focus();
      renderLeftList();
    });

    els.addQuickBtn.addEventListener('click', function () {
      handleOpenCreateModal();
    });

    // Ctrl+S / Cmd+S shortcut to save current dirty draft
    function onKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 's') {
        if (!uiState.selectedServerId) return;
        var entry = uiState.drafts[uiState.selectedServerId];
        if (entry && entry.dirty) {
          e.preventDefault();
          saveDraft(uiState.selectedServerId);
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);

    // ---------------- Render Left Panel ----------------

    function renderEnvPills() {
      var servers = getServers();
      var hasCustom = servers.some(function (s) { return String(s.env || '').toUpperCase() === 'CUSTOM'; });
      var tabs = [
        { id: 'ALL', label: '全部' },
        { id: 'PROD', label: 'PROD' },
        { id: 'STAGING', label: 'STAGING' },
        { id: 'DEV', label: 'DEV' }
      ];
      if (hasCustom) tabs.push({ id: 'CUSTOM', label: 'CUSTOM' });

      els.envPills.innerHTML = tabs.map(function (t) {
        var active = uiState.envFilter === t.id ? ' is-active' : '';
        return '<button type="button" class="srv-env-pill' + active + '" data-env="' + t.id + '">' + esc(t.label) + '</button>';
      }).join('');

      els.envPills.querySelectorAll('.srv-env-pill').forEach(function (btn) {
        btn.addEventListener('click', function () {
          uiState.envFilter = btn.getAttribute('data-env');
          renderEnvPills();
          renderLeftList();
        });
      });
    }

    function renderBatchBar() {
      if (!uiState.batchHealth.running) {
        els.batchBar.style.display = 'none';
        return;
      }
      var pct = uiState.batchHealth.total > 0
        ? Math.round((uiState.batchHealth.completed / uiState.batchHealth.total) * 100)
        : 0;
      els.batchBar.style.display = 'flex';
      els.batchBar.innerHTML =
        '<div class="wb-row" style="justify-content:space-between;align-items:center;">' +
          '<span style="display:inline-flex;align-items:center;gap:6px;">' +
            '<span class="material-symbols-outlined srv-spin" style="font-size:14px;">progress_activity</span>' +
            '<span>批量健康检测中...</span>' +
          '</span>' +
          '<span class="wb-mono">' + uiState.batchHealth.completed + '/' + uiState.batchHealth.total + '</span>' +
        '</div>' +
        '<div class="wb-progress" style="height:4px;">' +
          '<div class="wb-progress-bar" style="width:' + pct + '%;"></div>' +
        '</div>';
    }

    function syncLeftCardDirtyDot(serverId) {
      var card = els.listBody.querySelector('.srv-item[data-server-id="' + serverId + '"]');
      if (!card) return;
      var dot = card.querySelector('.srv-dirty-dot');
      var dirty = Boolean(uiState.drafts[serverId] && uiState.drafts[serverId].dirty);
      if (dot) dot.style.display = dirty ? 'inline-block' : 'none';
    }

    function renderLeftList() {
      var servers = getServers();
      var mcps = getMcps();
      var q = String(uiState.searchQuery || '').trim().toLowerCase();
      var envFilter = uiState.envFilter;

      var mcpCountByServer = {};
      for (var i = 0; i < mcps.length; i++) {
        var sid = mcps[i].serverId;
        mcpCountByServer[sid] = (mcpCountByServer[sid] || 0) + 1;
      }

      var readyCount = servers.filter(function (s) { return s.agentState === 'ready'; }).length;
      els.masterMeta.innerHTML =
        '<span>独立节点: ' + servers.length + '</span>' +
        '<span style="color:' + (readyCount === servers.length && servers.length > 0 ? 'var(--emerald)' : 'var(--accent)') + ';">' + readyCount + ' Ready</span>';

      var filtered = servers.filter(function (s) {
        if (envFilter !== 'ALL' && String(s.env || '').toUpperCase() !== envFilter) {
          return false;
        }
        if (!q) return true;
        var hay = [s.name, s.host, s.region, s.description, s.env, s.id, String(s.gatewayPort || '')].join(' ').toLowerCase();
        return hay.indexOf(q) !== -1;
      });

      if (servers.length === 0) {
        els.listBody.innerHTML =
          '<div class="wb-empty" style="padding:28px 14px;">' +
            '<span class="material-symbols-outlined" style="font-size:28px;color:var(--text-muted);">dns</span>' +
            '<div style="font-size:12.5px;color:var(--text-secondary);margin-top:6px;">尚未配置服务器节点</div>' +
            '<div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">点击下方按钮新增独立节点</div>' +
          '</div>';
        return;
      }

      if (filtered.length === 0) {
        els.listBody.innerHTML =
          '<div class="wb-empty" style="padding:26px 14px;">' +
            '<span class="material-symbols-outlined" style="font-size:24px;color:var(--text-muted);">filter_list_off</span>' +
            '<div style="font-size:12px;color:var(--text-secondary);margin:6px 0 10px;">未找到匹配的服务器节点</div>' +
            '<button type="button" class="wb-btn wb-btn-sm" id="srv-reset-filters">重置筛选</button>' +
          '</div>';
        var resetBtn = els.listBody.querySelector('#srv-reset-filters');
        if (resetBtn) {
          resetBtn.addEventListener('click', function () {
            uiState.searchQuery = '';
            uiState.envFilter = 'ALL';
            els.searchInput.value = '';
            els.searchClear.style.display = 'none';
            renderEnvPills();
            renderLeftList();
          });
        }
        return;
      }

      els.listBody.innerHTML = filtered.map(function (s) {
        var selected = s.id === uiState.selectedServerId ? ' is-selected' : '';
        var st = getStatusMeta(s.agentState);
        var envClass = getEnvClass(s.env);
        var mcpCount = mcpCountByServer[s.id] || 0;
        var latText = (s.agentState === 'offline' || s.latencyMs == null) ? '--' : (s.latencyMs + 'ms');
        var latClass = getLatencyClass(s.latencyMs, s.agentState);
        var dirty = Boolean(uiState.drafts[s.id] && uiState.drafts[s.id].dirty);
        var testing = Boolean(uiState.diagRunByServer[s.id] && uiState.diagRunByServer[s.id].running);
        var badgeHtml = testing
          ? '<span class="wb-badge wb-badge-cyan"><span class="material-symbols-outlined srv-spin" style="font-size:12px;">progress_activity</span>检测中</span>'
          : '<span class="wb-badge ' + st.badge + '">' + esc(st.label) + '</span>';

        return (
          '<button type="button" class="srv-item' + selected + '" data-server-id="' + esc(s.id) + '">' +
            '<div class="srv-item-top">' +
              '<div class="srv-item-name-row">' +
                '<span class="srv-item-name" title="' + esc(s.name) + '">' + esc(s.name) + '</span>' +
                (s.isDefault ? '<span class="material-symbols-outlined srv-star" title="默认部署目标">star</span>' : '') +
                '<span class="srv-dirty-dot" title="有未保存更改" style="display:' + (dirty ? 'inline-block' : 'none') + ';"></span>' +
              '</div>' +
              badgeHtml +
            '</div>' +
            '<div class="srv-item-tags">' +
              '<span class="srv-env-tag ' + envClass + '">' + esc(s.env || 'PROD') + '</span>' +
              (s.region ? '<span style="font-size:11px;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(s.region) + '</span>' : '') +
            '</div>' +
            '<div class="srv-item-meta">' +
              '<span class="srv-item-host" title="' + esc((s.host || '--') + ':' + (s.gatewayPort || 8443)) + '">' + esc((s.host || '未填写 Host') + ':' + (s.gatewayPort || 8443)) + '</span>' +
              '<span class="srv-item-stats">' +
                '<span class="' + latClass + '">' + esc(latText) + '</span>' +
                '<span class="srv-sep">•</span>' +
                '<span>' + mcpCount + ' MCPs</span>' +
              '</span>' +
            '</div>' +
          '</button>'
        );
      }).join('');

      els.listBody.querySelectorAll('.srv-item').forEach(function (card) {
        card.addEventListener('click', function () {
          var sid = card.getAttribute('data-server-id');
          if (sid && sid !== uiState.selectedServerId) {
            selectServer(sid);
          }
        });
      });
    }

    function selectServer(serverId) {
      if (!getServerById(serverId)) return;
      uiState.selectedServerId = serverId;
      uiState.renderedFormServerId = null;
      renderLeftList();
      renderRightWorkspace();
    }

    // ---------------- Render Right Panel ----------------

    function renderNodeHeader() {
      var server = getServerById(uiState.selectedServerId);
      if (!server) return;
      var eff = getEffectiveServer(server);
      var st = getStatusMeta(server.agentState);
      var diagRunning = Boolean(uiState.diagRunByServer[server.id] && uiState.diagRunByServer[server.id].running);
      var mode = getSettings().connectionMode || 'mock';

      var metaItems = [];
      metaItems.push(eff.region || '未设置区域');
      metaItems.push(server.agentVersion ? ('Agent v' + server.agentVersion) : 'Agent 未安装');
      if (server.diskFreeGb != null) metaItems.push(server.diskFreeGb + ' GB 可用');
      metaItems.push('最近检测: ' + formatRelTime(ui, server.lastCheckedAt));

      els.nodeHeader.innerHTML =
        '<div class="srv-node-header">' +
          '<div class="srv-node-title-group">' +
            '<div class="srv-node-title-row">' +
              '<h1 class="srv-node-name">' + esc(eff.name || server.name) + '</h1>' +
              '<span class="srv-env-tag ' + getEnvClass(eff.env) + '">' + esc(eff.env || 'PROD') + '</span>' +
              '<span class="wb-badge ' + st.badge + '">' + esc(st.label) + '</span>' +
              (server.isDefault
                ? '<span class="wb-badge wb-badge-amber"><span class="material-symbols-outlined" style="font-size:13px;">star</span>默认目标</span>'
                : '') +
              (mode === 'live'
                ? '<span class="wb-badge wb-badge-cyan">Live 直连</span>'
                : '') +
            '</div>' +
            '<div class="srv-node-sub">' +
              metaItems.map(function (m) { return '<span>' + esc(m) + '</span>'; }).join('<span class="srv-sep">•</span>') +
            '</div>' +
          '</div>' +
          '<div class="srv-node-actions">' +
            (server.isDefault
              ? '<button type="button" class="wb-btn wb-btn-sm wb-btn-ghost" disabled title="当前已是默认部署目标">' +
                  '<span class="material-symbols-outlined" style="font-size:15px;color:var(--amber);">star</span><span>已是默认目标</span>' +
                '</button>'
              : '<button type="button" class="wb-btn wb-btn-sm" id="srv-act-default">' +
                  '<span class="material-symbols-outlined" style="font-size:15px;">star_outline</span><span>设为默认目标</span>' +
                '</button>') +
            '<button type="button" class="wb-btn wb-btn-sm" id="srv-act-clone">' +
              '<span class="material-symbols-outlined" style="font-size:15px;">content_copy</span><span>克隆配置</span>' +
            '</button>' +
            '<button type="button" class="wb-btn wb-btn-sm wb-btn-danger" id="srv-act-delete">' +
              '<span class="material-symbols-outlined" style="font-size:15px;">delete</span><span>删除</span>' +
            '</button>' +
            '<button type="button" class="wb-btn wb-btn-sm wb-btn-primary" id="srv-act-test"' + (diagRunning ? ' disabled' : '') + '>' +
              '<span class="material-symbols-outlined' + (diagRunning ? ' srv-spin' : '') + '" style="font-size:15px;">' + (diagRunning ? 'progress_activity' : 'network_check') + '</span>' +
              '<span>' + (diagRunning ? '诊断中...' : '测试连接') + '</span>' +
            '</button>' +
            '<button type="button" class="wb-btn wb-btn-sm" id="srv-act-bootstrap" style="border-color:var(--border-accent);color:var(--accent);">' +
              '<span class="material-symbols-outlined" style="font-size:15px;">rocket_launch</span>' +
              '<span>' + (server.agentState === 'ready' ? '初始化 / 更新 Agent' : '初始化 Agent') + '</span>' +
            '</button>' +
          '</div>' +
        '</div>';

      var defBtn = els.nodeHeader.querySelector('#srv-act-default');
      if (defBtn) {
        defBtn.addEventListener('click', function () {
          setAsDefault(server.id);
        });
      }
      var cloneBtn = els.nodeHeader.querySelector('#srv-act-clone');
      if (cloneBtn) {
        cloneBtn.addEventListener('click', function () {
          cloneServer(server.id);
        });
      }
      var delBtn = els.nodeHeader.querySelector('#srv-act-delete');
      if (delBtn) {
        delBtn.addEventListener('click', function () {
          deleteServer(server.id);
        });
      }
      var testBtn = els.nodeHeader.querySelector('#srv-act-test');
      if (testBtn) {
        testBtn.addEventListener('click', function () {
          runDiagnostics(server.id);
        });
      }
      var bsBtn = els.nodeHeader.querySelector('#srv-act-bootstrap');
      if (bsBtn) {
        bsBtn.addEventListener('click', function () {
          scrollToBootstrap();
        });
      }
    }

    function renderDirtyBar() {
      var server = getServerById(uiState.selectedServerId);
      if (!server) {
        els.dirtyBar.classList.add('is-hidden');
        return;
      }
      var entry = ensureDraft(server);
      if (!entry.dirty) {
        els.dirtyBar.classList.add('is-hidden');
        return;
      }
      els.dirtyBar.classList.remove('is-hidden');
      els.dirtyBar.innerHTML =
        '<div class="srv-dirty-bar-msg">' +
          '<span class="material-symbols-outlined">edit_note</span>' +
          '<span><strong>未保存的配置更改</strong> — 可先点击「测试连接」验证草稿参数，或按 <kbd class="wb-mono">Ctrl+S</kbd> 立即保存。</span>' +
        '</div>' +
        '<div class="wb-row" style="gap:8px;">' +
          '<button type="button" class="wb-btn wb-btn-sm wb-btn-ghost" id="srv-dirty-revert">还原</button>' +
          '<button type="button" class="wb-btn wb-btn-sm wb-btn-primary" id="srv-dirty-save">' +
            '<span class="material-symbols-outlined" style="font-size:15px;">save</span><span>保存配置</span>' +
          '</button>' +
        '</div>';

      var revBtn = els.dirtyBar.querySelector('#srv-dirty-revert');
      var savBtn = els.dirtyBar.querySelector('#srv-dirty-save');
      if (revBtn) revBtn.addEventListener('click', function () { revertDraft(server.id); });
      if (savBtn) savBtn.addEventListener('click', function () { saveDraft(server.id); });
    }

    // ---------------- Top Cards: Card 1 (SSH/Basic) & Card 2 (Gateway/Token) ----------------

    function renderTopForms() {
      var server = getServerById(uiState.selectedServerId);
      if (!server) return;
      var entry = ensureDraft(server);
      var d = entry.data;
      var eff = getEffectiveServer(server);
      var tokenRevealed = isSecretRevealed(server.id, 'token');
      var bastionOpen = uiState.bastionExpanded[server.id] !== undefined
        ? uiState.bastionExpanded[server.id]
        : Boolean(d.bastionEnabled);
      uiState.bastionExpanded[server.id] = bastionOpen;

      els.cardsTop.innerHTML =
        '<!-- Card 1: 基础信息与 SSH 连接认证 -->' +
        '<div class="srv-card" id="srv-card-ssh">' +
          '<div class="srv-card-head">' +
            '<h2 class="srv-card-title">' +
              '<span class="material-symbols-outlined">key</span>' +
              '<span>基础信息与 SSH 连接认证</span>' +
            '</h2>' +
            '<span class="wb-badge wb-badge-neutral wb-mono">独立凭据隔离</span>' +
          '</div>' +
          '<div class="srv-card-body">' +
            '<div class="srv-form-row srv-cols-2-1">' +
              '<div class="srv-field">' +
                '<label class="srv-label">节点名称</label>' +
                '<input class="wb-input wb-mono" data-field="name" value="' + esc(d.name) + '" placeholder="prod-hk-01" />' +
              '</div>' +
              '<div class="srv-field">' +
                '<label class="srv-label">环境</label>' +
                '<select class="wb-select" data-field="env">' +
                  ENV_OPTIONS.map(function (ev) {
                    return '<option value="' + ev + '"' + (d.env === ev ? ' selected' : '') + '>' + ev + '</option>';
                  }).join('') +
                '</select>' +
              '</div>' +
            '</div>' +
            '<div class="srv-form-row srv-cols-2">' +
              '<div class="srv-field">' +
                '<label class="srv-label">区域 / 机房</label>' +
                '<input class="wb-input" data-field="region" value="' + esc(d.region) + '" placeholder="ap-east-1 (香港)" />' +
              '</div>' +
              '<div class="srv-field">' +
                '<label class="srv-label">节点说明</label>' +
                '<input class="wb-input" data-field="description" value="' + esc(d.description) + '" placeholder="承载核心检索与代码 MCP" />' +
              '</div>' +
            '</div>' +
            '<div class="srv-divider"></div>' +
            '<div class="srv-form-row srv-cols-2-1">' +
              '<div class="srv-field">' +
                '<label class="srv-label">Host / IP / 域名</label>' +
                '<input class="wb-input wb-mono" data-field="host" value="' + esc(d.host) + '" placeholder="103.214.88.12" />' +
              '</div>' +
              '<div class="srv-field">' +
                '<label class="srv-label">SSH Port</label>' +
                '<input class="wb-input wb-mono" data-field="sshPort" type="number" min="1" max="65535" value="' + esc(d.sshPort) + '" />' +
              '</div>' +
            '</div>' +
            '<div class="srv-form-row srv-cols-2">' +
              '<div class="srv-field">' +
                '<label class="srv-label">SSH 用户名</label>' +
                '<input class="wb-input wb-mono" data-field="sshUser" value="' + esc(d.sshUser) + '" placeholder="root" />' +
              '</div>' +
              '<div class="srv-field">' +
                '<label class="srv-label">连接超时 (ms)</label>' +
                '<input class="wb-input wb-mono" data-field="connectTimeoutMs" type="number" min="500" max="120000" step="500" value="' + esc(d.connectTimeoutMs) + '" />' +
              '</div>' +
            '</div>' +
            '<div class="srv-field">' +
              '<label class="srv-label">SSH 认证模式 (Auth Mode)</label>' +
              '<div class="srv-segmented" id="srv-auth-segmented">' +
                '<button type="button" class="srv-seg-btn' + (d.authType === 'key' ? ' is-active' : '') + '" data-auth="key">' +
                  '<span class="material-symbols-outlined" style="font-size:15px;">vpn_key</span><span>SSH Key</span>' +
                '</button>' +
                '<button type="button" class="srv-seg-btn' + (d.authType === 'password' ? ' is-active' : '') + '" data-auth="password">' +
                  '<span class="material-symbols-outlined" style="font-size:15px;">password</span><span>Password</span>' +
                '</button>' +
                '<button type="button" class="srv-seg-btn' + (d.authType === 'agent' ? ' is-active' : '') + '" data-auth="agent">' +
                  '<span class="material-symbols-outlined" style="font-size:15px;">badge</span><span>SSH Agent</span>' +
                '</button>' +
              '</div>' +
            '</div>' +
            '<div id="srv-auth-fields"></div>' +
            '<div class="srv-collapse" id="srv-bastion-box">' +
              '<button type="button" class="srv-collapse-trigger" id="srv-bastion-toggle">' +
                '<span style="display:inline-flex;align-items:center;gap:6px;">' +
                  '<span class="material-symbols-outlined" style="font-size:16px;color:var(--accent);">route</span>' +
                  '<span>跳板机 / Bastion Jump Host 配置</span>' +
                  '<span class="wb-badge ' + (d.bastionEnabled ? 'wb-badge-cyan' : 'wb-badge-neutral') + '" id="srv-bastion-pill">' + (d.bastionEnabled ? '已启用' : '未启用') + '</span>' +
                '</span>' +
                '<span class="material-symbols-outlined" id="srv-bastion-chevron" style="font-size:18px;">' + (bastionOpen ? 'expand_less' : 'expand_more') + '</span>' +
              '</button>' +
              '<div class="srv-collapse-body' + (bastionOpen ? '' : ' is-closed') + '" id="srv-bastion-body">' +
                '<div class="srv-switch-row">' +
                  '<div>' +
                    '<div style="font-size:12px;font-weight:500;color:var(--text-primary);">启用 ProxyJump 跳板机</div>' +
                    '<div class="srv-hint">通过中转堡垒机访问内网目标服务器</div>' +
                  '</div>' +
                  '<button type="button" class="srv-toggle' + (d.bastionEnabled ? ' is-on' : '') + '" id="srv-bastion-switch" aria-pressed="' + (d.bastionEnabled ? 'true' : 'false') + '"></button>' +
                '</div>' +
                '<div class="srv-form-row srv-cols-3">' +
                  '<div class="srv-field" style="grid-column:span 2;">' +
                    '<label class="srv-label">Bastion Host</label>' +
                    '<input class="wb-input wb-mono" data-field="bastionHost" value="' + esc(d.bastionHost) + '" placeholder="jump.internal.example.com" />' +
                  '</div>' +
                  '<div class="srv-field">' +
                    '<label class="srv-label">Port</label>' +
                    '<input class="wb-input wb-mono" data-field="bastionPort" type="number" min="1" max="65535" value="' + esc(d.bastionPort) + '" />' +
                  '</div>' +
                '</div>' +
                '<div class="srv-form-row srv-cols-2">' +
                  '<div class="srv-field">' +
                    '<label class="srv-label">Bastion User</label>' +
                    '<input class="wb-input wb-mono" data-field="bastionUser" value="' + esc(d.bastionUser) + '" placeholder="jump" />' +
                  '</div>' +
                  '<div class="srv-field">' +
                    '<label class="srv-label">ProxyJump 预览</label>' +
                    '<div class="wb-mono" id="srv-bastion-preview" style="font-size:11.5px;color:var(--text-muted);padding:7px 8px;border-radius:5px;background:var(--bg-card);border:1px solid var(--border-subtle);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"></div>' +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<!-- Card 2: MCP 统一网关与令牌 -->' +
        '<div class="srv-card" id="srv-card-gateway">' +
          '<div class="srv-card-head">' +
            '<h2 class="srv-card-title">' +
              '<span class="material-symbols-outlined">vpn_lock</span>' +
              '<span>MCP 统一网关与令牌 (Gateway & Token)</span>' +
            '</h2>' +
            '<span class="wb-badge wb-badge-emerald wb-mono" id="srv-gw-proto-badge">' + esc(String(d.gatewayProtocol || 'https').toUpperCase()) + ' / SSE</span>' +
          '</div>' +
          '<div class="srv-card-body">' +
            '<div class="srv-form-row srv-cols-2">' +
              '<div class="srv-field">' +
                '<label class="srv-label">网关协议 (Protocol)</label>' +
                '<div class="srv-segmented" id="srv-proto-segmented">' +
                  '<button type="button" class="srv-seg-btn' + (d.gatewayProtocol === 'https' ? ' is-active' : '') + '" data-proto="https">HTTPS (TLS)</button>' +
                  '<button type="button" class="srv-seg-btn' + (d.gatewayProtocol === 'http' ? ' is-active' : '') + '" data-proto="http">HTTP (内网/本地)</button>' +
                '</div>' +
              '</div>' +
              '<div class="srv-field">' +
                '<label class="srv-label">统一网关端口 (Gateway Port)</label>' +
                '<input class="wb-input wb-mono" data-field="gatewayPort" type="number" min="1" max="65535" value="' + esc(d.gatewayPort) + '" placeholder="8443" />' +
              '</div>' +
            '</div>' +
            '<div class="srv-field">' +
              '<div class="srv-label-row">' +
                '<label class="srv-label">统一网关 Base URL 实时预览</label>' +
                '<span class="srv-hint wb-mono">MCP 路径: /mcp/&lt;slug&gt;</span>' +
              '</div>' +
              '<div class="srv-url-preview">' +
                '<span class="srv-url-preview-text" id="srv-gateway-preview">' + esc(getGatewayBaseUrl(adapter, eff)) + '</span>' +
                '<button type="button" class="wb-btn wb-btn-sm wb-btn-ghost" id="srv-copy-baseurl" title="复制 Base URL">' +
                  '<span class="material-symbols-outlined" style="font-size:14px;">content_copy</span>' +
                '</button>' +
              '</div>' +
            '</div>' +
            '<div class="srv-field">' +
              '<div class="srv-label-row">' +
                '<label class="srv-label">Bearer Token</label>' +
                '<span class="srv-hint">Authorization: Bearer &lt;token&gt;</span>' +
              '</div>' +
              '<div class="srv-input-group">' +
                '<div class="srv-secret-wrap">' +
                  '<input class="wb-input wb-mono" id="srv-token-input" data-field="token" type="' + (tokenRevealed ? 'text' : 'password') + '" value="' + esc(d.token) + '" placeholder="mcpr_live_..." />' +
                  '<button type="button" class="srv-eye-btn" id="srv-toggle-token" title="' + (tokenRevealed ? '隐藏 Token' : '显示 Token') + '">' +
                    '<span class="material-symbols-outlined" style="font-size:16px;">' + (tokenRevealed ? 'visibility_off' : 'visibility') + '</span>' +
                  '</button>' +
                '</div>' +
                '<button type="button" class="wb-btn" id="srv-gen-token" title="随机生成高强度 Token">' +
                  '<span class="material-symbols-outlined" style="font-size:15px;">casino</span><span>随机生成 Token</span>' +
                '</button>' +
                '<button type="button" class="wb-btn" id="srv-copy-token" title="复制 Token">' +
                  '<span class="material-symbols-outlined" style="font-size:15px;">content_copy</span><span>复制</span>' +
                '</button>' +
              '</div>' +
            '</div>' +
            '<div class="srv-switch-row">' +
              '<div>' +
                '<div style="font-size:12.5px;font-weight:500;color:var(--text-primary);">CORS 跨域直连开关</div>' +
                '<div class="srv-hint">开启后，本 HTML 控制台页面可直接与该远端网关通信（发送 Access-Control-Allow-Origin）</div>' +
              '</div>' +
              '<button type="button" class="srv-toggle' + (d.corsEnabled ? ' is-on' : '') + '" id="srv-cors-switch" aria-pressed="' + (d.corsEnabled ? 'true' : 'false') + '"></button>' +
            '</div>' +
            '<div class="srv-field">' +
              '<div class="srv-label-row">' +
                '<label class="srv-label">自定义请求头 (Custom Headers)</label>' +
                '<span class="srv-hint wb-mono">每行一条 Header: Value</span>' +
              '</div>' +
              '<textarea class="wb-textarea wb-mono" rows="2" style="min-height:56px;" data-field="customHeaders" placeholder="X-Relay-Cluster: prod-apac&#10;X-Region: ap-east-1">' + esc(d.customHeaders) + '</textarea>' +
            '</div>' +
            '<div class="srv-divider"></div>' +
            '<div class="srv-subsection-title">' +
              '<span class="material-symbols-outlined">deployed_code</span>' +
              '<span>远端部署环境 (Remote Deploy Environment)</span>' +
            '</div>' +
            '<div class="srv-form-row srv-cols-2">' +
              '<div class="srv-field">' +
                '<label class="srv-label">部署根目录 (deployRoot)</label>' +
                '<input class="wb-input wb-mono" data-field="deployRoot" value="' + esc(d.deployRoot) + '" placeholder="/opt/mcp-relay" />' +
              '</div>' +
              '<div class="srv-field">' +
                '<label class="srv-label">进程托管方式 (processManager)</label>' +
                '<select class="wb-select" data-field="processManager">' +
                  PROCESS_MANAGERS.map(function (pm) {
                    return '<option value="' + pm.value + '"' + (d.processManager === pm.value ? ' selected' : '') + '>' + esc(pm.label) + '</option>';
                  }).join('') +
                '</select>' +
              '</div>' +
            '</div>' +
            '<div class="srv-form-row srv-cols-3">' +
              '<div class="srv-field">' +
                '<label class="srv-label">Node 路径</label>' +
                '<input class="wb-input wb-mono" data-field="nodePath" value="' + esc(d.nodePath) + '" placeholder="/usr/local/bin/node" />' +
              '</div>' +
              '<div class="srv-field">' +
                '<label class="srv-label">Python 路径</label>' +
                '<input class="wb-input wb-mono" data-field="pythonPath" value="' + esc(d.pythonPath) + '" placeholder="/usr/bin/python3" />' +
              '</div>' +
              '<div class="srv-field">' +
                '<label class="srv-label">uv 路径</label>' +
                '<input class="wb-input wb-mono" data-field="uvPath" value="' + esc(d.uvPath) + '" placeholder="/root/.local/bin/uv" />' +
              '</div>' +
            '</div>' +
            '<div class="srv-field">' +
              '<div class="srv-label-row">' +
                '<label class="srv-label">节点级全局环境变量 (Global Env)</label>' +
                '<span class="srv-hint wb-mono">每行一条 KEY=VALUE，自动注入该节点所有 MCP</span>' +
              '</div>' +
              '<textarea class="wb-textarea wb-mono" rows="3" data-field="globalEnv" placeholder="NODE_ENV=production&#10;LOG_LEVEL=info">' + esc(d.globalEnv) + '</textarea>' +
            '</div>' +
          '</div>' +
          '<div class="srv-card-foot" id="srv-form-footer">' +
            '<div class="wb-row" style="gap:10px;align-items:center;">' +
              '<span id="srv-save-status" style="font-size:12px;"></span>' +
              '<label class="srv-checkbox-label" style="font-size:11.5px;color:var(--text-muted);" title="开启后编辑 0.65 秒自动保存">' +
                '<input type="checkbox" id="srv-autosave-chk"' + (uiState.autoSave ? ' checked' : '') + ' />' +
                '<span>自动保存</span>' +
              '</label>' +
            '</div>' +
            '<div class="wb-row" style="gap:8px;">' +
              '<button type="button" class="wb-btn wb-btn-sm wb-btn-ghost" id="srv-btn-revert">还原</button>' +
              '<button type="button" class="wb-btn wb-btn-sm wb-btn-primary" id="srv-btn-save">' +
                '<span class="material-symbols-outlined" style="font-size:15px;">save</span><span>保存配置</span>' +
              '</button>' +
            '</div>' +
          '</div>' +
        '</div>';

      uiState.renderedFormServerId = server.id;

      // Bind generic data-field inputs/selects/textareas
      els.cardsTop.querySelectorAll('[data-field]').forEach(function (el) {
        var field = el.getAttribute('data-field');
        var evt = el.tagName === 'SELECT' ? 'change' : 'input';
        el.addEventListener(evt, function () {
          updateDraftField(server.id, field, el.value);
        });
      });

      // Auth mode segmented buttons
      els.cardsTop.querySelectorAll('#srv-auth-segmented .srv-seg-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var mode = btn.getAttribute('data-auth');
          els.cardsTop.querySelectorAll('#srv-auth-segmented .srv-seg-btn').forEach(function (b) {
            b.classList.toggle('is-active', b === btn);
          });
          updateDraftField(server.id, 'authType', mode);
          renderAuthFields();
        });
      });

      // Bastion collapse toggle
      var bastionToggle = els.cardsTop.querySelector('#srv-bastion-toggle');
      var bastionBody = els.cardsTop.querySelector('#srv-bastion-body');
      var bastionChevron = els.cardsTop.querySelector('#srv-bastion-chevron');
      if (bastionToggle) {
        bastionToggle.addEventListener('click', function () {
          var next = !uiState.bastionExpanded[server.id];
          uiState.bastionExpanded[server.id] = next;
          bastionBody.classList.toggle('is-closed', !next);
          bastionChevron.textContent = next ? 'expand_less' : 'expand_more';
        });
      }

      // Bastion enabled switch
      var bastionSwitch = els.cardsTop.querySelector('#srv-bastion-switch');
      if (bastionSwitch) {
        bastionSwitch.addEventListener('click', function () {
          var cur = Boolean(ensureDraft(server).data.bastionEnabled);
          var next = !cur;
          bastionSwitch.classList.toggle('is-on', next);
          bastionSwitch.setAttribute('aria-pressed', next ? 'true' : 'false');
          var pill = els.cardsTop.querySelector('#srv-bastion-pill');
          if (pill) {
            pill.className = 'wb-badge ' + (next ? 'wb-badge-cyan' : 'wb-badge-neutral');
            pill.textContent = next ? '已启用' : '未启用';
          }
          updateDraftField(server.id, 'bastionEnabled', next);
        });
      }

      // Protocol segmented buttons
      els.cardsTop.querySelectorAll('#srv-proto-segmented .srv-seg-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var proto = btn.getAttribute('data-proto');
          els.cardsTop.querySelectorAll('#srv-proto-segmented .srv-seg-btn').forEach(function (b) {
            b.classList.toggle('is-active', b === btn);
          });
          var badge = els.cardsTop.querySelector('#srv-gw-proto-badge');
          if (badge) badge.textContent = proto.toUpperCase() + ' / SSE';
          updateDraftField(server.id, 'gatewayProtocol', proto);
        });
      });

      // Copy Base URL
      var copyBaseBtn = els.cardsTop.querySelector('#srv-copy-baseurl');
      if (copyBaseBtn) {
        copyBaseBtn.addEventListener('click', function () {
          var currentEff = getEffectiveServer(getServerById(server.id));
          safeCopy(ui, getGatewayBaseUrl(adapter, currentEff), '网关 Base URL 已复制');
        });
      }

      // Token reveal toggle
      var toggleTokenBtn = els.cardsTop.querySelector('#srv-toggle-token');
      var tokenInput = els.cardsTop.querySelector('#srv-token-input');
      if (toggleTokenBtn && tokenInput) {
        toggleTokenBtn.addEventListener('click', function () {
          toggleSecretReveal(server.id, 'token');
          var rev = isSecretRevealed(server.id, 'token');
          tokenInput.type = rev ? 'text' : 'password';
          toggleTokenBtn.title = rev ? '隐藏 Token' : '显示 Token';
          toggleTokenBtn.querySelector('span').textContent = rev ? 'visibility_off' : 'visibility';
        });
      }

      // Generate Token
      var genTokenBtn = els.cardsTop.querySelector('#srv-gen-token');
      if (genTokenBtn && tokenInput) {
        genTokenBtn.addEventListener('click', function () {
          var curData = ensureDraft(getServerById(server.id)).data;
          var prefix = curData.env === 'PROD' ? 'mcpr_live_' : (curData.env === 'DEV' ? 'mcpr_dev_' : 'mcpr_stg_');
          var fresh = genToken(ui, prefix);
          tokenInput.value = fresh;
          updateDraftField(server.id, 'token', fresh);
          safeToast(ui, '已生成新的随机 Bearer Token（记得保存并同步到远端）', 'success');
        });
      }

      // Copy Token
      var copyTokenBtn = els.cardsTop.querySelector('#srv-copy-token');
      if (copyTokenBtn && tokenInput) {
        copyTokenBtn.addEventListener('click', function () {
          if (!tokenInput.value) {
            safeToast(ui, 'Token 为空，请先输入或随机生成', 'warning');
            return;
          }
          safeCopy(ui, tokenInput.value, 'Bearer Token 已复制');
        });
      }

      // CORS toggle switch
      var corsSwitch = els.cardsTop.querySelector('#srv-cors-switch');
      if (corsSwitch) {
        corsSwitch.addEventListener('click', function () {
          var cur = Boolean(ensureDraft(getServerById(server.id)).data.corsEnabled);
          var next = !cur;
          corsSwitch.classList.toggle('is-on', next);
          corsSwitch.setAttribute('aria-pressed', next ? 'true' : 'false');
          updateDraftField(server.id, 'corsEnabled', next);
        });
      }

      // Auto-save toggle + Save / Revert buttons
      var autoSaveChk = els.cardsTop.querySelector('#srv-autosave-chk');
      if (autoSaveChk) {
        autoSaveChk.addEventListener('change', function () {
          uiState.autoSave = Boolean(autoSaveChk.checked);
          if (uiState.autoSave) {
            var curEntry = uiState.drafts[server.id];
            if (curEntry && curEntry.dirty) {
              saveDraft(server.id, { silent: true });
            } else {
              safeToast(ui, '已开启自动保存模式', 'info');
            }
          }
        });
      }

      var btnRevert = els.cardsTop.querySelector('#srv-btn-revert');
      var btnSave = els.cardsTop.querySelector('#srv-btn-save');
      if (btnRevert) btnRevert.addEventListener('click', function () { revertDraft(server.id); });
      if (btnSave) btnSave.addEventListener('click', function () { saveDraft(server.id); });

      renderAuthFields();
      syncBastionPreview();
      syncCardFooterState();
    }

    function renderAuthFields() {
      var authContainer = els.cardsTop.querySelector('#srv-auth-fields');
      var server = getServerById(uiState.selectedServerId);
      if (!authContainer || !server) return;
      var d = ensureDraft(server).data;

      if (d.authType === 'key') {
        var keyRevealed = isSecretRevealed(server.id, 'key');
        var passRevealed = isSecretRevealed(server.id, 'passphrase');
        var summary = summarizePrivateKey(d.sshPrivateKey);

        authContainer.innerHTML =
          '<div class="srv-field">' +
            '<div class="srv-label-row">' +
              '<label class="srv-label">SSH Private Key (.pem / ed25519 / RSA)</label>' +
              '<div class="wb-row" style="gap:6px;align-items:center;">' +
                (summary.fingerprint ? '<span class="wb-mono" style="font-size:10.5px;color:var(--emerald);">' + esc(summary.fingerprint) + '</span>' : '') +
                '<input type="file" id="srv-key-file-input" style="display:none;" accept=".pem,.key,.ppk,text/plain,*/*" />' +
                '<button type="button" class="wb-btn wb-btn-sm wb-btn-ghost" id="srv-load-key-file" style="padding:2px 7px;font-size:11px;">' +
                  '<span class="material-symbols-outlined" style="font-size:14px;">upload_file</span><span>导入私钥文件</span>' +
                '</button>' +
                '<button type="button" class="wb-btn wb-btn-sm wb-btn-ghost" id="srv-toggle-key-vis" style="padding:2px 7px;font-size:11px;">' +
                  '<span class="material-symbols-outlined" style="font-size:14px;">' + (keyRevealed ? 'visibility_off' : 'visibility') + '</span>' +
                  '<span>' + (keyRevealed ? '隐藏' : '显示 / 编辑') + '</span>' +
                '</button>' +
              '</div>' +
            '</div>' +
            (keyRevealed
              ? '<textarea class="wb-textarea wb-mono" id="srv-key-textarea" rows="4" placeholder="-----BEGIN OPENSSH PRIVATE KEY-----&#10;...&#10;-----END OPENSSH PRIVATE KEY-----">' + esc(d.sshPrivateKey) + '</textarea>'
              : '<div class="srv-key-masked-box">' +
                  '<div class="srv-key-masked-preview">' +
                    '<span style="color:var(--text-primary);font-size:11.5px;">' + esc(summary.label) + '</span>' +
                    '<span class="srv-key-dots">' + (summary.empty ? '点击右侧「显示 / 编辑」粘贴私钥或导入 .pem 文件' : '••••••••••••••••••••••••••••••••••••••••••••') + '</span>' +
                  '</div>' +
                  '<button type="button" class="wb-btn wb-btn-sm" id="srv-reveal-key-inline">编辑私钥</button>' +
                '</div>') +
          '</div>' +
          '<div class="srv-field" style="margin-top:8px;">' +
            '<label class="srv-label">私钥口令 Passphrase（可选）</label>' +
            '<div class="srv-secret-wrap">' +
              '<input class="wb-input wb-mono" id="srv-passphrase-input" type="' + (passRevealed ? 'text' : 'password') + '" value="' + esc(d.sshPassphrase) + '" placeholder="若私钥未加密可留空" />' +
              '<button type="button" class="srv-eye-btn" id="srv-toggle-passphrase" title="' + (passRevealed ? '隐藏口令' : '显示口令') + '">' +
                '<span class="material-symbols-outlined" style="font-size:16px;">' + (passRevealed ? 'visibility_off' : 'visibility') + '</span>' +
              '</button>' +
            '</div>' +
          '</div>';

        var keyTextarea = authContainer.querySelector('#srv-key-textarea');
        if (keyTextarea) {
          keyTextarea.addEventListener('input', function () {
            updateDraftField(server.id, 'sshPrivateKey', keyTextarea.value);
          });
        }

        var toggleKeyBtn = authContainer.querySelector('#srv-toggle-key-vis');
        var inlineRevealBtn = authContainer.querySelector('#srv-reveal-key-inline');
        function flipKeyReveal() {
          toggleSecretReveal(server.id, 'key');
          renderAuthFields();
          if (isSecretRevealed(server.id, 'key')) {
            var ta = authContainer.querySelector('#srv-key-textarea');
            if (ta) ta.focus();
          }
        }
        if (toggleKeyBtn) toggleKeyBtn.addEventListener('click', flipKeyReveal);
        if (inlineRevealBtn) inlineRevealBtn.addEventListener('click', flipKeyReveal);

        var fileBtn = authContainer.querySelector('#srv-load-key-file');
        var fileInput = authContainer.querySelector('#srv-key-file-input');
        if (fileBtn && fileInput) {
          fileBtn.addEventListener('click', function () { fileInput.click(); });
          fileInput.addEventListener('change', function () {
            var file = fileInput.files && fileInput.files[0];
            if (!file) return;
            if (file.size > 131072) {
              safeToast(ui, '私钥文件过大（超过 128 KB），请确认选择了正确的 .pem / 私钥文件', 'warning');
              fileInput.value = '';
              return;
            }
            var reader = new FileReader();
            reader.onload = function () {
              var text = String(reader.result || '');
              updateDraftField(server.id, 'sshPrivateKey', text);
              renderAuthFields();
              safeToast(ui, '已载入私钥文件「' + file.name + '」', 'success');
            };
            reader.onerror = function () {
              safeToast(ui, '读取私钥文件失败', 'error');
            };
            reader.readAsText(file);
            fileInput.value = '';
          });
        }

        var passInput = authContainer.querySelector('#srv-passphrase-input');
        var passToggle = authContainer.querySelector('#srv-toggle-passphrase');
        if (passInput) {
          passInput.addEventListener('input', function () {
            updateDraftField(server.id, 'sshPassphrase', passInput.value);
          });
        }
        if (passToggle && passInput) {
          passToggle.addEventListener('click', function () {
            toggleSecretReveal(server.id, 'passphrase');
            var rev = isSecretRevealed(server.id, 'passphrase');
            passInput.type = rev ? 'text' : 'password';
            passToggle.querySelector('span').textContent = rev ? 'visibility_off' : 'visibility';
          });
        }
        return;
      }

      if (d.authType === 'password') {
        var pwdRevealed = isSecretRevealed(server.id, 'password');
        authContainer.innerHTML =
          '<div class="srv-field">' +
            '<div class="srv-label-row">' +
              '<label class="srv-label">SSH 登录密码</label>' +
              '<span class="srv-hint">生产节点建议优先使用 SSH Key</span>' +
            '</div>' +
            '<div class="srv-secret-wrap">' +
              '<input class="wb-input wb-mono" id="srv-password-input" type="' + (pwdRevealed ? 'text' : 'password') + '" value="' + esc(d.sshPassword) + '" placeholder="输入远端 SSH 密码" />' +
              '<button type="button" class="srv-eye-btn" id="srv-toggle-password" title="' + (pwdRevealed ? '隐藏密码' : '显示密码') + '">' +
                '<span class="material-symbols-outlined" style="font-size:16px;">' + (pwdRevealed ? 'visibility_off' : 'visibility') + '</span>' +
              '</button>' +
            '</div>' +
          '</div>';

        var pwdInput = authContainer.querySelector('#srv-password-input');
        var pwdToggle = authContainer.querySelector('#srv-toggle-password');
        if (pwdInput) {
          pwdInput.addEventListener('input', function () {
            updateDraftField(server.id, 'sshPassword', pwdInput.value);
          });
        }
        if (pwdToggle && pwdInput) {
          pwdToggle.addEventListener('click', function () {
            toggleSecretReveal(server.id, 'password');
            var rev = isSecretRevealed(server.id, 'password');
            pwdInput.type = rev ? 'text' : 'password';
            pwdToggle.querySelector('span').textContent = rev ? 'visibility_off' : 'visibility';
          });
        }
        return;
      }

      // SSH Agent mode
      var bridgeUrl = getSettings().sshBridgeUrl || 'http://127.0.0.1:17320';
      authContainer.innerHTML =
        '<div class="srv-agent-callout">' +
          '<span class="material-symbols-outlined">verified_user</span>' +
          '<div>' +
            '<div style="color:var(--text-primary);font-weight:500;margin-bottom:2px;">SSH Agent Forwarding 模式（零密钥落盘）</div>' +
            '<div>自动复用本机 <code class="wb-mono">SSH_AUTH_SOCK</code> / Pageant 密钥代理（或通过本地 SSH Bridge <code class="wb-mono">' + esc(bridgeUrl) + '</code> 转发认证），不在浏览器存储私钥。</div>' +
          '</div>' +
        '</div>';
    }

    function syncBastionPreview() {
      var preview = els.cardsTop.querySelector('#srv-bastion-preview');
      var server = getServerById(uiState.selectedServerId);
      if (!preview || !server) return;
      var d = ensureDraft(server).data;
      if (!d.bastionEnabled) {
        preview.textContent = '直连模式（未启用跳板机）';
        return;
      }
      var bUser = d.bastionUser || 'jump';
      var bHost = d.bastionHost || '<bastion-host>';
      var bPort = d.bastionPort || 22;
      preview.textContent = 'ssh -J ' + bUser + '@' + bHost + ':' + bPort;
    }

    function syncCardFooterState() {
      var statusEl = els.cardsTop.querySelector('#srv-save-status');
      var revBtn = els.cardsTop.querySelector('#srv-btn-revert');
      var savBtn = els.cardsTop.querySelector('#srv-btn-save');
      var server = getServerById(uiState.selectedServerId);
      if (!statusEl || !server) return;
      var entry = ensureDraft(server);
      if (entry.dirty) {
        statusEl.innerHTML = '<span style="color:var(--amber);display:inline-flex;align-items:center;gap:5px;"><span class="srv-dirty-dot"></span>存在未保存更改</span>';
        if (revBtn) revBtn.disabled = false;
        if (savBtn) savBtn.disabled = false;
      } else {
        var note = uiState.lastAutoSavedText || '配置已同步';
        statusEl.innerHTML = '<span style="color:var(--emerald);display:inline-flex;align-items:center;gap:5px;"><span class="material-symbols-outlined" style="font-size:15px;">check_circle</span>' + esc(note) + '</span>';
        if (revBtn) revBtn.disabled = true;
        if (savBtn) savBtn.disabled = true;
      }
    }

    function syncGatewayPreviewAndScript() {
      var server = getServerById(uiState.selectedServerId);
      if (!server) return;
      var eff = getEffectiveServer(server);
      var gwPreview = els.cardsTop.querySelector('#srv-gateway-preview');
      if (gwPreview) {
        gwPreview.textContent = getGatewayBaseUrl(adapter, eff);
      }
      var codeEl = els.cardBootstrap.querySelector('#srv-bootstrap-code');
      if (codeEl) {
        codeEl.textContent = getBootstrapScript(adapter, eff, getBootstrapMethod(server));
      }
    }

    // ---------------- Card 3: Bootstrap Remote Agent ----------------

    function renderBootstrapRuntimePills(server) {
      var rt = (server && server.runtimes) || {};
      var nodeVer = rt.node;
      var pyVer = rt.python3 || rt.python;
      var uvVer = rt.uv;
      var dockerVer = rt.docker;
      var bridgeOk = rt.bridge === 'ready' || rt.bridge === true || server.agentState === 'ready';

      var pills = [
        { label: nodeVer ? ('Node ' + nodeVer) : 'Node 未检测', ok: Boolean(nodeVer), cls: nodeVer ? 'is-ok' : '' },
        { label: pyVer ? ('Python ' + pyVer) : 'Python 未检测', ok: Boolean(pyVer), cls: pyVer ? 'is-ok' : '' },
        { label: uvVer ? ('uv ' + uvVer) : 'uv 未检测', ok: Boolean(uvVer), cls: uvVer ? 'is-ok' : '' },
        { label: dockerVer ? ('Docker ' + dockerVer) : 'Docker 未检测', ok: Boolean(dockerVer), cls: dockerVer ? 'is-ok' : '' },
        { label: bridgeOk ? 'stdio-bridge ready' : 'stdio-bridge 待初始化', ok: bridgeOk, cls: bridgeOk ? 'is-bridge' : '' }
      ];

      return pills.map(function (p) {
        return '<span class="srv-rt-pill ' + p.cls + '">' + esc(p.label) + '</span>';
      }).join('');
    }

    function renderBootstrapProgressHtml(serverId) {
      var run = uiState.bootstrapRunByServer[serverId];
      if (!run || (!run.running && (!run.steps || run.steps.length === 0) && !run.error)) {
        return '';
      }
      var stepsHtml = (run.steps || []).map(function (step) {
        var icon = 'radio_button_unchecked';
        var color = 'var(--text-muted)';
        var spin = '';
        if (step.status === 'running') {
          icon = 'progress_activity';
          color = 'var(--accent)';
          spin = ' srv-spin';
        } else if (step.status === 'done') {
          icon = 'check_circle';
          color = 'var(--emerald)';
        } else if (step.status === 'error') {
          icon = 'error';
          color = 'var(--rose)';
        }
        return (
          '<div class="srv-bs-step">' +
            '<div style="display:flex;align-items:center;gap:8px;min-width:0;">' +
              '<span class="material-symbols-outlined' + spin + '" style="font-size:16px;color:' + color + ';">' + icon + '</span>' +
              '<span style="color:var(--text-primary);font-weight:500;">' + esc(step.label) + '</span>' +
              (step.detail ? '<span class="wb-mono" style="font-size:11px;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(step.detail) + '</span>' : '') +
            '</div>' +
            (step.durationMs != null ? '<span class="wb-mono" style="font-size:11px;color:var(--text-secondary);">' + esc(step.durationMs) + 'ms</span>' : '') +
          '</div>'
        );
      }).join('');

      var errHtml = run.error
        ? '<div class="srv-diag-tip" style="margin-left:0;background:var(--rose-soft);border-left-color:var(--rose);">' + esc(run.error) + '</div>'
        : '';

      return '<div class="srv-step-list">' + stepsHtml + errHtml + '</div>';
    }

    function renderBootstrapCard() {
      var server = getServerById(uiState.selectedServerId);
      if (!server) return;
      var eff = getEffectiveServer(server);
      var method = getBootstrapMethod(server);
      var methodObj = BOOTSTRAP_METHODS.find(function (m) { return m.id === method; }) || BOOTSTRAP_METHODS[0];
      var script = getBootstrapScript(adapter, eff, method);
      var run = uiState.bootstrapRunByServer[server.id] || {};
      var isBare = server.agentState === 'bare' || server.agentState === 'offline';

      var bareCallout = isBare
        ? '<div class="srv-bare-callout">' +
            '<span class="material-symbols-outlined">warning_amber</span>' +
            '<div>' +
              '<strong>' + (server.agentState === 'bare' ? '该节点为全新裸机（尚未初始化 Agent）' : '该节点当前离线或 Agent 未响应') + '</strong>' +
              '<p>远端服务器需要运行轻量守护进程 <code class="wb-mono">mcp-relay-agent</code>，才能在统一网关端口完成三件事：<b>① 接收本地 MCP 上传与依赖安装</b>、<b>② 托管子进程与实时日志采集</b>、<b>③ 自动将本地 stdio MCP 桥接为 Streamable HTTP / SSE</b> 供客户端直连。</p>' +
            '</div>' +
          '</div>'
        : '';

      els.cardBootstrap.innerHTML =
        '<div class="srv-card" id="srv-bootstrap-inner">' +
          '<div class="srv-card-head">' +
            '<h2 class="srv-card-title">' +
              '<span class="material-symbols-outlined">terminal</span>' +
              '<span>远程节点初始化 (Bootstrap Remote Agent)</span>' +
            '</h2>' +
            '<div class="srv-runtime-pills" id="srv-runtime-pills">' + renderBootstrapRuntimePills(server) + '</div>' +
          '</div>' +
          '<div class="srv-card-body">' +
            bareCallout +
            '<div class="srv-method-tabs" id="srv-bootstrap-tabs">' +
              BOOTSTRAP_METHODS.map(function (m) {
                var active = m.id === method ? ' is-active' : '';
                return (
                  '<button type="button" class="srv-method-tab' + active + '" data-method="' + m.id + '">' +
                    '<span class="material-symbols-outlined" style="font-size:15px;">' + m.icon + '</span>' +
                    '<span>' + esc(m.label) + '</span>' +
                  '</button>'
                );
              }).join('') +
            '</div>' +
            '<div class="srv-code-shell">' +
              '<div class="srv-code-toolbar">' +
                '<span class="srv-code-filename" id="srv-bootstrap-filename">' + esc(methodObj.filename) + ' · 实时联动上方网关与令牌参数</span>' +
                '<div class="wb-row" style="gap:6px;">' +
                  '<button type="button" class="wb-btn wb-btn-sm" id="srv-copy-script">' +
                    '<span class="material-symbols-outlined" style="font-size:14px;">content_copy</span><span>复制脚本</span>' +
                  '</button>' +
                  '<button type="button" class="wb-btn wb-btn-sm" id="srv-download-script">' +
                    '<span class="material-symbols-outlined" style="font-size:14px;">download</span><span>下载 bootstrap.sh</span>' +
                  '</button>' +
                '</div>' +
              '</div>' +
              '<pre class="srv-code-pre" id="srv-bootstrap-code">' + esc(script) + '</pre>' +
            '</div>' +
            '<div class="srv-bootstrap-actions">' +
              '<div class="wb-row" style="gap:8px;flex-wrap:wrap;">' +
                '<button type="button" class="wb-btn wb-btn-primary wb-btn-sm" id="srv-run-bootstrap"' + (run.running ? ' disabled' : '') + '>' +
                  '<span class="material-symbols-outlined' + (run.running ? ' srv-spin' : '') + '" style="font-size:15px;">' + (run.running ? 'progress_activity' : 'rocket_launch') + '</span>' +
                  '<span>' + (run.running ? '正在初始化并握手验证...' : (server.agentState === 'ready' ? '更新 Agent / 重新验证握手' : '执行初始化 / 验证 Agent 握手')) + '</span>' +
                '</button>' +
                '<button type="button" class="wb-btn wb-btn-ghost wb-btn-sm" id="srv-open-console">' +
                  '<span class="material-symbols-outlined" style="font-size:15px;">terminal</span><span>打开底部日志抽屉</span>' +
                '</button>' +
              '</div>' +
              '<span class="srv-hint wb-mono" id="srv-bootstrap-mode-hint">' +
                (getSettings().connectionMode === 'live'
                  ? 'Live 模式：请先在远端运行脚本，再点击按钮执行真实握手验证'
                  : 'Mock 模式：点击后模拟完整远端初始化流并将节点置为 Agent Ready') +
              '</span>' +
            '</div>' +
            '<div id="srv-bootstrap-progress">' + renderBootstrapProgressHtml(server.id) + '</div>' +
          '</div>' +
        '</div>';

      // Bind method tabs
      els.cardBootstrap.querySelectorAll('.srv-method-tab').forEach(function (tab) {
        tab.addEventListener('click', function () {
          var nextMethod = tab.getAttribute('data-method');
          uiState.bootstrapMethodByServer[server.id] = nextMethod;
          updateDraftField(server.id, 'bootstrapMethod', nextMethod);
          renderBootstrapCard();
        });
      });

      var copyBtn = els.cardBootstrap.querySelector('#srv-copy-script');
      if (copyBtn) {
        copyBtn.addEventListener('click', function () {
          var curCode = els.cardBootstrap.querySelector('#srv-bootstrap-code');
          safeCopy(ui, curCode ? curCode.textContent : script, 'Bootstrap 初始化脚本已复制');
        });
      }

      var dlBtn = els.cardBootstrap.querySelector('#srv-download-script');
      if (dlBtn) {
        dlBtn.addEventListener('click', function () {
          var curCode = els.cardBootstrap.querySelector('#srv-bootstrap-code');
          var safeName = String(eff.name || 'node').replace(/[^a-zA-Z0-9_-]+/g, '-');
          var ok = downloadTextFile('mcp-relay-bootstrap-' + safeName + '.sh', curCode ? curCode.textContent : script);
          safeToast(ui, ok ? '已开始下载 bootstrap.sh' : '下载失败，请使用复制脚本', ok ? 'success' : 'error');
        });
      }

      var runBtn = els.cardBootstrap.querySelector('#srv-run-bootstrap');
      if (runBtn) {
        runBtn.addEventListener('click', function () {
          runBootstrap(server.id);
        });
      }

      var consoleBtn = els.cardBootstrap.querySelector('#srv-open-console');
      if (consoleBtn) {
        consoleBtn.addEventListener('click', function () {
          if (ui && typeof ui.openConsole === 'function') ui.openConsole('logs');
        });
      }
    }

    // ---------------- Card 4: 5-Step Connection Diagnostics ----------------

    function renderDiagnosticsCard() {
      var server = getServerById(uiState.selectedServerId);
      if (!server) return;
      var run = uiState.diagRunByServer[server.id];
      var checks = [];
      if (run && Array.isArray(run.checks) && run.checks.length > 0) {
        checks = run.checks;
      } else if (Array.isArray(server.lastDiagnostics) && server.lastDiagnostics.length > 0) {
        checks = server.lastDiagnostics.map(normalizeDiagCheck);
      } else {
        checks = DEFAULT_DIAG_TEMPLATE.map(function (c) { return Object.assign({}, c); });
      }

      var running = Boolean(run && run.running);
      var failCount = checks.filter(function (c) { return c.status === 'fail'; }).length;
      var warnCount = checks.filter(function (c) { return c.status === 'warn'; }).length;
      var passCount = checks.filter(function (c) { return c.status === 'pass'; }).length;

      var summaryBadge = '<span class="wb-badge wb-badge-neutral">待检测</span>';
      if (running) {
        summaryBadge = '<span class="wb-badge wb-badge-cyan"><span class="material-symbols-outlined srv-spin" style="font-size:12px;">progress_activity</span>检测中</span>';
      } else if (failCount > 0) {
        summaryBadge = '<span class="wb-badge wb-badge-rose">' + failCount + ' 项失败</span>';
      } else if (warnCount > 0) {
        summaryBadge = '<span class="wb-badge wb-badge-amber">' + warnCount + ' 项告警</span>';
      } else if (passCount > 0 && passCount === checks.length) {
        summaryBadge = '<span class="wb-badge wb-badge-emerald">' + passCount + '/' + checks.length + ' 全部通过</span>';
      }

      var rowsHtml = checks.map(function (c, idx) {
        var icon = 'radio_button_unchecked';
        var iconColor = 'var(--text-muted)';
        var badgeHtml = '<span class="wb-badge wb-badge-neutral">待测</span>';
        var rowCls = '';
        var spin = '';

        if (c.status === 'running') {
          icon = 'progress_activity';
          iconColor = 'var(--accent)';
          spin = ' srv-spin';
          badgeHtml = '<span class="wb-badge wb-badge-cyan">检测中</span>';
        } else if (c.status === 'pass') {
          icon = 'check_circle';
          iconColor = 'var(--emerald)';
          badgeHtml = '<span class="wb-badge wb-badge-emerald">PASS</span>';
        } else if (c.status === 'warn') {
          icon = 'warning';
          iconColor = 'var(--amber)';
          rowCls = ' is-warn';
          badgeHtml = '<span class="wb-badge wb-badge-amber">WARN</span>';
        } else if (c.status === 'fail') {
          icon = 'cancel';
          iconColor = 'var(--rose)';
          rowCls = ' is-fail';
          badgeHtml = '<span class="wb-badge wb-badge-rose">FAIL</span>';
        }

        var latHtml = c.latencyMs != null && c.status !== 'pending' && c.status !== 'running'
          ? '<span style="color:var(--text-muted);">' + esc(c.latencyMs) + 'ms</span>'
          : '';

        var tipHtml = (c.status === 'fail' || c.status === 'warn') && c.remediation
          ? '<div class="srv-diag-tip"><strong>修复建议：</strong>' + esc(c.remediation) + '</div>'
          : '';

        return (
          '<div class="srv-diag-row' + rowCls + '">' +
            '<div class="srv-diag-main">' +
              '<div class="srv-diag-left">' +
                '<span class="material-symbols-outlined' + spin + '" style="font-size:17px;color:' + iconColor + ';">' + icon + '</span>' +
                '<span class="srv-diag-title">' + (idx + 1) + '. ' + esc(c.label) + '</span>' +
              '</div>' +
              '<div class="srv-diag-right">' +
                latHtml +
                badgeHtml +
              '</div>' +
            '</div>' +
            (c.detail ? '<div class="srv-diag-detail">' + esc(c.detail) + '</div>' : '') +
            tipHtml +
          '</div>'
        );
      }).join('');

      var checkedText = formatRelTime(ui, (run && run.updatedAt) || server.lastCheckedAt);

      els.diagSlot.innerHTML =
        '<div class="srv-card" id="srv-card-diagnostics">' +
          '<div class="srv-card-head">' +
            '<h2 class="srv-card-title">' +
              '<span class="material-symbols-outlined" style="color:' + (failCount > 0 ? 'var(--rose)' : 'var(--emerald)') + ';">verified</span>' +
              '<span>连接诊断结果 (5 步校验)</span>' +
            '</h2>' +
            '<div class="wb-row" style="gap:8px;align-items:center;">' +
              summaryBadge +
              '<span class="srv-hint wb-mono">' + esc(checkedText) + '</span>' +
              '<button type="button" class="wb-btn wb-btn-sm wb-btn-ghost" id="srv-diag-rerun" title="立即重新测试连接"' + (running ? ' disabled' : '') + '>' +
                '<span class="material-symbols-outlined' + (running ? ' srv-spin' : '') + '" style="font-size:15px;">refresh</span>' +
              '</button>' +
            '</div>' +
          '</div>' +
          '<div class="srv-card-body" style="gap:8px;">' +
            rowsHtml +
          '</div>' +
        '</div>';

      var rerunBtn = els.diagSlot.querySelector('#srv-diag-rerun');
      if (rerunBtn) {
        rerunBtn.addEventListener('click', function () {
          runDiagnostics(server.id);
        });
      }
    }

    // ---------------- Card 5: Deployed MCPs on This Node ----------------

    function renderDeployedMcpsCard() {
      var server = getServerById(uiState.selectedServerId);
      if (!server) return;
      var attached = getMcps().filter(function (m) { return m.serverId === server.id; });
      var runningCount = attached.filter(function (m) { return m.status === 'running'; }).length;

      var bodyHtml = '';
      if (attached.length === 0) {
        bodyHtml =
          '<div class="wb-empty" style="padding:24px 16px;">' +
            '<span class="material-symbols-outlined" style="font-size:28px;color:var(--text-muted);">deployed_code</span>' +
            '<div style="font-size:13px;font-weight:500;color:var(--text-secondary);margin-top:6px;">该节点暂未部署 MCP 实例</div>' +
            '<div style="font-size:12px;color:var(--text-muted);margin:4px 0 12px;">' +
              (server.agentState === 'bare'
                ? '请先在上方初始化远端 Agent，就绪后即可从 MCP 部署工作台上传本地 MCP 到此节点。'
                : '可直接将本地 stdio / HTTP / SSE MCP 一键上传并托管到此节点。') +
            '</div>' +
            '<div class="wb-row" style="gap:8px;justify-content:center;flex-wrap:wrap;">' +
              (server.agentState === 'bare'
                ? '<button type="button" class="wb-btn wb-btn-sm" id="srv-empty-goto-bs">前往初始化 Agent</button>'
                : '') +
              '<button type="button" class="wb-btn wb-btn-sm wb-btn-primary" id="srv-empty-deploy-mcp">+ 部署新 MCP 到此节点</button>' +
            '</div>' +
          '</div>';
      } else {
        bodyHtml =
          '<div style="display:flex;flex-direction:column;gap:8px;">' +
            attached.map(function (mcp) {
              var dotColor = 'var(--text-muted)';
              var pulseCls = '';
              if (mcp.status === 'running') {
                dotColor = 'var(--emerald)';
                pulseCls = ' wb-dot-pulse';
              } else if (mcp.status === 'degraded' || mcp.status === 'deploying') {
                dotColor = 'var(--amber)';
              } else if (mcp.status === 'stopped') {
                dotColor = 'var(--rose)';
              }
              var toolsCount = mcp.toolsCount != null ? mcp.toolsCount : (Array.isArray(mcp.tools) ? mcp.tools.length : 0);
              var protoLabel = mcp.exposedProtocol || mcp.transport || 'MCP';
              var epUrl = mcp.endpointUrl || getMcpExposedUrl(adapter, server, mcp.slug);

              return (
                '<div class="srv-mcp-row">' +
                  '<div class="srv-mcp-info">' +
                    '<div class="srv-mcp-top">' +
                      '<span class="wb-dot' + pulseCls + '" style="background:' + dotColor + ';width:8px;height:8px;border-radius:9999px;display:inline-block;flex-shrink:0;"></span>' +
                      '<span class="srv-mcp-name">' + esc(mcp.name) + '</span>' +
                      (mcp.version ? '<span class="wb-mono" style="font-size:10.5px;color:var(--text-muted);">v' + esc(mcp.version) + '</span>' : '') +
                      '<span class="wb-badge wb-badge-violet wb-mono">' + esc(protoLabel) + '</span>' +
                      '<span class="wb-badge wb-badge-neutral wb-mono">' + toolsCount + ' Tools</span>' +
                    '</div>' +
                    '<div class="srv-mcp-endpoint" title="' + esc(epUrl) + '">' + esc(epUrl) + '</div>' +
                  '</div>' +
                  '<div class="srv-mcp-actions">' +
                    '<button type="button" class="wb-btn wb-btn-sm wb-btn-ghost srv-mcp-copy-ep" data-ep="' + esc(epUrl) + '" title="复制接入 URL">' +
                      '<span class="material-symbols-outlined" style="font-size:14px;">content_copy</span>' +
                    '</button>' +
                    '<button type="button" class="wb-btn wb-btn-sm srv-mcp-manage" data-mcp-id="' + esc(mcp.id) + '">' +
                      '<span>前往管理 →</span>' +
                    '</button>' +
                  '</div>' +
                '</div>'
              );
            }).join('') +
          '</div>' +
          '<button type="button" class="wb-btn wb-btn-sm srv-add-quick-btn" id="srv-foot-deploy-mcp" style="margin-top:4px;">' +
            '<span class="material-symbols-outlined" style="font-size:15px;">upload</span>' +
            '<span>+ 部署新 MCP 到此节点</span>' +
          '</button>';
      }

      els.mcpsSlot.innerHTML =
        '<div class="srv-card" id="srv-card-mcps">' +
          '<div class="srv-card-head">' +
            '<h2 class="srv-card-title">' +
              '<span class="material-symbols-outlined">dns</span>' +
              '<span>该节点已部署 MCP</span>' +
            '</h2>' +
            '<div class="wb-row" style="gap:8px;align-items:center;">' +
              '<span class="wb-badge ' + (runningCount > 0 ? 'wb-badge-emerald' : 'wb-badge-neutral') + ' wb-mono">' + runningCount + ' / ' + attached.length + ' Running</span>' +
              '<button type="button" class="wb-btn wb-btn-sm" id="srv-head-deploy-mcp">+ 部署新 MCP 到此节点</button>' +
            '</div>' +
          '</div>' +
          '<div class="srv-card-body">' + bodyHtml + '</div>' +
        '</div>';

      function goDeployHere() {
        if (typeof ctx.navigate === 'function') {
          ctx.navigate('mcp-hub', { serverId: server.id, focusUpload: true });
        }
      }

      var headDeploy = els.mcpsSlot.querySelector('#srv-head-deploy-mcp');
      var emptyDeploy = els.mcpsSlot.querySelector('#srv-empty-deploy-mcp');
      var footDeploy = els.mcpsSlot.querySelector('#srv-foot-deploy-mcp');
      var emptyBs = els.mcpsSlot.querySelector('#srv-empty-goto-bs');
      if (headDeploy) headDeploy.addEventListener('click', goDeployHere);
      if (emptyDeploy) emptyDeploy.addEventListener('click', goDeployHere);
      if (footDeploy) footDeploy.addEventListener('click', goDeployHere);
      if (emptyBs) emptyBs.addEventListener('click', scrollToBootstrap);

      els.mcpsSlot.querySelectorAll('.srv-mcp-manage').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var mcpId = btn.getAttribute('data-mcp-id');
          if (typeof ctx.navigate === 'function') {
            ctx.navigate('mcp-hub', { serverId: server.id, inspectMcpId: mcpId });
          }
        });
      });

      els.mcpsSlot.querySelectorAll('.srv-mcp-copy-ep').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var ep = btn.getAttribute('data-ep');
          safeCopy(ui, ep, 'MCP Endpoint URL 已复制');
        });
      });
    }

    function renderRightWorkspace() {
      var servers = getServers();
      var server = getServerById(uiState.selectedServerId);
      if (!server && servers.length > 0) {
        uiState.selectedServerId = servers[0].id;
        server = servers[0];
      }

      if (!server) {
        els.detailWorkspace.style.display = 'none';
        els.detailEmpty.style.display = 'block';
        els.detailEmpty.innerHTML =
          '<div class="srv-card">' +
            '<div class="wb-empty" style="padding:56px 24px;">' +
              '<span class="material-symbols-outlined" style="font-size:42px;color:var(--accent);">dns</span>' +
              '<h2 style="margin:10px 0 6px;font-family:var(--font-display);font-size:17px;">尚未配置任何远端服务器节点</h2>' +
              '<p style="margin:0 0 18px;font-size:13px;color:var(--text-secondary);max-width:460px;">你可以新增一台全新 Linux VPS、连接已部署 Agent 的远端节点，或一键添加本机联调节点 (127.0.0.1:8443)。</p>' +
              '<button type="button" class="wb-btn wb-btn-primary" id="srv-zero-add-btn">' +
                '<span class="material-symbols-outlined" style="font-size:17px;">dns</span><span>+ 新增独立服务器</span>' +
              '</button>' +
            '</div>' +
          '</div>';
        var zBtn = els.detailEmpty.querySelector('#srv-zero-add-btn');
        if (zBtn) zBtn.addEventListener('click', handleOpenCreateModal);
        return;
      }

      els.detailEmpty.style.display = 'none';
      els.detailWorkspace.style.display = 'flex';

      renderNodeHeader();
      renderDirtyBar();
      if (uiState.renderedFormServerId !== server.id) {
        renderTopForms();
      } else {
        syncCardFooterState();
      }
      renderBootstrapCard();
      renderDiagnosticsCard();
      renderDeployedMcpsCard();
    }

    // ---------------- Actions ----------------

    function setAsDefault(serverId) {
      var target = getServerById(serverId);
      if (!target) return;
      store.updateServer(serverId, { isDefault: true });
      if (typeof store.setActiveServer === 'function') {
        store.setActiveServer(serverId);
      }
      safeToast(ui, '已将「' + target.name + '」设为默认部署目标', 'success');
      renderLeftList();
      renderNodeHeader();
    }

    function cloneServer(serverId) {
      if (typeof store.cloneServer !== 'function') {
        safeToast(ui, '当前版本不支持克隆操作', 'error');
        return;
      }
      var cloned = store.cloneServer(serverId);
      if (cloned && cloned.id) {
        safeToast(ui, '已克隆服务器配置「' + cloned.name + '」', 'success');
        selectServer(cloned.id);
      }
    }

    function deleteServer(serverId) {
      var target = getServerById(serverId);
      if (!target) return;
      var attached = getMcps().filter(function (m) { return m.serverId === serverId; });
      var previewNames = attached.slice(0, 3).map(function (m) { return m.name; }).join('、');
      var extra = attached.length > 3 ? ' 等' : '';

      var message = attached.length > 0
        ? '确定要删除独立服务器「' + target.name + '」(' + (target.host || '未填 Host') + ') 吗？该节点当前关联了 ' + attached.length + ' 个已部署 MCP 实例（' + previewNames + extra + '），删除后这些 MCP 的工作台记录也将一并移除，且不可撤销。'
        : '确定要删除独立服务器「' + target.name + '」(' + (target.host || '未填 Host') + ') 吗？该节点当前关联 0 个 MCP 实例，删除后不可撤销。';

      safeConfirm(ui, {
        title: '删除服务器节点',
        message: message,
        confirmText: '确认删除',
        cancelText: '取消',
        danger: true
      }).then(function (ok) {
        if (!ok || destroyed) return;
        delete uiState.drafts[serverId];
        delete uiState.diagRunByServer[serverId];
        delete uiState.bootstrapRunByServer[serverId];
        store.deleteServer(serverId);

        var remaining = getServers();
        uiState.selectedServerId = remaining.length > 0 ? remaining[0].id : null;
        uiState.renderedFormServerId = null;
        renderEnvPills();
        renderLeftList();
        renderRightWorkspace();
        safeToast(ui, '已删除服务器「' + target.name + '」', 'info');
      });
    }

    function scrollToBootstrap() {
      var el = els.cardBootstrap.querySelector('#srv-bootstrap-inner') || els.cardBootstrap;
      if (!el) return;
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (_) {}
      el.classList.add('is-highlighted');
      setTimeout(function () {
        if (!destroyed && el) el.classList.remove('is-highlighted');
      }, 1800);
    }

    function logConsole(level, serverName, source, message, category) {
      if (typeof store.appendConsoleLog === 'function') {
        store.appendConsoleLog({
          level: level || 'INFO',
          server: serverName || 'cluster',
          source: source || 'servers',
          message: message,
          category: category || 'diagnostics'
        });
      }
    }

    function runDiagnostics(serverId, opts) {
      var quiet = opts && opts.quiet;
      var server = getServerById(serverId);
      if (!server) return Promise.resolve({ ok: false });

      var draftServer = getEffectiveServer(server);
      var validation = validateServerForDiagnostics(draftServer);

      if (!validation.valid) {
        uiState.diagRunByServer[serverId] = {
          running: false,
          checks: validation.checks,
          rttMs: null,
          updatedAt: new Date().toISOString()
        };
        var summaryMsg = validation.errors.map(function (e) { return e.message; }).join('；');
        logConsole('WARN', draftServer.name, 'diagnostics', '连接诊断前置校验未通过：' + summaryMsg, 'diagnostics');
        if (!quiet) {
          safeToast(ui, '配置校验未通过：' + validation.errors[0].message, 'warning', 4200);
        }
        if (uiState.selectedServerId === serverId) {
          renderDiagnosticsCard();
          var diagCard = els.diagSlot.querySelector('#srv-card-diagnostics');
          if (diagCard) {
            diagCard.classList.add('is-highlighted');
            setTimeout(function () { if (!destroyed) diagCard.classList.remove('is-highlighted'); }, 1400);
          }
        }
        return Promise.resolve({ ok: false, checks: validation.checks });
      }

      var workingChecks = DEFAULT_DIAG_TEMPLATE.map(function (c, i) {
        return {
          id: c.id,
          label: c.label,
          status: i === 0 ? 'running' : 'pending',
          latencyMs: null,
          detail: i === 0 ? '正在发起探测...' : '排队中...',
          remediation: ''
        };
      });

      uiState.diagRunByServer[serverId] = {
        running: true,
        checks: workingChecks,
        rttMs: null,
        updatedAt: null
      };

      if (uiState.selectedServerId === serverId) {
        renderNodeHeader();
        renderDiagnosticsCard();
      }
      renderLeftList();

      function handleStep(arg1, arg2, arg3) {
        if (destroyed) return;
        if (Array.isArray(arg1)) {
          workingChecks = arg1.map(normalizeDiagCheck);
        } else if (arg1 && typeof arg1 === 'object') {
          var norm = normalizeDiagCheck(arg1, workingChecks.length);
          var idx = workingChecks.findIndex(function (c) { return c.id === norm.id; });
          if (idx !== -1) {
            workingChecks[idx] = norm;
            if (norm.status !== 'running' && idx + 1 < workingChecks.length && workingChecks[idx + 1].status === 'pending') {
              workingChecks[idx + 1].status = 'running';
              workingChecks[idx + 1].detail = '正在检测...';
            }
          } else {
            workingChecks.push(norm);
          }
        } else if (typeof arg1 === 'string') {
          var found = workingChecks.find(function (c) { return c.id === arg1 || c.label === arg1; });
          if (found) {
            found.status = arg2 === 'ok' ? 'pass' : (arg2 || 'running');
            if (arg3) found.detail = String(arg3);
          }
        }
        uiState.diagRunByServer[serverId].checks = workingChecks.slice();
        if (uiState.selectedServerId === serverId) {
          renderDiagnosticsCard();
        }
      }

      var callPromise;
      if (adapter && typeof adapter.testServerConnection === 'function') {
        try {
          callPromise = Promise.resolve(adapter.testServerConnection(draftServer, handleStep));
        } catch (syncErr) {
          callPromise = Promise.reject(syncErr);
        }
      } else {
        callPromise = Promise.reject(new Error('Adapter testServerConnection 未就绪'));
      }

      return callPromise.then(function (res) {
        if (destroyed) return res;
        var rawChecks = (res && Array.isArray(res.checks) && res.checks.length > 0)
          ? res.checks.map(normalizeDiagCheck)
          : workingChecks.map(normalizeDiagCheck);

        // If an early failure returned only 1–2 checks, show remaining canonical checks as skipped
        var finalChecks = rawChecks.slice();
        if (finalChecks.length < 4 && !(res && res.ok)) {
          var seen = {};
          finalChecks.forEach(function (c) { seen[c.id] = true; });
          DEFAULT_DIAG_TEMPLATE.forEach(function (tpl) {
            if (!seen[tpl.id]) {
              finalChecks.push({
                id: tpl.id,
                label: tpl.label,
                status: 'warn',
                latencyMs: 0,
                detail: '因前置阶段未通过而跳过',
                remediation: ''
              });
            }
          });
        }

        var ok = Boolean(res && res.ok);
        var rtt = res && res.rttMs != null ? res.rttMs : null;
        var nowIso = new Date().toISOString();

        var nextAgentState = (res && res.agentState)
          ? res.agentState
          : (ok ? 'ready' : (finalChecks[0] && finalChecks[0].status === 'pass' ? 'bare' : 'offline'));

        uiState.diagRunByServer[serverId] = {
          running: false,
          checks: finalChecks,
          rttMs: rtt,
          updatedAt: nowIso
        };

        var storePatch = {
          lastCheckedAt: nowIso,
          lastDiagnostics: finalChecks,
          agentState: nextAgentState
        };
        if (rtt != null) storePatch.latencyMs = rtt;
        if (res && res.runtimes && Object.keys(res.runtimes).length > 0) {
          storePatch.runtimes = res.runtimes;
        }
        if (res && res.agentVersion) {
          storePatch.agentVersion = res.agentVersion;
        }
        store.updateServer(serverId, storePatch);

        if (!quiet) {
          if (ok) {
            safeToast(ui, '「' + draftServer.name + '」连接诊断通过' + (rtt != null ? ' (' + rtt + 'ms)' : ''), 'success');
          } else {
            safeToast(ui, '「' + draftServer.name + '」连接诊断未完全通过，请查看修复建议', 'warning', 4200);
          }
        }

        renderLeftList();
        if (uiState.selectedServerId === serverId) {
          renderNodeHeader();
          renderDiagnosticsCard();
          var rtContainer = els.cardBootstrap.querySelector('#srv-runtime-pills');
          var latestSrv = getServerById(serverId);
          if (rtContainer && latestSrv) {
            rtContainer.innerHTML = renderBootstrapRuntimePills(latestSrv);
          }
        }
        return res;
      }).catch(function (err) {
        if (destroyed) return { ok: false };
        var errMsg = (err && err.message) ? err.message : String(err || '网络请求失败');
        var failChecks = workingChecks.map(function (c, i) {
          if (i === 0) {
            return normalizeDiagCheck({
              id: c.id,
              label: c.label,
              status: 'fail',
              latencyMs: 0,
              detail: '连接异常：' + errMsg,
              remediation: '请确认目标网关已监听、防火墙放行端口，并在 Live 模式下确认远端开启了 CORS 跨域响应头。'
            }, i);
          }
          return normalizeDiagCheck({
            id: c.id,
            label: c.label,
            status: 'warn',
            latencyMs: 0,
            detail: '因前置连接中断而跳过',
            remediation: ''
          }, i);
        });

        var nowIso = new Date().toISOString();
        uiState.diagRunByServer[serverId] = {
          running: false,
          checks: failChecks,
          rttMs: null,
          updatedAt: nowIso
        };
        store.updateServer(serverId, {
          lastCheckedAt: nowIso,
          agentState: 'offline',
          latencyMs: null,
          lastDiagnostics: failChecks
        });
        logConsole('ERROR', draftServer.name, 'diagnostics', '诊断请求失败：' + errMsg, 'diagnostics');
        if (!quiet) {
          safeToast(ui, '连接测试失败：' + errMsg, 'error', 4200);
        }
        renderLeftList();
        if (uiState.selectedServerId === serverId) {
          renderNodeHeader();
          renderDiagnosticsCard();
        }
        return { ok: false, error: errMsg };
      });
    }

    function runBatchHealthCheck() {
      if (uiState.batchHealth.running) {
        safeToast(ui, '批量健康检测正在进行中...', 'info');
        return;
      }
      var servers = getServers();
      if (servers.length === 0) {
        safeToast(ui, '当前没有可检测的服务器节点', 'warning');
        return;
      }

      uiState.batchHealth = {
        running: true,
        total: servers.length,
        completed: 0
      };
      renderBatchBar();
      logConsole('INFO', 'cluster', 'health-check', '开始对 ' + servers.length + ' 台独立服务器执行批量健康检测...', 'diagnostics');

      var readyTotal = 0;
      var failTotal = 0;
      var chain = Promise.resolve();

      servers.forEach(function (srv) {
        chain = chain.then(function () {
          if (destroyed) return;
          return runDiagnostics(srv.id, { quiet: true }).then(function (res) {
            if (destroyed) return;
            if (res && res.ok) readyTotal++;
            else failTotal++;
            uiState.batchHealth.completed++;
            renderBatchBar();
          });
        });
      });

      chain.then(function () {
        if (destroyed) return;
        uiState.batchHealth.running = false;
        renderBatchBar();
        renderLeftList();
        renderNodeHeader();
        var summary = '批量健康检测完成：' + readyTotal + ' 台就绪' + (failTotal > 0 ? '，' + failTotal + ' 台需处理' : '');
        logConsole(failTotal > 0 ? 'WARN' : 'INFO', 'cluster', 'health-check', summary, 'diagnostics');
        safeToast(ui, summary, failTotal > 0 ? 'warning' : 'success', 4000);
      });
    }

    function runBootstrap(serverId) {
      var server = getServerById(serverId);
      if (!server) return;

      var entry = ensureDraft(server);
      var eff = getEffectiveServer(server);
      var validation = validateServerForDiagnostics(eff);
      if (!validation.valid) {
        safeToast(ui, '初始化前请先完善配置：' + validation.errors[0].message, 'warning', 4200);
        runDiagnostics(serverId, { quiet: true });
        return;
      }

      // Auto-save dirty draft so store & bootstrap stay aligned
      if (entry.dirty) {
        if (!saveDraft(serverId, { silent: true })) return;
        server = getServerById(serverId);
        eff = getEffectiveServer(server);
      }

      var method = getBootstrapMethod(server);
      var steps = [];

      uiState.bootstrapRunByServer[serverId] = {
        running: true,
        steps: steps,
        ok: null,
        error: null
      };

      if (ui && typeof ui.openConsole === 'function') {
        ui.openConsole('logs');
      }

      if (uiState.selectedServerId === serverId) {
        renderBootstrapCard();
      }

      function onStep(arg1, arg2, arg3) {
        if (destroyed) return;
        if (Array.isArray(arg1)) {
          steps = arg1.map(normalizeBootstrapStep);
        } else if (arg1 && typeof arg1 === 'object') {
          var norm = normalizeBootstrapStep(arg1, steps.length);
          var idx = steps.findIndex(function (s) { return s.id === norm.id || s.label === norm.label; });
          if (idx !== -1) {
            steps[idx] = norm;
          } else {
            for (var j = 0; j < steps.length; j++) {
              if (steps[j].status === 'running') steps[j].status = 'done';
            }
            steps.push(norm);
          }
        } else if (typeof arg1 === 'string') {
          var label = arg1;
          var st = arg2 || 'done';
          steps.push(normalizeBootstrapStep({ label: label, status: st, detail: arg3 || '' }, steps.length));
        }

        uiState.bootstrapRunByServer[serverId].steps = steps.slice();
        if (uiState.selectedServerId === serverId) {
          var prog = els.cardBootstrap.querySelector('#srv-bootstrap-progress');
          if (prog) prog.innerHTML = renderBootstrapProgressHtml(serverId);
        }
      }

      var callPromise;
      if (adapter && typeof adapter.bootstrapServer === 'function') {
        try {
          callPromise = Promise.resolve(adapter.bootstrapServer(eff, method, onStep));
        } catch (syncErr) {
          callPromise = Promise.reject(syncErr);
        }
      } else {
        callPromise = Promise.reject(new Error('Adapter bootstrapServer 未就绪'));
      }

      callPromise.then(function (res) {
        if (destroyed) return;
        var ok = Boolean(res && res.ok);
        if (ok) {
          steps = steps.map(function (s) {
            return Object.assign({}, s, { status: s.status === 'error' ? 'error' : 'done' });
          });
          if (steps.length === 0) {
            steps.push({ id: 'ready', label: 'mcp-relay-agent 握手成功，stdio->HTTP/SSE 桥接已就绪', status: 'done', detail: 'v' + ((res && res.agentVersion) || '1.2.0'), durationMs: null });
          }
          uiState.bootstrapRunByServer[serverId] = {
            running: false,
            steps: steps,
            ok: true,
            error: null
          };

          var latestSrv = getServerById(serverId) || server;
          var nextPatch = {
            agentState: 'ready',
            agentVersion: (res && res.agentVersion) || latestSrv.agentVersion || '1.2.0',
            bootstrapMethod: method,
            lastCheckedAt: latestSrv.lastCheckedAt || new Date().toISOString()
          };
          if (res && res.runtimes && Object.keys(res.runtimes).length > 0) {
            nextPatch.runtimes = res.runtimes;
          } else if (!latestSrv.runtimes || Object.keys(latestSrv.runtimes).length === 0) {
            nextPatch.runtimes = { node: 'v22.11.0', python3: '3.12.3', uv: '0.5.14', docker: '27.3.1', bridge: 'ready' };
          }
          if (latestSrv.latencyMs == null) nextPatch.latencyMs = 22;

          store.updateServer(serverId, nextPatch);
          delete uiState.diagRunByServer[serverId];
          safeToast(ui, '节点「' + eff.name + '」Agent 初始化成功，已就绪可部署 MCP！', 'success', 4200);
        } else {
          var errText = (res && res.error)
            ? res.error
            : '尚未检测到远端 mcp-relay-agent 响应：请先复制上方初始化脚本到目标主机运行，确认端口放行后再点击验证握手。';
          uiState.bootstrapRunByServer[serverId] = {
            running: false,
            steps: steps.map(function (s) { return s.status === 'running' ? Object.assign({}, s, { status: 'error' }) : s; }),
            ok: false,
            error: errText
          };
          safeToast(ui, '未能与远端 Agent 完成握手，请检查远端脚本执行状态', 'warning', 4500);
        }

        renderLeftList();
        if (uiState.selectedServerId === serverId) {
          renderNodeHeader();
          renderBootstrapCard();
          renderDiagnosticsCard();
          renderDeployedMcpsCard();
        }
      }).catch(function (err) {
        if (destroyed) return;
        var msg = (err && err.message) ? err.message : String(err || '初始化异常');
        uiState.bootstrapRunByServer[serverId] = {
          running: false,
          steps: steps.map(function (s) { return s.status === 'running' ? Object.assign({}, s, { status: 'error' }) : s; }),
          ok: false,
          error: msg
        };
        safeToast(ui, '节点初始化未完成：' + msg, 'warning', 4600);
        if (uiState.selectedServerId === serverId) {
          renderBootstrapCard();
        }
      });
    }

    function handleOpenCreateModal(presetId) {
      openCreateServerModal(ctx, function (created, opts) {
        if (destroyed || !created) return;
        uiState.selectedServerId = created.id;
        uiState.renderedFormServerId = null;
        renderEnvPills();
        renderLeftList();
        renderRightWorkspace();
        if (opts && opts.autoTest) {
          runDiagnostics(created.id);
        } else if (opts && opts.scrollToBootstrap) {
          setTimeout(scrollToBootstrap, 80);
        }
      }, typeof presetId === 'string' ? presetId : undefined);
    }

    // ---------------- External Store Change Handling (Focus-Safe) ----------------

    function handleExternalStateChange(state) {
      if (destroyed) return;
      var servers = (state && state.servers) || [];

      // If active server changed externally from topbar switcher, follow it safely while keeping drafts per-server
      if (state && state.activeServerId && state.activeServerId !== lastStoreActiveServerId) {
        lastStoreActiveServerId = state.activeServerId;
        if (servers.some(function (s) { return s.id === state.activeServerId; })) {
          uiState.selectedServerId = state.activeServerId;
          uiState.renderedFormServerId = null;
          renderEnvPills();
          renderLeftList();
          renderRightWorkspace();
          return;
        }
      }

      // Handle deletion of currently selected server from outside
      if (uiState.selectedServerId && !servers.some(function (s) { return s.id === uiState.selectedServerId; })) {
        uiState.selectedServerId = servers.length > 0 ? servers[0].id : null;
        uiState.renderedFormServerId = null;
        renderEnvPills();
        renderLeftList();
        renderRightWorkspace();
        return;
      }

      // If no server was selected and servers appeared (e.g. importConfig / resetDemoData)
      if (!uiState.selectedServerId && servers.length > 0) {
        uiState.selectedServerId = servers[0].id;
        uiState.renderedFormServerId = null;
        renderEnvPills();
        renderLeftList();
        renderRightWorkspace();
        return;
      }

      // Incremental updates ONLY — NEVER tear down Card 1 / Card 2 inputs while user may be typing!
      renderLeftList();

      var selected = getServerById(uiState.selectedServerId);
      if (!selected) return;

      // Keep clean drafts synced with external changes without touching dirty drafts or focused inputs
      var draftEntry = uiState.drafts[selected.id];
      if (draftEntry && !draftEntry.dirty) {
        draftEntry.data = extractEditableData(selected);
        var activeEl = document.activeElement;
        els.cardsTop.querySelectorAll('[data-field]').forEach(function (el) {
          if (el === activeEl) return;
          var f = el.getAttribute('data-field');
          var nextVal = draftEntry.data[f] == null ? '' : String(draftEntry.data[f]);
          if (el.value !== nextVal) {
            el.value = nextVal;
          }
        });
      }

      renderNodeHeader();
      renderDeployedMcpsCard();

      // Update runtime pills & mode hint in Card 3 without wiping code selection
      var rtEl = els.cardBootstrap.querySelector('#srv-runtime-pills');
      if (rtEl) {
        rtEl.innerHTML = renderBootstrapRuntimePills(selected);
      }
      var modeHintEl = els.cardBootstrap.querySelector('#srv-bootstrap-mode-hint');
      if (modeHintEl) {
        modeHintEl.textContent = getSettings().connectionMode === 'live'
          ? 'Live 模式：请先在远端运行脚本，再点击按钮执行真实握手验证'
          : 'Mock 模式：点击后模拟完整远端初始化流并将节点置为 Agent Ready';
      }

      // Only refresh diagnostics card if not currently streaming a local run
      var activeDiag = uiState.diagRunByServer[selected.id];
      if (!activeDiag || !activeDiag.running) {
        renderDiagnosticsCard();
      }
    }

    // ---------------- Initial Render & Route Params ----------------

    renderEnvPills();
    renderBatchBar();
    renderLeftList();
    renderRightWorkspace();

    var rp = ctx.routeParams || {};
    if (rp.serverId) {
      var selectedCard = els.listBody.querySelector('.srv-item[data-server-id="' + rp.serverId + '"]');
      if (selectedCard && typeof selectedCard.scrollIntoView === 'function') {
        try { selectedCard.scrollIntoView({ block: 'nearest' }); } catch (_) {}
      }
    }
    if (rp.openBootstrap) {
      setTimeout(function () {
        if (!destroyed) scrollToBootstrap();
      }, 90);
    }
    if (rp.createNew) {
      setTimeout(function () {
        if (!destroyed) handleOpenCreateModal(rp.preset);
      }, 60);
    }

    function cleanup() {
      destroyed = true;
      clearTimeout(autoSaveTimer);
      window.removeEventListener('keydown', onKeyDown);
      if (activeController && activeController._id === controller._id) {
        activeController = null;
      }
    }

    var controller = {
      _id: Date.now() + Math.random(),
      openCreateModal: handleOpenCreateModal,
      runBatchHealthCheck: runBatchHealthCheck,
      onStateChange: handleExternalStateChange,
      cleanup: cleanup
    };

    activeController = controller;
    return controller;
  }

  // ---------------- Page Registration ----------------

  if (typeof window.MCPRelay.registerPage === 'function') {
    window.MCPRelay.registerPage({
      id: 'servers',
      group: 'workspace',
      title: '服务器配置',
      enTitle: 'Remote Servers & Agent',
      description: '独立管理多台远端服务器 SSH/网关凭证、初始化远程 Agent 与 5 步连接诊断',
      icon: 'dns',
      order: 20,
      shortcut: '2',
      badge: function (state) {
        var servers = (state && state.servers) || [];
        var total = servers.length;
        var ready = servers.filter(function (s) { return s.agentState === 'ready'; }).length;
        return {
          text: ready + '/' + total,
          tone: total > 0 && ready === total ? 'emerald' : 'cyan'
        };
      },
      headerActions: function (ctx) {
        return [
          {
            id: 'servers-batch-health',
            label: '批量健康检测',
            icon: 'vital_signs',
            variant: 'default',
            onClick: function () {
              if (activeController) {
                activeController.runBatchHealthCheck();
              } else {
                safeToast(ctx.ui, '请先切换到服务器配置页面', 'info');
              }
            }
          },
          {
            id: 'servers-add-new',
            label: '+ 新增服务器',
            icon: 'dns',
            variant: 'primary',
            onClick: function () {
              if (activeController) {
                activeController.openCreateModal();
              } else {
                openCreateServerModal(ctx);
              }
            }
          }
        ];
      },
      mount: function (container, ctx) {
        injectStyles();
        var controller = createController(container, ctx);
        return function () {
          controller.cleanup();
        };
      },
      onStateChange: function (state) {
        if (activeController) {
          activeController.onStateChange(state);
        }
      }
    });
  }
})();
