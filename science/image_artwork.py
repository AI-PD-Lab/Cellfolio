"""Capture visible scientific annotations as geometry in image pixel coordinates.

Use the same label placement, measurement ticks, symbol layout and frame position
as the image painter. Shapes remain independent of the intensity measurements.
"""

from __future__ import annotations

import math
from PIL import Image, ImageDraw
import numpy as np
from core import require
from lumen.core import overlay_render as paint, roi as regions
import image_overlays as overlays
import image_marks

NAMES = {
    "rect": "Rectangle",
    "oval": "Ellipse",
    "line": "Line",
    "polygon": "Polygon",
    "polyline": "Path",
    "freehand": "Freehand",
    "mask": "Mask",
    "point": "Points",
    "strokes": "Strokes",
    "text": "Caption",
    "arrow": "Arrow",
    "scalebar": "Scale bar",
    "time_stamp": "Time stamp",
    "calibration_bar": "Calibration",
    image_marks.KEY: "Measurement marks",
}


def title(r):
    return str(r.get("name") or r.get("text") or NAMES.get(r.get("type"), "Overlay"))[:90]


def color(ink):
    if ink is None:
        return "none"
    if isinstance(ink, str):
        ink = paint.parse_color(ink)
    return "#" + "".join(f"{int(v):02x}" for v in ink[:3])


def fmt(v):
    require(math.isfinite(v) and abs(v) <= 1000000, "Keep annotation points on or near the image.")
    return str(int(v)) if int(v) == v else f"{v:.6f}".rstrip("0").rstrip(".")


def path_data(points, closed=False):
    return "M" + "L".join(fmt(x) + " " + fmt(y) for x, y in points) + ("Z" if closed else "")


def spin(x, y, angle):
    a = math.radians(angle)
    c, s = math.cos(a), math.sin(a)
    return x * c - y * s, x * s + y * c


def mask_data(r):
    """Trace actual pixel edges. Turn right at diagonal contacts to keep islands separate."""
    width, height = int(r["w"]), int(r["h"])
    require(
        0 < width * height <= 4_000_000,
        "Reduce this mask to at most four million pixels before creating curves.",
    )
    mat = np.pad(regions.rle_decode(r["rle"], (height, width)), 1)
    horizontal = mat[1:] != mat[:-1]
    vertical = mat[:, 1:] != mat[:, :-1]
    edges = int(np.count_nonzero(horizontal) + np.count_nonzero(vertical))
    require(0 < edges <= 30000, "Choose a nonempty mask with at most 30,000 boundary edges.")
    # Each edge runs clockwise around its foreground pixel. The same rule
    # follows holes counterclockwise, so either fill rule preserves them.
    points = {}
    for y, x in zip(*np.nonzero(horizontal)):
        start, step = (int(x) - 1, 0) if mat[y + 1, x] else (int(x), 2)
        points.setdefault((start, int(y)), set()).add(step)
    for y, x in zip(*np.nonzero(vertical)):
        start, step = (int(y) - 1, 1) if mat[y, x] else (int(y), 3)
        points.setdefault((int(x), start), set()).add(step)
    parts = []
    count = 0
    directions = [(1, 0), (0, 1), (-1, 0), (0, -1)]
    # Walk the original key list in scan order, visiting each edge once.
    for start in list(points):
        while points.get(start):
            pos = start
            heading = min(points[pos])
            vertices = []
            while True:
                available = points[pos]
                available.remove(heading)
                if not available:
                    del points[pos]
                dx, dy = directions[heading]
                if not vertices:
                    vertices.append(pos)
                pos = (pos[0] + dx, pos[1] + dy)
                if pos == start:
                    break
                candidates = points[pos]
                if heading not in candidates:
                    vertices.append(pos)
                    right = (heading + 1) % 4
                    heading = right if right in candidates else (heading - 1) % 4
            parts.append(path_data(((x + r["x"], y + r["y"]) for x, y in vertices), True))
            count += len(vertices)
    return "".join(parts), count


class Drawing:
    def __init__(self, img, index, name, budget):
        self.img, self.index, self.name, self.budget = img, index, name, budget
        self.parts = []
        self.measure = ImageDraw.Draw(Image.new("L", (1, 1)))
        self.factor = 1

    def part(self, kind, role, **info):
        self.budget["layers"] += 1
        require(self.budget["layers"] <= 1499, "Choose fewer annotations. Each artboard supports 1,500 layers.")
        self.parts.append(dict(kind=kind, role=role, **info))

    def check_points(self, points):
        require(self.budget["points"] + points <= 60000, "Use at most 60,000 contour points.")

    def path(self, d, points, role="Outline", **paint):
        self.check_points(points)
        self.budget["points"] += points
        require(len(d) < 1_000_000, "Use shorter contours.")
        if d:
            self.part("path", role, d=d, **paint)

    def textbbox(self, xy, text, font=None, **opts):
        return self.measure.textbbox(xy, text, font=font, **opts)

    def rectangle(self, box, fill=None, outline=None, width=1):
        a, b, c, d = box
        f = self.factor
        # The pixel painter includes both ends of a filled rectangle.
        self.part(
            "rect",
            "Block",
            x=a / f,
            y=b / f,
            w=(c - a + 1) / f,
            h=(d - b + 1) / f,
            fill=color(fill),
            stroke=color(outline),
            sw=width / f,
        )

    def ellipse(self, box, fill=None, outline=None, width=1):
        a, b, c, d = box
        f = self.factor
        self.part(
            "ellipse",
            "Marker",
            x=a / f,
            y=b / f,
            w=max((c - a) / f, 0.01),
            h=max((d - b) / f, 0.01),
            fill=color(fill),
            stroke=color(outline),
            sw=width / f,
        )

    def line(self, pts, fill, width=1, **kwargs):
        if isinstance(pts[0], (int, float, np.number)):
            pts = list(zip(pts[::2], pts[1::2]))
        f = self.factor
        self.check_points(len(pts))
        self.path(
            path_data([(x / f, y / f) for x, y in pts]), len(pts), "Line", stroke=color(fill), sw=width / f
        )

    def polygon(self, pts, fill):
        self.path(path_data(pts, True), len(pts), "Arrowhead", fill=color(fill))

    def paste(self, picture, xy):
        # The calibration bar stores discrete lookup-table bands. Keep their
        # exact boundaries and colors, including non-linear and inverted maps.
        require(picture.height <= 4096, "Use a shorter calibration bar.")
        ramp = [color(picture.getpixel((0, y))) for y in range(picture.height)]
        bands = []
        for i, k in enumerate(ramp):
            if not bands or bands[-1][2] != k:
                bands.append([i, 1, k])
            else:
                bands[-1][1] += 1
        require(len(bands) <= 256, "Use at most 256 distinct calibration bands.")
        self.part("ramp", "Color scale", x=xy[0], y=xy[1], w=picture.width, h=picture.height, bands=bands)

    def text(self, xy, value, fill, font, stroke_width=0, stroke_fill=None):
        self.label(xy[0], xy[1], value, font, fill, outline=stroke_width, edge=stroke_fill)

    def label(self, x, y, value, font, ink, bold=False, background=False, outline=0, edge=None):
        if not value:
            return
        if background:
            w, h = paint.text_size(self, value, font)
            self.rectangle(
                [x - 2, y - 2, x + w + 2 + (1 if bold else 0), y + h + 2],
                (0, 0, 0) if sum(ink) > 380 else (255, 255, 255),
            )
        self.lettering(x, y + font.getmetrics()[0], value, font, ink, bold, "start", 0, outline, edge)

    def lettering(self, x, y, value, font, ink, bold, align, rotation, outline=0, edge=None):
        f = self.factor
        require(
            0 < len(value) <= 4000 and not any(ord(v) < 32 for v in value),
            "Use single-line captions up to 4,000 characters for figure text.",
        )
        self.part(
            "text",
            "Label",
            x=x / f,
            y=y / f,
            size=font.size / f,
            width=font.getlength(value) / f,
            text=value,
            full=value,
            align=align,
            rotate=rotation,
            fill=color(ink),
            bold=bool(bold),
            **(dict(outline=outline / f, edge=color(edge)) if outline and edge else {}),
        )

    def caption(self, r):
        x, y = r["x"], r["y"]
        font = paint._font(r.get("font_size", 14))
        value = str(r.get("text", ""))
        ink = paint.parse_color(r.get("color"), (255, 255, 0))
        bold = bool(r.get("bold"))
        bg = bool(r.get("background"))
        if not r.get("cf_text"):
            self.label(round(x), round(y), value, font, ink, bold, bg)
            return
        rot = -(r.get("angle", 0) % 360)
        align = {"Left": "l", "Center": "m", "Right": "r"}[r.get("align", "Left")]
        anchor = align + ("s" if r.get("cf_baseline") else "a")
        if bg:
            l, t, bottom_x, bottom_y = font.getbbox(value, anchor=anchor, stroke_width=int(bold))
            left, top, right, bottom = l - 2, t - 2, bottom_x + 2, bottom_y + 2
            bg_ink = "#000000" if sum(ink) > 380 else "#ffffff"
            if rot:
                pts = []
                for a, b in [(left, top), (right, top), (right, bottom), (left, bottom)]:
                    u, v = spin(a, b, rot)
                    pts.append([x + u, y + v])
                self.path(path_data(pts, True), 4, "Background", fill=bg_ink)
            else:
                self.part(
                    "rect", "Background", x=x + left, y=y + top, w=right - left, h=bottom - top, fill=bg_ink
                )
        if not r.get("cf_baseline"):
            u, v = spin(0, font.getmetrics()[0], rot)
            x, y = x + u, y + v
        self.lettering(x, y, value, font, ink, bold, {"l": "start", "m": "middle", "r": "end"}[align], rot)

    def outline(self, r):
        kind = r["type"]
        custom = "cf_labels" in r or r.get("cf_planes") or r.get("stroke_width") == 0 or kind == "strokes"
        stroke = color(paint.parse_color(r.get("color"), (255, 215, 0)))
        sw = r.get("stroke_width")
        sw = 1.5 if sw is None else float(sw)
        if not custom or kind in ("point", "mask") and sw:
            sw = max(round(sw), 1)
        fill = paint.fill_rgba(r) if kind in regions.AREA_TYPES else None
        attrs = dict(
            fill=color(fill), alpha=fill[3] / 255 if fill else 1, stroke=stroke if sw else "none", sw=sw
        )
        if kind in ("rect", "oval"):
            self.part("rect" if kind == "rect" else "ellipse", "Outline", **{k: r[k] for k in "xywh"}, **attrs)
        elif kind == "mask":
            d, n = mask_data(r)
            self.path(d, n, evenOdd=True, **attrs)
        elif kind == "point":
            self.check_points(4 * len(r["points"]))
            paths = []
            radius = 2 + sw
            for x, y in r["points"]:
                paths.extend([[(x - radius, y), (x + radius, y)], [(x, y - radius), (x, y + radius)]])
            self.path("".join(path_data(t) for t in paths), 2 * len(paths), "Points", stroke=stroke, sw=1)
        elif kind == "strokes":
            paths = r["strokes"]
            self.check_points(sum(map(len, paths)))
            self.path("".join(path_data(t) for t in paths), sum(map(len, paths)), "Strokes", **attrs)
        else:
            area = kind in regions.AREA_TYPES
            pts = regions.polygon_points(r) if area else regions.line_points(r)
            self.check_points(len(pts))
            self.path(path_data(pts, area), len(pts), **attrs)
        if custom:
            label = overlays.region_label(r, self.index, self.img.width, self.img.height)
            if label:
                self.label(
                    label["x"],
                    label["y"],
                    label["text"],
                    label["font"],
                    label["color"],
                    label["bold"],
                    label["background"],
                )
        else:
            value = r.get("label") or (r.get("name") if r.get("show_name") else None)
            if value:
                x, y = regions.bounding_box(r)[:2]
                self.label(
                    x + 2, y + 2, str(value), paint._font(r.get("font_size", 12)), paint.parse_color(stroke)
                )

    def capture(self, r):
        kind = r["type"]
        img = self.img
        width, height = img.width, img.height
        if kind in overlays.VECTORS | {"strokes"}:
            self.outline(r)
        elif kind == "text":
            self.caption(r)
        elif kind == "arrow":
            paint._draw_arrow(self, r)
        elif kind == "scalebar":
            paint._draw_scalebar(self, r, width, height)
        elif kind == "calibration_bar":
            paint._draw_calibration_bar(self, self, r, width, height)
        elif kind == "time_stamp":
            value = paint.time_stamp_text(r, img, img.display.t, img.display.z)
            font = paint._font(r.get("font_size", 14))
            w, h = paint.text_size(self, value, font)
            x, y = paint.anchor(r.get("position", "Upper Left"), width, height, w, h)
            self.label(x, y, value, font, paint.parse_color(r.get("color"), (255, 255, 255)))
        elif kind == image_marks.KEY:
            self.factor = 2 if width * height <= 4_000_000 else 1
            image_marks.draw_group(self, r, img, self.factor)
        if self.parts:
            return dict(number=self.index, type=kind, name=self.name, parts=self.parts)


def pack(numbers):
    groups = []
    for n in numbers:
        if groups and groups[-1][1] + 1 == n:
            groups[-1][1] = n
        else:
            groups.append([n, n])
    s = ",".join(str(a) if a == b else f"{a}-{b}" for a, b in groups)
    require(len(s) <= 2048, "Choose fewer ranges of annotations.")
    return s


def separate(img, recipe, indices):
    """Prepare a replayable Hide step for exactly the drawings exported on this plane."""
    require(
        isinstance(indices, str) and len(indices) <= 2048,
        "Use one-based annotation numbers or leave blank for visible items.",
    )
    require(len(recipe.get("steps", [])) < 80, "Leave one free step for hiding the original drawings.")
    require(recipe.get("overlays", True) is True, "Turn on Show artwork overlays first.")
    require(
        not recipe.get("cutout") and not recipe.get("presentation"),
        "Use a single image plane without a cutout, montage or 3D view.",
    )
    require(len(img.overlay) <= 5000, "Work with at most 5,000 overlay entries.")
    explicit = bool(indices.strip())
    chosen = sorted(overlays.ids(indices, img.overlay)) if explicit else range(len(img.overlay))
    budget = dict(layers=0, points=0)
    items = []
    remaining = []
    for i in chosen:
        r = img.overlay[i]
        if not overlays.visible(r, img):
            require(not explicit, f"Annotation {i + 1} is hidden or on another plane.")
            continue
        if r.get("type") not in NAMES:
            require(not explicit, f"Annotation {i + 1} is a pixel overlay. Keep it with the image.")
            remaining.append(i + 1)
            continue
        item = Drawing(img, i + 1, title(r), budget).capture(r)
        if item:
            require(len(items) < 1000, "Place up to 1,000 annotations at once.")
            items.append(item)
        else:
            require(not explicit, f"Annotation {i + 1} has no marks on the current plane.")
    require(items, "Select a visible outline, text, arrow, stamp, scale bar or measurement mark.")
    numbers = [v["number"] for v in items]
    selection = pack(numbers)
    step = dict(op="overlay.edit", params=dict(action="Hide", indices=selection))
    if recipe.get("image") is not None:
        step["image"] = recipe["image"]
    return dict(
        width=img.width,
        height=img.height,
        items=items,
        layers=budget["layers"],
        pinned=dict(c=img.display.c, z=img.display.z, t=img.display.t),
        step=step,
        remaining=remaining[:500],
    )
