"""Independent values for measures, ordering, matrix and biplot geometry."""

from pathlib import Path
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run


def table(a, key):
    return next(t["rows"] for t in a["tables"] if t["name"] == key)


class Multivariate(unittest.TestCase):
    def test_distance_map(self):
        rows = [["A", 0, 0], ["B", 3, 4], ["C", 3, 0]]
        a = run("distance_map", rows, matrixScale="raw")
        close([r[1:] for r in table(a, "Distances")], [[0, 5, 3], [5, 0, 4], [3, 4, 0]])
        a = run("distance_map", rows, matrixScale="raw", distanceMetric="cityblock")
        close([r[1:] for r in table(a, "Distances")], [[0, 7, 3], [7, 0, 4], [3, 4, 0]])
        self.assertRaises(ValueError, run, "distance_map", rows, matrixScale="raw", distanceMetric="cosine")

    def test_cluster_map(self):
        data = [["A", 0, 0], ["B", 0, 1], ["C", 0, 6], ["D", 0, 8]]
        a = run("cluster_map", data, clusterAxis="rows", matrixScale="raw", cutRows=2)
        self.assertEqual(len(a["plots"]), 2)
        merges = table(a, "Rows · merges")
        close([r[3:] for r in merges], [[1, 2], [2, 2], [6.5, 4]])
        leaves = table(a, "Rows · leaves")
        self.assertEqual([r[2] for r in leaves], [row[0] for row in table(a, "Ordered matrix")])
        self.assertEqual(
            {frozenset(r[2] for r in leaves if r[-1] == q) for q in (1, 2)}, {frozenset("AB"), frozenset("CD")}
        )
        self.assertEqual([p[0] for p in a["plots"][1]["series"][1]["points"]], list(range(4)))
        self.assertRaises(ValueError, run, "cluster_map", data, matrixScale="raw", cutRows=5)
        self.assertRaisesRegex(
            ValueError,
            "Ward",
            run,
            "cluster_map",
            data,
            matrixScale="raw",
            linkageMethod="ward",
            distanceMetric="cityblock",
        )

    def test_trees_and_matrix_stay_aligned(self):
        for metric in ["euclidean", "cosine", "cityblock", "canberra", "correlation", "chebyshev"]:
            for alg in ["complete", "average", "weighted", "single"]:
                a = run("cluster_map", distanceMetric=metric, linkageMethod=alg, cutCols=3, cutRows=3)
                grid, r, c = a["plots"]
                self.assertEqual(grid["series"][1], r["series"][0])
                self.assertEqual(grid["series"][2], c["series"][0])
                self.assertEqual(grid["categories"], c["categories"])
                self.assertEqual(grid["rowLabels"], r["categories"])
                for i, j, z, g, h in grid["series"][0]["points"]:
                    self.assertEqual(g, r["series"][1]["points"][int(j)][1])
                    self.assertEqual(h, c["series"][1]["points"][int(i)][1])

    def test_matrices(self):
        xy = [[1, 4, 2], [2, 3, 7], [3, 2, 7], [4, 1, 2]]
        a = run("correlogram", xy, adjust="bonferroni")
        cells = np.asarray(a["plots"][0]["series"][0]["points"])
        close(cells[:, 2].reshape(3, 3), [[1, -1, 0], [-1, 1, 0], [0, 0, 1]], atol=1e-14)
        close(cells[:, 3].reshape(3, 3), [[0, 0, 1], [0, 0, 1], [1, 1, 0]], atol=1e-10)
        pair = run("scatter_matrix", xy, pairBins=4)
        counts = pair["plots"][0]["series"][0]["points"]
        close([r[-1] for r in counts], [1, 1, 1, 1, 1, 1, 1, 1, 2, 0, 0, 2])
        self.assertEqual(len(pair["plots"][0]["series"][2]["points"]), 12)
        obs = [["A", 1, 5], ["B", 2, 3], ["A", 3, 4]]
        a = run("parallel_plot", obs, byLabel=True)
        self.assertEqual(table(a, "Axis limits"), [["b", 1, 3], ["c", 3, 5]])
        close(a["plots"][0]["series"][1]["points"], [[0, 1, 0], [1, 5, 0], [0, 3, 1], [1, 4, 1]])

    def test_biplot_scaling(self):
        xy = np.array([[1.0, 8.0], [2.0, 4.0], [1.0, 2.0], [6.0, 5.0], [4.0, 6.0]])
        for method in ["balanced", "scores", "variables"]:
            a = run("biplot", xy.tolist(), standardize=False, biplotScale=method, arrowLength=1.5)
            obs = np.asarray([r[2:] for r in table(a, "Biplot observations")])
            v = table(a, "Biplot variables")
            load = np.asarray([r[1:3] for r in v])
            close(obs @ load.T, xy - xy.mean(axis=0), atol=1e-13)
            close(np.array(a["plots"][0]["series"][1]["points"])[:, 2:], v[0][3] * load)
        a = run("pca", pcVertical=3, namePoints=True)
        self.assertTrue(a["plots"][0]["y"].startswith("PC3"))
        self.assertEqual(a["plots"][0]["series"][0]["labels"][0], "1")
        self.assertRaises(ValueError, run, "biplot", [[1, 2], [2, 4], [3, 6]])
        self.assertRaises(ValueError, run, "biplot", pcVertical=1)

    def test_dot_matrix_areas(self):
        a = run("dot_matrix", [["a", "first", -0.1, 4], ["b", "next", 1, 9]], matrixOrder="size")
        self.assertEqual(a["plots"][0]["categories"], ["b", "a"])
        close(a["plots"][0]["series"][0]["points"], [[1, 1, -0.1, 4], [0, 0, 1, 9]])
        self.assertRaises(ValueError, run, "dot_matrix", [["a", "b", 1, 1], ["a", "b", 2, 3]])


if __name__ == "__main__":
    unittest.main()
