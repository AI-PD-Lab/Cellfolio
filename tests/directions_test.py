"""Reference values, permutations of the angular origin and limits at the seam."""

import sys
import unittest
from pathlib import Path
import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run
from directions import statistic


def analyze(rows=None, **opts):
    return run("direction_stats", rows, **opts)


def table(out, prefix):
    return next(t["rows"] for t in out["tables"] if t["name"].startswith(prefix))


def summary(out):
    return table(out, "Circular summary")[0]


class DirectionTests(unittest.TestCase):
    def test_correct_units_and_dispersion(self):
        angles = np.array([-156.4, -45.9, 27.0, 75.3, 25.9, 408.8, 29.3, 721.22])
        rad = np.deg2rad(angles)
        for k in (1, 2):
            for x, unit in [(angles, "deg"), (rad, "rad")]:
                r = analyze(x[:, None].tolist(), angleUnit=unit, angleKind="axis" if k == 2 else "direction")
                name, n, zero, mean, R, var, sd = summary(r)
                self.assertEqual((n, zero), (len(x), 0))
                close(mean, np.rad2deg(stats.circmean(k * rad)) / k, atol=1e-10)
                close(var, stats.circvar(k * rad))
                close(sd, np.rad2deg(stats.circstd(k * rad)) / k)
                close(R, stats.directional_stats(np.c_[np.cos(k * rad), np.sin(k * rad)]).mean_resultant_length)
                self.assertEqual(sum(row[3] for row in table(r, "Direction sectors")), len(x))
                close(sum(row[4] for row in table(r, "Direction sectors")), 1.0)

    def test_wrap_and_rotation(self):
        angles = np.array([-8, -5, -3, -1, 1, 3, 5, 8, 0, 0], float)
        a = analyze(angles[:, None].tolist())
        b = analyze((angles[:, None] + 67.54).tolist(), sectorCount=30)
        self.assertEqual(summary(a)[3], 0)
        low, high, crosses, width = table(a, "Mean interval")[0][2:6]
        self.assertTrue(crosses)
        self.assertLess(high, 8)
        self.assertGreater(low, 352)
        close((high - low) % 360, width)
        close(summary(b)[3], 67.54)
        close(table(b, "Mean interval")[0][5], width)
        self.assertEqual(table(a, "Tests")[0][-3:], table(b, "Tests")[0][-3:])
        self.assertEqual(a, analyze(angles[:, None].tolist()))

    def test_zero_resultant_axis_and_small_sample(self):
        a = analyze([[0], [180], [0], [180], [180], [0]])
        self.assertEqual(summary(a)[3:], [None, 0, 1, None])
        self.assertEqual(table(a, "Tests")[0][-1], 1.0)
        self.assertIsNone(table(a, "Mean interval")[0][2])
        b = analyze([[0], [180], [0], [180], [0]], angleKind="axis")
        self.assertEqual(summary(b)[3:], [0, 1, 0, 0])
        self.assertEqual(b["plots"][0]["direction"]["period"], 180)
        c = analyze([[46.25]])
        close(summary(c)[3:], [46.25, 1, 0, 0])
        self.assertEqual(table(c, "Mean interval")[0][-1], "Fewer than five readings")
        self.assertFalse(any(t["name"].startswith("Tests") for t in c["tables"]))

    def test_vectors_positions_turns_and_missing(self):
        x = [[0, 0], [1, 0], [2, 0], [0, 1], [None, 0]]
        v = analyze(x, angleInput="components")
        b = analyze([[1, 1, 1, 1], [0, 1, 1, 1], [2, 3, 4, 3], [2, 2, 2, 3]], angleInput="positions")
        self.assertEqual(summary(v)[1:3], [3, 1])
        self.assertEqual(summary(v), summary(b))
        self.assertIsNone(table(v, "Displacements")[0][-1])
        close(summary(v)[3], np.rad2deg(np.arctan(0.5)))
        c = analyze(x, angleInput="components", angleFrame="compass")
        close(summary(c)[3], 90 - summary(v)[3])
        out = analyze([[350, 10], [5, 25], [90, 110]], angleInput="turns")
        close(summary(out)[3], 20)
        a = analyze([[1.5 * np.pi, 0], [0, 0.5 * np.pi]], angleInput="turns", angleUnit="rad")
        close(summary(a)[3], 90)
        self.assertEqual(table(a, "Paired changes")[0][-1], 90)

    def test_tail_and_seed(self):
        x = [[0], [0], [0], [0], [0], [0]]
        for k in ("v", "rayleigh", "kuiper"):
            row = table(analyze(x, angleTest=k, angleDraws=999), "Tests")[0]
            self.assertEqual(row[4], 1 if k == "kuiper" else 6)
            self.assertEqual(row[5:], [0, 999, 0.001, 0.001])
        y = analyze(x, angleTest="v", angleTarget=180)
        self.assertEqual(table(y, "Tests")[0][4], -6)
        self.assertEqual(table(y, "Tests")[0][-2], 1.0)
        z = analyze(x, angleTest="v", angleTarget=np.pi, angleUnit="rad")
        self.assertEqual(table(y, "Tests"), table(z, "Tests"))
        self.assertEqual(table(analyze(angleBoot=0), "Tests"), table(analyze(), "Tests"))
        obs = np.array([0.92, 0.1, 0.76, 0.35, 0.2, 0.26, 0.33])
        asc = np.sort(obs)
        n = len(obs)
        dplus = (np.arange(1, n + 1) / n - asc).max()
        dminus = (asc - np.arange(n) / n).max()
        close(statistic(obs, "kuiper", 0), dplus + dminus)
        close(statistic((obs + 0.35) % 1, "kuiper", 0), dplus + dminus)

    def test_bothedge_sectors_multiplicity_and_defaults(self):
        r = analyze([[0, 15], [15, None], [345, 345], [-15, 15], [-14, None], [14, 14]], angleDraws=999)
        self.assertEqual([x[1] for x in table(r, "Circular summary")], [6, 4])
        s = table(r, "Direction sectors")
        self.assertEqual([s[0][3], s[1][3]], [5, 1])
        tests = table(r, "Tests")
        self.assertEqual(len(tests), 2)
        p0, p1 = sorted(t[-2] for t in tests)
        self.assertEqual(sorted(t[-1] for t in tests), [min(1, p0 * 2), min(1, max(p0 * 2, p1))])
        r = analyze(angleTest="none", angleBoot=0)
        self.assertEqual([t["name"] for t in r["tables"]], ["Circular summary", "Direction sectors"])
        self.assertEqual(len(r["plots"]), 2)

    def test_invalid_requests(self):
        for rows, opts in [
            ([[0, 0]], dict(angleInput="components")),
            ([[1]], dict(angleInput="positions")),
            ([[1]], dict(angleInput="turns")),
            ([[1, 2, None, 4]], dict(angleInput="components")),
            ([[2]], dict(angleDraws=98)),
            ([[1]], dict(angleTest="direct")),
            ([[1]], dict(angleBoot=3)),
            ([[1]], dict(angleKind="linear")),
            ([[0]] * 600, dict(angleDraws=99999)),
            ([[1e17]], {}),
        ]:
            with self.assertRaises((ValueError, TypeError)):
                analyze(rows, **opts)


if __name__ == "__main__":
    unittest.main()
