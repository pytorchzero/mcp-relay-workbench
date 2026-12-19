#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# MCP Relay Remote Agent Bootstrap Script (v1.2.0)
# Zero-dependency Node.js (>=18) remote daemon & stdio-to-HTTP/SSE gateway
# ==============================================================================

AGENT_VERSION="1.2.0"
PORT="8443"
HOST="0.0.0.0"
TOKEN=""
ROOT_DIR="/opt/mcp-relay"
CORS_ORIGIN="*"
NODE_ID="$(hostname 2>/dev/null || echo 'mcp-relay-node')"
USE_SYSTEMD="false"
NO_START="false"

# Dark-terminal ANSI palette (disabled when stdout is not a TTY)
if [[ -t 1 ]]; then
  C_RESET='\033[0m'
  C_BOLD='\033[1m'
  C_DIM='\033[2m'
  C_CYAN='\033[38;5;45m'
  C_GREEN='\033[38;5;48m'
  C_AMBER='\033[38;5;214m'
  C_ROSE='\033[38;5;204m'
else
  C_RESET='' C_BOLD='' C_DIM='' C_CYAN='' C_GREEN='' C_AMBER='' C_ROSE=''
fi

info()  { printf "${C_CYAN}[INFO]${C_RESET}  %s\n" "$*"; }
ok()    { printf "${C_GREEN}[OK]${C_RESET}    %s\n" "$*"; }
warn()  { printf "${C_AMBER}[WARN]${C_RESET}  %s\n" "$*"; }
error() { printf "${C_ROSE}[ERROR]${C_RESET} %s\n" "$*" >&2; }

usage() {
  cat <<EOF
MCP Relay Remote Agent Bootstrap (v${AGENT_VERSION})

Usage:
  bash bootstrap.sh [options]

Options:
  --port <port>       Gateway listen port (default: 8443)
  --host <addr>       Gateway listen host (default: 0.0.0.0)
  --token <token>     Bearer auth token (auto-generated mcpr_live_<32hex> if omitted)
  --root <dir>        Deploy root directory (default: /opt/mcp-relay)
  --cors <origin>     Access-Control-Allow-Origin value (default: *)
  --node-id <name>    Node identifier shown in /api/health (default: hostname)
  --systemd           Install, enable and start systemd unit mcp-relay-agent.service
  --no-start          Install files and config only without starting the daemon
  -h, --help          Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --port)      PORT="${2:?--port requires a value}"; shift 2 ;;
    --port=*)    PORT="${1#*=}"; shift ;;
    --host)      HOST="${2:?--host requires a value}"; shift 2 ;;
    --host=*)    HOST="${1#*=}"; shift ;;
    --token)     TOKEN="${2:?--token requires a value}"; shift 2 ;;
    --token=*)   TOKEN="${1#*=}"; shift ;;
    --root)      ROOT_DIR="${2:?--root requires a value}"; shift 2 ;;
    --root=*)    ROOT_DIR="${1#*=}"; shift ;;
    --cors)      CORS_ORIGIN="${2:?--cors requires a value}"; shift 2 ;;
    --cors=*)    CORS_ORIGIN="${1#*=}"; shift ;;
    --node-id)   NODE_ID="${2:?--node-id requires a value}"; shift 2 ;;
    --node-id=*) NODE_ID="${1#*=}"; shift ;;
    --systemd)   USE_SYSTEMD="true"; shift ;;
    --no-start)  NO_START="true"; shift ;;
    -h|--help)   usage; exit 0 ;;
    *)
      error "Unknown option: $1"
      usage
      exit 1
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

printf "\n${C_BOLD}${C_CYAN}==> MCP Relay Remote Agent Bootstrap v%s${C_RESET}\n\n" "${AGENT_VERSION}"

# ------------------------------------------------------------------------------
# 1. Verify Node.js >= 18
# ------------------------------------------------------------------------------
if ! command -v node >/dev/null 2>&1; then
  error "Node.js is not installed. MCP Relay Agent requires Node.js >= 18."
  cat <<'EOM'

Install Node.js 22 LTS on Linux:
  # Debian / Ubuntu:
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs

  # RHEL / CentOS / Rocky / AlmaLinux:
  curl -fsSL https://rpm.nodesource.com/setup_22.x | sudo bash -
  sudo dnf install -y nodejs

  # Or via nvm (no root required):
  curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
  nvm install 22

EOM
  exit 1
fi

NODE_BIN="$(command -v node)"
NODE_VER_RAW="$("${NODE_BIN}" -v)"
NODE_MAJOR="$(printf '%s' "${NODE_VER_RAW}" | sed -E 's/^v([0-9]+).*/\1/')"

if [[ -z "${NODE_MAJOR}" || "${NODE_MAJOR}" -lt 18 ]]; then
  error "Found Node.js ${NODE_VER_RAW}, but Node.js >= 18 is required."
  exit 1
fi
ok "Node.js ${NODE_VER_RAW} (${NODE_BIN})"

# ------------------------------------------------------------------------------
# 2. Probe Optional Runtimes (npm, Python3, uv, Docker)
# ------------------------------------------------------------------------------
NPM_VER="$(command -v npm >/dev/null 2>&1 && npm --version 2>/dev/null | head -n1 || echo 'not found')"
PY_VER="$(command -v python3 >/dev/null 2>&1 && python3 --version 2>&1 | head -n1 || echo 'not found')"
UV_VER="$(command -v uv >/dev/null 2>&1 && uv --version 2>&1 | head -n1 || echo 'not found')"
DOCKER_VER="$(command -v docker >/dev/null 2>&1 && docker --version 2>&1 | head -n1 || echo 'not found')"

info "Detected runtimes:"
printf "        ${C_DIM}npm     :${C_RESET} %s\n" "${NPM_VER}"
printf "        ${C_DIM}python3 :${C_RESET} %s\n" "${PY_VER}"
printf "        ${C_DIM}uv      :${C_RESET} %s\n" "${UV_VER}"
printf "        ${C_DIM}docker  :${C_RESET} %s\n" "${DOCKER_VER}"

# ------------------------------------------------------------------------------
# 3. Generate or Load Bearer Token
# ------------------------------------------------------------------------------
if [[ -z "${TOKEN}" ]]; then
  if command -v openssl >/dev/null 2>&1; then
    TOKEN="mcpr_live_$(openssl rand -hex 16)"
  else
    TOKEN="mcpr_live_$("${NODE_BIN}" -e "console.log(require('node:crypto').randomBytes(16).toString('hex'))")"
  fi
  info "Generated new Bearer token."
fi

# ------------------------------------------------------------------------------
# 4. Prepare Directories & Install Agent Files
# ------------------------------------------------------------------------------
AGENT_DIR="${ROOT_DIR}/agent"
INSTANCES_DIR="${ROOT_DIR}/instances"

mkdir -p "${AGENT_DIR}" "${INSTANCES_DIR}"

for f in package.json stdio-bridge.mjs server.mjs; do
  if [[ ! -f "${SCRIPT_DIR}/${f}" ]]; then
    error "Required agent file missing next to bootstrap.sh: ${SCRIPT_DIR}/${f}"
    exit 1
  fi
  if [[ "$(cd "${SCRIPT_DIR}" && pwd)" != "$(cd "${AGENT_DIR}" && pwd)" ]]; then
    cp -f "${SCRIPT_DIR}/${f}" "${AGENT_DIR}/${f}"
  fi
done
chmod +x "${AGENT_DIR}/server.mjs"
ok "Installed agent files into ${AGENT_DIR}"

# Write environment configuration file (mode 600)
ENV_FILE="${ROOT_DIR}/agent.env"
umask 077
cat > "${ENV_FILE}" <<EOF
MCP_RELAY_HOST=${HOST}
MCP_RELAY_PORT=${PORT}
MCP_RELAY_TOKEN=${TOKEN}
MCP_RELAY_ROOT=${ROOT_DIR}
MCP_RELAY_CORS_ORIGIN=${CORS_ORIGIN}
MCP_RELAY_NODE_ID=${NODE_ID}
EOF
chmod 600 "${ENV_FILE}"
ok "Wrote secured environment file ${ENV_FILE}"

# ------------------------------------------------------------------------------
# 5. Start Service (systemd or background process)
# ------------------------------------------------------------------------------
if [[ "${NO_START}" == "true" ]]; then
  warn "Skipping service start (--no-start)."
else
  if [[ "${USE_SYSTEMD}" == "true" ]]; then
    if ! command -v systemctl >/dev/null 2>&1; then
      error "--systemd requested, but systemctl is not available on this host."
      exit 1
    fi

    UNIT_PATH="/etc/systemd/system/mcp-relay-agent.service"
    UNIT_CONTENT="[Unit]
Description=MCP Relay Remote Agent & Stdio-to-HTTP Gateway
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${AGENT_DIR}
EnvironmentFile=${ENV_FILE}
ExecStart=${NODE_BIN} ${AGENT_DIR}/server.mjs
Restart=always
RestartSec=3
LimitNOFILE=65536
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
"

    if [[ "${EUID:-$(id -u)}" -eq 0 ]]; then
      printf '%s' "${UNIT_CONTENT}" > "${UNIT_PATH}"
      systemctl daemon-reload
      systemctl enable --now mcp-relay-agent.service
      systemctl restart mcp-relay-agent.service
    elif command -v sudo >/dev/null 2>&1; then
      printf '%s' "${UNIT_CONTENT}" | sudo tee "${UNIT_PATH}" >/dev/null
      sudo systemctl daemon-reload
      sudo systemctl enable --now mcp-relay-agent.service
      sudo systemctl restart mcp-relay-agent.service
    else
      error "Root or sudo privileges are required to install ${UNIT_PATH}."
      exit 1
    fi
    ok "Installed and started systemd unit mcp-relay-agent.service"
  else
    PID_FILE="${ROOT_DIR}/agent.pid"
    LOG_FILE="${ROOT_DIR}/agent.log"

    if [[ -f "${PID_FILE}" ]]; then
      OLD_PID="$(cat "${PID_FILE}" 2>/dev/null || true)"
      if [[ -n "${OLD_PID}" ]] && kill -0 "${OLD_PID}" 2>/dev/null; then
        info "Stopping previous agent process (pid=${OLD_PID})..."
        kill "${OLD_PID}" 2>/dev/null || true
        sleep 1
      fi
    fi

    set -a
    # shellcheck disable=SC1090
    source "${ENV_FILE}"
    set +a

    nohup "${NODE_BIN}" "${AGENT_DIR}/server.mjs" >> "${LOG_FILE}" 2>&1 &
    NEW_PID=$!
    echo "${NEW_PID}" > "${PID_FILE}"
    ok "Started background daemon (pid=${NEW_PID}, log=${LOG_FILE})"
  fi

  # ----------------------------------------------------------------------------
  # 6. Health Verification (GET /api/health)
  # ----------------------------------------------------------------------------
  HEALTH_URL="http://127.0.0.1:${PORT}/api/health"
  HEALTH_OK="false"
  HEALTH_BODY=""

  info "Verifying agent health at ${HEALTH_URL}..."
  for _ in $(seq 1 15); do
    if command -v curl >/dev/null 2>&1; then
      if HEALTH_BODY="$(curl -fsS --max-time 2 -H "Authorization: Bearer ${TOKEN}" "${HEALTH_URL}" 2>/dev/null)"; then
        HEALTH_OK="true"
        break
      fi
    else
      if HEALTH_BODY="$("${NODE_BIN}" -e "
        fetch('${HEALTH_URL}', { headers: { Authorization: 'Bearer ${TOKEN}' } })
          .then(r => { if (!r.ok) process.exit(1); return r.text(); })
          .then(t => console.log(t))
          .catch(() => process.exit(1));
      " 2>/dev/null)"; then
        HEALTH_OK="true"
        break
      fi
    fi
    sleep 0.5
  done

  if [[ "${HEALTH_OK}" != "true" ]]; then
    error "Health check failed against ${HEALTH_URL}."
    if [[ "${USE_SYSTEMD}" == "true" ]]; then
      warn "Inspect logs with: journalctl -u mcp-relay-agent -n 50 --no-pager"
    else
      warn "Inspect logs with: tail -n 50 ${ROOT_DIR}/agent.log"
    fi
    exit 1
  fi
  ok "Health check passed!"
fi

# ------------------------------------------------------------------------------
# 7. Dark-Terminal Summary Card
# ------------------------------------------------------------------------------
PUBLIC_HOST="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
if [[ -z "${PUBLIC_HOST}" ]]; then
  PUBLIC_HOST="127.0.0.1"
fi
BASE_URL="http://${PUBLIC_HOST}:${PORT}"

printf "\n${C_DIM}┌────────────────────────────────────────────────────────────────────┐${C_RESET}\n"
printf "${C_DIM}│${C_RESET} ${C_BOLD}${C_GREEN}● MCP RELAY AGENT ONLINE${C_RESET}  ${C_DIM}v%s · %s${C_RESET}\n" "${AGENT_VERSION}" "${NODE_ID}"
printf "${C_DIM}├────────────────────────────────────────────────────────────────────┤${C_RESET}\n"
printf "${C_DIM}│${C_RESET} ${C_CYAN}Base URL    :${C_RESET} %s\n" "${BASE_URL}"
printf "${C_DIM}│${C_RESET} ${C_CYAN}Bearer Token:${C_RESET} ${C_BOLD}%s${C_RESET}\n" "${TOKEN}"
printf "${C_DIM}│${C_RESET} ${C_CYAN}Deploy Root :${C_RESET} %s\n" "${ROOT_DIR}"
printf "${C_DIM}│${C_RESET} ${C_CYAN}CORS Origin :${C_RESET} %s\n" "${CORS_ORIGIN}"
printf "${C_DIM}│${C_RESET} ${C_CYAN}Mode        :${C_RESET} %s\n" "$( [[ "${USE_SYSTEMD}" == "true" ]] && echo 'systemd (mcp-relay-agent.service)' || echo 'background daemon' )"
printf "${C_DIM}├────────────────────────────────────────────────────────────────────┤${C_RESET}\n"
printf "${C_DIM}│${C_RESET} ${C_DIM}Test:${C_RESET} curl -s -H \"Authorization: Bearer %s\" %s/api/health\n" "${TOKEN}" "${BASE_URL}"
if [[ "${USE_SYSTEMD}" == "true" ]]; then
  printf "${C_DIM}│${C_RESET} ${C_DIM}Logs:${C_RESET} journalctl -u mcp-relay-agent -f\n"
else
  printf "${C_DIM}│${C_RESET} ${C_DIM}Logs:${C_RESET} tail -f %s/agent.log\n" "${ROOT_DIR}"
fi
printf "${C_DIM}└────────────────────────────────────────────────────────────────────┘${C_RESET}\n\n"
