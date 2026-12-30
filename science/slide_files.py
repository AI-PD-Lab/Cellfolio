"""Read slides locally from the Open Packaging container, never through Office.

Only bounded XML parts and embedded images are opened. Ignore all external
relationships, custom programs, scripts, embedded files and media players.
"""

from __future__ import annotations

import base64
import io
import posixpath
import uuid
from urllib.parse import unquote
from zipfile import ZIP_DEFLATED, ZIP_STORED, BadZipFile, ZipFile

from core import require
from defusedxml.ElementTree import fromstring
from PIL import Image, ImageOps
from slide_drawing import Slide
from slide_styles import attr, find, flag, numeric, tag, text_content, value

MIB = 1024**2
XML_MAX = 16 * MIB
MAX_DECK = 64 * MIB
MAX_PART = 48 * MIB


class Deck:
    def __init__(self, archive):
        self.zip = archive
        self.serial = uuid.uuid4().hex[:12]
        self.parts = {}
        self.relationships = {}
        self.images = {}
        self.used = 0
        self.image_bytes = 0
        self.nodes = 0
        self.pixels = 0
        self.notes = []
        self.page = 0
        require(0 < len(archive.infolist()) <= 12000, "Use a presentation with fewer package parts.")
        expanded = 0
        for info in archive.infolist():
            if info.is_dir():
                continue
            path = info.filename
            require(
                path
                and not path.startswith("/")
                and ".." not in path.split("/")
                and ":" not in path
                and "\\" not in path
                and len(path) < 1200
                and posixpath.normpath(path) == path
                and path not in self.parts,
                "Choose a valid presentation without duplicate or unsafe entries.",
            )
            expanded += info.file_size
            require(
                expanded <= 384 * MIB and info.file_size <= 128 * MIB, "Use a smaller PowerPoint presentation."
            )
            self.parts[path] = info
        require(
            "[Content_Types].xml" in self.parts and "ppt/presentation.xml" in self.parts,
            "Choose a PowerPoint presentation in PPTX format.",
        )
        types = self.xml("[Content_Types].xml")
        require(
            not any("macroenabled" in node.get("ContentType", "").lower() for node in types),
            "Save a macro-free .pptx copy before importing.",
        )
        self.root = self.xml("ppt/presentation.xml")
        require(tag(self.root) == "presentation", "This is not a PowerPoint presentation.")
        size = find(self.root, "sldSz")
        w, h = numeric(attr(size, "cx")), numeric(attr(size, "cy"))
        require(
            w >= 1000 and h >= 1000 and max(w, h) <= min(w, h) * 25,
            "Choose a slide size with an aspect ratio up to 25:1.",
        )
        self.scale = min(5000 / max(w, h), max(1 / 9525, 200 / min(w, h)))
        self.w, self.h = round(w * self.scale, 4), round(h * self.scale, 4)
        rels = self.rels("ppt/presentation.xml")
        self.slides = []
        for node in self.root.findall("{*}sldIdLst/{*}sldId"):
            link = rels.get(value(node, "id"), ("", None))
            require(link[0] == "slide" and link[1] in self.parts, "A slide in this presentation is missing.")
            self.slides.append(link[1])
        require(0 < len(self.slides) <= 600, "Choose a presentation with 1 to 600 slides.")
        self.defaults = find(self.root, "defaultTextStyle")

    def warn(self, s):
        note = f"Slide {self.page} · {s}" if self.page else s
        if note not in self.notes:
            if len(self.notes) < 50:
                self.notes.append(note)
            elif len(self.notes) == 50:
                self.notes.append("More items may differ. Check the original slides.")

    def get(self, path, limit=MAX_PART):
        info = self.parts.get(path)
        require(
            info is not None
            and not info.flag_bits & 1
            and info.compress_type in {ZIP_STORED, ZIP_DEFLATED}
            and info.file_size <= limit,
            "Choose an unencrypted presentation with smaller slide parts.",
        )
        self.used += info.file_size
        require(self.used <= 512 * MIB, "Use fewer slides or a smaller presentation.")
        return self.zip.read(info)

    def xml(self, path):
        root = fromstring(self.get(path, XML_MAX), forbid_dtd=True, forbid_entities=True, forbid_external=True)
        todo = [(root, 0)]
        while todo:
            node, d = todo.pop()
            self.nodes += 1
            require(d <= 72 and self.nodes <= 1200000, "This slide structure is too large or deeply nested.")
            todo.extend((child, d + 1) for child in node)
        return root

    def rels(self, path):
        if path in self.relationships:
            return self.relationships[path]
        result = self.relationships[path] = {}
        folder, name = posixpath.split(path)
        relationships = posixpath.join(folder, "_rels", name + ".rels")
        if relationships not in self.parts:
            return result
        for link in self.xml(relationships):
            key, kind = link.get("Id"), link.get("Type", "").split("/")[-1]
            if kind not in {"slide", "slideMaster", "slideLayout", "theme", "image", "chart"}:
                continue
            ref = unquote(link.get("Target", ""))
            if (
                link.get("TargetMode", "").lower() == "external"
                or not ref
                or any(c in ref for c in (":", "\\", "?", "#", "\0"))
                or ref.startswith("//")
            ):
                continue
            target = posixpath.normpath(posixpath.join(folder, ref)).lstrip("/")
            if target not in self.parts:
                continue
            require(key and key not in result, "Check the relationships in this PowerPoint file.")
            result[key] = (kind, target)
        return result

    def part(self, path, kind, key=None):
        if not path:
            return None
        return next(
            (
                target
                for name, (role, target) in self.rels(path).items()
                if role == kind and (key is None or key == name)
            ),
            None,
        )

    def image(self, path):
        if path not in self.images:
            data = self.get(path)
            try:
                with Image.open(io.BytesIO(data), formats=("PNG", "JPEG", "TIFF", "GIF", "WEBP", "BMP")) as im:
                    require(
                        im.width * im.height <= 40000000 and max(im.size) <= 20000,
                        "Use smaller images on the slide.",
                    )
                    self.pixels += im.width * im.height
                    require(self.pixels <= 180000000, "Choose a smaller set of slides with fewer images.")
                    if getattr(im, "is_animated", False):
                        self.warn("Only the first frame of an animated picture was imported.")
                    im = ImageOps.exif_transpose(im)
                    if max(im.size) > 4096:
                        self.warn("Large pictures were reduced to 4,096 pixels on their longest edge.")
                        im.thumbnail((4096, 4096), Image.Resampling.LANCZOS)
                    out = io.BytesIO()
                    im.convert("RGBA").save(out, "PNG", compress_level=4)
                    encoded = base64.b64encode(out.getvalue()).decode("ascii")
            except (OSError, SyntaxError, Image.DecompressionBombError):
                self.warn("A picture format could not be decoded. Export it as PNG first.")
                self.images[path] = None
                return None
            self.images[path] = "data:image/png;base64," + encoded
        result = self.images[path]
        if result:
            self.image_bytes += len(result)
            require(
                self.image_bytes <= 64 * MIB, "Select fewer pictures or reduce the image size in PowerPoint."
            )
        return result

    def describe(self, n, root):
        name = attr(find(root, "cSld"), "name", "").strip()
        if not name:
            tree = find(root, "cSld/spTree")
            if tree is not None:
                title = next(
                    (v for v in tree if attr(find(v, "nvSpPr/nvPr/ph"), "type") in ("title", "ctrTitle")), None
                )
                if title is not None:
                    name = text_content(find(title, "txBody")).strip()
        return {
            "number": n,
            "name": (name or "Slide " + str(n)).replace("\n", " ")[:100],
            "hidden": not flag(root.get("show"), True),
        }

    def read(self, params):
        meta = {"width": self.w, "height": self.h, "count": len(self.slides), "format": "pptx"}
        require(
            isinstance(params.get("inspect", False), bool), "Choose whether to list slides or import artwork."
        )
        if params.get("inspect"):
            slides = [self.describe(i, self.xml(path)) for i, path in enumerate(self.slides, 1)]
            return dict(**meta, slides=slides)
        numbers = params.get("slides")
        hidden = params.get("includeHidden", False)
        master = params.get("master", True)
        require(
            isinstance(master, bool) and isinstance(hidden, bool),
            "Choose whether to import master artwork and hidden slides.",
        )
        if numbers is None:
            numbers = list(range(1, len(self.slides) + 1))
        require(
            isinstance(numbers, list)
            and all(type(n) is int and 1 <= n <= len(self.slides) for n in numbers)
            and len(numbers) == len(set(numbers)),
            "Select each slide once by its 1-based position.",
        )
        pages = []
        total = 0
        for n in numbers:
            self.page = n
            path = self.slides[n - 1]
            root = self.xml(path)
            info = self.describe(n, root)
            if info["hidden"] and not hidden:
                continue
            require(len(pages) < 64, "Choose up to 64 slides to import at a time.")
            slide = Slide(self, path, root, master)
            page = slide.render()
            total += len(page["things"])
            require(total <= 12000, "Choose fewer slides. Each project can hold 12,000 layers.")
            pages.append({**info, **page})
        require(pages, "Choose at least one visible slide or include hidden slides.")
        return dict(**meta, pages=pages, notes=self.notes)


def read_slides(params):
    file = params.get("file")
    require(
        isinstance(file, dict) and isinstance(file.get("bytes"), str),
        "Provide a PowerPoint presentation as base64.",
    )
    data = file["bytes"]
    require(1 <= len(data) <= 4 * ((MAX_DECK + 2) // 3), "Use a PowerPoint file up to 64 MiB.")
    try:
        raw = base64.b64decode(data, validate=True)
    except (ValueError, TypeError) as err:
        raise ValueError("Provide the original presentation as base64.") from err
    require(len(raw) <= MAX_DECK and raw.startswith(b"PK"), "Choose a macro-free PowerPoint file (.pptx).")
    try:
        with ZipFile(io.BytesIO(raw)) as archive:
            return Deck(archive).read(params)
    except (BadZipFile, KeyError, OSError, EOFError, RuntimeError) as err:
        raise ValueError("Use an unencrypted, complete .pptx file.") from err
