#!/usr/bin/env bash
# Stop or restart the background MeshShelf started by ./start.sh -d.
set -euo pipefail
cd "$(dirname "$0")"

stop() {
  if systemctl --user is-active --quiet meshshelf; then
    systemctl --user stop meshshelf
    echo "MeshShelf stopped."
  else
    echo "MeshShelf is not running in the background."
  fi
}

case "${1:-}" in
  stop) stop ;;
  restart) exec ./start.sh -d ;; # rebuilds, then replaces the running service
  *) echo "Usage: $0 {stop|restart}" >&2; exit 2 ;;
esac
