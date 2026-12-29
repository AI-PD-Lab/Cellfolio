"""Reference examples, reversals, closed forms and invariants for count data."""

import unittest
from pathlib import Path
import sys
import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run


def results(name, x=None, **kw):
    return [t["rows"] for t in run(name, x, **kw)["tables"]]


class Counts(unittest.TestCase):
    def test_exact_direction(self):
        # Official SciPy Barnard example, groups transposed for Cellfolio's row design.
        # https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.barnard_exact.html
        x = [[7, 8], [12, 3]]
        _, tests, effects = results("two_proportions", x, alternative="less", unconditional="both")
        close(tests[0][2], 0.06406796601699)
        close(tests[2][2], 0.03407, atol=0.00001)
        close(tests[3][2], stats.boschloo_exact([[7, 12], [8, 3]], alternative="less").pvalue)
        close(effects[0][1], -100 / 3)
        close(effects[2][1], 7 / 12)
        close(effects[3][1], 21 / 96)
        _, again, inv = results("two_proportions", x[::-1], alternative="greater", unconditional="both")
        close([r[2] for r in tests], [r[2] for r in again])
        close(inv[0][2:], [-v for v in reversed(effects[0][2:])])
        for r, v in zip(inv[1:], effects[1:]):
            close(r[2:], [1 / v[3], 1 / v[2]])
        self.assertRaises(ValueError, run, "two_proportions", [[130, 50], [100, 101]], unconditional="both")

    def test_sparse(self):
        rows = [[0, 8], [6, 0]]
        _, m0, e0 = results("two_proportions", rows)
        _, m1, e1 = results("two_proportions", rows, rrCorrection="zeros")
        self.assertEqual(m0, m1)
        self.assertEqual(e0, e1[:2])
        close(e1[3][1], 0.25 / (8.5 * 6.5))
        self.assertEqual(e0[1][1], 0)
        self.assertEqual(results("two_proportions", rows[::-1])[2][1][3], "∞")
        self.assertRaises(ValueError, run, "two_proportions", [[2, 3], [0, 0]])

    def test_simulation(self):
        table = [[1, 9], [7, 3]]
        for k in ("prob", "deviance", "pearson"):
            fun = lambda: results("random_table", table, seed=12, iterations=30000, exactStatistic=k)[0][0]
            vals = fun()
            self.assertEqual(vals, fun())
            p = stats.fisher_exact(table).pvalue
            close(vals[4], p, atol=0.0035)
            self.assertEqual(vals[4], (1 + vals[3]) / 30001)
            self.assertLessEqual(vals[5], vals[4])
            self.assertGreaterEqual(vals[6], vals[4])

    def test_binomial_and_rate_intervals(self):
        rows = [[0, 10], [5, 10], [10, 10]]
        values, _, paired = results(
            "proportions", rows, fractionCI="beta", fractionLabels="control", usePercent=False
        )
        close(values[0][3:], [0, 0, 1 - 0.025**0.1])
        close(values[2][3:], [1, 0.025**0.1, 1])
        close(values[1][3], 0.5)
        self.assertEqual(len(paired), 2)
        close(paired[1][3], 2 / 184756)
        rates, pairs = results(
            "poisson_rates", [[0, 5], [2, 5], [1, 10]], fractionLabels="all", incidenceScale=1
        )
        close(rates[0][4:], [0, -np.log(0.025) / 5])
        close(pairs[0][2], 0)
        close(pairs[-1][2], 4)
        rates, pairs = results("poisson_rates", [[0, 100], [0, 10], [1, 10]], fractionLabels="control")
        self.assertIsNone(pairs[0][2])
        self.assertEqual(pairs[0][5], 1)
        self.assertEqual(pairs[1][2], "∞")
        self.assertRaises(ValueError, run, "proportions", [[11, 10]])
        self.assertRaises(ValueError, run, "poisson_rates", [[0, 0]])
        self.assertRaises(ValueError, run, "proportions", [[1.5, 4]])

    def test_ordinal(self):
        x = [[2, 10], [5, 10], [8, 10]]
        z = results("proportions_trend", x, alternative="greater")[0][0]
        close(z[0], 6 / np.sqrt(5))
        close(z[3], stats.norm.sf(z[0]))
        close(results("proportions_trend", x[::-1], alternative="less")[0][0][3], z[3])

    def test_mantel_haenszel(self):
        x = [[4, 7, 5, 8], [5, 11, 9, 10], [7, 3, 1, 7]]
        stat = results("stratified_counts", x)[0][0]
        t = np.array(x)
        n = t.sum(1)
        theta = sum(t[:, 0] * t[:, 3] / n) / sum(t[:, 1] * t[:, 2] / n)
        r = t[:, 0] + t[:, 1]
        c = t[:, 0] + t[:, 2]
        var = r * (n - r) * c * (n - c) / (n * n * (n - 1))
        chi = np.sum(t[:, 0] - c * r / n) ** 2 / np.sum(var)
        close([stat[1], stat[4]], [theta, chi])
        pooled, homog, _ = results("stratified_counts", [[1, 2, 2, 1], [2, 1, 1, 2]])
        close(pooled[0][1], 1)
        close(homog[0][0], 4 / 3)

    def test_matched(self):
        vals = [[1, 1, 0], [1, 0, 0], [1, 0, 0], [1, 1, 1], [0, 1, 0]]
        y = np.array(vals)
        stat, _, pair = results("paired_binary", vals, fractionLabels="all")
        q = 2 * (3 * (y.sum(0) ** 2).sum() - y.sum() ** 2) / (3 * y.sum() - (y.sum(1) ** 2).sum())
        close(stat[0][1], q)
        self.assertEqual(pair[0][2:4], [2, 1])
        self.assertEqual(pair[1][4], 0.25)
        self.assertRaises(ValueError, run, "paired_binary", [[0, 0, 0], [1, 1, 1], [1, 1, 1]])
        sym = results("square_counts", [[12, 3], [7, 9]])[0]
        close([r[1] for r in sym], [1.6, 1.6])

    def test_correspondence(self):
        x = [[3, 1, 25], [8, 9, 19], [15, 31, 9]]
        inertia, stats0, rows, rowc, _, cols, colc, _ = results("correspondence", x)
        close([s[3] for s in inertia], 100 * np.array([r[2] for r in inertia]) / stats0[0][3])
        close(stats0[0][3] * np.sum(x), stats.chi2_contingency(x)[0])
        for c in (colc, rowc):
            close(np.array([r[1:] for r in c]).sum(0), [1, 1])
        for m in (rows, cols):
            close(np.average([r[2:] for r in m], weights=[r[1] for r in m], axis=0), [0, 0], atol=1e-14)
        self.assertRaises(ValueError, run, "correspondence", [[1, 1], [2, 2]])


if __name__ == "__main__":
    unittest.main()
