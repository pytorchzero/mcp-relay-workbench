# MCP Relay Remote Agent (`mcp-relay-agent` v1.2.0)

零外部 npm 依赖的远程 MCP 托管守护进程与统一协议网关（支持 Node.js 18 / 20 / 22+，跨 Linux / macOS / Windows）。  
Zero-dependency remote MCP daemon & unified `stdio -> Streamable HTTP / SSE` gateway for Node.js 18 / 20 / 22+.

---

## 1. 本地快速启动 / Local Quick-Start

无需 `npm install`，直接运行：

```bash
cd agent
node server.mjs --port 8443 --token mcpr_dev_local --root ./data
```

### 支持的参数与环境变量 / CLI Flags & Environment Variables

| CLI Flag | Env Variable | Default | 说明 / Description |
| --- | --- | --- | --- |
| `--host` | `MCP_RELAY_HOST` | `0.0.0.0` | 监听地址 / Bind address |
| `--port` | `MCP_RELAY_PORT` | `8443` | 统一管理与 MCP 网关端口 / Management & MCP gateway port |
| `--token` | `MCP_RELAY_TOKEN` | 自动生成 | Bearer 鉴权令牌；未设置时生成并持久化到 `<root>/agent-config.json` |
| `--root` | `MCP_RELAY_ROOT` | `./data` | 实例工作目录与注册表根目录 / Instance & registry storage root |
| `--cors` | `MCP_RELAY_CORS_ORIGIN` | `*` | 浏览器直连 CORS 允许源（支持逗号分隔白名单）/ CORS allowlist or `*` |
| `--node-id` | `MCP_RELAY_NODE_ID` | `os.hostname()` | `/api/health` 返回的节点名称 / Node hostname reported in health |

快速验证健康检查 / Verify health:

```bash
curl -s -H "Authorization: Bearer mcpr_dev_local" http://127.0.0.1:8443/api/health
```

---

## 2. 在 HTML Workbench 中启用 Live Agent 模式 / Connect HTML Workbench

1. 直接用浏览器打开上级目录的 `index.html`（零构建，支持 `file://` 直接访问）。
2. 进入 **设置 (`Settings`)** 页面，将 **连接模式 (`Connection Mode`)** 从 `Mock` 切换为 **`Live Agent`**。
3. 进入 **服务器管理 (`Servers`)** 页面，新增或编辑目标节点：
   - **协议 (`Protocol`)**: `http`（本地/内网）或 `https`（反代 TLS）
   - **主机 (`Host`)**: `127.0.0.1` 或你的远端服务器 IP/域名
   - **网关端口 (`Gateway Port`)**: `8443`
   - **Bearer Token**: 启动时指定的 `mcpr_dev_local`（或启动日志打印的自动生成令牌）
4. 点击 **测试连接 (`Test Connection`)** 执行 5 阶段真实诊断（`POST /api/diagnostics`）。
5. 切换到 **MCP 部署与状态 (`MCP Hub`)**，即可直接上传本地脚本/压缩包部署、在线查看 SSE 实时日志流，并在交互面板执行真实 `tools/call`。

---

## 3. Linux `systemd` 一键引导部署 / Linux Systemd Bootstrap

将 `agent/` 目录上传至目标 Linux 服务器后执行：

```bash
chmod +x bootstrap.sh
sudo ./bootstrap.sh \
  --port 8443 \
  --root /opt/mcp-relay \
  --cors "*" \
  --node-id prod-hk-01 \
  --systemd
```

常用运维命令 / Operations commands:

```bash
# 查看运行状态 / Service status
sudo systemctl status mcp-relay-agent

# 实时查看日志 / Stream journal logs
sudo journalctl -u mcp-relay-agent -f

# 重启守护进程（自动恢复托管的 MCP 实例）/ Restart daemon
sudo systemctl restart mcp-relay-agent
```

> 若服务器无 `systemd`（例如轻量容器或非 root 环境），去掉 `--systemd` 即可以后台进程方式启动并记录 PID 至 `<root>/agent.pid`。

---

## 4. Docker 部署 / Docker Deployment

```bash
# 构建镜像 / Build image
docker build -t mcp-relay-agent:1.2.0 ./agent

# 启动容器（挂载持久化卷 /opt/mcp-relay）/ Run container
docker run -d \
  --name mcp-relay-agent \
  --restart unless-stopped \
  -p 8443:8443 \
  -e MCP_RELAY_TOKEN="mcpr_live_replace_with_strong_secret" \
  -e MCP_RELAY_CORS_ORIGIN="*" \
  -v mcp_relay_data:/opt/mcp-relay \
  mcp-relay-agent:1.2.0

# 检查健康状态 / Check container health
docker inspect --format '{{.State.Health.Status}}' mcp-relay-agent
```

---

## 5. 接入 MCP 客户端 / Connect Claude, Cursor & Antigravity

所有已部署的 `stdio` 或原生 HTTP/SSE MCP 实例均自动统一暴露在网关端口下：

- **Streamable HTTP 端点**: `http(s)://<host>:8443/mcp/<slug>`
- **SSE 兼容端点**: `http(s)://<host>:8443/mcp/<slug>/sse`
- **鉴权头**: `Authorization: Bearer <token>`（或 `X-MCP-Relay-Token: <token>`）

### Cursor / Antigravity / Streamable HTTP 配置示例

```json
{
  "mcpServers": {
    "filesystem-remote": {
      "url": "http://127.0.0.1:8443/mcp/filesystem",
      "headers": {
        "Authorization": "Bearer mcpr_dev_local"
      }
    }
  }
}
```

### SSE 兼容客户端配置示例 / Legacy SSE Client Config

```json
{
  "mcpServers": {
    "filesystem-remote-sse": {
      "url": "http://127.0.0.1:8443/mcp/filesystem/sse",
      "headers": {
        "Authorization": "Bearer mcpr_dev_local"
      }
    }
  }
}
```

### Claude Desktop（通过 `mcp-remote` 桥接远程 HTTP 端点）

```json
{
  "mcpServers": {
    "filesystem-remote": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "http://127.0.0.1:8443/mcp/filesystem",
        "--header",
        "Authorization: Bearer mcpr_dev_local"
      ]
    }
  }
}
```

---

## 6. 核心安全特性 / Security Highlights

- 所有 `/api/*` 与 `/mcp/*` 接口强制 Bearer Token 鉴权（`crypto.timingSafeEqual` + SHA-256 常量时间比对）；`OPTIONS` 预检请求返回 `204` 与完整 CORS 头。
- 文件上传与压缩包解压内置严格路径穿越防护（拒绝 `..`、绝对路径、盘符前缀与空字节），Slug 严格校验为 `^[a-z0-9][a-z0-9-_]{0,62}$`。
- 环境变量值仅存于本地受限权限 `registry.json`，API 列表仅返回 `envKeys` 不回显密钥值。
- 收到 `SIGINT` / `SIGTERM` 时优雅关闭 HTTP 网关、所有 SSE 流及全部受托管 MCP 子进程。
