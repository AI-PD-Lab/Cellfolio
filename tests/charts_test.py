"""Independent values for native plot summaries, geometry and grouping."""

import unittest
from numpy.testing import assert_allclose as close
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run


def plot(method, rows, **kw):
    return run(method, rows, **kw)["plots"][0]


class ChartTests(unittest.TestCase):
    def test_histogram_end_points_and_shared_bins(self):
        rows = [[0, 1], [1, 1], [2, 1.9], [2.5, 2], [4, 2.1], [5, 4]]
        a = run("hist", rows, histogramMin="0", histogramMax=[4], bins=2, binMode="density")
        self.assertIn("1 values outside", str(a["notes"]))
        close(a["tables"][0]["rows"], [[0, 2, 0.2, 0.25], [2, 4, 0.3, 0.25]])
        close(
            plot("hist", [[0], [1], [2], [3], [4]], bins=2, binMode="percent")["series"][0]["points"],
            [[1, 40, 0, 2], [3, 60, 2, 4]],
        )
        self.assertRaises(ValueError, plot, "hist", rows, histogramMin="1 2")
        self.assertRaises(ValueError, plot, "hist", rows, bins=501)
        self.assertRaises(ValueError, plot, "hist", [[1], [1]])

    def test_asymmetric_xy(self):
        rows = [[1, 4, 0.2, 0.8, 2, 0], [4, 7, 0, 1, 1, 2]]
        graph = plot("error_xy", rows, rangeMode="delta")
        close(graph["series"][-1]["points"], [[1, 4, 0.8, 1.8, 2, 4], [4, 7, 4, 5, 6, 9]])
        self.assertRaises(ValueError, plot, "error_xy", rows)
        self.assertRaises(ValueError, plot, "error_xy", [[1, 2, -1, 1, 1, 1]], rangeMode="delta")

    def test_balanced_replicate_means(self):
        a = run("nested_scatter", [["Z", "A", 1], ["Z", "B", 7], ["Z", "A", 2], ["Z", "A", 3]], error="sd")
        self.assertEqual(a["tables"][0]["rows"], [["Z", "A", 3, 2], ["Z", "B", 1, 7]])
        close(a["tables"][1]["rows"][0][1:], [2, 4.5, 4.5 - 12.5**0.5, 4.5 + 12.5**0.5])
        self.assertRaises(ValueError, plot, "nested_scatter", [["A", "a", 2], ["A", "a", 3]])

    def test_long_form_order(self):
        a = plot(
            "replicates_long",
            [[3, "Z", 1], [0, "A", 4], [3, "Z", 3], [1, "Z", 7], [1, "Z", 8]],
            error="none",
            showData=False,
        )
        self.assertEqual([s["name"] for s in a["series"]], ["Z", "A"])
        close(a["series"][0]["points"], [[1, 7.5, 7.5, 7.5], [3, 2, 2, 2]])
        self.assertRaises(ValueError, plot, "long_groups", [[str(i), 1] for i in range(33)])

    def test_distribution_and_percentiles(self):
        rows = [[i] for i in [3, 0, 1, 2, 12]]
        a = plot("raincloud", rows, graphOrientation="horizontal", cloud="right")
        self.assertEqual([s["shape"] for s in a["series"]], ["cloudRight", "box", "rainLeft"])
        close(a["series"][1]["points"], [[0, 2, 1, 3, 0, 3]])
        self.assertEqual(max(v[2] for v in a["series"][0]["points"]), 1)
        self.assertTrue(a["horizontal"])
        self.assertRaises(ValueError, plot, "raincloud", [[2], [2]])
        rows = [[0, 0, 10, 20, 30, 40], [1, 0, 10, 20, None, None]]
        a = plot("quantile_band", rows)
        close(a["series"][0]["points"], [[0, 20, 4, 36, 10, 30], [1, 10, 2, 18, 5, 15]])
        self.assertRaises(ValueError, plot, "quantile_band", rows[::-1])

    def test_trajectories(self):
        a = plot("stack_area", [[0, 11, 9], [1, 1, 4]], stackPercent=True)
        close(a["series"][1]["points"], [[0, 100, 55, 45], [1, 100, 20, 80]])
        self.assertRaises(ValueError, plot, "stack_area", [[0, 0, 0], [1, 1, 4]], stackPercent=True)
        a = plot("rank", [["B", 3, 2, 2], ["C", 2, 3, 4]])
        close(a["series"][1]["points"], [[0, 2.5], [1, 2]])
        self.assertTrue(a["invertY"])
        a = plot("vector_field", [[1, 2, 3, 4]], vectorScale=2)
        close(a["series"][0]["points"], [[1, 2, 7, 10]])
        self.assertEqual(a["series"][0]["components"], [[3, 4]])
        self.assertEqual(a["series"][0]["vectorScale"], 2)
        result = run("vector_field", [[0, 0, 0, -2], [4, 8, 0, 0]], vectorScale=0)
        self.assertEqual(result["tables"][0]["rows"][0][-2:], [2, -90])
        self.assertEqual(result["tables"][0]["rows"][1][-2:], [0, None])
        self.assertEqual(result["plots"][0]["series"][0]["points"][0], [0, 0, 0, 0])
        self.assertEqual(result["plots"][0]["series"][0]["components"][0], [0, -2])
        self.assertTrue(a["equal"])
        a = run("waterfall", [["A", 3], ["B", -5]], cumulativeStart=1)
        self.assertEqual(a["tables"][0]["rows"], [["A", 1, 3, 4], ["B", 4, -5, -1]])

    def test_independent_sampling_and_overlay(self):
        z = run("dual_axis", [[1, 2, 2, 9], [2, None, 3, 7], [3, 4, 4, 9]], pairX=True)
        a, b, c = z["plots"][0]["series"]
        self.assertEqual(a["points"], [[1, 2]])
        self.assertEqual(b["paint"], 0)
        self.assertEqual(c["points"], [[2, 9], [3, 7], [4, 9]])
        self.assertTrue(z["plots"][0]["dual"])
        bars = run("combo", [["A", 3, 1], ["B", None, 2], ["C", 4, 3]], useTwoAxes=False)["plots"][0]
        self.assertEqual(bars["categories"], ["A", "B", "C"])
        self.assertEqual(bars["series"][0]["points"], [[0, 3], [2, 4]])
        self.assertFalse(bars["dual"])
        self.assertRaises(ValueError, run, "dual_axis", [[1, 2, 3, 4]])
        self.assertRaises(ValueError, run, "combo", [["", 4, 3]])


if __name__ == "__main__":
    unittest.main()
