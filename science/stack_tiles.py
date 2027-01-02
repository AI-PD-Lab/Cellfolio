"""Decode bounded TIFF tiles and Zarr chunks supplied by the built-in range reader.

Each request contains encoded bytes and a checked dimensions contract. No file
paths, external resources, alternate decoders or per-format options are accepted.
"""

import base64
import binascii
import lzma
import struct
import numpy as np
from core import require

LIMIT = 32 * 1024**2
TYPES = {"uint8", "int8", "uint16", "int16", "uint32", "int32", "float32", "float64"}
JPEG, JP2, WEBP = 7, 34712, 50001
LOSSLESS = (50000, 34926, 34925)


def integer(v, maximum):
    require(type(v) is int and 0 < v <= maximum, "Check the TIFF tile dimensions.")
    return v


def binary(s, limit):
    require(isinstance(s, str) and 0 < len(s) <= 4 * ((limit + 2) // 3), "Reduce the encoded tile request.")
    try:
        out = base64.b64decode(s, validate=True)
    except (ValueError, binascii.Error):
        raise ValueError("Check the TIFF block encoding.") from None
    require(0 < len(out) <= limit, "The encoded TIFF blocks exceed the request limit.")
    return out


def jpeg_header(data, w, h, c, tables=False):
    """Check declared dimensions and table-only datastreams before decompression."""
    error = "Use an 8-bit JPEG strip or tile matching the TIFF directory."
    require(data[:2] == b"\xff\xd8" and data[-2:] == b"\xff\xd9", error)
    p = 2
    frame = False
    while p < len(data):
        require(data[p] == 255, error)
        while p < len(data) and data[p] == 255:
            p += 1
        require(p < len(data), error)
        marker = data[p]
        p += 1
        if marker == 0xD9:
            require(tables and p == len(data), "Check the shared JPEG tables.")
            return
        require(p + 2 <= len(data), error)
        size = int.from_bytes(data[p : p + 2], "big")
        require(size >= 2 and p + size <= len(data), error)
        if marker in (0xC0, 0xC1, 0xC2):
            require(not tables and not frame and size == 8 + 3 * c, error)
            bits, y, x, channels = struct.unpack_from(">BHHB", data, p + 2)
            require((bits, x, y, channels) == (8, w, h, c), error)
            frame = True
        elif marker == 0xDA:
            require(not tables and frame and size >= 8, error)
            return
        else:
            require(marker in (0xC4, 0xCC, 0xDB, 0xDD, 0xFE) or 0xE0 <= marker <= 0xEF, error)
        p += size
    raise ValueError(error)


def jp2_header(data, w, h, c, dtype):
    """Read the fixed SIZ segment of a raw, full-resolution JPEG 2000 tile."""
    msg = "Use a JPEG 2000 codestream matching the TIFF sample type and tile size."
    require(data[:4] == b"\xffO\xffQ" and len(data) >= 42 + 3 * c and data[-2:] == b"\xff\xd9", msg)
    size, _, x, y, x0, y0, tw, th, tx, ty, n = struct.unpack_from(">HH8IH", data, 4)
    require(size == 38 + 3 * c and n == c and x - x0 == w and y - y0 == h, msg)
    require(
        0 < tw <= 65536
        and 0 < th <= 65536
        and tw * th <= 64 * 1024**2
        and tx <= x0 < tx + tw
        and ty <= y0 < ty + th,
        msg,
    )
    require(((x - tx + tw - 1) // tw) * ((y - ty + th - 1) // th) <= 4096 and max(x, y) <= 2147483647, msg)
    bits = dtype.itemsize * 8 - 1 + (128 if dtype.kind == "i" else 0)
    for i in range(c):
        require(data[42 + i * 3 : 45 + i * 3] == bytes([bits, 1, 1]), msg)


def webp_header(data, w, h):
    msg = "Use one still WebP image matching the TIFF tile dimensions."
    require(len(data) >= 20 and data[:4] == b"RIFF" and data[8:12] == b"WEBP", msg)
    require(int.from_bytes(data[4:8], "little") == len(data) - 8, msg)
    p = 12
    images = 0
    while p + 8 <= len(data):
        code = data[p : p + 4]
        n = int.from_bytes(data[p + 4 : p + 8], "little")
        p += 8
        require(p + n <= len(data) and code not in (b"ANIM", b"ANMF"), msg)
        if code == b"VP8 ":
            require(n >= 10 and data[p + 3 : p + 6] == b"\x9d\x01\x2a", msg)
            x, y = struct.unpack_from("<HH", data, p + 6)
            require((x & 16383, y & 16383) == (w, h), msg)
            images += 1
        elif code == b"VP8L":
            require(n >= 5 and data[p] == 0x2F, msg)
            v = int.from_bytes(data[p + 1 : p + 5], "little")
            require(((v & 16383) + 1, ((v >> 14) & 16383) + 1) == (w, h), msg)
            images += 1
        elif code == b"VP8X":
            require(n == 10 and not data[p] & 2, msg)
            x = int.from_bytes(data[p + 4 : p + 7], "little") + 1
            y = int.from_bytes(data[p + 7 : p + 10], "little") + 1
            require((x, y) == (w, h), msg)
        p += n + (n & 1)
    require(images == 1 and p == len(data), msg)


def stream(data, codec, expected):
    if codec == 34925:
        decoder = lzma.LZMADecompressor(format=lzma.FORMAT_AUTO, memlimit=96 * 1024**2)
    else:
        from compression.zstd import ZstdDecompressor, DecompressionParameter

        decoder = ZstdDecompressor(options={DecompressionParameter.window_log_max: 26})
    out = decoder.decompress(data, max_length=expected + 1)
    require(
        len(out) == expected and decoder.eof and not decoder.unused_data,
        "The TIFF block has an unexpected length.",
    )
    return out


def image(data, codec, tables, w, h, c, dtype, photo):
    import imagecodecs

    shape = (h, w, c) if c > 1 else (h, w)
    if codec == JPEG:
        jpeg_header(data, w, h, c)
        space = "GRAYSCALE" if c == 1 else ("YCbCr" if photo == 6 else "RGB")
        result = imagecodecs.jpeg8_decode(
            data, tables=tables, colorspace=space, outcolorspace="GRAYSCALE" if c == 1 else "RGB"
        )
    elif codec == JP2:
        jp2_header(data, w, h, c, dtype)
        result = imagecodecs.jpeg2k_decode(data, planar=False, numthreads=1)
    else:
        webp_header(data, w, h)
        result = imagecodecs.webp_decode(data, hasalpha=c == 4)
    require(
        result.shape == shape and result.dtype.name == dtype.name,
        "The decoded tile has a different shape or type.",
    )
    return result.astype(dtype, copy=False).tobytes()


def zarr_blocks(params):
    """Expand a bounded batch of fixed-size chunks in the local image worker."""
    import imagecodecs

    codec = params.get("codec")
    require(set(params) == {"codec", "size", "blocks"}, "Use the Zarr chunk layout.")
    size = integer(params.get("size"), LIMIT)
    blocks = params.get("blocks")
    require(
        isinstance(blocks, list) and 1 <= len(blocks) <= 64 and len(blocks) * size <= LIMIT,
        "Choose a batch of up to 64 chunks and 32 MiB.",
    )
    out = []
    remaining = LIMIT
    for value in blocks:
        data = binary(value, remaining)
        remaining -= len(data)
        message = "A compressed Zarr chunk is incomplete or has a different size."
        try:
            if codec == "blosc":
                require(len(data) >= 16, message)
                original, block, stored = struct.unpack_from("<3I", data, 4)
                require(original == size and stored == len(data) and 0 < block <= size, message)
                raw = imagecodecs.blosc_decode(data, numthreads=1, out=size)
            elif codec == "lz4":
                require(len(data) > 4 and int.from_bytes(data[:4], "little") == size, message)
                raw = imagecodecs.lz4_decode(data[4:], header=False, out=size)
            else:
                raw = stream(data, 50000, size)
            require(len(raw) == size, message)
        except Exception:
            raise ValueError(message) from None
        out.append(base64.b64encode(raw).decode("ascii"))
    return {"blocks": out}


def decode(params):
    if isinstance(params, dict) and params.get("codec") in ("blosc", "lz4", "zstd"):
        return zarr_blocks(params)
    allowed = {"codec", "type", "photo", "width", "channels", "little", "blocks", "tables"}
    require(isinstance(params, dict) and set(params) <= allowed, "Provide only TIFF tile bytes and layout.")
    codec = params.get("codec")
    kind = params.get("type")
    photo = params.get("photo")
    require(type(codec) is int and codec in (*LOSSLESS, JPEG, JP2, WEBP), "Choose a supported TIFF codec.")
    require(
        isinstance(kind, str) and kind in TYPES and type(params.get("little")) is bool,
        "Check the TIFF sample type.",
    )
    require(type(photo) is int and photo in (0, 1, 2, 6), "Check the TIFF color space.")
    w = integer(params.get("width"), 2**31 - 1)
    c = integer(params.get("channels"), 96)
    dtype = np.dtype(kind).newbyteorder("<" if params["little"] else ">")
    if codec == JPEG:
        require(
            kind == "uint8" and (c == 1 or (c == 3 and photo in (2, 6))),
            "Choose 8-bit grayscale or color JPEG tiles.",
        )
    if codec == JP2:
        require(
            kind in ("uint8", "int8", "uint16", "int16") and c in (1, 3, 4),
            "Choose 8- or 16-bit JPEG 2000 tiles.",
        )
    if codec == WEBP:
        require(kind == "uint8" and c in (3, 4) and photo == 2, "Choose RGB or RGBA WebP tiles.")
    tables = None
    if "tables" in params:
        require(codec == JPEG, "Shared tables are only used by JPEG.")
        tables = binary(params["tables"], 1024**2)
        jpeg_header(tables, w, 0, c, tables=True)
    blocks = params.get("blocks")
    require(isinstance(blocks, list) and 0 < len(blocks) <= 64, "Choose a batch of up to 64 tiles.")
    total = 0
    stored = 0
    out = []
    for block in blocks:
        require(isinstance(block, dict) and set(block) == {"height", "data"}, "Supply TIFF blocks as bytes.")
        h = integer(block["height"], 2**31 - 1)
        expected = h * w * c * dtype.itemsize
        total += expected
        require(total <= LIMIT, "Select smaller TIFF blocks. The decoded batch limit is 32 MiB.")
        data = binary(block["data"], LIMIT - stored)
        stored += len(data)
        try:
            if codec in LOSSLESS:
                raw = stream(data, codec, expected)
            else:
                raw = image(data, codec, tables, w, h, c, dtype, photo)
        except ValueError:
            raise
        except Exception:
            raise ValueError(
                "This compressed tile could not be decoded. Check the TIFF data and compression."
            ) from None
        require(len(raw) == expected, "The decoded TIFF block is incomplete.")
        out.append(base64.b64encode(raw).decode("ascii"))
    return {"blocks": out}
