"""Independent references for grouped regressions, missing cells and fit imports."""

from pathlib import Path
import copy
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, analysis_catalog, sample
from workbook_fits import estimates, mapping, proposal, SIGNATURES

TABLE = {
    "headers": ["X", "Left · 1", "Left · 2", "Right · 1", "Right · 2"],
    "rows": [
        [0, 1.2, 0.8, 11, 8],
        [1, 1.8, 2.4, 8, 7.8],
        [1, None, 2.1, 10, 7.9],
        [2, 3.8, 2.9, 8, None],
        [4, 4.9, 4.6, None, 8.5],
        [5, 6.1, None, 4.6, 4.1],
        [None, 150, 1000, 7, 8],
        [6, 7.0, 7.3, 1, 7],
    ],
}


def run(table=TABLE, **extra):
    options = dict(equation="line", curveWidth=2)
    return analyze(dict(method="fit_series", table=table, options={**options, **extra}))


def tab(result, key):
    t = next(t for t in result["tables"] if t["name"] == key)
    return [dict(zip(t["headers"], row)) for row in t["rows"]]


def matrix(col, policy):
    pairs = []
    for row in TABLE["rows"]:
        values = [x for x in row[col : col + 2] if x is not None]
        if row[0] is None or not values:
            continue
        if policy == "row":
            values = [np.mean(values)]
        pairs.extend((row[0], y) for y in values)
    if policy == "level":
        pairs = [(x, np.mean([b for a, b in pairs if a == x])) for x in sorted(set(a for a, b in pairs))]
    x, y = np.array(pairs).T
    return np.column_stack([np.ones(len(x)), x]), y


def fit(X, y):
    b = np.linalg.lstsq(X, y, rcond=None)[0]
    v = y - X @ b
    return b, (v @ v) / (len(y) - 2) * np.linalg.inv(X.T @ X)


def settings():
    return dict(
        model=dict(
            equation=dict(
                definition="Y = Bottom + (Top-Bottom)/(1+(IC50/X)^HillSlope)\r\n",
                parameters=["Top", "Bottom", "IC50", "HillSlope"],
            ),
            constraints={},
        ),
        data=dict(
            handleReplicatesAs="INDIVIDUAL", range={"minX": {"enabled": False}, "maxX": {"enabled": False}}
        ),
        method=dict(
            fittingMethod="LS", outliers={"method": "DO_NOT_HANDLE"}, weighting={"type": "NO_WEIGHTING"}
        ),
        modelComparison=dict(type="NO_COMPARISON"),
        interpolation=dict(enabled=False),
        confidence=dict(confidenceLevel=90),
    )


class SeriesTests(unittest.TestCase):
    def test_exact_independent_regressions_and_local_uncertainty(self):
        for policy in ("values", "row", "level"):
            r = run(curveObservations=policy, band="confidence", confidence=0.90)
            params = tab(r, "Parameter estimates")
            for j, name in enumerate(["Left", "Right"]):
                x, y = matrix(1 + 2 * j, policy)
                expected, cov = fit(x, y)
                estimates = [v for v in params if v["Curve"] == name]
                self.assertEqual(len(estimates), 2)
                close([v["Estimate"] for v in estimates], expected, atol=1e-10)
                se = np.sqrt(cov.diagonal())
                close([v["SE"] for v in estimates], se, atol=1e-10)
                q = stats.t.ppf(0.95, len(y) - 2)
                close([v["90% CI high"] for v in estimates], expected + se * q, atol=1e-10)
                criterion = tab(r, "Model fit")[j]
                self.assertEqual((criterion["N"], criterion["Residual df"]), (len(y), len(y) - 2))
                self.assertEqual(criterion["Curve"], name)
                self.assertAlmostEqual(criterion["Weighted RSS"], np.linalg.norm(y - x @ expected) ** 2)
                band = [p for p in r["plots"][0]["series"] if p["shape"] == "band"][j]
                x0, y0, lo, hi = band["points"][75]
                a = np.array([1, x0])
                close([y0, lo, hi], a @ expected + np.array([0, -1, 1]) * q * np.sqrt(a @ cov @ a), rtol=1e-8)
            self.assertEqual(len(tab(r, "Fit inputs")), sum(len(matrix(i, policy)[1]) for i in [1, 3]))

    def test_changing_other_data_does_not_change_intervals_or_curves(self):
        table = copy.deepcopy(TABLE)
        table["rows"][2][3] = 850
        a, b = run(), run(table)
        for key in ["Model fit", "Parameter estimates", "Fitted curves", "Fit inputs", "By curve", "Residuals"]:
            self.assertEqual(*[[v for v in tab(r, key) if v["Curve"] == "Left"] for r in (a, b)])
        self.assertNotEqual(tab(a, "Model fit")[1], tab(b, "Model fit")[1])

    def test_plot_summary_independent_of_calculation_and_complete_input_indices(self):
        for mode, shapes in [
            ("values", ["points", "points"]),
            ("summary", ["error", "error"]),
            ("none", []),
            ("both", ["points", "error"] * 2),
        ]:
            r = run(curveDisplay=mode, error="sd", band="none")
            self.assertEqual([s["shape"] for s in r["plots"][0]["series"]], shapes + ["line", "line"])
            self.assertEqual(tab(r, "Parameter estimates"), tab(run(), "Parameter estimates"))
        rows = tab(r, "Replicate summaries")
        y = [1.8, 2.4, 2.1]
        one = rows[1]
        self.assertEqual(one["N"], 3)
        close([one["Center"], one["High"]], [np.mean(y), np.mean(y) + np.std(y, ddof=1)])
        self.assertIsNone(next(s for s in rows if s["Curve"] == "Left" and s["X"] == 5)["High"])
        source = tab(r, "Fit inputs")
        self.assertEqual(
            [(v["Input row"], v["Replicate"]) for v in source if v["Curve"] == "Left" and v["X"] == 1],
            [(2, 1), (2, 2), (3, 2)],
        )
        self.assertTrue(all(v["Input row"] != 7 for v in source))

    def test_conditional_diagnostics_weighting_and_profiles(self):
        r = run(fitChecks="all", seriesReview=2, profile=True)
        self.assertEqual(len(tab(r, "Profile intervals")), 4)
        self.assertEqual(set(v["Curve"] for v in tab(r, "Observation influence")), {"Left", "Right"})
        self.assertTrue(any("Right" in p["title"] and "Cook" in p["title"] for p in r["plots"]))
        r = run(curveWeights="relative")
        for i, j in enumerate([1, 3]):
            x, y = matrix(j, "values")
            b, cov = fit(x / y[:, None], np.ones(len(y)))
            close([row["Estimate"] for row in tab(r, "Parameter estimates")[i * 2 : i * 2 + 2]], b, atol=1e-9)
        r = run(curveLoss="huber", fitChecks="all")
        self.assertTrue(all(v["SE"] is None for v in tab(r, "Parameter estimates")))
        self.assertNotIn("Observation influence", [t["name"] for t in r["tables"]])

    def test_invalid_inputs_and_resource_limits(self):
        for opts in [
            dict(curveWidth=3),
            dict(curveWidth=0),
            dict(curveWidth=2.5),
            dict(curveObservations="other"),
            dict(fitChecks="all", seriesReview=3),
        ]:
            with self.assertRaises(ValueError):
                run(**opts)
        with self.assertRaisesRegex(ValueError, "16 independent"):
            run(dict(headers=[str(i) for i in range(18)], rows=[list(range(18))]), curveWidth=1)
        with self.assertRaisesRegex(ValueError, "Right"):
            run({**TABLE, "rows": [v[:3] + [None, None] for v in TABLE["rows"]]})
        with self.assertRaisesRegex(ValueError, "Prediction bands"):
            run(curveWeights="relative", band="prediction")

    def test_model_reader_rejects_unsupported_or_changed_fits(self):
        p = settings()
        self.assertEqual(proposal(p, {})["options"]["confidence"], 0.90)
        for path, val in (
            ("model.constraints", {"IC50": 0}),
            ("model.equation.parameters", ["Top", "Bottom"]),
            ("model.equation.definition", "Y=custom(X)"),
            ("model.equation.definition", "Y = Bottom + (Top-Bottom)/(1+(IC50/X)^HillSlope) + 1"),
            ("model.equation.intermediateVariables", ["Y"]),
            ("model.initialValues", {"Top": [{"isAuto": False}]}),
            ("model.equation.defaultConstraints", {"IC50": False}),
            ("method.outliers.method", "REMOVE"),
            ("method.fittingMethod", "robust"),
            ("method.weighting.type", "unknown"),
            ("data.range.minX.enabled", True),
            ("data.handleReplicatesAs", "MEAN"),
            ("interpolation.enabled", True),
            ("modelComparison.type", "OTHER"),
            ("confidence.confidenceLevel", True),
        ):
            q = copy.deepcopy(p)
            fields = path.split(".")
            d = q
            for k in fields[:-1]:
                d = d[k]
            d[fields[-1]] = val
            self.assertIsNone(proposal(q, {}), path)
        available = analysis_catalog()["parameterOrder"]
        for text, (model, order) in SIGNATURES.items():
            q = copy.deepcopy(p)
            q["model"]["equation"] = {"definition": text, "parameters": list(reversed(order))}
            self.assertEqual(mapping(q), (model, order))
            self.assertEqual(len(available[model].split(",")), len(order))

    def test_unknown_or_ambiguous_results_do_not_create_checks(self):
        p = settings()
        params = {
            k: {"one": {"value": {"estimate": n}}}
            for k, n in zip(["Bottom", "Top", "IC50", "HillSlope"], [1, 7, 2, -1.7])
        }
        v = {"id": {"col": {"uid": "id"}}, "value": {"parameters": params, "status": "COMPLETED"}}
        result = {"models": {"m": v}}
        self.assertEqual(estimates(p, result, ["id"])[0]["estimates"], [7, 1, 2, 1.7])
        self.assertIsNone(estimates(p, result, ["missing"]))
        self.assertIsNone(estimates(p, result, ["id", "id"]))
        params["Top"]["two"] = {"value": {"estimate": 7}}
        self.assertIsNone(estimates(p, result, ["id"]))
