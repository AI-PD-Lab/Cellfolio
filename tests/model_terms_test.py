"""Independent design matrices for candidate comparisons, estimates and intervals."""

import math
import sys
import unittest
from itertools import combinations, pairwise
from pathlib import Path

import numpy as np
import statsmodels.api as sm
from scipy import special, stats

sys.path.insert(0, str(Path(__file__).parent))
from science_test import close, run


def tables(rows, **options):
    return {t["name"]: t["rows"] for t in run("regression_models", rows, **options)["tables"]}


def data():
    rng = np.random.default_rng(42)
    n = 123
    x = rng.uniform(-2, 3, n)
    factor = np.array(["North", "East", "West"] * (n // 3))
    z = rng.normal(size=n)
    y = (
        3
        - 1.6 * x
        + 1.4 * x * (factor == "West")
        - 0.7 * (factor == "East")
        + 0.3 * x * x
        + z * 2
        + rng.normal(size=n)
    )
    X = np.column_stack(
        [
            np.ones(n),
            x,
            factor == "East",
            factor == "West",
            x * (factor == "East"),
            x * (factor == "West"),
            x * x,
            z,
        ]
    )
    return [[float(u), str(v), float(w), float(t)] for u, v, w, t in zip(x, factor, z, y)], X, y


class Models(unittest.TestCase):
    def test_comparison(self):
        rows, X, y = data()
        r = tables(rows, termModels="A + B | A*B + A^2 + C", termCoding={"B": "North"}, termCovariance=True)
        fit = sm.OLS(y, X).fit()
        reduced = sm.OLS(y, X[:, :4]).fit()
        expected = fit.compare_f_test(reduced)
        obs = r["Nested comparisons"][0]
        self.assertEqual(obs[:2], [1, 2])
        close(obs[5:7], expected[:2], rtol=1e-8)
        close(obs[3], expected[2])
        coefs = np.array([v[1:7] for v in r["Coefficient estimates"]])
        close(coefs[:, 0], fit.params)
        close(coefs[:, 1], fit.bse)
        close(coefs[:, 4:], fit.conf_int())
        close([row[1:] for row in r["Parameter covariance"]], fit.cov_params())
        for j, row in enumerate(r["Coefficient estimates"][1:], 1):
            aux = sm.OLS(X[:, j], np.delete(X, j, axis=1)).fit()
            close(row[7], 1 / (1 - aux.rsquared))
        rank = r["Model ranking"][0]
        self.assertEqual(rank[1], 2)
        n = len(y)
        k = X.shape[1] + 1
        ll = -n / 2 * (math.log(2 * math.pi) + 1 + math.log(fit.ssr / n))
        close(
            rank[6:10],
            [ll, -2 * ll + 2 * k, -2 * ll + 2 * k + 2 * k * (k + 1) / (n - k - 1), -2 * ll + k * math.log(n)],
        )
        close(sum(d[11] for d in r["Model ranking"]), 1)
        close([v[4] for v in r["Observation diagnostics"]], fit.get_influence().resid_press)

    def test_levels_and_adjusted_effects(self):
        rows, X, y = data()
        spec = "A*B + A^2 + C"
        first = tables(rows, termModels=spec, termBy="B")
        other = tables(
            rows, termModels=spec, termCoding={"B": "West"}, termContrast="sum", termScale="standard"
        )
        close([v[3] for v in first["Predictions"]], [v[3] for v in other["Predictions"]])
        self.assertEqual(other["Predictor coding"][1][3], "West")
        ref = sm.OLS(y, X).fit()
        for x, group, mean, se, low, high in first["Adjusted responses"][::17]:
            xx = np.array(
                [
                    1.0,
                    x,
                    group == "East",
                    group == "West",
                    x * (group == "East"),
                    x * (group == "West"),
                    x * x,
                    X[:, -1].mean(),
                ]
            )
            close(mean, xx @ ref.params)
            close(se, np.sqrt(xx @ ref.cov_params() @ xx))
            close(high - mean, se * stats.t.ppf(0.975, ref.df_resid))

    def test_same_rows_and_unknowns(self):
        rows, _X, y = data()
        rows[10][2] = None
        rows += [[1.5, "North", 0.15, None], [2, "Unknown", 0.8, None]]
        result = tables(rows, termModels="A + B; A + C")
        self.assertEqual({v[3] for v in result["Model ranking"]}, {len(y) - 1})
        self.assertNotIn("Nested comparisons", result)
        self.assertEqual(result["Unseen levels"][0][:3], [len(rows), "b", "Unknown"])
        pred = result["Predictions"][-1]
        self.assertEqual(pred[:2], [len(rows) - 1, "New"])
        self.assertLess(pred[-2], pred[4])
        self.assertGreater(pred[-1], pred[5])
        self.assertNotIn(11, [row[0] for row in result["Predictions"]])

    def test_logistic_and_poisson(self):
        rng = np.random.default_rng(329)
        x, z = rng.normal(size=(2, 350))
        X = sm.add_constant(np.column_stack([x, z]))
        for key, family, y in [
            ("logit", sm.families.Binomial(), rng.binomial(1, special.expit(-0.5 + 0.7 * x + 1.1 * z))),
            ("poisson", sm.families.Poisson(), rng.poisson(np.exp(0.25 + 0.35 * x + 0.44 * z))),
        ]:
            with self.subTest(key=key):
                rows = np.column_stack([x, z, y]).tolist()
                r = tables(rows, termModels="A|A+B", termFamily=key)
                fit = sm.GLM(y, X, family=family).fit()
                delta = 2 * (fit.llf - sm.GLM(y, X[:, :2], family=family).fit().llf)
                close(r["Nested comparisons"][0][5:], [delta, stats.chi2.sf(delta, 1)])
                close([v[8] for v in r["Coefficient estimates"]], np.exp(fit.params))
                close([v[3] for v in r["Predictions"]], fit.predict())
                exp = fit.get_prediction(X).summary_frame(alpha=0.05)
                close([v[4:6] for v in r["Predictions"]], exp[["mean_ci_lower", "mean_ci_upper"]].values)
                if key == "logit":
                    for _, _, lo, hi in [v[1:] for v in r["Adjusted responses"]]:
                        self.assertTrue(0 <= lo <= hi <= 1)

    def test_enumeration(self):
        rows, X, y = data()
        out = run("best_subsets", rows, termMandatory="B", termScore="bic")
        t = {t["name"]: t["rows"] for t in out["tables"]}
        ranking = t["Model ranking"]
        self.assertEqual(len(ranking), 4)
        mse = sm.OLS(y, X[:, [0, 1, 2, 3, 7]]).fit().mse_resid
        for row in ranking:
            terms = row[2].split(" + ")
            cols = [0, 2, 3] + ([1] if "A" in terms else []) + ([7] if "C" in terms else [])
            r = sm.OLS(y, X[:, cols]).fit()
            self.assertEqual(row[4], len(cols))
            close(row[12:], [r.ssr, r.rsquared, r.rsquared_adj, r.ssr / mse - len(y) + 2 * len(cols)])
        close(t["Predictor support"][1][2], 1.0)
        self.assertTrue(all(b[9] >= a[9] for a, b in pairwise(ranking)))

    def test_higher_interactions(self):
        rng = np.random.default_rng(884)
        cols = rng.normal(size=(3, 150))
        y = rng.normal(size=150) + np.prod(cols, axis=0)
        rows = np.column_stack([*cols, y]).tolist()
        r = tables(rows, termModels="A*B*C")
        X = np.column_stack(
            [np.ones(len(y))] + [np.prod(v, axis=0) for n in (1, 2, 3) for v in combinations(cols, n)]
        )
        close([v[1] for v in r["Coefficient estimates"]], np.linalg.lstsq(X, y, rcond=None)[0])
        null = tables(rows, termModels="1")
        close(null["Coefficient estimates"][0][1], y.mean())

    def test_reject_invalid_settings(self):
        rows, _X, _y = data()
        for spec in ["A:A", "A + A|a", "A:C:B:C", "Q", "A^25", "B^2", "A*B*C*D", "foo()", "A + ", "C^-1"]:
            with self.subTest(spec=spec), self.assertRaises(ValueError):
                tables(rows, termModels=spec)
        with self.assertRaises(ValueError):
            tables(rows, termCoding={"B": "none"})
        with self.assertRaises(ValueError):
            tables(rows, termFamily="logit")
        with self.assertRaises(ValueError):
            tables([[1, 2, 0], [2, 4, 0], [3, 6, 1], [4, 8, 1]])
        with self.assertRaises(ValueError):
            tables([[i, int(i > 5)] for i in range(12)], termFamily="logit")
        with self.assertRaises(ValueError):
            run("best_subsets", rows, termSize=1, termMandatory="A,C")
        intercept = tables(rows, termModels="1|A|A+C")
        self.assertEqual(len(intercept["Nested comparisons"]), 3)


if __name__ == "__main__":
    unittest.main()
