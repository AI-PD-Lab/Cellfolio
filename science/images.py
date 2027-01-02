"""Replayable image processing. One isolated Lumen session per request.

Only reviewed operations and uploaded images are addressable. There is no
ambient session, filesystem path, macro, URL, shell or plugin command here.
"""

from __future__ import annotations

import base64
import functools
import io
import json
import os
from pathlib import Path
import re
import tempfile

import numpy as np
from PIL import Image

from core import clean, finite, integer, require, series
import sequence
import display_luts
import map_axes
from regions import attributes, mask_data, export_regions, record, tiff_annotations
from image_files import (
    decode,
    encode_tiff,
    encode_imagej,
    check_size,
    EXAMPLES,
    FORMATS,
    MAX_BATCH_BYTES,
    MAX_IMAGES,
    MAX_SAMPLES,
)

DIRECTORY = Path(__file__).resolve().parent
REVIEWED = frozenset((DIRECTORY / "image-operations.txt").read_text(encoding="utf-8").split())
SAFE_FIELDS = {
    "op",
    "params",
    "scope",
    "image",
    "roi",
    "regionIndex",
    "rois",
    "display",
    "position",
    "calibration",
    "enabled",
    "name",
    "seed",
}
LOCAL = (
    "pixel_ops",
    "region_series",
    "image_overlays",
    "image_tables",
    "restoration",
    "unmix",
    "light_stack",
    "light_ops",
    "image_marks",
    "pixel_learning",
    "tracking_ops",
    "registration_ops",
    "pixel_formula",
    "volume_mesh",
    "scanlines",
    "fiji_ops",
)
SEEDED = {"noise.add", "noise.add_specified", "noise.salt_pepper", "overlay.grid"}
WORK = None


@functools.lru_cache(maxsize=1)
def runtime():
    global WORK
    WORK = tempfile.TemporaryDirectory(prefix="cellfolio-lumen-")
    os.environ["LUMEN_HOME"] = WORK.name
    os.environ.pop("LUMEN_PLUGINS", None)
    try:
        import lumen
        import lumen.core.ops  # noqa: F401
        import pixel_ops  # noqa: F401
        import region_series  # noqa: F401
        import image_overlays  # noqa: F401
        import image_tables  # noqa: F401
        import scanlines  # noqa: F401
        import restoration  # noqa: F401
        import unmix  # noqa: F401
        import light_stack  # noqa: F401
        import light_ops  # noqa: F401
        import image_marks  # noqa: F401
        import pixel_learning  # noqa: F401
        import tracking_ops  # noqa: F401
        import registration_ops  # noqa: F401
        import pixel_formula  # noqa: F401
        import volume_mesh  # noqa: F401
        import fiji_ops  # noqa: F401
        from lumen.core.registry import REGISTRY
        from lumen.core.luts import LUT_NAMES
    except ImportError:
        raise ValueError(
            "The built-in image library is incomplete. Check your Cellfolio installation."
        ) from None
    require(Path(lumen.__file__).resolve().parent == DIRECTORY / "lumen", "Use the built-in image library.")
    # Pillow's built-in bitmap alphabet misses µ, Greek letters and superscripts.
    # Route Lumen's scale and time labels to the bundled scientific font. This
    # affects only this private worker, never a user's running Lumen application.
    from importlib.util import find_spec
    from PIL import ImageFont
    from lumen.core import overlay_render

    spec = find_spec("matplotlib")
    require(spec and spec.origin, "The image engine needs the Matplotlib fonts.")
    path = Path(spec.origin).parent / "mpl-data/fonts/ttf/DejaVuSans.ttf"
    require(path.is_file(), "The science runtime is missing DejaVu Sans.")

    @functools.lru_cache(maxsize=32)
    def scientific_font(size):
        return ImageFont.truetype(str(path), size=max(1, min(600, int(size))))

    overlay_render._font = scientific_font
    commands = {}
    for key in sorted(REVIEWED):
        op = REGISTRY.ops.get(key)
        if not op or not (op.func.__module__.startswith("lumen.core.ops.") or op.func.__module__ in LOCAL):
            continue
        if any(
            re.search(r"(^|_)(file|folder|path|url|script|expression|command|save|macro)($|_)", p.name)
            for p in op.params
        ):
            continue
        commands[key] = op
    return lumen.__version__, commands, LUT_NAMES


def image_catalog():
    import photo, camera_raw
    from pixel_sources import DTYPES, CANVAS

    version, ops, luts = runtime()
    import fiji_ops, ij_runtime, light_ops

    commands = []
    for op in ops.values():
        d = op.to_dict()
        commands.append(
            {
                k: d[k]
                for k in (
                    "id",
                    "name",
                    "category",
                    "description",
                    "params",
                    "keywords",
                    "kind",
                    "requires_roi",
                    "roi_aware",
                    "scope_param",
                    "supports_rgb",
                )
            }
        )
        commands[-1]["source"] = "Cellfolio" if op.func.__module__ in LOCAL else "Lumen"
        if d["id"] in fiji_ops.ADAPTERS:
            commands[-1].update(fiji_ops.describe(d["id"]))
            commands[-1]["shortId"] = "classic." + d["id"].partition(".")[2]
        if d["id"] in ("pixels.formula", "pixels.channel"):
            import pixel_formula

            commands[-1]["formulaGuide"] = pixel_formula.PRESETS
            commands[-1]["scope_param"] = d["id"] == "pixels.formula"
        if d["id"] in ("light.stack", "light.merge"):
            import light_stack

            commands[-1]["stackGuide"] = light_stack.GUIDE
        if d["id"] in {"overlay.annotate", "overlay.edit"}:
            import image_overlays

            commands[-1]["overlayGuide"] = image_overlays.GUIDE
        if d["id"].startswith("results."):
            import image_tables

            commands[-1]["tableGuide"] = image_tables.GUIDE
        if d["id"].startswith("restore."):
            import restoration

            commands[-1]["restorationGuide"] = restoration.GUIDE
        if d["id"].startswith("scan."):
            import scanlines

            commands[-1]["scanGuide"] = scanlines.SCAN_FIELDS
        if d["id"].startswith("spectra."):
            import unmix

            commands[-1]["spectralGuide"] = unmix.GUIDE
        if d["id"] == "measure.mark":
            import image_marks

            commands[-1]["markGuide"] = image_marks.GUIDE
        if d["id"] == "tracking.edit_model":
            import tracking_ops

            commands[-1]["editGuide"] = tracking_ops.MODEL_HELP
        if d["id"] in SEEDED:
            commands[-1]["seeded"] = True
    return clean(
        dict(
            version=version,
            layers=photo.catalog(),
            camera=camera_raw.catalog(),
            tone=light_ops.catalog(),
            fiji=ij_runtime.status(),
            pixelTypes=list(DTYPES),
            canvasTypes=CANVAS,
            commands=commands,
            luts=luts,
            **display_luts.catalog(),
            formats=FORMATS,
            examples=EXAMPLES,
            scopes=["stack", "channel", "slice", "plane"],
            maxSteps=80,
            maxBytes=MAX_BATCH_BYTES,
        )
    )


def fields(data, allowed):
    require(isinstance(data, dict), "Expected a settings object.")
    extra = set(data) - allowed
    require(not extra, "Unsupported image setting: " + ", ".join(sorted(extra))[:140])


def bool_value(value, name):
    require(isinstance(value, bool), name + " must be true or false.")
    return value


def choice(value, choices, name):
    require(value in choices, "Choose a valid " + name + ".")
    return value


def select_image(session, index):
    i = integer(index, "image index", 0, len(session.images) - 1)
    return list(session.images.values())[i]


def region(raw, img):
    if raw is None:
        return None
    from lumen.core.roi import normalize

    require(isinstance(raw, dict), "Provide a region in image coordinates.")
    w, h = img.width, img.height
    t = choice(
        raw.get("type"),
        ["rect", "oval", "polygon", "freehand", "polyline", "line", "point", "mask"],
        "selection type",
    )
    r = {"type": t}
    if "name" in raw:
        r["name"] = str(raw["name"])[:120]

    def pt(x, y):
        return [finite(x, "X", 0, w), finite(y, "Y", 0, h)]

    if t == "mask":
        r.update(mask_data(raw, w, h))
    elif t in ("rect", "oval"):
        r["x"], r["y"] = pt(raw.get("x"), raw.get("y"))
        r["w"] = finite(raw.get("w"), "width", 0.01, w - r["x"] + 1e-6)
        r["h"] = finite(raw.get("h"), "height", 0.01, h - r["y"] + 1e-6)
    elif t == "line":
        for k in ("1", "2"):
            r["x" + k], r["y" + k] = pt(raw.get("x" + k), raw.get("y" + k))
        require((r["x1"], r["y1"]) != (r["x2"], r["y2"]), "Draw a longer line.")
    else:
        points = raw.get("points")
        require(
            isinstance(points, list) and {"point": 1, "polyline": 2}.get(t, 3) <= len(points) <= 12000,
            "Check the number of selection points.",
        )
        require(
            all(isinstance(p, list) and len(p) == 2 for p in points), "Each point needs X and Y coordinates."
        )
        r["points"] = [pt(*p) for p in points]
    if t in ("line", "polyline"):
        r["width"] = finite(raw.get("width", 1), "line width", 0.01, 400)
    return normalize(attributes(raw, r))


def configure(session, settings, roi=None):
    if settings.get("image") is not None:
        session.select(select_image(session, settings["image"]).id)
    img = session.active
    require(img is not None, "This step requires an open image.")
    d = img.display
    pos = settings.get("position", {})
    fields(pos, {"t", "z", "c"})
    for key, limit in zip("tzc", [img.nt, img.nz, img.nc]):
        if key in pos:
            setattr(d, key, integer(pos[key], key, 0, limit - 1))
    cal = settings.get("calibration", {})
    fields(
        cal, {"pixel_width", "pixel_height", "pixel_depth", "unit", "frame_interval", "time_unit", "value_unit"}
    )
    if set(cal).intersection({"unit", "pixel_width", "pixel_height"}):
        img.metadata.pop("scan_axes", None)
    for k, v in cal.items():
        if k.endswith("unit"):
            require(isinstance(v, str) and len(v) <= 20, "Provide a short unit name.")
            setattr(img.calibration, k, v)
        else:
            setattr(img.calibration, k, finite(v, k, 0 if k == "frame_interval" else 1e-15, 1e12))
    display = settings.get("display", {})
    fields(display, {"mode", "channels"})
    if "mode" in display:
        d.mode = choice(display["mode"], ["composite", "grayscale", "single"], "display mode")
    chans = display.get("channels", [])
    require(isinstance(chans, list) and len(chans) <= img.nc, "Check the number of channels.")
    for i, c in enumerate(chans):
        fields(c, {"name", "min", "max", "lut", "palette", "visible", "inverted", "gamma", "auto"})
        ch = d.channels[i]
        if "name" in c:
            ch.name = str(c["name"])[:80]
        if "palette" in c:
            require("lut" not in c, "Use a color map or a named lookup table, not both.")
            ch.lut = display_luts.register(c["palette"])
        if "lut" in c:
            from lumen.core.luts import BUILTIN_NAMES

            require(c["lut"] in BUILTIN_NAMES or c["lut"] == ch.lut, "Select a valid lookup table.")
            ch.lut = c["lut"]
        for k in ("visible", "inverted"):
            if k in c:
                setattr(ch, k, bool_value(c[k], k))
        if "gamma" in c:
            ch.gamma = finite(c["gamma"], "gamma", 0.01, 100)
        if c.get("auto"):
            ch.min, ch.max = img.auto_range(i)
        else:
            for k in ("min", "max"):
                if k in c:
                    setattr(ch, k, finite(c[k], k))
        require(ch.max > ch.min, "Display maximum must exceed minimum.")
    if "rois" in settings:
        rois = settings["rois"]
        require(isinstance(rois, list) and len(rois) <= 1000, "Provide up to 1,000 named regions.")
        preserved = list(session.roi_manager.rois)
        session.roi_manager.rois.clear()
        for item in rois:
            if isinstance(item, dict) and "regionIndex" in item:
                selected = preserved[
                    integer(item.get("regionIndex"), "region index", 0, len(preserved) - 1)
                ].copy()
                attributes(item, selected)
                if "name" in item:
                    selected["name"] = str(item["name"])[:120]
            else:
                selected = region(item, img)
            require(selected is not None, "Choose a complete region.")
            position = item.get("position", selected.get("position")) or {}
            fields(position, {"t", "z", "c"})
            coords = {
                k: min(limit - 1, integer(position.get(k, getattr(d, k)), "region " + k, 0, 1000000))
                for k, limit in zip("tzc", [img.nt, img.nz, img.nc])
            }
            session.roi_manager.add(selected, img.id, coords)
    if "regionIndex" in settings:
        require("roi" not in settings, "Select a saved region or draw a new one.")
        index = integer(settings["regionIndex"], "region index", 0, len(session.roi_manager.rois) - 1)
        roi = session.roi_manager.rois[index]
    elif "roi" in settings:
        roi = region(settings["roi"], img)
    return roi


def params_for(op, raw, session):
    img = session.active
    fields(raw, {p.name for p in op.params})
    args = {}
    for p in op.params:
        if p.name not in raw or raw[p.name] is None:
            continue
        value = raw[p.name]
        if p.type == "image":
            if value == "":
                continue
            if value == "active":
                value = img.id
            else:
                value = select_image(session, value).id
        elif p.type in ("int", "float"):
            maximum = 1e12
            if p.name in (
                "height",
                "width",
                "x_size",
                "y_size",
                "size",
                "bins",
                "n_bins",
                "slices",
                "frames",
                "rows",
                "columns",
            ):
                maximum = 16384
            if p.name in (
                "radius",
                "sigma",
                "sigma_x",
                "sigma_y",
                "sigma_z",
                "iterations",
                "n_trees",
                "max_depth",
                "repeats",
                "diameter",
                "k_neighbors",
                "n_classes",
            ):
                maximum = 1024
            if p.name in (
                "patch_distance",
                "patch_size",
                "membrane_patch_size",
                "n_trees",
                "max_depth",
                "oversampling",
            ):
                maximum = 256
            if p.name in ("x_scale", "y_scale", "z_scale", "magnification"):
                maximum = 32
            value = (integer if p.type == "int" else finite)(value, p.label, -maximum, maximum)
        elif p.type == "bool":
            bool_value(value, p.label)
        elif p.type == "multichoice":
            require(
                isinstance(value, list)
                and len(value) <= 256
                and all(isinstance(s, str) and s in p.choices for s in value),
                "Choose valid values for " + p.label,
            )
        elif p.type == "choice":
            require(isinstance(value, str) and (not p.choices or value in p.choices), "Check " + p.label + ".")
        elif p.type in ("string", "text", "color"):
            limit = (
                12 * 1024**2
                if (op.id, p.name) in (("tracking.load_model", "xml"), ("segment.restore_training", "training"))
                else 2_500_000
                if (op.id, p.name) == ("measure.mark", "marks")
                else 512000
                if (op.id, p.name) == ("tracking.edit_model", "changes")
                else 120000
                if p.type == "text"
                else 2048
            )
            if (op.id, p.name) in (
                ("tracking.edit_model", "changes"),
                ("measure.mark", "marks"),
                ("scan.kinetics", "traces"),
            ) and isinstance(value, list):
                value = json.dumps(value)
            require(
                isinstance(value, str) and len(value) <= limit,
                p.label + " needs a short text value.",
            )
            if p.type == "color":
                require(re.fullmatch(r"#[a-fA-F0-9]{6}", value), "Use six-digit hex colors.")
            if op.id == "edit.paint_stroke" and p.name == "points":
                points = json.loads(value)
                require(isinstance(points, list) and 1 <= len(points) <= 5000, "Draw a shorter stroke.")
                for point in points:
                    require(
                        isinstance(point, list) and len(point) == 2, "Provide X and Y for each stroke point."
                    )
                    finite(point[0], "X", 0, img.width)
                    finite(point[1], "Y", 0, img.height)
        else:
            raise ValueError("Unknown parameter type.")
        args[p.name] = value
    cfg = op.coerce_params(args)
    if op.id in ("image.canvas_size", "image.scale"):
        w = cfg.get("width") or round(img.width * cfg.get("x_scale", 1))
        h = cfg.get("height") or round(img.height * cfg.get("y_scale", 1))
        check_size(w, h, img.nc, round(img.nz * cfg.get("z_scale", 1)), img.nt)
    if op.id == "overlay.burn_image":
        selected = (
            [(cfg.get("image"), cfg["scale"])]
            if cfg.get("image")
            else [(o.get("image_id"), o.get("scale", 1)) for o in img.overlay if o.get("type") == "image"]
        )
        for key, factor in selected:
            other = session.images.get(key)
            if other:
                require(
                    other.width * other.height * factor**2 <= 24000000,
                    "Choose a smaller inset scale before merging.",
                )
    if op.id == "stacks.montage":
        n = max(img.nz, img.nc, img.nt)
        cols = cfg.get("columns") or int(np.ceil(np.sqrt(n)))
        rows = cfg.get("rows") or int(np.ceil(n / cols))
        scale = cfg.get("scale", 1)
        require(0 < scale <= 24 and 0 <= cfg.get("border", 0) <= 512, "Check the montage scale and spacing.")
        check_size(
            (img.width * scale + cfg.get("border", 0)) * cols,
            (img.height * scale + cfg.get("border", 0)) * rows,
        )
    if op.id == "stacks.to_images":
        require(img.nz * img.nt * img.nc <= MAX_IMAGES, "Split up to 128 images at a time.")
    if op.id.startswith(("segment.train", "segment3d.train")):
        require(img.data.size <= 5_000_000, "Train on an image with fewer than 5 million samples.")
    return args


def brief(img):
    return {
        "name": img.name,
        "shape": dict(t=img.nt, z=img.nz, c=img.nc, y=img.height, x=img.width),
        "dtype": str(img.dtype),
        "rgb": bool(img.rgb),
        "calibration": img.calibration.to_dict(),
        "display": display_luts.snapshot(img.display),
        "overlays": len(img.overlay),
        **({"scanAxes": img.metadata["scan_axes"]} if "scan_axes" in img.metadata else {}),
        **({"linear": img._cf_scene_color} if hasattr(img, "_cf_scene_color") else {}),
    }


def histogram(img):
    x = img.current_plane()
    good = x[np.isfinite(x)]
    if not len(good):
        return {}
    counts, edges = np.histogram(good, bins=128)
    return {
        "counts": counts,
        "min": good.min(),
        "max": good.max(),
        "mean": float(np.mean(good, dtype=float)),
        "low": edges[0],
        "high": edges[-1],
        "n": len(good),
    }


def blend_images(result, img, session, notes):
    # Lumen's vector overlay painter leaves image items to its viewport.
    # Respect per-plane pins and clip before resizing an oversized inset.
    d = img.display
    for layer in img.overlay:
        if layer.get("type") != "image" or layer.get("cf_hidden"):
            continue
        pos = layer.get("position") or {}
        if pos.get("t") not in (None, d.t) or pos.get("z") not in (None, d.z):
            continue
        src = session.images.get(layer.get("image_id"))
        if src is None or src is img:
            continue
        x, y = (round(layer.get(k, 0)) for k in ("x", "y"))
        scale = layer.get("scale", 1)
        w, h = max(1, round(scale * src.width)), max(1, round(scale * src.height))
        l, t = max(0, x), max(0, y)
        r, b = min(img.width, x + w), min(img.height, y + h)
        if l >= r or t >= b:
            continue
        view = src.display
        old = (view.z, view.t)
        try:
            if src.metadata.get("classifier_overlay_of") == img.id:
                view.t = min(d.t, src.nt - 1)
                view.z = min(d.z, src.nz - 1)
            other = draw(src, session, {"overlays": False}, notes).convert("RGBA")
        finally:
            view.z, view.t = old
        if w != src.width or h != src.height or (l, t) != (x, y) or (r, b) != (x + w, y + h):
            box = (
                (l - x) * src.width / w,
                (t - y) * src.height / h,
                (r - x) * src.width / w,
                (b - y) * src.height / h,
            )
            other = other.resize((r - l, b - t), resample=Image.Resampling.BILINEAR, box=box)
        alpha = float(np.clip(layer.get("opacity", 1), 0, 1))
        if alpha != 1:
            other.putalpha(other.getchannel("A").point(lambda v: round(v * alpha)))
        if result.mode == "RGBA":
            result.alpha_composite(other, (l, t))
        else:
            result.paste(other, (l, t), other)
    return result


def draw(img, session, settings, notes):
    from lumen.core.luts import apply_lut
    from lumen.core.render import render_rgb
    from lumen.core.overlay_render import burn_overlay
    from lumen.core.roi import to_mask, is_area

    d = img.display
    if "tone" in settings:
        import light_ops

        rgb = light_ops.render(img, settings["tone"], report=settings.get("_tone_report"))
    elif img.rgb and d.mode == "composite":
        rgb = np.zeros((img.height, img.width, 3), np.uint8)
        for i, ch in enumerate(d.channels[:3]):
            if ch.visible:
                rgb[:, :, i] = apply_lut(img.data[d.t, d.z, i], "Grays", ch.min, ch.max, ch.inverted, ch.gamma)[
                    ..., 0
                ]
    elif img.rgb:
        ch = d.channels[d.c]
        rgb = apply_lut(
            img.current_plane(),
            "Grays" if d.mode == "grayscale" else ch.lut,
            ch.min,
            ch.max,
            ch.inverted,
            ch.gamma,
        )
    else:
        rgb = render_rgb(img)
    result = Image.fromarray(np.ascontiguousarray(rgb))
    alpha = getattr(img, "_cf_alpha", None)
    if alpha is not None and alpha.shape == (img.height, img.width):
        result.putalpha(Image.fromarray(alpha))
    if settings.get("cutout"):
        roi = settings.get("_roi")
        require(is_area(roi), "Draw an area to keep inside the mask.")
        mask = to_mask(roi, (img.height, img.width))
        if settings["cutout"] == "outside":
            mask = ~mask
        result.putalpha(
            Image.fromarray(np.where(mask, alpha if alpha is not None else 255, 0).astype(np.uint8))
        )
    if (
        settings.get("layers")
        or settings.get("hideBase")
        or settings.get("_capture")
        or settings.get("_show_mask") is not None
        or settings.get("_show_freeze") is not None
    ):
        import photo

        result = photo.render(
            result,
            img,
            session,
            settings.get("layers", []),
            settings.get("_roi"),
            settings.get("_show_mask"),
            settings.get("_show_freeze"),
            settings.get("hideBase", False),
            settings.get("_capture"),
            settings.get("_mask_preview"),
        )
        if settings.get("_show_mask") is not None or settings.get("_show_freeze") is not None:
            return result
    if img.overlay and settings.get("overlays", True):
        result = blend_images(result, img, session, notes)

        rgb = burn_overlay(
            np.asarray(result.convert("RGB")).copy(),
            img.overlay,
            img,
            d.t,
            d.z,
            session.settings,
        )
        rendered = Image.fromarray(np.ascontiguousarray(rgb))
        if "A" in result.getbands():
            rendered.putalpha(result.getchannel("A"))
        import image_marks

        result = image_marks.burn(rendered, img)
    return result


def png(image, maxside):
    if maxside and max(image.size) > maxside:
        image.thumbnail((maxside, maxside), Image.Resampling.LANCZOS)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG", compress_level=4)
    require(buffer.tell() <= MAX_BATCH_BYTES, "Reduce the image size before placing it in a figure.")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


def add_table(output, title, headers, rows):
    if not headers or not len(rows):
        return
    total = output.pop("_cells", 0)
    require(
        total + len(headers) * len(rows) <= 1_000_000,
        "The measurement table is too large. Restrict the analysis region or number of planes.",
    )
    output["_cells"] = total + len(headers) * len(rows)
    normal = []
    for row in rows:
        data = [row.get(k) for k in headers] if isinstance(row, dict) else list(row)
        normal.append(
            [
                v if v is None or isinstance(v, (str, float, int, np.generic)) else str(v)[:512]
                for v in data[: len(headers)]
            ]
            + [None] * max(0, len(headers) - len(data))
        )
    output["tables"].append(dict(name=title, headers=[str(h)[:120] for h in headers], rows=normal))


def add_graph(output, response):
    if response.get("histogram"):
        hist = response["histogram"]
        if "edges" not in hist or "counts" not in hist:
            return
        edges = np.asarray(hist["edges"])
        values = np.asarray(hist["counts"])
        if len(values) and len(edges) == len(values) + 1:
            title = hist.get("title", "Intensity histogram")
            add_table(output, title, ["Low", "High", "Count"], list(zip(edges[:-1], edges[1:], values)))
            if len(values) < 50000:
                output["plots"].append(
                    dict(
                        title=title,
                        x=str(hist.get("axis", "Intensity"))[:100],
                        y="Count",
                        legend=False,
                        series=[
                            series("Count", "hist", (edges[:-1] + edges[1:]) / 2, values, edges[:-1], edges[1:])
                        ],
                    )
                )
    if response.get("plot"):
        plot = response["plot"]
        if isinstance(plot.get("trajectory"), dict):
            output["plots"].append(plot["trajectory"])
            return
        curves = plot.get("series", [])
        title = str(plot.get("title", "Profile"))[:120]
        x = plot.get("x", [])
        xlabel = str(plot.get("x_label", "Distance"))[:100]
        traces = []
        headers = [xlabel]
        values = [x]
        for c in curves:
            if not isinstance(c, dict):
                continue
            y = c.get("values", c.get("y", []))
            xs = c.get("x", x)
            name = str(c.get("name", "Signal"))[:100]
            if not len(xs) or len(xs) != len(y):
                continue
            xx = np.asarray(xs, float)
            yy = np.asarray(y, float)
            valid = np.isfinite(xx) & np.isfinite(yy)
            if np.any(valid):
                traces.append(series(name, "line", xx[valid], yy[valid]))
            if len(xs) == len(x) and np.array_equal(xx, x):
                headers.append(name)
                values.append(y)
            else:
                add_table(output, title + " · " + name, [xlabel, name], list(zip(xs, y)))
        if len(headers) > 1:
            add_table(output, title, headers, list(zip(*values)))
        if traces and sum(len(s["points"]) for s in traces) <= 50000:
            output["plots"].append(
                dict(title=title, x=xlabel, y=plot.get("y_label", "Intensity"), series=traces)
            )


def selection_for_ui(roi):
    if not roi:
        return None
    value = record(roi)
    value.pop("rle", None)
    if roi.get("type") == "mask":
        from lumen.core.roi import outlines

        paths = outlines(roi)
        value["outlines"] = [
            path[:: max(1, int(np.ceil(len(path) / 400)))].tolist() for path in paths[:10] if len(path)
        ]
    if len(value.get("points", [])) > 12000:
        value["points"] = value["points"][:: int(np.ceil(len(value["points"]) / 12000))]
    return value


def register_scan(session, before, output, index, ordinal, first_plot):
    """Keep earlier scan tables intact. Reference recipe positions even with disabled steps."""
    suffix = f" · Scan {ordinal}" if ordinal > 1 else ""
    names = []
    for name, table in list(session.tables.items()):
        if before.get(name) is table:
            continue
        label = name + suffix
        if label != name:
            if name in before:
                session.tables[name] = before[name]
            else:
                del session.tables[name]
            session.tables[label] = {**table, "name": label}
        names.append(label)
    require(
        sum(len(t.get("columns", [])) * len(t.get("rows", [])) for t in session.tables.values()) <= 1_000_000,
        "Too many measurements. Use a larger sample spacing or keep fewer intensity tables.",
    )
    plots = output["plots"]
    ids = list(range(first_plot, len(plots)))
    for i in ids:
        plots[i]["title"] += suffix
    require(
        sum(len(p.get("raster", {}).get("values", "")) for p in plots) <= 32 * 1024**2,
        "Reduce the number or resolution of kymographs in this image.",
    )
    output.setdefault("scans", []).append(dict(step=index, number=ordinal, plots=ids, tables=names))


def run_step(session, step, index, ops, output, active_roi, *, scan_number=0):
    fields(step, SAFE_FIELDS)
    if not bool_value(step.get("enabled", True), "Enabled"):
        return active_roi
    key = step.get("op")
    if isinstance(key, str) and key.startswith("classic."):
        key = "fiji." + key.partition(".")[2]
    require(isinstance(key, str) and key in ops, "Choose an operation from Image Lab.")
    op = ops[key]
    roi = configure(session, step, active_roi)
    scope = choice(step.get("scope", "stack"), ["stack", "channel", "plane", "slice"], "scope")
    img = session.active
    old_shape = img.data.shape
    params = params_for(op, step.get("params", {}), session)
    item = {"op": key, "name": op.name}
    if key == "overlay.measure":
        from image_overlays import VECTORS

        count = sum(r.get("type") in VECTORS for r in img.overlay)
        require(
            count <= 5000 and count * img.width * img.height <= 512_000_000,
            "Use fewer annotations or smaller images to measure overlay regions.",
        )
    if roi and not op.roi_aware and not op.requires_roi and op.kind == "plane":
        output["notes"].append(op.name + " runs on whole planes. The selection does not restrict it.")

    def run():
        if key in ("segment.train_classifier", "segment3d.train_classifier"):
            import pixel_learning

            return pixel_learning.train(session, key, params, scope, roi)
        if key.startswith("fiji."):
            import fiji_ops

            desc = fiji_ops.describe(key)
            item["engine"] = "Cellfolio ImageJ"
            item["component"] = desc["component"]
            result = fiji_ops.scoped(session, key, params, scope, roi)
            item["version"] = fiji_ops.ij.VERSION
            return result
        if key == "overlay.flatten":
            # Use exactly the displayed channels, colors and image annotations.
            # Only the source keeps its editable annotation list.
            result = draw(img, session, {"overlays": True}, output["notes"])
            rgb = np.asarray(result.convert("RGB"), dtype=np.uint8)
            copy = img.copy(
                name=img.name + " (flat)", data=np.ascontiguousarray(rgb.transpose(2, 0, 1))[None, None]
            )
            copy.rgb = True
            copy.overlay = []
            copy.reset_display(["Red", "Green", "Blue"])
            copy.display.mode = "composite"
            copy.display.c = 0
            session.add_image(copy)
            return {"op": key, "new_images": [copy.id]}
        if key == "pixels.formula":
            # Lumen's plane operations preserve dtype and its whole-image
            # operations reset scope. This float calculation needs both.
            from lumen.core.registry import OpContext

            ctx = OpContext(session, image=img, roi=roi, scope=scope)
            response = op.func(ctx, **op.coerce_params(params))
            img.replace_data(response.data)
            return {"op": key, "message": response.message}
        if key == "results.edit":
            # Plot values precede native result tables. They remain unchanged
            # even if a named copy is edited in a later step.
            session._plot_tables = output.get("tables", [])
        return session.run_op(key, params, scope=scope, roi=roi, record=False)

    if scan_number:
        before_tables = session.tables.copy()
        first_plot = len(output["plots"])
    if key in SEEDED:
        # These Lumen tools construct a fresh generator on every plane. Share
        # one seeded stream per step so planes differ and replay is exact.
        # Jobs are serial in a private worker. Always restore the factory.
        item["seed"] = integer(step.get("seed", 42), "random seed", 0, 2147483647)
        factory = np.random.default_rng
        stream = factory(item["seed"])
        try:
            np.random.default_rng = lambda seed=None: stream if seed is None else factory(seed)
            response = run()
        finally:
            np.random.default_rng = factory
    else:
        response = run()
    require(
        session.active is not None and 1 <= len(session.images) <= MAX_IMAGES,
        "That operation exceeds 128 open images.",
    )
    for im in session.images.values():
        check_size(im.width, im.height, im.nc, im.nz, im.nt)
        session.histories[im.id].undo.clear()
        session.histories[im.id].redo.clear()
    require(
        sum(im.nbytes for im in session.images.values()) <= 420 * 1024**2,
        "Too many working images. Reduce the stack or recipe length.",
    )
    if "new_images" in response:
        item["created"] = [
            list(session.images).index(id_) for id_ in response["new_images"] if id_ in session.images
        ]
    map_axes.update(key, img, session.active, params, roi, output["notes"])
    if response.get("message"):
        item["message"] = str(response["message"])[:400]
    output["history"].append(item)
    if (
        getattr(img, "_cf_alpha", None) is not None
        or hasattr(img, "_cf_scene_color")
        or getattr(img, "_cf_color_data", False)
    ):
        from pixel_sources import alpha_change

        alpha_change(key, img, session.active, params, roi, old_shape, output["notes"])
    if response.get("roi"):
        roi = response["roi"]
    elif response.get("clear_roi") or session.active.data.shape[-2:] != old_shape[-2:] or key == "image.crop":
        roi = None
    if output.get("_includeScan") and response.get("plot", {}).get("scan"):
        from scanlines import public_scan

        output["scan"] = public_scan(response["plot"]["scan"])
    add_graph(output, response)
    if scan_number:
        register_scan(session, before_tables, output, index, scan_number, first_plot)
    return roi


def recording_plan(spec, session, roi=None):
    import ijm

    source = brief(session.active)
    saved = session.roi_manager.rois
    desc = {k: source[k] for k in ("shape", "display", "calibration", "rgb")}
    desc["display"] = {**desc["display"], "channels": desc["display"]["channels"][:96]}
    desc.update(region=roi, regions=list(saved[:1000]), regionCount=len(saved))
    return ijm.job({**spec, "image": desc}, context=(session, roi))


def resolve_recording(recording, session):
    fields(recording, {"source", "entry", "inputs", "preferFiji", "measure"})
    require("source" in recording, "Give the recording text.")
    spec = {k: recording[k] for k in ("source", "entry", "inputs", "preferFiji") if k in recording}
    read = recording_plan(spec, session)
    recipe = read["recipe"]
    if bool_value(recording.get("measure", False), "Measure"):
        extra = {k: v for k, v in recipe.items() if k != "steps"}
        recipe = {"steps": [*recipe["steps"], {**extra, "op": "analyze.measure"}]}
    require(len(recipe["steps"]) <= 80, "Leave one free step for the final measurement.")
    require(
        len(json.dumps(recipe, ensure_ascii=False).encode()) <= 4000000,
        "The translated recording is too large.",
    )
    summary = {k: read[k] for k in ("name", "entry", "bindings")}
    if "reads" in read:
        summary["reads"] = read["reads"]
    summary["recipe"] = recipe
    summary["lines"] = [v["line"] for v in read["steps"]]
    return summary, read["notes"]


@display_luts.scoped
def image_job(body, *, inspect_recording=None):
    fields(
        body,
        {
            "sources",
            "recipe",
            "recording",
            "checkRecording",
            "maxSide",
            "export",
            "thresholdPreview",
            "showMask",
            "maskView",
            "maskRegion",
            "maskLevel",
            "showFreeze",
            "effectSheet",
            "sequence",
            "volume",
            "draft3d",
            "orbit",
            "probe",
            "thumbnails",
            "includeTracks",
            "includeScan",
            "includeMarks",
            "includeOverlays",
            "separateAnnotations",
            "returnPreview",
            "includeRegions",
        },
    )
    version, ops, luts = runtime()
    from lumen.core.session import Session

    sources = body.get("sources")
    require(isinstance(sources, list) and 1 <= len(sources) <= 12, "Choose one to twelve source images.")
    for source in sources:
        fields(
            source,
            {
                "sample",
                "name",
                "bytes",
                "series",
                "level",
                "canvas",
                "raw",
                "matrix",
                "part",
                "develop",
                "bracket",
            },
        )
    require(
        sum(len(i.get("bytes", "")) for i in sources) <= MAX_BATCH_BYTES * 4 // 3 + 2000,
        "The combined input exceeds 64 MiB.",
    )
    require("recording" not in body or "recipe" not in body, "Give a recording or a fixed recipe, not both.")
    preview_steps = bool_value(body.get("checkRecording", False), "Check recording")
    require(not preview_steps or "recording" in body, "Give a recording to check its steps.")
    recipe = body.get("recipe", {})
    fields(
        recipe,
        {
            "steps",
            "image",
            "display",
            "position",
            "calibration",
            "roi",
            "rois",
            "regionIndex",
            "cutout",
            "presentation",
            "layers",
            "tone",
            "hideBase",
            "overlays",
        },
    )
    steps = recipe.get("steps", [])
    require(isinstance(steps, list) and len(steps) <= 80, "Use up to 80 steps per recipe.")
    has_model = any(
        isinstance(s, dict) and s.get("op") in ("tracking.load_model", "segment.restore_training")
        for s in steps
    )
    layers = recipe.get("layers", [])
    has_lut = isinstance(layers, list) and any(
        isinstance(layer, dict) and layer.get("effect") == "color_lut" for layer in layers
    )
    limit = 19 * 1024**2 if has_model or has_lut else 4_000_000
    require(
        len(json.dumps(recipe, ensure_ascii=False, separators=(",", ":")).encode()) <= limit,
        "Reduce the total recipe size or the number of embedded models or color tables.",
    )
    if "hideBase" in recipe:
        bool_value(recipe["hideBase"], "Hide source display")
    if "layers" in recipe:
        require(
            isinstance(recipe["layers"], list) and len(recipe["layers"]) <= 48, "Use up to 48 image layers."
        )
    if recipe.get("cutout"):
        choice(recipe["cutout"], ["inside", "outside"], "cutout")
    session = Session()
    output = {
        "engine": "Lumen " + version,
        "history": [],
        "sources": [],
        "tables": [],
        "plots": [],
        "notes": [],
    }
    if recipe.get("layers"):
        output["displayLayers"] = len(recipe["layers"])
        output["notes"].append(
            "Image layers affect the displayed image and rendered exports only. Pixel values, measurements and TIFF data exclude these edits."
        )
    if any(
        isinstance(v, dict) and v.get("kind") == "warp" and v.get("visible", True)
        for v in recipe.get("layers", [])
    ):
        output["notes"].append(
            "Display warps change spatial relationships. Measurements and scale bars still use the original coordinates."
        )
    if any(
        isinstance(v, dict) and v.get("kind") == "repair" and v.get("visible", True)
        for v in recipe.get("layers", [])
    ):
        import photo_repair

        output["notes"].append(photo_repair.guide()["disclosure"])
    for i, source in enumerate(sources):
        img, meta = decode(source, output["notes"])
        import light_stack

        img._cf_ev = light_stack.ev_of(source, meta)
        session.add_image(img, activate=i == 0)
        if hasattr(img, "_cf_regions"):
            if img._cf_regions:
                meta["embeddedRegions"] = len(img._cf_regions)
                if i == 0:
                    configure(session, {"rois": img._cf_regions})
                    output["notes"].append(
                        "ImageJ annotations are available as saved regions. Select a region to use it."
                    )
                else:
                    output["notes"].append("Open the secondary ImageJ image on its own to load its regions.")
            del img._cf_regions
        require(
            sum(im.data.size for im in session.images.values()) <= MAX_SAMPLES,
            "Choose fewer or smaller images.",
        )
        require(
            sum(
                p.image.width * p.image.height
                for im in session.images.values()
                for p in getattr(im, "_cf_parts", [])
            )
            <= 100_000_000,
            "Choose fewer or smaller layered images.",
        )
        output["sources"].append({**brief(img), **meta})
    if "recording" in body:
        details, notes = resolve_recording(body["recording"], session)
        output["recording"] = details
        output["notes"].extend(notes)
        if preview_steps:
            output["images"] = [brief(im) for im in session.images.values()]
            output["image"] = 0
            return clean(output)
        recipe = details["recipe"]
        steps = recipe["steps"]
    active_roi = None
    output["_includeScan"] = bool_value(body.get("includeScan", False), "Include scan")
    scan_number = 0
    for i, step in enumerate(steps):
        try:
            scan = isinstance(step, dict) and str(step.get("op", "")).startswith("scan.")
            if scan:
                scan_number += 1
            active_roi = run_step(
                session, step, i, ops, output, active_roi, scan_number=scan_number if scan else 0
            )
        except (ValueError, TypeError, KeyError, IndexError, ArithmeticError, RuntimeError) as error:
            raise ValueError(f"Step {i + 1} · {str(error)[:350]}") from None
    del output["_includeScan"]
    native_versions = list(
        dict.fromkeys(
            r["version"]
            for r in output["history"]
            if r.get("engine") == "Cellfolio ImageJ" and r.get("version")
        )
    )
    if native_versions:
        output["engine"] += " · ImageJ-style tools " + ", ".join(native_versions)
    camera_versions = {x["camera"]["libraw"] for x in output["sources"] if "camera" in x}
    if camera_versions:
        output["engine"] += " · LibRaw " + ", ".join(sorted(camera_versions))
    active_roi = configure(session, recipe, active_roi)
    if inspect_recording is not None:
        return recording_plan(inspect_recording, session, active_roi)
    img = session.active
    if "tone" in recipe:
        import light_ops

        light_ops.settings(recipe["tone"])
        require(
            img.nc in (1, 3) and img.dtype.kind in "uf",
            "Tone mapping needs unsigned or floating-point gray or RGB. Remove tone mapping or select a suitable image.",
        )
        output["notes"].append(light_ops.HELP)
    if body.get("separateAnnotations") is not None:
        from image_artwork import separate

        require(
            not any(body.get(k) for k in ("sequence", "volume", "orbit", "showMask", "showFreeze")),
            "Use the displayed 2D image to separate annotations.",
        )
        art = separate(img, recipe, body["separateAnnotations"])
        active_roi = run_step(session, art["step"], len(recipe.get("steps", [])), ops, output, active_roi)
        output["annotationLayers"] = art
        output["notes"].append(
            "Figure layers are a snapshot of this plane. The last Hide step keeps the measurement regions in Image Lab."
        )
    output["images"] = [brief(im) for im in session.images.values()]
    output["image"] = list(session.images).index(img.id)
    output["histogram"] = histogram(img)
    output["region"] = selection_for_ui(active_roi)
    if active_roi and active_roi.get("type") == "mask" and len(active_roi.get("rle", [])) <= 180000:
        output["region"]["rle"] = active_roi["rle"]
    output["regionCount"] = len(session.roi_manager.rois)
    if body.get("includeRegions", True):
        output["regions"] = [selection_for_ui(r) for r in session.roi_manager.rois[:500]]
        if output["regionCount"] > 500:
            output["notes"].append(
                "Only the first 500 regions are outlined. Measurement tables include all objects."
            )
    output["threshold"] = session.thresholds.get(img.id)
    if output["tables"]:
        output["plotTables"] = len(output["tables"])
    empty = [name for name, t in session.tables.items() if not t.get("columns") or not len(t.get("rows", []))]
    if empty:
        output["emptyTables"] = empty
    if session.results.rows:
        add_table(output, "Measurements", session.results.columns, session.results.rows)
    for name, table in session.tables.items():
        add_table(output, str(name)[:120], table.get("columns", []), table.get("rows", []))
    output.pop("_cells", None)
    if body.get("thumbnails") is not None:
        ids = body["thumbnails"]
        require(isinstance(ids, list) and 1 <= len(ids) <= 24, "Request 1–24 image thumbnails.")
        side = integer(body.get("maxSide", 512), "Thumbnail size", 64, 1024)
        output["thumbnails"] = []
        budget = 0
        for request in ids:
            if isinstance(request, dict):
                fields(request, {"image", "t", "z"})
                i = integer(request.get("image", output["image"]), "image index", 0, len(session.images) - 1)
            else:
                i = integer(request, "image index", 0, len(session.images) - 1)
                request = {}
            thumb = select_image(session, i)
            budget += thumb.width * thumb.height
            require(budget <= 120_000_000, "Request fewer thumbnails from large planes.")
            d = thumb.display
            old = d.t, d.z
            try:
                d.t = integer(request.get("t", d.t), "time", 0, thumb.nt - 1)
                d.z = integer(request.get("z", d.z), "z", 0, thumb.nz - 1)
                rendered = draw(thumb, session, {"overlays": False}, output["notes"])
                output["thumbnails"].append({"index": i, "t": d.t, "z": d.z, "preview": png(rendered, side)})
            finally:
                d.t, d.z = old
    if body.get("probe") is not None:
        probes = body["probe"]
        require(isinstance(probes, list) and len(probes) <= 10000, "Select up to 10,000 pixels.")
        samples = []
        for pos in probes:
            require(isinstance(pos, list) and len(pos) == 2, "Provide X and Y coordinates.")
            x = integer(pos[0], "X", 0, img.width - 1)
            y = integer(pos[1], "Y", 0, img.height - 1)
            samples.append([x, y, *img.data[img.display.t, img.display.z, :, y, x]])
        output["pixels"] = samples
    import volume_view, volume_mesh, registration_ops, tracking_ops, pixel_learning

    import image_marks

    marks = image_marks.current(session, img)
    if marks:
        output["markCount"] = len(marks)
    if bool_value(body.get("includeOverlays", False), "Include overlays"):
        import image_overlays

        output["overlayItems"] = image_overlays.describe(img, True)
        if len(img.overlay) > 500:
            output["notes"].append("The annotation list contains the first 500 overlay items.")
    if bool_value(body.get("includeMarks", False), "Include marks"):
        output["marks"] = marks
    classifiers = pixel_learning.info(session)
    if classifiers:
        output["classifiers"] = classifiers

    if bool_value(body.get("includeTracks", False), "Include trajectories"):
        output["tracking"] = tracking_ops.model(session, img)

    kind = choice(
        body.get("export", "preview"),
        [
            "preview",
            "png",
            "psd",
            "ora",
            "tiff",
            "mrc",
            "mrc_stack",
            "zarr",
            "zarr2",
            "zarr_pyramid",
            "exr",
            "hdr",
            "imagej",
            "lut",
            "raw",
            "matrix",
            "roi",
            "rois",
            "regions",
            *sequence.KINDS,
            *volume_view.KINDS,
            *registration_ops.REGISTRATION,
            *tracking_ops.EXPORTS,
            "counter_xml",
            "marks_json",
            *pixel_learning.FORMATS,
        ],
        "export format",
    )
    mask_preview = {}
    if any(k in body for k in ("maskView", "maskRegion", "maskLevel")):
        require(
            body.get("showMask") is not None and kind == "preview",
            "Choose showMask and preview to inspect a mask.",
        )
        mask_preview["view"] = body.get("maskView", "mask")
        if bool_value(body.get("maskRegion", False), "Return mask region"):
            mask_preview["level"] = body.get("maskLevel", 128)
    if body.get("effectSheet") is not None:
        import photo_extra

        require(kind == "preview", "Request the effect gallery in preview mode.")
        display = draw(img, session, {**recipe, "overlays": False, "_roi": active_roi}, output["notes"])
        output["effectSheet"] = photo_extra.sheet(display, body["effectSheet"])
        output["notes"].append(
            "Effect previews use a reduced display copy. Pixel radii may look different at full resolution."
        )
    panels = kind == "png" and recipe.get("presentation") is not None
    presentation = recipe.get("presentation") or {}
    require(isinstance(presentation, dict), "Choose panel grid or 3D settings.")
    configured = presentation.get("view") == "3d"
    if body.get("orbit") is not None:
        options = body.get("volume", presentation if configured else {})
        volume_view.orbit(img, options, body["orbit"], kind, output)
    elif kind in volume_view.KINDS or panels and configured:
        options = body.get("volume", presentation if configured else {})
        require(isinstance(options, dict), "Provide 3D settings.")
        if kind in volume_mesh.FORMATS:
            volume_mesh.export(img, options, kind, output)
        else:
            limit = integer(body.get("maxSide", 720), "3D preview size", 64, 4096) if kind == "volume" else None
            draft = kind == "volume" and bool_value(body.get("draft3d", False), "Fast preview")
            volume_view.render(img, options, output, limit, draft)
    elif kind in sequence.KINDS or panels:
        options = body.get("sequence", {} if configured else presentation)
        limit = (
            integer(body.get("maxSide", 1000), "preview resolution", 64, 8192)
            if kind == "player" or kind == "sheet" and body.get("maxSide") is not None
            else None
        )
        sequence.render(
            img, session, {**recipe, "_roi": active_roi}, options, "sheet" if panels else kind, output, limit
        )
    elif kind in ("ora", "psd"):
        from layer_files import Capture

        capture = Capture(kind, output["notes"])
        image = draw(img, session, {**recipe, "_roi": active_roi, "_capture": capture}, output["notes"])
        output["file"] = capture.finish(image)
        output["exportLayers"] = [p.info() for p in capture.parts]
        if body.get("returnPreview", True):
            output["preview"] = png(image, integer(body.get("maxSide", 1400), "preview resolution", 64, 8192))
    elif body.get("returnPreview", True) or kind == "png" or mask_preview:
        limit = integer(body.get("maxSide", 1400), "preview resolution", 64, 8192) if kind != "png" else None
        mask = body.get("showMask") if kind == "preview" else None
        freeze = body.get("showFreeze") if kind == "preview" else None
        image = draw(
            img,
            session,
            {
                **recipe,
                "_roi": active_roi,
                "_show_mask": mask,
                "_show_freeze": freeze,
                "_mask_preview": mask_preview,
                **({"_tone_report": output.setdefault("tone", {})} if "tone" in recipe else {}),
            },
            output["notes"],
        )
        if (
            mask is None
            and freeze is None
            and output["threshold"]
            and body.get("thresholdPreview")
            and kind == "preview"
        ):
            threshold = output["threshold"]
            plane = img.current_plane()
            mask = (plane >= threshold["lower"]) & (plane <= threshold["upper"])
            overlay = Image.new("RGB", image.size, (255, 53, 79))
            image = Image.composite(overlay, image.convert("RGB"), Image.fromarray(mask.astype("u1") * 160))
            output["thresholdPreview"] = True
        if "region" in mask_preview:
            output["maskRegion"] = mask_preview["region"]
        if body.get("returnPreview", True) or kind == "png":
            output["preview"] = png(image, limit)
    if kind in ("roi", "rois", "regions"):
        output["file"] = export_regions(kind, session, active_roi)
    if kind in ("matrix", "raw"):
        from pixel_sources import export_pixels

        output["file"] = export_pixels(img, kind)
        output["notes"].append(
            "TSV contains the active plane. Raw data use little-endian samples ordered by channel, then slice and time."
        )
    if kind in pixel_learning.FORMATS:
        output["file"] = pixel_learning.export(session, kind)
        output["notes"].append(
            "Training files contain labeled numeric features. Reopening refits the estimator. Do not share sensitive sample features."
        )
    if kind in ("counter_xml", "marks_json"):
        output["file"] = image_marks.export(session, img, kind)
        if kind == "counter_xml":
            output["notes"].append(
                "Cell Counter XML references image.tif and stores the pixel containing each point. Use marks_json to preserve subpixel positions, rulers and colors."
            )
    if kind in tracking_ops.EXPORTS:
        output["file"] = tracking_ops.export(session, img, kind)
        if kind == "trackmate":
            output["notes"].append(
                "TrackMate XML references image.tif. Save that image separately as an ImageJ TIFF beside the model, or select the matching image in Fiji."
            )
    if kind in registration_ops.REGISTRATION:
        output["file"] = registration_ops.export(session, kind)
    if kind == "lut":
        output["file"] = display_luts.export(img)
        output["notes"].append(
            "The LUT stores the selected color map. Display limits, inversion and gamma stay in the recipe."
        )
    if kind == "imagej":
        annotations = tiff_annotations(img, active_roi, session.roi_manager.rois)
        output["file"] = {"type": "image/tiff", "ext": "tif", "bytes": encode_imagej(img, annotations)}
        output["notes"].append(
            "ImageJ TIFF preserves the processed pixels, calibration and region overlays. Decorative overlays and cutouts are available in PNG."
        )
    if kind in ("hdr", "exr"):
        import dynamic_range

        output["file"] = dynamic_range.encode(img, kind, output["notes"])
    if kind in ("mrc", "mrc_stack"):
        import map_files

        output["file"] = map_files.encode(img, kind, output["notes"])
    if kind in ("zarr", "zarr2", "zarr_pyramid"):
        import zarr_images

        output["file"]=zarr_images.encode(img,kind,output["notes"])
    if kind == "tiff":
        output["file"] = {"type": "image/tiff", "bytes": encode_tiff(img)}
        output["notes"].append(
            "OME-TIFF keeps scientific pixel values and calibration. Display colors, masks and overlays are rendered separately in PNG."
        )
    output["notes"] = list(dict.fromkeys(output["notes"]))
    return clean(output)
