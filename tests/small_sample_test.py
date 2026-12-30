"""Cross-check REML estimates, adjusted covariance and finite-sample tests."""

from pathlib import Path
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parent))
from designs_test import run, sample
from small_sample import RandomIntercept


class SmallSample(unittest.TestCase):
    def test_published_shoes_example(self):
        # Box, Hunter & Hunter's paired shoe wear data. Expected tests from
        # https://hojsgaard.github.io/pbkrtest/articles/a01-pbkrtest.html
        a = [13.2, 8.2, 10.9, 14.3, 10.7, 6.6, 9.5, 10.8, 8.8, 13.3]
        b = [14.0, 8.8, 11.2, 14.2, 11.8, 6.4, 9.8, 11.3, 9.3, 13.6]
        rows = [[i % 10, "AB"[i // 10], v] for i, v in enumerate(a + b)]
        for method in ["kr", "sat"]:
            f = run("mixed", rows, dfMethod=method)["Fixed effects"][0]
            close(f[1:], [11.215, 1, 9, 1, 0.008539], rtol=5e-5)
        rows[0][2], rows[11][2] = None, None
        for method, expected in [("kr", [5.9893, 1, 7.0219, 1, 0.04418]), ("sat", [6, 1, 7.01, 1, 0.0441])]:
            r = run("mixed_factorial", rows, dfMethod=method)
            f = r["Fixed effects"][0]
            close(f[1:], expected, rtol=3e-4)
            self.assertEqual(r["Variance components"][0][-2:], [10, 18])
            pair = r["Pairwise contrasts"][0]
            close([pair[8] ** 2, pair[9], pair[10], pair[11]], [f[1], f[3], f[5], f[5]])
            close(pair[6:8], stats.t.interval(0.95, pair[9], loc=pair[4], scale=pair[5]))

    def test_balanced_two_and_three_way(self):
        rows = sample("mixed_factorial")["rows"]
        ref = run("split_plot", rows)["Mixed-design ANOVA"]
        for method in ["kr", "sat"]:
            out = run("mixed_factorial", rows, dfMethod=method, compareAt="marginal", contrastFactor="all")
            for r, t in zip(out["Fixed effects"], ref):
                close(r[1:4], t[1:4], rtol=2e-6)
            close([r[-1] for r in out["Marginal means"][:2]], 30, rtol=2e-6)
            self.assertEqual(len(out["Pairwise contrasts"]), 4)
            rng = np.random.default_rng(42)
            expanded = [[*r[:-1], k, r[-1] + rng.normal()] for r in rows for k in range(2)]
            out = run("mixed_factorial", expanded[:-5], dfMethod=method, contrastSet="none")
            self.assertEqual(len(out["Fixed effects"]), 7)
            self.assertNotIn("Pairwise contrasts", out)

    def test_nested_with_reused_ids(self):
        rows = sample("nested")["rows"]
        classical = run("nested", rows)["Nested t test"][0]
        for method in ["kr", "sat"]:
            out = run("nested", rows, nestedInference=method)
            row = out["Pairwise contrasts"][0]
            close([row[8] ** 2, row[9], row[10]], [classical[4] ** 2, *classical[5:7]], rtol=2e-6)
            out = run("nested", rows[1:-2], nestedInference=method)
            self.assertEqual(out["Variance components"][0][-2:], [10, 27])
            alt = run("mixed", [[str(a) + str(b), a, t] for a, b, t in rows[1:-2]], dfMethod=method)
            close(out["Pairwise contrasts"][0][4:], alt["Pairwise contrasts"][0][4:])
        with self.assertRaisesRegex(ValueError, "equal counts"):
            run("nested", rows[:-1])

    def test_independent_dense_covariance(self):
        # Deliberately materialize the full inverse for an unbalanced
        # four-condition design. Production uses two orthogonal subspaces.
        rng = np.random.default_rng(100)
        ids = np.repeat(np.arange(16), 4)
        mask = rng.random(size=len(ids)) > 0.3
        x = np.tile(np.eye(4), (16, 1))[mask]
        ids = ids[mask]
        y = 2 * rng.normal(size=16)[ids] + rng.normal(size=len(ids))
        y += x @ np.arange(4)
        mat = np.array([np.eye(len(ids)), np.equal.outer(ids, ids).astype(float)])
        s = RandomIntercept(x, y, ids, "kr")
        v = np.array([s.residual, s.unit])

        def solve(t):
            cov = np.einsum("i,ijk->jk", v * t, mat)
            a = np.linalg.inv(cov)
            phi = np.linalg.inv(x.T @ a @ x)
            p = a - a @ x @ phi @ x.T @ a
            f = (
                2 * np.log(np.diag(np.linalg.cholesky(cov))).sum()
                - 2 * np.log(np.diag(np.linalg.cholesky(phi))).sum()
                + y @ p @ y
            ) / 2
            return f, a, phi, p

        f, a, phi, p = solve(np.ones(2))
        d = v[:, None, None] * mat
        w = np.linalg.inv([[np.trace(p @ i @ p @ j) / 2 for i in d] for j in d])
        lift = sum(w[i, j] * d[i] @ p @ d[j] for i, j in np.ndindex(2, 2))
        u = a @ x @ phi
        close(s.means, u.T @ y)
        close(s.W, w)
        close(s.cov, phi + 2 * u.T @ lift @ u)
        close(s.derivatives, u.T @ d @ u)
        eps = 2e-4
        sat = RandomIntercept(x, y, ids, "sat")
        vec = np.eye(2) * eps
        cost = lambda z: solve(1 + z)[0]
        close([(cost(vv) - cost(-vv)) / (2 * eps) for vv in vec], 0, atol=5e-6)
        h = [
            [(cost(i + j) + cost(-i - j) - cost(i - j) - cost(-i + j)) / (4 * eps**2) for i in vec] for j in vec
        ]
        close(sat.W, np.linalg.inv(h), rtol=2e-5)
        L = np.eye(4)[1:] - np.eye(4)[0]
        self.assertTrue(0.9 < s.test(L)[3] < 1)
        close(s.test(L), s.test(np.array([[2, 1, 0], [1, 1, 2], [4, 2, 1]]) @ L), rtol=2e-8)
        close(s.test(L), RandomIntercept(x, y * 0.003 + 200, ids, "kr").test(L), rtol=2e-6)

    def test_subject_specific_slopes(self):
        rows = sample("longitudinal")["rows"]
        time = np.arange(6)
        subjects = np.array([r[-1] for r in rows]).reshape(-1, len(time))
        slopes = np.polyfit(time, subjects.T, 1)[0]
        ref = stats.ttest_ind(slopes[1::2], slopes[::2])
        for method in ["kr", "sat"]:
            out = run("longitudinal", rows, randomSlope=True, dfMethod=method)
            pair = out["Pairwise contrasts"][0]
            close([pair[8], pair[9], pair[10]], [ref.statistic, 44, ref.pvalue], rtol=2e-5)
            close(out["Fixed effects"][1][-1], pair[10])
            close(out["Longitudinal trends"][0][-2], 44, rtol=2e-5)
            self.assertEqual(len(out["Population trends"]), 200)
            out = run("longitudinal", rows, randomSlope=False, dfMethod=method)
            close(out["Pairwise contrasts"][0][9], 228, rtol=2e-5)

    def test_correlated_blocks_and_singletons(self):
        from small_sample import CorrelatedEffects
        from types import SimpleNamespace

        rng = np.random.default_rng(42)
        ids = np.repeat(np.arange(12), [1, 2, 3, 4] * 3)
        z = np.column_stack((np.ones(len(ids)), rng.normal(size=len(ids))))
        x = np.column_stack((z, z * (ids % 2)[:, None]))
        y = rng.normal(size=len(ids))
        fit = SimpleNamespace(fe_params=np.zeros(4), cov_re=np.array([[2, -0.5], [-0.5, 1.5]]), scale=0.7)
        same = np.equal.outer(ids, ids).astype(float)
        v = (z @ fit.cov_re @ z.T) * same + fit.scale * np.eye(len(ids))
        a = np.linalg.inv(v)
        phi = np.linalg.inv(x.T @ a @ x)
        p = a - a @ x @ phi @ x.T @ a
        d = [np.eye(len(ids)) * fit.scale]
        for i, j in zip(*np.triu_indices(2)):
            g = np.zeros((2, 2))
            g[i, j] = g[j, i] = np.sqrt(fit.cov_re[i, i] * fit.cov_re[j, j])
            d.append(z @ g @ z.T * same)
        w = np.linalg.inv([[np.trace(p @ i @ p @ j) / 2 for i in d] for j in d])
        lift = sum(w[i, j] * d[i] @ p @ d[j] for i, j in np.ndindex(4, 4))
        u = a @ x @ phi
        s = CorrelatedEffects(x, y, ids, z, fit, "kr")
        close(s.W, w, atol=1e-10)
        close(s.cov, phi + 2 * u.T @ lift @ u, atol=1e-10)
        close(s.derivatives, u.T @ np.array(d) @ u, atol=1e-10)

    def test_guardrails(self):
        with self.assertRaisesRegex(ValueError, "restricted maximum"):
            run("mixed_factorial", estimateMethod="ml", dfMethod="kr")
        with self.assertRaisesRegex(ValueError, "effectively zero"):
            run("mixed", [[i, j, i * (1 - 2 * j)] for i in range(6) for j in (0, 1)], dfMethod="sat")
        with self.assertRaises(ValueError):
            run("nested", [[i, j, i + j] for i in range(2) for j in range(6)], nestedInference="kr")


if __name__ == "__main__":
    unittest.main()
