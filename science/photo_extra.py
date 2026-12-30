"""Additional live display adjustments and their parameter descriptors.

All kernels consume display RGBA in [0,1] and produce a new image. Local color
adjustments only average visible samples. Spatial and blur effects operate on
premultiplied samples and do not mutate a source or a prior layer.
"""

from __future__ import annotations

import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi

from core import require

# Machado, Oliveira & Fernandes (2009), supplementary endpoint matrices, applied
# in linear light. https://doi.org/10.1109/TVCG.2009.113
PROOF = {
    "Deuteranopia": [
        [0.367322, 0.860646, -0.227968],
        [0.280085, 0.672501, 0.047413],
        [-0.011820, 0.042940, 0.968881],
    ],
    "Protanopia": [
        [0.152286, 1.052583, -0.204868],
        [0.114503, 0.786281, 0.099216],
        [-0.003882, -0.048116, 1.051998],
    ],
    "Tritanopia": [
        [1.255528, -0.076749, -0.178779],
        [-0.078411, 0.930809, 0.147602],
        [0.004733, 0.691367, 0.303900],
    ],
    "Grayscale": [[0.2126, 0.7152, 0.0722]] * 3,
}
FILTERS = {}
EPS = 1e-7


def apply(a, key, p):
    return FILTERS[key](a, key, p)


def install():
    from photo import f, fx, pick, pct, color, signed

    def add(handler, key, name, section, *controls, description=""):
        fx(key, name, section, *controls, description=description)
        FILTERS[key] = handler

    def group(handler, section):
        return lambda key, name, *args, **kw: add(handler, key, name, section, *args, **kw)

    light = group(tones, "Develop")
    strength = pct("strength", "Strength (%)", 60)
    radius = f("radius", "Radius (px)", 12, 0.1, 180, 0.1)
    angle = f("angle", "Angle (°)", 0, -180, 180)
    center = [pct("x", "Center X"), pct("y", "Center Y")]
    light(
        "filmic",
        "Filmic contrast",
        f("ev", "Exposure (EV)", 0, -5, 5, 0.05),
        f("contrast", "Slope", 1.3, 0.15, 4, 0.05),
        pct("pivot", "Middle gray", 42),
        pct("black", "Black lift", 2),
        pct("white", "White point", 96),
    )
    light(
        "compression",
        "Local tone compression",
        radius,
        signed("base", "Compression", 45),
        signed("detail", "Fine contrast", 15),
    )
    light(
        "dehaze",
        "Haze removal",
        f("radius", "Neighborhood (px)", 8, 1, 100),
        strength,
        pct("floor", "Minimum transmission", 25),
    )
    light(
        "even",
        "Even lighting",
        f("radius", "Background (px)", 36, 1, 450),
        pick("method", "Correction", ["Divide", "Subtract"]),
        pick("channel", "Apply to", ["Brightness", "Each channel"]),
        strength,
    )
    light(
        "equalize", "Equalize histogram", pick("channel", "Apply to", ["Brightness", "Each channel"]), strength
    )
    light("midtone", "Midtone contrast", signed("amount", "Contrast", 35), pct("pivot", "Midpoint", 50))
    light(
        "neutral",
        "Neutral gray",
        color("sample", "Neutral sample", "#DFC69A"),
        strength,
        description="Pick an area that should look gray.",
    )
    light(
        "zone",
        "Tonal ranges",
        signed("darks", "Blacks", 4),
        signed("shadows", "Shadows", 10),
        signed("mid", "Midtones"),
        signed("lights", "Highlights", -10),
        signed("bright", "Whites", -4),
    )
    light(
        "recover",
        "Highlight recovery",
        pct("level", "Threshold", 85),
        strength,
        description="Neutralizes bright color fringes in the display. Clipped source values cannot be recovered.",
    )
    c = group(tones, "Color tools")
    c(
        "wheels",
        "Three-way color",
        color("dark", "Shadows", "#384f83"),
        color("mid", "Midtones", "#9f8d82"),
        color("light", "Highlights", "#eac891"),
        strength,
    )
    c(
        "cmyk",
        "Selective ink",
        pick(
            "range",
            "Colors",
            [
                "Reds",
                "Yellows",
                "Greens",
                "Cyans",
                "Blues",
                "Magentas",
                "Highlights",
                "Neutrals",
                "Shadows",
                "All",
            ],
        ),
        signed("cyan", "Cyan", -30),
        signed("magenta", "Magenta"),
        signed("yellow", "Yellow"),
        signed("key", "Black"),
        pick("method", "Method", ["Relative", "Absolute"]),
    )
    c(
        "band",
        "Hue band",
        f("center", "Source hue (°)", 15, 0, 360),
        f("width", "Half width (°)", 24, 0, 180),
        pct("soft", "Softness", 12),
        f("hue", "Hue shift (°)", 70, -180, 180),
        signed("sat", "Saturation"),
        signed("brightness", "Brightness"),
    )
    c(
        "lab",
        "Lab color",
        signed("light", "Lightness"),
        signed("a", "Green to red", 6),
        signed("b", "Blue to yellow", 8),
        signed("chroma", "Chroma", 10),
    )
    c(
        "simulate",
        "Color vision proof",
        pick("mode", "Simulate", list(PROOF)),
        description="Approximate color vision or grayscale in linear sRGB. This proof layer appears in display exports.",
    )
    c(
        "channel_view",
        "Isolate channel",
        pick(
            "channel",
            "Channel",
            ["Red", "Green", "Blue", "Alpha", "Luminance", "Saturation", "Lightness", "Value", "Minimum"],
        ),
        color("color", "Tint", "#FFFFFF"),
    )
    c(
        "preserve",
        "Selective desaturation",
        color("sample", "Keep color", "#d94432"),
        f("width", "Hue range (±°)", 30, 0, 180),
        pct("soft", "Softness", 15),
        pct("strength", "Desaturate (%)", 100),
    )
    c(
        "photo_filter",
        "Photo filter",
        color("color", "Filter", "#ec8924"),
        pct("amount", "Density", 30),
        pick("light", "Brightness", ["Preserve", "Filter too"]),
    )
    c(
        "palette",
        "Palette quantization",
        f("colors", "Colors", 16, 2, 256),
        pick("dither", "Dithering", ["None", "Floyd–Steinberg"]),
    )
    detail = group(details, "Restoration")
    detail(
        "guided",
        "Edge-preserving blur",
        f("radius", "Radius (px)", 6, 1, 160),
        f("epsilon", "Tolerance (%)", 8, 0.1, 100, 0.1),
    )
    detail(
        "wavelet",
        "Multiscale denoise",
        pct("luma", "Brightness noise", 30),
        pct("chroma", "Color noise", 60),
        f("levels", "Scales", 3, 1, 5),
        pct("detail", "Preserve edges", 75),
    )
    detail(
        "dust",
        "Dust & scratches",
        f("radius", "Radius (px)", 1, 1, 4),
        f("threshold", "Threshold", 24, 0, 255),
        pick("mode", "Specks", ["Both", "Light", "Dark"]),
    )
    detail(
        "deconvolve",
        "Iterative sharpen",
        f("radius", "Blur sigma (px)", 1, 0.2, 6, 0.1),
        f("passes", "Iterations", 4, 1, 20),
        strength,
        pct("damping", "Damping", 20),
    )
    detail(
        "frequency",
        "Frequency separation",
        radius,
        pick("band", "Show", ["High", "Low", "Recombined"]),
        signed("detail", "Detail gain", 0),
        description="High shows the residual around 50% gray. Recombined preserves the original when detail gain is zero.",
    )
    detail(
        "local_contrast",
        "Local contrast",
        f("size", "Tile size (px)", 32, 4, 512),
        f("limit", "Clip limit (%)", 2, 0.5, 20, 0.5),
        strength,
    )
    detail(
        "minimum",
        "Minimum filter",
        f("radius", "Radius (px)", 2, 1, 100),
        pick("mode", "Channel", ["Color", "Alpha"]),
    )
    detail(
        "maximum",
        "Maximum filter",
        f("radius", "Radius (px)", 2, 1, 100),
        pick("mode", "Channel", ["Color", "Alpha"]),
    )
    detail(
        "defringe",
        "Defringe",
        color("sample", "Fringe color", "#ae36e6"),
        pct("range", "Tolerance", 18),
        radius,
        strength,
    )
    detail(
        "unmatte",
        "Color to alpha",
        color("matte", "Remove", "#FFFFFF"),
        pct("strength", "Strength", 100),
        description="Reconstructs transparency around the selected matte color, including antialiased edges.",
    )
    detail(
        "clean_edge",
        "Extend edge colors",
        f("radius", "Distance (px)", 2, 1, 120),
        pct("alpha", "Solid above (%)", 90),
        strength,
    )
    detail(
        "alpha_levels",
        "Alpha levels",
        f("low", "Black", 20, 0, 254),
        f("high", "White", 235, 1, 255),
        f("gamma", "Gamma", 1, 0.05, 5, 0.05),
    )
    from photo_optics import register

    register(group, radius, center, angle, strength)


def clip(v):
    return np.clip(v, 0, 1)


def mix(x, y, t):
    return x + (y - x) * t


def srgb_to_linear(v):
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(v):
    v = clip(v)
    return np.where(v <= 0.0031308, 12.92 * v, 1.055 * np.power(v, 1 / 2.4) - 0.055)


def proof(x, mode):
    return linear_to_srgb(srgb_to_linear(x) @ np.array(PROOF[mode], "f").T)


def blur(f, sigma):
    """Gaussian approximation by three boxes for large radii."""
    if sigma <= 0:
        return f
    if sigma < 3:
        return ndi.gaussian_filter(f, (sigma, sigma) + (0,) * (f.ndim - 2), mode="reflect")
    n = max(1, int(round(2 * sigma)))
    n = n // 2 * 2 + 1
    for _ in range(3):
        f = box(f, n)
    return f


def box(f, n):
    return ndi.uniform_filter(f, (n, n) + (1,) * (f.ndim - 2), mode="reflect")


def visible_mean(x, a, sigma):
    weight = blur(a, sigma)
    return np.where(weight > EPS, blur(x * a, sigma) / np.maximum(weight, EPS), x)


def histogram(x, valid):
    bins = np.rint(x * 255).astype("u1")
    counts = np.bincount(bins[valid], minlength=256)
    if np.count_nonzero(counts) < 2:
        return x
    cdf = np.cumsum(counts)
    lo = cdf[np.nonzero(counts)[0][0]]
    return clip(((cdf - lo) / (cdf[-1] - lo)).astype("f")[bins])


def tones(a, e, p):
    from photo import lum, set_lum, softness, as_image, array
    from skimage.color import rgb2hsv, hsv2rgb

    x = a[..., :3]
    alpha = a[..., 3:]
    g = lum(x)
    s = p.get("strength", 100) * 0.01
    if e == "filmic":
        require(p["white"] > p["black"], "Set the white point above black.")
        # Smooth log-odds curve with endpoints fixed before matte adjustment.
        pivot = max(0.001, min(0.999, p["pivot"] * 0.01))
        k = (pivot / (1 - pivot)) ** (1 - p["contrast"]) * 2 ** p["ev"]
        rise = k * np.power(x, p["contrast"])
        y = (p["black"] + (p["white"] - p["black"]) * rise / (rise + np.power(1 - x, p["contrast"]))) / 100
    elif e == "compression":
        base = visible_mean(g, alpha, p["radius"])
        local = 0.5 + (base - 0.5) * (1 - 0.01 * p["base"]) + (g - base) * (1 + 0.01 * p["detail"])
        y = set_lum(x, clip(local))
    elif e == "dehaze":
        dark = ndi.minimum_filter(np.where(alpha[..., 0] > 0.05, x.min(axis=-1), 1.0), 2 * p["radius"] + 1)
        picked = alpha[..., 0] > 0.05
        if not picked.any():
            return a.copy()
        sample = (dark >= np.percentile(dark[picked], 99.8)) & picked
        air = np.maximum(0.025, x[sample].mean(axis=0))
        v = ndi.minimum_filter(np.min(x / air, axis=2), 2 * p["radius"] + 1)
        transmission = clip(1 - blur(v, min(10, p["radius"] * 0.5)) * s)
        y = air + (x - air) / np.maximum(transmission[..., None], max(0.02, p["floor"] * 0.01))
    elif e in ("even", "equalize"):
        v = g if p["channel"] == "Brightness" else x
        if e == "even":
            base = visible_mean(v, alpha, p["radius"])
            avg = (v * alpha).sum((0, 1), dtype=np.float64) / max(float(alpha.sum()), EPS)
            corrected = v * avg / np.maximum(base, 0.005) if p["method"] == "Divide" else v + avg - base
        else:
            corrected = np.stack([histogram(t, alpha[..., 0] > 0.05) for t in np.moveaxis(v, -1, 0)], -1)
        y = mix(x, set_lum(x, clip(corrected)) if v is g else corrected, s)
    elif e == "midtone":
        pivot = p["pivot"] * 0.01
        y = set_lum(x, clip(g + (g - pivot) * 4 * g * (1 - g) * (0.01 * p["amount"])))
    elif e == "neutral":
        sample = np.maximum(p["sample"], 0.02)
        y = mix(x, x * lum(sample) / sample, s)
    elif e == "zone":
        nodes = np.array([p[k] for k in ("darks", "shadows", "mid", "lights", "bright")]) * 0.005
        y = set_lum(x, clip(g + np.interp(g, np.linspace(0, 1, 5), nodes)))
    elif e == "recover":
        threshold = p["level"] * 0.01
        t = clip((np.max(x, axis=2, keepdims=True) - threshold) / max(0.001, 1 - threshold))
        y = mix(x, g, t * s)
    elif e == "wheels":
        y = p["dark"] * (1 - g) ** 2 + p["mid"] * 2 * g * (1 - g) + p["light"] * g * g
        y = mix(x, set_lum(y, g), s)
    elif e == "cmyk":
        name = p["range"]
        if name in ("Reds", "Yellows", "Greens", "Cyans", "Blues", "Magentas"):
            h = rgb2hsv(x)
            center = ("Reds", "Yellows", "Greens", "Cyans", "Blues", "Magentas").index(name) / 6
            band = clip(1 - 6 * np.abs((h[..., 0] - center + 0.5) % 1 - 0.5)) * h[..., 1]
            band = band[..., None]
        elif name == "Highlights":
            band = clip(2 * g - 1)
        elif name == "Shadows":
            band = clip(1 - 2 * g)
        elif name == "Neutrals":
            band = clip(1 - np.abs(2 * g - 1))
        else:
            band = 1
        ink = (np.array([p["cyan"], p["magenta"], p["yellow"]], "f") + p["key"]) * 0.01
        scale = 1 if p["method"] == "Absolute" else np.where(ink > 0, x, 1 - x)
        y = x - scale * band * ink
    elif e in ("band", "preserve"):
        hsv = rgb2hsv(x)
        target = p["center"] if e == "band" else float(rgb2hsv(p["sample"])[0] * 360)
        distance = np.abs((hsv[..., 0] * 360 - target + 180) % 360 - 180)
        chosen = softness(distance / 180, p["width"] / 180 * 100, p["soft"])
        if e == "band":
            hsv[..., 0] = (hsv[..., 0] + chosen * p["hue"] / 360) % 1
            hsv[..., 1] = clip(hsv[..., 1] * (1 + chosen * p["sat"] * 0.01))
            hsv[..., 2] = clip(hsv[..., 2] * (1 + chosen * p["brightness"] * 0.01))
            y = hsv2rgb(hsv)
        else:
            y = mix(x, g, (1 - chosen[..., None]) * s)
    elif e == "lab":
        from skimage.color import rgb2lab, lab2rgb
        import warnings

        img = rgb2lab(x)
        img[..., 0] = np.clip(img[..., 0] + p["light"], 0, 100)
        img[..., 1:] = img[..., 1:] * (1 + 0.01 * p["chroma"]) + [p["a"], p["b"]]
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            y = lab2rgb(img)
    elif e == "simulate":
        y = proof(x, p["mode"])
    elif e == "channel_view":
        from photo_masks import channel

        y = channel(a, p["channel"])[..., None] * p["color"]
    elif e == "photo_filter":
        y = x * (1 + (p["color"] - 1) * p["amount"] * 0.01)
        if p["light"] == "Preserve":
            y = set_lum(y, g)
    elif e == "palette":
        require(x.shape[0] * x.shape[1] <= 8_000_000, "Reduce to 8 million pixels for palette quantization.")
        rgb = as_image(x)
        pal = rgb.quantize(colors=p["colors"], method=Image.Quantize.MEDIANCUT)
        if p["dither"] != "None":
            pal = rgb.quantize(palette=pal, dither=Image.Dither.FLOYDSTEINBERG)
        y = array(pal.convert("RGB"))
    else:
        raise ValueError("Choose a tone or color effect.")
    return np.concatenate([clip(y).astype("f"), alpha], axis=2)


def details(a, e, p):
    from photo import lum, set_lum, softness

    x = a[..., :3]
    alpha = a[..., 3:]
    g = lum(x)
    h, w = x.shape[:2]
    strength = 0.01 * p.get("strength", 100)
    if e == "guided":
        k = 2 * p["radius"] + 1
        # A local linear estimate guided by display luminance.
        mass = np.maximum(box(alpha, k), EPS)
        avg = lambda x: box(alpha * x, k) / mass
        mg, mx = avg(g), avg(x)
        slope = (avg(g * x) - mg * mx) / (np.maximum(avg(g * g) - mg * mg, 0) + (0.01 * p["epsilon"]) ** 2)
        intercept = mx - slope * mg
        y = avg(slope) * g + avg(intercept)
    elif e == "wavelet":
        base = x
        accum = np.zeros_like(x)
        for level in range(p["levels"]):
            low = visible_mean(base, alpha, 0.9 * 2**level)
            diff = base - low
            fine = lum(diff)
            chroma = diff - fine
            weight = 1 - clip(np.abs(fine) * 10) * (0.01 * p["detail"])
            reduce = lambda v, t: np.sign(v) * np.maximum(0, np.abs(v) - weight * (t * 0.0012 / (2**level)))
            accum += reduce(fine, p["luma"]) + reduce(chroma, p["chroma"])
            base = low
        y = base + accum
    elif e == "dust":
        r = p["radius"]
        require(h * w * (2 * r + 1) ** 2 < 250_000_000, "Reduce the image or dust radius.")
        mid = ndi.median_filter(x, (2 * r + 1, 2 * r + 1, 1))
        difference = lum(x - mid)
        d = {"Both": np.abs(difference), "Light": difference, "Dark": -difference}[p["mode"]]
        y = np.where(d > p["threshold"] / 255, mid, x)
    elif e == "deconvolve":
        require(
            h * w * p["passes"] * (1 + p["radius"] / 2) < 240_000_000,
            "Use fewer iterations or reduce the radius.",
        )
        sigma = p["radius"]
        kernel = lambda a: ndi.gaussian_filter(a, sigma, mode="reflect")
        observed = g[..., 0]
        estimate = observed.copy()
        for _ in range(p["passes"]):
            err = observed / np.maximum(kernel(estimate), 1e-5)
            raw = kernel(err) - 1
            gain = np.abs(raw) / (np.abs(raw) + 1e-6 + p["damping"] * 0.008)
            estimate = clip(estimate * (1 + raw * gain))
        y = set_lum(x, mix(g, estimate[..., None], strength))
    elif e == "frequency":
        low = visible_mean(x, alpha, p["radius"])
        high = (x - low) * (1 + p["detail"] * 0.01)
        y = low if p["band"] == "Low" else (low + high if p["band"] == "Recombined" else 0.5 + 0.5 * high)
    elif e == "local_contrast":
        from skimage.exposure import equalize_adapthist

        size = min(p["size"], max(1, h), max(1, w))
        require((w // size + 1) * (h // size + 1) < 100000, "Increase the tile size.")
        if np.ptp(g) < 1e-6:
            return a.copy()
        y = set_lum(
            x,
            mix(
                g,
                equalize_adapthist(clip(g[..., 0]), kernel_size=size, clip_limit=p["limit"] * 0.01)[..., None],
                strength,
            ),
        )
    elif e in ("minimum", "maximum"):
        fn = ndi.maximum_filter if e == "maximum" else ndi.minimum_filter
        k = 2 * p["radius"] + 1
        if p["mode"] == "Alpha":
            y = x
            alpha = fn(alpha, (k, k, 1))
        else:
            y = fn(x, (k, k, 1))
    elif e == "defringe":
        fringe = softness(np.linalg.norm(x - p["sample"], axis=2) / math.sqrt(3), p["range"], 18)[..., None]
        c = visible_mean(x, alpha, p["radius"])
        y = mix(x, set_lum(c, g), fringe * strength)
    elif e == "unmatte":
        matte = p["matte"]
        f = np.maximum((x - matte) / np.maximum(1 - matte, EPS), (matte - x) / np.maximum(matte, EPS))
        coverage = np.maximum(f.max(axis=2, keepdims=True), EPS)
        coverage = mix(1, coverage, strength)
        y = (x - matte) / np.maximum(coverage, EPS) + matte
        alpha = clip(alpha * coverage)
    elif e == "clean_edge":
        solid = alpha[..., 0] >= p["alpha"] * 0.01
        if not solid.any() or solid.all():
            return a.copy()
        distance, coords = ndi.distance_transform_edt(~solid, return_indices=True)
        y = mix(x, x[tuple(coords)], (distance[..., None] <= p["radius"]) * strength)
    elif e == "alpha_levels":
        require(p["low"] < p["high"], "Choose a white point above black.")
        alpha = clip((alpha * 255 - p["low"]) / (p["high"] - p["low"])) ** (1 / p["gamma"])
        y = x
    else:
        raise ValueError("Choose a detail effect.")
    return np.concatenate([clip(y).astype("f"), alpha], axis=2)


def sheet(source, settings):
    """Render the contact sheet once for the browser and the local MCP."""
    from core import integer
    from photo import validate, EFFECTS, as_image, array, controls, fx_layer
    from images import png
    from lumen.core.overlay_render import _font

    validate(settings, ["effects", "width", "columns", "labels"])
    ids = settings.get("effects", list(EFFECTS))
    require(isinstance(ids, list) and 1 <= len(ids) <= 140, "Choose up to 140 adjustments.")
    tw = integer(settings.get("width", 160), "Tile width", 72, 320)
    th = round(tw * 2 / 3)
    cols = min(len(ids), integer(settings.get("columns", 6), "Columns", 1, 14))
    rows = math.ceil(len(ids) / cols)
    labels = settings.get("labels", True)
    require(isinstance(labels, bool), "Choose whether to label the previews.")
    extra = 24 if labels else 0
    require(
        rows * (th + extra) < 9000 and rows * cols * tw * (th + extra) < 10_000_000,
        "Reduce tile width or adjust columns.",
    )
    sheet = Image.new("RGBA", (tw * cols, (th + extra) * rows), "white" if labels else (0, 0, 0, 0))
    draw = ImageDraw.Draw(sheet)
    image = source.convert("RGBA")
    image.thumbnail((tw, th), Image.Resampling.LANCZOS)
    a = array(image)
    cells = []
    for i, item in enumerate(ids):
        if isinstance(item, str):
            item = dict(id=item)
        validate(item, ["id", "params"])
        key = item.get("id")
        require(isinstance(key, str) and key in EFFECTS, "Choose an adjustment from the layer catalog.")
        cfg = controls(key, item.get("params", {}))
        pixels = as_image(fx_layer(a, key, cfg))
        x, y = (i % cols) * tw, (i // cols) * (th + extra)
        sheet.alpha_composite(pixels, (x + (tw - pixels.width) // 2, y + (th - pixels.height) // 2))
        name = EFFECTS[key]["name"]
        if labels:
            label = f"{i + 1} · {name}"
            size = 12
            while size > 7 and draw.textlength(label, font=_font(size)) > tw - 8:
                size -= 1
            if draw.textlength(label, font=_font(size)) > tw - 8:
                label = str(i + 1)
            draw.text((x + tw // 2, y + th + 10), label, font=_font(size), anchor="mm", fill="#29283C")
        cells.append(dict(index=i + 1, id=key, x=x, y=y, name=name))
    return dict(cells=cells, columns=cols, rows=rows, width=tw, height=th + extra, preview=png(sheet, None))
