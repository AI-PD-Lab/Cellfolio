"""Independent multivariate reductions and distance-statistic checks."""

import sys, unittest
from pathlib import Path
import numpy as np
from scipy import stats
from scipy.spatial.distance import pdist, squareform

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, close, sample, analyze


def tables(key, data=None, **kw):
    if data is None:
        data = sample(key)["rows"]
    d = analyze(
        {
            "method": key,
            "table": {"headers": ["C" + str(i) for i in range(len(data[0]))], "rows": data},
            "options": kw,
        }
    )
    return {t["name"]: t["rows"] for t in d["tables"]}


def sample_data(key):
    data = sample(key)["rows"]
    labels = np.array([row[0] for row in data])
    x = np.array([row[1:] for row in data])
    return labels, x


class Multivariate(unittest.TestCase):
    def test_hotelling_reduction(self):
        g, y = sample_data("hotelling")
        n = len(y) // 2
        a, b = y[:n], y[n:]
        delta = a.mean(0) - b.mean(0)
        t2 = n * delta @ np.linalg.solve(np.cov(a.T) + np.cov(b.T), delta)
        r = tables("hotelling")["Multivariate test"][0]
        close(r[0], t2)
        close(r[1], t2 * (2 * n - 4) / (3 * (2 * n - 2)))
        q = tables("manova", sample("hotelling")["rows"])
        for row in q["Multivariate tests"]:
            close(row[-1], r[-1])

    def test_pairs_by_key(self):
        g, y = sample_data("hotelling")
        n = len(y) // 2
        rows = [[str(key), str(i % n), *features.tolist()] for i, (key, features) in enumerate(zip(g, y))]
        rows = rows[:n] + rows[n:][::-1]
        r = tables("hotelling", rows, hotellingDesign="pairs")
        t = tables("hotelling", (y[:n] - y[n:]).tolist(), hotellingDesign="one")
        close(r["Multivariate test"], t["Multivariate test"])
        with self.assertRaises(ValueError):
            tables("hotelling", rows[:-1], hotellingDesign="pairs")

    def test_manova(self):
        groups, y = sample_data("manova")
        v = tables("manova")
        within = np.zeros((3, 3))
        by = [y[groups == key] for key in np.unique(groups)]
        for x in by:
            within += np.cov(x.T) * (len(x) - 1)
        total = np.cov(y.T) * (len(y) - 1)
        stats_rows = v["Multivariate tests"]
        close(stats_rows[0][2], np.linalg.det(within) / np.linalg.det(total))
        close(stats_rows[1][2], np.trace(np.linalg.solve(total, total - within)))
        for j, row in enumerate(v["Follow-up tests"]):
            f, p = stats.f_oneway(*[x[:, j] for x in by])
            close([row[1], row[4]], [f, p])
            self.assertGreaterEqual(row[5], row[4])
        h, r = sample_data("mancova")
        offsets = np.eye(3)[np.repeat(np.arange(3), 17)]
        coeff = np.linalg.lstsq(np.c_[offsets, r[:, 0] - r[:, 0].mean()], r[:, 1:], rcond=None)[0]
        t = tables("mancova")
        close([v[2] for v in t["Model means"]], coeff[:3].ravel())

    def test_distance_raw_and_matrix(self):
        g, x = sample_data("permanova")
        d = squareform(pdist(x))
        ids = np.triu_indices(len(x), 1)
        r = stats.rankdata(d[ids])
        same = g[ids[0]] == g[ids[1]]
        known = (r[~same].mean() - r[same].mean()) / (len(r) / 2)
        between = sum(
            sum(m) * (np.mean(x[m], axis=0) - x.mean(0)) @ (np.mean(x[m], axis=0) - x.mean(0))
            for m in (g == v for v in set(g))
        )
        within = sum(np.sum((x[m] - x[m].mean(0)) ** 2) for m in (g == v for v in set(g)))
        expected_f = between / 2 / (within / (len(g) - 3))
        for key, value in [("permanova", expected_f), ("anosim", known)]:
            v = tables(
                key, sample("permanova")["rows"], matrixScale="raw", multiPermute=199, distancePairs=True
            )
            z = tables(
                key,
                [[str(k), *row.tolist()] for k, row in zip(g, d)],
                distanceData="matrix",
                multiPermute=199,
                distancePairs=True,
            )
            close(z["Permutation test"], v["Permutation test"])
            estimate, hits, n, p, seed = v["Permutation test"][0]
            close([estimate, p], [value, (hits + 1) / (n + 1)])
            self.assertEqual(len(v["Pairwise tests"]), 3)

    def test_dispersion(self):
        labels, y = sample_data("dispersion_test")
        expected = np.concatenate(
            [
                np.linalg.norm(y[m] - np.mean(y[m], axis=0), axis=1)
                for m in (labels == k for k in np.unique(labels))
            ]
        )
        r = tables("dispersion_test", matrixScale="raw", multiPermute=99)
        close([v[1] for v in r["Centroid distances"]], expected)
        close(r["Permutation test"][0][0], stats.f_oneway(*np.split(expected, 3)).statistic)

    def test_blocks_and_mantel(self):
        g, y = sample_data("permanova")
        data = [[str(k), str(i % 17), *v.tolist()] for i, (k, v) in enumerate(zip(g, y))]
        r = tables("permanova", data, withinBlock=True, multiPermute=99)
        self.assertTrue(0 < r["Permutation test"][0][3] <= 1)
        with self.assertRaises(ValueError):
            tables("permanova", [[row[0], row[0], *row[2:]] for row in data], withinBlock=True)
        a = np.array(sample("mantel")["rows"])
        first = pdist(a[:, :2])
        second = pdist(a[:, 2:])
        for stat in ("pearson", "spearman"):
            ref = stats.pearsonr(first, second)[0] if stat == "pearson" else stats.spearmanr(first, second)[0]
            v = tables("mantel", matrixScale="raw", multiPermute=199, mantelStatistic=stat)
            w = tables(
                "mantel",
                np.c_[squareform(first), squareform(second)].tolist(),
                distanceData="matrix",
                multiPermute=199,
                mantelStatistic=stat,
            )
            close(v["Mantel test"][0][0], ref)
            close(w["Mantel test"], v["Mantel test"])


if __name__ == "__main__":
    unittest.main()
