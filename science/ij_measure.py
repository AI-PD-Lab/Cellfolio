"""Calibrated region and particle measurements for native ImageJ-style recipes."""

import math
import numpy as np
from scipy import ndimage as ndi

from core import require
from lumen.core import measure as stats, roi
from lumen.core.image import LumenImage, Calibration
from lumen.core.ops import _imagej_measure as ij

MEASUREMENTS = [k for k in stats.ALL_MEASUREMENTS if k not in ("mode", "stack_position")]
OPTIONS = {"display_label": False, "nan_empty_cells": True}


def region(mask):
    if mask is None:
        return None
    ys, xs = np.where(mask)
    x, y = int(xs.min()), int(ys.min())
    w, h = int(xs.max() - x) + 1, int(ys.max() - y) + 1
    if mask.sum() == w * h:
        return dict(type="rect", x=x, y=y, w=w, h=h)
    return roi.from_mask(mask)


def components(foreground, p, mask):
    if mask is not None:
        foreground = foreground & mask
    struct = ndi.generate_binary_structure(2, 1 if p["four"] else 2)
    if p["exclude_edges"]:
        # Clear an entire connected object when any pixel touches the
        # measurement boundary, including nonrectangular selections.
        interior = ndi.binary_erosion(
            np.ones_like(foreground) if mask is None else mask, structure=ndi.generate_binary_structure(2, 1)
        )
        boundary = foreground & ~interior
        foreground = foreground & ~ndi.binary_propagation(boundary, structure=struct, mask=foreground)
    if p["holes"]:
        foreground = ndi.binary_fill_holes(
            foreground, structure=ndi.generate_binary_structure(2, 2 if p["four"] else 1)
        )
    labels, n = ndi.label(foreground, structure=struct)
    if n == 0:
        return []
    freq = np.bincount(labels.ravel())
    allowed = (freq >= p["minimum"]) & (freq <= p["maximum"])
    allowed[0] = False
    require(allowed.sum() <= 23000, "Too many particles. Increase the minimum size or reduce the area.")
    if not allowed.any():
        return []
    # Compact before creating per-object masks. This also keeps raster order.
    labels = np.where(allowed, np.cumsum(allowed, dtype=np.int32), 0)[labels]
    boxes = ndi.find_objects(labels)
    work = sum((y.stop - y.start) * (x.stop - x.start) for y, x in boxes)
    require(work <= 60000000, "Too many overlapping particle bounds. Reduce the selected area.")
    parts = stats.particles_from_labels(labels)
    if p["min_circularity"] == 0 and p["max_circularity"] == 1:
        return parts

    def allowed_shape(item):
        length = ij.traced_perimeter(item.outline_x, item.outline_y)
        c = min(1.0, 4 * math.pi * item.pixel_count / length**2) if length else 0
        return p["min_circularity"] <= c <= p["max_circularity"]

    return [v for v in parts if allowed_shape(v)]


def measure(key, a, p, calibration, mask):
    img = LumenImage(a, axes="YX", calibration=Calibration(*calibration, unit="units"))
    if key == "measure":
        return stats.measure_roi(img, region(mask), MEASUREMENTS, options=OPTIONS)
    parts = components(a != 0, p, mask)
    return stats.measure_particles(img, parts, MEASUREMENTS, 0, 0, 0, threshold=(255, 255), options=OPTIONS)
