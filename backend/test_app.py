import struct

import pytest
from fastapi.testclient import TestClient

import app as appmod

STL = b"\0" * 80 + struct.pack("<I", 1) + b"\0" * 50  # binary STL, 1 triangle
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
