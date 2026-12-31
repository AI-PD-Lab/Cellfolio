"""Round trips for timed playback, compositing and editable figures."""

import sys
import io
import base64
import csv
import zipfile
import unittest
from pathlib import Path
from PIL import Image
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from images_test import lab, tiff


def decode(v):
    return Image.open(io.BytesIO(base64.b64decode(v.split(",")[-1])))


def seq(kind, **settings):
    return lab(
        src="stack",
        export=kind,
        sequence={"axis": "z", "width": 120, "first": 0, "last": 8, "step": 2, **settings},
    )


class Sequence(unittest.TestCase):
    def test_channels(self):
        panels = {"axis": "c", "merge": True, "labels": "none", "gap": 3}
        view = lab(src="stack", export="png", settings={"presentation": panels})
        self.assertEqual(view["sequence"]["labels"], ["Core", "Edge", "Merge"])
        self.assertEqual(view["sequence"]["size"], [1206, 300])
        actual = np.asarray(decode(view["preview"]).convert("RGB"))
        a, b, merged = actual[:, :400], actual[:, 403:803], actual[:, 806:]
        self.assertFalse(np.array_equal(a, b))
        self.assertTrue(np.all(actual[:, 400:403] == 255))
        base = lab(src="stack", export="png")
        np.testing.assert_array_equal(merged, np.asarray(decode(base["preview"]).convert("RGB")))
        self.assertEqual(view["images"], base["images"])
        grid = lab(src="stack", export="sheet", sequence=panels, maxSide=500)
        self.assertLessEqual(decode(grid["preview"]).width, 501)

    def test_frames(self):
        s = seq("frames", reverse=True)
        self.assertEqual(s["sequence"]["indices"], [8, 6, 4, 2, 0])
        self.assertEqual(s["sequence"]["labels"][-2], "Z = 3 µm")
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(s["file"]["bytes"]))) as f:
            rows = list(csv.reader(io.StringIO(f.read("index.csv").decode("utf-8-sig"))))
            self.assertEqual(len(rows), 6)
            frame = Image.open(io.BytesIO(f.read(rows[1][0])))
            self.assertEqual(frame.size, (120, 90))
            self.assertNotEqual(f.read(rows[1][0]), f.read(rows[2][0]))
        playback = seq("player", reverse=True)
        np.testing.assert_array_equal(np.asarray(decode(playback["sequence"]["frames"][0])), np.asarray(frame))

    def test_animation(self):
        for kind in ("apng", "webp", "gif"):
            with self.subTest(format=kind):
                s = seq(kind, fps=10)
                im = decode(s["file"]["bytes"])
                self.assertEqual(im.n_frames, 5)
                self.assertEqual(s["sequence"]["durationMs"], 100)
                a = np.asarray(im.convert("RGB"))
                im.seek(3)
                self.assertFalse(np.array_equal(a, np.asarray(im.convert("RGB"))))

    def test_time(self):
        s = lab(
            src="timelapse", export="player", sequence={"axis": "t", "first": 2, "last": 5, "timeOrigin": -4}
        )
        self.assertEqual(s["sequence"]["labels"], ["0 s", "2 s", "4 s", "6 s"])
        self.assertEqual(len(s["sequence"]["frames"]), 4)
        self.assertEqual(s["sequence"]["values"], [0, 2, 4, 6])
        self.assertEqual(s["sequence"]["unit"], "s")
        self.assertEqual(list(decode(s["sequence"]["frames"][0]).size), s["sequence"]["size"])

    def test_playback_label_background(self):
        for bg, ink in [("#00FF80", (24, 32, 52)), ("#111111", (255, 255, 255))]:
            fields = seq("player", labels="overlay", background=bg, fontSize=14)["sequence"]
            p = decode(fields["frames"][0]).convert("RGB")
            self.assertEqual(p.getpixel((0, 0)), tuple(bytes.fromhex(bg[1:])))
            self.assertIn(ink, {color for _, color in p.crop((0, 0, 80, 20)).getcolors(1600)})
            original = decode(seq("player", labels="none")["sequence"]["frames"][0]).convert("RGB")
            self.assertEqual(p.crop((0, 24, 120, 65)).tobytes(), original.crop((0, 24, 120, 65)).tobytes())

    def test_graph_positions(self):
        depth = seq("player", reverse=True, zOrigin=-1)["sequence"]
        self.assertEqual(depth["values"], [11, 8, 5, 2, -1])
        self.assertEqual(depth["unit"], "µm")
        numbers = seq("player", units=False)["sequence"]
        self.assertEqual(numbers["values"], [1, 3, 5, 7, 9])
        self.assertEqual(numbers["unit"], "slice")
        channels = lab(src="stack", export="player", sequence={"axis": "c", "merge": True})["sequence"]
        self.assertEqual(channels["values"], [1, 2, None])
        self.assertEqual(channels["unit"], "channel")

    def test_limits(self):
        for k, v in [
            ("width", 8193),
            ("last", 50),
            ("step", 0),
            ("fontSize", -1),
            ("background", "url(...)"),
            ("loop", 1),
            ("fps", 0),
        ]:
            with self.subTest(k=k):
                with self.assertRaises(ValueError):
                    seq("player", **{k: v})
        with self.assertRaises(ValueError):
            seq("gif", first=8)
        with self.assertRaises(ValueError):
            seq("gif", first=0, last=0)


if __name__ == "__main__":
    unittest.main()
