# MCP Relay Frontend Architecture Contract (`ARCHITECTURE_CONTRACT.md`)

This contract guarantees zero-conflict parallel development across all frontend modules:
- Worker 1: `index.html`, `styles/workbench.css`, `core/store.js`, `core/mock-data.js`, `core/adapter.js`, `core/workbench.js`
- Worker 2: `pages/mcp-hub.js`
- Worker 3: `pages/servers.js`
- Worker 4: `pages/settings.js`

---

## 1. Zero-Build Classic Script Loading (Works via `file://` directly)

All JS files use classic IIFE scripts (NO `import`/`export` ESM statements so double-clicking `index.html` over `file://` works with zero CORS errors and zero build tools).

Script load order in `index.html`:
1. `core/mock-data.js` -> defines `window.MCPRelayMockData`
2. `core/store.js` -> initializes `window.MCPRelay.store`
3. `core/adapter.js` -> initializes `window.MCPRelay.adapter`
4. `core/workbench.js` -> initializes `window.MCPRelay` shell, `registerPage`, `ui`, router, command palette, console drawer
5. `pages/mcp-hub.js` -> calls `window.MCPRelay.registerPage({ id: 'mcp-hub', ... })`
6. `pages/servers.js` -> calls `window.MCPRelay.registerPage({ id: 'servers', ... })`
7. `pages/settings.js` -> calls `window.MCPRelay.registerPage({ id: 'settings', ... })`
8. Inline bootstrap call on `DOMContentLoaded`: `window.MCPRelay.boot()`

---

## 2. Global Namespace `window.MCPRelay`

### 2.1 `window.MCPRelay.registerPage(pageDef)`
```js
window.MCPRelay.registerPage({
  id: 'mcp-hub',                 // string, unique
  group: 'workspace',            // 'workspace' | 'extensions' | 'system'
  title: 'MCP 部署与状态',        // sidebar + breadcrumb label
  enTitle: 'MCP Deploy & Runtime',
  description: '上传本地 MCP 并实时监控远程运行态',
  icon: 'deployed_code',         // Material Symbols Outlined glyph name
  order: 10,                     // sort order within group
  shortcut: '1',                 // Alt+1 / Command palette quick key
  badge: (state) => ({ text: '6', tone: 'cyan' }), // optional fn returning null | string | { text, tone }
  headerActions: (ctx) => [      // optional array of topbar action descriptors
    { id: 'quick-upload', label: '快速上传 MCP', icon: 'upload', variant: 'primary', onClick: () => {} }
  ],
  mount(container, ctx) {
    // Renders into container; returns optional cleanup() function
    return () => {};
  },
  onStateChange(state, container, ctx) {
    // Optional incremental update or re-render hook when store mutates
  }
});
```

### 2.2 Context Object `ctx` passed to `mount(container, ctx)` & `headerActions(ctx)`
```js
ctx = {
  store: window.MCPRelay.store,
  adapter: window.MCPRelay.adapter,
  ui: window.MCPRelay.ui,
  pages: () => window.MCPRelay.getPages(),
  navigate: (pageId, params) => void, // switches subpage & stores params in ctx.routeParams
  routeParams: {},                    // e.g. { serverId: 'srv-prod-hk', focusUpload: true }
};
```

### 2.3 Shared UI Helpers (`window.MCPRelay.ui`)
- `escapeHtml(str)` -> safe HTML escaping
- `toast(message, type = 'info', durationMs = 3200)` -> `'info' | 'success' | 'warning' | 'error'`
- `confirm({ title, message, confirmText = '确认', cancelText = '取消', danger = false })` -> `Promise<boolean>`
- `copyText(text, label = '已复制')` -> `Promise<boolean>`
- `openDrawer({ title, subtitle, badge, width = 520, render(bodyEl, close) })`
- `closeDrawer()`
- `openModal({ title, subtitle, width = 560, render(bodyEl, close) })`
- `closeModal()`
- `openConsole(tab = 'logs')` -> expands bottom console drawer to `'logs' | 'transfers' | 'diagnostics'`
- `formatRelativeTime(isoString)` -> e.g. `'2 分钟前'`
- `formatDuration(seconds)` -> e.g. `'3d 14h'`
- `generateToken(prefix = 'mcpr_live_')` -> cryptographically strong random token string
- `renderSparkline(values, color = 'var(--accent)')` -> inline SVG sparkline HTML string

---

## 3. Store State Schema (`window.MCPRelay.store`)

Persisted in `localStorage` under key `mcp_relay_workbench_state_v1`.

### 3.1 `ServerNode`
```js
{
  id: 'srv-prod-hk-01',
  name: 'prod-hk-01',
  env: 'PROD',                    // 'PROD' | 'STAGING' | 'DEV' | 'CUSTOM'
  region: 'ap-east-1 (香港)',
  description: '生产主网关节点，承载核心代码与检索 MCP',
  isDefault: true,
  // SSH Config
  host: '103.214.88.12',
  sshPort: 22,
  sshUser: 'root',
  authType: 'key',                // 'key' | 'password' | 'agent'
  sshPrivateKey: '-----BEGIN OPENSSH PRIVATE KEY-----\n...masked...\n-----END OPENSSH PRIVATE KEY-----',
  sshPassword: '',
  sshPassphrase: '',
  bastionEnabled: false,
  bastionHost: '',
  bastionPort: 22,
  bastionUser: 'jump',
  connectTimeoutMs: 8000,
  // Gateway & Agent Config
  gatewayProtocol: 'https',       // 'https' | 'http'
  gatewayPort: 8443,
  token: 'mcpr_live_hk01_9f4a2e8c7b1d6034a5e2f910',
  corsEnabled: true,
  customHeaders: 'X-Relay-Cluster: prod-apac',
  // Remote Deployment Environment
  deployRoot: '/opt/mcp-relay',
  processManager: 'systemd',      // 'systemd' | 'pm2' | 'docker' | 'agent-supervisor'
  nodePath: '/usr/local/bin/node',
  pythonPath: '/usr/bin/python3',
  uvPath: '/root/.local/bin/uv',
  globalEnv: 'NODE_ENV=production\nLOG_LEVEL=info',
  // Bootstrap & Lifecycle State
  agentState: 'ready',            // 'ready' | 'bare' | 'offline' | 'degraded'
  agentVersion: '1.2.0',
  bootstrapMethod: 'systemd',     // 'systemd' | 'docker' | 'ssh-bridge'
  latencyMs: 24,
  runtimes: { node: 'v22.11.0', python3: '3.12.3', uv: '0.5.14', docker: '27.3.1', bridge: 'ready' },
  diskFreeGb: 64.2,
  lastCheckedAt: '2026-12-18T14:20:00.000Z',
  lastDiagnostics: [
    { id: 'tcp', label: 'TCP 网关可达性', status: 'pass', latencyMs: 12, detail: '103.214.88.12:8443 open' },
    { id: 'ssh', label: 'SSH 协议握手与指纹', status: 'pass', latencyMs: 24, detail: 'SHA256:k9xP2...vQ4' },
    { id: 'auth', label: 'Bearer Token 鉴权', status: 'pass', latencyMs: 4, detail: 'Gateway token verified' },
    { id: 'runtime', label: '远端运行时探测', status: 'pass', latencyMs: 38, detail: 'Node v22.11 · Python 3.12 · uv 0.5' },
    { id: 'daemon', label: 'MCP Relay Agent 就绪', status: 'pass', latencyMs: 5, detail: 'agent v1.2.0 · stdio-bridge active' }
  ]
}
```

### 3.2 `McpInstance`
```js
{
  id: 'mcp-filesystem-hk01',
  slug: 'filesystem',
  name: 'filesystem-mcp',
  version: '1.4.2',
  description: '安全沙箱文件系统读写与目录搜索服务',
  serverId: 'srv-prod-hk-01',
  status: 'running',              // 'running' | 'stopped' | 'degraded' | 'deploying'
  sourceType: 'files',            // 'files' | 'archive' | 'mcp-json' | 'package'
  sourceLabel: 'filesystem-mcp-v1.4.zip',
  transport: 'stdio',             // 'stdio' | 'streamable-http' | 'sse'
  bridgeMode: 'auto-http',        // 'auto-http' | 'auto-sse' | 'passthrough'
  exposedProtocol: 'stdio->HTTP', // 'stdio->HTTP' | 'stdio->SSE' | 'Streamable HTTP' | 'SSE'
  endpointUrl: 'https://103.214.88.12:8443/mcp/filesystem',
  command: 'node',
  args: ['dist/index.js', '/data/workspace'],
  env: { ALLOWED_ROOT: '/data/workspace', LOG_LEVEL: 'info' },
  processManager: 'systemd',
  autoRestart: true,
  pid: 18422,
  toolsCount: 8,
  resourcesCount: 3,
  promptsCount: 2,
  tools: [
    { name: 'read_file', description: '读取指定路径文件内容', inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } }
  ],
  resources: [{ uri: 'file:///data/workspace', name: 'Workspace Root' }],
  prompts: [{ name: 'summarize_dir', description: '总结目录结构' }],
  cpuPct: 4.2,
  memoryMb: 48,
  uptimeSec: 184200,
  requests24h: 3420,
  p95LatencyMs: 28,
  sparkline: [22, 25, 29, 24, 31, 27, 26, 30, 28, 25, 29, 28],
  deployedAt: '2026-12-16T08:15:00.000Z',
  logs: [
    { ts: '14:21:04', level: 'INFO', source: 'bridge', message: 'Streamable HTTP bridge listening at /mcp/filesystem' }
  ]
}
```

### 3.3 `Settings`
```js
{
  // Appearance
  themeVariant: 'obsidian',       // 'obsidian' | 'carbon' | 'plum'
  accentColor: '#22D3EE',         // '#22D3EE' | '#3B82F6' | '#D92672' | '#10B981' | '#F59E0B'
  density: 'comfortable',         // 'compact' | 'comfortable' | 'spacious'
  monoFont: 'JetBrains Mono',     // 'JetBrains Mono' | 'Fira Code' | 'Cascadia Code' | 'monospace'
  fontSize: 13.5,                 // 13 | 13.5 | 14.5
  sidebarCollapsed: false,
  showSparklines: true,
  reducedMotion: false,
  // General & Transport
  connectionMode: 'mock',         // 'mock' | 'live'
  sshBridgeUrl: 'http://127.0.0.1:17320',
  defaultPage: 'mcp-hub',
  language: 'zh-CN',              // 'zh-CN' | 'en-US'
  localMcpDir: '~/mcp-servers',
  healthPollIntervalSec: 30,      // 0 | 15 | 30 | 60
  requestTimeoutMs: 10000,
  notifyOnDeploy: true,
  notifyOnOffline: true,
  // Deploy Defaults
  defaultTransport: 'stdio',
  defaultBridgeMode: 'auto-http',
  defaultProcessManager: 'systemd',
  autoCompressUpload: true,
  autoRollbackOnFail: true,
  ignorePatterns: '.git, node_modules, .venv, __pycache__, .DS_Store',
  // Security
  maskSecretsByDefault: true,
  autoLockMinutes: 0
}
```

### 3.4 Store Methods (`window.MCPRelay.store`)
- `getState()` -> full state object
- `subscribe(listener)` -> returns `unsubscribe()`
- `setActiveServer(serverId)`
- `addServer(serverPartial)` -> returns created server
- `updateServer(serverId, patch)` -> returns updated server
- `cloneServer(serverId)` -> returns cloned server
- `deleteServer(serverId)`
- `addMcp(mcpPartial)` -> returns created MCP instance
- `updateMcp(mcpId, patch)` -> returns updated MCP
- `deleteMcp(mcpId)`
- `appendMcpLog(mcpId, entry)`
- `appendConsoleLog({ level, server, source, message, category })` (`category`: `'logs' | 'transfers' | 'diagnostics'`)
- `clearConsoleLogs(category)`
- `upsertTransfer(transferObj)` (`{ id, name, serverName, progress, speed, status, startedAt }`)
- `updateSettings(patch)` -> updates settings + immediately applies CSS variables/attributes to `<html>`
- `exportConfig({ maskSecrets })` -> JSON string
- `importConfig(jsonString)` -> validates & merges/replaces state
- `resetDemoData()` -> restores rich default mock data

---

## 4. Shared Adapter API (`window.MCPRelay.adapter`)

Automatically switches behavior based on `store.getState().settings.connectionMode` (`'mock'` vs `'live'`):
- `getServerGatewayBaseUrl(server)` -> e.g. `https://103.214.88.12:8443`
- `getMcpExposedUrl(server, slug)` -> e.g. `https://103.214.88.12:8443/mcp/filesystem`
- `testServerConnection(server, onStep)` -> Promise<{ ok, rttMs, checks, agentState, runtimes }>
- `bootstrapServer(server, method, onStep)` -> Promise<{ ok, agentVersion, runtimes }>
- `syncServerMcps(server)` -> Promise<{ ok, instances }>
- `deployMcp(server, payload, onStep)` -> Promise<{ ok, instance, steps }>
- `controlMcp(server, mcpId, action)` -> Promise<{ ok, instance? }>
- `fetchMcpLogs(server, mcpId)` -> Promise<LogEntry[]>
- `inspectMcp(server, mcpId)` -> Promise<{ ok, tools, resources, prompts }>
- `callMcpTool(server, mcpId, toolName, argsObj)` -> Promise<{ ok, latencyMs, result }>
- `generateBootstrapScript(server, method)` -> string (real runnable bash / docker / curl command customized with `server.gatewayPort`, `server.token`, `server.deployRoot`, `server.corsEnabled`)
- `generateClientConfig(server, mcp, clientType)` -> JSON string for `'antigravity' | 'claude' | 'cursor' | 't3-code'`

---

## 5. Shared CSS Custom Properties & Utility Classes (`styles/workbench.css`)

All subpages MUST use these CSS variables (never hardcode conflicting light colors) so runtime theme/accent/density changes apply instantly:
- Backgrounds: `var(--bg-chrome)`, `var(--bg-canvas)`, `var(--bg-card)`, `var(--bg-elevated)`, `var(--bg-inset)`
- Borders: `var(--border-subtle)`, `var(--border-default)`, `var(--border-accent)`
- Text: `var(--text-primary)`, `var(--text-secondary)`, `var(--text-muted)`
- Accents: `var(--accent)`, `var(--accent-hover)`, `var(--accent-soft)`, `var(--accent-fg)`
- Semantics: `var(--emerald)`, `var(--emerald-soft)`, `var(--amber)`, `var(--amber-soft)`, `var(--rose)`, `var(--rose-soft)`, `var(--violet)`, `var(--violet-soft)`
- Fonts: `var(--font-display)`, `var(--font-body)`, `var(--font-mono)`
- Spacing/Radius: `var(--radius-sm)`, `var(--radius-md)`, `var(--radius-lg)`, `var(--card-pad)`, `var(--gap)`

Reusable classes provided by `styles/workbench.css`:
- Layout: `.wb-card`, `.wb-card-header`, `.wb-card-title`, `.wb-card-body`, `.wb-grid-2`, `.wb-grid-3`, `.wb-grid-4`, `.wb-row`, `.wb-stack`, `.wb-split`
- Controls: `.wb-btn`, `.wb-btn-primary`, `.wb-btn-ghost`, `.wb-btn-danger`, `.wb-btn-sm`, `.wb-btn-icon`, `.wb-input`, `.wb-select`, `.wb-textarea`, `.wb-switch`, `.wb-segmented`, `.wb-segmented-item`, `.wb-tabs`, `.wb-tab`
- Data/Badges: `.wb-badge`, `.wb-badge-emerald`, `.wb-badge-amber`, `.wb-badge-rose`, `.wb-badge-violet`, `.wb-badge-cyan`, `.wb-badge-neutral`, `.wb-dot`, `.wb-dot-pulse`, `.wb-mono`, `.wb-code-block`, `.wb-table`, `.wb-progress`, `.wb-progress-bar`, `.wb-empty`
