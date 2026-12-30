"""Import PDF pages from bytes, with no form environment or external references."""

from __future__ import annotations

import base64
import io
import math
import uuid
from collections import Counter

import pypdfium2 as pdf
import pypdfium2.raw as F
from core import require
from pdf_paints import PaintBook
from pdf_source import embedded_project
from pdf_vectors import Label, Parser, Preserve, active, combine, display, finite
from PIL import Image, ImageChops

MIB = 1024**2
MAX_BYTES = 64 * MIB
MAX_LAYERS = 1440
MAX_INPUT_OBJECTS = 20000
MAX_OUTPUT = 60 * MIB
MODES = ("image", "editable", "labels", "vectors")


def numbers(value, n, default):
    if value is None:
        return default
    require(
        isinstance(value, list)
        and 1 <= len(value) <= 64
        and all(type(v) is int and 1 <= v <= n for v in value)
        and len(set(value)) == len(value),
        "Choose 1–64 different page numbers from this PDF.",
    )
    return value


def region(c):
    if c is None:
        return 0, 0, 1, 1
    require(isinstance(c, dict) and set(c) == {"x", "y", "w", "h"}, "Specify the crop using x, y, w and h.")
    x, y, w, h = (c[k] for k in ("x", "y", "w", "h"))
    require(
        all(type(v) in (float, int) and math.isfinite(v) for v in (x, y, w, h))
        and min(x, y) >= 0
        and min(w, h) >= 0.001
        and max(x + w, y + h) <= 1.000001,
        "Keep the crop inside the PDF page. Use fractions from 0 to 1.",
    )
    return x, y, min(1 - x, w), min(1 - y, h)


def thumbnail(im):
    stream = io.BytesIO()
    im.convert("RGB").save(stream, "JPEG", quality=88)
    return "data:image/jpeg;base64," + base64.b64encode(stream.getvalue()).decode("ascii")


def render(page, scale, crop=None, clear=False, annotations=False):
    """Render a bounded crop in upright coordinates without allocating the rest."""
    w, h = page.get_size()
    pw, ph = math.ceil(scale * w), math.ceil(scale * h)
    require(max(pw, ph) <= 250000, "Reduce the PDF page size or rendering resolution.")
    x, y, a, b = crop or (0, 0, 1, 1)
    left, top, right, bottom = round(x * pw), round(y * ph), round((1 - x - a) * pw), round((1 - y - b) * ph)
    rw, rh = pw - left - right, ph - top - bottom
    require(
        min(rw, rh) >= 1 and max(rw, rh) <= 16000 and rw * rh <= 36_000_000,
        "This image would be too large or small. Choose a different crop or resolution.",
    )
    # PdfPage.render rounds the crop margins up. Use interior values so each
    # edge always maps to its requested integer pixel, even at fractional DPI.
    margins = [max(0, (k - 0.25) / scale) for k in (left, bottom, right, top)]
    bmp = page.render(
        scale=scale,
        crop=margins,
        rev_byteorder=True,
        may_draw_forms=False,
        draw_annots=annotations,
        fill_color=(0, 0, 0, 0) if clear else (255, 255, 255, 255),
    )
    try:
        return bmp.to_pil().copy()
    finally:
        bmp.close()


def trim_crop(page):
    w, h = page.get_size()
    im = render(page, min(2, 1152 / max(w, h)), annotations=True)
    mask = ImageChops.difference(im.convert("RGB"), Image.new("RGB", im.size, "white"))
    bbox = mask.point([0 if x <= 4 else 255 for x in range(256)] * 3).getbbox()
    if not bbox:
        return (0, 0, 1, 1)
    l, t, r, b = bbox
    margin = max(2, round(max(im.size) * 0.007))
    x = max(0, l - margin) / im.width
    y = max(0, t - margin) / im.height
    return (x, y, min(1, (r + margin) / im.width) - x, min(1, (b + margin) / im.height) - y)


def annotation_count(page):
    # Link destinations are ignored. Other annotations can cover artwork, so
    # keep the rendered appearance together instead of revealing layers below.
    n = F.FPDFPage_GetAnnotCount(page)
    if n < 0 or n > 1000:
        return max(1, n)
    k = 0
    for i in range(n):
        handle = F.FPDFPage_GetAnnot(page, i)
        if not handle:
            return n
        try:
            k += F.FPDFAnnot_GetSubtype(handle) != F.FPDF_ANNOT_LINK
        finally:
            F.FPDFPage_CloseAnnot(handle)
    return k


def metadata(doc, page, n):
    w, h = page.get_size()
    require(
        finite([w, h], 72000) and min(w, h) > 0, "Use a PDF with finite page dimensions up to 1,000 inches."
    )
    label = doc.get_page_label(n - 1) or str(n)
    name = "Page " + "".join(c for c in label[:45] if c.isprintable()).strip()
    return {
        "number": n,
        "name": name[:60],
        "width": round(w, 4),
        "height": round(h, 4),
        "rotation": page.get_rotation(),
        "objects": max(0, F.FPDFPage_CountObjects(page)),
        "annotations": annotation_count(page),
    }


def chunks(records):
    """Coalesce adjacent fallback layers, retaining paint order."""
    out = []
    for ids, layers in records:
        if not out or (out[-1][1] is None) != (layers is None):
            out.append(([], None if layers is None else []))
        out[-1][0].extend(ids)
        if layers is not None:
            out[-1][1].extend(layers)
    return out


def plan(records, pixels, notes, maximum):
    # Prefer keeping labels when there are more elements than the canvas
    # supports. Merge whole records so a Form cannot appear twice.
    room = min(MAX_LAYERS, maximum - 32)
    cost = sum(len(rows) for _, rows in records if rows is not None)
    if cost > room:
        order = sorted(
            range(len(records)), key=lambda i: -sum(isinstance(row, Label) for row in records[i][1] or [])
        )
        for i in order:
            ids, rows = records[i]
            if rows is None:
                continue
            if len(rows) > room:
                records[i] = (ids, None)
            else:
                room -= len(rows)
        notes.append("Some paths were kept as images to fit the figure layer limit.")
    runs = chunks(records)
    cap = max(1, min(30, 100_000_000 // max(1, pixels)))
    if sum(rows is None for _, rows in runs) > cap:
        scores = [
            (sum(1000 if isinstance(t, Label) else 1 for t in rows), j)
            for j, (_, rows) in enumerate(runs)
            if rows
        ]
        # Outer runs don't subdivide the fallback image, so they are free.
        keep = {0, len(runs) - 1} | {
            j
            for _, j in sorted(((s, i) for s, i in scores if i not in (0, len(runs) - 1)), reverse=True)[
                : cap - 1
            ]
        }
        runs = chunks([(ids, rows if j in keep else None) for j, (ids, rows) in enumerate(runs)])
        notes.append("Dense interleaved artwork was combined into images to preserve drawing order.")
    return runs


class Importer:
    def __init__(self, options):
        mode = options.get("mode", "image")
        dpi = options.get("dpi", 180)
        require(isinstance(mode, str) and mode in MODES, "Choose image, editable, labels or vectors mode.")
        require(type(dpi) is int and 72 <= dpi <= 600, "Choose a resolution from 72 to 600 dpi.")
        self.scale = dpi / 72
        self.mode = mode
        self.crop = region(options.get("crop"))
        self.trim = options.get("trim", False)
        self.clear = options.get("transparent", True)
        self.join = options.get("joinText", True)
        require(
            all(type(v) is bool for v in [self.trim, self.clear, self.join]), "Check the PDF import switches."
        )
        require(
            not self.trim or options.get("crop") is None, "Use manual crop or automatic trimming, not both."
        )
        self.bytes = 0
        self.layers = 0
        self.pixels = 0
        self.tag = "pdf" + uuid.uuid4().hex[:12]
        self.notes = []

    def bitmap(self, page, n, full=False):
        w, h = self.size
        pixels = math.ceil(self.source[0] * self.scale) * math.ceil(self.source[1] * self.scale)
        self.pixels += pixels
        require(self.pixels <= 280_000_000, "Select fewer pages or lower the image resolution.")
        clear = not full or self.clear
        im = render(page, self.scale, self.crop_box, clear=clear, annotations=full)
        bounds = im.getchannel("A").getbbox() if clear and not full else (0, 0, im.width, im.height)
        if not bounds:
            return []
        l, t, r, b = bounds
        out = im.crop(bounds)
        if out.mode == "RGBA" and out.getchannel("A").getextrema()[0] == 255:
            out = out.convert("RGB")
        dst = io.BytesIO()
        out.save(dst, "PNG", compress_level=4)
        self.bytes += dst.tell()
        require(
            self.bytes <= MAX_OUTPUT,
            "The PDF images exceed 60 MiB. Choose fewer pages or reduce the resolution.",
        )
        label = "PDF page" if full else "Artwork"
        return [
            {
                "kind": "image",
                "src": "data:image/png;base64," + base64.b64encode(dst.getvalue()).decode("ascii"),
                "x": w * l / im.width,
                "y": h * t / im.height,
                "w": w * (r - l) / im.width,
                "h": h * (b - t) / im.height,
                "iconName": label + " " + str(n),
                "layerName": label + " " + str(n),
            }
        ]

    def native(self, page, n, meta, notes):
        reason = Counter()
        if meta["annotations"]:
            notes.append("The page has annotations. It was kept as a single image.")
            return self.bitmap(page, n, True)
        if meta["objects"] > MAX_INPUT_OBJECTS:
            notes.append("This page is too complex for individual layers. It was kept as an image.")
            return self.bitmap(page, n, True)
        tp = page.get_textpage()
        try:
            if tp.count_chars() > 100000:
                notes.append(
                    "This page contains too many characters for editable labels. It was kept as an image."
                )
                return self.bitmap(page, n, True)
            objects = list(page.get_objects(max_depth=1, textpage=tp))
            paints = self.book.page(n, objects)
            parser = Parser(page, self.matrix, (0, 0, *self.size), self.mode, tp)
            records = []
            visible = []
            for j, obj in enumerate(objects):
                if not active(obj):
                    continue
                visible.append(j)
                try:
                    values = parser.convert(obj, paint=paints.get(j))
                    if self.join:
                        values = combine(values)
                    if not values:
                        continue
                except (Preserve, pdf.PdfiumError, ArithmeticError, UnicodeError, TypeError) as err:
                    reason[str(err) if isinstance(err, Preserve) else "Unsupported element"] += 1
                    values = None
                if self.join and records and values and len(values) == 1 and isinstance(values[0], Label):
                    previous = records[-1][1]
                    if previous and isinstance(previous[-1], Label) and previous[-1].append(values[0]):
                        records[-1][0].append(j)
                        continue
                records.append(([j], values))
            pixels = math.ceil(self.source[0] * self.scale) * math.ceil(self.source[1] * self.scale)
            runs = plan(records, pixels, notes, 1500)
            if reason:
                notes.append(
                    "Kept as images · " + ", ".join(f"{k} ({v})" for k, v in reason.most_common(6)) + "."
                )
            if not any(rows for _, rows in runs):
                return self.bitmap(page, n, True)
            if not self.clear:
                base = [
                    {
                        "kind": "rect",
                        "x": 0,
                        "y": 0,
                        "w": self.size[0],
                        "h": self.size[1],
                        "color": "#FFFFFF",
                        "layerName": "Page paper",
                    }
                ]
            else:
                base = []
            if all(rows is not None for _, rows in runs):
                return base + [x.layer() if isinstance(x, Label) else x for _, rows in runs for x in rows]

            # Toggle only objects already active on this page. Never enable
            # content which the source document disabled.
            def toggle(indices, state):
                for i in indices:
                    if not F.FPDFPageObj_SetIsActive(objects[i], state):
                        raise Preserve("Unsupported page layers")

            result = base
            toggle(visible, False)
            try:
                for indices, rows in runs:
                    if rows is not None:
                        result.extend(x.layer() if isinstance(x, Label) else x for x in rows)
                    else:
                        toggle(indices, True)
                        result.extend(self.bitmap(page, n))
                        toggle(indices, False)
            finally:
                toggle(visible, True)
            return result
        finally:
            tp.close()

    def convert(self, doc, page, n, meta):
        w, h = page.get_size()
        x, y, a, b = self.crop_box = trim_crop(page) if self.trim else self.crop
        cw, ch = self.source = (w * a, h * b)
        require(
            min(cw, ch) > 0 and max(cw, ch) / min(cw, ch) <= 25,
            "The page or crop is too narrow. Use an aspect ratio between 1:25 and 25:1.",
        )
        scale = min(max(4 / 3, 200 / min(cw, ch)), 5000 / max(cw, ch))
        width, height = self.size = (min(5000, max(200, cw * scale)), min(5000, max(200, ch * scale)))
        self.matrix = display(page).multiply(pdf.PdfMatrix(scale, 0, 0, scale, -x * w * scale, -y * h * scale))
        notes = []
        if self.mode == "image":
            things = self.bitmap(page, n, True)
        else:
            try:
                things = self.native(page, n, meta, notes)
            except (Preserve, pdf.PdfiumError, ArithmeticError, UnicodeError):
                # A partially switched page must never be used for recovery.
                fresh = doc[n - 1]
                try:
                    things = self.bitmap(fresh, n, True)
                finally:
                    fresh.close()
                notes.append("PDFium could not separate each element reliably. The page was kept as an image.")
        kinds = Counter(t["kind"] for t in things)
        if kinds["text"]:
            notes.append(
                "Labels use Cellfolio fonts. Check text spacing and special symbols before publishing."
            )
        if kinds["path"] or kinds["text"]:
            notes.append(
                "Editable pages may include artwork covered by other layers. Use image mode for a flattened copy."
            )
        self.layers += len(things)
        require(self.layers <= 18000, "Choose fewer pages or use image mode to reduce the number of layers.")
        self.notes.extend("Page " + str(n) + " · " + msg for msg in notes)
        for i, t in enumerate(things):
            t["id"] = f"{self.tag}-{n}-{i}"
        output = {
            "id": f"{self.tag}-{n}",
            "name": meta["name"],
            "w": width,
            "h": height,
            "things": things,
            "number": n,
            "counts": dict(kinds),
            "crop": {"x": x, "y": y, "w": a, "h": b},
            "sourceWidth": cw,
            "sourceHeight": ch,
            "notes": notes,
        }
        if 1 <= cw * 25.4 / 72 <= 2500:
            output["printWidth"] = cw * 25.4 / 72
        return output


def read_pdf(params):
    file = params.get("file")
    require(isinstance(file, dict) and isinstance(file.get("bytes"), str), "Provide PDF bytes as base64.")
    data = file["bytes"]
    require(1 <= len(data) <= 4 * ((MAX_BYTES + 2) // 3), "Choose a PDF up to 64 MiB.")
    try:
        raw = base64.b64decode(data, validate=True)
    except (ValueError, TypeError) as err:
        raise ValueError("Provide the original PDF as base64.") from err
    require(len(raw) <= MAX_BYTES and raw.startswith(b"%PDF-"), "Choose a PDF file.")
    try:
        doc = pdf.PdfDocument(raw)
        try:
            require(
                F.FPDF_GetSecurityHandlerRevision(doc) == -1 and F.FPDF_GetDocUserPermissions(doc) & 16,
                "Use an unencrypted PDF with copying permitted.",
            )
            count = len(doc)
            require(1 <= count <= 2000, "Choose a PDF with 1–2,000 pages.")
            inspect = params.get("inspect", False)
            require(type(inspect) is bool, "Specify inspect as a boolean.")
            restore = params.get("restoreProject", False)
            require(type(restore) is bool, "Specify restoreProject as a boolean.")
            if restore:
                require(
                    set(params) <= {"file", "restoreProject"},
                    "Open an attached project separately from PDF pages.",
                )
                attachment = embedded_project(raw, True)
                require(
                    attachment,
                    "This file has no supported Cellfolio project attachment. Import its pages instead.",
                )
                return {"embeddedProject": attachment}
            selection = numbers(
                params.get("pages"), count, list(range(1, min(24, count) + 1)) if inspect else [1]
            )
            importer = Importer(params)
            importer.book = PaintBook(raw)
            thumb = params.get("thumbnail", 0)
            require(
                type(thumb) is int and (thumb == 0 or 100 <= thumb <= 1200),
                "Set thumbnail width to 0 or 100–1,200 pixels.",
            )
            require(
                thumb * thumb * len(selection) <= 40_000_000, "Inspect fewer pages or use smaller thumbnails."
            )
            result = []
            for n in selection:
                page = doc[n - 1]
                try:
                    info = metadata(doc, page, n)
                    if inspect and thumb:
                        info["thumbnail"] = thumbnail(
                            render(page, thumb / max(page.get_size()), annotations=True)
                        )
                    result.append(info if inspect else importer.convert(doc, page, n, info))
                finally:
                    page.close()
            output = {"count": count, "pages": result, "notes": importer.notes}
            if inspect:
                info = embedded_project(raw)
                if info:
                    output["embeddedProject"] = info
            return output
        finally:
            if "importer" in locals():
                importer.book.close()
            doc.close()
    except (pdf.PdfiumError, OSError, RuntimeError) as err:
        raise ValueError("Could not read this PDF. Use an unencrypted, complete file.") from err
