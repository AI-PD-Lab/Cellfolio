"""ImageJ region exchange. Only in-memory selections cross the boundary.

Simple geometry uses the installed Lumen codec. ShapeRoi masks have a separate
path so holes, disconnected parts and one-pixel objects survive export.
Positions are zero-based in recipes. An omitted ImageJ axis applies to all planes.
"""

from __future__ import annotations

import base64
import binascii
import io
import json
import re
import struct
import zipfile
import zlib
from types import SimpleNamespace

import numpy as np

from core import integer, require, clean

MAX_BYTES = 4_000_000
MAX_RLE = 180000
MAX_ITEMS = 1000
MAX_POINTS = 12000
MAX_WORK = 64_000_000
MAX_PIXELS = 32_000_000


def mask_data(raw, w, h):
    """Validate before allocation. Lumen uses flattened alternating background / foreground counts."""
    x = integer(raw.get("x"), "X", 0, w - 1)
    y = integer(raw.get("y"), "Y", 0, h - 1)
    width = integer(raw.get("w"), "Mask width", 1, w - x)
    height = integer(raw.get("h"), "Mask height", 1, h - y)
    runs = raw.get("rle")
    require(isinstance(runs, list) and 2 <= len(runs) <= MAX_RLE, "Supply compact mask run lengths.")
    require(
        all(type(v) is int and v >= 0 for v in runs)
        and min(runs[1:]) > 0
        and sum(runs) == width * height
        and width * height <= MAX_PIXELS,
        "Check mask dimensions and run lengths.",
    )
    return {"x": x, "y": y, "w": width, "h": height, "rle": runs}


def attributes(raw, r):
    if "axes" in raw:
        require(
            isinstance(raw["axes"], str) and re.fullmatch(r"c?z?t?", raw["axes"]),
            "Choose the bound axes in czt order.",
        )
        r["axes"] = raw["axes"]
    if "group" in raw:
        r["group"] = integer(raw["group"], "ROI group", 0, 255)
    if "color" in raw:
        require(
            isinstance(raw["color"], str) and re.fullmatch(r"#[a-fA-F0-9]{6}", raw["color"]),
            "Choose a six-digit region color.",
        )
        r["color"] = raw["color"]
    return r


def record(r):
    # JSON for saved regions and recipes never includes a live session id.
    keys = (
        "type",
        "name",
        "x",
        "y",
        "w",
        "h",
        "x1",
        "y1",
        "x2",
        "y2",
        "width",
        "points",
        "rle",
        "position",
        "axes",
        "color",
        "group",
    )
    return {k: r[k] for k in keys if k in r}


def _boxes(r):
    """Split an exact raster into vertically merged strips with integer pixel boundaries."""
    from lumen.core.roi import rle_decode

    mask = rle_decode(r["rle"], (r["h"], r["w"]))
    boxes = []
    active = {}
    for y, row in enumerate(mask, start=int(r["y"])):
        x = np.flatnonzero(np.diff(row.astype(np.int8), prepend=0, append=0)) + int(r["x"])
        next_row = {}
        for left, right in x.reshape(-1, 2):
            key = (left, right)
            box = active.get(key)
            if box is None:
                box = [left, y, right, y + 1]
                boxes.append(box)
                require(
                    len(boxes) <= 50000, "This mask is too detailed for an ImageJ ROI. Export it as pixels."
                )
            else:
                box[3] = y + 1
            next_row[key] = box
        active = next_row
    require(boxes, "Cannot export an empty mask.")
    return boxes


def encode(r):
    from lumen.core.io import encode_ij_roi

    copy = record(r)
    if "position" in copy:
        copy["position"] = {k: v for k, v in copy["position"].items() if k in r.get("axes", "czt")}
    is_mask = copy["type"] == "mask"
    if is_mask:
        copy["type"] = "rect"
    data = bytearray(encode_ij_roi(copy))
    h2 = struct.unpack_from(">I", data, 60)[0]
    if h2 and r.get("group"):
        data[h2 + 30] = int(r["group"])
    if is_mask:
        # A ShapeRoi stores an even-odd sequence of move, line and close instructions.
        parts = [[0, l, t, 1, b, t, 1, b, y, 1, l, y, 4] for l, t, b, y in _boxes(r)]
        path = np.array(parts, dtype=">f4").tobytes()
        struct.pack_into(">I", data, 36, len(path) // 4)
        struct.pack_into(">I", data, 60, h2 + len(path))
        name = struct.unpack_from(">I", data, h2 + 16)[0]
        if name:
            struct.pack_into(">I", data, h2 + 16, name + len(path))
        data[64:64] = path
    return bytes(data)


def export_regions(kind, session, active):
    saved = session.roi_manager.rois
    if kind == "roi":
        chosen = active if active else saved[0] if len(saved) == 1 else None
        require(chosen is not None, "Select a region to save it as one ImageJ ROI.")
        raw = encode(chosen)
        mime, suffix = "application/octet-stream", "roi"
    else:
        regions = saved or ([active] if active else [])
        require(0 < len(regions) <= MAX_ITEMS, "Save or select up to 1,000 regions first.")
        require(
            sum(r["w"] * r["h"] for r in regions if r.get("type") == "mask") <= MAX_WORK,
            "Export fewer or smaller mask regions.",
        )
        if kind == "regions":
            values = [record(r) for r in regions]
            raw = json.dumps(
                clean({"format": "cellfolio.regions.v1", "regions": values}),
                separators=(",", ":"),
                allow_nan=False,
            ).encode()
            mime, suffix = "application/json", "json"
        else:
            require(kind == "rois", "Choose an ImageJ set or a JSON region list.")
            buf = io.BytesIO()
            total = 0
            with zipfile.ZipFile(buf, "w") as archive:
                for i, r in enumerate(regions):
                    name = re.sub(r"[^\w .+-]", "_", r.get("name") or "Region")[:70].strip(" .")
                    file = zipfile.ZipInfo(f"{i + 1:04d}-{name or 'Region'}.roi")
                    raw = encode(r)
                    total += len(raw)
                    require(total <= MAX_BYTES, "Export a smaller region set.")
                    archive.writestr(file, raw, compress_type=zipfile.ZIP_DEFLATED)
            raw = buf.getvalue()
            mime, suffix = "application/zip", "zip"
    require(len(raw) <= MAX_BYTES, "Export a smaller region set.")
    return {"type": mime, "ext": suffix, "bytes": base64.b64encode(raw).decode()}


def _paths(vals, img, notes):
    """Account for bounds and winding before allocating a composite selection."""
    require(np.isfinite(vals).all() and len(vals) <= 680000, "Check composite selection coordinates.")
    contours = []
    current = []
    i = points = 0
    while i < len(vals):
        value = vals[i]
        require(value in (0, 1, 2, 3, 4), "Unsupported composite path command.")
        cmd = int(value)
        i += 1
        n = (1, 1, 2, 3, 0)[cmd]
        require(i + 2 * n <= len(vals), "Incomplete composite selection.")
        p = vals[i : i + 2 * n].reshape(-1, 2).astype(float)
        i += n * 2
        if n:
            require(
                np.all(p >= 0) and np.all(p <= [img.width, img.height]),
                "This composite selection is outside the image.",
            )
        if cmd in (0, 4) and current:
            if len(current) >= 3:
                contours.append(np.array(current))
            current = []
        if cmd < 2:
            current.append(p[0])
            points += 1
        elif cmd < 4:
            require(current, "A curve needs a starting point.")
            # Flatten Bézier edges with bounded error. Record this in the import report.
            curve = np.vstack([current[-1], p])
            steps = max(
                8,
                int(
                    np.ceil(
                        np.sqrt(n * (n - 1) * np.linalg.norm(np.diff(curve, n=2, axis=0), axis=1).max() / 0.08)
                    )
                ),
            )
            require(steps <= 4096, "Use a smaller composite curve.")
            ts = np.linspace(0, 1, steps + 1)[1:, None, None]
            q = curve[None, :, :]
            for _ in range(n):
                q = q[:, :-1, :] * (1 - ts) + q[:, 1:, :] * ts
            current.extend(q[:, 0, :])
            points += steps
            if "Curved composite edges were rasterized to image pixels." not in notes:
                notes.append("Curved composite edges were rasterized to image pixels.")
        require(points <= 210000, "This composite selection has too many vertices.")
    if len(current) >= 3:
        contours.append(np.array(current))
    require(contours, "The composite selection is empty.")
    return contours


def _shape(vals, img, notes, budget):
    from lumen.core.roi import to_mask, rle_encode

    paths = _paths(vals, img, notes)
    coords = np.concatenate(paths)
    l, t = np.floor(coords.min(axis=0)).astype(int)
    r, b = np.ceil(coords.max(axis=0)).astype(int)
    require(0 < (b - t) * (r - l) <= MAX_PIXELS, "Check the size of the composite selection.")
    budget[0] -= int((b - t) * (r - l))
    require(budget[0] >= 0, "Choose a smaller region set.")
    mask = np.zeros((b - t, r - l), bool)
    for path in paths:
        x, y = np.floor(path.min(axis=0)).astype(int)
        x2, y2 = np.ceil(path.max(axis=0)).astype(int)
        if x2 <= x or y2 <= y:
            continue
        tile = mask[y - t : y2 - t, x - l : x2 - l]
        budget[0] -= int(tile.size)
        require(budget[0] >= 0, "Choose a smaller region set.")
        if (
            len(path) == 4
            and set(map(tuple, path)) == {(x, y), (x2, y), (x2, y2), (x, y2)}
            and np.all(np.diff(np.vstack([path, path[0]]), axis=0).prod(axis=1) == 0)
        ):
            tile ^= True
        else:
            tile ^= to_mask({"type": "polygon", "points": (path - [x, y]).tolist()}, tile.shape)
    require(mask.any(), "The composite selection contains no pixels.")
    flat = mask.ravel()
    require(np.count_nonzero(flat[:-1] != flat[1:]) + 2 <= MAX_RLE, "This composite mask is too detailed.")
    return dict(type="mask", x=int(l), y=int(t), w=int(r - l), h=int(b - t), rle=rle_encode(mask))


def _entries(raw, name):
    if raw[:4] == b"Iout":
        yield raw, re.sub(r"\.roi$", "", name, flags=re.I) or "Region 1"
        return
    require(raw[:4] == b"PK\x03\x04", "Choose an ImageJ .roi file or an ROI Manager ZIP.")
    try:
        # Never extract the archive to disk. Ignore Finder metadata and directory names.
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            require(len(archive.infolist()) <= 2200, "Too many files in this ROI archive.")
            files = [
                f
                for f in archive.infolist()
                if f.filename.lower().endswith(".roi")
                and not f.filename.startswith("__MACOSX/")
                and not f.filename.split("/")[-1].startswith("._")
            ]
            require(1 <= len(files) <= MAX_ITEMS, "Use an archive with 1 to 1,000 ImageJ ROI files.")
            require(sum(f.file_size for f in files) <= MAX_BYTES, "Unpacked regions exceed 4 MB.")
            for f in files:
                require(
                    f.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) and not f.flag_bits & 1,
                    "Use a standard, unencrypted ROI Manager ZIP.",
                )
                with archive.open(f) as stream:
                    data = stream.read(f.file_size + 1)
                    require(len(data) == f.file_size, "This region is incomplete.")
                yield data, f.filename.split("/")[-1][:-4]
    except (zipfile.BadZipFile, zlib.error, EOFError, RuntimeError, NotImplementedError):
        raise ValueError("Check that the region file is a complete .roi file or ZIP.") from None


def _decode(data, label, img, shape, notes, budget):
    from images import region
    from lumen.core.io import decode_ij_roi

    require(
        len(data) >= 64 and data[:4] == b"Iout" and data[6] in (0, 1, 2, 3, 4, 5, 7, 8, 9, 10),
        "Unsupported ImageJ selection type.",
    )
    h2 = struct.unpack_from(">I", data, 60)[0]
    require(not h2 or (64 <= h2 and h2 + 40 <= len(data)), "Invalid ImageJ secondary header.")
    subtype, options = struct.unpack_from(">HH", data, 48)
    require(
        subtype == 0 or (subtype == 2 and data[6] == 3),
        "Convert annotations, rotated rectangles and special ellipses to polygons in Fiji before import.",
    )
    require(
        data[6] != 1 or not struct.unpack_from(">H", data, 54)[0],
        "Convert a rounded rectangle to a polygon before import.",
    )
    if subtype == 2:
        notes.append("An ImageJ arrow was imported as its measuring line.")
    if options & 1 and data[6] in (0, 4, 5, 7):
        raise ValueError(
            "Remove spline fitting or interpolate the curve into a polyline in Fiji before import."
        )
    n = struct.unpack_from(">H", data, 16)[0]
    if data[6] == 10 and not n:
        n = struct.unpack_from(">I", data, 18)[0]
    if data[6] not in (1, 2, 3):
        require(
            n <= MAX_POINTS and 64 + n * (12 if options & 128 else 4) <= (h2 or len(data)),
            "Check the coordinates or simplify to 12,000 points.",
        )
    size = struct.unpack_from(">I", data, 36)[0]
    if size:
        require(data[6] == 1 and 64 + 4 * size <= (h2 or len(data)), "Invalid ImageJ composite selection.")
        geo = _shape(np.frombuffer(data, dtype=">f4", count=size, offset=64), img, notes, budget)
        # Extract metadata using the ordinary rectangle decoder, without a second rasterization.
        copy = bytearray(data)
        struct.pack_into(">I", copy, 36, 0)
        decoded = decode_ij_roi(bytes(copy), label)
        decoded.update(geo)
    else:
        decoded = decode_ij_roi(data, label)
    position = struct.unpack_from(">I", data, 56)[0]
    locations = struct.unpack_from(">III", data, h2 + 4) if h2 else (0, 0, 0)
    if h2 and data[h2 + 30]:
        decoded["group"] = data[h2 + 30]
    if h2 and data[6] == 10 and h2 + 52 <= len(data):
        counters = struct.unpack_from(">I", data, h2 + 48)[0]
        if counters:
            require(counters + n * 4 <= len(data), "Check the attached point counters.")
            values = np.frombuffer(data, dtype=">u4", count=n, offset=counters)
            require(not (values >> 8).any(), "Split a multi-plane point set by plane before import.")
            if values.any():
                notes.append("Point coordinates were imported without counter categories.")
    if position and not any(locations):
        # Legacy ImageJ stack indices enumerate channel first, then Z, then time.
        index = position - 1
        nc = shape.get("c", 1)
        nz = shape.get("z", max(1, position))
        locations = (index % nc + 1, index // nc % nz + 1, index // nc // nz + 1)
    pos = {axis: v - 1 for axis, v in zip("czt", locations) if v}
    require(
        all(v < shape.get(k, 1_000_001) for k, v in pos.items()),
        "A region uses a channel or plane outside this image.",
    )
    decoded["axes"] = "".join(pos)
    if "color" in decoded:
        decoded["color"] = str(decoded["color"])[:7]
    result = record(region(decoded, img))
    if pos:
        result["position"] = pos
    return result


def import_regions(data):
    from images import runtime, fields

    runtime()
    fields(data, {"bytes", "name", "shape"})
    b64 = data.get("bytes")
    require(
        isinstance(b64, str) and len(b64) <= MAX_BYTES * 4 // 3 + 8, "Choose an ImageJ ROI or ZIP under 4 MB."
    )
    try:
        raw = base64.b64decode(b64, validate=True)
    except (binascii.Error, ValueError):
        raise ValueError("Provide the ROI or ZIP file as base64.") from None
    require(len(raw) <= MAX_BYTES, "Choose a region file under 4 MB.")
    dims = data.get("shape", {})
    fields(dims, {"x", "y", "c", "z", "t"})
    shape = {k: integer(v, k, 1, 16384 if k in "xy" else 4096) for k, v in dims.items()}
    img = SimpleNamespace(width=shape.get("x", 16384), height=shape.get("y", 16384))
    notes = []
    result = []
    budget = [MAX_WORK]
    size = items = 0
    name = str(data.get("name", "")).replace("\\", "/").split("/")[-1]
    for payload, label in _entries(raw, name):
        try:
            r = _decode(payload, label, img, shape, notes, budget)
        except (ValueError, TypeError, IndexError, struct.error, ArithmeticError) as error:
            raise ValueError(f"Region {len(result) + 1} · {str(error)[:180]}") from None
        size += len(json.dumps(r))
        items += len(r.get("rle", [])) + 3 * len(r.get("points", [])) + 20
        require(size < 3_900_000 and items < 290000, "Split these regions into smaller sets.")
        result.append(r)
    return clean({"regions": result, "count": len(result), "notes": list(dict.fromkeys(notes))})


def tiff_annotations(img, active, saved):
    """ImageJ reads the current selection and the overlay as separate binary tags."""
    from core import require

    data = {}
    saved = [r for r in saved if not r.get("image_id") or r["image_id"] == img.id]
    require(len(saved) <= MAX_ITEMS, "Use a smaller region set or export an OME-TIFF.")
    selected = [active] if active else []
    require(
        sum(r["w"] * r["h"] for r in saved + selected if r.get("type") == "mask") <= MAX_WORK,
        "Export fewer or smaller mask regions.",
    )
    total = 0
    for i, r in enumerate(selected + saved):
        raw = encode(r)
        total += len(raw)
        require(total <= MAX_BYTES, "Use fewer regions or export the raw stack as OME-TIFF.")
        if selected and i == 0:
            data["ROI"] = raw
        else:
            data.setdefault("Overlays", []).append(raw)
    return data


def tiff_regions(metadata, img, notes):
    """Skip unrecognized annotations without losing the underlying TIFF pixels."""
    shape = dict(x=img.width, y=img.height, c=img.nc, z=img.nz, t=img.nt)
    saved = metadata.get("Overlays") or []
    if isinstance(saved, bytes):
        saved = [saved]
    if metadata.get("ROI") and metadata["ROI"] not in saved:
        saved = [*saved, metadata["ROI"]]
    result = []
    size = score = skipped = 0
    budget = [MAX_WORK]
    for i, payload in enumerate(saved):
        if not isinstance(payload, bytes):
            skipped += 1
            continue
        size += len(payload)
        if size > MAX_BYTES or i >= MAX_ITEMS or score > 290000:
            skipped += len(saved) - i
            break
        try:
            r = _decode(payload, f"Region {i + 1}", img, shape, notes, budget)
        except (ValueError, KeyError, TypeError, IndexError, struct.error, ArithmeticError):
            skipped += 1
            continue
        score += len(r.get("rle", [])) + 3 * len(r.get("points", [])) + 20
        result.append(r)
    if skipped:
        notes.append(f"Skipped {skipped} unsupported or oversized ImageJ annotations. Pixels are unchanged.")
    return result
