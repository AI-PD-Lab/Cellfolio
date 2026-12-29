"""Check noncentral limits by substitution and independent contrast designs."""

import unittest
from pathlib import Path
import sys
import itertools
from scipy import stats
import numpy as np
from numpy.testing import assert_allclose as close

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, sample


def rows(k, x=None, **kw):
    return {t["name"]: t["rows"] for t in run(k, x, **kw)["tables"]}


class Effects(unittest.TestCase):
    def test_equal_variance(self):
        z = rows("student", [[2, 1], [4, 2], [6, 3]])
        terms = z["Standardized differences"]
        t = 2 / np.sqrt(2.5 * 2 / 3)
        d = 2 / np.sqrt(2.5)
        close([r[1] for r in terms], [d, d * np.sqrt(2 / np.pi), 1, 2])
        close(stats.nct.cdf(t, 4, np.array(terms[0][2:4]) / np.sqrt(2 / 3)), [0.975, 0.025])
        self.assertEqual(terms[0][2:], terms[1][2:])

    def test_paired_and_welch(self):
        z = rows("paired", [[1, 2], [3, 5], [2, 5], [None, 5]])
        r = z["Standardized differences"][0]
        self.assertEqual(r[0], "Cohen dz")
        close(r[1], -2)
        close(stats.nct.cdf(-2 * np.sqrt(3), 2, np.array(r[2:4]) * np.sqrt(3)), [0.975, 0.025])
        w = rows("welch", [[1, 2], [2, 3], [3, 4], [4, None]])["Standardized differences"]
        self.assertEqual(w[0][-1], "Delta method")
        self.assertEqual(len(rows("one_sample", [[1], [2]])["Standardized differences"]), 1)

    def test_one_way_and_contingency(self):
        x = [[1, 3, 5], [2, 4, 6], [3, 5, 7]]
        z = rows("anova", x)["Effect sizes"][0]
        close(z[:3], [0.8, 22 / 31, 0.8])
        close(z[5], 2)
        close(stats.ncf.cdf(12, 2, 6, 9 * np.square(z[-2:])), [0.975, 0.025])
        close(np.array(z[-2:]) ** 2 / (1 + np.array(z[-2:]) ** 2), z[3:5])
        z = rows("contingency", [[5, 15], [15, 5]], yates=True)["Association strengths"]
        close([r[1] for r in z[:2]], [0.5, -0.5])
        close(stats.ncx2.cdf(10, 1, 40 * np.square(z[0][2:])), [0.975, 0.025])

    def test_incomplete_design_requires_reduced_model(self):
        x = sample("factorial")["rows"][4:]
        self.assertRaises(ValueError, run, "factorial", x)
        z = rows("factorial", x, modelTerms="main")
        self.assertEqual(len(z["Cell summaries"]), 3)
        self.assertEqual(len(z["Estimated means"]), 4)
        estimates = [r[2] for r in z["Estimated means"]]
        close(estimates[0] + estimates[3], estimates[1] + estimates[2])
        self.assertEqual(len(z["Fixed-effect estimates"]), 2)
        self.assertEqual(len(z["Model residuals"]), len(x))

    def test_four_factors(self):
        x = []
        for a, b, c, d in itertools.product(range(2), repeat=4):
            for e in [-1, 0, 1]:
                x.append([a, b, c, d, 4 * a + 2 * b - 3 * c + 4 * d + 5 * a * b + e])
        for order, size in [("all", 15), ("two", 10), ("three", 14), ("main", 4)]:
            v = rows("factorial", x, modelTerms=order, contrastFactor="fourth", compareAt="marginal")
            self.assertEqual(len(v["Factorial ANOVA"]), size + 1)
            close(v["Pairwise contrasts"][0][4], 4)
            self.assertEqual(len(v["Fixed-effect estimates"]), size)
        self.assertRaises(ValueError, run, "factorial", x, contrastFactor="fifth")


if __name__ == "__main__":
    unittest.main()
