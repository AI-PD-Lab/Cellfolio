from pathlib import Path
import sys
import unittest
import io
import base64

import numpy as np
from PIL import Image
from scipy import ndimage as ndi, stats

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from images import runtime, image_job
from image_files import decode


def execute(op, sources, **params):
    job = image_job(
        {
            "sources": sources,
            "recipe": {"steps": [dict(op="light." + op, params=params)]},
            "export": "tiff",
            "returnPreview": False,
        }
    )
    img, _ = decode(dict(name="result.ome.tif", bytes=job["file"]["bytes"]), [])
    return img.data[0, 0], job


class Stack(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runtime()
        global l
        import light_stack as l

    def test_stack_operators(self):
        x = np.array([1, 1, 1, 3, 7, 9, 10, 10, 11, 11], dtype="f")
        expected = [
            np.median(x),
            np.mean(x),
            11,
            1,
            10,
            6,
            np.sum(x),
            np.std(x),
            np.var(x),
            stats.skew(x),
            stats.kurtosis(x, fisher=False),
            stats.entropy(np.unique(x, return_counts=True)[1], base=2),
            np.percentile(x, 75),
            stats.trim_mean(x, 0.1),
            np.mean(x),
            np.sqrt(np.mean(x * x)),
            stats.median_abs_deviation(x),
            stats.variation(x),
            stats.iqr(x),
            9,
            1,
        ]
        self.assertEqual(len(expected), len(l.OPS))
        for op, value in zip(l.OPS, expected):
            with self.subTest(op=op):
                arr = np.stack([x, np.full(x.shape, 6), np.roll(x, 2)], axis=-1).reshape(len(x), 1, 1, 3)
                actual = l.statistics(arr, op, list(range(1, 11)), 75, 10, 2)
                self.assertAlmostEqual(float(actual[0, 0, 0]), value, places=5)
                self.assertTrue(np.all(np.isfinite(actual)))
        spikes = np.array([11, 12, 10, 9, 11, 11, 91]).reshape(-1, 1, 1, 1)
        clipped = l.statistics(spikes, "Sigma-clipped mean", None, 50, 5, 2)
        self.assertAlmostEqual(clipped.item(), stats.sigmaclip(spikes.ravel(), 2, 2).clipped.mean())

    def test_translation_recovery_and_common_area(self):
        im = ndi.gaussian_filter(np.random.default_rng(42).random((182, 247)), 1.2).astype("f")
        for move in ([3, -19], [0, 0], [4.4, -5.7]):
            second = ndi.shift(im, move, order=1, mode="nearest")
            frames = [l.Frame(x[:, :, None], "x", i, None, None) for i, x in enumerate([im, second])]
            shifts = l.translations(frames, 0, "Subpixel", "", 112)
            np.testing.assert_allclose(shifts[1], -np.array(move[::-1]), atol=0.11)
            area = l.rectangle(frames, shifts, True)
            a, b = [l.aligned(f, s, area) for f, s in zip(frames, shifts)]
            self.assertTrue(np.isfinite(b).all())
            self.assertLess(float(np.mean(abs(a - b))), 0.02)
            if all(int(v) == v for v in move):
                np.testing.assert_array_equal(a, b)

    def test_single_stack_and_trace(self):
        sources = [{"sample": "stack"}]
        original = decode(sources[0], [])[0].data[0]
        arr, result = execute("stack", sources, images="7,5-3,1", method="Mean", reference=3)
        table = result["tables"][0]["rows"]
        self.assertEqual([r[0] for r in table], [7, 5, 4, 3, 1])
        self.assertTrue(table[2][2])
        np.testing.assert_allclose(arr, original[[6, 4, 3, 2, 0]].mean(axis=0), rtol=1e-6)
        cropped, _ = execute("stack", sources, images="1,2", method="Range", offsets="0,0; 14,-13", crop=True)
        a, b = original[:2].astype("f")
        np.testing.assert_allclose(cropped, abs(a[:, :-13, 14:] - b[:, 13:, :-14]))
        full, _ = execute("stack", sources, images="1,2", method="Mean", offsets="0,0; 14,-13", crop=False)
        np.testing.assert_allclose(full[:, :, :14], a[:, :, :14])
        np.testing.assert_allclose(full[:, :-13, 14:], (a[:, :-13, 14:] + b[:, 13:, :-14]) / 2)

    def test_exposure_recovery(self):
        linear = decode(dict(sample="hdr"), [])[0].data[0, 0]
        for p in ({"ev": "-4,0,4"}, {"source": "Metadata"}, {"source": "Estimate"}, {}):
            result, out = execute("merge", l.GUIDE["example"]["sources"], **p)
            rows = out["tables"][0]["rows"]
            np.testing.assert_allclose([r[5] for r in rows], [-4, 0, 4], atol=0.001)
            self.assertAlmostEqual(sum(r[6] for r in rows), 1.0, places=6)
            self.assertEqual(result.dtype, np.float32)
            self.assertLess(float(abs(result - linear).max()), 0.0004)
        src = l.GUIDE["example"]["sources"]
        with self.assertRaisesRegex(ValueError, "one EV"):
            execute("merge", src, ev="1,2")
        with self.assertRaisesRegex(ValueError, "only once"):
            execute("merge", src, images="1,1,3")
        with self.assertRaisesRegex(ValueError, "anchor|reference"):
            execute("merge", src, reference=8)

    def test_relative_capture_metadata(self):
        def source(shutter, aperture, iso):
            img = Image.new("RGB", (17, 12))
            exif = Image.Exif()
            exif[33434] = shutter
            exif[33437] = aperture
            exif[34855] = iso
            exif[270] = "private"
            buffer = io.BytesIO()
            img.save(buffer, format="JPEG", exif=exif)
            return dict(name="frame.jpg", bytes=base64.b64encode(buffer.getvalue()).decode())

        _, out = execute(
            "merge", [source(0.25, 4, 100), source(0.5, 4, 100), source(0.25, 2, 200)], source="Metadata"
        )
        self.assertEqual([r[5] for r in out["tables"][0]["rows"]], [-1, 0, 2])
        self.assertNotIn("private", str(out["sources"]))

    def test_motion_rejection(self):
        clean = np.full((3, 45, 58, 3), 0.25, dtype="f")
        clean[2, :10, :10] = 0.69
        merged, _, skip = l.radiance(clean.copy(), np.ones(3, "f"), 1, 1)
        np.testing.assert_allclose(merged, 0.25, atol=1e-6)
        np.testing.assert_array_equal(skip, [0, 0, 100])
        changed, _, _ = l.radiance(clean.copy(), np.ones(3, "f"), 1, 0)
        self.assertGreater(changed[0, 1, 0], 0.25)
        clean.fill(0.0)
        dark, _, _ = l.radiance(clean.copy(), np.ones(3, "f"), 1, 0)
        self.assertTrue(np.isfinite(dark).all())
        self.assertEqual(float(dark.max()), 0)

    def test_exposure_fusion_reconstructs_identical_input(self):
        rng = np.random.default_rng(8)
        for shape in ((67, 91, 3), (33, 68, 1), (200, 114, 3)):
            plane = rng.uniform(0.01, 1, size=shape).astype("f")
            frames = np.stack([plane] * 4)
            fused, weight, _ = l.fusion(frames, np.ones(4, "f"), 2, 0, 1, 1, 1, 7)
            expected = l.srgb(plane)
            np.testing.assert_allclose(fused, expected, atol=1e-6)
            np.testing.assert_allclose(weight, np.prod(shape[:2]) / 4, rtol=1e-6)
        result, _ = execute("merge", l.GUIDE["example"]["sources"], method="Exposure fusion")
        self.assertEqual(result.dtype, np.uint16)
        self.assertGreater(int(result.max()) - int(result.min()), 32000)


if __name__ == "__main__":
    unittest.main()
