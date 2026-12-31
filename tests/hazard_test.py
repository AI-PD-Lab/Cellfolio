"""Reference checks for event-time models. Only synthetic observations."""

from pathlib import Path
import sys
import unittest

import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats
from statsmodels.duration.hazard_regression import PHReg

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, sample
from hazard import Risk, maximize


def run(method="cox", rows=None, **options):
    if rows is not None:
        rows = [[x.item() if isinstance(x, np.generic) else x for x in row] for row in rows]
    table = sample(method) if rows is None else dict(headers=list("ABCDEFGHIJKL"[: len(rows[0])]), rows=rows)
    result = analyze(dict(method=method, table=table, options=options))
    return {t["name"]: t["rows"] for t in result["tables"]}, result["plots"], result["notes"]


def values(rows, start=1):
    return np.array([r[start:] for r in rows], float)


class Models(unittest.TestCase):
    def setUp(self):
        rng = np.random.default_rng(42)
        self.t = rng.integers(10, 55, 120).astype(float)
        self.d = rng.integers(0, 2, 120)
        self.x = rng.normal(size=(120, 2))
        self.start = np.floor(self.t * rng.uniform(size=120))
        self.g = np.arange(120) % 3

    def test_ties_and_residual_identities(self):
        t, d, x = self.t, self.d, self.x
        for ties in ("efron", "breslow"):
            ref = PHReg(t, x, status=d, ties=ties).fit(disp=False)
            tbl, plots, _ = run(
                rows=np.c_[t, d, x].tolist(),
                ties=ties,
                schoenfeld=True,
                scaledResiduals=True,
                eventResiduals="all",
                influencePlot=True,
            )
            out = values(tbl["Cox model"])
            close(out[:, 0], ref.params, atol=2e-8)
            close(out[:, 1], ref.bse, atol=2e-8)
            close(out[:, 3:5], np.exp(ref.conf_int()), atol=2e-8)
            close(tbl["Partial likelihood"][0][3], ref.llf, atol=1e-8)
            self.assertEqual(list(tbl)[4], "Schoenfeld residuals")
            raw = values(tbl["Schoenfeld residuals"], 2)
            close(raw.sum(0), 0, atol=1e-6)
            close(values(tbl["Scaled Schoenfeld residuals"], 2), raw @ ref.cov_params() * sum(d), atol=2e-7)
            close(values(tbl["DFBETA"]).sum(0), 0, atol=2e-8)
            diag = values(tbl["Observation residuals"], 4)
            close(diag[:, 4].sum(), 0, atol=1e-10)
            close(diag[:, 3] + diag[:, 4], d)
            self.assertTrue(np.all(np.isfinite(diag)))
            self.assertIn("Cox–Snell check", [p["title"] for p in plots])
            self.assertEqual(len([p for p in plots if p["title"].startswith("Influence")]), 2)

    def test_delayed_stratified(self):
        t, d, x, g, s = self.t, self.d, self.x, self.g, self.start
        for ties in ("efron", "breslow"):
            ref = PHReg(t, x, status=d, entry=s, strata=g, ties=ties).fit(disp=False)
            tbl, plots, _ = run(
                rows=np.c_[t, d, s, g, x].tolist(), coxData="delayed_strata", ties=ties, phTest="log"
            )
            estimates = values(tbl["Cox model"])
            close(estimates[:, 0], ref.params, atol=1e-8)
            close(estimates[:, 1], ref.bse, atol=2e-8)
            self.assertEqual(len(plots[1]["series"]), 3)
            self.assertEqual(tbl["Proportional hazards test"][-1][2], 2)

    def test_score_test_by_augmented_risk_sets(self):
        # Direct event-time augmented covariance calculation. Each tied
        # failure's Efron substep uses a fraction of all deaths in that tie.
        t, d, x = self.t, self.d, self.x
        for ties in ("breslow", "efron"):
            table, _, _ = run(rows=np.c_[t, d, x].tolist(), ties=ties, phTest="time")
            b = values(table["Cox model"])[:, 0]
            info = np.zeros((4, 4))
            U = np.zeros(4)
            for tau in np.unique(t[d == 1]):
                who = (t == tau) & (d == 1)
                m = who.sum()
                X = np.c_[x, tau * x]
                U += X[who].sum(0)
                for k in range(m):
                    w = np.exp(x @ b) * ((t >= tau).astype(float) - (k / m if ties == "efron" else 0) * who)
                    w /= w.sum()
                    mu = w @ X
                    U -= mu
                    info += X.T @ (w[:, None] * X) - np.outer(mu, mu)
            close(U[:2], 0, atol=1e-6)
            tests = table["Proportional hazards test"]
            for row, idx in zip(tests, [[2], [3], [2, 3]]):
                v = [0, 1] + idx
                statistic = U[v] @ np.linalg.solve(info[np.ix_(v, v)], U[v])
                close(row[1], statistic, atol=2e-7)
                close(row[3], stats.chi2.sf(statistic, len(idx)), atol=2e-7)

    def test_split_equivalence_including_failure_times(self):
        a, b = [], []
        for i, (t, d, x) in enumerate(zip(self.t, self.d, self.x)):
            a.append([i, 0, t, d, *x])
            cut = min(21, t - 1)
            b.extend([[i, cut, t, d, *x], [i, 0, cut, 0, *x]])
        for ties in ("efron", "breslow"):

            def fit(r):
                return run("cox_intervals", r, ties=ties, phTest="km", influencePlot=True)[0]

            one, split = fit(a), fit(b[::-1])
            for title in ("Cox model", "DFBETA", "Proportional hazards test", "Joint Wald tests"):
                close(values(one[title]), values(split[title]), atol=1e-8)
            self.assertEqual(len(split["DFBETA"]), len(a))
            self.assertEqual(len(split["Subject follow-up"]), len(a))

    def test_updated_predictors_and_event_boundary(self):
        rows = sample("cox_intervals")["rows"]
        sample_matrix = np.array([[a, b, d, x, g == "B"] for _, a, b, d, x, g in rows], float)
        start, t, d = sample_matrix[:, :3].T
        x = sample_matrix[:, 3:]
        for ties in ("efron", "breslow"):
            ref = PHReg(t, x, status=d, entry=np.nextafter(start, np.inf), ties=ties).fit(disp=False)
            tbl, p, _ = run(
                "cox_intervals",
                rows=rows,
                clusterSE=False,
                ties=ties,
                eventResiduals="features",
                influencePlot=True,
                phTest="rank",
            )
            close(values(tbl["Cox model"])[:, :2], np.c_[ref.params, ref.bse], atol=1e-8)
            close(values(tbl["Observation residuals"], 8)[:, 0].sum(), 0, atol=2e-10)
            self.assertIn("Martingale · E", [v["title"] for v in p])
        r = Risk(x, t, d, start)
        close(r.totals(x), [x[(start < q) & (q <= t)].sum(0) for q in r.grid], atol=1e-10)

    def test_cluster_inference_from_perturbed_subject_scores(self):
        rows = sample("cox_intervals")["rows"]
        t0, t, d, x, g = np.array([[a, b, d, x, g == "B"] for _, a, b, d, x, g in rows], float).T
        x = np.c_[x, g]
        people = np.array([v[0] for v in rows])
        # Exact infinitesimal case-weight derivative for the Breslow score.
        tbl, _, _ = run("cox_intervals", ties="breslow", influencePlot=True)
        b = values(tbl["Cox model"])[:, 0]

        def score(k):
            step = 0.0001
            X = x
            use = people == k
            unit = np.exp(X @ b)

            def U(w):
                out = (w * d) @ X
                for tt in np.unique(t[d == 1]):
                    at_risk = (t0 < tt) & (t >= tt)
                    events = (t == tt) & (d == 1)
                    out -= w[events].sum() * np.average(X[at_risk], weights=(w * unit)[at_risk], axis=0)
                return out

            return (U(1 + step * use) - U(1 - step * use)) / (2 * step)

        score_by_person = np.array([score(k) for k in np.unique(people)])
        inv = maximize([Risk(x, t, d, t0, ties="breslow")], 2)[1]
        influence = score_by_person @ inv
        close(values(tbl["DFBETA"]), influence, atol=2e-8)
        close(values(tbl["Cox model"])[:, 1], np.linalg.norm(influence, axis=0), atol=2e-8)

    def test_interactions_references_and_joint_test(self):
        rows = [[t, d, a, "ABC"[g]] for t, d, (a, _), g in zip(self.t, self.d, self.x, self.g)]
        base, plots, _ = run(rows=rows, hazardModel="A*B", termCoding={"B": "B"}, logMinusLog=True)
        self.assertEqual(len(base["Cox model"]), 5)
        self.assertEqual([r[2] for r in base["Joint Wald tests"]], [1, 2, 2, 5])
        self.assertEqual(len(plots[-1]["series"]), 3)
        g = self.g
        z = self.x[:, 0]
        ref = PHReg(
            self.t, np.c_[z, g == 0, g == 2, z * (g == 0), z * (g == 2)], status=self.d, ties="efron"
        ).fit(disp=False)
        close(values(base["Cox model"])[:, 0], ref.params, atol=2e-8)
        reverse, _, _ = run(rows=rows, hazardModel="A*B", termCoding={"B": "A"})
        close(reverse["Cox model"][1][3] * base["Cox model"][1][3], 1, atol=2e-8)
        close(base["Partial likelihood"][0][3], reverse["Partial likelihood"][0][3])
        self.assertEqual(base["Predictor coding"][1][3], "B")

    def test_recurrent_and_invalid_intervals(self):
        rows = sample("cox_intervals")["rows"]
        self.assertEqual(rows[1][0], rows[0][0])
        rows[0][3] = 1
        with self.assertRaisesRegex(ValueError, "after an event"):
            run("cox_intervals", rows=rows)
        t, p, n = run("cox_intervals", rows=rows, intervalMode="recurrent")
        self.assertIn("Cumulative baseline rate", t)
        self.assertEqual(len(t["Cumulative baseline rate"][0]), 4)
        self.assertEqual(p[1]["title"], "Cumulative baseline rate")
        with self.assertRaisesRegex(ValueError, "robust"):
            run("cox_intervals", rows, intervalMode="recurrent", clusterSE=False)
        rows[0][3] = 0
        rows[1][1] += 1
        self.assertTrue(any("gap" in note for note in run("cox_intervals", rows)[2]))
        rows[1][1] -= 2
        with self.assertRaisesRegex(ValueError, "Overlapping"):
            run("cox_intervals", rows)
        rows[0][4] = None
        with self.assertRaisesRegex(ValueError, "Complete every interval"):
            run("cox_intervals", rows)
        with self.assertRaisesRegex(ValueError, "dependent"):
            run(rows=np.c_[self.t, self.d, self.x[:, 0], self.x[:, 0]].tolist())
        with self.assertRaisesRegex(ValueError, "model"):
            run(hazardModel="1")
        with self.assertRaisesRegex(ValueError, "predictors|converge|risk sets|stable"):
            run(rows=[[i, int(i < 8), int(i < 8)] for i in range(24)])

    def test_missing_outside_explicit_terms_and_formula_errors(self):
        rows = [[t, d, x, None] for t, d, (x, y) in zip(self.t, self.d, self.x)]
        t, p, _ = run(rows=rows, hazardModel="A")
        self.assertEqual(t["Partial likelihood"][0][0], 120)
        with self.assertRaisesRegex(ValueError, "single"):
            run(rows=rows, hazardModel="A;B")
        with self.assertRaisesRegex(ValueError, "positive"):
            run(rows=[[0, 1, 1], [0, 1, 0]] + [r[:-1] for r in rows], phTest="log")
        with self.assertRaisesRegex(ValueError, "distinct"):
            run(rows=[[5, 1, i] for i in range(48)], phTest="time")


if __name__ == "__main__":
    unittest.main()
