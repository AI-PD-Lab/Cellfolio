"""Tone the selected plane in linear light. Published pixels and preview share this implementation."""

import copy

import numpy as np

from core import finite, require
from camera_raw import rgb_image
from dynamic_range import linear_view, srgb, COEFFICIENTS
from pixel_ops import choice, number
from lumen.core.registry import op, OpResult

CURVES = ["Photographic", "Filmic", "Soft shoulder", "Logarithmic", "Asinh", "Linear"]
INPUT = ["Auto", "sRGB", "Linear"]
PARAMS = {
    "exposure": ("Exposure (EV)", -12, 12, 0, 0.05),
    "white": ("White (EV)", -10, 15, 2, 0.05),
    "compression": ("Compression", 0, 100, 55, 1),
    "local": ("Local range", 0, 100, 0, 1),
    "detail": ("Local detail", -100, 200, 0, 1),
    "radius": ("Radius (px)", 1, 160, 20, 1),
    "edge": ("Edge protection", 0, 100, 70, 1),
    "shadows": ("Shadows", -100, 100, 0, 1),
    "lights": ("Highlights", -100, 100, 0, 1),
    "contrast": ("Contrast", -100, 100, 0, 1),
    "color": ("Saturation", -100, 150, 0, 1),
    "vibrance": ("Vibrance", -100, 100, 0, 1),
    "warmth": ("Warmth", -100, 100, 0, 1),
    "tint": ("Tint", -100, 100, 0, 1),
    "gamma": ("Gamma", 0.2, 4, 1, 0.05),
}

HELP = (
    "Map one grayscale or RGB plane to a display before image layers. "
    "This replaces channel levels and color maps. Auto reads floats as linear, "
    "unsigned RGB as sRGB and unsigned gray as normalized linear. Exposure and white point are in stops relative to 1. "
    "Local adjustments can exaggerate structure. Measurements, masks on raw samples, TIFF and EXR retain their underlying values."
)


def settings(options):
    require(
        isinstance(options, dict) and set(options) <= set(PARAMS) | {"transfer", "curve"},
        "Choose listed tone mapping options.",
    )
    p = dict(curve=options.get("curve", CURVES[0]), transfer=options.get("transfer", INPUT[0]))
    require(
        p["curve"] in CURVES and p["transfer"] in INPUT, "Choose a supported tone curve and transfer function."
    )
    for key, (title, lo, hi, default, step) in PARAMS.items():
        p[key] = finite(options.get(key, default), title, lo, hi)
    return p


def catalog():
    return dict(
        defaults=settings({}),
        choices={key: {v: v for v in items} for key, items in [("curve", CURVES), ("transfer", INPUT)]},
        ranges={k: v[1:] for k, v in PARAMS.items()},
        help=HELP,
        examples=[
            {
                "name": "Recover highlights",
                "params": {"curve": "Photographic", "white": 4, "compression": 65, "local": 28},
            },
            {
                "name": "Soft print",
                "params": {
                    "curve": "Soft shoulder",
                    "white": 2,
                    "compression": 78,
                    "contrast": 16,
                    "color": -5,
                },
            },
            {
                "name": "Backlit",
                "params": {
                    "curve": "Filmic",
                    "white": 3,
                    "local": 55,
                    "detail": 35,
                    "shadows": 40,
                    "lights": -20,
                },
            },
            {
                "name": "Local detail",
                "params": {"curve": "Photographic", "local": 46, "detail": 70, "radius": 12, "edge": 40},
            },
            {"name": "Linear to display", "params": {"curve": "Linear", "white": 0}},
            {
                "name": "Faint signals",
                "params": {"curve": "Asinh", "white": 1, "compression": 83, "transfer": "Linear"},
            },
            {"name": "Wide range", "params": {"curve": "Logarithmic", "white": 5, "compression": 80}},
            {"name": "Monochrome", "params": {"curve": "Filmic", "contrast": 30, "color": -100}},
        ],
    )


def curve(y, p):
    white = np.float32(2 ** p["white"])
    amount = p["compression"] / 100
    key = p["curve"]
    v = np.clip(y / white, 0, 1)
    if amount == 0 or key == "Linear":
        return v
    if key == "Photographic":
        # At full compression the white-point-normalized photographic
        # operator is L * (1 + L/W²) / (1 + L), with v = L/W.
        return np.clip((1 - amount) * v + amount * v * (white + v) / (1 + v * white), 0, 1)
    if key == "Filmic":
        # Rational toe and shoulder with an explicit white-point normalization.
        def film(z):
            return z * (z + 0.028) / (z * (z + 0.36) + 0.047)

        strength = 2 ** (amount * 5 - 1)
        return np.clip(film(v * strength) / film(strength), 0, 1)
    k = 2 ** (amount * 10) - 1
    if key == "Soft shoulder":
        return v * (1 + k * 0.05) / (1 + k * 0.05 * v)
    if key == "Asinh":
        return np.arcsinh(v * k) / np.arcsinh(np.float32(k))
    return np.log1p(v * k) / np.log1p(np.float32(k))


def relight(y, p):
    # Guided filtering of log-luminance. The finite support is two radii.
    from scipy.ndimage import uniform_filter

    radius = int(round(p["radius"]))

    def mean(a):
        return uniform_filter(a, 2 * radius + 1, mode="reflect")

    stops = np.log2(np.maximum(y, 1e-8))
    average = mean(stops)
    variance = np.maximum(0, mean(stops * stops) - average * average)
    weight = variance / (variance + float(2 ** (6 - 0.12 * p["edge"])))
    base = mean(weight) * stops + mean((1 - weight) * average)
    pivot = np.float32(np.log2(0.18))
    offset = (pivot - base) * p["local"] * 0.009 + (stops - base) * p["detail"] * 0.01
    return y * np.exp2(np.clip(offset, -10, 10))


def tonemap(values, p):
    v = np.clip(np.nan_to_num(values, copy=True, nan=0, posinf=1e10, neginf=0), 0, 1e10)
    if v.shape[-1] == 1:
        v = np.repeat(v, 3, axis=-1)
    warm, tint = p["warmth"] * 0.008, p["tint"] * 0.005
    gains = np.exp2(np.array([warm + 0.5 * tint, -tint, -warm + 0.5 * tint], "f") + p["exposure"])
    v *= gains
    y = v @ COEFFICIENTS
    yy = relight(y, p) if p["local"] or p["detail"] else y
    if p["shadows"] or p["lights"]:
        bright = yy / (yy + 0.18)
        yy *= np.exp2(p["shadows"] * 0.025 * (1 - bright) ** 2 + p["lights"] * 0.025 * bright**2)
    yy = curve(yy, p)
    if p["contrast"]:
        a = 2 ** (p["contrast"] * 0.012)
        yy = yy**a / (yy**a + (1 - yy) ** a)
    color = 1 + p["color"] / 100
    if p["vibrance"]:
        peak = np.max(v, axis=-1)
        gray = np.divide(np.min(v, axis=-1), peak, out=np.zeros_like(peak), where=peak > 0)
        color = (color * (1 + p["vibrance"] * 0.01 * gray))[..., None]
    ratio = np.divide(yy, y, out=np.zeros_like(yy), where=y > 0)
    v = (v - y[..., None]) * color * ratio[..., None] + yy[..., None]
    mapped = np.clip(srgb(np.clip(v, 0, 1)), 0, 1)
    if p["gamma"] != 1:
        mapped **= 1 / p["gamma"]
    return mapped, y


def render(img, options, bits=8, report=None):
    p = settings(options)
    maxval = 65535 if bits == 16 else 255
    out = np.empty((img.height, img.width, 3), np.uint16 if bits == 16 else np.uint8)
    pad = 2 * int(round(p["radius"])) if p["local"] or p["detail"] else 0
    size = max(64, 500000 // img.width)
    low, peak = float("inf"), 0
    for start in range(0, img.height, size):
        stop = min(start + size, img.height)
        top = max(0, start - pad)
        block = slice(top, min(img.height, stop + pad))
        core = slice(start - top, stop - top)
        values = linear_view(img, block, p["transfer"])
        processed, brightness = tonemap(values, p)
        out[start:stop] = np.rint(processed[core] * maxval)
        if report is not None:
            low = min(low, float(brightness[core].min()))
            peak = max(peak, float(brightness[core].max()))
    if report is not None:
        channels = []
        for c in range(3):
            hist = np.bincount(out[:, :, c].ravel(), minlength=maxval + 1)
            channels.append(
                dict(black=int(hist[0]), white=int(hist[-1]), values=hist.reshape(128, -1).sum(axis=1).tolist())
            )
        report.update(settings=p, histograms=channels, minimum=low, peak=peak)
    return out


@op(
    "light.tonemap",
    "Bake tone mapping",
    "Light/HDR",
    kind="analysis",
    roi_aware=False,
    keywords=["32-bit", "HDR", "photo", "detail", "EXR", "tonal compression", "local contrast", "asinh"],
    params=[
        choice("curve", "Curve", CURVES),
        choice("transfer", "Input transfer", INPUT),
        choice("output", "Precision", ["16-bit", "8-bit"]),
        *[
            number(
                k,
                title,
                default,
                lo,
                hi,
                advanced=k not in {"exposure", "white", "compression", "local", "detail"},
            )
            for k, (title, lo, hi, default, step) in PARAMS.items()
        ],
    ],
)
def bake(ctx, output, **params):
    """Create an independent sRGB image from the current Z/T plane. Use Display → Tone mapping for reversible display settings that preserve scientific pixels."""
    a = ctx.img
    array = render(a, params, 16 if output == "16-bit" else 8)
    new = rgb_image(array, a.name + " · toned")
    new.calibration = copy.deepcopy(a.calibration)
    if getattr(a, "_cf_alpha", None) is not None:
        new._cf_alpha = a._cf_alpha.copy()
    return OpResult(
        new_images=[new], message="New tone-mapped image. Measurements on it use the transformed values."
    )
