"""Render channel panels, calibrated time series and Z stacks without projecting raw intensities."""

from __future__ import annotations
import base64
import csv
import io
import math
import re
import zipfile

from PIL import Image, ImageColor, ImageDraw

from core import integer, require, finite
from image_files import MAX_BATCH_BYTES, check_size

ANIMATED = ("gif", "apng", "webp")
KINDS = (*ANIMATED, "frames", "sheet", "player")


def controls(img, options, kind):
    from images import fields, choice, bool_value

    fields(
        options,
        {
            "axis",
            "first",
            "last",
            "step",
            "fps",
            "merge",
            "mono",
            "reverse",
            "columns",
            "gap",
            "width",
            "labels",
            "background",
            "fontSize",
            "units",
            "timeOrigin",
            "zOrigin",
            "prefix",
            "repeat",
        },
    )
    axis = choice(
        options.get("axis", "t" if img.nt > 1 else "z" if img.nz > 1 else "c"), ["t", "z", "c"], "sequence axis"
    )
    length = getattr(img, "n" + axis)
    first = integer(options.get("first", 0), "First plane", 0, length - 1)
    last = integer(options.get("last", length - 1), "Last plane", first, length - 1)
    step = integer(options.get("step", 1), "Step", 1, 4096)
    indices = list(range(first, last + 1, step))
    if bool_value(options.get("reverse", False), "Reverse"):
        indices.reverse()
    if axis == "c" and bool_value(options.get("merge", kind == "sheet"), "Merged view"):
        indices.append(None)
    require(len(indices) <= 240, "Choose up to 240 planes per sequence. Increase the step or reduce the range.")
    cols = integer(options.get("columns", 0), "Columns", 0, 100) or (
        len(indices)
        if axis == "c" and len(indices) <= 5
        else math.ceil(math.sqrt(len(indices) * img.height / img.width))
    )
    labels = choice(
        options.get("labels", "margin" if kind == "sheet" else "none"), ["margin", "overlay", "none"], "labels"
    )
    bg = options.get("background", "#FFFFFF" if kind == "sheet" else "#10131B")
    require(isinstance(bg, str) and re.fullmatch(r"#[a-fA-F0-9]{6}", bg), "Use a six-digit background color.")
    width = integer(options.get("width", 0), "Tile width", 0, 8192) or img.width
    require(width <= img.width, "Choose the source width or smaller.")
    prefix = options.get("prefix", "")
    require(isinstance(prefix, str) and len(prefix) <= 50, "Use a short prefix.")
    return dict(
        axis=axis,
        indices=indices,
        labels=labels,
        columns=min(len(indices), cols),
        width=width,
        gap=integer(options.get("gap", 6), "Gutter", 0, 256),
        fps=finite(options.get("fps", 6), "Rate", 0.1, 50),
        repeat=bool_value(options.get("repeat", True), "Loop"),
        mono=bool_value(options.get("mono", False), "Grayscale"),
        units=bool_value(options.get("units", True), "Use calibrated labels"),
        prefix=prefix,
        background=bg,
        badge=kind == "player" and labels == "overlay" and "background" in options,
        fontSize=integer(options.get("fontSize", max(10, min(96, round(width * 0.05)))), "Font size", 6, 360),
        zOrigin=finite(options.get("zOrigin", 0), "Z origin", -1e9, 1e9),
        timeOrigin=finite(options.get("timeOrigin", 0), "Time origin", -1e9, 1e9),
    )


def coordinates(img, config):
    """Numeric source positions used to synchronize an image and a plotted axis."""
    axis = config["axis"]
    cal = img.calibration
    indices = config["indices"]
    if axis == "c":
        return [k + 1 if k is not None else None for k in indices], "channel"
    if axis == "z" and config["units"] and cal.scaled:
        return [config["zOrigin"] + k * cal.pixel_depth for k in indices], cal.unit
    if axis == "t" and config["units"] and cal.frame_interval > 0:
        unit = "s" if cal.time_unit in ("sec", "seconds") else cal.time_unit
        return [config["timeOrigin"] + k * cal.frame_interval for k in indices], unit
    return [k + 1 for k in indices], "frame" if axis == "t" else "slice"


def caption(img, config, k):
    axis = config["axis"]
    cal = img.calibration
    if axis == "c":
        if k is None:
            text = "Merge"
        else:
            text = str(img.display.channels[k].name or f"Channel {k + 1}")[:80]
    elif axis == "z" and config["units"] and cal.scaled:
        text = f"Z = {config['zOrigin'] + k * cal.pixel_depth:.6g} {cal.unit}"
    elif axis == "t" and config["units"] and cal.frame_interval > 0:
        unit = "s" if cal.time_unit in ("sec", "seconds") else cal.time_unit
        text = f"{config['timeOrigin'] + k * cal.frame_interval:.6g} {unit}"
    else:
        text = ("Z " if axis == "z" else "Frame ") + str(k + 1)
    return (config["prefix"] + text).replace("\n", " ").replace("\r", " ")


def brighten(rgb):
    return sum(s * w for s, w in zip(ImageColor.getrgb(rgb), (0.213, 0.715, 0.072))) > 144


def title_bar(image, text, config, size, margin):
    from lumen.core.overlay_render import _font

    if config["labels"] == "none":
        return image
    w, h = image.size
    overlay = config["labels"] == "overlay"
    bg = config["background"]
    canvas = Image.new("RGBA", (w, h + margin), bg)
    canvas.paste(image, (0, margin))
    draw = ImageDraw.Draw(canvas)
    pad = max(1, size // 3)
    font = _font(size)
    while size > 6 and draw.textlength(text, font=font) + 2 * pad > w:
        size -= 1
        font = _font(size)
    require(
        draw.textlength(text, font=font) + 2 * pad <= w and (not overlay or h >= size * 1.6),
        "Use a larger tile, shorter label or turn off labels.",
    )
    position = (pad, pad) if overlay else (w // 2, margin // 2)
    badge = config.get("badge", False)
    if badge:
        right = math.ceil(draw.textlength(text, font=font)) + 2 * pad
        bottom = draw.textbbox(position, text, font=font, anchor="lt")[3] + pad
        require(bottom <= h, "Use a shorter or smaller label.")
        draw.rectangle((0, 0, right - 1, bottom - 1), fill=bg)
    outlined = overlay and not badge
    draw.text(
        position,
        text,
        font=font,
        anchor="lt" if overlay else "mm",
        fill="#ffffff" if outlined or not brighten(bg) else "#182034",
        stroke_width=max(1, round(size / 14)) if outlined else 0,
        stroke_fill="#111521",
    )
    return canvas


def frames(img, session, recipe, config, notes, w, h, font_size, margin):
    from images import draw

    d = img.display
    before = d.t, d.z, d.c, d.mode, [ch.visible for ch in d.channels]
    try:
        for index in config["indices"]:
            if config["axis"] == "c":
                if index is None:
                    d.mode = "composite"
                    for i, ch in enumerate(d.channels):
                        ch.visible = i in config["indices"]
                else:
                    d.mode = "grayscale" if config["mono"] else "single"
                    d.c = index
                    for i, ch in enumerate(d.channels):
                        ch.visible = i == index
            else:
                setattr(d, config["axis"], index)
            if config["axis"] == "c" and "tone" in recipe:
                notes.append(
                    "Channel panels use individual channel settings instead of the combined RGB tone map."
                )
                image = draw(img, session, {k: v for k, v in recipe.items() if k != "tone"}, notes)
            else:
                image = draw(img, session, recipe, notes)
            if image.size != (w, h):
                image = image.resize((w, h), Image.Resampling.LANCZOS)
            label = caption(img, config, index)
            yield title_bar(image.convert("RGBA"), label, config, font_size, margin)
    finally:
        d.t, d.z, d.c, d.mode, visible = before
        for ch, show in zip(d.channels, visible):
            ch.visible = show


def file(data, mime, ext):
    require(len(data) <= MAX_BATCH_BYTES, "Export exceeds 64 MiB. Choose fewer or smaller frames.")
    return dict(type=mime, ext=ext, bytes=base64.b64encode(data).decode("ascii"))


def render(img, session, recipe, raw, kind, output, limit=None):
    from images import png

    config = controls(img, raw, kind)
    n = len(config["indices"])
    axis = config["axis"]
    names = [caption(img, config, k) for k in config["indices"]]
    info = dict(axis=axis, labels=names, indices=config["indices"], fps=config["fps"])
    output["sequence"] = info
    cols = config["columns"] if kind == "sheet" else 1
    rows = math.ceil(n / cols) if kind == "sheet" else 1
    w = config["width"]
    h = max(1, round(w * img.height / img.width))
    gap = config["gap"]
    size = config["fontSize"]
    margin = int(size * 1.65) if config["labels"] == "margin" else 0
    width = w * cols + gap * (cols - 1)
    height = (h + margin) * rows + gap * (rows - 1)
    if kind == "sheet":
        info["size"] = [width, height]
        info["columns"] = cols
        info["rows"] = rows
    if kind == "player" or (kind == "sheet" and limit):
        ratio = min(1, (limit or 900) / max(width, height))
        if kind == "player":
            ratio = min(ratio, math.sqrt(10_000_000 / (width * height * n)))
        w, h = max(1, round(w * ratio)), max(1, round(h * ratio))
        gap = round(gap * ratio)
        size = max(6, round(size * ratio))
        margin = int(size * 1.65) if margin else 0
        width = w * cols + gap * (cols - 1)
        height = (h + margin) * rows + gap * (rows - 1)
    check_size(width, height)
    rgb_channels = img.nc if axis != "c" else 1
    require(
        n * img.width * img.height * rgb_channels <= 220_000_000,
        "Reduce the number of source planes or select a smaller area.",
    )
    if kind != "sheet":
        require(
            w * (h + margin) * n <= (100_000_000 if kind == "frames" else 25_000_000),
            "Choose smaller or fewer frames.",
        )
    reason = "Sequences and panels use rendered colors and overlays. Use OME-TIFF for quantitative pixels."
    output["notes"].append(reason)
    pictures = frames(img, session, recipe, config, output["notes"], w, h, size, margin)
    if kind == "sheet":
        result = Image.new("RGBA", (width, height), config["background"])
        for i, pic in enumerate(pictures):
            result.paste(pic, ((i % cols) * (w + gap), (i // cols) * (h + margin + gap)))
        output["preview"] = png(result, None)
        return
    if kind == "player":
        info["size"] = [w, h + margin]
        info["values"], info["unit"] = coordinates(img, config)
        info["frames"] = [png(pic, None) for pic in pictures]
        return
    write_frames(pictures, config, kind, output)


def write_frames(pictures, config, kind, output):
    info = output["sequence"]
    names = info["labels"]
    axis = info["axis"]
    n = len(config["indices"])
    buf = io.BytesIO()
    if kind == "frames":
        with zipfile.ZipFile(buf, "w") as archive:
            rows = io.StringIO()
            header = csv.writer(rows)
            header.writerow(
                ["File", "Axis", "Frame (1-based)" if "angles" in info else "Plane (1-based)", "Label"]
            )
            for i, (pic, index, label) in enumerate(zip(pictures, config["indices"], names)):
                dest = f"frame-{i + 1:04d}.png"
                header.writerow(
                    [
                        dest,
                        axis,
                        index + 1 if index is not None else "Merge",
                        ("'" + label if label.lstrip()[:1] in "=+-@" else label),
                    ]
                )
                frame = io.BytesIO()
                pic.save(frame, format="PNG", compress_level=4)
                archive.writestr(zipfile.ZipInfo(dest), frame.getvalue())
                require(buf.tell() <= MAX_BATCH_BYTES, "Reduce the frame count or tile size.")
            archive.writestr(zipfile.ZipInfo("index.csv"), rows.getvalue().encode("utf-8-sig"))
        output["file"] = file(buf.getvalue(), "application/zip", "zip")
        return
    require(n > 1, "An animation needs at least two frames.")
    if kind == "gif":

        def flatten(pic):
            frame = Image.new("RGB", pic.size, config["background"])
            frame.paste(pic, mask=pic.getchannel("A"))
            return frame

        images = [flatten(pic) for pic in pictures]
        output["notes"].append("GIF reduces colors to a palette and uses 10 ms timing increments.")
    else:
        images = list(pictures)
    fmt, mime = {"apng": ("PNG", "image/apng"), "gif": ("GIF", "image/gif"), "webp": ("WEBP", "image/webp")}[
        kind
    ]
    settings = {"loop": 0} if config["repeat"] else {"loop": 1} if kind != "gif" else {}
    if kind == "webp":
        settings.update(lossless=True, method=2)
    interval = (
        (10 * max(2, round(100 / config["fps"]))) if kind == "gif" else max(20, round(1000 / config["fps"]))
    )
    info["durationMs"] = interval
    images[0].save(buf, format=fmt, append_images=images[1:], save_all=True, duration=interval, **settings)
    output["file"] = file(buf.getvalue(), mime, kind)
