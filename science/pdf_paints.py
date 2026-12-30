"""Read the color operators that PDFium can expose as placeholder RGB values.

Only simple axial and concentric radial shadings with explicit component
functions are editable. A pattern with unknown paint semantics stays a rendered
layer in the original stacking order. No PDF calculator function is evaluated.
"""

from __future__ import annotations

import io
import math
import re
from dataclasses import dataclass

import pypdf
import pypdfium2.raw as F
from pdf_vectors import Preserve, check, finite
from pypdf.errors import PyPdfError
from pypdfium2 import PdfMatrix

PAINT_ERRORS = (
    PyPdfError,
    TypeError,
    IndexError,
    AttributeError,
    ArithmeticError,
    KeyError,
    OSError,
    RuntimeError,
    ValueError,
    AssertionError,
    EOFError,
)


def deref(value):
    for _ in range(4):
        if not isinstance(value, pypdf.generic.IndirectObject):
            return value
        value = value.get_object()
    raise Preserve("Nested paint references")


def resource(resources, kind, name):
    return deref(deref(resources[kind])[name])


def sequence(seq, count):
    seq = deref(seq)
    check(isinstance(seq, list) and len(seq) == count)
    values = [float(v) for v in seq]
    check(finite(values))
    return values


def unit(data):
    check(min(data) >= -1e-6 and max(data) <= 1.000001)
    return [min(1, max(0, t)) for t in data]


def endpoints(f, size):
    check(f.get("/FunctionType") == 2 and f.get("/N") == 1)
    check(sequence(f.get("/Domain"), 2) == [0, 1])
    return [unit(sequence(f[name], size)) for name in ("/C0", "/C1")]


def stops(fn, size):
    if fn.get("/FunctionType") == 2:
        first, last = endpoints(fn, size)
        return [[0, first], [1, last]]
    check(fn.get("/FunctionType") == 3 and sequence(fn.get("/Domain"), 2) == [0, 1])
    functions = fn["/Functions"]
    count = len(functions)
    check(1 <= count <= 19)
    bounds = unit([0, *sequence(fn["/Bounds"], count - 1), 1])
    check(bounds == sorted(bounds))
    enc = sequence(fn["/Encode"], count * 2)
    result = []
    for i, element in enumerate(functions):
        v = endpoints(deref(element), size)
        order = enc[2 * i : 2 * i + 2]
        check(order in ([0, 1], [1, 0]))
        if order[0]:
            v.reverse()
        if not result or v[0] != result[-1][1]:
            result.append([bounds[i], v[0]])
        result.append([bounds[i + 1], v[1]])
    check(len(result) <= 20)
    return result


def axial(s):
    check(s.get("/PatternType") == 2 and "/ExtGState" not in s)
    mat = sequence(s.get("/Matrix", [1, 0, 0, 1, 0, 0]), 6)
    d = s["/Shading"]
    typ = d.get("/ShadingType")
    check(typ in (2, 3) and "/BBox" not in d)
    coords = sequence(d["/Coords"], 4 if typ == 2 else 6)
    check(sequence(d.get("/Domain", [0, 1]), 2) == [0, 1])
    check(len(d["/Extend"]) == 2 and all(bool(v) for v in d["/Extend"]))
    space = d["/ColorSpace"]
    check(space in ("/DeviceRGB", "/DeviceGray"))
    values = stops(d["/Function"], 3 if space == "/DeviceRGB" else 1)
    return mat, coords, values


def tile(pattern):
    # A full-page tile with one opaque rectangle can carry a color gradient and
    # a separate luminosity gradient for opacity. Reject arbitrary tile streams.
    check(pattern.get("/PaintType") == 1 and "/Matrix" not in pattern)
    x, y, u, v = sequence(pattern["/BBox"], 4)
    check(x == y == 0 and u == pattern["/XStep"] and v == pattern["/YStep"])

    def path(obj, mask):
        content = obj.get_data()
        check(len(content) < 1024)
        match = re.fullmatch(
            rb"\s*(?:(/[\w.-]+)\s+gs\s+)?/Pattern\s+cs\s+(/[\w.-]+)\s+scn\s+([-+.\d]+)\s+([-+.\d]+)\s+([-+.\d]+)\s+([-+.\d]+)\s+re\s+f\s*",
            content,
        )
        check(match and bool(match[1]) == mask)
        check([float(match[i]) for i in range(3, 7)] == [x, y, u, v])
        r = obj["/Resources"]
        return resource(r, "/Pattern", match[2].decode("ascii")), resource(
            r, "/ExtGState", match[1].decode("ascii")
        ) if mask else None

    shade, state = path(pattern, True)
    check(set(state) <= {"/Type", "/SMask"} and state["/SMask"]["/S"] == "/Luminosity")
    mask = state["/SMask"]["/G"]
    check("/Matrix" not in mask and mask["/Group"]["/CS"] == "/DeviceGray")
    alpha, _ = path(mask, False)
    mat, coords, colors = axial(shade)
    m2, c2, opacity = axial(alpha)
    check(mat == m2 and coords == c2 and [v[0] for v in colors] == [v[0] for v in opacity])
    check(all(len(t[1]) == 1 for t in opacity))
    return mat, coords, colors, [t[1][0] for t in opacity]


def inverse(m):
    a, b, c, d, e, f = m.get()
    det = a * d - b * c
    check(abs(det) > 1e-16)
    return PdfMatrix(d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det)


def hexcolor(v):
    if len(v) == 1:
        v = v * 3
    return "#" + "".join(f"{round(255 * c):02X}" for c in v)


@dataclass
class Shade:
    coords: list
    matrix: list
    stops: list

    def fill(self, obj, box):
        x, y, u, v = box
        check(u > x and v > y)
        # PDF pattern matrices map to default page space. SVG gradients are in
        # the untransformed path's bounding box. Map between the two directly.
        to_box = (
            PdfMatrix(*self.matrix)
            .multiply(inverse(obj.get_matrix()))
            .multiply(PdfMatrix(1 / (u - x), 0, 0, 1 / (v - y), -x / (u - x), -y / (v - y)))
        )
        extras = {}
        coords = self.coords
        if len(coords) == 4:
            kind = "linear"
            a, b, c, d = coords
            s, t = to_box.on_point(a, b)
            # Transform the gradient as a covector to preserve a color level
            # under anisotropic scaling, rotation and shear.
            inv = inverse(to_box)
            g = (c - a) ** 2 + (d - b) ** 2
            check(g > 1e-15)
            gx = ((c - a) * inv.a + (d - b) * inv.b) / g
            gy = ((c - a) * inv.c + (d - b) * inv.d) / g
            d2 = gx * gx + gy * gy
            check(d2 > 1e-12)
            dx = gx / d2
            dy = gy / d2
        else:
            kind = "radial"
            a, b, start, c, d, r = coords
            check(abs(a - c) < 0.00001 and abs(b - d) < 0.00001 and start == 0 and r > 0)
            s, t = to_box.on_point(a, b)
            # Eigenvectors of B B' give the principal axes of the projected circle.
            xx = to_box.a**2 + to_box.c**2
            yy = to_box.b**2 + to_box.d**2
            xy = to_box.a * to_box.b + to_box.c * to_box.d
            gap = math.hypot(xx - yy, 2 * xy)
            a1 = (xx + yy + gap) * 0.5
            a2 = (xx + yy - gap) * 0.5
            check(a2 > 0)
            ratio = math.sqrt(a2 / a1)
            check(0.01 <= ratio <= 10)
            angle = 0.5 * math.atan2(2 * xy, xx - yy)
            dx = r * math.sqrt(a1) * math.cos(angle)
            dy = r * math.sqrt(a1) * math.sin(angle)
            extras["radius"] = ratio
        check(finite([s, t, s + dx, t + dy], 10) and math.hypot(dx, dy) > 0.0001)
        return dict(
            kind="fill",
            type=kind,
            primary=True,
            start=[s, t],
            end=[s + dx, t + dy],
            stops=self.stops,
            color=self.stops[0][1],
            **extras,
        )


def shading(pat):
    if pat.get("/PatternType") == 1:
        mat, coords, colors, opacity = tile(pat)
    else:
        mat, coords, colors = axial(pat)
        opacity = [1] * len(colors)
    return Shade(coords, mat, [[a, hexcolor(b), c] for (a, b), c in zip(colors, opacity)])


def guarded(obj):
    if not obj:
        return False
    resources = deref(obj)
    return bool(resources.get("/Pattern") or resources.get("/ExtGState"))


def graphics(resources, operations, npaths):
    # Track only color and opacity state. Geometry and actual page coordinates
    # always come from PDFium. A mismatch prevents path-index assumptions.
    state = [None, None, False]
    stack = []
    fills = []
    text = False
    forms = False
    cache = {}
    start = False
    for args, op in operations:
        if op == b"q":
            check(len(stack) < 4096)
            stack.append(list(state))
        elif op == b"Q":
            check(stack)
            state = stack.pop()
        elif op == b"gs":
            v = resource(resources, "/ExtGState", args[0])
            if "/SMask" in v:
                state[2] = v["/SMask"] != "/None"
            if v.get("/BM", "/Normal") not in ("/Normal", "/Compatible"):
                raise Preserve("Blend modes")
        elif op in (b"cm", b"W", b"W*"):
            continue
        elif op in (b"g", b"rg", b"k", b"cs", b"sc", b"scn", b"G", b"RG", b"K", b"CS", b"SC", b"SCN"):
            state[int(op.isupper())] = (
                str(args[-1]) if op.lower() == b"scn" and args and isinstance(args[-1], str) else None
            )
        elif op in (b"m", b"re"):
            start = True
        elif op == b"n":
            start = False
        elif op in (b"f", b"F", b"f*", b"B", b"B*", b"b", b"b*", b"s", b"S"):
            if not start:
                continue
            start = False
            fill = op not in (b"s", b"S")
            stroke = op not in (b"f", b"F", b"f*")
            item = None
            if state[2] or (stroke and state[1]):
                item = False
            elif fill and state[0]:
                k = state[0]
                if k not in cache:
                    check(len(cache) < 2500)
                    try:
                        cache[k] = shading(resource(resources, "/Pattern", k))
                    except PAINT_ERRORS:
                        cache[k] = False
                item = cache[k]
            fills.append(item)
        elif op in (b"Tj", b"TJ", b"'", b'"') and any(state):
            text = True
        elif op == b"Do":
            o = resource(resources, "/XObject", args[0])
            if o.get("/Subtype") == "/Form" and (any(state) or guarded(o.get("/Resources")) or o.get("/Group")):
                forms = True
    if len(fills) != npaths:
        if any(v is not None for v in fills):
            fills = [False] * npaths
        else:
            fills = [None] * npaths
    return fills, text, forms


class PaintBook:
    def __init__(self, raw):
        self.raw = raw
        self.reader = None
        self.failed = False

    def close(self):
        if self.reader is not None:
            self.reader.close()

    def page(self, number, objects):
        with pypdf.apply_configuration(
            maximum_declared_stream_length=32 * 1024**2,
            array_based_stream_maximum_output_length=24 * 1024**2,
            stream_parsing_work_maximum_count=500000,
            zlib_maximum_output_length=24 * 1024**2,
            stream_decoding_work_maximum_length=96 * 1024**2,
            page_tree_maximum_entries=5000,
            stream_filters_maximum_length=8,
        ):
            if self.failed:
                raise Preserve("Special page colors")
            if self.reader is None:
                try:
                    self.reader = pypdf.PdfReader(
                        io.BytesIO(self.raw),
                        strict=True,
                        xref_stream_maximum_entries=400000,
                        xref_rebuild_maximum_entries=400000,
                    )
                except PAINT_ERRORS:
                    self.failed = True
                    raise Preserve("Unsupported page description") from None
            try:
                if "/OCProperties" in self.reader.root_object:
                    raise Preserve("Optional PDF layers")
                p = self.reader.pages[number - 1]
                resources = deref(p.get("/Resources", {}))
                forms = any(o.type == F.FPDF_PAGEOBJ_FORM for o in objects)
                if not guarded(resources) and not forms:
                    return {}
                stream = p.get_contents()
                if stream is None:
                    return {}
                check(len(stream.get_data()) <= 24 * 1024**2)
                ops = stream.operations
                check(len(ops) <= 250000)
                ids = [i for i, o in enumerate(objects) if o.type == F.FPDF_PAGEOBJ_PATH]
                fills, special_text, special_form = graphics(resources, ops, len(ids))
                mapped = dict(zip(ids, fills))
                for i, o in enumerate(objects):
                    if (o.type == F.FPDF_PAGEOBJ_TEXT and special_text) or (
                        o.type == F.FPDF_PAGEOBJ_FORM and special_form
                    ):
                        mapped[i] = False
                return mapped
            except Preserve:
                raise
            except PAINT_ERRORS:
                raise Preserve("Unsupported page description") from None
