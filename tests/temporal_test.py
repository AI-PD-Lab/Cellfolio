"""Model diagnostics, reconstruction, forecast separation and exact segmentation."""

import sys, unittest
from pathlib import Path
import numpy as np
from itertools import combinations

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, close, sample
from temporal import partition


def tables(key, data=None, **kw):
    return {t["name"]: t["rows"] for t in run(key, data, **kw)["tables"]}


class TimeSeries(unittest.TestCase):
    def test_acf_and_tests(self):
        y = np.array(sample("autocorrelation")["rows"])[:, 1]
        z = y - y.mean()
        acf = [z[:-i] @ z[i:] / (z @ z) for i in range(1, 8)]
        r = tables("autocorrelation", seriesLags=7)
        a = np.array(r["Serial dependence"])
        close(a[:, 2], acf)
        close(a[0, 5], acf[0])
        close(a[:, -2], len(z) * (len(z) + 2) * np.cumsum(np.array(acf) ** 2 / (len(z) - np.arange(1, 8))))
        self.assertEqual(len(r["Stationarity"]), 2)

    def test_reconstruct(self):
        for kind in ("mstl", "stl", "add", "mul"):
            a = np.asarray(tables("seasonal", seriesSeason=kind)["Decomposition"])
            close(a[:, 1], a[:, -1] * a[:, -2] if kind == "mul" else a[:, -1] + a[:, -2])
            close(a[:, -1], a[:, 2:-2].prod(axis=1) if kind == "mul" else a[:, 2:-2].sum(axis=1))

    def test_random_walk(self):
        data = sample("arima")["rows"]
        out = tables("arima", data, arTerms=0, arMA=0, arDiff=1)
        forecast = np.array(out["Forecast"])
        close(forecast[:, 1], data[-1][1])
        half = forecast[:, 3] - forecast[:, 1]
        close(half / half[0], np.sqrt(np.arange(1, len(forecast) + 1)), rtol=1.0e-6)
        model = tables("arima", arSeason=True)["Model"]
        self.assertEqual(model[0][1], "(1, 0, 0, 12)")

    def test_no_leakage(self):
        for key in ["arima", "arimax", "holt_winters"]:
            data = sample(key)["rows"]
            if key == "arimax":
                data = data[:-12]
            t = tables(key, data, seriesReserve=12)
            for row in data[-12:]:
                row[1] += 500
            r = tables(key, data, seriesReserve=12)
            close(np.array(t["Forecast"])[:, :4], np.array(r["Forecast"])[:, :4])
            close(t["Training fit"], r["Training fit"])
            self.assertGreater(r["Errors"][-1][-1], 400.0)

    def test_future_predictors(self):
        source = sample("arimax")["rows"]
        a = tables("arimax", source, arDiff=0, arDrift="ct")
        self.assertEqual([v[0] for v in a["Coefficients"][:3]], ["const", "Time index", "c"])
        close(a["Coefficients"][2][1], 1.6, atol=0.2)
        source[-3][1] = 4
        with self.assertRaises(ValueError):
            tables("arimax", source)
        with self.assertRaises(ValueError):
            tables("arima", arDiff=1, arDrift="c")

    def test_segmentation(self):
        a = tables("change_points")["Segments"]
        self.assertEqual([r[2] for r in a], [30, 70, 92, 120])
        rng = np.random.default_rng(42)
        x = np.cumsum(rng.uniform(0.25, 1.5, 16))
        y = rng.normal(size=len(x))
        for line in (True, False):

            def rss(edge):
                value = 0.0
                for i, j in zip(edge, edge[1:]):
                    z = x[i:j]
                    part = y[i:j]
                    fitted = np.polyval(np.polyfit(z, part, 1), z) if line else np.mean(part)
                    value += np.sum((part - fitted) ** 2)
                return value

            for number in [0, 1, 2, None]:
                penalty = 1.55
                options = [
                    [0, *v, len(y)]
                    for n in (range(5) if number is None else [number])
                    for v in combinations(range(3, len(y) - 2), n)
                    if min(np.diff([0, *v, len(y)])) >= 3
                ]
                best = min(options, key=lambda edges: rss(edges) + penalty * (len(edges) - 2))
                self.assertEqual(partition(x, y, 3, line, number, penalty), best)

    def test_robust_slope(self):
        y = [[i, i * 3 + 2 if i != 10 else 1e5] for i in range(22)]
        r = tables("sen_trend", y, trendDirection="greater")["Trend"][0]
        close(r[:4], [3.0, 3.0, 3.0, 2.0])
        self.assertLess(r[-2], 0.001)


if __name__ == "__main__":
    unittest.main()
