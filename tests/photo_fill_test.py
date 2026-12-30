"""Reference pixels for reusable multi-stop fills, patterns and geometric masks."""

import unittest, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from photo_test import photo, solid, np, job
from photo_fill import guide, fill_layer, gradient, pattern, SHAPES, MOTIFS, MODES, EXTEND
from images import runtime


class Fills(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runtime()

    def test_interpolation(self):
        image = np.zeros((1, 5, 4), np.uint8)
        l = solid("#000000", gradient="linear", span=80)
        np.testing.assert_array_equal(photo(image, l)[0, :, 0], [0, 64, 128, 191, 255])
        for mode, mid in zip(MODES, [128, 188, 99, 255]):
            r = photo(image, dict(l, mode=mode))
            self.assertLessEqual(abs(int(r[0, 2, 1]) - mid), 1)
        l["stops"] = [[0, "#000000"], [0.5, "#FF0000", 0.4], [1, "#FFFFFF", 0]]
        r = photo(image, l)
        np.testing.assert_allclose(r[0, :, 3], [255, 179, 102, 51, 0], atol=1)
        np.testing.assert_array_equal(r[0, 2], [255, 0, 0, 102])
        self.assertAlmostEqual(r[0, 3, 2], 128, delta=1)
        with self.assertRaisesRegex(ValueError, "Order distinct"):
            photo(image, dict(l, stops=l["stops"][::-1]))
        with self.assertRaisesRegex(ValueError, "Stop opacity"):
            photo(image, dict(l, stops=[[0, "#445566", 2], [1, "#FFFFFF"]]))

    def test_shapes(self):
        for style in SHAPES:
            for repeat in EXTEND:
                layer = dict(gradient=style, angle=28, aspect=18, offset=-38, span=30, repeat=repeat, turns=1.5)
                t = gradient((19, 22), style, layer)
                self.assertTrue(t.max() <= 1 and t.min() >= 0 and t.std() > 0.05)
                a = photo(
                    np.zeros((19, 22, 4), np.uint8),
                    solid(
                        "#FFFFFF", mask={**{k: v for k, v in layer.items() if k != "gradient"}, "kind": style}
                    ),
                )
                np.testing.assert_allclose(a[..., 3], t * 255, atol=0.51)
                y = fill_layer((1, 1), layer)
                self.assertTrue(np.isfinite(y).all())
        t = gradient((11, 11), "ellipse", dict(aspect=50, span=200))
        self.assertAlmostEqual(t[3, 5], t[5, 9])
        t = gradient((11, 11), "ellipse", dict(aspect=50, span=200, angle=90))
        self.assertAlmostEqual(t[5, 3], t[1, 5])
        np.testing.assert_allclose(
            gradient((1, 5), "reflected", dict(span=40, repeat="mirror")), [[0, 1, 0, 1, 0]], atol=1e-6
        )

    def test_motifs(self):
        for name in MOTIFS[1:]:
            p = dict(pattern=name, paper=0, ink=62, rotation=35.1, period=35)
            a = fill_layer((85, 90), p)
            self.assertAlmostEqual(a[..., 3].max(), 0.62, 5, msg=name)
            self.assertEqual(a[..., 3].min(), 0, msg=name)
            t = pattern((85, 90), name, p)
            np.testing.assert_allclose(a[..., 3], t * 0.62)
            r = fill_layer((1, 24), dict(p, period=2))
            self.assertTrue(np.isfinite(r).all())
        np.testing.assert_allclose(
            pattern((1, 32), "stripes", dict(period=8))[0, :24],
            pattern((1, 32), "stripes", dict(period=8))[0, 8:],
        )

    def test_isolation(self):
        self.assertEqual(job([])["pixels"], job([guide()["example"]])["pixels"])


if __name__ == "__main__":
    unittest.main()
