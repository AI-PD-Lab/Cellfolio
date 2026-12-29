"""Reference calculations for long data, summaries, ratios and margins."""

import sys
import unittest
from pathlib import Path
import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats
from statsmodels.stats.weightstats import ttost_ind, ttost_paired

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run


def tables(name, x=None, **kw):
    return [t["rows"] for t in run(name, x, **kw)["tables"]]


class ExtendedTests(unittest.TestCase):
    def setUp(self):
        self.x = np.array([[4, 5], [2, 4], [4, 2], [5, 4], [3, 1], [9, 6.0]])
        self.y = self.x.tolist()

    def test_tost(self):
        x, y = self.x.T
        for model, ref in [
            ("welch", ttost_ind(x, y, -3, 2, usevar="unequal")),
            ("student", ttost_ind(x, y, -3, 2)),
            ("paired", ttost_paired(x, y, -3, 2)),
        ]:
            r = tables("equivalence", self.y, sampleDesign=model, marginLo=-3, marginHi=2)
            close(r[0][0][3], ref[0])
            close([r[1][k][3] for k in range(2)], [ref[1][1], ref[2][1]])
            close(r[2][0][0], 0.9)
            one = tables("equivalence", self.y, sampleDesign=model, marginType="upper", marginHi=2)
            close(one[0][0][3], ref[2][1])
        rr = tables("equivalence", self.y, marginScale="ratio", sampleDesign="paired")
        close(rr[0][0][3], ttost_paired(np.log(x), np.log(y), np.log(0.8), np.log(1.25))[0])
        one = tables("equivalence", [[1], [2], [3]], reference=2)
        close(one[0][0][0], 0)
        self.assertRaises(ValueError, run, "equivalence", self.y, marginLo=3, marginHi=1)

    def test_ratios(self):
        x, y = self.x.T
        r = tables("ratio_test", self.y, sampleDesign="paired", ratioNull=1.3)[0][0]
        fit = stats.ttest_1samp(np.log(x / y), np.log(1.3))
        close(r[:3], np.exp([np.mean(np.log(x / y)), *fit.confidence_interval()]))
        close(r[-1], fit.pvalue)
        self.assertRaises(ValueError, run, "ratio_test", [[0, 1], [1, 2]])
        f = tables("variance_ratio", self.y)
        close(f[1][1][1], x.std() / y.std())
        close(f[2][0][-1], stats.f.sf(x.var() / y.var(), 5, 5) * 2)

    def test_trimmed(self):
        x = np.array([0, 2, 4, 8, 90])
        y = np.array([2, 4, 7, 9, 13])
        tab = tables("trimmed_t", np.column_stack([x, y]).tolist())
        close(tab[0][0][4], 14 / 3)
        vv = np.var([2, 2, 4, 8, 8], ddof=3) + np.var([4, 4, 7, 9, 9], ddof=3)
        close(tab[1][0][3], (-6 / 3) / np.sqrt(vv / 3))

    def test_summary(self):
        x, y = self.x.T
        rows = [[g.mean().item(), g.std(ddof=1).item(), len(g)] for g in [x, y]]
        for k in ("paired", "welch", "student"):
            t = tables("summary_t", rows, summaryT=k, withinCorr=np.corrcoef(x, y)[0, 1])
            close(t[1][0], tables(k, self.y)[1][0][:-1])
            if k == "welch":
                sem = [[m, float(s / np.sqrt(n)), n] for m, s, n in rows]
                close(tables("summary_t", sem, groupSummary="sem")[1][0], t[1][0])
        single = tables("summary_t", rows[:1], summaryT="one", reference=3)
        close(single[1][0][-1], stats.ttest_1samp(x, 3).pvalue)
        d = tables("summary_anova", rows, summaryFollow="all")
        close(d[1][0][0], stats.ttest_ind(x, y).statistic ** 2)
        close(d[-1][0][-1], stats.ttest_ind(x, y).pvalue)
        d = tables("summary_anova", rows, summaryF="unequal")
        close(d[1][0][0], stats.ttest_ind(x, y, equal_var=False).statistic ** 2)

    def test_long(self):
        rows = [["A", x, i] for i, (x, y) in enumerate(self.y)] + [
            ["B", y, i] for i, (x, y) in reversed(list(enumerate(self.y)))
        ]
        d = tables("t_long", rows, longT="paired")
        close(d[-1], self.x)
        close(d[1][0], tables("paired", self.y)[1][0])
        self.assertRaises(ValueError, run, "t_long", rows + [rows[0]], longT="paired")
        independent = [r[:2] for r in rows]
        close(tables("t_long", independent)[1][0], tables("welch", self.y)[1][0])
        close(tables("anova_long", independent)[1][0][1:], tables("anova", self.y)[1][0][1:])

    def test_orthogonal(self):
        results = tables("planned_trend", trendScores="1 2 4 8", trendOrder="all")
        w = np.asarray([r[1:] for r in results[2]])
        close(w @ w.T, np.eye(3), atol=1e-12)
        close(np.sum(w, axis=1), 0, atol=1e-12)
        for k, design in [("student", "pooled"), ("paired", "paired"), ("welch", "separate")]:
            v = tables("contrasts", self.y, contrastError=design)
            close(v[1][0][1:8], tables(k, self.y)[1][0][:-1])
        self.assertRaises(ValueError, run, "contrasts", self.y, customWeights="1 2")
        self.assertRaises(ValueError, run, "planned_trend", self.y, trendOrder="quadratic")


if __name__ == "__main__":
    unittest.main()
