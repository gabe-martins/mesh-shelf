---
name: bare-metal-runner
description: Rules for running and deploying MeshShelf. Use when touching start.sh, .env.example, or anything about how the app is run.
---

# Bare-metal runner

- Native execution only. **Never** create a `Dockerfile`, `docker-compose.yml`, or container/VM config.
- `./start.sh` is the single entry point: creates `backend/.venv`, installs `backend/requirements.txt`, runs `npm ci` + `npm run build` in `frontend/`, then starts Uvicorn (foreground; `-d` runs it as the transient systemd user service `meshshelf`).
- Uvicorn binds `HOST=0.0.0.0` (default) and `PORT` (default 8000, overridden in `.env`) so other LAN devices (e.g. a phone next to the printer) can open it. FastAPI serves the built `frontend/dist` on the same port — one process, one port.
- Config comes from `.env` (copy of `.env.example`): `HOST`, `PORT`, `DATA_DIR`, `MAX_UPLOAD_MB`. No other config system.
- After renaming or moving the project folder, run `./start.sh -d`: it recreates the broken venv and repoints the service.
- `./service.sh stop|restart` controls the background service; `restart` is `./start.sh -d`.
- Dev mode: `./start.sh --dev` (add `-d` for background) runs Uvicorn with `--reload` (backend `.py`) and `vite build --watch` (frontend) on the same port; reload the page to see frontend changes. Same `meshshelf` unit, so `./service.sh restart` returns to normal mode. For HMR instead: `uvicorn app:app --reload` in `backend/` + `npm run dev` in `frontend/` (Vite proxies `/api` to :8000).
