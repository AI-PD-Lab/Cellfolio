from pathlib import Path
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close
from scipy import optimize

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, analysis_catalog, sample
from curve_bootstrap import METHODS

R = 200
SEED = 123
x = np.arange(12.0)
y = 3.1 + 1.6 * x + np.random.default_rng(42).normal(0, 0.35, len(x))
sd = np.linspace(0.2, 0.6, len(x))
values = np.column_stack([x, y, sd])


def run(data=values, method="constrained", scheme="residual", draws=R, **settings):
    table = (
        data
        if isinstance(data, dict)
        else dict(headers=["Time", "A", "B"][: data.shape[1]], rows=data.tolist())
    )
    opts = dict(curveDraws=draws, curveBootstrap=scheme, curveSamples=True, equation="line", seed=SEED)
    if method in ("formula_fit", "formula_groups", "curve_set"):
        del opts["equation"]
    opts.update(settings)
    return analyze(dict(method=method, table=table, options=opts))


def tables(out):
    return {t["name"]: t["rows"] for t in out["tables"]}


def draws(out):
    return np.array([row[2:] for row in tables(out)["Individual refits"] if row[1] in ("OK", "At bound")])


def solve(X, y):
    # Independent reference, direct normal equations on well-scaled designs.
    return np.linalg.solve(X.T @ X, X.T @ y)


def matrix(x):
    return np.column_stack([np.ones(len(x)), x])


def compare_summary(row, beta, sim):
    close(
        row[:-1],
        [beta, len(sim), np.median(sim), sim.mean() - beta, sim.std(ddof=1), *np.quantile(sim, [0.025, 0.975])],
        rtol=3e-7,
        atol=2e-8,
    )


class CurveBootstrap(unittest.TestCase):
    def test_distribution_panels_use_unrounded_paired_draws(self):
        out = run(scheme="wild", equation="quadratic", curveCoefficient=3, curveJoint=2)
        sim = draws(out)
        t = tables(out)
        plots = {p["title"]: p for p in out["plots"]}
        paired = plots["Bootstrap joint estimates"]
        close(paired["series"][0]["points"], sim[:, [2, 1]])
        close(paired["series"][1]["points"][0], [t["Bootstrap parameters"][i][2] for i in [2, 1]])
        self.assertIn(f"r = {np.corrcoef(sim[:, 2], sim[:, 1])[0, 1]:.3g}", paired["subtitle"])
        hist = np.array(plots["Bootstrap distribution"]["series"][0]["points"])
        self.assertEqual(hist[:, 1].sum(), R)
        close(hist[:, 1], np.histogram(sim[:, 2], bins=np.r_[hist[:, 2], hist[-1, 3]])[0])
        for compact, detail in zip(t["Bootstrap intervals"], t["Bootstrap parameters"]):
            self.assertEqual(compact, [detail[i] for i in (1, 2, 6, 7, 8)])
        single = run(scheme="normal", equation="proportional")
        self.assertNotIn("Bootstrap joint estimates", [p["title"] for p in single["plots"]])
        with self.assertRaisesRegex(ValueError, "residual variation"):
            run(np.column_stack([x, 2 * x + 1]))
        with self.assertRaisesRegex(ValueError, "SD column"):
            run(values[:, :2], scheme="normal", absolute=True)

    def test_exact_weighted_fixed_design_and_pointwise_bands(self):
        X = matrix(x) / sd[:, None]
        beta = solve(X, y / sd)
        resid = y / sd - X @ beta
        lever = np.diag(X @ np.linalg.solve(X.T @ X, X.T))
        Z = matrix(np.linspace(0, 11, 241))
        for mode, absolute in [("normal", False), ("normal", True), ("wild", False), ("residual", False)]:
            with self.subTest(mode=mode, absolute=absolute):
                rng = np.random.default_rng(SEED)
                if mode == "wild":
                    noise = resid / np.sqrt(1 - lever) * rng.choice([-1.0, 1.0], (R, len(x)))
                elif mode == "residual":
                    noise = rng.choice(resid - resid.mean(), (R, len(x))) * np.sqrt(len(x) / (len(x) - 2))
                else:
                    noise = rng.normal(size=(R, len(x))) * (
                        1 if absolute else np.sqrt(resid @ resid / (len(x) - 2))
                    )
                expected = solve(X, X @ beta[:, None] + noise.T).T
                out = run(scheme=mode, absolute=absolute)
                r = tables(out)
                close(draws(out), expected, rtol=1e-8)
                for j, row in enumerate(r["Bootstrap parameters"]):
                    compare_summary(row[2:], beta[j], expected[:, j])
                band = np.array([row[2:] for row in r["Bootstrap bands"]])
                center = Z @ beta
                curves = Z @ expected.T
                close(
                    band,
                    np.column_stack(
                        [center, curves.std(axis=1, ddof=1), *np.percentile(curves, [2.5, 97.5], axis=1)]
                    ),
                    rtol=3e-8,
                )
                hist = next(p for p in out["plots"] if p["title"] == "Bootstrap distribution")
                self.assertEqual(sum(p[1] for p in hist["series"][0]["points"]), R)

    def test_joint_row_bootstrap_preserves_shared_parameter_and_covariance(self):
        y2 = 8 + 1.6 * x + 0.7 * (y - 3.1 - 1.6 * x) + np.cos(x) / 4
        data = np.column_stack([x, y, y2])
        out = run(
            data,
            "global_fit",
            "pairs",
            curveUnits="rows",
            shared=["Slope"],
            curveCoefficient=2,
            curveEnvelope="simultaneous",
            curveReadings={
                "targets": [{"kind": "response", "value": 2}, {"kind": "parameter", "formula": "Slope"}],
                "compare": "first",
            },
        )
        r = tables(out)
        keys = [row[1] for row in r["Bootstrap parameters"]]
        self.assertEqual(keys, ["A · Intercept", "Slope", "B · Intercept"])
        rng = np.random.default_rng(SEED)
        X = np.array([[float(i == 0), u, float(i == 1)] for i in [0, 1] for u in x])
        obs = np.r_[y, y2]
        original = solve(X, obs)
        expected = []
        for i in range(R):
            selection = rng.integers(0, len(x), len(x))
            idx = np.r_[selection, selection + len(x)]
            expected.append(solve(X[idx], obs[idx]))
        sim = np.array(expected)
        close(draws(out), sim, rtol=1e-9)
        for j, row in enumerate(r["Bootstrap parameters"]):
            compare_summary(row[2:], original[j], sim[:, j])
        compare_summary(r["Bootstrap contrasts"][0][3:], original[2] - original[0], sim[:, 2] - sim[:, 0])
        self.assertEqual(r["Bootstrap contrasts"][1][-1], "No variation")
        self.assertIsNone(r["Bootstrap contrasts"][1][-2])
        # Reconstruct a single maximum across the *two* response grids.
        grid = np.linspace(0, 11, 241)
        Z = np.array([[float(i == 0), u, float(i == 1)] for i in [0, 1] for u in grid])
        center = Z @ original
        curves = sim @ Z.T
        spread = curves.std(axis=0, ddof=1)
        factor = np.quantile((np.abs(curves - center) / spread).max(axis=1), 0.95)
        close(
            np.array([row[2:] for row in r["Bootstrap bands"]]),
            np.column_stack([center, spread, center - factor * spread, center + factor * spread]),
            rtol=1e-8,
        )
        independent = run(data, "global_fit", "pairs", shared=["Slope"])
        self.assertFalse(np.allclose(draws(independent), sim))
        self.assertLess(
            float((sim[:, 2] - sim[:, 0]).std()), float(np.diff(draws(independent)[:, [0, 2]], axis=1).std())
        )

    def test_resample_within_x_and_retain_rowwise_missing_data(self):
        xx = np.repeat(x, 2)
        response = np.repeat(y, 2) + np.tile([-0.2, 0.2], len(x))
        paired = 2 * response
        data = np.column_stack([xx, response, paired])
        for kind in ("replicates", "wild", "pairs"):
            with self.subTest(scheme=kind):
                paired_result = run(
                    data,
                    "global_fit",
                    kind,
                    shared="",
                    curveUnits="rows",
                    curveReadings={
                        "targets": [{"kind": "response", "value": 3}],
                        "compare": "first",
                        "contrast": "ratio",
                    },
                )
                est = draws(paired_result)
                close(est[:, :2] * 2, est[:, 2:], rtol=1e-8)
                bounds = tables(paired_result)["Bootstrap contrasts"][0]
                close(bounds[3], 2)
                self.assertEqual(bounds[-1], "No variation")
                self.assertIsNone(bounds[-2])
                if kind == "replicates":
                    rng = np.random.default_rng(SEED)
                    ref = []
                    for _ in range(R):
                        idx = np.ravel([rng.choice([i, i + 1], 2) for i in range(0, len(xx), 2)])
                        ref.append(solve(matrix(xx), response[idx]))
                    close(est[:, :2], ref)
        table = {"headers": ["Time", "A", "B"], "rows": data.tolist()}
        table["rows"][4][2] = None
        table["rows"][10][1] = None
        out = run(table, "global_fit", "pairs", shared="", curveUnits="rows")
        expected = []
        rng = np.random.default_rng(SEED)
        for _ in range(R):
            idx = rng.integers(0, len(xx), len(xx))
            pa = idx[idx != 10]
            pb = idx[idx != 4]
            expected.append(np.r_[solve(matrix(xx[pa]), response[pa]), solve(matrix(xx[pb]), paired[pb])])
        close(draws(out), expected)
        with self.assertRaisesRegex(ValueError, "complete rows"):
            run(table, "global_fit", "replicates", shared="", curveUnits="rows")

    def test_incomplete_design_and_bounds_are_explicit(self):
        data = np.column_stack([[0] * 9 + [1], np.r_[np.arange(9), 21]])
        out = run(data, scheme="pairs")
        t = tables(out)
        log = t["Bootstrap refits"][0]
        self.assertEqual(log[-1], "Withheld")
        self.assertLess(log[4], 0.9 * R)
        self.assertEqual(log[6] + log[4], R)
        self.assertTrue(
            all(row[-1] == "Too few usable draws" and row[-3] is None for row in t["Bootstrap parameters"])
        )
        self.assertNotIn("Bootstrap bands", t)
        self.assertEqual(len(t["Individual refits"]), R)
        with self.assertRaisesRegex(ValueError, "leverage"):
            run(data, scheme="wild")
        limited = run(values[:, :2], scheme="normal", upper=[None, 1.62])
        self.assertGreater(tables(limited)["Bootstrap refits"][0][5], 0)
        self.assertTrue(any("At bound" in row for row in tables(limited)["Individual refits"]))
        self.assertTrue(np.all(draws(limited)[:, 1] <= 1.62 + 1e-12))

    def test_nonlinear_fixed_constraints_and_derived_targets(self):
        t = np.linspace(0, 8, 24)
        v = 2.2 + 6 * np.exp(-0.6 * t) + np.random.default_rng(871).normal(0, 0.1, len(t))
        data = np.column_stack([t, v])
        config = dict(
            equation="exp_decay",
            fixed=[None, 2.2, None],
            curveEnvelope="none",
            curveReadings={
                "targets": [
                    {"kind": "level", "value": 50},
                    {"kind": "slope", "value": 1},
                    {"kind": "area", "from": 0, "to": 4},
                    {"kind": "inverse", "value": 4},
                ]
            },
        )
        out = run(data, scheme="normal", **config)
        r = tables(out)
        self.assertEqual(len(r["Bootstrap parameters"]), 2)
        self.assertNotIn("Bootstrap bands", r)
        self.assertEqual(r["Parameter estimates"][1][2], "Fixed")

        def fn(x, u, k):
            return 2.2 + (u - 2.2) * np.exp(-k * x)

        beta = optimize.curve_fit(fn, t, v, p0=[8, 0.5])[0]
        pred = fn(t, *beta)
        sigma = np.sqrt(np.sum((v - pred) ** 2) / (len(t) - 2))
        rng = np.random.default_rng(SEED)
        expected = np.array(
            [optimize.curve_fit(fn, t, pred + sigma * rng.normal(size=len(t)), p0=beta)[0] for i in range(R)]
        )
        close(draws(out), expected, rtol=3e-6, atol=2e-7)
        sim = draws(out)
        inspect = lambda a, b: [
            np.log(2) / b,
            -(a - 2.2) * b * np.exp(-b),
            8.8 + (a - 2.2) * (1 - np.exp(-4 * b)) / b,
            np.log((a - 2.2) / 1.8) / b,
        ]
        actual = inspect(r["Parameter estimates"][0][3], r["Parameter estimates"][2][3])
        for row, v, w in zip(r["Bootstrap readings"], actual, inspect(*sim.T)):
            compare_summary(row[2:], v, w)

    def test_reproducibility_selected_model_and_guards(self):
        base = dict(curveModels=["line", "quadratic"], reviewCurve=2, curveEnvelope="none")
        out = run(values, "curve_set", "wild", **base)
        r = tables(out)
        self.assertEqual(r["Diagnostic model"][0][1], 2)
        self.assertEqual(len(r["Bootstrap parameters"]), 3)
        self.assertTrue(np.array_equal(draws(out), draws(run(values, "curve_set", "wild", **base))))
        self.assertFalse(np.array_equal(draws(out), draws(run(values, "curve_set", "wild", seed=94, **base))))
        for params in [
            dict(absolute=True),
            dict(curveCoefficient=9),
            dict(curveJoint=9),
            dict(curveJoint=1),
            dict(draws=110),
            dict(confidence=0.999),
            dict(curveLoss="huber"),
            dict(scheme="replicates"),
            dict(scheme="unknown"),
            dict(upper=[None, 0.3]),
        ]:
            with self.subTest(**params), self.assertRaises(ValueError):
                run(**params)
        with self.assertRaisesRegex(ValueError, "paired rows"):
            run(values, "global_fit", curveUnits="rows")
        self.assertNotIn("Bootstrap refits", tables(run(scheme="none")))
        self.assertNotIn("Individual refits", tables(run(curveSamples=False)))
        self.assertEqual(len(analysis_catalog()["controls"]["curveBootstrap"]["guide"]["schemes"]), 5)
        for key in METHODS:
            self.assertIn("Bootstrap parameters", tables(run(sample(key), key, curveSamples=False)))
