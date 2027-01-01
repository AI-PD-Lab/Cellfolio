"""Drawing commands use only the private image state and finite native operations."""

from pathlib import Path
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import runtime, image_job, lab, tiff
from image_overlays_test import bitmap, mark, edit

runtime()
import ijm


def records(out):
    return [dict(zip(t["headers"], r)) for t in out["tables"] if t["name"] == "Measurements" for r in t["rows"]]


class OverlayRecording(unittest.TestCase):
    def setUp(self):
        self.raw = np.arange(128 * 240, dtype=np.uint16).reshape(128, 240)
        self.src = [tiff(self.raw)]

    def example(self, text, record=True):
        info = ijm.job(dict(source=text, sources=self.src))
        out = image_job(dict(sources=self.src, recording=dict(source=text), includeOverlays=True))
        if record:
            rec = ijm.record(info["recipe"])
            self.assertTrue(rec["complete"], rec)
            translated = ijm.read(rec["text"])["recipe"]
            self.assertEqual(info["recipe"], translated)
            again = lab(src=self.src, settings=translated, includeOverlays=True)
            self.assertEqual(again["overlayItems"], out["overlayItems"])
            self.assertEqual(again["tables"], out["tables"])
            self.assertEqual(again["preview"], out["preview"])
        return info, out

    def test_examples_recalculate_geometry_and_values(self):
        for arr in (self.raw, self.raw[:60, 14:210], self.raw[::2, ::2]):
            self.src = [tiff(arr)]
            h, w = arr.shape
            _, out = self.example(ijm.OVERLAY_EXAMPLES[0]["text"])
            items = out["overlayItems"]
            self.assertEqual([it["name"] for it in items], ["Field 1", "Field 2"])
            self.assertTrue(items[0]["labels"]["background"])
            self.assertEqual(items[1]["labels"]["source"], "Names or numbers")
            means = [arr[h // 3 : 2 * (h // 3), x : x + w // 4].mean() for x in (w // 8, w // 8 + w // 2)]
            close([row["Mean"] for row in records(out)], means)
            self.assertIsNone(out.get("region"))
            info, out = self.example(ijm.OVERLAY_EXAMPLES[1]["text"])
            self.assertEqual([q["call"] for q in info["reads"]], ["Overlay.getBounds"])
            ring, line, caption = out["overlayItems"]
            self.assertEqual(ring["bounds"], [w // 9, h // 3, int(w * 0.32), int(h * 0.4)])
            self.assertEqual(line["points"][0], [w // 9 + int(w * 0.32), h // 3 + int(h * 0.4) / 2])
            self.assertEqual(caption["align"], "Center")

    def test_reads_use_prior_steps_and_existing_list_without_changes(self):
        recipe = dict(steps=[mark("Rectangle", x=2, y=5, w=6, h=20), mark("Ellipse", x=2, y=5, w=6, h=20)])
        before = lab(src=self.src, settings=recipe, includeOverlays=True)
        text = """
        n=Overlay.size;
        i=Overlay.indexAt(5,15);
        k=Overlay.getType(i);
        none=Overlay.indexAt(30,40);
        Overlay.hide;
        if (Overlay.hidden && none==-1 && k==1 && n==2) {
            Overlay.show;
            Overlay.removeSelection(i);
            Overlay.moveSelection(0,20,22);
        }
        Overlay.getBounds(0,x,y,w,h);
        Overlay.activateSelection(0);
        getSelectionBounds(a,b,c,d);
        if (a==x && b==y && c==w && d==h && Overlay.getSize()==1) {
            run("Measure");
        }
        """
        info = ijm.job(dict(source=text, sources=self.src, baseRecipe=recipe))
        self.assertIn("overlay items", info["bindings"])
        reads = info["reads"]
        self.assertEqual([r.get("value") for r in reads], [2, 1, 1, -1, 1, None, 1])
        self.assertEqual(reads[5]["x"], 20)
        self.assertTrue(all(b["then"] for b in info["branches"]))
        out = lab(
            src=self.src, settings=dict(steps=recipe["steps"] + info["recipe"]["steps"]), includeOverlays=True
        )
        self.assertEqual(out["region"]["x"], 20)
        self.assertEqual(len(out["overlayItems"]), 1)
        self.assertFalse(out["overlayItems"][0]["hidden"])
        self.assertEqual(records(out)[0]["Mean"], self.raw[22:42, 20:26].mean())
        self.assertEqual(
            lab(src=self.src, settings=recipe, includeOverlays=True)["overlayItems"], before["overlayItems"]
        )

    def test_measurement_replaces_results_and_records_returned_values(self):
        text = """
        run("Measure");
        makeRectangle(40,12,30,20);
        Roi.setName("Window");
        Overlay.addSelection("blue",3,"80ff4321");
        Overlay.drawString("Excluded",40,52,15);
        Overlay.measure;
        if (nResults==1) {
            signal=getResult("Mean",0);
            setResult("Value",0,signal+2);
        }
        """
        plan, out = self.example(text)
        rows = records(out)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["Value"], self.raw[12:32, 40:70].mean() + 2)
        self.assertEqual(plan["reads"][-1]["after"], 5)
        self.assertEqual(out["overlayItems"][0]["fill"], "#ff432180")

    def test_replacement_and_removal_by_name(self):
        text = """
        makeRectangle(20,10,20,30); Roi.setName("Both"); Overlay.addSelection;
        makeRectangle(20,15,20,30); Roi.setName("Both"); Overlay.addRoi("red");
        makeOval(40,20,35,20); Roi.setName("Third"); Overlay.addSelection("orange");
        makeRectangle(12,10,44,12); Overlay.update(2);
        Overlay.removeRois("Both");
        Overlay.activateSelectionAndWait(0);
        run("Measure");
        """
        plan, out = self.example(text, False)
        self.assertEqual(plan["reads"][-1]["count"], 2)
        (item,) = out["overlayItems"]
        self.assertEqual([item["name"], item["bounds"], item["color"]], ["Third", [12, 10, 44, 12], "#ffc800"])
        self.assertEqual(records(out)[0]["Mean"], self.raw[10:22, 12:56].mean())

    def test_pins_c_z_t_and_activation(self):
        stack = np.arange(12, dtype=np.uint16).reshape(3, 2, 2, 1, 1) * np.ones((3, 2, 2, 60, 90), np.uint16)
        self.src = [tiff(stack, "TZCYX")]
        spec = """
        Overlay.drawRect(10,10,20,20); Overlay.setPosition(8);
        Overlay.drawEllipse(22,25,30,23); Overlay.setPosition(2,1,3);
        Overlay.measure;
        Overlay.activateSelection(1);
        Stack.getPosition(cc,zz,tt);
        if (cc==2 && zz==1 && tt==3) { run("Measure"); }
        """
        _, out = self.example(spec)
        a, b = out["overlayItems"]
        self.assertEqual(a["position"], dict(c=1, z=1, t=1))
        self.assertEqual(b["position"], dict(c=1, z=0, t=2))
        self.assertFalse(a["onPlane"])
        self.assertTrue(b["onPlane"])
        self.assertEqual([r["Mean"] for r in records(out)], [7, 9, 9])

    def test_separate_strokes_text_color_and_visibility(self):
        spec = """
        setLineWidth(4); setColor(20,22,44);
        Overlay.drawLine(23,40,60,35); Overlay.add;
        Overlay.moveTo(20,45); Overlay.lineTo(22,38); Overlay.lineTo(71,12);
        Overlay.moveTo(55,25); Overlay.lineTo(44,82); Overlay.add();
        setFont("SansSerif",20,"bold antialiased");
        setJustification("right");
        Overlay.drawString("A \u03b1",130,70,-25);
        Overlay.setStrokeColor("ffcc55");
        Overlay.setStrokeWidth(3.5);
        Overlay.hide(); Overlay.show();
        """
        _, out = self.example(spec)
        a, b, c = out["overlayItems"]
        self.assertEqual(a["type"], "line")
        self.assertEqual(b["strokes"], [[[20, 45], [22, 38], [71, 12]], [[55, 25], [44, 82]]])
        self.assertEqual(a["stroke_width"], 3.5)
        self.assertEqual(c["align"], "Right")
        self.assertEqual(c["angle"], -25)
        self.assertTrue(c["bold"])
        self.assertTrue(all(r["color"] == "#ffcc55" and r["onPlane"] for r in (a, b, c)))

    def test_flatten_matches_display_composited_once(self):
        self.src = [tiff(np.zeros_like(self.raw, dtype=np.uint8))]
        spec = 'makeRectangle(24,18,64,76); Overlay.addSelection("",0,"80ff0022"); Overlay.show;'
        _, source = self.example(spec)
        _, flat = self.example(spec + "Overlay.flatten;")
        self.assertEqual(flat["overlayItems"], [])
        self.assertEqual(len(flat["images"]), 2)
        self.assertEqual(flat["images"][0]["overlays"], 1)
        self.assertEqual(bitmap(source)[30, 40, 0], 128)
        self.assertTrue(np.array_equal(bitmap(source), bitmap(flat)))
        _, hidden = self.example(spec + "Overlay.hide; Overlay.flatten;")
        self.assertFalse(bitmap(hidden).any())

    def test_styled_and_pinned_drawing_exports_with_identical_pixels(self):
        stack = np.zeros((3, 2, 2, 60, 90), np.uint16)
        self.src = [tiff(stack, "TZCYX")]
        row = mark(
            "Rectangle",
            x=5,
            y=4,
            w=25,
            h=22,
            fill="#0ab2C1",
            fill_opacity=50,
            z=2,
            c=1,
            t=3,
            stroke_width=3,
            color="#B62Ac9",
        )
        rec = ijm.record(dict(steps=[row]))
        self.assertTrue(rec["complete"], rec)
        self.assertIn("Overlay.setPosition(1, 2, 3)", rec["text"])
        self.assertIn("Overlay.setFillColor", rec["text"])
        args = dict(src=self.src, includeOverlays=True)
        for t in (0, 2):
            settings = dict(position=dict(c=0, z=1, t=t))
            left = lab(row, settings=settings, **args)
            right = lab(*ijm.read(rec["text"])["recipe"]["steps"], settings=settings, **args)
            self.assertEqual(left["preview"], right["preview"])
            self.assertEqual(right["overlayItems"][0]["onPlane"], t == 2)

    def test_flatten_uses_active_channel_and_display_range(self):
        stack = np.zeros((3, 40, 60), np.uint8)
        stack[0] = 114
        stack[1] = 170
        stack[2] = 82
        src = [tiff(stack, "CYX")]
        settings = dict(
            position=dict(c=1), display=dict(mode="single", channels=[{}, dict(min=60, max=210), {}])
        )
        label = mark("Text", x=35, y=24, text="Unit", color="#0033ff", font_size=14)
        step = dict(op="overlay.flatten", **settings)
        left = lab(label, src=src, settings=settings)
        right = lab(label, step, src=src)
        self.assertTrue(np.array_equal(bitmap(left), bitmap(right)))

    def test_review_unresolved_reads_and_unsupported_commands(self):
        for code in ("count=Overlay.size;", "Overlay.getBounds(0,x,y,w,h);", 'Overlay.removeRois("A");'):
            p = ijm.read(code + 'run("Measure");', review=True)
            self.assertTrue(p["needsPixels"])
            self.assertNotIn("recipe", p)
        for code in (
            "Overlay.copy;",
            "Overlay.paste();",
            'Overlay.cropAndSave("x","png");',
            'Overlay.fill("red");',
            'setColor("red"); run("Fill");',
            "Overlay.drawRect(-4,1,4,5);",
            'Overlay.drawString("a",1);',
            "Overlay.drawLine(2,3,4,5);",
            "Overlay.moveTo(4,5);",
            "Overlay.setPosition(1,2);",
            "Overlay.moveSelection(-1,5,6);",
            'Overlay.setLabelColor("80aa55dd");',
            "Overlay.setStrokeWidth(0);",
            "setLineWidth(50);",
            'setFont("x",14,"italic");',
            'Overlay.addSelection("not an ink");',
            'Overlay.addSelection("blue",20,"\\n");',
            "for(i=0;i<80;i++){Overlay.drawRect(1,2,3,4);}",
            "Overlay.show(4);",
            "Overlay.drawLabels(2);",
            "Overlay.getBounds(0,x,y,w,x);",
            "Overlay.addSelection(12);",
        ):
            with self.subTest(code=code):
                plan = ijm.job(dict(source='run("Measure");' + code, review=True, sources=self.src))
                self.assertIn("issue", plan)
                self.assertNotIn("recipe", plan)
        for step in (
            edit("Recolor", "1", color="#ff1122"),
            mark("Text", background=True),
            edit("Duplicate", "1"),
        ):
            plan = ijm.record(dict(steps=[step]))
            self.assertFalse(plan["complete"])
            self.assertIsNone(plan["text"])


if __name__ == "__main__":
    unittest.main()
