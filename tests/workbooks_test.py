"""Independent workbook fixtures. No proprietary samples are required."""

import io, base64, json, zipfile, unittest, sys
from pathlib import Path
import xml.etree.ElementTree as ET
import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from workbooks import write_workbook, NS
from core import import_table


def book(fmt, *tables, **opts):
    return write_workbook(dict(format=fmt, tables=list(tables), **opts))


def opened(data, **options):
    return import_table({"format": data["format"], "bytes": data["bytes"], **options})


class Workbooks(unittest.TestCase):
    def setUp(self):
        self.xy = dict(
            name="Signal & change",
            headers=["Time", "Control · 1", "Control · 2", "Test · 1", "Test · 2"],
            prismType="xy",
            replicates=2,
            rows=[[0, 0, 1.3, 1, 1.5], [1, 1.25, None, 4, 5]],
        )
        self.text = dict(
            name="Follow-up",
            headers=["ID", "Group", "Event", "Size"],
            rows=[["002", "A & B", 0, 2.1], ["003", "<A>", 1, -4]],
        )

    def test_roundtrip(self):
        for fmt in ["xlsx", "pzfx"]:
            data = book(fmt, self.xy, self.text)
            meta = opened(data, listOnly=True)
            self.assertNotIn("table", meta)
            self.assertEqual(meta["sheets"], ["Signal & change", "Follow-up"])
            read = opened(data, indices=[1, 0])
            self.assertEqual(read["tables"][0]["rows"], self.text["rows"])
            self.assertEqual(read["tables"][1]["rows"], self.xy["rows"])
            self.assertEqual(read["tables"][1]["headers"], self.xy["headers"])
            self.assertEqual(opened(data, sheet=0)["table"]["rows"], self.xy["rows"])
            with self.assertRaises(ValueError):
                opened(data, indices=[0, 0])
        root = ET.fromstring(base64.b64decode(data["bytes"]))
        self.assertEqual(root.tag, "{" + NS + "}GraphPadPrismFile")
        tb = root.findall("{*}Table")
        self.assertEqual(tb[0].get("TableType"), "XY")
        self.assertEqual(tb[0].get("Replicates"), "2")
        self.assertEqual(tb[1].get("ExtTableType"), "MultipleVariables")
        self.assertEqual(tb[1].find("{*}YColumn").get("MVType"), "Manual|Label")
        self.assertEqual(len(tb[0].findall("{*}YColumn")), 2)

    def test_long(self):
        d = book("pzfx", self.xy, self.text)
        long = opened(d, all=True, layout="long")["tables"]
        self.assertEqual(long[1]["rows"], self.text["rows"])
        self.assertEqual(long[0]["headers"], ["Source row", "Time", "Data set", "Replicate", "Value"])
        self.assertEqual(long[0]["rows"][-2], [2, 1, "Test", "1", 4])
        self.assertEqual(len(long[0]["rows"]), 7)

    def test_types(self):
        t = dict(name="Counts", headers=["Category", "Observed", "Expected"], rows=[["R", 0, 5], ["S", 3, 6]])
        for key in ["columns", "grouped", "parts", "contingency", "variables", "auto"]:
            out = opened(book("pzfx", t, prismType=key))["table"]
            self.assertEqual(out["rows"], t["rows"])
        for key in ["nested", "grouped"]:
            out = opened(book("pzfx", dict(self.xy, prismType=key, rowTitles=True)))
            self.assertEqual(len(out["table"]["rows"][0]), 5)
        s = dict(
            name="Size",
            headers=["Day", "Weight · Mean", "Weight · SD", "Weight · N"],
            rows=[[0, 2, 1, 12], [1, 5, 0.5, 12]],
        )
        read = opened(book("pzfx", s, prismType="xy", yFormat="SDN"), layout="long")
        self.assertEqual(read["table"]["headers"], s["headers"])
        self.assertEqual(read["table"]["rows"], s["rows"])
        self.assertTrue(any("Summary" in n for n in read["notes"]))
        valid = dict(name="Events", headers=["Time", "Status"], rows=[[1, 1], [2, 0], [3, 1]])
        self.assertEqual(opened(book("pzfx", valid, prismType="survival"))["table"]["rows"], valid["rows"])
        with self.assertRaises(ValueError):
            book("pzfx", t, prismType="survival")
        with self.assertRaises(ValueError):
            book("pzfx", s, prismType="xy", replicates=2)
        with self.assertRaises(ValueError):
            book("pzfx", self.text, prismType="xy")

    def test_exclude(self):
        px = """<GraphPadPrismFile><TableSequence><Ref ID="T"/></TableSequence>
        <Table ID="T" XFormat="series" StartAt="0.5" Interval="0.25"><Title>A</Title>
        <YColumn><Title><Font>Drug</Font> A</Title><Subcolumn>
        <d Excluded="1">5</d><d>13*</d><d CellType="Decimal" UserText="4.3">4,3</d>
        <d CellType="Decimal">1,77</d></Subcolumn></YColumn></Table></GraphPadPrismFile>"""
        opts = dict(format="pzfx", text=px)
        a = import_table(opts)
        self.assertEqual(
            a["table"], dict(headers=["X", "Drug A"], rows=[[0.5, None], [0.75, None], [1, 4.3], [1.25, 1.77]])
        )
        self.assertIn("2 excluded", a["notes"][-1])
        self.assertEqual(
            import_table(dict(**opts, includeExcluded=True))["table"]["rows"][:2], [[0.5, 5], [0.75, 13]]
        )

    def test_modern(self):
        csv = "002,8,7.3*,8.9\n003,9,10,9.2\n"
        meta = {
            "document.json": {"sheets": {"data": ["hello"]}},
            "data/sheets/hello/sheet.json": {
                "title": {"text": "Dose"},
                "table": {
                    "uid": "t",
                    "format": "xy",
                    "dataSets": ["y"],
                    "xDataSet": "x",
                    "rowTitlesDataSet": "id",
                },
            },
            "data/sets/id.json": {"title": "ID", "currentType": "label"},
            "data/sets/y.json": {"title": "Y", "replicates": [{}, {}]},
            "data/sets/x.json": {"title": "X"},
            "data/tables/t/content.json": {"numberOfRows": 2, "numberOfColumns": 4},
        }
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            for k, v in meta.items():
                z.writestr(k, json.dumps(v))
            z.writestr("data/tables/t/data.csv", csv)
        data = dict(format="prism", bytes=base64.b64encode(buf.getvalue()))
        s = opened(data)
        self.assertEqual(s["table"]["headers"], ["ID", "X", "Y · 1", "Y · 2"])
        self.assertEqual(s["table"]["rows"][0], ["002", 8, None, 8.9])
        self.assertEqual(opened(data, includeExcluded=True)["table"]["rows"][0][2], 7.3)
        self.assertIn("exclusions", s["notes"][0])

    def test_excel_cells(self):
        t = dict(
            name="One / two",
            headers=["=4+3", "A", "B", "C"],
            rows=[["=3+8", "-1.2e-6", "002", None], ["+SUM(A1:A3)", "4.1", "000", None]],
        )
        raw = book("xlsx", t, t)
        wb = openpyxl.load_workbook(io.BytesIO(base64.b64decode(raw["bytes"])), data_only=False)
        self.assertEqual(len(wb.sheetnames), 2)
        self.assertNotIn("/", wb.sheetnames[0])
        ws = wb.worksheets[0]
        self.assertEqual(ws["A1"].data_type, "s")
        self.assertEqual(ws["A2"].data_type, "s")
        self.assertEqual(ws["B2"].data_type, "n")
        self.assertEqual(ws["C2"].value, "002")
        self.assertEqual(ws.freeze_panes, "A2")
        self.assertEqual(opened(raw)["table"]["rows"][0], ["=3+8", -1.2e-6, "002", None])

    def test_untrusted(self):
        for t in [
            "<unrelated />",
            '<!DOCTYPE w [<!ENTITY x "123">]><GraphPadPrismFile>&x;</GraphPadPrismFile>',
        ]:
            with self.assertRaises(ValueError):
                import_table(dict(format="pzfx", text=t))
        for t in ["prism", "xlsx", "xls"]:
            with self.assertRaises(ValueError):
                import_table(dict(format=t, bytes="AAAA"))
        with self.assertRaises(ValueError):
            book("pzfx", dict(name="A", headers=["Sample"], rows=[["\0"]]))


if __name__ == "__main__":
    unittest.main()
