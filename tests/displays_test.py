"""Reference geometry for circular and compositional charts."""

import sys
import unittest
from pathlib import Path
import numpy as np
from numpy.testing import assert_allclose as close

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run
from catalog import GALLERY, METHODS
from displays import allocate


class Compositions(unittest.TestCase):
    def test_graph_categories(self):
        actual = [k for v in GALLERY.values() for k in v.split()]
        self.assertEqual(len(set(actual)), len(actual))
        self.assertEqual(set(actual), {key for key, v in METHODS.items() if v["section"] == "Make a graph"})

    def test_rose_wrap_and_weights(self):
        rows = [[0, 1], [360, 2], [-90, 3], [450, 4], [-360, 5], [269.999, 6]]
        a = run("rose", rows, sectorCount=4, sectorOrigin=0)
        close(
            a["tables"][0]["rows"],
            [[0, 90, 8, 8 / 21], [90, 180, 4, 4 / 21], [180, 270, 6, 6 / 21], [270, 360, 3, 3 / 21]],
        )
        self.assertEqual(a["plots"][0]["series"][0]["shape"], "roseArea")
        b = run(
            "rose",
            [[u * np.pi / 180, w] for u, w in rows],
            sectorCount=4,
            sectorOrigin=0,
            angleUnit="rad",
            roseScale="radius",
        )
        close(a["tables"][0]["rows"], b["tables"][0]["rows"])
        self.assertEqual(b["plots"][0]["series"][0]["shape"], "roseLength")
        self.assertRaises(ValueError, run, "rose", [[10, -3], [0, 2]])

    def test_angular_coordinates(self):
        a = run("polar", [[90, 1], [20, 5], [220, 6]], polarLine="angle")
        close(a["plots"][0]["series"][0]["points"], [[20, 5], [90, 1], [220, 6]])
        a = run("radar", [["A", 3, 4], ["B", 6, 2], ["C", 3, 3]], radialScale="feature")
        close(a["plots"][0]["series"][0]["points"], [[0, 0.75], [1, 1], [2, 1]])
        close(a["plots"][0]["series"][1]["points"], [[0, 1], [1, 1 / 3], [2, 1]])

    def test_mixtures(self):
        a = run("ternary", [[1, 2, 7, "B"], [1, 2, 2, "A"], [12, 12, 12, "B"]])
        groups = a["plots"][0]["series"]
        self.assertEqual([x["name"] for x in groups], ["B", "A"])
        close(groups[0]["points"], [[0.1, 0.2, 0.7], [1 / 3, 1 / 3, 1 / 3]])
        close(groups[1]["points"], [[0.2, 0.4, 0.4]])
        self.assertRaises(ValueError, run, "ternary", [[0, 0, 0]])
        self.assertRaises(ValueError, run, "ternary", [[-1, 2, 2]])

    def test_apportionment(self):
        close(allocate(np.ones(3), 100), [34, 33, 33])
        rng = np.random.default_rng(42)
        for i in range(3, 41):
            values = rng.gamma(0.8, 2, size=23)
            counts = allocate(values, i * i)
            self.assertEqual(counts.sum(), i * i)
            self.assertTrue(np.all(np.abs(counts - values / values.sum() * (i * i)) < 1))
        a = run("waffle", [["A", 0], ["B", 2], ["C", 1]], squareGrid=3)
        self.assertEqual([r[3] for r in a["tables"][0]["rows"]], [0, 6, 3])

    def test_shares(self):
        a = run("treemap", [["B", "I", 6], ["B", "II", 2], ["A", "III", 8]])
        close([r[3:] for r in a["tables"][0]["rows"]], [[0.75, 0.375], [0.25, 0.125], [1, 0.5]])
        self.assertRaises(ValueError, run, "treemap", [["B", "I", 1], ["B", "I", 9]])
        a = run("stage_funnel", [["First", 10], ["Second", 5], ["Last", 1]])
        close(a["tables"][0]["rows"][-1][1:], [1, 0.1, 4, 0.2])
        self.assertRaises(ValueError, run, "stage_funnel", [["A", 3], ["B", 5]])
        a = run("rings", [["A", 2, 5], ["B", 6, 5]])
        close([v[1:] for v in a["tables"][0]["rows"]], [[0.25, 0.5], [0.75, 0.5]])


if __name__ == "__main__":
    unittest.main()
