"""MeshShelf API: local catalog of .stl/.3mf files stored on disk + SQLite."""
import json
import os
import re
import shutil
import sqlite3
import struct
import tempfile
import uuid
import zipfile
import zlib
from contextlib import asynccontextmanager, closing
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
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


def db(root: Path | None = None) -> sqlite3.Connection:
    conn = sqlite3.connect((root or DATA_DIR) / "catalog.db")
    conn.row_factory = sqlite3.Row
    return conn


def model_path(mid: str, fmt: str) -> Path:
    return DATA_DIR / "models" / f"{mid}.{fmt}"


def thumb_path(mid: str) -> Path:
    # Safari cannot encode WebP, so models added from an iPhone have a PNG.
    png = DATA_DIR / "thumbnails" / f"{mid}.png"
    return png if png.exists() else png.with_suffix(".webp")


def model_out(row) -> dict:
    # Goes in the thumbnail URL, so browsers drop the cached image when it is replaced.
    try:
        version = thumb_path(row["id"]).stat().st_mtime_ns // 1_000_000
    except FileNotFoundError:
        version = 0
    return {**dict(row), "thumb_version": version}


def gcode_path(stored_filename: str) -> Path:
    return DATA_DIR / "gcodes" / stored_filename


def init_storage(root: Path | None = None) -> None:
    root = root or DATA_DIR
    for name in ("models", "thumbnails", "gcodes"):
        (root / name).mkdir(parents=True, exist_ok=True)
    with closing(db(root)) as conn, conn:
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
            """CREATE TABLE IF NOT EXISTS folders (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE COLLATE NOCASE,
                created_at TEXT NOT NULL)"""
        )
        if "folder_id" not in [c["name"] for c in conn.execute("PRAGMA table_info(models)")]:
            conn.execute("ALTER TABLE models ADD COLUMN folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL")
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
        # Only the inputs are stored; the price is derived in the browser (frontend/src/lib/cost.ts).
        conn.execute(
            """CREATE TABLE IF NOT EXISTS model_costs (
                id TEXT PRIMARY KEY,
                model_id TEXT NOT NULL,
                gcode_id TEXT,
                label TEXT NOT NULL,
                weight_g REAL NOT NULL,
                filament_price_kg REAL NOT NULL,
                hours REAL NOT NULL,
                power_w REAL NOT NULL,
                energy_kwh_price REAL NOT NULL,
                failure_pct REAL NOT NULL,
                margin_pct REAL NOT NULL,
                wear_per_hour REAL NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (model_id) REFERENCES models(id) ON DELETE CASCADE,
                FOREIGN KEY (gcode_id) REFERENCES model_gcodes(id) ON DELETE SET NULL)"""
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


def save_thumb(upload: UploadFile, mid: str) -> None:
    """Validate the image before it replaces the current thumbnail, which is kept if anything fails."""
    webp = DATA_DIR / "thumbnails" / f"{mid}.webp"
    png = webp.with_suffix(".png")
    tmp = webp.with_name(f"{uuid.uuid4()}.uploading")
    try:
        save(upload, tmp, MAX_THUMB)
        with tmp.open("rb") as f:
            head = f.read(12)
        if head[:8] == b"\x89PNG\r\n\x1a\n":
            new, old = png, webp
        elif head[:4] == b"RIFF" and head[8:12] == b"WEBP":
            new, old = webp, png
        else:
            raise HTTPException(400, "Invalid thumbnail (WebP or PNG expected).")
        tmp.replace(new)
        old.unlink(missing_ok=True)
    finally:
        tmp.unlink(missing_ok=True)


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
def list_models(folder_id: str | None = None):
    # folder_id: a folder id, or "uncategorized" for models outside any folder.
    where, args = ("", ())
    if folder_id == "uncategorized":
        where = "WHERE folder_id IS NULL"
    elif folder_id:
        where, args = "WHERE folder_id = ?", (folder_id,)
    with closing(db()) as conn:
        return [model_out(r) for r in conn.execute(f"SELECT * FROM models {where} ORDER BY created_at DESC", args)]


@app.post("/api/models", status_code=201)
def create_model(
    file: UploadFile = File(...), thumbnail: UploadFile = File(...), name: str = Form(""), folder_id: str = Form("")
):
    original = Path(file.filename or "").name
    fmt = Path(original).suffix.lower().lstrip(".")
    if fmt not in FORMATS:
        raise HTTPException(400, "Unsupported format. Please upload an .STL or .3MF file.")
    if folder_id:
        with closing(db()) as conn:
            get_folder(conn, folder_id, 400)
    mid = str(uuid.uuid4())
    mpath = model_path(mid, fmt)
    try:
        size = save(file, mpath, MAX_UPLOAD)
        if not valid_model(mpath, fmt, size):
            raise HTTPException(400, f"Invalid or corrupted .{fmt.upper()} file.")
        save_thumb(thumbnail, mid)
        row = {
            "id": mid,
            "name": (name.strip() or Path(original).stem)[:200],
            "original_filename": original,
            "format": fmt,
            "size_bytes": size,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "folder_id": folder_id or None,
        }
        with closing(db()) as conn, conn:
            conn.execute(
                """INSERT INTO models (id, name, original_filename, format, size_bytes, created_at, folder_id)
                VALUES (:id, :name, :original_filename, :format, :size_bytes, :created_at, :folder_id)""",
                row,
            )
        return model_out(row)
    except BaseException:
        mpath.unlink(missing_ok=True)
        thumb_path(mid).unlink(missing_ok=True)
        raise


@app.get("/api/models/{mid}")
def get_model(mid: uuid.UUID):
    with closing(db()) as conn:
        return model_out(get_row(conn, mid))


class ModelUpdate(BaseModel):
    name: str | None = None
    folder_id: str | None = None  # null moves the model out of its folder


@app.patch("/api/models/{mid}")
def update_model(mid: uuid.UUID, body: ModelUpdate):
    sent = body.model_fields_set
    name = (body.name or "").strip()[:200]
    if "name" in sent and not name:
        raise HTTPException(400, "Name cannot be empty.")
    with closing(db()) as conn, conn:
        get_row(conn, mid)
        if "folder_id" in sent and body.folder_id is not None:
            get_folder(conn, body.folder_id)
        if "name" in sent:
            conn.execute("UPDATE models SET name = ? WHERE id = ?", (name, str(mid)))
        if "folder_id" in sent:
            conn.execute("UPDATE models SET folder_id = ? WHERE id = ?", (body.folder_id, str(mid)))
        return model_out(get_row(conn, mid))


def get_folder(conn: sqlite3.Connection, fid: str, status: int = 404) -> sqlite3.Row:
    row = conn.execute(
        """SELECT f.*, (SELECT COUNT(*) FROM models m WHERE m.folder_id = f.id) AS model_count
        FROM folders f WHERE f.id = ?""",
        (str(fid),),
    ).fetchone()
    if not row:
        raise HTTPException(status, "Folder not found." if status == 404 else "Unknown folder.")
    return row


class FolderName(BaseModel):
    name: str = Field(min_length=1, max_length=100)

    @field_validator("name", mode="before")
    @classmethod
    def strip(cls, v):
        return v.strip() if isinstance(v, str) else v


@app.get("/api/folders")
def list_folders():
    with closing(db()) as conn:
        folders = conn.execute(
            """SELECT f.*, (SELECT COUNT(*) FROM models m WHERE m.folder_id = f.id) AS model_count
            FROM folders f ORDER BY f.name COLLATE NOCASE"""
        )
        total, loose = conn.execute("SELECT COUNT(*), COUNT(*) - COUNT(folder_id) FROM models").fetchone()
        return {"folders": [dict(f) for f in folders], "total_models": total, "uncategorized_models": loose}


@app.post("/api/folders", status_code=201)
def create_folder(body: FolderName):
    fid = str(uuid.uuid4())
    try:
        with closing(db()) as conn, conn:
            conn.execute(
                "INSERT INTO folders VALUES (?, ?, ?)", (fid, body.name, datetime.now(timezone.utc).isoformat())
            )
            return dict(get_folder(conn, fid))
    except sqlite3.IntegrityError:
        raise HTTPException(409, "A folder with this name already exists.")


@app.patch("/api/folders/{fid}")
def rename_folder(fid: uuid.UUID, body: FolderName):
    try:
        with closing(db()) as conn, conn:
            get_folder(conn, fid)
            conn.execute("UPDATE folders SET name = ? WHERE id = ?", (body.name, str(fid)))
            return dict(get_folder(conn, fid))
    except sqlite3.IntegrityError:
        raise HTTPException(409, "A folder with this name already exists.")


@app.delete("/api/folders/{fid}", status_code=204)
def delete_folder(fid: uuid.UUID):
    # Models are only unassigned; their files and G-codes are never touched.
    with closing(db()) as conn, conn:
        get_folder(conn, fid)
        conn.execute("UPDATE models SET folder_id = NULL WHERE folder_id = ?", (str(fid),))
        conn.execute("DELETE FROM folders WHERE id = ?", (str(fid),))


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
                ("DELETE FROM model_costs WHERE model_id = ?", (row["id"],)),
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
    path = thumb_path(row["id"])
    return FileResponse(path, media_type=f"image/{path.suffix[1:]}")


@app.put("/api/models/{mid}/thumbnail")
def replace_thumbnail(mid: uuid.UUID, thumbnail: UploadFile = File(...)):
    with closing(db()) as conn:
        row = get_row(conn, mid)
    save_thumb(thumbnail, row["id"])
    return model_out(row)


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
        delete_atomic(
            conn,
            [gcode_path(row["stored_filename"])],
            [
                ("UPDATE model_costs SET gcode_id = NULL WHERE gcode_id = ?", (row["id"],)),
                ("DELETE FROM model_gcodes WHERE id = ?", (row["id"],)),
            ],
        )


@app.get("/api/gcodes")
def list_all_gcodes():
    """Every G-code with its model name, for the calculator's quick fill."""
    with closing(db()) as conn:
        rows = conn.execute(
            """SELECT g.id, g.model_id, g.label, g.filament_grams, g.estimated_time, m.name AS model_name
            FROM model_gcodes g JOIN models m ON m.id = g.model_id ORDER BY m.name, g.printed_at DESC"""
        )
        return [dict(r) for r in rows]


class CostInput(BaseModel):
    label: str = Field(min_length=1, max_length=100)
    gcode_id: uuid.UUID | None = None
    weight_g: float = Field(gt=0, le=100000)
    filament_price_kg: float = Field(ge=0, le=100000)
    hours: float = Field(gt=0, le=10000)
    power_w: float = Field(ge=0, le=100000)
    energy_kwh_price: float = Field(ge=0, le=1000)
    failure_pct: float = Field(ge=0, le=1000)
    margin_pct: float = Field(ge=0, lt=100)  # margin is on cost, but 100%+ would make "real margin" meaningless
    wear_per_hour: float = Field(ge=0, le=100000)

    @field_validator("label", mode="before")
    @classmethod
    def strip(cls, v):
        return v.strip() if isinstance(v, str) else v


@app.get("/api/models/{mid}/costs")
def list_costs(mid: uuid.UUID):
    with closing(db()) as conn:
        get_row(conn, mid)
        rows = conn.execute("SELECT * FROM model_costs WHERE model_id = ? ORDER BY created_at DESC", (str(mid),))
        return [dict(r) for r in rows]


@app.post("/api/models/{mid}/costs", status_code=201)
def create_cost(mid: uuid.UUID, body: CostInput):
    row = {
        "id": str(uuid.uuid4()),
        "model_id": str(mid),
        **body.model_dump(mode="json"),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    with closing(db()) as conn, conn:
        get_row(conn, mid)
        if row["gcode_id"] and not conn.execute(
            "SELECT 1 FROM model_gcodes WHERE id = ? AND model_id = ?", (row["gcode_id"], row["model_id"])
        ).fetchone():
            raise HTTPException(400, "That G-code does not belong to this model.")
        conn.execute(f"INSERT INTO model_costs ({', '.join(row)}) VALUES ({', '.join(':' + k for k in row)})", row)
    return row


@app.delete("/api/costs/{cid}", status_code=204)
def delete_cost(cid: uuid.UUID):
    with closing(db()) as conn, conn:
        if not conn.execute("DELETE FROM model_costs WHERE id = ?", (str(cid),)).rowcount:
            raise HTTPException(404, "Saved cost not found.")


# Parents before children. The .zip has the same layout as DATA_DIR, so it can also be unzipped there by hand.
BACKUP_TABLES = ("folders", "models", "printers", "print_settings", "model_gcodes", "model_costs")


class ZipBuffer:
    """Write-only target for zipfile: hands over what was written so the .zip is streamed, never held whole."""

    def __init__(self):
        self.parts = []

    def write(self, data) -> int:
        self.parts.append(bytes(data))
        return len(data)

    def flush(self) -> None:
        pass

    def take(self) -> bytes:
        data = b"".join(self.parts)
        self.parts.clear()
        return data


@app.get("/api/backup")
def download_backup():
    with tempfile.TemporaryDirectory() as tmp:
        with closing(db()) as conn, closing(db(Path(tmp))) as snap:
            conn.backup(snap)  # consistent even if someone is uploading
            files = [model_path(m["id"], m["format"]) for m in snap.execute("SELECT id, format FROM models")]
            files += [thumb_path(m["id"]) for m in snap.execute("SELECT id FROM models")]
            files += [gcode_path(g["stored_filename"]) for g in snap.execute("SELECT stored_filename FROM model_gcodes")]
        catalog = (Path(tmp) / "catalog.db").read_bytes()

    def stream():
        buf = ZipBuffer()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED, compresslevel=1) as z:
            z.writestr("catalog.db", catalog)
            for p in files:
                try:
                    src = p.open("rb")
                except FileNotFoundError:  # deleted meanwhile; one lost file must not block the backup
                    continue
                with src, z.open(p.relative_to(DATA_DIR).as_posix(), "w", force_zip64=True) as dst:
                    while chunk := src.read(1 << 20):
                        dst.write(chunk)
                        yield buf.take()
        yield buf.take()

    name = f"meshshelf-backup-{date.today().isoformat()}.zip"
    return StreamingResponse(
        stream(), media_type="application/zip", headers={"Content-Disposition": f'attachment; filename="{name}"'}
    )


def is_uuid(value) -> bool:
    try:
        return str(uuid.UUID(value)) == value
    except (ValueError, TypeError, AttributeError):
        return False


def unpack_backup(z: zipfile.ZipFile, stage: Path) -> dict:
    """Rebuild a full data folder in `stage`. Rows are copied into a fresh schema, so older backups also work."""
    names = set(z.namelist())
    if "catalog.db" not in names:
        raise ValueError("no catalog")
    if sum(i.file_size for i in z.infolist()) > shutil.disk_usage(stage).free:
        raise HTTPException(507, "Not enough disk space on the server to restore this backup.")

    def extract(name: str, dest: Path) -> bool:
        if name not in names:
            return False
        with z.open(name) as src, dest.open("wb") as out:
            shutil.copyfileobj(src, out, 1 << 20)
        return True

    source = stage / "source.db"
    extract("catalog.db", source)
    init_storage(stage)
    with closing(sqlite3.connect(source)) as old, closing(db(stage)) as new, new:
        old.execute("PRAGMA trusted_schema = OFF")
        new.execute("DELETE FROM printers")  # keep the ids the G-codes point to
        for table in BACKUP_TABLES:
            known = {c[1] for c in old.execute(f"PRAGMA table_info({table})")}
            cols = [c["name"] for c in new.execute(f"PRAGMA table_info({table})") if c["name"] in known]
            if cols:
                new.executemany(
                    f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})",
                    old.execute(f"SELECT {', '.join(cols)} FROM {table}"),
                )
            elif table == "models":
                raise ValueError("not a MeshShelf catalog")
        models = new.execute("SELECT id, format FROM models").fetchall()
        gcodes = new.execute("SELECT id, stored_filename FROM model_gcodes").fetchall()
        # Same guarantees as an upload: paths only from UUIDs, links only http(s).
        if not all(is_uuid(m["id"]) and m["format"] in FORMATS for m in models):
            raise ValueError("bad model row")
        if not all(is_uuid(g["id"]) and g["stored_filename"] == f"{g['id']}.gcode" for g in gcodes):
            raise ValueError("bad G-code row")
        for s in new.execute("SELECT link FROM print_settings"):
            PrintSettings.http_only(s["link"])
    source.unlink()
    init_storage(stage)  # add printers newer than the backup

    missing = 0
    for m in models:
        name = f"models/{m['id']}.{m['format']}"
        missing += not extract(name, stage / name)
        for ext in ("webp", "png"):
            name = f"thumbnails/{m['id']}.{ext}"
            extract(name, stage / name)
    for g in gcodes:
        name = f"gcodes/{g['stored_filename']}"
        missing += not extract(name, stage / name)
    return {"models": len(models), "gcodes": len(gcodes), "missing": missing}


# PUT, not POST: browsers never send it cross-site without a CORS preflight, so another web page cannot trigger it.
@app.put("/api/backup")
def restore_backup(file: UploadFile = File(...)):
    """Replace the whole library. The current one is moved to DATA_DIR/before-restore-*, never deleted."""
    stage = DATA_DIR / f"restoring-{uuid.uuid4()}"
    stage.mkdir()
    try:
        try:
            with zipfile.ZipFile(file.file) as z:
                result = unpack_backup(z, stage)
        except (ValueError, zipfile.BadZipFile, zlib.error, EOFError, RuntimeError, sqlite3.Error):
            raise HTTPException(400, "This file is not a valid MeshShelf backup. Nothing was changed.")
        keep = DATA_DIR / f"before-restore-{datetime.now():%Y%m%d-%H%M%S-%f}"
        keep.mkdir()
        moved = []
        # shortcut: an upload running during these renames can lose its file, add a lock if several people use the app
        try:
            for name in ("catalog.db", "models", "thumbnails", "gcodes"):
                for src, dst in ((DATA_DIR / name, keep / name), (stage / name, DATA_DIR / name)):
                    src.rename(dst)
                    moved.append((src, dst))
        except BaseException:
            for src, dst in reversed(moved):
                dst.rename(src)
            raise
        return {**result, "previous": keep.name}
    finally:
        shutil.rmtree(stage, ignore_errors=True)


if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="frontend")
