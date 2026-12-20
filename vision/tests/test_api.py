from fastapi.testclient import TestClient

from slabsense_vision.api import app

from .synthetic import encode, make_card, photograph

client = TestClient(app)


def test_health():
    assert client.get("/health").json()["status"] == "ok"


def test_requires_worker_token(monkeypatch):
    monkeypatch.setenv("VISION_TOKEN", "secret")
    r = client.post("/analyze", files={"front": ("f.jpg", encode(photograph(make_card())), "image/jpeg")})
    assert r.status_code == 401


def test_analyzes_front_and_back(monkeypatch):
    monkeypatch.setenv("VISION_TOKEN", "secret")
    files = {
        "front": ("f.jpg", encode(photograph(make_card(30, 40, 35, 35))), "image/jpeg"),
        "back": ("b.jpg", encode(photograph(make_card(35, 35, 30, 40, border=(40, 40, 200)))), "image/jpeg"),
    }
    r = client.post("/analyze", files=files, headers={"x-worker-token": "secret"})
    assert r.status_code == 200
    body = r.json()
    assert body["modelVersion"].startswith("cv-")
    assert abs(body["front"]["centering"]["lr"] - 40 / 70) < 0.02
    assert abs(body["back"]["centering"]["tb"] - 40 / 70) < 0.02


def test_rejects_unreadable_images(monkeypatch):
    monkeypatch.setenv("VISION_TOKEN", "secret")
    r = client.post("/analyze", files={"front": ("f.jpg", b"not an image", "image/jpeg")}, headers={"x-worker-token": "secret"})
    assert r.status_code == 422


def test_reports_missing_card(monkeypatch):
    monkeypatch.setenv("VISION_TOKEN", "secret")
    import numpy as np

    blank = np.full((800, 600, 3), 128, np.uint8)
    r = client.post("/analyze", files={"front": ("f.png", encode(blank, ".png"), "image/png")}, headers={"x-worker-token": "secret"})
    assert r.json()["front"]["cardFound"] is False
