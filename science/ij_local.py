"""In-app adaptive thresholds and local histogram equalization."""

import numpy as np
from core import require
from ij_planes import rank


def local_mask(a, p):
    method = p["method"]
    r = p["radius"]
    v, w = p["parameter1"], p["parameter2"]
    invert = p["invert"]
    x = a.astype(np.float32)
    if method in ("Bernsen", "Contrast", "MidGrey"):
        lo = rank(x, r, "min")
        hi = rank(x, r, "max")
        middle = (hi + lo) // 2
        if method == "Bernsen":
            mask = np.where(hi - lo < int(v or 15), middle >= 128, x >= middle)
        elif method == "Contrast":
            mask = (hi - x <= x - lo) & (a != 0)
        else:
            mask = x > middle - int(v)
    elif method == "Mean":
        mask = x > rank(x, r, "mean") - int(v)
    elif method == "Median":
        mask = x > rank(a, r, "median").astype(np.float32) - int(v)
    elif method == "Otsu":
        mask = local_otsu(a, r)
    elif method in ("Niblack", "Phansalkar", "Sauvola"):
        if method == "Phansalkar":
            from lumen.core.ops._imagej import normalize_plane

            lo, hi = int(a.min()), int(a.max())
            if hi > lo:
                x = normalize_plane(a, lo, hi).astype(np.float32)
            x = x / 255
        mean = rank(x, r, "mean")
        sd = np.sqrt(rank(x, r, "variance"))
        if method == "Niblack":
            k = v or (-0.2 if invert else 0.2)
            mask = x > np.trunc(mean + k * sd - int(w))
        elif method == "Sauvola":
            mask = x > np.trunc(mean * (1 + (v or 0.5) * (sd / (w or 128) - 1)))
        else:
            mask = x > mean * (1 + 2 * np.exp(-10 * mean) + (v or 0.25) * (sd / (w or 0.5) - 1))
    else:
        raise ValueError("Unknown local threshold.")
    return (mask ^ invert).astype(np.uint8) * 255


def local_otsu(a, r):
    from skimage.filters.rank import otsu

    g = np.arange(-r, r) + 0.5
    footprint = g[:, None] * g[:, None] + g * g <= r * r
    return (a > otsu(a, footprint)) | (a == 255)


def adaptive(key, a, p):
    if key == "local":
        return local_mask(a, p)
    return clahe(a, p)


def _curves(hist, bins, limit):
    """Redistribute clipped counts over equally spaced bins and normalize the cumulative histograms."""
    # A row stops as soon as its redistributed overflow stops decreasing.
    # Each window must converge independently of its neighbors.
    active = np.arange(len(hist))
    previous = np.full(len(hist), -1)
    for _ in range(48):
        before = hist[active]
        clipped = np.minimum(before, limit[active, None])
        excess = (before - clipped).sum(axis=1)
        if not excess.any():
            break
        base, rest = np.divmod(excess, bins)
        clipped += base[:, None]
        if rest.any():
            step = (bins - 1) // np.maximum(rest, 1)
            index = np.arange(bins, dtype=np.int32) - np.floor_divide(step, 2)[:, None]
            clipped += (index >= 0) & (index % step[:, None] == 0) & (rest > 0)[:, None]
        hist[active] = clipped
        keep = (excess > 0) & (excess != previous)
        active = active[keep]
        if not active.size:
            break
        previous = excess[keep]
    s = np.cumsum(hist, axis=1, dtype=np.int32)
    lo = s[np.arange(len(s)), (s > 0).argmax(axis=1)]
    return (s - lo[:, None]).astype(np.float32) / np.maximum(1, s[:, -1] - lo).astype(np.float32)[:, None]


def _windows(q, y, centers, r, bins, slope, tiled):
    """One row of histogram windows, processed horizontally in bounded chunks."""
    h, w = q.shape
    top, bottom = max(0, y - r), min(h, y + r + 1)
    # Anchor grids can include a center outside the plane when the whole
    # image is smaller than the block. The intersection is still well-defined.
    top = min(h - 1, top)
    bottom = max(1, bottom)
    for start in range(0, len(centers), 2048):
        x = centers[start : start + 2048]
        left = np.clip(x - r, 0, w - 1)
        right = np.clip(x + r + 1, 1, w)
        first, end = int(left.min()), int(right.max())
        block = q[top:bottom, first:end]
        weights = (block + np.arange(block.shape[1], dtype=np.int32) * bins).ravel()
        hist = np.bincount(weights, minlength=block.shape[1] * bins).reshape(-1, bins)
        integral = np.empty((len(hist) + 1, bins), dtype=np.int32)
        integral[0] = 0
        np.cumsum(hist, axis=0, out=integral[1:])
        counts = integral[right - first] - integral[left - first]
        n = np.full(len(x), (2 * r + 1) ** 2) if tiled else (right - left) * (bottom - top)
        limit = np.floor(n * slope / (bins - 1) + 0.5).astype(np.int32)
        curves = _curves(counts, bins, limit)
        yield curves if tiled else curves[np.arange(len(x)), q[y, x]]


def _anchors(n, r):
    # The tiled algorithm places any partial tiles at the outer edges.
    full, extra = divmod(n, 2 * r + 1)
    edge = r + 1
    if not full:
        return np.array([edge, n - edge])
    c = edge + extra // 2 + (2 * r + 1) * np.arange(full)
    return np.unique(np.r_[edge, c, n - edge]) if extra > 1 else c


def _legs(nodes, n):
    x = np.arange(n)
    if nodes[-1] < nodes[0]:
        position = (x >= nodes[-1]).astype(float)
    else:
        position = np.interp(x, nodes, np.arange(len(nodes)))
    left = position.astype(int)
    fraction = (left + 1 - position).astype(np.float32)
    return left, np.minimum(left + 1, len(nodes) - 1), fraction


def _tiled(q, r, bins, slope):
    from functools import lru_cache

    h, w = q.shape
    xs, ys = _anchors(w, r), _anchors(h, r)
    x0, x1, u = _legs(xs, w)
    y0, y1, v = _legs(ys, h)

    @lru_cache(maxsize=2)
    def row(j):
        return np.concatenate(list(_windows(q, ys[j], xs, r, bins, slope, True)))

    out = np.empty(q.shape, dtype=np.float32)
    for i, levels in enumerate(q):

        def sample(j):
            c = row(j)
            return c[x0, levels] * u + c[x1, levels] * (1 - u)

        out[i] = sample(y0[i]) * v[i] + sample(y1[i]) * (1 - v[i])
    return out


def clahe(a, p):
    from lumen.core.threshold import to_byte_ij

    r, bins, slope = p["radius"], p["bins"], p["slope"]
    scaled, lo, hi = to_byte_ij(a)
    if lo == hi or a.min() == a.max():
        return a.copy()
    # Contrast is computed at byte resolution. For high bit depths, scale
    # the original sample by the ratio of the two display values to preserve
    # variation between samples that belonged to the same display bin.
    q = np.floor(scaled.astype(np.float32) * (bins - 1) / 255 + 0.5).astype(np.uint8)
    if p["fast"]:
        transfer = _tiled(q, r, bins, slope)
    else:
        require(
            a.size * bins <= 2_000_000_000, "Choose interpolation or use fewer histogram bins for this image."
        )
        transfer = np.empty(a.shape, np.float32)
        x = np.arange(a.shape[1])
        for y in range(len(a)):
            transfer[y] = np.concatenate(list(_windows(q, y, x, r, bins, slope, False)))
    level = np.floor(255 * transfer.clip(0, 1) + 0.5).astype(np.uint8)
    level[scaled == 0] = 0
    if p["fast"]:
        # The previous tiled implementation preserves these terminal samples.
        level[:, -1] = scaled[:, -1]
        level[-1] = scaled[-1]
    if a.dtype == np.uint8:
        return level
    ratio = np.divide(level, scaled, out=np.ones(a.shape, np.float32), where=scaled != 0, dtype=np.float32)
    out = (a.astype(np.float32) - lo) * ratio + lo
    if a.dtype == np.uint16:
        return np.clip(np.floor(out + 0.5), 0, 65535).astype(np.uint16)
    return out.astype(np.float32)
