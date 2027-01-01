"""Conservative, read-only hints from unencrypted PCFFGRA4 graph sheets.

The project JSON is authoritative for data and sheet identity. Drawing entries
are optional and version dependent. Read only a small, checked record subset,
skipping opaque fields, linked objects, notes and compressed style extensions.
No numerical observations or analysis settings are taken from the drawing.
"""

from __future__ import annotations

import json
import math
import struct
import unicodedata
import zipfile
import zlib

from core import require

MAX_SHEET = 4 * 1024**2
MAX_TOTAL = 32 * 1024**2


def records(data):
    """Match nested records and their end tags. Do not search strings for tags."""
    require(16 <= len(data) <= MAX_SHEET and data.startswith(b"PCFFGRA4"), "Unknown drawing format.")
    at = 8
    stack = []
    n = 0
    while at < len(data):
        n += 1
        require(n <= 16000 and at + 2 <= len(data), "Incomplete drawing index.")
        key = struct.unpack_from("<H", data, at)[0]
        at += 2
        if key & 0x4000:
            require(stack and stack.pop() == key ^ 0xC000, "Unbalanced drawing.")
            if not stack:
                require(at == len(data), "Unexpected data after drawing.")
            yield key, b""
            continue
        require((n == 1 and key == 0x8001) or stack, "Invalid drawing header.")
        require(at + 4 <= len(data), "Incomplete drawing record.")
        size = struct.unpack_from("<I", data, at)[0]
        at += 4
        require(size <= len(data) - at, "Incomplete drawing record.")
        if key & 0x8000 and key != 0x8003:
            require(len(stack) < 24, "Drawing nesting is too deep.")
            stack.append(key)
        yield key, data[at : at + size]
        at += size
    require(not stack, "Incomplete drawing.")


def label(ob):
    data = ob.get(0x2C, b"")
    spec = ob.get(0x802B, b"")
    if len(spec) != 18 or not 1 <= len(data) <= 640:
        return
    nchars = struct.unpack_from("<H", spec, 6)[0]
    if nchars != len(data):
        return
    runs = ob.get(0x2D, b"")
    page = struct.unpack_from("<H", runs, 28)[0] if len(runs) >= 30 else 0
    try:
        # Only use a known character set, never guess a system code page.
        text = data.decode({1252: "cp1252", 65001: "utf-8"}.get(page, "ascii"))
    except UnicodeError:
        return
    clean = " ".join(text.split())
    if not clean or len(clean) > 160 or any(unicodedata.category(x) in {"Cf", "Cc", "Cs"} for x in clean):
        return
    item = {"text": clean}
    if len(runs) == 32:
        whole = struct.unpack_from("<H", runs, 10)[0]
        exact = struct.unpack_from("<I", runs, 16)[0]
        if 5 <= whole <= 72 and abs(exact / 1000 - whole) < 1:
            item["points"] = exact / 1000
    return item


def axis(v, segments, span):
    if len(v) != 60 or span <= 0:
        return
    # A single linear segment must agree with the axis range and the
    # independent units-per-pixel field at the stored plot width or height.
    lo, hi = struct.unpack_from("<2d", v, 16)
    width = struct.unpack_from("<H", v, 42)[0]
    parts, flags, link = struct.unpack_from("<3H", v, 50)
    seg = segments.get(link)
    if not (width == span and parts == 1 and flags == 0 and seg and len(seg) == 134):
        return
    lower, upper, scale = struct.unpack_from("<3d", seg, 2)
    if not (
        -1e12 <= lo < hi <= 1e12
        and hi - lo > 1e-12
        and lo == lower
        and hi == upper
        and math.isclose((hi - lo) / width, scale, rel_tol=1e-8)
    ):
        return
    step = struct.unpack_from("<d", seg, 54)[0]
    a = {"min": lo, "max": hi}
    if math.isfinite(step) and (hi - lo) / 100 <= step <= hi - lo:
        a["step"] = step
    return a


def parts(data):
    objects = []
    fields = {}
    current = None
    for key, v in records(data):
        if key == 0x8020:
            require(current is None and len(v) == 30 and len(objects) < 512, "Unexpected object list.")
            current = {key: v}
        elif key == 0x4020:
            require(current is not None, "Missing drawing object.")
            objects.append(current)
            current = None
        elif current is not None:
            if key in (0x802B, 0x2C, 0x2D, 0x31, 0x2F, 0x71, 0x8028):
                if key in current:
                    current[key] = b""
                else:
                    current[key] = v
        elif key in (0x8018, 0x13, 0x17, 0x8025, 0xA, 0x8012, 0x8035):
            fields.setdefault(key, []).append(v)
    index = one(fields, 0x8018, 12)
    require(struct.unpack_from("<I", index, 4)[0] == len(objects), "Unexpected object count.")
    return fields, objects


def one(fields, key, size):
    vs = fields.get(key, ())
    require(len(vs) == 1 and len(vs[0]) == size, "Missing drawing header.")
    return vs[0]


def graph(data):
    fields, objects = parts(data)
    require(0x8012 in fields and 0x8035 not in fields, "Expected a graph.")
    bounds = one(fields, 0x13, 48)
    x, y, x2, y2, ident = struct.unpack_from("<4hH", bounds)
    require(0 < x2 - x <= 30000 and 0 < y2 - y <= 30000, "Invalid plot size.")
    require(ident == struct.unpack_from("<H", one(fields, 0x8018, 12))[0], "Inconsistent graph index.")
    captions = []
    legend = []
    traces = 0
    for ob in objects:
        kind = struct.unpack_from("<H", ob[0x8020])[0]
        if kind == 9 and 0x8028 in ob:
            traces += 1
        elif kind == 2:
            captions.append(ob)
        elif kind == 12 and len(legend) < 64:
            legend.append(label(ob))
    info = {"width": x2 - x, "height": y2 - y, "traces": traces}
    # The four standard labels are a set. Decline an unrecognized orientation
    # or partial set instead of guessing that a stray text box is an axis.
    if len(captions) >= 4 and all(len(ob.get(0x71, b"")) == 8 for ob in captions[:4]):
        turns = [ob.get(0x31) for ob in captions[:4]]
        if turns == [struct.pack("<i", x) for x in (0, 0, 900, 2700)]:
            labels = {}
            for name, placeholder, ob in zip(
                ("title", "x", "y", "right"), ("Title", "XTitle", "YTitle", "Y1Title"), captions
            ):
                item = label(ob)
                if item and item["text"] != placeholder:
                    labels[name] = item
            if labels:
                info["labels"] = labels
    if legend and all(legend):
        info["legend"] = legend
    scales = {}
    axes = fields.get(0x17, [])
    segs = fields.get(0x8025, [])
    segments = {struct.unpack_from("<H", v)[0]: v for v in segs if len(v) == 134}
    if traces and len(axes) == 3 and len(segments) == len(segs) == 9:
        for name, v, span in zip(("x", "y"), axes, (x2 - x, y2 - y)):
            desc = axis(v, segments, span)
            if desc:
                scales[name] = desc
    if scales:
        info["axes"] = scales
    return ident, info


def layout(data, linked):
    fields, objects = parts(data)
    require(0x8035 in fields and 0x8012 not in fields, "Expected a layout.")
    w, h = struct.unpack_from("<2I", one(fields, 0xA, 300))
    require(50 <= w <= 5000 and 50 <= h <= 5000, "Unknown page dimensions.")
    # Sheet size is in hundredths of an inch, placements in 1/600 inch.
    w *= 6
    h *= 6
    boxes = {}
    for ob in objects:
        bounds = ob[0x8020]
        if struct.unpack_from("<H", bounds)[0] != 11:
            continue
        ref = ob.get(0x2F)
        require(ref and len(ref) == 2, "Missing panel reference.")
        idx = linked.get(struct.unpack_from("<H", ref)[0])
        x, y, x2, y2 = struct.unpack_from("<4h", bounds, 18)
        require(
            idx is not None and idx not in boxes and 0 <= x < x2 <= w and 0 <= y < y2 <= h, "Ambiguous layout."
        )
        require(x2 - x >= w * 0.04 and y2 - y >= h * 0.04, "Small inset in layout.")
        boxes[idx] = dict(graph=idx, x=x, y=y, w=x2 - x, h=y2 - y)
    require(boxes and len(boxes) == len(linked), "Incomplete layout references.")
    return dict(width=w, height=h, unitsPerInch=600, panels=list(boxes.values()))


def recover(z, output, graph_ids, layout_ids, notes):
    """Unavailable drawing metadata must never block access to the data tables."""
    budget = MAX_TOTAL
    report_budget = 1_500_000
    skipped = 0
    found = 0
    identities = {}

    def read(path, parse):
        nonlocal budget, report_budget, skipped, found
        if path not in z.NameToInfo:
            return
        try:
            entry = z.getinfo(path)
            require(
                not (entry.flag_bits & 1) and entry.compress_type in (zipfile.ZIP_DEFLATED, zipfile.ZIP_STORED),
                "Unsupported drawing encoding.",
            )
            n = entry.file_size
            require(16 <= n <= min(MAX_SHEET, budget), "Oversized drawing.")
            budget -= n
            result = parse(z.read(entry))
            used = len(json.dumps(result, ensure_ascii=True, allow_nan=False))
            require(used <= report_budget, "Too much drawing metadata.")
            report_budget -= used
            found += 1
            return result
        except (
            ValueError,
            KeyError,
            TypeError,
            struct.error,
            zipfile.BadZipFile,
            RuntimeError,
            EOFError,
            zlib.error,
            OSError,
        ):
            skipped += 1

    for i, uid in enumerate(graph_ids):
        if not uid:
            continue
        result = read("graphs/" + uid + "/data.bin", graph)
        if result:
            ident, drawing = result
            identities[i] = ident
            output["graphs"][i]["drawing"] = drawing
    for uid, entry in zip(layout_ids, output["layouts"]):
        refs = entry["graphs"]
        if not uid or not refs or len(refs) > 36 or any(i not in identities for i in refs):
            continue
        links = {identities[i]: i for i in refs}
        if len(links) != len(refs):
            continue
        bounds = read("layouts/" + uid + "/data.bin", lambda data: layout(data, links))
        if bounds:
            entry["drawing"] = bounds
    if found:
        notes.append(
            f"Read {found} saved drawing(s). Check labels, axis limits and placements against the original. Rebuilt plots remain editable."
        )
    if skipped:
        notes.append(
            f"Skipped {skipped} unrecognized or incomplete drawing(s). Worksheet links are independent."
        )
