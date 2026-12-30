from pathlib import Path
import sys
import unittest
import io
import base64

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from images import runtime, image_job
from image_files import decode
import dynamic_range as hdr


class Tone(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runtime()
        global light
        import light_ops as light

    def test_white_point_and_monotonicity(self):
        for key in light.CURVES:
            for white in [-8, 0, 4, 11]:
                for strength in [0, 30, 100]:
                    p = light.settings(dict(curve=key, white=white, compression=strength))
                    y = np.linspace(0, 2.0**white, 2001, dtype="f")
                    v = light.curve(y, p)
                    self.assertAlmostEqual(v[0], 0.0, places=5)
                    self.assertAlmostEqual(v[-1], 1.0, places=5)
                    self.assertTrue(np.all(np.diff(v) >= -2e-6), (key, white, strength))
                    if key == "Photographic" and strength == 100:
                        expected = y * (1 + y / (2.0**white) ** 2) / (1 + y)
                        np.testing.assert_allclose(v, expected, rtol=3e-6)

    def test_photographic_local_halo(self):
        data = hdr.target(width=1067, height=689)
        p = light.settings(dict(local=83, detail=65, radius=63, edge=55, curve="Filmic"))
        full, _ = light.tonemap(hdr.linear_view(data), p)
        strips = light.render(data, p, 16)
        np.testing.assert_allclose(strips, np.rint(full * 65535), atol=1)

    def test_linear_neutral_and_extremes(self):
        a = hdr.target(0)
        np.testing.assert_allclose(
            light.render(a, dict(curve="Linear", white=0), 16), np.moveaxis(a.data[0, 0], 0, -1), atol=1
        )
        x = np.array([[[np.nan, np.inf, -np.inf], [-1.0, 0.0, 1.0], [42, 82, 1e10]]], dtype="f")
        for example in light.catalog()["examples"]:
            out, _ = light.tonemap(x, light.settings(example["params"]))
            self.assertTrue(np.all(np.isfinite(out)))
            self.assertGreaterEqual(out.min(), 0)
            self.assertLessEqual(out.max(), 1)

    def test_display_replays_without_altering_samples_and_bake_creates_a_copy(self):
        p = {"curve": "Asinh", "local": 10, "detail": 35, "white": 2, "compression": 70}

        def job(recipe):
            return image_job(
                {"sources": [{"sample": "hdr"}], "recipe": recipe, "export": "tiff", "probe": [[603, 382]]}
            )

        plain = job({})
        view = job(dict(tone=p))
        self.assertNotEqual(view["preview"], plain["preview"])
        self.assertEqual(view["pixels"], plain["pixels"])

        def values(data):
            return decode({"name": "result.tif", "bytes": data["file"]["bytes"]}, [])[0].data

        np.testing.assert_array_equal(values(plain), values(view))
        self.assertGreater(view["tone"]["peak"], 8)
        text = view["preview"].split(",")[1]
        pixels = np.asarray(Image.open(io.BytesIO(base64.b64decode(text))).convert("RGB"))
        bake = job({"steps": [dict(op="light.tonemap", params={**p, "output": "8-bit"})]})
        self.assertEqual(bake["image"], 1)
        self.assertEqual(bake["images"][0]["dtype"], "float32")
        np.testing.assert_array_equal(np.moveaxis(values(bake)[0, 0], 0, -1), pixels)
        for c, h in enumerate(view["tone"]["histograms"]):
            self.assertEqual(h["white"], (pixels[:, :, c] == 255).sum())
            self.assertEqual(sum(h["values"]), 640 * 400)

    def test_reject_invalid_settings(self):
        for values in (
            {"curve": "unsupported"},
            {"white": -25},
            {"gamma": 0},
            {"invalid": False},
            {"radius": -2},
        ):
            with self.assertRaises(ValueError):
                light.settings(values)
        with self.assertRaisesRegex(ValueError, "gray or RGB"):
            image_job({"sources": [{"sample": "stack"}], "recipe": {"tone": {}}})


if __name__ == "__main__":
    unittest.main()
