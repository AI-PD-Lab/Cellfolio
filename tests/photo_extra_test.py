"""Reference outputs for added display adjustments and contact sheets."""

from pathlib import Path
import sys
import unittest
import io, base64
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from photo_test import photo, adjust, job, pixels, runtime, image_job

runtime()
import photo as engine
from photo_extra import FILTERS, proof, linear_to_srgb, srgb_to_linear
from photo_optics import aperture


class PhotoExtra(unittest.TestCase):
    def setUp(self):
        self.rng = np.random.default_rng(42)
        self.rgb = self.rng.integers(0, 256, (83, 101, 3), dtype="u1")

    def test_srgb_and_proofs(self):
        rgb = self.rgb / 255
        np.testing.assert_allclose(linear_to_srgb(srgb_to_linear(rgb)), rgb, atol=1e-6)
        gray = np.stack([np.arange(256) / 255] * 3, -1)
        for mode in ("Protanopia", "Deuteranopia", "Tritanopia", "Grayscale"):
            np.testing.assert_allclose(proof(gray, mode), gray, atol=1e-5)
        red = np.array([[[255, 0, 0]]], dtype="u1")
        # Machado 2009 deutan severity 100, linear red column mapped back to sRGB.
        np.testing.assert_array_equal(photo(red, adjust("simulate"))[0, 0], [163, 144, 0, 255])
        gray = photo(red, adjust("simulate", mode="Grayscale"))
        np.testing.assert_array_equal(gray[0, 0], [127, 127, 127, 255])

    def test_reconstruct(self):
        for e, p in [
            ("even", {"strength": 0}),
            ("frequency", {"band": "Recombined"}),
            ("filmic", {"contrast": 1, "black": 0, "white": 100}),
            ("wavelet", {"luma": 0, "chroma": 0}),
            ("wave", {"amplitude": 0}),
            ("spin", {"sweep": 0}),
            ("zoom", {"distance": 0}),
            ("alpha_levels", {"low": 0, "high": 255}),
            ("lens_correct", {"quadratic": 0}),
            ("cmyk", {"cyan": 0}),
            ("lab", {"a": 0, "b": 0, "chroma": 0}),
            ("sphere", {"amount": 0}),
        ]:
            with self.subTest(effect=e):
                np.testing.assert_array_equal(photo(self.rgb, adjust(e, **p))[..., :3], self.rgb)
        x = photo(self.rgb, adjust("offset", dx=8, dy=-3))
        np.testing.assert_array_equal(x[..., :3], np.roll(self.rgb, (-3, 8), axis=(0, 1)))

    def test_matte(self):
        matte = np.array([[[255, 255, 255], [255, 128, 128], [255, 0, 0]]], dtype="u1")
        cleaned = photo(matte, adjust("unmatte"))
        np.testing.assert_array_equal(cleaned[0, :, 3], [0, 127, 255])
        self.assertEqual(list(cleaned[0, 1, :3]), [255, 0, 0])
        a = cleaned[..., 3:] / 255
        np.testing.assert_allclose(cleaned[..., :3] * a + (1 - a) * 255, matte, atol=1)

    def test_aperture(self):
        for n in (3, 6, 9, 16):
            self.assertAlmostEqual(aperture(4, n, 37).sum(), 1, places=5)
        src = np.zeros((31, 31, 4), "u1")
        src[..., 0] = 255
        src[15, 15] = [0, 245, 0, 255]
        out = photo(src, adjust("aperture", radius=5))
        self.assertLess(abs(int(out[..., 3].sum()) - 255), 40)
        color = out[out[..., 3] > 0]
        self.assertEqual(int(color[:, 0].max()), 0)
        self.assertEqual(int(color[:, 1].min()), 245)

    def test_limits_and_choices(self):
        images = [np.zeros((1, 1, 4), "f"), np.ones((8, 9, 4), "f"), self.rng.random((15, 18, 4), dtype="f")]
        self.assertGreaterEqual(len(FILTERS), 67)
        for key in FILTERS:
            item = engine.EFFECTS[key]
            cases = [{}] + [
                {p["key"]: v}
                for p in item["controls"]
                for v in (p.get("choices") or ([p["lo"], p["hi"]] if "lo" in p else ["#FFFFFF", "#000000"]))
            ]
            for a in images:
                for p in cases:
                    with self.subTest(key=key, p=p), np.errstate(over="raise", invalid="raise", divide="raise"):
                        cfg = engine.controls(key, p)
                        if key in ("filmic", "alpha_levels") and cfg.get("black", cfg.get("low")) >= cfg.get(
                            "white", cfg.get("high")
                        ):
                            with self.assertRaises(ValueError):
                                engine.fx_layer(a, key, cfg)
                            continue
                        before = a.copy()
                        result = engine.fx_layer(a, key, cfg)
                        self.assertTrue(np.array_equal(before, a))
                        self.assertEqual(result.shape, a.shape)
                        self.assertTrue(
                            np.isfinite(result).all() and result.min() >= -1e-5 and result.max() <= 1.00001
                        )

    def test_sheet(self):
        request = dict(
            sources=[{"sample": "rgb"}],
            returnPreview=False,
            effectSheet={"width": 120, "columns": 7, "labels": False},
        )
        r = image_job(request)
        s = r["effectSheet"]
        self.assertNotIn("preview", r)
        self.assertEqual(len(s["cells"]), len(engine.EFFECTS))
        img = Image.open(io.BytesIO(base64.b64decode(s["preview"].split(",")[1])))
        self.assertEqual(img.size, (120 * 7, 80 * s["rows"]))
        for bad in [
            {"columns": 0},
            {"effects": ["unknown"]},
            {"effects": [{"id": "unknown"}]},
            {"effects": [{"id": "noise", "params": {"seed": -5}}]},
            {"labels": 1},
            {"width": 80, "file": "saved.jpg"},
        ]:
            with self.assertRaises(ValueError):
                image_job(dict(request, effectSheet=bad))

    def test_raw_source_independence(self):
        features = [
            adjust("wavelet"),
            adjust("dehaze"),
            adjust("simulate"),
            adjust("aperture"),
            adjust("screen"),
        ]
        a, b = job([], export="imagej"), job(features, export="imagej")
        self.assertEqual(a["tables"], b["tables"])
        self.assertEqual(a["pixels"], b["pixels"])
        self.assertEqual(a["file"]["bytes"], b["file"]["bytes"])
        self.assertFalse(np.array_equal(pixels(a), pixels(b)))


if __name__ == "__main__":
    unittest.main()
