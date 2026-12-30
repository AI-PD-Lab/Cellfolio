"""Non-destructive inpainting and patch tools on 8-bit presentation copies.

"Texture" searches for an unselected patch with the closest boundary, then
matches its low frequencies to the target using a coarse-to-fine harmonic
extension. "Heal patch" uses the user-selected offset with the same correction.
"""

from __future__ import annotations

import math
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from core import integer, finite, require

METHODS = ["Texture", "Smooth", "Biharmonic", "Nearest", "Clone patch", "Heal patch"]


def guide():
    return dict(
        methods=METHODS,
        settings="kind repair requires a mask over the area to replace. params.method defaults to Texture. Set threshold 1–255 for the boundary, guard 0–32 px to omit a border from sampled pixels, and preserveAlpha (default true). Search 8–1024 px and variant 0–12 control Texture. dx and dy are source minus destination in pixels for patch methods. Match 0–100% controls local color correction in Texture or Heal patch. Biharmonic supports up to 20,000 masked pixels.",
        disclosure="These edits synthesize or copy display pixels and must not be used as experimental evidence. Preserve the originals and disclose retouching. Pixel measurements and TIFFs exclude the repair.",
        example=dict(
            kind="repair",
            name="Local texture repair",
            params=dict(method="Texture", search=100, guard=2),
            mask=dict(
                kind="guided",
                method="Paint only",
                seeds=[dict(mode="keep", points=[[64, 68], [80, 72]], radius=8)],
            ),
        ),
    )


def resize(a, shape, method=Image.Resampling.BILINEAR):
    if a.ndim == 2:
        return np.asarray(Image.fromarray(a).resize(shape[::-1], method))
    return np.dstack([resize(plane, shape, method) for plane in np.moveaxis(a, 2, 0)])


def harmonic(data, unknown):
    """Solve a Laplace interpolation with fixed boundaries at every scale."""
    h, w = unknown.shape
    valid = (~unknown).astype("f")
    if min(h, w) < 3 or max(h, w) <= 12:
        value = np.broadcast_to(data[~unknown].mean(axis=0), data.shape).copy()
    else:
        shape = ((h + 1) // 2, (w + 1) // 2)
        weight = resize(valid, shape, Image.Resampling.BOX)
        small = resize(data * valid[..., None], shape, Image.Resampling.BOX) / np.maximum(
            weight[..., None], 1e-8
        )
        reduced = harmonic(small, weight < 1e-5)
        value = resize(reduced, (h, w))
    # Work in the smallest bounding rectangle containing the gap. Weighted
    # Jacobi sweeps damp high-frequency residuals left by prolongation.
    pos = np.nonzero(unknown)
    if not len(pos[0]):
        return data.copy()
    value[~unknown] = data[~unknown]
    for _ in range(24 if max(w, h) < 200 else 10):
        for c in range(value.shape[-1]):
            z = value[..., c]
            smooth = ndi.convolve(z, np.array([[0, 0.2, 0], [0.2, 0.2, 0.2], [0, 0.2, 0]], "f"), mode="nearest")
            z[pos] = smooth[pos]
    return value


def locate(colors, hole, distance, variant):
    """Search over translated windows. SSD uses only a rim of known pixels."""
    from scipy.signal import fftconvolve

    h, w = hole.shape
    scale = min(1.0, 520 / max(h, w))
    if scale < 1:
        small = max(2, round(h * scale)), max(2, round(w * scale))
        feature = resize(colors, small, Image.Resampling.BOX)
        bad = resize(hole.astype("f"), small, Image.Resampling.BOX) > 0
    else:
        feature = colors
        bad = hole
    if not bad.any() or bad.all():
        return None
    mh, mw = bad.shape
    rows, cols = np.nonzero(bad)
    margin = max(2, int(8 * scale))
    y = max(0, int(rows.min()) - margin)
    x = max(0, int(cols.min()) - margin)
    tile = np.s_[y : rows.max() + 1 + margin, x : cols.max() + 1 + margin]
    patch = bad[tile]
    # Require the donor patch to be wholly inside the search crop.
    if min(patch.shape) < 1 or patch.shape == bad.shape:
        return None
    weights = (ndi.binary_dilation(patch, iterations=margin) & ~patch).astype("f")
    if weights.sum() < 1:
        return None

    def correlate(a, b):
        return fftconvolve(a, b[::-1, ::-1], mode="valid")

    # Penalize donors that sample the gap itself. The leading cost term is
    # constant over all offsets and can be dropped.
    errors = correlate(np.sum(feature**2, axis=2), weights)
    for j in range(feature.shape[-1]):
        errors -= 2 * correlate(feature[..., j], feature[tile][..., j] * weights)
    v, u = np.ogrid[: errors.shape[0], : errors.shape[1]]
    dist = np.hypot((u - x) * w / mw, (v - y) * h / mh)
    errors += dist * (0.0001 * weights.sum() / max(1, distance))
    errors[(dist > distance) | (correlate(bad.astype("f"), np.ones(patch.shape, "f")) > 0.5)] = np.inf
    if not np.isfinite(errors).any():
        return None
    # Test the best positions again at full resolution, without rounding into
    # the selected area. Spread variants to avoid almost identical results.
    keep = np.minimum(errors.size, 160)
    indices = np.argpartition(errors.ravel(), keep - 1)[:keep]
    indices = indices[np.argsort(errors.ravel()[indices], kind="stable")]
    offsets = []
    yy, xx = np.nonzero(hole)
    ring = ndi.binary_dilation(hole, iterations=4) & ~hole
    j, i = np.nonzero(ring)
    if len(i) > 5000:
        sample = np.linspace(0, len(i) - 1, 5000).astype(int)
        j = j[sample]
        i = i[sample]
    for candidate in indices:
        sy, sx = np.unravel_index(candidate, errors.shape)
        if not math.isfinite(errors[sy, sx]):
            break
        dx = round((sx - x) * w / mw)
        dy = round((sy - y) * h / mh)
        if any(abs(dx - a) + abs(dy - b) < 4 for _, a, b in offsets):
            continue
        if dx + xx.min() < 0 or dx + xx.max() >= w or dy + yy.min() < 0 or dy + yy.max() >= h:
            continue
        if np.any(hole[yy + dy, xx + dx]):
            continue
        difference = colors[j, i] - colors[np.clip(j + dy, 0, h - 1), np.clip(i + dx, 0, w - 1)]
        cost = float(np.mean(difference**2)) + 0.00005 * (dx * dx + dy * dy) / distance**2
        offsets.append((cost, dx, dy))
        if len(offsets) >= 24:
            break
    if not offsets:
        return None
    return sorted(offsets)[min(len(offsets) - 1, variant)][1:]


def repair(a, mask, params):
    from photo import validate, choice, clip
    from skimage.restoration import inpaint_biharmonic

    validate(
        params, ["method", "threshold", "guard", "search", "variant", "match", "dx", "dy", "preserveAlpha"]
    )
    method = choice(params.get("method", "Texture"), METHODS)
    guard = integer(params.get("guard", 1), "Border", 0, 32)
    threshold = integer(params.get("threshold", 64), "Coverage", 1, 255) / 255
    search = integer(params.get("search", 160), "Sample range", 8, 1024)
    variant = integer(params.get("variant", 0), "Texture variant", 0, 12)
    strength = finite(params.get("match", 100), "Color match", 0, 100) / 100
    dx = integer(params.get("dx", 40), "Source X", -16384, 16384)
    dy = integer(params.get("dy", 0), "Source Y", -16384, 16384)
    alpha = params.get("preserveAlpha", True)
    require(isinstance(alpha, bool), "Choose whether to preserve transparency.")
    require(not np.isscalar(mask), "Mask the area to repair first.")
    selected = mask[..., 0] >= threshold
    if not selected.any():
        return a.copy()
    h, w = selected.shape
    rows = np.flatnonzero(selected.any(axis=1))
    cols = np.flatnonzero(selected.any(axis=0))
    pad = guard + 12
    if method == "Texture":
        pad += search
    box = np.s_[max(0, rows[0] - pad) : rows[-1] + 1 + pad, max(0, cols[0] - pad) : cols[-1] + 1 + pad]
    gap = selected[box].copy()
    if guard:
        gap = ndi.maximum_filter(gap, size=2 * guard + 1)
    require(not gap.all(), "Leave pixels around the repair or reduce the border.")
    require(gap.size <= 8_000_000 and np.count_nonzero(gap) <= 2_000_000, "Repair a smaller area at a time.")
    pixels = a[box].copy()
    if method == "Biharmonic":
        require(np.count_nonzero(gap) <= 20_000 and gap.size <= 2_000_000, "Use Smooth for larger repairs.")
        result = inpaint_biharmonic(pixels, gap, split_into_regions=True, channel_axis=-1)
    elif method == "Nearest":
        index = ndi.distance_transform_edt(gap, return_distances=False, return_indices=True)
        result = pixels[tuple(index)]
    else:
        if method == "Texture":
            offset = locate(pixels, gap, search, variant)
            # If no matching full patch fits, use the same smooth base that
            # Texture uses to match colors along the boundary.
            if offset:
                dx, dy = offset
            else:
                method = "Smooth"
        if method == "Smooth":
            result = harmonic(pixels, gap)
        else:
            y, x = box[0].start, box[1].start
            iy = np.clip(np.arange(y, y + gap.shape[0]) + dy, 0, h - 1)
            ix = np.clip(np.arange(x, x + gap.shape[1]) + dx, 0, w - 1)
            sample = a[iy[:, None], ix]
            result = sample if method == "Clone patch" else sample + strength * harmonic(pixels - sample, gap)
    out = a.copy()
    target = out[box]
    channels = 3 if alpha else 4
    active = selected[box]
    target[active, :channels] = clip(result[active, :channels])
    return out
