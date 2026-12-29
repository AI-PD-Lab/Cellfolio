"""Reference colors, scope and unchanged calibrated pixels for channel lookup tables."""

import base64
import io
import json
import sys
import unittest
from pathlib import Path

import numpy as np
from PIL import Image
import tifffile

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import lab, tiff, image_catalog, runtime
from display_luts import palette_job as job

PALETTE = dict(colors=["#ff0000", "#0000ff"], name="Twilight", mode="oklab")


def table(**kwargs):
    return job({"palette": {**PALETTE, **kwargs}})["table"]


class Palettes(unittest.TestCase):
    def test_interpolation(self):
        for mode, expected in [
            ("rgb", "#7f0080"),
            ("oklab", "#8c53a3"),
            ("linear", "#bb00bc"),
            ("steps", "#0000ff"),
        ]:
            result = table(mode=mode)
            self.assertEqual(len(result), 256)
            self.assertEqual(result[0], "#ff0000")
            self.assertEqual(result[128], expected)
            self.assertEqual(result[-1], "#0000ff")
        # A linear-light gray half-step is sRGB 188.
        self.assertEqual(table(mode="linear", colors=["#000000", "#ffffff"])[128], "#bcbcbc")
        self.assertEqual(table(mode="steps")[:128], ["#ff0000"] * 128)
        self.assertEqual(table(colors=["#ff0000", "#00ff00", "#0000ff"], positions=[0, 0.8, 1])[204], "#00ff00")

    def test_builtins_and_file_round_trip(self):
        catalog = image_catalog()
        self.assertEqual(set(catalog["swatches"]), set(catalog["luts"]))
        self.assertEqual(
            {name for group in catalog["lutGroups"] for name in group["luts"]}, set(catalog["luts"])
        )
        for lut in catalog["luts"]:
            response = job(dict(lut=lut))
            self.assertEqual(len(base64.b64decode(response["file"]["bytes"])), 768)
            rep = job(dict(palette={"bytes": response["file"]["bytes"]}))
            self.assertEqual(rep["table"], response["table"])
            self.assertEqual(job(dict(palette=rep["palette"]))["table"], response["table"])

    def test_actual_ramp_and_calibration(self):
        data = np.tile(np.arange(256, dtype="u2"), (12, 1))
        result = lab(
            src=[tiff(data)],
            settings=dict(display=dict(mode="single", channels=[dict(min=0, max=255, palette=PALETTE)])),
            probe=[[0, 1], [128, 2], [255, 1]],
            export="lut",
        )
        rendered = np.asarray(Image.open(io.BytesIO(base64.b64decode(result["preview"].split(",")[1]))))
        np.testing.assert_array_equal(rendered[0, 128, :3], [140, 83, 163])
        self.assertEqual(result["pixels"], [[0, 1, 0], [128, 2, 128], [255, 1, 255]])
        self.assertEqual(result["file"], job(dict(palette=PALETTE))["file"])

    def test_isolated_even_on_error(self):
        prior = tuple(runtime()[2])
        for bad in [
            dict(colors=["#000000"]),
            dict(positions=[0, 0.8]),
            dict(mode="rgb", bytes="xyz"),
            dict(mode="bad"),
            dict(colors=["#ff0000", 23]),
            dict(colors=["red", "blue"]),
            dict(name="bad\nname"),
            dict(name=None),
            dict(file="/tmp/foo.lut"),
            dict(positions=[0, 0, 1]),
        ]:
            with self.assertRaises(ValueError):
                table(**bad)
        with self.assertRaises(ValueError):
            job(dict(lut="Fire", palette=PALETTE))
        for ch in [dict(palette=PALETTE, lut="Grays"), dict(palette=PALETTE, gamma=-1)]:
            with self.assertRaises(ValueError):
                lab(settings={"display": {"channels": [ch]}})
        self.assertEqual(tuple(runtime()[2]), prior)
        with self.assertRaises(ValueError):
            lab(settings={"display": {"channels": [dict(lut="Twilight")]}})

    def test_tiff_preserves_editable_stops(self):
        prior = tuple(runtime()[2])
        custom = {
            **PALETTE,
            "name": "Grays",
            "colors": ["#001122", "#2277ff", "#aa55cc"],
            "positions": [0, 0.35, 1],
        }
        channels = [
            dict(palette=custom, gamma=1.65, inverted=True),
            dict(palette={**PALETTE, "name": "Grays"}, visible=False),
        ]
        result = lab(
            src="stack", settings=dict(display=dict(mode="composite", channels=channels)), export="imagej"
        )
        reopened = lab(src=[dict(name="palette.tif", bytes=result["file"]["bytes"])])
        self.assertEqual(result["preview"], reopened["preview"])
        for i, input in enumerate(channels):
            ch = reopened["images"][0]["display"]["channels"][i]
            self.assertEqual({k: ch[k] for k in input}, input)
        self.assertEqual(tuple(runtime()[2]), prior)

    def test_third_party_tiff_and_metadata_conflict(self):
        raw = np.random.default_rng(42).integers(0, 256, (3, 256), dtype="u1")
        for extra in [
            [],
            [["Fire", 1, False, True]],
            [["custom", 1.3, False, False, PALETTE]],
            [["test", 1, False, False, dict(name="x", bytes="no")]],
        ]:
            out = io.BytesIO()
            tifffile.imwrite(
                out,
                np.tile(np.arange(256, dtype="u1"), (8, 1)),
                imagej=True,
                metadata=dict(
                    axes="YX", mode="color", LUTs=[raw], Properties={"Cellfolio.display": json.dumps(extra)}
                ),
            )
            restored = lab(
                src=[dict(name="Custom.tif", bytes=base64.b64encode(out.getvalue()).decode())], export="lut"
            )
            self.assertEqual(base64.b64decode(restored["file"]["bytes"]), raw.tobytes())
            self.assertEqual(len(restored["images"][0]["display"]["channels"][0]["palette"]["colors"]), 256)


if __name__ == "__main__":
    unittest.main()
