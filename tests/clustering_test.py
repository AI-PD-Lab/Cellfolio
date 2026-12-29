"""Clustering invariants and independent scoring checks for the science worker."""

import os
import sys
import unittest
from pathlib import Path
import numpy as np
from numpy.testing import assert_allclose as close

os.environ["LOKY_MAX_CPU_COUNT"] = "1"
from sklearn.metrics import (
    silhouette_samples,
    calinski_harabasz_score,
    davies_bouldin_score,
    adjusted_rand_score,
)
from scipy.spatial.distance import cdist

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, sample
from clustering import pam, kfit, init_centers, widths


def tables(result):
    return {t["name"]: t["rows"] for t in result["tables"]}


class Partitions(unittest.TestCase):
    def setUp(self):
        self.x = np.array(sample("kmeans")["rows"])
        self.x = (self.x - self.x.mean(axis=0)) / self.x.std(axis=0)

    def test_quality(self):
        t = tables(run("kmeans"))
        groups = np.array([r[2] for r in t["Membership"]])
        centroids = np.array(t["Processed centers"])[:, 1:]
        sse = ((self.x - centroids[groups - 1]) ** 2).sum()
        s = silhouette_samples(self.x, groups)
        close([r[3] for r in t["Membership"]], s)
        close(
            t["Cluster quality"][0][3:],
            [
                sse,
                1 - sse / (self.x**2).sum(),
                s.mean(),
                calinski_harabasz_score(self.x, groups),
                davies_bouldin_score(self.x, groups),
            ],
        )
        self.assertEqual(len(t["Independent starts"]), 8)

    def test_rules_and_selection(self):
        expected = np.array([r[2] for r in tables(run("hierarchical"))["Membership"]])
        for method in ["lloyd", "hartigan", "macqueen"]:
            t = tables(run("kmeans", chooseK="silhouette", centerRule=method, minK=2, maxK=5, starts=2))
            self.assertEqual(t["Cluster quality"][0][0], 3)
            self.assertEqual(len(t["Membership by count"][0]), 6)
            self.assertEqual(len(t["Compared partitions"]), 4)
            self.assertEqual([x[0] for x in t["Compared partitions"] if x[1] == "Yes"], [3])
            self.assertEqual(adjusted_rand_score(expected, [r[2] for r in t["Membership"]]), 1)

    def test_transfers_cannot_improve(self):
        rng = np.random.default_rng(744)
        x = rng.normal(size=(70, 5))
        fit = kfit(x, init_centers(x, 5, rng, "plus"), "hartigan", 100)
        self.assertTrue(fit["converged"])
        previous = fit["sse"]
        for i, k in enumerate(fit["labels"]):
            if (fit["labels"] == k).sum() == 1:
                continue
            for other in range(5):
                labels = fit["labels"].copy()
                labels[i] = other
                means = np.vstack([x[labels == j].mean(axis=0) for j in range(5)])
                self.assertGreaterEqual(((x - means[labels]) ** 2).sum(), previous - 1e-10)

    def test_pam(self):
        x = self.x[:30]
        d = cdist(x, x, "cityblock")
        result = pam(d, 3, 200)
        picks = result["medoids"]
        close(result["cost"], d[:, picks].min(axis=1).sum())
        for j in range(3):
            for i in range(len(x)):
                alt = picks.copy()
                alt[j] = i
                self.assertGreaterEqual(d[:, alt].min(axis=1).sum(), result["cost"] - 1e-10)
        t = tables(run("kmedoids", chooseK="compare", distanceMetric="cityblock"))
        self.assertEqual(len(t["Representative observations"]), 3)
        self.assertEqual(len(t["Compared partitions"]), 5)

    def test_density(self):
        for alg in ("dbscan", "hdbscan", "optics"):
            t = tables(run("density_clusters", densityRule=alg))
            self.assertGreaterEqual(t["Cluster quality"][0][0], 2)
            self.assertGreater(t["Cluster quality"][0][2], 0)
            self.assertTrue(all(r[3] is None for r in t["Membership"] if r[2] == "Noise"))
        t = tables(run("density_clusters", densityRadius=1e-8))
        self.assertEqual(t["Cluster quality"][0][:3], [0, 0, 64])

    def test_posteriors(self):
        for kind in ("diag", "tied", "spherical", "full"):
            t = tables(run("gaussian_mixture", gmmCovariance=kind, starts=2))
            p = np.array([r[2:] for r in t["Posterior probabilities"]])
            close(p.sum(axis=1), 1)
            close(p.argmax(axis=1) + 1, [r[2] for r in t["Membership"]])
            close(p.max(axis=1), [r[6] for r in t["Membership"]])
        fit = tables(run("gaussian_mixture", chooseK="bic", gmmCovariance="diag", starts=2))
        chosen = [r for r in fit["Compared partitions"] if r[1]][0]
        self.assertEqual(chosen[9], min(r[9] for r in fit["Compared partitions"]))

    def test_row_identity(self):
        rows = [["x" + str(i), *r] for i, r in enumerate(self.x[:12].tolist())]
        rows[1][1] = None
        r = run("kmeans", rows, firstAsName=True, namePoints=True, mapBasis="features", mapX=3, mapY=1)
        t = tables(r)["Membership"]
        self.assertEqual(t[1][:2], [3, "x2"])
        close(t[1][4:6], self.x[2, [2, 0]])
        self.assertIn("1 incomplete row(s) omitted as whole rows.", r["notes"])
        self.assertEqual(sum(len(s.get("labels", [])) for s in r["plots"][0]["series"]), 11)
        labels = np.array([0, 0, 0, 1, -1])
        values = widths(cdist(self.x[:5], self.x[:5]), labels)
        self.assertEqual(values[3], 0)
        self.assertTrue(np.isnan(values[4]))

    def test_bad_parameters(self):
        for k, kw in [
            ("kmeans", dict(chooseK="bic")),
            ("kmedoids", dict(chooseK="compare", minK=4)),
            ("hierarchical", dict(linkageMethod="ward", distanceMetric="cosine")),
            ("kmeans", dict(mapY=1)),
        ]:
            with self.assertRaises(ValueError):
                run(k, **kw)


if __name__ == "__main__":
    unittest.main()
