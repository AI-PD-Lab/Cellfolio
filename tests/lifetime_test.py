"""Independent likelihood, gradient and censoring checks for lifetime models."""

import sys, unittest
from pathlib import Path
import numpy as np
from scipy import stats

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, close, sample
from lifetime import FAMILIES, likelihood
from time_events import life


def tables(m, data=None, **kw):
    return {t["name"]: t["rows"] for t in run(m, data, **kw)["tables"]}


class Lifetime(unittest.TestCase):
    def test_delayed_exponential(self):
        y = [2, 4, 9, 12, 16, 6, 14, 30]
        d = [1, 1, 1, 0, 1, 0, 1, 0]
        entry = [0, 1, 2, 1, 3, 4, 0, 7]
        expected = (sum(y) - sum(entry)) / sum(d)
        t = tables("aft", [list(row) for row in zip(y, d, entry)], aftEntry=True, aftLaw="exponential")
        close(t["Log-time coefficients"][0][1:3], [np.log(expected), 1 / np.sqrt(sum(d))])
        close(t["Time percentiles"][0][2], np.log(2) * expected)
        close([r[-1] for r in t["Predicted survival"]], 1 / expected)
        close(t["Model details"][0][8], -sum(d) * (np.log(expected) + 1))

    def test_uncensored_linear_log_time(self):
        rng = np.random.default_rng(16)
        x = rng.normal(size=135)
        y = 0.75 + x * 0.35 + rng.normal(size=len(x)) * 0.8
        data = np.c_[np.exp(y), np.ones(len(y)), x].tolist()
        s = tables("aft", data, aftLaw="lognorm", aftProfile=[0.2])
        b = np.polyfit(x, y, 1)
        close([r[1] for r in s["Log-time coefficients"]], b[::-1])
        close(s["Model details"][0][7], np.std(y - np.polyval(b, x)))
        close(s["Time ratios"][0][1], np.exp(b[0]))
        close(s["Time percentiles"][0][2], np.exp(np.polyval(b, 0.2)))

    def test_interval_likelihood_and_score(self):
        low = np.array([0, 2, 3, 4, 5, 6, 9, 12], float)
        high = np.array([2, 4, 3, 6, 5, np.inf, 12, np.inf], float)
        entry = np.array([0, 0, 1, 2, 0, 0, 4, 3], float)
        x = np.c_[np.ones(8), np.arange(8) * 0.1]
        for key in FAMILIES:
            theta = np.array([1.5, 0.4] + ([] if key == "exponential" else [np.log(0.75)]))
            fn = lambda b: likelihood(key, b, x, low, high, entry)
            value, grad = fn(theta)
            step = 1e-5
            difference = [(fn(theta + e)[0] - fn(theta - e)[0]) / (2 * step) for e in np.eye(len(theta)) * step]
            close(grad, difference, atol=2e-6)
            total = 0.0
            for l, u, t, v in zip(low, high, entry, x @ theta[:2]):
                scale = np.exp(v)
                d = {
                    "weibull": stats.weibull_min(1 / 0.75, scale=scale),
                    "exponential": stats.expon(scale=scale),
                    "lognorm": stats.lognorm(0.75, scale=scale),
                    "loglogistic": stats.fisk(1 / 0.75, scale=scale),
                }[key]
                total += np.log((d.pdf(u) if l == u else d.cdf(u) - d.cdf(l)) / d.sf(t))
            close(value, -total)

    def test_joint_models(self):
        for method in ["aft_groups", "aft_interval", "aft"]:
            for key in FAMILIES:
                t = tables(method, aftLaw=key, aftCompare=True)
                self.assertEqual(len(t["Compare families"]), 4)
                for label in {v[0] for v in t["Predicted survival"]}:
                    vals = np.array([r[1:] for r in t["Predicted survival"] if r[0] == label])
                    self.assertTrue((np.diff(vals[:, 1]) <= 1.0e-10).all())
                    self.assertTrue(np.all(vals[:, 2] <= vals[:, 1]))
                    self.assertTrue(np.all(vals[:, 1] <= vals[:, 3]))
                    self.assertGreaterEqual(vals[:, -1].min(), 0.0)
        with self.assertRaises(ValueError):
            tables("aft_interval", [[2, 1], [0, 2], [4, None], [5, 6]])

    def test_closed_and_open_intervals(self):
        intervals = [[0, 2], [0, 2], [2, 4], [4, 8], [4, 8], [4, 8], [8, None], [8, None]]
        t = tables("turnbull", intervals)
        r = t["Probability masses"]
        close([row[-2] for row in r], [0.25, 0.125, 0.375, 0.25])
        close(t["Survival envelope"][0], [0, 1, 1])
        self.assertEqual(r[-1][2], "Open tail")
        t = tables("turnbull", [[1, 4], [2, 5], [2, 3], [2, 4]])
        self.assertEqual(len(t["Probability masses"]), 1)
        self.assertEqual(t["Probability masses"][0][:2], [2, 3])

    def test_reduction_to_km(self):
        events = np.array([1, 1, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0])
        times = np.array([1, 3, 3, 5, 7, 8, 8, 9, 9, 10, 10, 12, 13])
        grid, _, _, _, surv, _ = life(times, events)
        data = [[int(v), int(v) if event else None] for v, event in zip(times, events)]
        t = tables("turnbull", data)
        for t, lo, hi in t["Survival envelope"]:
            truth = surv[grid <= t][-1] if np.any(grid <= t) else 1.0
            close([lo, hi], truth, atol=1.0e-6)


if __name__ == "__main__":
    unittest.main()
