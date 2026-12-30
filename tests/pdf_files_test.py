from pathlib import Path
import base64
import io
import sys
import unittest

import pypdf
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from pdf_files import read_pdf


# Build tiny fixtures with independent coordinates, without the publication engine.
def stream(s, header=""):
    return f"<< {header} /Length {len(s)} >>\nstream\n{s}\nendstream"


def fixture(content, *, rotate=0, extra="", resources="", objects=(), catalog=""):
    parts = [
        f"<< /Type /Catalog /Pages 2 0 R {catalog} >>",
        "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
        f"""<< /Type /Page /Parent 2 0 R /MediaBox [10 15 330 275] /CropBox [20 30 320 270]
      /Rotate {rotate} /Resources << /Font << /F1 4 0 R >> {resources} >>
      /Contents 5 0 R {extra} >>""",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        stream(content),
        *objects,
    ]
    doc = b"%PDF-1.6\n"
    offsets = []
    for i, part in enumerate(parts, 1):
        offsets.append(len(doc))
        doc += f"{i} 0 obj\n{part}\nendobj\n".encode("latin1")
    n = len(parts) + 1
    xref = f"xref\n0 {n}\n0000000000 65535 f \n" + "".join(f"{o:010d} 00000 n \n" for o in offsets)
    tail = xref + f"trailer\n<< /Size {n} /Root 1 0 R >>\nstartxref\n{len(doc)}\n%%EOF\n"
    return dict(name="Fixture.pdf", bytes=base64.b64encode(doc + tail.encode("ascii")).decode("ascii"))


def page(source, **kwargs):
    return read_pdf(dict(file=source, mode="editable", dpi=72) | kwargs)["pages"][0]


def raster(layer):
    return Image.open(io.BytesIO(base64.b64decode(layer["src"].split(",")[1])))


box = "0.2 0.4 0.6 rg 50 190 90 60 re f "
title = "0 0 0 rg BT /F1 15 Tf 60 150 Td (ABC) Tj ET "
gradient = """<< /Type /Pattern /PatternType 2 /Shading <<
/ShadingType 2 /ColorSpace /DeviceRGB /Coords [50 190 140 190]
/Function << /FunctionType 2 /Domain [0 1] /C0 [1 0 0] /C1 [0 0 1] /N 1 >>
/Extend [true true] >> >>"""


class PdfImport(unittest.TestCase):
    def test_metadata_placement_rotation_and_crop_origin(self):
        for rot, (x, y, w, h) in [
            (0, (30, 20, 90, 60)),
            (90, (160, 30, 60, 90)),
            (180, (180, 160, 90, 60)),
            (270, (20, 180, 60, 90)),
        ]:
            with self.subTest(rotation=rot):
                source = fixture(box + title, rotate=rot)
                data = read_pdf(dict(file=source, inspect=True, thumbnail=192))
                info = data["pages"][0]
                self.assertEqual(info["rotation"], rot)
                self.assertEqual(info["width"], 240 if rot % 180 else 300)
                self.assertEqual(info["objects"], 2)
                self.assertTrue(info["thumbnail"].startswith("data:image/jpeg;base64,"))
                self.assertNotIn("things", info)
                result = page(source)
                self.assertEqual(result["counts"], dict(path=1, text=1))
                p, t = result["things"]
                self.assertEqual(p["color"], "#336699")
                for k, v in zip("xywh", (x, y, w, h)):
                    self.assertAlmostEqual(p[k], v * 4 / 3, places=3)
                self.assertEqual(t["text"], "ABC")
                self.assertAlmostEqual(t["rot"] % 360, rot)
                bitmap = raster(page(source, mode="image")["things"][0])
                self.assertEqual(bitmap.getpixel((x + 1, y + 1))[:3], (51, 102, 153))
                self.assertEqual(bitmap.getpixel((1, 1))[3], 0)

    def test_modes_text_coalescing_and_paper(self):
        src = fixture(box + title)
        self.assertEqual(page(src, mode="labels")["counts"], dict(image=1, text=1))
        self.assertEqual(page(src, mode="vectors")["counts"], dict(image=1, path=1))
        self.assertEqual(page(src, transparent=False)["things"][0]["color"], "#FFFFFF")
        self.assertEqual(
            raster(page(src, mode="image", transparent=False, dpi=144)["things"][0]).size, (600, 480)
        )
        src = fixture("BT /F1 12 Tf 50 75 Td (Ana) Tj (lysis) Tj ET")
        text = page(src)["things"]
        self.assertEqual([a["text"] for a in text], ["Analysis"])
        self.assertGreater(len(page(src, joinText=False)["things"]), 1)

    def test_trim_and_manual_region(self):
        source = fixture(box)
        auto = page(source, trim=True)
        self.assertGreater(auto["crop"]["x"], 0.06)
        self.assertLess(auto["crop"]["w"], 0.34)
        self.assertEqual(auto["counts"], dict(path=1))
        r = dict(x=0.2, y=0.2, w=0.5, h=0.5)
        clipped = page(source, crop=r)
        self.assertEqual(clipped["counts"], dict(image=1))
        im = raster(clipped["things"][0])
        self.assertEqual(im.size, (150, 120))
        self.assertEqual(im.getpixel((0, 0))[:3], (51, 102, 153))
        self.assertEqual(im.getpixel((149, 119))[3], 0)
        self.assertAlmostEqual(clipped["printWidth"], 150 / 72 * 25.4)

    def test_gradient_and_interleaved_fallback(self):
        src = fixture(
            "/Pattern cs /P scn 50 190 90 60 re f " + title,
            resources="/Pattern << /P 6 0 R >>",
            objects=[gradient],
        )
        p = page(src)["things"][0]
        self.assertEqual(p["kind"], "path")
        paint = p["appearance"]["paints"][0]
        self.assertEqual([s[1] for s in paint["stops"]], ["#FF0000", "#0000FF"])
        src = fixture(box + "q 61 207 30 50 re W n 1 0 0 rg 40 170 140 100 re f Q " + title)
        layers = page(src)["things"]
        self.assertEqual([x["kind"] for x in layers], ["path", "image", "text"])
        self.assertEqual(raster(layers[1]).size, (30, 50))

    def test_nested_form_text_and_path(self):
        src = fixture(
            "q 1 0 0 1 30 -15 cm /Embedded Do Q",
            resources="/XObject << /Embedded 6 0 R >>",
            objects=[
                stream(
                    box + title,
                    "/Type /XObject /Subtype /Form /BBox [0 0 300 260] /Resources << /Font << /F1 4 0 R >> >>",
                )
            ],
        )
        p = page(src)
        self.assertEqual(p["counts"], dict(path=1, text=1))
        self.assertAlmostEqual(p["things"][0]["x"], 60 * 4 / 3)
        self.assertEqual(p["things"][1]["text"], "ABC")

    def test_annotation_fallback_link_and_invisible_text(self):
        src = fixture(
            box + title,
            extra="/Annots [6 0 R]",
            objects=["<< /Type /Annot /Subtype /Text /Rect [20 30 60 50] /Contents (private) >>"],
        )
        p = page(src)
        self.assertEqual(p["counts"], dict(image=1))
        self.assertIn("annotations", str(p["notes"]))
        src = fixture(
            box + "BT /F1 15 Tf 3 Tr 70 60 Td (hidden) Tj ET",
            extra="/Annots [6 0 R]",
            objects=["<< /Type /Annot /Subtype /Link /Rect [20 30 60 50] /Border [0 0 0] >>"],
        )
        self.assertEqual(page(src)["counts"], dict(path=1))

    def test_not_permitted_and_bad_request(self):
        src = fixture(title)
        writer = pypdf.PdfWriter(clone_from=io.BytesIO(base64.b64decode(src["bytes"])))
        writer.encrypt("", "owner")
        buf = io.BytesIO()
        writer.write(buf)
        with self.assertRaisesRegex(ValueError, "unencrypted"):
            page(dict(bytes=base64.b64encode(buf.getvalue()).decode()))
        for opts in [
            dict(pages=[]),
            dict(pages=[True]),
            dict(pages=[1, 1]),
            dict(pages=[2]),
            dict(mode="all"),
            dict(trim="yes"),
            dict(joinText=1),
            dict(transparent=2),
            dict(dpi=601),
            dict(dpi=150.5),
            dict(thumbnail=3000),
            dict(crop=dict(x=0, y=0, w=1, h=0.1), trim=True),
            dict(crop=dict(x=0.2, y=0, w=1, h=0.1)),
            dict(crop=dict(x=0, y=0, w=1, h=0.005)),
            dict(crop=dict(x=0, y=0.5, w=1, h=float("nan"))),
        ]:
            with self.subTest(options=opts), self.assertRaises(ValueError):
                page(src, **opts)
        for data in ("@@@", "AA==", "JVBERi0xLjMK"):
            with self.assertRaises(ValueError):
                page(dict(bytes=data))


if __name__ == "__main__":
    unittest.main()
