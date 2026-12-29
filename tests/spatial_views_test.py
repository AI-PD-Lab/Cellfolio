"""Reference geometry, extrapolation and conservation checks for spatial views."""

import sys
import unittest
from pathlib import Path
import numpy as np
from numpy.testing import assert_allclose as close

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run


def results(record, key):
    return next(t["rows"] for t in record["tables"] if t["name"] == key)


class Spatial(unittest.TestCase):
    def test_scatter_and_trajectory(self):
        rows = [[0, 1, 1, "A", "start"], [1, 2, 2, "B", "r"], [3, 5, 1, "A", "end"], [1, 2, -1, "B", "s"]]
        a = run("trajectory3d", rows)
        close([r[-1] for r in results(a, "Tracks")], [5, 3])
        self.assertEqual(a["plots"][0]["series"][0]["labels"], ["start", "end"])
        self.assertRaises(ValueError, run, "trajectory3d", rows[:3])
        b = run("scatter3d", rows[:3])
        close(results(b, "Groups")[1][1:], [1, 1, 2, 2])

    def test_arrow_lengths(self):
        a = run("vectors3d", [[1, 2, 4, 0, 3, -4], [2, 3, 7, 0, 0, 0]], spaceNormalize=True, spaceArrow=10)
        close(a["plots"][0]["series"][0]["points"], [[1, 2, 4, 1, 8, -4, 5], [2, 3, 7, 2, 3, 7, 0]])

    def test_columns_and_spectra(self):
        a = run("bars3d", [["q", "w", -4], ["q", "w", 2], ["w", "q", 3]])
        self.assertEqual(results(a, "Heights"), [["q", "w", -1, 2], ["w", "q", 3, 1]])
        b = run("ridges3d", [[2, 2, 3], [1, 3, 2]])
        close(b["plots"][0]["series"][1]["points"], [[1, 1, 2], [2, 1, 3]])

    def test_interpolation(self):
        rows = [[0, 0, 1], [1, 0, 3], [0, 1, 4]]
        self.assertRaises(ValueError, run, "surface3d", rows)
        self.assertRaises(ValueError, run, "surface3d", [[0, 0, 0], [1, 1, 2], [2, 2, 3]], spaceMode="linear")
        a = run("surface3d", rows, spaceMode="linear", spaceGrid=9)
        z = results(a, "Surface grid")
        self.assertEqual(len([v for v in z if v[-1] is None]), 36)
        for x, y, h in z:
            if x + y > 1:
                self.assertIsNone(h)
            else:
                close(h, 1 + 2 * x + 3 * y)
        self.assertEqual(len(a["plots"][0]["series"][0]["points"]), 45)
        b = run("surface3d", rows, spaceMode="nearest")
        self.assertTrue(all(v[-1] in (1, 3, 4) for v in results(b, "Surface grid")))

    def test_contour_area(self):
        rows = [[x, y, x * x + y * y] for x in range(-2, 3) for y in range(-2, 3)]
        a = run("contours", rows, heightBands=5)
        bands, lines, sites = a["plots"][0]["series"]
        self.assertEqual(a["plots"][0]["domain"], [0, 8])
        self.assertEqual(len(sites["points"]), len(rows))
        self.assertTrue(any(v[-1] > 0 for v in bands["points"]))
        polys = {}
        for x, y, z, k, r in bands["points"]:
            polys.setdefault((k, r), []).append((x, y))
        # Holes wind in the opposite direction. Signed area must equal the whole grid.
        total = 0
        for path in polys.values():
            self.assertEqual(path[0], path[-1])
            total += sum(x * v - y * u for (x, y), (u, v) in zip(path, path[1:])) / 2
        close(total, 16)
        self.assertEqual(len(set(v[2] for v in lines["points"])), 4)
        self.assertRaises(ValueError, run, "contours", [[x, y, 1] for x, y, _ in rows])

    def test_density(self):
        a = run(
            "density_contours", [[1, 1], [2, 1], [2, 2], [3, 4], [1, 2], [0, 2]], spaceGrid=40, densitySpan=1.5
        )
        row = results(a, "Smoothing")[0]
        close(row[1], 1.5 * 6 ** (-1 / 6))
        z = np.array(results(a, "Surface grid"))
        volume = np.trapezoid(np.trapezoid(z[:, 2].reshape(40, 40), np.unique(z[:, 0])), np.unique(z[:, 1]))
        self.assertTrue(0.94 < volume <= 1)
        self.assertRaises(ValueError, run, "density_contours", [[0, 1], [0, 1], [1, 2], [2, 3]])

    def test_bin_conservation(self):
        rng = np.random.default_rng(42)
        rows = rng.normal(size=(1200, 3)).tolist() + [[1, 1, None]]
        for k in ("hexbin", "bins2d"):
            a = run(k, rows, spaceUnit="percent", spaceCut=3)
            cells = results(a, "Bin centers")
            close(sum(v[3] for v in cells), 100)
            self.assertEqual(sum(v[2] for v in cells), 1201)
            self.assertEqual(len(a["plots"][0]["series"][0]["points"]), sum(v[-1] for v in cells))
            b = run(k, rows, spaceUnit="sum")
            close(sum(v[3] for v in results(b, "Bin centers")), sum(v[-1] for v in rows[:-1]))
            self.assertRaises(ValueError, run, k, [[1, 2], [2, 3]], spaceUnit="sum")
        c = run("bins2d", [[0, 0], [2, 2], [1, 1]], spaceBins=2)
        close(np.array(results(c, "Bin centers"))[:, :3], [[0.5, 0.5, 1], [1.5, 1.5, 2]])


if __name__ == "__main__":
    unittest.main()
