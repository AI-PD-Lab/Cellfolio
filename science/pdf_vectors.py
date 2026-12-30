"""Convert supported PDF objects to ordinary, bounded Cellfolio layers.

PDFium provides decoded drawing operations and matrices. No PDF text, font,
action or embedded file is executed. Keep unsupported groups for rasterization
as a unit, in their original position in the paint order.
"""

from __future__ import annotations

import ctypes as ct
import math
import re
import unicodedata
from dataclasses import dataclass

import pypdfium2 as pdf
import pypdfium2.raw as F
from fontTools.misc.bezierTools import calcCubicBounds


class Preserve(ValueError):
    """The object needs PDFium's own paint and clipping semantics."""


def check(ok, why="Other artwork"):
    if not ok:
        raise Preserve(why)


def finite(values, limit=1e7):
    return all(math.isfinite(x) and abs(x) <= limit for x in values)


def fmt(v):
    return f"{v:.6f}".rstrip("0").rstrip(".") if abs(v) > 5e-7 else "0"


def active(obj):
    out = ct.c_int()
    check(F.FPDFPageObj_GetIsActive(obj, out))
    return bool(out.value)


def color(obj, stroke=False):
    channels = [ct.c_uint() for _ in range(4)]
    fn = F.FPDFPageObj_GetStrokeColor if stroke else F.FPDFPageObj_GetFillColor
    check(fn(obj, *channels), "Pattern or special color")
    r, g, b, a = (v.value for v in channels)
    check(max(r, g, b, a) <= 255, "Unsupported color")
    return f"#{r:02X}{g:02X}{b:02X}", a / 255


def point(segment):
    x, y = ct.c_float(), ct.c_float()
    check(segment and F.FPDFPathSegment_GetPoint(segment, x, y))
    p = (x.value, y.value)
    check(finite(p))
    return p


def rect(points):
    xs, ys = zip(*points)
    return min(xs), min(ys), max(xs), max(ys)


def corners(box):
    a, b, c, d = box
    return ((a, b), (a, d), (c, d), (c, b))


def near(box, outer, eps=0.015):
    a, b, c, d = box
    l, t, r, u = outer
    return a >= l - eps and b >= t - eps and c <= r + eps and d <= u + eps


def overlap(box, other):
    l, t, r, b = box
    x, y, u, v = other
    return r >= x and l <= u and t <= v and b >= y


def uncut(obj, bounds):
    clip = F.FPDFPageObj_GetClipPath(obj)
    if not clip:
        return True
    paths = F.FPDFClipPath_CountPaths(clip)
    if paths <= 0:
        return True
    if paths > 8:
        return False
    for j in range(paths):
        count = F.FPDFClipPath_CountPathSegments(clip, j)
        if count not in [4, 5]:
            return False
        pts = []
        for i in range(count):
            s = F.FPDFClipPath_GetPathSegment(clip, j, i)
            if not s or F.FPDFPathSegment_GetType(s) != (
                F.FPDF_SEGMENT_MOVETO if i == 0 else F.FPDF_SEGMENT_LINETO
            ):
                return False
            pts.append(point(s))
        if count == 5 and pts.pop() != pts[0]:
            return False
        box = rect(pts)
        if len(set(pts)) != 4 or set(pts) != set(corners(box)):
            return False
        if any(a != x and b != y for (a, b), (x, y) in zip(pts, pts[1:] + pts[:1])):
            return False
        if not near(bounds, box):
            return False
    return True


def display(page):
    """Convert PDF page coordinates to the upright visible page, origin at top left."""
    l, b, r, t = page.get_bbox()
    return pdf.PdfMatrix(
        *{
            0: (1, 0, 0, -1, -l, t),
            90: (0, 1, 1, 0, -b, -l),
            180: (-1, 0, 0, 1, r, -b),
            270: (0, -1, -1, 0, t, r),
        }[page.get_rotation()]
    )


def path_style(obj, matrix):
    fill, stroke = ct.c_int(), ct.c_int()
    check(F.FPDFPath_GetDrawMode(obj, fill, stroke))
    has_fill = fill.value in [F.FPDF_FILLMODE_ALTERNATE, F.FPDF_FILLMODE_WINDING]
    has_stroke = stroke.value != 0
    if not has_fill and not has_stroke:
        return None, 1
    style = {}
    alpha = None
    if has_fill:
        style["color"], alpha = color(obj)
        if fill.value == F.FPDF_FILLMODE_ALTERNATE:
            style["evenOdd"] = True
    else:
        style["noFill"] = True
    det = abs(matrix.a * matrix.d - matrix.b * matrix.c)
    check(det > 1e-14)
    unit = math.sqrt(det)
    if has_stroke:
        style["stroke"], opacity = color(obj, True)
        check(alpha is None or (alpha == opacity == 1), "Separate fill and stroke transparency")
        alpha = opacity
        width = ct.c_float()
        check(F.FPDFPageObj_GetStrokeWidth(obj, width) and math.isfinite(width.value))
        check(width.value >= 0)
        if width.value == 0:
            style["weight"] = 0.75
        else:
            unit = min(max(unit, 0.1 / width.value), 100 / width.value)
            style["weight"] = min(100, max(0.1, width.value * unit))
        cap = F.FPDFPageObj_GetLineCap(obj)
        join = F.FPDFPageObj_GetLineJoin(obj)
        if cap in (1, 2):
            style["cap"] = "round" if cap == 1 else "square"
        if join in (1, 2):
            style["join"] = "round" if join == 1 else "bevel"
        count = F.FPDFPageObj_GetDashCount(obj)
        check(0 <= count <= 32, "Long dash pattern")
        if count:
            values = (ct.c_float * count)()
            phase = ct.c_float()
            check(F.FPDFPageObj_GetDashArray(obj, values, count))
            check(F.FPDFPageObj_GetDashPhase(obj, phase) and abs(phase.value) < 1e-5, "Offset dashed line")
            vals = [v * unit for v in values]
            check(finite(vals, 5e4) and min(vals) >= 0 and sum(vals) > 0)
            style["dashes"] = vals
    if alpha == 0:
        return None, unit
    if alpha < 1:
        style["opacity"] = alpha
    else:
        check(not F.FPDFPageObj_HasTransparency(obj), "Soft mask or blend mode")
    return style, unit


def shape(obj, m, paint=None):
    style, unit = path_style(obj, m)
    if not style:
        return []
    n = F.FPDFPath_CountSegments(obj)
    if n <= 1:
        return []
    check(n <= 18000, "Complex paths")
    data = []
    bounds = []
    original = []
    oldcurve = []
    first = last = None
    bezier = []
    origin = None
    start = prev = None
    for j in range(n):
        seg = F.FPDFPath_GetPathSegment(obj, j)
        x, y = point(seg)
        if origin is None:
            origin = (x, y)
        absolute = m.on_point(x, y)
        check(finite(absolute, 50000))
        local = ((x - origin[0]) * unit, (y - origin[1]) * unit)
        check(finite(local, 1e7))
        k = F.FPDFPathSegment_GetType(seg)
        if paint:
            if k == F.FPDF_SEGMENT_BEZIERTO:
                check(last is not None)
                oldcurve.append((x, y))
                if len(oldcurve) == 3:
                    a, b, u, v = calcCubicBounds(last, *oldcurve)
                    original.extend([(a, b), (u, v)])
                    oldcurve = []
                    last = (x, y)
            else:
                if k == F.FPDF_SEGMENT_MOVETO:
                    first = (x, y)
                else:
                    check(last is not None)
                    original.extend([last, (x, y)])
                last = (x, y)
            if F.FPDFPathSegment_GetClose(seg):
                last = first
        coords = fmt(local[0]) + " " + fmt(local[1])
        if k == F.FPDF_SEGMENT_BEZIERTO:
            check(prev is not None)
            data.append(("C" if not bezier else " ") + coords)
            bezier.append(absolute)
            if len(bezier) == 3:
                x0, y0, x1, y1 = calcCubicBounds(prev, *bezier)
                bounds.extend([(x0, y0), (x1, y1)])
                prev = absolute
                bezier = []
        else:
            check(not bezier)
            if k == F.FPDF_SEGMENT_MOVETO:
                start = absolute
                data.append("M" + coords)
            else:
                check(k == F.FPDF_SEGMENT_LINETO and prev is not None)
                data.append("L" + coords)
                bounds.extend((prev, absolute))
            prev = absolute
        if F.FPDFPathSegment_GetClose(seg):
            check(not bezier and start is not None)
            data.append("Z")
            prev = start
    check(not bezier)
    if not bounds:
        return []
    left, top, right, bottom = rect(bounds)
    if right - left < 0.0001 and bottom - top < 0.0001 and not style.get("stroke"):
        return []
    w, h = max(0.1, right - left), max(0.1, bottom - top)
    check(w <= 50000 and h <= 50000)
    x, y = (left + right - w) / 2, (top + bottom - h) / 2
    u, v = m.on_point(*origin)
    mat = [m.a / (unit * w), m.b / (unit * h), m.c / (unit * w), m.d / (unit * h), (u - x) / w, (v - y) / h]
    check(finite(mat, 1e8))
    if paint:
        check(original and not style.get("noFill"), "Complex gradient")
        p = paint.fill(obj, rect(original))
        style["color"] = p["color"]
        paints = [p]
        if "stroke" in style:
            sf = math.sqrt(abs(m.a * m.d - m.b * m.c)) / unit
            weight = style["weight"] * sf
            check(0.01 <= weight <= 500, "Special outline")
            edge = {
                "kind": "stroke",
                "color": style["stroke"],
                "primary": True,
                "width": weight,
                "cap": style.get("cap", "butt"),
                "join": style.get("join", "miter"),
            }
            if style.get("dashes"):
                dashes = [d * sf for d in style["dashes"]]
                check(max(dashes) <= 5000)
                edge["dashes"] = dashes
            paints.append(edge)
        style["appearance"] = {"paints": paints}
    return [dict(kind="path", x=x, y=y, w=w, h=h, d="".join(data), matrix=mat, **style)]


@dataclass
class Label:
    string: str
    x: float
    y: float
    ux: float
    uy: float
    width: float
    fs: float
    font: str
    style: dict

    def append(self, next_label):
        q = next_label
        if not isinstance(q, Label) or self.style != q.style or self.font != q.font:
            return False
        if abs(self.fs - q.fs) > 0.003 * self.fs or abs(self.ux - q.ux) + abs(self.uy - q.uy) > 0.001:
            return False
        a, b = q.x - self.x, q.y - self.y
        cross = a * self.uy - b * self.ux
        forward = a * self.ux + b * self.uy
        gap = (forward - self.width) / self.fs
        if abs(cross) > self.fs * 0.06 or not -0.32 <= gap <= 0.65 or forward <= 0:
            return False
        sep = " " if gap > 0.19 and not self.string.endswith(" ") and not q.string.startswith(" ") else ""
        if self.width + q.width >= 30000 or len(self.string) + len(q.string) > 1700:
            return False
        self.string += sep + q.string
        self.width = forward + q.width
        return True

    def layer(self):
        # The editor centers each text frame on a baseline at h/2 + 0.345 em.
        w = max(self.width, self.fs * 0.12)
        h = self.fs * 1.25
        cx = self.x + self.ux * w / 2 + self.uy * 0.345 * self.fs
        cy = self.y + self.uy * w / 2 - self.ux * 0.345 * self.fs
        return dict(
            kind="text",
            text=self.string.rstrip(),
            x=cx - w / 2,
            y=cy - h / 2,
            w=w,
            h=h,
            fs=self.fs,
            align="start",
            rot=math.degrees(math.atan2(self.uy, self.ux)),
            layerName=self.string.strip()[:70],
            fitPDF=True,
            **self.style,
        )


def label(obj, m, parent, box):
    mode = F.FPDFTextObj_GetTextRenderMode(obj)
    if mode == 3:
        return []
    check(mode == 0, "Outlined or clipping text")
    content = obj.extract()
    if not content and (box[2] - box[0] < 0.001 or box[3] - box[1] < 0.001):
        return []
    check(
        content
        and len(content) <= 1700
        and "\ufffd" not in content
        and not any(unicodedata.category(v) in ("Cc", "Cs", "Co") for v in content),
        "Missing or special glyphs",
    )
    if not content.strip():
        return []
    ink, alpha = color(obj)
    if not alpha:
        return []
    check(alpha < 1 or not F.FPDFPageObj_HasTransparency(obj), "Text has a soft mask")
    font = obj.get_font()
    name = (font.get_base_name() or font.get_family_name() or "").lower()
    bold = font.get_weight() >= 600 or bool(re.search("bold|heavy|black|demi|semib", name))
    italic = bool(re.search("italic|slanted|oblique", name))
    family = (
        "Courier New"
        if re.search("mono|courier|consolas|menlo|fixed", name)
        else "Times New Roman"
        if re.search("times|serif|garamond|georgia|cambria", name) and "sans" not in name
        else "Arial"
    )
    style = {"color": ink, "family": family}
    if bold:
        style["bold"] = True
    if italic:
        style["italic"] = True
    if alpha < 1:
        style["opacity"] = alpha
    length = math.hypot(m.a, m.b)
    height = math.hypot(m.c, m.d)
    fs = height * obj.get_font_size()
    check(0.1 <= fs <= 5000 and length > 1e-8 and height > 1e-8)
    check((m.b * m.c - m.a * m.d) / (length * height) > 0.998, "Skewed or reflected labels")
    ux, uy = m.a / length, m.b / length
    # A rotated rectangle inflated in page axes would overestimate label width.
    # Use the advance along its baseline when PDFium exposes the four corners.
    try:
        quad = obj.get_quad_points()
    except (pdf.PdfiumError, ValueError):
        quad = corners(box)
    visible = [parent.on_point(*p) for p in quad]
    end = max((a - m.e) * ux + (b - m.f) * uy for a, b in visible)
    if not math.isfinite(end) or end < 0:
        raise Preserve("Special text position")
    estimated = end + min(0.045 * fs, 0.25 * end)
    check(0.001 < estimated < 25000 and finite([m.e, m.f], 20000), "Text size or position")
    return [Label(content, m.e, m.f, ux, uy, estimated, fs, name, style)]


def combine(records):
    out = []
    for item in records:
        if out and isinstance(out[-1], Label) and out[-1].append(item):
            continue
        out.append(item)
    return out


class Parser:
    def __init__(self, page, matrix, clip, mode, textpage):
        self.textpage = textpage
        self.page = page
        self.matrix = matrix
        self.clip = clip
        self.mode = mode
        self.visited = 0
        self.segments = 0

    def convert(self, o, parent=None, level=0, paint=None):
        check(paint is not False, "Pattern, mask or nested artwork")
        self.visited += 1
        check(self.visited <= 20000 and level <= 10, "Deep or complex artwork")
        if parent is None:
            parent = self.matrix
        if not active(o):
            return []
        k = o.type
        if k == F.FPDF_PAGEOBJ_IMAGE:
            raise Preserve("Embedded image")
        if k == F.FPDF_PAGEOBJ_SHADING:
            raise Preserve("Shading or gradient")
        if self.mode == "labels" and k == F.FPDF_PAGEOBJ_PATH:
            raise Preserve("Original drawing")
        if self.mode == "vectors" and k == F.FPDF_PAGEOBJ_TEXT:
            raise Preserve("Original text")
        box = o.get_bounds()
        check(finite(box))
        page_box = rect([parent.on_point(*p) for p in corners(box)])
        if not overlap(page_box, self.clip):
            return []
        check(uncut(o, box), "Clipped artwork")
        m = o.get_matrix().multiply(parent)
        check(finite(m.get()))
        if k == F.FPDF_PAGEOBJ_FORM:
            check(not F.FPDFPageObj_HasTransparency(o), "Transparency group")
            check(F.FPDFFormObj_CountObjects(o) <= 1500, "Large embedded drawing")
            rows = []
            for child in self.page.get_objects(max_depth=1, form=o, textpage=self.textpage):
                rows.extend(self.convert(child, m, level + 1))
            return rows
        if k == F.FPDF_PAGEOBJ_TEXT:
            check(near(page_box, self.clip, 0.1), "Label crosses page edge")
            return label(o, m, parent, box)
        if k == F.FPDF_PAGEOBJ_PATH:
            self.segments += max(0, F.FPDFPath_CountSegments(o))
            check(self.segments <= 200000, "Complex paths")
            paths = shape(o, m, paint)
            for p in paths:
                check(
                    near((p["x"], p["y"], p["x"] + p["w"], p["y"] + p["h"]), self.clip, 0.11),
                    "Artwork crosses page edge",
                )
            return paths
        raise Preserve("Unsupported artwork")
