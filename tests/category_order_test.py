"""Category order must agree between tables, plotted points and pair labels."""

import copy
from pathlib import Path
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, sample, METHODS, CONTROLS
from core import Analysis, category_label
from category_order import slots


def run(method, order=None, source=None, **options):
    if order is not None:
        options["levelOrder"] = order
    return analyze(dict(method=method, table=source or sample(method), options=options))


def rows(r, name):
    return next(t["rows"] for t in r["tables"] if t["name"] == name)


class CategoryOrder(unittest.TestCase):
    def test_all_orderable_methods(self):
        seen = 0
        for key, m in METHODS.items():
            if "categorySlots" not in m:
                continue
            with self.subTest(key=key):
                seen += 1
                self.assertIn("roles", m)
                self.assertIn("levelOrder", m["controls"])
                table = sample(key)
                check = copy.deepcopy(table)
                opts = {k: CONTROLS[k]["default"] for k in m["controls"]}
                a = Analysis(dict(method=key, table=table, options=opts))
                opts["levelOrder"] = {
                    str(j): list(
                        dict.fromkeys(category_label(r[j]) for r in table["rows"] if r[j] is not None)
                    )[::-1]
                    for j in slots(a)
                }
                output = run(key, source=table, **opts)
                self.assertEqual(table, check)
                for j, v in opts["levelOrder"].items():
                    self.assertTrue(
                        any(
                            note.startswith(table["headers"][int(j)] + " order · " + v[0])
                            for note in output["notes"]
                        )
                    )
        self.assertGreaterEqual(seen, 28)

    def test_sign_and_interval_follow_reference(self):
        for key, table in (("t_long", "Welch’s t test"), ("nested", "Nested t test")):
            before = rows(run(key), table)[0]
            r = run(key, {"0": ["B"]})
            after = rows(r, table)[0]
            close(after[:7], [-before[0], before[1], -before[3], -before[2], -before[4], before[5], before[6]])
            if key == "t_long":
                self.assertEqual(r["plots"][0]["categories"], ["B", "A"])
                self.assertEqual(rows(r, "Group summaries")[0][0], "B")
        m = run("mixed", {"1": ["B"]})
        self.assertEqual(rows(m, "Fixed effects")[0][0], "B")

    def test_factors_do_not_reorder_observations(self):
        ordered = {"0": ["B"], "1": ["Late"]}
        for model in ["main", "all"]:
            seed = run("factorial", modelTerms=model)
            r = run("factorial", ordered, modelTerms=model)
            self.assertEqual(rows(r, "Cell summaries")[0][:2], ["B", "Late"])
            self.assertEqual(rows(r, "Estimated means")[0][:2], ["B", "Late"])
            self.assertEqual(rows(r, "Pairwise contrasts")[0][:4], ["Condition", "Time = Late", "A", "B"])
            self.assertEqual(rows(r, "Model residuals"), rows(seed, "Model residuals"))
            self.assertEqual(rows(r, "Factorial ANOVA"), rows(seed, "Factorial ANOVA"))
        r = run("crossed_split", {"3": ["Week 6"], "1": ["South"], "2": ["B"]})
        self.assertEqual(rows(r, "Estimated means")[0][:3], ["South", "B", "Week 6"])
        self.assertEqual(r["plots"][0]["categories"][0], "Week 6")
        self.assertEqual(r["plots"][0]["series"][0]["name"], "South · B")
        self.assertEqual(r["plots"][1]["categories"][0], "South")

    def test_worksheet_positions_and_subsets(self):
        source = dict(
            headers=["Value", "Site", "Visit"],
            rows=[
                [13, "East", "B"],
                [15, "East", "B"],
                [7, "East", "A"],
                [11, "East", "A"],
                [21, "West", "A"],
                [18, "West", "A"],
                [9, "West", "B"],
                [9.5, "West", "B"],
            ],
        )
        r = run("t_long", {"0": ["B", "A"]}, source, columns=["Visit", "Value"], facet={"by": ["Site"]})
        self.assertEqual([v[-1] for v in rows(r, "Group summaries")[:2]], [14, 9])
        self.assertEqual([v[-1] for v in rows(r, "Group summaries")[2:]], [9.25, 19.5])
        self.assertEqual(rows(run("survival", {"2": ["B"]}), "Survival summary")[0][0], "B")
        self.assertEqual(rows(run("replicates_long", {"1": ["Comparison"]}), "Summaries")[0][1], "Comparison")
        s = dict(
            headers=["T", "Y"], rows=[[1.0, 2], [0.00001, 10], [1e-7, 1], [1.0, 3], [0.00001, 14], [1e-7, 0]]
        )
        p = run("long_groups", {"0": ["1e-7", "1", "0.00001"]}, s)
        self.assertEqual(p["plots"][0]["categories"], ["1e-7", "1", "0.00001"])

    def test_missing_data_and_validation(self):
        for spec in (
            [],
            {"1": ["A"]},
            {"0": [1]},
            {"0": ["A", "A"]},
            {"0": []},
            {"0": [" x"]},
            {"X": ["A"]},
            {"0": ["missing"]},
        ):
            with self.assertRaises(ValueError):
                run("t_long", spec)
        with self.assertRaisesRegex(ValueError, "category order"):
            run("factor_map", {"0": ["Set 2"]}, mapOrder="natural")
        with self.assertRaisesRegex(ValueError, "categorical input"):
            run("fit_groups", {"2": ["A"]}, fitSD=True)
        graph = run("long_groups", {"0": ["Missing", "Late"]})
        self.assertTrue(any("no observations" in note for note in graph["notes"]))
        self.assertEqual(graph["plots"][0]["categories"][0], "Late")


if __name__ == "__main__":
    unittest.main()
