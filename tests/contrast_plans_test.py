"""Independent contrasts from cell summaries, paired differences and SciPy reference tests."""

from pathlib import Path
import sys
import unittest
from copy import deepcopy
import numpy as np
from numpy.testing import assert_allclose as close
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from catalog import analyze, sample, analysis_catalog
from contrast_plans import max_reference


def run(method="factorial", table=None, **options):
    r = analyze(dict(method=method, table=table or sample(method), options=options))
    return {t["name"]: t["rows"] for t in r["tables"]}, r


def change(name, g, family="Changes"):
    return dict(
        name=name, family=family, terms=[dict(cell=[g, "Late"], weight=1), dict(cell=[g, "Early"], weight=-1)]
    )


def setup(method="factorial"):
    plan = dict(
        factors=sample(method)["headers"][-3:-1], rows=[change("Change A", "A"), change("Change B", "B")]
    )
    delta = deepcopy(plan["rows"][1]["terms"] + plan["rows"][0]["terms"])
    for r in delta[2:]:
        r["weight"] *= -1
    plan["rows"].append(dict(name="Interaction", family="Primary", terms=delta))
    return dict(contrastSet="planned", contrastPlan=plan)


class Contrasts(unittest.TestCase):
    def test_change_in_change(self):
        tables, r = run(**setup(), family="named", contrastInference="bonferroni")
        pairs = tables["Planned contrasts"]
        means = tables["Estimated means"]
        f = tables["Factorial ANOVA"]
        self.assertEqual([x[-1] for x in pairs], [2, 2, 1])
        close(pairs[2][8] ** 2, f[2][4])
        close(pairs[2][-2], f[2][5])
        close(pairs[2][4], means[3][2] - means[2][2] - means[1][2] + means[0][2])
        close(pairs[0][6:8], stats.t.interval(0.975, 12, loc=pairs[0][4], scale=pairs[0][5]))
        self.assertEqual(len(tables["Planned coefficients"]), 8)
        out = {p["title"]: p for p in r["plots"]}
        linked = out["Compared means"]["tests"]
        self.assertEqual([(t["a"], t["b"]) for t in linked], [(0, 1), (2, 3)])
        close([t["p"] for t in linked], [t[-2] for t in pairs[:2]])
        self.assertTrue(all(t["adjusted"] for t in linked))
        close(out["Planned differences"]["series"][0]["points"][1], [1, pairs[1][4], *pairs[1][6:8]])
        reordered, _ = run(
            **setup(), family="named", contrastInference="bonferroni", levelOrder={"1": ["Late"], "0": ["B"]}
        )
        close([r[4:] for r in pairs], [r[4:] for r in reordered["Planned contrasts"]])
        default, _ = run(**setup())
        self.assertEqual([x[-1] for x in default["Planned contrasts"]], [3] * 3)

    def test_paired_covariance(self):
        t = sample("within")
        rows = np.array([r[-1] for r in t["rows"]]).reshape(-1, 4)
        tables, r = run("within", t, **setup("within"), contrastInference="sidak")
        pair = tables["Planned contrasts"][-1]
        delta = rows @ [1, -1, -1, 1]
        z = stats.ttest_1samp(delta, 0)
        close(
            [pair[4], pair[5], pair[8], pair[9], pair[10]],
            [delta.mean(), stats.sem(delta), z.statistic, z.pvalue, 1 - (1 - z.pvalue) ** 3],
        )
        close(
            pair[6:8],
            stats.t.interval(0.95 ** (1 / 3), len(delta) - 1, loc=delta.mean(), scale=stats.sem(delta)),
        )
        self.assertTrue(any("independent tests" in s for s in r["notes"]))

    def test_tukey(self):
        t = sample("factorial")
        t["rows"].pop()
        tables, r = run(table=t, compareAt="cells", contrastInference="tukey")
        groups = [[v for i, j, v in t["rows"] if i == g and j == s] for g in "AB" for s in ["Early", "Late"]]
        ref = stats.tukey_hsd(*groups)
        ci = ref.confidence_interval()
        for row, (i, j) in zip(tables["Pairwise contrasts"], zip(*np.triu_indices(4, 1))):
            close(
                [row[4], *row[6:8], row[-2]],
                [ref.statistic[j, i], ci.low[j, i], ci.high[j, i], ref.pvalue[j, i]],
                atol=1e-10,
            )
        with self.assertRaisesRegex(ValueError, "one comparison set"):
            run(contrastInference="tukey")
        with self.assertRaisesRegex(ValueError, "independent"):
            run(contrastInference="tukey", modelTerms="main", compareAt="cells")
        results, _ = run(contrastInference="tukey", family="slice")
        close([r[-2] for r in results["Pairwise contrasts"]], [r[-3] for r in results["Pairwise contrasts"]])
        per_factor, _ = run(family="factor", contrastFactor="all")
        self.assertEqual([r[-1] for r in per_factor["Pairwise contrasts"]], [2] * 4)

    def test_maximum_reference(self):
        maxima = max_reference(np.eye(3), np.eye(3), None, 50000, 43)
        close(np.quantile(maxima, 0.95), stats.norm.ppf((1 + 0.95 ** (1 / 3)) / 2), atol=0.02)
        close(
            np.quantile(max_reference(np.eye(2), np.array([[1, -1], [-1, 1]]), 12, 90000, 42), 0.95),
            stats.t.ppf(0.975, 12),
            atol=0.023,
        )

    def test_control_family_matches_dunnett(self):
        opts = dict(
            contrastDraws=90000, seed=2401, contrastSet="control", compareAt="cells", contrastInference="maxT"
        )
        t = sample("factorial")
        t["rows"] = t["rows"][:-1]
        groups = [[v for i, j, v in t["rows"] if i == g and j == s] for g in "AB" for s in ["Early", "Late"]]
        ref = stats.dunnett(*groups[1:], control=groups[0], rng=7238)
        a, _ = run(table=t, **opts)
        b, _ = run(table=t, **opts)
        self.assertEqual(a["Joint simulations"], b["Joint simulations"])
        pairs = a["Pairwise contrasts"]
        close([p[-2] for p in pairs], ref.pvalue, atol=0.009)
        for r, q in zip(pairs, a["Joint simulations"]):
            self.assertTrue(r[-2] >= r[-3])
            self.assertEqual(q[2], 90000)
            self.assertAlmostEqual(q[5], np.sqrt(q[4] * (1 - q[4]) / q[2]))
        refci = ref.confidence_interval()
        close([p[6] for p in pairs], refci.low, atol=0.04)
        close([p[7] for p in pairs], refci.high, atol=0.04)
        with self.assertRaisesRegex(ValueError, "degrees of freedom"):
            run("mixed", dfMethod="kr", contrastInference="maxT")
        with self.assertRaisesRegex(ValueError, "confidence"):
            run(contrastDraws=10000, confidence=0.99999, contrastInference="maxT")

    def test_validation(self):
        for change_row, fragment in [
            (lambda p: p.update(factors=["Wrong", "Time"]), "assigned factors"),
            (lambda p: p["rows"][0]["terms"][1].update(cell=["B", "Missing"]), "unavailable cell"),
            (lambda p: p["rows"][0]["terms"][1].update(weight=-0.9), "sum to zero"),
            (lambda p: p["rows"][0]["terms"][1].update(cell=["A", "Late"]), "only once"),
            (lambda p: p["rows"][0].update(name="Change B"), "distinct name"),
            (lambda p: p["rows"][0].update(terms=change("X", "B")["terms"]), "repeats"),
            (lambda p: p["rows"][1].update(terms=[]), "cells"),
            (lambda p: p["rows"][1].update(family=""), "family name"),
        ]:
            opts = setup()
            change_row(opts["contrastPlan"])
            with self.assertRaisesRegex(ValueError, fragment):
                run(**opts, family="named")
        with self.assertRaisesRegex(ValueError, "comparison"):
            run(contrastSet="planned")
        with self.assertRaisesRegex(ValueError, "planned comparisons"):
            run(contrastPlan=setup()["contrastPlan"])
        with self.assertRaisesRegex(ValueError, "zero variance"):
            run(**setup(), modelTerms="main")

    def test_raw_summary_and_long_formats(self):
        names = ["Omitted", "Reference", "Treatment", "Three"]
        rng = np.random.default_rng(42)
        groups = [rng.normal(size=7) + j for j in range(4)]
        names_long = ["Label", "Value"]
        plan = {
            "factors": ["Group"],
            "rows": [
                {
                    "name": "Difference",
                    "terms": [{"cell": ["Treatment"], "weight": 1}, {"cell": ["Reference"], "weight": -1}],
                },
                {
                    "name": "Combined",
                    "terms": [
                        {"cell": ["Treatment"], "weight": 0.5},
                        {"cell": ["Three"], "weight": 0.5},
                        {"cell": ["Reference"], "weight": -1},
                    ],
                },
            ],
        }
        wide = dict(headers=names, rows=np.column_stack(groups).tolist())
        long = dict(headers=names_long, rows=[[g, float(v)] for g, z in zip(names, groups) for v in z])
        summ = dict(
            headers=["Group", "Mean", "SD", "N"],
            rows=[[g, float(z.mean()), float(z.std(ddof=1)), len(z)] for g, z in zip(names, groups)],
        )
        for k, mode in [("anova", "equal"), ("welch_anova", "unequal"), ("brown_forsythe", "bf")]:
            opt = dict(contrastPlan=plan, contrastInference="bonferroni")
            versions = [
                run(k, wide, posthoc="planned", **opt),
                run("anova_long", long, longFollow="planned", longF=k, **opt),
                run("summary_anova", summ, summaryFollow="planned", summaryF=mode, **opt),
            ]
            for tables, result in versions:
                a = tables["Planned contrasts"]
                close([v[4:] for v in a], [v[4:] for v in versions[0][0]["Planned contrasts"]])
                linked = result["plots"][0]["tests"]
                self.assertEqual(len(linked), 1)
                self.assertEqual([linked[0]["a"], linked[0]["b"]], [1, 2])
                close(linked[0]["p"], a[0][-2])
                self.assertEqual(a[0][-1], 2)
                if mode != "equal":
                    ref = stats.ttest_ind(groups[2], groups[1], equal_var=False)
                    close([a[0][8], a[0][9], a[0][-3]], [ref.statistic, ref.df, ref.pvalue])
            self.assertEqual(versions[1][1]["plots"][0]["categories"], names)
        paired, _ = run("repeated", wide, posthoc="planned", contrastPlan=plan)
        t = stats.ttest_rel(0.5 * (groups[2] + groups[3]), groups[1])
        close([paired["Planned contrasts"][1][j] for j in [8, -3]], t)
        with self.assertRaisesRegex(ValueError, "common within-group"):
            run(
                "summary_anova",
                summ,
                summaryFollow="planned",
                summaryF="unequal",
                contrastPlan=plan,
                contrastInference="maxT",
            )
        for how in ["friedman", "kruskal"]:
            with self.assertRaises(ValueError):
                run(how, wide, posthoc="planned", contrastPlan=plan)
        t, r = run("anova", wide, posthoc="planned", contrastPlan=plan, contrastInference="maxT")
        self.assertEqual(len(t["Joint simulations"]), 2)
        for meta in analysis_catalog()["methods"]:
            self.assertEqual(len(set(meta["controls"])), len(meta["controls"]), meta["id"])

    def test_nine_designs(self):
        catalog = analysis_catalog()
        methods = [m for m in catalog["methods"] if "contrastSet" in m["controls"]]
        self.assertEqual(len(methods), 9)
        for m in methods:
            t = sample(m["id"])
            s = m["categorySlots"]
            pos = s["start"]
            count = s.get("count", len(t["headers"]) - pos - 1)
            rows = list(dict.fromkeys(tuple(str(k) for k in r[pos : pos + count]) for r in t["rows"]))
            plan = dict(
                factors=t["headers"][pos : pos + count],
                rows=[
                    dict(
                        name="Check",
                        terms=[dict(cell=list(rows[1]), weight=1), dict(cell=list(rows[0]), weight=-1)],
                    )
                ],
            )
            tables, result = run(m["id"], contrastSet="planned", contrastPlan=plan)
            pair = tables["Planned contrasts"][0]
            vals = {tuple(r[:count]): r[count] for r in tables["Estimated means"]}
            close(pair[4], vals[rows[1]] - vals[rows[0]])
            self.assertEqual(pair[-1], 1)
            self.assertEqual(pair[-2], pair[-3])


if __name__ == "__main__":
    unittest.main()
