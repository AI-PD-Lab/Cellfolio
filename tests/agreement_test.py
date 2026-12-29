"""Independent checks for method comparison, rating scales and classifier curves."""

import sys, unittest
from pathlib import Path
import numpy as np
from itertools import permutations
from scipy import stats
from statsmodels.stats.inter_rater import fleiss_kappa
from sklearn.metrics import cohen_kappa_score, roc_auc_score

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, close, sample


def tables(m, data=None, **kw):
    return {t["name"]: t["rows"] for t in run(m, data, **kw)["tables"]}


def brute_alpha(rows, metric):
    clean = [[v for v in row if v is not None] for row in rows]
    valid = [row for row in clean if len(row) > 1]
    pool = sum(valid, [])
    observed = sum(sum(metric(i, j) for i, j in permutations(row, 2)) / (len(row) - 1) for row in valid)
    expected = sum(metric(i, j) for i, j in permutations(pool, 2)) / (len(pool) - 1)
    return 1 - observed / expected


class Agreement(unittest.TestCase):
    def test_bias_coverage_and_transform(self):
        x = np.array([5, 12, 16, 24, 32, 55, 72])
        y = np.array([4, 8, 15, 20, 37, 43, 82])
        rows = np.c_[x, y].tolist()
        for how, d in (
            ("difference", x - y),
            ("percent", 200 * (x - y) / (x + y)),
            ("ratio", x / y),
            ("log", np.log(x / y)),
        ):
            t = tables(
                "bland_altman",
                rows,
                loaTransform=how,
                loaTrend=True,
                loaBands=True,
                loaCoverage=0.8,
                confidence=0.99,
            )
            v = np.mean(d) + np.array([0, -1, 1]) * stats.norm.ppf(0.90) * np.std(d, ddof=1)
            means = np.log(np.sqrt(x * y)) if how == "log" else (x + y) / 2
            close([q[1] for q in t["Agreement"]], np.exp(v) if how == "log" else v)
            close([q[1] for q in t["Trend"]], np.polyfit(means, d, 1)[::-1])
            ci = stats.t.interval(0.99, len(d) - 1, loc=v[0], scale=stats.sem(d))
            close(t["Agreement"][0][2:], np.exp(ci) if how == "log" else ci)
        with self.assertRaises(ValueError):
            tables("bland_altman", rows + [[1, 0]], loaTransform="ratio")

    def test_repeated_pairs(self):
        d = np.array([[1, 4, 1], [1, 1, 1], [6, 9, 6], [1, -2, 1]])
        rows = [[str(i), v + 10.0, 10] for i, r in enumerate(d) for v in r.tolist()]
        t = tables("bland_repeats", rows, agreementBoot=250, seed=3, loaCoverage=0.9)
        within = np.var(d, axis=1, ddof=1).mean()
        between = np.var(d.mean(1), ddof=1) - within / 3
        close(t["Variance components"][0][2:], [within, between, between, np.sqrt(between + within)])
        close(
            [r[1] for r in t["Agreement"]],
            d.mean() + stats.norm.ppf(0.95) * np.sqrt(between + within) * np.array([0, -1, 1]),
        )
        repeat = tables("bland_repeats", rows, agreementBoot=250, seed=3, loaCoverage=0.9)
        self.assertEqual(t["Agreement"], repeat["Agreement"])
        with self.assertRaises(ValueError):
            run("bland_repeats", [[n, n, n] for n in range(10)])

    def test_concordance_moments(self):
        x = np.array([2, 4, 5, 4, 2, 6, 9])
        y = np.array([3, 5, 9, 4, 4, 6, 10])
        t = tables("concordance", np.c_[x, y].tolist())
        r = stats.pearsonr(x, y).statistic
        v = 2 * np.std(x) * np.std(y) / (np.var(x) + np.var(y) + np.mean(x - y) ** 2)
        close([u[1] for u in t["Concordance"]][:3], [r * v, r, v])
        close(tables("concordance", np.c_[x, x].tolist())["Concordance"][0][1:], [1, 1, 1])

    def test_shifted_median_and_ties(self):
        data = [
            [1, 4],
            [1, 4],
            [3, 9],
            [3, 10],
            [4, 9],
            [5, 7],
            [6, 15],
            [7, 17],
            [8, 19],
            [9, 21],
            [10, 23],
            [11, 25],
            [12, 27],
        ]
        x, y = np.array(data).T
        slopes = sorted(
            (y[i] - y[j]) / (x[i] - x[j]) if x[i] != x[j] else float("inf")
            for i in range(len(x))
            for j in range(i)
            if x[i] - x[j] != y[j] - y[i]
        )
        off = sum(v < -1 for v in slopes)
        b = np.median(slopes[2 * off :])
        t = tables("passing_bablok", data)
        close([q[1] for q in t["Coefficients"]], [np.median(y - b * x), b])
        self.assertEqual(t["Fit details"][0][2:6], [1, 1, 2, off])
        self.assertEqual(tables("passing_bablok", data[::-1])["Coefficients"], t["Coefficients"])
        exact = tables("passing_bablok", [[j, 0.75 * j + 2] for j in range(70)])["Coefficients"]
        close(exact[0][1:], [2] * 3)
        close(exact[1][1:], [0.75] * 3)
        with self.assertRaises(ValueError):
            run("passing_bablok", [[v, 10 - v] for v in range(9)])

    def test_missing_and_complete_ratings(self):
        rows = [[1, 1, 2], [3, 3, 3], [2, 1, 3], [1, 1, 1], [None, 1, 1], [2, 3, None], [3, None, None]]
        expected = brute_alpha(rows, lambda i, j: float(i != j))
        pool = [z for r in rows[:-1] for z in r if z is not None]
        ordinal = brute_alpha(
            rows,
            lambda i, j: (
                (
                    sum(pool.count(v) for v in range(min(i, j), max(i, j) + 1))
                    - 0.5 * (pool.count(i) + pool.count(j))
                )
                ** 2
            ),
        )
        t = tables("rater_agreement", rows, ratingScale="ordinal", ratingWeights="quadratic")
        close([r[1] for r in t["Reliability"]], [expected, ordinal])
        a = np.array([[r.count(v) for v in (1, 2, 3)] for r in rows[:4]])
        close([r[-1] for r in t["Complete ratings"]], [fleiss_kappa(a, m) for m in ("fleiss", "randolph")])
        r = np.array(rows[:4] + [rows[5]], dtype=object)
        close(
            t["Pairwise agreement"][0][-2:],
            [
                cohen_kappa_score(r[:, 0].astype(int), r[:, 1].astype(int), weights=w)
                for w in (None, "quadratic")
            ],
        )
        close(
            np.array(t["Coincidences"], object)[:, 1:].astype(float).sum(0), [pool.count(i) for i in (1, 2, 3)]
        )
        t = tables("rater_agreement", rows, ratingScale="interval")
        close(t["Reliability"][0][1], brute_alpha(rows, lambda i, j: (i - j) ** 2))

    def test_agreement_on_ranks(self):
        x = np.array(sample("kendall_w")["rows"])
        n, k = x.shape
        test = stats.friedmanchisquare(*x)
        t = tables("kendall_w", x.tolist(), rankPermute=250)
        close(t["Rank agreement"][0][2:6], [test.statistic / (k * (n - 1)), test.statistic, n - 1, test.pvalue])
        self.assertEqual(
            tables("kendall_w", [[i, i, i] for i in range(18)], rankPermute=499)["Rank agreement"][0][-1],
            1 / 500,
        )

    def test_reversed_scores(self):
        x = np.array(sample("cronbach")["rows"], float)
        x[:, 2] *= 2
        y = x.copy()
        y[:, 1] = 6 - x[:, 1]
        t = tables("cronbach", y.tolist(), reverseItems="2")
        k = x.shape[1]
        r = np.corrcoef(x.T)[np.triu_indices(k, 1)].mean()
        close(
            [u[1] for u in t["Internal consistency"]],
            [k / (k - 1) * (1 - np.var(x, axis=0).sum() / np.var(x.sum(1))), k * r / (1 + (k - 1) * r)],
        )
        close(t["Item diagnostics"][1][4], stats.pearsonr(x[:, 1], x.sum(1) - x[:, 1]).statistic)
        self.assertEqual(t["Item diagnostics"][1][1], "Yes")
        with self.assertRaises(ValueError):
            run("cronbach", reverseItems=[2, 2])

    def test_partial_auc_ties_classes_and_delong(self):
        y = np.array([0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 1])
        x = np.array(
            [
                [1, 3, 4, 7, 5, 6, 3, 8, 0, 2, 6],
                [2, 1, 4, 1, 4, 5, 2, 7, 1, 2, 4],
                [1, 2, 7, 4, 5, 2, 3, 4, 1, 2, 3],
            ]
        )
        t = tables(
            "roc",
            np.c_[y, -x.T].tolist(),
            rocDirection="low",
            rocLimit=0.3,
            rocIntervals="beta",
            adjust="bonferroni",
        )
        close([r[3] for r in t["Partial area"]], [roc_auc_score(y, v, max_fpr=0.3) for v in x])
        pairs = []
        for v in x:
            a = v[y == 1, None]
            b = v[y == 0]
            m = (a > b) + 0.5 * (a == b)
            pairs.append(m)
        delta = pairs[0] - pairs[1]
        se = np.sqrt(np.var(delta.mean(0), ddof=1) / 6 + np.var(delta.mean(1), ddof=1) / 5)
        p = stats.norm.sf(abs(delta.mean() / se)) * 2
        row = t["Paired DeLong comparisons"][0]
        close(row[2:5], [delta.mean(), se, p])
        close(row[-1], min(1, p * 3))
        self.assertEqual(t["Thresholds"][1][1], -8)
        close(t["Thresholds"][1][5:7], stats.binomtest(1, 5).proportion_ci())
        close(t["Thresholds"][1][7:9], stats.binomtest(6, 6).proportion_ci())
        identical = tables("roc", np.c_[y, x[0], x[0]].tolist())["Paired DeLong comparisons"][0]
        self.assertIsNone(identical[-1])


if __name__ == "__main__":
    unittest.main()
