"""Compressed project inventory, input identity, stored values and safety limits."""

import base64
import io
import json
from pathlib import Path
import sys
import unittest
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from core import import_table
from workbook_projects import native


class BookProject(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((Path(__file__).parent / "fixtures" / "workbook.json").read_text())

    def book(self, **kw):
        raw = io.BytesIO()
        with zipfile.ZipFile(raw, "w") as archive:
            for path, obj in self.data.items():
                archive.writestr(path, json.dumps(obj) if path.endswith(".json") else obj)
        return import_table(dict(format="prism", bytes=base64.b64encode(raw.getvalue()).decode(), **kw))

    def test_bad_optional_drawings_never_block_access_to_tables(self):
        for payload in [
            b"other",
            b"PCFFGRA4" + b"\x01\x80" + b"\x00" * 4 + b"\x02\x40",
            b"PCFFGRA4" + (b"\x01\x80" + b"\x00" * 4) * 300,
            b"PCFFGRA4" + b"\x01\x80" + b"\xff" * 4 + b"\x01\x40",
            b"x" * (4 * 1024**2 + 1),
        ]:
            self.data["graphs/first/data.bin"] = payload
            doc = self.book(listOnly=True, includeResults=True)
            self.assertEqual(len(doc["details"]), 6)
            self.assertNotIn("drawing", doc["project"]["graphs"][0])
            self.assertTrue(any("Skipped 1 unrecognized" in note for note in doc["notes"]))

    def test_graph_inputs_layout_and_views(self):
        doc = self.book(listOnly=True)
        self.assertEqual(len(doc["details"]), 5)
        self.assertEqual(doc["project"]["graphs"][0]["unresolved"], 1)
        doc = self.book(listOnly=True, includeResults=True)
        self.assertEqual(len(doc["details"]), 6)
        self.assertNotIn("tables", doc)
        self.assertTrue(doc["details"][5]["result"])
        self.assertEqual(doc["details"][5]["view"], "Curve")
        p = doc["project"]
        self.assertEqual(p["graphs"][0]["inputs"], [dict(sheet=0, sets=[0, 1]), dict(sheet=5, sets=[0])])
        self.assertEqual(p["layouts"][0]["graphs"], [0, 1, 2])
        self.assertEqual(p["graphs"][3]["inputs"], [])
        s = p["analyses"][0]
        self.assertNotIn("record", s)
        self.assertTrue(s["records"])
        self.assertEqual(s["inputs"], [dict(sheet=1, sets=[0, 2])])
        self.assertTrue(s["proposal"]["reverse"])
        self.assertEqual(s["proposal"]["method"], "welch")
        self.assertNotIn("proposal", p["analyses"][1])
        self.assertEqual(p["analyses"][2]["proposal"]["options"]["baseline"], 1)
        self.assertEqual(p["analyses"][3]["proposal"]["shape"], "factorial")
        self.assertEqual(p["analyses"][4]["proposal"]["method"], "survival")

    def test_ranges_exclusions_and_sequences(self):
        doc = self.book(indices=[0, 3, 5], includeResults=True)
        a, b, c = doc["tables"]
        self.assertEqual(
            a["headers"],
            [
                "Minute",
                "Control · 1",
                "Control · 2",
                "Control · 3",
                "Treated · 1",
                "Treated · 2",
                "Treated · 3",
            ],
        )
        self.assertEqual(a["rows"][3][3], None)
        self.assertEqual(self.book(includeExcluded=True)["table"]["rows"][3][3], 20)
        self.assertEqual(doc["details"][0]["mapping"]["sets"][1]["columns"], [4, 5, 6])
        self.assertEqual(b["headers"][4], "Adjusted · 1")
        self.assertEqual(c["rows"][-2], [3.5, 6.4])
        self.assertIn("saved start", c["notes"][0])
        long = self.book(sheet=0, layout="long")
        self.assertNotIn("mapping", long["details"][0])
        self.assertEqual(len(long["table"]["rows"]), 29)
        self.assertEqual(long["table"]["rows"][0], [1, 0, "Control", "1", 1.9])

    def test_settings_are_inert_and_results_keep_precision(self):
        p = 0.000000000456789
        self.data["analyses/test/results.json"]["content"]["p"] = p
        doc = self.book(listOnly=True, records=[0, 1])
        one, two = doc["project"]["analyses"][:2]
        self.assertIn(["p", p], one["record"]["results"])
        self.assertIn(["model / equation / definition", "Y=custom(X)"], two["record"]["settings"])
        self.assertFalse(two["record"]["limited"])
        self.assertNotIn("proposal", two)
        self.data["analyses/test/parameters.json"]["content"]["options"]["pValueTailType"] = "OTHER"
        self.assertNotIn("proposal", self.book(listOnly=True)["project"]["analyses"][0])

    def test_result_views_and_mismatches(self):
        self.data["data/tables/A/data.csv"] = "1,2\n2,4\n"
        x = self.book()
        self.assertNotIn("mapping", x["details"][0])
        self.assertTrue(any("counts differ" in n for n in x["notes"]))
        self.data["analyses/test/sheet.json"]["inputDataSets"].append({"uid": "../e"})
        x = self.book(listOnly=True)["project"]["analyses"][0]
        self.assertNotIn("proposal", x)
        self.assertEqual(x["unresolved"], 1)
        self.data["analyses/test/results.json"]["content"]["values"] = list(range(5000))
        result = self.book(records=[0], listOnly=True)["project"]["analyses"][0]["record"]
        self.assertTrue(result["limited"])
        self.assertLessEqual(len(result["results"]), 3600)

    def test_summary_storage_precedes_display_format(self):
        self.data["data/sheets/rate/sheet.json"]["table"]["dataFormat"] = "y_cv_n"
        self.data["data/sets/f.json"].update(format="y_sd_n", replicates=[{}, {}, {}])
        self.data["data/tables/C/data.csv"] = "0,2,1.4,6\n1,4,0.5,5\n"
        out = self.book(sheet=2, layout="long")
        self.assertEqual(out["table"]["headers"], ["Time", "Rate · Mean", "Rate · SD", "Rate · N"])
        self.assertEqual(out["table"]["rows"][0], [0, 2, 1.4, 6])
        self.assertTrue(any("stored measurement" in n for n in out["notes"]))

    def test_check_boundaries_and_partial_models(self):
        for v in ("0~1000000", "1~0", "1", "-2"):
            self.data["data/sets/a.json"]["replicate ranges"][1]["range"] = v
            with self.assertRaisesRegex(ValueError, "range"):
                self.book()
        with self.assertRaisesRegex(ValueError, "analysis indices"):
            self.book(listOnly=True, records=[-1])
        params = {
            "experimentalDesign": "ORDINARY_ANOVA",
            "postTests": {
                "type": "PAIRWISE_TESTS",
                "pairwiseTests": {"pairwiseDesign": {"type": "ALL_VS_ALL"}},
            },
        }
        self.assertEqual(native("ONE_WAY_ANOVA", params, {})["options"]["posthoc"], "none")
        saved = {"ordinaryAnovaModel": {"multipleComparisons": {"method": "Tukey"}}}
        self.assertEqual(native("ONE_WAY_ANOVA", params, saved)["options"]["posthoc"], "tukey")
        self.assertIsNone(native("SURVIVAL", {"data": {"eventCode": 2, "censorCode": 0}}, {}))
        self.assertIsNone(
            native("NORMALITY_TESTS", {"calc": {"testforNormality": True, "testforLognormality": True}}, {})
        )
        self.assertEqual(
            native("NORMALITY_TESTS", {"calc": {"testforNormality": True, "testforLognormality": False}}, {})[
                "options"
            ]["scale"],
            "raw",
        )
