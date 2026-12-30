"""Small, in-memory PPTX decks. No external files or application required."""

import base64
import io
import sys
import unittest
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from defusedxml.common import DTDForbidden
from PIL import Image

sys.path.insert(0, str(Path(__file__).absolute().parents[1] / "science"))
from xml.etree import ElementTree as ET

from slide_files import read_slides
from slide_styles import direct_color, palette

NS = 'xmlns:p="p" xmlns:a="a" xmlns:c="c" xmlns:r="r"'
X = '<a:xfrm><a:off x="95250" y="95250"/><a:ext cx="1905000" cy="952500"/></a:xfrm>'
F = '<a:solidFill><a:srgbClr val="2312AC"><a:alpha val="40000"/></a:srgbClr></a:solidFill>'
T = (
    '<p:txBody><a:bodyPr lIns="0" rIns="0" bIns="0" tIns="0"/><a:p><a:r><a:rPr b="1" sz="1300"/><a:t>A β</a:t></a:r><a:r><a:rPr i="1" sz="1950">'
    + F
    + "</a:rPr><a:t>💡!</a:t></a:r></a:p></p:txBody>"
)
S = '<p:sp><p:nvSpPr><p:cNvPr name="Data"/><p:nvPr/></p:nvSpPr><p:spPr>' + X + F + "</p:spPr>" + T + "</p:sp>"
I = (
    '<p:pic><p:blipFill><a:blip r:embed="photo"/><a:srcRect t="25000" r="10000"/></p:blipFill><p:spPr>'
    + X
    + "</p:spPr></p:pic>"
)
G = (
    '<p:grpSp><p:grpSpPr><a:xfrm><a:off x="952500" y="190500"/><a:ext cx="3810000" cy="1905000"/><a:chOff x="95250" y="95250"/><a:chExt cx="1905000" cy="952500"/></a:xfrm></p:grpSpPr>'
    + S
    + "</p:grpSp>"
)


def graphic(data):
    return (
        "<p:graphicFrame>"
        + X
        + "<a:graphic><a:graphicData>"
        + data
        + "</a:graphicData></a:graphic></p:graphicFrame>"
    )


def wrap(data, number=1, show="1"):
    return (
        f'<p:sld {NS} show="{show}"><p:cSld name="Panel {number}"><p:spTree>{data}</p:spTree></p:cSld></p:sld>'
    )


def package(panels=(S,), other=None):
    b = io.BytesIO()
    files = {
        "[Content_Types].xml": "<Types/>",
        "ppt/presentation.xml": f'<p:presentation {NS}><p:sldSz cx="9144000" cy="6858000"/><p:sldIdLst>'
        + "".join(f'<p:sldId id="{i + 255}" r:id="doc{i}"/>' for i in range(1, len(panels) + 1))
        + "</p:sldIdLst></p:presentation>",
        "ppt/_rels/presentation.xml.rels": "<Relationships>"
        + "".join(
            f'<Relationship Id="doc{i}" Type="t/slide" Target="slides/slide{i}.xml"/>'
            for i in range(1, len(panels) + 1)
        )
        + "</Relationships>",
    }
    for i, s in enumerate(panels, 1):
        files[f"ppt/slides/slide{i}.xml"] = wrap(s, i)
    if other:
        files.update(other)
    with ZipFile(b, "w", ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr(name, data)
    return {"file": {"name": "test.pptx", "bytes": base64.b64encode(b.getvalue()).decode()}}


def chart(v):
    return (
        '<c:ser><c:tx><c:v>Mean</c:v></c:tx><c:cat><c:strLit><c:pt idx="0"><c:v>A</c:v></c:pt></c:strLit></c:cat><c:val><c:numRef><c:f>Not evaluated</c:f><c:numCache><c:pt idx="0"><c:v>'
        + str(v)
        + "</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser>"
    )


class PPTX(unittest.TestCase):
    def test_order_and_hidden(self):
        p = package((S, S, S), {"ppt/slides/slide2.xml": wrap(S, 2, "0")})
        meta = read_slides({**p, "inspect": True})
        self.assertEqual((meta["width"], meta["height"]), (960, 720))
        self.assertTrue(meta["slides"][1]["hidden"])
        self.assertEqual([pg["number"] for pg in read_slides(p)["pages"]], [1, 3])
        self.assertEqual(
            [pg["number"] for pg in read_slides(dict(**p, slides=[2, 1], includeHidden=True))["pages"]], [2, 1]
        )
        for slides in [[1, 1], [4], [False], [], ["2"]]:
            with self.assertRaises(ValueError):
                read_slides(dict(**p, slides=slides))

    def test_coordinates_color_groups_utf16(self):
        g = read_slides(package((G,)))["pages"][0]
        r, t = g["things"]
        self.assertEqual((r["x"], r["y"], r["w"], r["h"]), (100, 20, 400, 200))
        self.assertEqual(t["text"], "A β💡!")
        self.assertEqual(t["runs"], [[0, 3, 1], [3, 6, 2]])
        self.assertAlmostEqual(t["typeset"]["marks"][0]["style"]["scale"], 1.5)
        self.assertEqual(t["typeset"]["marks"][0]["style"]["color"], "#2312ac")
        self.assertEqual(len(t["folders"]), 2)
        self.assertEqual(t["group"], r["group"])
        self.assertEqual(r["opacity"], 0.4)
        self.assertEqual(g["counts"], {"rect": 1, "text": 1})

    def test_image_local_crop_and_external(self):
        b = io.BytesIO()
        Image.new("RGB", (16, 16), "blue").save(b, "PNG")
        props = {"ppt/media/p.png": b.getvalue()}
        for external in (True, False):
            props["ppt/slides/_rels/slide1.xml.rels"] = (
                '<Relationships><Relationship Id="photo" Type="t/image" Target="../media/p.png"'
                + (' TargetMode="External"' if external else "")
                + "/></Relationships>"
            )
            things = read_slides(package((I,), props))["pages"][0]["things"]
            if external:
                self.assertFalse(things)
            else:
                self.assertTrue(things[0]["src"].startswith("data:image/png;base64,"))
                self.assertEqual(things[0]["crop"], {"x": 0, "y": 0.25, "w": 0.9, "h": 0.75, "shape": "rect"})

    def test_chart_cache_no_workbook(self):
        c = (
            f'<c:chartSpace {NS}><c:chart><c:plotArea><c:barChart><c:grouping val="percentStacked"/>'
            + chart(2)
            + chart(6)
            + "</c:barChart></c:plotArea></c:chart></c:chartSpace>"
        )
        d = package(
            (graphic('<c:chart r:id="g"/>'),),
            {
                "ppt/charts/chart1.xml": c,
                "ppt/slides/_rels/slide1.xml.rels": '<Relationships><Relationship Id="g" Type="t/chart" Target="../charts/chart1.xml"/></Relationships>',
                "ppt/embeddings/workbook.xlsx": b"do not parse",
            },
        )
        p = read_slides(d)["pages"][0]["things"][0]["chart"]["plot"]
        self.assertEqual(p["series"][0]["points"], [[0, 25]])
        self.assertEqual(p["series"][1]["points"], [[0, 75]])
        self.assertEqual(p["categories"], ["A"])
        self.assertEqual(p["y"], "Share (%)")

    def test_intervals_and_reference_axes(self):
        def read(errors):
            def values(k, seq):
                return (
                    "<c:"
                    + k
                    + "><c:numLit>"
                    + "".join(f'<c:pt idx="{i}"><c:v>{v}</c:v></c:pt>' for i, v in enumerate(seq))
                    + "</c:numLit></c:"
                    + k
                    + ">"
                )

            series = (
                '<c:scatterChart><c:scatterStyle val="marker"/><c:ser>'
                + errors
                + values("xVal", [1, 3])
                + values("yVal", [2, 6])
                + '</c:ser><c:axId val="1"/><c:axId val="2"/></c:scatterChart>'
            )
            axes = '<c:valAx><c:axId val="2"/><c:scaling><c:logBase val="10"/><c:max val="8"/><c:min val="1"/></c:scaling></c:valAx><c:valAx><c:axId val="1"/></c:valAx>'
            c = f"<c:chartSpace {NS}><c:chart><c:plotArea>{series}{axes}</c:plotArea></c:chart></c:chartSpace>"
            d = package(
                (graphic('<c:chart r:id="g"/>'),),
                {
                    "ppt/charts/chart1.xml": c,
                    "ppt/slides/_rels/slide1.xml.rels": '<Relationships><Relationship Id="g" Type="t/chart" Target="../charts/chart1.xml"/></Relationships>',
                },
            )
            result = read_slides(d)
            chart = result["pages"][0]["things"][0]["chart"]
            return chart["plot"]["series"][0], chart["style"], result["notes"]

        ex = '<c:errBars><c:errDir val="x"/><c:errBarType val="both"/><c:errValType val="fixedVal"/><c:val val="0.5"/></c:errBars>'
        ey = '<c:errBars><c:errDir val="y"/><c:errBarType val="minus"/><c:errValType val="percentage"/><c:val val="25"/></c:errBars>'
        series, style, _ = read(ex + ey)
        self.assertEqual(series["shape"], "xyerror")
        self.assertEqual(series["points"], [[1, 2, 0.5, 1.5, 1.5, 2], [3, 6, 2.5, 3.5, 4.5, 6]])
        self.assertEqual(style["yScale"], "log")
        self.assertEqual(style["yMin"], 1)
        self.assertEqual(style["yMax"], 8)
        series, _, notes = read(ex + ey.replace("percentage", "cust"))
        self.assertEqual(series["shape"], "points")
        self.assertTrue(any("incomplete error bars" in t for t in notes))

    def test_table_merge_and_borders(self):
        t = (
            '<a:tbl><a:tblGrid><a:gridCol w="952500"/><a:gridCol w="952500"/></a:tblGrid><a:tr h="952500"><a:tc gridSpan="2">'
            + T
            + '<a:tcPr><a:lnL w="19050">'
            + F
            + '</a:lnL></a:tcPr></a:tc><a:tc hMerge="1"/></a:tr></a:tbl>'
        )
        m = read_slides(package((graphic(t),)))["pages"][0]["things"][0]["table"]
        self.assertEqual(m["merges"], [[0, 0, 0, 1]])
        self.assertEqual(m["styles"]["A1"]["left"]["width"], 2)
        self.assertEqual(m["rows"], [["A β💡!", ""]])
        with self.assertRaisesRegex(ValueError, "outside"):
            read_slides(package((graphic(t.replace('gridSpan="2"', 'gridSpan="4"')),)))

    def test_declared_styles(self):
        c = ET.fromstring('<x><schemeClr val="tx1"><alpha val="50%"/><lumMod val="50000"/></schemeClr></x>')
        m = ET.fromstring('<clrMap tx1="lt1"/>')
        self.assertEqual(direct_color(c, palette(None, [m])), ("#808080", 0.5))

    def test_reject_unsafe_and_malformed(self):
        for obj in (
            {},
            {"file": {"bytes": "not Base64"}},
            package((S,), {"../file.xml": "<t/>"}),
            package(
                (S,), {"[Content_Types].xml": '<Types><Override ContentType="x.macroEnabled.main"/></Types>'}
            ),
        ):
            with self.assertRaises(ValueError):
                read_slides(obj)
        with self.assertRaises(DTDForbidden):
            read_slides(package((S,), {"ppt/slides/slide1.xml": '<!DOCTYPE p [<!ENTITY z "test">]><p>&z;</p>'}))
        with self.assertRaises(ValueError):
            read_slides(package((S.replace("A β", "z" * 4001),)))


if __name__ == "__main__":
    unittest.main()
