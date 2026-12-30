from pathlib import Path
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, analysis_catalog, sample
from regression import equation


def run(rows=None, **opts):
    t = sample("curve_set") if rows is None else dict(headers=list("XYZ"[: len(rows[0])]), rows=rows)
    return analyze(dict(method="curve_set", table=t, options=opts))


def tables(r):
    return {t["name"]: t["rows"] for t in r["tables"]}


def keyed(rows):
    return {row[0]: row[1:] for row in rows}


x = np.repeat(np.arange(13.0), 2)
y = 1.2 + 1.6 * x - 0.1 * x * x + np.random.default_rng(42).normal(0, 0.35, len(x))
rows = np.column_stack([x, y]).tolist()
models = ["line", "quadratic"]


class CurveComparison(unittest.TestCase):
    def test_scored_linear_models(self):
        r = tables(run(rows, curveModels=models, curveAverage=True))
        n = len(x)
        scores = []
        curves = np.array(r["Curves on a common grid"])
        for j, label in enumerate(["Linear", "Quadratic"]):
            p = j + 2
            k = p + 1
            poly = np.polyfit(x, y, p - 1)
            pred = np.polyval(poly, x)
            rss = np.sum((y - pred) ** 2)
            negative_log_twice = n * (np.log(2 * np.pi * rss / n) + 1)
            aic = negative_log_twice + 2 * k
            aicc = aic + 2 * k * (k + 1) / (n - k - 1)
            bic = negative_log_twice + k * np.log(n)
            close(keyed(r["Fit and prediction"])[label][:7], [n, p, rss, rss, aic, aicc, bic], rtol=1e-7)
            close(curves[:, j + 1], np.polyval(poly, curves[:, 0]), rtol=1e-6)
            scores.append(aicc)
        base = np.exp(-0.5 * (scores - np.min(scores)))
        weights = base / base.sum()
        close([keyed(r["Model ranking"])[label][3] for label in ["Linear", "Quadratic"]], weights, rtol=1e-6)
        close(curves[:, 3], curves[:, 1:3] @ weights)
        self.assertEqual(r["Model ranking"][0][0], "Quadratic")

    def test_measurement_scales(self):
        sd = np.sqrt(1 + x)
        data = np.column_stack([x, y, sd]).tolist()
        r = tables(run(data, curveModels=models, curveScore="bic", absolute=True))
        for j, name in enumerate(["Linear", "Quadratic"]):
            n = len(x)
            parameters = np.polyfit(x, y, j + 1, w=1 / sd)
            rss = np.sum(((y - np.polyval(parameters, x)) / sd) ** 2)
            log = np.sum(np.log(2 * np.pi * sd**2)) + rss
            close(keyed(r["Model ranking"])[name][1], log + (j + 2) * np.log(n))
        coef = np.array([v[3:7] for v in r["Coefficients"][:2]])
        A = np.column_stack([np.ones(n), x]) / sd[:, None]
        se = np.sqrt(np.diag(np.linalg.inv(A.T @ A)))
        close(coef[:, 1], se, rtol=5e-6)
        close(coef[:, 3] - coef[:, 0], stats.norm.ppf(0.975) * se, rtol=5e-6)

    def test_validation_training_only(self):
        for split in ["interleaved", "randomX", "blocks", "rows"]:
            r = tables(run(rows, curveModels=models, curveScore="rmse", curveSplit=split, curveFolds=4))
            allrows = r["Held-out predictions"]
            self.assertEqual(len(allrows), 2 * len(x))
            folds = np.array([v[1] for v in allrows[: len(x)]])
            self.assertEqual(set(folds), set(range(1, 5)))
            if split != "rows":
                self.assertTrue(np.all(folds[::2] == folds[1::2]))
            for j, label in enumerate(["Linear", "Quadratic"]):
                scores = keyed(r["Model ranking"])[label]
                self.assertIsNone(scores[3])
                obs = np.array([v[1:] for v in allrows if v[0] == label])
                close(obs[:, 0], folds)
                close(obs[:, 1:3], np.column_stack([x, y]))
                for i in np.unique(folds):
                    use = folds == i
                    fit = np.polyfit(x[~use], y[~use], j + 1)
                    close(obs[use, 3], np.polyval(fit, x[use]), rtol=1e-6)
                close(scores[1], np.sqrt(np.mean(obs[:, 4] ** 2)))
                close(keyed(r["Fit and prediction"])[label][8], np.mean(np.abs(obs[:, 4])))
            self.assertTrue(any(v[4] for v in r["Validation folds"]))

    def test_omit_incomplete_check_candidate_failure(self):
        inp = rows + [[1, None], [None, 4]]
        r = tables(run(inp, curveModels=[*models, "logarithm"], curveSplit="randomX"))
        self.assertTrue(all(v[1] == len(x) for v in r["Fit and prediction"]))
        self.assertIsNone(r["Model ranking"][-1][1])
        self.assertIn("positive", r["Model ranking"][-1][5])
        close(sum(v[4] for v in r["Model ranking"] if v[4] is not None), 1)

    def test_no_single_winner_or_too_small_aicc(self):
        r = tables(run(rows, curveModels=["line", "logarithm"]))
        self.assertIsNone(r["Model ranking"][0][1])
        self.assertIsNone(r["Model ranking"][0][4])
        r = tables(run(rows[::2][:4], curveModels=models))
        self.assertTrue(all(v[2] is None for v in r["Model ranking"]))

    def test_user_equation_and_restricted_coefficients(self):
        r = tables(
            run(
                rows,
                curveModels=[
                    {"equation": "line", "name": "Intercept fixed", "fixed": [1.2, None]},
                    {"formula": "A+B*x+C*x^2", "initial": [0, 1, -1], "name": "My parabola"},
                ],
            )
        )
        self.assertEqual(r["Coefficients"][0][2:5], ["Fixed", 1.2, None])
        close(r["Coefficients"][1][3], np.dot(x, y - 1.2) / np.dot(x, x))
        close([v[3] for v in r["Coefficients"][2:]], np.polyfit(x, y, 2)[::-1], rtol=1e-6)
        self.assertEqual(r["Fit and prediction"][0][2], 1)
        self.assertEqual(r["Model ranking"][0][0], "My parabola")

    def test_invalid_requests(self):
        for bad in [
            {"curveModels": ["line"]},
            {"curveModels": ["line", "line"]},
            {"curveModels": ["line", {"formula": "x"}]},
            {"curveModels": ["line", "no-such-equation"]},
            {"curveModels": ["line", {"equation": "quadratic", "extra": "A"}]},
            {"curveSplit": "blocks", "curveFolds": 1},
            {"curveScore": "mae"},
            {"absolute": True},
            {"curveSplit": "rows", "curveScore": "mae", "curveAverage": True},
            {"curveModels": ["exp_decay", "exp_half"]},
            {"curveModels": ["line", {"formula": "foo(x)"}]},
            {"curveModels": ["line", {"formula": "a*x", "name": "Linear"}]},
        ]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                run(**bad)

    def test_all_equation_diagrams_and_help_match_the_transported_models(self):
        c = analysis_catalog()
        self.assertEqual(set(c["curveGallery"]), set(c["equations"]))
        for key, m in c["curveGallery"].items():
            xx = np.linspace(0.05 if m["domain"] == "positive" else 0, 8, 49)
            fn, names, start, positive = equation(key, xx, xx)
            close(len(names), len(m["example"]))
            self.assertEqual(c["parameterOrder"][key], ", ".join(names))
            raw = fn(xx, *m["example"])
            close((raw - raw.min()) / np.ptp(raw), m["path"], atol=0.000051)
        self.assertEqual(len(run(curveModels=c["curveGuide"]["example"])["plots"]), 3)


if __name__ == "__main__":
    unittest.main()
