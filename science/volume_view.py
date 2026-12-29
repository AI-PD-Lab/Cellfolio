"""Calibrated 3D views of one time point.

XYZ means right, down, into the stack. Screen rotations act on the centered
sample. Back-project through the inverse camera matrix, in bounded row tiles.
Display-only ray samples never feed the measurements or the mesh.
"""

from __future__ import annotations

import math
import base64
import re
import numpy as np
from PIL import Image, ImageDraw, ImageColor
from scipy import ndimage as ndi

from core import integer, finite, require
import volume_mesh

MODES = ("volume", "maximum", "depth", "surface", "slice", "ortho")
KINDS = ("volume", *volume_mesh.FORMATS)


def config(img, raw):
    from images import fields, choice, bool_value

    fields(
        raw,
        {
            "view",
            "mode",
            "channel",
            "azimuth",
            "elevation",
            "roll",
            "zoom",
            "zScale",
            "density",
            "cutoff",
            "height",
            "section",
            "x",
            "y",
            "z",
            "color",
            "background",
            "transparent",
            "crosshair",
            "axes",
            "scaleBar",
            "interpolation",
            "depthMap",
            "threshold",
            "minSize",
            "largest",
            "edges",
            "connectivity",
            "clipFront",
            "clipBack",
            "depthFade",
            "lighting",
            "fit",
        },
    )
    require(img.nz >= 2, "Choose a stack with at least two Z planes for a 3D view.")
    require(raw.get("view", "3d") == "3d", "Choose the 3D view.")
    mode = choice(raw.get("mode", "volume"), MODES, "rendering mode")
    channel = raw.get("channel", "display")
    if channel != "display":
        channel = integer(channel, "channel", 0, img.nc - 1)

    def number(key, value, low, high):
        return finite(raw.get(key, value), key, low, high)

    def flag(key, value):
        return bool_value(raw.get(key, value), key)

    def color(key, fallback):
        value = raw.get(key, fallback)
        require(isinstance(value, str) and re.fullmatch(r"#[a-fA-F0-9]{6}", value), "Use six-digit hex colors.")
        return value

    from lumen.core.luts import BUILTIN_NAMES

    cfg = dict(
        view="3d",
        mode=mode,
        channel=channel,
        azimuth=number("azimuth", 25, -360, 360),
        elevation=number("elevation", 28, -360, 360),
        roll=number("roll", 0, -360, 360),
        zoom=number("zoom", 1, 0.2, 6),
        zScale=number("zScale", 1, 0.01, 100),
        density=number("density", 16, 0.01, 80),
        cutoff=number("cutoff", 0.35 if mode == "surface" else 0.035 if mode == "volume" else 0, 0, 1),
        height=integer(raw.get("height", 1200), "output size", 96, 4096),
        section=number("section", 0.5, 0, 1),
        x=integer(raw.get("x", img.width // 2), "X", 0, img.width - 1),
        y=integer(raw.get("y", img.height // 2), "Y", 0, img.height - 1),
        z=integer(raw.get("z", img.display.z), "Z", 0, img.nz - 1),
        color=color("color", "#50b9c9"),
        background=color("background", "#0b1020"),
        transparent=flag("transparent", False),
        crosshair=flag("crosshair", True),
        axes=flag("axes", True),
        scaleBar=flag("scaleBar", False),
        fit=flag("fit", True),
        interpolation=choice(raw.get("interpolation", "linear"), ("linear", "nearest"), "interpolation"),
        depthMap=choice(raw.get("depthMap", "Viridis"), BUILTIN_NAMES, "depth color map"),
        minSize=integer(raw.get("minSize", 1), "minimum voxels", 1, 80_000_000),
        largest=flag("largest", False),
        edges=flag("edges", False),
        connectivity=choice(raw.get("connectivity", 6), [6, 18, 26], "connectivity"),
        clipFront=number("clipFront", 0, 0, 1),
        clipBack=number("clipBack", 1, 0, 1),
        depthFade=number("depthFade", 0.18, 0, 1),
        lighting=number("lighting", 0.78, 0, 1),
    )
    if raw.get("threshold") is not None:
        cfg["threshold"] = finite(raw["threshold"], "raw threshold")
    require(cfg["clipBack"] > cfg["clipFront"], "Place the back clipping plane behind the front plane.")
    return cfg


def surface_args(img, cfg):
    c = img.display.c if cfg["channel"] == "display" else cfg["channel"]
    ch = img.display.channels[c]
    threshold = cfg.get("threshold", ch.min + cfg["cutoff"] * (ch.max - ch.min))
    return c, img.display.t, threshold, cfg["minSize"], cfg["largest"], cfg["edges"], cfg["connectivity"]


def channels(img, cfg):
    if cfg["mode"] in ("surface", "depth"):
        return [surface_args(img, cfg)[0]]
    if cfg["channel"] != "display":
        return [cfg["channel"]]
    if img.display.mode != "composite" or img.nc == 1:
        return [img.display.c]
    visible = [k for k, ch in enumerate(img.display.channels) if ch.visible]
    require(visible, "Show at least one channel in Display.")
    require(len(visible) <= 8, "Select a channel or use up to eight visible channels.")
    return visible


def lut(img, c, cfg):
    from lumen.core.luts import apply_lut

    ch = img.display.channels[c]
    name = ch.lut
    if cfg["channel"] == "display":
        if img.display.mode == "grayscale":
            name = "Grays"
        if img.rgb and img.display.mode == "composite":
            name = ["Red", "Green", "Blue"][c]
    return apply_lut(np.arange(256), name, 0, 255, ch.inverted, ch.gamma).astype("f") / 255


def normalize(samples, ch):
    low = float(ch.min)
    width = max(1e-30, float(ch.max) - low)
    values = (
        np.subtract(samples, low, dtype=np.float64)
        if samples.dtype.itemsize > 4
        else np.subtract(samples, low, dtype=np.float32)
    )
    values /= width
    return np.clip(np.nan_to_num(values, copy=False, nan=0, posinf=0, neginf=0), 0, 1).astype("f", copy=False)


def rotation(cfg):
    x, y, z = np.deg2rad([cfg["elevation"], cfg["azimuth"], cfg["roll"]])
    cx, cy, cz = np.cos([x, y, z])
    sx, sy, sz = np.sin([x, y, z])
    return (
        np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
        @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
        @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    )


def geometry(img, cfg):
    space = volume_mesh.spacing(img) * [1, 1, cfg["zScale"]]
    dims = np.array([img.width, img.height, img.nz])
    lengths = space * dims
    require(np.max(lengths) / np.min(lengths) <= 1e5, "Check the calibrated voxel sizes or adjust Z scaling.")
    rot = rotation(cfg)
    ext = np.abs(rot) @ lengths
    if cfg["fit"]:
        span = ext[:2].max() * 1.08 / cfg["zoom"]
        aspect = np.maximum(0.22, ext[:2] / ext[:2].max())
    else:
        span = np.linalg.norm(lengths) * 1.03 / cfg["zoom"]
        aspect = np.ones(2)
    return space, dims, rot, ext, span, aspect


def camera(img, cfg, side, nc, draft=False, frame_budget=None):
    space, dims, rot, ext, span, aspect = geometry(img, cfg)
    out = np.maximum(2, np.rint(aspect * side)).astype(int)
    # Display sampling only. Keep source resolution on the detector up to
    # a bounded work budget. Upscale decorations separately on the final grid.
    world_per_sample = 1 / np.linalg.norm(rot[2] / space)
    dz = ext[2] * (cfg["clipBack"] - cfg["clipFront"])
    n = (
        1
        if cfg["mode"] == "slice"
        else max(2, min(110 if draft else 720, int(math.ceil(dz / world_per_sample * (1 if draft else 1.45)))))
    )
    if (
        cfg["mode"] in ("maximum", "depth")
        and max(abs(rot[2])) >= 1 - 1e-10
        and cfg["clipFront"] == 0
        and cfg["clipBack"] == 1
    ):
        n = min(128 if draft else 720, int(dims[np.argmax(abs(rot[2]))]))
    budget = (frame_budget or (4_000_000 if draft else 130_000_000)) // (nc * n)
    max_pixels = min(budget, (2304 if cfg["mode"] == "slice" else 1600) ** 2)
    screen = min(
        side,
        max(32, round(math.sqrt(max_pixels / np.prod(aspect)))),
        max(96, math.ceil(span / min(space) * 1.6)),
    )
    w, h = np.maximum(2, np.rint(aspect * screen)).astype(int)
    step = span / screen
    ds = dz / n
    z0 = (
        ext[2] * (cfg["section"] - 0.5)
        if cfg["mode"] == "slice"
        else ext[2] * (cfg["clipFront"] - 0.5) + ds * 0.5
    )
    basis = rot.T / space[:, None]
    matrix = (basis * [step, step, ds])[::-1, ::-1].copy()
    center = (dims - 1) / 2
    offset = (center + basis @ np.array([-(w - 1) * step / 2, -(h - 1) * step / 2, z0]))[::-1].copy()
    return dict(
        shape=(n, int(h), int(w)),
        matrix=matrix,
        offset=offset,
        screen=screen,
        step=step,
        ds=ds,
        span=span,
        size=tuple(map(int, out)),
        ext=ext,
        referenceThickness=float(np.min(space * dims)),
        rotation=rot,
        space=space,
    )


def render_channel(data, colors, cfg, cam):
    from lumen.core.luts import get_lut

    n, h, w = cam["shape"]
    matrix = cam["matrix"]
    offset = cam["offset"]
    front, back = cfg["clipFront"], cfg["clipBack"]
    depth = front + (back - front) * (np.arange(n, dtype="f") + 0.5) / n
    cutoff = cfg["cutoff"]
    mode = cfg["mode"]
    pixels = np.zeros((h, w, 4), "f")
    if mode == "surface":
        heights = np.full((h, w), np.nan, "f")
    count = max(1, 1_000_000 // (w * n))
    if mode == "depth":
        depth_colors = get_lut(cfg["depthMap"])[(depth * 255 + 0.5).astype("u1")].astype("f") / 255
    for top in range(0, h, count):
        size = min(count, h - top)
        off = offset + matrix[:, 1] * top
        rays = ndi.affine_transform(
            data,
            matrix,
            offset=off,
            output_shape=(n, size, w),
            output="f",
            order=int(cfg["interpolation"] == "linear"),
            mode="nearest",
            prefilter=False,
        )
        # Each voxel extends half a cell to either side of its center.
        # Intersect the ray with the exact lattice bounds before integrating.
        enter = np.zeros((size, w))
        leave = np.full((size, w), float(n - 1))
        x, y = np.arange(w), np.arange(size)[:, None]
        for (dz, dy, dx), origin, count_axis in zip(matrix, off, data.shape):
            origin = origin + dy * y + dx * x
            if abs(dz) < 1e-15:
                leave[(origin < -0.5) | (origin > count_axis - 0.5)] = -1
            else:
                near = (-0.5 - origin) / dz
                far = (count_axis - 0.5 - origin) / dz
                np.maximum(enter, near if dz > 0 else far, out=enter)
                np.minimum(leave, far if dz > 0 else near, out=leave)
        sample = np.arange(n)[:, None, None]
        rays[(sample < enter - 1e-7) | (sample > leave + 1e-7)] = -1
        out = pixels[top : top + size]
        if mode == "surface":
            selected = rays >= 0.5
            first = np.argmax(selected, axis=0)
            a = np.take_along_axis(rays, first[None], axis=0)[0]
            prev = np.take_along_axis(rays, np.maximum(0, first - 1)[None], axis=0)[0]
            diff = a - prev
            hit = selected.any(0)
            offset_t = np.where((diff > 0) & hit, (a - 0.5) / np.maximum(1e-8, diff), 0)
            heights[top : top + size] = np.where(hit, (first + 0.5 - offset_t) * cam["ds"], np.nan)
            continue
        if mode in ("maximum", "depth", "slice"):
            peak = rays.max(axis=0)
            idx = (np.maximum(peak, 0) * 255 + 0.5).astype("u1")
            if mode == "depth":
                rgb = depth_colors[np.argmax(rays, axis=0)] * np.maximum(0, peak)[..., None]
            else:
                rgb = colors[idx]
            rgb[peak < cutoff] = 0
            out[..., :3] = rgb
            out[..., 3] = np.where(peak < cutoff, 0, 1) if mode == "slice" else np.max(rgb, axis=-1)
            continue

        # Beer-Lambert optical depth. Integrate front to back without
        # depending on the oversampling factor along the ray.
        coefficient = cfg["density"] * cam["ds"] / cam["referenceThickness"]
        strength = np.maximum(0, rays - cutoff) / max(1e-6, 1 - cutoff)
        alpha = -np.expm1(-coefficient * strength)
        trans = np.cumprod(1 - alpha, axis=0)
        out[..., 3] = 1 - trans[-1]
        alpha[1:] *= trans[:-1]
        alpha *= (1 - cfg["depthFade"] * depth)[:, None, None]
        index = (np.maximum(0, rays) * 255 + 0.5).astype("u1")
        out[..., :3] = np.einsum("ijk,ijkl->jkl", alpha, colors[index], optimize=False)

    if mode == "surface":
        hit = np.isfinite(heights)
        if not hit.any():
            return pixels
        # Smooth the depth gradient on the projected surface only, keeping
        # background pixels out of the convolution.
        z = ndi.gaussian_filter(np.where(hit, heights, 0), 1.1) / np.maximum(
            1e-6, ndi.gaussian_filter(hit.astype("f"), 1.1)
        )
        gy, gx = np.gradient(z, cam["step"])
        nrm = np.sqrt(1 + gx * gx + gy * gy)
        lit = np.clip((-0.42 * gx - 0.51 * gy + 0.75) / nrm, 0, 1)
        spec = np.clip((-0.24 * gx - 0.27 * gy + 0.932) / nrm, 0, 1) ** 26
        level = cfg["lighting"]
        color = np.array(ImageColor.getrgb(cfg["color"]), "f") / 255
        shaded = color * (1 - level + level * (0.18 + 0.93 * lit[..., None])) + 0.31 * level * spec[..., None]
        shaded *= np.clip(1 - cfg["depthFade"] * (z / cam["ext"][2] + front), 0, 1)[..., None]
        pixels[..., :3] = np.where(hit[..., None], np.clip(shaded, 0, 1), 0)
        pixels[..., 3] = hit
    return pixels


def compose(pixels, cfg):
    alpha = np.clip(pixels[..., 3:4], 0, 1)
    if cfg["transparent"]:
        pixels[..., :3] /= np.maximum(alpha, 1e-8)
        return Image.fromarray((np.clip(pixels, 0, 1) * 255 + 0.5).astype("u1"))
    bg = np.array(ImageColor.getrgb(cfg["background"]), "f") / 255
    return Image.fromarray(
        (np.clip(pixels[..., :3] + bg * (1 - alpha), 0, 1) * 255 + 0.5).astype("u1")
    ).convert("RGBA")


def nice_length(target):
    unit = 10 ** math.floor(math.log10(target))
    return max(a * unit for a in [1, 2, 5, 10] if a * unit <= target * (1 + 1e-9))


def scale_bar(image, cfg, units_per_px, unit, origin=None, length=None):
    if not cfg["scaleBar"]:
        return
    from lumen.core.overlay_render import _font

    width, height = image.size
    target = length or width * 0.2
    distance = nice_length(target * units_per_px)
    label = f"{distance:g} {unit}".strip()
    size = max(8, min(68, round(max(width, height) * 0.023)))
    draw = ImageDraw.Draw(image)
    font = _font(size)
    x, y = origin or (width - round(size * 0.9), height - round(size * 0.9))
    bar = distance / units_per_px
    weight = max(2, size // 5)
    fill = "#ffffff"
    edge = "#101423"
    outline = max(1, size // 18)
    draw.rectangle((x - bar - outline, y - outline, x + outline, y + weight + outline), fill=edge)
    draw.rectangle((x - bar, y, x, y + weight), fill=fill)
    draw.text(
        (x, y - max(3, size // 3)),
        label,
        anchor="rb",
        font=font,
        fill=fill,
        stroke_width=outline,
        stroke_fill=edge,
    )


def axes(image, cam, cfg):
    from lumen.core.overlay_render import _font

    if not cfg["axes"]:
        return
    draw = ImageDraw.Draw(image)
    w, h = image.size
    arm = max(10, min(min(w, h) * 0.15, max(w, h) * 0.063))
    origin = np.array([arm * 1.55, h - arm * 1.55])
    colors = ("#ff7b71", "#7fe6aa", "#78bfff")
    font = _font(max(8, round(0.38 * arm)))
    for i in np.argsort(-cam["rotation"][2]):
        direction = cam["rotation"][:2, i]
        end = origin + direction * arm
        width = max(1, round(0.065 * arm))
        draw.line((*origin, *end), fill="#0b1020", width=width + 2)
        draw.line((*origin, *end), fill=colors[i], width=width)
        pos = origin + direction * arm * 1.28
        draw.text(
            tuple(pos),
            "XYZ"[i],
            fill=colors[i],
            anchor="mm",
            font=font,
            stroke_width=max(1, width // 3),
            stroke_fill="#101423",
        )
    if cfg["mode"] == "depth" and w >= 160 and h >= 90:
        from lumen.core.luts import get_lut

        dx = max(56, round(w * 0.22))
        dy = max(5, int(arm * 0.17))
        off = max(6, round(0.47 * arm))
        ramp = Image.fromarray(get_lut(cfg["depthMap"])[None]).resize((dx, dy))
        image.paste(ramp, (w - off - dx, off))
        draw.text(
            (w - off - dx, off + dy + 3),
            "Near",
            anchor="lt",
            fill="white",
            font=font,
            stroke_width=1,
            stroke_fill="#101423",
        )
        draw.text(
            (w - off, off + dy + 3),
            "Far",
            anchor="rt",
            fill="white",
            font=font,
            stroke_width=1,
            stroke_fill="#101423",
        )


def ortho(img, cfg, cs, side):
    from lumen.core.overlay_render import _font

    spacing = volume_mesh.spacing(img) * [1, 1, cfg["zScale"]]
    dims = np.array([img.width, img.height, img.nz])
    lengths = spacing * dims
    require(np.max(lengths) / np.min(lengths) <= 1e5, "Check the calibrated voxel sizes or adjust Z scaling.")
    x, y, z = cfg["x"], cfg["y"], cfg["z"]
    gap = max(1, round(0.009 * side))
    factor = (side - gap) / (max(lengths[:2]) + lengths[2])
    w, h, d = np.maximum(1, np.rint(lengths * factor)).astype(int)
    width, height = int(w + gap + d), int(h + gap + d)
    bg = cfg["background"] if not cfg["transparent"] else (0, 0, 0, 0)
    image = Image.new("RGBA", (width, height), bg)
    coords = [(x + 0.5) / dims[0], (y + 0.5) / dims[1], (z + 0.5) / dims[2]]
    size = max(8, round(side * 0.026))
    font = _font(size)
    draw = ImageDraw.Draw(image)
    panels = []
    maps = {c: lut(img, c, cfg) for c in cs}
    for key, ox, oy, pw, ph, cx, cy in [
        ("XY", 0, 0, w, h, coords[0], coords[1]),
        ("ZY", w + gap, 0, d, h, coords[2], coords[1]),
        ("XZ", 0, h + gap, w, d, coords[0], coords[2]),
    ]:
        panels.append(dict(axes=key, rect=[int(i) for i in (ox, oy, pw, ph)]))
        combined = np.zeros((ph, pw, 3), "f")
        for c in cs:
            a = img.data[img.display.t, :, c]
            plane = a[z] if key == "XY" else a[:, :, x].T if key == "ZY" else a[:, y, :]
            values = normalize(plane, img.display.channels[c])
            resample = (
                Image.Resampling.NEAREST if cfg["interpolation"] == "nearest" else Image.Resampling.BILINEAR
            )
            tile = np.asarray(Image.fromarray(values).resize((int(pw), int(ph)), resample))
            combined += maps[c][(np.clip(tile, 0, 1) * 255 + 0.5).astype("u1")]
        image.paste(Image.fromarray((np.clip(combined, 0, 1) * 255 + 0.5).astype("u1")), (int(ox), int(oy)))
        if cfg["crosshair"]:
            lx, ly = ox + min(pw - 1, int(cx * pw)), oy + min(ph - 1, int(cy * ph))
            for n, color in [(3, "#11192c"), (1, "#e8e9f4")]:
                draw.line((lx, oy, lx, oy + ph - 1), fill=color, width=max(1, round(n * side / 900)))
                draw.line((ox, ly, ox + pw - 1, ly), fill=color, width=max(1, round(n * side / 900)))
        if cfg["axes"] and pw > size * 2.7 and ph > size * 1.75:
            draw.text(
                (ox + size // 3, oy + size // 3),
                key,
                fill="white",
                anchor="lt",
                font=font,
                stroke_width=max(1, size // 16),
                stroke_fill="#0e162a",
            )
    scale_bar(image, cfg, 1 / factor, img.calibration.unit, (w - size, h - size), 0.24 * w)
    return image, dict(panels=panels, position=dict(x=x, y=y, z=z), worldPerPixel=1 / factor)


def create_frame(img, cfg, cs, side, draft=False, frame_budget=None, cache=None):
    mode = cfg["mode"]
    if mode == "ortho":
        image, stats = ortho(img, cfg, cs, side)
    else:
        cam = camera(img, cfg, side, len(cs), draft=draft, frame_budget=frame_budget)
        n, h, w = cam["shape"]
        pixels = np.zeros((h, w, 4), "f")
        stats = dict(detector=[w, h], samples=n, worldPerPixel=cam["span"] / max(cam["size"]))
        for c in cs:
            if cache is not None and c in cache:
                data = cache[c]
            elif mode == "surface":
                args = surface_args(img, cfg)
                data = volume_mesh.mask_for(img, *args)
                require(data.any(), "No foreground. Lower the surface threshold or relax the size filters.")
                stats.update(threshold=args[2], voxels=int(data.sum()))
            else:
                data = normalize(img.data[img.display.t, :, c], img.display.channels[c])
            if cache is not None:
                cache[c] = data
            layer = render_channel(data, lut(img, c, cfg), cfg, cam)
            pixels[..., :3] += layer[..., :3]
            pixels[..., 3] = 1 - (1 - pixels[..., 3]) * (1 - layer[..., 3])
        pixels[..., 3] = np.maximum(pixels[..., 3], np.minimum(1, pixels[..., :3].max(-1)))
        image = compose(pixels, cfg)
        if cam["size"] != image.size:
            sampling = (
                Image.Resampling.NEAREST
                if mode == "slice" and cfg["interpolation"] == "nearest"
                else Image.Resampling.BILINEAR
            )
            image = image.resize(cam["size"], sampling)
        axes(image, cam, cfg)
        scale_bar(image, cfg, stats["worldPerPixel"], img.calibration.unit)
    return image, stats


def render(img, raw, output, limit=None, draft=False):
    from images import png

    cfg = config(img, raw)
    cs = channels(img, cfg)
    side = min(limit, cfg["height"]) if limit is not None else cfg["height"]
    mode = cfg["mode"]
    image, stats = create_frame(img, cfg, cs, side, draft)
    if not cfg["transparent"]:
        image = image.convert("RGB")
    if cfg["zScale"] != 1:
        output["notes"].append(
            "The Z aspect is adjusted for display. Measurements and mesh coordinates keep the original calibration."
        )
    if output.get("displayLayers") or img.overlay:
        output["notes"].append(
            "3D rendering uses the voxel data and channel colors. Flat image layers and artwork overlays remain on the 2D views."
        )
    output["volume"] = dict(
        **stats,
        mode=mode,
        channels=cs,
        time=img.display.t,
        unit=img.calibration.unit,
        size=list(image.size),
        zScale=cfg["zScale"],
    )
    output["preview"] = png(image, None)
    if draft and mode != "ortho" and len(cs) <= 4:
        output["volume"]["navigator"] = navigation(img, cs, cfg)


def navigation(img, cs, cfg):
    """Small normalized 3D texture for pointer moves only. Never exported."""
    from lumen.core.luts import get_lut

    samples = np.array([img.nz, img.height, img.width])
    shape = np.minimum(samples, 160)
    ratio = min(1.0, (1_750_000 / (len(cs) * np.prod(shape))) ** (1 / 3))
    shape = np.maximum(2, np.rint(shape * ratio)).astype(int)
    index = np.ix_(
        *(
            np.clip(np.floor((np.arange(n) + 0.5) * full / n), 0, full - 1).astype(int)
            for n, full in zip(shape, samples)
        )
    )
    textures = []
    colors = []
    for c in cs:
        if cfg["mode"] == "surface":
            selected = volume_mesh.mask_for(img, *surface_args(img, cfg))[index]
        else:
            selected = normalize(img.data[img.display.t, :, c][index], img.display.channels[c])
        textures.append((255 * selected + 0.5).astype("u1"))
        colors.append((lut(img, c, cfg) * 255 + 0.5).astype("u1"))
    colors.append(get_lut(cfg["depthMap"]))

    def pack(a):
        return base64.b64encode(a.tobytes()).decode("ascii")

    lengths = volume_mesh.spacing(img) * samples[::-1]
    return dict(
        shape=shape[::-1].tolist(),
        lengths=lengths.tolist(),
        channels=len(cs),
        pixels=pack(np.stack(textures, axis=3)),
        colors=pack(np.stack(colors)),
    )


def orbit(img, volume, raw, kind, output):
    from images import fields, choice, bool_value, png
    import sequence
    from image_files import check_size

    require(
        kind in (*sequence.ANIMATED, "frames", "sheet"),
        "Choose animated PNG, GIF, WebP, a PNG ZIP or an angle sheet.",
    )
    cfg = config(img, volume)
    require(cfg["mode"] != "ortho", "Choose a rotating 3D view first.")
    fields(raw, {"axis", "turn", "frames", "size", "fps", "repeat", "columns", "labels", "gap"})
    axis = choice(raw.get("axis", "azimuth"), ["azimuth", "elevation", "roll"], "axis")
    degrees = finite(raw.get("turn", 360), "rotation", -360, 360)
    require(degrees != 0, "Choose a nonzero rotation.")
    sheet = kind == "sheet"
    count = integer(raw.get("frames", 6 if sheet else 36), "frames", 2, 48 if sheet else 120)
    side = integer(raw.get("size", 384), "frame size", 96, 1536)
    require(
        count * side**2 <= (60_000_000 if kind == "frames" else 24_000_000),
        "Use smaller frames or reduce the number of views.",
    )
    fps = finite(raw.get("fps", 12), "frames per second", 0.1, 50)
    repeat = bool_value(raw.get("repeat", True), "Loop")
    cols = integer(raw.get("columns", math.ceil(math.sqrt(count))), "columns", 1, 12)
    gap = integer(raw.get("gap", 6), "gap", 0, 160)
    labels = bool_value(raw.get("labels", sheet), "labels")
    angles = np.linspace(cfg[axis], cfg[axis] + degrees, count, endpoint=abs(degrees) != 360)
    angles = np.round(angles, 8)
    names = [f"{axis.capitalize()} {a:g}°" for a in angles]
    size = max(8, round(side * 0.048))
    style = dict(
        axis=axis,
        indices=list(range(count)),
        background=cfg["background"],
        fps=fps,
        repeat=repeat,
        labels="overlay" if labels else "none",
    )
    cs = channels(img, cfg)
    info = output["sequence"] = dict(
        axis=axis, angles=angles, labels=names, indices=style["indices"], fps=fps, size=[side, side]
    )
    output["notes"].append(
        "3D rotation uses a fixed square frame and bounded ray sampling. Visual scaling and interpolation never change the stack."
    )
    require(
        img.nz * img.height * img.width * len(cs) <= 38_000_000,
        "Choose a smaller stack or one channel for a rotation.",
    )
    # Keep one normalized channel copy for all frames. Set the sample budget
    # per frame so even long animations stay within a single local job.
    cache = {}
    per_frame = min(30_000_000, 420_000_000 // count)

    def pictures():
        for label, angle in zip(names, angles):
            single = {**cfg, axis: float(angle), "fit": False}
            image, _ = create_frame(img, single, cs, side, frame_budget=per_frame, cache=cache)
            yield sequence.title_bar(image, label, style, size, 0)

    if sheet:
        cols = min(cols, count)
        rows = math.ceil(count / cols)
        width = cols * side + (cols - 1) * gap
        height = rows * side + (rows - 1) * gap
        check_size(width, height)
        info.update(columns=cols, rows=rows, size=[width, height])
        frame = Image.new("RGBA", (width, height), (0, 0, 0, 0) if cfg["transparent"] else cfg["background"])
        for i, pic in enumerate(pictures()):
            frame.paste(pic, ((i % cols) * (side + gap), (i // cols) * (side + gap)))
        output["preview"] = png(frame, None)
    else:
        sequence.write_frames(pictures(), style, kind, output)
        output["file"]["basename"] = "Orbit"
