"""Independent checks for repeated analysis and simulated worksheets."""

import sys
import unittest
from pathlib import Path
import numpy as np
from scipy import stats
from statsmodels.stats.proportion import proportion_confint

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, close, analyze, sample
from simulation import SUPPORTED, DRAWS, hit_rule, resolve_metrics, extract


def simulate(design, inputs=None, **settings):
    return run("simulate_design", inputs, studyConfig=design, **settings)


def repeat(design, inputs=None, n=12, **settings):
    return run("study", inputs, studyConfig=design, studyRuns=n, **settings)


def table(result, name):
    return next(t["rows"] for t in result["tables"] if t["name"] == name)


def samples(design, inputs=None, **settings):
    return table(simulate(design, inputs, **settings), "Simulated worksheet")


class Simulations(unittest.TestCase):
    def test_paired_versus_independent(self):
        observed = [[j, j + 100] for j in range(10)] + [[None, 500]]
        for mode in ("rows", "independent"):
            data = np.array(samples({"draw": mode, "sizes": 100}, observed))
            if mode == "rows":
                close(data[:, 1] - data[:, 0], 100)
            else:
                self.assertGreater(np.std(data[:, 1] - data[:, 0]), 1)
        pooled = samples({"draw": "pool"}, observed)
        self.assertEqual(
            sorted(x for row in observed for x in row if x != None),
            sorted(x for row in pooled for x in row if x != None),
        )
        perm = samples({"draw": "shuffle"}, observed)
        self.assertEqual([r[0] for r in perm], [r[0] for r in observed])
        self.assertEqual(sorted(r[1] for r in perm), sorted(r[1] for r in observed))

    def test_generators(self):
        for mode in ["normal", "lognormal", "student", "uniform", "poisson", "binomial"]:
            with self.subTest(distribution=mode):
                means = [2.0, 4.0] if mode != "binomial" else [0.2, 0.4]
                data = np.array(
                    samples(
                        {"draw": mode, "means": means, "sd": [1.0, 1.0], "sizes": 16000, "trials": 10, "df": 7}
                    )
                )
                close(np.mean(data, axis=0), [2.0, 4.0], atol=0.055)
                if mode not in ("poisson", "binomial"):
                    close(np.std(data, axis=0), 1, atol=0.055)
        counts = samples({"draw": "multinomial", "sizes": [17, 45]}, [[3, 5, 2], [5, 4, 0]])
        close(np.sum(counts, axis=1), [17, 45])
        self.assertEqual(counts[1][2], 0)

    def test_covariance(self):
        x = np.array(
            samples(
                {
                    "draw": "normal",
                    "sizes": [10000] * 3,
                    "means": [0, 1, 2],
                    "sd": [1, 2, 3],
                    "correlation": -0.36,
                },
                [[1, 2, 3], [2, 4, 5]],
            )
        )
        close(np.corrcoef(x.T), 1.36 * np.eye(3) - 0.36, atol=0.035)
        y = np.array(samples({"draw": "normal", "sizes": 12, "correlation": -1, "means": 0, "sd": 1}))
        close(y[:, 0], -y[:, 1])

    def test_replicated_xy(self):
        x = np.arange(100)
        t = [[float(v)] for v in x]
        cfg = {"draw": "xy", "equation": "line", "parameters": [3, 2], "scatter": "none", "replicates": 4}
        r = simulate(cfg, t)
        cols = np.array(table(r, "Responses by replicate"))
        close(cols[:, 0], x)
        close(cols[:, 3], 3 + 2 * x)
        values = np.array(
            samples({**cfg, "formula": "a + b*x*x", "parameters": [2.0, 0.5], "replicates": 1}, t)
        )
        close(values[:, 1], 2 + 0.5 * x * x)
        observed = np.array(
            samples({**cfg, "scatter": "gaussian", "noise": 0.2, "replicates": 100, "rho": 0.7}, t)
        )
        error = (observed[:, 1] - (3 + 2 * observed[:, 0])).reshape(100, -1)
        close(np.corrcoef(error[1:].ravel(), error[:-1].ravel())[0, 1], 0.7, atol=0.03)
        close(np.std(error), 0.2, atol=0.008)
        observed = np.array(samples({**cfg, "scatter": "lognormal", "noise": 20, "replicates": 100}, t))
        ratio = observed[:, 1] / (3 + 2 * observed[:, 0])
        close(np.mean(ratio), 1, atol=0.008)
        close(np.std(ratio), 0.2, atol=0.008)

    def test_welch_validity_and_intervals(self):
        spec = dict(
            draw="normal",
            method="welch",
            sizes=[14, 20],
            means=[0, 1],
            sd=[0.75, 1.4],
            metrics=[
                dict(table=1, column="Difference"),
                dict(table=1, column="p"),
                dict(table=1, column="95% CI low"),
                dict(table=1, column="95% CI high"),
            ],
            criteria=[dict(metric=2, op="le", value=-1), dict(metric=3, op="ge", value=-1)],
        )
        r = repeat(spec, n=50, seed=713)
        runs = table(r, "Simulations · all")
        for i, row in enumerate(runs):
            rng = np.random.default_rng([713, i])
            x, y = rng.normal(0, 0.75, 14), rng.normal(1, 1.4, 20)
            t = stats.ttest_ind(x, y, equal_var=False)
            close(row[1:5], [x.mean() - y.mean(), t.pvalue, *t.confidence_interval()])
            self.assertEqual(row[5], int(row[3] <= -1 <= row[4]))
        hit = table(r, "Hits")[0]
        self.assertEqual(hit[3], sum(row[5] for row in runs))
        close(hit[-2:], proportion_confint(hit[3], 50, method="wilson"))
        values = np.array([row[1] for row in runs])
        estimates = table(r, "Monte Carlo estimates")[0]
        close(estimates[3:6], [values.mean(), np.std(values, ddof=1), np.std(values, ddof=1) / np.sqrt(50)])
        # A new batch is addressable by run number without replaying prior draws.
        self.assertEqual(table(repeat(spec, n=25, seed=713, studyStart=25), "Simulations · all"), runs[25:])
        hits = repeat({**spec, "filter": "hits"}, n=50, seed=713)
        self.assertEqual(table(hits, "Simulations · hits"), [row for row in runs if row[5]])

    def test_unavailable_fields_and_hit_rules(self):
        _, matches, _ = hit_rule(
            dict(match="any", criteria=[dict(value=-1), dict(op="between", value=0, high=2)]), 1
        )
        self.assertEqual([matches([v]) for v in [-2, -1, 0, 1, 2, 3, None]], [1, 0, 1, 1, 1, 0, None])
        cells = [dict(name="Labels", headers=["Group", "N"], rows=[["A", 3], ["B", 4]])]
        metrics = resolve_metrics(dict(metrics=[dict(column=1, row=0)]), cells)
        cells[0]["rows"].reverse()
        self.assertIsNone(extract(cells, metrics[0]))

    def test_empirical_metric_identity(self):
        cfg = dict(
            draw="rows", method="linear", metrics=[dict(table="Model coefficients", row=1, column="Estimate")]
        )
        rows = [[i, float(i**2 - 3 * i)] for i in range(1, 12)]
        result = repeat(cfg, rows, n=12)
        for i, v in enumerate(table(result, "Simulations · all")):
            xy = np.array(samples(cfg, rows, studyStart=i))
            close(v[1], stats.linregress(*xy.T).slope)

    def test_preview_and_rejection(self):
        p = repeat(dict(method="welch", draw="normal"), studyPilot=True)
        self.assertTrue(any(cell["label"] == "p" for cell in p["studyPreview"]["cells"]))
        for cfg in [
            dict(draw="normal", sizes=[4, 5], correlation=0.9),
            dict(draw="binomial", means=3),
            dict(draw="xy", formula="foo(x)"),
            dict(draw="xy", scatter="poisson", rho=0.3),
            dict(draw="normal", means=[1, 2, 3]),
            dict(draw="test"),
        ]:
            with self.assertRaises(ValueError):
                samples(cfg)
        for cfg in [
            dict(method="study"),
            dict(method="bootstrap"),
            dict(settings={"columns": [1]}),
            dict(criteria=[dict(metric=2, op="lt", value=0)]),
            dict(metrics=[dict(column=800)]),
            dict(filter="hits"),
        ]:
            with self.assertRaises(ValueError):
                repeat(cfg)
        self.assertGreater(len(SUPPORTED), 50)
        self.assertGreaterEqual(len(DRAWS), 12)

    def test_exact_fits_and_stale_result(self):
        rows = [[i, 1 + 2 * i] for i in range(20)]
        spec = dict(draw="rows", method="linear")
        result = repeat(spec, rows, studyPilot=True)
        slope = next(
            cell
            for cell in result["studyPreview"]["cells"]
            if cell["title"] == "Model coefficients" and cell["row"] == 1 and cell["expect"][1] == "Estimate"
        )
        spec["metrics"] = [{k: slope[k] for k in ("table", "row", "column", "label", "expect")}]
        fit = repeat(spec, rows)
        close(table(fit, "Monte Carlo estimates")[0][3], 2)
        self.assertEqual(len(fit["plots"][0]["series"][0]["points"]), 1)
        spec["metrics"][0]["row"] = 0
        with self.assertRaisesRegex(ValueError, "changed"):
            repeat(spec, rows)

    def test_supported_examples(self):
        for method in SUPPORTED:
            with self.subTest(method=method):
                draw = "shuffle" if method in ("auc", "proportions_trend") else "rows"
                result = analyze(
                    dict(
                        method="study",
                        table=sample(method),
                        options={"studyConfig": dict(draw=draw, method=method), "studyPilot": True},
                    )
                )
                self.assertGreater(len(result["studyPreview"]["cells"]), 0)

    def test_failed_or_nonfinite_runs(self):
        r = repeat(
            dict(
                method="paired",
                draw="rows",
                sizes=4,
                metrics=[dict(table=1, column="p")],
                criteria=[dict(value=0.05)],
            ),
            [[0, 0], [1, 2], [1, 1]],
            n=100,
        )
        summary = table(r, "Monte Carlo estimates")[0]
        self.assertGreater(summary[2], 0)
        self.assertEqual(summary[2], table(r, "Hits")[0][2])
        self.assertEqual(summary[1] + summary[2], 100)


if __name__ == "__main__":
    unittest.main()
