"""ImageJ-style plane filters over the embedded numeric library.

The fiji.* recipe IDs predate the native backend. Keep the parameters, bit
depths, edge conventions and foreground polarity of existing recipes.
"""

import numpy as np
from scipy import ndimage as ndi

from lumen.core import ij_autothreshold, threshold
from lumen.core.ops import _imagej as ij, _imagej_binary as binary, _imagej_measure as measure
from lumen.core.ops.enhance import ij_equalize_lut

RANK = {"Median": "median", "Mean": "mean", "Minimum": "min", "Maximum": "max", "Variance": "variance"}
MAXIMA = {"Single points": 0, "Within tolerance": 1, "Segmented particles": 2}
EDGE = {"Find edges": ij.find_edges3x3, "Sharpen": ij.sharpen3x3, "Smooth": ij.smooth3x3}


def _row_extrema(a, fp, minimum):
    """Bound memory for a wide, non-rectangular disk by filtering one chord at a time."""
    height = len(fp) // 2
    mode = ndi.minimum_filter1d if minimum else ndi.maximum_filter1d
    reduce = np.minimum if minimum else np.maximum
    result = None
    cached = None
    for i in range(height + 1):
        width = int(fp[height + i].sum())
        if cached != width:
            line = mode(a, size=width, axis=1, mode="nearest")
            cached = width
        if result is None:
            result = line.copy()
        else:
            if i < len(a):
                reduce(result[i:], line[:-i], out=result[i:])
                reduce(result[:-i], line[i:], out=result[:-i])
            reduce(result[:i], line[0], out=result[:i])
            reduce(result[-i:], line[-1], out=result[-i:])
    return result


def _median(a, fp):
    if a.dtype == np.uint8 and fp.sum() > 150:
        from skimage.filters.rank import median

        # The rank histogram otherwise shrinks the neighborhood at the image boundary.
        k = fp.shape[0] // 2
        return median(np.pad(a, k, mode="edge"), fp)[k:-k, k:-k]
    if fp.sum() > 300:
        return ndi.vectorized_filter(
            a, np.median, footprint=fp, mode="nearest", batch_memory=32 * 1024**2
        ).astype(a.dtype, copy=False)
    return ndi.median_filter(a, footprint=fp, mode="nearest")


def _moments(a, fp):
    # No quadratic footprint allocation for large disks.
    from scipy.signal import fftconvolve

    k = len(fp) // 2
    v = np.pad(a.astype(np.float64), k, mode="edge")
    w = fp.astype(np.float64)

    def total(q):
        out = fftconvolve(q, w, mode="valid")
        return out if a.dtype.kind == "f" else np.rint(out)

    n = fp.sum()
    s = total(v)
    var = (total(v * v) - s * s / n) / n
    return (s / n).astype(np.float32), np.maximum(var, 0).astype(np.float32)


def rank(a, radius, method):
    fp = ij.rank_kernel(radius)
    n = int(fp.sum())
    if method == "median":
        return _median(a, fp)
    if n > 300:
        if method in ("min", "max"):
            return _row_extrema(a, fp, method == "min")
        mean, var = _moments(a, fp)
        return ij.to_dtype(mean if method == "mean" else var, a.dtype)
    return ij.rank_filter(a, radius, method)


def top_hat(a, radius, light, background):
    b = rank(a, radius, "max" if light else "min")
    result = rank(b, radius, "min" if light else "max")
    if background:
        return result
    offset = np.iinfo(a.dtype).max if light and a.dtype.kind == "u" else 0
    return ij.to_dtype(a.astype(np.float32) - result.astype(np.float32) + offset, a.dtype)


def _background(a, p):
    r, light = p["radius"], p["light"]
    if not p["paraboloid"] or p["corners"]:
        return ij.subtract_background(a, r, light, p["background"], p["paraboloid"], p["smooth"])
    f = a.astype(np.float32)
    bg = ij.sliding_paraboloid_background(f, r, light, p["smooth"], False)
    if p["background"]:
        return ij.to_dtype(bg, a.dtype)
    offset = np.iinfo(a.dtype).max if light and a.dtype.kind == "u" else 0
    return ij.to_dtype((f - bg) + offset, a.dtype)


def _auto(a, p):
    # AutoThresholder.IJ_IsoData is separate from the Default method.
    h, lo, hi = threshold.ij_histogram256(a)
    cut = ij_autothreshold.get_threshold(p["method"], h, subtract_one=False)
    low, high = threshold.scale_threshold(
        *((0.0, float(cut)) if p["light"] else (min(255.0, float(cut)), 255.0)), lo, hi, a.dtype
    )
    selected = (a >= low) & (a <= high)
    return selected.astype(np.uint8) * 255, [
        {"Lower": low, "Upper": high, "Foreground pixels": int(selected.sum())}
    ]


def _mask(key, a, p):
    x = a != 0
    if key == "morphology":
        passes = {"Erode": "E", "Dilate": "D", "Open": "ED", "Close": "DE"}[p["operation"]]
        for op in passes:
            fn = binary.ij_erode if op == "E" else binary.ij_dilate
            for _ in range(p["iterations"]):
                x = fn(x, p["neighbors"])
    elif key == "skeleton":
        x = binary.ij_skeletonize(x)
    elif key == "outline":
        x = binary.ij_outline(x, False)
    elif key == "watershed":
        x = binary.ij_watershed(x)
    else:
        d = (
            ndi.distance_transform_edt(np.pad(x, 1))[1:-1, 1:-1].astype(np.float32)
            if p["edges"]
            else binary.edm_float(x)
        )
        if key == "ultimate":
            peaks = binary.find_maxima(d, 0.5, binary.SINGLE_POINTS, False, True)
            d[peaks == 0] = 0
        return d
    return x.astype(np.uint8) * 255


def plane(key, a, p):
    if key == "gaussian":
        return ij.gaussian_blur(a, p["sigma_x"], p["sigma_y"], p["accuracy"])
    if key == "rank":
        name = p["method"]
        if name in ("Open", "Close"):
            return top_hat(a, p["radius"], name == "Close", True)
        return rank(a, p["radius"], RANK[name])
    if key == "outliers":
        med = rank(a, p["radius"], "median")
        delta = a.astype(np.float32) - med
        if p["side"] == "Dark":
            delta = -delta
        return np.where(delta > p["threshold"], med, a)
    if key == "top_hat":
        return top_hat(a, p["radius"], p["light"], p["background"])
    if key == "unsharp":
        return ij.unsharp_mask(a, p["sigma"], p["weight"])
    if key == "rolling_ball":
        return _background(a, p)
    if key == "edge":
        return EDGE[p["filter"]](a)
    if key == "kernel":
        return ij.convolve(a, p["kernel"], p["normalize"])
    if key == "equalize":
        h = np.bincount(a.ravel(), minlength=int(np.iinfo(a.dtype).max) + 1)
        return ij_equalize_lut(h)[a].astype(a.dtype)
    if key == "normalize":
        limits = ij.contrast_limits(a.ravel(), a.dtype, p["saturation"])
        return a if limits is None or limits[1] <= limits[0] else ij.normalize_plane(a, *limits)
    if key == "auto_threshold":
        return _auto(a, p)
    if key == "maxima":
        return measure.find_maxima(
            a, p["prominence"], p["strict"], output=MAXIMA[p["output"]], exclude_on_edges=p["exclude_edges"]
        ).output
    if key in ("morphology", "outline", "watershed", "skeleton", "edm", "ultimate"):
        return _mask(key, a, p)
    if key in ("clahe", "local"):
        from ij_local import adaptive

        return adaptive(key, a, p)
    raise ValueError("Unknown plane filter.")
