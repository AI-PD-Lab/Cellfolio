"""Non-destructive RGBA layers for presentation. Analysis never sees this raster.

Layers run bottom to top in display RGB. Positions and brush radii are in image
pixels. Color blending and source-over follow W3C Compositing and Blending Level 1.
No code, markup, fonts, lookup paths, or URLs are accepted from the recipe.
"""

from __future__ import annotations

import math
import re

import numpy as np
import color_lut
import photo_warp, photo_masks, photo_extra, photo_fill, photo_select, photo_repair
from photo_fill import fill_layer, gradient
from core import finite, integer, require
from PIL import Image, ImageDraw, ImageFilter

MODE_NAMES = [
    "normal",
    "multiply",
    "screen",
    "overlay",
    "darken",
    "lighten",
    "dodge",
    "burn",
    "hard light",
    "soft light",
    "difference",
    "exclusion",
    "add",
    "subtract",
    "divide",
    "linear burn",
    "linear light",
    "pin light",
    "vivid light",
    "hard mix",
    "hue",
    "saturation",
    "color",
    "luminosity",
    "erase",
]
PAINT = [
    "paint",
    "erase",
    "clone",
    "heal",
    "dodge",
    "burn",
    "blur",
    "sharpen",
    "saturate",
    "desaturate",
    "smudge",
    "restore",
]
KINDS = ["adjust", "image", "fill", "paint", "opacity", "transform", "warp", "repair"]
BUDGET = 170_000_000
MAX_PIXELS = 17_000_000
MAX_LAYERS = 48
EFFECTS = {}


def f(key, title, default, lo, hi, step=1):
    return dict(key=key, title=title, default=default, lo=lo, hi=hi, step=step, type="number")


def signed(key, title, value=0):
    return f(key, title, value, -100, 100)


def pct(key, title, value=50):
    return f(key, title, value, 0, 100)


def color(key, title, value="#7155D9"):
    return dict(key=key, title=title, type="color", default=value)


def pick(key, title, values):
    return dict(key=key, title=title, type="choice", choices=values, default=values[0])


def fx(key, name, section, *controls, description=""):
    EFFECTS[key] = dict(id=key, name=name, section=section, controls=list(controls), description=description)


CHANNEL = pick("channel", "Channel", ["RGB", "Red", "Green", "Blue", "Luminance"])
L = "Light"
C = "Color"
D = "Detail"
A = "Effects"
fx("light", "Brightness & contrast", L, signed("brightness", "Brightness", 10), signed("contrast", "Contrast"))
fx(
    "exposure",
    "Exposure",
    L,
    f("stops", "Exposure (EV)", 0.5, -6, 6, 0.05),
    f("offset", "Offset", 0, -1, 1, 0.005),
    f("gamma", "Gamma", 1, 0.05, 5, 0.05),
)
fx(
    "shadows",
    "Shadows & highlights",
    L,
    signed("shadows", "Shadows", 25),
    signed("highlights", "Highlights", -10),
    pct("width", "Tonal width", 40),
)
fx(
    "levels",
    "Levels",
    L,
    CHANNEL,
    f("low", "Black point", 0, 0, 254),
    f("high", "White point", 255, 1, 255),
    f("gamma", "Gamma", 1, 0.1, 5, 0.05),
    f("black", "Output black", 0, 0, 255),
    f("white", "Output white", 255, 0, 255),
)
fx(
    "curves",
    "Curves",
    L,
    CHANNEL,
    dict(type="curve", key="knots", title="Tone curve", default=[[0, 0], [64, 52], [192, 204], [255, 255]]),
)
fx(
    "auto",
    "Auto levels",
    L,
    pick("by", "Compute", ["All channels", "Per channel"]),
    f("clip", "Clip each tail (%)", 0.5, 0, 20, 0.05),
)
fx("invert", "Invert", L, CHANNEL)
fx(
    "hsl",
    "Hue, saturation & lightness",
    C,
    f("hue", "Hue (°)", 20, -180, 180),
    signed("saturation", "Saturation"),
    signed("lightness", "Lightness"),
    pick("range", "Colors", ["All", "Reds", "Yellows", "Greens", "Cyans", "Blues", "Magentas"]),
)
fx("vibrance", "Vibrance", C, signed("amount", "Vibrance", 30), signed("saturation", "Saturation"))
fx(
    "balance",
    "Color balance",
    C,
    pick("tone", "Range", ["All", "Shadows", "Midtones", "Highlights"]),
    signed("red", "Cyan to red", 10),
    signed("green", "Magenta to green"),
    signed("blue", "Yellow to blue"),
)
fx("warmth", "White balance", C, signed("temperature", "Temperature", 20), signed("tint", "Tint"))
fx(
    "mono",
    "Black & white",
    C,
    signed("red", "Red", 21),
    signed("green", "Green", 72),
    signed("blue", "Blue", 7),
)
fx("tint", "Recolor", C, color("color", "Tint"), pct("amount", "Strength", 80))
fx(
    "split",
    "Split toning",
    C,
    color("dark", "Shadows", "#254680"),
    color("light", "Highlights", "#FFD788"),
    pct("amount", "Strength", 25),
)
fx(
    "gradient",
    "Gradient map",
    C,
    color("dark", "Shadows", "#212A65"),
    color("mid", "Midtones", "#368CBD"),
    color("light", "Highlights", "#FFEDAC"),
    pct("center", "Midpoint", 50),
)
fx(
    "mixer",
    "Channel mixer",
    C,
    pick("target", "Output channel", ["Red", "Green", "Blue"]),
    *(
        f(k, n, 100 if k == "red" else 0, -200, 200)
        for k, n in zip(("red", "green", "blue"), ("Red", "Green", "Blue"))
    ),
    signed("offset", "Constant"),
)
fx(
    "selective",
    "Selective color",
    C,
    color("from", "Sample", "#CD4634"),
    color("to", "Replacement", "#1E99AF"),
    pct("range", "Tolerance", 25),
    pct("soft", "Softness", 25),
)
radius = f("radius", "Radius (px)", 3, 0.1, 150, 0.1)
fx("gaussian", "Gaussian blur", D, radius)
fx("box", "Box blur", D, radius)
fx("motion", "Motion blur", D, f("distance", "Length (px)", 20, 1, 160), f("angle", "Angle (°)", 0, -180, 180))
fx("median", "Median", D, f("radius", "Radius (px)", 1, 1, 4))
fx(
    "sharp",
    "Unsharp mask",
    D,
    radius,
    f("amount", "Amount (%)", 120, 0, 500),
    f("threshold", "Threshold", 3, 0, 255),
)
fx("clarity", "Clarity", D, f("radius", "Detail size (px)", 15, 0.1, 150, 0.1), signed("amount", "Clarity", 30))
fx("highpass", "High pass", D, radius, pct("amount", "Strength", 50))
fx("bloom", "Bloom", D, radius, pct("threshold", "Threshold", 50), pct("amount", "Strength", 50))
fx(
    "vignette",
    "Vignette",
    A,
    signed("amount", "Strength", -40),
    pct("radius", "Radius", 65),
    pct("x", "Center X"),
    pct("y", "Center Y"),
)
fx("poster", "Posterize", A, f("levels", "Levels", 6, 2, 64))
fx(
    "threshold",
    "Threshold",
    A,
    f("level", "Level", 128, 0, 255),
    color("dark", "Below", "#000000"),
    color("light", "Above", "#FFFFFF"),
)
fx("solarize", "Solarize", A, f("level", "Threshold", 128, 0, 255))
fx("pixel", "Mosaic", A, f("size", "Cell size (px)", 10, 2, 256))
fx("edge", "Detect edges", A, pct("amount", "Strength", 50))
fx(
    "noise",
    "Grain",
    A,
    pct("strength", "Amount", 10),
    f("seed", "Seed", 1, 0, 999999),
    pick("type", "Grain", ["Monochrome", "Color"]),
)
fx(
    "outline",
    "Outline",
    A,
    f("radius", "Width (px)", 2, 1, 24),
    color("color", "Outline", "#FFFFFF"),
    pick("position", "Position", ["Outside", "Inside", "Center"]),
)
fx(
    "shadow",
    "Drop shadow",
    A,
    f("blur", "Blur (px)", 7, 0, 180),
    f("dx", "Offset X", 4, -600, 600),
    f("dy", "Offset Y", 6, -600, 600),
    color("color", "Shadow", "#171731"),
    pct("strength", "Strength", 40),
)
fx(
    "twirl",
    "Twirl",
    A,
    f("angle", "Angle (°)", 32, -360, 360),
    pct("radius", "Radius", 50),
    pct("x", "Center X"),
    pct("y", "Center Y"),
)
fx(
    "lens",
    "Lens distortion",
    A,
    signed("amount", "Pinch or bulge", 30),
    pct("x", "Center X"),
    pct("y", "Center Y"),
)


fx(
    "color_lut",
    "Color lookup · LUT",
    C,
    dict(key="look", title="Look", type="lookup", default=color_lut.PRESETS[0]),
    pick("interpolation", "Interpolation", color_lut.INTERPOLATE),
    pick("space", "Input and output", color_lut.SPACES),
    pct("strength", "Strength", 100),
    description="Apply a saved color grade to the display. Import .cube, .3dl or Hald PNG, or estimate a look from matching images.",
)

photo_extra.install()


def catalog():
    return dict(
        effects=list(EFFECTS.values()),
        modes=MODE_NAMES,
        brushes=PAINT,
        kinds=KINDS,
        warp=photo_warp.catalog(),
        mask=photo_masks.guide(),
        repair=photo_repair.guide(),
        fill=photo_fill.guide(),
        colorTable=dict(**color_lut.GUIDE, swatches=color_lut.swatches()),
        maxLayers=MAX_LAYERS,
        maxPixels=MAX_PIXELS,
        units="px",
    )


def choice(value, options):
    require(isinstance(value, str) and value in options, "Choose an available layer option.")
    return value


def rgb(color):
    require(isinstance(color, str) and re.fullmatch(r"#[a-fA-F0-9]{6}", color), "Use a six-digit hex color.")
    return np.array([int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)], dtype=np.float32)


def validate(values, options):
    require(isinstance(values, dict) and set(values) <= set(options), "Unknown image layer field.")


def controls(effect, raw):
    from scipy.interpolate import PchipInterpolator

    items = EFFECTS[choice(effect, EFFECTS)]["controls"]
    validate(raw, [p["key"] for p in items])
    args = {}
    for p in items:
        key = p["key"]
        v = raw.get(key, p["default"])
        if p["type"] == "choice":
            value = choice(v, p["choices"])
        elif p["type"] == "color":
            value = rgb(v)
        elif p["type"] == "lookup":
            value = color_lut.unpackage(v)
        elif p["type"] == "curve":
            require(isinstance(v, list) and 2 <= len(v) <= 40, "Choose 2–40 curve points.")
            require(
                all(isinstance(pt, list) and len(pt) == 2 for pt in v),
                "Choose an input and output for each curve point.",
            )
            pts = np.array([[finite(x, "input", 0, 255), finite(y, "output", 0, 255)] for x, y in v])
            x, y = pts.T
            require((np.diff(x) > 0).all(), "Order the curve from left to right with distinct inputs.")
            value = PchipInterpolator(x, y)(np.arange(256).clip(x[0], x[-1])).astype("f") / 255
        else:
            value = (integer if p["step"] == 1 else finite)(v, p["title"], p["lo"], p["hi"])
        args[key] = value
    return args


def lum(x):
    return 0.3 * x[..., 0:1] + 0.59 * x[..., 1:2] + 0.11 * x[..., 2:3]


def clip(x):
    return np.clip(x, 0, 1)


def u8(x):
    return np.rint(clip(x) * 255).astype(np.uint8)


def set_lum(x, l):
    v = x + (l - lum(x))
    lo, hi = v.min(axis=-1, keepdims=True), v.max(axis=-1, keepdims=True)
    s = np.minimum(1, np.minimum(l / np.maximum(l - lo, 1e-8), (1 - l) / np.maximum(hi - l, 1e-8)))
    return clip(l + (v - l) * s)


def sat(x):
    return np.ptp(x, axis=-1, keepdims=True)


def set_sat(x, s):
    return (x - x.min(axis=-1, keepdims=True)) * (s / np.maximum(sat(x), 1e-8))


def blend(b, s, mode):
    """Blending on straight RGB samples. Alpha is applied separately."""
    if mode == "normal":
        return s
    if mode == "multiply":
        return b * s
    if mode == "screen":
        return b + s - b * s
    if mode == "darken":
        return np.minimum(b, s)
    if mode == "lighten":
        return np.maximum(b, s)
    if mode == "overlay":
        return blend(s, b, "hard light")
    if mode == "hard light":
        return np.where(s <= 0.5, 2 * b * s, 1 - 2 * (1 - b) * (1 - s))
    if mode == "soft light":
        d = np.where(b <= 0.25, ((16 * b - 12) * b + 4) * b, np.sqrt(b))
        return np.where(s <= 0.5, b - (1 - 2 * s) * b * (1 - b), b + (2 * s - 1) * (d - b))
    if mode == "dodge":
        return np.where(b == 0, 0, clip(b / np.maximum(1 - s, 1e-8)))
    if mode == "burn":
        return np.where(b == 1, 1, 1 - clip((1 - b) / np.maximum(s, 1e-8)))
    if mode == "difference":
        return np.abs(b - s)
    if mode == "exclusion":
        return b + s - 2 * b * s
    if mode == "add":
        return clip(b + s)
    if mode == "subtract":
        return clip(b - s)
    if mode == "divide":
        return clip(b / np.maximum(s, 1e-8))
    if mode == "linear burn":
        return clip(b + s - 1)
    if mode == "linear light":
        return clip(b + s * 2 - 1)
    if mode == "pin light":
        return np.where(s <= 0.5, np.minimum(b, 2 * s), np.maximum(b, s * 2 - 1))
    if mode == "vivid light":
        return np.where(s <= 0.5, blend(b, s * 2, "burn"), blend(b, s * 2 - 1, "dodge"))
    if mode == "hard mix":
        return (b + s >= 1).astype("f")
    if mode == "luminosity":
        return set_lum(b, lum(s))
    if mode == "color":
        return set_lum(s, lum(b))
    if mode == "saturation":
        return set_lum(set_sat(b, sat(s)), lum(b))
    if mode == "hue":
        return set_lum(set_sat(s, sat(b)), lum(b))
    raise ValueError("Choose a supported blend mode.")


def over(base, source, mode, strength, keep=False):
    b, ab = base[..., :3], base[..., 3:]
    s = source[..., :3]
    a = source[..., 3:] * strength
    if mode == "erase":
        return np.concatenate([b, ab * (1 - a)], axis=-1)
    mixed = blend(b, s, mode)
    if keep:
        return np.concatenate([clip(b + (mixed - b) * a), ab], axis=-1)
    alpha = ab + a * (1 - ab)
    premult = ((1 - ab) * s + ab * mixed) * a + b * ab * (1 - a)
    return np.concatenate([clip(premult / np.maximum(alpha, 1e-8)), alpha], axis=-1)


def mix(base, result, amount):
    # Interpolate premultiplied images. A masked adjustment cannot make an edge
    # more opaque just because the original had partial coverage.
    if np.isscalar(amount) and amount == 1:
        return result
    a, b = base[..., 3:], result[..., 3:]
    alpha = a + (b - a) * amount
    pm = base[..., :3] * a * (1 - amount) + result[..., :3] * b * amount
    return np.concatenate([clip(pm / np.maximum(alpha, 1e-8)), alpha], axis=-1)


def ramp(shape, x=50, y=50, angle=0, radial=False, width=100):
    h, w = shape
    i, j = np.ogrid[:h, :w]
    xx = j.astype("f") + 0.5 - w * x / 100
    yy = i.astype("f") + 0.5 - h * y / 100
    if radial:
        return np.hypot(xx, yy) / (max(w, h) * width * 0.005)
    c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
    return (xx * c + yy * s) / ((abs(w * c) + abs(h * s)) * width / 100) + 0.5


def tonal(img, e, p):
    x = img
    if e == "light":
        return clip((x - 0.5) * math.tan((p["contrast"] + 100) * math.pi / 400) + 0.5 + p["brightness"] / 100)
    if e == "exposure":
        return clip(x * 2 ** p["stops"] + p["offset"]) ** (1 / p["gamma"])
    if e == "shadows":
        g = lum(x)
        power = 100 / max(1, p["width"])
        return clip(
            x + (1 - x) * p["shadows"] * 0.01 * (1 - g) ** power + x * p["highlights"] * 0.01 * g**power
        )
    if e == "auto":
        lo, hi = np.percentile(
            x, [p["clip"], 100 - p["clip"]], axis=(0, 1) if p["by"] == "Per channel" else None
        ).astype("f")
        return np.where(hi - lo < 1e-6, x, clip((x - lo) / np.maximum(hi - lo, 1e-6)))
    if e == "invert":
        return 1 - x
    if e == "levels":
        require(p["low"] < p["high"], "The black point must be below the white point.")
        k = clip((x * 255 - p["low"]) / (p["high"] - p["low"])) ** (1 / p["gamma"])
        return (p["black"] + (p["white"] - p["black"]) * k) / 255
    if e == "curves":
        return p["knots"][u8(x)]
    raise ValueError("Choose a tone adjustment.")


def hue_change(x, p):
    # HSL in display RGB. Neutral gray is unchanged by hue/saturation edits.
    from skimage.color import hsv2rgb, rgb2hsv

    hsv = rgb2hsv(x)
    h, s, v = np.moveaxis(hsv, -1, 0)
    light = v * (1 - s / 2)
    sat = np.where((light > 0) & (light < 1), (v - light) / np.maximum(np.minimum(light, 1 - light), 1e-8), 0)
    weight = 1
    if p["range"] != "All":
        target = ["Reds", "Yellows", "Greens", "Cyans", "Blues", "Magentas"].index(p["range"]) / 6
        weight = clip(1.5 - np.abs((h - target + 0.5) % 1 - 0.5) * 9) * clip(sat * 12)
    l = clip(light + p["lightness"] * 0.01 * weight)
    sat = clip(sat * (1 + p["saturation"] * 0.01 * weight))
    hsv[..., 0] = (h + p["hue"] / 360 * weight) % 1
    hsv[..., 2] = l + sat * np.minimum(l, 1 - l)
    hsv[..., 1] = clip(2 * (1 - l / np.maximum(hsv[..., 2], 1e-8)))
    return hsv2rgb(hsv).astype("f")


def softness(d, tol, soft):
    return clip(1 - (d - tol * 0.01) / max(1e-7, soft * 0.01))


def tone_colors(x, e, p):
    if e == "hsl":
        return hue_change(x, p)
    if e == "vibrance":
        return clip(x + (x - lum(x)) * (p["amount"] * (1 - sat(x)) + p["saturation"]) * 0.01)
    if e == "balance":
        level = lum(x)
        w = {
            "All": 1,
            "Shadows": (1 - level) ** 2,
            "Midtones": 4 * level * (1 - level),
            "Highlights": level**2,
        }[p["tone"]]
        return clip(x + w * np.array([p["red"], p["green"], p["blue"]], "f") * 0.01)
    if e == "warmth":
        gains = np.exp(0.004 * np.array([p["temperature"], p["tint"], -p["temperature"]], "f"))
        return clip(x * gains)
    if e in ("mono", "mixer"):
        y = np.sum(x * np.array([p["red"], p["green"], p["blue"]], "f"), axis=2) * 0.01
        if e == "mono":
            return clip(y[..., None]).repeat(3, axis=-1)
        result = x.copy()
        result[..., ["Red", "Green", "Blue"].index(p["target"])] = clip(y + p["offset"] * 0.01)
        return result
    if e == "tint":
        color = set_lum(p["color"], lum(x))
    elif e == "split":
        color = p["dark"] + (p["light"] - p["dark"]) * lum(x)
    elif e == "gradient":
        z = lum(x)
        left = p["dark"] + (p["mid"] - p["dark"]) * clip(z / max(0.001, p["center"] * 0.01))
        return left + (p["light"] - p["mid"]) * clip(
            (z - p["center"] * 0.01) / max(0.001, 1 - p["center"] * 0.01)
        )
    elif e == "selective":
        mask = softness(
            np.linalg.norm(x - p["from"], axis=-1, keepdims=True) / math.sqrt(3), p["range"], p["soft"]
        )
        return clip(x + (p["to"] - p["from"]) * mask)
    else:
        raise ValueError("Choose a color adjustment.")
    return x + (color - x) * (p["amount"] * 0.01)


def as_image(v):
    return Image.fromarray(u8(v))


def array(pil):
    return np.asarray(pil, dtype=np.float32) * (1 / 255)


def detail(a, e, p):

    x = a[..., :3]
    if e == "median":
        return np.dstack((array(as_image(x).filter(ImageFilter.MedianFilter(p["radius"] * 2 + 1))), a[..., 3]))
    im = as_image(a).convert("RGBa")
    if e == "motion":
        # Rotate the line kernel, not the image, to avoid interpolation borders.
        from scipy.signal import fftconvolve

        n = p["distance"]
        angle = math.radians(p["angle"])
        t = np.linspace(-n / 2, n / 2, n * 4 + 1)
        size = 2 * (n // 2 + 2) + 1
        kernel = np.zeros((size, size), "f")
        xx = t * math.cos(angle) + size // 2
        yy = t * math.sin(angle) + size // 2
        ix, iy = xx.astype(int), yy.astype(int)
        for i in (0, 1):
            for j in (0, 1):
                np.add.at(kernel, (iy + j, ix + i), np.abs((1 - i - xx + ix) * (1 - j - yy + iy)))
        kernel /= kernel.sum()

        def convolve(v):
            k = size // 2
            return fftconvolve(np.pad(v, k, mode="reflect"), kernel, mode="valid")

        result = np.stack([convolve(v) for v in np.moveaxis(array(im), 2, 0)], axis=-1)
        result[..., :3] = clip(result[..., :3] / np.maximum(result[..., 3:], 1e-7))
        return clip(result)
    if e == "bloom":
        pixel = clip((lum(x) - p["threshold"] * 0.01) / max(0.001, 1 - p["threshold"] * 0.01)) * a[..., 3:]
        blur = array(as_image(x * pixel).filter(ImageFilter.GaussianBlur(p["radius"])))
        y = clip(x + (1 - x) * blur * p["amount"] * 0.01)
        return np.dstack((y, a[..., 3]))
    operation = ImageFilter.BoxBlur if e == "box" else ImageFilter.GaussianBlur
    blur = array(im.filter(operation(p["radius"])).convert("RGBA"))
    if e in ("gaussian", "box"):
        return blur
    diff = x - blur[..., :3]
    if e == "sharp":
        y = clip(x + np.where(np.abs(diff) >= p["threshold"] / 255, diff, 0) * p["amount"] * 0.01)
    elif e == "highpass":
        y = clip(0.5 + diff * p["amount"] * 0.02)
    elif e == "clarity":
        y = clip(x + lum(diff) * p["amount"] * 0.02)
    else:
        raise ValueError("Choose a filter.")
    return np.dstack((y, a[..., 3]))


def transform(im, params, size):

    validate(params, ["x", "y", "width", "height", "angle", "flipX", "flipY", "fit", "skew", "interpolation"])
    w, h = size
    iw, ih = im.size
    fit = choice(params.get("fit", "actual"), ["actual", "contain", "cover", "stretch"])
    st = {"actual": 1, "contain": min(w / iw, h / ih), "cover": max(w / iw, h / ih)}.get(fit, 1)
    dw = finite(params.get("width", iw * st if fit != "stretch" else w), "Width", 0.01, 100000)
    dh = finite(params.get("height", ih * st if fit != "stretch" else h), "Height", 0.01, 100000)
    x = finite(params.get("x", (w - dw) / 2), "X", -100000, 100000)
    y = finite(params.get("y", (h - dh) / 2), "Y", -100000, 100000)
    skew = math.tan(math.radians(finite(params.get("skew", 0), "Shear", -85, 85)))
    angle = math.radians(finite(params.get("angle", 0), "Angle", -36000, 36000))
    for k in ("flipX", "flipY"):
        require(type(params.get(k, False)) == bool, "Choose a valid flip option.")
    dx = iw / dw * (-1 if params.get("flipX") else 1)
    dy = ih / dh * (-1 if params.get("flipY") else 1)
    c, s = math.cos(angle), math.sin(angle)
    b, d = (c + s * skew) * dx, (s - c * skew) * dx
    e, f = -s * dy, c * dy
    cx, cy = x + dw * 0.5, y + dh * 0.5
    matrix = (b, d, iw * 0.5 - cx * b - cy * d, e, f, ih * 0.5 - cx * e - cy * f)
    mode = choice(params.get("interpolation", "Cubic"), ["Cubic", "Linear", "Nearest"])
    interp = {
        "Cubic": Image.Resampling.BICUBIC,
        "Linear": Image.Resampling.BILINEAR,
        "Nearest": Image.Resampling.NEAREST,
    }[mode]
    # A pure integer translation must preserve unassociated RGB, including the
    # low alpha pixels of imported documents. Resampling would quantize them.
    if dx == dy == 1 and not angle and not skew and int(x) == x and int(y) == y:
        copy = Image.new("RGBA", size)
        copy.paste(im.convert("RGBA"), (int(x), int(y)))
        return copy
    # Pillow resamples in premultiplied RGBA for non-nearest filters.
    return im.convert("RGBA").transform(size, Image.Transform.AFFINE, matrix, resample=interp)


def fx_layer(a, e, p):
    from scipy import ndimage as ndi

    if e == "color_lut":
        return color_lut.apply(a, p)
    if e in photo_extra.FILTERS:
        return photo_extra.apply(a, e, p)
    h, w = a.shape[:2]
    x = a[..., :3]
    alpha = a[..., 3]
    section = EFFECTS[e]["section"]
    if section == L:
        channel = p.get("channel", "RGB")
        if channel == "RGB":
            y = tonal(x, e, p)
        elif channel == "Luminance":
            y = set_lum(x, tonal(lum(x), e, p))
        else:
            y = x.copy()
            at = CHANNEL["choices"].index(channel) - 1
            y[..., at] = tonal(x[..., at], e, p)
    elif section == C:
        y = tone_colors(x, e, p)
    elif section == D:
        return detail(a, e, p)
    elif e == "vignette":
        d = ramp((h, w), p["x"], p["y"], radial=True)
        k = clip((d - p["radius"] * 0.01) * 1.8) ** 2
        y = clip(x + (p["amount"] * 0.01) * k[..., None])
    elif e == "poster":
        y = np.rint(x * (p["levels"] - 1)) / (p["levels"] - 1)
    elif e == "threshold":
        y = np.where(lum(x) >= p["level"] / 255, p["light"], p["dark"])
    elif e == "solarize":
        y = np.where(x >= p["level"] / 255, 1 - x, x)
    elif e == "pixel":
        n = p["size"]
        return array(
            as_image(a)
            .resize((max(1, round(w / n)), max(1, round(h / n))), Image.Resampling.BOX)
            .resize((w, h), Image.Resampling.NEAREST)
        )
    elif e == "edge":
        g = lum(x)[..., 0]
        y = clip(np.hypot(ndi.sobel(g, axis=0), ndi.sobel(g, axis=1)) * p["amount"] * 0.02)[..., None].repeat(
            3, -1
        )
    elif e == "noise":
        rng = np.random.default_rng(p["seed"])
        y = clip(
            x
            + rng.standard_normal((h, w, 3 if p["type"] == "Color" else 1), dtype=np.float32)
            * (p["strength"] * 0.004)
        )
    elif e in ("shadow", "outline"):
        if e == "shadow":
            shadow = as_image(alpha).filter(ImageFilter.GaussianBlur(p["blur"]))
            shade = Image.new("L", (w, h))
            shade.paste(shadow, (p["dx"], p["dy"]))
            outer, inner = array(shade) * p["strength"] * 0.01, None
        else:
            n = 2 * p["radius"] + 1
            outer = ndi.maximum_filter(alpha, n, mode="constant") if p["position"] != "Inside" else None
            inner = (
                clip(alpha - ndi.minimum_filter(alpha, n, mode="constant"))
                if p["position"] != "Outside"
                else None
            )
        solid = np.empty_like(a)
        solid[..., :3] = p["color"]
        if outer is not None:
            solid[..., 3] = outer
            a = over(solid, a, "normal", 1)
        if inner is not None:
            solid[..., 3] = inner
            a = over(a, solid, "normal", 1, True)
        return a
    elif e in ("twirl", "lens"):
        cx, cy = p["x"] * 0.01 * (w - 1), p["y"] * 0.01 * (h - 1)
        # Work in bands so displacement fields do not dominate memory.
        v = np.empty_like(a)
        pm = a.copy()
        pm[..., :3] *= pm[..., 3:]
        for j in range(0, h, 256):
            sy, sx = np.ogrid[j : min(j + 256, h), :w]
            dx, dy = sx.astype("f") - cx, sy.astype("f") - cy
            r = np.hypot(dx, dy) / max(w, h) * 2
            if e == "twirl":
                q = -math.radians(p["angle"]) * clip(1 - r / max(0.0001, p["radius"] * 0.01)) ** 2
                ix = dx * np.cos(q) - dy * np.sin(q)
                iy = dx * np.sin(q) + dy * np.cos(q)
            else:
                scale = 1 + (p["amount"] * 0.009) * clip(1 - r * r)
                ix, iy = dx * scale, dy * scale
            for k in range(4):
                v[j : j + 256, :, k] = ndi.map_coordinates(
                    pm[..., k], [iy + cy, ix + cx], order=1, mode="nearest"
                )
        v[..., :3] = clip(v[..., :3] / np.maximum(v[..., 3:], 1e-8))
        return v
    else:
        raise ValueError("Choose a supported effect.")
    return np.dstack((clip(y), alpha))


def points_of(stroke, w, h):
    pts = stroke.get("points", [])
    require(
        isinstance(pts, list)
        and 1 <= len(pts) <= 12000
        and all(isinstance(t, list) and len(t) == 2 for t in pts),
        "Draw a stroke of up to 12,000 points.",
    )
    return [(finite(x, "X", -w, 2 * w), finite(y, "Y", -h, 2 * h)) for x, y in pts]


def stamp(stroke, w, h, budget):
    validate(stroke, ["points", "mode", "color", "radius", "hardness", "flow", "sample", "strength"])
    pts = points_of(stroke, w, h)
    r = finite(stroke.get("radius", 15), "Brush radius", 0.25, 2000)
    hardness = finite(stroke.get("hardness", 0.8), "Hardness", 0, 1)
    flow = finite(stroke.get("flow", 1), "Flow", 0, 1)
    ox, oy = zip(*pts)
    extra = math.ceil(2 * r + 2)
    x, y = max(0, int(min(ox)) - extra), max(0, int(min(oy)) - extra)
    ex, ey = min(w, int(max(ox)) + extra), min(h, int(max(oy)) + extra)
    require(x < ex and y < ey, "Place the stroke on the image.")
    budget[0] -= (ey - y) * (ex - x)
    require(budget[0] >= 0, "Simplify or split the brush layer.")
    # Supersample short strokes for smooth sub-pixel coverage. Render into
    # their bounding rectangle, so a dab is independent of canvas size.
    scale = 3 if max(ex - x, ey - y) <= 1200 else 1
    mask = Image.new("L", ((ex - x) * scale, (ey - y) * scale))
    draw = ImageDraw.Draw(mask)
    path = [(round((i - x) * scale), round((j - y) * scale)) for i, j in pts]
    kernel = max(0.3, r * (0.5 + 0.5 * hardness) * scale)
    if len(pts) > 1:
        draw.line(path, fill=255, width=max(1, int(kernel * 2 + 0.5)), joint="curve")
    for u, v in (path[0], path[-1]):
        draw.ellipse([u - kernel, v - kernel, u + kernel, v + kernel], fill=255)
    blur = (1 - hardness) * r * 0.35 * scale
    if blur > 0:
        mask = mask.filter(ImageFilter.GaussianBlur(blur))
    if scale > 1:
        mask = mask.resize((ex - x, ey - y), Image.Resampling.BOX)
    return (slice(y, ey), slice(x, ex)), array(mask) * flow, pts


def mask_layer(a, raw, img, session, roi, budget):
    from images import region
    from lumen.core.roi import is_area, to_mask

    if raw is None:
        return 1.0
    validate(
        raw,
        [
            "kind",
            "region",
            "index",
            "invert",
            "feather",
            "low",
            "high",
            "color",
            "tolerance",
            "soft",
            "angle",
            "span",
            "cx",
            "cy",
            "strokes",
            *photo_fill.FIELDS,
            *photo_select.FIELDS,
            "expand",
            "hue",
            "saturation",
            "width",
            "fine",
            "coarse",
            "knots",
            "channel",
            "image",
            "density",
            "use",
            "visible",
            "combine",
        ],
    )
    h, w = a.shape[:2]
    kind = choice(
        raw.get("kind", "all"),
        photo_masks.KINDS,
    )
    if kind in ("all", "empty"):
        result = np.full((h, w), 1 if kind == "all" else 0, dtype="f")
    elif kind in ("selection", "saved", "region"):
        if kind == "region":
            r = region(raw.get("region"), img)
        elif kind == "saved":
            rois = session.roi_manager.rois
            require(rois, "Save a region before creating a mask from it.")
            r = rois[integer(raw.get("index"), "region", 0, len(rois) - 1)]
        else:
            r = roi
        require(is_area(r), "Draw an area before making this selection mask.")
        result = to_mask(r, (h, w)).astype("f")
    elif kind in photo_select.KINDS:
        result = photo_select.compute(kind, a, raw, budget)
    elif kind in photo_masks.DERIVED:
        result = photo_masks.evaluate(kind, a, raw, session)
    elif kind == "alpha":
        result = a[..., 3].copy()
    elif kind in photo_fill.SHAPES:
        result = gradient((h, w), kind, raw)
    else:
        soft = finite(raw.get("soft", 10), "Softness", 0, 100)
        if kind == "color":
            d = np.linalg.norm(a[..., :3] - rgb(raw.get("color", "#FFFFFF")), axis=2) / math.sqrt(3)
            result = softness(d, finite(raw.get("tolerance", 10), "Tolerance", 0, 100), soft)
        else:
            lo = finite(raw.get("low", 64), "Lower luminance", 0, 255)
            hi = finite(raw.get("high", 255), "Upper luminance", lo, 255)
            g = lum(a[..., :3])[..., 0]
            result = softness(np.maximum(lo / 255 - g, g - hi / 255), 0, soft)
    strokes = raw.get("strokes", [])
    require(isinstance(strokes, list) and len(strokes) <= 600, "Use up to 600 mask strokes.")
    for stroke in strokes:
        pos, m, _ = stamp(stroke, w, h, budget)
        keep = choice(stroke.get("mode", "reveal"), ["reveal", "hide"]) == "reveal"
        result[pos] += (float(keep) - result[pos]) * m
    expand = integer(raw.get("expand", 0), "Expand", -120, 120)
    if expand:
        from scipy import ndimage as ndi

        result = (ndi.maximum_filter if expand > 0 else ndi.minimum_filter)(result, 2 * abs(expand) + 1)
    feather = finite(raw.get("feather", 0), "Feather", 0, 250)
    if feather:
        result = array(as_image(result).filter(ImageFilter.GaussianBlur(feather)))
    require(isinstance(raw.get("invert", False), bool), "Choose a valid mask direction.")
    if raw.get("invert"):
        result = 1 - result
    return result[..., None]


def paint(base, strokes, original, mode, budget, keep=False):
    from scipy import ndimage as ndi

    require(isinstance(strokes, list) and len(strokes) <= 600, "Use up to 600 strokes per layer.")
    result = base.copy()
    h, w = base.shape[:2]
    for stroke in strokes:
        pos, alpha, pts = stamp(stroke, w, h, budget)
        op = choice(stroke.get("mode", "paint"), PAINT)
        strength = finite(stroke.get("strength", 0.5), "Strength", 0, 1)
        m = alpha[..., None]
        area = result[pos]
        x = area[..., :3]
        if op in ("paint", "erase"):
            solid = np.ones_like(area)
            solid[..., :3] = rgb(stroke.get("color", "#7251D1"))
            result[pos] = over(area, solid, "erase" if op == "erase" else mode, m, keep)
        elif op == "restore":
            result[pos] = mix(area, original[pos], m)
        elif op in ("clone", "heal"):
            sample = stroke.get("sample")
            require(
                isinstance(sample, list) and len(sample) == 2, "Set a source point before cloning or healing."
            )
            delta = np.array([finite(v, "sample", 0, n) for v, n in zip(sample, [w, h])]) - pts[0]
            box = (
                pos[1].start + delta[0],
                pos[0].start + delta[1],
                pos[1].stop + delta[0],
                pos[0].stop + delta[1],
            )
            donor = array(
                as_image(base).transform(
                    (area.shape[1], area.shape[0]),
                    Image.Transform.EXTENT,
                    box,
                    resample=Image.Resampling.BILINEAR,
                )
            )
            if op == "heal":
                # Transfer texture while matching local illumination.
                radius = max(1, float(stroke.get("radius", 15)) * 0.48)
                match = array(as_image(x).filter(ImageFilter.GaussianBlur(radius)))
                texture = donor[..., :3]
                mean = array(as_image(texture).filter(ImageFilter.GaussianBlur(radius)))
                donor[..., :3] = clip(texture + (match - mean))
            result[pos] = over(area, donor, mode, m, keep)
        elif op == "smudge":
            require(len(pts) >= 2, "Drag the brush to smudge.")
            d = np.asarray(pts)
            length = max(0.01, np.linalg.norm(d[-1] - d[0]))
            movement = (d[-1] - d[0]) * min(1, stroke.get("radius", 15) * 2 / length) * strength
            iy, ix = np.mgrid[pos]
            v = np.stack([iy.astype("f") - movement[1] * alpha, ix.astype("f") - movement[0] * alpha])
            smoothed = np.stack(
                [ndi.map_coordinates(result[..., i], v, order=1, mode="nearest") for i in range(4)], axis=-1
            )
            result[pos] = mix(area, smoothed, m)
        else:
            if op == "dodge":
                y = 1 - (1 - x) ** (1 + strength * 2)
            elif op == "burn":
                y = x ** (1 + strength * 2)
            elif op in ("blur", "sharpen"):
                blurred = array(
                    as_image(x).filter(
                        ImageFilter.GaussianBlur(max(0.5, finite(stroke.get("radius", 15)) * 0.15))
                    )
                )
                y = clip(x + (blurred - x) * strength * (1 if op == "blur" else -2))
            else:
                y = clip(x + (lum(x) - x) * strength * (1 if op == "desaturate" else -1))
            result[pos][..., :3] = x + (y - x) * m
    return result


def render(
    original,
    img,
    session,
    layers,
    roi=None,
    show_mask=None,
    show_freeze=None,
    hide_base=False,
    capture=None,
    mask_preview=None,
):
    """Render a plane without mutating its image, LUTs, selections or measurements."""
    from images import draw, select_image

    require(isinstance(layers, list) and len(layers) <= MAX_LAYERS, "Use up to 48 image layers.")
    w, h = original.size
    require(
        w * h <= MAX_PIXELS
        and w * h * sum(1 for v in layers if isinstance(v, dict) and v.get("visible", True)) <= BUDGET,
        "Use a smaller image, fewer layers or a cropped region for display edits.",
    )
    if show_freeze is not None:
        show_freeze = integer(show_freeze, "Liquify layer", 0, len(layers) - 1)
        require(
            show_mask is None
            and isinstance(layers[show_freeze], dict)
            and layers[show_freeze].get("kind") == "warp",
            "Preview a single liquify layer.",
        )
    if show_mask is not None:
        show_mask = integer(show_mask, "Mask layer", 0, len(layers) - 1)
    if capture:
        capture.start(original, img.name if img is not None else "Source", hide_base)
    original = array(original.convert("RGBA"))
    a = np.zeros_like(original) if hide_base else original
    budget = [BUDGET]
    for i, layer in enumerate(layers):
        try:
            validate(
                layer,
                [
                    "name",
                    "kind",
                    "visible",
                    "opacity",
                    "blend",
                    "clip",
                    "mask",
                    "masks",
                    "params",
                    "effect",
                    "source",
                    "part",
                    "usePartMask",
                    "transform",
                    "strokes",
                    "gradient",
                    *photo_fill.FIELDS,
                    "pattern",
                    "patternColor",
                    "period",
                    "weight",
                    "rotation",
                    "ink",
                    "paper",
                    "mode",
                    "stops",
                    "color",
                    "endColor",
                    "angle",
                    "span",
                    "cx",
                    "cy",
                    "position",
                    "behind",
                    "retain",
                ],
            )
            kind = choice(layer.get("kind"), KINDS)
            mode = choice(layer.get("blend", "normal"), MODE_NAMES)
            opacity = finite(layer.get("opacity", 1), "Opacity", 0, 1)
            keep = layer.get("clip", False)
            require(
                all(
                    isinstance(x, bool)
                    for x in (
                        keep,
                        layer.get("visible", True),
                        layer.get("behind", False),
                        layer.get("retain", False),
                    )
                ),
                "Choose valid layer flags.",
            )
            require(
                isinstance(layer.get("name", ""), str) and len(layer.get("name", "")) <= 100,
                "Enter a shorter layer name.",
            )
            if show_mask != i and show_freeze != i and (not layer.get("visible", True) or opacity <= 0):
                continue
            mask = photo_masks.composite(a, original, layer, img, session, roi, budget)
            if show_mask == i:
                return photo_select.preview(a, mask, {} if mask_preview is None else mask_preview)
            if kind == "repair" and np.isscalar(mask) and layer.get("mask") is not None:
                continue
            previous = a
            raw = None
            disabled_mask = None
            export_mask = mask
            strength = mask * opacity
            if kind in ("image", "fill"):
                if kind == "image":
                    target = select_image(session, layer.get("source", 0))
                    d = target.display
                    old = (d.t, d.z, d.c)
                    try:
                        position = layer.get("position", {})
                        validate(position, ["t", "z", "c"])
                        for k, limit in zip("tzc", [target.nt, target.nz, target.nc]):
                            if k in position:
                                setattr(d, k, integer(position[k], k, 0, limit - 1))
                        if "part" in layer:
                            from layer_files import get_part

                            part = get_part(target, layer["part"])
                            image = part.image
                            use = layer.get("usePartMask", part.use_mask)
                            require(isinstance(use, bool), "Select whether to apply the imported mask.")
                            if part.mask is not None:
                                mapped = transform(part.mask, layer.get("transform", {}), (w, h)).getchannel(
                                    "R"
                                )
                                if use:
                                    mask = mask * array(mapped)[..., None]
                                    strength = mask * opacity
                                    export_mask = mask
                                else:
                                    disabled_mask = mapped
                        else:
                            image = draw(target, session, {"overlays": False}, [])
                        source = array(transform(image, layer.get("transform", {}), (w, h)))
                    finally:
                        d.t, d.z, d.c = old
                else:
                    source = fill_layer((h, w), layer)
                if (
                    capture
                    and capture.supports(mode)
                    and not keep
                    and (not layer.get("behind") or mode == "normal")
                ):
                    raw = source
                if layer.get("behind"):
                    source[..., 3:] *= strength
                    a = over(source, a, mode, 1)
                else:
                    a = over(a, source, mode, strength, keep)
            elif kind == "opacity":
                a = a.copy()
                a[..., 3:] *= 1 - ((1 - mask) * opacity if layer.get("retain") else strength)
            elif kind == "paint":
                strokes = layer.get("strokes", [])
                a = mix(a, paint(a, strokes, original, mode, budget, keep), strength)
                if (
                    capture
                    and mode == "normal"
                    and not keep
                    and all(s.get("mode", "paint") == "paint" for s in strokes)
                ):
                    raw = paint(np.zeros_like(original), strokes, original, mode, [BUDGET])
            else:
                if kind == "warp":
                    result = photo_warp.apply(a, layer, budget, preview=show_freeze == i)
                    if show_freeze == i:
                        return as_image(result)
                elif kind == "repair":
                    result = photo_repair.repair(a, mask, layer.get("params", {}))
                elif kind == "transform":
                    result = array(transform(as_image(a), layer.get("transform", {}), (w, h)))
                else:
                    effect = layer.get("effect")
                    result = fx_layer(a, effect, controls(effect, layer.get("params", {})))
                if mode == "erase":
                    a = over(a, result, mode, strength)
                else:
                    if mode != "normal":
                        result[..., :3] = blend(a[..., :3], result[..., :3], mode)
                    if keep:
                        result[..., 3] = a[..., 3]
                    a = mix(a, result, strength)
                    if capture and mode == "normal" and np.all(result[..., 3] >= 1):
                        raw = result
            if capture:
                title = (
                    layer.get("name")
                    or (EFFECTS.get(layer.get("effect"), {}).get("name") if kind == "adjust" else None)
                    or kind.title()
                )
                if raw is not None:
                    capture.layer(
                        title, raw, export_mask, opacity, mode, layer.get("behind", False), disabled_mask
                    )
                else:
                    capture.baked(title, u8(previous), u8(a))
        except (ValueError, TypeError, KeyError, IndexError, ArithmeticError) as err:
            raise ValueError(f"Image layer {i + 1} · {str(err)[:180]}") from None
    output = as_image(a)
    if capture:
        capture.previous = output
    return output
