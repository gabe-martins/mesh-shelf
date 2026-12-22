---
name: local-fs-sqlite
description: Rules for file storage and the SQLite catalog. Use when touching backend/app.py storage or the models table.
---

# Local filesystem + SQLite

- Files live under `DATA_DIR` (default `./data`): `models/<uuid>.<stl|3mf>`, `thumbnails/<uuid>.<webp|png>` (always through `thumb_path()`) and `gcodes/<uuid>.gcode` (name kept in `model_gcodes.stored_filename`). Catalog is `DATA_DIR/catalog.db` (stdlib `sqlite3`, no ORM).
- On-disk names are **always** server-generated `uuid4` + a whitelisted extension. The user's filename is stored only in the `original_filename` column and only used in the download `Content-Disposition`. Never build a path from user input.
- Route ids are typed `uuid.UUID` in FastAPI, so a malformed id is a 422 before any path is built.
- Upload: validate extension + size + magic bytes, write files, then insert the row; if anything fails, unlink the written files (no orphans).
- Thumbnails are written only by `save_thumb()` (validate in a temp file, rename, remove the other extension). API responses with a model go through `model_out()`, which adds `thumb_version`.
- Deletes go through `delete_atomic()`: move the files to `*.deleting`, delete the rows in one transaction, then unlink; on failure rename them back.
  - `DELETE /api/models/{id}`: model file, thumbnail and every G-code file of the model; rows in `model_gcodes`, `print_settings` and `models`.
  - `DELETE /api/gcodes/{id}`: the G-code file and its row.
- Backup/restore (`/api/backup`): a new table must be added to `BACKUP_TABLES` (parents first) and a new kind of file to both `download_backup()` and `unpack_backup()`, or it is silently left out of backups. Restore never deletes the replaced library (`before-restore-*`).
- Data dirs (`models`, `thumbnails`, `gcodes`) and the tables are created on startup (`init_storage()`); nothing is created at import time. The `printers` table is re-seeded from `resources/printers.json` there too.
