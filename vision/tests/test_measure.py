import cv2
import numpy as np
import pytest

from slabsense_vision.geometry import CARD_H, CARD_W, decode_image, find_card, order_points
from slabsense_vision.measure import centering, measure_side, quality, wear

from .synthetic import encode, make_card, photograph


def detect(card, **kw):
    found = find_card(decode_image(encode(photograph(card, **kw))))
    assert found is not None, "card not detected"
    return found


def test_order_points():
    pts = np.array([[10, 90], [90, 10], [10, 10], [90, 90]], np.float32)
    assert order_points(pts).tolist() == [[10, 10], [90, 10], [90, 90], [10, 90]]


def test_detects_and_straightens_a_rotated_card():
    found = detect(make_card(), angle=7, perspective=0.04)
    assert found.warped.shape == (CARD_H, CARD_W, 3)
    # After warping, the border colour must be at the expected place.
    assert np.abs(found.warped[440, 15].astype(int) - np.array([40, 200, 230])).max() < 40


def test_detects_a_landscape_photo_as_portrait():
    found = detect(make_card(left=20, right=50), angle=90)
    c = centering(found.warped)
    assert c is not None
    # Rotated 90°: the wide left/right borders become top/bottom or vice versa; the ratio survives.
    assert c["lr"] == pytest.approx(50 / 70, abs=0.03) or c["tb"] == pytest.approx(50 / 70, abs=0.03)


@pytest.mark.parametrize(
    "left,right,top,bottom",
    [(35, 35, 35, 35), (30, 40, 35, 35), (24, 46, 30, 42), (20, 50, 45, 25)],
)
def test_measures_centering_within_two_points(left, right, top, bottom):
    found = detect(make_card(left, right, top, bottom))
    c = centering(found.warped)
    assert c is not None
    assert c["lr"] == pytest.approx(max(left, right) / (left + right), abs=0.02)
    assert c["tb"] == pytest.approx(max(top, bottom) / (top + bottom), abs=0.02)
    assert c["leftMm"] == pytest.approx(left / 10, abs=0.25)


def test_low_contrast_border_is_reported_as_unmeasurable_not_guessed():
    # Blue border on bluish artwork: no reliable inner frame, so no centering value.
    found = detect(make_card(30, 40, 35, 35, border=(160, 60, 30)))
    assert centering(found.warped) is None


def test_centering_is_unavailable_on_full_art_cards():
    found = detect(make_card(full_art=True))
    assert centering(found.warped) is None


def test_whitened_corner_scores_highest():
    found = detect(make_card(whiten=("topLeft",)), angle=0, perspective=0)
    w = wear(found.warped)
    assert w["reliable"] is True
    assert w["corners"]["topLeft"] > 0.1
    assert max(v for k, v in w["corners"].items() if k != "topLeft") < 0.02
    assert max(w["edges"].values()) < 0.02


def test_white_bordered_cards_flag_wear_as_unreliable():
    found = detect(make_card(border=(245, 245, 245)), background=(30, 30, 30))
    assert wear(found.warped)["reliable"] is False


def test_quality_flags_blur_and_low_resolution():
    sharp = detect(make_card())
    assert quality(sharp.warped, sharp.source_width_px)["issues"] == []
    blurry = cv2.GaussianBlur(sharp.warped, (31, 31), 12)
    assert "blurry" in quality(blurry, sharp.source_width_px)["issues"]
    small = detect(make_card(), scale=0.6, size=(700, 900))
    assert "low_resolution" in quality(small.warped, small.source_width_px)["issues"]


def test_no_card_in_photo():
    noise = np.random.default_rng(1).integers(0, 255, size=(900, 700, 3), dtype=np.uint8)
    assert find_card(noise) is None


def test_measure_side_shape():
    found = detect(make_card(30, 40, 35, 35))
    out = measure_side(found.warped, found.source_width_px)
    assert set(out) == {"cardFound", "quality", "centering", "wear"}
