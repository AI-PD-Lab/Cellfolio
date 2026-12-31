"""Image IO restricted to uploaded bytes. Never accept a path, URL, remote source or pickle."""

from __future__ import annotations

import base64
import display_luts
import camera_raw
import dynamic_range
import map_files
import hashlib
import io
import math
from pathlib import Path
import tempfile

import numpy as np
from PIL import Image, ImageOps

from core import finite, integer, require

MAX_BATCH_BYTES = 64 * 1024**2
MAX_PLANE = 32_000_000
MAX_SAMPLES = 80_000_000
MAX_EDGE = 16384
MAX_IMAGES = 128
FORMATS = [
    "psd",
    "ora",
    "png",
    "jpg",
    "jpeg",
    "webp",
    "bmp",
    "gif",
    "tif",
    "tiff",
    "lsm",
    "stk",
    "nd2",
    "czi",
    "lif",
    "dcm",
    "dicom",
    *map_files.FORMATS,
    "nii",
    "fits",
    "fit",
    *camera_raw.FORMATS,
    *dynamic_range.FORMATS,
]
EXAMPLES = {
    "spots": "Fluorescent spots · 16-bit",
    "stack": "Two-channel Z stack",
    "timelapse": "Moving spots · time series",
    "motion": "Motion along a path · 2 channels",
    "volume": "Fluorescent beads · 3D phantom",
    "rgb": "RGB color chart",
    "cutouts": "Cell cutouts · transparent edges",
    "camera": "Camera RAW · Bayer chart",
    "hdr": "HDR · 12 stops of light",
    "spectra": "Spectral mixture · five bands",
}


def check_size(width, height, channels=1, z=1, t=1):
    w, h, c, n, f = map(int, (width, height, channels, z, t))
    require(
        0 < w <= MAX_EDGE and 0 < h <= MAX_EDGE and w * h <= MAX_PLANE,
        "Choose a plane up to 32 megapixels and 16,384 px per side.",
    )
    require(
        0 < c <= 96 and 0 < n and 0 < f and n * f <= 4096 and w * h * c * n * f <= MAX_SAMPLES,
        "Choose a smaller stack with up to 80 million samples and 4,096 planes.",
    )


def example(key):
    from lumen.core.image import LumenImage, Calibration

    require(key in EXAMPLES, "Select an image example.")
    if key == "cutouts":
        from image_examples import cutouts

        return cutouts()
    if key == "motion":
        from scanlines import moving_peaks

        return moving_peaks()
    if key == "spectra":
        from unmix import synthetic

        return synthetic()
    if key == "hdr":
        return dynamic_range.target()
    rng = np.random.default_rng(954)
    y, x = np.mgrid[:300, :400].astype("f")
    calibration = Calibration(pixel_width=0.35, pixel_height=0.35, pixel_depth=1.5, unit="µm")
    if key == "volume":
        # Synthetic 3D calibration target. Varying depths, paired shell / core
        # channels, counters and voids make orientation and clipping visible.
        zz, yy, xx = np.ogrid[:56, :128, :144]
        a = np.zeros((1, 56, 2, 128, 144), dtype="f")
        for i, (cx, cy, cz, radius) in enumerate(
            [
                (51, 49, 26, 34),
                (100, 54, 30, 27),
                (87, 87, 18, 24),
                (36, 92, 36, 19),
                (45, 39, 43, 11),
                (84, 21, 32, 12),
                (107, 85, 40, 13),
                (118, 84, 20, 10),
                (108, 42, 12, 10),
            ]
        ):
            r2 = (xx - cx) ** 2 + (yy - cy) ** 2 + ((zz - cz) * 2.1) ** 2
            shell = np.exp(-(((np.sqrt(r2) - radius) / 2.3) ** 2))
            a[0, :, 1] += shell * (29000 + 3000 * (i % 4))
            center = (
                (xx - cx + radius * 0.12) ** 2 + (yy - cy - radius * 0.08) ** 2 + ((zz - cz) * 2.1) ** 2
            ) / radius**2
            a[0, :, 0] += 39000 * np.exp(-((center / 0.23) ** 2))
        a += rng.normal(350, 120, a.shape).astype("f")
        cal = Calibration(pixel_width=0.21, pixel_height=0.21, pixel_depth=0.441, unit="µm")
        img = LumenImage(
            np.clip(a, 0, 65535).astype("u2"),
            name=EXAMPLES[key],
            calibration=cal,
            channel_names=["Core", "Shell"],
        )
        for ch, lut in zip(img.display.channels, ["Cyan", "Magenta"]):
            ch.lut = lut
            ch.min = 500
            ch.max = 44000
        img.display.z = 26
        return img
    if key == "rgb":
        from skimage.color import hsv2rgb

        rgb = hsv2rgb(np.stack((x / 400, 0.2 + 0.8 * y / 300, 0.64 + 0.36 * np.cos(x / 27) ** 2), axis=-1))
        return LumenImage((255 * rgb).astype("u1"), name=EXAMPLES[key], axes="YXS", rgb=True)
    t, z, c = {"stack": (1, 9, 2), "spots": (1, 1, 1), "timelapse": (16, 1, 1)}[key]
    data = np.zeros((t, z, c, 300, 400), dtype="u2")
    spots = [
        (
            j * 64 + rng.uniform(-17, 17) + 42,
            i * 56 + rng.uniform(-15, 15) + 34,
            rng.uniform(6, 11),
            rng.uniform(20000, 48000),
            rng.integers(z),
            rng.normal(size=2),
        )
        for j in range(6)
        for i in range(5)
    ]
    for frame in range(t):
        for plane in range(z):
            for channel in range(c):
                v = 1000 + rng.normal(0, 320, x.shape)
                for cx, cy, r, amp, cz, speed in spots:
                    xx = cx + speed[0] * frame
                    yy = cy + speed[1] * frame
                    dist = ((x - xx) ** 2 + (y - yy) ** 2) / r**2
                    weight = np.exp(-(((cz - plane) / 2.3) ** 2))
                    v += (
                        weight
                        * amp
                        * (np.exp(-dist / 1.3) if channel == 0 else 0.7 * np.exp(-(((dist - 2.8) / 1.4) ** 2)))
                    )
                data[frame, plane, channel] = np.clip(v, 0, 65535)
    if t > 1:
        calibration.frame_interval = 2
    img = LumenImage(data, name=EXAMPLES[key], calibration=calibration, channel_names=["Core", "Edge"][:c])
    for ch, lut in zip(img.display.channels, ["Cyan", "Magenta"] if c > 1 else ["Grays"]):
        ch.lut = lut
        ch.min = 500
        ch.max = 46000
    return img


def open_tiff(raw, name, index, level, notes):
    import tifffile
    from defusedxml.ElementTree import fromstring
    from lumen.core.image import LumenImage, Calibration

    cal = Calibration()
    names = None
    ij = None
    with tifffile.TiffFile(io.BytesIO(raw), _multifile=False) as file:
        # Never follow references to external data from microscopy metadata.
        root = fromstring(file.ome_metadata) if file.ome_metadata else None
        if root is not None:
            require(
                not root.findall(".//{*}TiffData/{*}UUID[@FileName]")
                or len({a.get("FileName") for a in root.findall(".//{*}TiffData/{*}UUID[@FileName]")}) <= 1,
                "Select a self-contained OME-TIFF.",
            )
        require(index < len(file.series), "Check the TIFF series number.")
        parent = file.series[index]
        require(level < len(parent.levels), "Check the pyramid resolution.")
        src = parent.levels[level]
        shape = tuple(map(int, src.shape))
        axes = src.axes.upper()
        dims = dict(zip(axes, shape))
        require(
            "X" in dims and "Y" in dims and math.prod(shape) <= MAX_SAMPLES,
            "Choose a smaller series with X and Y axes.",
        )
        require(src.dtype.kind in "buif" and src.dtype.itemsize <= 8, "Choose a numeric TIFF image.")
        check_size(dims["X"], dims["Y"], dims.get("C", dims.get("S", 1)), dims.get("Z", 1), dims.get("T", 1))
        if root is not None and len(root.findall("{*}Image")) > index:
            px = root.findall("{*}Image")[index].find("{*}Pixels")
            if px is not None:
                names = [c.get("Name") or "C" + str(i + 1) for i, c in enumerate(px.findall("{*}Channel"))]
                units = [px.get(f"PhysicalSize{k}Unit", "µm") for k in "XYZ"]
                factors = {"m": 1e6, "cm": 1e4, "mm": 1000, "µm": 1, "um": 1, "nm": 0.001, "pm": 1e-6}
                if px.get("PhysicalSizeX"):
                    cal.unit = units[0][:20]
                    for i, (axis, field) in enumerate(
                        zip("XYZ", ["pixel_width", "pixel_height", "pixel_depth"])
                    ):
                        if px.get("PhysicalSize" + axis):
                            value = finite(px.get("PhysicalSize" + axis), field, 1e-15, 1e12)
                            if units[i] != cal.unit:
                                require(
                                    units[i] in factors and cal.unit in factors,
                                    "Convert the OME pixel sizes to the same units.",
                                )
                                value *= factors[units[i]] / factors[cal.unit]
                            setattr(cal, field, value)
                if px.get("TimeIncrement"):
                    cal.frame_interval = finite(px.get("TimeIncrement"), "Time increment", 0, 1e12)
                    cal.time_unit = px.get("TimeIncrementUnit", "s")[:20]
        elif file.is_imagej:
            ij = file.imagej_metadata or {}
            cal.pixel_depth = finite(ij.get("spacing", 1) or 1, "Plane spacing", 1e-15, 1e12)
            cal.frame_interval = finite(ij.get("finterval", 0) or 0, "Time interval", 0, 1e12)
            cal.time_unit = str(ij.get("tunit", "sec"))[:20]
            cal.unit = str(ij.get("unit", "pixel"))[:20]
            if cal.unit in ("um", "micron", "microns", "μm"):
                cal.unit = "µm"
            for tag, field in [("XResolution", "pixel_width"), ("YResolution", "pixel_height")]:
                if tag in file.pages[0].tags:
                    a, b = file.pages[0].tags[tag].value
                    if a > 0 and b > 0:
                        setattr(cal, field, b / a)
        if level:
            base = dict(zip(parent.axes, parent.shape))
            cal.pixel_width *= base["X"] / dims["X"]
            cal.pixel_height *= base["Y"] / dims["Y"]
        require(len(src.pages) <= MAX_SAMPLES and len(src.pages) > 0, "TIFF contains no planes.")
        page = src.pages[0]
        require(
            page is not None
            and math.prod(page.shape) <= MAX_SAMPLES
            and math.prod(page.shape) * len(src.pages) <= MAX_SAMPLES * 2,
            "TIFF page dimensions exceed limits.",
        )
        if getattr(page, "tilewidth", 0) and page.tilewidth * page.tilelength > MAX_PLANE:
            raise ValueError("TIFF tile dimensions exceed limits.")
        data = src.asarray(maxworkers=1)
        alpha = None
        if dims.get("S") == 4:
            if (
                data.dtype == np.uint8
                and data.size == dims["X"] * dims["Y"] * 4
                and axes.replace("S", "").endswith("YX")
            ):
                samples = np.moveaxis(data, axes.index("S"), -1)
                alpha = samples[..., 3].reshape(dims["Y"], dims["X"]).copy()
                if page.extrasamples and int(page.extrasamples[0]) == 1:
                    # Associated alpha stores premultiplied samples.
                    converted = samples.copy()
                    converted[..., :3] = np.rint(
                        samples[..., :3].astype("f") * 255 / np.maximum(samples[..., 3:], 1)
                    ).clip(0, 255)
                    data = np.moveaxis(converted, -1, axes.index("S"))
                    notes.append("Converted premultiplied TIFF colors to straight RGB for editing.")
            else:
                notes.append("Alpha was omitted from this stack. The original TIFF retains all samples.")
        if dims.get("S", 1) > 1 and dims.get("C", 1) > 1:
            raise ValueError("Split multichannel RGB samples into separate series first.")
        if "S" in axes and "C" in axes and dims["C"] == 1:
            data = np.squeeze(data, axis=axes.index("C"))
            axes = axes.replace("C", "")
        rgb = dims.get("S", 1) in (3, 4) and data.dtype == np.uint8
        if (
            data.dtype.kind in "if"
            and data.dtype.itemsize > 2
            or data.dtype.kind == "u"
            and data.dtype.itemsize > 2
        ):
            if data.dtype != np.float32:
                notes.append("Processing uses 32-bit floating point samples.")
        img = LumenImage(data, name, axes=axes, rgb=rgb, calibration=cal, channel_names=None if rgb else names)
        if alpha is not None:
            img._cf_alpha = alpha
        if (
            dims.get("S") == 3
            and img.nc == 3
            and img.dtype in (np.uint16, np.float32)
            and int(page.photometric) == 2
        ):
            camera_raw.set_display(img, img.dtype == np.float32)
        if ij is not None:
            restore_imagej(img, ij, notes)
        return img, {
            "series": len(file.series),
            "levels": len(parent.levels),
            "axes": axes,
            "originalType": str(src.dtype),
        }


def open_standard(raw, name, notes):
    from lumen.core.image import LumenImage

    with Image.open(io.BytesIO(raw), formats=("PNG", "JPEG", "BMP", "WEBP", "GIF")) as src:
        check_size(*src.size)
        length = getattr(src, "n_frames", 1)
        rgb = src.mode not in ("L", "I", "F", "I;16", "I;16B", "1") or length > 1
        check_size(*src.size, 3 if rgb else 1, 1, length)
        frames = []
        alpha = None
        for i in range(length):
            src.seek(i)
            frame = ImageOps.exif_transpose(src)
            if frame.mode == "1":
                frame = frame.convert("L")
            if rgb:
                if frame.mode.endswith("A") or "transparency" in frame.info:
                    rgba = frame.convert("RGBA")
                    a = np.asarray(rgba.getchannel("A"))
                    if length == 1 and np.any(a < 255):
                        alpha = a.copy()
                        notes.append(
                            "Transparency is retained for display and supported transforms. Measurements use the underlying channels."
                        )
                    elif np.any(a < 255):
                        notes.append("Stack transparency is omitted.")
                frame = frame.convert("RGB")
            frames.append(np.array(frame))
        img = LumenImage(np.stack(frames), name, axes="TYXS" if rgb else "TYX", rgb=rgb)
        if alpha is not None:
            img._cf_alpha = alpha
        if length > 1:
            img.calibration.frame_interval = float(src.info.get("duration", 0)) / 1000
        info = {"frames": length}
        # Extract just the three numeric exposure values. Never expose the
        # complete EXIF directory, location or device identifiers.
        try:
            root = src.getexif()
            fields = root.get_ifd(34665) if 34665 in root else root
            metadata = {
                k: float(fields[tag])
                for k, tag in (("shutter_speed", 33434), ("aperture", 33437), ("iso_speed", 34855))
            }
            if all(math.isfinite(x) and x > 0 for x in metadata.values()):
                info["exposure"] = metadata
        except (
            ValueError,
            TypeError,
            KeyError,
            OSError,
            IndexError,
            ZeroDivisionError,
            OverflowError,
            SyntaxError,
        ):
            pass
        return img, info


def open_special(raw, name, ext, index, level, notes):
    from lumen.core.io import list_series, read_image

    # Only single-file readers. A private directory, a generated name and a fixed
    # suffix prevent caller-controlled file access. Do not retain metadata.
    with tempfile.TemporaryDirectory(prefix="pixels-") as td:
        path = Path(td) / ("image." + ext)
        path.write_bytes(raw)
        summary = {}
        if ext in ("czi", "nd2", "lif"):
            info = list_series(str(path))
            require(index < len(info), "Check the series number.")
            view = info[index]
            check_size(view.size_x, view.size_y, view.size_c, view.size_z, view.size_t)
            summary["series"] = len(info)
        elif ext in ("dcm", "dicom"):
            import pydicom

            d = pydicom.dcmread(io.BytesIO(raw), stop_before_pixels=True)
            check_size(d.Columns, d.Rows, getattr(d, "SamplesPerPixel", 1), 1, getattr(d, "NumberOfFrames", 1))
            notes.append(
                "The uploaded file may contain private DICOM metadata. Remove identifiers before sharing the editable project."
            )
        elif ext == "nii":
            import nibabel as nib

            obj = nib.load(str(path))
            check_size(obj.shape[0], obj.shape[1], 1, math.prod(obj.shape[2:]))
        img = read_image(
            str(path),
            name=name,
            series=index if ext in ("czi", "nd2", "lif") else None,
            level=level,
            virtual=False,
        )
        img.path = None
        img.metadata = {}
        img.data = img.data.copy()
        return img, summary


def decode(item, notes):
    require(isinstance(item, dict), "Select an image from the workspace.")
    if "bracket" in item:
        require(item.get("sample") == "hdr", "Choose the HDR example to set a synthetic exposure.")
    if "sample" in item:
        if item["sample"] == "camera":
            img, info = camera_raw.develop(camera_raw.dng(), "Bayer chart.dng", item.get("develop", {}), notes)
            return img, {**info, "sample": "camera", "synthetic": True}
        require("develop" not in item, "Choose a camera RAW file to develop.")
        if item["sample"] == "hdr" and "bracket" in item:
            from core import finite

            ev = finite(item["bracket"], "EV", -12, 12)
            return dynamic_range.target(ev), {"sample": "hdr", "synthetic": True, "ev": ev}
        img = example(item["sample"])
        return img, {"sample": item["sample"], "synthetic": True}
    name = str(item.get("name", "image.png")).replace("\\", "/").rsplit("/", 1)[-1][:180]
    if "develop" in item:
        require(
            name.rsplit(".", 1)[-1].lower() in camera_raw.FORMATS
            and not any(k in item for k in ("canvas", "part", "matrix", "raw")),
            "Choose a camera file for RAW development.",
        )
    if "canvas" in item:
        from pixel_sources import canvas

        return canvas(name if "name" in item else "Untitled", item["canvas"])
    encoded = item.get("bytes")
    require(
        isinstance(encoded, str) and 0 < len(encoded) <= MAX_BATCH_BYTES * 4 // 3 + 200,
        "Supply base64 image bytes, up to 64 MiB total.",
    )
    if encoded.startswith("data:"):
        header, _, encoded = encoded.partition(",")
        require(
            header.lower().endswith(";base64") and header.lower().startswith("data:image/"),
            "Choose a base64 encoded image.",
        )
    raw = base64.b64decode(encoded, validate=True)
    require(0 < len(raw) <= MAX_BATCH_BYTES, "Use an image up to 64 MiB.")
    if "raw" in item:
        from pixel_sources import binary

        return binary(name, raw, item["raw"], notes)
    if item.get("matrix"):
        from pixel_sources import matrix

        return matrix(name, raw, notes)
    ext = name.rsplit(".", 1)[-1].lower()
    require(ext in FORMATS, "Select a supported format such as PNG, JPEG or TIFF.")
    index = integer(item.get("series", 0), "series", 0, 5000)
    level = integer(item.get("level", 0), "resolution", 0, 100)
    require("part" not in item or ext in ("ora", "psd"), "Choose a PSD or ORA source for layer selection.")
    if ext in camera_raw.FORMATS:
        require(index == 0 and level == 0, "Use camera resolution settings instead of a series or level.")
        img, info = camera_raw.develop(raw, name, item.get("develop", {}), notes)
        notes.append(
            "The embedded original can contain camera and location metadata. Share a rendered export to omit the original."
        )
    elif ext in map_files.FORMATS:
        require(index == 0 and level == 0, "Select a map using its section or frame number.")
        img, info = map_files.decode(raw, name, notes)
    elif ext in dynamic_range.FORMATS:
        img, info = dynamic_range.decode(raw, name, ext, index, level, notes)
    elif ext in ("ora", "psd"):
        import layer_files

        img, info = layer_files.decode(raw, name, ext, notes, item.get("part"))
    elif ext in ("tif", "tiff", "lsm", "stk"):
        img, info = open_tiff(raw, name, index, level, notes)
    elif ext in ("png", "jpg", "jpeg", "bmp", "webp", "gif"):
        img, info = open_standard(raw, name, notes)
    else:
        img, info = open_special(raw, name, ext, index, level, notes)
    check_size(img.width, img.height, img.nc, img.nz, img.nt)
    info.update(bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest())
    return img, info


def encode_tiff(img):
    import tifffile

    cal = img.calibration
    meta = {"axes": "TZCYX", "Channel": {"Name": [str(ch.name)[:120] for ch in img.display.channels]}}
    rgb = img.nc == 3 and (img.rgb and img.data.dtype == np.uint8 or getattr(img, "_cf_color_data", False))
    if rgb:
        meta = {"axes": "TZYXS"}
    if cal.scaled:
        for axis, value in zip("XYZ", [cal.pixel_width, cal.pixel_height, cal.pixel_depth]):
            meta["PhysicalSize" + axis] = value
            meta["PhysicalSize" + axis + "Unit"] = cal.unit
    if cal.frame_interval:
        meta.update(
            TimeIncrement=cal.frame_interval, TimeIncrementUnit="s" if cal.time_unit == "sec" else cal.time_unit
        )
    file = io.BytesIO()
    require(
        img.data.nbytes <= MAX_BATCH_BYTES * 3, "The image is too large to export here. Make a substack first."
    )
    tifffile.imwrite(
        file,
        np.moveaxis(img.data, 2, -1) if rgb else img.data,
        metadata=meta,
        ome=True,
        compression="zlib",
        photometric="rgb" if rgb else "minisblack",
        maxworkers=1,
    )
    require(file.getbuffer().nbytes <= MAX_BATCH_BYTES, "Export exceeds 64 MiB. Select a smaller stack.")
    return base64.b64encode(file.getvalue()).decode("ascii")


def _imagej_lut(ch):
    from lumen.core.luts import apply_lut

    return np.ascontiguousarray(apply_lut(np.arange(256), ch.lut, 0, 255, ch.inverted, ch.gamma).T)


def _ij_unit(unit, fallback):
    # Avoid injecting extra key/value lines into the plain text ImageDescription.
    unit = {"µm": "micron", "μm": "micron", "µs": "us", "μs": "us"}.get(unit, unit) or fallback
    require(
        unit.isascii() and unit.isprintable() and "=" not in unit and "\\" not in unit,
        "Choose a simple unit like µm, mm or s before saving an ImageJ TIFF.",
    )
    return unit


def encode_imagej(img, annotations):
    import json
    import tifffile

    require(
        img.data.nbytes < MAX_BATCH_BYTES, "ImageJ TIFF is uncompressed. Use a smaller stack or save OME-TIFF."
    )
    require(
        img.data.dtype in (np.uint8, np.uint16, np.float32),
        "Convert to 8, 16 or 32-bit float before sending to Fiji.",
    )
    cal = img.calibration
    rgb = img.rgb and img.nc == 3 and img.data.dtype == np.uint8
    metadata = dict(
        axes="TZYXS" if rgb else "TZCYX",
        unit=_ij_unit(cal.unit, "pixel"),
        spacing=cal.pixel_depth,
        finterval=cal.frame_interval,
        tunit=_ij_unit(cal.time_unit, "sec"),
        **annotations,
    )
    if not rgb:
        channels = img.display.channels
        metadata.update(
            mode={"single": "color"}.get(img.display.mode, img.display.mode),
            Labels=[str(ch.name)[:120] for ch in channels] * img.nz * img.nt,
            Ranges=[float(v) for ch in channels for v in (ch.min, ch.max)],
            LUTs=[_imagej_lut(ch) for ch in channels],
            min=float(channels[img.display.c].min),
            max=float(channels[img.display.c].max),
            Properties={
                "Cellfolio.display": json.dumps(
                    [display_luts.pack(ch) for ch in channels],
                    ensure_ascii=True,
                    separators=(",", ":"),
                )
            },
        )
    f = io.BytesIO()
    tifffile.imwrite(
        f,
        np.moveaxis(img.data, 2, -1) if rgb else img.data,
        imagej=True,
        metadata=metadata,
        software="Cellfolio",
        resolution=(1 / cal.pixel_width, 1 / cal.pixel_height),
        photometric="rgb" if rgb else "minisblack",
        maxworkers=1,
    )
    require(f.getbuffer().nbytes <= MAX_BATCH_BYTES, "Export exceeds 64 MiB. Select a smaller stack.")
    return base64.b64encode(f.getvalue()).decode("ascii")


def restore_imagej(img, ij, notes):
    import json
    from lumen.core.luts import get_lut, BUILTIN_NAMES
    from regions import tiff_regions

    img._cf_regions = tiff_regions(ij, img, notes)
    if img.rgb:
        return
    mode = {"color": "single", "composite": "composite", "grayscale": "grayscale"}.get(ij.get("mode"))
    if mode and (img.nc > 1 or mode != "grayscale"):
        img.display.mode = mode
    labels = ij.get("Labels", [])
    if isinstance(labels, str):
        labels = [labels]
    limits = ij.get("Ranges") or [ij.get("min"), ij.get("max")]
    tables = ij.get("LUTs", [])
    if isinstance(tables, np.ndarray):
        tables = [tables]
    props = ij.get("Properties", {})
    try:
        extra = props.get("Cellfolio.display", "[]") if isinstance(props, dict) else "[]"
        settings = json.loads(extra) if isinstance(extra, str) and len(extra) <= 1_000_000 else []
        if not isinstance(settings, list):
            settings = []
    except (ValueError, RecursionError):
        settings = []
    for i, ch in enumerate(img.display.channels):
        if i < len(labels) and isinstance(labels[i], str) and labels[i].strip():
            label = labels[i].splitlines()[0].replace("\\", "/").rsplit("/", 1)[-1]
            if label.strip():
                ch.name = label.strip()[:80]
        try:
            lo, hi = map(float, limits[2 * i : 2 * i + 2])
            if math.isfinite(lo) and math.isfinite(hi) and lo < hi:
                ch.min, ch.max = lo, hi
        except (TypeError, ValueError, OverflowError):
            pass
        if i >= len(tables):
            continue
        table = tables[i]
        # Cellfolio gamma is recorded as a sampled LUT. Trust these optional
        # settings only when the embedded palette still matches exactly.
        if i < len(settings) and display_luts.recover(settings[i], table, ch):
            continue
        for name in BUILTIN_NAMES:
            lut = get_lut(name).T
            if np.array_equal(table, lut) or np.array_equal(table, lut[:, ::-1]):
                ch.lut = name
                ch.inverted = not np.array_equal(table, lut)
                break
        else:
            if isinstance(table, np.ndarray) and table.shape == (3, 256) and table.dtype == np.uint8:
                ch.lut = display_luts.register(
                    dict(name=f"ImageJ {i + 1}", colors=display_luts.hex_colors(table.T))
                )
                ch.inverted = False
                ch.gamma = 1.0
            else:
                notes.append(f"Channel {i + 1} has an unreadable color map. Select another map in Display.")
