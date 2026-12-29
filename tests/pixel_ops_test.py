"""Small independent numerical examples for Cellfolio's region and image commands."""

import unittest
import sys
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from images_test import lab, tiff

a = dict(type="rect", x=2, y=2, w=4, h=4, group=1, name="Outer")
b = dict(type="rect", x=3, y=3, w=2, h=2, group=1, name="Inner")
c = dict(type="rect", x=4, y=1, w=4, h=4, group=2, name="Other")
rois = [a, b, c]
image = np.arange(100, dtype=np.uint16).reshape(10, 10)
stack = np.stack([image, image + 10, image + 20, image + 30]).reshape(2, 2, 10, 10)


def measure(op, regions=rois, data=stack, axes="ZCYX", **params):
    return lab(
        dict(op="regions." + op, rois=regions, params=params), src=[tiff(data, axes)], returnPreview=False
    )


class RegionMeasurements(unittest.TestCase):
    def test_combine(self):
        # Independent sets of pixel coordinates include both overlapping corners.
        A, B, C = [
            {(x, y) for x in range(r["x"], r["x"] + r["w"]) for y in range(r["y"], r["y"] + r["h"])}
            for r in rois
        ]
        for op, expected in [
            ("Union", A | B | C),
            ("Intersection", A & B & C),
            ("Subtract from first", A - B - C),
            ("Exclusive OR", A ^ B ^ C),
        ]:
            out = measure("combine", operation=op, add=True)
            self.assertEqual(out["regionCount"], 4)
            self.assertEqual(sum(out["region"]["rle"][1::2]), len(expected))
            r = out["region"]
            mask = np.repeat(np.arange(len(r["rle"])) % 2, r["rle"]).reshape(r["h"], r["w"])
            found = {(x + r["x"], y + r["y"]) for y, x in zip(*np.nonzero(mask))}
            self.assertEqual(found, expected)
        out = measure("combine", indices="1-2", operation="Subtract from first")
        self.assertEqual(sum(out["region"]["rle"][1::2]), 12)
        with self.assertRaises(ValueError):
            measure("combine", indices="2,2")

    def test_overlap(self):
        out = measure("overlap", group=1)["tables"][0]
        self.assertEqual(len(out["rows"]), 1)
        row = dict(zip(out["headers"], out["rows"][0]))
        self.assertEqual(row["Dice"], 0.4)
        self.assertEqual(row["Jaccard"], 0.25)
        self.assertEqual(row["Distance (px)"], 0)
        self.assertEqual(len(measure("overlap", pairs="With first")["tables"][0]["rows"]), 2)

    def test_intensities(self):
        table = measure("stats", planes="All Z")["tables"][0]
        self.assertEqual(len(table["rows"]), 12)
        for data in table["rows"]:
            row = dict(zip(table["headers"], data))
            r = rois[row["Index"] - 1]
            x, y = r["x"], r["y"]
            p = stack[row["Slice"] - 1, row["C"] - 1, y : y + r["h"], x : x + r["w"]]
            self.assertAlmostEqual(row["Sum"], p.sum())
            self.assertAlmostEqual(row["Mean"], p.mean())
            self.assertAlmostEqual(row["SD"], p.std(ddof=1))
            self.assertAlmostEqual(row["Q3"], np.percentile(p, 75))

    def test_trace(self):
        out = measure("trace", normalize="ΔF/F₀")
        self.assertEqual(len(out["plots"][0]["series"]), 3)
        table = out["tables"][0]
        self.assertEqual(table["rows"][0], [1, 0, 0, 0])
        self.assertAlmostEqual(table["rows"][1][1], 20 / 38.5)
        with self.assertRaises(ValueError):
            measure("trace", axis="Time")

    def test_edge(self):
        values = measure("bands", regions=[a], width=1, rings=2)["tables"][0]["rows"]
        self.assertEqual([r[5] for r in values], [4, 12, 16, 20])
        self.assertAlmostEqual(values[0][6], 38.5)
        self.assertAlmostEqual(values[3][6], 38.5)


if __name__ == "__main__":
    unittest.main()
