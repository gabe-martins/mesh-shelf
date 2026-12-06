# MeshShelf

Self-hosted local catalog for 3D-print models (`.stl`, `.3mf`): gallery, upload with browser-rendered thumbnail, interactive 3D viewer.

## Layout
- `backend/app.py` — FastAPI + stdlib `sqlite3`; also serves `frontend/dist`. Tests: `backend/test_app.py`.
- `frontend/` — React + Vite + TypeScript + Tailwind v4 + Three.js. Shared 3D code in `src/lib/three.ts`.
- `data/` — runtime only (gitignored): `models/`, `thumbnails/`, `catalog.db`.

## Commands
- Run everything: `./start.sh` → http://0.0.0.0:<PORT> (`PORT` from `.env`, default 8000; `./start.sh -d` = background, `./start.sh --dev [-d]` = reload/rebuild on code changes, `./service.sh stop|restart` to control it)
- Backend tests: `cd backend && .venv/bin/pip install -r requirements-dev.txt && .venv/bin/pytest -q`
- Frontend check: `cd frontend && npm run build`

## Rules (read the skill before touching its area)
- `.claude/skills/threejs-model-viewer/SKILL.md` — loaders, centering/framing, material/lights, dispose.
- `.claude/skills/client-thumbnail-renderer/SKILL.md` — thumbnails rendered in the browser only.
- `.claude/skills/local-fs-sqlite/SKILL.md` — UUID filenames, atomic upload/delete.
- `.claude/skills/mvp-gallery-ui/SKILL.md` — Figma is the spec, en-US copy, no scope creep.
- `.claude/skills/bare-metal-runner/SKILL.md` — no Docker, bind 0.0.0.0.
