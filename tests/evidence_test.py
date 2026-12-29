"""Independent references for pooling, effect-scale transformations and displayed rows."""

import sys, unittest, math
from pathlib import Path
import numpy as np
from scipy import stats
from statsmodels.stats.meta_analysis import combine_effects

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, close, sample


def rows(d):
    return {t["name"]: t["rows"] for t in d["tables"]}


class Evidence(unittest.TestCase):
    def test_paule_mandel_and_dl(self):
        y, se = np.asarray(sample("meta")["rows"])[:, 1:].astype(float).T
        for kind, ref in [("pm", "iterated"), ("dl", "chi2")]:
            r = combine_effects(y, se**2, method_re=ref, use_t=True)
            out = run("meta", poolKind=kind, poolTest="hk", poolAsymmetry=True)
            t = rows(out)
            d, l, u, p, log, se_d = t["Pooled effect"][0]
            close(
                [d, se_d**2, t["Heterogeneity"][0][5], t["Heterogeneity"][0][0]],
                [r.mean_effect_re, r.var_hksj_re, r.tau2, r.q],
                rtol=2e-6,
            )
            close([l, u], stats.t.interval(0.95, len(y) - 1, loc=d, scale=se_d))
            close(p, 2 * stats.t.sf(abs(d / se_d), len(y) - 1))
            self.assertLess(t["Prediction interval"][0][0], l)
            self.assertGreater(t["Prediction interval"][0][1], u)
            close(np.sum([row[4] for row in t["Study estimates"]]), 100)
            close(
                t["Egger regression"][0][0],
                np.linalg.lstsq(np.c_[np.ones(len(y)), 1 / se], y / se, rcond=None)[0][0],
            )
            self.assertEqual(len(t["Leave one study out"]), len(y))
            self.assertTrue(out["plots"][1]["invertY"])
            self.assertEqual(out["plots"][1]["bounds"][2], 0)

    def test_reml_equal_variances_and_floor(self):
        y = np.array([-2.0, 2.0, 1.0, 0.4, -0.5])
        data = [[str(i), v, 0.3] for i, v in enumerate(y.tolist())]
        t = rows(run("meta", data))
        close(t["Heterogeneity"][0][5], np.var(y, ddof=1) - 0.09, rtol=1e-6)
        close(t["Pooled effect"][0][0], y.mean())
        t = rows(run("meta", [[str(i), v, 10.0] for i, v in enumerate(y.tolist())]))
        close(t["Heterogeneity"][0][5], 0)
        close(t["Pooled effect"][0][-1], 10.0 / np.sqrt(5))
        close(t["Model details"][0][3], 1.0)

    def test_effect_scales_and_weights(self):
        t = rows(run("meta", [["a", 0.5, 0.4], ["b", 2.0, 0.2]], poolKind="common", poolScale="ratio"))
        close(t["Pooled effect"][0][0], 2.0**0.6)
        self.assertNotIn("Prediction interval", t)
        d = rows(
            run(
                "meta",
                [["a", float(np.log(0.5)), 0.4], ["b", float(np.log(2)), 0.2]],
                poolKind="common",
                poolScale="log",
            )
        )
        close(t["Pooled effect"], d["Pooled effect"])
        a = rows(run("meta_correlation", [["1", 0.5, 23], ["2", 0.2, 13]], poolKind="common"))
        close(a["Pooled effect"][0][0], np.tanh(np.arctanh([0.5, 0.2]) @ [2.0, 1.0] / 3))
        b = rows(run("meta_means", [["a", 2, 3, 7, 5, 3, 12], ["b", 3, 2, 7, 1, 2, 12]], poolMeans="smd"))
        close(b["Study estimates"][0][1], -1 / (np.sqrt(17.0 / 2) * math.gamma(8) / math.gamma(8.5)))

    def test_zero_handling(self):
        a = [["x", 0, 10, 0, 20], ["y", 0, 20, 2, 10], ["z", 10, 40, 5, 30], ["w", 2, 9, 3, 11]]
        b = rows(run("meta_binary", a, poolKind="common"))
        self.assertEqual(b["Omitted studies"][0][0], "x")
        close(b["Study estimates"][0][1], 0.5 / 21 / (2.5 / 11))
        close(b["Study estimates"][1][1], 1.5)
        c = rows(run("meta_binary", a, poolBinary="or", poolZero="omit"))
        self.assertEqual(len(c["Study estimates"]), 2)
        close(c["Study estimates"][0][1], (10 / 30) / (5 / 25))
        d = rows(run("meta_binary", a, poolBinary="rd"))
        close(d["Study estimates"][2][1], 0.25 - 5 / 30)

    def test_moderators(self):
        y = [0.5, 1.1, 1.4, 1.7, 2.1, 3.8]
        se = [0.2, 0.3, 0.2, 0.3, 0.1, 0.4]
        rec = [[str(i), v, se[i], i] for i, v in enumerate(y)]
        d = run("meta_moderators", rec, poolKind="common")
        t = rows(d)
        X = np.c_[np.ones(len(y)), np.arange(6) - 2.5]
        W = np.diag(np.array(se) ** -2)
        close([r[1] for r in t["Coefficients"]], np.linalg.solve(X.T @ W @ X, X.T @ W @ y))
        self.assertEqual(len(t["Moderator grid"]), 151)
        self.assertEqual(d["plots"][1]["rowLabels"], ["Weight (%)"])
        group = [r[:3] + ["low" if i < 3 else "high"] for i, r in enumerate(rec)]
        b = run("meta_moderators", group, poolPredictor="group", poolKind="common")
        t = rows(b)
        close(t["Subgroup estimates"][0][2], np.average(y[:3], weights=np.diag(W)[:3]))
        close(t["Subgroup estimates"][1][2], np.average(y[3:], weights=np.diag(W)[3:]))
        self.assertEqual(sum(r[4] == 1 for r in b["plots"][0]["series"][0]["points"]), 2)
        self.assertTrue(t["Moderators"][0][-1] < 0.05)

    def test_supplied_and_paged(self):
        table = [[str(i), i, i - 1, i + 1, i] for i in range(1, 82)]
        table[-1][-1] = None
        o = run("forest", table, forestSummary=True, studyOrder="weight")
        self.assertEqual(len(o["plots"]), 2)
        a, b = [p["series"][0] for p in o["plots"]]
        self.assertEqual(a["labels"][0], "80")
        self.assertEqual([a["labels"][-1], b["labels"][-1]], ["81"] * 2)
        close(sum(r[3] for r in a["points"] + b["points"]), 100)
        self.assertEqual(a["points"][-1][4], 1)
        for k, r, opts in [
            ("forest", [["a", 2, 3, 4]], {}),
            ("forest", table[:2], dict(forestScale="log")),
            ("meta", [["x", 0, 0.5], ["y", 1, 0]], {}),
            ("meta_correlation", [["x", 1.0, 30], ["y", 0.5, 20]], {}),
            ("meta_binary", [["x", 11, 10, 5, 25], ["y", 3, 30, 4, 50]], {}),
            ("meta_moderators", [["x", 0.2, 0.5, 1], ["y", 0.1, 0.3, 1], ["z", 0.3, 0.5, 1]], {}),
        ]:
            with self.assertRaises(ValueError):
                run(k, r, **opts)


if __name__ == "__main__":
    unittest.main()
