"""Editable drawing on top of a scientific image, independent of the pixel values."""

from __future__ import annotations

import json
import math
import re
from PIL import Image, ImageDraw
from core import finite, integer, require
from lumen.core import overlay_render as paint, roi as regions
from lumen.core.registry import op, Param, OpResult
from pixel_ops import choice, count, number, check
import region_series

CAT = "Image/Overlay"
TOOLS = ["Selection", "Text", "Rectangle", "Ellipse", "Line", "Path"]
ACTIONS = [
    "Recolor",
    "Line width",
    "Fill",
    "Change text",
    "Format text",
    "Rename",
    "Show labels",
    "Hide labels",
    "Move",
    "Move to",
    "Scale",
    "Rotate",
    "Set position",
    "Duplicate",
    "Bring to front",
    "Send to back",
    "Hide",
    "Show",
    "Select",
    "Update",
    "Remove",
]
VECTORS = regions.AREA_TYPES | regions.LINE_TYPES | {"point"}
DRAWINGS = VECTORS | {"text", "arrow", "strokes"}
LABELS = ["Names", "Numbers", "Names or numbers"]
GUIDE = (
    "Add selection, text, rectangle, ellipse, line or path. X and Y are image pixels. "
    "Text anchors to its baseline. Positive text angles turn counterclockwise. "
    "Paths take a JSON list of [[x,y],[x,y],…] strokes. "
    "Manage by one-based list numbers, for example 3,1-2, blank for all or last for the top item. "
    "Move to places a drawing’s upper left corner or a text anchor at target_x, target_y (px). "
    "Set position uses one-based C, Z and T, zero for all. A selection keeps its measurement width. "
    "Line width changes the visible outline only. Raw measurements ignore visibility. "
    "Use includeOverlays to inspect layer order, coordinates, names and pinning."
)


def style():
    return [
        Param("color", "color", "#f7df51", "Ink"),
        number("stroke_width", "Line width (px)", 2, 0, 48),
        Param("fill", "color", "#378be6", "Interior"),
        number("fill_opacity", "Fill (%)", 0, 0, 100),
        Param("text", "string", "Note", "Text"),
        count("font_size", "Size (px)", 18, 4, 300),
        choice("align", "Align", ["Left", "Center", "Right"]),
        number("angle", "Angle (°)", 0, -3600, 3600),
        check("bold", "Bold"),
        check("background", "Contrast background"),
    ]


def placement():
    return [
        count(k, title + " · 0 for all", 0, 0, 1000000)
        for k, title in zip("czt", ["Channel", "Z slice", "Time point"])
    ]


def short(value, limit, who, optional=False):
    require(
        isinstance(value, str)
        and len(value) <= limit
        and all(ord(c) >= 32 for c in value)
        and (optional or value.strip()),
        "Enter a short, single-line " + who + ".",
    )
    return value


def ink(value):
    require(
        isinstance(value, str) and re.fullmatch(r"#[a-fA-F0-9]{6}", value), "Use six hex digits for a color."
    )
    return value


def fill_value(p):
    alpha = round(finite(p["fill_opacity"], "Fill", 0, 100) * 2.55 + 1e-10)
    return ink(p["fill"]) + f"{alpha:02x}" if alpha else "none"


def position(img, p):
    return {k: integer(p[k], k, 1, n) - 1 for k, n in zip("czt", [img.nc, img.nz, img.nt]) if p.get(k, 0)}


def bind(img, r, p):
    pos = position(img, p)
    r.update(position=pos, axes="".join(pos), cf_planes=True)


def visible_on_channel(o, img):
    if not isinstance(o.get("position"), dict) or not (o.get("cf_planes") or o.get("cellfolio_manager")):
        return True
    c = o.get("position", {}).get("c")
    if c is None:
        return True
    d = img.display
    if d.mode == "composite":
        return 0 <= c < len(d.channels) and d.channels[c].visible
    return c == d.c


def visible(r, img):
    import image_marks

    if r.get("type") == image_marks.KEY:
        return not r.get("cf_hidden") and any(image_marks.on_plane(m, r, img) for m in r["records"])
    pos = r.get("position")
    if not isinstance(pos, dict):
        pos = {}
    return (
        not r.get("cf_hidden")
        and visible_on_channel(r, img)
        and all(pos.get(k) in (None, getattr(img.display, k)) for k in ("z", "t"))
    )


def ids(raw, rows):
    if raw.strip().lower() == "last":
        require(rows, "Add an overlay item first.")
        return [len(rows) - 1]
    try:
        return region_series.selected(raw, len(rows))
    except ValueError:
        raise ValueError("Choose up to 1,000 overlay items by list number, such as 1,3-5 or last.") from None


def stroke_list(value, img):
    try:
        lines = json.loads(value)
    except (TypeError, ValueError, RecursionError):
        raise ValueError("Enter strokes as lists of X,Y pairs.") from None
    require(
        isinstance(lines, list)
        and 1 <= len(lines) <= 512
        and all(isinstance(s, list) and len(s) >= 2 for s in lines)
        and sum(map(len, lines)) <= 5000,
        "Give each stroke at least two points. Use at most 5,000 points and 512 strokes.",
    )

    def point(v):
        require(isinstance(v, list) and len(v) == 2, "Supply X and Y for each point.")
        return [finite(v[0], "X", 0, img.width), finite(v[1], "Y", 0, img.height)]

    return [[point(v) for v in s] for s in lines]


def graphic(img, p, roi):
    """Build fresh geometry without retaining a reference to the active selection."""
    from images import region

    kind = p["kind"]
    if kind == "Selection":
        require(roi and roi["type"] in VECTORS, "Draw a selection or choose a saved region to annotate.")
        r = roi.copy()
    elif kind == "Text":
        r = dict(
            type="text",
            text=short(p["text"], 512, "caption"),
            x=finite(p["x"], "X", 0, img.width),
            y=finite(p["y"], "Y", 0, img.height),
            cf_baseline=True,
        )
        text_style(r, p)
    elif kind == "Path":
        strokes = stroke_list(p["points"], img)
        r = (
            dict(type="polyline", points=strokes[0], width=1)
            if len(strokes) == 1
            else dict(type="strokes", strokes=strokes)
        )
    elif kind == "Line":
        r = region(dict(type="line", x1=p["x"], y1=p["y"], x2=p["x2"], y2=p["y2"]), img)
    else:
        r = region(
            dict(type="rect" if kind == "Rectangle" else "oval", x=p["x"], y=p["y"], w=p["w"], h=p["h"]), img
        )
    r.update(id=regions.new_id(), color=ink(p["color"]), stroke_width=p["stroke_width"])
    if r["type"] in regions.AREA_TYPES:
        r["fill"] = fill_value(p)
        r.pop("fill_color", None)
        require(r["stroke_width"] or r["fill"] != "none", "Choose an outline or a fill.")
    elif r["type"] != "text":
        require(r["stroke_width"] > 0, "Use a positive line width.")
    if p.get("label"):
        r["name"] = short(p["label"], 120, "name")
    bind(img, r, p)
    return r


def text_style(r, p):
    short(r.get("text"), 512, "caption")
    r.update({k: p[k] for k in ("bold", "font_size", "background", "angle", "align")})
    r["cf_text"] = True


def validate_count(rows):
    require(len(rows) <= 5000, "Keep at most 5,000 items in the overlay.")
    points = areas = characters = 0
    for r in rows:
        points += len(r.get("points", [])) + len(r.get("rle", [])) + sum(len(v) for v in r.get("strokes", []))
        if r.get("type") == "text":
            characters += len(r.get("text", "")) * max(4, r.get("font_size", 14)) ** 2
        if r.get("cf_labels"):
            count = 4 if r["cf_labels"]["source"] == "Numbers" else max(4, len(r.get("name") or ""))
            characters += count * r["cf_labels"]["font_size"] ** 2
        if r.get("type") in regions.AREA_TYPES and paint.fill_rgba(r):
            _, _, w, h = regions.bounding_box(r)
            areas += max(1, w) * max(1, h)
    require(
        points <= 500000 and areas <= 128_000_000 and characters <= 24_000_000,
        "Reduce the number of contour points, filled pixels or large letters.",
    )


@op(
    "overlay.annotate",
    "Draw an annotation",
    CAT,
    kind="image",
    preview=False,
    scope_param=False,
    roi_aware=False,
    keywords=[
        "annotate",
        "label",
        "outline",
        "overlay",
        "selection",
        "draw",
        "caption",
        "line",
        "ellipse",
        "rectangle",
    ],
    params=[
        choice("kind", "Drawing", TOOLS),
        Param("label", "string", "", "Name"),
        number("x", "X (px)", 14, 0, 1000000),
        number("y", "Y (px)", 28, 0, 1000000),
        number("w", "Width (px)", 54, 0.01, 1000000),
        number("h", "Height (px)", 48, 0.01, 1000000),
        number("x2", "End X (px)", 95, 0, 1000000),
        number("y2", "End Y (px)", 45, 0, 1000000),
        Param("points", "text", "[[[10,12],[80,56],[96,56]]]", "Strokes · lists of X and Y pairs"),
        *style(),
        *placement(),
    ],
    description="Keep an outline, fill, caption or drawing editable over the image. Zero on an axis shows it across that axis.",
)
def annotate(ctx, **p):
    img = ctx.img
    row = graphic(img, p, ctx.roi)
    rows = [*img.overlay, row]
    validate_count(rows)
    return OpResult(overlay=rows, message=f"Added {row['type']} · {len(rows)} overlay items")


def label_settings(r, p):
    r["cf_labels"] = dict(
        source=p["labels"],
        place=p["place"],
        color=ink(p["color"]),
        font_size=p["font_size"],
        background=p["background"],
        bold=p["bold"],
    )


def revise(img, row, p, seq, total, selection=None):
    a = p["action"]
    r = dict(row)
    typ = r["type"]
    if a == "Move to":
        require(total == 1 and typ in DRAWINGS, "Choose one drawing or caption to position.")
        x, y = (r["x"], r["y"]) if typ == "text" else bounds(r)[:2]
        p = dict(p, action="Move", dx=p["target_x"] - x, dy=p["target_y"] - y)
        a = "Move"
    if a == "Rename":
        name = short(p["label"], 110, "name").strip()
        r["name"] = name if total == 1 else f"{name} {seq}"
    elif a in {"Show", "Hide"}:
        r["cf_hidden"] = a == "Hide"
    elif a == "Recolor":
        require(typ != "image", "Choose drawings to recolor.")
        r["color"] = ink(p["color"])
    elif a == "Line width":
        require(
            typ in regions.AREA_TYPES | regions.LINE_TYPES | {"arrow", "strokes"},
            "Select outlines, arrows or lines.",
        )
        require(
            p["stroke_width"] or (typ in regions.AREA_TYPES and paint.fill_rgba(r)),
            "Use a positive width or give the area a fill.",
        )
        r["stroke_width"] = p["stroke_width"]
    elif a == "Fill":
        require(typ in regions.AREA_TYPES, "Select areas to change the fill.")
        r["fill"] = fill_value(p)
        r.pop("fill_color", None)
        require(r["fill"] != "none" or r.get("stroke_width", 1), "Keep a fill or a visible outline.")
    elif a in {"Change text", "Format text"}:
        require(typ == "text", "Select text items to edit.")
        if a == "Change text":
            r["text"] = short(p["text"], 512, "caption")
        else:
            text_style(r, p)
    elif a == "Set position":
        require(typ in DRAWINGS, "Select drawings to pin to a channel, slice or time.")
        bind(img, r, p)
    elif a in {"Show labels", "Hide labels"}:
        if typ in VECTORS:
            if a == "Show labels":
                label_settings(r, p)
            else:
                r["cf_labels"] = False
    elif a == "Update":
        require(total == 1 and selection and typ in VECTORS, "Select one outline and draw its replacement.")
        attrs = (
            "id",
            "name",
            "position",
            "axes",
            "color",
            "stroke_width",
            "fill",
            "fill_color",
            "label",
            "font_size",
            "show_name",
            "group",
            "cf_labels",
            "cf_planes",
            "cf_hidden",
            "cellfolio_manager",
        )
        r = {**{k: v for k, v in selection.items() if k not in attrs}, **{k: r[k] for k in attrs if k in r}}
        if r["type"] not in regions.AREA_TYPES and not r.get("stroke_width", 1):
            r["stroke_width"] = 1
    elif a in {"Move", "Scale", "Rotate"}:
        shape = region_series.shape_of(img)
        if typ in VECTORS:
            r = region_series.geometry(r, p, shape)
        elif typ == "arrow":
            result = region_series.geometry(dict(r, type="line"), p, shape)
            r = dict(result, type="arrow")
        elif typ == "strokes":
            lengths = list(map(len, r["strokes"]))
            result = region_series.geometry(
                dict(type="polyline", points=[pt for stroke in r["strokes"] for pt in stroke]), p, shape
            )
            points = iter(result["points"])
            r["strokes"] = [[next(points) for _ in range(k)] for k in lengths]
        elif typ == "text":
            require(a != "Scale", "Use Format text to change letter size.")
            if a == "Move":
                r.update(
                    x=finite(r["x"] + p["dx"], "X", 0, img.width),
                    y=finite(r["y"] + p["dy"], "Y", 0, img.height),
                )
            else:
                # Geometric angles in the region editor have a downward Y axis.
                r.update(angle=(r.get("angle", 0) - p["angle"]) % 360, cf_text=True)
        else:
            raise ValueError("Move, rotate or scale a drawing. Use the original step for fixed decorations.")
    else:
        raise ValueError("Choose an overlay action.")
    return r


@op(
    "overlay.edit",
    "Edit annotations",
    CAT,
    kind="image",
    preview=False,
    scope_param=False,
    roi_aware=False,
    keywords=[
        "overlay",
        "annotation",
        "rename",
        "reorder",
        "selection",
        "show",
        "labels",
        "text",
        "outline",
        "style",
    ],
    params=[
        choice("action", "Action", ACTIONS),
        Param(
            "indices",
            "string",
            "",
            "Overlay items",
            help="All if blank. Use item numbers such as 1,3-5 or last.",
        ),
        Param("label", "string", "", "Name"),
        choice("labels", "Use", LABELS),
        choice("place", "Place", ["Above", "Center", "Below", "Inside"]),
        number("target_x", "X (px)", 0, 0, 1000000),
        number("target_y", "Y (px)", 0, 0, 1000000),
        number("dx", "Right (px)", 0, -1000000, 1000000),
        number("dy", "Down (px)", 0, -1000000, 1000000),
        number("sx", "Width ×", 1, 0.001, 1000),
        number("sy", "Height ×", 1, 0.001, 1000),
        choice("pivot", "Center", ["Region center", "Image origin", "Custom"]),
        number("cx", "Center X", 0, -1000000, 1000000),
        number("cy", "Center Y", 0, -1000000, 1000000),
        *style(),
        *placement(),
    ],
    description="Select, label, arrange and revise drawings without changing image values. Positions count from one and zero follows all planes.",
)
def edit(ctx, **p):
    img = ctx.img
    a = p["action"]
    items = img.overlay
    picked = ids(p["indices"], items)
    require(picked or a in ("Show", "Hide", "Show labels", "Hide labels"), "Add an annotation before editing.")
    if a == "Line width" and not p["indices"].strip():
        strokes = regions.AREA_TYPES | regions.LINE_TYPES | {"arrow", "strokes"}
        picked = [i for i in picked if items[i]["type"] in strokes]
        require(picked, "Add an outline before setting the line width.")
    at = set(picked)
    if a == "Select":
        require(len(picked) == 1, "Choose one outline to select.")
        r = items[picked[0]]
        require(r["type"] in VECTORS, "Select a region outline.")
        from images import region

        selected = region(r, img)
        for k, v in (r.get("position") or {}).items():
            if k in r.get("axes", "czt") and v is not None:
                setattr(img.display, k, integer(v, k, 0, region_series.shape_of(img)[k] - 1))
        return OpResult(roi=selected, message="Selected overlay item " + str(picked[0] + 1))
    if a in ("Bring to front", "Send to back", "Remove", "Duplicate"):
        if a == "Remove":
            require(p["indices"].strip(), "List the items to remove or use Remove Overlay to clear everything.")
        keep = [v for i, v in enumerate(items) if i not in at]
        chosen = [v for i, v in enumerate(items) if i in at]
        if a == "Duplicate":
            require(all(r["type"] in DRAWINGS for r in chosen), "Duplicate only drawings and captions.")
            rows = items + [dict(v, id=regions.new_id()) for v in chosen]
        elif a == "Remove":
            rows = keep
        else:
            require(all(r["type"] != "image" for r in chosen), "Image overlays sit behind the drawings.")
            rows = keep + chosen if a == "Bring to front" else chosen + keep
    else:
        rows = list(items)
        for j, i in enumerate(picked):
            rows[i] = revise(img, items[i], p, j + 1, len(picked), ctx.roi)
    validate_count(rows)
    return OpResult(overlay=rows, message=a + " · " + str(len(picked)) + " selected")


def text_image(o):
    """Render into a bounded tile, then rotate around the supplied text anchor."""
    font = paint._font(o.get("font_size", 14))
    value = str(o.get("text", ""))[:512]
    color = paint.parse_color(o.get("color"), (255, 255, 0))
    align = {"Left": "l", "Center": "m", "Right": "r"}[o.get("align", "Left")]
    anchor = align + ("s" if o.get("cf_baseline") else "a")
    sw = 1 if o.get("bold") else 0
    a, b, c, d = font.getbbox(value, anchor=anchor, stroke_width=sw)
    pad = 2
    w, h = c - a + pad * 2, d - b + pad * 2
    require(
        0 < w <= 12288 and 0 < h <= 4096 and w * h <= 4_000_000, "Shorten this caption or reduce its font size."
    )
    bg = ((0, 0, 0) if sum(color) > 380 else (255, 255, 255)) if o.get("background") else (0, 0, 0, 0)
    tile = Image.new("RGBA", (w, h), bg)
    ox, oy = pad - a, pad - b
    ImageDraw.Draw(tile).text((ox, oy), value, fill=color, font=font, anchor=anchor, stroke_width=sw)
    angle = o.get("angle", 0) % 360
    if angle:
        rad = math.radians(angle)
        cosine, sine = math.cos(rad), math.sin(rad)
        extent = (abs(w * cosine) + abs(h * sine) + 2) * (abs(w * sine) + abs(h * cosine) + 2)
        require(extent <= 8_000_000, "Reduce the length or size of the rotated text.")
        tile = tile.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
        tx, ty = ox - w / 2, oy - h / 2
        ox = tile.width / 2 + tx * cosine + ty * sine
        oy = tile.height / 2 - tx * sine + ty * cosine
    return tile, (round(o["x"] - ox), round(o["y"] - oy))


def smooth(im, r):
    """Supersample a clipped patch. Keep the image and measurement coordinates untouched."""
    x, y, w, h = bounds(r)
    sw = float(r.get("stroke_width", 1.5))
    pad = math.ceil(sw / 2) + 4
    left, top = max(0, math.floor(x) - pad), max(0, math.floor(y) - pad)
    right, bottom = min(im.width, math.ceil(x + w) + pad), min(im.height, math.ceil(y + h) + pad)
    width, height = right - left, bottom - top
    if width <= 0 or height <= 0:
        return
    area = width * height
    quality = 4 if area <= 260000 else 2 if area <= 1048576 else 1
    # Drawing through the original painter at native scale avoids a second
    # copy of very large images. A recording can still hide a particular outline.
    if quality == 1 and r["type"] != "strokes":
        if sw:
            paint._draw_roi(ImageDraw.Draw(im), dict(r, label=None, show_name=False), im, {})
        elif paint.fill_rgba(r):
            paint._paint_area(im, r, paint.fill_rgba(r))
        return

    def point(a, b):
        return ((a - left) * quality, (b - top) * quality)

    stroke = paint.parse_color(r.get("color")) if sw else None
    line_width = max(1, round(sw * quality))
    fill = paint.fill_rgba(r)
    typ = r["type"]
    if quality == 1:
        pen = ImageDraw.Draw(im)
        for path in r["strokes"]:
            pen.line(list(map(tuple, path)), fill=stroke, width=line_width, joint="curve")
        return
    tile = Image.new("RGBA", (width * quality, height * quality))
    pen = ImageDraw.Draw(tile)
    if typ == "oval":
        half = sw / 2
        if fill:
            pen.ellipse([point(x, y), point(x + w, y + h)], fill=fill)
        if sw:
            pen.ellipse(
                [point(x - half, y - half), point(x + w + half, y + h + half)], outline=stroke, width=line_width
            )
    else:
        if typ in regions.AREA_TYPES:
            coords = [point(*v) for v in regions.polygon_points(r)]
            if fill:
                pen.polygon(coords, fill=fill)
            paths = [coords + coords[:1]]
        elif typ == "strokes":
            paths = [[point(*v) for v in path] for path in r["strokes"]]
        else:
            paths = [[point(*v) for v in regions.line_points(r)]]
        if stroke:
            for path in paths:
                pen.line(path, fill=stroke, width=line_width, joint="curve")
    tile = tile.resize((width, height), resample=Image.Resampling.LANCZOS)
    im.paste(tile, (left, top), tile.getchannel("A"))


def render_custom(im, draw, row, index, img):
    if row.get("cf_hidden") or (img is not None and not visible_on_channel(row, img)):
        return True
    kind = row.get("type")
    if (
        kind == "strokes"
        or (kind == "text" and row.get("cf_text"))
        or (kind in VECTORS and ("cf_labels" in row or row.get("cf_planes") or row.get("stroke_width") == 0))
    ):
        paint_item(im, draw, row, index)
        return True
    return False


def paint_item(im, draw, r, index):
    if r["type"] == "text":
        tile, xy = text_image(r)
        im.paste(tile, xy, tile.getchannel("A"))
        return
    if r["type"] not in {"point", "mask"}:
        smooth(im, r)
    elif r.get("stroke_width") == 0:
        rgba = paint.fill_rgba(r)
        if rgba:
            paint._paint_area(im, r, rgba)
    else:
        paint._draw_roi(draw, dict(r, label=None, show_name=False), im, {}, index)
    label = region_label(r, index, im.width, im.height)
    if label:
        paint._draw_label_text(
            draw,
            label["x"],
            label["y"],
            label["text"],
            label["font"],
            label["color"],
            label["bold"],
            label["background"],
        )


def region_label(r, index, width, height):
    """Anchor a caption identically in an image tile and on the figure canvas."""
    style = r.get("cf_labels")
    if style:
        x, y, w, h = regions.bounding_box(r)
        mode = style["source"]
        value = r.get("name") if mode != "Numbers" else None
        value = value or (str(index) if mode != "Names" else "")
        if value:
            text = str(value)[:120]
            font = paint._font(style["font_size"])
            a, b, c, d = font.getbbox(text)
            place = style.get("place", "Above")
            xpos = x + (w - c - a) / 2 if place != "Inside" else x + 4
            if place == "Above":
                ypos = y - 5 - d if y >= d + 7 else y + 5 - b
            elif place == "Below":
                ypos = y + h + 5 - b
            elif place == "Center":
                ypos = y + (h - d - b) / 2
            else:
                ypos = y + 4 - b
            xpos = max(2 - a, min(width - c - 3, xpos))
            ypos = max(2 - b, min(height - d - 3, ypos))
            return dict(
                text=text,
                x=round(xpos),
                y=round(ypos),
                font=font,
                color=paint.parse_color(style["color"]),
                bold=style["bold"],
                background=style["background"],
            )


def bounds(r):
    if r["type"] in VECTORS:
        return list(regions.bounding_box(r))
    if r["type"] == "arrow":
        return list(regions.bounding_box(dict(r, type="line")))
    if r["type"] == "strokes":
        return list(
            regions.bounding_box(dict(type="polyline", points=[pt for stroke in r["strokes"] for pt in stroke]))
        )
    if r["type"] == "text" and r.get("cf_text"):
        tile, (x, y) = text_image(r)
        return [x, y, tile.width, tile.height]


def describe(img, geometry):
    """Bound the inspector response, omitting masks, pixel data and runtime identifiers."""
    from image_artwork import NAMES

    result = []
    budget = 60000
    for i, r in enumerate(img.overlay[:500]):
        out = dict(number=i + 1, type=r["type"], hidden=bool(r.get("cf_hidden")), onPlane=visible(r, img))
        out["canSeparate"] = r["type"] in NAMES
        for k in (
            "name",
            "text",
            "color",
            "stroke_width",
            "fill",
            "font_size",
            "bold",
            "background",
            "angle",
            "align",
            "label",
            "show_name",
            "head_size",
            "double_headed",
            "width",
            "axes",
            "position",
        ):
            if k in r:
                out[k] = r[k]
        if "cf_labels" in r:
            out["labels"] = r["cf_labels"]
        if r.get("cf_baseline"):
            out["baseline"] = True
        if geometry:
            box = bounds(r)
            if box:
                out["bounds"] = box
            for k in ("x", "y", "w", "h", "x1", "y1", "x2", "y2", "points", "strokes"):
                if k not in r:
                    continue
                count = len(r[k]) if k == "points" else sum(map(len, r[k])) if k == "strokes" else 0
                if count > budget:
                    out["partial"] = True
                else:
                    out[k] = r[k]
                    budget -= count
        result.append(out)
    return result
