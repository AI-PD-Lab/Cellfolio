"""Cross-tool TIFF checks. Set IJ_JAR to include a real ImageJ open/save cycle."""

import base64
import os
from pathlib import Path
import sys
import subprocess
import tempfile
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from images import image_job, runtime
from image_files import decode, example, encode_imagej, encode_tiff


def fixture(sample="stack"):
    active = dict(type="rect", x=12, y=10, w=30, h=14, name="Cell", position={"z": 4})
    recipe = (
        dict(
            calibration={"pixel_height": 0.42},
            regionIndex=0,
            rois=[active, dict(type="oval", x=10, y=9, w=20, h=20, name="ROI", position={"c": 1})],
            display=dict(channels=[{}, {"max": 35000}]),
        )
        if sample == "stack"
        else {}
    )
    return image_job(dict(sources=[{"sample": sample}], recipe=recipe, export="imagej", returnPreview=False))[
        "file"
    ]["bytes"]


class TestHyperstack(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runtime()

    def test_roundtrip(self):
        for name in ("stack", "spots", "timelapse", "rgb"):
            original = example(name)
            for encoder in (encode_tiff, lambda img: encode_imagej(img, {})):
                img, _ = decode({"name": "result.tif", "bytes": encoder(original)}, [])
                np.testing.assert_array_equal(img.data, original.data)
                self.assertEqual(img.rgb, original.rgb)
                self.assertAlmostEqual(img.calibration.pixel_width, original.calibration.pixel_width)
                self.assertAlmostEqual(img.calibration.frame_interval, original.calibration.frame_interval)

    def test_gamma_and_regions(self):
        img = example("stack")
        ch = img.display.channels[0]
        ch.lut = "Fire"
        ch.gamma = 1.6
        ch.inverted = True
        ch.visible = False
        restored, _ = decode({"name": "saved.tif", "bytes": encode_imagej(img, {})}, [])
        self.assertEqual(img.display.to_dict(), restored.display.to_dict())
        result = image_job(dict(sources=[{"name": "data.tif", "bytes": fixture()}], returnPreview=False))
        self.assertEqual(result["regionCount"], 2)
        self.assertIsNone(result["region"])
        self.assertEqual(result["regions"][1]["position"]["c"], 1)

    def test_description_safety(self):
        img = example("spots")
        img.calibration.unit = "mm\nimages=4"
        with self.assertRaisesRegex(ValueError, "simple unit"):
            encode_imagej(img, {})

    @unittest.skipUnless(os.environ.get("IJ_JAR"), "Set IJ_JAR for roundtrip via Fiji")
    def test_fiji(self):
        with tempfile.TemporaryDirectory() as td:
            a, b, c = (Path(td) / p for p in ("stack.tif", "result.tif", "time.tif"))
            a.write_bytes(base64.b64decode(fixture()))
            c.write_bytes(base64.b64decode(fixture("timelapse")))
            original = example("stack")
            subprocess.run(
                [
                    "java",
                    "-Djava.awt.headless=true",
                    "-cp",
                    os.environ["IJ_JAR"],
                    str(Path(__file__).with_name("FijiImageCheck.java")),
                    str(a),
                    str(b),
                    str(c),
                    str(original.data[0, 6, 1, 47, 23]),
                ],
                check=True,
                timeout=35,
            )
            im, _ = decode(dict(name="back.tif", bytes=base64.b64encode(b.read_bytes()).decode()), [])
            np.testing.assert_array_equal(im.data, original.data)
            self.assertEqual(im.display.channels[1].lut, "Magenta")
            self.assertEqual(im.display.channels[1].max, 35000)
            self.assertEqual(im.display.channels[1].name, "Edge")
            self.assertEqual(im.calibration.unit, "µm")
            self.assertAlmostEqual(im.calibration.pixel_height, 0.42, places=6)
            self.assertEqual(im._cf_regions[0]["name"], "Cell")


if __name__ == "__main__":
    unittest.main()
