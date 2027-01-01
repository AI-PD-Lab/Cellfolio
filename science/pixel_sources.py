"""Create calibrated pixel planes and import binary or delimited arrays in memory."""

from __future__ import annotations

import csv
import hashlib
import io
import re
import numpy as np
from core import integer, finite, require
from image_files import check_size, MAX_SAMPLES, MAX_BATCH_BYTES

DTYPES = {
    "uint8": "u1",
    "int8": "i1",
    "uint16": "u2",
    "int16": "i2",
    "uint32": "u4",
    "int32": "i4",
    "float32": "f4",
    "float64": "f8",
}
CANVAS = ["rgb", "uint8", "uint16", "float32"]


def describe(p, raw=False):
    from images import fields

    fields(
        p,
        {"type", "width", "height", "channels", "slices", "frames"}
        | (
            {"endian", "order", "offset", "gap", "interleaved", "rgb", "flip", "window"}
            if raw
            else {"value", "color", "transparent"}
        ),
    )
    t = integer(p.get("frames", 1), "Time points", 1, 4096)
    z = integer(p.get("slices", 1), "Slices", 1, 4096)
    kind = p.get("type", "uint16" if raw else "rgb")
    require(kind in (DTYPES if raw else CANVAS), "Choose a pixel type.")
    rgb = kind == "rgb" or raw and p.get("rgb", False)
    c = integer(p.get("channels", 3 if rgb else 1), "Channels", 1, 96)
    require(not rgb or (kind in ("rgb", "uint8") and c == 3), "RGB requires three unsigned 8-bit channels.")
    h = integer(p.get("height"), "Height", 1, 16384)
    w = integer(p.get("width"), "Width", 1, 16384)
    check_size(w, h, c, z, t)
    return (t, z, c, h, w), kind, bool(rgb)


def canvas(name, settings):
    from lumen.core.image import LumenImage

    shape, kind, rgb = describe(settings)
    t, z, c, h, w = shape
    require(type(settings.get("transparent", False)) == bool, "Choose transparency on or off.")
    if rgb:
        color = settings.get("color", "#FFFFFF")
        require(
            isinstance(color, str) and re.fullmatch(r"#[a-fA-F0-9]{6}", color),
            "Use a six-digit background color.",
        )
        planes = np.empty(shape, np.uint8)
        for i in range(3):
            planes[:, :, i] = int(color[1 + i * 2 : 3 + i * 2], 16)
    else:
        n = settings.get("value", 0)
        value = (
            finite(n, "Fill value", -1e30, 1e30)
            if kind == "float32"
            else integer(n, "Fill value", 0, np.iinfo(np.dtype(kind)).max)
        )
        planes = np.full(shape, value, dtype=kind)
    img = LumenImage(planes, name=name, axes="TZCYX", rgb=rgb)
    if settings.get("transparent"):
        require(t * z == 1, "Transparent backgrounds require one image.")
        img._cf_alpha = np.zeros((h, w), np.uint8)
    return img, {"canvas": True}


def window_info(window, shape, dtype):
    """Validate a self-contained subset independently of the range reader."""
    from images import fields
    from lumen.core.image import Calibration

    axes = "tzcyx"
    fields(
        window,
        {
            "format",
            "series",
            "shape",
            "ranges",
            "calibration",
            "names",
            "inverted",
            "magnitude",
            "level",
            "fullSize",
            "codecs",
            "sampleBits",
            "palette16",
        },
    )
    fmt = window.get("format")
    require(fmt in ("TIFF", "BigTIFF", "ImageJ TIFF", "OME-TIFF", "MRC"), "Choose a supported source format.")
    series = integer(window.get("series", 0), "Series", 0, 65535)
    original, selection = window.get("shape"), window.get("ranges")
    fields(original, set(axes))
    fields(selection, set(axes))
    sizes, ranges = {}, {}
    for axis, n in zip(axes, shape):
        size = sizes[axis] = integer(original.get(axis), "Original size", 1, 2147483647)
        span = selection.get(axis)
        require(isinstance(span, list) and len(span) == 3, "Use first, last and step for each axis.")
        first = integer(span[0], "First position", 0, size - 1)
        last = integer(span[1], "Last position", first, size - 1)
        step = integer(span[2], "Step", 1, size)
        require(1 + (last - first) // step == n, "The selected range does not match the stored pixels.")
        ranges[axis] = [first, last, step]
    report = dict(format=fmt, series=series, shape=sizes, ranges=ranges)
    if "sampleBits" in window:
        bits = integer(window["sampleBits"], "Sample precision", 1, 15)
        require(
            fmt != "MRC" and dtype.kind in "ui" and bits != 8 and (bits + 7) // 8 == dtype.itemsize,
            "Check the packed TIFF precision and sample type.",
        )
        report["sampleBits"] = bits
    if "palette16" in window:
        palette = window["palette16"]
        bits = report.get("sampleBits", 8)
        require(
            fmt != "MRC"
            and dtype.name == "uint8"
            and not window.get("inverted")
            and bits <= 8
            and isinstance(palette, str)
            and len(palette) == 12 * (1 << bits)
            and re.fullmatch(r"[a-fA-F0-9]+", palette),
            "Check the indexed TIFF color table.",
        )
        report["paletteSize"] = 1 << bits
    if "codecs" in window:
        allowed = (
            "Uncompressed",
            "PackBits",
            "Deflate",
            "LZW",
            "JPEG",
            "JPEG 2000",
            "WebP",
            "Zstandard",
            "LZMA",
        )
        codecs = window["codecs"]
        require(
            fmt != "MRC"
            and isinstance(codecs, list)
            and 0 < len(codecs) <= len(allowed)
            and all(k in allowed for k in codecs)
            and len(set(codecs)) == len(codecs),
            "Check the TIFF compression list.",
        )
        report["codecs"] = codecs
    if "level" in window or "fullSize" in window:
        require(fmt != "MRC", "Stored overview levels require a TIFF image.")
        report["level"] = integer(window.get("level"), "TIFF level", 1, 32)
        original = window.get("fullSize")
        fields(original, {"x", "y"})
        full = {k: integer(original.get(k), "Original size", sizes[k], 2147483647) for k in "xy"}
        require(any(full[k] > sizes[k] for k in "xy"), "The overview should be smaller than the original.")
        report["fullSize"] = full
    for k in ("inverted", "magnitude"):
        require(isinstance(window.get(k, False), bool), "Use true or false for " + k + ".")
        if window.get(k):
            report[k] = True
    cal = Calibration()
    settings = window.get("calibration", {})
    fields(settings, {"unit", "pixel_width", "pixel_height", "pixel_depth", "frame_interval", "time_unit"})
    for k, v in settings.items():
        if k.endswith("unit"):
            require(isinstance(v, str) and v.isprintable() and 0 < len(v) <= 20, "Provide a short unit name.")
            setattr(cal, k, v)
        else:
            setattr(cal, k, finite(v, k, 0 if k == "frame_interval" else 1e-15, 1e12))
    names = window.get("names")
    if names is not None:
        require(
            isinstance(names, list)
            and len(names) == shape[2]
            and all(
                isinstance(s, str) and 0 < len(s) <= 80 and not re.search(r"[\x00-\x1f\x7f]", s) for s in names
            ),
            "Check the selected channel names.",
        )
    return report, cal, names


def binary(name, raw, p, notes):
    from lumen.core.image import LumenImage

    shape, kind, rgb = describe(p, True)
    t, z, c, h, w = shape
    order = p.get("order", "CZT")
    require(
        isinstance(order, str) and len(order) == 3 and set(order) == set("TZC"),
        "Choose the fastest to slowest axis order.",
    )
    endian = p.get("endian", "little")
    require(endian in ("little", "big"), "Choose a byte order.")
    dtype = np.dtype(("<" if endian == "little" else ">") + DTYPES[kind])
    offset = integer(p.get("offset", 0), "Header bytes", 0, len(raw))
    gap = integer(p.get("gap", 0), "Gap between images", 0, MAX_BATCH_BYTES)
    for k in ("interleaved", "rgb", "flip"):
        require(type(p.get(k, False)) == bool, "Use true or false for " + k + ".")
    interleaved = p.get("interleaved", False)
    axes = order.replace("C", "")[::-1] + "YXC" if interleaved else order[::-1] + "YX"
    dim = dict(zip("TZCYX", shape))
    rows = tuple(dim[k] for k in axes)
    count = t * z * (1 if interleaved else c)
    stride = w * h * dtype.itemsize * (c if interleaved else 1)
    size = offset + count * stride + (count - 1) * gap
    require(size <= len(raw), f"Expected {size:,} bytes for these dimensions. The file contains {len(raw):,}.")
    if len(raw) > size:
        notes.append(f"Ignored {len(raw) - size:,} trailing bytes. Verify dimensions and offsets.")
    # Strides skip padding between planes without concatenating byte strings.
    data = np.ndarray(
        (count, stride // dtype.itemsize),
        dtype=dtype,
        buffer=raw,
        offset=offset,
        strides=(stride + gap, dtype.itemsize),
    ).reshape(rows)
    data = np.transpose(data, [axes.index(k) for k in "TZCYX"])
    if p.get("flip"):
        data = data[..., ::-1, :]
    if kind not in ("uint8", "uint16", "float32"):
        notes.append(
            f"{kind} samples were converted to float32 for processing. The original bytes remain in the source."
        )
        require(
            np.isfinite(data).any() and not np.any(np.abs(data.astype("f8")) > np.finfo("f").max),
            "Samples exceed the float32 range. Check byte order.",
        )
        data = data.astype("f")
    if data.dtype.kind == "f":
        require(np.isfinite(data).any(), "Check the pixel type and byte order.")
    data = np.array(data, dtype=data.dtype.newbyteorder("="), copy=True, order="C")
    info = {"raw": True, "used": size, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}
    cal = names = None
    if "window" in p:
        require(
            not (gap or offset or interleaved or p.get("flip")) and order == "CZT" and size == len(raw),
            "The range must contain the selected pixels in channel, Z, then time order.",
        )
        selection, cal, names = window_info(p["window"], shape, dtype)
        info["window"] = selection
        notes.append(
            "The embedded range contains selected samples only. It does not include the full source file."
        )
        if "sampleBits" in selection:
            bits = selection["sampleBits"]
            limit = 1 << (bits - (dtype.kind == "i"))
            require(
                data.min() >= (-limit if dtype.kind == "i" else 0) and data.max() < limit,
                "Some samples exceed the stored TIFF precision.",
            )
            notes.append(f"Packed {bits}-bit samples were unpacked without rescaling.")
        if selection.get("magnitude"):
            notes.append("Only magnitudes were retained from the complex map.")
        if any(s[2] > 1 for s in selection["ranges"].values()):
            notes.append(
                "The range samples at regular intervals without averaging. Check sampling and calibration before measuring."
            )
    img = LumenImage(data, name=name, axes="TZCYX", rgb=rgb, calibration=cal, channel_names=names)
    if "window" in info:
        bits = info["window"].get("sampleBits", 8)
        if bits < 8:
            low = 0 if dtype.kind == "u" else -(1 << (bits - 1))
            for channel in img.display.channels:
                channel.min = low
                channel.max = low + (1 << bits) - 1
        if "paletteSize" in info["window"]:
            import display_luts

            require(not rgb, "Use a color table on indexed values.")
            colors = np.frombuffer(bytes.fromhex(p["window"]["palette16"]), dtype=">u2").reshape(-1, 3)
            display = np.rint(colors / 257).astype("uint8")
            for channel in img.display.channels:
                channel.lut = display_luts.register(
                    dict(name="TIFF palette", colors=display_luts.hex_colors(display), mode="steps")
                )
            notes.append("The display uses the TIFF palette. Measurements use pixel indices.")
    if info.get("window", {}).get("inverted"):
        for channel in img.display.channels:
            channel.inverted = True
    return img, info


def matrix(name, raw, notes):
    from lumen.core.image import LumenImage

    require(len(raw) <= 32 * 1024**2, "Use a text matrix up to 32 MiB.")
    # Text pixels are data, never expressions. Header rows are rejected rather than
    # silently cutting a row from the image.
    text = raw.decode("utf-8-sig")
    reader = iter(io.StringIO(text))
    rows = []
    for i, line in enumerate(reader):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        require(len(line) <= 1_200_000, "Split the matrix into shorter rows.")
        cells = next(csv.reader([line])) if "," in line else line.split()
        require(
            0 < len(cells) <= 16384 and (not rows or len(cells) == len(rows[0])),
            f"Line {i + 1} must contain one number per pixel with the same width as the first row.",
        )
        require(
            (len(rows) + 1) * len(cells) <= 8_000_000 and len(rows) < 16384,
            "Use a matrix of up to 8 million pixels.",
        )
        v = np.asarray([finite(c, "Pixel on line " + str(i + 1), -1e35, 1e35) for c in cells], dtype="f")
        rows.append(v)
    require(rows, "Include at least one numeric row.")
    return LumenImage(np.stack(rows), name=name, axes="YX"), {
        "matrix": True,
        "bytes": len(raw),
        "sha256": hashlib.sha256(raw).hexdigest(),
    }


ALPHA_OPS = {
    "image.duplicate",
    "image.crop",
    "image.flip_h",
    "image.flip_v",
    "image.rotate",
    "image.rotate90",
    "image.translate",
    "image.canvas_size",
    "image.bin",
    "image.scale",
}


def alpha_change(key, img, active, params, region, old_shape, notes):
    if key in ALPHA_OPS and img.nc == active.nc and img.dtype == active.dtype:
        for attr in ("_cf_scene_color", "_cf_color_data"):
            if hasattr(img, attr):
                setattr(active, attr, getattr(img, attr))
    linear = getattr(img, "_cf_linear_alpha", None)
    alpha = linear if linear is not None else getattr(img, "_cf_alpha", None)
    if alpha is None:
        return
    if key in ALPHA_OPS:
        # Apply the same geometry to coverage in a separate, single-plane session.
        # This respects ImageJ pixel centers and handles new-window operations.
        from lumen.core.image import LumenImage
        from lumen.core.session import Session

        session = Session()
        session.add_image(LumenImage(alpha.copy(), name="Coverage", axes="YX"))
        options = dict(params)
        if key == "image.canvas_size":
            options["zero_fill"] = True
        if key == "image.scale":
            options["z_scale"] = 1.0
        if key == "image.bin":
            options["z"] = 1
        session.run_op(key, options, scope="stack", roi=region, record=False)
        plane = session.active.current_plane()
        require(plane.shape == (active.height, active.width), "The transform could not retain transparency.")
        if linear is not None:
            active._cf_linear_alpha = plane.copy()
            active._cf_alpha = np.rint(np.clip(np.nan_to_num(plane), 0, 1) * 255).astype("u1")
        else:
            active._cf_alpha = np.clip(plane, 0, 255).astype("u1")
    elif img.data.shape[-2:] != old_shape[-2:] or key.startswith(
        ("image.warp", "image.shear", "image.perspective", "image.transform", "registration.")
    ):
        img._cf_alpha = None
        img._cf_linear_alpha = None
        notes.append(
            "This operation removed the transparency channel. Use a selection or layer mask for a new cutout."
        )


def export_pixels(img, mode):
    """Output numeric arrays without LUTs, display masks, annotations or scaling."""
    import base64
    import json
    import zipfile

    if mode == "matrix":
        x = img.current_plane()
        require(x.size <= 3_000_000, "Crop to three million pixels for a text matrix.")
        require(np.isfinite(x).all(), "Use the raw stack or TIFF to export non-finite pixel values.")
        b = io.BytesIO()
        np.savetxt(b, x, delimiter="\t", fmt="%.9g" if x.dtype.kind == "f" else "%d")
        ext, mime = "tsv", "text/tab-separated-values"
    else:
        require(img.data.nbytes <= MAX_BATCH_BYTES, "Use a smaller stack for raw export.")
        dtype = img.data.dtype
        raw = dict(
            type=dtype.name,
            width=img.width,
            height=img.height,
            frames=img.nt,
            slices=img.nz,
            channels=img.nc,
            rgb=bool(img.rgb and img.nc == 3 and dtype == np.uint8),
            endian="little",
            order="CZT",
            interleaved=False,
            gap=0,
            offset=0,
        )
        data = img.data.astype(dtype.newbyteorder("<"), copy=False).tobytes()
        meta = dict(
            name="Image.raw",
            raw=raw,
            calibration=img.calibration.to_dict(),
            sha256=hashlib.sha256(data).hexdigest(),
        )
        b = io.BytesIO()
        with zipfile.ZipFile(b, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=2) as z:
            z.writestr("Image.raw", data)
            z.writestr(
                "Settings.json", json.dumps(meta, ensure_ascii=False, indent=2, allow_nan=False).encode()
            )
        ext, mime = "zip", "application/zip"
    require(b.getbuffer().nbytes <= MAX_BATCH_BYTES, "Choose a smaller file up to 64 MiB.")
    return {
        "type": mime,
        "ext": ext,
        "basename": "plane" if mode == "matrix" else "pixels",
        "bytes": base64.b64encode(b.getvalue()).decode(),
    }
