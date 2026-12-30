"""Import display values from native DrawingML tables and cached chart series.

A chart can reference an external workbook. Only the values already stored in
the chart itself are available here and no spreadsheet code is evaluated.
"""

from __future__ import annotations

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
            val = numeric(v.text, None) if numbers else clean(v.text)[:100]
            if val is not None:
                points[int(pos)] = val
    return points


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
    colors = []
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
        first_series = len(chart["series"])
        for series in panel.findall("{*}ser"):
            typ = shape
            mark = attr(find(series, "marker/symbol"), "val")
            if shape == "line" and mark not in (None, "none"):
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
            for i, y in sorted(ys.items()):
                if (
                    (not category and i not in xs)
                    or (typ == "bubble" and (i not in size or size[i] < 0))
                    or (typ in ("pie", "donut") and y <= 0)
                ):
                    continue
                if category:
                    categories.setdefault(i, str(i + 1))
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
            fill = paint(slide, [find(series, "spPr"), find(series, "spPr/ln"), find(series, "marker/spPr")])
            colors.append(fill[0] if fill else "#" + slide.theme["accent" + str(1 + n % 6)])
            chart["series"].append({"name": name, "shape": typ, "points": data, "paint": n})
        added = chart["series"][first_series:]
        if shape == "stack" and any(p[1] < 0 for s in added for p in s["points"]):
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
    if not any(s["shape"] in ("pie", "donut") for s in chart["series"]):
        chart["colors"] = colors
    slide.warn(
        "Charts use cached values and Cellfolio axes. Check labels, axes and error bars against the original."
    )
    ratios = {"landscape": 1.6, "classic": 4 / 3, "wide": 2, "square": 1, "portrait": 475 / 600, "strip": 8 / 3}
    closest = min(ratios, key=lambda k: abs(ratios[k] - box["w"] / max(0.01, box["h"])))
    return dict(**box, kind="chart", chart={"type": "scientific", "plot": chart, "style": {"ratio": closest}})
