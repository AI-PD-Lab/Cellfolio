from pathlib import Path
import sys
import json
import unittest
import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, analysis_catalog, sample
from curve_library import expression
from regression import equation


def run(name, rows=None, **opts):
    t = sample(name) if rows is None else dict(headers=list("XYZW"[: len(rows[0])]), rows=rows)
    return analyze(dict(method=name, table=t, options=opts))


def tables(r):
    return {t["name"]: t["rows"] for t in r["tables"]}


class Curves(unittest.TestCase):
    def test_long_form_shared_and_weighted(self):
        rows = [
            [x, 1 + i + 1.6 * x + 0.09 * np.cos(x), f"Series {i}", f"Condition {k}"]
            for i in [0, 1]
            for k in [0, 1]
            for x in range(10)
        ]
        for row in rows:
            row[1] = float(row[1] + (2 if row[3] == "Condition 1" else 0))
        out = tables(run("fit_groups", rows, equation="line", fitShare=True, shared=["Slope"]))
        self.assertEqual(len(out["Group definitions"]), 4)
        self.assertEqual(len(out["Parameter estimates"]), 8)
        self.assertEqual(sum(r[2] == "Shared" for r in out["Parameter estimates"]), 4)
        truth = np.polyfit(np.arange(10), [r[1] for r in rows[:10]], 1)[0]
        close([r[3] for r in out["Parameter estimates"] if r[1] == "Slope"], truth)
        custom = tables(run("formula_groups", rows, formula="intercept + slope*x"))
        self.assertEqual(len(custom["Parameter estimates"]), 8)
        self.assertNotIn("Extra sum of squares", custom)
        weights = [[x, y, 1 if x < 4 else 3, z] for x, y, z, c in rows if c == "Condition 0"]
        expected = np.polyfit(
            np.arange(10), [r[1] for r in weights[:10]], 1, w=1 / np.array([r[2] for r in weights[:10]])
        )
        t = tables(run("fit_groups", weights, equation="line", fitSD=True))
        close([r[3] for r in t["Parameter estimates"][:2]], expected[::-1])

    def test_library(self):
        meta = analysis_catalog()
        self.assertEqual(len(meta["equations"]), len(meta["controls"]["equation"]["choices"]))
        x = np.linspace(0.1, 10, 120)
        y = 2 + 5 * np.sin(x * 0.2)
        for k in meta["equations"]:
            with self.subTest(model=k):
                f, n, p, q = equation(k, x, y)
                self.assertEqual(len(n), len(p))
                self.assertEqual(", ".join(n), meta["parameterOrder"][k])
                self.assertTrue(all(p[i] > 0 for i in q))
                self.assertTrue(np.isfinite(f(x, *p)).all())
                r = run("simulate_xy", [[float(i)] for i in x], equation=k)
                json.dumps(r, allow_nan=False)
        f, *_ = equation("logistic5", x, y)
        close(f(np.array([2.0]), 1, 7, 2, 3, 0.43), [4])
        close(f(np.array([2.0]), 1, 7, 2, 3, 3.8), [4])

    def test_nist(self):
        t = json.loads((Path(__file__).parent / "data/regression.json").read_text())
        r = run("constrained", t["misra"], equation="exp_zero", initial=[500, 0.0001])
        estimates = tables(r)["Parameter estimates"]
        close(
            [row[3:5] for row in estimates],
            [[238.94212918, 2.7070075241], [0.00055015643181, 0.0000072668688436]],
            rtol=3e-7,
        )
        r = run("formula_fit", t["norris"], formula="a+b*x", profile=True)
        a, b = tables(r)["Parameter estimates"]
        close(
            [a[3:5], b[3:5]],
            [[-0.262323073774029, 0.232818234301152], [1.00211681802045, 0.000429796848199937]],
            rtol=5e-7,
        )
        limits = tables(r)["Profile intervals"]
        close(limits[0][2:4], a[5:7], atol=2e-6)
        close(limits[1][2:4], b[5:7], atol=2e-6)
        self.assertEqual(limits[0][4:], ["OK", "OK"])

    def test_joint(self):
        x = np.arange(12.0)
        y = 2 + x * 1.1 + np.sin(x) * 0.25
        z = -1 + x * 0.92 + np.cos(x) * 0.3
        t = np.column_stack([x, y, z]).tolist()
        r = tables(run("global_fit", t, equation="line", shared=["Slope"]))
        design = np.column_stack(
            [np.r_[np.ones(12), np.zeros(12)], np.r_[np.zeros(12), np.ones(12)], np.tile(x, 2)]
        )
        fit, rss, *_ = np.linalg.lstsq(design, np.r_[y, z], rcond=None)
        pairs = np.stack([np.polyfit(x, v, 1) for v in (y, z)])
        total = np.sum(
            [(v - np.polyval(line, x)) @ (v - np.polyval(line, x)) for v, line in zip((y, z), pairs)]
        )
        f = (rss[0] - total) / (total / 20)
        close([row[3] for row in r["Parameter estimates"]], fit[[0, 2, 1, 2]], rtol=1e-8)
        close(r["Extra sum of squares"][0][1:], [1, 20, f, stats.f.sf(f, 1, 20)], rtol=1e-8)
        close(sum(row[-1] for row in r["Model comparison"]), 1.0)
        sf = tables(run("global_fit", t, equation="line", shared=["Intercept"], fixed=[None, 1]))[
            "Parameter estimates"
        ]
        self.assertEqual(sf[1][2:5], ["Fixed", 1, None])
        close(sf[0][3], np.mean(np.r_[y - x, z - x]), atol=1e-8)

    def test_absolute_sd(self):
        x = np.arange(1.0, 18.0)
        y = 3 + 2 * x + np.cos(x)
        sigma = np.sqrt(x)
        design = np.column_stack([np.ones_like(x), x]) / sigma[:, None]
        answer = np.linalg.lstsq(design, y / sigma, rcond=None)[0]
        cov = np.linalg.inv(design.T @ design)
        r = tables(
            run(
                "constrained",
                np.column_stack([x, y, sigma]).tolist(),
                equation="line",
                absolute=True,
                profile=True,
            )
        )
        for i, row in enumerate(r["Parameter estimates"]):
            close(row[3:5], [answer[i], np.sqrt(cov[i, i])])
            close(row[5:7], r["Profile intervals"][i][2:4], rtol=1e-6)
        compare = tables(
            run(
                "curve_compare",
                np.column_stack([x, y, sigma]).tolist(),
                equation="quadratic",
                secondModel="line",
                absolute=True,
            )
        )
        self.assertEqual(compare["Nested models"][0][1], 1)

    def test_robust_and_limits(self):
        t = [[i, i * 2 + 5 + (50 if i == 8 else 0.1 * (-1) ** i)] for i in range(10)]
        robust = tables(run("constrained", t, equation="line", curveLoss="huber"))["Parameter estimates"]
        self.assertLess(abs(robust[1][3] - 2), 0.1)
        self.assertIsNone(robust[1][4])
        fixed = tables(
            run(
                "formula_fit", t, formula="intercept + rate*x", fixed="5,", initial=[None, 1], upper=[None, 1.8]
            )
        )["Parameter estimates"]
        close(fixed[1][3], 1.8)
        self.assertIsNone(fixed[1][4])
        for options in [
            dict(equation="line", fixed=[1, 2]),
            dict(fixed=[1]),
            dict(curveLoss="huber", profile=True),
        ]:
            with self.assertRaises(ValueError):
                run("constrained", t, **options)

    def test_standards(self):
        t = [[i, 1 + 2 * i, z] for i, z in enumerate([4, 7, 11, 0, 9, None])]
        r = tables(run("fit_standard", t, equation="line"))
        close([row[2] for row in r["Interpolated values"][:3]], [1.5, 3, 5], atol=1e-7)
        self.assertIsNone(r["Interpolated values"][3][2])

    def test_functions(self):
        fn, names = expression("m*x^2 + c*exp(-k*x) - m")
        self.assertEqual(names, ["m", "c", "k"])
        close(fn(np.array([0, 1]), 2, 1, 1), [-1, np.exp(-1)])
        for formula in [
            "a(x)",
            "x.a",
            "unknown(x)",
            "30 * (a if b else 2)",
            "x[1]",
            "(1,2)",
            "2**(x>>2)",
            "1e999",
            "min(x)",
            "x+_y",
        ]:
            with self.assertRaises(ValueError):
                expression(formula)
        r = run("function", plotFormula="log(x)", xLow=-4, xHigh=4, steps=9)
        self.assertEqual(len(r["plots"][0]["series"][0]["points"]), 4)
        self.assertIsNone(r["tables"][0]["rows"][0][1])
        with self.assertRaises(ValueError):
            run("function", plotFormula="sqrt(x)", xLow=-5, xHigh=-1)


if __name__ == "__main__":
    unittest.main()
