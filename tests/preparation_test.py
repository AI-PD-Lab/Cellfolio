"""Independent examples covering worksheet formulas, pivoting, reshaping and XY preparation."""

import sys
import unittest
from pathlib import Path
from numpy.testing import assert_allclose as close

sys.path.insert(0, str(Path(__file__).parent))
from science_test import run


def table(key, rows=None, **kw):
    return run(key, rows, **kw)["tables"][0]


def data(key, rows=None, **kw):
    return table(key, rows, **kw)["rows"]


def calc(rows, expression):
    return data("calculate", rows, worksheetMath=expression, includeInput=False)


class Preparation(unittest.TestCase):
    def test_formula(self):
        rows = [[2, 6], [1, 8], [None, 3]]
        d = table(
            "calculate",
            rows,
            worksheetMath='Change = B - A\nScaled = col("Change") * 10\nRatio = C / A\nSeq = row * 2',
        )
        self.assertEqual(d["headers"], ["a", "b", "Change", "Scaled", "Ratio", "Seq"])
        self.assertEqual(d["rows"], [[2, 6, 4, 40, 2, 2], [1, 8, 7, 70, 7, 4], [None, 3, None, None, None, 6]])
        self.assertEqual(
            calc([[1], [0], [None]], "A**2\n1/A\nwhere(isblank(A), 9, A)"),
            [[1, 1, 1], [0, None, 0], [None, None, 9]],
        )
        self.assertEqual(
            calc([[-1], [0], [1]], 'where(A>0,"Plus",blank)\nisblank(B)'), [[None, 1], [None, 1], ["Plus", 0]]
        )
        self.assertEqual(calc([[None], [1], [2]], "A != 1\ncoalesce(A,2)"), [[0, 2], [0, 1], [1, 2]])
        self.assertEqual(data("calculate", [[1], [2], [3]]), [[1, -1], [2, 0], [3, 1]])
        close(
            calc([[1], [2], [3]], "zscore(A)\nrank(A)\nround(percentile(A,25),1)\ncount(A)"),
            [[-1, 1, 1.5, 3], [0, 2, 1.5, 3], [1, 3, 1.5, 3]],
        )

    def test_filter(self):
        rows = [["001", 2], ["1", 3], ["010", None], [None, 7]]
        for text in ['A == "001"', 'matches(col("a"),"001")', '"001" == A', 'contains(A,"00")', "0 < B <= 2"]:
            self.assertEqual(data("select_rows", rows, worksheetWhen=text), [rows[0]])
        self.assertEqual(
            data(
                "select_rows",
                rows,
                worksheetWhen="not isblank(A) and (isblank(B) or B > 2)",
                showSourceRow=True,
            ),
            [[2, "1", 3], [3, "010", None]],
        )
        self.assertEqual(data("select_rows", rows, worksheetWhen="isblank(A)", keepFailed=True), rows[:3])
        self.assertRaises(ValueError, data, "select_rows", rows, worksheetWhen="row > 9")

    def test_bindings_preserve_quoted_text(self):
        ans = run("calculate", [[2, 3]], worksheetMath='Σ = B * A\nP = where(matches("µ", "A"), C, col("b"))')
        self.assertEqual(
            ans["columnCode"],
            [
                "Σ = ",
                {"kind": "letter", "heading": "b"},
                " * ",
                {"kind": "letter", "heading": "a"},
                "\nP = ",
                'where(matches("µ", "A"), ',
                {"kind": "letter", "heading": "Σ"},
                ", ",
                {"kind": "heading", "heading": "b"},
                ")",
            ],
        )
        self.assertEqual(ans["tables"][0]["rows"], [[2, 3, 6, 3]])

    def test_formula_series(self):
        rows = [[1], [None], [5], [2]]
        self.assertEqual(
            calc(rows, "lag(A)\nlead(A)\ndiff(A,2)\nrolling(A,2)\ncumsum(A)"),
            [[None, None, None, 1, 1], [1, 5, None, 1, 1], [None, 2, 4, 5, 6], [5, None, None, 3.5, 8]],
        )
        self.assertEqual(
            calc([[3, 4], [4, None]], "hypot(A,B)\nrowsum(A,B)\nrowmean(A,B)"), [[5, 7, 3.5], [None, 4, 4]]
        )

    def test_formula_only(self):
        for s in (
            '__import__("os")',
            "A.shape",
            "lambda x: x",
            "sqrt(A,out=B)",
            "A[0]",
            "A ^ 2",
            '"x"*10',
            'open("f")',
            'x = col("missing")',
            "A<<2",
            "(A:=2)",
            "A / (B @ A)",
            "1j",
            "(1,2)",
            "A > 0 if B else 1",
            "row and True\nrow and True\nX = 1\nX = 2",
            "1e999",
            "min(A,A,A)",
            "round(A,0.5)",
            "'A'" * 300,
        ):
            with self.subTest(s=s[:15]):
                self.assertRaises(ValueError, calc, [[1, 2]], s)

    def test_concentrations(self):
        close(data("concentration", [[1], [1000]]), [[-6], [-3]])
        close(
            data("concentration", [[-9]], doseInput="log", inputUnit="M", outputUnit="nM", doseTransform="raw"),
            [[1]],
        )
        close(
            data(
                "concentration",
                [[1], [0]],
                inputUnit="mgL",
                outputUnit="uM",
                molecularMass=200,
                doseTransform="raw",
            ),
            [[5], [0]],
        )
        close(
            data(
                "concentration",
                [[1]],
                inputUnit="nM",
                outputUnit="ngml",
                molecularMass=500,
                doseTransform="raw",
            ),
            [[0.5]],
        )
        close(data("concentration", [[-1], [1], [0]], zeroDose="omit"), [[-6]])
        self.assertEqual(
            data("concentration", [[0, "bad"], [1, "ok"]], zeroDose="blank"), [[None, "bad"], [-6, "ok"]]
        )
        self.assertRaises(ValueError, data, "concentration", [[1], [0]])

    def test_normalize(self):
        rows = [[1, 4, 2], [3, 10, 12], [5, 7, 7]]
        close(data("normalize", rows), [[0, 0, 0], [50, 100, 100], [100, 50, 50]])
        close(
            data(
                "normalize",
                rows,
                normAcross="row",
                normLow="row",
                lowRows=1,
                normHigh="row",
                highRows=2,
                restrictNorm=True,
            ),
            [[0, 100, 100 / 3], [0, 100, 100], [0, 100, 100]],
        )
        close(data("normalize", rows, normAcross="controls", restrictNorm=True), [[100 / 3], [100], [100]])
        close(
            data(
                "normalize",
                rows,
                normAcross="pooled",
                normLow="start",
                lowRows=2,
                normHigh="given",
                highLevel=12,
                startAt=2.5,
                endAt=12,
            ),
            rows,
        )
        self.assertRaises(ValueError, data, "normalize", [[1], [1]])

    def test_baselines(self):
        rows = [["P", 2, 3], ["Q", 4, 6], ["U", 8, 16]]
        self.assertEqual(
            data("baseline", rows, baselineFrom="column", baselineDo="change", keepFirst=True),
            [["P", 50], ["Q", 50], ["U", 100]],
        )
        close(
            data("baseline", rows, baselineFrom="range", baselineN=2, columns=[1, 2]),
            [[-1, -1.5], [1, 1.5], [5, 11.5]],
        )
        self.assertEqual(data("baseline", [[0], [4]], baselineDo="ratio"), [[None], [None]])
        self.assertRaises(ValueError, data, "baseline", [[0], [4]], baselineDo="ratio", undefined="error")
        close(data("fractions", [[1, 3], [3, 9]], fractionOver="row"), [[25, 75], [25, 75]])
        close(data("fractions", [[-2, 1], [6, 9]], totalAbsolute=True), [[-25, 10], [75, 90]])

    def test_prune_fill_and_transpose(self):
        rows = [[i] for i in range(8)]
        close(
            data(
                "thin_rows",
                rows,
                rowFirst=2,
                rowLast=7,
                rowStride=3,
                rowRun=2,
                thinMode="average",
                showSourceRow=True,
            ),
            [[2, 1.5], [5, 4.5]],
        )
        self.assertEqual(
            data("thin_rows", rows, rowFirst=2, rowLast=5, thinMode="omit"), [[0], [2], [4], [5], [6], [7]]
        )
        self.assertEqual(data("swap_xy", [[1, 4], [2, 8]]), [[4, 1], [8, 2]])
        values = [[None], [1], [None], [None], [4], [None], [8], [None]]
        self.assertEqual(data("fill_missing", values), [[None], [1], [2], [3], [4], [6], [8], [None]])
        self.assertEqual(
            data("fill_missing", values, fillMode="nearest", extendEdges=True, fillGap=1),
            [[1], [1], [None], [None], [4], [4], [8], [8]],
        )
        self.assertEqual(
            data("fill_missing", [[None], [None]], fillMode="fixed", fillConstant=-1), [[-1], [-1]]
        )

    def test_organize(self):
        raw = [[" B ", 2], ["a", 3], ["A", 2], [" b ", 2], [" C ", None], [None, None]]
        self.assertEqual(
            data("clean_rows", raw, cleanCase="upper", duplicates="last", keyCount=1, showSourceRow=True),
            [[3, "A", 2], [4, "B", 2], [5, "C", None]],
        )
        self.assertEqual(
            data(
                "sort_rows",
                [[2, "A"], [1, "B"], [None, "Z"], [1, "C"]],
                sortColumn=1,
                sortSecond=2,
                sortReverse=True,
            ),
            [[2, "A"], [1, "C"], [1, "B"], [None, "Z"]],
        )
        rows = [["c", "x", 1], ["c", "x", 3], ["b", "x", 1], ["c", "y", 4]]
        self.assertEqual(
            data("summarize_by", rows, summaryKeys=2), [["c", "x", 2], ["b", "x", 1], ["c", "y", 4]]
        )
        d = table("pivot_table", rows)
        self.assertEqual(d["headers"], ["a", "x", "y"])
        self.assertEqual(d["rows"], [["c", 2, 4], ["b", 1, None]])
        self.assertRaises(ValueError, data, "pivot_table", rows, pivotMode="error")
        self.assertEqual(data("unpivot", d["rows"]), [["c", "b", 2], ["c", "c", 4], ["b", "b", 1]])

    def test_intervals(self):
        rows = [[2, 8], [1, 3], [1, 5], [0, 1], [0.5, 2]]
        close(data("bin_xy", rows, intervalCount=2), [[0.25, 1.5], [4 / 3, 16 / 3]])
        close(data("resample_xy", rows, gridCount=5), [[0, 1], [0.5, 2], [1, 4], [1.5, 6], [2, 8]])
        self.assertEqual(
            data("resample_xy", rows, gridCount=3, gridRange="custom", gridStart=-1, gridEnd=3),
            [[-1, None], [1, 4], [3, None]],
        )
        self.assertRaises(ValueError, data, "resample_xy", rows, gridLog=True)
        for style in ["pchip", "spline", "linear"]:
            close(
                data("resample_xy", [[1, 3], [3, 7], [9, 19]], gridCount=3, resampleMode=style, gridLog=True),
                [[1, 3], [3, 7], [9, 19]],
            )

    def test_dates(self):
        close(
            data("date_values", [["2024-02-28T15:00:00-03:00"], ["2024-03-01T04:30:00Z"]], dateUnit="hours"),
            [[0], [34.5]],
        )
        self.assertEqual(
            data("date_values", [["1970-01-02T03:00:00+05:00"]], dateUnit="dates"), [["1970-01-01"]]
        )
        self.assertEqual(data("date_values", [[None], ["02/01/1970"]], dateFormat="dmy"), [[None], [1]])
        self.assertRaises(ValueError, data, "date_values", [["2023-02-29"]])


if __name__ == "__main__":
    unittest.main()
