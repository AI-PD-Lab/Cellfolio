"""Reference checks for probabilities, quantiles, likelihood and simulated nulls."""

import sys, unittest
from pathlib import Path
import numpy as np
from scipy import stats

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, close, sample, analyze
from probability import LAWS, DISCRETE, FITTED, GOT, estimate


def calc(k, mode, **kw):
    d = analyze({"method": "distribution_calc", "options": dict(law=k, lawTail=mode, **kw)})
    return d["tables"][0]["rows"][0][2:5]


class Laws(unittest.TestCase):
    def test_tails_and_coverage(self):
        for k in LAWS:
            with self.subTest(law=k):
                left = calc(k, "left")[2]
                right = calc(k, "right")[2]
                close(left + right, 1.0, atol=2e-8)
                inside = calc(k, "between")[2]
                outside = calc(k, "outside")[2]
                close(inside + outside, 1.0, atol=2e-8)
                l, h, p = calc(k, "central")
                self.assertTrue(l <= h)
                quantile, _, prob = calc(k, "quantile")
                self.assertTrue(np.isfinite(quantile))
                if k in DISCRETE:
                    self.assertGreaterEqual(p, 0.95 - 1e-8)
                    self.assertGreaterEqual(prob, 0.95 - 1e-8)
                else:
                    close([p, prob], [0.95, 0.95], atol=1.0e-7)

    def test_discrete_edges(self):
        for a, b in [(4, 4), (1.2, 1.8), (1.5, 4.7), (-1, 15), (3, 7)]:
            p = calc("binom", "between", lawTrials=10, lawChance=0.3, lawAt=a, lawTo=b)[2]
            close(p, sum(stats.binom.pmf(k, 10, 0.3) for k in range(11) if a <= k <= b))
        close(calc("hypergeom", "left")[2], stats.hypergeom.cdf(1, 100, 20, 15))
        close(calc("poisson", "right", lawAt=4)[2], stats.poisson.sf(3, 6))

    def test_fit(self):
        s = np.asarray(sample("fit_distribution")["rows"]).ravel()
        for k in FITTED:
            data = s if k != "beta" else s / (1 + s)
            r = run("fit_distribution", data[:, None].tolist(), fitLaw=k)
            model, params, ll, n = estimate(k, data)
            close(r["tables"][0]["rows"][0][2], np.sum(model.logpdf(data)), rtol=1e-7)
            close(r["tables"][0]["rows"][0][3], 2 * n - 2 * ll, rtol=1.0e-7)
        r = run("compare_distributions")
        rows = r["tables"][0]["rows"]
        close(sum(v[-1] for v in rows), 1.0)
        self.assertEqual(rows[0][0], "Lognormal")
        self.assertEqual([v[-2] for v in rows], sorted(v[-2] for v in rows))

    def test_bootstrap(self):
        y = np.sort(np.array(sample("test_distribution")["rows"]).ravel())
        for k in GOT:
            dist, *_ = estimate(k, y)
            j = np.arange(1, len(y) + 1)
            ad = -len(y) - np.sum((2 * j - 1) * (dist.logcdf(y) + dist.logsf(y[::-1]))) / len(y)
            for label, known in [
                ("ks", stats.kstest(y, dist.cdf).statistic),
                ("ad", ad),
                ("cvm", stats.cramervonmises(y, dist.cdf).statistic),
            ]:
                r = run("test_distribution", gofLaw=k, lawDistance=label, lawReps=149)
                v, hits, n, p = r["tables"][0]["rows"][0][2:6]
                close(v, known, rtol=1.0e-7)
                close(p, (hits + 1) / (n + 1))
        self.assertEqual(run("test_distribution", seed=435), run("test_distribution", seed=435))

    def test_bad_values(self):
        with self.assertRaises(ValueError):
            calc("hypergeom", "left", lawHits=150)
        with self.assertRaises(ValueError):
            calc("triang", "central", lawMode=25)
        with self.assertRaises(ValueError):
            run("fit_distribution", fitLaw="beta")
        with self.assertRaises(ValueError):
            run("test_distribution", [[1]] * 9)


if __name__ == "__main__":
    unittest.main()
