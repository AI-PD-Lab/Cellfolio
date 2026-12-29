"""Independent checks for bounded arithmetic and ordered plane access."""

import sys
import base64
import io
import unittest
from pathlib import Path
import numpy as np
import tifffile

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import lab, tiff, runtime, image_catalog

runtime()
from pixel_formula import EXAMPLES


def calc(formula, data=None, *, axes="YX", extra=None, scope="stack", channel=False, **params):
    src = [tiff(data if data is not None else np.arange(64, dtype="u1").reshape(8, 8), axes)]
    if extra:
        src.extend(extra)
    operation = "pixels.channel" if channel else "pixels.formula"
    return lab(
        dict(op=operation, scope=scope, params=dict(formula=formula, **params)),
        src=src,
        returnPreview=False,
        export="tiff",
    )


def grid(result):
    return tifffile.imread(io.BytesIO(base64.b64decode(result["file"]["bytes"])))


class Algebra(unittest.TestCase):
    def test_positions_and_reductions(self):
        y, x = np.mgrid[:8, :8]
        original = x + 8 * y
        for txt, target in [
            ("v = v - mean", original - np.mean(original)),
            ("sqrt((x-3.5)^2 + (y-3.5)^2)", np.hypot(x - 3.5, y - 3.5)),
            ("d", np.hypot(x - 3.5, y - 3.5)),
            ("(v - median) / sd", (original - 31.5) / np.std(original, ddof=1)),
            ("where(2 < x <= 5 and y != 0, v, -1)", np.where((2 < x) & (x <= 5) & (y != 0), original, -1)),
            ("clip(v, percentile(25), percentile(75))", np.clip(original, *np.percentile(original, [25, 75]))),
            ("sin(pi*x / w) + cos(pi*y/h)", np.sin(np.pi * x / 8) + np.cos(np.pi * y / 8)),
            ("not (v < 20) or v == 0", (original >= 20) | (original == 0)),
        ]:
            with self.subTest(txt=txt):
                result = calc(txt)
                got = grid(result)
                self.assertEqual(got.dtype, np.dtype("f"))
                np.testing.assert_allclose(got, target, rtol=1e-6, atol=1e-6)

    def test_clipping_and_nonfinite(self):
        result = calc("v*100", output="Keep source type")
        self.assertIn("61 clipped", result["history"][0]["message"])
        self.assertEqual(grid(result)[0, 3], 255)
        self.assertTrue(np.isnan(grid(calc("v/0", missing="NaN"))).all())
        np.testing.assert_allclose(grid(calc("sqrt(-v)", missing="Original")), np.arange(64).reshape(8, 8))
        with self.assertRaisesRegex(ValueError, "floating point"):
            calc("nan", output="Keep source type", missing="NaN")

    def test_region_and_physical_units(self):
        src = np.arange(64, dtype="u2").reshape(8, 8)
        result = lab(
            dict(
                op="pixels.formula",
                params=dict(formula="mean + X + Y + Z"),
                calibration=dict(pixel_width=0.5, pixel_height=2, pixel_depth=4),
                roi=dict(type="rect", x=2, y=2, w=3, h=4),
            ),
            src=[tiff(src)],
            export="tiff",
        )
        expected = src.astype("f")
        y, x = np.mgrid[2:6, 2:5]
        expected[2:6, 2:5] = src[2:6, 2:5].mean() + 0.5 * (x + 0.5) + 2 * (y + 0.5) + 2
        np.testing.assert_allclose(grid(result), expected)

    def test_channel_axes_and_input_order(self):
        data = np.arange(3 * 5 * 2 * 10 * 10, dtype="u2").reshape(3, 5, 2, 10, 10)
        value = calc(
            "channel(2) - channel(1) + z + t + source(2)",
            data,
            axes="TZCYX",
            extra=[tiff(np.ones((10, 10), "u1"))],
            channel=True,
            label="Difference",
        )
        self.assertEqual(len(value["images"]), 3)
        self.assertEqual(value["images"][2]["display"]["channels"][0]["name"], "Difference")
        expected = np.broadcast_to(101 + np.arange(5) + np.arange(3)[:, None], (3, 5))[
            :, :, None, None
        ] + np.zeros((10, 10))
        np.testing.assert_array_equal(grid(value), expected)
        result = calc("offset(0,0,-1,-1)", data, axes="TZCYX", scope="channel", edge="Wrap")
        expected = data.copy()
        expected[:, :, 0] = np.roll(data[:, :, 0], (1, 1), (0, 1))
        np.testing.assert_array_equal(grid(result), expected)

    def test_tiles_and_interpolation(self):
        data = (np.arange(314 * 274).reshape(314, 274) % 250).astype("u1")
        got = grid(calc("pixel(x+0.5,y)", data, edge="Wrap"))
        np.testing.assert_allclose(got, (data.astype(float) + np.roll(data, -1, axis=1)) / 2)
        np.testing.assert_array_equal(grid(calc("getPixel(w-1-x, y)", data)), data[:, ::-1])
        np.testing.assert_array_equal(
            grid(calc("offset(0,-1)", data, edge="Zero")), np.pad(data[:-1], ((1, 0), (0, 0)))
        )
        np.testing.assert_array_equal(
            grid(calc("pixel(x+1.25,y)", data, edge="Wrap", interpolation="Nearest")), np.roll(data, -1, axis=1)
        )

    def test_presets(self):
        tools = {p["id"]: p for p in image_catalog()["commands"]}
        self.assertTrue(tools["pixels.formula"]["scope_param"])
        self.assertFalse(tools["pixels.channel"]["scope_param"])
        self.assertEqual(tools["pixels.formula"]["formulaGuide"]["examples"], EXAMPLES)
        src = np.arange(128, dtype="u2").reshape(2, 8, 8)
        for name, value in EXAMPLES.items():
            with self.subTest(name=name):
                result = calc(value, src, axes="CYX", extra=[tiff(src[0]), tiff(src[1])])
                self.assertEqual(grid(result).shape, src.shape)

    def test_reject_unsupported_inputs(self):
        for text in [
            "v = [v]",
            "x.__class__",
            "v[0]",
            "open(0)",
            "compile(0)",
            "array(1,2)",
            "'str'",
            "v=a;b",
            "v=1#hi",
            "(lambda x:x)(v)",
            "1e200",
            "1+1j",
            "[x for x in v]",
            "channel(1.5)",
            "source(5)",
            "offset(x,y)",
            "pixel(x,y,c)",
            "mean(v, 1)",
            "**kwargs",
            "(" * 128 + "v" * 640,
            "v" + "+v" * 112,
            "~v",
        ]:
            with self.subTest(text=text[:40]):
                with self.assertRaises(ValueError):
                    calc(text)


if __name__ == "__main__":
    unittest.main()
