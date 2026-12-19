#!/usr/bin/env node
/**
 * MCP Relay — Zero-Dependency Local SSH Bridge (v1.0.0)
 *
 * Runs locally on your workstation (127.0.0.1:17320) so the browser-based
 * MCP Relay Workbench (local HTML or HTTPS GitHub Pages) can:
 *   1. Test real TCP + SSH connectivity using Password, Private Key, or ~/.ssh/config + ssh-agent
 *   2. Probe remote Node.js / Python / uv / Docker runtimes & disk space before Agent is installed
 *   3. Push local agent/{server.mjs,stdio-bridge.mjs,package.json} via SCP and bootstrap systemd/nohup in 1 click
 *
 * Security:
 *   - Binds strictly to 127.0.0.1 (loopback only) by default.
 *   - Temporary private keys / askpass helper scripts are created with owner-only permissions
 *     and deleted immediately in finally blocks; passwords/keys are never printed to logs.
 */

import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { URL, fileURLToPath } from 'node:url';

const BRIDGE_VERSION = '1.0.0';
const AGENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const IS_WIN = process.platform === 'win32';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { out.help = true; continue; }
    if (!a.startsWith('--')) continue;
    const eq = a.indexOf('=');
    if (eq !== -1) out[a.slice(2, eq)] = a.slice(eq + 1);
    else if (argv[i + 1] && !argv[i + 1].startsWith('--')) { out[a.slice(2)] = argv[++i]; }
    else out[a.slice(2)] = 'true';
  }
  return out;
}

const cli = parseArgs(process.argv.slice(2));
if (cli.help) {
  console.log(`MCP Relay Local SSH Bridge v${BRIDGE_VERSION}

Usage:
  node agent/ssh-bridge.mjs [--port 17320] [--host 127.0.0.1]

Options:
  --host <addr>   Bind host (default: 127.0.0.1, loopback recommended)
  --port <port>   Listen port (env: MCP_RELAY_SSH_BRIDGE_PORT, default: 17320)
`);
  process.exit(0);
}

const HOST = cli.host || process.env.MCP_RELAY_SSH_BRIDGE_HOST || '127.0.0.1';
const PORT = Number(cli.port || process.env.MCP_RELAY_SSH_BRIDGE_PORT || 17320);

function buildCorsHeaders(req) {
  const origin = req.headers.origin || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-MCP-Relay-Token',
    'Access-Control-Allow-Private-Network': 'true',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
    'Content-Type': 'application/json; charset=utf-8',
  };
}

function sendJson(res, status, data, headers) {
  const body = JSON.stringify(data);
  res.writeHead(status, { ...headers, 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (c) => {
      total += c.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch { reject(new Error('Invalid JSON payload')); }
    });
    req.on('error', reject);
  });
}

function shellQuote(val) {
  return `'${String(val == null ? '' : val).replace(/'/g, "'\\''")}'`;
}

function validateHostAndUser(body) {
  const host = String(body.host || '').trim();
  const sshUser = String(body.sshUser || 'root').trim();
  const sshPort = Number(body.sshPort) || 22;
  if (!host || /\s/.test(host) || host.startsWith('-')) {
    throw new Error('无效的服务器 Host / IP 地址');
  }
  if (!sshUser || /[\s'"`;$&|<>]/.test(sshUser) || sshUser.startsWith('-')) {
    throw new Error('无效的 SSH 用户名');
  }
  if (!Number.isFinite(sshPort) || sshPort < 1 || sshPort > 65535) {
    throw new Error('SSH 端口必须在 1–65535 之间');
  }
  return { host, sshUser, sshPort };
}

function checkTcpPort(host, port, timeoutMs = 5000) {
  return new Promise((resolve) => {
    const start = Date.now();
    const sock = net.createConnection({ host, port });
    let done = false;
    const finish = (ok, errMsg) => {
      if (done) return;
      done = true;
      sock.destroy();
      resolve({ ok, latencyMs: Math.max(1, Date.now() - start), error: errMsg || null });
    };
    sock.setTimeout(timeoutMs);
    sock.on('connect', () => finish(true));
    sock.on('timeout', () => finish(false, `TCP 连接超时 (${timeoutMs}ms): ${host}:${port}`));
    sock.on('error', (err) => finish(false, `${err.code || 'ERR'}: ${err.message}`));
  });
}

function execFilePromise(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const start = Date.now();
    execFile(cmd, args, { windowsHide: true, maxBuffer: 2 * 1024 * 1024, ...opts }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        exitCode: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
        stdout: String(stdout || ''),
        stderr: String(stderr || ''),
        error: err ? err.message : null,
        durationMs: Math.max(1, Date.now() - start),
      });
    });
  });
}

async function lockDownWindowsFile(filePath) {
  if (!IS_WIN) return;
  const user = process.env.USERNAME || '';
  if (!user) return;
  // OpenSSH on Windows refuses private keys readable by other users
  await execFilePromise('icacls', [filePath, '/inheritance:r', '/grant:r', `${user}:(R)`], { timeout: 5000 });
}

/**
 * Prepares temporary key / SSH_ASKPASS files and builds safe ssh/scp args + env.
 * Caller MUST invoke ctx.cleanup() in finally!
 */
async function prepareSshAuthContext(body, forScp = false) {
  const { host, sshUser, sshPort } = validateHostAndUser(body);
  const authType = ['key', 'password', 'agent'].includes(body.authType) ? body.authType : 'agent';
  const timeoutSec = Math.max(3, Math.min(30, Math.round((Number(body.connectTimeoutMs) || 8000) / 1000)));
  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'mcpr-ssh-'));

  const env = { ...process.env };
  const args = [
    '-o', 'StrictHostKeyChecking=accept-new',
    '-o', `ConnectTimeout=${timeoutSec}`,
    '-o', 'NumberOfPasswordPrompts=1',
  ];

  // Port flag differs between ssh (-p) and scp (-P)
  args.push(forScp ? '-P' : '-p', String(sshPort));

  // Optional Bastion / Jump Host
  if (body.bastionEnabled && String(body.bastionHost || '').trim()) {
    const bHost = String(body.bastionHost).trim();
    const bUser = String(body.bastionUser || 'root').trim();
    const bPort = Number(body.bastionPort) || 22;
    if (!/\s/.test(bHost) && !bHost.startsWith('-')) {
      args.push('-J', `${bUser}@${bHost}:${bPort}`);
    }
  }

  async function writeAskPass(secretText) {
    const secretFile = path.join(tempDir, 'secret.txt');
    await fsp.writeFile(secretFile, String(secretText), { mode: 0o600 });
    let askPassScript;
    if (IS_WIN) {
      askPassScript = path.join(tempDir, 'askpass.cmd');
      // Output exact secret without trailing extra spaces
      await fsp.writeFile(
        askPassScript,
        `@echo off\r\n"${process.execPath}" -e "process.stdout.write(require('fs').readFileSync(process.argv[1],'utf8'))" "${secretFile}"\r\n`,
        'utf8'
      );
    } else {
      askPassScript = path.join(tempDir, 'askpass.sh');
      await fsp.writeFile(askPassScript, `#!/bin/sh\ncat ${shellQuote(secretFile)}\n`, { mode: 0o700 });
    }
    env.SSH_ASKPASS = askPassScript;
    env.SSH_ASKPASS_REQUIRE = 'force';
    env.DISPLAY = env.DISPLAY || 'mcp-relay:0';
  }

  if (authType === 'key') {
    const rawKey = String(body.sshPrivateKey || '').trim();
    if (!rawKey) {
      await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
      throw new Error('已选择 SSH 私钥认证，但未填写私钥内容（如需使用本机默认密钥，请切换为「本机 SSH Agent / ~/.ssh/config」）');
    }
    const keyFile = path.join(tempDir, 'id_key');
    await fsp.writeFile(keyFile, rawKey.replace(/\r\n/g, '\n') + '\n', { mode: 0o600 });
    await lockDownWindowsFile(keyFile);
    args.push('-i', keyFile, '-o', 'IdentitiesOnly=yes');
    if (String(body.sshPassphrase || '')) {
      await writeAskPass(body.sshPassphrase);
    } else {
      args.push('-o', 'BatchMode=yes');
    }
  } else if (authType === 'password') {
    const pwd = String(body.sshPassword || '');
    if (!pwd) {
      await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
      throw new Error('已选择 SSH 密码认证，但未填写密码');
    }
    args.push('-o', 'PubkeyAuthentication=no', '-o', 'PreferredAuthentications=password,keyboard-interactive');
    await writeAskPass(pwd);
  } else {
    // 'agent': reuse local ~/.ssh/config & ssh-agent / default keys without hanging for password prompt
    args.push('-o', 'BatchMode=yes');
  }

  return {
    host,
    sshUser,
    sshPort,
    authType,
    target: `${sshUser}@${host}`,
    args,
    env,
    cleanup: () => fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {}),
  };
}

async function runSshCommand(body, remoteCmd, timeoutMs = 20_000) {
  const ctx = await prepareSshAuthContext(body, false);
  try {
    return await execFilePromise('ssh', [...ctx.args, ctx.target, remoteCmd], {
      env: ctx.env,
      timeout: timeoutMs,
    });
  } finally {
    await ctx.cleanup();
  }
}

async function runScpUpload(body, localFiles, remoteDir, timeoutMs = 30_000) {
  const ctx = await prepareSshAuthContext(body, true);
  try {
    return await execFilePromise('scp', [...ctx.args, ...localFiles, `${ctx.target}:${remoteDir}`], {
      env: ctx.env,
      timeout: timeoutMs,
    });
  } finally {
    await ctx.cleanup();
  }
}

function parseKvOutput(stdout) {
  const map = {};
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx <= 0) continue;
    const k = line.slice(0, idx).trim();
    const v = line.slice(idx + 1).trim();
    map[k] = v;
  }
  return map;
}

function summarizeSshError(stderr, authType) {
  const s = String(stderr || '').trim();
  if (/Permission denied/i.test(s)) {
    if (authType === 'agent') {
      return 'SSH 认证被拒绝 (Permission denied)：本机默认密钥未授权，请切换为「SSH 密码」或填写对应「SSH 私钥」';
    }
    if (authType === 'password') {
      return 'SSH 密码认证被拒绝 (Permission denied)：请核对用户名与密码是否正确，或检查服务器 sshd 是否开启 PasswordAuthentication';
    }
    return 'SSH 私钥认证被拒绝 (Permission denied)：请确认私钥与服务器 ~/.ssh/authorized_keys 匹配，或填写私钥口令 (Passphrase)';
  }
  if (/Connection refused/i.test(s)) return 'SSH 端口连接被拒绝 (Connection refused)，请核对 SSH 端口';
  if (/timed out|Connection timed out/i.test(s)) return 'SSH 握手超时，请检查主机 IP 与防火墙/安全组策略';
  if (/Could not resolve hostname/i.test(s)) return '无法解析主机名，请核对 Host 地址';
  return s.split(/\r?\n/).filter(Boolean).slice(-2).join(' | ') || 'SSH 连接失败';
}

/* ============================================================================
 * API Handlers
 * ========================================================================== */

async function handleSshTest(req, res, headers) {
  const body = await readJsonBody(req);
  const { host, sshUser, sshPort } = validateHostAndUser(body);
  const gatewayPort = Number(body.gatewayPort) || 8443;
  const deployRoot = String(body.deployRoot || '/opt/mcp-relay').trim() || '/opt/mcp-relay';
  const token = String(body.token || '').trim();
  const timeoutMs = Math.max(3000, Math.min(20000, Number(body.connectTimeoutMs) || 8000));
  const checks = [];

  // Stage 1: TCP connectivity to SSH port
  const tcpRes = await checkTcpPort(host, sshPort, timeoutMs);
  checks.push({
    id: 'tcp',
    label: `TCP SSH 端口可达性 (:${sshPort})`,
    status: tcpRes.ok ? 'pass' : 'fail',
    latencyMs: tcpRes.latencyMs,
    detail: tcpRes.ok ? `${host}:${sshPort} TCP open (${tcpRes.latencyMs}ms)` : tcpRes.error,
  });

  if (!tcpRes.ok) {
    checks.push(
      { id: 'ssh', label: 'SSH 鉴权与登录验证', status: 'fail', latencyMs: 0, detail: '跳过：SSH 端口不可达' },
      { id: 'runtime', label: '远端运行时探测', status: 'fail', latencyMs: 0, detail: '跳过：SSH 未连通' },
      { id: 'daemon', label: 'MCP Relay Agent 就绪', status: 'fail', latencyMs: 0, detail: '跳过：主机不可达' }
    );
    return sendJson(res, 200, {
      ok: false,
      sshOk: false,
      agentState: 'offline',
      rttMs: null,
      checks,
      runtimes: {},
      error: tcpRes.error,
    }, headers);
  }

  // Stage 2: Real SSH login + remote runtime & agent probe in one fast round-trip
  const probeScript = [
    'echo "__MCPR_BEGIN__"',
    'echo "WHOAMI=$(whoami 2>/dev/null || echo unknown)"',
    'echo "OS=$(uname -sr 2>/dev/null || echo linux)"',
    'echo "HOSTNAME=$(hostname 2>/dev/null || echo host)"',
    'echo "NODE=$(node -v 2>/dev/null || echo none)"',
    'echo "PYTHON=$(python3 --version 2>/dev/null | awk \'{print $2}\' || echo none)"',
    'echo "UV=$(uv --version 2>/dev/null | awk \'{print $2}\' || echo none)"',
    'echo "DOCKER=$(docker --version 2>/dev/null | sed -E \'s/Docker version ([^,]+).*/\\1/\' || echo none)"',
    `echo "DISK_GB=$(df -BG ${shellQuote(deployRoot)} 2>/dev/null | awk 'NR==2{gsub(/G/,"",$4); print $4}' || df -BG / 2>/dev/null | awk 'NR==2{gsub(/G/,"",$4); print $4}' || echo 0)"`,
    `echo "AGENT_HEALTH=$(curl -fsS --max-time 2 -H ${shellQuote('Authorization: Bearer ' + token)} http://127.0.0.1:${gatewayPort}/api/health 2>/dev/null || echo NOT_RUNNING)"`,
    'echo "__MCPR_END__"',
  ].join('; ');

  let sshRes;
  try {
    sshRes = await runSshCommand(body, probeScript, timeoutMs + 8000);
  } catch (err) {
    checks.push({
      id: 'ssh',
      label: 'SSH 鉴权与登录验证',
      status: 'fail',
      latencyMs: 0,
      detail: err.message,
    });
    return sendJson(res, 200, {
      ok: false,
      sshOk: false,
      agentState: 'offline',
      rttMs: tcpRes.latencyMs,
      checks,
      runtimes: {},
      error: err.message,
    }, headers);
  }

  if (!sshRes.ok || !sshRes.stdout.includes('__MCPR_BEGIN__')) {
    const errText = summarizeSshError(sshRes.stderr || sshRes.error, body.authType || 'agent');
    checks.push(
      { id: 'ssh', label: 'SSH 鉴权与登录验证', status: 'fail', latencyMs: sshRes.durationMs, detail: errText },
      { id: 'runtime', label: '远端运行时探测', status: 'fail', latencyMs: 0, detail: '跳过：SSH 认证未通过' },
      { id: 'daemon', label: 'MCP Relay Agent 就绪', status: 'fail', latencyMs: 0, detail: '跳过：SSH 认证未通过' }
    );
    return sendJson(res, 200, {
      ok: false,
      sshOk: false,
      agentState: 'offline',
      rttMs: tcpRes.latencyMs,
      checks,
      runtimes: {},
      error: errText,
    }, headers);
  }

  const kv = parseKvOutput(sshRes.stdout);
  const authLabel = body.authType === 'password' ? '密码认证' : (body.authType === 'key' ? '私钥认证' : '本机密钥/Agent');
  checks.push({
    id: 'ssh',
    label: 'SSH 鉴权与登录验证',
    status: 'pass',
    latencyMs: sshRes.durationMs,
    detail: `${kv.WHOAMI || sshUser}@${host}:${sshPort} (${authLabel}) · ${kv.OS || 'Linux'}`,
  });

  // Stage 3: Runtimes
  const norm = (v) => (v && v !== 'none' ? v : null);
  const runtimes = {
    node: norm(kv.NODE),
    python3: norm(kv.PYTHON),
    uv: norm(kv.UV),
    docker: norm(kv.DOCKER),
    bridge: 'not_installed',
  };
  const nodeMajor = runtimes.node ? parseInt(runtimes.node.replace(/^v/i, ''), 10) : 0;
  const diskFreeGb = Number(kv.DISK_GB) || null;
  const rtParts = [
    runtimes.node ? `Node ${runtimes.node}` : 'Node 未安装',
    runtimes.python3 ? `Python ${runtimes.python3}` : null,
    runtimes.uv ? `uv ${runtimes.uv}` : null,
    runtimes.docker ? `Docker ${runtimes.docker}` : null,
  ].filter(Boolean);

  checks.push({
    id: 'runtime',
    label: '远端运行时探测',
    status: nodeMajor >= 18 ? 'pass' : 'warn',
    latencyMs: 1,
    detail: nodeMajor >= 18
      ? rtParts.join(' · ') + (diskFreeGb ? ` · 磁盘可用 ${diskFreeGb} GB` : '')
      : `${rtParts.join(' · ')}（运行 mcp-relay-agent 需要 Node.js >= 18）`,
  });

  // Stage 4: Check Agent health remotely (via 127.0.0.1:gatewayPort) AND public gateway port reachability
  let agentHealth = null;
  if (kv.AGENT_HEALTH && kv.AGENT_HEALTH !== 'NOT_RUNNING') {
    try { agentHealth = JSON.parse(kv.AGENT_HEALTH); } catch {}
  }

  let agentState = 'bare';
  let agentVersion = '';
  if (agentHealth && agentHealth.ok) {
    agentState = 'ready';
    agentVersion = agentHealth.agentVersion || '1.3.0';
    runtimes.bridge = 'ready';
    const gwTcp = await checkTcpPort(host, gatewayPort, 3000);
    checks.push({
      id: 'auth',
      label: `Agent 网关与安全组 (:${gatewayPort})`,
      status: gwTcp.ok ? 'pass' : 'warn',
      latencyMs: gwTcp.latencyMs,
      detail: gwTcp.ok
        ? `公网 ${host}:${gatewayPort} 可达 · Bearer Token 校验通过`
        : `远端本机 127.0.0.1:${gatewayPort} 已运行，但公网 :${gatewayPort} 不通（请放行云服务器安全组端口）`,
    });
    checks.push({
      id: 'daemon',
      label: 'MCP Relay Agent 就绪',
      status: 'pass',
      latencyMs: 2,
      detail: `agent v${agentVersion} 运行中 · ${agentHealth.activeInstances || 0} 个活跃 MCP`,
    });
  } else {
    checks.push({
      id: 'daemon',
      label: 'MCP Relay Agent 就绪',
      status: 'warn',
      latencyMs: 0,
      detail: `SSH 已连通！远端 :${gatewayPort} 尚未运行 Agent — 可直接点「一键 SSH 部署 Agent」自动安装`,
    });
  }

  return sendJson(res, 200, {
    ok: agentState === 'ready',
    sshOk: true,
    agentState,
    agentVersion,
    rttMs: tcpRes.latencyMs,
    checks,
    runtimes,
    diskFreeGb,
    remoteUser: kv.WHOAMI || sshUser,
    remoteOs: kv.OS || 'Linux',
  }, headers);
}

async function handleSshBootstrap(req, res, headers) {
  const body = await readJsonBody(req);
  const { host, sshUser, sshPort } = validateHostAndUser(body);
  const nodeName = String(body.name || host).trim();
  const gatewayPort = Number(body.gatewayPort) || 8443;
  const deployRoot = String(body.deployRoot || '/opt/mcp-relay').trim() || '/opt/mcp-relay';
  const token = String(body.token || '').trim() || `mcpr_live_${crypto.randomBytes(16).toString('hex')}`;
  const corsOrigin = body.corsOrigin || (body.corsEnabled !== false ? '*' : 'null');
  const steps = [];

  // 1. Prepare remote dirs & AUTO-INSTALL Node.js 22 LTS if remote bare server doesn't have Node >= 18!
  const prepCmd = [
    'export PATH=$PATH:/usr/local/bin:$HOME/.local/node22/bin',
    `mkdir -p ${shellQuote(deployRoot + '/agent')} ${shellQuote(deployRoot + '/instances')}`,
    'NODE_BIN="$(command -v node || echo "")"',
    'NODE_MAJOR=0',
    'if [ -n "$NODE_BIN" ]; then NODE_MAJOR="$($NODE_BIN -v | sed -E \'s/^v([0-9]+).*/\\1/\')"; fi',
    'if [ -z "$NODE_BIN" ] || [ "$NODE_MAJOR" -lt 18 ] 2>/dev/null; then',
    '  ARCH="$(uname -m)"',
    '  case "$ARCH" in x86_64|amd64) NARCH="x64" ;; aarch64|arm64) NARCH="arm64" ;; *) echo "UNSUPPORTED_ARCH=$ARCH"; exit 3 ;; esac',
    '  NVER="v22.14.0"',
    '  TARBALL="node-${NVER}-linux-${NARCH}.tar.xz"',
    '  TMP_TAR="/tmp/${TARBALL}"',
    '  curl -fsSL --connect-timeout 8 "https://npmmirror.com/mirrors/node/${NVER}/${TARBALL}" -o "$TMP_TAR" || curl -fsSL --connect-timeout 10 "https://nodejs.org/dist/${NVER}/${TARBALL}" -o "$TMP_TAR"',
    '  if [ "$(id -u)" = "0" ]; then',
    '    tar -xJf "$TMP_TAR" -C /usr/local --strip-components=1',
    '    NODE_BIN="/usr/local/bin/node"',
    '  else',
    '    mkdir -p "$HOME/.local/node22"',
    '    tar -xJf "$TMP_TAR" -C "$HOME/.local/node22" --strip-components=1',
    '    NODE_BIN="$HOME/.local/node22/bin/node"',
    '  fi',
    '  rm -f "$TMP_TAR"',
    '  echo "AUTO_INSTALLED_NODE=true"',
    'fi',
    'echo "NODE_BIN=$NODE_BIN"',
    'echo "NODE_VER=$($NODE_BIN -v)"',
  ].join('\n');

  const prep = await runSshCommand(body, prepCmd, 120_000);
  if (!prep.ok) {
    const detail = summarizeSshError(prep.stderr || prep.stdout || prep.error, body.authType || 'agent');
    return sendJson(res, 400, { ok: false, error: detail, steps }, headers);
  }
  const prepKv = parseKvOutput(prep.stdout);
  steps.push({
    id: 'ssh',
    label: prepKv.AUTO_INSTALLED_NODE === 'true' ? 'SSH 连接并自动安装 Node.js 22 LTS' : 'SSH 连接与目录准备',
    status: 'done',
    detail: `${sshUser}@${host}:${sshPort} · Node ${prepKv.NODE_VER || ''}`,
  });

  // 2. SCP local agent files directly from workstation (zero GitHub network dependency!)
  const filesToCopy = ['server.mjs', 'stdio-bridge.mjs', 'package.json']
    .map((f) => path.join(AGENT_DIR, f))
    .filter((p) => fs.existsSync(p));
  if (filesToCopy.length < 2) {
    return sendJson(res, 500, { ok: false, error: `本机 ${AGENT_DIR} 缺少 server.mjs 或 stdio-bridge.mjs`, steps }, headers);
  }

  const scpRes = await runScpUpload(body, filesToCopy, `${deployRoot}/agent/`, 30_000);
  if (!scpRes.ok) {
    const detail = 'SCP 上传 Agent 源码失败：' + summarizeSshError(scpRes.stderr || scpRes.error, body.authType || 'agent');
    return sendJson(res, 500, { ok: false, error: detail, steps }, headers);
  }
  steps.push({ id: 'upload', label: 'SCP 推送本地 Agent 源码', status: 'done', detail: `已直传 ${filesToCopy.length} 个文件至 ${deployRoot}/agent/` });

  // 3. Configure env & start via systemd (if root & systemctl present) or nohup fallback
  const nodeBin = prepKv.NODE_BIN || '/usr/bin/node';
  const envContent = [
    `MCP_RELAY_NODE_ID=${nodeName}`,
    `MCP_RELAY_PORT=${gatewayPort}`,
    `MCP_RELAY_TOKEN=${token}`,
    `MCP_RELAY_ROOT=${deployRoot}`,
    `MCP_RELAY_CORS_ORIGIN=${corsOrigin}`,
  ].join('\n') + '\n';
  const envB64 = Buffer.from(envContent, 'utf8').toString('base64');

  const startScript = [
    `echo ${shellQuote(envB64)} | base64 -d > ${shellQuote(deployRoot + '/agent.env')}`,
    `chmod 600 ${shellQuote(deployRoot + '/agent.env')}`,
    'if [ "$(id -u)" = "0" ] && command -v systemctl >/dev/null 2>&1; then',
    '  mkdir -p /etc/mcp-relay',
    `  cp ${shellQuote(deployRoot + '/agent.env')} /etc/mcp-relay/agent.env`,
    '  chmod 600 /etc/mcp-relay/agent.env',
    '  cat <<EOF > /etc/systemd/system/mcp-relay-agent.service',
    '[Unit]',
    `Description=MCP Relay Remote Agent (${nodeName})`,
    'After=network-online.target',
    'Wants=network-online.target',
    '[Service]',
    'Type=simple',
    'EnvironmentFile=/etc/mcp-relay/agent.env',
    `WorkingDirectory=${deployRoot}`,
    `ExecStart=${nodeBin} ${deployRoot}/agent/server.mjs`,
    'Restart=always',
    'RestartSec=3',
    '[Install]',
    'WantedBy=multi-user.target',
    'EOF',
    '  systemctl daemon-reload',
    '  systemctl enable mcp-relay-agent.service >/dev/null 2>&1 || true',
    '  systemctl restart mcp-relay-agent.service',
    '  echo "MODE=systemd"',
    'else',
    '  pkill -f "agent/server.mjs" 2>/dev/null || true',
    `  set -a; . ${shellQuote(deployRoot + '/agent.env')}; set +a`,
    `  nohup ${shellQuote(nodeBin)} ${shellQuote(deployRoot + '/agent/server.mjs')} > ${shellQuote(deployRoot + '/agent.log')} 2>&1 < /dev/null &`,
    '  echo "MODE=nohup"',
    'fi',
    'sleep 1.5',
    `echo "HEALTH=$(curl -fsS --max-time 4 -H ${shellQuote('Authorization: Bearer ' + token)} http://127.0.0.1:${gatewayPort}/api/health 2>/dev/null || echo FAIL)"`,
  ].join('\n');

  const startRes = await runSshCommand(body, startScript, 30_000);
  const startKv = parseKvOutput(startRes.stdout);
  let health = null;
  if (startKv.HEALTH && startKv.HEALTH !== 'FAIL') {
    try { health = JSON.parse(startKv.HEALTH); } catch {}
  }

  if (!health || !health.ok) {
    const detail = '服务已推送但健康检查未通过：' + (startRes.stderr || startRes.stdout || '请查看远端日志');
    return sendJson(res, 500, { ok: false, error: detail.slice(0, 400), steps }, headers);
  }

  steps.push({
    id: 'start',
    label: `启动守护服务 (${startKv.MODE || 'systemd'})`,
    status: 'done',
    detail: `v${health.agentVersion || '1.3.0'} 已监听 :${gatewayPort}`,
  });

  const gwTcp = await checkTcpPort(host, gatewayPort, 3000);
  steps.push({
    id: 'verify',
    label: `验证公网网关连通性 (:${gatewayPort})`,
    status: gwTcp.ok ? 'done' : 'warn',
    detail: gwTcp.ok
      ? `${host}:${gatewayPort} 公网可达 (${gwTcp.latencyMs}ms)`
      : `远端已运行，但公网 :${gatewayPort} 尚未放行，请在云服务器安全组放行 TCP ${gatewayPort}`,
  });

  return sendJson(res, 200, {
    ok: true,
    mode: startKv.MODE || 'systemd',
    agentVersion: health.agentVersion || '1.3.0',
    runtimes: { ...(health.runtimes || {}), bridge: 'ready' },
    diskFreeGb: health.diskFreeGb,
    publicReachable: gwTcp.ok,
    steps,
  }, headers);
}

/* ============================================================================
 * HTTP Server
 * ========================================================================== */

const server = http.createServer(async (req, res) => {
  const headers = buildCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    res.writeHead(204, headers);
    res.end();
    return;
  }

  const urlObj = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  try {
    if (urlObj.pathname === '/api/health' && req.method === 'GET') {
      const sshVer = await execFilePromise('ssh', ['-V'], { timeout: 3000 });
      return sendJson(res, 200, {
        ok: true,
        bridgeVersion: BRIDGE_VERSION,
        sshAvailable: sshVer.ok || Boolean(sshVer.stderr),
        sshVersion: (sshVer.stderr || sshVer.stdout || '').trim(),
        platform: `${process.platform}/${process.arch}`,
      }, headers);
    }
    if (urlObj.pathname === '/api/ssh/test' && req.method === 'POST') {
      return await handleSshTest(req, res, headers);
    }
    if (urlObj.pathname === '/api/bootstrap' && req.method === 'POST') {
      return await handleSshBootstrap(req, res, headers);
    }
    sendJson(res, 404, { ok: false, error: `Not found: ${req.method} ${urlObj.pathname}` }, headers);
  } catch (err) {
    sendJson(res, 400, { ok: false, error: err && err.message ? err.message : 'Internal error' }, headers);
  }
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('================================================================');
  console.log(`  MCP Relay Local SSH Bridge v${BRIDGE_VERSION}`);
  console.log('----------------------------------------------------------------');
  console.log(`  Bridge URL : http://${HOST}:${PORT}`);
  console.log(`  Agent Dir  : ${AGENT_DIR}`);
  console.log('  Endpoints  : GET /api/health · POST /api/ssh/test · POST /api/bootstrap');
  console.log('  Security   : Loopback only · Temp key/askpass auto-wiped');
  console.log('================================================================');
  console.log('');
});

process.on('SIGINT', () => server.close(() => process.exit(0)));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
