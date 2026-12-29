"""Reference checks for projections, data identity and qualitative diagnostics."""

import sys
import os
import unittest
from pathlib import Path
import numpy as np
from numpy.testing import assert_allclose as close
from scipy.spatial.distance import pdist, squareform

os.environ["LOKY_MAX_CPU_COUNT"] = "1"
sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, sample
from manifold_map import curve, neighborhood


def tables(result):
    return {t["name"]: t["rows"] for t in result["tables"]}


def coords(r):
    return np.array([v[3:] for v in tables(r)["Coordinates"]])


class Components(unittest.TestCase):
    def test_graph(self):
        close(curve(0.1, 1), [1.57694343, 0.89506095], atol=2e-6)
        d = squareform(pdist(np.array(sample("umap")["rows"])))
        g, r, s = neighborhood(d, 12)
        close(g, g.T)
        close(g.diagonal(), 0)
        self.assertTrue(np.all((g >= 0) & (g <= 1 + 1e-12)))
        m = np.sort(d, axis=1)[:, 1:13]
        close(r, m[:, 0])
        close(np.exp(-(m - r[:, None]) / s[:, None]).sum(axis=1), np.log2(12), atol=1e-7)

    def test_neighborhood(self):
        for name in ("umap", "tsne", "mds", "pcoa", "isomap", "diffusion", "kernel_pca"):
            with self.subTest(method=name):
                out = run(name)
                # Rank-based definition independent of scikit-learn. Two coordinates
                # can fold a ring, so validate the reported fidelity directly.
                x = np.array(sample(name)["rows"])
                x = (x - x.mean(axis=0)) / x.std(axis=0)
                n = len(x)
                k = 10
                ranks = squareform(pdist(x)).argsort(axis=1).argsort(axis=1)
                near = squareform(pdist(coords(out))).argsort(axis=1)[:, 1 : k + 1]
                penalty = np.maximum(0, np.take_along_axis(ranks, near, axis=1) - k).sum()
                trust = 1 - 2 * penalty / (n * k * (2 * n - 3 * k - 1))
                close(tables(out)["Distance comparison"][0][2], trust, atol=2e-6)
                if name in ("umap", "tsne"):
                    self.assertGreater(trust, 0.97)
                if name in ("diffusion", "kernel_pca"):
                    v = run(name, embeddingDims="3")
                    self.assertGreater(tables(v)["Distance comparison"][0][2], trust)
                self.assertEqual(coords(out).shape, (200, 2))
                self.assertTrue(np.isfinite(coords(out)).all())
        a = run("umap", seed=457, graphEpochs=100)
        b = run("umap", seed=457, graphEpochs=100)
        close(coords(a), coords(b), atol=1e-9)
        self.assertGreater(tables(a)["Graph"][0][0], 1)

    def test_three_dimensions(self):
        r = run("umap", embeddingDims="3", graphEpochs=120)
        self.assertEqual(coords(r).shape, (200, 3))
        self.assertEqual(r["plots"][0]["series"][0]["shape"], "pointXYZ")
        self.assertEqual(r["plots"][1]["series"][0]["shape"], "points")

    def test_pcoa_recovers_euclidean_distances(self):
        x = np.random.default_rng(763).normal(size=(9, 2))
        d = squareform(pdist(x))
        for r in [run("pcoa", x.tolist(), matrixScale="raw"), run("pcoa", d.tolist(), distanceInput="matrix")]:
            close(pdist(coords(r)), pdist(x), atol=1e-10)
            close(tables(r)["Distance comparison"][0][4], 0, atol=1e-10)
        d[0, 1] = d[1, 0] = 20
        r = run("pcoa", d.tolist(), distanceInput="matrix", coordinateCorrection="lingoes")
        self.assertGreater(tables(r)["Lingoes adjustment"][0][0], 0)
        d[0, 1] = 3
        with self.assertRaises(ValueError):
            run("pcoa", d.tolist(), distanceInput="matrix")

    def test_factor_variance(self):
        r = run("factor_analysis")
        t = tables(r)
        for load, row in zip(t["Factor loadings"], t["Feature variance"]):
            sq = np.sum(np.square(load[1:]))
            close(sq, row[1])
            close(sq / (sq + row[2]), row[3])
        self.assertEqual(run("parallel_analysis")["highlights"][0]["value"], 2)
        r = run("nmf", nmfLoss="kullback-leibler")
        self.assertGreaterEqual(coords(r).min(), 0)
        self.assertGreaterEqual(np.array([v[1:] for v in tables(r)["Basis profiles"]]).min(), 0)
        r = run("ica")
        close(np.cov(coords(r).T, ddof=0), np.eye(2), atol=1e-9)

    def test_label_exclusion(self):
        x = sample("pcoa")["rows"][:27]
        named = [[str(j), "A" if j % 2 == 0 else "B", *row] for j, row in enumerate(x)]
        named[3][2] = None
        r = run("pcoa", named, projectionKeys="both", namePoints=True)
        reference = run("pcoa", x[:3] + x[4:])
        close(coords(r), coords(reference))
        self.assertEqual(tables(r)["Coordinates"][3][:3], [5, "4", "A"])
        self.assertEqual(len(r["plots"][0]["series"]), 2)

    def test_color_by_raw_measure(self):
        rows = sample("umap")["rows"]
        out = run("umap", colorFeature=3, embeddingDims="3", graphEpochs=70)
        for p, shape in zip(out["plots"], ["colorXYZ", "heatPoints"]):
            s = p["series"][0]
            self.assertEqual(s["shape"], shape)
            self.assertEqual(s["name"], "Feature C")
            close([q[-1] for q in s["points"]], [r[2] for r in rows])
        with self.assertRaises(ValueError):
            run("color_bubble", [[1, 2, -1, 3]])

    def test_validation(self):
        for key, options in [
            ("umap", dict(graphSpread=0.1, minSpread=0.5)),
            ("tsne", dict(mapPerplexity=400)),
            ("ica", dict(latentCount=12)),
            ("nmf", dict(pcHorizontal=2)),
        ]:
            with self.assertRaises(ValueError):
                run(key, **options)


if __name__ == "__main__":
    unittest.main()
