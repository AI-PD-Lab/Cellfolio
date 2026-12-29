"""Independent positions, tile fusion, stored transformations and Jacobian checks."""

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
from registration_ops import read_transform, parse_positions
from lumen.core.ops.registration_bspline import transform_field


def apply(*ops, images=None, kind="tiff", **kw):
    if images is None:
        plane = np.random.default_rng(42).integers(50, 150, (42, 50), dtype="u1")
        images = [plane, plane]
    return lab(
        *[dict(op="registration." + op, params=params) for op, params in ops],
        src=[tiff(x) if x.ndim == 2 else tiff(x, "TZCYX") for x in images],
        export=kind,
        returnPreview=False,
        **kw,
    )


def read(result):
    return tifffile.imread(io.BytesIO(base64.b64decode(result["file"]["bytes"])))


def text(result):
    return base64.b64decode(result["file"]["bytes"]).decode()


def raw(x, y):
    table = lambda a: "\n".join(" ".join(map(str, row)) for row in a)
    return f"Width={x.shape[1]}\nHeight={x.shape[0]}\nX Trans --------\n{table(x)}\nY Trans -------\n{table(y)}"


class Registration(unittest.TestCase):
    def test_grid(self):
        images = [np.full((12, 16), i, "u2") for i in [3, 6, 9, 12]]
        for order, lower in [("Row-by-row", [9, 12]), ("Snake by rows", [12, 9])]:
            op = ("tile_grid", dict(order=order, across=2, overlap_x=0, overlap_y=0, refine=False))
            result = apply(op, images=images, thumbnails=[0, 3, 4], maxSide=64)
            self.assertEqual(len(result["thumbnails"]), 3)
            self.assertEqual([x["index"] for x in result["thumbnails"]], [0, 3, 4])
            self.assertEqual(read(result).shape, (24, 32))
            np.testing.assert_array_equal(read(result)[::12, ::16], [[3, 6], lower])
            coords = text(apply(op, images=images, kind="tile_config"))
            self.assertIn("tile-002.tif; ; (16, 0)", coords)
            again = apply(("tile_collection", dict(refine=False, positions=coords)), images=images)
            np.testing.assert_array_equal(read(again), read(result))

    def test_manual_alignment_and_fusion(self):
        shapes = (2, 3, 2, 14, 16)
        images = [np.full(shapes, i, "u1") for i in [12, 16]]
        for blend, target in [("Average", 14), ("Median", 14), ("Max intensity", 16), ("Min intensity", 12)]:
            result = apply(
                ("tile_collection", dict(refine=False, positions="3,0,1;15,0,2", fusion=blend)), images=images
            )
            joined = read(result)
            self.assertEqual(joined.shape, (2, 4, 2, 14, 28))
            self.assertEqual(joined[1, 1, 1, 1, 14], target)
        images = [i[:, 0:1, 0:1] for i in images]
        result = apply(
            (
                "tile_grid",
                dict(refine=False, overlap_x=50, timelapse="Register every frame separately", fusion="Average"),
            ),
            images=images,
        )
        self.assertEqual(read(result).shape, (2, 14, 24))

    def test_conflicting_scales(self):
        with self.assertRaisesRegex(ValueError, "calibration"):
            lab(
                dict(op="registration.tile_grid", calibration={"pixel_width": 2}, params={"refine": False}),
                src=[{"sample": "spots"}, {"sample": "spots"}],
            )

    def test_estimate_overlap(self):
        field = np.random.default_rng(191).integers(50, 225, (72, 128), dtype="u1")
        tiles = [field[:, :80], field[:, 48:]]
        op = ("tile_grid", dict(overlap_x=39, subpixel=False, refine=True, fusion="Average"))
        result = apply(op, images=tiles)
        np.testing.assert_array_equal(read(result), field)
        self.assertEqual(result["tables"][-1]["rows"][1][2:4], [48.0, 0.0])

    def test_elastic_alignment(self):
        data = apply(("elastic_tiles", dict(mesh_spacing=18)))
        self.assertEqual(len(data["images"]), 3)
        table = next(t for t in data["tables"] if t["name"] == "Montage")
        self.assertEqual(len(table["rows"]), 2)
        self.assertLess(float(table["rows"][0][-1]), 1e-4)

    def test_known_shift_and_field(self):
        y, x = np.mgrid[:8, :12]
        plane = (x + 12 * y).astype("u1")
        load = ("spline_import", dict(transform=raw(x + 2, y)))
        check = ("spline_check", dict())
        applied = apply(load, check, ("spline_warp", dict(interpolation="Nearest")), images=[plane])
        self.assertEqual(applied["tables"][0]["rows"][0][3:10], [2.0, 2.0, 1.0, 1.0, 1.0, 0, 0.0])
        np.testing.assert_array_equal(read(applied)[:, :-2], plane[:, 2:])
        np.testing.assert_array_equal(read(applied)[:, -2:], 0)
        inverse = ("spline_inverse", dict())
        checked = apply(load, inverse, check, images=[plane], kind="warp_inverse")
        self.assertEqual(checked["tables"][0]["rows"][0][-1], 0.0)
        ux, uy = transform_field(read_transform(text(checked), 12, 8))
        np.testing.assert_allclose(ux, -2.0)
        np.testing.assert_allclose(uy, 0.0)
        fitted = apply(load, ("spline_fit", dict(intervals=2)), images=[plane], kind="warp")
        restored = read_transform(text(fitted), 12, 8)
        self.assertEqual(restored["kind"], "elastic")
        self.assertLess(float(fitted["tables"][0]["rows"][0][-1]), 1e-5)
        np.testing.assert_allclose(transform_field(restored)[0], 2.0, atol=1e-5)

    def test_jacobian(self):
        y, x = np.mgrid[:10, :14]
        steps = [
            ("spline_import", dict(transform=raw(13 - x, y))),
            ("spline_check", dict(diagnostic="Jacobian")),
        ]
        result = apply(*steps)
        np.testing.assert_allclose(read(result), -1)
        self.assertEqual(result["tables"][0]["rows"][0][8:], [140, 1.0])

    def test_aligned_identity_transform(self):
        steps = [
            (
                "spline_align",
                dict(target=1, max_iterations=4, source_landmarks="4,4;32,19", target_landmarks="4,4;32,19"),
            ),
            ("spline_check", {}),
        ]
        result = apply(*steps, kind="warp")
        self.assertIn("Intervals=", text(result))
        row = next(t for t in result["tables"] if t["name"] == "Deformation check")["rows"][0]
        self.assertLess(row[-1], 1e-5)
        self.assertEqual(row[8], 0)
        ux, uy = transform_field(read_transform(text(result), 50, 42))
        np.testing.assert_allclose(ux, 0.0, atol=1e-5)
        np.testing.assert_allclose(uy, 0.0, atol=1e-5)
        inverse = apply(*steps, kind="warp_inverse")
        self.assertIn("Coeffs", text(inverse))
        dense = apply(*steps, kind="warp_raw")
        self.assertIn("Width=50", text(dense))

    def test_guards(self):
        names = {op["id"] for op in image_catalog()["commands"]}
        for k in ["grid_stitch", "stitch_collection", "bunwarpj", "bunwarpj_load"]:
            self.assertNotIn("registration." + k, names)
        for key, params in [
            ("tile_collection", dict(positions="1,2;1e80,1", refine=False)),
            ("tile_collection", dict(positions="1,2;50000,5000", refine=False)),
            ("tile_collection", dict(folder="/tmp")),
            ("tile_grid", dict(order="file", path="/tmp")),
            ("tile_grid", dict(images="1,1")),
            ("tile_grid", dict(across=3)),
            ("spline_align", dict(target=1, save_direct="out")),
            ("spline_import", dict(transform="bad data")),
            ("spline_import", dict(transform="Width=1\nHeight=4\nX Trans\n0 1\nY Trans\n0 1")),
            ("spline_check", {}),
            ("spline_warp", {}),
        ]:
            with self.subTest(key=key):
                with self.assertRaises(ValueError):
                    apply((key, params))
        with self.assertRaises(ValueError):
            apply(kind="warp")
        np.testing.assert_allclose(
            parse_positions("# positions\ndim = 2\n/not/a/path; ; (3, 5)\nlabel; ; (7, 9)", 2),
            [[3, 5, 0], [7, 9, 0]],
        )


if __name__ == "__main__":
    unittest.main()
