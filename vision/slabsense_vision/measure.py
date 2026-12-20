"""Objective measurements on a warped 630x880 card image.

These are measurements, not grades: interpretation into grade estimates lives in the
web app (versioned model), so it can be recalibrated without redeploying the worker.
"""

from __future__ import annotations

from typing import Literal

import cv2
import numpy as np

from .geometry import CARD_H, CARD_W

MODEL_VERSION = "cv-0.1.0"

# Borders wider than this fraction of the card are not borders (borderless/full-art cards).
MAX_BORDER_FRACTION = 0.2
# Mean colour variation along a real printed border stays low; artwork varies a lot.
MAX_BORDER_STD = 14.0


def quality(warped: np.ndarray, source_width_px: float) -> dict:
    gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
    blur = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    hsv = cv2.cvtColor(warped, cv2.COLOR_BGR2HSV)
    glare = float(np.mean((hsv[:, :, 2] > 248) & (hsv[:, :, 1] < 25)))
    issues: list[str] = []
    if blur < 60:
        issues.append("blurry")
    if glare > 0.03:
        issues.append("glare")
    if source_width_px < 500:
        issues.append("low_resolution")
    return {"blurScore": round(blur, 1), "glareRatio": round(glare, 4), "cardWidthPx": round(source_width_px), "issues": issues}


def _side(strip: np.ndarray, max_width: int) -> tuple[int, int] | None:
    """Locate the card edge and the inner border line on one side.

    `strip` is (rows along the side, columns inward from the outer edge, 3) in Lab.
    The detected quad can include a few pixels of background, so the physical card edge is
    found first (strongest colour step near the outside); the border is measured from there.
    Returns (edge_index, border_width) or None when there is no uniform border.
    """
    profile = strip.mean(axis=0)
    steps = np.linalg.norm(np.diff(profile[:16], axis=0), axis=1)
    edge = int(np.argmax(steps)) + 1 if steps.max() > 25 else 0
    start = edge + 2
    ref = profile[start : start + 6].mean(axis=0)
    dist = np.linalg.norm(profile - ref, axis=1)
    threshold = max(18.0, float(np.percentile(dist[start : start + max_width * 2], 90)) * 0.5)
    run = 0
    for i in range(start + 6, min(len(dist), edge + max_width)):
        run = run + 1 if dist[i] > threshold else 0
        if run >= 4:
            inner = i - run + 1
            border = strip[:, start : max(start + 1, inner - 2)]
            if float(border.std(axis=0).mean()) > MAX_BORDER_STD:
                return None  # Not a printed border: artwork reaches the edge.
            return edge, inner - edge
    return None


def centering(warped: np.ndarray) -> dict | None:
    """Border widths (mm) on each side and larger-share ratios (0.55 means 55/45).

    Returns None for borderless cards or when borders cannot be measured reliably.
    """
    lab = cv2.cvtColor(warped, cv2.COLOR_BGR2LAB).astype(np.float32)
    # Use the middle 60% of each side to ignore corners and local defects.
    y0, y1 = int(CARD_H * 0.2), int(CARD_H * 0.8)
    x0, x1 = int(CARD_W * 0.2), int(CARD_W * 0.8)
    max_w = int(CARD_W * MAX_BORDER_FRACTION)
    max_h = int(CARD_H * MAX_BORDER_FRACTION)
    strips = {
        "left": (lab[y0:y1, : max_w * 2], max_w),
        "right": (lab[y0:y1, ::-1][:, : max_w * 2], max_w),
        "top": (lab[: max_h * 2, x0:x1].transpose(1, 0, 2), max_h),
        "bottom": (lab[::-1][: max_h * 2, x0:x1].transpose(1, 0, 2), max_h),
    }
    sides = {name: _side(strip, m) for name, (strip, m) in strips.items()}
    if any(v is None for v in sides.values()):
        return None
    (el, l), (er, r), (et, t), (eb, b) = sides["left"], sides["right"], sides["top"], sides["bottom"]  # type: ignore[misc]
    # Convert to millimetres using the measured card size (63 x 88 mm), not the canvas size.
    mm_x = 63.0 / (CARD_W - el - er)
    mm_y = 88.0 / (CARD_H - et - eb)
    return {
        "leftMm": round(l * mm_x, 2),
        "rightMm": round(r * mm_x, 2),
        "topMm": round(t * mm_y, 2),
        "bottomMm": round(b * mm_y, 2),
        "lr": round(max(l, r) / (l + r), 4),
        "tb": round(max(t, b) / (t + b), 4),
    }


Corner = Literal["topLeft", "topRight", "bottomRight", "bottomLeft"]


def _whitening(region: np.ndarray, border_lab: np.ndarray) -> float:
    """Share of near-white pixels that clearly differ from the border colour."""
    lab = cv2.cvtColor(region, cv2.COLOR_BGR2LAB).astype(np.float32)
    lightness = lab[:, :, 0]
    chroma = np.hypot(lab[:, :, 1] - 128, lab[:, :, 2] - 128)
    far_from_border = np.linalg.norm(lab - border_lab, axis=2) > 30
    white = (lightness > 215) & (chroma < 18) & far_from_border
    return float(white.mean())


def wear(warped: np.ndarray) -> dict:
    """Whitening on the four corners and four edges (0 = clean, 1 = fully white).

    `reliable` is false when the border itself is white or silver: whitening is then invisible.
    """
    lab = cv2.cvtColor(warped, cv2.COLOR_BGR2LAB).astype(np.float32)
    band = 10  # outer 1 mm
    border_sample = np.concatenate(
        [
            lab[CARD_H // 3 : 2 * CARD_H // 3, band : band + 8].reshape(-1, 3),
            lab[CARD_H // 3 : 2 * CARD_H // 3, -band - 8 : -band].reshape(-1, 3),
        ]
    )
    border_lab = np.median(border_sample, axis=0)
    border_chroma = float(np.hypot(border_lab[1] - 128, border_lab[2] - 128))
    # Whitening is invisible on white or silver borders (light and unsaturated).
    reliable = not (border_lab[0] > 190 and border_chroma < 25)
    c = 50  # 5 mm corner patches
    corners = {
        "topLeft": warped[:c, :c],
        "topRight": warped[:c, -c:],
        "bottomRight": warped[-c:, -c:],
        "bottomLeft": warped[-c:, :c],
    }

    def corner_band(patch: np.ndarray, name: str) -> np.ndarray:
        # Keep only the outer L-shaped band of the corner patch.
        mask = np.zeros(patch.shape[:2], dtype=bool)
        top = name.startswith("top")
        left = name.endswith("Left")
        rows = slice(0, band) if top else slice(-band, None)
        cols = slice(0, band) if left else slice(-band, None)
        mask[rows, :] = True
        mask[:, cols] = True
        return patch[mask].reshape(-1, 1, 3)

    edges = {
        "top": warped[:band, c:-c],
        "bottom": warped[-band:, c:-c],
        "left": warped[c:-c, :band],
        "right": warped[c:-c, -band:],
    }
    return {
        "reliable": reliable,
        "corners": {k: round(_whitening(corner_band(v, k), border_lab), 4) for k, v in corners.items()},
        "edges": {k: round(_whitening(v, border_lab), 4) for k, v in edges.items()},
    }


def measure_side(warped: np.ndarray, source_width_px: float) -> dict:
    return {
        "cardFound": True,
        "quality": quality(warped, source_width_px),
        "centering": centering(warped),
        "wear": wear(warped),
    }
