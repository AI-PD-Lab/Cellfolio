"""Color table reference points, rendering, interchange and fit diagnostics."""

import base64
import io
import sys
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
import color_lut as lut
import photo

# Cross the axes so a reversed storage order cannot pass on a gray ramp.
ROTATE = """TITLE "Twist"
LUT_3D_SIZE 2
0 0 0
0 1 0
0 0 1
0 1 1
1 0 0
1 1 0
1 0 1
1 1 1
"""


def png(x):
    stream = io.BytesIO()
    Image.fromarray(x).save(stream, format="PNG")
    return dict(name="Image.png", bytes=base64.b64encode(stream.getvalue()).decode())


def display(pixels, *layers):
    return np.asarray(photo.render(Image.fromarray(pixels), None, None, list(layers)))


def adjust(**p):
    return dict(kind="adjust", effect="color_lut", params=p)


class ColorLook(unittest.TestCase):
    def test_orders_and_domains(self):
        x = np.array([[0.2, 0.7, 0.6], [0.8, 0.4, 0.1], [1, 0.25, 0]])
        table = lut.read_cube(ROTATE)
        for method in lut.INTERPOLATE:
            expected = np.roll(np.rint(x) if method == "Nearest" else x, 1, axis=-1)
            np.testing.assert_allclose(table.sample(x, method), expected, atol=1.0e-6)
        cube = lut.read_cube("DOMAIN_MIN -1 0 0\nDOMAIN_MAX 1 2 4\n" + ROTATE)
        np.testing.assert_allclose(cube.sample(np.array([0, 2, 1])), [0.25, 0.5, 1.0])
        single = lut.read_cube("LUT_1D_SIZE 2\nLUT_1D_INPUT_RANGE -1 1\n1 0 0\n0 1 1\n")
        np.testing.assert_allclose(single.sample(np.array([0.5, 0, -1])), [0.25, 0.5, 0.0])
        both = lut.read_cube(
            "LUT_1D_SIZE 2\nLUT_3D_INPUT_RANGE 0 2\n" + ROTATE.replace("SIZE 2\n", "SIZE 2\n1 0 0\n0 1 2\n")
        )
        np.testing.assert_allclose(both.sample(np.array([0.5, 0, 1])), [1, 0.25, 0])
        copy = lut.unpackage(both.pack())
        np.testing.assert_array_equal(copy.sample(x), both.sample(x))

    def test_tetrahedral_six_simplices(self):
        # A basis function at the white corner evaluates to min(r,g,b) in
        # tetrahedra, compared to r*g*b in the trilinear interpolant.
        data = np.zeros((8, 3))
        data[-1] = 1.0
        table = lut.Look("Simplex", 0, 2, data, lut.bounds(), lut.bounds())
        x = np.random.default_rng(42).random((10, 20, 3))
        np.testing.assert_allclose(table.sample(x)[..., 0], x.min(-1), atol=1.0e-6)
        np.testing.assert_allclose(table.sample(x, "Trilinear")[..., 1], x.prod(-1), atol=1.0e-6)

    def test_grade_exchange(self):
        for fmt, tol in (("cube", 1.0e-6), ("3dl", 0.001), ("hald", 0.002)):
            with self.subTest(format=fmt):
                exported = lut.job(dict(look={"text": ROTATE}, export=fmt))
                self.assertNotIn("layer", exported)
                x = np.random.default_rng(31).random((50, 3))
                out = lut.job(dict(look=dict(format=fmt, bytes=exported["file"]["bytes"]), samples=x.tolist()))
                np.testing.assert_allclose(out["mapped"], np.roll(x, 1, axis=1), atol=tol)
                self.assertTrue(out["layer"]["params"]["look"]["cubeData"])

    def test_uneven_integer_shaper(self):
        data = lut.grid(5).reshape(5, 5, 5, 3).transpose(2, 1, 0, 3).reshape(-1, 3)
        table = lut.read_3dl(
            "# blue fastest\n0 2 3 6 10\n"
            + "\n".join(" ".join(str(round(x * 1023)) for x in row) for row in data)
        )
        np.testing.assert_allclose(table.sample(np.array([0.2, 0.3, 0.6])), [0.25, 0.5, 0.75], atol=0.001)

    def test_alpha_and_strength(self):
        x = np.array([[[64, 96, 200, 112], [255, 0, 100, 255]]], dtype="u1")
        out = display(x, adjust(look=dict(text=ROTATE), strength=50))
        np.testing.assert_array_equal(out, [[[132, 80, 148, 112], [178, 128, 50, 255]]])
        inv = dict(text="LUT_1D_SIZE 2\n1 1 1\n0 0 0")
        nonlinear = display(x, adjust(look=inv))
        linear = display(x, adjust(look=inv, space="Linear RGB"))
        np.testing.assert_array_equal(nonlinear[..., :3], 255 - x[..., :3])
        self.assertGreater(linear[0, 0, 0], nonlinear[0, 0, 0])
        np.testing.assert_array_equal(linear[..., 3], x[..., 3])

    def test_combine_matches_compositor(self):
        for effect in lut.POINTWISE:
            with self.subTest(effect=effect):
                layer = dict(kind="adjust", effect=effect)
                x = np.array([[[0, 0, 255, 255], [0, 255, 0, 255], [255, 0, 0, 255]]], dtype="u1")
                table = lut.compose([layer], 9, "Ready")
                np.testing.assert_allclose(display(x, layer), display(x, adjust(look=table.pack())), atol=1)
        layers = [
            dict(kind="adjust", effect="invert", opacity=0.35, blend="screen"),
            dict(kind="adjust", effect="median", visible=False),
            adjust(look="Cyanotype", strength=90),
        ]
        x = np.random.default_rng(42).integers(0, 256, (10, 10, 4), dtype="u1")
        x[..., 3] = 255
        table = lut.compose(layers, 33, "Grade")
        np.testing.assert_allclose(display(x, *layers), display(x, adjust(look=table.pack())), atol=1.0)

    def test_infer_matching_images(self):
        x = np.random.default_rng(42).integers(0, 256, (64, 128, 3), dtype="u1")
        y = np.roll(x, 1, axis=2)
        out = lut.job(dict(infer=[png(x), png(y)], samples=[[0.75, 0.25, 1]]))
        np.testing.assert_allclose(out["mapped"], [[1, 0.75, 0.25]], atol=0.001)
        self.assertLess(out["fit"]["rmse"], 0.01)
        self.assertEqual(out["fit"]["training"] + out["fit"]["heldOut"], 8192)
        mismatch = lut.job(dict(infer=[png(x), png(y[::-1])]))
        self.assertGreater(mismatch["fit"]["rmse"], 50.0)
        with self.assertRaisesRegex(ValueError, "identical"):
            lut.job(dict(infer=[png(x), png(y[:2])]))

    def test_reject_partial_or_unsupported(self):
        for args in [
            dict(look=dict(text=t))
            for t in (
                ROTATE[:-5],
                ROTATE.replace("1 0 0", "nan 0 0"),
                "DOMAIN_MIN 1 0 0\n" + ROTATE,
                "LUT_3D_SIZE 200\n",
                "TEST 1\n" + ROTATE,
            )
        ] + [
            dict(look=dict(lut.preset("Neutral").pack(), edge=9)),
            dict(look=dict(lut.preset("Neutral").pack(), cubeData="💭")),
            dict(look={"format": "hald", **png(np.zeros((12, 12, 3), dtype="u1"))}),
            dict(layers=[dict(kind="adjust", effect="palette")]),
            dict(layers=[dict(adjust(), mask=dict(kind="lasso"))]),
            dict(layers=[dict(adjust(), masks=[dict(kind="color")])]),
            dict(layers=[dict(adjust(), visible=False)]),
            dict(look="Neutral", export="hald", size=5),
            dict(look="Neutral", layers=[adjust()]),
        ]:
            with self.assertRaises(ValueError):
                lut.job(args)


if __name__ == "__main__":
    unittest.main()
