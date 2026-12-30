"""Synthetic display repair checks. Original analytical pixels never change."""

from pathlib import Path
import sys, unittest
import numpy as np

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from photo_test import job, pixels, runtime, photo
from photo_repair import repair, guide, METHODS, locate


class Repair(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runtime()

    def setUp(self):
        h, w = 128, 192
        y, x = np.ogrid[:h, :w]
        self.m = (x - w // 2) ** 2 + (y - h // 2) ** 2 < 12**2
        self.mask = self.m[..., None].astype("f")
        self.clean = np.ones((h, w, 4), "f")
        self.clean[..., :3] = (x / (w * 2) + y / (h * 2))[..., None]
        self.damaged = self.clean.copy()
        self.damaged[self.m, :3] = np.array([0.67, 0.54, 0.2])

    def test_mask_and_color(self):
        for method in METHODS:
            with self.subTest(method=method):
                out = repair(self.damaged, self.mask, dict(method=method, dx=40))
                np.testing.assert_array_equal(out[~self.m], self.damaged[~self.m])
                np.testing.assert_array_equal(out[..., 3], self.damaged[..., 3])
                if method == "Clone patch":
                    np.testing.assert_array_equal(out[64, 96], self.clean[64, 136])
                else:
                    err = np.abs(out[self.m, :3] - self.clean[self.m, :3]).mean()
                    self.assertLess(err, 0.03 if method == "Nearest" else 0.008)

    def test_texture_period(self):
        original = np.tile(np.random.default_rng(42).random((12, 12, 4), dtype="f"), (14, 14, 1))
        m = np.zeros(original.shape[:2], bool)
        m[76:84, 73:83] = True
        a = original.copy()
        a[m] = 0
        dx, dy = locate(a, m, 90, 0)
        self.assertEqual(dx % 12, 0)
        self.assertEqual(dy % 12, 0)
        out = repair(a, m[..., None].astype("f"), dict(method="Texture", guard=0, preserveAlpha=False))
        np.testing.assert_allclose(out, original, atol=0.001)

    def test_edge(self):
        for h, w in ((96, 128), (6, 2), (1, 3), (7, 7), (200, 300)):
            a = np.random.default_rng(42).random((h, w, 4), dtype="f")
            m = np.zeros((h, w, 1), "f")
            m[0, 0] = 1
            for method in METHODS:
                out = repair(a, m, dict(method=method, dx=30, guard=0))
                self.assertTrue(np.all(np.isfinite(out)))
                np.testing.assert_array_equal(out[m[..., 0] == 0], a[m[..., 0] == 0])

    def test_empty_and_disabled(self):
        for bad in [dict(method="unknown"), dict(guard=44), dict(preserveAlpha=2)]:
            with self.assertRaises(ValueError):
                repair(self.damaged, self.mask, bad)
        with self.assertRaises(ValueError):
            repair(self.clean, np.ones_like(self.mask), {})
        original = np.rint(self.clean * 255).astype("u1")
        layer = guide()["example"]
        layer["mask"]["visible"] = False
        np.testing.assert_array_equal(photo(original, layer), original)
        with self.assertRaises(ValueError):
            photo(original, dict(kind="repair"))

    def test_replay(self):
        r = guide()
        base = job([], export="tiff")
        out = job([r["example"]], export="tiff")
        self.assertNotEqual(base["preview"], out["preview"])
        self.assertEqual(base["pixels"], out["pixels"])
        self.assertIn(r["disclosure"], out["notes"])
        self.assertEqual(base["tables"], out["tables"])


if __name__ == "__main__":
    unittest.main()
