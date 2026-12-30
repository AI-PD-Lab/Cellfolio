"""Reference calculations for partitioning, ordered row frames and column bindings."""

import sys
import unittest
from pathlib import Path
import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats

sys.path.insert(0, str(Path(__file__).parent))
from preparation_test import calc
from science_test import run


def single(rows, expr):
    return [v[0] for v in calc(rows, expr)]


class WorksheetWindows(unittest.TestCase):
    def setUp(self):
        self.rows = [
            ["north", 2, 4, 0],
            ["south", 3, 7, 1],
            ["north", 1, 2, 1],
            ["south", 1, 1, 1],
            ["north", 3, 6, 1],
            ["south", 2, 9, 0],
            ["third", 1, None, 0],
        ]

    def test_partition(self):
        rows = self.rows
        self.assertEqual(single(rows, "SUM(C) OVER A"), [12, 17, 12, 17, 12, 17, None])
        self.assertEqual(single(rows, "sum(C) OVER A order by B"), [12, 17, 12, 17, 12, 17, None])
        self.assertEqual(single(rows, "firstValue(C) over A ORDER BY B DESC"), [6, 7, 6, 7, 6, 7, None])
        self.assertEqual(single(rows, "lastvalue(C) OVER A order by B"), [6, 7, 6, 7, 6, 7, None])
        self.assertEqual(single(rows, "COUNT(C) OVER A,D"), [1, 2, 2, 2, 2, 1, 0])
        self.assertEqual(single(rows, "COUNT(C) OVER D > 0"), [2, 4, 4, 4, 4, 2, 2])
        self.assertEqual(single(rows, "C-(MEANIF(C, B=1) OVER A)"), [2, 6, 0, 0, 4, 8, None])
        close(
            single(rows[:-1], "100*C / (sum(C) over A)"),
            100 * np.array([4 / 12, 7 / 17, 2 / 12, 1 / 17, 6 / 12, 9 / 17]),
        )

    def test_conditions(self):
        self.assertEqual(single(self.rows, "countif(C,D==1) OVER A"), [2, 2, 2, 2, 2, 2, 0])
        self.assertEqual(single(self.rows, "countaif(A,C>3)"), [4] * 7)
        self.assertEqual(single(self.rows, "mean(C) over A where D=1"), [4, 4, 4, 4, 4, 4, None])
        self.assertEqual(single(self.rows, "MINIF(C, D == 1)"), [1] * 7)
        self.assertEqual(single(self.rows, "SUMIF(C, D == 1)"), [16] * 7)
        self.assertEqual(single(self.rows, 'COUNT(C) WHERE A="north"'), [3] * 7)
        self.assertEqual(single(self.rows, "COUNT(A)"), [0] * 7)
        self.assertEqual(single([["12"], ["n/a"], [7], [None]], "count(A)"), [2] * 4)
        self.assertEqual(single(self.rows, "max(C)-min(C)"), [8] * 7)
        close(single(self.rows, "STDERRIF(C, D==1)"), [np.std([2, 6, 7, 1], ddof=1) / 2] * 7)
        self.assertEqual(single(self.rows, "SUMIF(C,D>2)"), [None] * 7)

    def test_runner_and_rank(self):
        r = self.rows
        self.assertEqual(
            single(r, "SUM(C) over A order by B rows unbounded preceding"), [6, 17, 2, 1, 12, 10, None]
        )
        self.assertEqual(
            single(r, "SUM(C) over A order by B DESC rows unbounded preceding"), [10, 7, 12, 17, 6, 16, None]
        )
        self.assertEqual(
            single(r, "SUM(C) over A order by B rows 1 preceding 1 following"), [12, 16, 6, 10, 10, 17, None]
        )
        self.assertEqual(
            single(r, "SUM(C) over A WHERE D ORDER BY B rows 1 following"), [None, 7, 8, 8, 6, None, None]
        )
        self.assertEqual(
            single(r, "COUNT(C) over A WHERE D ORDER BY B rows current row"), [None, 1, 1, 1, 1, None, None]
        )
        self.assertEqual(
            single(r, "CENTER(C) over A order by B rows unbounded following")[:5], [-1, 0, -2, 1 - 17 / 3, 0]
        )
        self.assertEqual(
            single([[2], [2], [4], [3], [2]], "RANK(A) ROWS 1 PRECEDING 1 FOLLOWING"), [1.5, 1.5, 3, 2, 1]
        )
        self.assertEqual(
            single([[2], [2], [4], [3], [2]], "RANK(A) ROWS UNBOUNDED PRECEDING"), [1, 1.5, 3, 3, 2]
        )
        self.assertEqual(single([["01", 2], ["1", 3], ["1", 7]], "sum(B) over A"), [2, 10, 10])
        self.assertEqual(
            single([[2, 2], [2, 4], [1, 1], [None, 5]], "SUM(B) order by A, B desc rows unbounded preceding"),
            [7, 5, 1, 12],
        )

    def test_compare_independent_small_windows(self):
        rng = np.random.default_rng(16)
        n = 113
        rows = np.column_stack(
            [rng.integers(0, 5, n), rng.integers(0, 7, n), rng.integers(-8, 8, n), rng.integers(0, 2, n)]
        ).astype(float)
        rows[::10, 2] = np.nan
        valid = [[None if np.isnan(v) else v for v in r] for r in rows.tolist()]
        for name in [
            "rank",
            "median",
            "mean",
            "lowest",
            "highest",
            "rangeof",
            "sd",
            "variance",
            "stderr",
            "zscore",
            "standardize",
            "sum",
            "count",
            "firstvalue",
            "lastvalue",
        ]:
            with self.subTest(name=name):
                actual = single(
                    valid,
                    name + "(C) OVER A WHERE D == 1 ORDER BY B DESC, row ASC ROWS 3 PRECEDING 2 FOLLOWING",
                )
                expected = np.full(n, np.nan)
                for k in range(5):
                    ids = np.flatnonzero((rows[:, 0] == k) & (rows[:, 3] == 1))
                    ids = ids[np.argsort(-rows[ids, 1], kind="stable")]
                    for i, j in enumerate(ids):
                        chunk = rows[ids[max(0, i - 3) : i + 3], 2]
                        v = chunk[np.isfinite(chunk)]
                        if not len(v):
                            continue
                        y = rows[j, 2]
                        sig = v.std(ddof=1) if len(v) > 1 else np.nan
                        z = (y - v.mean()) / sig if sig > 0 else np.nan
                        expected[j] = dict(
                            rank=stats.rankdata(chunk, nan_policy="omit")[min(i, 3)],
                            median=np.median(v),
                            mean=v.mean(),
                            lowest=v.min(),
                            highest=v.max(),
                            rangeof=np.ptp(v),
                            sd=sig,
                            variance=sig**2,
                            stderr=sig / len(v) ** 0.5,
                            zscore=z,
                            standardize=z,
                            sum=v.sum(),
                            count=len(v),
                            firstvalue=v[0],
                            lastvalue=v[-1],
                        )[name]
                close(np.array(actual, float), expected, atol=1e-8, equal_nan=True)

    def test_binding_preserves_original_offsets_and_text(self):
        expr = 'Σ = MEAN(C) OVER col("a") WHERE contains(A,"or") ORDER BY B DESC ROWS 1 PRECEDING\nShare = C/(SUM(C) OVER A)'
        result = run("calculate", self.rows, worksheetMath=expr)
        code = result["columnCode"]
        refs = [v["heading"] for v in code if isinstance(v, dict)]
        self.assertEqual(refs, ["c", "a", "a", "b", "c", "c", "a"])
        rebuilt = "".join(
            v
            if isinstance(v, str)
            else 'col("' + v["heading"] + '")'
            if v["kind"] == "heading"
            else v["heading"].upper()
            for v in code
        )
        self.assertEqual(rebuilt, expr)
        self.assertEqual(single(self.rows, "Mean over time = MEAN(C)"), [29 / 6] * 7)

    def test_invalid_queries(self):
        for v in [
            "MEAN(C) OVER",
            "SUM(C) OVER A OVER B",
            "MEAN(C) ROWS -2 PRECEDING",
            "COUNT(C) WHERE",
            "window(C)",
            "window(unknown(D),ordered(B))",
            "SUM(C) OVER A.x",
            'SUM(C) ORDER BY __import__("os")',
            "SUM(C) ROWS foo PRECEDING",
            "COUNT(C) ORDER BY B OVER A",
            "mean(C) WHERE True ROWS 2 PRECEDING WHERE D",
            "SUM(C) OVER A,",
            "MEAN() over A",
            "MEANIF(C) OVER A",
            "MAX(C) ORDER BY DESC",
        ]:
            with self.subTest(expr=v):
                with self.assertRaises(ValueError):
                    calc(self.rows, v)


if __name__ == "__main__":
    unittest.main()
