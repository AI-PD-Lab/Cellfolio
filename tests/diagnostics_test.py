"""Reference cases for review, re-fitting and count distributions."""

import sys, unittest
from pathlib import Path
import numpy as np
from scipy import stats

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, close, sample
from diagnostics import rsdr, screen


def result(m, data=None, **kw):
    return {t["name"]: t["rows"] for t in run(m, data, **kw)["tables"]}


class Review(unittest.TestCase):
    def test_masking(self):
        # Rosner's data and the NIST e-Handbook example, section 1.3.5.17.3.
        # https://www.itl.nist.gov/div898/handbook/eda/section3/eda35h3.htm
        values = [
            -0.25,
            0.68,
            0.94,
            1.15,
            1.2,
            1.26,
            1.26,
            1.34,
            1.38,
            1.43,
            1.49,
            1.49,
            1.55,
            1.56,
            1.58,
            1.65,
            1.69,
            1.7,
            1.76,
            1.77,
            1.81,
            1.91,
            1.94,
            1.96,
            1.99,
            2.06,
            2.09,
            2.1,
            2.14,
            2.15,
            2.23,
            2.24,
            2.26,
            2.35,
            2.37,
            2.4,
            2.47,
            2.54,
            2.62,
            2.64,
            2.9,
            2.92,
            2.92,
            2.93,
            3.21,
            3.26,
            3.3,
            3.59,
            3.68,
            4.3,
            4.64,
            5.34,
            5.42,
            6.01,
        ]
        r = result("esd", [[v] for v in values], reviewN=10)
        seq = r["ESD sequence"]
        self.assertEqual(len(seq), 10)
        close([row[4] for row in seq[:3]], [3.118, 2.942, 3.179], atol=0.001)
        close([row[5] for row in seq[:3]], [3.158, 3.151, 3.143], atol=0.001)
        self.assertEqual([row[-1] for row in seq], ["Review"] * 3 + [""] * 7)
        self.assertEqual([row[-2] for row in seq[:3]], ["No", "No", "Yes"])

    def test_robust_scale_and_ranks(self):
        errors = np.r_[np.linspace(-1, 1, 18), 7, 8]
        s = rsdr(errors, 2)
        close(s, np.percentile(abs(errors), 68.27) * 20 / 18)
        bad, p, alpha = screen(errors, s, 2, 0.01)
        self.assertEqual(np.flatnonzero(bad).tolist(), [18, 19])
        close(p[-2:], stats.t.sf(errors[-2:] / s, 18) * 2)
        close(alpha[-2:], [0.001, 0.0005])
        self.assertEqual(sum(np.isfinite(p)), 6)

    def test_robust_columns(self):
        data = sample("rout")["rows"]
        data[0][0] = None
        t = result("rout", data)
        rows = [(v[0], v[1]) for v in t["Observations"] if v[-1]]
        self.assertEqual(rows, [("a", 6), ("a", 10), ("b", 24)])
        self.assertEqual(data[5][0], 25.0)
        self.assertIsNone(t["Copy without flagged observations"][5][0])
        self.assertEqual(t["Copy without flagged observations"][5][1], data[5][1])
        for r in t["Review by column"]:
            column = [v[2] for v in t["Observations"] if v[0] == r[0]]
            b = r[2]
            w = 1 / (1 + ((np.asarray(column) - b) / r[3]) ** 2)
            close(np.average(column, weights=w), b, atol=2e-5)

    def test_curve_flag_and_refit(self):
        for key in ["rout_curve", "rout_equation"]:
            t = result(key, reviewRefit=True)
            self.assertEqual([r[0] for r in t["Residual review"] if r[-1]], [6, 31])
            self.assertEqual(len(t["Copy without flagged observations"]), 37)
            self.assertEqual(len(t["Fit comparison"][0]), 4)
            self.assertEqual(t["Robust fit"][0][2], 36)
        data = [[i, 1 + 2 * i + float(np.sin(i)) * 0.1 + (30 if i == 12 else 0)] for i in range(50)]
        data.insert(3, [None, 0])
        t = result("rout_curve", data, equation="line", reviewRefit=True)
        self.assertEqual([r[0] for r in t["Residual review"] if r[-1]], [14])
        x, y = np.array(t["Copy without flagged observations"]).T
        close([r[-1] for r in t["Fit comparison"]], np.polyfit(x, y, 1)[::-1])

    def test_undefined(self):
        for key in ("rout", "esd"):
            with self.assertRaises(ValueError):
                run(key, [[1]] * 18)
        with self.assertRaises(ValueError):
            run("esd", [[i] for i in range(9)], reviewN=6)

    def test_multinomial(self):
        d = [["One", 12, 4], ["Two", 23, 7]]
        t = result("goodness", d, gofLabels=True, gofSimulation=True, iterations=1999, gofStatistic="log")
        close(t["Exact binomial test"][0][-1], stats.binomtest(12, 35, 4 / 11).pvalue)
        close(
            t["Goodness of fit"][0][0],
            2 * np.sum(np.array([12, 23]) * np.log(np.array([12, 23]) / (35 * np.array([4, 7]) / 11))),
        )
        n, h, p, *_ = t["Multinomial simulation"][0]
        self.assertEqual(p, (h + 1) / (n + 1))
        self.assertEqual(
            t, result("goodness", d, gofLabels=True, gofSimulation=True, iterations=1999, gofStatistic="log")
        )
        with self.assertRaises(ValueError):
            run("goodness", d + [[d[0][0], 1, 2]], gofLabels=True)


if __name__ == "__main__":
    unittest.main()
