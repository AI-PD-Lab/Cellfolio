"""Write a self-contained OME-Zarr image using one Gzip stream per chunk."""

import base64
import gzip
import io
import json
import math
import zipfile

import numpy as np

from core import require
from image_files import MAX_BATCH_BYTES


SPATIAL = {
    "µm": "micrometer",
    "um": "micrometer",
    "nm": "nanometer",
    "pm": "picometer",
    "mm": "millimeter",
    "cm": "centimeter",
    "m": "meter",
    "å": "angstrom",
    "micron": "micrometer",
    "microns": "micrometer",
    "micrometers": "micrometer",
    "nanometers": "nanometer",
}
TEMPORAL = {
    "ns": "nanosecond",
    "µs": "microsecond",
    "us": "microsecond",
    "ms": "millisecond",
    "s": "second",
    "sec": "second",
    "min": "minute",
    "h": "hour",
    "hr": "hour",
    "d": "day",
}


def unit_name(value, names):
    clean = str(value).strip().lower().replace("μ", "µ")
    return clean if clean in names.values() else names.get(clean)


def axes_for(cal, notes):
    u = unit_name(cal.unit, SPATIAL)
    seconds = unit_name(cal.time_unit, TEMPORAL) if cal.frame_interval else None
    if not u and cal.scaled:
        notes.append("The spatial unit is unrecognized. Sampling is stored without a physical unit.")
    if not seconds and cal.frame_interval:
        notes.append("The time unit is unrecognized. Verify the frame interval after opening.")
    axes = [dict(name="t", type="time"), dict(name="c", type="channel")]
    if seconds:
        axes[0]["unit"] = seconds
    for axis in "zyx":
        item = dict(name=axis, type="space")
        if u:
            item["unit"] = u
        axes.append(item)
    spacing = [cal.frame_interval or 1, 1, cal.pixel_depth, cal.pixel_height, cal.pixel_width]
    require(
        all(math.isfinite(x) and 1e-15 <= x <= 1e12 for x in spacing),
        "Check the spatial and temporal sampling.",
    )
    return axes, list(map(float, spacing))


def channels_for(img, notes):
    from lumen.core.luts import apply_lut

    channels = []
    for i, channel in enumerate(img.display.channels):
        start, end = float(channel.min), float(channel.max)
        if not (math.isfinite(start) and math.isfinite(end) and start < end):
            start, end = 0.0, 1.0
        if img.data.dtype.kind in "ui":
            bounds = np.iinfo(img.data.dtype)
            low = min(start, int(bounds.min))
            high = max(end, int(bounds.max))
        else:
            low, high = start, end
        values = np.arange(256, dtype=np.uint8)[None]
        colors = np.asarray(apply_lut(values, channel.lut, 0, 255)).reshape(256, -1)[:, :3].astype(float)
        rgb = colors[-1]
        if np.max(np.abs(colors - values.T * rgb / 255)) > 1.01 or channel.gamma != 1:
            if not np.any(rgb):
                rgb = np.array([255, 255, 255])
            notes.append(
                "Nonlinear palettes and gamma are approximated by a single channel color and display limits."
            )
        label = (
            "".join(k if k.isprintable() else " " for k in str(channel.name)).strip()[:80] or f"Channel {i+1}"
        )
        channels.append(
            dict(
                label=label,
                color="".join(f"{int(n):02X}" for n in rgb),
                active=bool(channel.visible),
                inverted=bool(channel.inverted),
                family="linear",
                coefficient=1,
                window=dict(start=start, end=end, min=low, max=high),
            )
        )
    return dict(
        channels=channels, rdefs=dict(defaultT=int(img.display.t), defaultZ=int(img.display.z), model="color")
    )


def coarsen(plane):
    """Mean of the available samples in each 2x2 block, including odd edges."""
    ny, nx = plane.shape
    total = np.zeros(((ny + 1) // 2, (nx + 1) // 2), dtype=np.float64)
    count = np.zeros(total.shape, dtype=np.uint8)
    for y in range(2):
        for x in range(2):
            a = plane[y::2, x::2]
            if not a.size:
                continue
            region = np.s_[: a.shape[0], : a.shape[1]]
            if a.dtype.kind == "f":
                valid = np.isfinite(a)
                np.add(total[region], a, out=total[region], where=valid)
                count[region] += valid
            else:
                total[region] += a
                count[region] += 1
    np.divide(total, count, where=count != 0, out=total)
    if plane.dtype.kind == "f":
        total[count == 0] = np.nan
    else:
        np.rint(total, out=total)
    return total.astype(plane.dtype)


def encode(img, kind, notes):
    v = 2 if kind == "zarr2" else 3
    pyramid = kind == "zarr_pyramid"
    a = img.data
    require(a.nbytes <= 3 * MAX_BATCH_BYTES, "Make a smaller stack before exporting OME-Zarr.")
    require(a.dtype.name in ("uint8", "uint16", "float32"), "Choose an 8-bit, 16-bit or float image.")
    dtype = a.dtype.newbyteorder("<")
    nt, nz, nc, ny, nx = a.shape
    axes, spacing = axes_for(img.calibration, notes)
    datasets = []
    layouts = []
    total = 0
    sy, sx = ny, nx
    for level in range(6):
        factor = 2**level
        shape = [nt, nc, nz, sy, sx]
        scale = spacing[:3] + [factor * n for n in spacing[3:]]
        transform = [dict(type="scale", scale=scale)]
        if level:
            transform.append(
                dict(type="translation", translation=[0, 0, 0] + [(factor - 1) * n / 2 for n in spacing[3:]])
            )
        datasets.append(dict(path=str(level), coordinateTransformations=transform))
        chunks = [1, 1, 1, min(256, sy), min(256, sx)]
        total += nt * nz * nc * math.ceil(sy / chunks[-2]) * math.ceil(sx / chunks[-1])
        layouts.append((shape, chunks))
        if not pyramid or min(sy, sx) < 2 or (level >= 1 and max(sy, sx) <= 384):
            break
        sy, sx = (sy + 1) // 2, (sx + 1) // 2
    require(total <= 160000, "Use fewer images or tiles for OME-Zarr export.")
    multi = dict(name="Image", axes=axes, datasets=datasets)
    if v == 2:
        multi["version"] = "0.4"
    attrs = dict(multiscales=[multi], omero=channels_for(img, notes))
    if v == 3:
        attrs["version"] = "0.5"
    buf = io.BytesIO()

    def write(path, value):
        if not isinstance(value, bytes):
            value = json.dumps(value, separators=(",", ":"), allow_nan=False).encode()
        z.writestr(zipfile.ZipInfo(path), value)
        require(
            buf.tell() <= MAX_BATCH_BYTES,
            "OME-Zarr exceeds 64 MiB. Select a smaller stack or omit the overviews.",
        )

    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_STORED) as z:
        if v == 2:
            write(".zgroup", dict(zarr_format=2))
            write(".zattrs", attrs)
        else:
            write("zarr.json", dict(zarr_format=3, node_type="group", attributes=dict(ome=attrs)))
        for level, (shape, chunks) in enumerate(layouts):
            if v == 2:
                write(
                    f"{level}/.zarray",
                    dict(
                        zarr_format=2,
                        shape=shape,
                        chunks=chunks,
                        dtype=dtype.str,
                        fill_value=0,
                        order="C",
                        compressor=dict(id="gzip", level=3),
                        filters=None,
                        dimension_separator="/",
                    ),
                )
                write(f"{level}/.zattrs", dict(_ARRAY_DIMENSIONS=list("tczyx")))
            else:
                write(
                    f"{level}/zarr.json",
                    dict(
                        zarr_format=3,
                        node_type="array",
                        shape=shape,
                        data_type=dtype.name,
                        fill_value=0,
                        dimension_names=list("tczyx"),
                        chunk_grid=dict(name="regular", configuration=dict(chunk_shape=chunks)),
                        chunk_key_encoding=dict(name="default", configuration=dict(separator="/")),
                        codecs=[
                            dict(name="bytes", configuration=dict(endian="little")),
                            dict(name="gzip", configuration=dict(level=3)),
                        ],
                        attributes={},
                    ),
                )
        for t in range(nt):
            for c in range(nc):
                for iz in range(nz):
                    plane = a[t, iz, c]
                    for level, (_, chunks) in enumerate(layouts):
                        if level:
                            plane = coarsen(plane)
                        height, width = chunks[-2:]
                        prefix = str(level) + ("/c/" if v == 3 else "/") + f"{t}/{c}/{iz}/"
                        for y in range(0, plane.shape[0], height):
                            for x in range(0, plane.shape[1], width):
                                region = plane[y : y + height, x : x + width]
                                if region.shape != (height, width):
                                    tile = np.zeros((height, width), dtype=dtype)
                                    tile[: region.shape[0], : region.shape[1]] = region
                                else:
                                    tile = region.astype(dtype, copy=False)
                                write(
                                    prefix + f"{y//height}/{x//width}",
                                    gzip.compress(tile.tobytes(), compresslevel=3, mtime=0),
                                )
    require(buf.tell() <= MAX_BATCH_BYTES, "OME-Zarr exceeds 64 MiB. Select a smaller stack.")
    notes.append(
        "OME-Zarr stores the processed pixels, calibration, channel names and display limits. Save the project to keep layers, masks, regions and edits."
    )
    if len(layouts) > 1:
        notes.append(
            "The original level preserves all values. Each overview averages 2 × 2 finite samples in XY and rounds integer means to the nearest integer, with ties to even."
        )
    return dict(
        type="application/zip",
        ext="ome.zarr.zip",
        basename="image",
        bytes=base64.b64encode(buf.getvalue()).decode("ascii"),
    )
