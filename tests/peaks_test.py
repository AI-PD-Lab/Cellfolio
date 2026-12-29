"""Peak isolation, area and measurement-error regression cases."""

import sys, unittest
from pathlib import Path
import numpy as np
from scipy import stats, integrate

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, close, sample


def result(m, data=None, **kw):
    return {t["name"]: t["rows"] for t in run(m, data, **kw)["tables"]}


class Peaks(unittest.TestCase):
    def test_signed_areas(self):
        data = [[0, 0], [1, 2], [4, -1], [5, 0], [6, 1], [9, 0]]
        r = result("peak_area", data)
        close(r["Areas"][0][3:], [3 + 2, -1, 4, 6, 3, 5, -1, 4, 6])
        regions = r["Regions"]
        close([v[4] for v in regions], [0, 3, 5])
        close([v[5] for v in regions], [3, 5, 9])
        close([v[11] for v in regions], [1.5, 1, 2])
        close([v[12] for v in regions], [3, -1, 2])
        close(sum(v[14] for v in regions), 1)
        s = result("peak_area", data, peakSide="high", peakMinimum=70, peakRelative=True)
        self.assertEqual([v[2] for v in s["Regions"]], ["Yes", "No", "No"])
        close(s["Areas"][0][-5:], [1, 3, 0, 3, 3])

    def test_baselines(self):
        data = [[0, 1, 1], [1, 2, 4], [2, 3, 3], [3, 4, 8], [4, 5, 5]]
        r = result("peak_area", data, peakBase="column", peakClip=True, peakFrom=0.5, peakTo=3.5)
        close([v[12] for v in r["Regions"]], [1.75, 3.5])
        r = result("peak_area", [[v[0], v[2]] for v in data], peakBase="ends")
        close([v[12] for v in r["Regions"]], [2.0, 4.0])
        r = result(
            "peak_area", data, peakBase="column", peakClip=True, peakFrom=0.5, peakTo=3.5, peakInclude=False
        )
        self.assertEqual(r["Areas"][0][7], 0)

    def test_repeated_and_independent(self):
        x = np.array([0, 2, 4, 7, 9])
        y = np.arange(20).reshape(5, 4)
        data = np.c_[x, y].tolist()
        s = result("auc_replicates", data)
        areas = integrate.trapezoid(y, x, axis=0)
        close([v[1] for v in s["Areas by subject"]], areas)
        close(s["Area uncertainty"][0][:3], [areas.mean(), stats.sem(areas), 3])
        d = result("auc_replicates", data, aucMean="independent")
        w = [1.0, 2.0, 2.5, 2.5, 1.0]
        close(d["Area uncertainty"][0][1], np.linalg.norm(w * stats.sem(y, axis=1)))
        self.assertLess(d["Area uncertainty"][0][1], s["Area uncertainty"][0][1])
        with self.assertRaises(ValueError):
            result("auc_replicates", data, aucMean="independent", peakBase="first")

    def test_prominence_in_x_units(self):
        data = [[0, 0], [2, 3], [3, 0], [4, 0], [6, 5], [9, 0]]
        t = result("peak_find", data)["Detected peaks"]
        close([row[5] for row in t], [1.5, 2.5])
        t = result("peak_find", data, peakDistance=5)["Detected peaks"]
        close([r[2] for r in t], [6])
        t = result("peak_find", [[x, -y] for x, y in data], peakDirection="min")["Detected peaks"]
        close([row[5] for row in t], [1.5, 2.5])

    def test_prominent_and_hidden_peaks(self):
        a = result("peak_fit")
        close([r[1] for r in a["Components"]], [4.6, 6.75], atol=0.04)
        close([r[3] for r in a["Components"]], np.array([0.83, 1.07]) * np.sqrt(8 * np.log(2)), atol=0.06)
        starts = a["Starting positions"]
        self.assertEqual(
            min(r[1] for r in starts if r[1] != None), next(r[1] for r in starts if r[-1] == "Yes")
        )
        self.assertGreater(a["Fit diagnostics"][0][2], 0.998)

    def test_shared_width_and_shapes(self):
        x = np.linspace(0, 10, 101)
        for key, q in [("gauss", 0), ("voigt", 0.32), ("lorentz", 1)]:
            v = (2 * (x[None, :] - np.array([[2], [7]])) / 1.3) ** 2
            y = 1.2 - np.array([2.0, 3.0]) @ ((1 - q) * np.exp(-np.log(2) * v) + q / (1 + v))
            a = result(
                "peak_fit",
                np.c_[x, y, 1 + x].tolist(),
                peakShape=key,
                peakDirection="min",
                peakShare=True,
                peakOffset="fixed",
                baseline=1.2,
                peakSD=True,
                peakLock=True,
                peakStart=[2.0, 7.0],
            )
            close([r[3] for r in a["Components"]], [1.3] * 2, atol=1e-6)
            close([r[2] for r in a["Components"]], [-2, -3], atol=1e-6)
            close(a["Fit diagnostics"][0][-1], q, atol=1e-6)
            close(
                [r[4] for r in a["Components"]],
                -np.array([2, 3]) * 1.3 * (np.sqrt(np.pi / (4 * np.log(2))) * (1 - q) + q * np.pi / 2),
                atol=1e-6,
            )


if __name__ == "__main__":
    unittest.main()
