"""Cellfolio measurements and image operations in the private Lumen session.

The only operation modules used are reviewed at build time. Loading this module
does not discover third party plugins or open a Lumen application window.
"""

from __future__ import annotations

import itertools
import re
import numpy as np

from core import require
from lumen.core.registry import op, Param, OpResult
from lumen.core.roi import is_area, roi_rect_mask, rle_encode

REGION = "Analyze/Regions"


def choice(key, label, values, **extra):
    return Param(key, "choice", values[0], label, choices=values, **extra)


def check(key, label, default=False, **extra):
    return Param(key, "bool", default, label, **extra)


def number(key, label, value, lo, hi, **extra):
    return Param(key, "float", value, label, min=lo, max=hi, **extra)


def count(key, label, value, lo, hi, **extra):
    return Param(key, "int", value, label, min=lo, max=hi, **extra)


def saved():
    return [
        Param(
            "indices",
            "string",
            "",
            "Saved areas",
            help="All areas if blank. Use list numbers such as 1,3 or 2-5. The order matters for subtraction.",
        ),
        count("group", "Group · −1 for all", -1, -1, 255, advanced=True),
        check("current", "Only regions on this plane", advanced=True),
    ]


def picked(ctx, indices, group, current):
    img = ctx.img
    all_rois = ctx.session.roi_manager.rois
    if indices.strip():
        values = []
        for item in indices.split(","):
            match = re.fullmatch(r"\s*(\d{1,5})\s*(?:-\s*(\d{1,5}))?\s*", item)
            require(match, "Choose a list of region numbers, such as 1,3-5.")
            start = int(match[1])
            end = int(match[2]) if match[2] else start
            require(
                1 <= start <= end <= len(all_rois) and len(values) + end - start < 1000,
                "Check the region numbers.",
            )
            values.extend(range(start - 1, end))
        require(len(set(values)) == len(values), "Choose each region just once.")
    else:
        values = range(len(all_rois))
    result = []
    for i in values:
        roi = all_rois[i]
        if group != -1 and roi.get("group", 0) != group:
            continue
        axis = roi.get("axes", "czt")
        if current and any(
            v != getattr(img.display, k) for k, v in (roi.get("position") or {}).items() if k in axis
        ):
            continue
        if not is_area(roi):
            require(not indices.strip(), f"Region {i + 1} is not an area.")
            continue
        result.append((i + 1, roi))
    if not result and not all_rois and not indices.strip() and group == -1 and is_area(ctx.roi):
        result = [(1, ctx.roi)]
    require(0 < len(result) <= 1000, "Draw an area or select up to 1,000 saved areas.")
    return result


def area_masks(img, rois, limit=56_000_000):
    budget = limit
    for i, r in rois:
        (x, y, w, h), mask = roi_rect_mask(r, (img.height, img.width))
        require(
            0 <= x < x + w <= img.width and 0 <= y < y + h <= img.height,
            f"Region {i} is outside this image or empty.",
        )
        budget -= w * h
        require(budget >= 0, "Select fewer or smaller regions.")
        if mask is None:
            mask = np.ones((h, w), bool)
        require(mask.any(), f"Region {i} contains no pixels.")
        yield i, r, x, y, mask


def slices(x, y, m):
    return (slice(y, y + m.shape[0]), slice(x, x + m.shape[1]))


def area_scale(img):
    c = img.calibration
    return (c.pixel_width, c.pixel_height, c.unit) if c.scaled else (1, 1, "px")


def short(i, r):
    return str(i) + " · " + (r.get("name") or f"Region {i}")[:72]


def labels(title, headers, rows):
    return dict(name=title, columns=headers, rows=rows)


@op(
    "regions.combine",
    "Combine saved regions",
    REGION,
    kind="analysis",
    scope_param=False,
    keywords=[
        "boolean",
        "logic",
        "intersection",
        "union",
        "subtract",
        "difference",
        "exclusive or",
        "masks",
        "ROI Manager",
    ],
    params=[
        choice("operation", "Combine", ["Union", "Intersection", "Subtract from first", "Exclusive OR"]),
        *saved(),
        check("add", "Also save as a new region"),
        Param("label", "string", "Combined", "New name"),
    ],
)
def combine(ctx, operation, indices, group, current, add, label):
    """Combine the selected areas in the same XY coordinates. Subtraction keeps the first region minus the following regions. Original regions remain editable."""
    rois = picked(ctx, indices, group, current)
    require(len(rois) >= 2, "Save at least two areas to combine.")
    full = np.zeros((ctx.img.height, ctx.img.width), bool)
    for j, (_, _, x, y, mask) in enumerate(area_masks(ctx.img, rois)):
        loc = slices(x, y, mask)
        if not j or operation == "Union":
            full[loc] |= mask
        elif operation == "Intersection":
            part = full[loc] & mask
            full[:] = False
            full[loc] = part
        elif operation == "Exclusive OR":
            full[loc] ^= mask
        else:
            full[loc] &= ~mask
    yr = np.flatnonzero(full.any(axis=1))
    xr = np.flatnonzero(full.any(axis=0))
    require(len(xr) > 0, "The selected combination is empty.")
    x, y = int(xr[0]), int(yr[0])
    out = full[y : yr[-1] + 1, x : xr[-1] + 1]
    flat = out.ravel()
    require(
        np.count_nonzero(flat[:-1] != flat[1:]) < 179998,
        "This result is too detailed for a region. Use a label image.",
    )
    r = dict(
        type="mask",
        x=x,
        y=y,
        w=out.shape[1],
        h=out.shape[0],
        rle=rle_encode(out),
        name=label.strip()[:120] or "Combined",
    )
    return OpResult(roi=r, rois_add=[r] if add else [], message=f"{int(out.sum()):,} selected pixels")


@op(
    "regions.overlap",
    "Region distances and overlap",
    REGION,
    kind="analysis",
    scope_param=False,
    keywords=["IoU", "Dice", "Jaccard", "ROI", "centroid", "pairs", "areas"],
    params=[choice("pairs", "Compare", ["All pairs", "With first"]), *saved()],
)
def overlap(ctx, pairs, indices, group, current):
    """Compare saved areas in XY. Distances use pixel centers and spatial calibration. Overlap is the shared pixel area."""
    rois = picked(ctx, indices, group, current)
    require(len(rois) >= 2, "Save two or more areas to compare.")
    require(len(rois) <= 180 or pairs == "With first", "Compare up to 180 regions in all pairs.")
    sx, sy, unit = area_scale(ctx.img)
    shapes = []
    for i, r, x, y, m in area_masks(ctx.img, rois):
        n = m.sum()
        cx = (x + 0.5 + np.dot(np.arange(m.shape[1]), m.sum(axis=0)) / n) * sx
        cy = (y + 0.5 + np.dot(np.arange(m.shape[0]), m.sum(axis=1)) / n) * sy
        shapes.append((short(i, r), x, y, m, int(n), cx, cy))
    rows = []
    work = 120_000_000
    items = itertools.combinations(shapes, 2) if pairs == "All pairs" else ((shapes[0], b) for b in shapes[1:])
    for (a, x, y, m, n, cx, cy), (b, u, v, p, q, ux, uy) in items:
        left = max(x, u)
        top = max(y, v)
        right = min(x + m.shape[1], u + p.shape[1])
        bottom = min(y + m.shape[0], v + p.shape[0])
        same = 0
        if right > left and bottom > top:
            work -= (right - left) * (bottom - top)
            require(work >= 0, "Analyze fewer pairs.")
            same = int(
                (
                    m[top - y : bottom - y, left - x : right - x]
                    & p[top - v : bottom - v, left - u : right - u]
                ).sum()
            )
        rows.append(
            [
                a,
                b,
                np.hypot(cx - ux, cy - uy),
                n * sx * sy,
                q * sx * sy,
                same * sx * sy,
                same / n,
                same / q,
                same / (n + q - same),
                2 * same / (n + q),
            ]
        )
    return OpResult(
        table=labels(
            "Region overlap",
            [
                "First",
                "Second",
                f"Distance ({unit})",
                f"Area 1 ({unit}²)",
                f"Area 2 ({unit}²)",
                f"Shared ({unit}²)",
                "Fraction 1",
                "Fraction 2",
                "Jaccard",
                "Dice",
            ],
            rows,
        )
    )


def traces(ctx, regions, axis, measurement, normalize, n_base):
    img = ctx.img
    which = {"Time": "t", "Z slices": "z", "Channels": "c"}[axis]
    length = getattr(img, "n" + which)
    require(length > 1, "Choose an axis with at least two positions.")
    require(
        len(regions) <= 48 and length * len(regions) <= 50000,
        "Reduce the number of regions or planes for this graph.",
    )
    cal = img.calibration
    axis_label = axis
    x = np.arange(length) + 1
    if which == "t" and cal.frame_interval > 0:
        axis_label = f"Time ({cal.time_unit})"
        x = np.arange(length) * cal.frame_interval
    elif which == "z" and cal.scaled:
        axis_label = f"Z ({cal.unit})"
        x = np.arange(length) * cal.pixel_depth
    columns = []
    for i, r, l, top, m in area_masks(img, regions, 120_000_000 // length):
        y = []
        loc = slices(l, top, m)
        for k in range(length):
            plane = tuple(k if v == which else getattr(img.display, v) for v in "tzc")
            values = img.data[plane][loc][m].astype(np.float64)
            values = values[np.isfinite(values)]
            require(len(values) > 0, f"Region {i} has no finite values on plane {k + 1}.")
            y.append(
                {"Mean": np.mean, "Median": np.median, "Sum": np.sum, "Maximum": np.max}[measurement](values)
            )
        a = np.array(y)
        if normalize != "None":
            require(n_base <= length, "Choose fewer reference planes.")
            base = a[:n_base].mean()
            if normalize == "Subtract baseline":
                a = a - base
            else:
                require(abs(base) > 0, f"Region {i} has zero baseline.")
                a = a / base if normalize == "Fold change" else (a - base) / base
        columns.append(dict(name=short(i, r), values=a.tolist()))
    y_title = measurement + " intensity" if normalize == "None" else normalize
    return dict(title="Regions · " + axis, x=x.tolist(), series=columns, x_label=axis_label, y_label=y_title)


@op(
    "regions.trace",
    "Trace saved regions",
    REGION,
    kind="analysis",
    scope_param=False,
    keywords=["F/F0", "dF/F", "timeline", "z profile", "ROI Manager", "channel profile"],
    params=[
        choice("axis", "Across", ["Z slices", "Time", "Channels"]),
        choice("measurement", "Signal", ["Mean", "Median", "Sum", "Maximum"]),
        choice("normalize", "Reference", ["None", "Subtract baseline", "Fold change", "ΔF/F₀"]),
        count("n_base", "Baseline planes from start", 1, 1, 4096),
        *saved(),
    ],
)
def trace(ctx, axis, measurement, normalize, n_base, indices, group, current):
    """Plot the same areas across Z, time or channels with other axes fixed. Signals use finite raw pixels. Baseline is the mean of the first N measurements."""
    return OpResult(
        plot=traces(ctx, picked(ctx, indices, group, current), axis, measurement, normalize, n_base)
    )


@op(
    "regions.stats",
    "Measure regions by channel",
    REGION,
    kind="analysis",
    scope_param=False,
    keywords=[
        "intensity",
        "integrated density",
        "median",
        "percentiles",
        "group",
        "centroid",
        "ROI",
        "multi measure",
    ],
    params=[
        choice("channels", "Use", ["All channels", "Current channel"]),
        choice(
            "planes",
            "Measure",
            ["Current Z and time", "Saved Z and time", "All Z", "All times", "All Z and times"],
        ),
        *saved(),
    ],
)
def stats(ctx, channels, planes, indices, group, current):
    """One row per area and plane. Pixel area includes the entire mask. Signal statistics use finite raw pixels, with sample SD. Coordinates use pixel centers and the top-left origin."""
    img = ctx.img
    d = img.display
    sx, sy, unit = area_scale(img)
    rois = picked(ctx, indices, group, current)
    cs = range(img.nc) if channels == "All channels" else [d.c]
    rows = []
    work = 120_000_000
    for i, r, x, y, m in area_masks(img, rois):
        bound = lambda k: (
            r.get("position", {}).get(k, getattr(d, k))
            if planes == "Saved Z and time" and k in r.get("axes", "czt")
            else getattr(d, k)
        )
        ts = range(img.nt) if planes in ("All times", "All Z and times") else [bound("t")]
        zs = range(img.nz) if planes in ("All Z", "All Z and times") else [bound("z")]
        work -= len(ts) * len(zs) * len(cs) * m.size
        require(
            work >= 0 and len(rows) + len(ts) * len(zs) * len(cs) <= 45000, "Choose fewer regions or planes."
        )
        n = int(m.sum())
        cx = (x + 0.5 + np.dot(np.arange(m.shape[1]), m.sum(axis=0)) / n) * sx
        cy = (y + 0.5 + np.dot(np.arange(m.shape[0]), m.sum(axis=1)) / n) * sy
        for t, z, c in itertools.product(ts, zs, cs):
            require(z < img.nz and t < img.nt, "Choose regions within this stack.")
            a = img.data[t, z, c][slices(x, y, m)][m].astype(np.float64)
            a = a[np.isfinite(a)]
            values = (
                [
                    a.sum(),
                    a.mean(),
                    a.std(ddof=1) if len(a) > 1 else None,
                    *np.percentile(a, [0, 25, 50, 75, 100]),
                ]
                if len(a)
                else [None] * 8
            )
            rows.append(
                [
                    i,
                    r.get("name") or f"Region {i}",
                    r.get("group", 0),
                    t + 1,
                    z + 1,
                    c + 1,
                    d.channels[c].name,
                    n,
                    sx * sy * n,
                    cx,
                    cy,
                    len(a),
                    *values,
                ]
            )
    return OpResult(
        table=labels(
            "Region signals",
            [
                "Index",
                "Region",
                "Group",
                "Frame",
                "Slice",
                "C",
                "Channel",
                "Pixels",
                f"Area ({unit}²)",
                f"X ({unit})",
                f"Y ({unit})",
                "Finite",
                "Sum",
                "Mean",
                "SD",
                "Min",
                "Q1",
                "Median",
                "Q3",
                "Max",
            ],
            rows,
        )
    )


@op(
    "regions.bands",
    "Intensity around region edges",
    REGION,
    kind="analysis",
    scope_param=False,
    keywords=["bands", "radial", "annuli", "ring", "boundary", "distance", "mask", "background"],
    params=[
        number("width", "Band width", 2, 1e-8, 1e8),
        count("rings", "Bands on each side", 5, 1, 100),
        check("calibrated", "Use calibrated distances"),
        choice("sides", "Measure", ["Inside and outside", "Outside", "Inside"]),
        *saved(),
    ],
)
def bands(ctx, width, rings, calibrated, sides, indices, group, current):
    """Measure raw intensity in bands of the current plane. Distances are to the nearest opposite pixel center, negative inside. Each region is analyzed separately. Bands may overlap."""
    from scipy.ndimage import distance_transform_edt

    img = ctx.img
    sx, sy, unit = area_scale(img) if calibrated else (1, 1, "px")
    marginX = min(img.width, int(np.ceil(width * rings / sx)) + 1)
    marginY = min(img.height, int(np.ceil(width * rings / sy)) + 1)
    rows = []
    work = 18_000_000
    for i, r, x, y, m in area_masks(img, picked(ctx, indices, group, current)):
        l, t = max(0, x - marginX), max(0, y - marginY)
        b = min(img.height, y + m.shape[0] + marginY)
        right = min(img.width, x + m.shape[1] + marginX)
        work -= (b - t) * (right - l)
        require(work >= 0 and (b - t) * (right - l) <= 3_000_000, "Reduce the band span or region size.")
        obj = np.zeros((b - t, right - l), bool)
        obj[slices(x - l, y - t, m)] = m
        raw = img.current_plane()[t:b, l:right].astype(np.float64)
        for sign in (-1, 1):
            if (sign < 0 and sides == "Outside") or (sign > 0 and sides == "Inside"):
                continue
            zone = obj if sign < 0 else ~obj
            if sign < 0 and zone.all():
                continue
            v = zone & np.isfinite(raw)
            distances = distance_transform_edt(zone, sampling=(sy, sx))[v]
            idx = np.ceil(distances / width).clip(1, rings + 1).astype(int) - 1
            count_ = np.bincount(idx, minlength=rings)
            total = np.bincount(idx, weights=raw[v], minlength=rings)
            for k in range(rings - 1, -1, -1) if sign < 0 else range(rings):
                if not count_[k]:
                    continue
                a, bound = sorted([sign * k * width, sign * (k + 1) * width])
                rows.append(
                    [
                        i,
                        r.get("name") or f"Region {i}",
                        a,
                        bound,
                        sign * (k + 0.5) * width,
                        count_[k],
                        total[k] / count_[k],
                        total[k],
                    ]
                )
                require(len(rows) <= 50000, "Choose fewer bands or regions.")
    require(rows, "No finite pixels in the requested bands. Increase the band width.")
    return OpResult(
        table=labels(
            "Edge bands",
            [
                "Index",
                "Region",
                f"From ({unit})",
                f"To ({unit})",
                f"Distance ({unit})",
                "Pixels",
                "Mean",
                "Sum",
            ],
            rows,
        )
    )
