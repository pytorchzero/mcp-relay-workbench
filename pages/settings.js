(function () {
  'use strict';

  if (!window.MCPRelay || typeof window.MCPRelay.registerPage !== 'function') {
    return;
  }

  var STYLE_ID = 'page-settings-styles';
  var DEMO_EXT_ID = 'audit-preview';
  var DEFAULT_IGNORE_PATTERNS = '.git, node_modules, .venv, __pycache__, .DS_Store';

  var CATEGORIES = [
    { id: 'appearance', label: '外观 Appearance', shortLabel: '外观', icon: 'palette' },
    { id: 'general', label: '通用与连接 General', shortLabel: '通用与连接', icon: 'cable' },
    { id: 'deploy', label: '部署默认策略 Deploy', shortLabel: '部署策略', icon: 'rocket_launch' },
    { id: 'security', label: '安全与数据管理 Security', shortLabel: '安全与备份', icon: 'shield_lock' },
    { id: 'extensions', label: '子页面扩展注册表 Extensions', shortLabel: '扩展注册表', icon: 'extension' }
  ];

  var THEME_VARIANTS = [
    {
      id: 'obsidian',
      name: 'Obsidian 深邃暗黑',
      hex: '#0B0D12',
      desc: '深邃黑曜石层级，极致低眩光对比度',
      preview: { chrome: '#0B0D12', canvas: '#11131A', card: '#171A23', elevated: '#1F2430' }
    },
    {
      id: 'carbon',
      name: 'Carbon 暗夜炭黑',
      hex: '#121417',
      desc: '中性石墨炭黑质感，清爽理性工程风',
      preview: { chrome: '#09090B', canvas: '#101013', card: '#17171B', elevated: '#222228' }
    },
    {
      id: 'plum',
      name: 'Plum 微光紫黑',
      hex: '#121015',
      desc: '微薰深紫黑曜氛围，灵感源自夜间终端',
      preview: { chrome: '#0D0A14', canvas: '#130F1D', card: '#1B1528', elevated: '#251E37' }
    }
  ];

  var ACCENT_PRESETS = [
    { hex: '#22D3EE', name: '电光青', en: 'Electric Cyan', checkColor: '#061318' },
    { hex: '#3B82F6', name: '极客蓝', en: 'Cobalt Blue', checkColor: '#FFFFFF' },
    { hex: '#D92672', name: '玫瑰红', en: 'Rose Magenta', checkColor: '#FFFFFF' },
    { hex: '#10B981', name: '翡翠绿', en: 'Emerald', checkColor: '#061318' },
    { hex: '#F59E0B', name: '琥珀橙', en: 'Amber', checkColor: '#061318' }
  ];

  var DENSITY_OPTIONS = [
    { value: 'compact', label: '紧凑 Compact' },
    { value: 'comfortable', label: '标准 Comfortable' },
    { value: 'spacious', label: '宽松 Spacious' }
  ];

  var FONT_SIZE_OPTIONS = [
    { value: 13, label: '13px' },
    { value: 13.5, label: '13.5px' },
    { value: 14.5, label: '14.5px' }
  ];

  var MONO_FONT_OPTIONS = [
    { value: 'JetBrains Mono', label: 'JetBrains Mono', stack: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace" },
    { value: 'Fira Code', label: 'Fira Code', stack: "'Fira Code', ui-monospace, SFMono-Regular, monospace" },
    { value: 'Cascadia Code', label: 'Cascadia Code', stack: "'Cascadia Code', ui-monospace, SFMono-Regular, monospace" },
    { value: 'monospace', label: 'System Monospace', stack: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" }
  ];

  var POLL_OPTIONS = [
    { value: 0, label: '关闭' },
    { value: 15, label: '15s' },
    { value: 30, label: '30s' },
    { value: 60, label: '60s' }
  ];

  var IDLE_OPTIONS = [
    { value: 0, label: '关闭空闲锁定提醒' },
    { value: 15, label: '15 分钟无操作提示' },
    { value: 30, label: '30 分钟无操作提示' },
    { value: 60, label: '60 分钟无操作提示' },
    { value: 120, label: '2 小时无操作提示' }
  ];

  var TRANSPORT_OPTIONS = [
    { value: 'stdio', label: 'stdio' },
    { value: 'streamable-http', label: 'streamable-http' },
    { value: 'sse', label: 'sse' }
  ];

  var BRIDGE_MODE_OPTIONS = [
    { value: 'auto-http', label: 'auto-http — stdio 自动桥接为 Streamable HTTP' },
    { value: 'auto-sse', label: 'auto-sse — stdio 自动桥接为 SSE 端点' },
    { value: 'passthrough', label: 'passthrough — 原生 HTTP/SSE 反向代理透传' }
  ];

  var PROCESS_MANAGER_OPTIONS = [
    { value: 'systemd', label: 'systemd — Linux 系统守护进程' },
    { value: 'pm2', label: 'pm2 — Node.js 进程守护管理器' },
    { value: 'docker', label: 'docker — 独立容器运行时隔离' },
    { value: 'agent-supervisor', label: 'agent-supervisor — Agent 内置轻量托管' }
  ];

  var EXTENSION_TEMPLATE_CODE = [
    "(function () {",
    "  'use strict';",
    "",
    "  window.MCPRelay.registerPage({",
    "    id: 'protocol-inspector',",
    "    group: 'extensions',              // 'workspace' | 'extensions' | 'system'",
    "    title: '协议流量分析',",
    "    enTitle: 'Protocol Inspector',",
    "    description: '实时抓包与回放 JSON-RPC 2.0 MCP 工具调用流量',",
    "    icon: 'troubleshoot',             // Material Symbols Outlined",
    "    order: 60,",
    "    shortcut: '5',                    // Alt+5 & Ctrl+K 快捷直达",
    "    badge: (state) => ({",
    "      text: String((state.mcps || []).length),",
    "      tone: 'violet'",
    "    }),",
    "    headerActions: (ctx) => [",
    "      {",
    "        id: 'clear-trace',",
    "        label: '清空抓包',",
    "        icon: 'delete_sweep',",
    "        variant: 'ghost',",
    "        onClick: () => ctx.ui.toast('已清空当前追踪缓冲区', 'info')",
    "      }",
    "    ],",
    "    mount(container, ctx) {",
    "      const state = ctx.store.getState();",
    "      container.innerHTML = `<div class=\"wb-card\">",
    "        <div class=\"wb-card-header\">",
    "          <div class=\"wb-card-title\">自定义扩展子页面已挂载</div>",
    "        </div>",
    "        <div class=\"wb-card-body\">",
    "          当前连接模式：<code class=\"wb-mono\">${ctx.ui.escapeHtml(state.settings.connectionMode)}</code>",
    "        </div>",
    "      </div>`;",
    "      return () => { /* 卸载清理定时器与监听器 */ };",
    "    },",
    "    onStateChange(state, container, ctx) {",
    "      // Store 状态变更时按需增量更新 DOM",
    "    }",
    "  });",
    "})();"
  ].join('\n');

  var GROUP_ORDER = { workspace: 0, extensions: 1, system: 2 };
  var GROUP_META = {
    workspace: { label: 'Workspace', tone: 'cyan' },
    extensions: { label: 'Extensions', tone: 'violet' },
    system: { label: 'System', tone: 'neutral' }
  };

  function safeEscape(ctx, str) {
    if (ctx && ctx.ui && typeof ctx.ui.escapeHtml === 'function') {
      return ctx.ui.escapeHtml(String(str == null ? '' : str));
    }
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeSettings(raw) {
    var s = raw || {};
    return {
      themeVariant: s.themeVariant || 'obsidian',
      accentColor: normalizeHex(s.accentColor) || '#22D3EE',
      density: s.density || 'comfortable',
      monoFont: s.monoFont || 'JetBrains Mono',
      fontSize: typeof s.fontSize === 'number' ? s.fontSize : Number(s.fontSize) || 13.5,
      sidebarCollapsed: Boolean(s.sidebarCollapsed),
      showSparklines: s.showSparklines !== false,
      reducedMotion: Boolean(s.reducedMotion),
      connectionMode: s.connectionMode === 'live' ? 'live' : 'mock',
      sshBridgeUrl: typeof s.sshBridgeUrl === 'string' ? s.sshBridgeUrl : 'http://127.0.0.1:17320',
      defaultPage: s.defaultPage || 'mcp-hub',
      language: s.language === 'en-US' ? 'en-US' : 'zh-CN',
      localMcpDir: typeof s.localMcpDir === 'string' ? s.localMcpDir : '~/mcp-servers',
      healthPollIntervalSec: typeof s.healthPollIntervalSec === 'number' ? s.healthPollIntervalSec : 30,
      requestTimeoutMs: typeof s.requestTimeoutMs === 'number' && s.requestTimeoutMs > 0 ? s.requestTimeoutMs : 10000,
      notifyOnDeploy: s.notifyOnDeploy !== false,
      notifyOnOffline: s.notifyOnOffline !== false,
      defaultTransport: s.defaultTransport || 'stdio',
      defaultBridgeMode: s.defaultBridgeMode || 'auto-http',
      defaultProcessManager: s.defaultProcessManager || 'systemd',
      autoCompressUpload: s.autoCompressUpload !== false,
      autoRollbackOnFail: s.autoRollbackOnFail !== false,
      ignorePatterns: typeof s.ignorePatterns === 'string' ? s.ignorePatterns : DEFAULT_IGNORE_PATTERNS,
      maskSecretsByDefault: s.maskSecretsByDefault !== false,
      autoLockMinutes: typeof s.autoLockMinutes === 'number' ? s.autoLockMinutes : 0
    };
  }

  function normalizeHex(val) {
    if (typeof val !== 'string') return null;
    var trimmed = val.trim();
    if (!trimmed) return null;
    if (trimmed.charAt(0) !== '#') trimmed = '#' + trimmed;
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
      return trimmed.toUpperCase();
    }
    return null;
  }

  function getMonoStack(fontName) {
    for (var i = 0; i < MONO_FONT_OPTIONS.length; i++) {
      if (MONO_FONT_OPTIONS[i].value === fontName) {
        return MONO_FONT_OPTIONS[i].stack;
      }
    }
    return "var(--font-mono)";
  }

  function formatDateStamp() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return '' + y + m + day;
  }

  function formatTimeHMS() {
    var d = new Date();
    return (
      String(d.getHours()).padStart(2, '0') +
      ':' +
      String(d.getMinutes()).padStart(2, '0') +
      ':' +
      String(d.getSeconds()).padStart(2, '0')
    );
  }

  function countIgnorePatterns(raw) {
    if (!raw || typeof raw !== 'string') return 0;
    return raw
      .split(/[,\n\r]+/)
      .map(function (p) { return p.trim(); })
      .filter(Boolean).length;
  }

  function normalizeSectionParam(section) {
    if (!section || typeof section !== 'string') return null;
    var lower = section.toLowerCase().trim();
    if (lower === 'plugins' || lower === 'plugin' || lower === 'registry' || lower === 'extension') {
      return 'extensions';
    }
    if (lower === 'theme' || lower === 'ui') {
      return 'appearance';
    }
    if (lower === 'backup' || lower === 'data') {
      return 'security';
    }
    for (var i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].id === lower) return lower;
    }
    return null;
  }

  function getSortedPages(ctx) {
    var list = [];
    if (ctx && typeof ctx.pages === 'function') {
      list = ctx.pages() || [];
    } else if (window.MCPRelay && typeof window.MCPRelay.getPages === 'function') {
      list = window.MCPRelay.getPages() || [];
    }
    return list.slice().sort(function (a, b) {
      var ga = GROUP_ORDER[a.group] != null ? GROUP_ORDER[a.group] : 99;
      var gb = GROUP_ORDER[b.group] != null ? GROUP_ORDER[b.group] : 99;
      if (ga !== gb) return ga - gb;
      var oa = typeof a.order === 'number' ? a.order : 100;
      var ob = typeof b.order === 'number' ? b.order : 100;
      if (oa !== ob) return oa - ob;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
  }

  function getPagesSignature(pages) {
    return pages
      .map(function (p) {
        return [p.id, p.group, p.title, p.shortcut, p.order].join(':');
      })
      .join('|');
  }

  function findScrollParent(el) {
    var cur = el;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      var style = window.getComputedStyle(cur);
      var ov = style.overflowY;
      if ((ov === 'auto' || ov === 'scroll') && cur.scrollHeight >= cur.clientHeight) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.st-page {',
      '  max-width: 1080px;',
      '  margin: 0 auto;',
      '  padding: 4px 0 48px;',
      '  color: var(--text-primary);',
      '  font-family: var(--font-body);',
      '}',
      '.st-header {',
      '  display: flex;',
      '  align-items: flex-end;',
      '  justify-content: space-between;',
      '  gap: 16px;',
      '  padding-bottom: 16px;',
      '  margin-bottom: 22px;',
      '  border-bottom: 1px solid var(--border-subtle);',
      '  flex-wrap: wrap;',
      '}',
      '.st-header-title {',
      '  margin: 0;',
      '  font-family: var(--font-display);',
      '  font-size: 20px;',
      '  font-weight: 600;',
      '  letter-spacing: -0.02em;',
      '  color: var(--text-primary);',
      '  line-height: 1.35;',
      '}',
      '.st-header-sub {',
      '  margin: 8px 0 0;',
      '  font-size: 12.5px;',
      '  color: var(--text-secondary);',
      '  line-height: 1.55;',
      '}',
      '.st-header-meta {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  flex-wrap: wrap;',
      '}',
      '.st-layout {',
      '  display: grid;',
      '  grid-template-columns: 224px minmax(0, 1fr);',
      '  gap: 24px;',
      '  align-items: start;',
      '}',
      '.st-nav-rail {',
      '  position: sticky;',
      '  top: 14px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 12px;',
      '}',
      '.st-nav-list {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 4px;',
      '}',
      '.st-cat-btn {',
      '  width: 100%;',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  padding: 9px 11px;',
      '  border-radius: var(--radius-md);',
      '  border: 1px solid transparent;',
      '  background: transparent;',
      '  color: var(--text-secondary);',
      '  font-family: var(--font-body);',
      '  font-size: 12.5px;',
      '  font-weight: 500;',
      '  text-align: left;',
      '  cursor: pointer;',
      '  transition: background 140ms ease, color 140ms ease, border-color 140ms ease;',
      '}',
      '.st-cat-btn:hover {',
      '  background: var(--bg-card);',
      '  color: var(--text-primary);',
      '}',
      '.st-cat-btn.is-active {',
      '  background: var(--bg-card);',
      '  color: var(--accent);',
      '  border-color: var(--border-accent);',
      '}',
      '.st-cat-left {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  min-width: 0;',
      '}',
      '.st-cat-icon {',
      '  font-size: 16px;',
      '  opacity: 0.85;',
      '  flex-shrink: 0;',
      '}',
      '.st-cat-label {',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '  white-space: nowrap;',
      '}',
      '.st-cat-right {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  flex-shrink: 0;',
      '}',
      '.st-cat-dot {',
      '  width: 6px;',
      '  height: 6px;',
      '  border-radius: 9999px;',
      '  background: var(--accent);',
      '  opacity: 0;',
      '  transform: scale(0.6);',
      '  transition: opacity 140ms ease, transform 140ms ease;',
      '}',
      '.st-cat-btn.is-active .st-cat-dot {',
      '  opacity: 1;',
      '  transform: scale(1);',
      '}',
      '.st-cat-count {',
      '  font-family: var(--font-mono);',
      '  font-size: 10.5px;',
      '  padding: 1px 6px;',
      '  border-radius: 9999px;',
      '  background: var(--bg-elevated);',
      '  color: var(--text-secondary);',
      '  border: 1px solid var(--border-subtle);',
      '}',
      '.st-view-toggle {',
      '  display: grid;',
      '  grid-template-columns: 1fr 1fr;',
      '  gap: 2px;',
      '  padding: 3px;',
      '  border-radius: var(--radius-md);',
      '  background: var(--bg-inset);',
      '  border: 1px solid var(--border-subtle);',
      '}',
      '.st-view-btn {',
      '  border: 1px solid transparent;',
      '  background: transparent;',
      '  color: var(--text-muted);',
      '  font-size: 11.5px;',
      '  font-weight: 500;',
      '  padding: 5px 6px;',
      '  border-radius: var(--radius-sm);',
      '  cursor: pointer;',
      '  transition: background 140ms ease, color 140ms ease, border-color 140ms ease;',
      '}',
      '.st-view-btn:hover {',
      '  color: var(--text-secondary);',
      '}',
      '.st-view-btn.is-active {',
      '  background: var(--bg-elevated);',
      '  color: var(--text-primary);',
      '  border-color: var(--border-default);',
      '}',
      '.st-summary-box {',
      '  padding: 12px;',
      '  border-radius: var(--radius-lg);',
      '  background: var(--bg-card);',
      '  border: 1px solid var(--border-subtle);',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 8px;',
      '}',
      '.st-summary-title {',
      '  font-size: 11px;',
      '  font-weight: 600;',
      '  text-transform: uppercase;',
      '  letter-spacing: 0.06em;',
      '  color: var(--text-muted);',
      '}',
      '.st-summary-row {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  font-size: 11.5px;',
      '}',
      '.st-summary-k {',
      '  color: var(--text-muted);',
      '}',
      '.st-summary-v {',
      '  font-family: var(--font-mono);',
      '  color: var(--text-primary);',
      '  font-size: 11.5px;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '}',
      '.st-summary-swatch {',
      '  width: 9px;',
      '  height: 9px;',
      '  border-radius: 9999px;',
      '  display: inline-block;',
      '  background: var(--accent);',
      '}',
      '.st-content {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 18px;',
      '  min-width: 0;',
      '}',
      '.st-section {',
      '  scroll-margin-top: 18px;',
      '  background: var(--bg-card);',
      '  border: 1px solid var(--border-default);',
      '  border-radius: var(--radius-lg);',
      '  padding: var(--card-pad, 20px);',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 18px;',
      '  transition: border-color 180ms ease, box-shadow 220ms ease;',
      '}',
      '.st-section.is-hidden {',
      '  display: none;',
      '}',
      '.st-section.is-flashing {',
      '  border-color: var(--accent);',
      '  box-shadow: 0 0 0 2px var(--accent-soft);',
      '}',
      '.st-sec-head {',
      '  display: flex;',
      '  align-items: flex-start;',
      '  justify-content: space-between;',
      '  gap: 12px;',
      '  padding-bottom: 13px;',
      '  border-bottom: 1px solid var(--border-subtle);',
      '  flex-wrap: wrap;',
      '}',
      '.st-sec-title {',
      '  margin: 0;',
      '  font-family: var(--font-display);',
      '  font-size: 14.5px;',
      '  font-weight: 600;',
      '  letter-spacing: -0.01em;',
      '  color: var(--text-primary);',
      '}',
      '.st-sec-desc {',
      '  margin: 3px 0 0;',
      '  font-size: 12px;',
      '  color: var(--text-secondary);',
      '}',
      '.st-field-label {',
      '  display: block;',
      '  font-size: 12.5px;',
      '  font-weight: 500;',
      '  color: var(--text-primary);',
      '  margin-bottom: 4px;',
      '}',
      '.st-field-desc {',
      '  font-size: 11.5px;',
      '  color: var(--text-muted);',
      '  line-height: 1.45;',
      '}',
      '.st-inline-row {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 16px;',
      '  flex-wrap: wrap;',
      '}',
      '.st-inline-info {',
      '  min-width: 180px;',
      '  flex: 1;',
      '}',
      '.st-divider {',
      '  height: 1px;',
      '  background: var(--border-subtle);',
      '  margin: 2px 0;',
      '}',
      '.st-grid-2 {',
      '  display: grid;',
      '  grid-template-columns: repeat(2, minmax(0, 1fr));',
      '  gap: 14px;',
      '}',
      '.st-theme-grid {',
      '  display: grid;',
      '  grid-template-columns: repeat(3, minmax(0, 1fr));',
      '  gap: 12px;',
      '  margin-top: 8px;',
      '}',
      '.st-theme-card {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '  padding: 10px;',
      '  border-radius: var(--radius-md);',
      '  background: var(--bg-inset);',
      '  border: 1px solid var(--border-default);',
      '  text-align: left;',
      '  cursor: pointer;',
      '  transition: border-color 140ms ease, box-shadow 140ms ease, transform 140ms ease;',
      '}',
      '.st-theme-card:hover {',
      '  border-color: var(--text-muted);',
      '}',
      '.st-theme-card.is-active {',
      '  border-color: var(--accent);',
      '  box-shadow: 0 0 0 1px var(--accent), 0 0 0 4px var(--accent-soft);',
      '}',
      '.st-mini-ui {',
      '  height: 66px;',
      '  border-radius: 5px;',
      '  overflow: hidden;',
      '  border: 1px solid rgba(255, 255, 255, 0.08);',
      '  display: grid;',
      '  grid-template-columns: 26% 74%;',
      '}',
      '.st-mini-side {',
      '  padding: 6px 5px;',
      '  border-right: 1px solid rgba(255, 255, 255, 0.07);',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 4px;',
      '}',
      '.st-mini-brand {',
      '  height: 5px;',
      '  width: 72%;',
      '  border-radius: 2px;',
      '  background: var(--accent);',
      '  opacity: 0.9;',
      '}',
      '.st-mini-nav {',
      '  height: 4px;',
      '  border-radius: 2px;',
      '  background: rgba(255, 255, 255, 0.14);',
      '}',
      '.st-mini-nav.is-hi {',
      '  background: var(--accent-soft);',
      '  border-left: 2px solid var(--accent);',
      '}',
      '.st-mini-main {',
      '  display: flex;',
      '  flex-direction: column;',
      '}',
      '.st-mini-top {',
      '  height: 14px;',
      '  padding: 0 6px;',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  border-bottom: 1px solid rgba(255, 255, 255, 0.06);',
      '}',
      '.st-mini-dots {',
      '  display: flex;',
      '  gap: 3px;',
      '}',
      '.st-mini-dots i {',
      '  width: 4px;',
      '  height: 4px;',
      '  border-radius: 9999px;',
      '  display: block;',
      '}',
      '.st-mini-body {',
      '  flex: 1;',
      '  padding: 6px;',
      '  display: grid;',
      '  grid-template-columns: 1fr 1fr;',
      '  gap: 5px;',
      '}',
      '.st-mini-card {',
      '  border-radius: 3px;',
      '  border: 1px solid rgba(255, 255, 255, 0.06);',
      '  padding: 5px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  justify-content: space-between;',
      '}',
      '.st-mini-line {',
      '  height: 3px;',
      '  border-radius: 2px;',
      '  background: rgba(255, 255, 255, 0.22);',
      '  width: 65%;',
      '}',
      '.st-mini-pill {',
      '  height: 5px;',
      '  border-radius: 9999px;',
      '  width: 46%;',
      '  background: var(--accent);',
      '  opacity: 0.75;',
      '}',
      '.st-theme-meta {',
      '  display: flex;',
      '  align-items: flex-start;',
      '  justify-content: space-between;',
      '  gap: 6px;',
      '}',
      '.st-theme-name {',
      '  font-size: 12.5px;',
      '  font-weight: 600;',
      '  color: var(--text-primary);',
      '}',
      '.st-theme-hex {',
      '  font-family: var(--font-mono);',
      '  font-size: 11px;',
      '  color: var(--text-muted);',
      '  margin-top: 2px;',
      '}',
      '.st-theme-check {',
      '  font-size: 16px;',
      '  color: var(--accent);',
      '  opacity: 0;',
      '  transition: opacity 140ms ease;',
      '  flex-shrink: 0;',
      '}',
      '.st-theme-card.is-active .st-theme-check {',
      '  opacity: 1;',
      '}',
      '.st-accent-bar {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 10px;',
      '  flex-wrap: wrap;',
      '}',
      '.st-accent-dot {',
      '  position: relative;',
      '  width: 26px;',
      '  height: 26px;',
      '  border-radius: 9999px;',
      '  border: 1px solid rgba(255, 255, 255, 0.16);',
      '  cursor: pointer;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  transition: transform 140ms ease, box-shadow 140ms ease;',
      '}',
      '.st-accent-dot:hover {',
      '  transform: scale(1.08);',
      '}',
      '.st-accent-dot.is-active {',
      '  box-shadow: 0 0 0 2px var(--bg-card), 0 0 0 4px var(--swatch-hex, var(--accent));',
      '}',
      '.st-accent-dot .material-symbols-outlined {',
      '  font-size: 14px;',
      '  color: #061318;',
      '  font-weight: 700;',
      '  opacity: 0;',
      '}',
      '.st-accent-dot.is-active .material-symbols-outlined {',
      '  opacity: 1;',
      '}',
      '.st-accent-sep {',
      '  width: 1px;',
      '  height: 20px;',
      '  background: var(--border-default);',
      '  margin: 0 2px;',
      '}',
      '.st-custom-color {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  padding: 3px 8px 3px 4px;',
      '  border-radius: 9999px;',
      '  background: var(--bg-inset);',
      '  border: 1px solid var(--border-default);',
      '}',
      '.st-custom-color:focus-within {',
      '  border-color: var(--accent);',
      '  box-shadow: 0 0 0 2px var(--accent-soft);',
      '}',
      '.st-color-picker-wrap {',
      '  position: relative;',
      '  width: 20px;',
      '  height: 20px;',
      '  border-radius: 9999px;',
      '  overflow: hidden;',
      '  border: 1px solid rgba(255, 255, 255, 0.2);',
      '  flex-shrink: 0;',
      '}',
      '.st-color-picker {',
      '  position: absolute;',
      '  inset: -4px;',
      '  width: 28px;',
      '  height: 28px;',
      '  padding: 0;',
      '  border: none;',
      '  background: transparent;',
      '  cursor: pointer;',
      '}',
      '.st-hex-input {',
      '  width: 68px;',
      '  border: none;',
      '  background: transparent;',
      '  color: var(--text-primary);',
      '  font-family: var(--font-mono);',
      '  font-size: 11.5px;',
      '  text-transform: uppercase;',
      '  outline: none;',
      '}',
      '.st-segmented {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  padding: 3px;',
      '  gap: 2px;',
      '  border-radius: var(--radius-md);',
      '  background: var(--bg-inset);',
      '  border: 1px solid var(--border-default);',
      '  flex-wrap: wrap;',
      '}',
      '.st-seg-btn {',
      '  border: 1px solid transparent;',
      '  background: transparent;',
      '  color: var(--text-secondary);',
      '  font-family: var(--font-body);',
      '  font-size: 12px;',
      '  font-weight: 500;',
      '  padding: 5px 11px;',
      '  border-radius: var(--radius-sm);',
      '  cursor: pointer;',
      '  white-space: nowrap;',
      '  transition: background 140ms ease, color 140ms ease, border-color 140ms ease;',
      '}',
      '.st-seg-btn:hover {',
      '  color: var(--text-primary);',
      '}',
      '.st-seg-btn.is-active {',
      '  background: var(--bg-elevated);',
      '  color: var(--accent);',
      '  border-color: var(--border-accent);',
      '}',
      '.st-mono-preview {',
      '  margin-top: 10px;',
      '  padding: 11px 14px;',
      '  border-radius: var(--radius-md);',
      '  background: var(--bg-inset);',
      '  border: 1px solid var(--border-default);',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 6px;',
      '}',
      '.st-mono-preview-head {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  font-size: 10.5px;',
      '  color: var(--text-muted);',
      '  font-family: var(--font-mono);',
      '}',
      '.st-mono-preview-line {',
      '  font-size: 12px;',
      '  line-height: 1.55;',
      '  font-variant-numeric: tabular-nums;',
      '  overflow-x: auto;',
      '  white-space: nowrap;',
      '  color: var(--text-primary);',
      '}',
      '.st-tok-ok { color: var(--emerald); }',
      '.st-tok-acc { color: var(--accent); }',
      '.st-tok-vio { color: var(--violet); }',
      '.st-tok-amb { color: var(--amber); }',
      '.st-tok-mut { color: var(--text-muted); }',
      '.st-toggle-list {',
      '  display: grid;',
      '  grid-template-columns: repeat(2, minmax(0, 1fr));',
      '  gap: 10px;',
      '}',
      '.st-toggle-list.is-3col {',
      '  grid-template-columns: repeat(3, minmax(0, 1fr));',
      '}',
      '.st-toggle-row {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 12px;',
      '  padding: 11px 13px;',
      '  border-radius: var(--radius-md);',
      '  background: var(--bg-inset);',
      '  border: 1px solid var(--border-subtle);',
      '}',
      '.st-toggle-row-title {',
      '  font-size: 12.5px;',
      '  font-weight: 500;',
      '  color: var(--text-primary);',
      '}',
      '.st-toggle-row-desc {',
      '  font-size: 11px;',
      '  color: var(--text-muted);',
      '  margin-top: 2px;',
      '  line-height: 1.4;',
      '}',
      '.st-switch {',
      '  position: relative;',
      '  width: 36px;',
      '  height: 20px;',
      '  flex-shrink: 0;',
      '  border-radius: 9999px;',
      '  border: 1px solid var(--border-default);',
      '  background: var(--bg-elevated);',
      '  cursor: pointer;',
      '  padding: 0;',
      '  transition: background 150ms ease, border-color 150ms ease;',
      '}',
      '.st-switch-knob {',
      '  position: absolute;',
      '  top: 2px;',
      '  left: 2px;',
      '  width: 14px;',
      '  height: 14px;',
      '  border-radius: 9999px;',
      '  background: var(--text-secondary);',
      '  transition: transform 150ms ease, background 150ms ease;',
      '}',
      '.st-switch.is-on {',
      '  background: var(--accent-soft);',
      '  border-color: var(--border-accent);',
      '}',
      '.st-switch.is-on .st-switch-knob {',
      '  transform: translateX(16px);',
      '  background: var(--accent);',
      '}',
      '.st-callout {',
      '  display: flex;',
      '  align-items: flex-start;',
      '  justify-content: space-between;',
      '  gap: 14px;',
      '  padding: 13px 15px;',
      '  border-radius: var(--radius-md);',
      '  background: var(--bg-inset);',
      '  border: 1px solid var(--border-default);',
      '  flex-wrap: wrap;',
      '}',
      '.st-callout.is-live {',
      '  border-color: var(--border-accent);',
      '  background: linear-gradient(135deg, var(--accent-soft), var(--bg-inset) 65%);',
      '}',
      '.st-callout.is-ext {',
      '  border-color: rgba(167, 139, 250, 0.32);',
      '  background: linear-gradient(135deg, var(--violet-soft), var(--bg-inset) 65%);',
      '}',
      '.st-callout-main {',
      '  display: flex;',
      '  align-items: flex-start;',
      '  gap: 10px;',
      '  flex: 1;',
      '  min-width: 240px;',
      '}',
      '.st-callout-icon {',
      '  font-size: 18px;',
      '  margin-top: 1px;',
      '  flex-shrink: 0;',
      '  color: var(--accent);',
      '}',
      '.st-callout.is-ext .st-callout-icon {',
      '  color: var(--violet);',
      '}',
      '.st-callout-title {',
      '  font-size: 12.5px;',
      '  font-weight: 600;',
      '  color: var(--text-primary);',
      '  margin-bottom: 3px;',
      '}',
      '.st-callout-body {',
      '  font-size: 11.5px;',
      '  color: var(--text-secondary);',
      '  line-height: 1.55;',
      '}',
      '.st-callout-actions {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  flex-wrap: wrap;',
      '  align-self: center;',
      '}',
      '.st-input-group {',
      '  position: relative;',
      '  display: flex;',
      '  align-items: center;',
      '}',
      '.st-input-group .wb-input {',
      '  width: 100%;',
      '  padding-right: 42px;',
      '}',
      '.st-input-unit {',
      '  position: absolute;',
      '  right: 11px;',
      '  font-family: var(--font-mono);',
      '  font-size: 11px;',
      '  color: var(--text-muted);',
      '  pointer-events: none;',
      '}',
      '.st-field-head {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  margin-bottom: 6px;',
      '}',
      '.st-link-btn {',
      '  border: none;',
      '  background: transparent;',
      '  color: var(--accent);',
      '  font-size: 11.5px;',
      '  cursor: pointer;',
      '  padding: 2px 4px;',
      '  border-radius: var(--radius-sm);',
      '}',
      '.st-link-btn:hover {',
      '  background: var(--accent-soft);',
      '}',
      '.st-backup-box {',
      '  padding: 14px 16px;',
      '  border-radius: var(--radius-md);',
      '  background: var(--bg-inset);',
      '  border: 1px solid var(--border-subtle);',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 13px;',
      '}',
      '.st-storage-meta {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  font-size: 12px;',
      '  color: var(--text-secondary);',
      '  flex-wrap: wrap;',
      '}',
      '.st-checkbox-row {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  font-size: 12.5px;',
      '  color: var(--text-primary);',
      '  cursor: pointer;',
      '  user-select: none;',
      '}',
      '.st-checkbox-row input[type="checkbox"] {',
      '  width: 15px;',
      '  height: 15px;',
      '  accent-color: var(--accent);',
      '  cursor: pointer;',
      '}',
      '.st-actions-row {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 10px;',
      '  flex-wrap: wrap;',
      '  padding-top: 4px;',
      '  border-top: 1px solid var(--border-subtle);',
      '}',
      '.st-spacer {',
      '  flex: 1;',
      '}',
      '.st-btn-danger-ghost {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  padding: 7px 12px;',
      '  border-radius: var(--radius-sm);',
      '  border: 1px solid rgba(244, 63, 94, 0.38);',
      '  background: transparent;',
      '  color: var(--rose);',
      '  font-size: 12.5px;',
      '  font-weight: 500;',
      '  cursor: pointer;',
      '  transition: background 140ms ease, border-color 140ms ease;',
      '}',
      '.st-btn-danger-ghost:hover {',
      '  background: var(--rose-soft);',
      '  border-color: var(--rose);',
      '}',
      '.st-table-wrap {',
      '  border: 1px solid var(--border-default);',
      '  border-radius: var(--radius-md);',
      '  overflow-x: auto;',
      '  background: var(--bg-inset);',
      '}',
      '.st-reg-table {',
      '  width: 100%;',
      '  border-collapse: collapse;',
      '  font-size: 12px;',
      '}',
      '.st-reg-table th {',
      '  text-align: left;',
      '  padding: 9px 12px;',
      '  font-size: 11px;',
      '  font-weight: 600;',
      '  text-transform: uppercase;',
      '  letter-spacing: 0.04em;',
      '  color: var(--text-muted);',
      '  border-bottom: 1px solid var(--border-subtle);',
      '  background: var(--bg-chrome);',
      '  white-space: nowrap;',
      '}',
      '.st-reg-table td {',
      '  padding: 10px 12px;',
      '  border-bottom: 1px solid var(--border-subtle);',
      '  vertical-align: middle;',
      '  color: var(--text-primary);',
      '}',
      '.st-reg-table tbody tr:last-child td {',
      '  border-bottom: none;',
      '}',
      '.st-reg-table tbody tr:hover {',
      '  background: var(--bg-elevated);',
      '}',
      '.st-page-cell {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '}',
      '.st-page-cell-icon {',
      '  font-size: 16px;',
      '  color: var(--text-secondary);',
      '}',
      '.st-page-cell-sub {',
      '  font-size: 11px;',
      '  color: var(--text-muted);',
      '}',
      '.st-kbd {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  padding: 2px 6px;',
      '  border-radius: 4px;',
      '  background: var(--bg-elevated);',
      '  border: 1px solid var(--border-default);',
      '  font-family: var(--font-mono);',
      '  font-size: 11px;',
      '  color: var(--text-secondary);',
      '}',
      '.st-code-panel {',
      '  border-radius: var(--radius-md);',
      '  background: var(--bg-inset);',
      '  border: 1px solid var(--border-default);',
      '  overflow: hidden;',
      '}',
      '.st-code-head {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  padding: 8px 12px;',
      '  background: var(--bg-chrome);',
      '  border-bottom: 1px solid var(--border-subtle);',
      '  font-family: var(--font-mono);',
      '  font-size: 11.5px;',
      '  color: var(--text-secondary);',
      '}',
      '.st-code-pre {',
      '  margin: 0;',
      '  padding: 13px 15px;',
      '  overflow-x: auto;',
      '  font-family: var(--font-mono);',
      '  font-size: 12px;',
      '  line-height: 1.6;',
      '  color: var(--text-primary);',
      '  tab-size: 2;',
      '}',
      '.st-modal-stack {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 14px;',
      '}',
      '.st-drop-bar {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 12px;',
      '  padding: 12px 14px;',
      '  border-radius: var(--radius-md);',
      '  background: var(--bg-inset);',
      '  border: 1px dashed var(--border-default);',
      '  flex-wrap: wrap;',
      '}',
      '.st-drop-bar.is-drag {',
      '  border-color: var(--accent);',
      '  background: var(--accent-soft);',
      '}',
      '.st-import-status {',
      '  font-size: 12px;',
      '  padding: 8px 11px;',
      '  border-radius: var(--radius-sm);',
      '  background: var(--bg-inset);',
      '  border: 1px solid var(--border-subtle);',
      '  color: var(--text-secondary);',
      '}',
      '.st-import-status.is-ok {',
      '  border-color: rgba(16, 185, 129, 0.35);',
      '  background: var(--emerald-soft);',
      '  color: var(--emerald);',
      '}',
      '.st-import-status.is-err {',
      '  border-color: rgba(244, 63, 94, 0.4);',
      '  background: var(--rose-soft);',
      '  color: var(--rose);',
      '}',
      '.st-modal-footer {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: flex-end;',
      '  gap: 10px;',
      '  padding-top: 6px;',
      '}',
      '.st-audit-kpis {',
      '  display: grid;',
      '  grid-template-columns: repeat(4, minmax(0, 1fr));',
      '  gap: 12px;',
      '  margin-bottom: 16px;',
      '}',
      '.st-audit-kpi {',
      '  padding: 14px 16px;',
      '  border-radius: var(--radius-lg);',
      '  background: var(--bg-card);',
      '  border: 1px solid var(--border-default);',
      '}',
      '.st-audit-kpi-label {',
      '  font-size: 11.5px;',
      '  color: var(--text-muted);',
      '}',
      '.st-audit-kpi-val {',
      '  font-family: var(--font-mono);',
      '  font-size: 20px;',
      '  font-weight: 600;',
      '  color: var(--text-primary);',
      '  margin-top: 4px;',
      '  font-variant-numeric: tabular-nums;',
      '}',
      '@media (max-width: 920px) {',
      '  .st-layout {',
      '    grid-template-columns: minmax(0, 1fr);',
      '  }',
      '  .st-nav-rail {',
      '    position: static;',
      '  }',
      '  .st-nav-list {',
      '    flex-direction: row;',
      '    overflow-x: auto;',
      '    padding-bottom: 4px;',
      '  }',
      '  .st-cat-btn {',
      '    width: auto;',
      '    flex-shrink: 0;',
      '  }',
      '  .st-summary-box {',
      '    display: none;',
      '  }',
      '  .st-theme-grid,',
      '  .st-toggle-list,',
      '  .st-toggle-list.is-3col,',
      '  .st-grid-2,',
      '  .st-audit-kpis {',
      '    grid-template-columns: minmax(0, 1fr);',
      '  }',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function renderHighlightedTemplate(ctx) {
    var e = function (s) { return safeEscape(ctx, s); };
    return [
      "<span class='st-tok-mut'>(function () {</span>",
      "  <span class='st-tok-ok'>'use strict'</span>;",
      "",
      "  <span class='st-tok-vio'>window.MCPRelay</span>.<span class='st-tok-acc'>registerPage</span>({",
      "    id: <span class='st-tok-ok'>'protocol-inspector'</span>,",
      "    group: <span class='st-tok-ok'>'extensions'</span>,              <span class='st-tok-mut'>// 'workspace' | 'extensions' | 'system'</span>",
      "    title: <span class='st-tok-ok'>'协议流量分析'</span>,",
      "    enTitle: <span class='st-tok-ok'>'Protocol Inspector'</span>,",
      "    description: <span class='st-tok-ok'>'实时抓包与回放 JSON-RPC 2.0 MCP 工具调用流量'</span>,",
      "    icon: <span class='st-tok-ok'>'troubleshoot'</span>,             <span class='st-tok-mut'>// Material Symbols Outlined</span>",
      "    order: <span class='st-tok-amb'>60</span>,",
      "    shortcut: <span class='st-tok-ok'>'5'</span>,                    <span class='st-tok-mut'>// Alt+5 &amp; Ctrl+K 快捷直达</span>",
      "    badge: (state) =&gt; ({ text: String((state.mcps || []).length), tone: <span class='st-tok-ok'>'violet'</span> }),",
      "    headerActions: (ctx) =&gt; [",
      "      { id: <span class='st-tok-ok'>'clear-trace'</span>, label: <span class='st-tok-ok'>'清空抓包'</span>, icon: <span class='st-tok-ok'>'delete_sweep'</span>, variant: <span class='st-tok-ok'>'ghost'</span>, onClick: () =&gt; {} }",
      "    ],",
      "    <span class='st-tok-acc'>mount</span>(container, ctx) {",
      "      <span class='st-tok-vio'>const</span> state = ctx.store.getState();",
      "      container.innerHTML = <span class='st-tok-ok'>`&lt;div class=\"wb-card\"&gt;...&lt;/div&gt;`</span>;",
      "      <span class='st-tok-vio'>return</span> () =&gt; { <span class='st-tok-mut'>/* 卸载清理逻辑 */</span> };",
      "    },",
      "    <span class='st-tok-acc'>onStateChange</span>(state, container, ctx) {",
      "      <span class='st-tok-mut'>// Store 变更时增量更新页面状态</span>",
      "    }",
      "  });",
      "<span class='st-tok-mut'>})();</span>"
    ].join('\n').replace(/__UNUSED__/g, e(''));
  }

  function renderThemeSwatchesHtml(currentTheme, ctx) {
    return THEME_VARIANTS.map(function (t) {
      var active = t.id === currentTheme;
      var p = t.preview;
      return (
        '<button type="button" class="st-theme-card' + (active ? ' is-active' : '') + '" data-theme-variant="' + t.id + '" aria-pressed="' + String(active) + '">' +
          '<div class="st-mini-ui" style="background:' + p.canvas + ';">' +
            '<div class="st-mini-side" style="background:' + p.chrome + ';">' +
              '<span class="st-mini-brand"></span>' +
              '<span class="st-mini-nav is-hi"></span>' +
              '<span class="st-mini-nav" style="width:82%"></span>' +
              '<span class="st-mini-nav" style="width:64%"></span>' +
            '</div>' +
            '<div class="st-mini-main">' +
              '<div class="st-mini-top" style="background:' + p.chrome + ';">' +
                '<span class="st-mini-line" style="width:36%;opacity:0.65;"></span>' +
                '<span class="st-mini-dots">' +
                  '<i style="background:#10B981;"></i>' +
                  '<i style="background:var(--accent);"></i>' +
                '</span>' +
              '</div>' +
              '<div class="st-mini-body">' +
                '<div class="st-mini-card" style="background:' + p.card + ';">' +
                  '<span class="st-mini-line"></span>' +
                  '<span class="st-mini-pill"></span>' +
                '</div>' +
                '<div class="st-mini-card" style="background:' + p.elevated + ';">' +
                  '<span class="st-mini-line" style="width:52%;"></span>' +
                  '<span class="st-mini-line" style="width:78%;opacity:0.45;"></span>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="st-theme-meta">' +
            '<div>' +
              '<div class="st-theme-name">' + safeEscape(ctx, t.name) + '</div>' +
              '<div class="st-theme-hex">' + safeEscape(ctx, t.hex) + '</div>' +
            '</div>' +
            '<span class="material-symbols-outlined st-theme-check" style="font-variation-settings:\'FILL\' 1;">check_circle</span>' +
          '</div>' +
        '</button>'
      );
    }).join('');
  }

  function renderAccentBarHtml(currentAccent, ctx) {
    var norm = normalizeHex(currentAccent) || '#22D3EE';
    var dots = ACCENT_PRESETS.map(function (a) {
      var active = norm === a.hex.toUpperCase();
      return (
        '<button type="button" class="st-accent-dot' + (active ? ' is-active' : '') + '"' +
          ' data-accent-preset="' + a.hex + '"' +
          ' title="' + safeEscape(ctx, a.name + ' (' + a.en + ') ' + a.hex) + '"' +
          ' aria-label="' + safeEscape(ctx, a.name + ' ' + a.hex) + '"' +
          ' aria-pressed="' + String(active) + '"' +
          ' style="background:' + a.hex + ';--swatch-hex:' + a.hex + ';">' +
          '<span class="material-symbols-outlined" style="color:' + (a.checkColor || '#061318') + ';">check</span>' +
        '</button>'
      );
    }).join('');

    return (
      '<div class="st-accent-bar">' +
        dots +
        '<span class="st-accent-sep" aria-hidden="true"></span>' +
        '<div class="st-custom-color" title="自定义十六进制强调色">' +
          '<span class="st-color-picker-wrap" style="background:' + safeEscape(ctx, norm) + ';" data-role="custom-color-preview">' +
            '<input type="color" class="st-color-picker" data-role="accent-color-picker" value="' + safeEscape(ctx, norm.toLowerCase()) + '" aria-label="选择自定义强调色" />' +
          '</span>' +
          '<input type="text" class="st-hex-input" data-role="accent-hex-input" value="' + safeEscape(ctx, norm) + '" maxlength="7" spellcheck="false" aria-label="自定义强调色 HEX" />' +
        '</div>' +
      '</div>'
    );
  }

  function renderSegmentedHtml(attrName, options, activeVal, ctx) {
    return (
      '<div class="st-segmented wb-segmented" role="group">' +
      options.map(function (opt) {
        var active = String(opt.value) === String(activeVal);
        return (
          '<button type="button" class="st-seg-btn wb-segmented-item' + (active ? ' is-active active' : '') + '"' +
            ' data-seg-key="' + safeEscape(ctx, attrName) + '"' +
            ' data-seg-val="' + safeEscape(ctx, opt.value) + '"' +
            ' aria-pressed="' + String(active) + '">' +
            safeEscape(ctx, opt.label) +
          '</button>'
        );
      }).join('') +
      '</div>'
    );
  }

  function renderToggleRowHtml(key, title, desc, checked, ctx) {
    var on = Boolean(checked);
    return (
      '<div class="st-toggle-row">' +
        '<div>' +
          '<div class="st-toggle-row-title">' + safeEscape(ctx, title) + '</div>' +
          '<div class="st-toggle-row-desc">' + safeEscape(ctx, desc) + '</div>' +
        '</div>' +
        '<button type="button" role="switch" aria-checked="' + String(on) + '" class="st-switch' + (on ? ' is-on' : '') + '" data-toggle-key="' + safeEscape(ctx, key) + '" aria-label="' + safeEscape(ctx, title) + '">' +
          '<span class="st-switch-knob"></span>' +
        '</button>' +
      '</div>'
    );
  }

  function renderAdapterCalloutHtml(state, settings, ctx) {
    var servers = Array.isArray(state.servers) ? state.servers : [];
    var readyCount = servers.filter(function (s) { return s.agentState === 'ready'; }).length;
    var isLive = settings.connectionMode === 'live';

    if (isLive) {
      return (
        '<div class="st-callout is-live">' +
          '<div class="st-callout-main">' +
            '<span class="material-symbols-outlined st-callout-icon">cloud_done</span>' +
            '<div>' +
              '<div class="st-callout-title">Live Remote Agent 直连模式已启用（' + readyCount + '/' + servers.length + ' 台节点就绪）</div>' +
              '<div class="st-callout-body">' +
                '在此模式下，本静态 HTML 工作台将直接通过浏览器 <code class="wb-mono">fetch</code> / SSE 经由 <code class="wb-mono">HTTP/HTTPS + Bearer Token + CORS</code> 调用每台服务器的 <code class="wb-mono">mcp-relay-agent</code> 管理接口（<code class="wb-mono">/api/health</code>、<code class="wb-mono">/api/mcps/deploy</code>、<code class="wb-mono">/mcp/:slug</code>），无需额外中转后端。' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="st-callout-actions">' +
            '<button type="button" class="wb-btn wb-btn-primary wb-btn-sm" data-action="goto-add-local-agent">' +
              '<span class="material-symbols-outlined" style="font-size:15px;">dns</span>' +
              '<span>前往服务器页添加本地测试 Agent</span>' +
            '</button>' +
          '</div>' +
        '</div>'
      );
    }

    return (
      '<div class="st-callout">' +
        '<div class="st-callout-main">' +
          '<span class="material-symbols-outlined st-callout-icon">science</span>' +
          '<div>' +
            '<div class="st-callout-title">当前运行于 Mock 模拟演示模式（零网络副作用）</div>' +
            '<div class="st-callout-body">' +
              '所有部署流水线、日志流与工具调用均由内置仿真适配器即时响应。切换到 <code class="wb-mono">Live Remote Agent 直连</code> 后，本静态 HTML 将通过 <code class="wb-mono">HTTP/HTTPS + Bearer Token + CORS</code> 直连真实远端或本机 <code class="wb-mono">mcp-relay-agent</code> 守护进程。' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="st-callout-actions">' +
          '<button type="button" class="wb-btn wb-btn-ghost wb-btn-sm" data-action="goto-add-local-agent">' +
            '<span class="material-symbols-outlined" style="font-size:15px;">add_circle</span>' +
            '<span>前往服务器页添加本地测试 Agent</span>' +
          '</button>' +
        '</div>' +
      '</div>'
    );
  }

  function renderDefaultPageOptionsHtml(pages, currentDefault, ctx) {
    return pages.map(function (p) {
      var selected = p.id === currentDefault ? ' selected' : '';
      var label = (p.title || p.id) + (p.enTitle ? ' · ' + p.enTitle : '') + ' (' + p.id + ')';
      return '<option value="' + safeEscape(ctx, p.id) + '"' + selected + '>' + safeEscape(ctx, label) + '</option>';
    }).join('');
  }

  function renderPageRegistryRowsHtml(pages, ctx) {
    if (!pages.length) {
      return '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:18px;">暂无已注册子页面</td></tr>';
    }
    return pages.map(function (p) {
      var gm = GROUP_META[p.group] || { label: p.group || 'custom', tone: 'neutral' };
      var isHotExt = p.id === DEMO_EXT_ID || p.group === 'extensions';
      var isCurrent = p.id === 'settings';
      var statusBadge = isHotExt
        ? '<span class="wb-badge wb-badge-violet">热插拔扩展</span>'
        : (isCurrent
            ? '<span class="wb-badge wb-badge-cyan">当前活动</span>'
            : '<span class="wb-badge wb-badge-emerald">内置就绪</span>');
      var shortcutHtml = p.shortcut
        ? '<kbd class="st-kbd">Alt+' + safeEscape(ctx, p.shortcut) + '</kbd>'
        : '<span style="color:var(--text-muted);">—</span>';
      var actionBtn = isCurrent
        ? '<span style="font-size:11.5px;color:var(--text-muted);">当前页</span>'
        : '<button type="button" class="wb-btn wb-btn-ghost wb-btn-sm" data-nav-page="' + safeEscape(ctx, p.id) + '">打开</button>';

      return (
        '<tr>' +
          '<td><code class="wb-mono" style="color:var(--accent);font-weight:500;">' + safeEscape(ctx, p.id) + '</code></td>' +
          '<td><span class="wb-badge wb-badge-' + gm.tone + '">' + safeEscape(ctx, gm.label) + '</span></td>' +
          '<td>' +
            '<div class="st-page-cell">' +
              '<span class="material-symbols-outlined st-page-cell-icon">' + safeEscape(ctx, p.icon || 'widgets') + '</span>' +
              '<div>' +
                '<div style="font-weight:500;">' + safeEscape(ctx, p.title || p.id) + '</div>' +
                (p.enTitle ? '<div class="st-page-cell-sub">' + safeEscape(ctx, p.enTitle) + '</div>' : '') +
              '</div>' +
            '</div>' +
          '</td>' +
          '<td>' + shortcutHtml + '</td>' +
          '<td><span class="wb-mono" style="color:var(--text-secondary);">' + safeEscape(ctx, typeof p.order === 'number' ? p.order : 100) + '</span></td>' +
          '<td>' + statusBadge + '</td>' +
          '<td style="text-align:right;">' + actionBtn + '</td>' +
        '</tr>'
      );
    }).join('');
  }

  function renderDemoExtBannerHtml(isMounted) {
    if (isMounted) {
      return (
        '<div class="st-callout is-ext">' +
          '<div class="st-callout-main">' +
            '<span class="material-symbols-outlined st-callout-icon">extension</span>' +
            '<div>' +
              '<div class="st-callout-title">示例扩展页「审计活动流」已热挂载至 Extensions 分组</div>' +
              '<div class="st-callout-body">现在可以直接从左侧导航栏 <code class="wb-mono">Extensions</code> 或按下 <code class="wb-mono">Ctrl+K</code> / <code class="wb-mono">Alt+4</code> 切换到 <code class="wb-mono">audit-preview</code> 子页面，体验零编译动态扩展架构。</div>' +
            '</div>' +
          '</div>' +
          '<div class="st-callout-actions">' +
            '<button type="button" class="wb-btn wb-btn-primary wb-btn-sm" data-nav-page="' + DEMO_EXT_ID + '">' +
              '<span class="material-symbols-outlined" style="font-size:15px;">open_in_new</span>' +
              '<span>打开审计活动流</span>' +
            '</button>' +
            '<button type="button" class="st-btn-danger-ghost" data-action="toggle-demo-ext" style="padding:5px 10px;font-size:12px;">' +
              '<span class="material-symbols-outlined" style="font-size:15px;">delete_sweep</span>' +
              '<span>卸载示例扩展页</span>' +
            '</button>' +
          '</div>' +
        '</div>'
      );
    }

    return (
      '<div class="st-callout is-ext">' +
        '<div class="st-callout-main">' +
          '<span class="material-symbols-outlined st-callout-icon">extension</span>' +
          '<div>' +
            '<div class="st-callout-title">动态扩展能力实时演示（Live Plugin Mount）</div>' +
            '<div class="st-callout-body">一键调用 <code class="wb-mono">window.MCPRelay.registerPage()</code> 将完整的「审计活动流」子页面热挂载进左侧边栏与命令面板，无需刷新或重新构建。</div>' +
          '</div>' +
        '</div>' +
        '<div class="st-callout-actions">' +
          '<button type="button" class="wb-btn wb-btn-primary wb-btn-sm" data-action="toggle-demo-ext">' +
            '<span class="material-symbols-outlined" style="font-size:15px;">add_box</span>' +
            '<span>热挂载示例扩展页（审计活动流）</span>' +
          '</button>' +
        '</div>' +
      '</div>'
    );
  }

  function getAuditEvents(state) {
    var list = [];
    var con = state && state.console ? state.console : {};
    var logRows = Array.isArray(con.logs) ? con.logs : [];
    var diagRows = Array.isArray(con.diagnostics) ? con.diagnostics : [];
    var transferRows = Array.isArray(con.transfers) ? con.transfers : [];

    for (var i = logRows.length - 1; i >= 0; i--) {
      var l = logRows[i] || {};
      list.push({
        ts: l.ts || l.time || l.timestamp || formatTimeHMS(),
        level: String(l.level || 'INFO').toUpperCase(),
        category: 'logs',
        server: l.server || 'workbench',
        source: l.source || 'system',
        message: l.message || ''
      });
    }

    for (var d = diagRows.length - 1; d >= 0; d--) {
      var dg = diagRows[d] || {};
      list.push({
        ts: dg.ts || dg.time || dg.timestamp || formatTimeHMS(),
        level: String(dg.level || 'INFO').toUpperCase(),
        category: 'diagnostics',
        server: dg.server || 'workbench',
        source: dg.source || 'diag',
        message: dg.message || ''
      });
    }

    for (var t = 0; t < transferRows.length; t++) {
      var tx = transferRows[t] || {};
      list.push({
        ts: tx.startedAt ? String(tx.startedAt).slice(11, 19) : formatTimeHMS(),
        level: tx.status === 'error' ? 'ERROR' : (tx.status === 'done' ? 'SUCCESS' : 'INFO'),
        category: 'transfers',
        server: tx.serverName || 'cluster',
        source: 'transfer',
        message: (tx.name || 'package.zip') + ' · ' + (tx.progress != null ? tx.progress + '%' : '') + (tx.speed ? ' (' + tx.speed + ')' : '')
      });
    }

    var servers = Array.isArray(state && state.servers) ? state.servers : [];
    var mcps = Array.isArray(state && state.mcps) ? state.mcps : [];

    if (list.length < 4) {
      mcps.slice(0, 4).forEach(function (m) {
        var srv = servers.find(function (s) { return s.id === m.serverId; });
        list.push({
          ts: m.deployedAt ? String(m.deployedAt).slice(11, 19) : '14:18:02',
          level: m.status === 'running' ? 'INFO' : (m.status === 'degraded' ? 'WARN' : 'INFO'),
          category: 'transfers',
          server: srv ? srv.name : (m.serverId || 'cluster'),
          source: 'deploy',
          message: 'MCP 实例 ' + (m.name || m.slug) + ' (' + (m.exposedProtocol || m.transport) + ') 状态：' + (m.status || 'running')
        });
      });
      servers.slice(0, 3).forEach(function (s) {
        list.push({
          ts: s.lastCheckedAt ? String(s.lastCheckedAt).slice(11, 19) : '14:20:00',
          level: s.agentState === 'ready' ? 'INFO' : 'WARN',
          category: 'diagnostics',
          server: s.name || s.host,
          source: 'health',
          message: '节点心跳检测 (' + (s.host || '-') + ':' + (s.gatewayPort || 8443) + ') · Agent ' + (s.agentState || 'unknown') + ' · RTT ' + (s.latencyMs != null ? s.latencyMs + 'ms' : '--')
        });
      });
    }

    return list;
  }

  function registerDemoAuditPage() {
    window.MCPRelay.registerPage({
      id: DEMO_EXT_ID,
      group: 'extensions',
      title: '审计活动流',
      enTitle: 'Audit Activity Stream',
      description: '由设置页热挂载的示例扩展子页面，展示实时操作审计、传输与诊断事件流',
      icon: 'receipt_long',
      order: 50,
      shortcut: '4',
      badge: function (state) {
        return { text: String(getAuditEvents(state).length), tone: 'violet' };
      },
      headerActions: function (pCtx) {
        return [
          {
            id: 'audit-emit-sample',
            label: '模拟写入审计事件',
            icon: 'add_task',
            variant: 'ghost',
            onClick: function () {
              var st = pCtx.store.getState();
              var activeSrv = (st.servers || []).find(function (s) { return s.id === st.activeServerId; }) || (st.servers || [])[0];
              if (typeof pCtx.store.appendConsoleLog === 'function') {
                pCtx.store.appendConsoleLog({
                  level: 'INFO',
                  server: activeSrv ? activeSrv.name : 'local-node',
                  source: 'audit-ext',
                  category: 'diagnostics',
                  message: '扩展插件审计记录：校验 Gateway Bearer Token 与工具元数据签名通过'
                });
              }
              if (pCtx.ui && typeof pCtx.ui.toast === 'function') {
                pCtx.ui.toast('已追加一条实时审计事件', 'success');
              }
            }
          },
          {
            id: 'audit-open-settings',
            label: '返回扩展注册表',
            icon: 'extension',
            variant: 'primary',
            onClick: function () {
              pCtx.navigate('settings', { section: 'extensions' });
            }
          }
        ];
      },
      mount: function (pContainer, pCtx) {
        injectStyles();
        var activeCat = 'all';
        var query = '';

        function renderAudit() {
          var st = pCtx.store.getState();
          var settings = normalizeSettings(st.settings);
          var events = getAuditEvents(st);
          var filtered = events.filter(function (ev) {
            if (activeCat !== 'all' && ev.category !== activeCat) return false;
            if (query) {
              var hay = (ev.server + ' ' + ev.source + ' ' + ev.message + ' ' + ev.level).toLowerCase();
              if (hay.indexOf(query.toLowerCase()) === -1) return false;
            }
            return true;
          });
          var runningMcps = (st.mcps || []).filter(function (m) { return m.status === 'running'; }).length;

          pContainer.innerHTML =
            '<div class="st-page">' +
              '<div class="st-header">' +
                '<div>' +
                  '<h1 class="st-header-title">审计活动流 · 热挂载示例扩展页</h1>' +
                  '<p class="st-header-sub">此页面在运行时通过 <code class="wb-mono">window.MCPRelay.registerPage({ id: \'audit-preview\', group: \'extensions\' })</code> 动态注册，共享全站 Store、主题变量与控制台日志。</p>' +
                '</div>' +
                '<div class="st-header-meta">' +
                  '<span class="wb-badge wb-badge-violet">Hot-Mounted Plugin</span>' +
                  '<button type="button" class="st-btn-danger-ghost" data-audit-action="unmount" style="padding:5px 10px;font-size:12px;">' +
                    '<span class="material-symbols-outlined" style="font-size:15px;">delete_sweep</span>' +
                    '<span>卸载并返回设置</span>' +
                  '</button>' +
                '</div>' +
              '</div>' +

              '<div class="st-audit-kpis">' +
                '<div class="st-audit-kpi"><div class="st-audit-kpi-label">审计事件记录</div><div class="st-audit-kpi-val">' + events.length + '</div></div>' +
                '<div class="st-audit-kpi"><div class="st-audit-kpi-label">纳管服务器节点</div><div class="st-audit-kpi-val">' + (st.servers || []).length + '</div></div>' +
                '<div class="st-audit-kpi"><div class="st-audit-kpi-label">运行中 MCP</div><div class="st-audit-kpi-val" style="color:var(--emerald);">' + runningMcps + '</div></div>' +
                '<div class="st-audit-kpi"><div class="st-audit-kpi-label">通信适配器</div><div class="st-audit-kpi-val" style="color:var(--accent);">' + (settings.connectionMode === 'live' ? 'LIVE' : 'MOCK') + '</div></div>' +
              '</div>' +

              '<section class="st-section">' +
                '<div class="st-sec-head">' +
                  '<div>' +
                    '<h2 class="st-sec-title">实时工作台事件时间线</h2>' +
                    '<p class="st-sec-desc">按分类或关键词过滤控制台日志、部署传输与节点诊断事件</p>' +
                  '</div>' +
                  '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
                    '<div class="st-segmented">' +
                      ['all', 'logs', 'transfers', 'diagnostics'].map(function (c) {
                        var lbl = c === 'all' ? '全部' : (c === 'logs' ? '日志' : (c === 'transfers' ? '部署传输' : '连接诊断'));
                        return '<button type="button" class="st-seg-btn' + (activeCat === c ? ' is-active' : '') + '" data-audit-cat="' + c + '">' + lbl + '</button>';
                      }).join('') +
                    '</div>' +
                    '<input type="text" class="wb-input" data-audit-search value="' + safeEscape(pCtx, query) + '" placeholder="搜索节点、模块或消息..." style="width:210px;" />' +
                  '</div>' +
                '</div>' +
                '<div class="st-table-wrap">' +
                  '<table class="st-reg-table">' +
                    '<thead><tr><th>时间</th><th>级别</th><th>分类</th><th>节点</th><th>来源</th><th>审计详情</th></tr></thead>' +
                    '<tbody>' +
                      (filtered.length
                        ? filtered.map(function (ev) {
                            var lvlTone = ev.level === 'ERROR' ? 'rose' : (ev.level === 'WARN' ? 'amber' : 'emerald');
                            return (
                              '<tr>' +
                                '<td><span class="wb-mono" style="color:var(--text-muted);">' + safeEscape(pCtx, ev.ts) + '</span></td>' +
                                '<td><span class="wb-badge wb-badge-' + lvlTone + '">' + safeEscape(pCtx, ev.level) + '</span></td>' +
                                '<td><span class="wb-badge wb-badge-neutral">' + safeEscape(pCtx, ev.category) + '</span></td>' +
                                '<td><code class="wb-mono" style="color:var(--accent);">' + safeEscape(pCtx, ev.server) + '</code></td>' +
                                '<td><span class="wb-mono" style="color:var(--text-secondary);">' + safeEscape(pCtx, ev.source) + '</span></td>' +
                                '<td>' + safeEscape(pCtx, ev.message) + '</td>' +
                              '</tr>'
                            );
                          }).join('')
                        : '<tr><td colspan="6" style="text-align:center;padding:22px;color:var(--text-muted);">没有匹配当前筛选条件的审计事件</td></tr>') +
                    '</tbody>' +
                  '</table>' +
                '</div>' +
              '</section>' +
            '</div>';
        }

        function onClick(ev) {
          var catBtn = ev.target.closest('[data-audit-cat]');
          if (catBtn) {
            activeCat = catBtn.getAttribute('data-audit-cat') || 'all';
            renderAudit();
            return;
          }
          var actBtn = ev.target.closest('[data-audit-action="unmount"]');
          if (actBtn) {
            if (typeof window.MCPRelay.unregisterPage === 'function') {
              window.MCPRelay.unregisterPage(DEMO_EXT_ID);
              if (pCtx.ui && typeof pCtx.ui.toast === 'function') {
                pCtx.ui.toast('已卸载示例扩展页「审计活动流」', 'info');
              }
            }
            pCtx.navigate('settings', { section: 'extensions' });
          }
        }

        function onInput(ev) {
          if (ev.target && ev.target.matches('[data-audit-search]')) {
            query = ev.target.value || '';
            var caret = ev.target.selectionStart;
            renderAudit();
            var nextInput = pContainer.querySelector('[data-audit-search]');
            if (nextInput) {
              nextInput.focus();
              if (typeof caret === 'number') {
                nextInput.setSelectionRange(caret, caret);
              }
            }
          }
        }

        renderAudit();
        pContainer.addEventListener('click', onClick);
        pContainer.addEventListener('input', onInput);
        pContainer._auditRender = renderAudit;

        return function () {
          pContainer.removeEventListener('click', onClick);
          pContainer.removeEventListener('input', onInput);
          delete pContainer._auditRender;
        };
      },
      onStateChange: function (pState, pContainer) {
        if (pContainer && typeof pContainer._auditRender === 'function') {
          var activeEl = document.activeElement;
          if (!activeEl || !activeEl.matches('[data-audit-search]')) {
            pContainer._auditRender();
          }
        }
      }
    });
  }

  function triggerJsonDownload(ctx, maskSecrets) {
    try {
      var exported = ctx.store.exportConfig({ maskSecrets: Boolean(maskSecrets) });
      var jsonText = typeof exported === 'string' ? exported : JSON.stringify(exported, null, 2);
      var filename = 'mcp-relay-backup-' + formatDateStamp() + '.json';
      var blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1500);

      if (typeof ctx.store.appendConsoleLog === 'function') {
        ctx.store.appendConsoleLog({
          level: 'INFO',
          server: 'workbench',
          source: 'settings',
          category: 'logs',
          message: '已导出工作台配置备份 ' + filename + (maskSecrets ? '（凭据已脱敏）' : '（包含完整凭据）')
        });
      }
      if (ctx.ui && typeof ctx.ui.toast === 'function') {
        ctx.ui.toast('已导出 ' + filename + (maskSecrets ? '（已脱敏）' : ''), 'success');
      }
    } catch (err) {
      if (ctx.ui && typeof ctx.ui.toast === 'function') {
        ctx.ui.toast('导出配置失败：' + (err && err.message ? err.message : String(err)), 'error');
      }
    }
  }

  function openImportConfigModal(ctx, onImported) {
    if (!ctx.ui || typeof ctx.ui.openModal !== 'function') {
      return;
    }

    ctx.ui.openModal({
      title: '导入工作台配置 JSON',
      subtitle: '上传先前导出的 mcp-relay-backup-*.json 文件，或直接粘贴配置内容进行校验导入',
      width: 580,
      render: function (bodyEl, close) {
        bodyEl.innerHTML =
          '<div class="st-modal-stack">' +
            '<div class="st-drop-bar" data-role="drop-zone">' +
              '<div>' +
                '<div style="font-size:12.5px;font-weight:500;color:var(--text-primary);">选择本地备份文件 (.json)</div>' +
                '<div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">支持拖拽文件到此区域，或点击右侧按钮选取</div>' +
              '</div>' +
              '<label class="wb-btn wb-btn-ghost wb-btn-sm" style="cursor:pointer;">' +
                '<span class="material-symbols-outlined" style="font-size:15px;">upload_file</span>' +
                '<span>选择 JSON 文件</span>' +
                '<input type="file" accept=".json,application/json" data-role="file-input" style="display:none;" />' +
              '</label>' +
            '</div>' +
            '<div>' +
              '<label class="st-field-label">配置 JSON 内容</label>' +
              '<textarea class="wb-textarea wb-mono" data-role="json-textarea" rows="10" spellcheck="false" placeholder=\'{"servers": [...], "mcps": [...], "settings": {...}}\' style="width:100%;font-size:12px;line-height:1.55;"></textarea>' +
            '</div>' +
            '<div class="st-import-status" data-role="validation-box">等待输入或选择配置 JSON 文件…</div>' +
            '<div class="st-modal-footer">' +
              '<button type="button" class="wb-btn wb-btn-ghost" data-role="cancel-btn">取消</button>' +
              '<button type="button" class="wb-btn wb-btn-primary" data-role="confirm-btn" disabled>' +
                '<span class="material-symbols-outlined" style="font-size:15px;">check</span>' +
                '<span>验证并导入</span>' +
              '</button>' +
            '</div>' +
          '</div>';

        var dropZone = bodyEl.querySelector('[data-role="drop-zone"]');
        var fileInput = bodyEl.querySelector('[data-role="file-input"]');
        var textarea = bodyEl.querySelector('[data-role="json-textarea"]');
        var statusBox = bodyEl.querySelector('[data-role="validation-box"]');
        var cancelBtn = bodyEl.querySelector('[data-role="cancel-btn"]');
        var confirmBtn = bodyEl.querySelector('[data-role="confirm-btn"]');

        function validateText() {
          var raw = (textarea.value || '').trim();
          if (!raw) {
            statusBox.className = 'st-import-status';
            statusBox.textContent = '等待输入或选择配置 JSON 文件…';
            confirmBtn.disabled = true;
            return false;
          }
          try {
            var parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
              throw new Error('根节点必须为 JSON 对象');
            }
            var root = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
            var srvCount = Array.isArray(root.servers) ? root.servers.length : 0;
            var mcpCount = Array.isArray(root.mcps) ? root.mcps.length : 0;
            var hasSettings = Boolean(root.settings && typeof root.settings === 'object');
            if (!srvCount && !mcpCount && !hasSettings) {
              throw new Error('未检测到有效的 servers、mcps 或 settings 配置字段');
            }
            statusBox.className = 'st-import-status is-ok';
            statusBox.textContent =
              'JSON 校验通过：检测到 ' + srvCount + ' 台服务器 · ' + mcpCount + ' 个 MCP 实例' +
              (hasSettings ? ' · 包含工作台偏好设置' : '');
            confirmBtn.disabled = false;
            return true;
          } catch (err) {
            statusBox.className = 'st-import-status is-err';
            statusBox.textContent = '解析错误：' + (err && err.message ? err.message : String(err));
            confirmBtn.disabled = true;
            return false;
          }
        }

        function readFile(file) {
          if (!file) return;
          var reader = new FileReader();
          reader.onload = function () {
            textarea.value = String(reader.result || '');
            validateText();
          };
          reader.onerror = function () {
            statusBox.className = 'st-import-status is-err';
            statusBox.textContent = '读取本地文件失败，请重试或直接粘贴 JSON 文本。';
          };
          reader.readAsText(file, 'utf-8');
        }

        fileInput.addEventListener('change', function () {
          if (fileInput.files && fileInput.files[0]) {
            readFile(fileInput.files[0]);
          }
        });

        dropZone.addEventListener('dragover', function (ev) {
          ev.preventDefault();
          dropZone.classList.add('is-drag');
        });
        dropZone.addEventListener('dragleave', function () {
          dropZone.classList.remove('is-drag');
        });
        dropZone.addEventListener('drop', function (ev) {
          ev.preventDefault();
          dropZone.classList.remove('is-drag');
          var files = ev.dataTransfer && ev.dataTransfer.files;
          if (files && files[0]) {
            readFile(files[0]);
          }
        });

        textarea.addEventListener('input', validateText);
        cancelBtn.addEventListener('click', close);

        confirmBtn.addEventListener('click', function () {
          if (!validateText()) return;
          var raw = textarea.value.trim();
          try {
            var res = ctx.store.importConfig(raw);
            if (res && typeof res === 'object' && res.ok === false) {
              statusBox.className = 'st-import-status is-err';
              statusBox.textContent = '导入失败：' + (res.error || '配置格式不受支持');
              return;
            }
            if (typeof ctx.store.appendConsoleLog === 'function') {
              ctx.store.appendConsoleLog({
                level: 'INFO',
                server: 'workbench',
                source: 'settings',
                category: 'logs',
                message: '已成功导入 JSON 备份配置并刷新工作台状态'
              });
            }
            close();
            if (typeof onImported === 'function') onImported();
            if (ctx.ui && typeof ctx.ui.toast === 'function') {
              ctx.ui.toast('工作台配置已成功导入并立即生效', 'success');
            }
          } catch (err) {
            statusBox.className = 'st-import-status is-err';
            statusBox.textContent = '导入失败：' + (err && err.message ? err.message : String(err));
          }
        });
      }
    });
  }

  function estimateStorageKb(state) {
    try {
      var raw = window.localStorage.getItem('mcp_relay_workbench_state_v1');
      if (raw) {
        return Math.max(1, Math.round((raw.length * 2) / 1024));
      }
      var approx = JSON.stringify(state || {});
      return Math.max(1, Math.round((approx.length * 2) / 1024));
    } catch (e) {
      return 4;
    }
  }

  var activeController = null;

  window.MCPRelay.registerPage({
    id: 'settings',
    group: 'system',
    title: '设置',
    enTitle: 'Settings & Extensions',
    description: '配置暗黑主题、通信适配器模式、部署默认策略、数据安全备份及可扩展子页面注册表',
    icon: 'tune',
    order: 100,
    shortcut: '3',
    headerActions: function (ctx) {
      return [
        {
          id: 'settings-export-quick',
          label: '导出备份',
          icon: 'download',
          variant: 'ghost',
          onClick: function () {
            var mask = activeController ? activeController.getExportMaskSecrets() : true;
            triggerJsonDownload(ctx, mask);
          }
        },
        {
          id: 'settings-save-prefs',
          label: '保存偏好',
          icon: 'check',
          variant: 'primary',
          onClick: function () {
            if (activeController && typeof activeController.flushPendingInputs === 'function') {
              activeController.flushPendingInputs();
            }
            if (ctx.ui && typeof ctx.ui.toast === 'function') {
              ctx.ui.toast('所有偏好设置已保存至本地工作台存储', 'success');
            }
          }
        }
      ];
    },

    mount: function (container, ctx) {
      injectStyles();

      var state = ctx.store.getState();
      var settings = normalizeSettings(state.settings);
      var pages = getSortedPages(ctx);
      var isDemoMounted = pages.some(function (p) { return p.id === DEMO_EXT_ID; });

      var requestedSection = normalizeSectionParam(ctx.routeParams && (ctx.routeParams.section || ctx.routeParams.tab));
      var activeCategory = requestedSection || 'appearance';
      var viewMode = 'all'; // 'all' (smooth scroll-anchor) | 'focus' (single active section)
      var exportMaskSecrets = settings.maskSecretsByDefault;
      var lastPagesSig = getPagesSignature(pages);
      var lastRouteSection = requestedSection;
      var scrollLockUntil = 0;
      var debounceTimers = {};
      var flashTimer = null;
      var observer = null;

      container.innerHTML =
        '<div class="st-page">' +
          '<div class="st-header">' +
            '<div>' +
              '<h1 class="st-header-title">工作台设置与扩展</h1>' +
              '<p class="st-header-sub">配置暗黑主题引擎、通信适配器模式、MCP 部署策略、本地数据安全备份与可扩展子页面注册表。</p>' +
            '</div>' +
            '<div class="st-header-meta">' +
              '<span class="wb-badge ' + (settings.connectionMode === 'live' ? 'wb-badge-emerald' : 'wb-badge-amber') + '" data-role="header-mode-badge">' +
                (settings.connectionMode === 'live' ? 'Adapter: Live' : 'Adapter: Mock') +
              '</span>' +
              '<span class="wb-badge wb-badge-neutral wb-mono">Workbench v1.2</span>' +
            '</div>' +
          '</div>' +

          '<div class="st-layout">' +
            '<!-- Left Sticky Category Menu -->' +
            '<aside class="st-nav-rail" aria-label="设置分类导航">' +
              '<nav class="st-nav-list">' +
                CATEGORIES.map(function (cat) {
                  var isAct = cat.id === activeCategory;
                  return (
                    '<button type="button" class="st-cat-btn' + (isAct ? ' is-active' : '') + '" data-cat="' + cat.id + '">' +
                      '<span class="st-cat-left">' +
                        '<span class="material-symbols-outlined st-cat-icon">' + cat.icon + '</span>' +
                        '<span class="st-cat-label">' + safeEscape(ctx, cat.label) + '</span>' +
                      '</span>' +
                      '<span class="st-cat-right">' +
                        (cat.id === 'extensions' ? '<span class="st-cat-count" data-role="nav-ext-count">' + pages.length + '</span>' : '') +
                        '<span class="st-cat-dot" aria-hidden="true"></span>' +
                      '</span>' +
                    '</button>'
                  );
                }).join('') +
              '</nav>' +

              '<div class="st-view-toggle" role="group" aria-label="浏览视图模式">' +
                '<button type="button" class="st-view-btn is-active" data-view-mode="all">全部展开</button>' +
                '<button type="button" class="st-view-btn" data-view-mode="focus">聚焦当前</button>' +
              '</div>' +

              '<div class="st-summary-box">' +
                '<div class="st-summary-title">Active Profile</div>' +
                '<div class="st-summary-row"><span class="st-summary-k">暗黑主题</span><span class="st-summary-v" data-role="sum-theme">' + safeEscape(ctx, settings.themeVariant) + '</span></div>' +
                '<div class="st-summary-row"><span class="st-summary-k">强调色</span><span class="st-summary-v"><i class="st-summary-swatch" data-role="sum-accent-dot" style="background:' + safeEscape(ctx, settings.accentColor) + ';"></i><span data-role="sum-accent-hex">' + safeEscape(ctx, settings.accentColor) + '</span></span></div>' +
                '<div class="st-summary-row"><span class="st-summary-k">通信模式</span><span class="st-summary-v" data-role="sum-mode">' + (settings.connectionMode === 'live' ? 'Live' : 'Mock') + '</span></div>' +
                '<div class="st-summary-row"><span class="st-summary-k">已注册子页</span><span class="st-summary-v" data-role="sum-pages">' + pages.length + ' pages</span></div>' +
              '</div>' +
            '</aside>' +

            '<!-- Right Content Cards -->' +
            '<div class="st-content">' +

              '<!-- 1. 外观 Appearance -->' +
              '<section class="st-section" id="settings-sec-appearance" data-section="appearance">' +
                '<div class="st-sec-head">' +
                  '<div>' +
                    '<h2 class="st-sec-title">外观与暗黑主题</h2>' +
                    '<p class="st-sec-desc">所有外观偏好通过 CSS 变量引擎实时生效，无需刷新工作台</p>' +
                  '</div>' +
                  '<span class="wb-badge wb-badge-cyan wb-mono">Theme Engine</span>' +
                '</div>' +

                '<div>' +
                  '<div class="st-field-label">暗黑主题变体 (Dark Theme Variant)</div>' +
                  '<div class="st-field-desc">切换全局侧边栏、主画布与卡片面板的暗黑材质层级</div>' +
                  '<div class="st-theme-grid" data-role="theme-grid">' +
                    renderThemeSwatchesHtml(settings.themeVariant, ctx) +
                  '</div>' +
                '</div>' +

                '<div class="st-divider"></div>' +

                '<div class="st-inline-row">' +
                  '<div class="st-inline-info">' +
                    '<div class="st-field-label">主强调色 (Accent Color)</div>' +
                    '<div class="st-field-desc">应用于激活态边框、高亮指示器、主要按钮与终端光标，支持自定义十六进制色值</div>' +
                  '</div>' +
                  '<div data-role="accent-bar-wrap">' + renderAccentBarHtml(settings.accentColor, ctx) + '</div>' +
                '</div>' +

                '<div class="st-divider"></div>' +

                '<div class="st-inline-row">' +
                  '<div class="st-inline-info">' +
                    '<div class="st-field-label">界面密度 (UI Density)</div>' +
                    '<div class="st-field-desc">控制卡片内边距、表格行高与组件呼吸间距</div>' +
                  '</div>' +
                  renderSegmentedHtml('density', DENSITY_OPTIONS, settings.density, ctx) +
                '</div>' +

                '<div class="st-inline-row">' +
                  '<div class="st-inline-info">' +
                    '<div class="st-field-label">全局字号 (Global Font Size)</div>' +
                    '<div class="st-field-desc">调节界面正文与配置表单的基准字体大小</div>' +
                  '</div>' +
                  renderSegmentedHtml('fontSize', FONT_SIZE_OPTIONS, settings.fontSize, ctx) +
                '</div>' +

                '<div class="st-divider"></div>' +

                '<div>' +
                  '<div class="st-inline-row">' +
                    '<div class="st-inline-info">' +
                      '<label class="st-field-label" for="st-mono-font-select">等宽字体 (Monospace Font)</label>' +
                      '<div class="st-field-desc">用于节点 IP、端口、RTT 延迟、日志输出与 JSON-RPC 载荷显示</div>' +
                    '</div>' +
                    '<select id="st-mono-font-select" class="wb-select wb-mono" data-setting-select="monoFont" style="min-width:220px;">' +
                      MONO_FONT_OPTIONS.map(function (f) {
                        return '<option value="' + safeEscape(ctx, f.value) + '"' + (settings.monoFont === f.value ? ' selected' : '') + '>' + safeEscape(ctx, f.label) + '</option>';
                      }).join('') +
                    '</select>' +
                  '</div>' +
                  '<div class="st-mono-preview">' +
                    '<div class="st-mono-preview-head">' +
                      '<span>LIVE CODE &amp; METRICS PREVIEW</span>' +
                      '<span data-role="mono-preview-label">' + safeEscape(ctx, settings.monoFont) + ' · tabular-nums</span>' +
                    '</div>' +
                    '<div class="st-mono-preview-line" data-role="mono-preview-line" style="font-family:' + getMonoStack(settings.monoFont) + ';">' +
                      '<span class="st-tok-ok">200 OK</span>  ' +
                      '<span class="st-tok-acc">103.214.88.12:8443</span>  ' +
                      '<span class="st-tok-vio">stdio -&gt; HTTP</span>  ' +
                      'RTT=<span class="st-tok-amb">24ms</span>  ' +
                      'tools=<span class="st-tok-acc">08</span>  ' +
                      '<span class="st-tok-mut">token !== null &amp;&amp; bridge =&gt; ready</span>' +
                    '</div>' +
                  '</div>' +
                '</div>' +

                '<div class="st-divider"></div>' +

                '<div class="st-toggle-list is-3col">' +
                  renderToggleRowHtml('sidebarCollapsed', '侧边栏默认收起', '保持左侧导航栏为紧凑图标态', settings.sidebarCollapsed, ctx) +
                  renderToggleRowHtml('showSparklines', '显示实时 Sparkline 趋势图', '在运行态卡片展示延迟趋势线', settings.showSparklines, ctx) +
                  renderToggleRowHtml('reducedMotion', '减弱动态效果 (Reduced Motion)', '降低过渡动画与脉冲微交互', settings.reducedMotion, ctx) +
                '</div>' +
              '</section>' +

              '<!-- 2. 通用与连接 General -->' +
              '<section class="st-section" id="settings-sec-general" data-section="general">' +
                '<div class="st-sec-head">' +
                  '<div>' +
                    '<h2 class="st-sec-title">通用与通信模式</h2>' +
                    '<p class="st-sec-desc">切换远端 Agent 通信适配器、本地 SSH 桥接地址、轮询周期与告警提醒</p>' +
                  '</div>' +
                  '<span class="wb-badge ' + (settings.connectionMode === 'live' ? 'wb-badge-emerald' : 'wb-badge-amber') + ' wb-mono" data-role="general-mode-badge">' +
                    (settings.connectionMode === 'live' ? 'Adapter: Live' : 'Adapter: Mock') +
                  '</span>' +
                '</div>' +

                '<div class="st-inline-row">' +
                  '<div class="st-inline-info">' +
                    '<div class="st-field-label">通信适配器模式 (Transport Adapter Mode)</div>' +
                    '<div class="st-field-desc">在本地内置演示仿真器与真实远端 mcp-relay-agent 直连通道之间实时切换</div>' +
                  '</div>' +
                  renderSegmentedHtml(
                    'connectionMode',
                    [
                      { value: 'mock', label: 'Mock 模拟演示' },
                      { value: 'live', label: 'Live Remote Agent 直连' }
                    ],
                    settings.connectionMode,
                    ctx
                  ) +
                '</div>' +

                '<div data-role="adapter-callout-wrap">' +
                  renderAdapterCalloutHtml(state, settings, ctx) +
                '</div>' +

                '<div class="st-grid-2">' +
                  '<div>' +
                    '<label class="st-field-label" for="st-ssh-bridge">Local SSH Bridge URL（可选）</label>' +
                    '<input id="st-ssh-bridge" type="text" class="wb-input wb-mono" data-setting-input="sshBridgeUrl" value="' + safeEscape(ctx, settings.sshBridgeUrl) + '" placeholder="http://127.0.0.1:17320" style="width:100%;" />' +
                    '<div class="st-field-desc" style="margin-top:4px;">可选：用于裸机节点通过本机 SSH 桥接自动下发 Bootstrap 脚本</div>' +
                  '</div>' +
                  '<div>' +
                    '<label class="st-field-label" for="st-default-page">默认启动子页面 (Default Landing)</label>' +
                    '<select id="st-default-page" class="wb-select" data-setting-select="defaultPage" data-role="default-page-select" style="width:100%;">' +
                      renderDefaultPageOptionsHtml(pages, settings.defaultPage, ctx) +
                    '</select>' +
                    '<div class="st-field-desc" style="margin-top:4px;">自动同步已注册的内置与扩展子页面列表</div>' +
                  '</div>' +
                  '<div>' +
                    '<label class="st-field-label" for="st-lang-select">界面语言偏好 (Language)</label>' +
                    '<select id="st-lang-select" class="wb-select" data-setting-select="language" style="width:100%;">' +
                      '<option value="zh-CN"' + (settings.language === 'zh-CN' ? ' selected' : '') + '>简体中文 / 技术术语英文</option>' +
                      '<option value="en-US"' + (settings.language === 'en-US' ? ' selected' : '') + '>English</option>' +
                    '</select>' +
                  '</div>' +
                  '<div>' +
                    '<label class="st-field-label" for="st-local-dir">本地 MCP 默认扫描目录</label>' +
                    '<input id="st-local-dir" type="text" class="wb-input wb-mono" data-setting-input="localMcpDir" value="' + safeEscape(ctx, settings.localMcpDir) + '" placeholder="~/mcp-servers" style="width:100%;" />' +
                  '</div>' +
                  '<div>' +
                    '<div class="st-field-label">自动健康检查轮询间隔</div>' +
                    '<div style="margin-top:6px;">' +
                      renderSegmentedHtml('healthPollIntervalSec', POLL_OPTIONS, settings.healthPollIntervalSec, ctx) +
                    '</div>' +
                  '</div>' +
                  '<div>' +
                    '<label class="st-field-label" for="st-timeout">请求超时时间 (Request Timeout)</label>' +
                    '<div class="st-input-group">' +
                      '<input id="st-timeout" type="number" min="1000" max="120000" step="500" class="wb-input wb-mono" data-setting-input="requestTimeoutMs" value="' + safeEscape(ctx, settings.requestTimeoutMs) + '" />' +
                      '<span class="st-input-unit">ms</span>' +
                    '</div>' +
                  '</div>' +
                '</div>' +

                '<div class="st-divider"></div>' +

                '<div class="st-toggle-list">' +
                  renderToggleRowHtml('notifyOnDeploy', '部署完成提醒', 'MCP 上传安装并完成握手校验后推送通知提示', settings.notifyOnDeploy, ctx) +
                  renderToggleRowHtml('notifyOnOffline', '节点掉线告警', '当已托管服务器 Agent 心跳失败或延迟异常时发出警告', settings.notifyOnOffline, ctx) +
                '</div>' +
              '</section>' +

              '<!-- 3. 部署默认策略 Deploy -->' +
              '<section class="st-section" id="settings-sec-deploy" data-section="deploy">' +
                '<div class="st-sec-head">' +
                  '<div>' +
                    '<h2 class="st-sec-title">上传与部署默认策略</h2>' +
                    '<p class="st-sec-desc">预置新部署 MCP 服务的协议、桥接暴露模式、进程托管方式与文件打包忽略规则</p>' +
                  '</div>' +
                  '<span class="wb-badge wb-badge-violet wb-mono">Deploy Policy</span>' +
                '</div>' +

                '<div class="st-inline-row">' +
                  '<div class="st-inline-info">' +
                    '<div class="st-field-label">默认 MCP 传输协议 (Default Transport)</div>' +
                    '<div class="st-field-desc">新建上传任务时自动选中的源服务通信方式</div>' +
                  '</div>' +
                  renderSegmentedHtml('defaultTransport', TRANSPORT_OPTIONS, settings.defaultTransport, ctx) +
                '</div>' +

                '<div class="st-grid-2">' +
                  '<div>' +
                    '<label class="st-field-label" for="st-bridge-mode">默认协议桥接模式 (Bridge Mode)</label>' +
                    '<select id="st-bridge-mode" class="wb-select" data-setting-select="defaultBridgeMode" style="width:100%;">' +
                      BRIDGE_MODE_OPTIONS.map(function (o) {
                        return '<option value="' + safeEscape(ctx, o.value) + '"' + (settings.defaultBridgeMode === o.value ? ' selected' : '') + '>' + safeEscape(ctx, o.label) + '</option>';
                      }).join('') +
                    '</select>' +
                  '</div>' +
                  '<div>' +
                    '<label class="st-field-label" for="st-proc-mgr">默认进程管理器 (Process Manager)</label>' +
                    '<select id="st-proc-mgr" class="wb-select" data-setting-select="defaultProcessManager" style="width:100%;">' +
                      PROCESS_MANAGER_OPTIONS.map(function (o) {
                        return '<option value="' + safeEscape(ctx, o.value) + '"' + (settings.defaultProcessManager === o.value ? ' selected' : '') + '>' + safeEscape(ctx, o.label) + '</option>';
                      }).join('') +
                    '</select>' +
                  '</div>' +
                '</div>' +

                '<div class="st-toggle-list">' +
                  renderToggleRowHtml('autoCompressUpload', '上传前自动打包压缩', '批量上传本地目录时先剔除忽略文件并合并压缩传输负载', settings.autoCompressUpload, ctx) +
                  renderToggleRowHtml('autoRollbackOnFail', '部署失败自动回滚到上一版本', '启动失败或 MCP Initialize 握手超时时自动恢复旧版进程', settings.autoRollbackOnFail, ctx) +
                '</div>' +

                '<div>' +
                  '<div class="st-field-head">' +
                    '<label class="st-field-label" for="st-ignore-patterns" style="margin-bottom:0;">上传忽略规则 (Ignore Patterns)</label>' +
                    '<div style="display:flex;align-items:center;gap:8px;">' +
                      '<span class="wb-badge wb-badge-neutral wb-mono" data-role="ignore-count">' + countIgnorePatterns(settings.ignorePatterns) + ' 条规则</span>' +
                      '<button type="button" class="st-link-btn" data-action="reset-ignore">恢复默认</button>' +
                    '</div>' +
                  '</div>' +
                  '<textarea id="st-ignore-patterns" class="wb-textarea wb-mono" data-setting-input="ignorePatterns" rows="3" spellcheck="false" style="width:100%;font-size:12px;">' + safeEscape(ctx, settings.ignorePatterns) + '</textarea>' +
                  '<div class="st-field-desc" style="margin-top:4px;">使用逗号或换行分隔，上传本地目录时自动排除这些路径以大幅缩减传输体积</div>' +
                '</div>' +
              '</section>' +

              '<!-- 4. 安全与数据管理 Security -->' +
              '<section class="st-section" id="settings-sec-security" data-section="security">' +
                '<div class="st-sec-head">' +
                  '<div>' +
                    '<h2 class="st-sec-title">数据备份与安全</h2>' +
                    '<p class="st-sec-desc">管理凭据默认掩码、空闲安全提示、全量配置 JSON 导出导入及演示环境重置</p>' +
                  '</div>' +
                  '<span class="wb-badge wb-badge-emerald wb-mono">Local Vault</span>' +
                '</div>' +

                '<div class="st-grid-2">' +
                  renderToggleRowHtml('maskSecretsByDefault', '默认自动掩码敏感凭据 (Token / 私钥)', '在服务器卡片、Bootstrap 脚本与日志面板中隐藏明文密钥', settings.maskSecretsByDefault, ctx) +
                  '<div class="st-toggle-row" style="flex-direction:column;align-items:stretch;gap:6px;">' +
                    '<label class="st-toggle-row-title" for="st-idle-notice">会话空闲提醒 (Session Idle Notice)</label>' +
                    '<select id="st-idle-notice" class="wb-select" data-setting-select="autoLockMinutes" style="width:100%;">' +
                      IDLE_OPTIONS.map(function (o) {
                        return '<option value="' + o.value + '"' + (Number(settings.autoLockMinutes) === o.value ? ' selected' : '') + '>' + safeEscape(ctx, o.label) + '</option>';
                      }).join('') +
                    '</select>' +
                  '</div>' +
                '</div>' +

                '<div class="st-backup-box">' +
                  '<div class="st-storage-meta">' +
                    '<div style="display:flex;align-items:center;gap:8px;">' +
                      '<span class="material-symbols-outlined" style="font-size:17px;color:var(--accent);">database</span>' +
                      '<span style="font-weight:500;color:var(--text-primary);">工作台配置备份与恢复</span>' +
                    '</div>' +
                    '<span class="wb-mono" style="font-size:11.5px;color:var(--text-muted);" data-role="storage-snapshot">' +
                      (state.servers || []).length + ' 台服务器 · ' + (state.mcps || []).length + ' 个 MCP · ~' + estimateStorageKb(state) + ' KB' +
                    '</span>' +
                  '</div>' +

                  '<label class="st-checkbox-row">' +
                    '<input type="checkbox" data-role="export-mask-secrets"' + (exportMaskSecrets ? ' checked' : '') + ' />' +
                    '<span>导出时脱敏 Token 与 SSH 私钥</span>' +
                    '<span style="font-size:11.5px;color:var(--text-muted);">（推荐用于跨团队共享配置，保留节点结构但隐藏敏感密钥）</span>' +
                  '</label>' +

                  '<div class="st-actions-row">' +
                    '<button type="button" class="wb-btn" data-action="export-json">' +
                      '<span class="material-symbols-outlined" style="font-size:16px;">download</span>' +
                      '<span>导出配置 JSON</span>' +
                    '</button>' +
                    '<button type="button" class="wb-btn" data-action="import-json">' +
                      '<span class="material-symbols-outlined" style="font-size:16px;">upload</span>' +
                      '<span>导入配置 JSON</span>' +
                    '</button>' +
                    '<span class="st-spacer"></span>' +
                    '<button type="button" class="wb-btn" data-action="load-demo">' +
                      '<span class="material-symbols-outlined" style="font-size:16px;">science</span>' +
                      '<span>载入演示数据</span>' +
                    '</button>' +
                    '<button type="button" class="st-btn-danger-ghost" data-action="clear-all">' +
                      '<span class="material-symbols-outlined" style="font-size:16px;">delete_sweep</span>' +
                      '<span>清空全部数据</span>' +
                    '</button>' +
                  '</div>' +
                '</div>' +
              '</section>' +

              '<!-- 5. 子页面扩展注册表 Extensions -->' +
              '<section class="st-section" id="settings-sec-extensions" data-section="extensions">' +
                '<div class="st-sec-head">' +
                  '<div>' +
                    '<h2 class="st-sec-title">可扩展子页面架构 · Page Registry</h2>' +
                    '<p class="st-sec-desc">所有工作台模块均通过统一注册表声明加载，支持热插拔挂载新功能子页面</p>' +
                  '</div>' +
                  '<span class="wb-badge wb-badge-violet wb-mono" data-role="ext-count-badge">' + pages.length + ' Registered</span>' +
                '</div>' +

                '<div data-role="demo-ext-banner">' +
                  renderDemoExtBannerHtml(isDemoMounted) +
                '</div>' +

                '<div class="st-table-wrap">' +
                  '<table class="st-reg-table">' +
                    '<thead>' +
                      '<tr>' +
                        '<th>ID</th>' +
                        '<th>分组 Group</th>' +
                        '<th>页面标题 Title</th>' +
                        '<th>快捷键</th>' +
                        '<th>排序</th>' +
                        '<th>状态</th>' +
                        '<th style="text-align:right;">跳转</th>' +
                      '</tr>' +
                    '</thead>' +
                    '<tbody data-role="registry-tbody">' +
                      renderPageRegistryRowsHtml(pages, ctx) +
                    '</tbody>' +
                  '</table>' +
                '</div>' +

                '<div class="st-code-panel">' +
                  '<div class="st-code-head">' +
                    '<span>pages/my-extension.js · window.MCPRelay.registerPage() 模板</span>' +
                    '<button type="button" class="wb-btn wb-btn-ghost wb-btn-sm" data-action="copy-template">' +
                      '<span class="material-symbols-outlined" style="font-size:14px;">content_copy</span>' +
                      '<span>复制模板</span>' +
                    '</button>' +
                  '</div>' +
                  '<pre class="st-code-pre"><code>' + renderHighlightedTemplate(ctx) + '</code></pre>' +
                '</div>' +
              '</section>' +

            '</div>' +
          '</div>' +
        '</div>';

      function setActiveCategoryUI(catId) {
        activeCategory = catId;
        var btns = container.querySelectorAll('.st-cat-btn');
        for (var i = 0; i < btns.length; i++) {
          var isAct = btns[i].getAttribute('data-cat') === catId;
          btns[i].classList.toggle('is-active', isAct);
        }
        applyViewMode();
      }

      function applyViewMode() {
        var viewBtns = container.querySelectorAll('[data-view-mode]');
        for (var i = 0; i < viewBtns.length; i++) {
          viewBtns[i].classList.toggle('is-active', viewBtns[i].getAttribute('data-view-mode') === viewMode);
        }
        var sections = container.querySelectorAll('.st-section');
        for (var j = 0; j < sections.length; j++) {
          var secId = sections[j].getAttribute('data-section');
          sections[j].classList.toggle('is-hidden', viewMode === 'focus' && secId !== activeCategory);
        }
      }

      function navigateToSection(catId, options) {
        var opts = options || {};
        var norm = normalizeSectionParam(catId);
        if (!norm) return;
        setActiveCategoryUI(norm);

        var target = container.querySelector('#settings-sec-' + norm);
        if (!target) return;

        if (viewMode === 'all') {
          scrollLockUntil = Date.now() + 750;
          var currentSettings = normalizeSettings(ctx.store.getState().settings);
          var behavior = (opts.instant || currentSettings.reducedMotion) ? 'auto' : 'smooth';
          try {
            target.scrollIntoView({ behavior: behavior, block: 'start' });
          } catch (e) {
            target.scrollIntoView(true);
          }
        }

        if (opts.flash !== false) {
          var allSecs = container.querySelectorAll('.st-section.is-flashing');
          for (var i = 0; i < allSecs.length; i++) {
            allSecs[i].classList.remove('is-flashing');
          }
          target.classList.add('is-flashing');
          if (flashTimer) clearTimeout(flashTimer);
          flashTimer = setTimeout(function () {
            target.classList.remove('is-flashing');
          }, 1100);
        }
      }

      function refreshRegistryUI(nextSettings) {
        var curPages = getSortedPages(ctx);
        var curSig = getPagesSignature(curPages);
        var mountedNow = curPages.some(function (p) { return p.id === DEMO_EXT_ID; });

        var navCount = container.querySelector('[data-role="nav-ext-count"]');
        if (navCount) navCount.textContent = String(curPages.length);
        var sumPages = container.querySelector('[data-role="sum-pages"]');
        if (sumPages) sumPages.textContent = curPages.length + ' pages';
        var extBadge = container.querySelector('[data-role="ext-count-badge"]');
        if (extBadge) extBadge.textContent = curPages.length + ' Registered';

        if (curSig !== lastPagesSig) {
          lastPagesSig = curSig;
          var tbody = container.querySelector('[data-role="registry-tbody"]');
          if (tbody) tbody.innerHTML = renderPageRegistryRowsHtml(curPages, ctx);

          var banner = container.querySelector('[data-role="demo-ext-banner"]');
          if (banner) banner.innerHTML = renderDemoExtBannerHtml(mountedNow);

          var defSelect = container.querySelector('[data-role="default-page-select"]');
          if (defSelect && document.activeElement !== defSelect) {
            defSelect.innerHTML = renderDefaultPageOptionsHtml(curPages, nextSettings.defaultPage, ctx);
          }
        }
      }

      function syncDomWithState(nextState, nextCtx) {
        var curCtx = nextCtx || ctx;
        var ns = normalizeSettings(nextState && nextState.settings);
        var isLive = ns.connectionMode === 'live';

        // Header & General mode badges
        var hBadge = container.querySelector('[data-role="header-mode-badge"]');
        if (hBadge) {
          hBadge.textContent = isLive ? 'Adapter: Live' : 'Adapter: Mock';
          hBadge.className = 'wb-badge ' + (isLive ? 'wb-badge-emerald' : 'wb-badge-amber');
        }
        var gBadge = container.querySelector('[data-role="general-mode-badge"]');
        if (gBadge) {
          gBadge.textContent = isLive ? 'Adapter: Live' : 'Adapter: Mock';
          gBadge.className = 'wb-badge ' + (isLive ? 'wb-badge-emerald' : 'wb-badge-amber') + ' wb-mono';
        }

        // Left summary box
        var sumTheme = container.querySelector('[data-role="sum-theme"]');
        if (sumTheme) sumTheme.textContent = ns.themeVariant;
        var sumAccDot = container.querySelector('[data-role="sum-accent-dot"]');
        if (sumAccDot) sumAccDot.style.background = ns.accentColor;
        var sumAccHex = container.querySelector('[data-role="sum-accent-hex"]');
        if (sumAccHex) sumAccHex.textContent = ns.accentColor;
        var sumMode = container.querySelector('[data-role="sum-mode"]');
        if (sumMode) sumMode.textContent = isLive ? 'Live' : 'Mock';

        // Theme swatches
        var themeCards = container.querySelectorAll('[data-theme-variant]');
        for (var i = 0; i < themeCards.length; i++) {
          var tActive = themeCards[i].getAttribute('data-theme-variant') === ns.themeVariant;
          themeCards[i].classList.toggle('is-active', tActive);
          themeCards[i].setAttribute('aria-pressed', String(tActive));
        }

        // Accent presets + custom color picker
        var accDots = container.querySelectorAll('[data-accent-preset]');
        for (var j = 0; j < accDots.length; j++) {
          var aActive = accDots[j].getAttribute('data-accent-preset').toUpperCase() === ns.accentColor.toUpperCase();
          accDots[j].classList.toggle('is-active', aActive);
          accDots[j].setAttribute('aria-pressed', String(aActive));
        }
        var colorPicker = container.querySelector('[data-role="accent-color-picker"]');
        if (colorPicker && document.activeElement !== colorPicker) {
          colorPicker.value = ns.accentColor.toLowerCase();
        }
        var colorPreview = container.querySelector('[data-role="custom-color-preview"]');
        if (colorPreview) {
          colorPreview.style.background = ns.accentColor;
        }
        var hexInput = container.querySelector('[data-role="accent-hex-input"]');
        if (hexInput && document.activeElement !== hexInput) {
          hexInput.value = ns.accentColor;
        }

        // Segmented controls
        var segBtns = container.querySelectorAll('[data-seg-key]');
        for (var k = 0; k < segBtns.length; k++) {
          var sKey = segBtns[k].getAttribute('data-seg-key');
          var sVal = segBtns[k].getAttribute('data-seg-val');
          var sAct = String(ns[sKey]) === String(sVal);
          segBtns[k].classList.toggle('is-active', sAct);
          segBtns[k].classList.toggle('active', sAct);
          segBtns[k].setAttribute('aria-pressed', String(sAct));
        }

        // Toggle switches
        var switches = container.querySelectorAll('[data-toggle-key]');
        for (var t = 0; t < switches.length; t++) {
          var tKey = switches[t].getAttribute('data-toggle-key');
          var tOn = Boolean(ns[tKey]);
          switches[t].classList.toggle('is-on', tOn);
          switches[t].setAttribute('aria-checked', String(tOn));
        }

        // Selects
        var selects = container.querySelectorAll('[data-setting-select]');
        for (var s = 0; s < selects.length; s++) {
          var selKey = selects[s].getAttribute('data-setting-select');
          if (document.activeElement !== selects[s] && ns[selKey] != null) {
            selects[s].value = String(ns[selKey]);
          }
        }

        // Text / Number / Textarea inputs
        var inputs = container.querySelectorAll('[data-setting-input]');
        for (var u = 0; u < inputs.length; u++) {
          var inKey = inputs[u].getAttribute('data-setting-input');
          if (document.activeElement !== inputs[u] && ns[inKey] != null) {
            inputs[u].value = String(ns[inKey]);
          }
        }

        // Monospace preview bar
        var monoLabel = container.querySelector('[data-role="mono-preview-label"]');
        if (monoLabel) monoLabel.textContent = ns.monoFont + ' · tabular-nums';
        var monoLine = container.querySelector('[data-role="mono-preview-line"]');
        if (monoLine) monoLine.style.fontFamily = getMonoStack(ns.monoFont);

        // Adapter callout
        var calloutWrap = container.querySelector('[data-role="adapter-callout-wrap"]');
        if (calloutWrap) calloutWrap.innerHTML = renderAdapterCalloutHtml(nextState, ns, ctx);

        // Ignore patterns count
        var ignoreCountEl = container.querySelector('[data-role="ignore-count"]');
        if (ignoreCountEl) {
          var patSource = container.querySelector('[data-setting-input="ignorePatterns"]');
          ignoreCountEl.textContent = countIgnorePatterns(patSource ? patSource.value : ns.ignorePatterns) + ' 条规则';
        }

        // Storage snapshot
        var storageSnap = container.querySelector('[data-role="storage-snapshot"]');
        if (storageSnap) {
          storageSnap.textContent =
            (nextState.servers || []).length + ' 台服务器 · ' +
            (nextState.mcps || []).length + ' 个 MCP · ~' +
            estimateStorageKb(nextState) + ' KB';
        }

        // Page Registry & Default Page options
        refreshRegistryUI(ns);

        // Handle routeParams section/tab if updated externally
        var rpSection = normalizeSectionParam(curCtx.routeParams && (curCtx.routeParams.section || curCtx.routeParams.tab));
        if (rpSection && rpSection !== lastRouteSection) {
          lastRouteSection = rpSection;
          navigateToSection(rpSection, { flash: true });
        }
      }

      function commitInputElement(el) {
        var key = el.getAttribute('data-setting-input');
        if (!key) return;
        var patch = {};
        if (key === 'requestTimeoutMs') {
          var num = parseInt(el.value, 10);
          if (isNaN(num)) num = 10000;
          num = Math.max(1000, Math.min(120000, num));
          el.value = String(num);
          patch[key] = num;
        } else {
          patch[key] = el.value;
        }
        ctx.store.updateSettings(patch);
      }

      function flushPendingInputs() {
        var keys = Object.keys(debounceTimers);
        for (var i = 0; i < keys.length; i++) {
          clearTimeout(debounceTimers[keys[i]]);
          delete debounceTimers[keys[i]];
        }
        var inputs = container.querySelectorAll('[data-setting-input]');
        for (var j = 0; j < inputs.length; j++) {
          commitInputElement(inputs[j]);
        }
      }

      function onContainerClick(ev) {
        var target = ev.target;

        // Category navigation
        var catBtn = target.closest('[data-cat]');
        if (catBtn) {
          navigateToSection(catBtn.getAttribute('data-cat'), { flash: true });
          return;
        }

        // View mode toggle
        var viewBtn = target.closest('[data-view-mode]');
        if (viewBtn) {
          viewMode = viewBtn.getAttribute('data-view-mode') === 'focus' ? 'focus' : 'all';
          applyViewMode();
          if (viewMode === 'all') {
            navigateToSection(activeCategory, { instant: true, flash: false });
          }
          return;
        }

        // Dark theme swatch
        var themeBtn = target.closest('[data-theme-variant]');
        if (themeBtn) {
          var variant = themeBtn.getAttribute('data-theme-variant');
          ctx.store.updateSettings({ themeVariant: variant });
          return;
        }

        // Accent preset dot
        var accentBtn = target.closest('[data-accent-preset]');
        if (accentBtn) {
          var hex = accentBtn.getAttribute('data-accent-preset');
          ctx.store.updateSettings({ accentColor: hex });
          return;
        }

        // Segmented control
        var segBtn = target.closest('[data-seg-key]');
        if (segBtn) {
          var segKey = segBtn.getAttribute('data-seg-key');
          var rawVal = segBtn.getAttribute('data-seg-val');
          var parsedVal = rawVal;
          if (segKey === 'fontSize' || segKey === 'healthPollIntervalSec') {
            parsedVal = Number(rawVal);
          }
          var patch = {};
          patch[segKey] = parsedVal;
          ctx.store.updateSettings(patch);
          if (segKey === 'connectionMode' && ctx.ui && typeof ctx.ui.toast === 'function') {
            ctx.ui.toast(
              parsedVal === 'live'
                ? '已切换为 Live Remote Agent 直连模式'
                : '已切换为 Mock 模拟演示模式',
              parsedVal === 'live' ? 'success' : 'info'
            );
          }
          return;
        }

        // Toggle switch
        var switchBtn = target.closest('[data-toggle-key]');
        if (switchBtn) {
          var tKey = switchBtn.getAttribute('data-toggle-key');
          var curVal = switchBtn.getAttribute('aria-checked') === 'true';
          var tPatch = {};
          tPatch[tKey] = !curVal;
          ctx.store.updateSettings(tPatch);
          return;
        }

        // Navigate to another subpage from Registry table or Demo banner
        var navBtn = target.closest('[data-nav-page]');
        if (navBtn) {
          var destId = navBtn.getAttribute('data-nav-page');
          if (destId) ctx.navigate(destId);
          return;
        }

        // Named actions
        var actionBtn = target.closest('[data-action]');
        if (actionBtn) {
          var act = actionBtn.getAttribute('data-action');

          if (act === 'goto-add-local-agent') {
            ctx.navigate('servers', { createNew: true, preset: 'local-agent', focusAdd: true });
            return;
          }

          if (act === 'reset-ignore') {
            ctx.store.updateSettings({ ignorePatterns: DEFAULT_IGNORE_PATTERNS });
            var ta = container.querySelector('[data-setting-input="ignorePatterns"]');
            if (ta) ta.value = DEFAULT_IGNORE_PATTERNS;
            if (ctx.ui && typeof ctx.ui.toast === 'function') {
              ctx.ui.toast('已恢复默认上传忽略规则', 'info');
            }
            return;
          }

          if (act === 'export-json') {
            triggerJsonDownload(ctx, exportMaskSecrets);
            return;
          }

          if (act === 'import-json') {
            openImportConfigModal(ctx, function () {
              syncDomWithState(ctx.store.getState());
            });
            return;
          }

          if (act === 'load-demo' || act === 'reset-demo') {
            Promise.resolve(
              ctx.ui && typeof ctx.ui.confirm === 'function'
                ? ctx.ui.confirm({
                    title: '载入演示沙箱数据？',
                    message: '将载入 4 台示例服务器与 6 个示例 MCP 实例，并切换为 Mock 模拟模式方便体验。当前自定义节点将被替换（建议先导出备份）。',
                    confirmText: '载入演示数据',
                    cancelText: '取消',
                    danger: false
                  })
                : window.confirm('确定要载入演示沙箱数据吗？')
            ).then(function (ok) {
              if (!ok) return;
              if (typeof ctx.store.loadDemoData === 'function') {
                ctx.store.loadDemoData();
              } else {
                ctx.store.resetDemoData();
              }
              var next = ctx.store.getState();
              exportMaskSecrets = normalizeSettings(next.settings).maskSecretsByDefault;
              var cb = container.querySelector('[data-role="export-mask-secrets"]');
              if (cb) cb.checked = exportMaskSecrets;
              syncDomWithState(next);
              if (ctx.ui && typeof ctx.ui.toast === 'function') {
                ctx.ui.toast('已载入演示数据并切换至 Mock 模式', 'info');
              }
            });
            return;
          }

          if (act === 'clear-all') {
            Promise.resolve(
              ctx.ui && typeof ctx.ui.confirm === 'function'
                ? ctx.ui.confirm({
                    title: '清空全部服务器与 MCP 数据？',
                    message: '此操作将清除所有服务器配置、MCP 实例记录与控制台日志，恢复为干净空白的 Live 生产工作台（保留当前外观主题设置）。',
                    confirmText: '确认清空',
                    cancelText: '取消',
                    danger: true
                  })
                : window.confirm('确定要清空全部服务器与 MCP 数据吗？')
            ).then(function (ok) {
              if (!ok) return;
              if (typeof ctx.store.clearAllData === 'function') {
                ctx.store.clearAllData();
              }
              var next = ctx.store.getState();
              exportMaskSecrets = normalizeSettings(next.settings).maskSecretsByDefault;
              var cb = container.querySelector('[data-role="export-mask-secrets"]');
              if (cb) cb.checked = exportMaskSecrets;
              syncDomWithState(next);
              if (ctx.ui && typeof ctx.ui.toast === 'function') {
                ctx.ui.toast('已清空全部数据，当前为空白 Live 工作台', 'success');
              }
            });
            return;
          }

          if (act === 'toggle-demo-ext') {
            var currentlyMounted = getSortedPages(ctx).some(function (p) { return p.id === DEMO_EXT_ID; });
            if (!currentlyMounted) {
              registerDemoAuditPage();
              if (typeof ctx.store.appendConsoleLog === 'function') {
                ctx.store.appendConsoleLog({
                  level: 'INFO',
                  server: 'workbench',
                  source: 'registry',
                  category: 'logs',
                  message: '热挂载示例扩展子页面：audit-preview（审计活动流 · Extensions 分组）'
                });
              }
              if (ctx.ui && typeof ctx.ui.toast === 'function') {
                ctx.ui.toast('已热挂载扩展页「审计活动流」— 可在左侧 Extensions 或 Ctrl+K 打开', 'success');
              }
            } else {
              if (typeof window.MCPRelay.unregisterPage === 'function') {
                window.MCPRelay.unregisterPage(DEMO_EXT_ID);
                if (typeof ctx.store.appendConsoleLog === 'function') {
                  ctx.store.appendConsoleLog({
                    level: 'INFO',
                    server: 'workbench',
                    source: 'registry',
                    category: 'logs',
                    message: '已卸载示例扩展子页面：audit-preview'
                  });
                }
                if (ctx.ui && typeof ctx.ui.toast === 'function') {
                  ctx.ui.toast('已卸载示例扩展页「审计活动流」', 'info');
                }
              } else if (ctx.ui && typeof ctx.ui.toast === 'function') {
                ctx.ui.toast('当前工作台内核未暴露 unregisterPage 方法', 'warning');
              }
            }
            lastPagesSig = '';
            refreshRegistryUI(normalizeSettings(ctx.store.getState().settings));
            return;
          }

          if (act === 'copy-template') {
            if (ctx.ui && typeof ctx.ui.copyText === 'function') {
              ctx.ui.copyText(EXTENSION_TEMPLATE_CODE, '子页面注册模板已复制');
            }
            return;
          }
        }
      }

      function onContainerChange(ev) {
        var el = ev.target;
        if (!el) return;

        if (el.matches('[data-role="export-mask-secrets"]')) {
          exportMaskSecrets = Boolean(el.checked);
          return;
        }

        if (el.matches('[data-setting-select]')) {
          var selKey = el.getAttribute('data-setting-select');
          var val = el.value;
          if (selKey === 'autoLockMinutes') {
            val = Number(val) || 0;
          }
          var patch = {};
          patch[selKey] = val;
          ctx.store.updateSettings(patch);
          return;
        }

        if (el.matches('[data-setting-input]')) {
          var inKey = el.getAttribute('data-setting-input');
          if (debounceTimers[inKey]) {
            clearTimeout(debounceTimers[inKey]);
            delete debounceTimers[inKey];
          }
          commitInputElement(el);
          return;
        }

        if (el.matches('[data-role="accent-hex-input"]')) {
          var valid = normalizeHex(el.value);
          if (valid) {
            ctx.store.updateSettings({ accentColor: valid });
          } else {
            el.value = normalizeSettings(ctx.store.getState().settings).accentColor;
            if (ctx.ui && typeof ctx.ui.toast === 'function') {
              ctx.ui.toast('请输入有效的 6 位十六进制颜色，例如 #22D3EE', 'warning');
            }
          }
        }
      }

      function onContainerInput(ev) {
        var el = ev.target;
        if (!el) return;

        if (el.matches('[data-role="accent-color-picker"]')) {
          var picked = normalizeHex(el.value);
          if (picked) {
            ctx.store.updateSettings({ accentColor: picked });
          }
          return;
        }

        if (el.matches('[data-role="accent-hex-input"]')) {
          var typed = normalizeHex(el.value);
          if (typed) {
            ctx.store.updateSettings({ accentColor: typed });
          }
          return;
        }

        if (el.matches('[data-setting-input]')) {
          var key = el.getAttribute('data-setting-input');
          if (key === 'ignorePatterns') {
            var countBadge = container.querySelector('[data-role="ignore-count"]');
            if (countBadge) countBadge.textContent = countIgnorePatterns(el.value) + ' 条规则';
          }
          if (debounceTimers[key]) clearTimeout(debounceTimers[key]);
          debounceTimers[key] = setTimeout(function () {
            delete debounceTimers[key];
            commitInputElement(el);
          }, 350);
        }
      }

      container.addEventListener('click', onContainerClick);
      container.addEventListener('change', onContainerChange);
      container.addEventListener('input', onContainerInput);

      // Scroll-spy for sticky left category nav
      if (typeof window.IntersectionObserver === 'function') {
        var scrollRoot = findScrollParent(container);
        observer = new IntersectionObserver(
          function (entries) {
            if (viewMode !== 'all' || Date.now() < scrollLockUntil) return;
            var best = null;
            for (var i = 0; i < entries.length; i++) {
              if (entries[i].isIntersecting) {
                if (!best || entries[i].intersectionRatio > best.intersectionRatio) {
                  best = entries[i];
                }
              }
            }
            if (best && best.target) {
              var sec = best.target.getAttribute('data-section');
              if (sec && sec !== activeCategory) {
                activeCategory = sec;
                var btns = container.querySelectorAll('.st-cat-btn');
                for (var j = 0; j < btns.length; j++) {
                  btns[j].classList.toggle('is-active', btns[j].getAttribute('data-cat') === sec);
                }
              }
            }
          },
          {
            root: scrollRoot,
            rootMargin: '-12% 0px -65% 0px',
            threshold: [0.05, 0.25, 0.6]
          }
        );
        var secEls = container.querySelectorAll('.st-section');
        for (var sIdx = 0; sIdx < secEls.length; sIdx++) {
          observer.observe(secEls[sIdx]);
        }
      }

      var controller = {
        syncDomWithState: syncDomWithState,
        flushPendingInputs: flushPendingInputs,
        getExportMaskSecrets: function () { return exportMaskSecrets; }
      };
      activeController = controller;
      container._settingsController = controller;

      // Handle initial ctx.routeParams (supports both { section: 'extensions' } and { tab: 'extensions' })
      var initialSection = normalizeSectionParam(ctx.routeParams && (ctx.routeParams.section || ctx.routeParams.tab));
      if (initialSection) {
        requestAnimationFrame(function () {
          navigateToSection(initialSection, { flash: true });
        });
      }

      return function cleanup() {
        container.removeEventListener('click', onContainerClick);
        container.removeEventListener('change', onContainerChange);
        container.removeEventListener('input', onContainerInput);
        if (observer) {
          observer.disconnect();
          observer = null;
        }
        if (flashTimer) {
          clearTimeout(flashTimer);
          flashTimer = null;
        }
        var tKeys = Object.keys(debounceTimers);
        for (var i = 0; i < tKeys.length; i++) {
          clearTimeout(debounceTimers[tKeys[i]]);
        }
        if (activeController === controller) {
          activeController = null;
        }
        delete container._settingsController;
      };
    },

    onStateChange: function (state, container, nextCtx) {
      if (container && container._settingsController) {
        container._settingsController.syncDomWithState(state, nextCtx);
      }
    }
  });
})();
