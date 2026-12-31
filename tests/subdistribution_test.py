"""Independent dense risk-set and case-weight references for Fine–Gray models."""

from pathlib import Path
import sys
import unittest

import numpy as np
from numpy.testing import assert_allclose as close
from scipy import optimize, stats

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, sample
from subdistribution import FineGray
from hazard import maximize, Risk


def run(table=None, **options):
    r = analyze(dict(method="fine_gray", table=table or sample("fine_gray"), options=options))
    return {t["name"]: t["rows"] for t in r["tables"]}, r["plots"], r["notes"]


def direct(t, code, x, group, target, b, w):
    # Small reference matrix recomputed from scratch at each weight vector.
    times = np.unique(t[code == target])
    n = len(t)
    observed = (code[:, None] == target) & (times == t[:, None])
    Y = np.array(t[:, None] >= times, dtype=float)
    for label in np.unique(group):
        idx = group == label
        censored = idx & (code == 0)
        jumps = np.unique(t[censored])
        count = np.array([w[censored & (t == v)].sum() for v in jumps])
        risk = np.array([w[idx & (t >= v)].sum() for v in jumps])
        G = np.r_[1.0, np.cumprod(1 - count / risk)]
        for i in np.flatnonzero(idx & (code != 0) & (code != target)):
            vals = times > t[i]
            Y[i, vals] = G[np.searchsorted(jumps, times[vals])] / G[np.searchsorted(jumps, t[i])]
    mass = Y * (w * np.exp(x @ b))[:, None]
    denom = mass.sum(0)
    events = w @ observed
    expectation = mass * events / denom
    Q = observed * w[:, None] - expectation
    raw = x.T @ Q
    return raw.sum(1), raw @ times, np.cumsum(events / denom), Y


def derivative(fn, w, h=0.00005):
    return np.array([(fn(w + v) - fn(w - v)) / (2 * h) for v in np.eye(len(w)) * h])


class Competing(unittest.TestCase):
    def setUp(self):
        rng = np.random.default_rng(128)
        n = 90
        self.t = rng.integers(1, 23, n)
        self.d = rng.choice([0, 1, 2], size=n, p=[0.35, 0.4, 0.25])
        self.x = rng.normal(size=(n, 2))
        self.groups = np.arange(n) % 3
        self.weights = np.ones(n)

    def test_grouped_ties_and_censoring_correction(self):
        t, d, x, g, w = self.t, self.d, self.x, self.groups, self.weights
        for target in (1, 2):

            def calc(b, w):
                return direct(t, d, x, g, target, b, w)

            solution = optimize.root(lambda b: calc(b, w)[0], [0.0, 0.0])
            self.assertTrue(solution.success)
            ref = solution.x
            _, trend, base, Y = calc(ref, w)
            model = FineGray(x, t, d, target, g)
            b, v, ll, ll0 = maximize([model], 2)
            close(b, ref, atol=2e-8)
            detail = model.evaluate(b, True)
            close(detail["baseline"], base, atol=1e-8)
            close(model.totals(x), Y.T @ x, atol=1e-10)
            close(detail["expected"].sum(), (d == target).sum())
            H = -derivative(lambda b: calc(b, w)[0], ref)
            close(v, np.linalg.inv(H), atol=1e-8)

            # Perturb every observation, re-estimating G each time.
            def S(w):
                score, by_time, *_ = calc(ref, w)
                return np.r_[score, by_time]

            D = derivative(S, w)
            close(detail["individual"], D[:, :2], atol=2e-7)
            gtime = t[model.deaths]
            slopes = model.slope_scores(detail, gtime)
            close(slopes, D[:, 2:], atol=1e-6)
            close(slopes.sum(0), trend, atol=1e-6)
            self.assertGreater(ll, ll0)
            tbl, _, _ = run(
                dict(headers=["T", "D", "G", "X", "Z"], rows=np.c_[t, d, g, x].tolist()),
                targetCause=target,
                censorGroups=True,
                phTest="time",
            )
            err = np.linalg.norm(D[:, :2] @ v, axis=0)
            close([r[2] for r in tbl["Fine–Gray model"]], err, atol=1e-8)
            cross = -derivative(lambda b: calc(b, w)[1], ref)
            efficient = D[:, 2:] - D[:, :2] @ v @ cross
            q = trend @ np.linalg.solve(efficient.T @ efficient, trend)
            close(tbl["Proportional hazards test"][-1][3], stats.chi2.sf(q, 2), atol=1e-7)

    def test_no_competitors_reduces_to_cox(self):
        t, d, x = self.t, self.d, self.x
        y = (d == 1).astype(int)
        a = FineGray(x, t, y, 1, self.groups)
        b = Risk(x, t, y, ties="breslow")
        close(maximize([a], 2)[0], maximize([b], 2)[0], atol=1e-10)
        tbl, plots, notes = run(
            dict(headers=["T", "D", "X", "Y"], rows=np.c_[t, y, x].tolist()),
            causeSpecific=True,
            riskWeights=True,
        )
        self.assertTrue(any("No competing" in v for v in notes))
        self.assertEqual(tbl["Fine–Gray model"], tbl["Cause-specific Cox model"])
        close([v[3] for v in tbl["Effective risk sets"]], 0)
        self.assertEqual(len(plots[0]["series"]), 2)

    def test_all_censored_in_one_group_removes_weight(self):
        t, d, x, g = self.t, self.d.copy(), self.x, self.groups
        d[g == 1] = 0
        # A prior competitor followed by tied all-censored tail.
        d[1] = 2
        t[g == 1] = 4
        t[1] = 1
        tbl, plots, notes = run(
            dict(headers=["T", "D", "G", "X", "Z"], rows=np.c_[t, d, g, x].tolist()),
            censorGroups=True,
            riskWeights=True,
        )
        self.assertTrue(any("zero at some" in v for v in notes))
        self.assertTrue(all(v[2] > 0 and np.isfinite(v[2]) for v in tbl["Fine–Gray model"]))
        self.assertEqual(len(tbl["Censoring groups"]), 3)
        row = next(v for v in tbl["Censoring groups"] if v[0] == "1")
        self.assertEqual(row[-1], 0)
        self.assertEqual(len(plots[2]["series"]), 3)

    def test_reference_term_design_and_cause_selection(self):
        tbl, plots, notes = run(
            targetCause=2,
            causeSpecific=True,
            riskWeights=True,
            termCoding={"A": "B"},
            hazardModel="A*B",
            phTest="km",
            schoenfeld=True,
            influencePlot=True,
        )
        self.assertEqual(len(tbl["Fine–Gray model"]), 3)
        self.assertEqual(tbl["Predictor coding"][0][3], "B")
        self.assertEqual(len(tbl["DFBETA"]), 120)
        self.assertEqual(len(tbl["Schoenfeld residuals"]), tbl["Model summary"][0][2])
        self.assertGreaterEqual(len(plots), 7)
        p = [v[-1] for v in tbl["Cumulative incidence at mean covariates"]]
        self.assertTrue((np.diff(p) > 0).all() and p[0] > 0 and p[-1] < 1)
        self.assertTrue(all(r[3] >= -1e-9 and r[2] <= r[4] + 1e-9 for r in tbl["Effective risk sets"]))
        with self.assertRaisesRegex(ValueError, "target event"):
            run(targetCause=12)
        with self.assertRaisesRegex(ValueError, "whole event"):
            a = sample("fine_gray")
            a["rows"][0][1] = 1.25
            run(a)


if __name__ == "__main__":
    unittest.main()
