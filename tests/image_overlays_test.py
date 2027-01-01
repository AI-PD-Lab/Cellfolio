"""Image annotation geometry, editable positions and pixel independence."""

from pathlib import Path
import sys
import io
import base64
import unittest
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import runtime, lab, image_job, tiff

runtime()
from image_examples import example


def mark(kind, **params):
    return dict(op="overlay.annotate", params=dict(kind=kind, **params))


def edit(action, indices="", **params):
    return dict(op="overlay.edit", params=dict(action=action, indices=indices, **params))


def bitmap(out):
    return np.asarray(Image.open(io.BytesIO(base64.b64decode(out["preview"].split(",")[1]))).convert("RGB"))


class Drawings(unittest.TestCase):
    def setUp(self):
        self.box = mark(
            "Rectangle", x=18, y=20, w=62, h=28, fill="#20C0F0", stroke_width=0, fill_opacity=100, label="Area"
        )
        self.oval = mark("Ellipse", x=110, y=110, w=65, h=32, color="#a0bd01", label="Focus")
        self.caption = mark("Text", x=95, y=70, text="Area α 1", font_size=14, bold=True, background=True)
        self.source = [tiff(np.zeros((166, 186), np.uint8))]

    def run_steps(self, *steps, **opts):
        return lab(*steps, src=self.source, includeOverlays=True, **opts)

    def test_examples_are_replayable(self):
        for name in ("overlay.edit", "overlay.annotate"):
            item = example({"id": name})
            left = image_job({**item, "includeOverlays": True})
            right = image_job({**item, "includeOverlays": True})
            self.assertEqual(left["overlayItems"], right["overlayItems"])
            self.assertEqual(left["preview"], right["preview"])
            self.assertEqual(left["images"][0]["overlays"], 1 if name == "overlay.annotate" else 2)

    def test_overlay_visibility_affects_rendering_only(self):
        a = self.run_steps(self.box, probe=[[50, 30]])
        b = self.run_steps(self.box, edit("Hide", "last"), probe=[[50, 30]])
        c = self.run_steps(self.box, edit("Hide"), edit("Show"))
        d = self.run_steps(self.box, settings={"overlays": False})
        raw = self.run_steps()
        self.assertSequenceEqual(a["pixels"][0], [50, 30, 0])
        self.assertEqual(a["pixels"], b["pixels"])
        self.assertEqual(a["histogram"], raw["histogram"])
        self.assertEqual(bitmap(a)[30, 50].tolist(), [32, 192, 240])
        self.assertTrue(b["overlayItems"][0]["hidden"])
        self.assertEqual(a["preview"], c["preview"])
        self.assertEqual(raw["preview"], d["preview"])
        self.assertEqual(b["preview"], raw["preview"])
        re = self.run_steps(self.box, edit("Fill", "1", fill="#ff2211", fill_opacity=50))
        self.assertEqual(bitmap(re)[30, 50].tolist(), [128, 17, 9])

    def test_outline_keeps_selection_and_width_separate_from_measurement(self):
        line = dict(type="line", x1=40, y1=25, x2=90, y2=25, width=4, name="Profile")
        a = self.run_steps(
            dict(mark("Selection", stroke_width=3), roi=line), edit("Line width", "1", stroke_width=8)
        )
        self.assertEqual(a["region"]["width"], 4)
        self.assertEqual(a["overlayItems"][0]["width"], 4)
        self.assertEqual(a["overlayItems"][0]["stroke_width"], 8)
        out = self.run_steps(self.box, self.caption, self.oval, edit("Hide", "1"), "overlay.measure")
        table = out["tables"][0]
        self.assertEqual(len(table["rows"]), 2)
        self.assertEqual(table["rows"][0][table["headers"].index("Area")], 62 * 28)

    def test_snapshot_rename_duplicate_update_reorder_and_selection(self):
        new = dict(type="oval", x=7, y=10, w=30, h=26)
        a = self.run_steps(
            self.caption,
            self.oval,
            edit("Duplicate", "2"),
            edit("Move", "3", dx=-49, dy=-30),
            edit("Send to back", "3"),
            edit("Bring to front", "1"),
            edit("Rename", "2-3", label="Arc"),
            dict(edit("Update", "2"), roi=new),
            edit("Select", "2"),
        )
        r = a["overlayItems"]
        self.assertEqual([o.get("name") for o in r], [None, "Arc 1", "Arc 2"])
        self.assertEqual(r[1]["bounds"], [7, 10, 30, 26])
        self.assertEqual(r[2]["bounds"], [61, 80, 65, 32])
        self.assertEqual(a["region"]["name"], "Arc 1")
        self.assertEqual(r[1]["color"], "#a0bd01")
        result = self.run_steps(self.box, self.oval, edit("Remove", "1"), edit("Rotate", "1", angle=90))
        self.assertEqual(result["overlayItems"][0]["bounds"], [126.5, 93.5, 32, 65])

    def test_text_pivots_and_contours(self):
        a = self.run_steps(self.caption, self.oval, edit("Show labels", "2", place="Center", background=True))
        b = self.run_steps(
            self.caption,
            edit("Format text", "1", align="Center", angle=90),
            edit("Change text", "last", text="Label α 1"),
        )
        self.assertNotEqual(a["preview"], b["preview"])
        self.assertEqual(a["overlayItems"][1]["labels"]["place"], "Center")
        x, y, w, h = b["overlayItems"][0]["bounds"]
        self.assertLess(w, h)
        self.assertAlmostEqual(y + h / 2, 70, delta=4)
        p = mark("Path", points="[[[12,20],[32,20]],[[28,50],[55,52]]]")
        out = self.run_steps(
            p, edit("Scale", "1", sx=2, sy=0.5, pivot="Image origin"), edit("Move", "1", dx=8, dy=2)
        )
        self.assertEqual(out["overlayItems"][0]["strokes"], [[[32, 12], [72, 12]], [[64, 27], [118, 28]]])
        self.assertGreater(bitmap(out)[12, 50, 0], 150)
        trace = self.run_steps(mark("Path"), edit("Select", "1"))
        self.assertEqual(trace["region"]["type"], "polyline")

    def test_pinning_all_axes_composite_and_activation(self):
        stack = np.zeros((3, 2, 2, 122, 160), np.uint16)
        stack[1, 1, 1] = 332
        self.source = [tiff(stack, "TZCYX")]
        pin = edit("Set position", "1", t=2, z=2, c=2)

        def plane(t, z, c, mode="single"):
            return dict(settings=dict(position=dict(t=t, z=z, c=c), display=dict(mode=mode)))

        wrong = self.run_steps(self.box, pin, **plane(1, 1, 0))
        right = self.run_steps(self.box, pin, **plane(1, 1, 1))
        self.assertFalse(wrong["overlayItems"][0]["onPlane"])
        self.assertTrue(right["overlayItems"][0]["onPlane"])
        self.assertNotEqual(bitmap(wrong)[36, 50].tolist(), [32, 192, 240])
        self.assertEqual(bitmap(right)[36, 50].tolist(), [32, 192, 240])
        multi = self.run_steps(self.box, pin, **plane(1, 1, 0, "composite"))
        self.assertTrue(multi["overlayItems"][0]["onPlane"])
        select = self.run_steps(self.box, pin, edit("Select", "1"))
        state = select["images"][0]["display"]
        self.assertEqual([state[k] for k in "czt"], [1, 1, 1])
        self.assertEqual(select["overlayItems"][0]["position"], dict(c=1, z=1, t=1))
        clear = self.run_steps(self.box, pin, edit("Set position", "1"))
        self.assertTrue(clear["overlayItems"][0]["onPlane"])
        self.assertEqual(clear["overlayItems"][0]["position"], {})

    def test_reject_ambiguous_or_excessive_edits(self):
        for bad in [
            mark("Path", points="[[[1,1]]]"),
            mark("Path", points="[[[1,1],[190,10]]]"),
            mark("Selection"),
            mark("Text", text="x" * 513),
            mark("Rectangle", x=175, w=20),
            mark("Text", c=2),
            mark("Text", text="bad\nline"),
            edit("Select", "1-2"),
            edit("Remove"),
            edit("Update", "1"),
            edit("Move", "2", dy=70),
            edit("Rename", "1,1", label="Clip"),
            edit("Set position", "1", z=12),
            edit("Line width", "2", stroke_width=0),
            edit("Format text", "2"),
            edit("Hide", "7"),
            edit("Select", "3"),
            edit("Fill", "1", fill_opacity=0),
            edit("Show labels", "x"),
        ]:
            with self.subTest(bad=bad), self.assertRaises((ValueError, RuntimeError)):
                self.run_steps(self.box, self.oval, self.caption, bad)

    def test_burn_overlay_includes_visible_items_and_respects_hidden(self):
        raw = self.run_steps(self.box, self.caption)
        burned = self.run_steps(self.box, self.caption, "overlay.burn_in")
        self.assertEqual(burned["overlayItems"], [])
        np.testing.assert_array_equal(bitmap(raw), bitmap(burned))
        hidden = self.run_steps(self.box, self.caption, edit("Hide", "2"), "overlay.burn_in")
        np.testing.assert_array_equal(bitmap(self.run_steps(self.box)), bitmap(hidden))
