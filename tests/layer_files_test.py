"""PSD and OpenRaster interoperability and integrity of the source plane."""

from pathlib import Path
import sys, io, unittest, base64
from zipfile import ZipFile, ZIP_STORED
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from photo_test import solid, adjust, pixels, runtime, job, image_job
from layer_files import Part, composite, read, write, TYPES, exchange, encode, MODES, PSD_EXTRA
from psd_tools import PSDImage
from psd_tools.constants import BlendMode


def source(data):
    return {"name": "stack." + data["ext"], "bytes": data["bytes"]}


def uploaded(data):
    return "a.png", base64.b64encode(encode(data)).decode()


class LayerExchange(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runtime()

    def parts(self):
        return [
            Part(Image.new("RGBA", (17, 15), (120, 45, 230, 200)), "test α beta"),
            Part(
                Image.new("RGBA", (6, 7), (237, 6, 6, 255)),
                "two",
                2,
                3,
                0.72,
                "multiply",
                True,
                Image.new("L", (6, 7), 170),
            ),
            Part(Image.new("RGBA", (3, 4), (24, 48, 100, 255)), "hidden", 1, 1, 1, "normal", False),
        ]

    def test_roundtrip(self):
        for fmt in TYPES:
            with self.subTest(fmt=fmt):
                parts = self.parts()
                im = composite((17, 15), parts)
                data = write(fmt, im, parts, [])
                raw = base64.b64decode(data["bytes"])
                preview, values = read(raw, fmt, [])
                self.assertEqual(len(values), 3)
                for a, b in zip(parts, values):
                    self.assertEqual(
                        (a.name, a.x, a.y, a.blend, a.visible), (b.name, b.x, b.y, b.blend, b.visible)
                    )
                    self.assertAlmostEqual(a.opacity, b.opacity, delta=0.002)
                    np.testing.assert_array_equal(a.pixels(), b.pixels())
                np.testing.assert_allclose(np.asarray(im, dtype="f"), np.asarray(preview), atol=2)
                if fmt == "ora":
                    with ZipFile(io.BytesIO(raw)) as z:
                        self.assertEqual(z.infolist()[0].filename, "mimetype")
                        self.assertEqual(z.infolist()[0].compress_type, ZIP_STORED)
                        self.assertIsNone(z.testzip())
                        np.testing.assert_array_equal(im, Image.open(io.BytesIO(z.read("mergedimage.png"))))
                        self.assertIn(b"svg:multiply", z.read("stack.xml"))
                else:
                    # Independent decoder for the PSD dimensions and channel layout.
                    with Image.open(io.BytesIO(raw)) as p:
                        self.assertEqual(p.format, "PSD")
                        self.assertEqual(p.size, (17, 15))
                        self.assertEqual(p.getpixel((4, 4))[3], im.getpixel((4, 4))[3])
                    self.assertEqual(values[1].mask.getextrema(), (170, 170))
                    self.assertEqual(values[1].image.getchannel("A").getextrema(), (255, 255))
                self.assertEqual(data["type"], TYPES[fmt])
                body = {"file": source(data)}
                detail = exchange(body)
                self.assertEqual(detail["recipe"]["layers"][1]["part"], 1)
                self.assertNotIn("bytes", detail["layers"][0])
                replay = image_job(
                    dict(sources=[source(data)], recipe=detail["recipe"], export="png", probe=[[3, 4]])
                )
                self.assertEqual(replay["displayLayers"], 3)
                np.testing.assert_allclose(np.asarray(im, dtype="f"), pixels(replay), atol=2)
                other = image_job(dict(sources=[{**source(data), "part": 1}], recipe={}, export="png"))
                self.assertEqual(other["images"][0]["shape"]["x"], 6)
                np.testing.assert_array_equal(pixels(other), parts[1].pixels())

    def test_mask_and_isolation(self):
        base = job([])
        for fmt in TYPES:
            top = solid(
                "#93DA79", opacity=0.8, mask=dict(kind="ellipse", aspect=48, angle=19, span=95), name="Ribosome"
            )
            result = job([top, dict(top, visible=False, name="omitted")], export=fmt)
            self.assertEqual(base["pixels"], result["pixels"])
            data = source(result["file"])
            info = exchange({"file": data})
            self.assertEqual(len(info["layers"]), 2)
            self.assertEqual(info["layers"][1]["hasMask"], fmt == "psd")
            comp = image_job(dict(sources=[data], recipe=info["recipe"], probe=[[5, 6]]))
            np.testing.assert_allclose(pixels(comp).astype(float), pixels(result), atol=1)
            info["recipe"]["layers"][1]["usePartMask"] = False
            trial = image_job(dict(sources=[data], recipe=info["recipe"], probe=[[5, 6]]))
            self.assertEqual(trial["pixels"], comp["pixels"])
            self.assertEqual(trial["preview"] != comp["preview"], fmt == "psd")
            self.assertEqual(len(result["exportLayers"]), 2)

    def test_retouching_and_erasure(self):
        drawing = dict(kind="paint", strokes=[dict(points=[[15, 35], [114, 56]], radius=8, flow=0.6)])
        for fmt in TYPES:
            result = job(
                [drawing, adjust("light", contrast=14), dict(kind="opacity", mask=dict(kind="ellipse"))],
                export=fmt,
            )
            data = source(result["file"])
            info = exchange({"file": data})
            self.assertEqual(len(info["layers"]), 4)
            self.assertFalse(info["layers"][0]["visible"])
            self.assertTrue(info["layers"][-1]["visible"])
            self.assertTrue(any("hidden layers" in n for n in result["notes"]))
            replay = image_job(dict(sources=[data], recipe=info["recipe"]))
            a, b = pixels(replay), pixels(result)
            np.testing.assert_allclose(a[..., 3], b[..., 3], atol=1)
            np.testing.assert_allclose(a[..., :3][b[..., 3] > 0], b[..., :3][b[..., 3] > 0], atol=2)
        r = job([solid("#456789", behind=True)], export="psd")
        self.assertEqual(r["exportLayers"][0]["name"], "Fill")

    def test_blending(self):
        for fmt in TYPES:
            modes = sorted(set(MODES) | (PSD_EXTRA if fmt == "psd" else set()))
            parts = [
                Part(Image.new("RGBA", (17, 15), (128, 45, 210, 190)), blend, 0, 0, 1, blend) for blend in modes
            ]
            merged = composite((17, 15), parts)
            data = write(fmt, merged, parts, [])
            _, values = read(base64.b64decode(data["bytes"]), fmt, [])
            self.assertEqual([x.blend for x in values], modes)

    def test_external_psd(self):
        doc = PSDImage.new("RGBA", (73, 41))
        grp = doc.create_group(name="Set")
        layer = grp.create_pixel_layer(
            Image.new("RGBA", (10, 20), (200, 34, 41, 134)), left=-2, top=3, name="One"
        )
        layer.create_mask(Image.new("L", (10, 20), 30), left=-2, top=3).disabled = True
        layer.blend_mode = BlendMode.SCREEN
        f = io.BytesIO()
        doc.low_level.write(f)
        notes = []
        _, parts = read(f.getvalue(), "psd", notes)
        self.assertIn("Set / One", parts[0].name)
        self.assertEqual(parts[0].x, -2)
        self.assertFalse(parts[0].use_mask)
        self.assertTrue(any("group" in n for n in notes))

    def test_openraster_groups(self):
        def data(xml):
            f = io.BytesIO()
            with ZipFile(f, "w") as z:
                z.writestr("mimetype", "image/openraster")
                z.writestr("stack.xml", xml)
                z.writestr("data/A.png", encode(self.parts()[1].image))
                z.writestr("data/B.png", encode(self.parts()[0].image))
            return f.getvalue()

        root = '<image w="30" h="20"><stack><stack name="Group" opacity="0.5"><layer name="A" x="3" y="2" src="data/A.png"/></stack><layer name="B" src="data/B.png"/></stack></image>'
        merged, parts = read(data(root), "ora", [])
        self.assertEqual([p.name for p in parts], ["B", "Group / A"])
        self.assertEqual(parts[-1].opacity, 0.5)
        self.assertGreater(merged.getpixel((4, 3))[0], 125)
        for xml in [
            root.replace('w="30"', 'w="9999999"'),
            root.replace("data/A.png", "../A.png"),
            "<!DOCTYPE image>" + root,
            root.replace('opacity="0.5"', 'opacity="nan"'),
        ]:
            with self.assertRaises(ValueError):
                read(data(xml), "ora", [])

    def test_figure_files(self):
        parts = self.parts()
        for fmt in TYPES:
            rows = [dict(**p.info(), bytes=uploaded(p.pixels())[1]) for p in parts]
            result = exchange(dict(format=fmt, merged=uploaded(composite((17, 15), parts))[1], layers=rows))
            detail = exchange(dict(file=source(result["file"]), pixels=True))
            self.assertEqual(detail["layers"][2]["width"], 3)
            self.assertTrue(detail["layers"][1]["bytes"].startswith("iVBOR"))
            with self.assertRaises(ValueError):
                image_job(dict(sources=[{**source(result["file"]), "part": 600}], recipe={}))


if __name__ == "__main__":
    unittest.main()
