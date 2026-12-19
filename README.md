# MCP Relay Workbench

极简暗黑 / 日间双模工作台风格的 **AI 开发全栈中枢**：集 **MCP 远程部署与统一网关、跨机器 Skill 同步、AI Agent 全局配置中心、统一密钥保险库、工具调试与 Cron 编排、远端节点运维、审计告警与一键装机模板库** 于一体。包含零构建离线可用的纯静态 HTML 工作台前端，以及零外部依赖的 Node.js 远端守护服务 `mcp-relay-agent`。

在线访问（GitHub Pages）：`https://pytorchzero.github.io/mcp-relay-workbench/`

![MCP Deploy & Runtime](./previews/mcp-hub-desktop.png)

## 10 大核心子页面

### 工作台核心 (`WORKSPACE`)
- **MCP 部署与状态 (`pages/mcp-hub.js`)**：本地目录/文件拖拽、`mcp.json` 粘贴解析、`Git / npx / uvx` 拉取、多节点批量分发、`stdio → Streamable HTTP / SSE` 自动桥接、右侧滑出 Tool Inspector 实时调试与客户端接入配置生成。
- **跨机器 Skill 同步 (`pages/skills.js`)**：托管多文件 Skill（`SKILL.md` + `scripts/` + `references/`），支持浏览器 File System Access API 本机目录直读直写、跨服务器 SHA-256 一致性矩阵对比、多目录一键推拉（`~/.claude/skills`、`~/.codex/skills`、`~/.agents/skills`）与 Bash/PowerShell 同步脚本。
- **多服务器独立配置与节点初始化 (`pages/servers.js`)**：Master-Detail 多节点完全独立管理（SSH 凭据、跳板机、统一网关端口、TLS/CORS、Bearer Token 随机生成与掩码）、Systemd / Docker / SSH Bridge 初始化引导与 5 步交互式链路诊断。

### 扩展模块 (`EXTENSIONS`)
- **AI Agent 全局配置中心 (`pages/agent-configs.js`)**：集中管理 `CLAUDE.md` / `AGENTS.md` / `.cursorrules` / `ANTIGRAVITY.md` 规则文件与跨机器推送；创建命名 **场景配置档 Profiles**（如开发档、SRE 运维档）并一键生成 5 大客户端（Claude Code / Cursor / Antigravity / T3 Code / Codex）聚合 `mcp.json`。
- **统一密钥保险库 (`pages/vault.js`)**：集中托管 API Key、数据库 DSN、Webhook 密钥，支持 `${VAULT.KEY}` 占位符引用语法（部署时自动解析注入、配置零明文落盘）、全量依赖关系检查、过期预警与 **一键轮换密钥 + 跨节点热重启**。
- **MCP 工具调试台 & 定时编排 (`pages/playground.js`)**：跨节点统一工具浏览器，依据 JSON `inputSchema` 自动生成可视化调试表单与 cURL 片段，支持历史重放；内置多步骤 **Cron 定时任务编排器**，由远端 Agent 真实后台定时执行。
- **轻量级远端节点运维台 (`pages/node-ops.js`)**：实时采集 CPU / 内存 / 磁盘 / 负载与 MCP 子进程资源表；支持 **严格白名单安全预设运维命令**（`df -h`、`free -m`、`uptime`、`ps`、`docker ps`、`pm2`、`nginx -t`、`ss`）与远端目录/配置在线编辑器。
- **调用审计与异常告警中心 (`pages/observability.js`)**：服务端审计日志环缓冲与活跃度趋势 SVG 图表（工具调用、部署、401 鉴权拦截、定时任务、Skill 同步），支持 CSV/JSON 导出；内置飞书 / 钉钉 / 企业微信 / Telegram / Discord / Bark / 通用 Webhook 告警通道与服务端免 CORS 实发测试（含飞书/钉钉 HMAC-SHA256 加签）。
- **一键装机模板库 (`pages/catalog.js`)**：内置 8 个精选 MCP 模板（含零依赖可即刻实测的 `echo-probe`）、6 个高质量 AI Skill 模板、4 套预置装机套件与自定义私有模板；通过 **一键装机向导** 批量部署 MCP 与推送 Skill 至多台新机器。

### 系统与安全 (`SYSTEM`)
- **工作台设置、云端同步与登录门禁 (`pages/settings.js`, `core/cloud-sync.js`, `core/auth.js`)**：
  - 3 套暗黑主题（Obsidian / Carbon / Plum）+ **Daylight 浅色主题**、自定义强调色、密度与等宽字体实时热切换。
  - **跨设备自动云端同步**：支持 GitHub 私有 Gist（浏览器原生 Web Crypto **AES-256-GCM + PBKDF2-100k** 端到端加密）或自建主控 Agent 同步，变更 1.5s 防抖自动推送、新设备一键解密恢复。
  - **开源安全登录门禁**：仓库零硬编码凭证，支持本机 PBKDF2 口令、远端服务器登录（`POST /api/auth/login`）与 GitHub Gist 解锁，防暴力破解锁定与闲置自动锁屏。

## 目录结构

```text
mcp-workbench/
├── index.html                         # 模块化工作台入口（直接浏览器打开或托管至 GitHub Pages）
├── dist/mcp-workbench.standalone.html # 单文件离线整合版 HTML
├── build-standalone.mjs               # 单文件打包脚本
├── styles/workbench.css               # 暗黑 + Daylight 浅色双模 CSS Token 系统
├── core/
│   ├── icons.js                       # 零依赖离线内联 SVG 矢量图标引擎
│   ├── auth.js                        # 开源安全登录门禁（PBKDF2 / 服务端登录 / Gist 解锁）
│   ├── cloud-sync.js                  # AES-256-GCM GitHub 私有 Gist & 主控节点自动云同步
│   ├── store.js                       # 响应式状态管理（localStorage v2 持久化）
│   ├── adapter.js                     # Live Remote Agent / Mock 双模式通信适配层
│   ├── mock-data.js                   # 空状态与全功能演示沙箱数据构造器
│   └── workbench.js                   # 主壳层、命令面板、底部终端与子页面注册引擎
├── pages/
│   ├── mcp-hub.js                     # MCP 部署与运行态中心
│   ├── skills.js                      # 跨机器 AI Skill 同步中心
│   ├── servers.js                     # 多服务器独立配置与 Agent 初始化
│   ├── agent-configs.js               # AI Agent 全局配置中心（Rules + Profiles）
│   ├── vault.js                       # 统一密钥保险库与一键轮换
│   ├── playground.js                  # MCP 工具调试台与 Cron 定时编排
│   ├── node-ops.js                    # 轻量级远端节点运维台
│   ├── observability.js               # 调用审计与 Webhook 告警中心
│   ├── catalog.js                     # 精选模板库与一键装机向导
│   └── settings.js                    # 外观、云端同步、安全门禁与扩展注册表
├── agent/                             # 真实远端 mcp-relay-agent（Node.js ≥ 18 零依赖）
│   ├── server.mjs                     # 管理 REST/SSE API + 统一 MCP 网关 + Cron/Ops/Audit/Alerts
│   ├── stdio-bridge.mjs               # stdio <-> JSON-RPC 2.0 进程桥接器
│   ├── bootstrap.sh                   # Linux Systemd 一键初始化脚本
│   ├── Dockerfile                     # Docker 容器部署镜像
│   └── README.md                      # Agent 部署与 API 使用说明
├── DESIGN.md                          # 视觉设计规范
├── AGENT_PROTOCOL.md                  # 前端与远端 Agent 基础通信协议
├── ARCHITECTURE_CONTRACT.md           # 前端模块化与子页面插件开发契约
└── EXTENSIONS_CONTRACT.md             # 6 大扩展模块状态与接口契约
```

## 快速开始

### 1. 打开工作台前端
访问 GitHub Pages，或直接双击打开 `index.html` / 单文件版 `dist/mcp-workbench.standalone.html` 即可在浏览器运行，无需构建或本地 Web 服务。

### 2. 启动远端（或本机测试）Agent
```bash
node agent/server.mjs --port 8443 --token mcpr_local_dev_token --root ./agent/data
```
可选附带 `--web-dir ./` 直接由远端服务器托管本工作台网页，并通过 `--admin-user` / `--admin-pass-hash` 开启服务端账号密码登录。

### 3. 新增自定义子页面
1. 在 `pages/` 新建文件并调用 `window.MCPRelay.registerPage({ id, group, title, icon, order, shortcut, mount })`。
2. 在 `index.html` 引入 `<script src="pages/your-page.js"></script>`。
3. 运行 `node build-standalone.mjs` 更新单文件离线分发版。

## 界面预览

| AI Agent 配置中心 | 统一密钥保险库（Daylight 浅色） |
| :---: | :---: |
| ![Agent Configs](./previews/agent-configs-dark.png) | ![Secret Vault Light](./previews/vault-light.png) |

| 调用审计与告警中心 | 一键装机模板库 |
| :---: | :---: |
| ![Observability](./previews/observability-dark.png) | ![Catalog](./previews/catalog-dark.png) |
