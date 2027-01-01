"""Calibrated manual annotations that remain separate from image samples."""

from __future__ import annotations

import json
import math
import re
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict

from defusedxml.ElementTree import fromstring
import numpy as np
from PIL import Image, ImageDraw
from lumen.core.registry import op, OpResult, Param
from core import integer, finite, require
from pixel_ops import choice, count, number, check
from sequence import file

KEY = "cellfolio.markers.v1"
COLORS = ["#27d6b3", "#ff695f", "#ffdb5b", "#689cff", "#ce82fa", "#ff97ce", "#99de52", "#ff9451"]
TYPES = {
    "point": (1, 1),
    "line": (2, 2),
    "angle": (3, 3),
    "path": (2, 3000),
    "area": (3, 3000),
    "circle": (2, 2),
}
GUIDE = {
    "marks": "Array of mark objects, JSON text, or Fiji Cell Counter XML. X and Y in pixels from the top left. The first pixel center is 0.5, 0.5. Indices c, z and t start at 0 and default to the active plane.",
    "types": "point, line, angle (middle point is vertex), path, area (closed polygon), circle (center and edge, a circle in pixel coordinates).",
    "examples": [
        {
            "type": "point",
            "name": "Group A",
            "color": COLORS[0],
            "points": [[12.5, 10.5]],
            "t": 0,
            "z": 0,
            "c": 0,
        },
        {"type": "point", "name": "Group B", "color": COLORS[1], "points": [[18.5, 20.5]]},
        {"type": "line", "name": "Width", "points": [[5, 7], [20, 12]]},
        {"type": "angle", "name": "Angle", "points": [[5, 7], [20, 12], [23, 4]]},
    ],
    "files": "counter_xml includes point marks only. marks_json preserves exact coordinates for all annotations. Reapply the same marks to remeasure calibrated geometry.",
}


def title(raw):
    require(
        isinstance(raw, str) and 0 < len(raw.strip()) <= 100 and not re.search(r"[\x00-\x1f]", raw),
        "Use a group name of 1–100 characters.",
    )
    return raw.strip()


def read_counter(img, text):
    try:
        root = fromstring(text.encode("utf-8"), forbid_dtd=True, forbid_entities=True, forbid_external=True)
    except Exception:
        raise ValueError("Check the Cell Counter XML. Only plain marker files are supported.") from None
    require(root.tag == "CellCounter_Marker_File", "Expected Fiji Cell Counter XML.")
    scale = 1 if img.rgb else img.nc
    values = []
    groups = set()
    for entry in root.findall("Marker_Data/Marker_Type"):
        index = integer(entry.findtext("Type"), "Counter type", 1, 10000)
        name = title(entry.findtext("Name") or f"Type {index}")
        if name in groups:
            name = f"{name[:90]} {index}"
        groups.add(name)
        for el in entry.findall("Marker"):
            x = integer(el.findtext("MarkerX"), "Marker X", 0, img.width - 1) + 0.5
            y = integer(el.findtext("MarkerY"), "Marker Y", 0, img.height - 1) + 0.5
            at = integer(el.findtext("MarkerZ"), "Stack position", 1, scale * img.nz * img.nt) - 1
            rest, c = divmod(at, scale)
            t, z = divmod(rest, img.nz)
            values.append(
                dict(
                    name=name,
                    color=COLORS[(index - 1) % len(COLORS)],
                    type="point",
                    points=[[x, y]],
                    t=t,
                    z=z,
                    c=c,
                )
            )
            require(len(values) <= 5000, "Import up to 5,000 points.")
    return values


def parse(img, raw):
    from images import fields

    if str(raw).lstrip("\ufeff \r\n\t").startswith("<"):
        items = read_counter(img, raw)
    else:
        try:
            items = json.loads(raw)
        except Exception:
            raise ValueError("Supply the list of marks or a Cell Counter marker file.") from None
    require(isinstance(items, list) and 1 <= len(items) <= 5000, "Create between 1 and 5,000 marks.")
    groups = {}
    points_total = 0
    data = []
    for item in items:
        fields(item, {"name", "type", "color", "points", "c", "z", "t"})
        k = item.get("type", "point")
        require(isinstance(k, str) and k in TYPES, "Choose a point, line, angle, path, area or circle.")
        name = title(item.get("name", "Type 1"))
        color = item.get("color", groups.get(name, COLORS[len(groups) % len(COLORS)]))
        require(
            isinstance(color, str) and re.fullmatch(r"#[a-fA-F0-9]{6}", color), "Use a hex color for the group."
        )
        require(groups.get(name, color).lower() == color.lower(), "Choose a single color per group.")
        groups[name] = color
        require(len(groups) <= 64, "Use up to 64 counter groups.")
        pts = item.get("points")
        lo, hi = TYPES[k]
        require(
            isinstance(pts, list)
            and lo <= len(pts) <= hi
            and all(isinstance(p, list) and len(p) == 2 for p in pts),
            "Check the number of points in the " + k + ".",
        )
        values = [[finite(x, "X", 0, img.width), finite(y, "Y", 0, img.height)] for x, y in pts]
        points_total += len(values)
        require(points_total <= 40000, "Use fewer than 40,000 vertices.")
        position = {
            a: integer(item.get(a, getattr(img.display, a)), a, 0, getattr(img, "n" + a) - 1) for a in "czt"
        }
        data.append(dict(type=k, name=name, color=color, points=values, **position))
    return data


def metric(img, m):
    kind = m["type"]
    a = img.calibration
    pw, ph = a.pixel_width, a.pixel_height
    pts = np.asarray(m["points"], float)
    xy = pts * np.array([pw, ph])
    seg = np.diff(xy, axis=0)
    lengths = np.linalg.norm(seg, axis=1)
    if kind == "point":
        return None, None, None
    length = float(lengths.sum())
    require(length > 0, "Separate the ends of the measurement.")
    if kind == "angle":
        require(np.all(lengths > 0), "Mark three points to measure the angle.")
        cosine = np.dot(-seg[0], seg[1]) / np.prod(lengths)
        return length, None, float(np.degrees(np.arccos(np.clip(cosine, -1, 1))))
    if kind == "area":
        x, y = xy.T
        area = abs(float(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1)))) / 2
        require(area > 0, "Draw a polygon with a nonzero area.")
        return float(length + np.linalg.norm(xy[0] - xy[-1])), area, None
    if kind == "circle":
        from scipy.special import ellipe

        r = np.linalg.norm(pts[1] - pts[0])
        b, c = sorted([r * pw, r * ph])
        # Unequal pixel spacings turn a pixel circle into a physical ellipse.
        return float(4 * c * ellipe(1 - (b / c) ** 2)), float(np.pi * b * c), None
    return length, None, None


def saved(m):
    pos = {k: m[k] for k in "czt"}
    attr = dict(name=m["name"], position=pos, color=m["color"], axes="czt")
    pts = m["points"]
    if m["type"] == "circle":
        (x, y), (a, b) = pts
        r = math.hypot(a - x, b - y)
        return dict(type="oval", x=x - r, y=y - r, w=r * 2, h=r * 2, **attr)
    return dict(
        type={"point": "point", "area": "polygon"}.get(m["type"], "polyline"), points=pts, width=1, **attr
    )


def unit(img):
    return img.calibration.unit if img.calibration.scaled else "px"


@op(
    "measure.mark",
    "Cell counter and rulers",
    "Analyze/Manual measurements",
    kind="analysis",
    roi_aware=False,
    keywords=[
        "Fiji",
        "Cell Counter",
        "count cells",
        "points",
        "angle",
        "caliper",
        "measure length",
        "distance",
        "polyline",
        "circle",
        "area",
        "diameter",
        "polygon",
        "manual annotation",
        "marker",
        "categories",
    ],
    params=[
        Param(
            "marks",
            "text",
            "[]",
            "Marks",
            help="Mark points by group, measure an angle, or trace lengths and areas. Also accepts Cell Counter XML.",
        ),
        choice("symbol", "Point style", ["Ring", "Dot", "Cross", "Box"]),
        choice("labels", "Point labels", ["Number in group", "Group name", "Group and number", "None"]),
        number("radius", "Point radius (px)", 4, 1, 100),
        number("stroke", "Stroke width (px)", 1.5, 0.25, 20, step=0.25),
        count("text_size", "Label size (px)", 11, 5, 120),
        count("digits", "Decimal places", 2, 0, 6),
        check("measurements", "Show measured values", True),
        check("overlay", "Show on image", True),
        check("all_planes", "Draw marks on every plane", False, advanced=True),
        check("regions", "Add marks to saved regions", False, advanced=True),
    ],
)
def mark(
    ctx, marks, symbol, labels, radius, stroke, text_size, digits, measurements, overlay, all_planes, regions
):
    """Count by category or measure calibrated segments, angles and areas. Points record all channels at their pixel. Coordinates are image coordinates, starting at the upper left. Circle radius is set in image pixels."""
    img = ctx.img
    data = parse(img, marks)
    a = img.calibration
    units = unit(img)
    total = Counter()
    counts = Counter()
    rows = []
    values = []
    records = []
    rois = []
    for i, m in enumerate(data):
        t, z, c = (m[k] for k in "tzc")
        x, y = m["points"][0]
        if m["type"] == "point":
            name = m["name"]
            total[name] += 1
            counts[t, z, c, name] += 1
            n = total[name]
            px = img.data[t, z, :, min(int(y), img.height - 1), min(int(x), img.width - 1)]
            values.append(
                [name, n, t + 1, z + 1, c + 1, x, y, x * a.pixel_width, y * a.pixel_height, *px.tolist()]
            )
            text = {
                "Number in group": str(n),
                "Group name": name,
                "Group and number": f"{name} {n}",
                "None": "",
            }[labels]
        else:
            length, area, angle = metric(img, m)
            ex, ey = m["points"][-1]
            rows.append([i + 1, m["name"], m["type"], t + 1, z + 1, c + 1, x, y, ex, ey, length, area, angle])
            value, suffix = (
                (angle, "°")
                if angle is not None
                else (area, f" {units}²")
                if area is not None
                else (length, f" {units}")
            )
            text = f"{value:.{digits}f}{suffix}" if measurements else ""
        records.append(dict(**m, text=text))
        if regions:
            roi = saved(m)
            if roi["type"] == "oval":
                require(
                    roi["x"] >= 0
                    and roi["y"] >= 0
                    and roi["x"] + roi["w"] <= img.width
                    and roi["y"] + roi["h"] <= img.height,
                    "Keep circles inside the image to save them as regions.",
                )
            rois.append(roi)
    require(not regions or len(rois) + len(ctx.session.roi_manager.rois) <= 1000, "Save up to 1,000 regions.")
    tables = ctx.session.tables
    drawn = [o for o in img.overlay if o.get("type") != KEY]
    if overlay:
        drawn.append(
            {
                "type": KEY,
                "records": records,
                "symbol": symbol,
                "radius": radius,
                "stroke": stroke,
                "text_size": text_size,
                "all": all_planes,
                "name": "Counters and measurements",
            }
        )
    ctx.session.settings.setdefault(KEY, {})[img.id] = data
    for name in ("Count by group", "Count by plane", "Spot values", "Rulers"):
        tables.pop(name, None)
    if total:
        denom = sum(total.values())
        tables["Spot values"] = dict(
            columns=[
                "Group",
                "Number",
                "Frame",
                "Slice",
                "Channel",
                "X (px)",
                "Y (px)",
                f"X ({units})" if units != "px" else "X",
                f"Y ({units})" if units != "px" else "Y",
                *[f"Channel {j + 1} value" for j in range(img.nc)],
            ],
            rows=values,
        )
        planes = sorted({key[:3] for key in counts})
        require(len(planes) * len(total) <= 120000, "Select fewer planes or groups.")
        tables["Count by plane"] = dict(
            columns=["Frame", "Slice", "Channel", *total],
            rows=[[t + 1, z + 1, c + 1, *[counts[t, z, c, name] for name in total]] for t, z, c in planes],
        )
        tables["Count by group"] = dict(
            columns=["Group", "Count", "Percent"],
            rows=[[name, n, 100 * n / denom] for name, n in total.items()],
        )
    if rows:
        tables["Rulers"] = dict(
            columns=[
                "Mark",
                "Group",
                "Type",
                "Frame",
                "Slice",
                "Channel",
                "From X (px)",
                "From Y (px)",
                "To X (px)",
                "To Y (px)",
                f"Length ({units})",
                f"Area ({units}²)",
                "Angle (°)",
            ],
            rows=rows,
        )
    return OpResult(
        overlay=drawn,
        rois_add=rois,
        message=f"{len(values)} points in {len(total)} groups · {len(rows)} measurements.",
    )


def current(session, img):
    return session.settings.get(KEY, {}).get(img.id, [])


@op(
    "measure.neighbors",
    "Distances between counted points",
    "Analyze/Manual measurements",
    kind="analysis",
    roi_aware=False,
    keywords=[
        "Fiji",
        "counter",
        "point cloud",
        "k nearest neighbors",
        "neighbor density",
        "nearest neighbour",
        "spatial distances",
        "points",
        "distance",
    ],
    params=[
        Param(
            "source_group", "string", "", "Measure from", help="Group name. Leave empty to include all groups."
        ),
        Param("target_group", "string", "", "Measure to", help="Group name. Leave empty for any neighbor."),
        choice("dimension", "Distance", ["XY · same slice", "XYZ · across slices"]),
        check("match_channel", "Only within the same channel", True),
        count("rank", "Neighbor rank", 1, 1, 100),
        number(
            "radius",
            "Count neighbors within",
            10,
            0,
            1e9,
            step=0.1,
            help="In calibrated units or pixels when uncalibrated.",
        ),
        count("bins", "Histogram bins", 15, 2, 200, advanced=True),
    ],
)
def neighbors(ctx, source_group, target_group, dimension, match_channel, rank, radius, bins):
    """Measure from counted spots to the nearest or kth closest other spot in the same frame. Report the count within a radius, excluding self. Points near the image boundary can have fewer observable neighbors."""
    from scipy.spatial import cKDTree

    img = ctx.img
    a = img.calibration
    mode3 = dimension.startswith("XYZ")
    data = current(ctx.session, img)
    require(data, "Use Cell counter and rulers on this image first.")
    groups = defaultdict(list)
    for i, m in enumerate(data):
        if m["type"] != "point":
            continue
        groups[(m["t"], m["c"] if match_channel else None, m["z"] if not mode3 else None)].append(i)

    def coord(m):
        x, y = m["points"][0]
        return [x * a.pixel_width, y * a.pixel_height, m["z"] * a.pixel_depth]

    rows = []
    distances = []
    for group in groups.values():
        inputs = [i for i in group if not source_group.strip() or data[i]["name"] == source_group.strip()]
        other = [i for i in group if not target_group.strip() or data[i]["name"] == target_group.strip()]
        targets = set(other)
        if not inputs:
            continue
        if other:
            tree = cKDTree([coord(data[i]) for i in other])
            points = [coord(data[i]) for i in inputs]
            d, ids = tree.query(points, k=rank + 1)
            totals = tree.query_ball_point(points, radius, return_length=True)
        for k, i in enumerate(inputs):
            m = data[i]
            found = None
            n = 0
            if other:
                n = int(totals[k]) - int(i in targets)
                pairs = [(float(v), other[j]) for v, j in zip(d[k], ids[k]) if j < len(other) and i != other[j]]
                if len(pairs) >= rank:
                    found = pairs[rank - 1]
                    distances.append(found[0])
            rows.append(
                [
                    i + 1,
                    m["name"],
                    m["t"] + 1,
                    m["z"] + 1,
                    m["c"] + 1,
                    rank,
                    found[1] + 1 if found else None,
                    data[found[1]]["name"] if found else None,
                    found[0] if found else None,
                    n,
                ]
            )
    require(rows, "Choose a source group with counted points.")
    require(distances, "No neighbors matched. Check groups, channels, neighbor rank and planes.")
    units = unit(img)
    total = len(distances)
    summary = [
        total,
        len(rows) - total,
        float(np.mean(distances)),
        float(np.std(distances, ddof=1)) if total > 1 else None,
        *np.percentile(distances, [25, 50, 75]).tolist(),
    ]
    ctx.session.tables["Neighbor summary"] = dict(
        columns=["Matched", "Unmatched", "Mean", "SD", "Q1", "Median", "Q3"], rows=[summary]
    )
    table = dict(
        name="Neighbor distances",
        columns=[
            "From mark",
            "From group",
            "Frame",
            "Slice",
            "Channel",
            "Rank",
            "To mark",
            "To group",
            f"Distance ({units})",
            f"Within {radius:g} {units}",
        ],
        rows=rows,
    )
    hist, edges = np.histogram(distances, bins=bins)
    return OpResult(
        table=table,
        histogram={
            "title": "Distribution of neighbor distances",
            "edges": edges.tolist(),
            "counts": hist.tolist(),
            "axis": f"Distance ({units})",
        },
        message=f"{total} of {len(rows)} points matched · median {summary[-2]:.4g} {units}.",
    )


def export(session, img, kind):
    data = current(session, img)
    require(data, "Count or measure on the active image first.")
    if kind == "marks_json":
        return dict(
            **file(
                json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode(), "application/json", "json"
            ),
            basename="marks",
        )
    points = [p for p in data if p["type"] == "point"]
    require(points, "Add counted points before exporting a Cell Counter marker file.")
    root = ET.Element("CellCounter_Marker_File")
    info = ET.SubElement(root, "Image_Properties")
    ET.SubElement(info, "Image_Filename").text = "image.tif"
    entries = ET.SubElement(root, "Marker_Data")
    ET.SubElement(entries, "Current_Type").text = "0"
    by_name = defaultdict(list)
    for m in points:
        by_name[m["name"]].append(m)
    for index, (name, values) in enumerate(by_name.items(), 1):
        group = ET.SubElement(entries, "Marker_Type")
        ET.SubElement(group, "Type").text = str(index)
        ET.SubElement(group, "Name").text = name
        for m in values:
            p = ET.SubElement(group, "Marker")
            x, y = m["points"][0]
            z = m["z"] + img.nz * m["t"]
            if not img.rgb:
                z = z * img.nc + m["c"]
            for key, number in zip("XYZ", [min(img.width - 1, int(x)), min(img.height - 1, int(y)), z + 1]):
                ET.SubElement(p, "Marker" + key).text = str(number)
    ET.indent(root)
    return dict(
        **file(ET.tostring(root, encoding="utf-8", xml_declaration=True), "application/xml", "xml"),
        basename="CellCounter",
    )


def on_plane(m, layer, img):
    d = img.display
    return layer["all"] or (
        m["t"] == d.t and m["z"] == d.z and (d.mode == "composite" or img.rgb or m["c"] == d.c)
    )


def draw_group(draw, layer, img, f):
    """Share symbol geometry with the figure's editable vector output."""
    from lumen.core.overlay_render import _font

    w, h = img.width, img.height
    width = max(1, round(layer["stroke"] * f))
    r = layer["radius"] * f
    font = _font(max(1, layer["text_size"] * f))
    for m in layer["records"]:
        if not on_plane(m, layer, img):
            continue
        pts = [(x * f, y * f) for x, y in m["points"]]
        x, y = pts[0]
        color = m["color"]
        if m["type"] == "point":
            box = [x - r, y - r, x + r, y + r]
            symbol = layer["symbol"]
            if symbol == "Cross":
                draw.line((x - r, y, x + r, y), fill=color, width=width)
                draw.line((x, y - r, x, y + r), fill=color, width=width)
            elif symbol == "Box":
                draw.rectangle(box, outline=color, width=width)
            elif symbol == "Dot":
                draw.ellipse(box, fill=color)
            else:
                draw.ellipse(box, outline=color, width=width)
            x += r + 2 * f
            y -= r
        elif m["type"] == "circle":
            radius = math.dist(pts[0], pts[1])
            draw.ellipse([x - radius, y - radius, x + radius, y + radius], outline=color, width=width)
            y += radius + 3 * f
        else:
            draw.line(pts + ([pts[0]] if m["type"] == "area" else []), fill=color, width=width, joint="curve")
            if m["type"] == "angle":
                x, y = pts[1]
            else:
                x, y = np.mean(pts, axis=0)
            y += 3 * f
            k = max(1.5 * f, width)
            for a, b in (pts[0], pts[-1]):
                draw.ellipse([a - k, b - k, a + k, b + k], fill=color)
        if m["text"]:
            l, t, a, b = draw.textbbox((0, 0), m["text"], font=font)
            x = max(2 * f - l, min(x, w * f - a - 2 * f))
            y = max(2 * f - t, min(y, h * f - b - 2 * f))
            draw.text((x, y), m["text"], fill=color, font=font, stroke_width=f, stroke_fill="#14192e")


def burn(image, img):
    for layer in img.overlay:
        if layer.get("type") != KEY or layer.get("cf_hidden"):
            continue
        # Supersample small views, but never allocate a full-resolution
        # temporary image larger than the original plane budget.
        f = 2 if image.width * image.height <= 4_000_000 else 1
        data = Image.new("RGBA", (image.width * f, image.height * f))
        draw = ImageDraw.Draw(data)
        draw_group(draw, layer, img, f)
        if f > 1:
            data = data.resize(image.size, Image.Resampling.LANCZOS)
        image = Image.alpha_composite(image.convert("RGBA"), data)
    return image
