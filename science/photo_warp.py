"""Editable display warps. Geometry is independent of scientific image pixels.
Grid pins are unit-square coordinates, brush paths are in image-edge pixels.
All deformations are composed as destination-to-source displacements, so the
layer is resampled only once, including after several interacting brushes.
"""

from __future__ import annotations

import math
import numpy as np
from scipy import ndimage as ndi

from core import finite, integer, require

TOOLS = [
    "push",
    "left",
    "right",
    "pinch",
    "expand",
    "clockwise",
    "counterclockwise",
    "turbulence",
    "smooth",
    "restore",
    "freeze",
    "thaw",
]
EDGES = {"transparent": "grid-constant", "extend": "nearest", "mirror": "reflect", "repeat": "grid-wrap"}
SAMPLING = {"nearest": 0, "linear": 1, "cubic": 3}
KINDS = ["perspective", "mesh", "pins", "liquify"]
CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]]


def catalog():
    return dict(
        methods=KINDS,
        interpolation=list(SAMPLING),
        edges=list(EDGES),
        brushes=TOOLS,
        coordinates="Pins use normalized image-edge coordinates in [−1, 2]. The frame spans [0, 0] to [1, 1]. Brush centers and radii use pixels.",
        common="Set kind to warp. In params set method, amount (0–2, default 1), edges (default transparent) and interpolation (default linear). Invert non-brush warps with inverse: true.",
        perspective="Four points, clockwise from top left. Use inverse to straighten an input quadrilateral.",
        mesh="columns and rows (2–10, default 4). Place points in row order over an equally spaced source grid. Use smooth (default true) or a piecewise linear grid.",
        pins="Up to 96 [source X, source Y, destination X, destination Y] points. The four corners stay fixed. lockEdges (boolean, default true) holds the border in place.",
        liquify="Provide up to 600 layer strokes with mode, points, radius, strength, flow and hardness. Restore relaxes earlier strokes. Freeze and thaw affect later strokes only. Use showFreeze to preview protection.",
        examples=[
            dict(
                kind="warp",
                params=dict(method="perspective", points=[[0.13, 0.08], [0.9, 0.05], [1, 0.98], [0.02, 0.92]]),
            ),
            dict(
                kind="warp",
                params=dict(
                    method="mesh",
                    columns=3,
                    rows=3,
                    points=[
                        [0, 0],
                        [0.5, 0],
                        [1, 0],
                        [0, 0.5],
                        [0.6, 0.38],
                        [1, 0.5],
                        [0, 1],
                        [0.5, 1],
                        [1, 1],
                    ],
                ),
            ),
            dict(kind="warp", params=dict(method="pins", points=[[0.5, 0.5, 0.56, 0.47]])),
            dict(
                kind="warp",
                params=dict(method="liquify"),
                strokes=[dict(mode="expand", points=[[42, 30]], radius=22, strength=0.75)],
            ),
        ],
    )


def coords(raw, size, n):
    require(
        isinstance(raw, list) and len(raw) == size and all(isinstance(p, list) and len(p) == n for p in raw),
        f"Provide {size} pins with {n} coordinates each.",
    )
    return np.array([[finite(x, "pin position", -1, 2) for x in p] for p in raw], dtype=float).reshape(size, n)


def perspective(src, dst, h, w):
    # Solve the inverse homography in normalized coordinates. A nonconvex
    # quadrilateral cannot describe one view of a flat plane.
    for p in (src, dst):
        edges = np.roll(p, -1, axis=0) - p
        x, y = edges.T
        require(
            np.min(x * np.roll(y, -1) - y * np.roll(x, -1)) > 1e-6,
            "Keep all four pins in clockwise order. Do not cross the edges.",
        )
    system = []
    for (x, y), (u, v) in zip(dst, src):
        system.extend([[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]])
    require(np.linalg.cond(system) < 1e10, "Move the perspective pins farther apart.")
    a, b, c, d, e, f, g, i = np.linalg.solve(system, src.ravel())
    x = (np.arange(w, dtype="f")[None, :] + 0.5) / w
    y = (np.arange(h, dtype="f")[:, None] + 0.5) / h
    den = g * x + i * y + 1
    require(den.min() > 1e-6 or den.max() < -1e-6, "Move the pins to avoid a vanishing line across the image.")
    return np.array([((d * x + e * y + f) / den - y) * h, ((a * x + b * y + c) / den - x) * w], dtype="f")


def mesh(src, dst, h, w, smooth):
    """Fit inverse displacements at handles and interpolate a dense field.
    Thin-plate interpolation keeps a globally affine move exactly affine.
    Linear mode fixes individual triangles. Outside their convex hull the
    nearest pin displacement extends the field for edge sampling.
    """
    from scipy.spatial import distance
    from scipy.interpolate import RBFInterpolator, LinearNDInterpolator, NearestNDInterpolator

    require(np.min(distance.pdist(dst)) > 1e-5, "Move overlapping pins apart.")
    require(np.linalg.matrix_rank(dst - dst[0]) >= 2, "The pins must span a two-dimensional area.")
    scale = np.array([w, h]) / max(w, h)
    values = (src - dst) * [w, h]
    if np.max(np.abs(values)) == 0:
        return np.zeros((2, h, w), dtype="f")
    try:
        # Keep the solve bounded even for high-resolution photomicrographs.
        ny, nx = min(h, 320), min(w, 320)
        ys = np.linspace(0.5 / h, 1 - 0.5 / h, ny)
        xs = np.linspace(0.5 / w, 1 - 0.5 / w, nx)
        sample = np.array(np.meshgrid(xs, ys)).reshape(2, -1).T
        if smooth:
            field = RBFInterpolator(dst * scale, values, kernel="thin_plate_spline")(sample * scale)
        else:
            field = LinearNDInterpolator(dst * scale, values)(sample * scale)
            invalid = ~np.isfinite(field[:, 0])
            if invalid.any():
                field[invalid] = NearestNDInterpolator(dst * scale, values)(sample[invalid] * scale)
    except (ValueError, np.linalg.LinAlgError, RuntimeError):
        raise ValueError("This grid cannot be interpolated. Separate the pins or reset the grid.") from None
    require(
        np.isfinite(field).all() and np.max(np.abs(field)) < 100 * max(h, w),
        "These pins would produce an unstable warp.",
    )
    disp = field.reshape(ny, nx, 2).transpose(2, 0, 1)[::-1].astype("f")
    if (ny, nx) != (h, w):
        disp = np.stack([ndi.zoom(v, (h / ny, w / nx), order=3 if smooth else 1, mode="nearest") for v in disp])
    return disp


def grid(method, p, h, w):
    from photo import validate

    allowed = ["points", "inverse"]
    if method == "perspective":
        src = np.array(CORNERS, dtype=float)
        dst = coords(p.get("points", CORNERS), 4, 2)
    elif method == "mesh":
        allowed += ["columns", "rows", "smooth"]
        nx = integer(p.get("columns", 4), "columns", 2, 10)
        ny = integer(p.get("rows", 4), "rows", 2, 10)
        src = np.array([[i / (nx - 1), j / (ny - 1)] for j in range(ny) for i in range(nx)])
        dst = coords(p.get("points", src.tolist()), nx * ny, 2)
    else:
        allowed += ["smooth", "lockEdges"]
        pts = p.get("points", [])
        require(isinstance(pts, list) and len(pts) <= 96, "Use up to 96 pins.")
        anchors = coords(pts, len(pts), 4)
        src = np.vstack([CORNERS, anchors[:, :2]])
        dst = np.vstack([CORNERS, anchors[:, 2:]])
    validate(p, allowed)
    require(
        isinstance(p.get("inverse", False), bool) and isinstance(p.get("smooth", True), bool),
        "Choose valid warp switches.",
    )
    if p.get("inverse"):
        src, dst = dst, src
    if method == "perspective":
        return perspective(src, dst, h, w)
    field = mesh(src, dst, h, w, p.get("smooth", True))
    if method == "pins":
        require(isinstance(p.get("lockEdges", True), bool), "Choose whether to protect the frame.")
        if p.get("lockEdges", True):
            # Feather the displacement back to zero at the frame. Stay fully
            # active at the closest interior control point.
            for axis, n in ((0, w), (1, h)):
                margin = min(
                    0.09 * n,
                    max(1, float(np.min(np.minimum(dst[4:, axis], 1 - dst[4:, axis]), initial=0.09) * n - 0.5)),
                )
                f = np.arange(n, dtype="f")
                f = np.minimum(1, np.minimum(f, n - 1 - f) / margin)
                f *= f * (3 - 2 * f)
                field *= f[None, None, :] if axis == 0 else f[None, :, None]
    return field


def samples(points, r, budget):
    # Interpolate by arc length. Two input devices sending different numbers
    # of events along the same path produce the same number of dabs.
    pts = np.array(points, dtype=float)
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]
    n = int(math.ceil(d[-1] / max(0.5, r * 0.2)))
    budget[1] -= max(1, n)
    require(budget[1] >= 0, "Shorten the stroke or increase the brush radius.")
    if n == 0:
        yield (*pts[0], 0.0, 0.0)
        return
    t = np.linspace(0, d[-1], n + 1)
    x, y = [np.interp(t, d, a) for a in pts.T]
    yield from zip(x[1:], y[1:], np.diff(x), np.diff(y))


def deform(field, lock, stroke, budget):
    from photo import validate, choice, points_of

    _, h, w = field.shape
    validate(stroke, ["points", "mode", "radius", "strength", "hardness", "flow"])
    kind = choice(stroke.get("mode", "push"), TOOLS)
    r = finite(stroke.get("radius", 30), "radius", 1, 2000)
    strength = finite(stroke.get("strength", 0.65), "strength", 0, 1)
    hardness = finite(stroke.get("hardness", 0.3), "hardness", 0, 1)
    flow = finite(stroke.get("flow", 1), "flow", 0, 1)
    points = points_of(stroke, w, h)
    for x, y, dx, dy in samples(points, r, budget):
        x1, x2 = max(0, math.floor(x - r)), min(w, math.ceil(x + r))
        y1, y2 = max(0, math.floor(y - r)), min(h, math.ceil(y + r))
        if x1 >= x2 or y1 >= y2:
            continue
        region = np.s_[y1:y2, x1:x2]
        budget[0] -= (y2 - y1) * (x2 - x1)
        require(budget[0] >= 0, "Use fewer or smaller liquify strokes.")
        X = np.arange(x1, x2, dtype="f")[None, :] + 0.5 - x
        Y = np.arange(y1, y2, dtype="f")[:, None] + 0.5 - y
        f = np.clip((1 - np.hypot(X, Y) / r) / max(0.001, 1 - hardness), 0, 1)
        amount = (f * f * (3 - 2 * f)) * flow
        if kind in ("freeze", "thaw"):
            lock[region] += ((1 if kind == "freeze" else 0) - lock[region]) * amount
            continue
        amount *= strength * (1 - lock[region])
        patch = field[:, y1:y2, x1:x2]
        if kind == "restore":
            patch *= 1 - amount
            continue
        if kind == "smooth":
            blurred = ndi.gaussian_filter(patch, (0, min(14, r * 0.15), min(14, r * 0.15)), mode="nearest")
            patch += (blurred - patch) * amount
            continue
        if kind in ("push", "left", "right"):
            if kind == "left":
                dx, dy = dy, -dx
            if kind == "right":
                dx, dy = -dy, dx
            u, v = -amount * dx, -amount * dy
        elif kind in ("pinch", "expand"):
            k = amount * (0.4 if kind == "pinch" else -0.32)
            u, v = k * X, k * Y
        elif kind in ("clockwise", "counterclockwise"):
            theta = amount * (-0.48 if kind == "clockwise" else 0.48)
            c, s = np.cos(theta) - 1, np.sin(theta)
            u, v = c * X - s * Y, s * X + c * Y
        else:
            u = amount * (r * 0.1) * np.sin(11 * Y / r + 4 * X / r)
            v = amount * (r * 0.1) * np.cos(8 * X / r - 5 * Y / r)
        # Backwards composition. Work on the local patch but sample the
        # previous full field, including deformations from earlier strokes.
        coord = [Y + y - 0.5 + v, X + x - 0.5 + u]
        for c, delta in enumerate((v, u)):
            patch[c] = delta + ndi.map_coordinates(field[c], coord, order=1, mode="nearest", prefilter=False)


def liquid(strokes, h, w, budget):
    require(isinstance(strokes, list) and len(strokes) <= 600, "Use up to 600 strokes in a liquify layer.")
    cost = [budget[0], 20000]
    disp = np.zeros((2, h, w), dtype="f")
    frozen = np.zeros((h, w), dtype="f")
    for stroke in strokes:
        deform(disp, frozen, stroke, cost)
    budget[0] = cost[0]
    return disp, frozen


def remap(image, disp, mode="grid-constant", order=1):
    """Sample premultiplied RGBA to prevent halos at transparent boundaries."""
    h, w, _ = image.shape
    if not np.any(disp):
        return image.copy()
    disp[0] += np.arange(h, dtype="f")[:, None]
    disp[1] += np.arange(w, dtype="f")[None, :]
    result = np.empty_like(image)
    for i in (3, 0, 1, 2):
        v = image[..., i]
        if i != 3:
            v = v * image[..., 3]
        ndi.map_coordinates(v, disp, output=result[..., i], order=order, mode=mode, prefilter=order > 1)
    result[..., :3] /= np.maximum(1e-7, result[..., 3:])
    np.clip(result, 0, 1, out=result)
    return result


def apply(a, layer, budget, preview=False):
    from photo import choice

    h, w = a.shape[:2]
    raw = layer.get("params", {})
    require(isinstance(raw, dict), "Choose a warp type.")
    p = raw.copy()
    method = choice(p.pop("method", "perspective"), KINDS)
    amount = finite(p.pop("amount", 1), "Amount", 0, 2)
    mode = EDGES[choice(p.pop("edges", "transparent"), EDGES)]
    order = SAMPLING[choice(p.pop("interpolation", "linear"), SAMPLING)]
    require(not preview or method == "liquify", "Select a liquify layer for the frozen-area preview.")
    if method == "liquify":
        require(not p, "Choose liquify brush settings on each stroke.")
        d, lock = liquid(layer.get("strokes", []), h, w, budget)
    else:
        require(not layer.get("strokes"), "Use brush strokes only in liquify mode.")
        d = grid(method, p, h, w)
    d *= amount
    out = remap(a, d, mode, order)
    if preview:
        out[..., :3] += (np.array([0.78, 0.17, 0.45], dtype="f") - out[..., :3]) * lock[..., None] * 0.67
        out[..., 3] = np.maximum(out[..., 3], lock * 0.75)
    return out
