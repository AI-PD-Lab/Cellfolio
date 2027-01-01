"""Separate vector annotations without changing the source measurements."""

from pathlib import Path
import sys
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import runtime, lab, image_job, tiff

runtime()
from image_examples import example
from image_overlays_test import mark, edit
from lumen.core.roi import rle_encode
from image_artwork import mask_data, pack


class Artwork(unittest.TestCase):
    def test_examples_replay_as_clean_backgrounds(self):
        for op in (
            "add",
            "scale_bar",
            "calibration_bar",
            "arrow",
            "text",
            "time_stamp",
            "annotate",
            "edit",
            "from_manager",
            "grid",
            "measure.mark",
            "regions.manage",
        ):
            k = "overlay." + op if "." not in op else op
            with self.subTest(operation=k):
                data = example({"id": k})
                first = image_job({**data, "includeOverlays": True})
                out = image_job({**data, "separateAnnotations": "", "includeOverlays": True})
                art = out["annotationLayers"]
                self.assertEqual(art["layers"], sum(len(o["parts"]) for o in art["items"]))
                self.assertEqual(
                    len(art["items"]),
                    len([r for r in first["overlayItems"] if r["onPlane"] and r["canSeparate"]]),
                )
                self.assertTrue(all(not r["onPlane"] for r in out["overlayItems"] if r["canSeparate"]))
                self.assertTrue(art["layers"])
                self.assertEqual(out["tables"], first["tables"])
                self.assertEqual(out["histogram"], first["histogram"])
                data["recipe"]["steps"].append(art["step"])
                self.assertEqual(image_job(data)["preview"], out["preview"])
                data["recipe"]["steps"][-1]["enabled"] = False
                self.assertEqual(image_job(data)["preview"], first["preview"])

    def test_measurement_table_is_independent_and_list_order_does_not_change_paint_order(self):
        steps = [
            mark("Rectangle", x=24, y=38, w=41, h=53, label="A", fill="#a0d4ff", fill_opacity=30),
            mark("Text", x=120, y=75, text="Caption", align="Right", angle=19, background=True, bold=True),
            mark("Line", x=67, y=76, x2=156, y2=17),
            edit("Show labels", "1"),
            "overlay.measure",
        ]
        old = lab(*steps, probe=[[50, 53]])
        a = lab(*steps, probe=[[50, 53]], separateAnnotations="3,1", includeOverlays=True)
        self.assertEqual(a["tables"], old["tables"])
        self.assertEqual(a["pixels"], old["pixels"])
        art = a["annotationLayers"]
        self.assertEqual(art["step"]["params"], dict(action="Hide", indices="1,3"))
        self.assertEqual([x["number"] for x in art["items"]], [1, 3])
        self.assertEqual([x["hidden"] for x in a["overlayItems"]], [True, False, True])
        self.assertAlmostEqual(art["items"][0]["parts"][0]["alpha"], 0.3, delta=0.003)
        self.assertEqual(art["items"][1]["parts"][0]["d"], "M67 76L156 17")
        caption = lab(*steps, separateAnnotations="2")["annotationLayers"]["items"][0]["parts"]
        self.assertEqual([v["kind"] for v in caption], ["path", "text"])
        self.assertEqual((caption[1]["bold"], caption[1]["align"], caption[1]["rotate"]), (True, "end", -19))
        self.assertEqual(pack([1, 2, 4, 5, 6, 9]), "1-2,4-6,9")

    def test_visibility_uses_current_plane_and_hidden_items(self):
        src = [tiff(np.ones((3, 80, 100), np.uint8), "ZYX")]
        args = [mark("Rectangle", x=10, y=20, w=18, h=10, z=z) for z in (0, 1, 2, 3)] + [edit("Hide", "1")]
        opts = dict(src=src, settings={"position": {"z": 1}}, includeOverlays=True)
        a = lab(*args, separateAnnotations="", **opts)
        art = a["annotationLayers"]
        self.assertEqual(art["pinned"], dict(c=0, z=1, t=0))
        self.assertEqual(art["step"]["params"]["indices"], "3")
        self.assertEqual([r["hidden"] for r in a["overlayItems"]], [True, False, True, False])
        for bad in ["1", "2", "4", "last", "10", "1,1", "3,2-5"]:
            with self.assertRaises((ValueError, RuntimeError)):
                lab(*args, separateAnnotations=bad, **opts)

    def test_single_pixels_holes_and_diagonal_contacts(self):
        for i in range(1, 512):
            mat = np.array([(i >> j) & 1 for j in range(9)]).reshape(3, 3).astype(bool)
            roi = dict(type="mask", x=5, y=7, w=3, h=3, rle=rle_encode(mat))
            d, n = mask_data(roi)
            out = np.zeros_like(mat)
            count = 0
            for part in d.strip("Z").split("Z"):
                pts = [list(map(int, p.split())) for p in part[1:].split("L")]
                count += len(pts)
                for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]):
                    self.assertTrue(x1 == x2 or y1 == y2)
                    if x1 == x2:
                        out[min(y1, y2) - 7 : max(y1, y2) - 7, : x1 - 5] ^= True
            self.assertEqual(n, count)
            np.testing.assert_array_equal(mat, out)
        mat = np.ones((5, 6), bool)
        mat[2, 2] = False
        roi = dict(type="mask", x=12, y=14, w=6, h=5, rle=rle_encode(mat))
        parts = lab(dict(mark("Selection", fill="#ff1100", fill_opacity=100), roi=roi), separateAnnotations="")[
            "annotationLayers"
        ]["items"][0]["parts"]
        self.assertTrue(parts[0]["evenOdd"])
        self.assertEqual(parts[0]["d"].count("Z"), 2)
        with self.assertRaisesRegex(ValueError, "boundary"):
            mask_data(dict(roi, w=240, h=240, rle=rle_encode(np.indices((240, 240)).sum(axis=0) % 2 == 1)))

    def test_overlay_bitmap_stays_in_base_and_image_index_survives(self):
        a = example({"id": "overlay.add_image"})
        a["recipe"]["steps"].append(mark("Ellipse", x=11, y=20, w=22, h=18))
        result = image_job({**a, "includeOverlays": True, "separateAnnotations": ""})
        self.assertEqual(result["annotationLayers"]["remaining"], [1])
        self.assertEqual(result["annotationLayers"]["step"]["params"]["indices"], "2")
        with self.assertRaisesRegex(ValueError, "pixel overlay"):
            image_job({**a, "separateAnnotations": "1"})
        data = lab(
            dict(mark("Rectangle", x=4, y=5, w=60, h=92), image=0),
            dict(mark("Text", text="Second", x=6, y=47), image=1),
            src=[{"sample": "spots"}] * 2,
            settings={"image": 0},
            separateAnnotations="",
        )
        self.assertEqual(data["annotationLayers"]["step"]["image"], 0)
        self.assertEqual(data["annotationLayers"]["items"][0]["type"], "rect")

    def test_reject_incompatible_placements(self):
        box = mark("Rectangle", x=24, y=30, w=31, h=42)
        for kwargs in [
            dict(separateAnnotations=0),
            dict(separateAnnotations=True),
            dict(separateAnnotations="", settings={"overlays": False}),
            dict(separateAnnotations="", settings={"cutout": "inside"}),
            dict(separateAnnotations="1," * 1100),
        ]:
            with self.subTest(kwargs=list(kwargs)), self.assertRaises((ValueError, RuntimeError)):
                lab(box, **kwargs)
        with self.assertRaisesRegex(ValueError, "visible"):
            lab(separateAnnotations="")
        with self.assertRaisesRegex(ValueError, "free step"):
            lab(box, *([dict(op="analyze.measure", enabled=False)] * 79), separateAnnotations="")
