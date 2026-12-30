"""Scalable display fills anchored to the image, independent of preview size."""

from __future__ import annotations

import math
import numpy as np
from core import finite, require
from display_luts import interpolate

FIELDS = ("aspect", "repeat", "turns", "offset")
SHAPES = ["linear", "reflected", "radial", "ellipse", "diamond", "square", "conic", "spiral"]
MOTIFS = [
    "none",
    "dots",
    "rings",
    "stripes",
    "crosshatch",
    "grid",
    "checker",
    "bricks",
    "honeycomb",
    "waves",
    "zigzag",
    "triangles",
    "crosses",
]
EXTEND = ["pad", "repeat", "mirror"]
MODES = ["rgb", "linear", "oklab", "steps"]


def guide():
    return dict(
        gradient=["solid", *SHAPES],
        repeat=EXTEND,
        mode=MODES,
        pattern=MOTIFS,
        settings="For kind=fill use color, or endColor and a gradient, or 2–32 stops [position 0–1, #rrggbb, optional opacity 0–1]. Stops replace color and endColor. Use mode rgb (default), linear light, oklab or steps. Stops are ordered by position. Stops at 0 and 1 are required.",
        geometry="Fills and masks (kind=gradient name) use cx, cy in % (-100 to 200), clockwise angle (-360 to 360°), span (0.1–1000%), aspect (1–1000%), offset (-1000 to 1000%), turns (0.1–32) for spiral and conic, and repeat (pad, repeat, mirror). Linear spans the projected bounding box. Other shapes use half the long edge as radius. Aspect sets the minor to major axis ratio.",
        texture="Overlay a pattern on any fill, with patternColor (#rrggbb), period (2–2000 px), weight (1–100%), rotation (-360 to 360°), ink (0–100%) and paper (0–100%). Set paper to 0 for transparent gaps.",
        example=dict(
            kind="fill",
            gradient="ellipse",
            aspect=60,
            angle=-20,
            mode="oklab",
            stops=[[0, "#FFBB4C"], [0.35, "#EF7777", 0.9], [1, "#333488", 0.4]],
            pattern="dots",
            period=24,
            patternColor="#FFFFFF",
            ink=30,
        ),
    )


def coords(shape, p, rotation):
    h, w = shape
    i, j = np.ogrid[:h, :w]
    xx = j.astype("f") + 0.5 - w * finite(p.get("cx", 50), "Center X", -100, 200) / 100
    yy = i.astype("f") + 0.5 - h * finite(p.get("cy", 50), "Center Y", -100, 200) / 100
    angle = math.radians(finite(p.get(rotation, 0), "Angle", -360, 360))
    c, s = math.cos(angle), math.sin(angle)
    return xx * c + yy * s, yy * c - xx * s, abs(w * c) + abs(h * s)


def gradient(shape, style, p):
    from photo import choice

    u, v, proj = coords(shape, p, "angle")
    span = finite(p.get("span", 100), "Size", 0.1, 1000) * 0.01
    r = max(shape) * span * 0.5
    ratio = finite(p.get("aspect", 100), "Aspect", 1, 1000) * 0.01
    cycles = finite(p.get("turns", 1), "Turns", 0.1, 32)
    if style == "linear":
        t = u / (proj * span) + 0.5
    elif style == "reflected":
        t = np.abs(u) / r
    elif style in ("conic", "spiral"):
        t = np.arctan2(v, u) / (2 * math.pi)
        if style == "spiral":
            t = t + np.hypot(u, v / ratio) / r
        t = np.mod(t, 1) * cycles
    elif style == "radial":
        t = np.hypot(u, v) / r
    elif style == "ellipse":
        t = np.hypot(u, v / ratio) / r
    elif style == "diamond":
        t = (np.abs(u) + np.abs(v) / ratio) / r
    elif style == "square":
        t = np.maximum(np.abs(u), np.abs(v) / ratio) / r
    else:
        raise ValueError("Choose a supported gradient.")
    t += finite(p.get("offset", 0), "Gradient offset", -1000, 1000) * 0.01
    mode = choice(p.get("repeat", "repeat" if style in ("conic", "spiral") else "pad"), EXTEND)
    if mode == "repeat":
        return np.mod(t, 1)
    if mode == "mirror":
        return 1 - np.abs(np.mod(t, 2) - 1)
    return np.clip(t, 0, 1)


def colors(a, t, l):
    from photo import rgb, choice

    raw = l.get("stops", [[0, l.get("color", "#7954D9")], [1, l.get("endColor", "#FFFFFF")]])
    require(isinstance(raw, list) and 2 <= len(raw) <= 32, "Choose 2–32 gradient stops.")
    x = []
    cols = []
    alpha = []
    for stop in raw:
        require(
            isinstance(stop, list) and len(stop) in (2, 3), "Use [position, #rrggbb, optional opacity] stops."
        )
        x.append(finite(stop[0], "Stop position", 0, 1))
        cols.append(rgb(stop[1]))
        alpha.append(finite(stop[2] if len(stop) == 3 else 1, "Stop opacity", 0, 1))
    require(x[0] == 0 and x[-1] == 1 and np.all(np.diff(x) > 0), "Order distinct stops from 0 to 1.")
    mode = choice(l.get("mode", "rgb"), MODES)
    if mode == "steps":
        centers = np.asarray(x)
        lut = np.column_stack([cols, alpha]).astype("f")
        a[:] = lut[np.searchsorted((centers[:-1] + centers[1:]) * 0.5, t, side="right")]
        return
    if mode == "rgb":
        if len(cols) == 2:
            a[..., :3] = cols[0] + (cols[1] - cols[0]) * t[..., None]
        else:
            for j, c in enumerate(np.array(cols).T):
                a[..., j] = np.interp(t, x, c)
    else:
        lut = interpolate([s[1] for s in raw], x, mode, samples=8193).astype("f") / 255
        a[..., :3] = lut[np.rint(t * 8192).astype(np.int32)]
    if not all(v == 1 for v in alpha):
        a[..., 3] = np.interp(t, x, alpha)


def pattern(shape, name, l):
    """Signed distance to the repeating motif, with a one-pixel transition."""
    x, y, _ = coords(shape, l, "rotation")
    d = finite(l.get("period", 24), "Pattern spacing", 2, 2000)
    weight = finite(l.get("weight", 100 if name == "checker" else 25), "Pattern weight", 1, 100) / 100

    def wave(t, w=d):
        return np.abs(np.mod(t + w * 0.5, w) - w * 0.5)

    u = wave(x)
    v = wave(y)
    if name == "dots":
        z = np.hypot(u, v) - weight * d * 0.5
    elif name == "rings":
        z = np.abs(np.hypot(u, v) - d * 0.3) - weight * d * 0.15
    elif name == "stripes":
        z = u - weight * d * 0.5
    elif name == "crosshatch":
        z = np.minimum(wave((x + y) * 0.70710678), wave((x - y) * 0.70710678)) - weight * d * 0.25
    elif name == "grid":
        z = np.minimum(u, v) - weight * d * 0.25
    elif name == "bricks":
        z = np.minimum(wave(x + np.floor(y * 2 / d) * d * 0.5), wave(y, d / 2)) - weight * d * 0.175
    elif name == "checker":
        z = np.maximum(u, v) - weight * d * 0.25
        z = np.minimum(z, np.maximum(d * 0.5 - u, d * 0.5 - v) - weight * d * 0.25)
    elif name == "honeycomb":
        # Each cell is centered on an even or an odd row of a triangular lattice.
        h = math.sqrt(3) * d
        j = wave(y, h)

        def hexagon(x, y):
            return np.maximum(x, x * 0.5 + y * math.sqrt(3) * 0.5)

        z = d * 0.5 - np.minimum(hexagon(u, j), hexagon(d * 0.5 - u, h * 0.5 - j)) - weight * d * 0.25
    elif name == "waves":
        z = wave(y + d * 0.15 * np.sin(x * (2 * math.pi / d))) - weight * d * 0.5
    elif name == "zigzag":
        z = wave(y + u) * 0.70710678 - weight * d * 0.35
    elif name == "triangles":
        z = (
            np.minimum(np.minimum(wave(x * 0.8660254 - y * 0.5), wave(x * 0.8660254 + y * 0.5)), v)
            - weight * d * 0.175
        )
    else:
        z = np.maximum(np.minimum(u, v) - weight * d * 0.25, np.maximum(u, v) - d * 0.34)
    return np.clip(0.5 - z, 0, 1)


def fill_layer(shape, layer):
    from photo import rgb, choice

    style = choice(layer.get("gradient", "solid"), ["solid", *SHAPES])
    a = np.ones((*shape, 4), "f")
    if style == "solid":
        a[..., :3] = rgb(layer.get("color", "#7954D9"))
    else:
        colors(a, gradient(shape, style, layer), layer)
    name = choice(layer.get("pattern", "none"), MOTIFS)
    if name != "none":
        ink = rgb(layer.get("patternColor", "#343752"))
        coverage = (
            finite(layer.get("ink", 100), "Pattern intensity", 0, 100) * 0.01 * pattern(shape, name, layer)
        )
        paper = finite(layer.get("paper", 100), "Pattern background", 0, 100) * 0.01
        bg = a[..., 3] * paper * (1 - coverage)
        a[..., 3] = bg + coverage
        a[..., :3] = (a[..., :3] * bg[..., None] + ink * coverage[..., None]) / np.maximum(a[..., 3:4], 1e-8)
    return a
