"""Independent reference calculations for candidate curve comparisons and diagnostics."""

from pathlib import Path
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats
import statsmodels.api as sm
from statsmodels.stats.multitest import multipletests
from statsmodels.stats.diagnostic import normal_ad, lilliefors

sys.path.insert(0, str(Path(__file__).parent))
from curve_selection_test import run, tables, x, y, rows
from catalog import analyze


class CandidateTests(unittest.TestCase):
    def test_linear_nested_tests_match_independent_fits_in_arbitrary_input_order(self):
        r = run(rows, curveModels=["proportional", "quadratic", "line"], curvePairs="all")
        t = tables(r)
        a, b, c = [sm.OLS(y, m).fit() for m in [x, np.vander(x, 3, increasing=True), sm.add_constant(x)]]
        raw = []
        for row, (full, reduced) in zip(t["Curve test details"], [(b, a), (c, a), (b, c)]):
            F, p, df = full.compare_f_test(reduced)
            self.assertEqual(row[-1], "Tested")
            close(row[6:11], [reduced.ssr - full.ssr, df, full.df_resid, F, p], rtol=1e-6)
            raw.append(p)
        close([row[11] for row in t["Curve test details"]], multipletests(raw, method="holm")[1], rtol=1e-6)
        self.assertEqual(t["Curve test details"][-1][2:5], ["Linear", "Quadratic", "C = 0"])
        scores = {row[0]: row[2] for row in t["Model ranking"]}
        for name1, name2, d, logratio, w1, w2 in t["Pairwise model support"]:
            close(d, scores[name2] - scores[name1])
            close([w1 + w2, np.log(w1 / w2)], [1, logratio])
            close(logratio, d / 2)
        first = tables(run(rows, curveModels=["line", "quadratic", "proportional"], curvePairs="first"))
        self.assertEqual(len(first["Curve test details"]), 2)
        self.assertEqual(len(first["Pairwise model support"]), 2)

    def test_known_scales_and_fixed_coefficients(self):
        sd = np.linspace(0.15, 0.43, len(x))
        data = np.c_[x, y, sd].tolist()
        pair = [dict(equation="quadratic", fixed=[None, None, 0], name="Fixed"), "quadratic"]
        r = tables(run(data, curvePairs="all", curveModels=pair, absolute=True))
        reduced, full = [sm.WLS(y, np.vander(x, k, increasing=True), weights=sd**-2).fit() for k in (2, 3)]
        row = r["Curve test details"][0]
        self.assertEqual(row[2:6], ["Fixed", "Quadratic", "C = 0", "Δχ²"])
        diff = reduced.ssr - full.ssr
        self.assertEqual(row[8], None)
        close(row[9:12], [diff] + [stats.chi2.sf(diff, 1)] * 2, rtol=1e-6)
        terms = [
            dict(formula="u + v*x + z*x**2", name="A", fixed=[None, None, 0]),
            dict(formula="u+v*x+z*x**2", name="B"),
        ]
        t = tables(run(data, curvePairs="first", curveModels=terms, absolute=True))
        close(t["Curve test details"][0][9], diff)
        self.assertEqual(t["Curve test details"][0][4], "z = 0")

    def test_pair_failures_remain_visible_and_count_in_requested_family(self):
        r = tables(run(rows, curveModels=["line", "quadratic", "exp_decay"], curvePairs="all"))
        t = r["Curve test details"]
        self.assertEqual(len(t), 3)
        self.assertEqual(r["Nested curve tests"][0][2], "F")
        close(r["Nested curve tests"][0][3:], t[0][9:12])
        self.assertEqual(r["Nested curve tests"][1][2:], ["Skipped", None, None, None])
        self.assertEqual([q[-1] == "Tested" for q in t], [True, False, False])
        close(t[0][11], t[0][10] * 3)
        self.assertTrue(all(v is None for v in t[1][9:12]))
        conditional = tables(
            run(rows, curveModels=["line", "quadratic"], curvePairs="all", curveWeights="relative")
        )
        self.assertIn("observed responses", conditional["Curve test details"][0][-1])
        self.assertEqual(conditional["Curve test details"][0][10], None)
        check = run(
            rows,
            curvePairs="all",
            curveModels=[
                dict(equation="line", name="Fixed", fixed=[0, None]),
                dict(equation="line", lower=[0, None]),
            ],
        )
        self.assertIn("boundary", tables(check)["Curve test details"][0][-1])
        limited = run(
            rows, curvePairs="all", curveModels=[dict(equation="line", lower=[-3, None]), "quadratic"]
        )
        self.assertIn("constraints", tables(limited)["Curve test details"][0][-1])
        invalid = tables(run(rows, curvePairs="all", curveModels=["line", dict(formula="b*x+c*x")]))
        self.assertIsNone(invalid["Curve test details"][0][10])
        self.assertNotIn("Pairwise model support", invalid)

    def test_residual_plots_and_observation_numbers_use_requested_model(self):
        data = rows[:2] + [[None, 1], [None, None]] + rows[2:]
        out = run(
            data,
            curvePairs="all",
            curveModels=["proportional", "line", "quadratic"],
            fitChecks="all",
            reviewCurve=2,
        )
        r = tables(out)
        self.assertEqual(r["Diagnostic model"][0][:2], ["Linear", 2])
        self.assertEqual(r["Observation influence"][2][1], 5)
        self.assertEqual(r["Residual coordinates"][2][1], 5)
        ref = sm.OLS(y, sm.add_constant(x)).fit()
        influence = ref.get_influence()
        expected = np.c_[
            y,
            ref.fittedvalues,
            ref.resid,
            ref.resid,
            influence.resid_studentized_internal,
            np.sqrt(abs(influence.resid_studentized_internal)),
        ]
        close([row[2:] for row in r["Residual coordinates"]], expected, atol=2e-6)
        checks = {v[0]: v[1:] for v in r["Residual checks"]}
        for name, fn in [
            ("Lilliefors", lilliefors),
            ("Anderson–Darling", normal_ad),
            ("D’Agostino–Pearson", stats.normaltest),
        ]:
            close(checks[name], fn(ref.resid), atol=1e-6)
        titles = {p["title"] for p in out["plots"]}
        self.assertEqual(next(p for p in out["plots"] if p["title"] == "Normal Q–Q")["subtitle"], "Linear")
        self.assertNotIn("subtitle", out["plots"][0])
        self.assertTrue(
            {
                "Scale–location",
                "Normal Q–Q",
                "Observed and fitted",
                "Residuals by fit",
                "Cook’s distance",
            }.issubset(titles)
        )
        self.assertEqual(
            tables(run(rows, curveModels=["proportional", "line", "quadratic"], fitChecks="patterns"))[
                "Diagnostic model"
            ][0][1],
            3,
        )
        with self.assertRaises(ValueError):
            run(rows, fitChecks="all", reviewCurve=4)
        tied = run(rows, curveModels=["line", dict(formula="a+b*x")], fitChecks="influence")
        self.assertNotIn("Diagnostic model", tables(tied))
        self.assertIn("unique leading", " ".join(tied["notes"]))

    def test_predictive_metrics_and_support_are_separate(self):
        r = run(
            rows,
            curveModels=["line", "quadratic"],
            curveScore="rmse",
            curveSplit="randomX",
            curvePairs="first",
            fitChecks="influence",
        )
        t = tables(r)
        self.assertNotIn("Pairwise model support", t)
        self.assertIn("Held-out predictions", t)
        self.assertIn("Curve test details", t)
        self.assertIn("Observation influence", t)
        self.assertNotIn("Residual coordinates", t)

    def test_grouped_diagnostics_keep_original_positions_after_omissions(self):
        data = [[i, 1 + 2 * i + (-1) ** i * 0.08, name] for i in range(6) for name in ["B", "A"]]
        data[4][1] = None
        x = analyze(
            dict(
                method="fit_groups",
                table=dict(headers=["time", "value", "label"], rows=data),
                options=dict(fitChecks="all", equation="line"),
            )
        )
        for name, pos, y, *rest in tables(x)["Residual coordinates"]:
            self.assertEqual(data[pos - 1][2], name)
            self.assertEqual(data[pos - 1][1], y)
