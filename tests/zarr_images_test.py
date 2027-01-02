"""Independent checks for bounded chunk decoding and edge tiles in OME-Zarr exports."""

from pathlib import Path
import base64
import gzip
import io
import json
import sys
import unittest
from unittest.mock import patch
import zipfile

import imagecodecs
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from stack_tiles import decode
from zarr_images import coarsen, encode
from lumen.core.image import LumenImage, Calibration


class TestZarr(unittest.TestCase):
    def test_lossless_worker(self):
        raw = np.arange(286, dtype="<u2").tobytes()
        for codec, data in [
            ("blosc", imagecodecs.blosc_encode(raw, compressor="zstd", typesize=2, numthreads=1)),
            ("lz4", imagecodecs.lz4_encode(raw, header=True)),
            ("zstd", imagecodecs.zstd_encode(raw)),
        ]:
            with self.subTest(codec=codec):
                item = base64.b64encode(data).decode()
                payload = dict(codec=codec, size=len(raw), blocks=[item, item])
                answer = decode(payload)
                self.assertEqual([base64.b64decode(v) for v in answer["blocks"]], [raw, raw])
                for mod in [
                    dict(size=len(raw) + 1),
                    dict(blocks=[item] * 65),
                    dict(size=32 * 1024**2),
                    dict(url="invalid"),
                    dict(blocks=[base64.b64encode(data[:11]).decode()]),
                ]:
                    with self.assertRaises(ValueError):
                        decode({**payload, **mod})

    def test_inconsistent_header(self):
        packet = bytearray(imagecodecs.blosc_encode(b"0123456789" * 512, numthreads=1))
        packet[4:8] = bytes([255]) * 4
        with patch.object(imagecodecs, "blosc_decode", side_effect=AssertionError) as fn:
            with self.assertRaises(ValueError):
                decode(dict(codec="blosc", size=5120, blocks=[base64.b64encode(packet).decode()]))
            fn.assert_not_called()

    def test_odd_edges_and_missing_float_pixels(self):
        a = np.array([[1, np.nan, 3], [7, 4, np.inf], [2, 4, np.nan]], dtype=np.float32)
        np.testing.assert_equal(coarsen(a), [[4, 3], [3, np.nan]])
        np.testing.assert_equal(coarsen(np.array([[0, 1, 4, 7]], np.uint8)), [[0, 6]])

    def test_export_channels_and_coordinates(self):
        data = np.arange(3 * 2 * 2 * 29 * 259, dtype=np.uint16).reshape(3, 2, 2, 29, 259)
        cal = Calibration(
            unit="µm", pixel_width=0.3, pixel_height=0.4, pixel_depth=2, frame_interval=5, time_unit="ms"
        )
        im = LumenImage(data, name="Image", axes="TZCYX", calibration=cal, channel_names=["Nucleus", "Rim"])
        im.display.channels[0].lut = "Cyan"
        im.display.channels[1].visible = False
        for kind in ["zarr2", "zarr", "zarr_pyramid"]:
            result = encode(im, kind, [])
            with zipfile.ZipFile(io.BytesIO(base64.b64decode(result["bytes"]))) as z:
                first = kind == "zarr2"
                attrs = (
                    json.loads(z.read(".zattrs"))
                    if first
                    else json.loads(z.read("zarr.json"))["attributes"]["ome"]
                )
                multi = attrs["multiscales"][0]
                self.assertEqual(multi["axes"][0]["unit"], "millisecond")
                self.assertEqual(multi["axes"][4]["unit"], "micrometer")
                self.assertEqual(
                    multi["datasets"][0]["coordinateTransformations"][0]["scale"], [5, 1, 2, 0.4, 0.3]
                )
                self.assertEqual(len(multi["datasets"]), 2 if kind == "zarr_pyramid" else 1)
                colors = attrs["omero"]["channels"]
                self.assertEqual(colors[0]["color"], "00FFFF")
                self.assertFalse(colors[1]["active"])
                key = "0/" if first else "0/c/"
                raw = np.frombuffer(gzip.decompress(z.read(key + "2/0/1/0/1")), dtype="<u2").reshape(29, 256)
                np.testing.assert_array_equal(raw[:, :3], data[2, 1, 0, :, 256:])
                self.assertFalse(raw[:, 3:].any())
