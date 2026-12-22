import io
import os
import sqlite3
import struct
import uuid
import zipfile

import pytest
from fastapi.testclient import TestClient

import app as appmod

STL = b"\0" * 80 + struct.pack("<I", 1) + b"\0" * 50  # binary STL, 1 triangle
PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 16
WEBP = b"RIFF\x10\x00\x00\x00WEBPVP8 " + b"\0" * 8


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(appmod, "DATA_DIR", tmp_path)
    with TestClient(appmod.app) as c:
        yield c


def files_on_disk(tmp_path):
    return sorted(p.name for p in tmp_path.rglob("*") if p.is_file() and p.name != "catalog.db")


def upload(client, name="peca.stl", data=STL, thumb=WEBP, title=""):
    return client.post(
        "/api/models",
        files={"file": (name, data), "thumbnail": ("t.webp", thumb, "image/webp")},
        data={"name": title},
    )


def test_upload_list_download_rename_delete(client, tmp_path):
    r = upload(client, name="../../etc/Suporte ESP32.STL")
    assert r.status_code == 201, r.text
    m = r.json()
    assert m["format"] == "stl" and m["size_bytes"] == len(STL)
    assert m["name"] == "Suporte ESP32" and m["original_filename"] == "Suporte ESP32.STL"
    assert files_on_disk(tmp_path) == sorted([f"{m['id']}.stl", f"{m['id']}.webp"])

    assert [x["id"] for x in client.get("/api/models").json()] == [m["id"]]
    d = client.get(f"/api/models/{m['id']}/file")
    assert d.content == STL and "Suporte%20ESP32.STL" in d.headers["content-disposition"]
    assert client.get(f"/api/models/{m['id']}/thumbnail").content == WEBP

    assert client.patch(f"/api/models/{m['id']}", json={"name": " Novo "}).json()["name"] == "Novo"
    assert client.patch(f"/api/models/{m['id']}", json={"name": "  "}).status_code == 400

    assert client.delete(f"/api/models/{m['id']}").status_code == 204
    assert client.get("/api/models").json() == []
    assert files_on_disk(tmp_path) == []
    assert client.delete(f"/api/models/{m['id']}").status_code == 404


@pytest.mark.parametrize(
    "kwargs,status",
    [
        ({"name": "x.obj"}, 400),  # wrong extension
        ({"data": STL[:-1]}, 400),  # truncated binary STL
        ({"name": "x.3mf"}, 400),  # 3MF that is not a ZIP
        ({"thumb": b"not a webp"}, 400),  # bad thumbnail must not leave the model file behind
    ],
)
def test_rejects_invalid_upload_without_orphans(client, tmp_path, kwargs, status):
    assert upload(client, **kwargs).status_code == status
    assert files_on_disk(tmp_path) == []
    assert client.get("/api/models").json() == []


def test_ascii_stl_and_bad_id(client):
    assert upload(client, data=b"solid cube\nendsolid cube\n").status_code == 201
    assert client.get("/api/models/../../etc/passwd").status_code == 404
    assert client.get("/api/models/not-a-uuid/file").status_code == 422


SETTINGS = {
    "printer": " Bambu Lab P1S ", "material": "PETG", "nozzle_mm": 0.4, "layer_mm": 0.2, "infill_pct": 20,
    "supports": "Tree (auto)", "nozzle_temp": 240, "bed_temp": 80, "notes": "5 mm brim",
    "link": "https://makerworld.com/en/models/48213",
}


def test_print_settings_crud_and_cascade(client):
    mid = upload(client).json()["id"]
    url = f"/api/models/{mid}/print-settings"
    r = client.post(url, json=SETTINGS)
    assert r.status_code == 201, r.text
    s = r.json()
    assert s["printer"] == "Bambu Lab P1S" and s["model_id"] == mid
    assert [x["id"] for x in client.get(url).json()] == [s["id"]]

    r = client.put(f"{url}/{s['id']}", json={**SETTINGS, "infill_pct": 15, "link": ""})
    assert r.json()["infill_pct"] == 15 and r.json()["link"] == "" and r.json()["created_at"] == s["created_at"]

    other = upload(client).json()["id"]  # a setting is only reachable through its own model
    assert client.put(f"/api/models/{other}/print-settings/{s['id']}", json=SETTINGS).status_code == 404

    assert client.delete(f"{url}/{s['id']}").status_code == 204
    assert client.get(url).json() == []

    client.post(url, json=SETTINGS)
    assert client.delete(f"/api/models/{mid}").status_code == 204
    with appmod.db() as conn:
        assert conn.execute("SELECT COUNT(*) FROM print_settings").fetchone()[0] == 0
    assert client.get(url).status_code == 404


@pytest.mark.parametrize(
    "patch",
    [
        {"link": "javascript:alert(1)"},
        {"link": "makerworld.com/x"},
        {"printer": "  "},
        {"printer": "Unknown 3000"},
        {"infill_pct": 101},
        {"nozzle_mm": 0},
    ],
)
def test_print_settings_validation(client, patch):
    mid = upload(client).json()["id"]
    assert client.post(f"/api/models/{mid}/print-settings", json={**SETTINGS, **patch}).status_code == 422


def test_printers_list(client):
    printers = client.get("/api/printers").json()
    assert any(p["brand"] == "Bambu Lab" and p["model"] == "P1S" for p in printers)


BAMBU = b"""; HEADER_BLOCK_START
; BambuStudio 01.09.00.70
; model printing time: 2h 10m 4s; total estimated time: 2h 14m 9s
; total filament weight [g] : 38.12
; HEADER_BLOCK_END
; CONFIG_BLOCK_START
; filament_type = PETG;PLA
; layer_height = 0.2
; printer_model = Bambu Lab P1S
; CONFIG_BLOCK_END
G1 X10 Y10
"""
PRUSA = b"G28\n" + b"G1 X1 Y1\n" * 100_000 + b"""; filament used [g] = 34.12
; estimated printing time (normal mode) = 1h 22m 3s
; generated by PrusaSlicer 2.7.1+linux-x64-GTK3 on 2026-10-28 at 10:00:00 UTC
; filament_type = PLA
; layer_height = 0.28
; printer_model = MK4
"""


def test_parse_gcode_header(tmp_path):
    (tmp_path / "a.gcode").write_bytes(BAMBU)
    (tmp_path / "b.gcode").write_bytes(PRUSA)
    (tmp_path / "c.gcode").write_bytes(b";FLAVOR:Marlin\n;TIME:4920\n;Layer height: 0.2\n;Generated with Cura_SteamEngine 5.6.0\n")
    assert appmod.parse_gcode_header(tmp_path / "a.gcode") == {
        "slicer_name": "BambuStudio 01.09.00.70", "estimated_time": "2h 14m", "filament_grams": 38.12,
        "layer_height": 0.2, "material": "PETG", "printer_model": "Bambu Lab P1S",
    }
    assert appmod.parse_gcode_header(tmp_path / "b.gcode") == {
        "slicer_name": "PrusaSlicer 2.7.1", "estimated_time": "1h 22m", "filament_grams": 34.12,
        "layer_height": 0.28, "material": "PLA", "printer_model": "MK4",
    }
    assert appmod.parse_gcode_header(tmp_path / "c.gcode") == {
        "slicer_name": "Cura_SteamEngine 5.6.0", "estimated_time": "1h 22m", "layer_height": 0.2,
    }


def test_gcodes_upload_download_delete_and_cascade(client, tmp_path):
    mid = upload(client).json()["id"]
    url = f"/api/models/{mid}/gcodes"
    r = client.post(url, files={"file": ("../x/p1s_petg.gcode", BAMBU)}, data={"notes": " 5 mm brim "})
    assert r.status_code == 201, r.text
    g = r.json()
    assert g["printer"] == "Bambu Lab P1S" and g["label"] == "p1s_petg" and g["material"] == "PETG"
    assert g["original_filename"] == "p1s_petg.gcode" and g["notes"] == "5 mm brim" and len(g["printed_at"]) == 10
    printers = client.get("/api/printers").json()
    mk4 = next(p["id"] for p in printers if p["model"] == "MK4S")
    r = client.post(url, files={"file": ("b.gcode", PRUSA)}, data={"printer_id": mk4, "printed_at": "2026-10-28"})
    assert r.json()["printer"] == "Prusa MK4S" and r.json()["filament_grams"] == 34.12
    assert [x["id"] for x in client.get(url).json()][0] == g["id"]
    d = client.get(f"/api/gcodes/{g['id']}/file")
    assert d.content == BAMBU and "p1s_petg.gcode" in d.headers["content-disposition"]

    assert client.delete(f"/api/gcodes/{g['id']}").status_code == 204
    assert len(list((tmp_path / "gcodes").iterdir())) == 1 and len(client.get(url).json()) == 1
    assert client.delete(f"/api/gcodes/{g['id']}").status_code == 404

    assert client.delete(f"/api/models/{mid}").status_code == 204
    assert files_on_disk(tmp_path) == []
    with appmod.db() as conn:
        assert conn.execute("SELECT COUNT(*) FROM model_gcodes").fetchone()[0] == 0


@pytest.mark.parametrize(
    "name,data,form",
    [
        ("a.stl", BAMBU, {}),
        ("a.gcode", b"\0\1\2binary", {}),
        ("a.gcode", b"", {}),
        ("a.gcode", BAMBU, {"printer_id": "99999"}),
        ("a.gcode", BAMBU, {"printed_at": "yesterday"}),
    ],
)
def test_gcode_rejects_without_orphans(client, tmp_path, name, data, form):
    mid = upload(client).json()["id"]
    r = client.post(f"/api/models/{mid}/gcodes", files={"file": (name, data)}, data=form)
    assert r.status_code == 400, r.text
    assert list((tmp_path / "gcodes").iterdir()) == []


def test_folders_flat_move_filter_and_delete(client, tmp_path):
    a, b = upload(client, title="A").json(), upload(client, title="B").json()
    assert a["folder_id"] is None
    f = client.post("/api/folders", json={"name": "  Gridfinity ", "parent_id": "x"})
    assert f.status_code == 201 and f.json()["name"] == "Gridfinity" and "parent_id" not in f.json()
    fid = f.json()["id"]
    assert client.post("/api/folders", json={"name": "gridFINITY"}).status_code == 409  # case-insensitive
    assert client.post("/api/folders", json={"name": "  "}).status_code == 422
    other = client.post("/api/folders", json={"name": "Aaa"}).json()["id"]
    assert client.patch(f"/api/folders/{other}", json={"name": "GRIDFINITY"}).status_code == 409
    assert client.patch(f"/api/folders/{other}", json={"name": "Caixas"}).json()["name"] == "Caixas"

    r = client.patch(f"/api/models/{a['id']}", json={"folder_id": fid})
    assert r.json()["folder_id"] == fid and r.json()["name"] == "A"
    assert client.patch(f"/api/models/{b['id']}", json={"folder_id": str(uuid.uuid4())}).status_code == 404
    assert client.patch(f"/api/models/{b['id']}", json={"name": "B2"}).json()["folder_id"] is None
    got = client.get("/api/folders").json()
    assert [f["name"] for f in got["folders"]] == ["Caixas", "Gridfinity"]
    assert got["total_models"] == 2 and got["uncategorized_models"] == 1
    assert {f["name"]: f["model_count"] for f in got["folders"]} == {"Caixas": 0, "Gridfinity": 1}
    assert [m["id"] for m in client.get(f"/api/models?folder_id={fid}").json()] == [a["id"]]
    assert [m["id"] for m in client.get("/api/models?folder_id=uncategorized").json()] == [b["id"]]
    assert len(client.get("/api/models").json()) == 2

    assert client.patch(f"/api/models/{a['id']}", json={"folder_id": None}).json()["folder_id"] is None
    client.patch(f"/api/models/{a['id']}", json={"folder_id": fid})
    files = files_on_disk(tmp_path)
    assert client.delete(f"/api/folders/{fid}").status_code == 204
    assert client.get(f"/api/models/{a['id']}").json()["folder_id"] is None and files_on_disk(tmp_path) == files
    assert client.delete(f"/api/folders/{fid}").status_code == 404

    assert upload(client).status_code == 201
    r = client.post("/api/models", files={"file": ("x.stl", STL), "thumbnail": ("t.webp", WEBP)}, data={"folder_id": other})
    assert r.json()["folder_id"] == other
    r = client.post("/api/models", files={"file": ("x.stl", STL), "thumbnail": ("t.webp", WEBP)}, data={"folder_id": "nope"})
    assert r.status_code == 400 and len(client.get("/api/models").json()) == 4


COST = dict(label=" PLA - unit sale ", weight_g=11.09, filament_price_kg=100, hours=1, power_w=250,
            energy_kwh_price=0.85, failure_pct=10, margin_pct=30, wear_per_hour=2.5)


def test_costs_attach_validate_and_cascade(client):
    mid = upload(client).json()["id"]
    other = upload(client, name="b.stl").json()["id"]
    g = client.post(f"/api/models/{other}/gcodes", files={"file": ("a.gcode", b"; x\nG1 X1\n")}, data={"label": "g"}).json()

    r = client.post(f"/api/models/{mid}/costs", json=COST)
    assert r.status_code == 201 and r.json()["label"] == "PLA - unit sale"
    assert client.post(f"/api/models/{mid}/costs", json={**COST, "gcode_id": g["id"]}).status_code == 400
    assert client.post(f"/api/models/{mid}/costs", json={**COST, "weight_g": 0}).status_code == 422
    assert client.post(f"/api/models/{mid}/costs", json={**COST, "margin_pct": 100}).status_code == 422
    assert client.post(f"/api/models/{uuid.uuid4()}/costs", json=COST).status_code == 404

    ok = client.post(f"/api/models/{other}/costs", json={**COST, "gcode_id": g["id"]}).json()
    assert [c["id"] for c in client.get(f"/api/models/{mid}/costs").json()] == [r.json()["id"]]
    assert client.get("/api/gcodes").json()[0]["model_name"] == "b"

    client.delete(f"/api/gcodes/{g['id']}")  # the cost survives, unlinked
    assert client.get(f"/api/models/{other}/costs").json()[0]["gcode_id"] is None
    assert client.delete(f"/api/costs/{ok['id']}").status_code == 204
    assert client.delete(f"/api/costs/{ok['id']}").status_code == 404
    client.delete(f"/api/models/{mid}")
    assert client.get(f"/api/models/{mid}/costs").status_code == 404


def test_replace_thumbnail(client, tmp_path):
    m = upload(client).json()
    url = f"/api/models/{m['id']}/thumbnail"
    put = lambda data, u=url: client.put(u, files={"thumbnail": ("t", data)})
    old = tmp_path / "thumbnails" / f"{m['id']}.webp"
    os.utime(old, (1, 1))

    # WebP -> PNG -> WebP: only the newest one is left, and the version in the URL changes.
    r = put(PNG)
    assert r.status_code == 200 and r.json()["thumb_version"] > 1000
    assert client.get("/api/models").json() == [r.json()] and client.get(f"/api/models/{m['id']}").json() == r.json()
    assert client.get(url).content == PNG and client.get(url).headers["content-type"] == "image/png"
    assert files_on_disk(tmp_path) == sorted([f"{m['id']}.stl", f"{m['id']}.png"])
    new = WEBP + b"new"
    assert put(new).status_code == 200 and client.get(url).content == new
    assert files_on_disk(tmp_path) == sorted([f"{m['id']}.stl", f"{m['id']}.webp"])

    # A rejected image keeps the current one and leaves nothing behind.
    assert put(b"<svg/>").status_code == 400
    assert put(PNG + b"\0" * appmod.MAX_THUMB).status_code == 413
    assert client.get(url).content == new
    assert files_on_disk(tmp_path) == sorted([f"{m['id']}.stl", f"{m['id']}.webp"])
    assert put(PNG, f"/api/models/{uuid.uuid4()}/thumbnail").status_code == 404


def test_png_thumbnail_from_safari(client, tmp_path):
    m = upload(client, thumb=PNG).json()
    r = client.get(f"/api/models/{m['id']}/thumbnail")
    assert r.content == PNG and r.headers["content-type"] == "image/png"
    assert files_on_disk(tmp_path) == sorted([f"{m['id']}.stl", f"{m['id']}.png"])
    assert client.delete(f"/api/models/{m['id']}").status_code == 204
    assert files_on_disk(tmp_path) == []


def restore(client, data):
    return client.put("/api/backup", files={"file": ("backup.zip", data)})


def rezip(data, edit=None, drop=()):
    """Copy of a backup with SQL applied to its catalog and/or entries dropped."""
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as src, zipfile.ZipFile(out, "w") as dst:
        for name in src.namelist():
            body = src.read(name)
            if name == "catalog.db" and edit:
                conn = sqlite3.connect(":memory:")
                conn.deserialize(body)
                conn.execute(edit)
                conn.commit()
                body = conn.serialize()
            if not name.startswith(tuple(drop)):
                dst.writestr(name, body)
    return out.getvalue()


def snapshot(client):
    models = client.get("/api/models").json()
    per_model = [
        [client.get(f"/api/models/{m['id']}/{x}").json() for x in ("gcodes", "costs", "print-settings")] for m in models
    ]
    for m in models:
        del m["thumb_version"]  # restored files are new, so this changes on purpose
    return models, client.get("/api/folders").json(), per_model


def full_library(client):
    fid = client.post("/api/folders", json={"name": "Caixas"}).json()["id"]
    a, b = upload(client, title="A").json(), upload(client, title="B", thumb=PNG).json()
    client.patch(f"/api/models/{a['id']}", json={"folder_id": fid})
    printer = client.get("/api/printers").json()[3]["id"]
    g = client.post(
        f"/api/models/{a['id']}/gcodes", files={"file": ("a.gcode", b"G1 X1\n" * 9)}, data={"printer_id": printer}
    ).json()
    assert client.post(f"/api/models/{a['id']}/costs", json={**COST, "gcode_id": g["id"]}).status_code == 201
    assert client.post(f"/api/models/{a['id']}/print-settings", json=SETTINGS).status_code == 201
    return a, b, g


def test_backup_restore_round_trip(client, tmp_path):
    a, b, g = full_library(client)
    before, disk = snapshot(client), files_on_disk(tmp_path)
    r = client.get("/api/backup")
    assert r.status_code == 200 and ".zip" in r.headers["content-disposition"]
    assert zipfile.ZipFile(io.BytesIO(r.content)).testzip() is None

    client.delete(f"/api/models/{a['id']}")
    extra = upload(client, title="Only in the replaced library").json()
    res = restore(client, r.content)
    assert res.status_code == 200, res.text
    assert {k: res.json()[k] for k in ("models", "gcodes", "missing")} == {"models": 2, "gcodes": 1, "missing": 0}
    assert snapshot(client) == before
    assert client.get(f"/api/models/{a['id']}/file").content == STL
    assert client.get(f"/api/models/{b['id']}/thumbnail").content == PNG
    assert client.get(f"/api/gcodes/{g['id']}/file").content == b"G1 X1\n" * 9
    # The replaced library is kept whole, and no staging folder is left.
    previous = tmp_path / res.json()["previous"]
    assert (previous / "models" / f"{extra['id']}.stl").read_bytes() == STL and (previous / "catalog.db").exists()
    live = [p.name for d in ("models", "thumbnails", "gcodes") for p in (tmp_path / d).iterdir()]
    assert sorted(live) == disk
    assert sorted(p.name for p in tmp_path.iterdir()) == sorted(
        ["catalog.db", "models", "thumbnails", "gcodes", previous.name]
    )
    assert upload(client).status_code == 201


def test_restore_older_or_incomplete_backup(client):
    a, _, _ = full_library(client)
    data = client.get("/api/backup").content
    assert restore(client, rezip(data, "DROP TABLE model_costs")).status_code == 200
    assert client.get(f"/api/models/{a['id']}/costs").json() == []
    assert restore(client, rezip(data, drop=["gcodes/"])).json()["missing"] == 1


@pytest.mark.parametrize(
    "broken",
    [
        lambda d: b"not a zip",
        lambda d: d[: len(d) // 2],
        lambda d: rezip(d, drop=["catalog.db"]),
        lambda d: rezip(d, "DROP TABLE models"),
        lambda d: rezip(d, "UPDATE models SET id = '../../' || id"),
        lambda d: rezip(d, "UPDATE models SET format = 'html'"),
        lambda d: rezip(d, "UPDATE model_gcodes SET stored_filename = '../catalog.db'"),
        lambda d: rezip(d, "UPDATE print_settings SET link = 'javascript:alert(1)'"),
    ],
)
def test_restore_rejects_without_touching_the_library(client, tmp_path, broken):
    full_library(client)
    before, disk = snapshot(client), files_on_disk(tmp_path)
    r = restore(client, broken(client.get("/api/backup").content))
    assert r.status_code == 400, r.text
    assert snapshot(client) == before and files_on_disk(tmp_path) == disk
    assert not list(tmp_path.glob("restoring-*")) and not list(tmp_path.glob("before-restore-*"))


def test_restore_rolls_back_when_a_move_fails(client, tmp_path, monkeypatch):
    full_library(client)
    before, data = snapshot(client), client.get("/api/backup").content
    rename = appmod.Path.rename

    def flaky(self, target):
        if self.name == "thumbnails" and self.parent.name.startswith("restoring-"):
            raise OSError("disk error")
        return rename(self, target)

    monkeypatch.setattr(appmod.Path, "rename", flaky)
    with pytest.raises(OSError):
        restore(client, data)
    monkeypatch.undo()
    monkeypatch.setattr(appmod, "DATA_DIR", tmp_path)
    assert snapshot(client) == before
