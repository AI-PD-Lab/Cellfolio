"""ImageJ exchange parity, including a real decoder check when IJ_JAR is set."""

import base64
import os
import io
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from regions import import_regions
from images import image_job, runtime

items = [
    dict(
        type="rect",
        x=12,
        y=9,
        w=40,
        h=15,
        name="First rectangle",
        position={"z": 4, "c": 1, "t": 0},
        group=3,
        color="#e62152",
    ),
    dict(type="oval", x=10.5, y=11.25, w=20.25, h=14.75, name="Oval μm", axes=""),
    dict(
        type="line",
        x1=40.5,
        y1=11.25,
        x2=20.5,
        y2=80.5,
        width=2.5,
        name="Distance",
        axes="z",
        position={"z": 5},
    ),
    dict(type="point", points=[[7, 6], [9, 9], [100, 69]], name="Point labels"),
    dict(type="polygon", points=[[1.5, 2.25], [9, 9], [5, 18], [1, 11]], name="Polygon"),
    dict(type="polyline", points=[[5, 6], [9, 10], [100, 59]], name="Segmented"),
    dict(type="mask", x=4, y=12, w=6, h=3, rle=[0, 3, 2, 2, 1, 1, 2, 4, 3], name="Hole and island"),
]

shape = dict(x=400, y=300, c=2, z=9, t=1)


def encode(regions=items, kind="rois", **options):
    r = image_job(
        dict(
            sources=[{"sample": "stack"}],
            recipe=dict(steps=[], rois=regions, **options),
            export=kind,
            returnPreview=False,
        )
    )
    return base64.b64decode(r["file"]["bytes"])


def decode(raw, dims=shape):
    return import_regions(dict(bytes=base64.b64encode(raw).decode(), shape=dims))["regions"]


class Regions(unittest.TestCase):
    def assert_geometry(self, read):
        self.assertEqual(len(read), 7)
        for expected, returned in zip(items, read):
            for key, v in expected.items():
                if key != "color":
                    self.assertEqual(returned[key], v, key)
        self.assertEqual(sum(read[-1]["rle"][1::2]), 10)

    def test_roundtrip(self):
        regions = decode(encode())
        self.assert_geometry(regions)
        self.assertEqual(regions[0]["color"], "#e62152")
        self.assert_geometry(decode(encode(regions)))
        single = decode(encode(kind="roi", regionIndex=6))
        self.assertEqual(single[0]["rle"], items[-1]["rle"])
        js = json.loads(encode(kind="regions"))
        self.assertEqual(js["regions"][-1]["rle"], items[-1]["rle"])
        self.assert_geometry(decode(encode(js["regions"])))

    def test_legacy_and_wildcards(self):
        raw = bytearray(encode(regions=[], kind="roi", roi=dict(type="rect", x=2, y=3, w=8, h=8)))
        self.assertEqual(decode(raw)[0]["axes"], "")
        struct.pack_into(">I", raw, 56, 8)
        self.assertEqual(decode(raw)[0]["position"], dict(c=1, z=3, t=0))
        struct.pack_into(">I", raw, 56, 19)
        with self.assertRaisesRegex(ValueError, "outside"):
            decode(raw)

    def test_invalid_archive_limits(self):
        for raw in [b"PK\x03\x04", b"Iout", b"macro", b"Iout" + b"\xff" * 65]:
            with self.assertRaises(ValueError):
                decode(raw)
        with io.BytesIO() as data:
            with zipfile.ZipFile(data, "w", compression=zipfile.ZIP_DEFLATED) as f:
                f.writestr("a.roi", b"\0" * 4_100_000)
            with self.assertRaisesRegex(ValueError, "4 MB"):
                decode(data.getvalue())
        with self.assertRaisesRegex(ValueError, "mask|Mask"):
            encode(regions=[{**items[-1], "rle": [0, 999999999]}])
        with self.assertRaisesRegex(ValueError, "width|position|region|height|X"):
            decode(encode(), dict(x=25, y=25))
        with self.assertRaisesRegex(ValueError, "color"):
            encode(regions=[{**items[-1], "color": '"><script>'}])
        raw = bytearray(encode(kind="roi", regionIndex=6))
        struct.pack_into(">f", raw, 68, 1e15)
        with self.assertRaisesRegex(ValueError, "outside"):
            decode(raw)

    def test_composite_measurement(self):
        selected = decode(encode())[-1]
        r = image_job(
            {
                "sources": [{"sample": "stack"}],
                "recipe": {
                    "steps": [
                        {
                            "op": "analyze.measure",
                            "roi": selected,
                            "calibration": {"pixel_width": 1, "pixel_height": 1, "unit": "px"},
                        }
                    ]
                },
            }
        )
        table = r["tables"][0]
        self.assertEqual(table["rows"][0][table["headers"].index("Area")], 10)
        self.assertEqual(r["region"]["rle"], selected["rle"])

    @unittest.skipUnless(
        os.environ.get("IJ_JAR"), "Set IJ_JAR to an installed ij-1.x.jar for Fiji integration tests."
    )
    def test_real_imagej(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "first.zip"
            copy = Path(temp) / "second.zip"
            path.write_bytes(encode())
            subprocess.run(
                [
                    "java",
                    "-Djava.awt.headless=true",
                    "-Dij.dir=" + str(Path(os.environ["IJ_JAR"]).parent.parent),
                    "-cp",
                    os.environ["IJ_JAR"],
                    str(Path(__file__).with_name("FijiRoiCheck.java")),
                    str(path),
                    str(copy),
                ],
                check=True,
                timeout=30,
            )
            result = decode(copy.read_bytes())
            self.assert_geometry(result[:-1])
            self.assertEqual(result[-1]["name"], "ImageJ composite")
            self.assertEqual(sum(result[-1]["rle"][1::2]), 12 * 12 - 6 * 6 + 3 * 2)


if __name__ == "__main__":
    unittest.main()
