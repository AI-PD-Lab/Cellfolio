"""Synthetic DNG fixtures exercise the native decoder and the image pipeline."""

from pathlib import Path
import sys
import unittest
import io
import base64

import numpy as np
import tifffile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from images import runtime, image_job
from image_files import decode, encode_tiff
import camera_raw as c


class Develop(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runtime()
        cls.raw = c.dng(280, 192, 6)

    def test_round_trip(self):
        for output, expected in [
            ("srgb8", np.uint8),
            ("srgb16", np.uint16),
            ("linear", np.float32),
            ("sensor", np.uint16),
        ]:
            with self.subTest(output=output):
                img, info = c.develop(self.raw, "frame.dng", {"output": output}, [])
                self.assertEqual(img.dtype, expected)
                for channel in info["camera"]["histograms"]:
                    self.assertEqual(sum(channel["values"]), 280 * 192)
                    self.assertGreaterEqual(channel["white"], 0)
                data, image = decode({"name": "frame.ome.tif", "bytes": encode_tiff(img)}, [])
                np.testing.assert_array_equal(img.data, data.data)
                self.assertEqual(data.display.channels[0].lut, "Grays" if output == "sensor" else "Red")
                if output == "linear":
                    self.assertGreaterEqual(data.data.min(), 0)
                    self.assertLessEqual(data.data.max(), 1)
                    self.assertEqual(data.display.channels[2].gamma, 2.2)

    def test_raw_preserves_original_mosaic(self):
        plane = tifffile.imread(io.BytesIO(self.raw))
        img, info = c.develop(
            self.raw, "x", {"output": "sensor", "rotate": True, "scale": "half", "exposure": 2, "tint": 19}, []
        )
        self.assertEqual(info["camera"]["pattern"], ["RG", "GB"])
        self.assertEqual(info["camera"]["black"], [128] * 4)
        self.assertEqual(info["camera"]["white"], 4095)
        np.testing.assert_array_equal(plane, img.data[0, 0, 0])

    def test_demosaicing_and_orientation(self):
        for mode in c.ENUM["demosaic"]:
            with self.subTest(mode=mode):
                frame, _ = c.develop(self.raw, "x", dict(demosaic=mode), [])
                self.assertEqual(frame.data.shape[-2:], (280, 192))
        preview, _ = c.develop(
            self.raw,
            "x",
            dict(
                scale="half",
                rotate=False,
                balance="custom",
                red=0.85,
                blue=1.5,
                highlights="Blend",
                denoise=10,
                noise="Light",
                median=1,
            ),
            [],
        )
        self.assertEqual(preview.data.shape[-2:], (96, 140))

    def test_auto_reduces_large_images_before_development(self):
        from unittest.mock import patch

        notes = []
        with patch("image_files.MAX_SAMPLES", 60_000):
            frame, info = c.develop(self.raw, "x", {}, notes)
            self.assertEqual(frame.data.shape[-2:], (140, 96))
            self.assertTrue(any("half" in n for n in notes))
            with self.assertRaises(ValueError):
                c.develop(self.raw, "x", {"scale": "full"}, [])

    def test_exposure_tone_and_neutral(self):
        source = base64.b64encode(self.raw).decode()

        def render(**p):
            return image_job(
                dict(
                    sources=[dict(name="FRAME.DNG", bytes=source, develop=p)],
                    recipe={"steps": [{"op": "image.flip_h"}]},
                )
            )

        regular = render()
        self.assertIn("LibRaw", regular["engine"])
        self.assertNotEqual(render(exposure=-1)["preview"], regular["preview"])
        self.assertNotEqual(
            render(temperature=15, contrast=30, lights=-12, shadows=20)["preview"], regular["preview"]
        )
        self.assertEqual(
            render(output="linear", saturation=80, tint=-54)["preview"], render(output="linear")["preview"]
        )
        gray, _ = c.develop(self.raw, "x", dict(saturation=-100), [])
        np.testing.assert_array_equal(gray.data[0, 0, 0], gray.data[0, 0, 2])

    def test_errors(self):
        for p in (
            {"red": 20},
            {"finish": "beta"},
            {"balance": []},
            {"denoise": float("inf")},
            {"demosaic": "unknown"},
            {"bright": 1},
            {"median": 0.5},
            {"exposure": False},
        ):
            with self.assertRaises(ValueError):
                c.parameters(p)
        with self.assertRaisesRegex(ValueError, "LibRaw"):
            c.develop(b"not a RAW file", "x.dng", {}, [])
        with self.assertRaisesRegex(ValueError, "camera"):
            decode(dict(sample="spots", develop={}), [])
        with self.assertRaisesRegex(ValueError, "camera"):
            decode(dict(name="x.png", develop={"temperature": 41}, bytes="YQ=="), [])


if __name__ == "__main__":
    unittest.main()
