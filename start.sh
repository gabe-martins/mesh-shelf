#!/usr/bin/env bash
# Setup + run MeshShelf (frontend + backend) on bare metal (no Docker). Rules: .claude/skills/bare-metal-runner.
# Usage: ./start.sh [--dev] [-d]   --dev = rebuild/reload on every code change, -d = background service.
set -euo pipefail
cd "$(dirname "$0")"
# Root would leave root-owned node_modules/dist/data behind and break every later normal run.
[ "$(id -u)" -ne 0 ] || { echo "Error: do not run with sudo; run ./start.sh as your user." >&2; exit 1; }

dev=; bg=
for a in "$@"; do
  case "$a" in
    --dev) dev=1 ;;
    -d) bg=1 ;;
    *) echo "Usage: $0 [--dev] [-d]" >&2; exit 2 ;;
  esac
done

[ -f .env ] || cp .env.example .env
# Load .env without overriding variables already set in the shell (e.g. PORT=9000 ./start.sh).
while IFS='=' read -r k v; do [ -n "${!k:-}" ] || export "$k=$v"; done < <(grep -E '^[A-Za-z_]+=' .env)
: "${HOST:=0.0.0.0}" "${PORT:=8000}"

command -v python3 >/dev/null || { echo "Error: python3 not found." >&2; exit 1; }
command -v npm >/dev/null || { echo "Error: npm (Node.js 20+) not found." >&2; exit 1; }

# --clear também recria um venv quebrado (ex.: pasta do projeto renomeada, caminhos absolutos).
backend/.venv/bin/pip --version >/dev/null 2>&1 || python3 -m venv --clear backend/.venv
backend/.venv/bin/pip install -q -r "backend/requirements${dev:+-dev}.txt"

(cd frontend && npm ci --no-audit --no-fund && npm run build)

lan=$(hostname -I 2>/dev/null | awk '{print $1}')
ts=$(tailscale ip -4 2>/dev/null | head -n1 || true)
echo "MeshShelf:"
echo "  this computer:  http://localhost:${PORT}"
[ -z "$lan" ] || echo "  local network:  http://${lan}:${PORT}"
[ -z "$ts" ] || echo "  Tailscale:      http://${ts}:${PORT}"

server=("$PWD/backend/.venv/bin/uvicorn" app:app --app-dir backend --host "$HOST" --port "$PORT")
if [ -n "$dev" ]; then
  echo "  dev mode: backend reloads on .py changes, frontend rebuilds on save (reload the page)."
  # vite em segundo plano; o trap encerra o vite quando o uvicorn sai (Ctrl+C ou stop).
  server=(bash -c 'frontend/node_modules/.bin/vite build --watch frontend & trap "kill $!" EXIT; "$@"' \
    _ "${server[@]}" --reload --reload-dir "$PWD/backend")
fi
[ -n "$bg" ] || exec "${server[@]}"

# -d: run in the background as a transient systemd user service.
# shortcut: does not come back after a reboot; install a unit file with `systemctl --user enable` if needed.
systemctl --user stop meshshelf 2>/dev/null || true
ss -Hltn "sport = :$PORT" | grep -q . && { echo "Error: port $PORT is already in use (is ./start.sh running in another terminal?)." >&2; exit 1; }
systemd-run --user --quiet --collect --unit=meshshelf --working-directory="$PWD" -p Restart=on-failure \
  --setenv=DATA_DIR="${DATA_DIR:-./data}" --setenv=MAX_UPLOAD_MB="${MAX_UPLOAD_MB:-200}" "${server[@]}"
# Wait up to 30 s: a cold start (first run after boot) can take more than 3 s.
for _ in $(seq 30); do
  curl -fs -o /dev/null "http://${HOST/0.0.0.0/127.0.0.1}:${PORT}/api/models" && break
  sleep 1
done
curl -fs -o /dev/null "http://${HOST/0.0.0.0/127.0.0.1}:${PORT}/api/models" && systemctl --user is-active --quiet meshshelf \
  || { echo "Error: the server did not start." >&2; journalctl --user -u meshshelf -n 20 --no-pager >&2; exit 1; }
echo "Running in the background. Logs: journalctl --user -u meshshelf -f | Stop: ./service.sh stop"
