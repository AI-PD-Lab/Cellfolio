"""Import display values from native DrawingML tables and cached chart series.

A chart can reference an external workbook. Only the values already stored in
the chart itself are available here and no spreadsheet code is evaluated.
"""

from __future__ import annotations

import math
import re

from core import require
from slide_styles import (
    attr,
    clamp,
    clean,
    find,
    first,
    flag,
    numeric,
    paint,
    tag,
    text_info,
)


def letter(n):
    code = ""
    while n >= 0:
        q, r = divmod(n, 26)
        code = chr(65 + r) + code
        n = q - 1
    return code


def import_table(slide, table, box):
    rows = table.findall("{*}tr")
    cols = table.findall("{*}tblGrid/{*}gridCol")
    h, w = len(rows), len(cols)
    require(
        1 <= h <= 120 and 1 <= w <= 40 and w * h <= 2400,
        "Simplify the PowerPoint table to at most 120 rows, 40 columns and 2,400 cells.",
    )
    header = find(table, "tblPr")
    spec = {
        "title": "Table",
        "theme": "cloud",
        "head": int(flag(attr(header, "firstRow"))),
        "stub": int(flag(attr(header, "firstCol"))),
        "foot": int(h > 1 and flag(attr(header, "lastRow"))),
        "band": flag(attr(header, "bandRow")),
        "lines": "grid",
        "rows": [],
        "widths": [],
        "heights": [],
        "merges": [],
        "styles": {},
    }
    z = slide.zoom
    for column in cols:
        spec["widths"].append(clamp(numeric(column.get("w"), 128 / z) * z, 4, 5000))
    total = 0
    covered = set()
    for r, row in enumerate(rows):
        spec["heights"].append(clamp(numeric(row.get("h"), 40 / z) * z, 4, 5000))
        cells = row.findall("{*}tc")
        require(len(cells) == w, "Check the number of columns in each PowerPoint table row.")
        line = []
        for c, cell in enumerate(cells):
            key = letter(c) + str(r + 1)
            pr = find(cell, "tcPr")
            body = find(cell, "txBody")
            info = text_info(slide, [body], "", [], None) if body is not None else None
            value = info["text"] if info else ""
            total += len(value)
            require(total <= 160000, "Use less text in the PowerPoint table.")
            line.append(value)
            if (r, c) not in covered:
                a = int(numeric(cell.get("rowSpan"), 1))
                b = int(numeric(cell.get("gridSpan"), 1))
                if a > 1 or b > 1:
                    require(
                        a >= 1 and b >= 1 and r + a <= h and c + b <= w,
                        "A merged cell extends outside its table.",
                    )
                    region = {(y, x) for y in range(r, r + a) for x in range(c, c + b)}
                    require(not region.intersection(covered), "Two table merges overlap.")
                    covered.update(region)
                    spec["merges"].append([r, c, r + a - 1, c + b - 1])
            style = {}
            if info:
                style.update(
                    fs=clamp(info["fs"], 3, 200),
                    ink=info["color"],
                    align=info["align"],
                    font=info["typeset"]["font"],
                    bold=info.get("bold", False),
                    italic=info.get("italic", False),
                    underline=info.get("underline", False),
                )
                if len(info["runs"]) > 1 or info["typeset"].get("marks"):
                    slide.warn("Mixed formats in a table cell use the first text style.")
            if pr is not None:
                style["vertical"] = {"ctr": "middle", "b": "bottom"}.get(pr.get("anchor"), "top")
                margins = [
                    numeric(pr.get(i)) * z for i in ("marL", "marT", "marR", "marB") if pr.get(i) is not None
                ]
                if margins:
                    style["pad"] = clamp(min(margins), 0, 200)
                fill = paint(slide, [pr])
                if fill:
                    style["fill"] = fill[0] if fill[1] else "none"
                elif find(pr, "noFill") is not None:
                    style["fill"] = "none"
                for side in ("left", "right", "top", "bottom"):
                    line_props = find(pr, "ln" + side[0].upper())
                    if line_props is None:
                        continue
                    color = paint(slide, [line_props], ("#192e49", 1))
                    weight = clamp(numeric(line_props.get("w"), 12700) * z, 0, 20) if color else 0
                    dash = attr(find(line_props, "prstDash"), "val", "solid")
                    style[side] = {
                        "width": weight,
                        "color": color[0] if color else "#ffffff",
                        "dash": "solid" if dash == "solid" else "dot" if dash in ("dot", "sysDot") else "dash",
                    }
            spec["styles"][key] = style
        spec["rows"].append(line)
    if find(header, "tableStyleId") is not None:
        slide.warn("Table theme defaults use a Cellfolio style. Explicit cell colors and borders are retained.")
    return dict(**box, kind="table", table=spec)


def read_text(node, default=""):
    if node is None:
        return default
    value = "".join(c.text or "" for c in node.iter() if tag(c) in ("t", "v"))
    return clean(value).strip()[:100] or default


def cached(node, numbers=True):
    points = {}
    if node is None:
        return points
    for point in node.iter():
        if tag(point) != "pt":
            continue
        pos = point.get("idx", "")
        require(
            pos.isascii() and pos.isdigit() and len(pos) <= 6 and int(pos) < 50000,
            "A chart contains too many points.",
        )
        v = find(point, "v")
        if v is not None and v.text is not None:
            val = chart_number(v.text) if numbers else clean(v.text)[:100]
            if val is not None:
                points[int(pos)] = val
    return points


def chart_number(v):
    """Chart caches can store units outside the range of slide coordinates."""
    try:
        x = float(v)
        if math.isfinite(x) and abs(x) <= 1e150:
            return x
    except (TypeError, ValueError, OverflowError):
        pass
    return None


def interval_lengths(node, coordinates):
    mode = attr(find(node, "errValType"), "val")
    side = attr(find(node, "errBarType"), "val", "both")
    fixed = chart_number(attr(find(node, "val"), "val"))
    if mode not in ("cust", "fixedVal", "percentage") or side not in ("both", "plus", "minus"):
        return
    if mode != "cust" and (fixed is None or fixed < 0):
        return
    plus = cached(find(node, "plus"))
    minus = cached(find(node, "minus"))
    results = []
    for i, center in coordinates:
        if mode == "cust":
            above, below = plus.get(i), minus.get(i)
        elif mode == "fixedVal":
            above = below = fixed
        else:
            above = below = abs(center) * fixed / 100
        # A directional display can carry both underlying custom lengths.
        # Keep a supplied, hidden limit so "both" can be restored in the editor.
        if side == "plus" and (mode != "cust" or below is None or below < 0):
            below = 0
        if side == "minus" and (mode != "cust" or above is None or above < 0):
            above = 0
        if above is None or below is None or min(above, below) < 0:
            return
        a, b = center - below, center + above
        if chart_number(a) is None or chart_number(b) is None:
            return
        results.append([a, b])
    return results


def error_columns(slide, series, shape, data, indices, category, tone, end_caps):
    nodes = series.findall("{*}errBars")
    if not nodes:
        return shape
    result = {}
    for node in nodes:
        direction = attr(find(node, "errDir"), "val", "y")
        if category and shape == "bar":
            direction = "y"
        if direction not in ("x", "y"):
            continue
        axis = 0 if direction == "x" else 1
        side = attr(find(node, "errBarType"), "val", "both")
        if side in ("plus", "minus"):
            tone["xErrorSide" if axis == 0 else "errorSide"] = side
        dash = attr(find(node, "spPr/ln/prstDash"), "val")
        if dash:
            tone["errorPattern"] = (
                "solid" if dash == "solid" else "dot" if dash in ("sysDot", "dot") else "dash"
            )
        ink = paint(slide, [find(node, "spPr/ln")])
        if ink:
            tone["errorColor"] = ink[0]
        width = chart_number(attr(find(node, "spPr/ln"), "w"))
        if width and width > 0:
            tone["errorWeight"] = width * slide.zoom
        end_caps.append(not flag(attr(find(node, "noEndCap"), "val"), False))
        result[direction] = interval_lengths(node, [(i, v[axis]) for i, v in zip(indices, data)])
    mapped = {"line": "lineerror", "linepoints": "lineerror", "points": "error", "bar": "barerror"}.get(shape)
    if "x" in result:
        mapped = "xyerror" if shape == "points" and not category else None
    if not mapped or not result.get("y") or not all(result.values()):
        slide.warn("Unsupported or incomplete error bars were omitted. Check intervals against the slide.")
        return shape
    for i, pt in enumerate(data):
        if "x" in result:
            pt.extend(result["x"][i])
        pt.extend(result["y"][i])
    return mapped


def chart_style(slide, series, idx):
    # A scatter series can have no line and still have a solid marker fill.
    color = None
    for k in ("marker/spPr/ln", "marker/spPr", "spPr/ln", "spPr"):
        color = paint(slide, [find(series, k)])
        if color:
            break
    out = {"color": color[0] if color else "#" + slide.theme["accent" + str(1 + idx % 6)]}
    mark = attr(find(series, "marker/symbol"), "val")
    if mark in ("circle", "square", "diamond", "triangle", "plus", "x", "none"):
        out["marker"] = "cross" if mark == "x" else mark
    dash = attr(find(series, "spPr/ln/prstDash"), "val", "")
    if dash not in ("solid", ""):
        out["pattern"] = "dot" if dash in ("sysDot", "dot") else "dash"
    return out


def axis_style(slide, axis, key, style, points):
    if axis is None:
        return
    settings = find(axis, "scaling")
    axis_key = "invert" + key[0].upper() + key[1:]
    if attr(find(settings, "orientation"), "val") == "maxMin":
        style[axis_key] = True
    if tag(axis) == "catAx":
        return
    lower = chart_number(attr(find(settings, "min"), "val"))
    upper = chart_number(attr(find(settings, "max"), "val"))
    log = chart_number(attr(find(settings, "logBase"), "val"))
    if log is not None:
        if log in (2, 10) and all(x > 0 for x in points) and (lower is None or lower > 0):
            style[key + "Scale"] = "log2" if log == 2 else "log"
        else:
            slide.warn("An incompatible logarithmic axis was imported using a linear scale.")
            return
    if lower is not None and upper is not None and lower < upper:
        style[key + "Min"] = lower
        style[key + "Max"] = upper
    fmt = attr(find(axis, "numFmt"), "formatCode", "")
    if re.fullmatch(r"0(\.0{1,12})?(%|E\+00)?", fmt):
        style[key + "Format"] = "percent" if "%" in fmt else "scientific" if "E" in fmt else "fixed"
        style[key + "Digits"] = len(fmt.split(".")[1].split("%")[0].split("E")[0]) if "." in fmt else 0


def import_chart(slide, root, box):
    plot = find(root, "chart/plotArea")
    if plot is None:
        slide.warn("A chart without cached data was skipped.")
        return None
    titles = [read_text(find(v, "title")) for v in plot if tag(v) in ("catAx", "valAx", "dateAx")]
    chart = {
        "title": read_text(find(root, "chart/title")),
        "x": titles[0] if titles else "",
        "y": titles[1] if len(titles) > 1 else "",
        "series": [],
        "legend": find(root, "chart/legend") is not None,
    }
    categories = {}
    tones = []
    end_caps = []
    axes = {
        attr(find(v, "axId"), "val"): v
        for v in plot
        if tag(v) in ("catAx", "valAx", "dateAx") and find(v, "axId") is not None
    }
    pairs = []
    levels = []
    pie_tones = []
    style = {}
    bg = paint(slide, [find(root, "spPr")])
    ink = paint(slide, [find(root, "txPr/p/pPr/defRPr")])
    if bg and ink:
        style.update(background=bg[0], ink=ink[0])
    elif find(root, "spPr/noFill") is not None:
        style["transparent"] = True
    count = 0
    category = None
    for panel in plot:
        kind = tag(panel)
        if not kind.endswith("Chart"):
            continue
        shape = {
            "barChart": "bar",
            "areaChart": "area",
            "lineChart": "line",
            "scatterChart": "points",
            "bubbleChart": "bubble",
            "pieChart": "pie",
            "doughnutChart": "donut",
        }.get(kind)
        if shape is None:
            slide.warn("A chart type without a native conversion was omitted.")
            continue
        if category is not None and category != (shape not in ("points", "bubble")):
            slide.warn("A secondary chart with an incompatible X axis was omitted.")
            continue
        category = shape not in ("points", "bubble")
        if shape == "bar":
            if attr(find(panel, "barDir"), "val") == "bar":
                chart["horizontal"] = True
            if attr(find(panel, "grouping"), "val") in ("stacked", "percentStacked"):
                shape = "stack"
        percent = attr(find(panel, "grouping"), "val") == "percentStacked"
        if percent and shape != "stack":
            slide.warn("A percent-stacked line or area chart was omitted. Export it as SVG instead.")
            continue
        ids = tuple(v.get("val") for v in panel.findall("{*}axId"))
        if len(ids) == 2 and all(i in axes for i in ids):
            if ids not in pairs:
                pairs.append(ids)
            level = pairs.index(ids)
        else:
            level = 0
        if level > 1:
            slide.warn("Only the first two pairs of linked chart axes were imported.")
            continue
        if find(panel, "dLbls/showVal") is not None and flag(attr(find(panel, "dLbls/showVal"), "val"), True):
            style["values"] = True
        first_series = len(chart["series"])
        for series in panel.findall("{*}ser"):
            typ = shape
            mark = attr(find(series, "marker/symbol"), "val")
            if find(series, "trendline") is not None:
                slide.warn("Office trendlines are not cached as observations and were omitted.")
            if shape == "line" and find(series, "spPr/ln/noFill") is not None:
                typ = "points"
            elif shape == "line" and mark not in (None, "none"):
                typ = "linepoints"
            if shape == "points":
                scatter = attr(find(panel, "scatterStyle"), "val", "marker")
                if (
                    scatter in ("line", "smooth", "lineMarker", "smoothMarker")
                    and find(series, "spPr/ln/noFill") is None
                ):
                    typ = "linepoints" if "Marker" in scatter and mark != "none" else "line"
            xs = cached(find(series, "xVal"))
            ys = cached(first(find(series, "yVal"), find(series, "val")))
            size = cached(find(series, "bubbleSize"))
            names = cached(find(series, "cat"), False)
            for i, name in names.items():
                categories.setdefault(i, name)
            data = []
            indices = []
            for i, y in sorted(ys.items()):
                if (
                    (not category and i not in xs)
                    or (typ == "bubble" and (i not in size or size[i] < 0))
                    or (typ in ("pie", "donut") and y <= 0)
                ):
                    continue
                if category:
                    categories.setdefault(i, str(i + 1))
                indices.append(i)
                data.append([i if category else xs[i], y] + ([size[i]] if typ == "bubble" else []))
            if not data:
                slide.warn("A chart series without usable cached values was omitted.")
                continue
            if len(data) != len(ys):
                slide.warn("A chart contains missing or incompatible values. Check gaps and omitted points.")
            count += len(data)
            require(
                len(chart["series"]) < 120 and count <= 50000,
                "Choose a chart with up to 120 series and 50,000 points.",
            )
            n = len(chart["series"])
            name = read_text(find(series, "tx"), "Series " + str(n + 1))
            tones.append(chart_style(slide, series, n))
            levels.append(level)
            if typ in ("pie", "donut"):
                for dp in series.findall("{*}dPt")[:384]:
                    at = attr(find(dp, "idx"), "val", "")
                    if not at.isascii() or not at.isdigit() or len(at) > 3 or int(at) > 383:
                        continue
                    color = paint(slide, [find(dp, "spPr")])
                    if not color:
                        continue
                    while len(pie_tones) <= int(at):
                        pie_tones.append({})
                    pie_tones[int(at)] = {"color": color[0]}
            if not percent:
                typ = error_columns(slide, series, typ, data, indices, category, tones[-1], end_caps)
            chart["series"].append({"name": name, "shape": typ, "points": data, "paint": n})
        added = chart["series"][first_series:]
        if percent and shape == "stack" and any(p[1] < 0 for s in added for p in s["points"]):
            slide.warn("Negative stacked values were imported as grouped bars. Check axis units.")
            for s in added:
                s["shape"] = "bar"
        elif percent and added:
            totals = {}
            for s in added:
                for i, y in s["points"]:
                    totals[i] = totals.get(i, 0) + y
            for s in added:
                for p in s["points"]:
                    p[1] = 100 * p[1] / totals[p[0]] if totals[p[0]] > 0 else 0
            chart["y"] = chart["y"] or "Share (%)"
            slide.warn("Percent stacked columns use the category total as the denominator.")
    if not chart["series"]:
        return None
    if categories:
        n = max(categories) + 1
        require(n <= 2000, "Use fewer than 2,001 category labels per graph.")
        chart["categories"] = [categories.get(i, str(i + 1)) for i in range(n)]
    if any(s["shape"] in ("pie", "donut") for s in chart["series"]):
        if pie_tones:
            style["tones"] = pie_tones
    else:
        style["tones"] = tones
        if pairs:
            xs, ys = (axes[v] for v in pairs[0])
            chart["x"], chart["y"] = read_text(find(xs, "title")), read_text(find(ys, "title"))
            axis_style(slide, xs, "x", style, [p[0] for s in chart["series"] for p in s["points"]])
            if chart.get("horizontal"):
                style["invertX"] = not style.get("invertX", False)

            def y_values(n):
                return [p[1] for l, s in zip(levels, chart["series"]) if l == n for p in s["points"]]

            axis_style(slide, ys, "y", style, y_values(0))
            if 1 in levels and 0 in levels:
                if any(s["shape"] == "stack" for s in chart["series"]):
                    slide.warn("Stacked columns use a shared Y axis. Verify the scales.")
                else:
                    other = axes[pairs[1][1]]
                    style["secondAxis"] = "series"
                    style["rightTitle"] = read_text(find(other, "title"))
                    axis_style(slide, other, "right", style, y_values(1))
                    for value, level in zip(tones, levels):
                        value["axis"] = "right" if level else "left"
                    xx = axes[pairs[1][0]]
                    if any(
                        attr(find(xx, "scaling/" + k), "val") != attr(find(xs, "scaling/" + k), "val")
                        for k in ("min", "max", "orientation", "logBase")
                    ):
                        slide.warn("Both groups share the primary horizontal scale. Verify the X values.")
        pos = attr(find(root, "chart/legend/legendPos"), "val")
        if pos in {"r", "t", "b"}:
            style["legend"] = {"r": "right", "t": "top", "b": "bottom"}[pos]
    slide.warn(
        "Charts use cached values and Cellfolio axes. Check labels, axes and error bars against the original."
    )
    ratios = {"landscape": 1.6, "classic": 4 / 3, "wide": 2, "square": 1, "portrait": 475 / 600, "strip": 8 / 3}
    closest = min(ratios, key=lambda k: abs(ratios[k] - box["w"] / max(0.01, box["h"])))
    nominal = {"landscape": 640, "classic": 600, "wide": 800, "square": 520, "portrait": 475, "strip": 800}
    for tone in tones:
        if "errorWeight" in tone:
            tone["errorWeight"] = round(
                clamp(tone["errorWeight"] * nominal[closest] / max(0.01, box["w"]), 0.1, 10), 4
            )
    if end_caps and not any(end_caps):
        style["errors"] = "lines"
    elif end_caps and not all(end_caps):
        slide.warn("This chart mixes capped and plain error bars. Review the shared cap setting.")
    return dict(
        **box, kind="chart", chart={"type": "scientific", "plot": chart, "style": {**style, "ratio": closest}}
    )
