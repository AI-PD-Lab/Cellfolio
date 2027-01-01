"""Independent fits, group membership and visible failure checks for omissions."""

import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
from numpy.testing import assert_allclose as close
from scipy.optimize import minimize_scalar

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, sample
from curve_omission import METHODS
from fit import Problem


def run(rows, method="constrained", **options):
    opts = {"curveOmit": "reading", **options}
    if method not in ("formula_fit", "formula_groups", "curve_set"):
        opts.setdefault("equation", "line")
    table = {
        "headers": ["X", "Left", "Right", "Third", "Fourth"][: len(rows[0])],
        "rows": json.loads(json.dumps(np.asarray(rows, dtype=object).tolist())),
    }
    return analyze(dict(method=method, table=table, options=opts))


def tables(out):
    return {t["name"]: t["rows"] for t in out["tables"]}


def plots(out):
    return {p["title"]: p for p in out["plots"]}


x = np.arange(1.0, 16.0)
y = 0.32 + 0.6 * x + np.sin(0.8 * x) / 3
sd = 0.15 + 0.03 * x
line = np.column_stack([x, y, sd])
design = np.column_stack([np.ones(len(x)), x])


def wls(X, Y, scale, keep):
    return np.linalg.lstsq(X[keep] / scale[keep, None], Y[keep] / scale[keep], rcond=None)[0]


class OmissionTests(unittest.TestCase):
    def test_exact_linear_values_match_separate_fits_and_hat_matrix(self):
        for known in (True, False):
            out = run(line, fitChecks="all", absolute=known, omitCase=3, omitParameter=2)
            records = tables(out)
            summary = records["Omission summary"][0]
            self.assertEqual(summary[:5], ["Observation", 15, 15, 15, 2])
            full = wls(design, y, sd, slice(None))
            predicted = design @ full
            variance = 1 if known else np.sum(((y - predicted) / sd) ** 2) / 13
            held = []
            diffs = []
            for j in range(len(x)):
                b = wls(design, y, sd, np.arange(len(y)) != j)
                held.append(design[j] @ b)
                d = np.sum(((predicted - design @ b) / sd) ** 2)
                stat = records["Omission cases"][j]
                close(stat[4:7], [abs(y[j] - held[-1]), np.sqrt(d / len(x)), d / 2 / variance], atol=1e-10)
                close(stat[6], records["Observation influence"][j][5], atol=1e-10)
                close(records["Left-out readings"][j][9], records["Observation influence"][j][7], atol=1e-10)
                diffs.append(b - full)
            errors = y - held
            close(
                summary[5:],
                [np.mean(errors**2) ** 0.5, np.abs(errors).mean(), errors.mean(), np.sum((errors / sd) ** 2)],
            )
            close([row[2:] for row in records["Omission changes"]], diffs, atol=1e-11)
            close(
                np.array(plots(out)["Parameter change"]["series"][0]["points"])[:, 1], np.asarray(diffs)[:, 1]
            )
            close(records["Omission coefficients"][0][4], diffs[2][0])
            self.assertEqual(records["Omission coefficients"][0][2], 3)
            for k, report in enumerate(records["Omission coefficients"]):
                worst = int(np.argmax(np.abs(np.asarray(diffs)[:, k])))
                self.assertEqual(report[-2], worst + 1)
                close(report[-1], diffs[worst][k])

    def test_nonlinear_matches_variable_projection_and_departs_from_press_approximation(self):
        x = np.linspace(0, 6, 12)
        y = 1.6 + 5 * np.exp(-0.6 * x) + 0.13 * np.cos(4 * x)
        y[1] += 0.8
        data = np.c_[x, y]
        records = tables(run(data, equation="exp_decay", fitChecks="all"))
        exact = []
        approx = []
        for i, row in enumerate(records["Left-out readings"]):
            keep = np.arange(len(x)) != i

            def solve(rate):
                X = np.c_[np.exp(-rate * x), np.ones(len(x))]
                b = np.linalg.lstsq(X[keep], y[keep], rcond=None)[0]
                fit = X @ b
                return np.sum((fit[keep] - y[keep]) ** 2), fit

            opt = minimize_scalar(
                lambda k: solve(k)[0], bounds=(0.05, 3), method="bounded", options={"xatol": 1e-13}
            )
            exact.append(solve(opt.x)[1][i])
            approx.append(y[i] - records["Observation influence"][i][7])
            close(row[7], exact[-1], rtol=3e-6, atol=1e-7)
        self.assertGreater(np.max(np.abs(np.array(exact) - approx)), 0.05)

    def test_rows_hold_out_paired_values_with_missing_cells_and_shared_constraint(self):
        data = [[float(t), float(a), float(a + 2 + np.cos(t))] for t, a in zip(x, y)]
        data[4][1] = None
        data[6][2] = None
        data[8][1:] = [None, None]
        # Discover the public slope name through the model gallery.
        from regression import equation

        key = equation("line", x, y)[1][1]
        records = tables(run(data, "global_fit", shared=[key], curveOmit="row"))
        self.assertEqual(len(records["Omission cases"]), 14)
        self.assertEqual(records["Omission cases"][8][1], "Row 10")
        self.assertEqual(records["Omission cases"][4][2], 1)
        cells = [
            (i + 1, j, r[0], r[j + 1]) for j in range(2) for i, r in enumerate(data) if r[j + 1] is not None
        ]
        X = np.array([[1 - j, j, v] for _, j, v, _ in cells])
        Y = np.array([v for *_, v in cells])
        for i, (r, j, t, b) in enumerate(cells):
            train = np.array([c[0] != r for c in cells])
            beta = np.linalg.lstsq(X[train], Y[train], rcond=None)[0]
            report = records["Left-out readings"][i]
            self.assertEqual(report[1:4], [["Left", "Right"][j], i + 1, r])
            close(report[7], X[i] @ beta, atol=1e-9)
        self.assertEqual(len(records["Omission coefficients"]), 3)

    def test_level_keeps_all_equal_predictors_for_long_formulas(self):
        values = [
            [t, b + j * (3 + 0.2 * t) + rep * 0.25, "AB"[j]]
            for t, b in zip(x[::-1], y[::-1])
            for j in range(2)
            for rep in (0, 1)
        ]
        out = run(values, "formula_groups", curveOmit="level", formula="c+d*x", omitCase=1)
        rec = tables(out)
        self.assertEqual(rec["Omission summary"][0][:5], ["Distinct X", 15, 15, 60, 8])
        for c in rec["Omission cases"]:
            self.assertEqual(c[2], 4)
        for row in rec["Left-out readings"]:
            self.assertEqual(row[0], row[4])
            self.assertEqual(row[10], "Below" if row[4] == 1 else "Above" if row[4] == 15 else "Inside")
        self.assertEqual(len(plots(out)["Omitted fit"]["series"]), 6)

    def test_candidate_fixed_terms_and_starts_are_rebuilt_from_retained_rows(self):
        # Explicit fixed values apply unchanged to every training subset.
        initial = []

        def watch(self, *args, **kwargs):
            if self.mode == "line":
                initial.append((self.n, self.starts.tolist(), self.data[0].y.copy()))
            return solve(self, *args, **kwargs)

        solve = Problem.solve
        with patch.object(Problem, "solve", watch):
            out = run(
                line[:, :2],
                "curve_set",
                curveModels=["quadratic", {"equation": "line", "fixed": [0.32, None]}],
                reviewCurve=2,
            )
        rec = tables(out)
        self.assertEqual(len(rec["Omission coefficients"]), 1)
        self.assertEqual(len(initial), 16)
        for i, (_, start, target) in enumerate(initial[1:]):
            keep = np.arange(len(y)) != i
            close(target, y[keep])
            expected = x[i] * np.dot(x[keep], y[keep] - 0.32) / np.dot(x[keep], x[keep]) + 0.32
            close(rec["Left-out readings"][i][7], expected)
        self.assertEqual(plots(out)["Left-out predictions"]["subtitle"], rec["Diagnostic model"][0][0])

    def test_bounds_and_empty_ranges_never_report_partial_scores(self):
        data = [[0, 1.3], [0, 2.1], [1, 1.8], [1, 2.3], [2, 4.2], [2, 5.1]]
        # Three levels and fixed intercept. Removing the last X changes slope sign.
        limited = tables(run(data, curveOmit="level", fixed=[2.6, None], lower=[None, 0], initial=[None, 0.3]))
        self.assertEqual(limited["Omission cases"][-1][-1], "Parameter at a bound")
        self.assertEqual(limited["Omission summary"][0][2], 2)
        self.assertEqual(limited["Omission summary"][0][5:], [None] * 4)
        self.assertEqual(limited["Left-out readings"][-1][-1], "Unavailable")
        out = run(data[:4], curveOmit="level")
        self.assertEqual(tables(out)["Omission summary"][0][2], 0)
        self.assertNotIn("Omitted fit", plots(out))
        out = run(data, curveOmit="level", omitCase=3, fixed=[2.6, None], lower=[None, 0], initial=[None, 0.3])
        self.assertNotIn("Omitted fit", plots(out))
        self.assertIn("Omission changes", tables(out))

    def test_series_averages_and_omissions_use_selected_series(self):
        data = np.c_[x, y, y + 0.2, y * 2.1, y * 2]
        for op, key, groups, values in [
            ("values", "reading", 30, 30),
            ("values", "row", 15, 30),
            ("level", "level", 15, 15),
        ]:
            out = run(data, "fit_series", curveObservations=op, curveWidth=2, seriesReview=2, curveOmit=key)
            rec = tables(out)
            st = rec["Omission summary"]
            self.assertEqual(len(st), 1)
            self.assertEqual(st[0][2:5], [groups, groups, values])
            self.assertTrue(all(v[0] == st[0][0] for v in rec["Omission changes"]))
            self.assertIn("Omitted fit · " + st[0][0], plots(out))

    def test_supported_methods_are_opt_in_and_checked(self):
        for k in METHODS:
            raw = sample(k)
            out = analyze(dict(method=k, table=raw))
            self.assertNotIn("Omission summary", tables(out))
            out = analyze(dict(method=k, table=raw, options={"curveOmit": "level"}))
            self.assertTrue(any(p["title"].startswith("Omitted fit") for p in out["plots"]), k)
        for args in (
            dict(omitParameter=3),
            dict(omitCase=16),
            dict(curveOmit="any"),
            dict(omitCase=1.5),
            dict(curveLoss="huber"),
        ):
            with self.assertRaises(ValueError):
                run(line, **args)
        with self.assertRaisesRegex(ValueError, "600"):
            run(np.c_[np.arange(602), np.arange(602) % 5])
        with self.assertRaisesRegex(ValueError, "existing curve"):
            run(line[:, :2], "fit_series", seriesReview=2)
        rec = tables(run(np.c_[x, 0.4 + 2 * x]))
        self.assertTrue(all(row[6] is None for row in rec["Omission cases"]))
