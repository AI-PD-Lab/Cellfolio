"""Z series operations. Time points and channels are always processed independently."""

import numpy as np
from scipy import ndimage as ndi

from lumen.core.ops import _imagej as ij, stacks

PROJECTIONS = {
    "Maximum": "Max Intensity",
    "Minimum": "Min Intensity",
    "Average": "Average Intensity",
    "Sum": "Sum Slices",
    "Standard deviation": "Standard Deviation",
    "Median": "Median",
}


def rank3d(a, p):
    # ImageJ clips each neighborhood at image faces. Including repeated or
    # zero-valued samples here changes both the median and the sample variance.
    radius = np.array([p["radius_" + i] for i in "zyx"], np.float32)
    rz, ry, rx = np.minimum(np.ceil(radius).astype(int), np.array(a.shape) - 1)
    z, y, x = np.ogrid[-rz : rz + 1, -ry : ry + 1, -rx : rx + 1]
    fp = (
        z * z / (radius[0] * radius[0]) + y * y / (radius[1] * radius[1]) + x * x / (radius[2] * radius[2])
    ) <= 1.0
    method = p["method"]
    if method in ("Mean", "Variance"):
        from scipy.signal import fftconvolve

        f = a.astype(np.float64)

        def rolling(q):
            if fp.size < 400:
                return ndi.correlate(q, fp.astype(float), mode="constant", cval=0.0)
            out = fftconvolve(q, fp, mode="same")
            return np.rint(out) if a.dtype.kind == "u" else out

        n = np.maximum(1, np.rint(rolling(np.ones_like(f))))
        total = rolling(f)
        if method == "Mean":
            return ij.to_dtype(total / n, a.dtype)
        ss = rolling(f * f)
        v = np.maximum(0, (ss - total * total / n) / np.maximum(n - 1, 1))
        v[n <= 1] = 0
        return v.astype(np.float32)
    if method == "Median":
        m = ndi.vectorized_filter(
            a.astype(np.float32),
            np.nanmedian,
            footprint=fp,
            mode="constant",
            cval=np.nan,
            batch_memory=32 * 1024**2,
        )
        return ij.to_dtype(m, a.dtype)
    maximum = method != "Minimum"
    if fp.size < 400:
        r = (ndi.maximum_filter if maximum else ndi.minimum_filter)(a, footprint=fp, mode="nearest")
    else:

        def reducer(arr, axis):
            return (np.max if maximum else np.min)(arr, axis=axis)

        r = ndi.vectorized_filter(a, reducer, footprint=fp, mode="nearest", batch_memory=32 * 1024**2)
    return np.where(a == r, a, 0) if method == "Local maximum" else r


def volume(key, a, p, calibration):
    if key == "gaussian3d":
        block = np.stack([ij.gaussian_blur(b, p["sigma_x"], p["sigma_y"]) for b in a])
        if p["sigma_z"] <= 0:
            return block
        lines = np.ascontiguousarray(block.reshape(len(a), -1).T, dtype=np.float32)
        accuracy = 0.002 if block.dtype == np.uint8 else 0.0002
        blurred = ij.blur_lines(lines, p["sigma_z"], accuracy)
        return ij.to_dtype(blurred.T.reshape(a.shape), a.dtype)
    if key == "rank3d":
        return rank3d(a, p)
    if key == "projection":
        how = PROJECTIONS[p["method"]]
        values = stacks._project(a, how)
        return stacks._to_projection_type(values, stacks._projection_dtype(how, a.dtype))[None]
    from ij_features import features

    return features(key, a, p, calibration)
