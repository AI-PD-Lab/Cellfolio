"""PSD and OpenRaster interchange. Only local, in-memory 8-bit display layers.

Layer order is bottom to top throughout this module, as in Cellfolio. Work in
straight RGBA. No archive member is extracted to disk. PSD smart objects, links,
paths and fonts are never opened or executed. The stored preview and layer
pixels are deliberately distinct from the original numerical image files.
"""

from __future__ import annotations

import base64
import io
import re
from dataclasses import dataclass
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_STORED, ZIP_DEFLATED
from defusedxml.ElementTree import fromstring
import numpy as np
from PIL import Image, ImageChops

from core import finite, integer, require
from image_files import MAX_BATCH_BYTES, check_size

TYPES = {"ora": "image/openraster", "psd": "image/vnd.adobe.photoshop"}
MODES = {
    "normal": "src-over",
    "multiply": "multiply",
    "screen": "screen",
    "overlay": "overlay",
    "darken": "darken",
    "lighten": "lighten",
    "dodge": "color-dodge",
    "burn": "color-burn",
    "hard light": "hard-light",
    "soft light": "soft-light",
    "difference": "difference",
    "exclusion": "exclusion",
    "add": "plus",
    "hue": "hue",
    "color": "color",
    "luminosity": "luminosity",
    "saturation": "saturation",
}
PSD_EXTRA = {"linear burn", "linear light", "pin light", "vivid light", "hard mix", "divide", "subtract"}
LIMIT = 100_000_000
COUNT = 96


def mode_name(blend):
    return {"normal": "NORMAL", "dodge": "COLOR_DODGE", "burn": "COLOR_BURN", "add": "LINEAR_DODGE"}.get(
        blend, blend.upper().replace(" ", "_")
    )


def clean(s):
    return re.sub(r"[\x00-\x1f\x7f-\x9f\ud800-\udfff\ufffe\uffff]", " ", str(s)).strip()[:100] or "Layer"


def note(notes, message):
    if message not in notes:
        notes.append(message)


def encode(im):
    stream = io.BytesIO()
    im.save(stream, format="PNG", compress_level=4)
    return stream.getvalue()


def png(data, budget=None):
    with Image.open(io.BytesIO(data), formats=["PNG"]) as im:
        check_size(*im.size, 4)
        if budget is not None:
            charge(budget, *im.size)
        return im.convert("RGBA")


def charge(budget, w, h):
    check_size(w, h, 4)
    budget[0] -= w * h
    require(
        budget[0] >= 0,
        "This document has too many layered pixels. Export fewer layers or reduce the resolution.",
    )


def dimensions(w, h):
    check_size(w, h, 4)
    require(w * h <= 17_000_000, "Choose a layered document up to 17 megapixels.")


def offset(x):
    return integer(x, "Layer offset", -65536, 65536)


@dataclass
class Part:
    image: Image.Image
    name: str
    x: int = 0
    y: int = 0
    opacity: float = 1.0
    blend: str = "normal"
    visible: bool = True
    mask: Image.Image | None = None
    use_mask: bool = True

    def info(self):
        return dict(
            name=clean(self.name),
            x=self.x,
            y=self.y,
            width=self.image.width,
            height=self.image.height,
            opacity=self.opacity,
            blend=self.blend,
            visible=self.visible,
            hasMask=self.mask is not None,
            usePartMask=self.use_mask,
        )

    def pixels(self, masked=None):
        if self.mask is None or not (self.use_mask if masked is None else masked):
            return self.image
        im = self.image.copy()
        im.putalpha(ImageChops.multiply(im.getchannel("A"), self.mask))
        return im

    def crop(self):
        box = self.image.getbbox()
        if box and box != (0, 0, *self.image.size):
            self.x += box[0]
            self.y += box[1]
            self.image = self.image.crop(box)
            if self.mask is not None:
                self.mask = self.mask.crop(box)
        elif not box:
            self.image = Image.new("RGBA", (1, 1))
            self.mask = None
        return self


def composite(size, parts):
    from photo import as_image, array, over

    out = Image.new("RGBA", size)
    for p in parts:
        if not p.visible or not p.opacity:
            continue
        tile = p.pixels()
        if p.blend == "normal":
            if p.opacity != 1:
                tile = tile.copy()
                tile.putalpha(tile.getchannel("A").point(lambda x: round(x * p.opacity)))
            out.alpha_composite(tile, (p.x, p.y))
        else:
            x, y = max(0, p.x), max(0, p.y)
            u, v = min(size[0], p.x + tile.width), min(size[1], p.y + tile.height)
            if x >= u or y >= v:
                continue
            base = array(out.crop((x, y, u, v)))
            item = array(tile.crop((x - p.x, y - p.y, u - p.x, v - p.y)))
            out.paste(as_image(over(base, item, p.blend, p.opacity)), (x, y))
    return out


def credit_text(value):
    require(isinstance(value, str) and len(value) <= 320000, "Artwork credits exceed the document limit.")
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]", "", value)


def write_ora(out, merged, parts, notes, credits=""):
    root = ET.Element("image", version="0.0.6", w=str(merged.width), h=str(merged.height), name="Cellfolio")
    stack = ET.SubElement(root, "stack")
    with ZipFile(out, "w", compression=ZIP_STORED) as z:
        z.writestr("mimetype", TYPES["ora"])
        for i, p in reversed(list(enumerate(parts))):
            require(p.blend in MODES, "This blend mode is not available in OpenRaster. Choose PSD or flatten.")
            src = f"data/layer{i:03d}.png"
            if p.mask is not None:
                note(notes, "OpenRaster combines each enabled mask with its layer’s alpha channel.")
            z.writestr(src, encode(p.pixels()))
            ET.SubElement(
                stack,
                "layer",
                {
                    "name": clean(p.name),
                    "x": str(p.x),
                    "y": str(p.y),
                    "opacity": str(p.opacity),
                    "visibility": "visible" if p.visible else "hidden",
                    "composite-op": "svg:" + MODES[p.blend],
                    "src": src,
                },
            )
            require(out.tell() <= MAX_BATCH_BYTES, "Use fewer or smaller layers to fit 64 MiB.")
        z.writestr("stack.xml", ET.tostring(root, encoding="utf-8", xml_declaration=True))
        if credits:
            z.writestr("Cellfolio/credits.txt", credits.encode("utf-8"))
        z.writestr("mergedimage.png", encode(merged))
        thumb = merged.copy()
        thumb.thumbnail((256, 256), Image.Resampling.LANCZOS)
        z.writestr("Thumbnails/thumbnail.png", encode(thumb))


def read_ora(raw, notes):
    budget = [LIMIT]
    parts = []
    with ZipFile(io.BytesIO(raw)) as z:
        entries = z.infolist()
        require(
            2 <= len(entries) <= 1024 and len(set(z.namelist())) == len(entries),
            "Check the OpenRaster file layout.",
        )
        require(sum(x.file_size for x in entries) <= 2 * MAX_BATCH_BYTES, "Use a smaller OpenRaster file.")

        def get(name, limit=MAX_BATCH_BYTES):
            require(
                isinstance(name, str) and not re.search(r"(^/|\\|:|(^|/)\.\.(/|$))", name),
                "Use embedded OpenRaster images.",
            )
            entry = z.getinfo(name)
            require(
                entry.compress_type in (ZIP_STORED, ZIP_DEFLATED)
                and entry.file_size <= limit
                and not entry.flag_bits & 1,
                "Unsupported OpenRaster archive entry.",
            )
            with z.open(entry) as src:
                data = src.read(limit + 1)
            require(len(data) == entry.file_size, "Check the size of the OpenRaster file.")
            return data

        require(get("mimetype", 128).strip() == TYPES["ora"].encode(), "Choose an OpenRaster document.")
        root = fromstring(get("stack.xml", 2_000_000), forbid_dtd=True)
        require(root.tag == "image" and root.find("stack") is not None, "This file has no image stack.")
        size = (int(root.get("w")), int(root.get("h")))
        dimensions(*size)
        modes = {"svg:" + v: k for k, v in MODES.items()}

        def visit(stack, level=0, group="", visible=True, opacity=1.0):
            require(level <= 16, "Reduce the number of nested groups.")
            for node in reversed(stack):
                name = clean(group + node.get("name", "Layer"))
                vis = visible and node.get("visibility", "visible") != "hidden"
                amount = opacity * finite(float(node.get("opacity", "1")), "Layer opacity", 0, 1)
                if node.tag == "stack":
                    note(
                        notes,
                        "Nested groups become individually named layers. Group effects and isolation may differ.",
                    )
                    visit(node, level + 1, name + " / ", vis, amount)
                    continue
                require(node.tag == "layer" and len(parts) < COUNT, "Use a stack of up to 96 PNG layers.")
                blend = node.get("composite-op", "svg:src-over")
                if blend not in modes:
                    note(notes, "One or more unsupported blend modes use Normal.")
                raster = png(get(node.get("src")), budget)
                x, y = [offset(int(node.get(k, "0"))) for k in ("x", "y")]
                parts.append(Part(raster, name, x, y, amount, modes.get(blend, "normal"), vis))

        visit(root.find("stack"))
        require(parts, "This file has no pixel layers.")
        if "mergedimage.png" in z.namelist():
            merged = png(get("mergedimage.png"))
            require(merged.size == size, "The OpenRaster preview has the wrong size.")
        else:
            merged = composite(size, parts)
        if "Cellfolio/credits.txt" in z.namelist():
            merged.info["cf_credits"] = credit_text(
                get("Cellfolio/credits.txt", 1_280_000).decode("utf-8", "replace")
            )
    return merged, parts


def write_psd(out, merged, parts, notes, credits=""):
    from psd_tools import PSDImage
    from psd_tools.constants import BlendMode, Compression
    from psd_tools.api.numpy_io import encode_image_data

    ps = PSDImage.new("RGBA", merged.size, compression=Compression.RLE)
    for p in parts:
        require(p.blend in MODES or p.blend in PSD_EXTRA, "Use an available PSD blend mode.")
        layer = ps.create_pixel_layer(
            p.image,
            name=clean(p.name),
            top=p.y,
            left=p.x,
            opacity=round(p.opacity * 255),
            blend_mode=BlendMode[mode_name(p.blend)],
        )
        layer.visible = p.visible
        if p.mask is not None:
            mask = layer.create_mask(p.mask, top=p.y, left=p.x)
            mask.disabled = not p.use_mask
    # Embed Cellfolio's final appearance, including annotations. The document
    # stores merged RGB with a white matte and an explicit transparency plane.
    rgba = np.asarray(merged, dtype="f") / 255
    data = encode_image_data(ps, rgba[..., :3], rgba[..., 3:])
    ps.low_level.image_data.set_data(data, ps.low_level.header)
    if credits:
        from psd_tools.constants import Resource
        from psd_tools.psd.image_resources import ImageResource
        from xml.sax.saxutils import escape

        xmp = (
            '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:cf="urn:cellfolio:credits:1"><dc:description><rdf:Alt><rdf:li xml:lang="x-default">'
            + escape(credits)
            + "</rdf:li></rdf:Alt></dc:description><cf:artwork>true</cf:artwork></rdf:Description></rdf:RDF></x:xmpmeta>"
        ).encode()
        ps.image_resources[Resource.XMP_METADATA] = ImageResource(key=Resource.XMP_METADATA, data=xmp)
    ps.low_level.write(out)


def read_psd(raw, notes):
    from psd_tools import PSDImage, ParseLimits
    from psd_tools.constants import ColorMode, BlendMode
    from psd_tools.compression import PSDDecompressionWarning
    import warnings

    budget = [LIMIT]
    parts = []
    require(raw[:6] == b"8BPS\0\1", "Use a PSD document. Export PSB files as smaller PSDs.")
    with warnings.catch_warnings():
        warnings.simplefilter("error", PSDDecompressionWarning)
        ps = PSDImage.open(
            io.BytesIO(raw),
            max_alloc_bytes=512 * 1024**2,
            parse_limits=ParseLimits(
                max_read_bytes=MAX_BATCH_BYTES,
                max_total_bytes=4 * MAX_BATCH_BYTES,
                max_objects=200000,
                max_nesting_depth=32,
            ),
        )
        size = ps.size
        dimensions(*size)
        require(
            ps.color_mode in (ColorMode.RGB, ColorMode.GRAYSCALE, ColorMode.CMYK),
            "Export this PSD as RGB, CMYK or grayscale.",
        )
        if ps.depth != 8 or ps.color_mode != ColorMode.RGB:
            note(
                notes,
                "PSD layers and the composite are converted to 8-bit RGB. Use a TIFF for quantitative data.",
            )
        require(sum(1 for _ in ps.descendants()) <= 192, "Reduce the number of layers and groups in the PSD.")
        modes = {BlendMode[mode_name(k)]: k for k in set(MODES) | PSD_EXTRA}

        def visit(stack, level=0, group="", visible=True, opacity=1.0):
            require(level <= 16, "Reduce the number of nested PSD groups.")
            for layer in stack:
                name = clean(group + layer.name)
                vis = visible and layer.visible
                amount = opacity * layer.opacity / 255
                if layer.is_group():
                    note(
                        notes,
                        "Nested groups become individually named layers. Group effects, masks and isolation may differ.",
                    )
                    visit(layer, level + 1, name + " / ", vis, amount)
                    continue
                require(len(parts) < COUNT, "Use up to 96 raster layers.")
                if not layer.has_pixels() or layer.width <= 0 or layer.height <= 0:
                    note(
                        notes,
                        "Layers without raster pixels, including some adjustments, are available only in the file preview.",
                    )
                    continue
                charge(budget, *layer.size)
                if layer.kind != "pixel" or layer.has_effects() or layer.clipping or layer.has_vector_mask():
                    note(
                        notes,
                        "Type, smart objects and shapes use their stored raster pixels. Layer effects, clipping and vector masks can differ from the merged preview.",
                    )
                if layer.blend_mode not in modes:
                    note(notes, "One or more unsupported blend modes use Normal.")
                raster = layer.topil()
                if raster is None:
                    continue
                mask = layer.mask
                alpha = None
                if mask is not None:
                    if mask.width and mask.height:
                        charge(budget, mask.width, mask.height)
                        alpha = mask.topil(layer_sized=True)
                parts.append(
                    Part(
                        raster.convert("RGBA"),
                        name,
                        offset(layer.left),
                        offset(layer.top),
                        amount * layer.fill_opacity / 255,
                        modes.get(layer.blend_mode, "normal"),
                        vis,
                        alpha,
                        mask is None or not mask.disabled,
                    )
                )

        visit(ps)
        merged = ps.topil() if ps.has_preview() or not parts else None
        if merged is None:
            require(parts, "Save a PSD with a merged preview or raster layers first.")
            merged = composite(size, parts)
            note(notes, "No saved composite was available. Cellfolio rendered the imported layers.")
        if not parts:
            parts.append(Part(merged.convert("RGBA"), "Composite"))
    from psd_tools.constants import Resource

    packet = ps.image_resources.get_data(Resource.XMP_METADATA)
    if isinstance(packet, bytes) and len(packet) <= 2_000_000 and b"cf:artwork" in packet:
        try:
            root = fromstring(packet, forbid_dtd=True)
            desc = root.find(".//{http://purl.org/dc/elements/1.1/}description")
            if desc is not None and root.find(".//{urn:cellfolio:credits:1}artwork") is not None:
                merged.info["cf_credits"] = credit_text("".join(desc.itertext()))
        except (ValueError, ET.ParseError):
            note(notes, "Check the source document’s artwork credits before publication.")
    return merged.convert("RGBA"), parts


def read(raw, ext, notes):
    require(ext in TYPES and 0 < len(raw) <= MAX_BATCH_BYTES, "Use an OpenRaster or PSD file of up to 64 MiB.")
    try:
        return (read_psd if ext == "psd" else read_ora)(raw, notes)
    except (ValueError, MemoryError, ImportError):
        raise
    except Exception as exc:
        raise ValueError(
            f"Unable to read this {ext.upper()} document. Try saving a copy with standard raster layers."
        ) from exc


def write(ext, merged, parts, notes, credits=""):
    from sequence import file

    require(ext in TYPES, "Choose PSD or OpenRaster.")
    dimensions(*merged.size)
    require(0 < len(parts) <= COUNT, "Choose between one and 96 layers.")
    require(
        sum(p.image.width * p.image.height for p in parts) <= LIMIT,
        "This document exceeds the layered pixel budget. Reduce export resolution.",
    )
    stream = io.BytesIO()
    (write_psd if ext == "psd" else write_ora)(
        stream, merged.convert("RGBA"), parts, notes, credit_text(credits)
    )
    return {**file(stream.getvalue(), TYPES[ext], ext), "basename": "layers"}


def get_part(img, index):
    parts = getattr(img, "_cf_parts", None)
    require(parts, "Choose a PSD or OpenRaster source that contains layers.")
    return parts[integer(index, "File layer", 0, len(parts) - 1)]


def recipe(parts, source=0):
    return dict(
        steps=[],
        hideBase=True,
        layers=[
            dict(
                kind="image",
                source=source,
                part=i,
                name=p.name,
                opacity=p.opacity,
                blend=p.blend,
                visible=p.visible,
                usePartMask=p.use_mask,
                transform=dict(x=p.x, y=p.y, width=p.image.width, height=p.image.height),
            )
            for i, p in enumerate(parts)
        ],
    )


def decode(raw, name, ext, notes, part=None):
    from lumen.core.image import LumenImage

    merged, parts = read(raw, ext, notes)
    if part is not None:
        p = parts[integer(part, "Layer index", 0, len(parts) - 1)]
        merged = p.pixels()
        name = p.name
    img = LumenImage(np.array(merged.convert("RGB")), name, axes="YXS", rgb=True)
    img._cf_alpha = np.array(merged.getchannel("A"))
    img._cf_parts = parts
    info = dict(format=ext, parts=[p.info() for p in parts], part=part)
    note(
        notes,
        "Measurements use the file’s merged 8-bit RGB pixels or the chosen source layer. Editing display layers leaves these values unchanged.",
    )
    return img, info


def unbase64(s):
    require(
        isinstance(s, str) and 0 < len(s) <= MAX_BATCH_BYTES * 4 // 3 + 200,
        "Check the size of the layered file.",
    )
    return base64.b64decode(s, validate=True)


def exchange(request):
    """Supply either a layered file or the pre-rendered objects on a figure."""
    notes = []
    if "file" in request:
        data = request["file"]
        require(isinstance(data, dict), "Provide a layered file.")
        ext = str(data.get("name", "")).rsplit(".", 1)[-1].lower()
        merged, parts = read(unbase64(data.get("bytes")), ext, notes)
        result = dict(
            width=merged.width, height=merged.height, format=ext, notes=notes, layers=[p.info() for p in parts]
        )
        if merged.info.get("cf_credits"):
            result["credits"] = merged.info["cf_credits"]
        if len(parts) <= 48 and merged.width * merged.height * sum(p.visible for p in parts) <= 170_000_000:
            result["recipe"] = recipe(parts)
        if request.get("pixels") is True:
            total = 0
            for p, row in zip(parts, result["layers"]):
                payload = encode(p.pixels())
                total += len(payload)
                require(total <= MAX_BATCH_BYTES, "Export fewer or smaller layers to fit 64 MiB.")
                row["bytes"] = base64.b64encode(payload).decode("ascii")
        return result
    ext = request.get("format")
    data = request.get("layers")
    require(
        ext in TYPES and isinstance(data, list) and 1 <= len(data) <= COUNT,
        "Choose a file format and one to 96 image layers.",
    )
    merged = png(unbase64(request.get("merged")))
    dimensions(*merged.size)
    parts = []
    budget = [360_000_000]
    stored = [LIMIT]
    for layer in data:
        require(isinstance(layer, dict), "Choose a raster layer.")
        raster = png(unbase64(layer.get("bytes")), budget)
        p = Part(
            raster,
            clean(layer.get("name", "Layer")),
            offset(layer.get("x", 0)),
            offset(layer.get("y", 0)),
            finite(layer.get("opacity", 1), "Opacity", 0, 1),
            layer.get("blend", "normal"),
            layer.get("visible", True),
        )
        require(isinstance(p.visible, bool) and isinstance(p.blend, str), "Check visibility and blending.")
        parts.append(p.crop())
        charge(stored, *p.image.size)
    return dict(
        file=write(ext, merged, parts, notes, request.get("credits", "")), layers=len(parts), notes=notes
    )


class Capture:
    """Collect a render without replacing analytical pixels or evaluating it twice."""

    def __init__(self, ext, notes):
        self.ext = ext
        self.notes = notes
        self.parts = []
        self.previous = None
        self.budget = [LIMIT]
        note(
            notes,
            "Editable layers and masks can reveal covered content. For a flattened copy choose PNG. Hidden source layers are omitted.",
        )

    def append(self, p, behind=False):
        p.crop()
        charge(self.budget, *p.image.size)
        if behind:
            self.parts.insert(0, p)
        else:
            self.parts.append(p)

    def supports(self, mode):
        return mode in MODES or self.ext == "psd" and mode in PSD_EXTRA

    def start(self, image, name, hide):
        if not hide:
            self.append(Part(image.convert("RGBA"), name))

    def layer(self, name, source, mask, opacity, mode, behind=False, disabled=None):
        from photo import as_image

        alpha = None if np.isscalar(mask) else as_image(mask[..., 0])
        if alpha is not None and alpha.getextrema() == (255, 255):
            alpha = None
        self.append(
            Part(
                as_image(source),
                name,
                opacity=opacity,
                blend=mode,
                mask=alpha if alpha is not None else disabled,
                use_mask=alpha is not None,
            ),
            behind,
        )

    def baked(self, name, before, after):
        # A normal source-over layer can paste opaque edited pixels over the
        # previous appearance. Where a filter removes alpha, retain the earlier
        # stages as disabled layers and make the result a standalone stage.
        changed = np.any(before != after, axis=2)
        if not changed.any():
            return
        if np.any((after[..., 3] < 255) & changed & (before[..., 3] > 0)):
            for p in self.parts:
                p.visible = False
            note(
                self.notes,
                "A change to transparency required a new composite layer. Earlier stages are available as hidden layers.",
            )
        else:
            after = after.copy()
            after[~changed] = 0
        self.append(Part(Image.fromarray(after), name))
        note(
            self.notes,
            "Backdrop-dependent effects, retouching and annotations become raster layers. Keep the Cellfolio project to edit their settings.",
        )

    def finish(self, image):
        if self.previous is not None and image is not self.previous:
            self.baked(
                "Annotations", np.asarray(self.previous.convert("RGBA")), np.asarray(image.convert("RGBA"))
            )
        if not self.parts:
            self.append(Part(image.convert("RGBA"), "Image"))
        return write(self.ext, image, self.parts, self.notes)
