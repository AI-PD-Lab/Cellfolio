"""Reference checks for design and sensitivity calculations."""

import math
import unittest

import sys
from pathlib import Path
from scipy import stats, integrate
from statsmodels.stats.power import FTestAnovaPower, TTestIndPower, TTestPower, GofChisquarePower
from statsmodels.stats.proportion import power_proportions_2indep, proportion_confint

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, analyze, METHODS, close
from planning import tost


def summary(key, **opts):
    return analyze({"method": "plan_" + key, "options": opts})["tables"][0]["rows"][0]


class Planning(unittest.TestCase):
    def test_power_sensitivity(self):
        for key, m in METHODS.items():
            if not m.get("settingsOnly") or key == "plan_precision":
                continue
            if not key.startswith("plan_"):
                continue
            with self.subTest(key=key):
                n, units, total, d, observed, alpha, beta = summary(key[5:])
                close(observed + beta, 1)
                fixed = summary(key[5:], planGoal="power", availableN=n)
                close(fixed[4], observed)
                self.assertGreaterEqual(observed, 0.8)
                self.assertLess(summary(key[5:], planGoal="power", availableN=n - 1)[4], 0.8)
                solved = summary(key[5:], planGoal="effect", availableN=n)
                self.assertLessEqual(solved[3], d + 1e-8)
                close(solved[4], 0.8, atol=1e-8)
                self.assertEqual(units, total)

    def test_mean_difference(self):
        self.assertEqual(summary("t")[0], 64)
        self.assertEqual(summary("t", planDesign="paired")[0], 34)
        for k, r in [(36, 0.333), (25, 1.75), (92, 0.56), (64, 1)]:
            v = summary("t", planGoal="power", planRatio=r, availableN=k)
            other = math.ceil(k * r)
            close(v[4], TTestIndPower().power(0.5, k, 0.05, ratio=other / k), atol=3e-10)
            self.assertEqual(v[1], k + other)
        v = summary("t", planGoal="power", planTails="one", availableN=34, planDesign="one", planSD=2)
        close(v[4], TTestPower().power(0.25, 34, 0.05, alternative="larger"), atol=3e-10)

    def test_f_chi_and_regression(self):
        v = summary("anova")
        self.assertEqual(v[1], 159)
        close(v[4], FTestAnovaPower().power(0.25, v[1], 0.05, k_groups=3), atol=1e-10)
        v = summary("chisquare")
        close(v[4], GofChisquarePower().power(0.3, v[1], 0.05, n_bins=3), atol=1e-10)
        n = 100
        v = summary("regression", planGoal="power", availableN=n)
        close(v[4], 1 - stats.ncf.cdf(stats.f.ppf(0.95, 2, n - 5), 2, n - 5, 15), atol=1e-10)

    def test_proportions(self):
        v = summary("proportion", planRatio=2, planGoal="power", availableN=50)
        close(
            v[4],
            power_proportions_2indep(
                diff=0.2, prop2=0.25, nobs1=100, ratio=0.5, alpha=0.05, return_results=False
            ),
            atol=1e-10,
        )
        v = summary("proportion", planP0=0.8, planPDirection="less", planGoal="effect", availableN=120)
        close(
            summary("proportion", planP0=0.8, planP1=0.8 - v[3], planGoal="power", availableN=120)[4],
            0.8,
            atol=1e-7,
        )
        close(summary("proportion", planP1=0.25, planGoal="power")[4], 0.05)

    def test_tost_independent_integral(self):
        # Integrate over z of the sample mean instead of the variance.
        for df, delta, width in [(3, 0.1, 1.0), (22, 0, 2.0), (60, 0.7, 3.8), (95, 1.0, 2.8), (630, 3.0, 4.5)]:
            q = stats.t.ppf(0.95, df)

            def probability(x):
                return stats.norm.pdf(x, loc=delta) * stats.chi2.cdf(df * ((width - abs(x)) / q) ** 2, df)

            p = integrate.quad(probability, -width, width, points=[0])[0]
            close(tost(df, delta, width, q), p, atol=3e-6)
        self.assertEqual(summary("equivalence")[0], 70)
        v = summary("equivalence", planExpected=0.5, planGoal="power")
        self.assertLessEqual(v[4], 0.05000001)

    def test_precision(self):
        for mode in ("mean", "difference", "proportion", "correlation"):
            n, t, total, margin, width, level = summary("precision", precisionModel=mode)
            self.assertLessEqual(margin, 0.1)
            self.assertGreater(
                summary("precision", precisionModel=mode, precisionGoal="width", availableN=n - 1)[3], 0.1
            )
            if mode == "difference":
                self.assertEqual(2 * n, t)
                close(margin, stats.t.isf(0.025, 2 * n - 2) * math.sqrt(2 / n))
        v = run("plan_precision", precisionModel="proportion", precisionGoal="width", availableN=40)
        close(v["tables"][1]["rows"][0][1:], proportion_confint(10, 40, 0.05, method="wilson"))
        self.assertEqual(summary("precision")[0], 387)

    def test_survival_cluster_and_adjustments(self):
        events, n = summary("survival")[:2]
        self.assertEqual(events, 170)
        self.assertEqual(n, math.ceil(events / 0.65))
        v = summary("cluster", planGoal="power", availableN=16, planICC=0.3, attrition=20)
        close(v[4], TTestIndPower().power(0.5 / math.sqrt((1 + 9 * 0.3) / 10), 16, 0.05))
        self.assertEqual(v[2], 40)
        for correction, alpha in [("bonferroni", 0.01), ("sidak", 1 - 0.95**0.2)]:
            v = summary("correlation", planFamily=correction, planTests=5, attrition=12)
            self.assertEqual(v[2], math.ceil(v[0] / 0.88))
            close(v[5], alpha)

    def test_checks(self):
        for key, opts in [
            ("equivalence", dict(planExpected=0.5)),
            ("t", dict(targetPower=0.01)),
            ("regression", dict(planTested=5)),
            ("correlation", dict(planGoal="power", availableN=3)),
            ("proportion", dict(planP0=0.9999, planGoal="effect", availableN=20)),
            ("anova", dict(planAnovaEffect=0.0001)),
        ]:
            with self.assertRaises(ValueError):
                summary(key, **opts)
        with self.assertRaises(ValueError):
            analyze({"method": "welch"})


if __name__ == "__main__":
    unittest.main()
