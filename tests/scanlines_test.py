"""Independent geometric, known-motion and round-trip checks for path scans."""

import base64
import io
import json
import math
from pathlib import Path
import sys
import unittest

import numpy as np
import tifffile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from images import image_job, runtime
from image_files import decode
from scanlines import PathGrid, moving_peaks, refine
from lumen.core.image import LumenImage, Calibration


def straight(x=0.5, y=3.5, x2=7.5, y2=None, width=1):
    return dict(type="line", x1=x, y1=y, x2=x2, y2=y if y2 is None else y2, width=width)


def source(data, axes):
    b = io.BytesIO()
    tifffile.imwrite(b, data, photometric="minisblack", metadata={"axes": axes}, ome=True)
    return dict(name="Synthetic.ome.tif", bytes=base64.b64encode(b.getvalue()).decode())


def job(op, r=None, src="stack", params=None, settings=None, **extra):
    step = {"op": "scan." + op, "params": params or {}, **(settings or {})}
    if r is not None:
        step["roi"] = r
    out = image_job(
        {"sources": [{"sample": src} if isinstance(src, str) else src], "recipe": {"steps": [step]}, **extra}
    )
    json.dumps(out, allow_nan=False)
    return out


def matrix(out):
    scan = out["scan"]
    return np.frombuffer(base64.b64decode(scan["values"]), dtype="<f4").reshape(scan["rows"], scan["samples"])


class Paths(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runtime()

    def test_spacing_and_normals_in_physical_coordinates(self):
        im = LumenImage(
            np.add.outer(np.arange(14) * 10, np.arange(14)).astype("u2"),
            calibration=Calibration(pixel_width=2, pixel_height=3, unit="µm"),
        )
        grid = PathGrid(im, straight(2.5, 2.5, 8.5, 5.5), spacing=1.5, width=3)
        self.assertAlmostEqual(grid.length, 15)
        self.assertAlmostEqual(grid.step, 1.5)
        np.testing.assert_allclose(grid.x, np.arange(11) * 1.5)
        np.testing.assert_allclose(grid.normal[6] * grid.scale, [-0.6, 0.8])
        v, k = grid.profile(im.current_plane())
        np.testing.assert_allclose(v, 22 + np.arange(11) * 3.6)
        np.testing.assert_array_equal(k, 3)
        expected = 22 - 0.6 + 10 * 0.8 * 2 / 3
        self.assertAlmostEqual(grid.strip(im.current_plane())[-1, 0], expected)
        backward = PathGrid(im, straight(2.5, 2.5, 8.5, 5.5), spacing=1.5, width=3, reverse=True)
        np.testing.assert_allclose(backward.profile(im.current_plane())[0], v[::-1])
        np.testing.assert_allclose(
            backward.strip(im.current_plane()), grid.strip(im.current_plane())[::-1, ::-1]
        )

    def test_polyline_exact_corners_and_duplicate_vertices(self):
        im = LumenImage(np.arange(100, dtype="f").reshape(10, 10))
        grid = PathGrid(
            im, dict(type="polyline", points=[[0.5, 0.5], [3.5, 0.5], [3.5, 0.5], [3.5, 4.5], [5.5, 4.5]])
        )
        np.testing.assert_array_equal(grid.profile(im.current_plane())[0], [0, 1, 2, 3, 13, 23, 33, 43, 44, 45])
        self.assertEqual(grid.length, 9)
        np.testing.assert_allclose(grid.normal[3], [-1 / math.sqrt(2), 1 / math.sqrt(2)])
        np.testing.assert_allclose(grid.xy([3.5, 6.1]), [[3.5, 1.0], [3.5, 3.6]])

    def test_edges_omit_outside_and_missing_samples(self):
        raw = np.arange(64, dtype="f").reshape(8, 8)
        raw[0, 4] = np.nan
        im = LumenImage(raw)
        for reduce, val in zip(
            ["Mean", "Maximum", "Median", "Minimum", "Standard deviation", "Sum"], [4, 8, 4, 0, 4, 8]
        ):
            vals, count = PathGrid(im, straight(y=0.5, width=3), reduce=reduce).profile(raw)
            self.assertEqual(count[0], 2)
            self.assertEqual(count[3], 2)
            self.assertEqual(count[4], 1)
            self.assertEqual(vals[0], val)
        out = job("profile", straight(y=0.5), src=source(raw, "YX"), includeScan=True)
        self.assertIsNone(out["tables"][0]["rows"][4][3])
        self.assertTrue(np.isnan(matrix(out)[0, 4]))
        self.assertEqual(len(out["plots"][0]["series"]), 2)
        self.assertTrue(out["plots"][0]["series"][1]["continueSeries"])
        self.assertEqual(sum(len(s["points"]) for s in out["plots"][0]["series"]), 7)

    def test_stack_profiles_match_original_channels(self):
        raw = np.arange(3 * 2 * 8 * 8, dtype="u2").reshape((3, 2, 8, 8))
        src = source(raw, "ZCYX")
        a = job(
            "profile",
            straight(),
            src,
            params={"channels": "All", "width": 3},
            includeScan=True,
            settings={"position": {"z": 2}},
        )
        np.testing.assert_allclose(matrix(a), raw[2, :, 3])
        b = job(
            "profile",
            straight(),
            src,
            params={"channels": "All", "width": 3},
            settings={
                "position": {"z": 2},
                "display": {"channels": [{"lut": "Red", "inverted": True}, {"min": 72, "max": 120}]},
            },
        )
        self.assertNotIn("scan", b)
        self.assertEqual(a["tables"], b["tables"])
        lines = [straight(), straight(y=2.5), dict(type="rect", x=1, y=1, w=3, h=4)]
        b = job(
            "compare",
            src=src,
            settings={"rois": lines},
            params={"distance": "Percent of length", "normalize": "Range 0–1"},
        )
        self.assertEqual(len(b["plots"][0]["series"]), 2)
        np.testing.assert_allclose(b["plots"][0]["series"][0]["points"][-1], [100, 1])
        with self.assertRaises(ValueError):
            job("compare", src=src, settings={"rois": lines}, params={"indices": "1,3"})

    def test_exact_speed_and_time_origin(self):
        raw = np.arange(9 * 8 * 8, dtype="u2").reshape(9, 8, 8)
        params = {
            "first": 2,
            "last": 8,
            "every": 2,
            "matrix": True,
            "traces": [{"name": "Object", "anchors": [[1, 2 / 7], [7, 1]]}],
        }
        settings = {
            "calibration": {
                "time_unit": "min",
                "frame_interval": 2,
                "unit": "µm",
                "pixel_width": 3,
                "pixel_height": 3,
            }
        }
        a = job("kinetics", straight(), source(raw, "TYX"), params, settings, includeScan=True)
        np.testing.assert_array_equal(matrix(a), raw[1:8:2, 3, :])
        np.testing.assert_array_equal(a["scan"]["positions"], [2, 6, 10, 14])
        self.assertEqual(a["scan"]["axisUnit"], "min")
        # A change of five pixels during six frames.
        r = a["tables"][0]["rows"][0]
        np.testing.assert_allclose(r[2:12], [4, 2, 14, 12, 15, 15, 1.25, 1.25, 1.25, 1])
        np.testing.assert_allclose(np.array(a["tables"][3]["rows"])[:, 1:], matrix(a).T)
        self.assertIsNone(a["tables"][1]["rows"][0][8])
        self.assertEqual(a["tables"][1]["rows"][-1][-1], True)
        params.update(view="Signed rate", traces=[{"name": "Backtrack", "anchors": [[1, 1], [3, 0], [7, 1]]}])
        b = job("kinetics", straight(), source(raw, "TYX"), params, settings)
        np.testing.assert_allclose(b["tables"][0]["rows"][0][6:10], [0, 42, 0, 3.5])
        np.testing.assert_allclose(b["plots"][0]["series"][0]["points"], [[4, -5.25], [8, 2.625], [12, 2.625]])

    def test_kymograph_plot_preserves_grid_and_sample_centers(self):
        raw = np.arange(6 * 7 * 8, dtype=np.float32).reshape(6, 7, 8)
        raw[1, 3, 2] = np.nan
        p = dict(
            view="Kymograph",
            first=2,
            every=2,
            ramp="Ember",
            stretch=False,
            traces=[dict(name="A", anchors=[[1, 0], [5, 1]])],
        )
        settings = dict(
            calibration=dict(frame_interval=2, time_unit="s", unit="nm", pixel_width=2, pixel_height=2)
        )
        out = job("kinetics", straight(), source(raw, "TYX"), p, settings, includeScan=True)
        graph = out["plots"][0]
        self.assertEqual(graph["bounds"], [-1, 15, 0, 12])
        self.assertEqual(graph["series"][0]["points"], [[-1, 0], [15, 12]])
        self.assertEqual(graph["series"][1]["points"], [[0, 2], [7, 6], [14, 10]])
        self.assertTrue(graph["invertY"])
        raster = graph["raster"]
        self.assertEqual((raster["width"], raster["height"], raster["ramp"]), (8, 3, "ember"))
        grid = np.frombuffer(base64.b64decode(raster["values"]), dtype="<f4").reshape(3, 8)
        np.testing.assert_array_equal(grid, matrix(out))
        np.testing.assert_array_equal(grid, raw[1::2, 3])
        self.assertEqual(graph["domain"], [float(np.nanmin(grid)), float(np.nanmax(grid))])
        constant = job("kinetics", straight(), source(np.ones_like(raw), "TYX"), dict(view="Kymograph"))
        self.assertEqual(len(constant["plots"][0]["series"]), 1)
        self.assertLess(constant["plots"][0]["domain"][0], 1)
        self.assertGreater(constant["plots"][0]["domain"][1], 1)

    def test_repeated_scans_keep_both_sets_of_tables_and_route_by_recipe_index(self):
        points = straight()
        frames = np.ones((5, 6, 8), np.uint16) * 12
        frames[:, 4] = 48
        scan = dict(
            op="scan.kinetics",
            roi=points,
            params=dict(
                view="Kymograph", traces=[dict(name="Path", mode="Manual", anchors=[[0, 0.25], [4, 0.75]])]
            ),
        )
        steps = [scan, dict(enabled=False, op="scan.profile"), {**scan, "roi": straight(y=4.5)}]
        payload = dict(sources=[source(frames, "TYX")], recipe=dict(steps=steps))
        a = image_job(payload)
        self.assertEqual(len(a["plots"]), 2)
        self.assertEqual(len(a["tables"]), 6)
        self.assertEqual([o["plots"] for o in a["scans"]], [[0], [1]])
        self.assertEqual([o["step"] for o in a["scans"]], [0, 2])
        self.assertEqual(a["scans"][1]["tables"], [o["name"] for o in a["tables"][3:]])
        self.assertEqual([a["tables"][i]["rows"][0][-1] for i in [0, 3]], [12, 48])
        self.assertNotEqual(a["plots"][0]["title"], a["plots"][1]["title"])
        steps[0] = {**steps[0], "enabled": False}
        b = image_job(payload)
        self.assertEqual(a["plots"][1], b["plots"][0])
        self.assertEqual(a["tables"][3:], b["tables"])
        self.assertEqual(b["scans"][0]["number"], 3)

    def test_flat_field_and_dark_refinement(self):
        x = np.arange(60)
        true = np.linspace(7.5, 41.5, 8)
        y = (x[None, :] - true[:, None]) ** 2
        y[3] += 99
        rows = np.arange(8)
        np.testing.assert_allclose(refine(y, rows, true, 4, 1, True), true, atol=0.01)
        np.testing.assert_allclose(refine(-y, rows, true, 4, 1, False), true, atol=0.01)
        y[1, :] = np.nan
        with self.assertRaisesRegex(ValueError, "missing row"):
            refine(y, rows, true, 4, 1, False)

    def test_known_moving_signals_with_opposite_directions(self):
        pts = [[x, 68 + 14 * math.sin((x - 30) * 0.022)] for x in np.arange(16.5, 273, 8)]
        r = dict(type="polyline", points=pts, width=5)
        g = PathGrid(moving_peaks(), r)
        for c, first, last, speed in [(0, 28.5, 248.5, 2), (1, 239.5, 107.5, -1.2)]:
            frac = np.interp([first, last], g.centers[:, 0], g.x) / g.length
            pars = {
                "search": 10,
                "traces": [{"name": "Signal", "mode": "Bright", "anchors": [[0, frac[0]], [44, frac[1]]]}],
            }
            out = job("kinetics", r, "motion", pars, {"position": {"c": c}}, includeScan=True)
            x = np.array([v[4] for v in out["tables"][1]["rows"]])
            self.assertLess(np.abs(x - np.linspace(first, last, 45)).mean(), 0.2)
            self.assertAlmostEqual(float(np.polyfit(np.arange(45) * 0.5, x * 0.2, 1)[0]), speed, delta=0.005)
            self.assertEqual(len(out["scan"]["tracks"]), 1)
            self.assertEqual(np.sign(out["tables"][0]["rows"][0][8]), np.sign(speed))
            self.assertGreater(abs(out["tables"][0]["rows"][0][8]), abs(speed))

    def test_depth_calibration_and_float_images(self):
        raw = np.arange(3 * 2 * 8 * 8, dtype="u2").reshape((3, 2, 8, 8))
        src = source(raw, "ZCYX")
        cal = {"pixel_width": 2, "pixel_height": 2, "pixel_depth": 3, "unit": "µm"}
        for flip in [False, True]:
            out = job(
                "map",
                straight(),
                src,
                {"axis": "Z slices", "transpose": flip, "channels": "All"},
                {"calibration": cal},
                export="tiff",
            )
            info = out["images"][-1]
            self.assertEqual(info["calibration"]["pixel_width"], 3 if flip else 2)
            self.assertEqual(info["scanAxes"]["x"]["count"], 3 if flip else 8)
            im, _ = decode({"name": "result.ome.tif", "bytes": out["file"]["bytes"]}, [])
            expected = raw[:, :, 3, :].transpose(1, 0, 2)
            np.testing.assert_array_equal(im.data[0, 0], expected.transpose(0, 2, 1) if flip else expected)
        out = job(
            "straighten",
            straight(width=3),
            src,
            {"planes": "Whole stack", "channels": "All"},
            {"calibration": cal},
            export="tiff",
        )
        im, _ = decode({"name": "result.ome.tif", "bytes": out["file"]["bytes"]}, [])
        np.testing.assert_array_equal(im.data[0], raw[:, :, 2:5, :])
        self.assertEqual(im.calibration.pixel_depth, 3)

    def test_guards(self):
        for params in [
            dict(first=1, last=1),
            dict(first=45),
            dict(traces="[{"),
            dict(spacing=0.000001),
            dict(traces=[{"anchors": [[0, 1], [0, 0.7]]}]),
            dict(traces=[{"anchors": [[0, 0.1], [2, 1.1]]}]),
            dict(traces=[{"anchors": [[0, 0.1], [2, 1]], "mode": "Unknown"}]),
        ]:
            with self.subTest(params=params), self.assertRaises(ValueError):
                job("kinetics", straight(), "timelapse", params)
        with self.assertRaises(ValueError):
            job("kinetics", dict(type="polyline", points=[[1, 1], [1, 1]]), "timelapse")
        with self.assertRaises(ValueError):
            job("profile", dict(type="oval", x=0, y=0, w=5, h=5))


if __name__ == "__main__":
    unittest.main()
