"""Calibrated manual annotations, pixel values and Fiji marker files."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import lab, tiff, runtime

runtime()
import image_marks as marks
import numpy as np
import json, base64, io, tifffile
from PIL import Image


def run(items, *ops, kind="marks_json", **extra):
    src = np.arange(4 * 3 * 2 * 36 * 48, dtype="u2").reshape(4, 3, 2, 36, 48)
    cal = dict(pixel_width=2, pixel_height=3, pixel_depth=4, unit="µm", frame_interval=0.5, time_unit="s")
    return lab(
        dict(op="measure.mark", params=dict(marks=items, **extra), calibration=cal),
        *ops,
        src=[tiff(src, "TZCYX")],
        includeMarks=True,
        export=kind,
    )


def file(result):
    return base64.b64decode(result["file"]["bytes"])


def table(result, title):
    return next(t for t in result["tables"] if t["name"] == title)["rows"]


def pt(x, y, name="A", **kw):
    return dict(type="point", points=[[x, y]], name=name, **kw)


def neighbor(**params):
    return dict(op="measure.neighbors", params=params)


class Marks(unittest.TestCase):
    def test_counter(self):
        values = [pt(11.5, 10.5), pt(16.5, 8.5, "B", z=2, c=1, t=2), pt(10.5, 12.5)]
        out = run(values, regions=True)
        self.assertEqual(out["markCount"], 3)
        self.assertEqual(out["regionCount"], 3)
        self.assertEqual(table(out, "Count by group")[0][:2], ["A", 2])
        self.assertEqual(table(out, "Count by plane"), [[1, 1, 1, 2, 0], [3, 3, 2, 0, 1]])
        self.assertEqual(
            table(out, "Spot values")[1][-2:],
            [(2 * 3 + 2) * 2 * 36 * 48 + 8 * 48 + 16, (2 * 3 + 2) * 2 * 36 * 48 + 36 * 48 + 8 * 48 + 16],
        )
        again = run(file(out).decode())
        self.assertEqual(out["marks"], again["marks"])

    def test_XML(self):
        text = """<CellCounter_Marker_File><Image_Properties><Image_Filename>image.tif</Image_Filename></Image_Properties>
    <Marker_Data><Current_Type>0</Current_Type><Marker_Type><Type>1</Type><Name>Red</Name>
    <Marker><MarkerX>5</MarkerX><MarkerY>9</MarkerY><MarkerZ>1</MarkerZ></Marker>
    <Marker><MarkerX>8</MarkerX><MarkerY>10</MarkerY><MarkerZ>3</MarkerZ></Marker></Marker_Type></Marker_Data></CellCounter_Marker_File>"""
        result = run(text, kind="counter_xml")
        pts = result["marks"]
        self.assertEqual(pts[0]["points"], [[5.5, 9.5]])
        self.assertEqual(pts[1]["points"], [[8.5, 10.5]])
        self.assertEqual(pts[1]["z"], 1)
        self.assertEqual(run(file(result).decode())["marks"], pts)
        more = run([pt(23, 14, "A & B", c=1, z=2, t=2)], kind="counter_xml")
        self.assertIn(b"<MarkerZ>18</MarkerZ>", file(more))
        one = run(file(more).decode())["marks"][0]
        self.assertEqual([one[k] for k in ["c", "z", "t", "name"]], [1, 2, 2, "A & B"])

    def test_lengths(self):
        shape = lambda kind, pts: dict(type=kind, points=pts)
        values = [
            shape("line", [[1, 2], [5, 4]]),
            shape("angle", [[3, 2], [2, 2], [2, 8]]),
            shape("path", [[2, 2], [6, 2], [6, 6]]),
            shape("area", [[2, 2], [6, 2], [6, 6], [2, 6]]),
            shape("circle", [[12, 14], [14, 14]]),
        ]
        out = run(values, regions=True)
        line, angle, path, area, circle = table(out, "Rulers")
        self.assertAlmostEqual(line[-3], 10)
        self.assertAlmostEqual(angle[-1], 90)
        self.assertAlmostEqual(path[-3], 20)
        self.assertAlmostEqual(area[-3], 40)
        self.assertAlmostEqual(area[-2], 96)
        self.assertAlmostEqual(circle[-2], 24 * np.pi)
        self.assertAlmostEqual(circle[-3], 31.7308791785812)
        self.assertEqual(out["regions"][-1]["type"], "oval")

    def test_neighbors(self):
        values = [pt(2, 3), pt(6, 5, "B"), pt(8, 3, "B"), pt(2, 3, "B", z=1), pt(2, 3, "B", t=1)]
        a = run(values, neighbor(source_group="A", target_group="B", radius=10))
        self.assertEqual(table(a, "Neighbor distances")[0][-4:], [2, "B", 10.0, 1])
        self.assertEqual(a["plots"][0]["x"], "Distance (µm)")
        b = run(values, neighbor(source_group="A", dimension="XYZ · across slices", rank=2, radius=4))
        self.assertEqual(table(b, "Neighbor distances")[0][-4:], [2, "B", 10.0, 1])
        c = run(values, neighbor(source_group="A", dimension="XYZ · across slices", radius=4))
        self.assertEqual(table(c, "Neighbor distances")[0][-4:], [4, "B", 4.0, 1])
        self.assertEqual(table(c, "Neighbor summary")[0][:3], [1, 0, 4])
        d = run(values, neighbor())
        self.assertEqual(table(d, "Neighbor summary")[0][:2], [3, 2])
        e = run([pt(3, 3), pt(3, 3)], neighbor(radius=0))
        self.assertEqual(table(e, "Neighbor distances")[1][-2:], [0, 1])

    def test_overlays(self):
        raw = lambda v: np.array(
            Image.open(io.BytesIO(base64.b64decode(v["preview"].split(",")[1]))).convert("RGB")
        )
        a = [pt(14, 12), pt(10, 4, "B")]
        b = [{**x, "t": 3} for x in a]
        unmarked = run(a, overlay=False, kind="tiff")
        marked = run(a, kind="tiff", labels="Group and number")
        np.testing.assert_array_equal(
            tifffile.imread(io.BytesIO(file(marked))), tifffile.imread(io.BytesIO(file(unmarked)))
        )
        self.assertFalse(np.array_equal(raw(marked), raw(unmarked)))
        np.testing.assert_array_equal(raw(run(b)), raw(unmarked))
        self.assertFalse(np.array_equal(raw(run(b, all_planes=True)), raw(unmarked)))

    def test_inputs(self):
        for content in [
            [],
            "{}",
            "<!DOCTYPE x><x/>",
            [pt(200, 20)],
            [pt(2, 5, z=6)],
            [dict(type="line", points=[[2, 2], [2, 2]])],
            [dict(type="path", points=[[2, 1]])],
            [dict(type="bad")],
        ]:
            with self.assertRaises(ValueError):
                run(content)
        with self.assertRaisesRegex(ValueError, "No neighbors"):
            run([pt(14, 14)], neighbor())


if __name__ == "__main__":
    unittest.main()
