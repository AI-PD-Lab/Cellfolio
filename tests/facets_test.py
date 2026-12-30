"""Independent statistical and structure checks for worksheet panels."""

from pathlib import Path
import sys
import unittest
from scipy import stats
from numpy.testing import assert_allclose

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, analysis_catalog, sample
import facets


def run(method, table, group=None, **options):
    return analyze(dict(method=method, table=table, options={**options, "facet": group or {"by": ["Batch"]}}))


class Panels(unittest.TestCase):
    def test_all_supported_methods(self):
        for method in sorted(facets.METHODS):
            with self.subTest(method=method):
                t = sample(method)
                table = dict(
                    headers=t["headers"] + ["PanelTest"],
                    rows=[r + [k] for k in ("Group A", "Group B") for r in t["rows"]],
                )
                result = run(method, table, {"by": ["PanelTest"]})
                self.assertEqual(result["panels"]["count"], 2)
                for plot in result["plots"]:
                    a, b = plot["facets"]["cells"]
                    self.assertEqual(a["count"] + b["count"], len(plot["series"]))
                    self.assertEqual(plot["series"][: a["count"]], plot["series"][a["count"] :])
                for t in result["tables"]:
                    self.assertTrue(all(len(r) == len(t["headers"]) for r in t["rows"]))
                if method in facets.WIDE:
                    self.assertTrue(run(method, sample(method), {"series": True})["plots"])

    def test_grouping_and_sort(self):
        t = facets.sample()
        t["rows"] = t["rows"][:-8]
        result = run("xy", t, {"by": ["Condition", 1], "order": "descending"}, columns=["Time (d)", "Line A"])
        q = result["plots"][0]
        self.assertEqual(len(q["series"]), 5)
        self.assertEqual(q["facets"]["cells"][0]["labels"], ["Shade", "South"])
        self.assertEqual(q["facets"]["cells"][-1]["position"], [1, 2])
        self.assertEqual(q["series"][0]["points"], [r[2:4] for r in t["rows"] if r[0:2] == ["Shade", "South"]])
        self.assertEqual(result["panels"]["omitted"], 0)
        self.assertEqual(result["rows"], 40)

    def test_wide_fits(self):
        t = dict(headers=["Time", "X", "Y"], rows=[[i, i * 3 + i % 2, 5 - i] for i in range(8)])
        r = run("linear", t, {"series": True, "order": "descending"})
        self.assertEqual(r["panels"]["count"], 2)
        self.assertEqual(r["plots"][0]["facets"]["cells"][0]["labels"], ["Y"])
        for j, k in enumerate(["Y", "X"]):
            line = stats.linregress(
                [row[0] for row in t["rows"]], [row[t["headers"].index(k)] for row in t["rows"]]
            )
            c = r["plots"][0]["facets"]["cells"][j]
            pts = r["plots"][0]["series"][(j + 1) * c["count"] - 1]["points"]
            assert_allclose([v[1] for v in pts], [line.intercept + line.slope * v[0] for v in pts], atol=1e-8)

    def test_adjusted_and_original(self):
        groups = {
            "A": [[0, 1], [9, 1], [3, 2], [6, 0]],
            "B": [[9, 11], [8, 12], [8, 11], [10, 12]],
            "C": [[0, 6], [1, 8], [2, 9], [3, 12]],
        }
        t = dict(headers=["Batch", "Control", "Test"], rows=[[k, *r] for k, v in groups.items() for r in v])
        result = run("welch", t, {"by": [0], "adjust": "holm"})
        raw = [stats.ttest_ind(*zip(*v), equal_var=False).pvalue for v in groups.values()]
        expected = [None] * 3
        last = 0
        for i, k in enumerate(sorted(range(3), key=raw.__getitem__)):
            expected[k] = last = min(1, max(last, (3 - i) * raw[k]))
        pairs = next(v for v in result["tables"] if v["name"] == "Panel comparisons")
        assert_allclose([r[5] for r in pairs["rows"]], raw)
        assert_allclose([r[7] for r in pairs["rows"]], expected)
        assert_allclose([q["plot"]["tests"][0]["p"] for q in result["plots"][0]["facets"]["cells"]], expected)
        self.assertTrue(all(q["plot"]["tests"][0]["adjusted"] for q in result["plots"][0]["facets"]["cells"]))
        other = run("welch", t)
        self.assertEqual(result["tables"][:-2], other["tables"][:-2])

    def test_no_second_adjustment(self):
        t = sample("anova")
        table = dict(headers=t["headers"] + ["Batch"], rows=[r + [k] for k in ("i", "ii") for r in t["rows"]])
        with self.assertRaisesRegex(ValueError, "already active"):
            run("anova", table, {"by": ["Batch"], "adjust": "holm"}, posthoc="pairwise", adjust="holm")

    def test_missing_and_labels(self):
        t = dict(headers=["Batch", "X", "Y"], rows=[["x", 0, 3], [None, 1, 6], ["y", 2, 4], ["", 3, 6]])
        self.assertEqual(run("xy", t)["panels"]["omitted"], 2)
        result = run("xy", t, {"by": [0], "missing": "panel"})
        self.assertEqual(result["plots"][0]["series"][1]["points"], [[1, 6], [3, 6]])
        with self.assertRaisesRegex(ValueError, "row 2"):
            run("xy", t, {"by": [0], "missing": "error"})
        t["rows"][0][0] = 42
        t["rows"][2][0] = "42"
        with self.assertRaisesRegex(ValueError, "identically"):
            run("xy", t)

    def test_order_consistency(self):
        table = dict(
            headers=["Batch", "Group", "Y"],
            rows=[
                [p, k, i + (3 if k == "B" else 0)]
                for p in (1, 2)
                for k in ("AB" if p == 1 else "BA")
                for i in range(4)
            ],
        )
        r = run("t_long", table)
        for q in r["plots"][0]["facets"]["cells"]:
            self.assertEqual(q["plot"]["categories"], ["A", "B"])
        r = run("long_groups", table)
        self.assertEqual({s["name"]: s["paint"] for s in r["plots"][0]["series"]}, {"A": 0, "B": 1})
        self.assertEqual(sorted(set(r["headers"][0] for r in r["tables"])), ["Panel · Batch"])

    def test_bad_options(self):
        t = facets.sample()
        for value in [
            True,
            {},
            {"by": [0, 0]},
            {"by": [7]},
            {"by": [1], "adjust": "holm"},
            {"by": [0], "order": None},
            {"series": 1},
            {"by": [0], "custom": "code"},
        ]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                analyze(dict(method="xy", table=t, options={"facet": value}))
        with self.assertRaisesRegex(ValueError, "measurement"):
            run("xy", t, {"by": [1]}, columns=[1, 2])
        with self.assertRaisesRegex(ValueError, "36"):
            run("xy", dict(headers=["Batch", "X", "Y"], rows=[[i, i, i] for i in range(37)]))
        with self.assertRaisesRegex(ValueError, "panel-enabled"):
            run("power", t)
        self.assertIn("panelExample", analysis_catalog())
        with self.assertRaisesRegex(ValueError, "Panel Wrong"):
            run("linear", dict(headers=["Batch", "X", "Y"], rows=[["Wrong", 1, 3]]))


if __name__ == "__main__":
    unittest.main()
