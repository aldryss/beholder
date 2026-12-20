"""HTTP API of the vision worker. Internal service: called by the web app only."""

from __future__ import annotations

import hmac
import os

from fastapi import FastAPI, File, Header, HTTPException, UploadFile

from .geometry import decode_image, find_card
from .measure import MODEL_VERSION, measure_side

MAX_UPLOAD_BYTES = 12 * 1024 * 1024

app = FastAPI(title="Slabsense vision worker", version=MODEL_VERSION, docs_url=None, redoc_url=None)


def _check_token(token: str | None) -> None:
    expected = os.environ.get("VISION_TOKEN", "")
    if not expected or not token or not hmac.compare_digest(token, expected):
        raise HTTPException(status_code=401, detail="Invalid worker token")


async def _analyze_upload(upload: UploadFile) -> dict:
    data = await upload.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Image larger than 12 MB")
    img = decode_image(data)
    if img is None:
        raise HTTPException(status_code=422, detail="Unreadable image (use JPEG, PNG or WebP)")
    card = find_card(img)
    if card is None:
        return {"cardFound": False, "quality": None, "centering": None, "wear": None}
    return measure_side(card.warped, card.source_width_px)


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "modelVersion": MODEL_VERSION}


@app.post("/analyze")
async def analyze(
    front: UploadFile = File(...),
    back: UploadFile | None = File(None),
    x_worker_token: str | None = Header(None),
) -> dict:
    _check_token(x_worker_token)
    return {
        "modelVersion": MODEL_VERSION,
        "front": await _analyze_upload(front),
        "back": await _analyze_upload(back) if back is not None else None,
    }
