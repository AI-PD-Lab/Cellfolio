"""Live display masks. Ranges are evaluated on each frame before its layer."""

from __future__ import annotations

import numpy as np
from PIL import Image, ImageFilter
from core import finite, integer, require
import photo_fill, photo_select

KINDS = [
    "all",
    "empty",
    "selection",
    "region",
    "saved",
    "luminance",
    "color",
    "alpha",
    *photo_fill.SHAPES,
    *photo_select.KINDS,
    "channel",
    "hue",
    "frequency",
    "edges",
    "curve",
    "image",
    "saturation",
]
MODES = ["intersect", "add", "subtract", "xor", "darken", "lighten", "replace"]
CHANNELS = ["Luminance", "Red", "Green", "Blue", "Alpha", "Saturation", "Lightness", "Value", "Minimum"]
DERIVED = ["channel", "hue", "frequency", "edges", "curve", "image", "saturation"]


def guide():
    return dict(
        kind=KINDS,
        selection=photo_select.guide(),
        gradients=photo_fill.guide()["geometry"],
        channels=CHANNELS,
        combine=MODES,
        settings="Start with layer.mask. Append up to seven further masks in layer.masks, in order. Each additional mask has a combine operation (default intersect). Use visible, invert, density (0–100%), feather (0–250 px), expand (−120 to 120 px) and reveal/hide brush strokes for any mask.",
        source="Sample use=composite before the layer, or use=source for the unedited display. kind=image instead uses the source image at zero-based index image, rescaled to fit. Select channel for channel, image or curve. Curve knots are [input, output] pairs from 0 to 255.",
        ranges="low and high (0–255), soft (0–100%). Hue uses hue (0–360°), width (±0–180°) and saturation (minimum %). Frequency is absolute difference between Gaussian smooths at fine and coarse radii. Edges uses gradient magnitude. Color uses color (#rrggbb), tolerance and soft in percent.",
        regions="Use selection, region with a region object, or saved with zero-based index. Gradient masks use cx, cy and span in percent, angle in degrees.",
        example=dict(
            kind="adjust",
            effect="light",
            params=dict(brightness=20),
            mask=dict(kind="hue", hue=220, width=32, saturation=12),
            masks=[
                dict(
                    kind="curve", channel="Luminance", knots=[[0, 0], [100, 255], [255, 0]], combine="intersect"
                ),
                dict(kind="edges", low=35, combine="subtract", feather=2),
            ],
        ),
    )


def range_mask(x, raw, default):
    from photo import softness

    lo = finite(raw.get("low", default), "Low", 0, 255)
    hi = finite(raw.get("high", 255), "High", lo, 255)
    soft = finite(raw.get("soft", 10), "Softness", 0, 100)
    return softness(np.maximum(lo / 255 - x, x - hi / 255), 0, soft)


def channel(a, name):
    from photo import lum, choice

    name = choice(name, CHANNELS)
    if name == "Luminance":
        return lum(a[..., :3])[..., 0]
    if name in CHANNELS[1:5]:
        return a[..., CHANNELS.index(name) - 1]
    lo = a[..., :3].min(axis=2)
    if name == "Minimum":
        return lo
    hi = a[..., :3].max(axis=2)
    if name == "Saturation":
        return (hi - lo) / np.maximum(hi, 1e-8)
    if name == "Lightness":
        return 0.5 * (hi + lo)
    return hi


def evaluate(kind, a, raw, session):
    from photo import controls, array, as_image, clip, softness

    if kind == "image":
        from images import draw, select_image

        img = select_image(session, raw.get("image", 0))
        plane = draw(img, session, {"overlays": False}, []).convert("RGBA")
        plane = plane.resize((a.shape[1], a.shape[0]), Image.Resampling.BILINEAR)
        return channel(array(plane), raw.get("channel", "Luminance")).copy()
    if kind == "hue":
        from skimage.color import rgb2hsv

        hue = finite(raw.get("hue", 0), "Hue", 0, 360)
        width = finite(raw.get("width", 25), "Half width", 0, 180)
        sat = finite(raw.get("saturation", 5), "Saturation", 0, 100)
        soft = finite(raw.get("soft", 10), "Softness", 0, 100)
        hsv = rgb2hsv(a[..., :3])
        d = np.abs((hsv[..., 0] * 360 - hue + 180) % 360 - 180)
        return softness(d / 180, width * 100 / 180, soft) * (hsv[..., 1] >= sat / 100)
    if kind == "saturation":
        return range_mask(channel(a, "Saturation"), raw, 64)
    x = channel(a, raw.get("channel", "Luminance"))
    if kind == "channel":
        return range_mask(x, raw, 64)
    if kind == "curve":
        y = controls("curves", dict(knots=raw.get("knots", [[0, 0], [255, 255]])))["knots"]
        return np.interp(x * 255, np.arange(256), y).astype("f")
    if kind == "frequency":
        fine = finite(raw.get("fine", 0), "Fine radius", 0, 249.9)
        coarse = finite(raw.get("coarse", 3), "Coarse radius", 0.1, 250)
        require(fine < coarse, "The coarse radius must be larger than the fine radius.")
        src = as_image(x)
        low = array(src.filter(ImageFilter.GaussianBlur(coarse)))
        high = array(src.filter(ImageFilter.GaussianBlur(fine))) if fine else x
        return range_mask(np.abs(high - low), raw, 10)
    if kind == "edges":
        from scipy import ndimage as ndi

        magnitude = np.hypot(ndi.sobel(x, axis=0), ndi.sobel(x, axis=1)) * 0.25
        return range_mask(clip(magnitude), raw, 20)
    raise ValueError("Choose a live mask.")


def combine(a, b, mode):
    if mode == "intersect":
        return a * b
    if mode == "add":
        return a + (1 - a) * b
    if mode == "subtract":
        return a * (1 - b)
    if mode == "xor":
        return a * (1 - b) + (1 - a) * b
    if mode == "lighten":
        return np.maximum(a, b)
    if mode == "darken":
        return np.minimum(a, b)
    return b


def composite(a, original, layer, img, session, roi, budget):
    from photo import choice, mask_layer

    extra = layer.get("masks", [])
    require(isinstance(extra, list) and len(extra) <= 7, "Use up to eight masks per layer.")
    main = layer.get("mask")
    require(main is not None or not extra, "Choose a first mask before combining more masks.")
    if main is None:
        return 1.0
    result = None
    for i, raw in enumerate([main, *extra]):
        require(isinstance(raw, dict), "Choose valid mask settings.")
        require(isinstance(raw.get("visible", True), bool), "Choose mask visibility.")
        if not raw.get("visible", True):
            continue
        mode = choice(raw.get("combine", "intersect"), MODES)
        amount = finite(raw.get("density", 100), "Mask density", 0, 100) * 0.01
        source = choice(raw.get("use", "composite"), ["composite", "source"])
        if i:
            budget[0] -= a.shape[0] * a.shape[1]
            require(budget[0] >= 0, "Use fewer live masks or a smaller image.")
        mask = mask_layer(original if source == "source" else a, raw, img, session, roi, budget)
        if result is None:
            result = 1 + (mask - 1) * amount
        else:
            result += (combine(result, mask, mode) - result) * amount
    return 1.0 if result is None else np.clip(result, 0, 1)
