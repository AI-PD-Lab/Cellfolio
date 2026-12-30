"""Spatial filters, illustrative effects and lighting for image layers."""

from __future__ import annotations

import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi

from core import require
from photo_extra import blur, clip, mix, EPS
from photo_warp import remap


def register(group, radius, center, angle, strength):
    from photo import f, pick, pct, color, signed

    detail = group(optics, "Optics")
    detail(
        "aperture",
        "Lens blur",
        f("radius", "Radius (px)", 6, 1, 100),
        f("blades", "Aperture blades", 6, 3, 18),
        angle,
        f("gamma", "Highlight gain", 1.6, 0.5, 4, 0.1),
    )
    detail(
        "focus",
        "Depth of field",
        pick("shape", "Focus", ["Ellipse", "Band"]),
        *center,
        pct("width", "Focus width", 30),
        f("aspect", "Aspect ratio", 1, 0.1, 8, 0.1),
        angle,
        pct("soft", "Transition", 35),
        radius,
    )
    detail(
        "spin",
        "Radial blur",
        f("sweep", "Sweep (°)", 12, 0, 180, 0.5),
        *center,
        f("samples", "Samples", 12, 3, 40),
    )
    detail("zoom", "Zoom blur", signed("distance", "Length", 22), *center, f("samples", "Samples", 12, 3, 40))
    detail(
        "aberration",
        "Chromatic aberration",
        f("red", "Red shift (px)", 3, -64, 64, 0.1),
        f("blue", "Blue shift (px)", -3, -64, 64, 0.1),
        *center,
    )
    detail(
        "lens_correct",
        "Lens correction",
        signed("quadratic", "Barrel / pincushion", 15),
        signed("quartic", "Edge correction"),
        f("zoom", "Zoom (%)", 100, 25, 400),
        signed("vignette", "Vignette"),
        *center,
    )
    detail("diffuse", "Diffusion", radius, strength, pick("mode", "Blend", ["Soft light", "Screen", "Normal"]))
    detail(
        "light_beams",
        "Light rays",
        *center,
        f("length", "Length (%)", 35, 1, 95),
        pct("threshold", "Threshold (%)", 65),
        strength,
        color("color", "Tint", "#FFF2D3"),
    )
    a = group(optics, "Distort")
    a(
        "wave",
        "Wave",
        f("amplitude", "Amplitude (px)", 8, -500, 500, 0.5),
        f("period", "Wavelength (px)", 90, 1, 1500),
        angle,
        f("phase", "Phase (°)", 0, -180, 180),
    )
    a(
        "ripple",
        "Ripple",
        *center,
        f("amplitude", "Amplitude (px)", 7, -500, 500, 0.5),
        f("period", "Wavelength (px)", 45, 1, 800),
        f("phase", "Phase (°)", 0, -180, 180),
        pct("falloff", "Falloff", 30),
    )
    a("mirror", "Mirror", angle, *center, pick("side", "Keep", ["Left", "Right"]))
    a("kaleidoscope", "Kaleidoscope", f("segments", "Repeats", 5, 1, 32), angle, *center)
    a(
        "polar",
        "Polar coordinates",
        pick("direction", "Map", ["Strip to circle", "Circle to strip"]),
        angle,
        *center,
        pct("extent", "Radius (%)", 95),
    )
    a("sphere", "Spherize", signed("amount", "Curvature", 60), *center, pct("extent", "Radius (%)", 85))
    a(
        "displace",
        "Displace",
        pick("map", "Shift by", ["Red and green", "Brightness", "Gradient"]),
        f("dx", "Horizontal (px)", 12, -250, 250),
        f("dy", "Vertical (px)", 8, -250, 250),
        f("smooth", "Smooth (px)", 2, 0, 100, 0.5),
    )
    a(
        "offset",
        "Offset and wrap",
        f("dx", "Horizontal (px)", 40, -8192, 8192),
        f("dy", "Vertical (px)", 25, -8192, 8192),
    )
    a(
        "tiles",
        "Repeat tiles",
        f("countX", "Columns", 3, 1, 24),
        f("countY", "Rows", 3, 1, 24),
        pick("style", "Edges", ["Mirror", "Repeat"]),
    )
    a("diffusion", "Scatter", f("radius", "Scatter (px)", 3, 0, 250, 0.1), f("seed", "Seed", 1, 0, 1000000))
    a(
        "shards",
        "Glitch",
        f("blocks", "Bands", 35, 2, 400),
        pct("rate", "Density", 50),
        f("dx", "Offset (px)", 20, 0, 1500),
        f("split", "Channel split (px)", 4, 0, 150),
        f("seed", "Seed", 12, 0, 1000000),
    )
    a = group(stylize, "Illustration")
    a(
        "emboss",
        "Emboss",
        f("azimuth", "Direction (°)", 45, -180, 180),
        f("relief", "Depth", 3, 0.1, 16, 0.1),
        f("sigma", "Smooth (px)", 1, 0.1, 25, 0.1),
        pick("mode", "Style", ["Relief", "Color"]),
    )
    a(
        "sketch",
        "Pencil",
        f("radius", "Line scale (px)", 2.5, 0.1, 50, 0.1),
        f("gain", "Pressure", 1.8, 0.1, 12, 0.1),
        color("ink", "Pencil", "#2A2540"),
        color("paper", "Paper", "#FAF8EF"),
    )
    a(
        "comic",
        "Ink outlines",
        f("levels", "Colors per channel", 5, 2, 32),
        f("sigma", "Smooth (px)", 0.9, 0, 8, 0.1),
        pct("threshold", "Edge threshold", 15),
        color("ink", "Outline", "#282736"),
    )
    a(
        "bands",
        "Contour lines",
        f("count", "Levels", 8, 2, 64),
        f("size", "Line width (px)", 1, 1, 6),
        color("ink", "Lines", "#291D4E"),
        strength,
    )
    a(
        "screen",
        "Halftone",
        pick("mode", "Screen", ["One color", "CMYK"]),
        f("size", "Spacing (px)", 8, 2, 128),
        f("azimuth", "Angle (°)", 35, -180, 180),
        color("ink", "Ink", "#233043"),
        color("paper", "Paper", "#FFFCF6"),
    )
    a(
        "hatch",
        "Crosshatch",
        f("size", "Spacing (px)", 7, 2, 128),
        f("azimuth", "Angle (°)", 45, -180, 180),
        color("ink", "Ink", "#242655"),
        color("paper", "Paper", "#FFFAF1"),
    )
    a(
        "dither",
        "Ordered dither",
        pick("mode", "Palette", ["Black and white", "Color"]),
        f("size", "Dot scale (px)", 1, 1, 64),
        f("levels", "Levels", 2, 2, 16),
    )
    a(
        "stained",
        "Stained glass",
        f("size", "Cell size (px)", 16, 4, 300),
        f("width", "Border (px)", 1, 0, 10, 0.5),
        color("ink", "Border", "#2b2744"),
        f("seed", "Seed", 4, 0, 1000000),
    )
    a(
        "pixel_shift",
        "Color separation",
        f("red", "Red offset", 4, -256, 256),
        f("blue", "Blue offset", -4, -256, 256),
        angle,
    )
    a(
        "split_light",
        "Gradient lighting",
        angle,
        color("first", "Start", "#3f3498"),
        color("last", "End", "#F8D38B"),
        strength,
    )
    a = group(stylize, "Light and relief")
    a(
        "lighting",
        "Lighting",
        pick("mode", "Light", ["Point", "Directional", "Spot"]),
        *center,
        f("azimuth", "Direction (°)", -35, -180, 180),
        f("height", "Height (%)", 50, 2, 250),
        pct("ambient", "Ambient (%)", 30),
        f("diffuse", "Diffuse (%)", 95, 0, 300),
        pct("specular", "Specular (%)", 12),
        f("shine", "Shininess", 18, 1, 160),
        f("relief", "Relief", 1, 0, 50, 0.1),
        color("color", "Light", "#FFF4E7"),
    )
    a(
        "bevel",
        "Bevel & emboss",
        f("radius", "Width (px)", 4, 1, 120),
        f("azimuth", "Direction (°)", -40, -180, 180),
        strength,
        color("dark", "Shadow", "#2f214a"),
        color("light", "Highlight", "#FFFFFF"),
    )
    a(
        "inner_shadow",
        "Inner shadow",
        f("dx", "Horizontal (px)", 4, -500, 500),
        f("dy", "Vertical (px)", 6, -500, 500),
        radius,
        color("color", "Shadow", "#181532"),
        strength,
    )
    a("inner_glow", "Inner glow", radius, color("color", "Glow", "#FFF0AE"), strength)
    a("outer_glow", "Outer glow", radius, color("color", "Glow", "#7F61EE"), strength)
    a(
        "extrude",
        "Long shadow",
        f("length", "Length (px)", 15, 1, 300),
        f("azimuth", "Direction (°)", 45, -180, 180),
        color("color", "Shadow", "#241a47"),
        strength,
    )
    a(
        "fade_border",
        "Feather border",
        f("radius", "Soft edge (px)", 25, 1, 500),
        pct("strength", "Amount (%)", 100),
    )
    a(
        "outline_blur",
        "Outline glow",
        f("radius", "Width (px)", 4, 1, 100),
        pct("threshold", "Contrast", 12),
        color("color", "Line", "#67edff"),
        strength,
    )


def center(a, p):
    h, w = a.shape[:2]
    dx = np.arange(w, dtype="f")[None, :] + 0.5 - w * p.get("x", 50) * 0.01
    dy = np.arange(h, dtype="f")[:, None] + 0.5 - h * p.get("y", 50) * 0.01
    return dx, dy


def angle(v):
    return math.cos(math.radians(v)), math.sin(math.radians(v))


def polar_grid(x, y, t):
    c, s = angle(t)
    return c * x + s * y, c * y - s * x


def channels(a, fn, gamma=1):
    alpha = a[..., 3]
    opacity = clip(fn(alpha))
    result = np.empty_like(a)
    for k in range(3):
        value = fn(a[..., k] ** gamma * alpha) / np.maximum(opacity, EPS)
        result[..., k] = clip(value) ** (1 / gamma)
    result[..., 3] = opacity
    return result


def aperture(radius, sides, degrees):
    # Supersampling makes very small, low-blade apertures useful.
    n = 2 * radius + 1
    im = Image.new("L", (n * 4, n * 4))
    theta = np.arange(sides) * 2 * math.pi / sides + math.radians(degrees)
    d = (n * 4 - 1) * 0.5
    poly = list(
        zip(
            np.rint(d + radius * 4 * np.cos(theta)).astype(int),
            np.rint(d + radius * 4 * np.sin(theta)).astype(int),
        )
    )
    ImageDraw.Draw(im).polygon(poly, fill=255)
    kernel = np.asarray(im.resize((n, n), Image.Resampling.BOX), dtype="f")
    return kernel / kernel.sum()


def line_blur(a, x, y, phases, spin=False):
    h, w = a.shape[:2]
    require(h * w * len(phases) <= 65_000_000, "Reduce the samples or image size for this blur.")
    out = np.zeros_like(a)
    for t in phases:
        if spin:
            c, s = angle(t)
            dx, dy = (c - 1) * x - s * y, (c - 1) * y + s * x
        else:
            dx, dy = np.broadcast_arrays(x * t, y * t)
        v = remap(a, np.array([dy, dx], "f"), "reflect")
        v[..., :3] *= v[..., 3:]
        out += v
    out[..., :3] /= np.maximum(out[..., 3:], EPS)
    out[..., 3] /= len(phases)
    return clip(out)


def optics(a, e, p):
    from photo import lum, blend, mix as layer_mix

    h, w = a.shape[:2]
    x, y = center(a, p)
    c, s = angle(p.get("angle", 0))
    if e == "aperture":
        from scipy.signal import oaconvolve

        r = p["radius"]
        kernel = aperture(r, p["blades"], p["angle"])

        def convolve(v):
            return oaconvolve(np.pad(v, r, mode="symmetric"), kernel, mode="valid")

        return channels(a, convolve, p["gamma"])
    if e == "focus":
        u, v = polar_grid(x, y, p["angle"])
        r = np.abs(v) if p["shape"] == "Band" else np.hypot(u, v * p["aspect"])
        band = clip((r - p["width"] * 0.005 * min(w, h)) / max(1, p["soft"] * 0.005 * min(w, h)))
        smooth = channels(a, lambda v: blur(v, p["radius"]))
        return layer_mix(a, smooth, (band * band * (3 - 2 * band))[..., None])
    if e in ("spin", "zoom"):
        spin = e == "spin"
        phases = (
            np.linspace(-p["sweep"] * 0.5, p["sweep"] * 0.5, p["samples"])
            if spin
            else np.linspace(0, -p["distance"] * 0.01, p["samples"])
        )
        return line_blur(a, x, y, phases, spin)
    if e == "light_beams":
        rgb = a[..., :3]
        mask = clip((lum(rgb) - p["threshold"] * 0.01) / max(0.001, 1 - p["threshold"] * 0.01))
        tiles = np.concatenate([mask * p["color"], a[..., 3:]], -1)
        n = max(3, min(18, 65_000_000 // (h * w)))
        light = line_blur(tiles, x, y, np.linspace(0, -p["length"] * 0.01, n))[..., :3]
        result = a.copy()
        result[..., :3] = blend(rgb, light * p["strength"] * 0.01, "screen")
        return result
    if e == "diffuse":
        soft = channels(a, lambda v: blur(v, p["radius"]))
        result = a.copy()
        result[..., :3] = mix(
            a[..., :3], blend(a[..., :3], soft[..., :3], p["mode"].lower()), p["strength"] * 0.01
        )
        return result
    mode = "reflect"
    if e == "lens_correct":
        r = (x * x + y * y) / max(1, (w * w + h * h) * 0.25)
        scale = (1 + p["quadratic"] * 0.01 * r + p["quartic"] * 0.01 * r * r) * 100 / p["zoom"] - 1
        dx, dy = x * scale, y * scale
        q = remap(a, np.array([dy, dx], "f"), "grid-constant")
        q[..., :3] = clip(q[..., :3] * (1 + p["vignette"] * 0.01 * r[..., None]))
        return q
    if e == "aberration":
        q = a.copy()
        for i, k in ((0, "red"), (2, "blue")):
            scale = p[k] * 2 / max(w, h)
            q[..., i] = remap(a, np.array(np.broadcast_arrays(y * scale, x * scale), "f"), mode)[..., i]
        return q
    if e == "wave":
        u, v = polar_grid(x, y, p["angle"])
        shift = p["amplitude"] * np.sin(u * math.tau / p["period"] + math.radians(p["phase"]))
        dx, dy = -s * shift, c * shift
    elif e == "ripple":
        r = np.hypot(x, y)
        d = (
            p["amplitude"]
            * np.sin(r * math.tau / p["period"] + math.radians(p["phase"]))
            * clip(1 - p["falloff"] * 0.02 * r / min(w, h))
        )
        scale = d / np.maximum(r, 1)
        dx, dy = x * scale, y * scale
    elif e == "mirror":
        u = c * x + s * y
        shift = -2 * (np.maximum(u, 0) if p["side"] == "Left" else np.minimum(u, 0))
        dx, dy = c * shift, s * shift
    elif e == "kaleidoscope":
        n = math.pi / p["segments"]
        offset = math.radians(p["angle"])
        phi = np.abs((np.arctan2(y, x) - offset + n) % (2 * n) - n) + offset
        r = np.hypot(x, y)
        dx, dy = np.cos(phi) * r - x, np.sin(phi) * r - y
    elif e == "polar":
        size = max(1, p["extent"] * 0.005 * min(w, h))
        offset = math.radians(p["angle"])
        if p["direction"] == "Strip to circle":
            u = (np.arctan2(y, x) - offset) % math.tau / math.tau * w
            v = clip(np.hypot(x, y) / size) * h
            dx, dy = u - x - w * p["x"] * 0.01, v - y - h * p["y"] * 0.01
        else:
            phi = offset + math.tau * (x / w + p["x"] * 0.01)
            r = (y / h + p["y"] * 0.01) * size
            dx, dy = r * np.cos(phi) - x, r * np.sin(phi) - y
    elif e == "sphere":
        r = np.hypot(x, y) / max(1, p["extent"] * 0.005 * min(w, h))
        scale = -p["amount"] * 0.008 * clip(1 - r * r) ** 2
        dx, dy = x * scale, y * scale
    elif e == "displace":
        rgb = blur(a[..., :3], p["smooth"])
        if p["map"] == "Red and green":
            u, v = rgb[..., 0] - 0.5, rgb[..., 1] - 0.5
        elif p["map"] == "Brightness":
            u = v = lum(rgb)[..., 0] - 0.5
        else:
            g = lum(rgb)[..., 0]
            u, v = ndi.sobel(g, axis=1) * 0.125, ndi.sobel(g, axis=0) * 0.125
        dx, dy = p["dx"] * u * 2, p["dy"] * v * 2
    elif e == "offset":
        return np.roll(a, (p["dy"], p["dx"]), (0, 1))
    elif e == "tiles":
        dx, dy = np.broadcast_arrays((x + w / 2) * (p["countX"] - 1), (y + h / 2) * (p["countY"] - 1))
        if p["style"] == "Repeat":
            mode = "grid-wrap"
    elif e == "diffusion":
        rng = np.random.default_rng(p["seed"])
        dx, dy = (rng.random((2, h, w), dtype="f") - 0.5) * 2 * p["radius"]
    elif e == "shards":
        rng = np.random.default_rng(p["seed"])
        offsets = rng.integers(-p["dx"], p["dx"] + 1, p["blocks"]) * (
            rng.random(p["blocks"]) < p["rate"] * 0.01
        )
        offset = offsets[np.arange(h) * p["blocks"] // h]
        cols = np.arange(w)[None, :] - offset[:, None]
        rows = np.arange(h)[:, None]
        result = a[rows, cols % w]
        for ch, d in ((0, -1), (2, 1)):
            result[..., ch] = a[rows, (cols + d * p["split"]) % w, ch]
        return result
    else:
        raise ValueError("Choose an optics adjustment.")
    return remap(a, np.array([dy, dx], "f"), mode)


def edge_field(g):
    return ndi.sobel(g, axis=1) * 0.125, ndi.sobel(g, axis=0) * 0.125


def screen_grid(x, y, t, k, amount):
    u, v = polar_grid(x, y, t)
    radius = np.sqrt(np.maximum(amount, 0) / math.pi)
    dist = np.hypot((u / k + 0.5) % 1 - 0.5, (v / k + 0.5) % 1 - 0.5)
    return clip(0.5 + (radius - dist) * k)


def hatch(x, y, t, k, g):
    weights = []
    for i, angle_ in enumerate([t, t + 90, t + 45, t - 45]):
        u, _ = polar_grid(x, y, angle_)
        d = np.abs((u / k + 0.5) % 1 - 0.5)
        strength = clip((1 - g) * 2 - i * 0.34)
        weights.append(clip((0.24 * strength - d) * k + 0.5) * strength)
    return np.maximum.reduce(weights)


def mosaics(x, p):
    from scipy.spatial import cKDTree

    h, w = x.shape[:2]
    k = p["size"]
    ny, nx = max(1, math.ceil(h / k)), max(1, math.ceil(w / k))
    require(nx * ny < 200000, "Increase the cell size.")
    rng = np.random.default_rng(p["seed"])
    sites = np.indices((ny, nx), dtype="f").reshape(2, -1) + 0.5 + 0.72 * (rng.random((2, ny * nx)) - 0.5)
    sites = (sites.T * [h / ny, w / nx]).clip([0, 0], [h - 1, w - 1])
    if len(sites) == 1:
        return np.broadcast_to(x.mean(axis=(0, 1)), x.shape)
    tree = cKDTree(sites)
    picked = x[tuple(np.rint(sites).astype(int).T)]
    y = np.empty_like(x)
    for start in range(0, h, 128):
        span = min(128, h - start)
        coord = np.indices((span, w), dtype="f").reshape(2, -1).T
        coord[:, 0] += start
        dist, idx = tree.query(coord, k=2)
        border = clip((dist[:, 1] - dist[:, 0]) / 1.5 + 0.5 - p["width"] * 0.5)[:, None] if p["width"] else 1
        y[start : start + span] = mix(p["ink"], picked[idx[:, 0]], border).reshape(span, w, 3)
    return y


def stylize(a, e, p):
    from photo import lum, set_lum, over, blend, ramp

    h, w = a.shape[:2]
    v = a[..., :3]
    alpha = a[..., 3]
    g = lum(v)[..., 0]
    x, y = center(a, p)
    c, s = angle(p.get("azimuth", 0))
    amount = p.get("strength", 100) * 0.01
    if e == "emboss":
        dx, dy = edge_field(blur(g, p["sigma"]))
        value = clip(0.5 + (c * dx + s * dy) * p["relief"])[..., None]
        out = set_lum(v, value) if p["mode"] == "Color" else np.broadcast_to(value, v.shape)
    elif e == "sketch":
        b = blur(g, p["radius"])
        light = clip((g + 0.012) / (b + 0.012)) ** p["gain"]
        out = mix(p["ink"], p["paper"], light[..., None])
    elif e == "comic":
        sm = blur(v, p["sigma"])
        contour = np.hypot(*edge_field(lum(sm)[..., 0]))
        palette = np.rint(sm * (p["levels"] - 1)) / (p["levels"] - 1)
        out = mix(palette, p["ink"], clip((contour - p["threshold"] * 0.003) * 20)[..., None])
    elif e == "bands":
        quantized = np.minimum(p["count"] - 1, np.floor(g * p["count"]))
        stroke = ndi.maximum_filter(quantized, p["size"] * 2 + 1) > quantized
        out = mix(v, p["ink"], stroke[..., None] * amount)
    elif e == "screen":
        if p["mode"] == "One color":
            a1 = screen_grid(x, y, p["azimuth"], p["size"], 1 - g)
            out = mix(p["paper"], p["ink"], a1[..., None])
        else:
            black = 1 - np.max(v, axis=2)
            ink = 1 - v / np.maximum((1 - black)[..., None], EPS)
            colors = [
                screen_grid(x, y, p["azimuth"] + offset, p["size"], ink[..., i])
                for i, offset in enumerate((-30, 30, -45))
            ]
            k = screen_grid(x, y, p["azimuth"], p["size"], black)
            out = (1 - np.stack(colors, -1)) * (1 - k[..., None]) * p["paper"]
    elif e == "hatch":
        coverage = hatch(x, y, p["azimuth"], p["size"], g)
        out = mix(p["paper"], p["ink"], coverage[..., None])
    elif e == "dither":
        t = np.zeros((1, 1))
        for _ in range(3):
            t = np.block([[4 * t, 4 * t + 2], [4 * t + 3, 4 * t + 1]])
        d = (t + 0.5) / 64
        threshold = d[np.arange(h)[:, None] // p["size"] % 8, np.arange(w)[None, :] // p["size"] % 8]
        src = v if p["mode"] == "Color" else np.broadcast_to(g[..., None], v.shape)
        out = np.floor(src * (p["levels"] - 1) + threshold[..., None]) / (p["levels"] - 1)
    elif e == "stained":
        out = mosaics(v, p)
    elif e == "pixel_shift":
        u, s1 = angle(p["angle"])
        out = v.copy()
        for i, k in ((0, "red"), (2, "blue")):
            out[..., i] = ndi.shift(v[..., i], (s1 * p[k], u * p[k]), mode="nearest", order=1)
    elif e == "split_light":
        t = clip(0.5 + ramp((h, w), angle=p["angle"]))[..., None]
        out = mix(v, blend(v, mix(p["first"], p["last"], t), "overlay"), amount)
    elif e == "lighting":
        dx, dy = edge_field(blur(g, 0.9))
        nx, ny = -dx * p["relief"], -dy * p["relief"]
        norm = np.sqrt(1 + nx * nx + ny * ny)
        z = p["height"] * 0.01
        if p["mode"] == "Directional":
            lx, ly = c, s
            fade = 1
        else:
            d = max(w, h) * 0.5
            lx, ly = -x / d, -y / d
            if p["mode"] == "Spot":
                fade = np.exp(-3 * ((lx + c * 0.45) ** 2 + (ly + s * 0.45) ** 2))
            else:
                fade = 1 / (1 + 0.38 * (lx * lx + ly * ly))
        dist = np.sqrt(lx * lx + ly * ly + z * z)
        dot = clip((lx * nx + ly * ny + z) / (norm * dist))
        spec = clip(2 * dot / norm - z / dist) ** p["shine"]
        light = (dot[..., None] * p["diffuse"] * v + spec[..., None] * p["specular"]) * 0.01
        out = v * p["ambient"] * 0.01 + p["color"] * light * np.asarray(fade)[..., None]
    elif e == "bevel":
        dx, dy = edge_field(blur(np.pad(alpha, 1), p["radius"] * 0.5))
        edge = (c * dx + s * dy)[1:-1, 1:-1] * p["radius"] * 2
        out = mix(v, p["light"], clip(edge)[..., None] * amount)
        out = mix(out, p["dark"], clip(-edge)[..., None] * amount)
    elif e in ("inner_shadow", "inner_glow", "outer_glow", "extrude"):
        if e == "extrude":
            shadow = np.zeros_like(alpha)
            n = p["length"]
            require(n * h * w < 250_000_000, "Reduce shadow length or image size.")
            for j in range(1, n + 1):
                ix, iy = round(c * j), round(s * j)
                if abs(ix) >= w or abs(iy) >= h:
                    break
                region = shadow[max(0, iy) : min(h, h + iy), max(0, ix) : min(w, w + ix)]
                value = alpha[max(0, -iy) : min(h, h - iy), max(0, -ix) : min(w, w - ix)]
                np.maximum(region, value, out=region)
        else:
            r = p["radius"]
            from photo import as_image, array

            border = min(600, math.ceil(2 * r))
            im = Image.new("L", (w + 2 * border, h + 2 * border))
            im.paste(as_image(alpha), (border, border))
            shadow = array(
                im.filter(ImageFilter.GaussianBlur(r)).crop((border, border, border + w, border + h))
            )
        if e.startswith("inner"):
            if e == "inner_shadow":
                shadow = ndi.shift(shadow, (p["dy"], p["dx"]), mode="constant", order=0)
            out = mix(v, p["color"], (1 - shadow[..., None]) * amount)
        else:
            under = np.empty_like(a)
            under[..., :3] = p["color"]
            under[..., 3] = shadow * amount
            return over(under, a, "normal", 1)
    elif e == "fade_border":
        dy = np.minimum(np.arange(h), np.arange(h)[::-1])
        dx = np.minimum(np.arange(w), np.arange(w)[::-1])
        d = clip(np.minimum(dy[:, None], dx[None, :]) / p["radius"])
        alpha = alpha * mix(1, d * d * (3 - 2 * d), amount)
        out = v
    elif e == "outline_blur":
        d = clip((np.hypot(*edge_field(g)) - p["threshold"] * 0.002) * 8)
        out = blend(v, p["color"] * (clip(blur(d, p["radius"]) * 3 + d) * amount)[..., None], "screen")
    else:
        raise ValueError("Choose an illustrative effect.")
    return np.dstack((clip(out), alpha)).astype("f")
