"""Reference fits and enumerations for case deletion and interval inversion."""

import sys, unittest
from itertools import combinations
from pathlib import Path
import numpy as np
from scipy import stats
import statsmodels.api as sm
from statsmodels.stats.diagnostic import het_breuschpagan

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, close, sample
from model_checks import runs


def tables(m, data=None, **kw):
    return {t["name"]: t["rows"] for t in run(m, data, **kw)["tables"]}


def design():
    x = np.arange(1.0, 23.0)
    y = 4 + 0.91 * x + np.random.default_rng(42).standard_normal(len(x))
    return x, y


class Checks(unittest.TestCase):
    def test_linear_influence(self):
        x, y = design()
        t = tables("linear", np.c_[x, y].tolist(), fitChecks="all")
        r = sm.OLS(y, sm.add_constant(x)).fit()
        ref = r.get_influence()
        result = np.array(t["Observation influence"], object)[:, 2:].astype(float)
        close(
            result,
            np.column_stack(
                [
                    ref.hat_matrix_diag,
                    ref.resid_studentized_internal,
                    ref.resid_studentized_external,
                    ref.cooks_distance[0],
                    ref.dffits[0],
                    ref.resid_press,
                ]
            ),
            atol=1e-10,
        )
        close(t["Deletion summary"][0][3], ref.ess_press)
        close(t["Residual checks"][-1][1:], het_breuschpagan(r.resid, sm.add_constant(r.fittedvalues))[:2])

    def test_weighted_refit_and_robust_covariance(self):
        x, y = design()
        w = np.linspace(0.5, 2, len(y))
        t = tables("weighted", np.c_[x, y, w].tolist(), fitChecks="influence", linearErrors="HC3")
        X = sm.add_constant(x)
        ref = sm.WLS(y, X, weights=w).fit()
        close([row[2] for row in t["Model coefficients"]], ref.HC3_se)
        for i in range(len(y)):
            take = np.arange(len(y)) != i
            fitted = sm.WLS(y[take], X[take], weights=w[take]).fit()
            close(t["Observation influence"][i][-1], (y[i] - X[i] @ fitted.params) * np.sqrt(w[i]))
        t = tables("linear", np.c_[x, y].tolist(), linearErrors="HAC", linearLags=3)
        fit = sm.OLS(y, X).fit(cov_type="HAC", cov_kwds=dict(maxlags=3, use_correction=True), use_t=True)
        close([row[2] for row in t["Model coefficients"]], fit.bse)

    def test_lack_of_fit_and_curve_influence(self):
        x = np.repeat(np.arange(6), 3)
        y = 2 + x + np.sin(x * 2) + np.random.default_rng(42).normal(size=len(x))
        data = np.c_[x, y].tolist()
        sse = np.sum((y - np.polyval(np.polyfit(x, y, 1), x)) ** 2)
        pure = sum(np.var(y[x == i]) * 3 for i in range(6))
        f = (sse - pure) / 4 / (pure / 12)
        t = tables("linear", data, fitChecks="all")
        close(t["Lack of fit"][0][1:], [sse - pure, 4, (sse - pure) / 4, f, stats.f.sf(f, 4, 12)])
        u = tables("constrained", data, equation="line", fitChecks="all")
        close(u["Lack of fit"][0][1:], t["Lack of fit"][0][1:], atol=1e-7)
        close(
            np.array(u["Observation influence"], object)[:, 2:].astype(float),
            np.array(t["Observation influence"], object)[:, 2:].astype(float),
            atol=1e-6,
        )

    def test_conditional_runs(self):
        for m in (1, 3, 6):
            patterns = []
            for plus in combinations(range(8), m):
                signs = np.full(8, -1)
                signs[list(plus)] = 1
                patterns.append(runs(signs))
            counts = np.array([r[0] for r in patterns])
            for u, _, _, p in patterns:
                close(p, np.mean(counts <= u))
        self.assertIsNone(runs(np.ones(8))[-1])

    def test_inverse_with_readings(self):
        x, y = design()
        data = [[float(i), float(v), None, None] for i, v in zip(x, y)]
        data.extend(
            [
                [None, None, "low", 9],
                [None, None, "high", 15],
                [None, None, "low", 11],
                [None, None, "absent", 60],
            ]
        )
        r = sm.OLS(y, sm.add_constant(x)).fit()
        b, m = r.params
        known = (10 - b) / m
        for mode, extra in [("mean", 0), ("prediction", 0.5)]:
            # Closed-form Fieller roots for the inverse of an OLS band.
            se = r.mse_resid
            v = stats.t.ppf(0.975, r.df_resid) ** 2 * se
            f = np.poly1d([m, b - 10])
            xdiff = np.poly1d([1, -np.mean(x)])
            width = (xdiff**2) / float(np.sum((x - np.mean(x)) ** 2)) + extra + 1 / len(x)
            ends = np.sort(np.roots(f**2 - width * float(v)))
            t = tables(
                "fit_standard",
                data,
                equation="line",
                calibrationMode="by_name",
                inverseBand=mode,
                unknownScale=25,
            )
            row = t["Interpolated values"][0]
            self.assertEqual(row[0], "low")
            close(row[2], known)
            close(row[6:8], ends, atol=1e-7)
            close(row[9:], np.array([known, *ends]) * 25)
            self.assertIsNone(t["Interpolated values"][-1][2])
            self.assertEqual(t["Interpolated values"][-1][3], "Outside standards")

    def test_descending_replicate_calibration(self):
        x = np.linspace(0, 20, 16)
        y = 8 * np.exp(-0.4 * x) + 2 + np.random.default_rng(11).normal(0, 0.05, len(x))
        data = [[z, v, None, None] for z, v in np.c_[x, y].tolist()] + [
            [None, None, 5.4, 6.6],
            [None, None, 4, 5],
        ]
        t = tables("fit_standard", data, calibrationMode="rows", inverseBand="prediction")
        out = t["Interpolated values"]
        close([row[1] for row in out], [6, 4.5])
        self.assertLess(out[0][2], out[1][2])
        for r in out:
            self.assertLess(r[6], r[2])
            self.assertLess(r[2], r[7])
        t = tables("fit_standard", data, calibrationMode="columns")
        close([row[1] for row in t["Interpolated values"]], [4.7, 5.8])
        with self.assertRaises(ValueError):
            tables("fit_standard", data, curveWeights="relative", inverseBand="prediction")
        with self.assertRaises(ValueError):
            tables("linear", linearErrors="HC3", band="prediction")


if __name__ == "__main__":
    unittest.main()
