"""Calibrated single-file volume maps. Keep file axes distinct from spatial axes."""

from __future__ import annotations

import base64
import math
from pathlib import Path
import struct
import tempfile

import numpy as np

from core import require

FORMATS = ("mrc", "map", "mrcs", "ccp4", "rec")
MODES = {0: "i1", 1: "i2", 2: "f4", 3: "i2", 4: "c8", 6: "u2", 12: "f2"}
ANGSTROM = {
    "å": 1,
    "angstrom": 1,
    "ångström": 1,
    "angstroms": 1,
    "pm": 0.01,
    "nm": 10,
    "um": 1e4,
    "μm": 1e4,
    "micron": 1e4,
    "microns": 1e4,
    "mm": 1e7,
    "cm": 1e8,
    "m": 1e10,
}


def decode(raw, name, notes):
    from image_files import check_size
    from lumen.core.image import Calibration, LumenImage
    from mrcfile.utils import byte_order_from_machine_stamp, spacegroup_is_volume_stack

    require(
        len(raw) >= 1024 and raw[208:211] == b"MAP", "Choose an uncompressed MRC or CCP4 map with a MAP header."
    )
    try:
        endian = byte_order_from_machine_stamp(raw[212:216])
    except ValueError:
        # Some older writers left MACHST blank. The mode alone cannot
        # disambiguate signed byte data, so also require a plausible axis set.
        choices = [
            e
            for e in ("<", ">")
            if struct.unpack_from(e + "i", raw, 12)[0] in MODES
            and sorted(struct.unpack_from(e + "3i", raw, 64)) == [1, 2, 3]
        ]
        require(len(choices) == 1, "This map has an ambiguous byte order.")
        endian = choices[0]
        notes.append(
            "The map has no recognized byte-order stamp. The mode and axis fields identify its byte order."
        )

    def fields(fmt, offset):
        return struct.unpack_from(endian + fmt, raw, offset)

    nc, nr, ns, mode = fields("4i", 0)
    grid = fields("3i", 28)
    order = fields("3i", 64)
    group, extra = fields("2i", 88)
    require(min(nc, nr, ns) > 0 and extra >= 0, "Check the map dimensions and extended header.")
    require(mode in MODES, "Use a real or complex MRC map in mode 0, 1, 2, 3, 4, 6 or 12.")
    require(sorted(order) == [1, 2, 3], "Map axes must identify X, Y and Z exactly once.")
    volume_stack = spacegroup_is_volume_stack(group)
    if volume_stack:
        require(
            order[2] == 3 and grid[2] > 0 and ns % grid[2] == 0,
            "This volume stack needs Z sections and a whole number of volumes.",
        )
    depth = grid[2] if volume_stack else ns
    frames = ns // depth
    storage = "".join("XYZ"[i - 1] for i in order)
    dims = dict(zip(storage, (nc, nr, depth)))
    check_size(dims["X"], dims["Y"], 1, dims["Z"], frames)
    dtype = np.dtype(endian + MODES[mode])
    count = nc * nr * ns * (2 if mode == 3 else 1)
    offset = 1024 + extra
    end = offset + count * dtype.itemsize
    require(end <= len(raw), "The map ends before its last section.")
    if end < len(raw):
        notes.append("Extra bytes after the declared map sections were ignored.")
    data = np.frombuffer(raw, dtype=dtype, count=count, offset=offset)
    if mode == 3:
        data = np.hypot(data[::2], data[1::2], dtype=np.float32)
    elif mode == 4:
        data = np.abs(data)
    if mode in (3, 4):
        notes.append("Complex map values are displayed as magnitudes. Phase is omitted from processed exports.")
    # In this workspace signed bytes represent measurements, not display levels.
    if mode == 0:
        data = data.astype(np.float32)
    require(
        np.isfinite(data).all(),
        "This map contains non-finite values. Select a finite region or replace them before opening.",
    )
    if not data.flags.writeable:
        data = data.copy()
    data = data.reshape(frames, depth, nr, nc)
    if storage != "XYZ":
        notes.append(f"Reordered {storage} columns, rows and sections into spatial XYZ axes.")
    if volume_stack and frames > 1:
        notes.append(
            f"Each of the {frames} maps occupies one frame. Map numbers do not specify a time interval."
        )
    elif group == 0 and ns > 1:
        notes.append("This file is an image stack. Check section spacing before using it as a 3D volume.")

    lengths = fields("3f", 40)
    angles = fields("3f", 52)
    spacing = [a / b if b > 0 and math.isfinite(a) and a > 0 else None for a, b in zip(lengths, grid)]
    cal = Calibration()
    if not all(abs(v - 90) <= 1e-4 for v in angles) and any(angles):
        notes.append(
            "This map has an oblique grid. Array indices are preserved in pixels without orthogonal distance calibration."
        )
    elif all(v and 1e-15 <= v <= 1e12 for v in spacing):
        cal = Calibration(pixel_width=spacing[0], pixel_height=spacing[1], pixel_depth=spacing[2], unit="Å")
    elif all(v and 1e-15 <= v <= 1e12 for v in spacing[:2]) and dims["Z"] == 1:
        cal = Calibration(pixel_width=spacing[0], pixel_height=spacing[1], pixel_depth=1, unit="Å")
        notes.append("The plane has no section spacing. Z spacing defaults to 1 Å.")
    else:
        notes.append("Map spacing is missing or out of range. Measurements use pixels.")
    img = LumenImage(data, name=name, axes="T" + storage[::-1], calibration=cal)
    start = dict(zip(storage, fields("3i", 16)))
    info = dict(
        storageOrder=storage,
        mode=mode,
        spaceGroup=group,
        volumeStack=volume_stack,
        endian="little" if endian == "<" else "big",
        grid=grid,
        angles=angles,
        spacing=spacing,
        origin=fields("3f", 196),
        start=[start[k] for k in "XYZ"],
    )
    return img, {"map": info}


def encode(img, kind, notes):
    from image_files import MAX_BATCH_BYTES
    import mrcfile

    multiple = kind == "mrc_stack"
    require(
        not multiple or (img.nt > 1 and img.nz > 1),
        "Choose a stack with multiple slices and frames to write a volume series.",
    )
    c, t = img.display.c, img.display.t
    data = img.data[:, :, c] if multiple else img.data[t, :, c]
    if not multiple and img.nz == 1:
        data = data[0]
    target = np.uint16 if data.dtype in (np.uint8, np.uint16) else np.float32
    require(
        data.size * np.dtype(target).itemsize + 1024 <= MAX_BATCH_BYTES,
        "Map export exceeds 64 MiB. Choose a smaller volume first.",
    )
    data = np.ascontiguousarray(data, dtype=target)
    require(np.isfinite(data).all(), "Map export requires finite pixels.")
    factor = ANGSTROM.get(str(img.calibration.unit).strip().casefold())
    with tempfile.TemporaryDirectory(prefix="map-") as directory:
        path = Path(directory) / "volume.mrc"
        with mrcfile.new(path, data=data) as m:
            # Fresh grid for the processed pixels. Source labels and
            # acquisition records never become part of this derivative.
            m.header.label[:] = b""
            m.header.label[0] = b"Cellfolio | processed map"
            m.header.nlabl = 1
            if factor:
                cal = img.calibration
                m.voxel_size = tuple(factor * k for k in (cal.pixel_width, cal.pixel_height, cal.pixel_depth))
            else:
                notes.append("The current unit cannot be converted to angstroms. Map spacing was left unset.")
        encoded = base64.b64encode(path.read_bytes()).decode("ascii")
    frames = "all frames" if multiple else f"frame {t + 1}"
    notes.append(
        f"Saved channel {c + 1}, {frames}, in XYZ order with a new zero origin. Display effects, region overlays and frame timing are omitted."
    )
    return {
        "type": "application/octet-stream",
        "ext": "mrc",
        "basename": "volumes" if multiple else "map",
        "bytes": encoded,
    }
