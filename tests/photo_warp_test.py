"""Image-layer deformations sample presentation data only."""

from pathlib import Path
import sys
import unittest
import numpy as np

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from photo_test import photo, job, pixels, runtime

runtime()
from photo_warp import catalog, liquid, grid, TOOLS
from skimage.transform import ProjectiveTransform


def warp(kind, **params):
    return dict(kind="warp", params=dict(method=kind, **params))


def brush(mode="push", pts=None, **kw):
    return dict(mode=mode, points=pts if pts is not None else [[20.5, 35.5], [58.5, 35.5]], radius=18, **kw)


class Warp(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        yy, xx = np.indices((99, 101))
        cls.img = np.stack((xx + 5, yy + 40, (xx + yy) // 2, xx * 0 + 255), axis=-1).astype("u1")

    def test_identity(self):
        for kind in catalog()["methods"]:
            for mode in ("linear", "nearest", "cubic"):
                with self.subTest(kind=kind, mode=mode):
                    self.assertTrue(np.array_equal(self.img, photo(self.img, warp(kind, interpolation=mode))))
                    self.assertTrue(np.array_equal(self.img, photo(self.img, warp(kind, amount=0))))

    def test_homography(self):
        dst = np.array([[0.2, 0.11], [0.7, 0.15], [0.77, 0.91], [0.15, 0.88]])
        src = [[0, 0], [1, 0], [1, 1], [0, 1]]
        arg = {"points": dst.tolist()}
        h, w = self.img.shape[:2]
        model = ProjectiveTransform.from_estimate(src, dst)
        for invert in (False, True):
            d = grid("perspective", dict(**arg, inverse=invert), h, w)
            for x, y in [(70, 43), (30, 14), (65, 66), (2, 20), (90, 8)]:
                q = np.array([[(x + 0.5) / w, (y + 0.5) / h]])
                expected = (model if invert else model.inverse)(q)[0]
                self.assertTrue(np.allclose(d[:, y, x][::-1], (expected - q[0]) * [w, h], atol=2e-5))

    def test_inverse_crop(self):
        out = photo(
            self.img,
            warp("perspective", points=[[0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75]], inverse=True),
        )
        self.assertEqual(list(out[49, 50]), list(self.img[49, 50]))
        self.assertEqual(int(out[0, 0, 0]), 30)
        self.assertTrue(np.all(out[..., 3] == 255))

    def test_boundary_and_alpha(self):
        p = [[0.5 / 101, 0], [1 + 0.5 / 101, 0], [1 + 0.5 / 101, 1], [0.5 / 101, 1]]
        rgba = self.img.copy()
        rgba[:, 50] = [4, 14, 231, 0]
        out = photo(rgba, warp("perspective", points=p))
        self.assertLessEqual(abs(int(out[20, 0, 3]) - 127), 1)
        self.assertLessEqual(abs(int(out[20, 51, 3]) - 127), 1)
        self.assertEqual(list(out[20, 51, :3]), list(self.img[20, 51, :3]))
        for mode in ["extend", "repeat", "mirror"]:
            out = photo(self.img, warp("perspective", points=p, edges=mode))
            self.assertTrue(np.all(out[..., 3] == 255))
            self.assertEqual(int(out[10, 0, 0]), 55 if mode == "repeat" else 5)

    def test_grid_exact_points(self):
        points = [[u * 0.5, v * 0.5] for v in range(3) for u in range(3)]
        points[4] = [62.5 / 101, 35.5 / 99]
        for smooth in (True, False):
            a = photo(self.img, warp("mesh", points=points, columns=3, rows=3, smooth=smooth))
            self.assertTrue(np.array_equal(a[35, 62], self.img[49, 50]))
            a = photo(self.img, warp("pins", points=[[0.5, 0.5, *points[4]]], smooth=smooth))
            self.assertTrue(np.array_equal(a[35, 62], self.img[49, 50]))
        # Oversampled field follows an affine transform on large images, too.
        d = grid(
            "mesh", dict(rows=2, columns=2, points=[[0.1, 0.1], [1.1, 0.1], [0.1, 1.1], [1.1, 1.1]]), 375, 450
        )
        self.assertTrue(np.allclose(d[0], -37.5, atol=0.002))
        self.assertTrue(np.allclose(d[1], -45, atol=0.002))

    def test_locked_edges(self):
        points = [[0.5, 0.5, 0.75, 0.48]]
        layer = warp("pins", points=points)
        locked = photo(self.img, layer)
        self.assertTrue(np.array_equal(locked[[0, -1]], self.img[[0, -1]]))
        self.assertTrue(np.array_equal(locked[:, [0, -1]], self.img[:, [0, -1]]))
        layer["params"]["lockEdges"] = False
        self.assertFalse(np.array_equal(photo(self.img, layer)[0], self.img[0]))

    def test_path_sampling(self):
        a, b = [
            liquid([s], 99, 101, [10**7])[0]
            for s in [
                brush(strength=1),
                brush(pts=[[20.5, 35.5], [23, 35.5], [45, 35.5], [58.5, 35.5]], strength=1),
            ]
        ]
        self.assertTrue(np.allclose(a, b))
        self.assertLess(a[1, 35, 58], -35)
        self.assertEqual(a[0, 35, 58], 0)
        self.assertTrue(np.all(a[:, 0] == 0))

    def test_pin_protection_and_restore(self):
        fixed = brush("freeze", [[45.5, 35.5]])
        stroke = brush()
        thaw = {**fixed, "mode": "thaw"}
        d, f = liquid([fixed, stroke], 99, 101, [10**7])
        self.assertEqual(f[35, 45], 1)
        self.assertEqual(d[1, 35, 45], 0)
        self.assertLess(d[1, 35, 30], 0)
        d2, f = liquid([fixed, thaw, stroke], 99, 101, [10**7])
        self.assertEqual(f[35, 45], 0)
        self.assertLess(d2[1, 35, 45], -1)
        d3, f = liquid([stroke, brush("restore", [[45.5, 35.5]], strength=1)], 99, 101, [10**7])
        self.assertEqual(d3[1, 35, 45], 0)

    def test_all_brushes(self):
        for key in TOOLS:
            with self.subTest(mode=key):
                d, _ = liquid([brush(key)], 99, 101, [10**7])
                self.assertTrue(np.isfinite(d).all())
                if key not in ("freeze", "thaw", "smooth", "restore"):
                    self.assertTrue(np.any(d != 0))
        left = liquid([brush("left")], 99, 101, [10**7])[0]
        right = liquid([brush("right")], 99, 101, [10**7])[0]
        self.assertAlmostEqual(left[0, 35, 40], -right[0, 35, 40], places=4)

    def test_layers_and_probes(self):
        layers = catalog()["examples"]
        layers[-1]["strokes"].append(brush("freeze"))
        ref = job([])
        result = job(layers)
        locked = job(layers, showFreeze=3)
        self.assertEqual(ref["tables"], result["tables"])
        self.assertEqual(ref["pixels"], result["pixels"])
        self.assertNotEqual(ref["preview"], result["preview"])
        self.assertNotEqual(result["preview"], locked["preview"])
        self.assertTrue(np.array_equal(pixels(locked)[150:, 150:], pixels(result)[150:, 150:]))
        self.assertIn("spatial relationships", " ".join(locked["notes"]))

    def test_invalid(self):
        for layer in [
            warp("mesh", rows=400),
            warp("mesh", columns=1),
            warp("pins", points=[[0, 0, 0, 0]]),
            warp("pins", points=[[0, 0, 3, 1]]),
            warp("perspective", points=[[0, 0], [1, 1], [1, 0], [0, 1]]),
            warp("liquify", points=[]),
            warp("mesh", method2="other"),
            dict(kind="warp", params={"method": "liquify"}, strokes=[brush("freeze", [])]),
            dict(
                kind="warp", params={"method": "liquify"}, strokes=[brush("push", [[0, 5], [200, 100]])] * 601
            ),
            dict(kind="warp", params={"method": "liquify"}, strokes=[brush("nonsense")]),
        ]:
            with self.subTest(layer=str(layer)[:70]), self.assertRaises(ValueError):
                photo(self.img, layer)
        with self.assertRaises(ValueError):
            job([warp("mesh")], showFreeze=0)


if __name__ == "__main__":
    unittest.main()
