"""Synthetic card photos with known geometry, for measurement tests."""

from __future__ import annotations

import cv2
import numpy as np

from slabsense_vision.geometry import CARD_H, CARD_W


def make_card(
    left: int = 35,
    right: int = 35,
    top: int = 35,
    bottom: int = 35,
    border=(40, 200, 230),  # BGR yellow, like many TCG borders
    whiten: tuple[str, ...] = (),
    full_art: bool = False,
) -> np.ndarray:
    """A 630x880 card: coloured border, textured artwork, optional whitened corners."""
    rng = np.random.default_rng(42)
    card = np.zeros((CARD_H, CARD_W, 3), np.uint8)
    card[:] = border
    art = rng.integers(20, 120, size=(CARD_H - top - bottom, CARD_W - left - right, 3), dtype=np.uint8)
    art = cv2.GaussianBlur(art, (9, 9), 0)
    art[:, :, 0] = np.clip(art[:, :, 0].astype(int) + 60, 0, 255)  # bluish art, contrasting with the border
    if full_art:
        card[:] = cv2.resize(art, (CARD_W, CARD_H))
    else:
        card[top : CARD_H - bottom, left : CARD_W - right] = art
    for corner in whiten:
        ys = slice(0, 18) if corner.startswith("top") else slice(CARD_H - 18, CARD_H)
        xs = slice(0, 18) if corner.endswith("Left") else slice(CARD_W - 18, CARD_W)
        card[ys, xs] = (250, 250, 250)
    return card


def photograph(card: np.ndarray, angle: float = 4.0, perspective: float = 0.03, scale: float = 1.2, background=(60, 60, 60), size=(1400, 1800)) -> np.ndarray:
    """Place the card on a background with rotation and mild perspective, like a phone photo."""
    w, h = size
    canvas = np.zeros((h, w, 3), np.uint8)
    canvas[:] = background
    cw, ch = CARD_W * scale, CARD_H * scale
    cx, cy = w / 2, h / 2
    pts = np.array([[-cw / 2, -ch / 2], [cw / 2, -ch / 2], [cw / 2, ch / 2], [-cw / 2, ch / 2]], np.float32)
    pts[0, 0] += cw * perspective
    pts[1, 0] -= cw * perspective
    rad = np.deg2rad(angle)
    rot = np.array([[np.cos(rad), -np.sin(rad)], [np.sin(rad), np.cos(rad)]], np.float32)
    dst = (pts @ rot.T) + np.array([cx, cy], np.float32)
    src = np.array([[0, 0], [CARD_W - 1, 0], [CARD_W - 1, CARD_H - 1], [0, CARD_H - 1]], np.float32)
    m = cv2.getPerspectiveTransform(src, dst)
    warped = cv2.warpPerspective(card, m, (w, h), flags=cv2.INTER_CUBIC)
    mask = cv2.warpPerspective(np.full((CARD_H, CARD_W), 255, np.uint8), m, (w, h))
    canvas[mask > 0] = warped[mask > 0]
    return canvas


def encode(img: np.ndarray, ext: str = ".jpg") -> bytes:
    ok, buf = cv2.imencode(ext, img, [cv2.IMWRITE_JPEG_QUALITY, 95])
    assert ok
    return buf.tobytes()
