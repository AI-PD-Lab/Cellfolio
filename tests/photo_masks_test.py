"""Live mask controls, alpha formulas and rendering invariants."""

from pathlib import Path
import sys
import unittest
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from photo_test import photo, job, pixels, runtime, render, image_job

runtime()
import photo_masks as masks


def get(a, *shapes):
    layers = [dict(kind="fill", mask=shapes[0], masks=list(shapes[1:]))]
    return np.asarray(render(Image.fromarray(a), None, None, layers, show_mask=0))


class LiveMasks(unittest.TestCase):
    def setUp(self):
        self.colors = np.array(
            [
                [
                    [255, 0, 0],
                    [255, 0, 12],
                    [255, 12, 0],
                    [12, 245, 240],
                    [80, 80, 80],
                    [0, 0, 255],
                    [0, 255, 0],
                    [255, 255, 255],
                ]
            ]
            * 4,
            dtype="u1",
        )

    def test_channels_hue_and_curve(self):
        a = self.colors
        self.assertEqual(
            list(get(a, dict(kind="hue", hue=359, width=6, soft=0))[0]), [255, 255, 255, 0, 0, 0, 0, 0]
        )
        b = get(a, dict(kind="channel", channel="Green", low=200, soft=0))
        self.assertEqual(list(b[0]), [0, 0, 0, 255, 0, 0, 255, 255])
        b = get(a, dict(kind="saturation", low=245, soft=0))
        self.assertEqual(list(b[0]), [255, 255, 255, 0, 0, 255, 255, 0])
        for k, name in enumerate(["Red", "Green", "Blue"]):
            b = get(a, dict(kind="curve", channel=name, knots=[[0, 255], [255, 0]]))
            np.testing.assert_array_equal(b, 255 - a[..., k])

    def test_derived_masks(self):
        x = np.zeros((80, 100, 3), dtype="u1")
        x[:, 50:] = 255
        b = get(x, dict(kind="edges", low=60, soft=0))
        self.assertTrue(np.all(b[:, 49:51] == 255))
        self.assertEqual(int(b.sum()), 80 * 2 * 255)
        c = get(x, dict(kind="frequency", fine=0.1, coarse=4, low=5, soft=0))
        self.assertGreater(c.sum(), b.sum())
        self.assertTrue(np.all(c[:, :20] == 0))
        self.assertTrue(np.all(c[:, 49] == 255))

    def test_mask_arithmetic(self):
        a = np.array([[[64, 128, 0]]], dtype="u1")
        v, w = 64 / 255, 128 / 255
        for mode, expected in dict(
            add=v + w - v * w,
            intersect=v * w,
            subtract=v - v * w,
            xor=v + w - 2 * v * w,
            darken=v,
            lighten=w,
            replace=w,
        ).items():
            with self.subTest(mode=mode):
                m = dict(kind="curve", channel="Red")
                n = dict(kind="curve", channel="Green", combine=mode)
                self.assertAlmostEqual(get(a, m, n)[0, 0], round(expected * 255))
                self.assertAlmostEqual(
                    get(a, m, dict(**n, density=25))[0, 0], round((v * 0.75 + expected * 0.25) * 255)
                )
                self.assertEqual(get(a, m, dict(**n, visible=False))[0, 0], 64)

    def test_source_reference(self):
        a = self.colors

        def apply(use):
            return photo(
                a,
                dict(kind="fill", color="#080808"),
                dict(kind="fill", color="#FF00AA", mask=dict(kind="hue", hue=0, use=use)),
            )

        self.assertEqual(list(apply("source")[0, 0]), [255, 0, 170, 255])
        self.assertEqual(list(apply("composite")[0, 0]), [8, 8, 8, 255])

    def test_other_image(self):
        result = image_job(
            dict(
                sources=[
                    {"sample": "spots"},
                    {"canvas": dict(type="rgb", width=15, height=10, color="#24A1B3")},
                ],
                recipe={"layers": [dict(kind="fill", mask=dict(kind="image", image=1, channel="Green"))]},
                showMask=0,
            )
        )
        self.assertTrue(np.all(pixels(result)[..., :3] == 161))

    def test_example_integrity(self):
        ref = job([])
        combined = job([masks.guide()["example"]])
        self.assertEqual(ref["tables"], combined["tables"])
        self.assertEqual(ref["pixels"], combined["pixels"])

    def test_invalid(self):
        for v in [
            dict(hue=-1, kind="hue"),
            dict(kind="frequency", fine=4, coarse=1),
            dict(channel="Noise", kind="curve"),
            dict(combine="not defined"),
            dict(visible=0),
            dict(density=-1),
            dict(use="file"),
        ]:
            with self.subTest(mask=v), self.assertRaises(ValueError):
                get(self.colors, v)
        with self.assertRaises(ValueError):
            get(self.colors, *([{"kind": "all"}] * 9))
        with self.assertRaises(ValueError):
            job([dict(kind="paint", masks=[dict(kind="selection")])])


if __name__ == "__main__":
    unittest.main()
