"""MeshShelf API: local catalog of .stl/.3mf files stored on disk + SQLite."""
import os
import sqlite3
import struct
import uuid
from contextlib import asynccontextmanager, closing
from datetime import datetime, timezone
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("DATA_DIR") or ROOT / "data")
MAX_UPLOAD = int(os.environ.get("MAX_UPLOAD_MB", "200")) * 1024 * 1024
MAX_THUMB = 5 * 1024 * 1024
DIST = ROOT / "frontend" / "dist"
FORMATS = ("stl", "3mf")


def db() -> sqlite3.Connection:
    conn = sqlite3.connect(DATA_DIR / "catalog.db")
    conn.row_factory = sqlite3.Row
    return conn


def model_path(mid: str, fmt: str) -> Path:
    return DATA_DIR / "models" / f"{mid}.{fmt}"


def thumb_path(mid: str) -> Path:
    return DATA_DIR / "thumbnails" / f"{mid}.webp"


def init_storage() -> None:
    (DATA_DIR / "models").mkdir(parents=True, exist_ok=True)
    (DATA_DIR / "thumbnails").mkdir(parents=True, exist_ok=True)
    with closing(db()) as conn, conn:
        conn.execute(
            """CREATE TABLE IF NOT EXISTS models (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                original_filename TEXT NOT NULL,
                format TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                created_at TEXT NOT NULL)"""
        )


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_storage()
    yield


app = FastAPI(title="MeshShelf", lifespan=lifespan)


def save(upload: UploadFile, dest: Path, limit: int) -> int:
    size = 0
    with dest.open("wb") as out:
        while chunk := upload.file.read(1 << 20):
            size += len(chunk)
            if size > limit:
                raise HTTPException(413, f"Arquivo excede o limite de {limit // (1024 * 1024)} MB.")
            out.write(chunk)
    return size


def valid_model(path: Path, fmt: str, size: int) -> bool:
    head = path.open("rb").read(84)
    if fmt == "3mf":
        return head[:4] == b"PK\x03\x04"  # 3MF is a ZIP container
    if head[:5].lower() == b"solid":  # ASCII STL
        return True
    # Binary STL: 80-byte header + uint32 triangle count + 50 bytes per triangle
    return size >= 84 and 84 + 50 * struct.unpack("<I", head[80:84])[0] == size


def get_row(conn: sqlite3.Connection, mid: uuid.UUID) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM models WHERE id = ?", (str(mid),)).fetchone()
    if not row:
        raise HTTPException(404, "Modelo não encontrado.")
    return row


@app.get("/api/models")
def list_models():
    with closing(db()) as conn:
        return [dict(r) for r in conn.execute("SELECT * FROM models ORDER BY created_at DESC")]


@app.post("/api/models", status_code=201)
def create_model(file: UploadFile = File(...), thumbnail: UploadFile = File(...), name: str = Form("")):
    original = Path(file.filename or "").name
    fmt = Path(original).suffix.lower().lstrip(".")
    if fmt not in FORMATS:
        raise HTTPException(400, "Formato não suportado. Envie um arquivo .STL ou .3MF.")
    mid = str(uuid.uuid4())
    mpath, tpath = model_path(mid, fmt), thumb_path(mid)
    try:
        size = save(file, mpath, MAX_UPLOAD)
        if not valid_model(mpath, fmt, size):
            raise HTTPException(400, f"Arquivo .{fmt.upper()} inválido ou corrompido.")
        save(thumbnail, tpath, MAX_THUMB)
        head = tpath.open("rb").read(12)
        if head[:4] != b"RIFF" or head[8:12] != b"WEBP":
            raise HTTPException(400, "Miniatura inválida (esperado WebP).")
        row = {
            "id": mid,
            "name": (name.strip() or Path(original).stem)[:200],
            "original_filename": original,
            "format": fmt,
            "size_bytes": size,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        with closing(db()) as conn, conn:
            conn.execute(
                "INSERT INTO models VALUES (:id, :name, :original_filename, :format, :size_bytes, :created_at)", row
            )
        return row
    except BaseException:
        mpath.unlink(missing_ok=True)
        tpath.unlink(missing_ok=True)
        raise


@app.get("/api/models/{mid}")
def get_model(mid: uuid.UUID):
    with closing(db()) as conn:
        return dict(get_row(conn, mid))


class Rename(BaseModel):
    name: str


@app.patch("/api/models/{mid}")
def rename_model(mid: uuid.UUID, body: Rename):
    name = body.name.strip()[:200]
    if not name:
        raise HTTPException(400, "O nome não pode ficar vazio.")
    with closing(db()) as conn, conn:
        get_row(conn, mid)
        conn.execute("UPDATE models SET name = ? WHERE id = ?", (name, str(mid)))
        return dict(get_row(conn, mid))


@app.delete("/api/models/{mid}", status_code=204)
def delete_model(mid: uuid.UUID):
    with closing(db()) as conn:
        row = get_row(conn, mid)
        # Move files aside first so a failure at any step can be fully rolled back.
        moved = []
        try:
            for p in (model_path(row["id"], row["format"]), thumb_path(row["id"])):
                if p.exists():
                    tmp = p.with_name(p.name + ".deleting")
                    p.rename(tmp)
                    moved.append((p, tmp))
            with conn:
                conn.execute("DELETE FROM models WHERE id = ?", (row["id"],))
        except BaseException:
            for p, tmp in moved:
                tmp.rename(p)
            raise
        for _, tmp in moved:
            tmp.unlink(missing_ok=True)


@app.get("/api/models/{mid}/file")
def download_model(mid: uuid.UUID):
    with closing(db()) as conn:
        row = get_row(conn, mid)
    return FileResponse(
        model_path(row["id"], row["format"]),
        filename=row["original_filename"],
        media_type="application/octet-stream",
    )


@app.get("/api/models/{mid}/thumbnail")
def get_thumbnail(mid: uuid.UUID):
    with closing(db()) as conn:
        row = get_row(conn, mid)
    return FileResponse(thumb_path(row["id"]), media_type="image/webp")


if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="frontend")
