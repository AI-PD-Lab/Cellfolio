"""In-process, offline ImageJ-compatible image operations.

The catalogue retains the original fiji.* recipe IDs. No class path, JVM,
plugin search, installed application, or executable is used by this engine.
"""

import numpy as np
from core import require
from ij_planes import plane

VERSION = "CF-1.0"
BASE = "ImageJ"
COMPONENTS = (BASE, "Local thresholds", "Local contrast", "Scale-space features")


def status():
    return dict(
        available=True,
        builtIn=True,
        provider="Cellfolio",
        version=VERSION,
        components={k: True for k in COMPONENTS},
        help="These ImageJ-style tools run inside Cellfolio. Their numerical results can differ from other implementations.",
    )


def run(action, planes, depth, settings, calibration, mask):
    """Apply one command to the selected planes, grouping by volume when appropriate."""
    from ij_volumes import volume
    from ij_measure import measure

    n, h, w = planes.shape
    require(
        0 < depth <= 25000 and n % depth == 0 and 0 < n // depth <= 25000,
        "Select fewer planes or smaller volumes.",
    )
    require(
        n * h * w <= 24000000 and h * w * depth <= 16000000,
        "Limit each volume to 16 million samples, 24 million across the step.",
    )
    require(
        planes.dtype in (np.uint8, np.uint16, np.float32), "Choose 8-bit, unsigned 16-bit or 32-bit image data."
    )
    if mask is not None:
        require(mask.shape == (h, w) and mask.any(), "Draw an area with at least one pixel.")
    if action in {"rank", "outliers", "top_hat", "local"}:
        r = settings["radius"]
        unit = (
            4 * r + 1
            if action == "top_hat"
            or (action == "rank" and settings["method"] in ("Minimum", "Maximum", "Open", "Close"))
            else 3.2 * r * r + 1
        )
        require(planes.size * unit <= 2_500_000_000, "Reduce the neighborhood radius or use a smaller image.")
    records = []
    data = None
    cells = 0
    count = n // depth
    size = 1 if action == "projection" else depth
    for i, block in enumerate(planes.reshape(count, depth, h, w)):
        rows = None
        if action in ("measure", "particles"):
            result = None
            rows = measure(action, block[0], settings, calibration, mask)
        elif action in (
            "rank3d",
            "gaussian3d",
            "projection",
            "derivative",
            "edges",
            "hessian",
            "laplacian",
            "structure",
        ):
            result = volume(action, block, settings, calibration)
        else:
            result = plane(action, block[0], settings)
            if action == "auto_threshold":
                result, rows = result
            result = result[None]
        if rows:
            names = list(rows[0])
            cells += len(rows) * len(names)
            require(cells <= 750000, "Too many measurements. Restrict the input.")
            records.append((i, names, np.array([[r.get(k, np.nan) for k in names] for r in rows], dtype=float)))
        if result is not None:
            require(result.shape == (size, h, w), "The filter returned unexpected dimensions.")
            if data is None:
                data = np.empty((size * count, h, w), dtype=result.dtype)
            require(result.dtype == data.dtype, "The filter returned inconsistent pixel types.")
            require(
                result.dtype.kind != "f" or np.isfinite(result).all(),
                "Pixel values exceeded the supported range. Reduce the input range or change the settings.",
            )
            data[size * i : size * (i + 1)] = result
    return data, records
