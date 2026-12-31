"""Competing risk reference curves and independently computed uncertainty."""

from pathlib import Path
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats
from statsmodels.duration.survfunc import CumIncidenceRight

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, sample
from incidence import gray_components, gray


def run(rows=None, **options):
    t = sample("competing") if rows is None else dict(headers=list("ABCDEFGH"[: len(rows[0])]), rows=rows)
    result = analyze(dict(method="competing", table=t, options=options))
    return {t["name"]: t["rows"] for t in result["tables"]}, result["plots"]


class Incidence(unittest.TestCase):
    def test_increments(self):
        rows = [[1, 1], [1, 0], [2, 2], [4, 1], [4, 2]]
        tables, _ = run(rows)
        first = tables["Incidence intervals"]

        def weighted(w):
            out = []
            for j in [1, 2]:
                f = 0.0
                s = 1.0
                for t in [1, 2, 4]:
                    m = sum(v for (u, e), v in zip(rows, w) if u >= t)
                    f += s * sum(v for (u, e), v in zip(rows, w) if u == t and e == j) / m
                    s *= 1 - sum(v for (u, e), v in zip(rows, w) if u == t and e > 0) / m
                    out.append(f)
            return np.array(out)

        h = 1e-5
        influence = np.array([(weighted(1 + w * h) - weighted(1 - w * h)) / (2 * h) for w in np.eye(5)])
        close([r[3] for r in first], weighted(np.ones(5)))
        close([r[4] for r in first], np.linalg.norm(influence, axis=0))
        self.assertTrue(all(0 <= r[5] <= r[3] <= r[6] <= 1 for r in first))

    def test_estimates_and_derivatives(self):
        rng = np.random.default_rng(42)
        times = np.r_[rng.integers(1, 63, 200), 70]
        events = np.r_[rng.integers(0, 4, 200), 0]
        ref = CumIncidenceRight(times, events)
        t, _ = run(np.column_stack([times, events]).tolist())
        for j in range(1, 4):
            rows = [r for r in t["Incidence intervals"] if r[1] == j]
            close([r[3] for r in rows], ref.cinc[j - 1])
            close([r[4] for r in rows], ref.cinc_se[j - 1])

    def test_mass_and_selection(self):
        for target in [0, 2]:
            t, p = run(cifCause=target, stateCharts=True, curveCI=True, censorTicks=False)
            for graph in p[1:]:
                self.assertEqual(len(graph["series"]), 3)
                for parts in zip(*[curve["points"] for curve in graph["series"]]):
                    close(sum(r[3] for r in parts), 1)
                    close([r[1] - r[2] for r in parts], [r[3] for r in parts], atol=1e-12)
                    close(parts[0][2], 0)
                    close(parts[-1][1], 1)
            self.assertEqual(p[0]["series"][0]["shape"], "band")
            self.assertEqual(len(p[0]["series"]), 2 if target else 4)
            self.assertIn("Aalen–Johansen estimates", t)

    def test_gray_single_failure_time(self):
        # At a single tied event time the score is the usual count minus
        # its risk-set expectation and the covariance is hypergeometric.
        g = np.repeat(list("ABC"), [9, 15, 12])
        t = np.ones(len(g))
        d = np.zeros(len(g))
        d[[0, 1, 11, 14, 24, 25, 26]] = 1
        d[[6, 9, 10, 20, 35]] = 2
        n = np.array([9.0, 15.0, 12.0])
        e = np.array([2, 2, 3])
        p = n / n.sum()
        v = (np.diag(p) - np.outer(p, p)) * 7 * (36 - 7) / (36 - 1)
        u = e - p * 7
        out, cov = gray_components(t, d, g, list("ABC"), 1)
        close(out, u)
        close(cov, v)
        chi, df, pval = gray(t, d, g, list("ABC"), 1)
        close(chi, u @ np.linalg.pinv(v) @ u)
        self.assertEqual(df, 2)
        close(pval, stats.chi2.sf(chi, 2))

    def test_gray_and_strata(self):
        t, p = run(grayTest="pairs", stateCharts=True, grayPower=1)
        self.assertEqual(len(t["Gray’s test"]), 2)
        self.assertNotIn("Pairwise Gray’s tests", t)
        reversed, _ = run(grayTest="global", grayPower=1, levelOrder={"2": ["B"]})
        close(t["Gray’s test"], reversed["Gray’s test"])
        rows = []
        for i in range(4):
            for time, e, g in sample("competing")["rows"]:
                rows.append([time + i, e, i, g])
        strata, _ = run(rows, grayTest="global", grayPower=1, grayStrata=True)
        for j in range(2):
            close(strata["Gray’s test"][j][1], 4 * t["Gray’s test"][j][1])
        rng = np.random.default_rng(49)
        g = np.arange(3600) % 3
        d = rng.integers(0, 4, len(g))
        times = np.linspace(0, 3, len(g))
        u, v = gray_components(times, d, g, [0, 1, 2], 1, 0.5)
        close(sum(u), 0, atol=1e-9)
        close(v.sum(0), 0, atol=1e-9)
        # Check relabeling across reverse-integration blocks.
        close(gray(times, d, g, [2, 0, 1], 1, 0.5), gray(times, d, g, [1, 0, 2], 1, 0.5))
        self.assertGreaterEqual(np.min(np.linalg.eigvalsh(v)), -1e-10)

    def test_time_comparisons(self):
        rows = []
        for g, n in zip("ABC", [2, 3, 4]):
            rows.extend([[1, 1, g]] * n + [[2, 2, g]] * (6 - n) + [[4, 0, g]] * 4)
        t, p = run(
            rows,
            cifCause=1,
            grayTest="pairs",
            incidenceTimes="0,1,2,6",
            cifCompare="first",
            adjust="bonferroni",
        )
        self.assertEqual(len(t["Pairwise Gray’s tests"]), 3)
        out = t["Incidence differences"]
        self.assertEqual(len(out), 8)
        self.assertIsNone(out[0][-2])
        self.assertIsNone(out[-1][4])
        first = out[2]
        se = np.sqrt((0.2 * 0.8 + 0.3 * 0.7) / 10)
        close(first[4:6], [0.1, se])
        close(first[-2], 2 * stats.norm.sf(0.1 / se))
        close(first[-1], min(1, first[-2] * 4))
        self.assertEqual(len(p[-1]["series"][0]["points"]), 4)
        self.assertEqual(len(p[-1]["series"][1]["points"]), 2)
        self.assertEqual(p[-1]["series"][1]["name"], "Estimate only")
        self.assertEqual(p[-1]["title"], "Incidence differences")
        for options in [
            dict(grayStrata=True),
            dict(cifCause=5),
            dict(cifCompare="all"),
            dict(incidenceTimes=[1, 1]),
        ]:
            with self.assertRaises(ValueError):
                run(**options)


if __name__ == "__main__":
    unittest.main()
