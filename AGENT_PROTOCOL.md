# MCP Relay Remote Agent Protocol (`AGENT_PROTOCOL.md`)

Version: `1.0.0`

This document defines the exact HTTP/JSON/SSE protocol between the **MCP Relay Workbench HTML** (frontend `Live Agent Adapter`) and the remote **`mcp-relay-agent`** daemon running on each configured Linux/Docker host.

---

## 1. Base URL, CORS & Authentication

- **Base URL**: `http(s)://<server.host>:<server.gatewayPort>` (e.g. `https://10.0.1.20:8443` or `http://127.0.0.1:8443`)
- **Authentication**:
  - Every management endpoint `/api/*` and exposed MCP gateway endpoint `/mcp/*` requires a valid server token via either:
    - `Authorization: Bearer <server.token>` (primary)
    - `X-MCP-Relay-Token: <server.token>` (fallback)
  - Exception: `OPTIONS` preflight requests always return `204 No Content` with CORS headers.
- **CORS Headers (required for direct browser HTML access)**:
  - `Access-Control-Allow-Origin`: configured allowlist or `*` (configurable via `MCP_RELAY_CORS_ORIGIN`)
  - `Access-Control-Allow-Methods`: `GET, POST, PUT, DELETE, OPTIONS`
  - `Access-Control-Allow-Headers`: `Authorization, Content-Type, X-MCP-Relay-Token, Mcp-Session-Id, Accept`
  - `Access-Control-Expose-Headers`: `Mcp-Session-Id, X-Request-Id`

---

## 2. Management REST API (`/api/*`)

### 2.1 `GET /api/health`
Returns node health, agent metadata, and detected local runtimes.
```json
{
  "ok": true,
  "agentVersion": "1.2.0",
  "hostname": "prod-hk-01",
  "platform": "linux",
  "arch": "x64",
  "uptimeSec": 84210,
  "deployRoot": "/opt/mcp-relay",
  "runtimes": {
    "node": "v22.11.0",
    "npm": "10.9.0",
    "python3": "3.12.3",
    "uv": "0.5.14",
    "docker": "27.3.1"
  },
  "diskFreeGb": 64.2,
  "memoryUsagePct": 38,
  "activeInstances": 4,
  "totalInstances": 5,
  "timestamp": "2026-12-18T14:22:00.000Z"
}
```

### 2.2 `POST /api/diagnostics`
Runs 5-stage server self-check for the Workbench "测试连接" diagnostic panel.
```json
{
  "ok": true,
  "rttMs": 18,
  "agentVersion": "1.2.0",
  "checks": [
    { "id": "tcp", "label": "TCP 网关可达性", "status": "pass", "latencyMs": 6, "detail": "Gateway listening on :8443" },
    { "id": "auth", "label": "Bearer Token 鉴权", "status": "pass", "latencyMs": 2, "detail": "Token SHA256 verified" },
    { "id": "runtime", "label": "远端运行时探测", "status": "pass", "latencyMs": 32, "detail": "node v22.11.0 · python 3.12 · uv ready" },
    { "id": "storage", "label": "部署目录与磁盘空间", "status": "pass", "latencyMs": 4, "detail": "/opt/mcp-relay writable (64.2 GB free)" },
    { "id": "daemon", "label": "MCP Relay Agent & Bridge", "status": "pass", "latencyMs": 3, "detail": "mcp-relay-agent v1.2.0 · stdio-bridge ready" }
  ]
}
```

### 2.3 `GET /api/mcps`
Lists all managed MCP instances on this server.
```json
{
  "ok": true,
  "instances": [
    {
      "id": "filesystem-mcp",
      "slug": "filesystem",
      "name": "filesystem-mcp",
      "version": "1.4.2",
      "status": "running",
      "sourceType": "files",
      "transport": "stdio",
      "bridgeMode": "auto-http",
      "exposedProtocol": "stdio->HTTP",
      "endpointUrl": "http://127.0.0.1:8443/mcp/filesystem",
      "sseEndpointUrl": "http://127.0.0.1:8443/mcp/filesystem/sse",
      "command": "node",
      "args": ["index.js"],
      "envKeys": ["ALLOWED_ROOT"],
      "pid": 18422,
      "processManager": "agent-supervisor",
      "deployDir": "/opt/mcp-relay/instances/filesystem",
      "tools": [{ "name": "read_file", "description": "Read a file", "inputSchema": {} }],
      "resources": [],
      "prompts": [],
      "toolsCount": 6,
      "resourcesCount": 2,
      "promptsCount": 1,
      "cpuPct": 4.2,
      "memoryMb": 48,
      "uptimeSec": 19420,
      "requests24h": 1420,
      "p95LatencyMs": 34,
      "deployedAt": "2026-12-18T10:00:00.000Z",
      "lastError": null
    }
  ]
}
```

### 2.4 `POST /api/mcps/deploy`
Uploads and deploys a local MCP package onto the remote server.

**Request Body (`application/json`, max 50MB)**:
```json
{
  "name": "filesystem-mcp",
  "slug": "filesystem",
  "version": "1.4.0",
  "description": "Local filesystem MCP server",
  "sourceType": "files",
  "files": [
    { "path": "package.json", "content": "{...}", "encoding": "utf8" },
    { "path": "index.js", "content": "...", "encoding": "utf8" }
  ],
  "archiveName": "filesystem-mcp.zip",
  "archiveBase64": "",
  "transport": "stdio",
  "bridgeMode": "auto-http",
  "upstreamPort": 0,
  "command": "node",
  "args": ["index.js"],
  "env": { "NODE_ENV": "production" },
  "installCmd": "",
  "autoRestart": true
}
```
- `sourceType`: `"files"` | `"archive"` | `"mcp-json"` | `"package"`
- `transport`: `"stdio"` | `"streamable-http"` | `"sse"`
- `bridgeMode`: `"auto-http"` (expose stdio over Streamable HTTP + SSE) | `"auto-sse"` | `"passthrough"` (reverse proxy native HTTP/SSE MCP)

**Response (`200 OK`)**:
```json
{
  "ok": true,
  "instance": { "...McpInstance..." },
  "steps": [
    { "id": "validate", "label": "打包与安全校验", "status": "done", "durationMs": 12 },
    { "id": "extract", "label": "写入与解压工作目录", "status": "done", "durationMs": 45 },
    { "id": "install", "label": "安装依赖环境", "status": "done", "durationMs": 820 },
    { "id": "start", "label": "启动托管与协议桥接", "status": "done", "durationMs": 130 },
    { "id": "handshake", "label": "MCP Initialize 握手与工具发现", "status": "done", "durationMs": 64 }
  ]
}
```

### 2.5 Lifecycle Control
- `POST /api/mcps/:id/start` -> `{ ok: true, instance }`
- `POST /api/mcps/:id/stop` -> `{ ok: true, instance }`
- `POST /api/mcps/:id/restart` -> `{ ok: true, instance }`
- `DELETE /api/mcps/:id` -> `{ ok: true, deletedId }`

### 2.6 Inspection & Tool Invocation
- `POST /api/mcps/:id/inspect` -> queries live `tools/list`, `resources/list`, `prompts/list`, updates cached counts, returns `{ ok: true, tools, resources, prompts, serverInfo }`.
- `POST /api/mcps/:id/call` -> body `{ "toolName": "read_file", "arguments": { ... } }` -> executes JSON-RPC `tools/call` on the live MCP instance, returns `{ ok: true, latencyMs, result }`.

### 2.7 Logs
- `GET /api/mcps/:id/logs?tail=200` -> `{ ok: true, logs: [{ ts, level, source, message }] }`
- `GET /api/mcps/:id/logs/stream` -> SSE `text/event-stream`, emitting `data: {"ts":"...","level":"INFO","source":"stdout","message":"..."}\n\n`.

---

## 3. Unified Exposed MCP Gateway (`/mcp/:slug`)

All deployed MCPs are exposed behind the single gateway port with Bearer Token authentication:

### 3.1 Streamable HTTP MCP Endpoint: `POST /mcp/:slug`
- Accepts standard MCP JSON-RPC 2.0 payloads (`initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`, `prompts/list`, `prompts/get`).
- For `transport === "stdio"`: forwards JSON-RPC message over stdin/stdout to the managed child process via `StdioMcpBridge` and returns JSON-RPC response (`application/json`).
- For `transport === "streamable-http"` or `"sse"`: reverse proxies to `http://127.0.0.1:<upstreamPort>`.

### 3.2 SSE Compatibility Endpoint: `GET /mcp/:slug/sse` & `POST /mcp/:slug/messages?sessionId=<id>`
- Opens an SSE stream emitting `event: endpoint\ndata: /mcp/:slug/messages?sessionId=<id>\n\n`.
- Subsequent JSON-RPC POSTs to `/mcp/:slug/messages?sessionId=<id>` route through the same bridge and emit `event: message` on the SSE stream.
