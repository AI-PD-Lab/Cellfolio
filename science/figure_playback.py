"""Encode local figure renders at their individual frame durations."""

from __future__ import annotations

import base64
import binascii
from io import BytesIO

from PIL import Image, UnidentifiedImageError

from core import integer, require

FORMATS = {"gif": ("GIF", "image/gif"), "apng": ("PNG", "image/apng"), "webp": ("WEBP", "image/webp")}
MAX_PIXELS = 90_000_000
MAX_FRAMES = 300


def decode(raw, shape):
    require(isinstance(raw, str) and 24 <= len(raw) <= 32 * 1024**2, "Supply a rendered PNG frame.")
    try:
        data = base64.b64decode(raw, validate=True)
        require(data.startswith(b"\x89PNG\r\n\x1a\n"), "Use PNG frames.")
        with Image.open(BytesIO(data), formats=["PNG"]) as pic:
            require(pic.size == shape and not getattr(pic, "is_animated", False), "Check the frame dimensions.")
            rgba = pic.convert("RGBA")
            rgba.info.clear()
            return rgba
    except (UnidentifiedImageError, OSError, binascii.Error, Image.DecompressionBombError) as error:
        raise ValueError("Check the rendered PNG frames.") from error


def palette(frames):
    # A shared palette keeps a label the same color throughout the sequence.
    reference = Image.new("RGB", (192, len(frames) * 112), "white")
    for i, frame in enumerate(frames):
        preview = frame.resize((192, 112), Image.Resampling.BOX)
        reference.paste(preview, (0, i * 112), preview)
    colors = reference.quantize(colors=256, method=Image.Quantize.MEDIANCUT)
    for i, frame in enumerate(frames):
        back = Image.new("RGB", frame.size, "white")
        back.paste(frame, mask=frame.getchannel("A"))
        frames[i] = back.quantize(palette=colors, dither=Image.Dither.NONE)


def ticks(delays):
    elapsed = written = 0
    result = []
    for ms in delays:
        elapsed += ms
        count = max(1, (elapsed + 5) // 10 - written)
        result.append(count * 10)
        written += count
    return result


def encode(spec):
    require(
        isinstance(spec, dict) and set(spec) <= {"format", "repeat", "width", "height", "frames", "ms"},
        "Check the animation settings.",
    )
    kind = spec.get("format")
    require(isinstance(kind, str) and kind in FORMATS, "Choose GIF, APNG or WebP.")
    repeat = spec.get("repeat", True)
    require(isinstance(repeat, bool), "Choose whether to repeat the animation.")
    frames = spec.get("frames")
    delays = spec.get("ms")
    require(isinstance(frames, list) and 2 <= len(frames) <= MAX_FRAMES, "Use 2–300 frames.")
    require(isinstance(delays, list) and len(frames) == len(delays), "Supply one duration per frame.")
    delays = [integer(t, "frame duration in milliseconds", 1, 65000) for t in delays]
    w = integer(spec.get("width"), "frame width", 32, 4096)
    h = integer(spec.get("height"), "frame height", 1, 4096)
    require(
        w * h * len(frames) <= MAX_PIXELS, "Reduce frame rate or output size to stay within 90 million pixels."
    )
    require(
        all(isinstance(f, str) for f in frames) and sum(map(len, frames)) <= 88 * 1024**2, "Use smaller frames."
    )
    pictures = [decode(raw, (w, h)) for raw in frames]
    settings = {"loop": 0} if repeat else ({} if kind == "gif" else {"loop": 1})
    notes = []
    if kind == "gif":
        palette(pictures)
        delays = ticks(delays)
        settings.update(optimize=False, disposal=1)
        notes.append("GIF uses a shared palette of up to 256 colors and 10 ms timing increments.")
    elif kind == "webp":
        settings.update(lossless=True, method=2)
    fmt, mime = FORMATS[kind]
    buf = BytesIO()
    try:
        pictures[0].save(
            buf, format=fmt, save_all=True, append_images=pictures[1:], duration=delays, **settings
        )
    except (ValueError, OverflowError, OSError) as exc:
        raise ValueError("Could not encode the animation. Check step times and output size.") from exc
    payload = buf.getvalue()
    require(len(payload) <= 64 * 1024**2, "Reduce the animation size to stay within 64 MiB.")
    with Image.open(BytesIO(payload)) as saved:
        count = saved.n_frames
        require(count > 1, "The rendered steps are identical. Change visibility or movement before exporting.")
    return {
        "file": {"type": mime, "ext": kind, "bytes": base64.b64encode(payload).decode("ascii")},
        "frames": count,
        "width": w,
        "height": h,
        "durationMs": sum(delays),
        "repeat": repeat,
        "notes": notes,
    }
