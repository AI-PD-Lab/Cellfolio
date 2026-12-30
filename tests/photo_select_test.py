"""Reference masks on color patches with ground truth and calibrated ROI replay."""

import unittest
from pathlib import Path
import sys
import numpy as np

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from photo_test import photo, solid, job, pixels, runtime, image_job
from photo_select import compute, preview, refine, seeds, VIEWS, METHODS
from photo import BUDGET
from regions import mask_data
from PIL import Image


class Select(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runtime()

    def setUp(self):
        y, x = np.ogrid[:240, :520]
        self.truth = ((x - 194) ** 2 + (y - 120) ** 2) < 90**2
        self.a = np.ones((240, 520, 4), "f")
        self.a[..., :3] = np.where(
            self.truth[..., None], np.array([0.3, 0.46, 0.74]), np.array([0.8, 0.85, 0.82])
        )
        self.keep = dict(mode="keep", points=[[154, 82], [192, 109]], radius=5)
        self.remove = dict(mode="remove", points=[[10, 20], [409, 24]], radius=5)

    def test_synthetic(self):
        rng = np.random.default_rng(42)
        screen = self.a.copy()
        screen[..., :3] += rng.normal(size=screen[..., :3].shape) * 0.013
        for method in METHODS[:-1]:
            for marks in ([self.keep], [self.keep, self.remove]):
                v = compute("guided", screen, dict(method=method, seeds=marks, refine=2), [BUDGET])
                self.assertLess(float(np.mean((v >= 0.5) != self.truth)), 0.008, msg=method)
                self.assertTrue(np.all((v >= 0) & (v <= 1)))

    def test_color_contiguity(self):
        self.a[:, 400:] = self.a[120, 190]
        for method, expected in [("Connected colors", 0), ("All matching colors", 1)]:
            v = compute("guided", self.a, dict(seeds=[self.keep], method=method), [BUDGET])
            self.assertEqual(v[120, 188], 1)
            self.assertEqual(v[132, 450], expected)

    def test_stroke_order_and_cleanup(self):
        size = 520, 240
        selected = seeds(size, size, [self.keep], [BUDGET])
        self.assertTrue(selected.any())
        cancelled = seeds(size, size, [self.keep, dict(self.keep, mode="clear")], [BUDGET])
        self.assertFalse(cancelled.any())
        temp = self.truth.astype("f")
        temp[0:2, 2:4] = 1
        temp[103, 168] = 0
        clean = refine(temp, self.a, dict(clean=8, holes=True))
        np.testing.assert_array_equal(clean, self.truth.astype("f"))
        for shape in [(1, 1), (1, 11), (12, 1)]:
            for method in METHODS:
                pix = np.zeros((*shape, 4), "f")
                m = compute(
                    "guided", pix, dict(method=method, seeds=[dict(points=[[0, 0]], radius=1)]), [BUDGET]
                )
                self.assertTrue(np.isfinite(m).all())
                self.assertEqual(m.shape, shape)

    def test_magnetic(self):
        vertices = [[11, 13], [25, 8], [30, 20], [15, 26]]
        colors = np.ones((32, 40, 4), "f")
        colors[10:24, 10:31, :3] = 0.1
        for snap, curve in [(0, 0), (0, 92), (96, 0)]:
            result = compute("lasso", colors, dict(vertices=vertices, snap=snap, roundness=curve), [BUDGET])
            self.assertEqual(result[18, 21], 1)
            self.assertEqual(result[1, 30], 0)
            self.assertTrue(result.sum() > 110)
        self.assertFalse(compute("lasso", colors, dict(vertices=vertices[:2]), [BUDGET]).any())

    def test_region_export(self):
        m = self.truth.astype("f")[..., None]
        for view in VIEWS:
            settings = {"level": 128, "view": view}
            r = preview(self.a, m, settings)
            self.assertEqual(r.size, (520, 240))
            if view == "cutout":
                np.testing.assert_array_equal(np.array(r)[..., 3] > 0, self.truth)
            if view == "mask":
                np.testing.assert_array_equal(np.asarray(r) > 0, self.truth)
            region = mask_data(settings["region"], 520, 240)
            self.assertEqual((region["w"], region["h"]), (179, 179))
            self.assertEqual(sum(region["rle"][1::2]), self.truth.sum())
        layer = dict(
            kind="opacity", retain=True, mask=dict(kind="guided", method="Paint only", seeds=[self.keep])
        )
        out = job([layer], showMask=0, maskRegion=True, maskView="overlay", returnPreview=False)
        self.assertNotIn("preview", out)
        roi = out["maskRegion"]
        result = image_job(
            dict(sources=[dict(sample="spots")], recipe=dict(steps=[dict(op="analyze.measure", roi=roi)]))
        )
        self.assertEqual(len(result["tables"][0]["rows"]), 1)
        self.assertEqual(job([])["pixels"], job([layer])["pixels"])

    def test_refusals(self):
        for bad in [
            {"seeds": [dict(points=[["hello", 0]])]},
            {"method": "Unknown"},
            {"refine": 100},
            {"edge": -10},
            {"seeds": [dict(mode="maybe", points=[[1, 1]])]},
        ]:
            with self.assertRaises(ValueError):
                compute("guided", self.a, bad, [BUDGET])
        with self.assertRaises(ValueError):
            job([], maskRegion=True)
        with self.assertRaises(ValueError):
            job([solid("#123456", mask=dict(kind="empty"))], showMask=0, maskRegion=True)
        with self.assertRaises(ValueError):
            job([dict(kind="opacity", retain="a")])


if __name__ == "__main__":
    unittest.main()
