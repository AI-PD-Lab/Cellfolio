"""Independent repeated-contrast checks with statsmodels and the sample covariance."""

import sys
import unittest
from pathlib import Path

import numpy as np
import statsmodels.api as sm
from numpy.testing import assert_allclose as close
from scipy import stats
from statsmodels.multivariate.manova import MANOVA

sys.path.insert(0, str(Path(__file__).parent.resolve().parent / "science"))
from catalog import analyze, sample


def compare(method, values):
    table = {"headers": list("SABVWXYZQ"[: len(values[0])]), "rows": values}
    return {t["name"]: t["rows"] for t in analyze({"method": method, "table": table})["tables"]}


def unbalanced():
    rng = np.random.default_rng(1977)
    values = []
    design = []
    rows = []
    for i in range(2):
        for j in range(3):
            for _ in range(7 + i * 2 - j):
                y = rng.multivariate_normal(
                    [3, 5, 6, 9],
                    np.array(
                        [[2, 1.4, 0.6, 0.1], [1.4, 2, 0.8, 0.2], [0.6, 0.8, 1, 0.1], [0.1, 0.2, 0.1, 0.7]]
                    ),
                )
                y += np.array([j, i, i * j, -i])
                values.append(y)
                a, b, c = 1 - 2 * i, int(j == 0) - int(j == 2), int(j == 1) - int(j == 2)
                design.append([1, a, b, c, a * b, a * c])
                rows.extend([[len(values), i, j, k, float(x)] for k, x in enumerate(y)])
    return rows, np.array(design), np.array(values)


class Repeated(unittest.TestCase):
    def test_between_and_within(self):
        rows, X, Y = unbalanced()
        out = compare("crossed_split", rows)
        aov = {r[0]: r[1:] for r in out["Mixed-design ANOVA"]}
        base = sm.OLS(Y.mean(1), X).fit()
        n = len(Y) - 6
        sets = {"A": [1], "B": [2, 3], "A × B": [4, 5]}
        for key, idx in sets.items():
            ref = base.f_test(np.eye(6)[idx])
            close(aov[key][:4], [ref.fvalue, ref.df_num, ref.df_denom, ref.pvalue], rtol=1e-8)
        m = MANOVA(np.diff(Y, axis=1), X)
        tables = {r[0]: r[1:] for r in out["Multivariate repeated measures"]}
        residual = Y - X @ np.linalg.lstsq(X, Y, rcond=None)[0]
        error = residual - residual.mean(1, keepdims=True)
        for key, idx in {"V": [0], **{key + " × V": v for key, v in sets.items()}}.items():
            ref = m.mv_test([(key, np.eye(6)[idx])]).results[key]["stat"].loc["Pillai's trace"]
            close(tables[key], ref.to_numpy(float), rtol=1e-8)
            reduced = np.delete(X, idx, axis=1)
            rem = Y - reduced @ np.linalg.lstsq(reduced, Y, rcond=None)[0]
            ss = np.sum((rem - rem.mean(1, keepdims=True)) ** 2) - np.sum(error**2)
            f = (ss / len(idx)) / (np.sum(error**2) / n)
            close(aov[key][:3], [f, len(idx) * 3, 3 * n], rtol=1e-8)
        self.assertEqual(len(aov), 7)
        self.assertEqual(sum(r[2] for r in out["Subject groups"]), len(Y))

    def test_diagnostics(self):
        _, _, Y = unbalanced()
        n, r = len(Y) - 1, Y.shape[1] - 1
        table = compare("repeated", Y.tolist())
        v = np.cov(Y - Y.mean(1, keepdims=True), rowvar=False)
        eig = np.linalg.eigvalsh(v)[1:]
        gg = eig.sum() ** 2 / (r * np.trace(v @ v))
        hf = min(1.0, ((n + 1) * r * gg - 2) / (r * (n - r * gg)))
        w = np.prod(eig) / (eig.mean() ** r)
        chi = -(n - (2 * r * r + r + 2) / (6 * r)) * np.log(w)
        close(table["Sphericity"][0][1:10], [r, n, 1 / r, gg, hf, w, chi, 5, stats.chi2.sf(chi, 5)])
        f = table["Within-subject ANOVA"][0][4]
        close(
            table["Huynh–Feldt and lower bound"][0][1:],
            [f, hf, hf * r, hf * r * n, stats.f.sf(f, hf * r, hf * r * n), 1, n, stats.f.sf(f, 1, n)],
        )
        model = MANOVA(np.diff(Y, axis=1), np.ones((len(Y), 1)))
        ref = model.mv_test([("constant", np.eye(1))]).results["constant"]["stat"].loc["Pillai's trace"]
        close(table["Multivariate repeated measures"][0][1:], ref.to_numpy(float), rtol=1e-7)

    def test_singular_and_two_conditions(self):
        y = np.random.default_rng(521).normal(size=(4, 6))
        for values in [y, np.column_stack([y[:, :2], y[:, 0] - y[:, 1], y[:, 1]])]:
            result = compare("repeated", values.tolist())
            self.assertIsNone(result["Sphericity"][0][6])
            self.assertNotIn("Multivariate repeated measures", result)
            self.assertGreater(result["Greenhouse–Geisser"][0][0], 0)
        result = compare("repeated", y[:, :2].tolist())
        self.assertEqual(result["Sphericity"][0][3:6], [1, 1, 1])
        self.assertNotIn("Huynh–Feldt and lower bound", result)
        close(result["Within-subject ANOVA"][0][4], stats.ttest_rel(*y[:, :2].T).statistic ** 2)

    def test_bad_assignments(self):
        rows = sample("crossed_split")["rows"]
        for bad in [
            rows[1:],
            [r for r in rows if r[1:3] != rows[0][1:3]],
            [rows[0], *rows[2:], rows[0]],
            [[rows[-1][0], *r[1:]] if r[0] == rows[0][0] else r for r in rows],
        ]:
            with self.assertRaises(ValueError):
                compare("crossed_split", bad)


if __name__ == "__main__":
    unittest.main()
