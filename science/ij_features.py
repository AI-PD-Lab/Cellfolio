"""Scale-space measurements for planes and anisotropic Z series.

Coordinates and derivative orders are supplied in (X, Y, Z) order. Smooth at
the chosen physical scale by converting the kernel width on each axis into
samples. Derivatives describe intensity changes per pixel (or slice).
"""

import math
import numpy as np
from scipy import ndimage as ndi
from scipy.special import eval_hermitenorm
from core import require

RANK = {"First": 0, "Second": 1, "Third · 3D": 2}


def kernel(sigma, order, length):
    factor = 3 if order == 0 else 4 if order <= 2 else 5
    support = min(length - 1, int(factor * sigma))
    x = np.arange(-support, support + 1, dtype=float) / sigma
    g = np.exp(-x * x / 2)
    if order == 0:
        return g / g.sum()
    return (-1) ** order * eval_hermitenorm(order, x) * g / (math.sqrt(2 * math.pi) * sigma ** (order + 1))


def differentiate(block, width, orders):
    result = block.astype(np.float32, copy=False)
    for axis, (s, n) in enumerate(zip(width, orders), 1):
        dim = result.shape[-axis]
        if dim == 1:
            if n:
                return np.zeros_like(result)
            continue
        weights = kernel(s, n, dim)
        require(
            len(weights) * result.size <= 3_000_000_000, "Reduce the Gaussian scale or crop the volume first."
        )
        result = ndi.convolve1d(result, weights, axis=-axis, mode="mirror")
    return result


def eigen(images, dims, index, absolute):
    # Chunk the symmetric matrices. A full allocation at the volume limit
    # would need over a gigabyte just for the eigensolver's temporary data.
    result = np.empty(next(iter(images.values())).shape, dtype=np.float32)
    dest = result.ravel()
    for start in range(0, dest.size, 131072):
        section = slice(start, start + 131072)
        matrix = np.empty((dest[section].size, dims, dims), dtype=np.float64)
        for (i, j), v in images.items():
            matrix[:, i, j] = matrix[:, j, i] = v.reshape(-1)[section]
        values = np.linalg.eigvalsh(matrix)
        if absolute:
            values = np.sort(np.abs(values), axis=1)
        dest[section] = values[:, dims - index - 1]
    return result


def thin(magnitude, gradient):
    # Compare directional neighbors at subpixel precision without rotating
    # or resampling the source image.
    output = np.zeros_like(magnitude)
    dims = len(gradient)
    values = magnitude[0] if dims == 2 else magnitude
    coords = output[0] if dims == 2 else output
    for start in range(0, magnitude.size, 160000):
        stop = min(start + 160000, magnitude.size)
        section = slice(start, stop)
        center = np.array(np.unravel_index(np.arange(start, stop), values.shape), dtype=np.float64)
        current = values.ravel()[section]
        delta = np.stack([g.ravel()[section] for g in reversed(gradient)])
        # A 0.7-pixel step in both directions samples the immediate neighbors.
        delta *= 0.7 / np.where(current > 0, current, 1)
        keep = current > 0
        for sign in (-1, 1):
            sample = ndi.map_coordinates(values, center + sign * delta, order=1, mode="mirror")
            keep &= current > sample
        coords.ravel()[section] = np.where(keep, current, 0)
    return output


def features(key, a, p, calibration):
    dims = 2 if len(a) == 1 else 3
    units = calibration[:dims] if p["physical"] else (1,) * dims

    def widths(field):
        w = [p[field] / s for s in units]
        require(
            all(1e-5 <= s <= 1e7 for s in w), "Choose a feature scale compatible with the pixel calibration."
        )
        return w

    smooth = widths("scale")

    def derivative(*axes):
        return differentiate(a, smooth, [axes.count(i) for i in range(dims)])

    if key == "derivative":
        orders = [p["order_" + v] for v in "xyz"[:dims]]
        return differentiate(a, smooth, orders)
    if key == "laplacian":
        return sum(derivative(i, i) for i in range(dims))
    if key == "hessian":
        images = {(i, j): derivative(i, j) for i in range(dims) for j in range(i + 1)}
        return eigen(images, dims, RANK[p["eigenvalue"]], p["absolute"])
    gradient = [derivative(i) for i in range(dims)]
    if key == "edges":
        magnitude = np.sqrt(sum(np.square(g, dtype=np.float64) for g in gradient)).astype(np.float32)
        return thin(magnitude, gradient) if p["thin"] else magnitude
    require(key == "structure", "Unknown scale-space feature.")
    integration = widths("integration")
    images = {
        (i, j): differentiate(gradient[i] * gradient[j], integration, (0,) * dims)
        for i in range(dims)
        for j in range(i + 1)
    }
    return eigen(images, dims, RANK[p["eigenvalue"]], True)
