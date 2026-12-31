from pathlib import Path
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, sample


def run(method="grouped_values", rows=None, **options):
    source = sample(method) if rows is None else dict(headers=list("ABCD"[: len(rows[0])]), rows=rows)
    return analyze(dict(method=method, table=source, options=options))


def series(r, shape):
    return [s for s in r["plots"][0]["series"] if s["shape"] == shape]


class Categories(unittest.TestCase):
    def test_numeric_layer_positions_and_width(self):
        r = run(
            rows=[["Late", v + u, g] for u, g in enumerate(["B", "A"]) for v in [2, 3, 7, 10]]
            + [["Early", v + u, g] for u, g in enumerate(["B", "A"]) for v in [0, 2, 4, 8]],
            levelOrder={"0": ["Early"], "2": ["A"]},
            connectEstimates=True,
            categoryDots="aligned",
        )
        p = r["plots"][0]
        self.assertEqual(p["categories"], ["Early", "Late"])
        self.assertAlmostEqual(p["slotWidth"], 0.41)
        self.assertTrue(p["legend"])
        a, b = series(r, "barerror")
        self.assertEqual([a["name"], b["name"]], ["A", "B"])
        v = [1, 3, 5, 9]
        lo, hi = stats.t.interval(0.95, 3, loc=4.5, scale=stats.sem(v))
        close(a["points"][0], [-0.205, 4.5, lo, hi])
        close([row[0] for row in series(r, "points")[1]["points"]], [0.205] * 4 + [1.205] * 4)
        close(series(r, "line")[0]["points"], [[-0.205, 4.5], [0.795, 6.5]])
        detail = r["tables"][0]["rows"][0]
        self.assertEqual(detail[:3], ["Early", "A", 4])
        close(detail[3:6], [4.5, lo, hi])
        close(detail[6:], [4, 2.5, 6, 1, 9])

    def test_identical_ids_in_two_cohorts_and_gap_handling(self):
        rows = [
            ["Last", 10, "s1", "A"],
            ["First", 1, "s1", "A"],
            ["Mid", 6, "s2", "A"],
            ["First", 2, "s2", "A"],
            ["First", 20, "s1", "B"],
            ["Mid", 30, "s1", "B"],
            ["Last", 40, "s1", "B"],
        ]

        def graph(**o):
            return run("paired_values", rows, levelOrder={"0": ["First", "Mid", "Last"]}, **o)

        r = graph()
        paths = series(r, "link")
        self.assertEqual([[p[1] for p in s["points"]] for s in paths], [[2, 6], [20, 30, 40]])
        dots = {tuple(p) for s in series(r, "points") for p in s["points"]}
        self.assertTrue(all(tuple(p) in dots for s in paths for p in s["points"]))
        self.assertEqual(len(series(graph(subjectRule="bridge"), "link")), 3)
        with self.assertRaisesRegex(ValueError, "missing"):
            graph(subjectRule="reject")
        with self.assertRaisesRegex(ValueError, "no subjects"):
            graph(subjectRule="complete")
        rows.extend([["Mid", 12, "s1", "A"], ["Last", 12, "s1", "A"], ["Last", 80, "s1", "A"]])
        with self.assertRaisesRegex(ValueError, "multiple values"):
            graph()
        r = graph(subjectRule="complete", subjectDuplicates="median")
        self.assertEqual(len(series(r, "link")), 2)
        self.assertIn(["A", "s1", "Last", 3, 12], r["tables"][0]["rows"])
        self.assertEqual(r["tables"][1]["rows"][2][2:4], [1, 12])
        r = graph(subjectRule="complete", subjectDuplicates="mean", subjectPaths=False)
        self.assertFalse(series(r, "link"))
        self.assertEqual(r["tables"][1]["rows"][2][2:4], [1, 34])

    def test_density_and_quartiles(self):
        for kind, n in [("grouped_values", 8), ("paired_values", 8), ("color_strip", 4)]:
            r = run(kind, categoryLayer="violin", graphOrientation="horizontal")
            self.assertEqual(len(series(r, "violin")), n)
            for s in series(r, "violin"):
                self.assertAlmostEqual(max(row[2] for row in s["points"]), 1)
            self.assertTrue(r["plots"][0]["horizontal"])
            self.assertEqual(sum(len(s["points"]) for s in series(r, "box")), n)
        r = run(rows=[["A", v] for v in [1, 2, 3, 4, 100]], categoryLayer="box", categoryDots="hide")
        self.assertEqual(series(r, "points")[0]["points"], [[0, 100]])
        r = run(rows=[["A", 2], ["B", 3], ["B", 3]], categoryLayer="violin")
        self.assertTrue(any("density" in note for note in r["notes"]))
        self.assertIsNone(r["tables"][0]["rows"][0][4])
        self.assertFalse(series(r, "violin"))

    def test_omit_unknown_cells_and_preserve_colors(self):
        r = run(
            "color_strip", [["X", 5, 0], ["Y", 4, 0.3], ["X", 7, 0.8], ["Y", 9, None]], categoryLayer="plain"
        )
        self.assertTrue(r["plots"][0]["jitterColor"])
        close(series(r, "heatPoints")[0]["points"], [[0, 5, 0], [0, 7, 0.8], [1, 4, 0.3]])
        self.assertTrue(any("incomplete" in note for note in r["notes"]))
        r = run(
            rows=[["X", 1, "A"], ["X", 5, "B"], ["Y", 2, "B"], ["Z", 3, "A"], ["Z", 2, "B"]],
            connectEstimates=True,
            error="none",
        )
        self.assertEqual([s["name"] for s in series(r, "line")], ["B"])
        self.assertTrue(any("left blank" in note for note in r["notes"]))
        with self.assertRaisesRegex(ValueError, "visible"):
            run(categoryLayer="plain", categoryEstimate="off", categoryDots="hide")


if __name__ == "__main__":
    unittest.main()
