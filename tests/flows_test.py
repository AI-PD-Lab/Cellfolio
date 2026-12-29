"""Flow balance, membership and categorical-area checks."""

import sys
import unittest
from pathlib import Path
import numpy as np
from numpy.testing import assert_allclose as close

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run


def table(a, key):
    return next(t["rows"] for t in a["tables"] if t["name"] == key)


class Relationships(unittest.TestCase):
    def test_sankey_conservation(self):
        rows = [["A", "B", 4], ["A", "C", 5], ["B", "C", 7], ["A", "B", 3]]
        a = run("sankey", rows)
        self.assertEqual(table(a, "Flows"), [["A", "B", 7], ["A", "C", 5], ["B", "C", 7]])
        self.assertEqual(
            table(a, "Flow balance"), [[1, "A", 0, 12, -12], [2, "B", 7, 7, 0], [3, "C", 12, 0, 12]]
        )
        n, e = a["plots"][0]["series"]
        self.assertEqual(len(n["points"]), 4)
        self.assertEqual(n["points"][3][2:], [5, 1])
        for i in [1, 3]:
            self.assertEqual(
                sum(r[2] for r in e["points"] if r[0] == i), sum(r[2] for r in e["points"] if r[1] == i)
            )
        self.assertRaises(ValueError, run, "sankey", [["A", "B"], ["B", "A"]])
        self.assertRaises(ValueError, run, "sankey", [["A", "A"]])
        self.assertRaises(ValueError, run, "sankey", [["A", "B", -1]])

    def test_stage_identity(self):
        a = run("alluvial", [["A", "A", "A", 3], ["B", "A", "B", 5], ["A", "B", "B", 1]])
        rows = table(a, "Flow balance")
        self.assertEqual(len(rows), 6)
        center = next(r for r in rows if r[0] == "b" and r[1] == "A")
        self.assertEqual(center, ["b", "A", 8, 8, 0])
        b = run("alluvial", [["A", "A"], ["B", "B"]], weightLast=False)
        self.assertEqual(len(table(b, "Transitions")), 2)

    def test_degree_and_edges(self):
        obs = [["A", "B", 3], ["B", "A", 1], ["B", "C", 2]]
        a = run("network_map", obs, directedGraph=False, nodeWeight="strength")
        self.assertEqual(table(a, "Connections"), [["A", "B", 4], ["B", "C", 2]])
        self.assertEqual([r[1:4] for r in table(a, "Node measures")], [[1, 4, 0], [2, 6, 1], [1, 2, 0]])
        a = run("network_map", obs, directedGraph=True, networkLayout="circle")
        close([r[2] for r in a["plots"][1]["series"][0]["points"]], [0, 3, 0, 1, 0, 2, 0, 0, 0])
        self.assertTrue(a["plots"][0]["equal"])
        x = run("network_map", seed=90)
        y = run("network_map", seed=90)
        close(x["plots"][0]["series"][0]["points"], y["plots"][0]["series"][0]["points"])

    def test_list_deduplication(self):
        x = run("venn", [["a", "b", "b"], ["b", "c", "c"], ["a", "d", None]], memberType="lists")
        self.assertEqual(table(x, "Sets"), [["a", 2], ["b", 3], ["c", 2]])
        self.assertEqual(
            {k: v for k, v in x["plots"][0]["series"][0]["points"]}, {1: 1, 2: 1, 3: 0, 4: 0, 5: 0, 6: 1, 7: 1}
        )
        self.assertEqual(table(x, "Pairwise overlap")[0], ["a", "b", 1, 4, 0.25])

    def test_upset_exclusive(self):
        rows = [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 0], [0, 0, 0]]
        a = run("upset", rows, showOutside=True, setCount=2)
        self.assertEqual(sum(r[-1] for r in table(a, "Exclusive intersections")), 5)
        self.assertEqual(table(a, "Sets"), [["a", 2], ["b", 4], ["c", 1]])
        self.assertEqual(a["plots"][0]["series"][0]["points"], [[2, 2], [0, 1]])
        self.assertRaises(ValueError, run, "upset", [[1, 2, 3]])
        self.assertRaises(ValueError, run, "upset", [[1, 0, None]])

    def test_residuals(self):
        a = run("mosaic", [["A", 30, 20], ["B", 10, 40]])
        close([r[1:] for r in table(a, "Expected frequencies")], [[20, 30], [20, 30]])
        close(
            [r[1:] for r in table(a, "Pearson residuals")], np.array([[10, -10], [-10, 10]]) / np.sqrt([20, 30])
        )
        self.assertRaises(ValueError, run, "mosaic", [["A", 0, 1], ["B", 0, 1]])


if __name__ == "__main__":
    unittest.main()
