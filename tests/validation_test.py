from pathlib import Path
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze


def run(name, rows, **opts):
    t = dict(headers=list("ABCD"[: len(rows[0])]), rows=rows)
    result = analyze(dict(method=name, table=t, options=opts))
    return {t["name"]: t["rows"] for t in result["tables"]}, result["plots"]


class Evaluation(unittest.TestCase):
    def test_precision(self):
        rows = [[0, 0.1], [0, 0.4], [1, 0.35], [1, 0.8]]
        stats, plots = run("precision_recall", rows)
        close(stats["Model performance"][0][-2:], [5 / 6, 0.75])
        xy = np.array(plots[0]["series"][0]["points"])
        close(np.trapezoid(xy[:, 1], xy[:, 0]), 5 / 6)
        tied = run("precision_recall", [[1, 0.4], [0, 0.4], [1, 0.4], [0, 0.4]])[0]
        close(tied["Model performance"][0][-2:], [0.5, 0.5])
        self.assertEqual(len(tied["Precision and recall"]), 1)

    def test_binary(self):
        rows = [[0, 0.1], [0, 0.4], [1, 0.35], [1, 0.8]]
        stats, plots = run("threshold", rows, decision=0.4)
        close(stats["Classification summary"][0][1:], [0.4, 1, 1, 1, 1, 0.5, 0.5, 0.5, 0, 0, 0])
        close(stats["Confusion matrices"][0][2:], [1, 1])
        self.assertEqual(plots[0]["categories"], ["0", "1"])
        a = run("threshold", rows, decision=2)[0]
        self.assertIsNone(a["Classification summary"][0][9])
        self.assertIsNone(a["Performance intervals"][2][4])

    def test_calibration(self):
        stats, plots = run("calibration", [[0, 0.2], [0, 0.2], [1, 0.6], [1, 0.6]], calibrationBins=2)
        close(stats["Calibration summary"][0][3:], [0.4, 0.5, 0.1, -np.mean(np.log([0.8, 0.6])), 0.3, 0.4])
        self.assertEqual(len(plots[0]["series"][0]["points"]), 2)
        a = run("calibration", [[0, 0], [1, 1], [0, 0], [1, 1]], binStrategy="quantile", calibrationBins=2)[0]
        close(a["Calibration summary"][0][-4:], 0, atol=1e-14)
        with self.assertRaises(ValueError):
            run("calibration", [[1, 1], [1, 1.3], [0, 1], [0, 0]])

    def test_multiclass(self):
        rows = [["A", "A"], ["A", "B"], ["B", "B"], ["B", "B"], ["C", "A"], ["C", "C"]]
        stats, plots = run("confusion", rows, normalization="true")
        close(stats["Classification"][0][1:3], [2 / 3, 0.5])
        close(np.asarray(plots[0]["series"][0]["points"])[:, 2].reshape(3, 3).sum(1), 1)
        close([r[1:] for r in stats["Counts"]], [[1, 1, 0], [0, 2, 0], [1, 0, 1]])
        with self.assertRaises(ValueError):
            run("confusion", rows, kappaWeight="linear")

    def test_agreement(self):
        rows = [[i, i + 2, i - 2] for i in range(1, 8)]
        r = run("icc", rows)[0]["Reliability"]
        close(r[-1][2:], [1, 1])
        self.assertLess(r[-2][2], 0.75)
        r = run("prediction", [[i, i, i + 2] for i in range(1, 8)])[0]["Prediction scores"]
        close(r[0][2:], [0, 0, 0, 0, 1, 1, 1])
        close(r[1][2:], [2, 2, 2, 2, 0, 1, 2 / 3])


if __name__ == "__main__":
    unittest.main()
