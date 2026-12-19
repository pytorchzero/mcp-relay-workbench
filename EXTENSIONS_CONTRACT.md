# MCP Relay Extensions & 6 New Modules Contract (`EXTENSIONS_CONTRACT.md`)

All 6 new subpages register via `window.MCPRelay.registerPage(...)` under `group: 'extensions'`, using classic zero-build IIFE scripts (NO ES `import`/`export`), Stitch v2 minimalist dark + Daylight light CSS variables (`var(--bg-card)`, `var(--bg-inset)`, `var(--accent)`, `max-width: 1260px`, borderless 4-metric strip, `24px–28px` card padding, `38px–40px` inputs, ZERO hardcoded dark colors).

---

## 1. Subpage Registry Allocation

| Worker | File | `id` | `title` | `icon` | `order` | `shortcut` |
| --- | --- | --- | --- | --- | --- | --- |
| Worker 1 | `pages/agent-configs.js` | `agent-configs` | `Agent 配置` | `auto_fix_high` | `30` | `5` |
| Worker 2 | `pages/vault.js` | `vault` | `密钥保险库` | `shield_lock` | `35` | `6` |
| Worker 3 | `pages/playground.js` | `playground` | `调试与编排` | `science` | `40` | `7` |
| Worker 4 | `pages/node-ops.js` | `node-ops` | `节点运维台` | `monitoring` | `45` | `8` |
| Worker 5 | `pages/observability.js` | `observability` | `审计与告警` | `vital_signs` | `50` | `9` |
| Worker 6 | `pages/catalog.js` | `catalog` | `模板与装机` | `storefront` | `55` | `0` |

---

## 2. Extended Store State Slices & Methods (`window.MCPRelay.store`)

All persisted inside `mcp_relay_workbench_state_v2` (100% backward-compatible) AND auto-synced by `core/cloud-sync.js`:

### 2.1 `agentRules[]` & `agentProfiles[]`
- `AgentRule`: `{ id, name, targetFile ('CLAUDE.md'|'AGENTS.md'|'.cursorrules'|'ANTIGRAVITY.md'|custom), targetPaths: string[], scope: 'global'|'project', description, content, tags: string[], updatedAt, syncMap: { [serverId]: { syncedAt, targetPaths } } }`
- `AgentProfile`: `{ id, name, description, isDefault: boolean, mcpIds: string[], ruleIds: string[], skillSlugs: string[], clients: ['claude'|'cursor'|'antigravity'|'t3-code'|'codex'], updatedAt }`
- Store methods: `addAgentRule`, `updateAgentRule`, `deleteAgentRule`, `addAgentProfile`, `updateAgentProfile`, `deleteAgentProfile`

### 2.2 `vaultSecrets[]`
- `VaultSecret`: `{ id, key (UPPER_SNAKE_CASE e.g. 'GITHUB_TOKEN'), label, category ('api-key'|'database'|'ssh'|'webhook'|'other'), value, note, expiresAt: ISO|null, rotatedAt: ISO, createdAt: ISO }`
- Reference syntax inside MCP env values: `${VAULT.GITHUB_TOKEN}`
- Store methods: `addVaultSecret`, `updateVaultSecret`, `deleteVaultSecret`, `resolveVaultReferences(envObj)`

### 2.3 `cronJobs[]` & `playgroundHistory[]`
- `CronJob`: `{ id, name, description, enabled: boolean, serverId, scheduleType: 'interval'|'cron', intervalMinutes: number, cronExpr: string, steps: [{ mcpId, mcpSlug, toolName, arguments: object }], lastRunAt: ISO|null, lastStatus: 'idle'|'ok'|'error', lastLatencyMs: number|null, lastOutput: string, runCount: number }`
- `PlaygroundHistoryItem`: `{ id, ts: ISO, serverId, serverName, mcpId, mcpName, toolName, arguments: object, ok: boolean, latencyMs: number, result: any, error: string|null }`
- Store methods: `addCronJob`, `updateCronJob`, `deleteCronJob`, `appendPlaygroundHistory(item)`, `clearPlaygroundHistory()`

### 2.4 `auditEvents[]` & `alertWebhooks[]`
- `AuditEvent`: `{ id, ts: ISO, serverId, serverName, type: 'tool_call'|'deploy'|'auth_fail'|'lifecycle'|'skill_sync'|'cron', actor, target, status: 'ok'|'warn'|'error', latencyMs: number, detail: string }`
- `AlertWebhook`: `{ id, name, channel: 'feishu'|'dingtalk'|'wecom'|'telegram'|'discord'|'bark'|'generic', url, secret: string, enabled: boolean, events: ['node_offline'|'mcp_crash'|'auth_fail'|'deploy_done'|'cron_fail'], lastSentAt: ISO|null, lastStatus: string|null }`
- Store methods: `appendAuditEvent(ev)`, `setAuditEvents(list)`, `addAlertWebhook`, `updateAlertWebhook`, `deleteAlertWebhook`

### 2.5 `catalogCustom[]`
- `CatalogTemplate`: `{ id, kind: 'mcp'|'skill', slug, name, version, category, description, tags: string[], transport?, command?, args?, envKeys?: string[], files?: [{ path, content, encoding }], repoUrl?, author? }`
- Store methods: `addCatalogItem`, `deleteCatalogItem`

---

## 3. Extended Adapter API (`window.MCPRelay.adapter`) & Remote Agent Endpoints (`agent/server.mjs`)

Every method works seamlessly in BOTH `live` mode (real `fetch` to `agent/server.mjs` with Bearer / Session Token) and `mock` mode!

| Adapter Method | Live Agent Endpoint | Purpose |
| --- | --- | --- |
| `pushAgentConfigToServer(server, { files: [{ path, content }], targetDirs })` | `POST /api/agent-configs/push` | Write `CLAUDE.md` / `AGENTS.md` / `.cursorrules` / `mcp.json` safely to remote machine (`~` expansion + path traversal protection) |
| `updateMcpEnvAndRestart(server, mcpId, envPatch)` | `POST /api/mcps/:id/env` | Merge/replace env vars on a deployed MCP instance & restart it cleanly (powers Secret Vault 1-click Key Rotation) |
| `listCronJobs(server)` | `GET /api/cron` | List scheduled MCP jobs registered on remote agent |
| `saveCronJob(server, job)` | `POST /api/cron` | Upsert a scheduled MCP job on remote agent (real timer execution) |
| `deleteCronJob(server, jobId)` | `DELETE /api/cron/:id` | Delete a scheduled job on remote agent |
| `runCronJobNow(server, jobId)` | `POST /api/cron/:id/run` | Trigger immediate execution of a scheduled job & return step outputs |
| `fetchNodeMetrics(server)` | `GET /api/ops/metrics` | Live CPU%, memory, loadavg, uptime, disk free/total, per-MCP process RSS/CPU |
| `listRemoteOpsFiles(server, dir)` | `GET /api/ops/files?dir=...` | List files safely inside deployRoot (or `~` configs) |
| `readRemoteOpsFile(server, filePath)` | `GET /api/ops/file?path=...` | Read text file safely (up to 512KB) |
| `writeRemoteOpsFile(server, filePath, content)` | `PUT /api/ops/file` | Save edited text file safely (atomic write) |
| `execNodePresetCmd(server, presetId)` | `POST /api/ops/exec` | Execute strict allowlisted preset ops command (`df-h`, `free-m`, `uptime`, `ps-node`, `docker-ps`, `pm2-list`, `nginx-test`, `ss-ports`) — NO arbitrary shell injection! |
| `fetchAuditEvents(server, limit)` | `GET /api/audit?limit=200` | Fetch real server audit log ring buffer (tool calls, auth failures, deploys, cron runs) |
| `sendAlertWebhookTest(server, webhook, samplePayload)` | `POST /api/alerts/test` | Dispatch real server-side webhook HTTP POST (Feishu / DingTalk / WeCom / Telegram / Discord / Bark / Generic) avoiding browser CORS restrictions |
