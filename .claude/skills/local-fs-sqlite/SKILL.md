---
name: local-fs-sqlite
description: Rules for file storage and the SQLite catalog. Use when touching backend/app.py storage or the models table.
---

# Local filesystem + SQLite

- Files live under `DATA_DIR` (default `./data`): `models/<uuid>.<stl|3mf>` and `thumbnails/<uuid>.webp`. Catalog is `DATA_DIR/catalog.db` (stdlib `sqlite3`, no ORM).
- On-disk names are **always** server-generated `uuid4` + a whitelisted extension. The user's filename is stored only in the `original_filename` column and only used in the download `Content-Disposition`. Never build a path from user input.
- Route ids are typed `uuid.UUID` in FastAPI, so a malformed id is a 422 before any path is built.
- Upload: validate extension + size + magic bytes, write files, then insert the row; if anything fails, unlink the written files (no orphans).
- `DELETE /api/models/{id}`: inside one transaction delete the row and unlink the model file and thumbnail; commit only after the unlinks succeed, otherwise roll back.
- Data dirs and the table are created on startup (`init_storage()`); nothing is created at import time.
