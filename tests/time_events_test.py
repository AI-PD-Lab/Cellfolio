from pathlib import Path
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, sample


def run(name, rows=None, **opts):
    t = sample(name) if rows is None else dict(headers=list("ABCDE"[: len(rows[0])]), rows=rows)
    result = analyze(dict(method=name, table=t, options=opts))
    return {t["name"]: t["rows"] for t in result["tables"]}, result["plots"]


class Times(unittest.TestCase):
    def test_combine_factors_without_label_collisions(self):
        rows = [
            [t, event, a, b]
            for a, b in [("A · B", "C"), ("A", "B · C"), ("A", "D")]
            for t, event in [(1, 1), (3, 0), (4, 1), (6, 0)]
        ]
        for key in ("survival", "rmst", "competing"):
            t, plots = run(key, rows, pairSurvival=True) if key == "survival" else run(key, rows)
            self.assertEqual(len(t["Group definitions"]), 3)
            self.assertEqual(len(set(row[0] for row in t["Group definitions"])), 3)
            self.assertEqual([row[1] for row in t["Group definitions"]], [4, 4, 4])
            if key == "survival":
                self.assertEqual(len(plots[0]["risk"]), 3)
                self.assertEqual(len(next(v for k, v in t.items() if k.startswith("Pairwise "))), 3)

    def test_curves(self):
        rows = [[1, 1], [2, 1], [2, 0], [4, 1]]
        t, plots = run("survival", rows, curveCI=True)
        s = plots[0]["series"][0]
        self.assertEqual(s["shape"], "band")
        close(np.array(s["points"])[:, :2], [[0, 1], [1, 1], [1, 0.75], [2, 0.75], [2, 0.5], [4, 0.5], [4, 0]])
        close(plots[0]["risk"][0]["points"], [[1, 4, 1, 0], [2, 3, 1, 1], [4, 1, 1, 0]])
        t, plots = run("survival", rows, eventView="nelson", censorTicks=False)
        close([r[2] for r in t["Nelson–Aalen"]], np.cumsum([1 / 4, 1 / 3, 1]))
        self.assertEqual(len(plots[0]["series"]), 1)
        close(
            run("survival", rows, eventView="event")[1][0]["series"][0]["points"],
            [[0, 0], [1, 0.25], [2, 0.5], [4, 1]],
        )
        null = run("survival", [[0, 0], [0, 0]])
        self.assertEqual(len(null[0]["Number at risk"][0]), 2)

    def test_restricted(self):
        # Without censoring the restricted mean is the sample mean of min(T,tau).
        data = [[1, 1], [2, 1], [3, 1], [4, 1]]
        for k in [1.5, 2.0, 3.2, 4.0]:
            xs = np.minimum(np.arange(1, 5), k)
            t, _ = run("rmst", data, tau=k)
            close(t["Restricted means"][0][3:5], [xs.mean(), xs.std() / 2])
        t, _ = run("rmst", [[1, 1], [2, 1], [2, 0], [4, 1]], tau=4)
        close(t["Restricted means"][0][3:5], [1 + 0.75 + 1, np.sqrt(1.75**2 / 12 + 1 / 6)])
        with self.assertRaises(ValueError):
            run("rmst", data, tau=5)
        two = [[i, d, "A"] for i, d in data] + [[i + 1, d, "B"] for i, d in data]
        t, _ = run("rmst", two)
        close(t["RMST differences"][0][2], -0.75)
        close(t["RMST differences"][0][-2], t["RMST differences"][0][-1])

    def test_competing(self):
        data = [[1, 1], [1, 0], [2, 2], [4, 1], [4, 2]]
        t, _ = run("competing", data)
        rows = t["Aalen–Johansen estimates"]
        close([row[-1] for row in rows[:3]], [1 / 5, 1 / 5, 1 / 5 + 4 / 15])
        close([row[-1] for row in rows[3:]], [0, 4 / 15, 8 / 15])
        for a, b in zip(rows[:3], rows[3:]):
            close(a[-1] + b[-1] + a[-2], 1.0)
        with self.assertRaises(ValueError):
            run("competing", [[1, 1.25], [2, 2]])

    def test_cox(self):
        table = sample("cox")
        rows = table["rows"]
        t, p = run("cox", rows, schoenfeld=True, ties="breslow")
        self.assertEqual(len(t["Schoenfeld residuals"]), sum(r[1] for r in rows))
        x, event, z = np.array(rows).T
        beta = t["Cox model"][0][1]
        for _, time, n, h, s in t["Survival at mean covariates"]:
            risk = np.exp((z - z.mean()) * beta)
            total = sum(1 / risk[x >= v].sum() for v in x[(x <= time) & (event == 1)])
            close([h, s], [total, np.exp(-total)])
        delayed = [[t, d, 0, "AB"[i % 2], s] for i, (t, d, s) in enumerate(rows)]
        a, _ = run("cox", delayed, coxData="delayed_strata")
        b, _ = run("cox", [[r[0], r[1], r[3], r[4]] for r in delayed], coxData="stratified")
        close(a["Cox model"][0][1:], b["Cox model"][0][1:])
        self.assertEqual(a["Partial likelihood"][0][2], 2)
        delayed[0][2] = delayed[0][0]
        with self.assertRaises(ValueError):
            run("cox", delayed, coxData="delayed_strata")

    def test_group_test(self):
        t, _ = run("survival", pairSurvival=True)
        close(t["Log-rank"][0], t["Pairwise Log-rank"][0][2:5])
        close(t["Log-rank"][0][2], stats.chi2.sf(t["Log-rank"][0][0], 1))


if __name__ == "__main__":
    unittest.main()
