# MCP Relay Workbench

暗黑工作台风格的 **本地 MCP 上传、远程服务器托管与统一协议网关** 全栈工具。包含零构建离线可用的 HTML 工作台前端，以及零外部依赖的 Node.js 远端守护服务 `mcp-relay-agent`。

![MCP Deploy & Runtime](./previews/mcp-hub-desktop.png)

## 核心特性

- **MCP 上传与工作状态中心 (`pages/mcp-hub.js`)**
  - 支持本地目录/文件拖拽、`mcp.json` 粘贴解析、`Git / npx / uvx` 拉取与一键加载示例 `echo-tools-mcp`。
  - 支持多节点批量分发、Pre-flight 预检、5 步可视化部署流水线与 `stdio → Streamable HTTP / SSE` 自动协议桥接。
  - 运行态卡片/表格双视图，内置右侧滑出 **MCP 详情与 Tools 在线调试抽屉**（支持 `tools/call` 实测、一键生成 Antigravity / Claude / Cursor / T3 Code 接入配置、实时日志流）。
- **多服务器独立配置与节点初始化 (`pages/servers.js`)**
  - Master-Detail 多节点完全独立管理（SSH 凭据、跳板机、统一网关端口、TLS/CORS、Bearer Token 随机生成与掩码、远端部署路径与环境变量）。
  - 内置 **远程节点初始化（Bootstrap Agent）** 引导（自动生成 Systemd / Docker / SSH Bridge 命令）与 5 步交互式「测试连接」链路诊断。
- **工作台设置与可扩展子页面框架 (`pages/settings.js`)**
  - 暗黑主题变体（Obsidian / Carbon / Plum）、自定义强调色、界面密度与等宽字体实时热切换。
  - 支持 **Live Remote Agent** 与 **Mock 模拟演示** 切换、配置 JSON 脱敏导出/导入、清空全部数据与载入演示数据。
  - 提供 `window.MCPRelay.registerPage(pageDef)` 插件式子页面注册架构，新增子页面自动接入侧边栏导航、Hash 路由与 `Ctrl+K` 命令面板。
- **真实远端守护服务与统一 MCP 网关 (`agent/`)**
  - 纯 Node.js（≥ 18）标准库零外部依赖实现，单端口暴露所有已部署 MCP（`POST /mcp/:slug` Streamable HTTP 与 `GET /mcp/:slug/sse`），统一 Bearer Token 鉴权与 CORS。
  - 内置 `StdioMcpProcess` 进程托管、崩溃自动重启与实时 SSE 日志推送；附带 `bootstrap.sh`（systemd）与 `Dockerfile`。

## 目录结构

```text
mcp-workbench/
├── index.html                         # 模块化工作台入口（直接浏览器打开即可）
├── dist/mcp-workbench.standalone.html # 单文件整合版 HTML
├── build-standalone.mjs               # 单文件打包脚本
├── styles/workbench.css               # 暗黑主题与通用组件 CSS Token
├── core/
│   ├── icons.js                       # 零依赖离线内联 SVG 矢量图标引擎
│   ├── store.js                       # 响应式状态管理（localStorage 持久化）
│   ├── adapter.js                     # Live Remote Agent / Mock 双模式通信适配层
│   ├── mock-data.js                   # 空状态与演示沙箱数据构造器
│   └── workbench.js                   # 主壳层、命令面板、底部终端与子页面注册引擎
├── pages/
│   ├── mcp-hub.js                     # 子页：MCP 上传口与运行态矩阵
│   ├── servers.js                     # 子页：多服务器配置与 Agent 初始化
│   └── settings.js                    # 子页：外观、通用、备份与子页面注册表
├── agent/                             # 真实远端 mcp-relay-agent（Node.js 零依赖）
│   ├── server.mjs                     # 管理 REST/SSE API + 统一 MCP 网关
│   ├── stdio-bridge.mjs               # stdio <-> JSON-RPC 2.0 进程桥接器
│   ├── bootstrap.sh                   # Linux Systemd 一键初始化脚本
│   ├── Dockerfile                     # Docker 容器部署镜像
│   └── README.md                      # Agent 部署与 API 使用说明
├── DESIGN.md                          # 暗黑工作台视觉设计规范
├── AGENT_PROTOCOL.md                  # 前端与远端 Agent 通信协议规范
└── ARCHITECTURE_CONTRACT.md           # 前端模块化与子页面插件开发契约
```

## 快速开始

### 1. 打开工作台前端
直接双击打开 `index.html`（或单文件版 `dist/mcp-workbench.standalone.html`）即可在浏览器运行，无需构建或本地 Web 服务。

### 2. 启动远端（或本机测试）Agent
```bash
node agent/server.mjs --port 8443 --token mcpr_local_dev_token --root ./agent/data
```
在工作台进入 **服务器配置 → + 新增服务器**（可选「本地测试节点」预设或填写你的远程 VPS 地址与 Token）→ **测试连接** 通过后，即可回到 **MCP 部署与状态** 真实上传并托管本地 MCP。

### 3. 新增自定义子页面
1. 在 `pages/` 新建文件（例如 `pages/my-panel.js`）并调用 `window.MCPRelay.registerPage({ id, group, title, icon, order, shortcut, mount })`。
2. 在 `index.html` 引入 `<script src="pages/my-panel.js"></script>`。
3. 如需更新单文件分发版，运行 `node build-standalone.mjs`。

## 界面预览

| 服务器配置与节点初始化 | 设置与子页面扩展 |
| :---: | :---: |
| ![Servers](./previews/servers-desktop.png) | ![Settings](./previews/settings-desktop.png) |
