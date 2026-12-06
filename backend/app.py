"""MeshShelf API: local catalog of .stl/.3mf files stored on disk + SQLite."""
import json
import os
import re
import sqlite3
import struct
import uuid
from contextlib import asynccontextmanager, closing
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("DATA_DIR") or ROOT / "data")
MAX_UPLOAD = int(os.environ.get("MAX_UPLOAD_MB", "200")) * 1024 * 1024
MAX_THUMB = 5 * 1024 * 1024
DIST = ROOT / "frontend" / "dist"
FORMATS = ("stl", "3mf")
# shortcut: read once at startup, restart the server after editing the file.
PRINTERS = json.loads((ROOT / "resources" / "printers.json").read_text())
PRINTER_NAMES = {f"{p['brand']} {p['model']}" for p in PRINTERS}


def db() -> sqlite3.Connection:
    conn = sqlite3.connect(DATA_DIR / "catalog.db")
    conn.row_factory = sqlite3.Row
    return conn


def model_path(mid: str, fmt: str) -> Path:
    return DATA_DIR / "models" / f"{mid}.{fmt}"


def thumb_path(mid: str) -> Path:
    return DATA_DIR / "thumbnails" / f"{mid}.webp"


def gcode_path(stored_filename: str) -> Path:
    return DATA_DIR / "gcodes" / stored_filename


def init_storage() -> None:
    (DATA_DIR / "models").mkdir(parents=True, exist_ok=True)
    (DATA_DIR / "thumbnails").mkdir(parents=True, exist_ok=True)
    (DATA_DIR / "gcodes").mkdir(parents=True, exist_ok=True)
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
        conn.execute(
            """CREATE TABLE IF NOT EXISTS print_settings (
                id TEXT PRIMARY KEY,
                model_id TEXT NOT NULL,
                printer TEXT NOT NULL,
                material TEXT NOT NULL,
                nozzle_mm REAL NOT NULL,
                layer_mm REAL NOT NULL,
                infill_pct INTEGER NOT NULL,
                supports TEXT NOT NULL,
                nozzle_temp INTEGER NOT NULL,
                bed_temp INTEGER NOT NULL,
                notes TEXT NOT NULL,
                link TEXT NOT NULL,
                created_at TEXT NOT NULL)"""
        )
        conn.execute(
            """CREATE TABLE IF NOT EXISTS printers (
                id INTEGER PRIMARY KEY,
                brand TEXT NOT NULL,
                model TEXT NOT NULL,
                technology TEXT NOT NULL,
                build_volume_x INTEGER,
                build_volume_y INTEGER,
                build_volume_z INTEGER,
                default_nozzle REAL,
                UNIQUE (brand, model))"""
        )
        # printers.json is the source of truth; ids stay stable so G-codes keep their printer.
        conn.executemany(
            """INSERT INTO printers (brand, model, technology, build_volume_x, build_volume_y, build_volume_z,
                default_nozzle)
            VALUES (:brand, :model, :technology, :build_volume_x, :build_volume_y, :build_volume_z, :default_nozzle)
            ON CONFLICT (brand, model) DO UPDATE SET technology = excluded.technology,
                build_volume_x = excluded.build_volume_x, build_volume_y = excluded.build_volume_y,
                build_volume_z = excluded.build_volume_z, default_nozzle = excluded.default_nozzle""",
            PRINTERS,
        )
        conn.execute(
            """CREATE TABLE IF NOT EXISTS model_gcodes (
                id TEXT PRIMARY KEY,
                model_id TEXT NOT NULL,
                printer_id INTEGER,
                label TEXT NOT NULL,
                original_filename TEXT NOT NULL,
                stored_filename TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                material TEXT,
                layer_height REAL,
                estimated_time TEXT,
                filament_grams REAL,
                slicer_name TEXT,
                notes TEXT,
                printed_at TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (model_id) REFERENCES models(id) ON DELETE CASCADE,
                FOREIGN KEY (printer_id) REFERENCES printers(id) ON DELETE SET NULL)"""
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
                raise HTTPException(413, f"File exceeds the {limit // (1024 * 1024)} MB limit.")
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
        raise HTTPException(404, "Model not found.")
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
        raise HTTPException(400, "Unsupported format. Please upload an .STL or .3MF file.")
    mid = str(uuid.uuid4())
    mpath, tpath = model_path(mid, fmt), thumb_path(mid)
    try:
        size = save(file, mpath, MAX_UPLOAD)
        if not valid_model(mpath, fmt, size):
            raise HTTPException(400, f"Invalid or corrupted .{fmt.upper()} file.")
        save(thumbnail, tpath, MAX_THUMB)
        head = tpath.open("rb").read(12)
        if head[:4] != b"RIFF" or head[8:12] != b"WEBP":
            raise HTTPException(400, "Invalid thumbnail (WebP expected).")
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
        raise HTTPException(400, "Name cannot be empty.")
    with closing(db()) as conn, conn:
        get_row(conn, mid)
        conn.execute("UPDATE models SET name = ? WHERE id = ?", (name, str(mid)))
        return dict(get_row(conn, mid))


def delete_atomic(conn: sqlite3.Connection, paths: list[Path], statements: list[tuple[str, tuple]]) -> None:
    # Move files aside first so a failure at any step can be fully rolled back.
    moved = []
    try:
        for p in paths:
            if p.exists():
                tmp = p.with_name(p.name + ".deleting")
                p.rename(tmp)
                moved.append((p, tmp))
        with conn:
            for sql, args in statements:
                conn.execute(sql, args)
    except BaseException:
        for p, tmp in moved:
            tmp.rename(p)
        raise
    for _, tmp in moved:
        tmp.unlink(missing_ok=True)


@app.delete("/api/models/{mid}", status_code=204)
def delete_model(mid: uuid.UUID):
    with closing(db()) as conn:
        row = get_row(conn, mid)
        gcodes = conn.execute("SELECT stored_filename FROM model_gcodes WHERE model_id = ?", (row["id"],))
        delete_atomic(
            conn,
            [model_path(row["id"], row["format"]), thumb_path(row["id"])]
            + [gcode_path(g["stored_filename"]) for g in gcodes],
            [
                ("DELETE FROM model_gcodes WHERE model_id = ?", (row["id"],)),
                ("DELETE FROM print_settings WHERE model_id = ?", (row["id"],)),
                ("DELETE FROM models WHERE id = ?", (row["id"],)),
            ],
        )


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


class PrintSettings(BaseModel):
    printer: str = Field(min_length=1, max_length=100)
    material: str = Field(min_length=1, max_length=50)
    nozzle_mm: float = Field(gt=0, le=5)
    layer_mm: float = Field(gt=0, le=5)
    infill_pct: int = Field(ge=0, le=100)
    supports: str = Field(min_length=1, max_length=50)
    nozzle_temp: int = Field(ge=0, le=500)
    bed_temp: int = Field(ge=0, le=200)
    notes: str = Field("", max_length=2000)
    link: str = Field("", max_length=500)

    @field_validator("printer", "material", "supports", "notes", "link", mode="before")
    @classmethod
    def strip(cls, v):
        return v.strip() if isinstance(v, str) else v

    @field_validator("printer")
    @classmethod
    def known_printer(cls, v: str) -> str:
        if v not in PRINTER_NAMES:
            raise ValueError("Choose a printer from the list.")
        return v

    @field_validator("link")
    @classmethod
    def http_only(cls, v: str) -> str:
        # The UI renders it as <a href>, so block javascript:, data:, etc.
        u = urlparse(v)
        if v and (u.scheme not in ("http", "https") or not u.netloc):
            raise ValueError("Link must be an http(s) URL.")
        return v


@app.get("/api/printers")
def list_printers():
    with closing(db()) as conn:
        rows = conn.execute("SELECT * FROM printers ORDER BY id")
        # Printers removed from printers.json stay in the table only for old G-codes.
        return [dict(r) for r in rows if f"{r['brand']} {r['model']}" in PRINTER_NAMES]


def get_setting(conn: sqlite3.Connection, mid: uuid.UUID, sid: uuid.UUID) -> sqlite3.Row:
    row = conn.execute(
        "SELECT * FROM print_settings WHERE id = ? AND model_id = ?", (str(sid), str(mid))
    ).fetchone()
    if not row:
        raise HTTPException(404, "Print settings not found.")
    return row


@app.get("/api/models/{mid}/print-settings")
def list_print_settings(mid: uuid.UUID):
    with closing(db()) as conn:
        get_row(conn, mid)
        rows = conn.execute(
            "SELECT * FROM print_settings WHERE model_id = ? ORDER BY created_at DESC", (str(mid),)
        )
        return [dict(r) for r in rows]


@app.post("/api/models/{mid}/print-settings", status_code=201)
def create_print_settings(mid: uuid.UUID, body: PrintSettings):
    row = {
        "id": str(uuid.uuid4()),
        "model_id": str(mid),
        **body.model_dump(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    with closing(db()) as conn, conn:
        get_row(conn, mid)
        conn.execute(
            f"INSERT INTO print_settings ({', '.join(row)}) VALUES ({', '.join(':' + k for k in row)})", row
        )
    return row


@app.put("/api/models/{mid}/print-settings/{sid}")
def update_print_settings(mid: uuid.UUID, sid: uuid.UUID, body: PrintSettings):
    data = body.model_dump()
    with closing(db()) as conn, conn:
        get_setting(conn, mid, sid)
        conn.execute(
            f"UPDATE print_settings SET {', '.join(k + ' = :' + k for k in data)} WHERE id = :id",
            {**data, "id": str(sid)},
        )
        return dict(get_setting(conn, mid, sid))


@app.delete("/api/models/{mid}/print-settings/{sid}", status_code=204)
def delete_print_settings(mid: uuid.UUID, sid: uuid.UUID):
    with closing(db()) as conn, conn:
        get_setting(conn, mid, sid)
        conn.execute("DELETE FROM print_settings WHERE id = ?", (str(sid),))


# Comment headers written by Bambu Studio, OrcaSlicer, PrusaSlicer and Cura; first match wins.
GCODE_HEADER = {
    "slicer_name": [r"^; generated by (\S+) v?([\d.]+)", r"^; (BambuStudio) ([\d.]+)", r"^;Generated with (\S+) ([\d.]+)"],
    "estimated_time": [
        r"total estimated time: ([^;\n]+)",
        r"^; estimated printing time \(normal mode\) = (.+)$",
        r"^;TIME:(\d+)$",
    ],
    "filament_grams": [r"^; total filament (?:used|weight) \[g\] ?[:=] ?([\d.]+)", r"^; filament used \[g\] = ([\d.]+)"],
    "layer_height": [r"^; layer_height = ([\d.]+)", r"^;Layer height: ([\d.]+)"],
    "material": [r"^; filament_type = ([^;\n]+)"],
    "printer_model": [r"^; printer_model = (.+)$"],
}


def parse_gcode_header(path: Path) -> dict:
    # Slicers put the summary at the top (Bambu, Cura) or the bottom (Prusa, Orca); skip the moves in between.
    with path.open("rb") as f:
        text = f.read(512 * 1024)
        f.seek(max(f.tell(), path.stat().st_size - 512 * 1024))
        text = (text + b"\n" + f.read()).decode("utf-8", "replace").replace("\r", "")
    out = {}
    for key, patterns in GCODE_HEADER.items():
        for pat in patterns:
            if m := re.search(pat, text, re.M):
                out[key] = " ".join(m.groups()).strip()
                break
    if (t := out.get("estimated_time", "")).isdigit():  # Cura: seconds
        out["estimated_time"] = f"{int(t) // 3600}h {int(t) % 3600 // 60}m"
    elif t:
        out["estimated_time"] = re.sub(r"(\d+m) \d+s$", r"\1", t)  # "1h 22m 3s" -> "1h 22m"
    for key in ("filament_grams", "layer_height"):
        if key in out:
            out[key] = float(out[key])
    return out


def get_gcode(conn: sqlite3.Connection, gid: uuid.UUID | str) -> sqlite3.Row:
    row = conn.execute(
        """SELECT g.*, p.brand || ' ' || p.model AS printer FROM model_gcodes g
        LEFT JOIN printers p ON p.id = g.printer_id WHERE g.id = ?""",
        (str(gid),),
    ).fetchone()
    if not row:
        raise HTTPException(404, "G-code not found.")
    return row


@app.get("/api/models/{mid}/gcodes")
def list_gcodes(mid: uuid.UUID):
    with closing(db()) as conn:
        get_row(conn, mid)
        rows = conn.execute(
            """SELECT g.*, p.brand || ' ' || p.model AS printer FROM model_gcodes g
            LEFT JOIN printers p ON p.id = g.printer_id WHERE g.model_id = ?
            ORDER BY g.printed_at DESC, g.created_at DESC""",
            (str(mid),),
        )
        return [dict(r) for r in rows]


@app.post("/api/models/{mid}/gcodes", status_code=201)
def upload_gcode(
    mid: uuid.UUID,
    file: UploadFile = File(...),
    label: str = Form(""),
    printer_id: int | None = Form(None),
    printed_at: str = Form(""),
    notes: str = Form(""),
):
    original = Path(file.filename or "").name
    if Path(original).suffix.lower() != ".gcode":
        raise HTTPException(400, "Unsupported format. Please upload a .gcode file.")
    try:
        printed = date.fromisoformat(printed_at) if printed_at else date.today()
    except ValueError:
        raise HTTPException(400, "Invalid print date.")
    with closing(db()) as conn:
        get_row(conn, mid)
        if printer_id is not None and not conn.execute("SELECT 1 FROM printers WHERE id = ?", (printer_id,)).fetchone():
            raise HTTPException(400, "Unknown printer.")
    gid = str(uuid.uuid4())
    path = gcode_path(f"{gid}.gcode")
    try:
        size = save(file, path, MAX_UPLOAD)
        if size == 0 or b"\0" in path.open("rb").read(4096):
            raise HTTPException(400, "Invalid G-code file (plain-text .gcode expected).")
        meta = parse_gcode_header(path)
        with closing(db()) as conn, conn:
            if printer_id is None and (name := meta.pop("printer_model", None)):
                hit = conn.execute("SELECT id FROM printers WHERE brand || ' ' || model = ?", (name,)).fetchone()
                printer_id = hit and hit["id"]
            meta.pop("printer_model", None)
            row = {
                "id": gid,
                "model_id": str(mid),
                "printer_id": printer_id,
                "label": (label.strip() or Path(original).stem)[:200],
                "original_filename": original,
                "stored_filename": path.name,
                "size_bytes": size,
                **dict.fromkeys(("material", "layer_height", "estimated_time", "filament_grams", "slicer_name")),
                **meta,
                "notes": notes.strip()[:2000],
                "printed_at": printed.isoformat(),
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
            conn.execute(f"INSERT INTO model_gcodes ({', '.join(row)}) VALUES ({', '.join(':' + k for k in row)})", row)
            return dict(get_gcode(conn, gid))
    except BaseException:
        path.unlink(missing_ok=True)
        raise


@app.get("/api/gcodes/{gid}/file")
def download_gcode(gid: uuid.UUID):
    with closing(db()) as conn:
        row = get_gcode(conn, gid)
    return FileResponse(
        gcode_path(row["stored_filename"]), filename=row["original_filename"], media_type="application/octet-stream"
    )


@app.delete("/api/gcodes/{gid}", status_code=204)
def delete_gcode(gid: uuid.UUID):
    with closing(db()) as conn:
        row = get_gcode(conn, gid)
        delete_atomic(conn, [gcode_path(row["stored_filename"])], [("DELETE FROM model_gcodes WHERE id = ?", (row["id"],))])


if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="frontend")
