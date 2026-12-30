"""Interactive display masks from brush marks and an adjustable edge-following lasso.

Operate on the rendered input to this layer. Nothing is written into analytical
image channels. The same seed strokes are evaluated on each frame of a series.
"""

from __future__ import annotations

import math
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

from core import integer, finite, require

KINDS = ["guided", "lasso"]
METHODS = ["Graph cut", "Watershed", "Connected colors", "All matching colors", "Paint only"]
VIEWS = ["mask", "overlay", "outline", "cutout", "white", "black"]
FIELDS = [
    "seeds",
    "method",
    "edge",
    "balance",
    "holes",
    "clean",
    "smooth",
    "refine",
    "vertices",
    "snap",
    "roundness",
    "reach",
]


def guide():
    return dict(
        methods=METHODS,
        views=VIEWS,
        brush="kind guided. seeds are brush strokes with mode keep, remove or clear, points [[x,y],…] and radius in pixels. With no remove strokes, graph cut and watershed estimate background along the image boundary. Graph cut uses color, distance and edge penalties. Watershed follows contrast. Color modes compare CIELAB and alpha with the painted colors.",
        options="edge 0–100, balance −100 to 100, tolerance 0–100, holes boolean, clean minimum area in pixels, smooth 0–80 px, refine 0–64 px for edge-aware softening. Paint corrections with standard reveal and hide strokes.",
        lasso="kind lasso. Use 3–256 vertices in image pixels. snap 0–100 is edge attraction, reach is 1–256 px. If snap is zero use roundness 0–100 for a curved outline.",
        review="In process_image or read_image set showMask to the layer index and maskView to a view name. Use maskRegion true to return a thresholded mask region (maskLevel 1–255, default 128) as result.maskRegion. Using the region for measurements does not change pixel values.",
        example=dict(
            kind="guided",
            method="Graph cut",
            refine=2,
            seeds=[
                dict(mode="keep", points=[[80, 80], [88, 73]], radius=6),
                dict(mode="remove", points=[[5, 6], [150, 10]], radius=4),
            ],
        ),
    )


def working(a, maximum):
    from photo import array, as_image

    h, w = a.shape[:2]
    factor = min(1.0, math.sqrt(maximum / (w * h)), 2048 / max(w, h))
    if factor == 1:
        return a
    return array(
        as_image(a).resize((max(1, round(w * factor)), max(1, round(h * factor))), Image.Resampling.BOX)
    )


def features(a):
    from skimage.color import rgb2lab

    # Account for transparency without treating invisible RGB as an edge.
    rgb = a[..., :3] * a[..., 3:]
    return np.dstack((rgb2lab(rgb).astype("f"), a[..., 3] * 80))


def gradients(x):
    edges = np.zeros(x.shape[:2], "f")
    for band in np.moveaxis(x, 2, 0):
        v = ndi.gaussian_filter(band, 0.8)
        edges += ndi.sobel(v, axis=1) ** 2 + ndi.sobel(v, axis=0) ** 2
    return np.sqrt(edges) / 8


def seeds(size, canvas, strokes, budget):
    from photo import choice, points_of, validate

    require(isinstance(strokes, list) and len(strokes) <= 600, "Use up to 600 selection strokes.")
    w, h = size
    sx, sy = w / canvas[0], h / canvas[1]
    result = Image.new("L", size)
    draw = ImageDraw.Draw(result)
    count = 0
    for stroke in strokes:
        validate(stroke, ["points", "radius", "mode"])
        value = ["clear", "keep", "remove"].index(
            choice(stroke.get("mode", "keep"), ["clear", "keep", "remove"])
        )
        radius = finite(stroke.get("radius", 5), "Selection radius", 0.25, 2000) * min(sx, sy)
        path = [
            (min(w - 1, max(0, int(u * sx))), min(h - 1, max(0, int(v * sy))))
            for u, v in points_of(stroke, *canvas)
        ]
        count += len(path)
        require(count <= 120000, "Simplify the selection brush strokes.")
        length = sum(math.dist(p, q) for p, q in zip(path, path[1:]))
        budget[0] -= min(w * h, math.ceil((length + 2 * radius + 1) * (radius * 2 + 1)))
        require(budget[0] >= 0, "Use fewer or shorter strokes.")
        if len(path) > 1:
            draw.line(path, fill=value, width=max(1, round(radius * 2)), joint="curve")
        r = max(0, round(radius - 0.5))
        for x, y in (path[0], path[-1]):
            if not r:
                draw.point((x, y), fill=value)
            else:
                draw.ellipse((x - r, y - r, x + r, y + r), fill=value)
    return np.asarray(result)


def color_distance(x, mask):
    from scipy.spatial import cKDTree

    samples = x[mask]
    if len(samples) > 1024:
        samples = samples[np.linspace(0, len(samples) - 1, 1024).astype(int)]
    tree = cKDTree(np.unique(samples, axis=0))
    distance = tree.query(x.reshape(-1, x.shape[-1]))[0]
    return distance.reshape(mask.shape).astype("f")


def partition(x, prompt, edge, balance):
    """Minimum s-t cut with hard painted terminals and symmetric neighbor links."""
    from scipy.sparse.csgraph import maximum_flow, breadth_first_order
    from scipy.sparse import coo_matrix

    h, w = prompt.shape
    n = w * h
    ids = np.arange(n, dtype=np.int32).reshape(h, w)
    yes, no = prompt == 1, prompt == 2
    image = color_distance(x, no) - color_distance(x, yes)
    spatial = ndi.distance_transform_edt(~no) - ndi.distance_transform_edt(~yes)
    score = np.tanh(image / 20) * 2 + spatial * (1.7 / max(h, w)) + balance * 0.025
    # Positive evidence raises the penalty for being assigned to background.
    keep = np.rint(np.maximum(0, score) * 256).astype(np.int32)
    reject = np.rint(np.maximum(0, -score) * 256).astype(np.int32)
    keep[yes] = reject[no] = 1_000_000
    keep[no] = reject[yes] = 0
    index = ids.ravel()
    left = [np.full(n, n, np.int32), index]
    right = [index, np.full(n, n + 1, np.int32)]
    weights = [keep.ravel(), reject.ravel()]
    for axis in (0, 1):
        a, b = (
            [t.ravel() for t in (ids[:-1], ids[1:])]
            if axis == 0
            else [t.ravel() for t in (ids[:, :-1], ids[:, 1:])]
        )
        distance = np.sum(np.diff(x, axis=axis) ** 2, axis=2).ravel()
        attraction = math.exp(edge * 0.034 - 1.6)
        pair = np.rint(8 + 520 * attraction * np.exp(-distance / (2 * (22 - edge * 0.17) ** 2))).astype(
            np.int32
        )
        left.extend((a, b))
        right.extend((b, a))
        weights.extend((pair, pair))
    capacity = coo_matrix(
        (np.concatenate(weights), (np.concatenate(left), np.concatenate(right))), shape=(n + 2, n + 2)
    ).tocsr()
    capacity.eliminate_zeros()
    result = maximum_flow(capacity, n, n + 1)
    residual = capacity - result.flow
    residual.eliminate_zeros()
    reachable = breadth_first_order(residual, n, directed=True, return_predecessors=False)
    mask = np.zeros(n + 2, bool)
    mask[reachable] = True
    return mask[:n].reshape(h, w)


def guided(a, p, budget):
    from photo import choice
    from skimage.segmentation import watershed

    method = choice(p.get("method", METHODS[0]), METHODS)
    h, w = a.shape[:2]
    strokes = p.get("seeds", [])
    mask = seeds((w, h), (w, h), strokes, budget)
    edge = finite(p.get("edge", 60), "Edge strength", 0, 100)
    balance = finite(p.get("balance", 0), "Balance", -100, 100)
    tolerance = finite(p.get("tolerance", 18), "Color tolerance", 0, 100)
    if method == "Paint only" or not np.any(mask == 1):
        return (mask == 1).astype("f")
    small = working(a, 105000 if method == "Graph cut" else 600000)
    ny, nx = small.shape[:2]
    m = mask.copy() if (h, w) == (ny, nx) else seeds((nx, ny), (w, h), strokes, budget).copy()
    yes = m == 1
    if not yes.any():
        return (mask == 1).astype("f")
    x = features(small)
    if method in ("Graph cut", "Watershed"):
        if not np.any(m == 2):
            border = np.zeros_like(yes)
            border[[0, -1]] = True
            border[:, [0, -1]] = True
            m[border & ~yes] = 2
        if not np.any(m == 2):
            selected = yes
        elif method == "Graph cut":
            selected = partition(x, m, edge, balance)
        else:
            surface = gradients(x)
            selected = watershed(surface, m, compactness=((100 - edge) / 100) ** 2 * 0.5) == 1
    else:
        d = color_distance(x, yes)
        selected = d <= tolerance
        if np.any(m == 2):
            selected &= d < color_distance(x, m == 2)
        selected = (selected | yes) & (m != 2)
        if method == "Connected colors":
            selected = ndi.binary_propagation(yes, mask=selected, structure=np.ones((3, 3), bool))
    soft = selected.astype("f")
    if soft.shape != (h, w):
        soft = np.asarray(Image.fromarray(soft).resize((w, h), Image.Resampling.BILINEAR)).copy()
    soft[mask == 1] = 1
    soft[mask == 2] = 0
    return soft


def magnetic(a, vertices, snap, reach, budget):
    from skimage.graph import route_through_array

    layer = working(a, 1_000_000)
    h, w = a.shape[:2]
    sy, sx = layer.shape[0] / h, layer.shape[1] / w
    boundary = gradients(features(layer))
    limit = max(1, float(np.percentile(boundary, 98)))
    base = 1 + 9 * snap / 100 * (1 - np.minimum(boundary / limit, 1))
    path = []
    delta = max(1, math.ceil(reach * min(sx, sy)))

    def point(v):
        return min(layer.shape[1] - 1, round(v[0] * sx)), min(layer.shape[0] - 1, round(v[1] * sy))

    for head, tail in zip(vertices, vertices[1:] + vertices[:1]):
        x, y = point(head)
        u, v = point(tail)
        l, t = max(0, min(x, u) - delta), max(0, min(y, v) - delta)
        r, b = min(layer.shape[1], max(x, u) + delta + 1), min(layer.shape[0], max(y, v) + delta + 1)
        if x == u and y == v:
            continue
        budget[0] -= 12 * (b - t) * (r - l)
        require(budget[0] >= 0, "Use fewer or closer magnetic points.")
        i, j = np.ogrid[t:b, l:r]
        distance = np.abs((u - x) * (i - y) - (v - y) * (j - x)) / math.hypot(u - x, v - y)
        cost = base[t:b, l:r] + 4 * (distance / delta) ** 2
        track, _ = route_through_array(cost, (y - t, x - l), (v - t, u - l))
        path.extend([((px + l + 0.5) / sx, (py + t + 0.5) / sy) for py, px in track[:-1]])
    return path


def lasso(a, p, budget):
    h, w = a.shape[:2]
    raw = p.get("vertices", [])
    require(
        isinstance(raw, list) and len(raw) <= 256 and all(isinstance(v, list) and len(v) == 2 for v in raw),
        "Place up to 256 lasso points.",
    )
    pts = [(finite(x, "X", 0, w), finite(y, "Y", 0, h)) for x, y in raw]
    snap = finite(p.get("snap", 0), "Magnetic pull", 0, 100)
    smooth = finite(p.get("roundness", 0), "Curve", 0, 100) / 100
    reach = integer(p.get("reach", 16), "Edge search", 1, 256)
    if len(pts) < 3:
        return np.zeros((h, w), "f")
    if snap:
        pts = magnetic(a, pts, snap, reach, budget)
    elif smooth:
        # Closed cardinal spline, with zero tension at 100% rounding.
        knots = np.array(pts)
        tangents = (np.roll(knots, -1, axis=0) - np.roll(knots, 1, axis=0)) * smooth / 2
        poly = []
        for i, k in enumerate(knots):
            u = (i + 1) % len(knots)
            t = np.linspace(
                0, 1, min(192, max(8, math.ceil(np.linalg.norm(knots[u] - k) / 3))), endpoint=False
            )[:, None]
            poly.append(
                (1 - 3 * t**2 + 2 * t**3) * k
                + (3 * t**2 - 2 * t**3) * knots[u]
                + t * (1 - t) ** 2 * tangents[i]
                + t * t * (t - 1) * tangents[u]
            )
        pts = np.concatenate(poly)
    scale = 3 if w * h < 3_000_000 else 1
    m = Image.new("L", (w * scale, h * scale), 0)
    if len(pts) >= 3:
        ImageDraw.Draw(m).polygon([(round(x * scale), round(y * scale)) for x, y in pts], fill=255)
    if scale > 1:
        m = m.resize((w, h), Image.Resampling.BOX)
    return np.asarray(m, dtype="f") / 255


def refine(m, a, p):
    from photo import clip

    holes = p.get("holes", False)
    require(isinstance(holes, bool), "Choose whether to fill enclosed gaps.")
    clean = integer(p.get("clean", 0), "Minimum area", 0, 1_000_000)
    smooth = finite(p.get("smooth", 0), "Smooth boundary", 0, 80)
    size = integer(p.get("refine", 0), "Refinement width", 0, 64)
    if holes:
        inside = ndi.binary_fill_holes(m >= 0.5)
        m[inside] = 1
    if clean:
        cc, n = ndi.label(m >= 0.5)
        areas = np.bincount(cc.ravel(), minlength=n + 1)
        m[areas[cc] < clean] = 0
    if smooth:
        # Round corners without washing out contrast across the entire boundary.
        m = clip((ndi.gaussian_filter(m, smooth, mode="nearest") - 0.5) * max(1, smooth * 2.5) + 0.5)
    if size:
        # Guided filter on the projected local color contrast. The projection
        # follows the change in color between foreground and background marks.
        def avg(v):
            return ndi.uniform_filter(v, 2 * size + 1, mode="nearest")

        mean = avg(m)
        x = np.zeros_like(m)
        norm = np.zeros_like(m)
        for c in range(4):
            ch = a[..., c]
            projection = avg(ch * m) - avg(ch) * mean
            x += ch * projection
            norm += projection * projection
        x /= np.maximum(1e-6, np.sqrt(norm))
        del norm, projection
        # A local least-squares matte estimates fractional coverage in mixed
        # pixels. Preserve confident interiors with no nearby boundary.
        mx = avg(x)
        slope = (avg(m * x) - mx * mean) / (np.maximum(avg(x * x) - mx * mx, 0) + 0.0025)
        guided = clip(avg(slope) * x + avg(mean - slope * mx))
        uncertain = (mean > 0.0001) & (mean < 0.9999)
        m = np.where(uncertain, guided, m)
    return m.astype("f")


def compute(kind, a, p, budget):
    result = (guided if kind == "guided" else lasso)(a, p, budget)
    return refine(result, a, p)


def region(mask, level):
    from regions import MAX_RLE
    from lumen.core.roi import rle_encode
    from photo import u8

    enabled = u8(mask) >= integer(level, "Mask level", 1, 255)
    rows = np.flatnonzero(enabled.any(axis=1))
    cols = np.flatnonzero(enabled.any(axis=0))
    require(rows.size > 0, "The mask contains no selected pixels at this level.")
    x, y = int(cols[0]), int(rows[0])
    crop = enabled[y : rows[-1] + 1, x : cols[-1] + 1]
    flat = crop.ravel()
    require(
        np.count_nonzero(flat[:-1] != flat[1:]) + 2 <= MAX_RLE,
        "This mask is too detailed to store as a selection. Increase smoothing or remove small islands.",
    )
    return dict(type="mask", x=x, y=y, w=crop.shape[1], h=crop.shape[0], rle=rle_encode(crop))


def preview(a, mask, settings):
    from photo import choice, as_image

    if np.isscalar(mask):
        m = np.full(a.shape[:2], mask, dtype="f")
    else:
        m = mask[..., 0]
    view = choice(settings.get("view", "mask"), VIEWS)
    if "level" in settings:
        settings["region"] = region(m, settings["level"])
    if view == "mask":
        return as_image(m)
    alpha = m[..., None]
    rgba = a.copy()
    if view == "cutout":
        rgba[..., 3] *= m
        return as_image(rgba)
    if view in ("white", "black"):
        alpha = alpha * rgba[..., 3:]
        return as_image(rgba[..., :3] * alpha + (1 - alpha) * (view == "white"))
    rgb = rgba[..., :3] * rgba[..., 3:] + 0.93 * (1 - rgba[..., 3:])
    if view == "outline":
        boundary = ndi.morphological_gradient((m >= 0.5).astype("f"), size=3)
        return as_image(np.where(boundary[..., None] > 0, np.array([1.0, 0.71, 0.12], dtype="f"), rgb))
    coverage = (1 - alpha) * 0.58
    return as_image(rgb * (1 - coverage) + np.array([0.92, 0.1, 0.3], "f") * coverage)
