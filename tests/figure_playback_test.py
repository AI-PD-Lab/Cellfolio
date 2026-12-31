"""Verify durations, colors, alpha and limits on actual compressed files."""

import base64
import io
from pathlib import Path
import sys
import unittest

from PIL import Image, ImageSequence

sys.path.insert(0, str(Path(__file__).absolute().parents[1] / "science"))
from figure_playback import encode, ticks


def frame(color, fmt="PNG", size=(94, 52)):
    buf = io.BytesIO()
    Image.new("RGBA", size, color).save(buf, format=fmt)
    return base64.b64encode(buf.getvalue()).decode("ascii")


class FigurePlaybackTests(unittest.TestCase):
    def setUp(self):
        self.spec = dict(
            format="apng",
            width=94,
            height=52,
            frames=[frame(c) for c in ("#a01e3c", "#3188df", "#552256")],
            ms=[1215, 130, 1755],
        )

    def test_exact_timing_and_loop(self):
        for kind, name in [("gif", "GIF"), ("webp", "WEBP"), ("apng", "PNG")]:
            for loop in [False, True]:
                data = encode({**self.spec, "format": kind, "repeat": loop})
                self.assertEqual(data["durationMs"], 3100)
                self.assertEqual(data["frames"], 3)
                with Image.open(io.BytesIO(base64.b64decode(data["file"]["bytes"]))) as output:
                    self.assertEqual(output.format, name)
                    self.assertEqual(output.info.get("loop"), 0 if loop else (None if kind == "gif" else 1))
                    durations = []
                    colors = []
                    for f in ImageSequence.Iterator(output):
                        f.load()
                        durations.append(f.info["duration"])
                        colors.append(f.convert("RGBA").getpixel((17, 21)))
                    self.assertEqual(colors, [(160, 30, 60, 255), (49, 136, 223, 255), (85, 34, 86, 255)])
                    self.assertEqual(durations, ticks(self.spec["ms"]) if kind == "gif" else self.spec["ms"])
                    self.assertEqual(sum(durations), 3100)
        self.assertLessEqual(abs(sum(ticks([33] * 100)) - 3300), 5)

    def test_transparency_and_opaque_gif(self):
        for kind in ["gif", "webp", "apng"]:
            data = encode(
                {**self.spec, "format": kind, "frames": [frame("red"), frame((0, 0, 0, 0)), frame("blue")]}
            )
            with Image.open(io.BytesIO(base64.b64decode(data["file"]["bytes"]))) as movie:
                movie.seek(1)
                pixel = movie.convert("RGBA").getpixel((8, 13))
                if kind == "gif":
                    self.assertEqual(pixel, (255, 255, 255, 255))
                else:
                    self.assertEqual(pixel[3], 0)

    def test_reject_invalid_or_oversized_input(self):
        frames = self.spec["frames"]
        for change in [
            {"ms": [1]},
            {"ms": [0, 0, 0]},
            {"ms": [500, 200, 90000]},
            {"format": "png"},
            {"format": {}},
            {"height": 23},
            {"repeat": "yes"},
            {"width": 8000},
            {"frames": ["bad"] * 3},
            {"frames": [frame("red", "BMP")] * 3},
            {"frames": [frame("red")] * 3},
            {"frames": frames * 101, "ms": [111] * 303},
            {"source": "not a file"},
            {"width": 2400, "height": 1200, "frames": frames * 12, "ms": [500] * 36},
        ]:
            with self.subTest(setting=str(change)[:24]):
                with self.assertRaises(ValueError):
                    encode({**self.spec, **change})


if __name__ == "__main__":
    unittest.main()
