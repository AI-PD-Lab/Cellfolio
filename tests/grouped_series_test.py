from pathlib import Path
import math
import sys
import unittest
from numpy.testing import assert_allclose

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze


def run(headers, rows, method="replicates", **opts):
    return analyze({"method": method, "table": {"headers": headers, "rows": rows}, "options": opts})


class Series(unittest.TestCase):
    def test_group_means_and_missing_values(self):
        r = run(
            ["Time", "A · 1", "A · 2", "B · 1", "B · 2"],
            [[1, 2, 6, 3, 7], [2, None, None, 4, 10], [3, 4, 5, None, 8]],
            seriesWidth=2,
            error="sd",
            seriesPoints=True,
        )
        a, b, c, d, e = r["tables"][0]["rows"]
        self.assertEqual(a[:4], [1, "A", 2, 4.0])
        assert_allclose(a[4:6], [4 - math.sqrt(8), 4 + math.sqrt(8)])
        self.assertEqual(b[-1], 3)
        self.assertEqual(c[1], "B")
        self.assertEqual(d[3], 7)
        self.assertEqual(e, [3, "B", 1, 8, None, None, 3])
        self.assertIn("no error bar", r["notes"][0])
        s = r["plots"][0]["series"]
        self.assertEqual(
            [o["shape"] for o in s], ["nested", "lineerror", "lineerror", "nested", "linepoints", "error"]
        )
        self.assertTrue(s[2]["continueSeries"])
        self.assertEqual(s[4]["points"][-1], [3, 8])
        self.assertEqual(len(s[-1]["points"]), 2)

    def test_stored_summary_units(self):
        for fmt, values, lo, hi in [
            ("se", [3, 0.5], 2.5, 3.5),
            ("sd", [3, 0.5], 2.5, 3.5),
            ("cv", [-20, 10], -22, -18),
            ("sdn", [5, 2, 25], 3, 7),
            ("sen", [3, 2, 25], 1, 5),
            ("cvn", [20, 10, 25], 18, 22),
            ("bounds", [5, 2, 7], 2, 7),
            ("distances", [5, 2, 1], 4, 7),
        ]:
            with self.subTest(fmt=fmt):
                data = [0] + values * 2
                h = ["T"] + [k + " · " + str(i) for k in ["A", "B"] for i in range(len(values))]
                r = run(h, [data], seriesData=fmt)
                self.assertEqual(len(r["plots"][0]["series"]), 2)
                for row in r["tables"][0]["rows"]:
                    self.assertEqual(row[3:6], [values[0], lo, hi])
                    self.assertEqual(row[2], 25 if fmt.endswith("n") else None)

    def test_invalid_blocks(self):
        for opts, txt in [
            (dict(seriesWidth=2), "equal groups"),
            (dict(seriesData="sdn"), "N in row"),
            (dict(seriesData="bounds"), "limits"),
            (dict(seriesData="distances"), "Error size"),
        ]:
            with self.assertRaisesRegex(ValueError, txt):
                run(["X", "Y", "Low", "High"], [[1, 10, 2, -1]], **opts)
        with self.assertRaisesRegex(ValueError, "Status"):
            run(["T", "A"], [[5, 2]], "reshape", reshape="events")

    def test_factorial_inputs_keep_source_indices(self):
        r = run(
            ["Condition", "A 1", "A 2", "B 1", "B 2"],
            [["Early", 0, None, 6, 8], ["Late", 7, 8, 2, 3]],
            "reshape",
            reshape="blocks",
            seriesWidth=2,
        )
        rows = r["tables"][0]["rows"]
        self.assertEqual(rows[1], ["Early", "B", 6, 1, 1])
        self.assertEqual(rows[-1], ["Late", "B", 3, 2, 2])
        self.assertEqual(len(rows), 7)

    def test_event_inputs_preserve_censoring_and_ties(self):
        r = run(["Day", "A", "B"], [[0, 0, None], [1, 1, 0], [2, None, 1]], "reshape", reshape="events")
        self.assertEqual(
            r["tables"][0]["rows"], [[0, 0, "A", 1], [1, 1, "A", 2], [1, 0, "B", 2], [2, 1, "B", 3]]
        )

    def test_existing_replicate_default_does_not_change(self):
        v = run(["T", "First", "Second"], [[1, 3, 6], [2, 7, 9]], error="sem")
        self.assertEqual(v["tables"][0]["headers"], ["X", "N", "Center", "Low", "High"])
        self.assertEqual(v["tables"][0]["rows"][0], [1, 2, 4.5, 3, 6])
