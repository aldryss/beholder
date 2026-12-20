"""Card detection and perspective correction.

A standard trading card is 63 x 88 mm. Detected cards are warped to a fixed
630 x 880 px canvas (10 px/mm) so that every measurement is in card millimetres
regardless of the photo's resolution or angle.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

CARD_W = 630
CARD_H = 880
MAX_INPUT_SIDE = 3000
MIN_CARD_AREA_RATIO = 0.12


@dataclass
class DetectedCard:
    warped: np.ndarray  # BGR, CARD_H x CARD_W
    corners: np.ndarray  # 4x2 float32, ordered tl, tr, br, bl, in input pixel coordinates
    source_width_px: float  # card width in the original photo, for resolution checks


def decode_image(data: bytes) -> np.ndarray | None:
    """Decode bytes to a BGR image, downscaling very large photos."""
    arr = np.frombuffer(data, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        return None
    h, w = img.shape[:2]
    scale = MAX_INPUT_SIDE / max(h, w)
    if scale < 1:
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    return img


def order_points(pts: np.ndarray) -> np.ndarray:
    """Order 4 points as top-left, top-right, bottom-right, bottom-left."""
    pts = pts.reshape(4, 2).astype(np.float32)
    s = pts.sum(axis=1)
    d = np.diff(pts, axis=1).ravel()
    return np.array([pts[np.argmin(s)], pts[np.argmin(d)], pts[np.argmax(s)], pts[np.argmax(d)]], dtype=np.float32)


def _candidate_quads(gray: np.ndarray) -> list[np.ndarray]:
    """Quadrilaterals from two complementary strategies: edges and Otsu threshold."""
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(blurred, 30, 120)
    edges = cv2.dilate(edges, np.ones((5, 5), np.uint8), iterations=2)
    _, otsu = cv2.threshold(blurred, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    quads = []
    for mask in (edges, otsu, cv2.bitwise_not(otsu)):
        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in sorted(contours, key=cv2.contourArea, reverse=True)[:5]:
            peri = cv2.arcLength(c, True)
            for eps in (0.02, 0.03, 0.05):
                approx = cv2.approxPolyDP(c, eps * peri, True)
                if len(approx) == 4 and cv2.isContourConvex(approx):
                    quads.append(approx.reshape(4, 2))
                    break
            else:
                # Rounded corners often defeat approxPolyDP: fall back to the min-area rectangle,
                # but only for contours that actually fill their rectangle (not noise blobs).
                rect = cv2.minAreaRect(c)
                box_area = rect[1][0] * rect[1][1]
                if box_area > 0 and cv2.contourArea(c) / box_area > 0.85:
                    quads.append(cv2.boxPoints(rect))
    return quads


def _stands_out(img: np.ndarray, quad: np.ndarray) -> bool:
    """A real card differs from its surroundings: compare thin bands just inside and outside the quad."""
    centre = quad.mean(axis=0)
    mask_in = np.zeros(img.shape[:2], np.uint8)
    mask_out = np.zeros(img.shape[:2], np.uint8)
    cv2.fillConvexPoly(mask_in, ((quad - centre) * 0.97 + centre).astype(np.int32), 255)
    inner = cv2.subtract(mask_in, cv2.fillConvexPoly(np.zeros_like(mask_in), ((quad - centre) * 0.90 + centre).astype(np.int32), 255))
    cv2.fillConvexPoly(mask_out, ((quad - centre) * 1.10 + centre).astype(np.int32), 255)
    outer = cv2.subtract(mask_out, cv2.fillConvexPoly(np.zeros_like(mask_out), ((quad - centre) * 1.03 + centre).astype(np.int32), 255))
    if not outer.any():
        return True  # The card fills the photo: nothing to compare with.
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    m_in = np.array(cv2.mean(lab, mask=inner)[:3])
    m_out = np.array(cv2.mean(lab, mask=outer)[:3])
    return float(np.linalg.norm(m_in - m_out)) > 12


def find_card(img: np.ndarray) -> DetectedCard | None:
    """Find the largest card-shaped quadrilateral and return it warped to 630x880."""
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    img_area = img.shape[0] * img.shape[1]
    best = None
    best_score = 0.0
    for quad in _candidate_quads(gray):
        q = order_points(quad)
        area = cv2.contourArea(q)
        if area < MIN_CARD_AREA_RATIO * img_area or area > 0.98 * img_area:
            continue
        w = (np.linalg.norm(q[1] - q[0]) + np.linalg.norm(q[2] - q[3])) / 2
        h = (np.linalg.norm(q[3] - q[0]) + np.linalg.norm(q[2] - q[1])) / 2
        if min(w, h) == 0:
            continue
        aspect = min(w, h) / max(w, h)
        target = CARD_W / CARD_H  # 0.716
        if abs(aspect - target) > 0.08:
            continue
        # Prefer large quads with the right aspect ratio.
        score = area * (1 - abs(aspect - target))
        if score > best_score:
            best, best_score = q, score
    if best is None or not _stands_out(img, best):
        return None

    w = (np.linalg.norm(best[1] - best[0]) + np.linalg.norm(best[2] - best[3])) / 2
    h = (np.linalg.norm(best[3] - best[0]) + np.linalg.norm(best[2] - best[1])) / 2
    corners = best
    if w > h:
        # Landscape in the photo: rotate the point order so the card comes out portrait.
        corners = np.array([best[3], best[0], best[1], best[2]], dtype=np.float32)
    dst = np.array([[0, 0], [CARD_W - 1, 0], [CARD_W - 1, CARD_H - 1], [0, CARD_H - 1]], dtype=np.float32)
    m = cv2.getPerspectiveTransform(corners, dst)
    warped = cv2.warpPerspective(img, m, (CARD_W, CARD_H), flags=cv2.INTER_CUBIC)
    return DetectedCard(warped=warped, corners=corners, source_width_px=float(min(w, h)))
