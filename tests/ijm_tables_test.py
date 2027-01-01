"""Private measurement tables, bounded recorder reads and reproducible calculations."""

from pathlib import Path
import sys
import unittest
import json
from copy import deepcopy
import numpy as np
from numpy.testing import assert_allclose as close

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import runtime, image_job, lab, tiff

runtime()
import ijm
from lumen.core.session import Session
from image_tables import edit, calculate, PRIMARY
from types import SimpleNamespace


def edit_step(action, **p):
    return {"op": "results.edit", "params": {"action": action, **p}}


def calc(column, formula, table=PRIMARY):
    return {"op": "results.calculate", "params": dict(column=column, formula=formula, table=table)}


def records(out):
    return {t["name"]: [dict(zip(t["headers"], r)) for r in t["rows"]] for t in out["tables"]}


def recording(text, arr, recipe=None):
    sources = [tiff(arr)]
    plan = ijm.job({"source": text, "sources": sources, "baseRecipe": recipe or {}})
    out = image_job(
        {
            "sources": sources,
            **(
                {"recipe": {"steps": [*recipe["steps"], *plan["recipe"]["steps"]]}}
                if recipe
                else {"recording": {"source": text}}
            ),
            "returnPreview": False,
        }
    )
    return plan, out


class ResultTables(unittest.TestCase):
    def setUp(self):
        self.p = np.arange(128, dtype=np.uint16).reshape(8, 16)

    def test_examples_recalculate_from_input_and_round_trip(self):
        for ex in ijm.TABLE_EXAMPLES:
            with self.subTest(template=ex["name"]):
                for image in (self.p, np.fliplr(self.p) + 500, self.p[:, :8]):
                    plan, out = recording(ex["text"], image)
                    expected = records(out)
                    self.assertEqual(len(expected), 2)
                    if ex["name"].startswith("Rank"):
                        w = image.shape[1] // 4
                        means = [np.mean(image[:, j * w : (j + 1) * w]) for j in range(4)]
                        close([r["Signal"] for r in expected["Window signals"]], sorted(means))
                        self.assertEqual(
                            [r["Window"] for r in expected["Window signals"]],
                            ["Window " + str(j + 1) for j in np.argsort(means)],
                        )
                    else:
                        self.assertEqual(expected["Signal totals"][0]["Integrated"], image.sum())
                    rec = ijm.record(plan["recipe"])
                    self.assertTrue(rec["complete"], rec["issues"])
                    repeat = ijm.read(rec["text"])["recipe"]
                    self.assertEqual(
                        records(lab(settings=repeat, src=[tiff(image)], returnPreview=False)), expected
                    )
                    self.assertEqual(out["recording"]["reads"], plan["reads"])

    def test_named_tables_selection_preserves_results_and_sorts_whole_rows(self):
        code = """run("Measure");
        setResult("Name", 0, "source");
        setResult("Label", nResults-1,"control");
        Table.create("Sorted");
        Table.setColumn("Key",newArray(3,1,1,2));
        Table.setColumn("Names",newArray("z","A","B","C"));
        Table.sort("Key");
        Table.deleteRows(2,2);
        Table.renameColumn("Names","Site");
        Table.rename("Sorted","Hits");
        Table.update();
        h=Table.headings;
        if (Table.columnExists("Site") && Table.title=="Hits" && Table.size==3 && Table.size("Results")==1){
           key=Table.get("Key",2);
           label=Table.getString("Site",1);
           src=getResultLabel(0);
           total=Table.getColumn("Mean","Results");
           Table.set("Mean",0,total[0]);
           Table.set("Description",0,label+" "+src+" "+key);
           Table.deleteColumn("Key");
        }"""
        plan, out = recording(code, self.p)
        tables = records(out)
        self.assertEqual(list(tables), [PRIMARY, "Hits"])
        self.assertEqual(tables[PRIMARY][0]["Name"], "source")
        self.assertEqual(tables[PRIMARY][0]["Label"], "control")
        self.assertEqual(tables["Hits"][0], dict(Site="A", Mean=63.5, Description="B control 3"))
        self.assertEqual([r["Site"] for r in tables["Hits"]], ["A", "B", "z"])
        self.assertNotIn("control", json.dumps(plan["reads"]))
        self.assertNotIn("B control", json.dumps(plan["reads"]))
        self.assertEqual(
            [s["params"]["action"] for s in plan["recipe"]["steps"] if s["op"] == "results.edit"],
            [
                "Set text",
                "Set text",
                "Create or reset",
                "Set column",
                "Set column",
                "Sort ascending",
                "Delete rows",
                "Rename column",
                "Rename table",
                "Set number",
                "Set text",
                "Delete column",
            ],
        )

    def test_recorded_column_prefixes_and_array_reads_are_independent(self):
        code = """Table.create("Named");
        Table.setColumn("A",newArray(1,2,3));
        Table.setColumn("B",newArray(90,60));
        values = Table.getColumn("A");
        values[0]=42;
        Table.set("B",2,Table.size);
        Table.setColumn("C",values);
        Table.set("Check",0,Table.get("A",0));
        setResult("Note",nResults,"alpha");
        updateResults();"""
        plan, out = recording(code, self.p)
        tab = records(out)
        self.assertEqual(tab["Named"][0], dict(A=1, B=90, C=42, Check=1))
        self.assertEqual(tab["Named"][2], dict(A=3, B=3, C=3, Check=None))
        self.assertEqual(tab[PRIMARY], [{"Note": "alpha"}])
        self.assertEqual(plan["reads"][0]["samples"], 3)

    def test_inside_recording_and_base_recipe_match_and_are_not_mutated(self):
        base = dict(steps=[{"op": "analyze.measure"}, edit_step("Copy table", target="Original")])
        code = """Table.set("Mean",0,37,"Original");
        a=Table.get("Mean",0,"Results");
        b=Table.get("Mean",0,"Original");
        setResult("Difference",0,a-b);
        setResult("Label",nResults,"another");
        value=getResult("Difference",0);
        setResult("Double",1,2*value);
        updateResults;"""
        plan, out = recording(code, self.p, base)
        t = records(out)
        self.assertEqual(t[PRIMARY][0]["Difference"], 26.5)
        self.assertEqual(t[PRIMARY][1]["Double"], 53)
        self.assertEqual(len(t["Original"]), 1)
        self.assertEqual(t["Original"][0]["Mean"], 37)
        self.assertTrue(any(r.get("value") == 26.5 for r in plan["reads"]))

    def test_recipe_steps_do_not_mutate_source_tables(self):
        s = Session()
        rows = [{"Area": 10.0, "Mean": 2.5}, {"Area": 5, "Mean": 9.0}]
        s.results.append(rows)
        v = deepcopy(rows)
        ctx = SimpleNamespace(session=s)
        edit(ctx, "Set number", PRIMARY, "Area", 1, 1, 12, "", "", "")
        self.assertEqual(rows, v)
        calculate(ctx, PRIMARY, "Signal", 'col("Area")*col("Mean")')
        self.assertEqual([r["Signal"] for r in s.results.rows], [30, 45])
        calculate(ctx, PRIMARY, "Small", "B = 2.5")
        self.assertEqual([r["Small"] for r in s.results.rows], [1, 0])
        prior = deepcopy(s.results.to_dict())
        for calc_text in ["__import__('os')", "A.__class__", 'col("Unknown")', "A[0]", "B ; 2", "A" * 620]:
            with self.assertRaises(ValueError, msg=calc_text):
                calculate(ctx, PRIMARY, "Invalid", calc_text)
            self.assertEqual(s.results.to_dict(), prior)
        with self.assertRaises(ValueError):
            calculate(ctx, PRIMARY, "Signal", "A")
        self.assertEqual(s.results.to_dict(), prior)

    def test_named_copy_calculations_and_sort_are_replayed_in_order(self):
        setup = [
            edit_step("Set column", column="Signal", values="[6, 8, 0, 5]"),
            edit_step("Set column", column="Label", values='["A","B","C","D"]'),
            edit_step("Copy table", target="Checked"),
            calc("Centered", 'col("Signal")-mean(col("Signal"))', "Checked"),
            calc("Reciprocal", "1/A", "Checked"),
            calc("Next", "lead(A)", "Checked"),
            edit_step("Sort descending", column="Reciprocal", table="Checked"),
        ]
        out = records(lab(*setup, returnPreview=False))
        self.assertEqual([r["Signal"] for r in out[PRIMARY]], [6, 8, 0, 5])
        self.assertEqual([r["Label"] for r in out["Checked"]], ["D", "A", "B", "C"])
        self.assertIsNone(out["Checked"][-1]["Reciprocal"])
        self.assertEqual([r["Next"] for r in out["Checked"]], [None, 8, 0, 5])
        self.assertAlmostEqual(sum(r["Centered"] for r in out["Checked"]), 0)
        self.assertFalse(ijm.record(dict(steps=setup))["complete"])

    def test_incomplete_or_unsupported_commands_never_return_partial_recipe(self):
        for suffix in [
            'Table.open("anything");',
            'Table.save("anything");',
            'Table.applyMacro("anything");',
            'Table.set("Bad",-1,3);',
            'Table.setColumn("Bad",newArray(0));',
            'Table.setColumn("Bad","values");',
            'Table.set("__proto__",0,2);',
            'n = Table.get("Missing",0);',
            'n = Table.get("Mean",2);',
            'Table.sort("Bad");s=Table.size;',
            "Table.deleteRows(1,0);",
            'Table.rename("Results","Other");',
            'Table.reset("Other");t=Table.size;',
            'Table.deleteRows(0,0);x=Table.getString("Label",0);',
        ]:
            with self.subTest(suffix=suffix):
                result = ijm.job(dict(sources=[tiff(self.p)], source='run("Measure");' + suffix, review=True))
                self.assertIn("issue", result)
                self.assertNotIn("recipe", result)
        needs = ijm.job(dict(source='run("Measure");x=Table.size;', review=True))
        self.assertTrue(needs["needsPixels"])
        self.assertNotIn("recipe", needs)

    def test_plotted_values_can_be_copied_without_rewriting_the_plot(self):
        histogram = dict(op="analyze.histogram", params={"bins": 8})
        first = lab(histogram, returnPreview=False)
        self.assertEqual(first["plotTables"], 1)
        title = first["tables"][0]["name"]
        how = dict(table=title, target="Counts", row=1)
        step = edit_step("Copy plot data", **how)
        out = lab(
            histogram,
            step,
            calc("Totals", 'cumsum(col("Count"))', "Counts"),
            edit_step("Set number", table="Counts", column="Low", row=1, value=-4),
            returnPreview=False,
        )
        self.assertEqual(out["tables"][0], first["tables"][0])
        self.assertEqual(out["plots"], first["plots"])
        self.assertEqual(records(out)["Counts"][0]["Low"], -4)
        self.assertEqual(records(out)["Counts"][-1]["Totals"], sum(r["Count"] for r in records(first)[title]))
        for wrong in [dict(row=0), dict(row=2), dict(table="Different")]:
            with self.assertRaises(ValueError):
                lab(histogram, edit_step("Copy plot data", **{**how, **wrong}), returnPreview=False)
        blank = lab(edit_step("Create or reset", table="Notes"), returnPreview=False)
        self.assertEqual(blank["emptyTables"], ["Notes"])
        self.assertEqual(blank["tables"], [])

    def test_checked_limits_and_blank_cells(self):
        for s in [
            edit_step("Set number", row=2),
            edit_step("Create or reset", table=" "),
            edit_step("Set column", values="[[1],2]"),
            edit_step("Set column", values="[false]"),
            edit_step("Set column", values="[1,2,null]"),
            edit_step("Set column", values="[NaN]"),
            edit_step("Set column", values="[1e50]"),
            edit_step("Set column", values="[1," * 1400),
            edit_step("Set column", values=json.dumps([1] * 5001)),
            edit_step("Set text", label="\x00"),
        ]:
            with self.assertRaises(ValueError):
                lab(s, returnPreview=False)
        out = records(
            lab(
                edit_step("Set column", column="A", values="[9,7,5]"),
                edit_step("Set column", column="A", values="[9,7]"),
                returnPreview=False,
            )
        )
        self.assertEqual(out[PRIMARY][-1]["A"], "")
        self.assertEqual(
            records(lab(edit_step("Set number", row=0, value=2), edit_step("Clear"), returnPreview=False)), {}
        )
