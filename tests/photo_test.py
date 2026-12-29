"""Reference pixels, alpha, masks and scientific isolation for display layers."""

from pathlib import Path
import base64, io, sys, unittest
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from images import image_job, runtime
from photo import render, EFFECTS, PAINT, MODE_NAMES, blend
from image_files import decode


def job(layers, **extra):
    return image_job(
        dict(
            sources=[{"sample": "spots"}],
            recipe=dict(
                roi=dict(type="rect", x=0, y=0, w=20, h=35), steps=[dict(op="analyze.measure")], layers=layers
            ),
            probe=[[0, 0], [90, 50]],
            **extra,
        )
    )


def pixels(data):
    return np.asarray(Image.open(io.BytesIO(base64.b64decode(data["preview"].split(",")[1]))).convert("RGBA"))


def photo(source, *layers):
    return np.asarray(render(Image.fromarray(source), None, None, list(layers)))


def solid(color, **kwargs):
    return dict(kind="fill", color=color, **kwargs)


def adjust(e, **p):
    return dict(kind="adjust", effect=e, params=p)


class Photo(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runtime()

    def test_blending(self):
        base = np.full((2, 2, 4), [0, 0, 255, 128], dtype="u1")
        out = photo(base, solid("#FF0000", opacity=0.5))
        np.testing.assert_array_equal(out[0, 0], [170, 0, 85, 192])
        out = photo(base, solid("#FF0000", opacity=0.5, clip=True))
        np.testing.assert_array_equal(out[0, 0], [128, 0, 128, 128])
        out = photo(base, solid("#FF0000", behind=True))
        np.testing.assert_allclose(out[0, 0], [127, 0, 128, 255], atol=1)
        out = photo(base, solid("#FFFFFF", blend="erase", opacity=0.5))
        np.testing.assert_array_equal(out[0, 0], [0, 0, 255, 64])
        b = np.array([[[0.2, 0.5, 0.8]]])
        s = np.array([[[0.9, 0.7, 0.2]]])
        np.testing.assert_allclose(blend(b, s, "multiply"), [[[0.18, 0.35, 0.16]]])
        np.testing.assert_allclose(blend(b, s, "screen"), [[[0.92, 0.85, 0.84]]])
        np.testing.assert_allclose(blend(b, s, "overlay"), [[[0.36, 0.7, 0.68]]])
        np.testing.assert_allclose(blend(b, s, "hard light"), [[[0.84, 0.7, 0.32]]])
        np.testing.assert_allclose(blend(b, s, "exclusion"), [[[0.74, 0.5, 0.68]]])

    def test_adjustment_channels(self):
        base = np.array([[[255, 0, 0, 120], [128, 128, 128, 255]]], np.uint8)
        out = photo(base, adjust("hsl", hue=120))
        np.testing.assert_array_equal(out, [[[0, 255, 0, 120], [128, 128, 128, 255]]])
        out = photo(base, adjust("levels", channel="Green", high=128))
        np.testing.assert_array_equal(out[0, 1], [128, 255, 128, 255])
        out = photo(base, adjust("curves", knots=[[0, 255], [128, 200], [255, 0]]))
        np.testing.assert_array_equal(out, [[[0, 255, 255, 120], [200, 200, 200, 255]]])

    def test_masks_and_position(self):
        a = np.full((20, 30, 4), [200, 140, 21, 255], np.uint8)
        a[:, 0] = [255, 255, 255, 255]
        out = photo(a, dict(kind="opacity", mask=dict(kind="color", color="#FFFFFF", tolerance=0, soft=0)))
        self.assertTrue((out[:, 0, 3] == 0).all())
        np.testing.assert_array_equal(out[:, 1:], a[:, 1:])
        movable = photo(a, dict(kind="transform", transform={"x": 4, "y": 1, "flipX": True}))
        self.assertTrue((movable[:, :4, 3] == 0).all())
        np.testing.assert_array_equal(movable[4, 4], a[3, -1])
        result = photo(
            a,
            solid(
                "#AC2B17",
                mask={
                    "kind": "empty",
                    "strokes": [dict(mode="reveal", radius=3, hardness=1, points=[[13, 8]])],
                },
            ),
        )
        np.testing.assert_array_equal(result[8, 13], [172, 43, 23, 255])
        np.testing.assert_array_equal(result[1, 1], a[1, 1])

    def test_clone_and_erase(self):
        v = np.zeros((80, 100, 4), np.uint8)
        v[..., 3] = 255
        v[8:24, 10:22, :3] = [16, 129, 220]
        out = photo(
            v,
            dict(
                kind="paint",
                strokes=[
                    dict(mode="clone", points=[[60, 40]], sample=[15, 15], radius=5, hardness=1),
                    dict(mode="erase", points=[[5, 5]], radius=3),
                ],
            ),
        )
        np.testing.assert_array_equal(out[40, 60], v[15, 15])
        self.assertEqual(out[5, 5, 3], 0)
        np.testing.assert_array_equal(out[10, 12], v[10, 12])

    def test_all_effects_and_brush_modes(self):
        g = np.random.default_rng(16)
        base = g.integers(0, 256, (50, 68, 4), dtype="u1")
        for layer in (
            [adjust(key) for key in EFFECTS]
            + [
                dict(kind="paint", strokes=[dict(mode=key, points=[[3, 7], [28, 38]], sample=[0, 5])])
                for key in PAINT
            ]
            + [solid("#FE6312", blend=mode) for mode in MODE_NAMES]
        ):
            with self.subTest(layer=layer):
                with np.errstate(divide="raise", invalid="raise", over="raise"):
                    a, b = photo(base, layer), photo(base, layer)
                self.assertEqual(a.shape, base.shape)
                np.testing.assert_array_equal(a, b)

    def test_raw_measurements_never_use_display_changes(self):
        layers = [solid("#FF0000", mask=dict(kind="selection"))]
        a, b = job([], export="imagej"), job(layers, export="imagej")
        self.assertEqual(a["tables"], b["tables"])
        self.assertEqual(a["pixels"], b["pixels"])
        self.assertEqual(a["file"], b["file"])
        self.assertEqual(a["histogram"], b["histogram"])
        self.assertEqual(b["displayLayers"], 1)
        np.testing.assert_array_equal(pixels(a)[40:], pixels(b)[40:])
        np.testing.assert_array_equal(pixels(b)[0, 0], [255, 0, 0, 255])
        mask = pixels(job(layers, showMask=0))
        self.assertEqual((mask[..., 0] == 255).sum(), 700)
        self.assertTrue(any("measurements" in n for n in b["notes"]))

    def test_layer_data_and_grid(self):
        sources = [{"sample": "stack"}, {"sample": "rgb"}]
        recipe = dict(
            layers=[dict(kind="image", source=1, transform={"width": 200, "height": 150, "x": 0, "y": 0})]
        )
        out = image_job(dict(sources=sources, recipe=recipe, export="png"))
        self.assertEqual(pixels(out).shape, (300, 400, 4))
        a, _ = decode(sources[1], [])
        self.assertTrue(np.allclose(pixels(out)[10, 10, :3], a.data[0, 0, :, 20, 20], atol=4))
        out = image_job(
            dict(
                sources=sources,
                recipe=recipe,
                export="sheet",
                sequence={"axis": "c", "labels": "none", "gap": 0},
            )
        )
        self.assertGreater(pixels(out).size, 400 * 300 * 4)

    def test_invalid_layers(self):
        base = np.full((20, 30, 4), [100, 200, 210, 255], np.uint8)
        for layer in [
            adjust("bad"),
            adjust("curves", knots=[[0, 1], [0, 255]]),
            dict(kind="paint", strokes=[{"points": []}]),
            solid("red"),
            {"kind": "image", "path": "secret"},
            dict(kind="adjust", effect="tint", params={"command": ""}),
        ]:
            with self.subTest(layer=layer), self.assertRaisesRegex(ValueError, "Image layer 1"):
                photo(base, layer)


if __name__ == "__main__":
    unittest.main()
