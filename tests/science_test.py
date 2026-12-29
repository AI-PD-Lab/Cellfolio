"""Offline numerical checks. Run with the isolated science Python and -I -B."""

from pathlib import Path
import base64
import io
import json
import sys
import unittest

import numpy as np
from numpy.testing import assert_allclose as close

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, sample, analysis_catalog, CONTROLS, METHODS
from core import import_table


def run(method, rows=None, **options):
    table = sample(method) if rows is None else dict(headers=list("abcdefghij"[: len(rows[0])]), rows=rows)
    return analyze(dict(method=method, table=table, options=options))


class Science(unittest.TestCase):
    def test_variable_roles(self):
        count = 0
        for key, m in METHODS.items():
            if "roles" not in m:
                continue
            count += 1
            variants = m.get("roleChoices", {})
            if variants:
                self.assertIn(m["roleControl"], m["controls"])
            for roles in [m["roles"], *variants.values()]:
                with self.subTest(method=key):
                    self.assertLessEqual(len(roles), m["max"])
                    self.assertLessEqual(sum(1 for r in roles if r.get("repeat")), 1)
                    for role in roles:
                        self.assertTrue(role["label"])
                        self.assertFalse(role.get("optional") and role.get("repeat"))
            default = str(CONTROLS.get(m.get("roleControl"), {}).get("default")).lower()
            roles = variants.get(default, m["roles"])
            n = len(sample(key)["headers"])
            self.assertGreaterEqual(n, sum(1 for r in roles if not r.get("optional")), key)
            if not any(r.get("repeat") for r in roles):
                self.assertLessEqual(n, len(roles), key)
        self.assertGreaterEqual(count, 90)

    def test_examples(self):
        meta = analysis_catalog()
        self.assertGreaterEqual(len(meta["methods"]), 71)
        json.dumps(meta, allow_nan=False)
        for key, m in METHODS.items():
            with self.subTest(method=key):
                defaults = {v: CONTROLS[v]["default"] for v in m["controls"]}
                out = run(key, **defaults)
                self.assertTrue(out["tables"] or out["plots"])
                self.assertTrue(all(len(r) == len(t["headers"]) for t in out["tables"] for r in t["rows"]))
                for plot in out["plots"]:
                    for s in plot["series"]:
                        a = np.asarray(s["points"])
                        self.assertTrue(a.ndim == 2 and a.shape[1] >= 2 and np.isfinite(a).all())
                json.dumps(out, allow_nan=False)

    def test_nist(self):
        # Certified reference values and data from NIST Statistical Reference Datasets
        # https://www.itl.nist.gov/div898/strd/lls/data/LINKS/DATA/Norris.dat
        # https://www.itl.nist.gov/div898/strd/nls/data/LINKS/DATA/Misra1a.dat
        inputs = json.loads((Path(__file__).parent / "data/regression.json").read_text())
        fit = run("linear", inputs["norris"])["tables"]
        close(
            [r[1:3] for r in fit[1]["rows"]],
            [[-0.262323073774029, 0.232818234301152], [1.00211681802045, 0.000429796848199937]],
            rtol=1e-10,
        )
        close(fit[0]["rows"][0][2], 0.999993745883712, rtol=1e-12)
        for guess in ([500, 0.0001], [250, 0.0005]):
            fit = run("nonlinear", inputs["misra"], equation="exp_zero", initial=guess)["tables"]
            close(
                [r[1:3] for r in fit[0]["rows"]],
                [[238.94212918, 2.7070075241], [0.00055015643181, 0.0000072668688436]],
                rtol=2e-8,
            )
            close(fit[1]["rows"][0][2], 0.12455138894, rtol=1e-9)

    def test_pairs_and_omissions(self):
        rows = [[1, None], [4, 2], [None, 1], [9, 4], [12, 6]]
        out = run("paired", rows)
        t = out["tables"]
        self.assertEqual(t[2]["rows"], [[4, 2, 2], [9, 4, 5], [12, 6, 6]])
        self.assertEqual(t[1]["rows"][0][5], 2)
        self.assertIn("2 incomplete row(s) omitted as whole rows.", out["notes"])
        self.assertEqual([r[1] for r in run("welch", rows)["tables"][0]["rows"]], [4, 4])
        one = run("one_sample", [[1], [2], [3]], reference=1)["tables"][1]["rows"][0]
        close([one[0], one[4], one[5], one[6]], [1, np.sqrt(3), 2, 1 - np.sqrt(0.6)])
        self.assertIn("Empty", run("describe", [[0]])["notes"][-1])

    def test_anova_and_adjustments(self):
        # Each column has within-group sum of squares 2, the group means are 2, 4 and 6.
        rows = [[1, 3, 5], [2, 4, 6], [3, 5, 7]]
        close(run("anova", rows)["tables"][1]["rows"][0][1:], [24, 2, 12, 12, 1 / 125])
        for method, expected in [
            ("bonferroni", [0.03, 0.12, 0.09]),
            ("holm", [0.03, 0.06, 0.06]),
            ("fdr_bh", [0.03, 0.04, 0.04]),
        ]:
            close(
                [r[2] for r in run("adjust", [[0.01], [0.04], [0.03]], adjust=method)["tables"][0]["rows"]],
                expected,
            )
        for test in ("tukey", "games", "dunnett", "pairwise", "control", "dunn"):
            table = run("kruskal" if test == "dunn" else "anova", posthoc=test)["tables"][-1]
            self.assertEqual(len(table["rows"]), 2 if test in ("dunnett", "control") else 3)
            self.assertTrue(all(0 <= r[-1] <= 1 for r in table["rows"]))

    def test_event_and_rank_methods(self):
        roc = run("roc", [[0, 1], [0, 2], [1, 2], [1, 3]])
        self.assertEqual(roc["tables"][0]["rows"][0][3], 0.875)
        data = [[1, 1], [2, 1], [2, 0], [4, 1]]
        surv = run("survival", data)
        life = surv["tables"][-1]["rows"]
        close([r[2:6] for r in life], [[4, 1, 0, 0.75], [3, 1, 1, 0.5], [1, 1, 0, 0]])
        self.assertEqual(surv["tables"][0]["rows"][0][-1], 2)
        self.assertEqual(surv["plots"][0]["series"][1]["points"], [[2, 0.5]])
        close(run("auc", [[0, -2], [2, 2]])["tables"][0]["rows"][0][2:6], [1, -1, 0, 2])
        close(run("contingency", [[1, 9], [11, 3]])["tables"][3]["rows"][0][1], 0.0027594561852200836)
        self.assertEqual(run("power")["tables"][0]["rows"][0][:3], [64, 2, 128])

    def test_options(self):
        for key, control in [
            ("bars", "barMode"),
            ("distribution", "density"),
            ("xy", "mark"),
            ("intervals", "intervalStyle"),
            ("variance", ""),
            ("correlation", "correlation"),
            ("smooth", "operation"),
            ("power", "powerTest"),
            ("spline", "smoother"),
            ("survival", "weighting"),
            ("bootstrap", "statistic"),
            ("dotplot", "error"),
            ("outliers", "outlier"),
            ("factorial", "ssType"),
            ("adjust", "adjust"),
        ]:
            values = [(True, "")] if control == "density" else CONTROLS.get(control, {}).get("choices", [])
            for value, _ in values:
                with self.subTest(method=key, value=value):
                    run(key, **{control: value})
        for method in ("bootstrap", "permutation", "simulate", "monte_carlo"):
            self.assertEqual(run(method, seed=12), run(method, seed=12))
        sample_xy = run("xy", [[1, 1], [2, None], [3, 8]])
        self.assertEqual(len(sample_xy["plots"][0]["series"]), 2)
        self.assertTrue(sample_xy["plots"][0]["series"][1]["continueSeries"])
        self.assertEqual(len(run("before_after", [[i, i + 1] for i in range(300)])["plots"][0]["series"]), 302)

    def test_import(self):
        s = import_table({"text": '\ufeff"B, 1",C,\r\n"double ""quote""",7,\r\n23,,\r\n,,'})
        self.assertEqual(s["table"], {"headers": ["B, 1", "C"], "rows": [['double "quote"', "7"], ["23", ""]]})
        import openpyxl

        wb = openpyxl.Workbook()
        t = wb.create_sheet("Values")
        t.append(["Group", "Day 1"])
        t.append(["α", 34])
        buf = io.BytesIO()
        wb.save(buf)
        s = import_table(dict(format="xlsx", sheet=1, bytes=base64.b64encode(buf.getvalue()).decode()))
        self.assertEqual(s["sheets"], ["Sheet", "Values"])
        self.assertEqual(s["table"]["rows"], [["α", 34]])

    def test_invalid(self):
        for m, rows, o in [
            ("student", [[1, None], [2, 3]], {}),
            ("linear", [[1, 2], [1, 4], [1, 6], [1, 7]], {}),
            ("paired", [[2, 2], [3, 3]], {}),
            ("describe", [[False]], {}),
            ("survival", [[1, 1], [2, 2]], {}),
            ("welch", None, dict(extra=1)),
            ("adjust", [[1.5]], {}),
            ("transform", [[0], [3]], dict(transform="log2")),
            ("one_sample", None, dict(columns=[0, 0])),
            ("roc", [[0, 1], [0, 3]], {}),
            ("anova", None, dict(posthoc="dunn")),
            ("nonlinear", None, dict(equation="x * y")),
            ("power", None, dict(power=1.5)),
            ("power", None, dict(groups=2.3)),
        ]:
            with self.subTest(method=m), self.assertRaises(ValueError):
                run(m, rows, **o)
        with self.assertRaises(ValueError):
            import_table({"text": "A,A\n1,2"})


if __name__ == "__main__":
    unittest.main()
