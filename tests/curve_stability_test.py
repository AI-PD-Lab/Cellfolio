from pathlib import Path
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, sample

R = 200
SEED = 71
X = np.repeat(np.linspace(-2, 2, 10), 2)
SD = np.linspace(0.7, 1.3, len(X))
Y = 2 + 1.5 * X + 0.18 * X**2 + np.random.default_rng(42).normal(0, 0.52, len(X)) * SD
TABLE = dict(headers=["Time", "Response", "SD"], rows=np.c_[X, Y, SD].tolist())
GRID = np.linspace(X.min(), X.max(), 241)


def run(table=TABLE, **changes):
    opt = dict(
        curveDraws=R,
        seed=SEED,
        curveBootstrap="pairs",
        curveRefitScope="stability",
        curveSamples=True,
        curveModels=["line", "quadratic"],
    )
    opt.update(changes)
    return analyze(dict(method="curve_set", table=table, options=opt))


def tables(out):
    return {t["name"]: t["rows"] for t in out["tables"]}


def reference(x, y, sd, ic="aicc", known=False):
    coefs = [np.polyfit(x, y, d, w=1 / sd) for d in [1, 2]]
    n = len(x)
    scores = []
    for b in coefs:
        rss = np.sum(((np.polyval(b, x) - y) / sd) ** 2)
        k = len(b) + int(not known)
        dev = np.log(2 * np.pi * sd**2).sum() + (rss if known else n * (np.log(rss / n) + 1))
        penalty = dict(aic=2 * k, bic=k * np.log(n), aicc=2 * k * n / (n - k - 1))[ic]
        scores.append(dev + penalty)
    weights = np.exp((np.min(scores) - scores) / 2)
    return (
        np.array(scores),
        weights / weights.sum(),
        lambda test: np.array([np.polyval(b, test) for b in coefs]),
    )


class CandidateStability(unittest.TestCase):
    def test_paired_model_scores_weights_band_and_out_of_bag_loss(self):
        rows = [*TABLE["rows"]]
        rows.insert(3, [3, None, 1])
        out = run({**TABLE, "rows": rows}, curveAverage=True, fitChecks="all", reviewCurve=2)
        t = tables(out)
        self.assertIn("Diagnostic model", t)
        self.assertNotIn("Bootstrap parameters", t)
        self.assertEqual(t["Candidate resampling"][0][4:6], [R, R])
        rng = np.random.default_rng(SEED)
        paths, scores, weights = [], [], []
        held = [[] for _ in X]
        for _ in range(R):
            ix = rng.integers(len(X), size=len(X))
            score, weight, predict = reference(X[ix], Y[ix], SD[ix])
            paths.append(weight @ predict(GRID))
            scores.append(score)
            weights.append(weight)
            unused = np.setdiff1d(np.arange(len(X)), ix)
            pred = predict(X[unused])
            for i, vector in zip(unused, pred.T):
                held[i].append([*vector, vector[np.argmin(score)], weight @ vector])
        scores = np.array(scores)
        win = scores == scores.min(axis=1, keepdims=True)
        draws = np.array([r[3:] for r in t["Individual comparisons"]]).reshape((R, 2, 3))
        close(draws[:, :, 0], scores)
        close(draws[:, :, 1], weights, atol=1e-12)
        close(draws[:, :, 2], win)
        close([r[1] for r in t["Model stability"]], 100 * win.mean(axis=0))
        close([r[3] for r in t["Model stability"]], np.mean(weights, axis=0))
        close(
            [r[4] for r in t["Model stability"]], np.median(scores - scores.min(axis=1, keepdims=True), axis=0)
        )
        center = np.array(t["Curves on a common grid"])[:, -1]
        close(
            t["Reweighted estimates"],
            np.column_stack(
                [GRID, center, np.std(paths, axis=0, ddof=1), *np.quantile(paths, [0.025, 0.975], axis=0)]
            ),
            atol=1e-11,
        )
        oob = np.array(t["Out-of-bag predictions"])
        close(oob[:, 0], [1, 2, 3, *range(5, 22)])
        close(oob[:, 3], [len(k) for k in held])
        close(oob[:, 5:], [np.mean(k, axis=0) for k in held], atol=1e-11)
        errors = [np.asarray(z) - v for z, v in zip(held, Y)]
        rmse = np.sqrt(np.mean([np.mean(e**2, axis=0) for e in errors], axis=0))
        mae = np.mean([np.mean(abs(e), axis=0) for e in errors], axis=0)
        close([r[1:3] for r in t["Out-of-bag errors"]], np.c_[rmse, mae])
        # Averaging the predictions before calculating RMSE would understate error.
        self.assertTrue(np.all(rmse > np.sqrt(np.mean((oob[:, 5:] - Y[:, None]) ** 2, axis=0))))

    def test_known_gaussian_reference_and_simultaneous(self):
        t = tables(
            run(
                curveBootstrap="normal",
                curveScore="bic",
                absolute=True,
                reviewCurve=2,
                curveEnvelope="simultaneous",
            )
        )
        self.assertEqual(t["Candidate resampling"][0][1], "Quadratic")
        self.assertNotIn("Out-of-bag errors", t)
        _, w, f = reference(X, Y, SD, "bic", True)
        center = w @ f(GRID)
        paths = []
        rng = np.random.default_rng(SEED)
        for _ in range(R):
            scores, weights, predict = reference(X, f(X)[1] + SD * rng.normal(size=len(X)), SD, "bic", True)
            paths.append(weights @ predict(GRID))
        sd = np.std(paths, axis=0, ddof=1)
        factor = np.quantile(np.max(np.abs(paths - center) / sd, axis=1), 0.95)
        close(
            t["Reweighted estimates"],
            np.c_[GRID, center, sd, center - factor * sd, center + factor * sd],
            atol=2e-10,
        )

    def test_within_x_and_exact_fixed_coefficients(self):
        data = {**TABLE, "rows": TABLE["rows"][::-1]}
        a = tables(
            run(
                data,
                curveBootstrap="replicates",
                curveModels=[dict(equation="line", fixed=[2, None]), "quadratic"],
                curveScore="aic",
                curveEnvelope="none",
            )
        )
        self.assertEqual(a["Candidate resampling"][0][-2:], [0, "Off"])
        self.assertNotIn("Reweighted estimates", a)
        self.assertTrue(all(v[4] == 0 for v in a["Out-of-bag predictions"]))
        draw = np.random.default_rng(SEED).integers(np.full(len(X), 2))
        ix = np.arange(len(X)) // 2 * 2 + (1 - draw)
        slope = np.sum((Y[ix] - 2) * X[ix] / SD[ix] ** 2) / np.sum((X[ix] / SD[ix]) ** 2)
        rss = np.sum(((Y[ix] - 2 - slope * X[ix]) / SD[ix]) ** 2)
        close(
            a["Individual comparisons"][0][3],
            np.log(2 * np.pi * SD[ix] ** 2).sum() + len(ix) * (1 + np.log(rss / len(ix))) + 4,
        )

    def test_nonlinear_independent_training_and_reproducibility(self):
        data = sample("curve_set")
        models = ["line", "exp_decay", dict(formula="a+b*x+d*x*x", name="Custom")]
        first = run(data, curveModels=models)
        self.assertEqual(first, run(data, curveModels=models))
        r = tables(first)
        self.assertEqual(r["Candidate resampling"][0][5], R)
        self.assertGreater(r["Model stability"][1][1], 95)
        self.assertEqual(len(r["Out-of-bag predictions"]), len(data["rows"]))
        for scheme in ["wild", "residual"]:
            q = tables(run(curveBootstrap=scheme, curveSamples=False))
            self.assertNotIn("Individual comparisons", q)
            self.assertNotIn("Out-of-bag predictions", q)
            self.assertEqual(q["Candidate resampling"][0][5], R)

    def test_exact_known_sd_keeps_finite_gaussian_likelihood(self):
        # A known measurement scale makes a zero residual sum legitimate.
        table = {**TABLE, "rows": [[i, 2 * i, 1] for i in range(10)]}
        models = [{"equation": "proportional", "initial": [2]}, {"equation": "line", "initial": [0, 2]}]
        t = tables(run(table, absolute=True, curveModels=models, curveBootstrap="normal", curveScore="aic"))
        close([row[2] for row in t["Model ranking"]], 10 * np.log(2 * np.pi) + np.array([2, 4]))
        self.assertEqual(t["Candidate resampling"][0][5], R)

    def test_incomplete_draws_never_change_candidate_set(self):
        # Three X levels. Pairs sampling frequently loses a level, making the quadratic singular.
        data = dict(headers=["X", "Y"], rows=[[0, 3], [0, 2], [1, 0], [1, 2], [2, 4], [2, 3]])
        t = tables(run(data))
        count = t["Candidate resampling"][0][5]
        self.assertLess(count, 0.90 * R)
        self.assertNotIn("Reweighted estimates", t)
        self.assertNotIn("Model stability", t)
        self.assertNotIn("Out-of-bag errors", t)
        self.assertGreater(t["Candidate refit status"][1][3], 0)
        raw = t["Individual comparisons"]
        self.assertEqual(sum(r[4] is not None for r in raw), 2 * count)
        for i in range(0, len(raw), 2):
            self.assertEqual(raw[i][4] is None, raw[i + 1][4] is None)

    def test_ties_and_rejections(self):
        models = ["line", dict(formula="a+b*x", name="Also linear")]
        t = tables(run(curveModels=models))
        self.assertEqual(t["Candidate resampling"][0][6], R)
        close([r[1] for r in t["Model stability"]], [50, 50])
        self.assertTrue(all(row[-1] == 0.5 for row in t["Individual comparisons"]))
        with self.assertRaisesRegex(ValueError, "tied"):
            run(curveModels=models, curveBootstrap="normal")
        with self.assertRaisesRegex(ValueError, "Gaussian"):
            run(absolute=True)
        with self.assertRaisesRegex(ValueError, "AIC"):
            run(curveScore="rmse", curveSplit="randomX")
        with self.assertRaisesRegex(ValueError, "All candidates"):
            run(curveModels=["line", dict(formula="a+b*x+c*x", name="Dependent")])
        with self.assertRaisesRegex(ValueError, "[Tt]ail"):
            run(confidence=0.99999)
        with self.assertRaisesRegex(ValueError, "refits, rows"):
            run(dict(headers=["X", "Y", "SD"], rows=TABLE["rows"] * 1000), curveDraws=5000)
