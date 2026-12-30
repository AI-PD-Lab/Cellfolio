"""Position and aggregation fixtures for sparse maps and the graph gallery."""

import sys
import unittest
from pathlib import Path
from numpy.testing import assert_allclose as close

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run
from catalog import analyze, sample


class Maps(unittest.TestCase):
    def test_numeric_addresses_do_not_become_zeros(self):
        a = run("plate_map", [["a01", 0], ["A3", None], ["D:8", 10]])
        p = a["plots"][0]
        self.assertEqual(p["rowLabels"], list("ABCDEF"))
        self.assertEqual(p["categories"], [str(i + 1) for i in range(8)])
        self.assertEqual(a["tables"][0]["rows"][0][1:4], [0, None, None])
        close(p["series"][0]["points"], [[0, 0, 0], [7, 3, 10]])
        self.assertIn("46 of 48", str(a["notes"]))

    def test_double_letters_and_split_columns(self):
        a = run("plate_map", [["AA-03", 2], ["AB9", 4]], plateSize="1536")["plots"][0]
        self.assertEqual(a["rowLabels"][27], "AB")
        close(a["series"][0]["points"], [[2, 26, 2], [8, 27, 4]])
        b = run("plate_map", [[27, 3, 2], ["AB", 9, 4]], plateAddress="pair", plateSize="extent")["plots"][0]
        close(b["series"][0]["points"], a["series"][0]["points"])
        self.assertEqual(len(b["categories"]), 9)
        self.assertEqual(len(b["rowLabels"]), 28)

    def test_grid_can_skip_columns(self):
        a = analyze(
            dict(
                method="plate_grid",
                table=dict(headers=["Row", "03", "1", "5"], rows=[["C", 3, 1, None], ["A", 2, None, 4]]),
                options=dict(plateSize="custom", plateRows=5, plateColumns=5),
            )
        )
        self.assertEqual(a["tables"][0]["rows"][2], ["C", 1, None, 3, None, None])
        self.assertEqual(a["plots"][0]["categories"], list("12345"))
        self.assertEqual(len(a["plots"][0]["series"][0]["points"]), 4)

    def test_repeated_values_and_normalization(self):
        x = [["A1", 1], ["A1", 5], ["B1", 7], ["B1", None], ["A2", 2]]
        with self.assertRaisesRegex(ValueError, "Repeated"):
            run("plate_map", x)
        a = run("plate_map", x, mapScale="column", mapSummary="mean")
        self.assertEqual(a["tables"][0]["rows"][0][1:3], [3, 2])
        self.assertEqual(a["tables"][1]["rows"][0][1:3], [2, 1])
        self.assertIsNone(a["tables"][2]["rows"][0][2])
        close(a["plots"][0]["series"][0]["points"], [[0, 0, -1], [0, 1, 1]])
        self.assertEqual(a["plots"][0]["gridMeta"]["counts"], [2, 1])
        b = run("plate_map", x, mapSummary="median", mapScale="centerRow")
        close(b["plots"][0]["series"][0]["points"], [[0, 0, 0.5], [1, 0, -0.5], [0, 1, 0]])

    def test_factors_and_sparse_matrix(self):
        r = run("factor_map", [["Y10", "T2", 1], ["Y2", "T10", 2], ["Y1", "T1", None]], mapOrder="natural")
        p = r["plots"][0]
        self.assertEqual(p["rowLabels"], ["Y1", "Y2", "Y10"])
        self.assertEqual(p["categories"], ["T1", "T2", "T10"])
        close(p["series"][0]["points"], [[2, 1, 2], [1, 2, 1]])
        s = run("sparse_map", [["a", 0, None, 1], ["b", None, None, None], ["c", 3, 5, 4]], mapScale="row")
        self.assertEqual(s["plots"][0]["rowLabels"], ["a", "b", "c"])
        close([p[2] for p in s["plots"][0]["series"][0]["points"]], [-1, 1, -1.22474487139, 1.22474487139, 0])

    def test_categories_mode_ties_and_counts(self):
        data = [["A1", "Light"], ["A1", "Dark"]]
        with self.assertRaisesRegex(ValueError, "no unique"):
            run("plate_map", data, mapValues="category", mapSummary="mode")
        p = run("plate_map", data + [["A1", "Dark"], ["A2", "Light"]], mapValues="category", mapSummary="mode")[
            "plots"
        ][0]
        self.assertEqual(p["gridMeta"]["levels"], ["Dark", "Light"])
        close(p["series"][0]["points"], [[0, 0, 0], [1, 0, 1]])
        c = run("plate_map", data, mapValues="category", mapSummary="count")["plots"][0]
        self.assertEqual(c["gridMeta"]["levels"], [])
        self.assertEqual(c["series"][0]["points"][0][2], 2)

    def test_format_checks(self):
        for v in ("A0", "01", "A1x", "A-0", "ZZ40", "B900", "A2 3"):
            with self.assertRaises(ValueError):
                run("plate_map", [[v, 1]])
        for options in (
            dict(plateSize="6"),
            dict(mapScale="log10"),
            dict(mapScale="column"),
            dict(mapScale="rangeColumn"),
            dict(plateSize="custom", plateRows=4, plateColumns=6),
        ):
            with self.assertRaises(ValueError):
                run("plate_map", [["H12", 0]], **options)

    def test_gallery(self):
        for method in ("plate_map", "plate_grid", "factor_map", "sparse_map"):
            out = analyze(dict(method=method, table=sample(method)))
            self.assertTrue(out["plots"][0]["series"][0]["points"])
            self.assertTrue(out["notes"])


if __name__ == "__main__":
    unittest.main()
