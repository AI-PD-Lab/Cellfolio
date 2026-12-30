"""Color-managed proofing and flattened print output from a Cellfolio sRGB page.

The only accepted device profiles are a short list of named system profiles or
ICC bytes supplied with this request. Never take a path from a document, an
MCP parameter or a color profile. No system profiles are shipped with the app.
"""

from __future__ import annotations

import base64
import io
from pathlib import Path
import re
import zlib
from zipfile import ZipFile, ZIP_STORED
from xml.sax.saxutils import escape

from PIL import Image, ImageCms as cms, ImageOps
import numpy as np

from core import finite, require

MAX_FILE = 64 * 1024**2
MAX_ICC = 8 * 1024**2
MAC = Path("/System/Library/ColorSync/Profiles")
SYSTEM = {
    "generic": MAC / "Generic CMYK Profile.icc",
    "p3": MAC / "Display P3.icc",
    "adobe": MAC / "AdobeRGB1998.icc",
    "gray": MAC / "Generic Gray Profile.icc",
    "fogra39": Path("/usr/share/color/icc/colord/FOGRA39L_coated.icc"),
    "default_cmyk": Path("/usr/share/color/icc/ghostscript/default_cmyk.icc"),
}
INTENTS = {
    "relative": cms.Intent.RELATIVE_COLORIMETRIC,
    "absolute": cms.Intent.ABSOLUTE_COLORIMETRIC,
    "perceptual": cms.Intent.PERCEPTUAL,
    "saturation": cms.Intent.SATURATION,
}
PLATES = ("cyan", "magenta", "yellow", "black")
PREVIEWS = ("proof", "gamut", "ink", "overInk", *PLATES)
FORMATS = {
    "tiff": ("tif", "image/tiff"),
    "jpeg": ("jpg", "image/jpeg"),
    "pdf": ("pdf", "application/pdf"),
    "plates": ("zip", "application/zip"),
}
SRGB = cms.ImageCmsProfile(cms.createProfile("sRGB"))


def decode(s, limit, title):
    require(isinstance(s, str) and 0 < len(s) <= (limit + 2) * 4 // 3 + 4, title)
    try:
        data = base64.b64decode(s, validate=True)
    except ValueError as exc:
        raise ValueError(title) from exc
    require(0 < len(data) <= limit, title)
    return data


def get_target(value):
    msg = "Choose a supported ICC output profile, version 2 or 4, up to 8 MiB."
    if isinstance(value, dict):
        require(set(value) == {"bytes"}, msg)
        raw = decode(value["bytes"], MAX_ICC, msg)
        key = "custom"
    elif value == "srgb":
        key = value
        raw = SRGB.tobytes()
    else:
        require(isinstance(value, str) and value in SYSTEM, "Select a listed profile or provide ICC bytes.")
        path = SYSTEM[value]
        require(
            path.is_file() and path.stat().st_size <= MAX_ICC,
            "This system profile is unavailable. Load a local ICC profile.",
        )
        raw = path.read_bytes()
        key = value
    require(
        len(raw) >= 132
        and int.from_bytes(raw[:4], "big") == len(raw)
        and raw[36:40] == b"acsp"
        and raw[8] in [2, 4]
        and raw[12:16] in (b"prtr", b"mntr", b"spac")
        and raw[16:20] in (b"CMYK", b"RGB ", b"GRAY")
        and raw[20:24] in (b"Lab ", b"XYZ "),
        msg,
    )
    count = int.from_bytes(raw[128:132], "big")
    require(1 <= count <= 1024 and len(raw) >= 132 + 12 * count, msg)
    for i in range(count):
        j = 132 + 12 * i
        offset = int.from_bytes(raw[j + 4 : j + 8], "big")
        size = int.from_bytes(raw[j + 8 : j + 12], "big")
        require(offset >= 128 and size > 0 and offset + size <= len(raw), msg)
    try:
        profile = cms.getOpenProfile(io.BytesIO(raw))
        name = cms.getProfileDescription(profile).replace("\x00", "").strip()
    except Exception as exc:
        raise ValueError(msg) from exc
    info = {
        "key": key,
        "name": re.sub(r"[\x00-\x1f\x7f-\x9f\ud800-\udfff]", " ", name)[:96] or "ICC profile",
        "space": profile.profile.xcolor_space.strip(),
        "class": profile.profile.device_class.strip(),
        "version": round(profile.profile.version, 2),
    }
    return profile, info, raw


def profiles():
    rows = []
    for key in (*SYSTEM, "srgb"):
        try:
            if key == "srgb" or SYSTEM[key].is_file():
                rows.append(get_target(key)[1])
        except (ValueError, OSError):
            continue
    return {
        "profiles": rows,
        "intents": list(INTENTS),
        "formats": list(FORMATS),
        "views": list(PREVIEWS),
        "notes": [
            "The source is an sRGB figure flattened over its artboard background.",
            "For a print job, load the ICC profile supplied by your printer. Generic profiles only approximate print conditions.",
            "TIFF, JPEG and PDF keep the output ICC profile. Each ink plate is a separate grayscale TIFF, with 100% ink shown in black.",
        ],
    }


def bitmap(payload):
    raw = decode(payload, MAX_FILE, "Provide a flattened PNG of up to 64 MiB.")
    try:
        with Image.open(io.BytesIO(raw), formats=["PNG"]) as data:
            w, h = data.size
            require(
                1 <= w <= 15000 and 1 <= h <= 15000 and w * h <= 36_000_000,
                "Reduce the page to 15,000 pixels per side and 36 million pixels total.",
            )
            if data.mode == "RGB" and "transparency" not in data.info:
                result = data.copy()
            else:
                rgba = data.convert("RGBA")
                result = Image.new("RGB", (w, h), "white")
                result.paste(rgba, (0, 0), rgba.getchannel("A"))
            result.info.clear()
            return result
    except (OSError, Image.DecompressionBombError) as exc:
        raise ValueError("Provide a flattened image in PNG format.") from exc


def proof_image(image, profile, intent, flags, gamut=False):
    mode = flags | cms.Flags.SOFTPROOFING
    if gamut:
        mode |= cms.Flags.GAMUTCHECK
    # Rendering intent maps page colors to the destination device. A relative
    # display transform shows media-relative white unless paper is requested.
    proof_intent = (
        cms.Intent.ABSOLUTE_COLORIMETRIC
        if intent == cms.Intent.ABSOLUTE_COLORIMETRIC
        else cms.Intent.RELATIVE_COLORIMETRIC
    )
    tx = cms.buildProofTransform(
        SRGB, SRGB, profile, "RGB", "RGB", renderingIntent=intent, proofRenderingIntent=proof_intent, flags=mode
    )
    return cms.applyTransform(image, tx)


def convert(image, profile, intent, flags, space):
    mode = {"CMYK": "CMYK", "GRAY": "L", "RGB": "RGB"}[space]
    tx = cms.buildTransform(SRGB, profile, "RGB", mode, renderingIntent=intent, flags=flags)
    return cms.applyTransform(image, tx)


def coverage(target, limit, view, stats):
    require(target.mode == "CMYK", "Use a CMYK output profile for ink coverage and plates.")
    n = target.width * target.height
    peak = 0
    sums = np.zeros(4, dtype=np.float64)
    over = 0
    preview = Image.new("RGB", target.size) if view in ("ink", "overInk") else None
    for top in range(0, target.height, 160):
        c = np.asarray(target.crop((0, top, target.width, min(top + 160, target.height))))
        totals = c.sum(axis=2, dtype=np.uint16)
        peak = max(peak, int(np.max(totals)))
        sums += c.sum(axis=(0, 1), dtype=np.float64)
        high = totals > limit * 2.55 + 1e-6
        over += np.count_nonzero(high)
        if preview is not None:
            if view == "ink":
                # Total ink is shown on a 0–400% scale. Exceedances are red.
                level = (255 - np.rint(totals / 4)).astype(np.uint8)
                out = np.stack([level, level, level], axis=2)
            else:
                out = np.full(c.shape[:2] + (3,), 245, dtype=np.uint8)
            out[high] = (211, 40, 77)
            preview.paste(Image.fromarray(out), (0, top))
    stats.update(
        ink={
            "threshold": limit,
            "peak": round(peak / 2.55, 2),
            "mean": round(float(sums.sum()) / (2.55 * n), 2),
            "over": int(over),
            "overPercent": round(float(over) * 100 / n, 4),
            "plates": {k: round(float(q) / (2.55 * n), 2) for k, q in zip(PLATES, sums)},
        }
    )
    if view in PLATES:
        return ImageOps.invert(target.getchannel(PLATES.index(view))).convert("RGB")
    return preview


def softproof(image, profile, intent, flags, view, stats):
    normal = proof_image(image, profile, intent, flags)
    if view != "gamut":
        return normal
    alarm = proof_image(image, profile, intent, flags, True)
    n = image.width * image.height
    count = 0
    for top in range(0, image.height, 128):
        b = (0, top, image.width, min(top + 128, image.height))
        # Compare with an unflagged pass. Merely looking for gray pixels
        # would falsely flag real gray artwork. This mask is an estimate.
        full = np.array(normal.crop(b))
        test = np.asarray(alarm.crop(b))
        mask = np.any(np.abs(test.astype(np.int16) - full) > 2, axis=2)
        count += np.count_nonzero(mask)
        full[mask] = (245, 30, 123)
        normal.paste(Image.fromarray(full), (0, top))
    stats["gamut"] = {"pixels": int(count), "percent": round(float(count) * 100 / n, 4)}
    return normal


def description(raw):
    require(isinstance(raw, str) and len(raw) <= 131072, "Use up to 128 KiB of credits.")
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]", "", raw)


def metadata(credit):
    return (
        '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
        '<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:description>'
        '<rdf:Alt><rdf:li xml:lang="x-default">' + escape(credit) + "</rdf:li></rdf:Alt></dc:description>"
        "</rdf:Description></rdf:RDF></x:xmpmeta>"
    ).encode()


def pdf_image(target, profile, width_mm, credit, space):
    """Single-page PDF with an ICCBased image. No PDF/X conformance claim."""
    w = width_mm / 25.4 * 72
    h = w * target.height / target.width
    require(max(w, h) <= 14400, "The PDF page would exceed 200 inches. Reduce the print dimensions.")
    colors = {"RGB": 3, "CMYK": 4, "GRAY": 1}[space]

    def pack(header, raw, compress=True):
        data = zlib.compress(raw) if compress else raw
        flate = "/Filter /FlateDecode " if compress else ""
        return f"<< {header} {flate}/Length {len(data)} >>\nstream\n".encode() + data + b"\nendstream"

    content = f"q {w:.8f} 0 0 {h:.8f} 0 0 cm /PageImage Do Q".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R /Metadata 7 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {w:.8f} {h:.8f}] /Resources << /XObject << /PageImage 5 0 R >> >> /Contents 4 0 R >>".encode(),
        pack("", content),
        pack(
            f"/Type /XObject /Subtype /Image /Width {target.width} /Height {target.height} /ColorSpace [/ICCBased 6 0 R] /BitsPerComponent 8",
            target.tobytes(),
        ),
        pack(f"/N {colors} /Alternate /Device{space if space != 'GRAY' else 'Gray'}", profile),
        pack("/Type /Metadata /Subtype /XML", metadata(credit), False),
    ]
    doc = io.BytesIO()
    doc.write(b"%PDF-1.6\n%\xe2\xe3\xcf\xd3\n")
    locations = []
    for i, obj in enumerate(objects, 1):
        locations.append(doc.tell())
        doc.write(f"{i} 0 obj\n".encode() + obj + b"\nendobj\n")
    offset = doc.tell()
    doc.write(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
    for loc in locations:
        doc.write(f"{loc:010d} 00000 n \n".encode())
    doc.write(f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{offset}\n%%EOF\n".encode())
    return doc.getvalue()


def export(target, raw, info, fmt, width_mm, credit):
    space = info["space"]
    if fmt == "pdf":
        return pdf_image(target, raw, width_mm, credit, space)
    f = io.BytesIO()
    dpi = target.width * 25.4 / width_mm
    require(0.5 <= dpi <= 32000, "Check the print width and pixel dimensions.")
    if fmt == "plates":
        require(space == "CMYK", "Choose a CMYK profile to export separations.")
        with ZipFile(f, "w", compression=ZIP_STORED) as z:
            for i, k in enumerate(PLATES):
                gray = ImageOps.invert(target.getchannel(i))
                with io.BytesIO() as data:
                    gray.save(data, format="TIFF", compression="tiff_adobe_deflate", dpi=(dpi, dpi))
                    z.writestr(str(i + 1) + "-" + k + ".tif", data.getvalue())
                    require(f.tell() <= MAX_FILE, "Reduce the image size to fit 64 MiB.")
            z.writestr(
                "plates.txt",
                "C, M, Y, K ink coverage. Black = 100% ink. Profile: " + info["name"],
            )
            z.writestr("credits.txt", credit)
    elif fmt == "tiff":
        target.save(
            f,
            format="TIFF",
            compression="tiff_adobe_deflate",
            dpi=(dpi, dpi),
            icc_profile=raw,
            tiffinfo={700: metadata(credit)},
        )
    elif fmt == "jpeg":
        info = metadata(credit)
        require(len(info) < 64000, "Use TIFF or PDF to keep lengthy artwork credits.")
        target.save(f, format="JPEG", quality=97, subsampling=0, dpi=(dpi, dpi), icc_profile=raw, xmp=info)
    return f.getvalue()


def run(request):
    require(
        isinstance(request, dict)
        and set(request)
        <= {
            "mode",
            "profile",
            "view",
            "intent",
            "compensate",
            "inkLimit",
            "image",
            "format",
            "widthMM",
            "credits",
        },
        "Check the print parameters.",
    )
    mode = request.get("mode", "preview")
    if mode == "list":
        return profiles()
    require(mode in ("inspect", "preview", "export"), "Choose a print action.")
    p, info, raw = get_target(request.get("profile", "generic"))
    if mode == "inspect":
        return {"profile": info}
    intent = request.get("intent", "relative")
    view = request.get("view", "proof")
    compensate = request.get("compensate", True)
    fmt = request.get("format", "tiff")
    require(
        isinstance(intent, str) and intent in INTENTS and isinstance(compensate, bool),
        "Choose a rendering intent and black point setting.",
    )
    require(
        view in PREVIEWS and isinstance(fmt, str) and fmt in FORMATS,
        "Choose a supported proof or output format.",
    )
    if intent == "absolute":
        compensate = False
    limit = finite(request.get("inkLimit", 300), "total ink", 1, 400)
    image = bitmap(request.get("image"))
    width = finite(request.get("widthMM", image.width * 25.4 / 300), "print width", 0.01, 2500)
    stats = {
        "profile": info,
        "intent": intent,
        "compensate": compensate,
        "width": image.width,
        "height": image.height,
        "widthMM": width,
        "dpi": round(image.width * 25.4 / width, 3),
    }
    flags = cms.Flags.BLACKPOINTCOMPENSATION if compensate else cms.Flags.NONE
    space = info["space"]
    try:
        if space == "CMYK" or mode == "export":
            target = convert(image, p, INTENTS[intent], flags, space)
        if space == "CMYK":
            preview = coverage(target, limit, view if mode == "preview" else "", stats)
        else:
            require(view in ("proof", "gamut"), "Choose a CMYK profile for plates or total ink.")
            preview = None
        if mode == "export":
            credit = description(request.get("credits", ""))
            data = export(target, raw, info, fmt, width, credit)
            require(data and len(data) <= MAX_FILE, "Reduce the output size to fit 64 MiB.")
            ext, mime = FORMATS[fmt]
            stats["file"] = {"bytes": base64.b64encode(data).decode(), "type": mime, "ext": ext}
            stats["note"] = "Flattened 8-bit print image in " + space + ". Keep the editable Cellfolio source."
        else:
            if preview is None:
                preview = softproof(image, p, INTENTS[intent], flags, view, stats)
            f = io.BytesIO()
            preview.save(f, format="PNG", icc_profile=SRGB.tobytes())
            require(f.tell() <= MAX_FILE, "Reduce the proof to fit 64 MiB.")
            stats["preview"] = "data:image/png;base64," + base64.b64encode(f.getvalue()).decode()
            stats["view"] = view
    except (OSError, cms.PyCMSError) as exc:
        raise ValueError("This profile does not support the requested proof or print transform.") from exc
    return stats
