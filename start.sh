#!/usr/bin/env bash
# Setup + run MeshShelf (frontend + backend) on bare metal (no Docker). Use -d for background. Rules: .claude/skills/bare-metal-runner.
set -euo pipefail
cd "$(dirname "$0")"

[ -f .env ] || cp .env.example .env
# Load .env without overriding variables already set in the shell (e.g. PORT=9000 ./start.sh).
while IFS='=' read -r k v; do [ -n "${!k:-}" ] || export "$k=$v"; done < <(grep -E '^[A-Za-z_]+=' .env)
: "${HOST:=0.0.0.0}" "${PORT:=8000}"

command -v python3 >/dev/null || { echo "Erro: python3 não encontrado." >&2; exit 1; }
command -v npm >/dev/null || { echo "Erro: npm (Node.js 20+) não encontrado." >&2; exit 1; }

# --clear também recria um venv quebrado (ex.: pasta do projeto renomeada, caminhos absolutos).
backend/.venv/bin/pip --version >/dev/null 2>&1 || python3 -m venv --clear backend/.venv
backend/.venv/bin/pip install -q -r backend/requirements.txt

(cd frontend && npm ci --no-audit --no-fund && npm run build)

lan=$(hostname -I 2>/dev/null | awk '{print $1}')
ts=$(tailscale ip -4 2>/dev/null | head -n1 || true)
echo "MeshShelf:"
echo "  neste computador: http://localhost:${PORT}"
[ -z "$lan" ] || echo "  rede local:       http://${lan}:${PORT}"
[ -z "$ts" ] || echo "  Tailscale:        http://${ts}:${PORT}"

server=("$PWD/backend/.venv/bin/uvicorn" app:app --app-dir backend --host "$HOST" --port "$PORT")
[ "${1:-}" = -d ] || exec "${server[@]}"

# -d: run in the background as a transient systemd user service.
# shortcut: does not come back after a reboot; install a unit file with `systemctl --user enable` if needed.
systemctl --user stop meshshelf 2>/dev/null || true
systemd-run --user --quiet --collect --unit=meshshelf --working-directory="$PWD" -p Restart=on-failure \
  --setenv=DATA_DIR="${DATA_DIR:-./data}" --setenv=MAX_UPLOAD_MB="${MAX_UPLOAD_MB:-200}" "${server[@]}"
sleep 3
curl -fs -o /dev/null "http://${HOST/0.0.0.0/127.0.0.1}:${PORT}/api/models" && systemctl --user is-active --quiet meshshelf \
  || { echo "Erro: o servidor não subiu." >&2; journalctl --user -u meshshelf -n 20 --no-pager >&2; exit 1; }
echo "Rodando em segundo plano. Logs: journalctl --user -u meshshelf -f | Parar: systemctl --user stop meshshelf"
