"""Cross-check estimates and joint uncertainty against a separate OLS design."""

from pathlib import Path
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats
from statsmodels.stats.multitest import multipletests

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, analysis_catalog, sample
from curve_readings import LEVELS, level
from regression import equation

x = np.arange(16.0)
ys = np.array([i + 1.1 * x for i in [1, 3, 7]]) + np.random.default_rng(42).normal(0, 0.35, (3, len(x)))
table = dict(headers=["X", "A", "B", "C"], rows=np.column_stack([x, ys.T]).tolist())
targets = [
    dict(kind="response", value=2),
    dict(kind="slope", value=4),
    dict(kind="parameter", formula="Slope"),
    dict(kind="inverse", value=9),
    {"kind": "area", "from": 0, "to": 4},
]


def values(
    *items, method="global_fit", data=table, compare="pairs", contrast="difference", adjust="holm", **opts
):
    options = dict(equation="line", shared=["Slope"]) if method == "global_fit" else {}
    options.update(opts)
    options["curveReadings"] = dict(targets=list(items), compare=compare, contrast=contrast, adjust=adjust)
    result = analyze(dict(method=method, table=data, options=options))
    t = {t["name"]: t["rows"] for t in result["tables"]}
    return t.get("Derived values", []), t.get("Derived comparisons", [])


n = len(x)
X = np.column_stack([np.repeat(np.eye(3), n, axis=0), np.tile(x, 3)])
beta = np.linalg.lstsq(X, ys.ravel(), rcond=None)[0]
df = len(X) - X.shape[1]
vcov = np.linalg.inv(X.T @ X) * np.sum((ys.ravel() - X @ beta) ** 2) / df
critical = stats.t.ppf(0.975, df)


def expected(f, g):
    se = float((g @ vcov @ g) ** 0.5)
    return [f, se, f - critical * se, f + critical * se]


def direct(k, i):
    g = np.eye(4)[i]
    if k == 0:
        g[-1] = 2
    if k in [1, 2]:
        g = np.eye(4)[-1]
    if k == 3:
        z = (9 - beta[i]) / beta[-1]
        g[i] = -1 / beta[-1]
        g[-1] = -z / beta[-1]
        return z, g
    if k == 4:
        g[i] = 4
        g[-1] = 8
    return g @ beta, g


class Readings(unittest.TestCase):
    def test_covariance(self):
        rows, tests = values(*targets)
        self.assertEqual(len(rows), 15)
        self.assertEqual(len(tests), 15)
        valid = []
        for k in range(5):
            for i in range(3):
                row = rows[3 * k + i]
                close(row[2:6], expected(*direct(k, i)), rtol=3e-7)
                self.assertEqual(row[-1], "OK")
            for j, (a, b) in enumerate([(0, 1), (0, 2), (1, 2)]):
                r = tests[3 * k + j]
                self.assertEqual(r[1:3], ["ABC"[b], "ABC"[a]])
                if k in (1, 2):
                    self.assertEqual(r[3:], [0, None, None, None, None, None, "No independent uncertainty"])
                    continue
                x1, g1 = direct(k, a)
                x2, g2 = direct(k, b)
                e = expected(x2 - x1, g2 - g1)
                close(r[3:7], e, rtol=3e-7)
                close(r[7], stats.t.sf(abs(e[0] / e[1]), df) * 2, rtol=3e-6, atol=1e-35)
                valid.append(r)
        close([v[8] for v in valid], multipletests([v[7] for v in valid], method="holm")[1])

    def test_log_ratio(self):
        _, tests = values(targets[0], contrast="ratio", compare="first", adjust="bonferroni")
        self.assertEqual(len(tests), 2)
        f, g = direct(0, 0)
        for i, r in enumerate(tests):
            f2, g2 = direct(0, i + 1)
            z, se, lo, hi = expected(np.log(f2 / f), g2 / f2 - g / f)
            close(r[3:7], [np.exp(z), se, np.exp(lo), np.exp(hi)], rtol=3e-7)
            close(r[8], min(1, r[7] * 2))
        _, tests = values(dict(kind="parameter", formula="-Intercept"), contrast="ratio")
        self.assertTrue(all("positive" in t[-1] for t in tests))

    def test_levels(self):
        gallery = analysis_catalog()["curveGallery"]
        xx = np.linspace(0.05, 8, 90)
        frac = np.array([0.01, 0.1, 0.5, 0.9, 0.99])
        for key in LEVELS:
            with self.subTest(key=key):
                b = gallery[key]["example"]
                fn, _, _, _ = equation(key, xx, xx)
                xx2 = np.array([level(key, b, f) for f in frac])
                self.assertTrue((np.diff(xx2) > 0).all())
                start, end = b[:2]
                if key in ["exp_zero", "hill3", "saturation", "weibull"]:
                    start, end = 0, b[0]
                if key == "hill_drop":
                    start, end = b[0], 0
                if key == "hill_unit":
                    start, end = 0, 100
                if key == "saturation_offset":
                    end += start
                close(fn(xx2, *b), start + (end - start) * frac, rtol=1e-11, atol=1e-10)
        with self.assertRaisesRegex(ValueError, "transition"):
            level("exp_rise", [4, 4, 0.7], 0.5)

    def test_expressions_and_status(self):
        items = [
            dict(kind="level", value=50),
            dict(kind="slope", value=1),
            dict(kind="parameter", formula="ln(2)/k"),
            dict(kind="level", value=99.99),
        ]
        rows, _ = values(*items, data=sample("global_fit"), shared=["Start", "Plateau"], equation="exp_decay")
        close(np.array([r[2:6] for r in rows[:2]]), np.array([r[2:6] for r in rows[4:6]]))
        self.assertEqual(rows[-1][-1], "Extrapolated")
        self.assertTrue(all(t[-1] == "OK" for t in rows[:6]))

    def test_fixed_robust(self):
        rows, tests = values(targets[0], targets[1], fixed=[None, 1.1])
        self.assertTrue(all(t[2] == 1.1 and t[3] is None for t in rows[3:]))
        self.assertTrue(all(t[8] is None for t in tests[3:]))
        rows, tests = values(targets[0], curveLoss="huber")
        self.assertTrue(all(r[-1] == "Point estimate only" for r in rows))
        self.assertTrue(all(r[-1] == "No covariance" for r in tests))

    def test_nonmonotone_and_bounds(self):
        data = {"headers": ["X", "Y"], "rows": np.column_stack([x, (x - 7) ** 2]).tolist()}
        rows, _ = values(
            targets[3],
            dict(kind="slope", value=7),
            dict(kind="response", value=-1),
            dict(kind="slope", value=0),
            {"kind": "area", "from": -1, "to": 5},
            method="constrained",
            equation="quadratic",
            compare="none",
            data=data,
        )
        self.assertIn("not monotone", rows[0][-1])
        close(rows[1][2], 0, atol=1e-9)
        self.assertTrue(all(r[2] is None for r in rows[2:]))
        r, tests = values(dict(kind="inverse", value=3))
        self.assertEqual(r[2][-1], "Outside fitted Y range")
        self.assertEqual(tests[-1][-1], "Missing estimate")

    def test_formula(self):
        rows, _ = values(
            dict(kind="slope", value=3),
            dict(kind="parameter", formula="c+2*m"),
            method="formula_fit",
            formula="c + m*x",
            initial=[1, 1],
            compare="none",
            data={"headers": ["X", "Y"], "rows": np.column_stack([x, ys[0]]).tolist()},
        )
        m, c = np.polyfit(x, ys[0], 1)
        close([r[2] for r in rows], [m, c + 2 * m], rtol=1e-7)

    def test_bounds_and_validation(self):
        for bad in [
            dict(kind="unknown"),
            dict(kind="level", value=0),
            dict(kind="response", value=0, extra=True),
            {"kind": "area", "from": 1, "to": -1},
            dict(kind="parameter", formula="x*Slope"),
            dict(kind="parameter", formula="SLOPE"),
            dict(kind="parameter", formula="1"),
            dict(kind="parameter", formula='__import__("os")'),
        ]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                values(bad)
        with self.assertRaisesRegex(ValueError, "distinct"):
            values(targets[0], targets[0])
        with self.assertRaisesRegex(ValueError, "12 derived"):
            values(*([targets[0]] * 13))


if __name__ == "__main__":
    unittest.main()
