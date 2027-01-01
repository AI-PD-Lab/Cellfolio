"""Edit an ordered list of regions and measure a consistent set across a stack."""

from __future__ import annotations

import itertools
import math
import re
from types import SimpleNamespace
import numpy as np
from core import integer, require
from lumen.core.registry import op, Param, OpResult
from lumen.core.roi import bounding_box, translate, scale_roi
from lumen.core.measure import measure_roi
from lumen.core.ops._util import current_threshold
from pixel_ops import REGION, choice, count, number, check

ACTION = [
    "Show outlines",
    "Show numbers",
    "Show names",
    "Hide outlines",
    "Rename",
    "Update",
    "Move",
    "Scale",
    "Rotate",
    "Set group",
    "Set position",
    "Sort by name",
    "Keep only",
    "Delete",
    "Clear",
]
PLANES = ["Saved positions", "Displayed plane", "All planes", "Z slices", "Time points", "Channels"]
FORMAT = ["One row per region", "One row per plane"]


def indices_param():
    return Param(
        "indices",
        "string",
        "",
        "Region numbers",
        help="Blank selects all saved regions. Use 1,3 or 2-5 for a subset.",
    )


def selected(raw, n):
    if not raw.strip():
        require(n <= 1000, "Choose up to 1,000 saved regions.")
        return list(range(n))
    ids = []
    for part in raw.split(","):
        m = re.fullmatch(r"\s*(\d{1,5})\s*(?:-\s*(\d{1,5}))?\s*", part)
        require(m, "Choose a list of region numbers, such as 1,3-5.")
        i, j = int(m[1]), int(m[2] or m[1])
        require(
            1 <= i <= j <= n and len(ids) + j - i < 1000,
            "Choose up to 1,000 saved regions by their list numbers.",
        )
        ids.extend(range(i - 1, j))
    require(len(set(ids)) == len(ids), "Choose each region just once.")
    return ids


def name_order(r):
    # Numeric runs sort by value without treating user text as an expression.
    return [
        int(s) if i % 2 else s.casefold()
        for i, s in enumerate(re.split(r"([0-9]+)", str(r.get("name", ""))[:120]))
    ]


def position(r, display):
    linked = r.get("axes", "czt")
    values = r.get("position") or {}
    return {k: int(values[k]) if k in linked and k in values else int(getattr(display, k)) for k in "czt"}


def turn(r, degrees, ox, oy):
    # Keep a box or ellipse exact for quarter turns, sampling a tilted ellipse
    # only when a polygon really is necessary.
    angle = math.radians(degrees)
    c, s = math.cos(angle), math.sin(angle)

    def rotate(x, y):
        return [ox + c * (x - ox) - s * (y - oy), oy + s * (x - ox) + c * (y - oy)]

    kind = r["type"]
    if kind == "line":
        (x1, y1), (x2, y2) = [rotate(r["x" + k], r["y" + k]) for k in "12"]
        return dict(r, x1=x1, y1=y1, x2=x2, y2=y2)
    if kind in ("rect", "oval"):
        x, y, w, h = bounding_box(r)
        if abs(degrees / 90 - round(degrees / 90)) < 1e-12:
            cx, cy = rotate(x + w / 2, y + h / 2)
            if round(degrees / 90) % 2:
                w, h = h, w
            return dict(r, x=cx - w / 2, y=cy - h / 2, w=w, h=h)
        pts = (
            [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]
            if kind == "rect"
            else [
                (x + w / 2 + w / 2 * math.cos(u), y + h / 2 + h / 2 * math.sin(u))
                for u in np.linspace(0, 2 * math.pi, 128, endpoint=False)
            ]
        )
        r = {k: v for k, v in r.items() if k not in ("x", "y", "w", "h")}
        r["type"] = "polygon"
    else:
        pts = r["points"]
    return dict(r, points=[rotate(*pt) for pt in pts])


def geometry(raw, p, shape):
    from images import region

    action = p["action"]
    r = raw.copy()
    if r["type"] == "mask":
        require(
            action == "Move" and all(float(p[k]).is_integer() for k in ("dx", "dy")),
            "Move a pixel mask by whole pixels. For scaling or rotation use a vector region.",
        )
    if action == "Move":
        dx, dy = p["dx"], p["dy"]
        r = translate(r, int(dx) if r["type"] == "mask" else dx, int(dy) if r["type"] == "mask" else dy)
    else:
        x, y, w, h = bounding_box(r)
        ox, oy = {
            "Region center": (x + w / 2, y + h / 2),
            "Image origin": (0, 0),
            "Custom": (p.get("cx", 0), p.get("cy", 0)),
        }[p["pivot"]]
        if action == "Scale":
            r = translate(scale_roi(translate(r, -ox, -oy), p["sx"], p["sy"]), ox, oy)
        else:
            r = turn(r, p["angle"], ox, oy)
    # Clear tiny negative roundoff around the origin before strict bounds checks.
    for k in ("x", "y", "x1", "y1", "x2", "y2"):
        if k in r and abs(r[k]) < 1e-9:
            r[k] = 0
    if "points" in r:
        r["points"] = [[0 if abs(v) < 1e-9 else v for v in point] for point in r["points"]]
    image = SimpleNamespace(width=shape.get("x", 1000000), height=shape.get("y", 1000000))
    if r["type"] == "mask":
        require(
            0 <= r["x"] <= image.width - r["w"] and 0 <= r["y"] <= image.height - r["h"],
            "Keep the entire mask inside the image.",
        )
    else:
        region(r, image)
    return r


def change(rows, p, active, shape):
    """Pure list edits for both the recorder preview and the applied step."""
    action = p["action"]
    if action == "Clear":
        return []
    if action == "Sort by name":
        require(len(rows) <= 5000, "Sort at most 5,000 regions at a time.")
        return sorted(rows, key=name_order)
    ids = selected(p.get("indices", ""), len(rows))
    require(ids, "Save regions before editing the list.")
    if action == "Delete":
        require(
            p.get("indices", "").strip(),
            "Provide the region numbers to delete or use Clear for the whole list.",
        )
        erase = set(ids)
        return [r for i, r in enumerate(rows) if i not in erase]
    if action == "Keep only":
        return [rows[i] for i in ids]
    if action == "Update":
        require(active and len(ids) == 1, "Choose one saved region and draw its replacement.")
    if action == "Rename":
        label = p.get("label", "").strip()
        require(0 < len(label) <= 110 and all(ord(ch) >= 32 for ch in label), "Enter a short region name.")
    if action == "Set position":
        axes = "".join(k for k in "czt" if p.get(k, 0))
        values = {k: integer(p[k], k, 1, shape.get(k, 100000)) - 1 for k in axes}
    result = list(rows)
    require(sum(len(rows[i].get("points", [])) for i in ids) <= 200000, "Edit a smaller set of contours.")
    for ordinal, i in enumerate(ids, 1):
        r = rows[i].copy()
        if action == "Rename":
            r["name"] = label if len(ids) == 1 else f"{label} {ordinal}"
        elif action == "Update":
            r = {
                **{k: r[k] for k in ("id", "image_id", "name", "position", "axes", "color", "group") if k in r},
                **{k: v for k, v in active.items() if k not in ("id", "name", "image_id", "position", "axes")},
            }
        elif action == "Set group":
            r["group"] = integer(p["group"], "group", 0, 255)
        elif action == "Set position":
            r["axes"] = axes
            r["position"] = {k: values.get(k, 0) for k in "czt"}
        elif action in ("Move", "Scale", "Rotate"):
            r = geometry(r, p, shape)
        else:
            raise ValueError("Choose a region list action.")
        result[i] = r
    return result


def shape_of(img):
    return dict(x=img.width, y=img.height, c=img.nc, z=img.nz, t=img.nt)


@op(
    "regions.manage",
    "Manage saved regions",
    REGION,
    kind="analysis",
    scope_param=False,
    keywords=[
        "ROI Manager",
        "label regions",
        "sort",
        "rename",
        "delete",
        "update selection",
        "rotate regions",
        "overlay",
        "show all",
        "group",
    ],
    params=[
        choice("action", "Action", ACTION),
        indices_param(),
        Param("label", "string", "Region", "Name", help="Several selected regions are numbered in order."),
        count("group", "Group", 1, 0, 255),
        number("dx", "Move right (px)", 0, -1000000, 1000000),
        number("dy", "Move down (px)", 0, -1000000, 1000000),
        number("sx", "Horizontal factor", 1, 0.001, 1000),
        number("sy", "Vertical factor", 1, 0.001, 1000),
        number("angle", "Clockwise (°)", 0, -36000, 36000),
        choice("pivot", "Center", ["Region center", "Image origin", "Custom"]),
        number("cx", "Center X (px)", 0, -1000000, 1000000),
        number("cy", "Center Y (px)", 0, -1000000, 1000000),
        count("c", "Channel · 0 for all", 0, 0, 100000),
        count("z", "Slice · 0 for all", 0, 0, 100000),
        count("t", "Time · 0 for all", 0, 0, 100000),
        Param("color", "color", "#FFCC21", "Outline color"),
        number("width", "Stroke (px)", 1.5, 0.5, 20),
    ],
)
def manage(ctx, **p):
    """Adjust the region list, place labeled outlines or hide them without changing raw pixels. Update keeps the saved name and plane. A tilted oval becomes a 128-point outline."""
    img = ctx.img
    manager = ctx.session.roi_manager
    action = p["action"]
    rows = manager.rois
    if action in ACTION[:4]:
        overlay = [r for r in img.overlay if not r.get("cellfolio_manager")]
        if action != "Hide outlines":
            ids = selected(p["indices"], len(rows))
            require(ids, "Save a region before showing outlines.")
            for i in ids:
                r = rows[i]
                label = (
                    str(i + 1)
                    if action == "Show numbers"
                    else str(r.get("name", ""))
                    if action == "Show names"
                    else ""
                )
                overlay.append(
                    dict(
                        r,
                        cellfolio_manager=True,
                        label=label,
                        show_name=False,
                        position={k: v for k, v in r.get("position", {}).items() if k in r.get("axes", "czt")},
                        color=p["color"],
                        stroke_width=p["width"],
                    )
                )
        return OpResult(overlay=overlay, message=action)
    manager.rois = change(rows, p, ctx.roi, shape_of(img))
    active = None
    if ctx.roi and action in ("Rename", "Update"):
        for i in selected(p.get("indices", ""), len(rows)):
            if action == "Update":
                active = dict(manager.rois[i])
            elif ctx.roi is rows[i] or (ctx.roi.get("id") and rows[i].get("id") == ctx.roi["id"]):
                active = dict(ctx.roi, name=manager.rois[i]["name"])
    return OpResult(roi=active, message=f"{action} · {len(manager.rois)} saved regions")


def limits(img, manager, p):
    ids = selected(p.get("indices", ""), len(manager))
    require(ids, "Save regions before measuring the list.")
    d = img.display
    axis = p.get("planes", PLANES[0])
    sizes = shape_of(img)
    meaning = {"All planes": "tzc", "Z slices": "z", "Time points": "t", "Channels": "c"}.get(axis, "")
    axes = [range(sizes[k]) if k in meaning else (getattr(d, k),) for k in "tzc"]
    n = math.prod(map(len, axes))
    wide = p.get("layout", FORMAT[0]) == FORMAT[1]
    require(axis != PLANES[0] or not wide, "A row for a whole plane needs a common measurement position.")
    rows = sum(len(manager[i]["points"]) if manager[i]["type"] == "point" else 1 for i in ids)
    require(
        rows * n <= 45000 and (not wide or (rows == len(ids) and len(ids) <= 120)),
        "Choose fewer planes and regions. For multiple points use one row per region.",
    )
    work = 0
    for i in ids:
        r = manager[i]
        x, y, w, h = bounding_box(r)
        require(
            x >= -1e-6 and y >= -1e-6 and x + w <= img.width + 1e-6 and y + h <= img.height + 1e-6,
            f"Region {i + 1} is outside the current image.",
        )
        area = max(1, math.ceil(w)) * max(1, math.ceil(h))
        if r["type"] in ("polyline", "line"):
            points = r["points"] if r["type"] == "polyline" else [(r["x1"], r["y1"]), (r["x2"], r["y2"])]
            length = sum(math.dist(u, v) + 1 for u, v in itertools.pairwise(points))
            weight = max(1, math.ceil(r.get("width", 1)))
            area = max(area, math.ceil(length) * weight)
            if r["type"] == "polyline" and weight > 1:
                area = max(area, img.width * img.height)
        if r["type"] == "point":
            require(
                all(
                    0 <= math.floor(x + 0.5) < img.width and 0 <= math.floor(y + 0.5) < img.height
                    for x, y in r["points"]
                ),
                "Move each point within the image.",
            )
            area = len(r["points"])
        work += area
    require(n * work <= 120_000_000, "Choose a smaller stack window or fewer regions.")
    return ids, axes, n * work


@op(
    "regions.readout",
    "Measure a region series",
    REGION,
    kind="analysis",
    scope_param=False,
    keywords=[
        "ROI Manager",
        "multi measure",
        "signal",
        "regions",
        "time series",
        "results",
        "profile",
        "stack",
        "measure all",
    ],
    params=[
        indices_param(),
        choice("planes", "Measure", PLANES),
        choice("layout", "Results", FORMAT),
        check("append", "Append to measurements", True),
    ],
)
def readout(ctx, indices, planes, layout, append):
    """Use the measurement settings on selected regions. Follow saved planes or scan the same shapes through a stack. Wide tables number columns in the chosen order."""
    img = ctx.img
    manager = ctx.session.roi_manager.rois
    ids, axes, work = limits(img, manager, dict(indices=indices, planes=planes, layout=layout))
    session = ctx.session
    require(not session.measure_options.get("redirect"), "Choose this image for region measurements.")
    options = session.measure_options
    threshold = current_threshold(ctx)
    limit = threshold if options.get("limit_to_threshold") else None
    wanted = [v for v in session.measurements if v != "stack_position"] or ["mean"]
    saved = planes == "Saved positions"
    wide = layout == FORMAT[1]
    rows = []
    cells = 0
    for t, z, c in itertools.product(*axes):
        summary = dict(Label=img.name, Ch=c + 1, Slice=z + 1, Frame=t + 1)
        for j, i in enumerate(ids, 1):
            r = manager[i]
            q = position(r, img.display) if saved else dict(c=c, z=z, t=t)
            require(
                0 <= q["t"] < img.nt and 0 <= q["z"] < img.nz and 0 <= q["c"] < img.nc,
                f"Region {i + 1} refers to an unavailable plane.",
            )
            measurements = measure_roi(
                img,
                r,
                wanted,
                **q,
                label=r.get("name") or f"Region {i + 1}",
                options=options,
                limit_to_threshold=limit,
                threshold=threshold,
            )
            if wide:
                require(
                    len(measurements) == 1, "For a region with multiple measurements use one row per region."
                )
                for k, v in measurements[0].items():
                    if k != "Label":
                        summary[k + str(j)] = v
                require(
                    len(summary) <= 256,
                    "Choose fewer regions or use one row per region to stay within 256 columns.",
                )
            else:
                for values in measurements:
                    row = {
                        **values,
                        "Region": i + 1,
                        "Ch": q["c"] + 1,
                        "Slice": q["z"] + 1,
                        "Frame": q["t"] + 1,
                    }
                    rows.append(row)
                    cells += len(row)
        if wide:
            rows.append(summary)
            cells += len(summary)
        require(
            cells <= 1_000_000, "Use fewer planes, measurements or regions for a table under one million cells."
        )
    return OpResult(results=rows, results_replace=not append, message=f"{len(rows)} rows · {len(ids)} regions")
