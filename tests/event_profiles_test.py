"""Conditional event curves, including numerical derivatives of robust bands."""

from pathlib import Path
import sys
import unittest

import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from catalog import analyze, sample
from event_profiles import estimates, log_se
from hazard import maximize, cluster_sum, Risk
from subdistribution import FineGray
from subdistribution_test import direct, derivative


def fit(name, fields, values, table=None, **options):
    plan = dict(fields=fields, rows=[dict(name=f"P{i + 1}", values=v) for i, v in enumerate(values)])
    r = analyze(dict(method=name, table=table or sample(name), options=dict(eventProfiles=plan, **options)))
    return {t["name"]: t["rows"] for t in r["tables"]}, r["plots"], r["notes"]


class Profiles(unittest.TestCase):
    def test_cox_conditional_formula_and_delta(self):
        rows = sample("cox")["rows"]
        time, d, x = np.asarray(rows).T
        model = Risk(x[:, None], time, d, ties="breslow")
        b, V, *_ = maximize([model], 1)
        vals = [[-1.2], [0.2], [1]]
        tbl, p, n = fit(
            "cox",
            ["Score"],
            vals,
            ties="breslow",
            eventBands=True,
            profileTimes=[0, 5, 50],
            profileCompare="all",
        )
        grid = model.grid
        weight = np.exp(x * b[0])
        den = np.array([weight[time >= t].sum() for t in grid])
        mu = np.array([np.average(x[time >= t], weights=weight[time >= t]) for t in grid])
        H = np.cumsum(model.n / den)
        delta = np.cumsum(mu * model.n / den) / H
        for i, (v,) in enumerate(vals):
            y = np.asarray([r[2:] for r in tbl["Profile curves"] if r[1] == f"P{i + 1}"])
            q = np.sqrt(np.cumsum(model.n / den**2) / H**2 + (v - delta) ** 2 * V[0, 0])
            effect = H * np.exp(b[0] * v)
            close(y[:, 1], np.exp(-effect))
            close(y[:, 2], np.exp(-effect * np.exp(stats.norm.isf(0.025) * q)))
            close(y[:, 3], np.exp(-effect * np.exp(-stats.norm.isf(0.025) * q)))
        self.assertEqual(len(tbl["Profile comparisons"]), 3)
        self.assertEqual(tbl["Profile readings"][0][3:], [1.0, 1.0, 1.0])
        self.assertEqual(tbl["Profile readings"][2][3:], [None] * 3)
        self.assertEqual(p[2]["series"][1]["shape"], "band")
        close(tbl["Profile comparisons"][0][2], np.exp(1.4 * b[0]))

    def test_fine_gray_profile_se_by_case_refitting(self):
        rng = np.random.default_rng(814)
        n = 44
        t = rng.integers(1, 13, n)
        x = rng.normal(size=(n, 2))
        d = rng.integers(0, 3, n)
        g = np.arange(n) % 2
        w = np.ones(n)
        model = FineGray(x, t, d, 1, g)
        b, V, *_ = maximize([model], 2)
        detail = model.evaluate(b, True)
        z = np.array([0.5, -1.1])
        gradient = detail["individual"] @ V
        inc = estimates(model, detail, np.arange(n), gradient)
        se = log_se(z, gradient.T @ gradient, inc)
        # Refit the weighted model separately after each case perturbation
        # and re-estimate both censoring curves with the perturbed weights.
        from scipy.optimize import root

        def exact(w):
            ref = root(lambda a: direct(t, d, x, g, 1, a, w)[0], b)
            self.assertTrue(ref.success)
            _, _, base, _ = direct(t, d, x, g, 1, ref.x, w)
            return np.log(base) + z @ ref.x

        numerical = derivative(exact, w, h=0.0003)
        close(se, np.linalg.norm(numerical, axis=0), atol=2e-6)

    def test_intervals_with_clusters_have_same_bands_when_split(self):
        table = sample("cox_intervals")
        rows = table["rows"]
        more = []
        for subject, start, stop, d, z, g in rows:
            mid = (start + stop) / 2
            more.extend([[subject, start, mid, 0, z, g], [subject, mid, stop, d, z, g]])

        def curve(obs):
            t, p, n = fit(
                "cox_intervals",
                ["Score", "Group"],
                [[-1, "A"], [1, "B"]],
                table=dict(headers=table["headers"], rows=obs),
                eventBands=True,
                hazardModel="A*B",
            )
            return np.array([r[2:] for r in t["Profile curves"]])

        close(curve(rows), curve(more[::-1]), atol=1e-8)

    def test_strata_support_and_delayed_entry(self):
        a = sample("cox")
        rows = [[t + 2, d, 2, "AB"[i % 2], x] for i, (t, d, x) in enumerate(a["rows"])]
        tbl, plots, notes = fit(
            "cox",
            ["Score"],
            [[0], [10]],
            dict(headers=["T", "D", "Entry", "G", "Score"], rows=rows),
            eventBands=True,
            coxData="delayed_strata",
            profileTimes="1,2,6",
        )
        self.assertTrue(any("extrapolate" in note for note in notes))
        self.assertIsNone(tbl["Profile readings"][0][3])
        self.assertEqual(len(tbl["Profile medians"]), 4)
        self.assertEqual(plots[2]["series"][0]["points"][0], [2.0, 1.0, 1.0, 1.0])
        self.assertEqual(plots[3]["series"][0]["points"][0], [2.0, 1.0, 1.0, 1.0])

    def test_factor_coding_profile_validation_and_estimates(self):
        a = ["Group", "Score"]
        vals = [["A", 0], ["B", 0]]
        tbl, p, n = fit("fine_gray", a, vals, eventBands=True, termCoding={"A": "B"}, hazardModel="A*B")
        close(tbl["Profile comparisons"][0][2], 1 / tbl["Fine–Gray model"][0][3])
        self.assertTrue(all(0 <= r[4] <= r[3] <= r[5] <= 1 for r in tbl["Profile curves"]))
        with self.assertRaisesRegex(ValueError, "columns changed"):
            fit("fine_gray", a[::-1], vals)
        with self.assertRaisesRegex(ValueError, "categories"):
            fit("fine_gray", a, [["C", 3]])
        with self.assertRaisesRegex(ValueError, "Provide Score"):
            fit("fine_gray", a, [["A", None]])
        duplicate, p, n = fit("fine_gray", a, [["A", 2], ["A", 5]], hazardModel="A")
        self.assertEqual(duplicate["Profile comparisons"][0][-1], None)
        self.assertTrue(any("identical" in s for s in n))
        result, plots, notes = fit(
            "cox_intervals", a[::-1], [[1, "A"], [0, "B"]], intervalMode="recurrent", eventBands=True
        )
        self.assertTrue(any(g["title"] == "Cumulative rate by profile" for g in plots))
        self.assertNotIn("Profile medians", result)


if __name__ == "__main__":
    unittest.main()
