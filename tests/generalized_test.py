from pathlib import Path
import sys
import unittest
from numpy.testing import assert_allclose as close
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, sample


def run(name, rows=None, **opts):
    t = sample(name) if rows is None else dict(headers=list("ABCD"[: len(rows[0])]), rows=rows)
    return {t["name"]: t["rows"] for t in analyze(dict(method=name, table=t, options=opts))["tables"]}


class Generalized(unittest.TestCase):
    def test_grouped(self):
        rows = [[0, 1, 6], [1, 1, 4], [2, 5, 11], [3, 7, 9], [4, 8, 11], [5, 11, 13], [6, 9, 10]]
        obs = [[x, int(i < s)] for x, s, n in rows for i in range(n)]
        for link in ["logit", "probit", "cloglog"]:
            a = run("grouped_logit", rows, binLink=link)
            b = run("binary_link", obs, binLink=link)
            for x, y in zip(a["Model coefficients"], b["Model coefficients"]):
                close(x[1:3], y[1:3], rtol=5e-5)
                if link == "logit":
                    close(x[7], np.exp(x[1]))
        with self.assertRaises(ValueError):
            run("grouped_logit", [[0, 4, 0], *rows])

    def test_offset(self):
        rows = [
            ["A", 1, 3],
            ["B", 2, 3],
            ["A", 2, 1],
            ["B", 3, 6],
            ["A", 1, 2],
            ["B", 4, 9],
            ["A", 3, 1],
            ["B", 1, 3],
        ]
        fit = run("poisson", rows, exposure=True)
        a, b = fit["Model coefficients"]
        close(a[1], 0, atol=1e-8)
        close(np.exp(b[1]), 21 / 10)
        close(b[2], np.sqrt(1 / 7 + 1 / 21), rtol=1e-5)
        for option in ["model", "robust", "pearson"]:
            r = run("poisson", rows, exposure=True, uncertainty=option)
            close(np.sum([x[1] for x in r["Observed and fitted"]]), 28)
        with self.assertRaises(ValueError):
            run("poisson", rows + [["A", -1, 3]], exposure=True)
        with self.assertRaises(ValueError):
            run("poisson", rows + [["A", 1, 3.3]])
        with self.assertRaises(ValueError):
            run("poisson", rows, predictors="numeric")

    def test_nonlinear_scale(self):
        neg = run("negative_binomial", dispersion=0.000001)
        poi = run("poisson")
        close([r[1] for r in neg["Model coefficients"]], [r[1] for r in poi["Model coefficients"]], rtol=1e-4)
        gamma = run("gamma")
        self.assertTrue(all(r[1] > 0 for r in gamma["Predicted means"]))

    def test_ordinal(self):
        for link in ["logit", "probit"]:
            r = run("ordinal", ordinalLink=link)
            self.assertTrue(np.all(np.diff([q[2] for q in r["Thresholds"]]) > 0))
            close(np.asarray([q[2:] for q in r["Fitted probabilities"]]).sum(1), 1)

    def test_gee(self):
        rows = sample("gee")["rows"]
        data = np.asarray(rows)
        x = np.column_stack([np.ones(len(rows)), data[:, 1]])
        y = data[:, 2]
        beta = np.linalg.lstsq(x, y, rcond=None)[0]
        res = y - x @ beta
        score = np.stack([x[data[:, 0] == g].T @ res[data[:, 0] == g] for g in np.unique(data[:, 0])])
        A = np.linalg.inv(x.T @ x)
        cov = A @ score.T @ score @ A
        r = run("gee", workingCorrelation="independent")
        close([row[1] for row in r["Model coefficients"]], beta)
        close([row[2] for row in r["Model coefficients"]], np.sqrt(np.diag(cov)))


if __name__ == "__main__":
    unittest.main()
