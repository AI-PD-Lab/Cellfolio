"""Independent coefficient, contrast and grouped resampling calculations."""

import math
import sys
import unittest
from pathlib import Path

import numpy as np
import statsmodels.api as sm
from numpy.testing import assert_allclose as close
from scipy import stats

sys.path.insert(0, str(Path(__file__).parent.resolve().parent / "science"))
from catalog import analyze, sample


def run(name, rows, **options):
    out = analyze(
        {"method": name, "table": {"headers": list("ABCDE"[: len(rows[0])]), "rows": rows}, "options": options}
    )
    return {t["name"]: t["rows"] for t in out["tables"]}


def fixture():
    x, y, z, u, v = np.random.default_rng(77).normal(size=(5, 83))
    return np.column_stack([x, x * 0.7 + y, z + y * 0.3, u - 0.2 * x, v * 0.3 + u])


class Associations(unittest.TestCase):
    def test_partial(self):
        rows = fixture()
        for mode in ["pearson", "spearman"]:
            out = run("partial_corr", rows.tolist(), partialType=mode)
            data = rows if mode == "pearson" else stats.rankdata(rows, axis=0)
            x, y = data[:, :2].T
            controls = sm.add_constant(data[:, 2:])
            full = sm.OLS(y, np.column_stack([controls, x])).fit()
            reduced = sm.OLS(y, controls).fit()
            r = stats.pearsonr(sm.OLS(x, controls).fit().resid, reduced.resid).statistic
            actual = out["Adjusted association"][0]
            close(
                [actual[0], actual[1], actual[2], *actual[5:]],
                [len(x), 3, r, full.tvalues[-1], len(x) - 5, full.pvalues[-1]],
            )
            close(out["Unique contribution"][0][3], full.rsquared - reduced.rsquared)
            result = run("partial_matrix", rows.tolist(), partialType=mode)
            mat = np.array([r[1:] for r in result["Partial correlations"]])
            for i, j in zip(*np.triu_indices(5, k=1)):
                rest = sm.add_constant(np.delete(data, [i, j], axis=1))
                u, v = [sm.OLS(data[:, k], rest).fit().resid for k in (i, j)]
                close(mat[i, j], stats.pearsonr(u, v).statistic)

    def test_repeated(self):
        data = sample("repeated_corr")["rows"]
        out = run("repeated_corr", data, seed=5, subjectDraws=300)
        labels = list(dict.fromkeys(r[0] for r in data))
        k = len(labels)
        key = np.array([labels.index(r[0]) for r in data])
        x, y = np.array([r[1:] for r in data]).T
        X = np.eye(k)[key]
        pooled = sm.OLS(y, np.column_stack([X, x])).fit()
        separate = sm.OLS(y, np.column_stack([X, X * x[:, None]])).fit()
        ref = separate.compare_f_test(pooled)
        close(out["Common slope check"][0], [ref[0], ref[2], separate.df_resid, ref[1]])
        close(
            out["Within-subject correlation"][0][3:], [pooled.tvalues[-1], pooled.df_resid, pooled.pvalues[-1]]
        )
        close(
            out["Shared slope"][0],
            [pooled.params[-1], pooled.bse[-1], *pooled.conf_int()[-1], np.sqrt(pooled.scale)],
        )
        self.assertLess(out["Between-subject means"][0][1], 0)
        self.assertGreater(out["Within-subject correlation"][0][2], 0.5)
        groups = [np.column_stack([x[key == i], y[key == i]]) for i in range(k)]
        centered = [g - g.mean(0) for g in groups]
        reps = []
        for keys in np.random.default_rng(5).integers(0, k, (300, k)):
            boot = np.concatenate([centered[j] for j in keys], axis=0)
            reps.append(np.corrcoef(boot.T)[0, 1])
        close(out["Subject bootstrap"][0][1:3], np.quantile(reps, [0.025, 0.975]))

    def test_matched_comparisons(self):
        data = fixture()
        out = run("compare_corr", data[:, :3].tolist())
        n = len(data)
        C = np.corrcoef(data.T)
        r, s, h = C[0, 1], C[0, 2], C[1, 2]
        det = 1 + 2 * r * s * h - r * r - s * s - h * h
        expected = (r - s) * math.sqrt(
            (n - 1) * (1 + h) / (2 * (n - 1) * det / (n - 3) + (r + s) ** 2 / 4 * (1 - h) ** 3)
        )
        close(out["Equality of correlations"][0][1:], [expected, n - 3, 2 * stats.t.sf(abs(expected), n - 3)])
        c = (h * (1 - r * r - s * s) - 0.5 * r * s * (1 - r * r - s * s - h * h)) / ((1 - r * r) * (1 - s * s))
        close(out["Difference in correlations"][0][-1], c)
        out = run("compare_corr", data[:, :4].tolist(), corrDesign="matched")
        a, b, d, e = C[0, 2], C[0, 3], C[1, 2], C[1, 3]
        s = C[2, 3]
        c = (
            0.5 * r * s * (a * a + b * b + d * d + e * e)
            + a * e
            + b * d
            - r * (a * b + d * e)
            - s * (a * d + b * e)
        ) / ((1 - r * r) * (1 - s * s))
        close(out["Difference in correlations"][0][-1], c)
        z = (np.arctanh(r) - np.arctanh(s)) * math.sqrt((n - 3) / (2 * (1 - c)))
        close(out["Equality of correlations"][0][1], z)

    def test_independent_comparison(self):
        data = fixture()[:, :4]
        rows = data.tolist()
        for j in range(10):
            rows[j][3] = None
        out = run("compare_corr", rows, corrDesign="separate")
        A, B = stats.pearsonr(*data[:, :2].T), stats.pearsonr(*data[10:, 2:].T)
        r, s = A.statistic, B.statistic
        lo1, hi1 = A.confidence_interval()
        lo2, hi2 = B.confidence_interval()
        close(
            out["Difference in correlations"][0][2:],
            [r - s, r - s - math.hypot(r - lo1, hi2 - s), r - s + math.hypot(hi1 - r, s - lo2), 0],
        )
        close(out["Equality of correlations"][0][1], (np.arctanh(r) - np.arctanh(s)) / np.sqrt(1 / 80 + 1 / 70))

    def test_invalid(self):
        for name in ["partial_corr", "partial_matrix", "compare_corr", "repeated_corr"]:
            with self.assertRaises(ValueError):
                run(name, [[i, i, i] for i in range(10)])
        with self.assertRaises(ValueError):
            run("compare_corr", fixture()[:, :3].tolist(), corrDesign="matched")
        with self.assertRaises(ValueError):
            run("repeated_corr", sample("repeated_corr")["rows"], subjectDraws=2)


if __name__ == "__main__":
    unittest.main()
