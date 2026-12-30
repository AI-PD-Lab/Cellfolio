"""Color profile round trips, gamut estimates, ink coverage and output files."""

import unittest
import io
import base64
from pathlib import Path
import sys
import re
from zipfile import ZipFile
from PIL import Image, ImageCms as cms
import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent / "science"))
import print_proof as P


def code(b):
    return base64.b64encode(b).decode()


def bytes_of(result):
    return base64.b64decode(result["file"]["bytes"])


profiles = P.profiles()
generic = next((v["key"] for v in profiles["profiles"] if v["space"] == "CMYK"), None)
cmyk = unittest.skipUnless(generic, "Install a supported CMYK profile or use a Mac")


class PrintProof(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        f = io.BytesIO()
        data = Image.new("RGB", (120, 80), "white")
        data.paste((0, 0, 0), (0, 0, 20, 80))
        data.paste((255, 0, 0), (20, 0, 40, 80))
        data.paste((0, 255, 0), (40, 0, 60, 80))
        data.paste((0, 0, 255), (60, 0, 80, 80))
        data.paste((127, 127, 127), (80, 0, 100, 80))
        data.save(f, format="PNG")
        cls.original = np.array(data)
        cls.job = {
            "image": code(f.getvalue()),
            "widthMM": 10.16,
            "credits": "Author © & credits <Notes>",
            "profile": "srgb",
        }

    def test_icc_input(self):
        raw = P.get_target("srgb")[2]
        user = {"bytes": code(raw)}
        info = P.run({"mode": "inspect", "profile": user})["profile"]
        self.assertEqual(info["space"], "RGB")
        self.assertEqual(info["key"], "custom")
        self.assertIn("proof", profiles["views"])
        cases = [raw[:127], b"bad", bytes(len(raw)), raw[:124] + b"0" * 20 + raw[144:]]
        for x in cases:
            with self.assertRaises(ValueError):
                P.run({"profile": {"bytes": code(x)}, "mode": "inspect"})
        for value in (
            "/tmp/file.icc",
            "../../foo",
            {},
            None,
            {"path": "file.icc"},
            {"bytes": code(raw), "path": "file.icc"},
        ):
            with self.assertRaises(ValueError):
                P.run({"profile": value, "mode": "inspect"})

    def test_settings(self):
        for opt in [
            {"intent": "custom"},
            {"compensate": 3},
            {"view": "cyan"},
            {"inkLimit": 0},
            {"format": "plates", "mode": "export"},
            {"image": "abc"},
            {"widthMM": -1},
            {"output": "file"},
        ]:
            with self.assertRaises(ValueError):
                P.run({**self.job, **opt})
        f = io.BytesIO()
        Image.new("RGBA", (1, 1), (255, 0, 0, 0)).save(f, format="PNG")
        self.assertEqual(P.bitmap(code(f.getvalue())).getpixel((0, 0)), (255, 255, 255))

    def test_srgb(self):
        for intent in P.INTENTS:
            proof = P.run({**self.job, "intent": intent})
            self.assertEqual(proof["dpi"], 300)
            self.assertEqual(proof["compensate"], intent != "absolute")
            view = Image.open(io.BytesIO(base64.b64decode(proof["preview"].split(",")[1])))
            np.testing.assert_allclose(np.asarray(view), self.original, atol=2)
        for fmt in ("tiff", "jpeg"):
            out = P.run({**self.job, "mode": "export", "format": fmt})
            im = Image.open(io.BytesIO(bytes_of(out)))
            self.assertEqual(im.size, (120, 80))
            self.assertEqual(im.mode, "RGB")
            self.assertGreater(len(im.info["icc_profile"]), 132)
            meta = im.info.get("xmp") or im.tag_v2[700]
            self.assertIn("© &amp; credits &lt;Notes&gt;", meta.decode())
            self.assertAlmostEqual(im.info["dpi"][0], 300)
            if fmt == "tiff":
                np.testing.assert_array_equal(np.array(im), self.original)

    @cmyk
    def test_ink_and_plates(self):
        job = {**self.job, "profile": generic, "mode": "export", "inkLimit": 200}
        r = P.run(job)
        im = Image.open(io.BytesIO(bytes_of(r)))
        self.assertEqual(im.mode, "CMYK")
        self.assertEqual(im.info["icc_profile"], P.get_target(generic)[2])
        pixels = np.array(im)
        totals = pixels.sum(axis=2) / 2.55
        self.assertAlmostEqual(r["ink"]["peak"], round(float(totals.max()), 2))
        self.assertEqual(r["ink"]["over"], int(np.count_nonzero(totals > 200.00001)))
        self.assertLess(float(totals[:, 100:].mean()), float(totals[:, :20].mean()))
        with ZipFile(io.BytesIO(bytes_of(P.run({**job, "format": "plates"})))) as z:
            self.assertEqual(z.read("credits.txt").decode(), job["credits"])
            for i, k in enumerate(P.PLATES):
                arr = np.array(Image.open(io.BytesIO(z.read(str(i + 1) + "-" + k + ".tif"))))
                np.testing.assert_array_equal(arr, 255 - pixels[:, :, i])

    @cmyk
    def test_gamut_and_alarms(self):
        job = {**self.job, "profile": {"bytes": code(P.get_target(generic)[2])}, "inkLimit": 200}
        for v in P.PREVIEWS:
            out = P.run({**job, "view": v})
            im = Image.open(io.BytesIO(base64.b64decode(out["preview"].split(",")[1])))
            self.assertEqual(im.mode, "RGB")
            x = np.array(im)
            if v == "gamut":
                flagged = np.all(x == [245, 30, 123], axis=-1)
                self.assertEqual(int(flagged.sum()), out["gamut"]["pixels"])
                self.assertTrue(0 < out["gamut"]["percent"] < 100)
                self.assertFalse(flagged[0, 90])
            if v in ("ink", "overInk"):
                self.assertEqual(int(np.all(x == [211, 40, 77], axis=-1).sum()), out["ink"]["over"])
            if v in P.PLATES:
                np.testing.assert_array_equal(x[:, :, 0], x[:, :, 1])

    def test_pdf(self):
        for key in ["srgb"] + ([generic] if generic else []):
            result = P.run({**self.job, "profile": key, "format": "pdf", "mode": "export"})
            doc = bytes_of(result)
            self.assertTrue(doc.startswith(b"%PDF-1.6"))
            self.assertIn(b"/ColorSpace [/ICCBased 6 0 R]", doc)
            self.assertIn(b"/N 4" if key == generic else b"/N 3", doc)
            self.assertIn(b"Author", doc)
            offset = int(doc.split(b"startxref\n")[-1].splitlines()[0])
            self.assertEqual(doc[offset : offset + 4], b"xref")
            for i, line in enumerate(doc[offset:].splitlines()[3:10], 1):
                obj = int(line.split()[0])
                self.assertTrue(doc[obj:].startswith(f"{i} 0 obj".encode()))
            self.assertIn(b"28.80000000 19.20000000", doc)


if __name__ == "__main__":
    unittest.main()
