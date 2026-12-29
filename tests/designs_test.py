"""Independent checks for balanced designs, covariance and contrasts."""

import itertools
from pathlib import Path
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close
import pandas as pd
from scipy import stats
from statsmodels.stats.anova import AnovaRM
from statsmodels.stats.multitest import multipletests

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, sample


def run(name, rows=None, **opts):
    t = sample(name) if rows is None else dict(headers=list("ABCDXY"[: len(rows[0])]), rows=rows)
    return {t["name"]: t["rows"] for t in analyze(dict(method=name, table=t, options=opts))["tables"]}


class Designs(unittest.TestCase):
    def test_within(self):
        for dims in [(2, 3), (2, 2, 2)]:
            data = np.random.default_rng(42).normal(size=(9, *dims))
            rows = [
                [i, *k, float(data[(i, *k)])]
                for i in range(len(data))
                for k in itertools.product(*[range(n) for n in dims])
            ]
            a = run("within", rows, contrastFactor="all")
            terms = ["factor" + str(i) for i in range(len(dims))]
            df = pd.DataFrame(rows, columns=["id", *terms, "value"])
            check = AnovaRM(df, "value", "id", within=terms).fit().anova_table
            results = a["Within-subject ANOVA"]
            close([r[1:5] for r in results], check.values, rtol=1e-8)
            epsilon = a["Greenhouse–Geisser"]
            for u, v in zip(results, epsilon):
                self.assertTrue(1 / u[2] <= v[1] <= 1)
                close(v[-1], stats.f.sf(u[1], u[2] * v[1], u[3] * v[1]))
            contrasts = a["Pairwise contrasts"]
            pair = contrasts[0]
            m = data.reshape(len(data), 2, -1)
            ref = stats.ttest_rel(m[:, 1, 0], m[:, 0, 0])
            close(pair[8:10], ref)
            close([r[10] for r in contrasts], multipletests([r[9] for r in contrasts], method="holm")[1])
        with self.assertRaises(ValueError):
            run("within", rows[:-1])
        with self.assertRaises(ValueError):
            run("within", [rows[1], *rows[1:]])

    def test_split(self):
        vals = np.random.default_rng(123).normal(size=(2, 12, 2))
        vals[0, :, 1] += 2
        t = [
            [12 * i + j, "AB"[i], k, float(vals[i, j, k])]
            for i in range(2)
            for j in range(12)
            for k in range(2)
        ]
        model = run("split_plot", t)
        between, within, interaction = model["Mixed-design ANOVA"]
        diff = vals[:, :, 1] - vals[:, :, 0]
        close(between[1], stats.ttest_ind(*vals.mean(2)).statistic ** 2)
        close(interaction[1], stats.ttest_ind(*diff).statistic ** 2)
        close(within[1], diff.mean() ** 2 / np.var(diff, axis=1, ddof=1).mean() * 24)
        close(model["Pairwise contrasts"][0][5], np.sqrt(np.var(vals[:, :, 0], axis=1, ddof=1).sum() / 12))
        close([r[1] for r in model["Greenhouse–Geisser"]], 1.0)
        with self.assertRaises(ValueError):
            run("split_plot", t[:-1])

    def test_factorial(self):
        t = sample("factorial")["rows"]
        ordinary = run("factorial", t)
        result = ordinary["Pairwise contrasts"]
        pooled = ordinary["Factorial ANOVA"][-1][3]
        close(result[0][5], np.sqrt(pooled * 2 / 4))
        close(result[0][4], np.mean([r[-1] for r in t[8:12]]) - np.mean([r[-1] for r in t[:4]]))
        t = t[:-1]
        m = run("factorial", t, compareAt="marginal", contrastFactor="all", family="slice")
        self.assertEqual(len(m["Pairwise contrasts"]), 2)
        close(
            m["Marginal means"][1][3],
            np.mean([np.mean([v[-1] for v in t[8:12]]), np.mean([v[-1] for v in t[12:]])]),
        )
        self.assertTrue(all(r[-1] == 1 and r[-2] == r[-3] for r in m["Pairwise contrasts"]))
        with self.assertRaises(ValueError):
            run("factorial", t, contrastFactor="third")

    def test_slope(self):
        t = sample("ancova")["rows"]
        fit = run("ancova", slopes="separate", anchorX="custom", reference=3.0)
        lines = fit["Regression by group"]
        for i, k in enumerate("ABC"):
            x, y = zip(*(r[1:] for r in t if r[0] == k))
            ref = stats.linregress(x, y)
            close(lines[i][2], ref.slope)
            close(lines[i][-1], ref.intercept + 3 * ref.slope)
        common = run("ancova")
        close([row[2] for row in common["Regression by group"]], common["Regression by group"][0][2])
        close(common["Test of equal slopes"][0], fit["Test of equal slopes"][0])
        self.assertEqual(len(common["Pairwise contrasts"]), 3)

    def test_mixed(self):
        t = sample("mixed_factorial")["rows"]
        repeated = run("split_plot", t)
        joint = run("mixed_factorial", t)
        close([r[2] for r in repeated["Estimated means"]], [r[2] for r in joint["Estimated means"]], atol=1e-6)
        unbalanced = run("mixed_factorial", t[:-1])
        self.assertEqual(unbalanced["Variance components"][0][-1], len(t) - 1)
        for slope in [False, True]:
            model = run("longitudinal", randomSlope=slope)
            estimates = model["Longitudinal trends"]
            self.assertEqual(len(estimates), 2)
            self.assertGreater(estimates[1][4], estimates[0][4])
            close(estimates[1][4] - estimates[0][4], model["Pairwise contrasts"][0][4])
            close(model["Fixed effects"][1][-1], model["Pairwise contrasts"][0][9])
            if slope:
                self.assertGreater(model["Random effects"][0][1], 0)


if __name__ == "__main__":
    unittest.main()
