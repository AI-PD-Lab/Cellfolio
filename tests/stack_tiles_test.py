"""Bounded range import. Tests create the compressed pixels locally."""

from pathlib import Path
import base64
import io
import sys
import unittest
from unittest.mock import patch

import imagecodecs
import numpy as np
from PIL import Image
import tifffile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from stack_tiles import decode


def encode(data):
    return base64.b64encode(data).decode()


def request(im, codec, data, photo=1):
    return dict(
        codec=codec,
        type=im.dtype.name,
        width=im.shape[1],
        photo=photo,
        channels=im.shape[2] if im.ndim == 3 else 1,
        little=im.dtype.byteorder != ">",
        blocks=[dict(height=im.shape[0], data=encode(data))],
    )


def unpack(q):
    return b"".join(base64.b64decode(v) for v in decode(q)["blocks"])


class TestCompressedTiles(unittest.TestCase):
    def setUp(self):
        y, x = np.indices((41, 79))
        self.ints = (x * 911 - y * 617).astype("int16")
        self.rgb = np.stack((x * 3, y * 6, x + y * 2), axis=-1).astype("uint8")

    def test_strips_and_short_last_strip(self):
        for codec in ("jpeg", "jpeg2000", "webp", "zstd", "lzma"):
            for im in (self.rgb, self.rgb[..., 1], self.ints, self.ints.astype(">u2"), self.ints.astype(">f4")):
                if (
                    codec == "webp"
                    and im.ndim == 2
                    or codec == "jpeg"
                    and im.itemsize > 1
                    or codec == "jpeg2000"
                    and im.dtype.kind == "f"
                ):
                    continue
                with self.subTest(codec=codec, type=im.dtype):
                    buf = io.BytesIO()
                    tifffile.imwrite(buf, im, rowsperstrip=16, compression=codec, metadata=None)
                    with tifffile.TiffFile(io.BytesIO(buf.getvalue())) as tif:
                        p = tif.pages[0]
                        query = request(im, int(p.compression), b"", int(p.photometric))
                        query["blocks"] = [
                            dict(
                                height=min(16, 41 - i * 16),
                                data=encode(buf.getvalue()[offset : offset + count]),
                            )
                            for i, (offset, count) in enumerate(zip(p.dataoffsets, p.databytecounts))
                        ]
                        self.assertEqual(len(query["blocks"]), 3)
                        self.assertEqual(unpack(query), p.asarray().astype(im.dtype).tobytes())

    def test_separate_jpeg_tables(self):
        for im in (self.rgb, self.rgb[..., 0]):
            buf = io.BytesIO()
            Image.fromarray(im).save(buf, format="TIFF", compression="jpeg", quality=91)
            with tifffile.TiffFile(io.BytesIO(buf.getvalue())) as tif:
                p = tif.pages[0]
                self.assertTrue(p.jpegtables)
                start = p.dataoffsets[0]
                query = request(im, 7, buf.getvalue()[start : start + p.databytecounts[0]], int(p.photometric))
                query["tables"] = encode(p.jpegtables)
                self.assertEqual(unpack(query), p.asarray().tobytes())
                query["tables"] = query["blocks"][0]["data"]
                with self.assertRaises(ValueError):
                    unpack(query)

    def test_checked_before_image_decode(self):
        for codec, name in ((7, "jpeg8"), (34712, "jpeg2k"), (50001, "webp")):
            data = getattr(imagecodecs, name + "_encode")(
                self.rgb, **({"codecformat": "j2k"} if codec == 34712 else {})
            )
            with self.subTest(codec=codec), patch.object(imagecodecs, name + "_decode") as decoder:
                for q in (
                    dict(request(self.rgb, codec, data, 2), width=78),
                    request(self.rgb, codec, data[:-12], 2),
                    dict(request(self.rgb, codec, data, 2), width=1 << 30),
                ):
                    with self.assertRaises(ValueError):
                        decode(q)
                decoder.assert_not_called()

    def test_alpha_and_signed_precision(self):
        rgba = np.dstack((self.rgb, np.maximum(self.rgb[..., 1], 1)))
        for codec, im, encoded in (
            (50001, rgba, imagecodecs.webp_encode(rgba, lossless=True)),
            (34712, self.ints, imagecodecs.jpeg2k_encode(self.ints, codecformat="j2k")),
        ):
            q = request(im, codec, encoded, 2 if im.ndim == 3 else 1)
            self.assertEqual(unpack(q), im.tobytes())
            if codec == 34712:
                with self.assertRaises(ValueError):
                    decode(dict(q, type="uint16"))

    def test_require_exact_lengths_and_one_stream(self):
        for codec, encoder in [
            (50000, imagecodecs.zstd_encode),
            (34926, imagecodecs.zstd_encode),
            (34925, imagecodecs.lzma_encode),
        ]:
            data = encoder(self.ints.tobytes())
            query = request(self.ints, codec, data)
            self.assertEqual(unpack(query), self.ints.tobytes())
            for q in (
                dict(query, width=76),
                dict(query, width=82),
                request(self.ints, codec, data[:-3]),
                request(self.ints, codec, data + data),
                dict(query, blocks=query["blocks"] * 65),
                dict(query, path="sample.tif"),
                dict(query, tables=encode(data)),
                dict(query, codec=1),
                dict(query, width=True),
                dict(query, blocks=[dict(height=1, data="*bad*")]),
            ):
                with self.assertRaises(ValueError):
                    decode(q)
