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

    def test_landmark_followup_and_median(self):
        rows = [[1, 1], [2, 1], [2, 0], [4, 1]]
        t, p = run(
            "survival", rows, survivalTimes="0,1.5, 2, 4, 5", reverseKM=True, timePercentiles=[25, 50, 75]
        )
        estimates = t["Survival at selected times"]
        close([r[2:6] for r in estimates[:-1]], [[4, 0, 0, 1], [3, 1, 0, 0.75], [3, 2, 1, 0.5], [1, 3, 1, 0]])
        self.assertIsNone(estimates[-1][5])
        self.assertEqual(p[0]["medians"], [2])
        self.assertEqual(p[0]["riskTimes"], [0, 1.5, 2, 4, 5])
        reverse = t["Reverse Kaplan–Meier"]
        close([r[4] for r in reverse], [1, 0.5, 0.5])
        close([r[2] for r in reverse], [3, 2, 0])
        self.assertEqual(t["Potential follow-up"][1][2], 2)
        self.assertEqual(t["Potential follow-up"][2][2], "Not reached")
        self.assertEqual([r[2] for r in t["Event time percentiles"]], [1, 2, 4])
        self.assertEqual(t["Event time percentiles"][2][-1], "Not reached")
        c, _ = run("survival", [[0, 0], [1, 0], [2, 0], [3, 0]], reverseKM=True)
        self.assertEqual(c["Event time percentiles"][1][2], "Not reached")
        self.assertEqual(c["Potential follow-up"][1][2], 1)
        with self.assertRaisesRegex(ValueError, "increasing"):
            run("survival", rows, survivalTimes=[2, 2])
        with self.assertRaisesRegex(ValueError, "timePercentiles"):
            run("survival", rows, timePercentiles="102")

    def test_score_and_group_cox(self):
        from statsmodels.duration.hazard_regression import PHReg

        rows = sample("survival")["rows"]
        time, status, groups = zip(*rows)
        t, _ = run("survival", rows, hazardRatio="score")
        row = t["Group hazard ratios"][0]
        self.assertEqual(row[:2], ["B", "A"])
        close(row[5], (row[2] - row[3]) / row[4])
        close((row[5] / row[6]) ** 2, t["Log-rank"][0][0])
        for ties in ("breslow", "efron"):
            model = PHReg(
                np.asarray(time),
                np.array([int(v == "B") for v in groups])[:, None],
                status=np.asarray(status),
                ties=ties,
            ).fit(disp=False)
            t, p = run("survival", rows, hazardRatio="cox", ties=ties, weighting="fh", fhEarly=0, fhLate=1)
            h = t["Group hazard ratios"][0]
            close(h[5:7], [model.params[0], model.bse[0]])
            close(h[-2:], np.exp(model.conf_int()[0]))
            close(p[1]["series"][0]["points"][0], [0, *h[-3:]])
            t, _ = run("survival", rows, hazardRatio="cox", ties=ties, levelOrder={"2": ["B"]})
            close(h[-3:], 1 / np.array(t["Group hazard ratios"][0][-3:])[[0, 2, 1]])
        # All early failures in A, with only B under observation thereafter.
        sep, p = run("survival", [[1, 1, "A"], [1, 1, "A"], [3, 1, "B"], [5, 0, "B"]], hazardRatio="cox")
        self.assertIsNone(sep["Group hazard ratios"][0][7])
        self.assertEqual(len(p), 1)

    def test_weighted_scores(self):
        from statsmodels.duration.survfunc import survdiff

        rows = sample("survival")["rows"]
        for weight, title in (
            ("logrank", "Log-rank"),
            ("gb", "Gehan–Breslow"),
            ("tw", "Tarone–Ware"),
            ("fh", "Fleming–Harrington"),
        ):
            t, _ = run("survival", rows, weighting=weight, pairSurvival=True)
            with np.errstate(divide="ignore"):
                ref = survdiff(
                    *(np.array(col) for col in zip(*rows)),
                    weight_type=None if weight == "logrank" else weight,
                    fh_p=1,
                )
            close(t[title][0], [ref[0], 1, ref[1]])
            close(t["Pairwise " + title][0][2:5], t[title][0])
        rows = [[1, 1, "A"], [3, 1, "A"], [4, 0, "A"], [2, 1, "B"], [3, 0, "B"], [6, 1, "B"]]
        for weight, title, w in [
            ("peto", "Peto–Peto", np.array([6 / 7, 5 / 7, 4 / 7])),
            ("fh", "Fleming–Harrington", np.array([0, 1 / 6, 2 / 6])),
        ]:
            t, _ = run("survival", rows, weighting=weight, fhEarly=0, fhLate=1)
            score = w @ [0.5, -2 / 5, 0.5]
            var = w**2 @ [0.25, 6 / 25, 0.25]
            close(t[title][0][0], score**2 / var)
        t, _ = run("survival", [[1, 1, "A"], [1, 1, "B"]], hazardRatio="score")
        self.assertNotIn("Log-rank", t)
        self.assertIsNone(t["Group hazard ratios"][0][-3])

    def test_sensitivity_and_scores_at_each_event(self):
        rows = [
            [1, 1, "A"],
            [2, 0, "A"],
            [3, 1, "A"],
            [7, 1, "A"],
            [1, 0, "B"],
            [3, 1, "B"],
            [3, 0, "B"],
            [5, 1, "B"],
            [8, 0, "B"],
        ]
        titles = {
            "logrank": "Log-rank",
            "gb": "Gehan–Breslow",
            "tw": "Tarone–Ware",
            "peto": "Peto–Peto",
            "fh": "Fleming–Harrington",
        }
        from statsmodels.stats.multitest import multipletests

        for weight, label in titles.items():
            tables, plots = run(
                "survival", rows, weighting=weight, scoreWeights="all", scorePath=True, fhEarly=0, fhLate=1
            )
            summaries = tables["Weight sensitivity"]
            self.assertEqual(len(summaries), 5)
            self.assertEqual(summaries[0][0], label)
            self.assertEqual({r[0] for r in summaries}, set(titles.values()))
            close(summaries[0][1:4], tables[label][0])
            close([r[4] for r in summaries], multipletests([r[3] for r in summaries], method="holm")[1])
            path = tables["Scores at event times"]
            self.assertEqual(len(path), 8)
            self.assertEqual([r[0] for r in path[::2]], [1, 3, 5, 7])
            self.assertEqual([r[2] for r in path], [4, 5, 2, 4, 1, 2, 1, 1])
            close([r[4] for r in path[:4]], [4 / 9, 5 / 9, 2 * 2 / 6, 2 * 4 / 6])
            close([r[6] for r in path], [(r[3] - r[4]) * r[5] for r in path])
            for i in [0, 1]:
                a = np.asarray([r[6] for r in path[i::2]])
                close([r[7] for r in path[i::2]], np.cumsum(a))
                close(path[-2 + i][-2:], tables["Group score contributions"][i][-2:])
                close([y[1] for y in plots[-1]["series"][i]["points"]], np.r_[0, np.cumsum(a)])
            self.assertEqual(plots[0]["title"], "Kaplan–Meier")
            self.assertEqual(plots[-1]["title"], "Cumulative score · " + label)
            if weight == "fh":
                close([r[5] for r in path[::2]], [0, 1 / 9, 1 - 8 / 9 * 4 / 6, 1 - 8 / 9 * 4 / 6 * 2 / 3])
            if weight == "gb":
                close([r[5] for r in path[::2]], [9, 6, 3, 2])

    def test_prespecified_family_and_degenerate_risk_sets(self):
        rows = [[1, 1, "A"], [2, 0, "A"], [3, 0, "B"], [4, 0, "B"]]
        t, plots = run(
            "survival", rows, weighting="fh", fhEarly=0, fhLate=1, scoreWeights="standard", scorePath=True
        )
        self.assertEqual(
            [r[0] for r in t["Weight sensitivity"]], ["Fleming–Harrington", "Log-rank", "Gehan–Breslow"]
        )
        self.assertEqual(t["Weight sensitivity"][0][1:], [None] * 4)
        close(t["Weight sensitivity"][1][-1], min(1.0, 3 * stats.chi2.sf(1.0, 1)))
        self.assertEqual(t["Scores at event times"][0][5], 0)
        t, _ = run("survival", [[1, 1, "A"], [1, 1, "B"]], scoreWeights="standard")
        self.assertEqual(len(t["Weight sensitivity"]), 2)
        self.assertTrue(all(r[-1] is None for r in t["Weight sensitivity"]))
        t, plots = run("survival", [[1, 0, "A"], [2, 0, "B"]], scoreWeights="all", scorePath=True)
        self.assertNotIn("Weight sensitivity", t)
        self.assertNotIn("Scores at event times", t)
        self.assertEqual(len(plots), 1)
        t, _ = run("survival", rows)
        self.assertNotIn("Weight sensitivity", t)
        self.assertNotIn("Scores at event times", t)
        with self.assertRaises(ValueError):
            run("survival", rows, scoreWeights="unknown")

    def test_custom_source_event_codes(self):
        rows = [[1, 0, None], [2, 1, 1], [3, None, 0]]
        tables, _ = run("reshape", rows, reshape="events", eventCode=0, censorCode=1)
        self.assertEqual(
            tables["Events by group"], [[1, 1, "B", 1], [2, 0, "B", 2], [2, 0, "C", 2], [3, 1, "C", 3]]
        )
        tables, _ = run("reshape", [[0, 5, -2], [1, -2, 5]], reshape="events", eventCode=5, censorCode=-2)
        self.assertEqual([r[1] for r in tables["Events by group"]], [1, 0, 0, 1])
        for pair in [(1, 1), (1, 3), (0.25, 1), (1000001, 1)]:
            with self.assertRaises(ValueError):
                run("reshape", rows, reshape="events", eventCode=pair[0], censorCode=pair[1])

    def test_trend(self):
        rows = [
            [time + 2 * j, event, label]
            for j, label in enumerate(["A", "B", "C"])
            for time, event in [(1, 1), (2, 0), (3, 1), (5, 1), (6, 0)]
        ]
        a, _ = run("survival", rows, scoreTrend=True, hazardRatio="score")
        b, _ = run(
            "survival",
            rows,
            scoreTrend=True,
            levelOrder={"2": ["C", "B", "A"]},
            pairSurvival=True,
            hazardRatio="score",
        )
        self.assertEqual(len(a["Group hazard ratios"]), 2)
        self.assertEqual(len(b["Group hazard ratios"]), 3)
        ta = a["Trend · Log-rank"][0]
        tb = b["Trend · Log-rank"][0]
        self.assertLess(ta[0], 0)
        close(ta[0], -tb[0])
        close(ta[1:], tb[1:])
        self.assertEqual([r[0] for r in b["Group scores"]], list("CBA"))
        with self.assertRaisesRegex(ValueError, "score per"):
            run("survival", rows, scoreTrend=True, survivalScores=[1, 4])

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
