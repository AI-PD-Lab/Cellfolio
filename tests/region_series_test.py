from pathlib import Path
import sys
import unittest
import numpy as np
from numpy.testing import assert_allclose as close

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import runtime, image_job, tiff

runtime()
import ijm
from region_series import change, selected

data = np.arange(4 * 3 * 2 * 32 * 60, dtype=np.uint16).reshape(4, 3, 2, 32, 60)
stack = tiff(data, "TZCYX")
spots = {"sample": "spots"}


def apply(src, source=stack, inputs=None):
    return image_job(
        dict(sources=[source], recording=dict(source=src, inputs=inputs or {}), returnPreview=False)
    )


def table(out):
    m = next(t for t in out["tables"] if t["name"] == "Measurements")
    return [dict(zip(m["headers"], r)) for r in m["rows"]]


def reread(test, recipe, source=stack):
    record = ijm.record(recipe)
    test.assertTrue(record["complete"], record["issues"])
    new = ijm.job({"source": record["text"], "sources": [source]})
    test.assertEqual(recipe, new["recipe"])


class Series(unittest.TestCase):
    def test_stack_long_and_wide_and_batch_readings(self):
        src = ijm.REGION_EXAMPLES[0]["text"]
        long = apply(src)
        reread(self, long["recording"]["recipe"])
        labels = [r["name"] for r in long["regions"]]
        self.assertEqual(labels, ["Window 1", "Window 2", "Window 3"])
        self.assertTrue(all(r["axes"] == "" for r in long["regions"]))
        wide = apply(src, inputs={"One row per plane": True})
        tall = table(long)
        byplane = table(wide)
        self.assertEqual(len(tall), 72)
        self.assertEqual(len(byplane), 24)
        for t, z, c in np.ndindex(data.shape[:3]):
            n = (t * 3 + z) * 2 + c
            row = byplane[n]
            self.assertEqual([row[k] for k in ("Ch", "Slice", "Frame")], [c + 1, z + 1, t + 1])
            for i in range(3):
                v = tall[n * 3 + i]
                self.assertEqual([v[k] for k in ("Ch", "Slice", "Frame")], [c + 1, z + 1, t + 1])
                self.assertEqual(v["Label"], labels[i])
                a = data[t, z, c, 2:30, i * 20 + 2 : (i + 1) * 20 - 2]
                for k, expected in [("Area", a.size), ("Mean", a.mean()), ("Min", a.min()), ("Max", a.max())]:
                    close(row[k + str(i + 1)], expected)
                    close(v[k], expected)
        bound = ijm.job(
            dict(source=src + '\nq=getResult("Mean2",23);', inputs={"One row per plane": True}, sources=[stack])
        )
        close(bound["reads"][-1]["value"], byplane[23]["Mean2"])

    def test_saved_positions_follow_region_after_update_and_sort(self):
        src = """roiManager("Reset");
        Stack.setPosition(2,2,4);
        makeRectangle(0,0,8,7);
        Roi.setName("Box 12");
        roiManager("Add");
        Stack.setPosition(1,1,1);
        makeRectangle(15,9,10,8);
        Roi.setName("Box 2");
        roiManager("Add");
        roiManager("Sort");
        RoiManager.selectByName("Box 12");
        Stack.getPosition(c,z,t);
        if(c==2 && z==2 && t==4 && roiManager("index")==1){
          roiManager("Rename","End");
          Roi.translate(1,2);
          roiManager("Update");
        }
        RoiManager.selectPosition(2,2,4);
        roiManager("Measure");
        a=getResult("Mean",0);
        roiManager("Deselect");
        roiManager("Measure");"""
        q = ijm.job(dict(source=src, sources=[stack]))
        rows = table(apply(src))
        self.assertEqual([r["Label"] for r in rows], ["End", "Box 2", "End"])
        for i in (0, 2):
            close(rows[i]["Mean"], data[3, 1, 1, 2:9, 1:9].mean())
            self.assertEqual([rows[i][a] for a in ("Ch", "Slice", "Frame")], [2, 2, 4])
        close(rows[1]["Mean"], data[0, 0, 0, 9:17, 15:25].mean())
        close(q["reads"][0]["value"], rows[0]["Mean"])
        reread(self, q["recipe"])

    def test_multiple_pick_order_group_move_delete_size_and_deselect(self):
        src = """roiManager("Reset");
        for (i=0;i<4;i++){
            makeRectangle(1+i*10,3,4,7);
            Roi.setName("R"+(i+1));
            roiManager("Add");
        }
        roiManager("Select",newArray(3,1));
        if(RoiManager.selected==2 && roiManager("index")==3){RoiManager.setGroup(4);}
        RoiManager.selectGroup(4);
        RoiManager.translate(3,1);
        roiManager("Select",newArray(3,1));
        roiManager("Measure");
        RoiManager.selectGroup(4);
        roiManager("Delete");
        if(RoiManager.size==2 && roiManager("index")==-1){roiManager("Measure");}
        roiManager("Show All with labels");"""
        r = apply(src)
        self.assertEqual([v["name"] for v in r["regions"]], ["R1", "R3"])
        rows = table(r)
        self.assertEqual([r["Label"] for r in rows], ["R4", "R2", "R1", "R3"])
        close(rows[0]["Mean"], data[0, 0, 0, 4:11, 34:38].mean())
        close(rows[1]["Mean"], data[0, 0, 0, 4:11, 14:18].mean())
        reread(self, r["recording"]["recipe"])

    def test_shape_edits_stay_independent_and_bounded(self):
        src = """roiManager("Reset");
        makeRectangle(5,6,6,4);roiManager("Add");
        makeOval(18,9,8,8);roiManager("Add");
        roiManager("Select",0);RoiManager.rotate(90);
        roiManager("Select",0);RoiManager.scale(2,1,true);
        roiManager("Select",0);Roi.getFloatBounds(x,y,w,h);
        if(x==4 && y==5 && w==8 && h==6){roiManager("Rename","Edited");}
        roiManager("Select",1);RoiManager.rotate(30,22,13);
        roiManager("Deselect");roiManager("Measure");"""
        out = apply(src)
        rect, oval = out["regions"]
        self.assertEqual(rect["name"], "Edited")
        close([rect[k] for k in ("x", "y", "w", "h")], [4, 5, 8, 6])
        self.assertEqual(oval["type"], "polygon")
        self.assertEqual(len(oval["points"]), 128)
        close(np.linalg.norm(np.array(oval["points"]) - [22, 13], axis=1), 4)
        reread(self, out["recording"]["recipe"])

    def test_count_after_detecting_particles_matches_live_results(self):
        source = ijm.REGION_EXAMPLES[1]["text"]
        no = ijm.job(dict(source=source, image={"shape": dict(x=400, y=300)}, review=True))
        self.assertTrue(no["needsPixels"])
        self.assertNotIn("recipe", no)
        run = ijm.job(dict(source=source, sources=[spots]))
        out = apply(source, spots)
        rows = table(out)
        self.assertEqual(len(rows), out["regionCount"])
        self.assertGreater(len(rows), 3)
        self.assertEqual([v["name"] for v in out["regions"][:3]], ["Spot 1", "Spot 2", "Spot 3"])
        self.assertEqual([v["group"] for v in out["regions"][:3]], [1, 1, 1])
        close(run["reads"][-1]["value"], rows[0]["Mean"])
        reread(self, run["recipe"], spots)
        empty = apply(source, tiff(np.zeros((40, 60), np.uint8)))
        self.assertEqual(empty["regionCount"], 0)

    def test_invalid_inputs_never_yield_partial_recipe(self):
        base = 'roiManager("Reset");makeRectangle(1,2,7,8);roiManager("Add");'
        for bad in [
            'roiManager("Select",newArray(0,0));',
            'roiManager("Select",1);',
            'roiManager("Update");',
            "RoiManager.selectGroup(4);",
            "RoiManager.setGroup(300);",
            "RoiManager.setPosition(0,20,0);",
            "RoiManager.translate(-50,70);",
            'roiManager("Select",0);roiManager("Rename","bad\\nname");',
            'roiManager("Save","file");',
            'roiManager("Select",newArray(0,3));',
            "RoiManager.scale(-1,1,true);",
            'roiManager("Reset");roiManager("Measure");',
        ]:
            with self.subTest(bad=bad):
                r = ijm.job(dict(source=base + bad, sources=[stack], review=True))
                self.assertIn("issue", r)
                self.assertNotIn("recipe", r)
        for text in ["1-3,3", "-1", "3-1", "1.2", "1,<a>", "1,4"]:
            with self.assertRaises(ValueError):
                selected(text, 3)
        with self.assertRaises(ValueError):
            change([{}], dict(action="Delete", indices=""), None, {})
        with self.assertRaises(ValueError):
            change(
                [dict(type="mask", x=0, y=0, w=5, h=5)], dict(action="Rotate", angle=40), None, dict(x=16, y=16)
            )

    def test_outline_render_tracks_bound_axes_and_preserves_pixels_and_other_marks(self):
        import base64, io, tifffile
        from PIL import Image
        from images_test import lab

        raw = np.zeros((2, 2, 2, 110, 190), dtype=np.uint16)
        raw[:, :, :, -1, :] = 65535
        src = [tiff(raw, "TZCYX")]
        items = [
            dict(
                type="rect",
                x=5 + 64 * i,
                y=8,
                w=49,
                h=30,
                name="Box " + str(i + 1),
                axes=axes,
                position=dict(t=0, z=0, c=0),
            )
            for i, axes in enumerate(("", "z", "c"))
        ]
        overlay = dict(op="overlay.add", roi=dict(type="line", x1=0, x2=149, y1=64, y2=64))

        def labels(action="Show names", ids=""):
            return dict(
                op="regions.manage",
                rois=items,
                params=dict(action=action, indices=ids, color="#ff2400", width=2),
            )

        def view(*steps, z=1, c=1, visible=True, mode="grayscale", **opts):
            r = lab(
                *steps,
                src=src,
                settings=dict(display=dict(mode=mode), overlays=visible, position=dict(t=1, z=z, c=c)),
                **opts,
            )
            image = Image.open(io.BytesIO(base64.b64decode(r["preview"].split(",")[1])))
            return np.array(image), r

        shown, out = view(overlay, labels(), export="tiff")
        close(tifffile.imread(io.BytesIO(base64.b64decode(out["file"]["bytes"]))), raw)
        self.assertTrue(shown[8:40, 4:58].any())
        self.assertFalse(shown[8:40, 70:].any())
        other, _ = view(overlay, labels(), z=0, c=0)
        self.assertTrue(other[8:40, 70:118].any())
        self.assertTrue(other[8:40, 131:].any())
        composite, _ = view(overlay, labels(), mode="composite")
        self.assertTrue(composite[8:40, 131:].any())
        named, _ = view(overlay, labels(ids="1"), z=0, c=0)
        close(named, shown)
        bare, _ = view(overlay, labels("Show outlines"))
        self.assertGreater(np.count_nonzero(shown), np.count_nonzero(bare))
        hidden, _ = view(overlay, labels(), labels("Hide outlines"))
        compare, _ = view(overlay)
        close(hidden, compare)
        self.assertTrue(hidden[63:67].any())
        clean, _ = view(overlay, labels(), visible=False)
        self.assertFalse(clean[:80].any())
        for p in (labels(ids="3"), labels()):
            p["params"]["width"] = 4
            self.assertFalse(ijm.record(dict(steps=[dict(op=p["op"], params=p["params"])]))["complete"])

    def test_active_selection_labels_groups_and_recorded_steps(self):
        src = """roiManager("Reset");
        makeRectangle(1,2,4,5);
        Roi.setGroup(8);
        Roi.setName("Box");
        roiManager("Add");
        roiManager("Select", 0);
        roiManager("Rename", "Plot");
        if (Roi.getGroup()==8 && Roi.getName()=="Plot") {run("Measure");}
        makeRectangle(2,4,8,7);
        roiManager("Update");
        run("Measure");"""
        r = apply(src)
        measured = table(r)
        self.assertEqual([x["Label"] for x in measured], ["Plot", "Plot"])
        self.assertEqual([x["Area"] for x in measured], [20, 56])
        self.assertEqual(r["regions"][0]["group"], 8)
        reread(self, r["recording"]["recipe"])
        bads = [
            dict(points=None),
            dict(type="polygon", points=[1, 2, 3]),
            dict(type="line", x1="bad"),
            dict(type="mask", w=2, h=2, x=3, y=2, axes="bad"),
        ]
        for row in bads:
            result = ijm.job(
                dict(
                    source="RoiManager.translate(1,1);",
                    image=dict(shape=dict(x=40, y=40), regions=[row]),
                    review=True,
                )
            )
            self.assertIn("issue", result)
            self.assertNotIn("recipe", result)

    def test_single_axis_and_order(self):
        from images_test import lab

        one = dict(type="rect", x=3, y=2, w=4, h=5, name="One")
        two = dict(type="point", points=[[5, 6]], name="Two")
        for axis, label in enumerate(["Time points", "Z slices", "Channels"]):
            s = dict(
                op="regions.readout",
                rois=[one, two],
                params=dict(indices="2,1", planes=label, layout="One row per plane"),
            )
            out = lab(s, src=[stack], returnPreview=False)
            values = table(out)
            self.assertEqual(len(values), data.shape[axis])
            for i, r in enumerate(values):
                planes = [0, 0, 0]
                planes[axis] = i
                arr = data[tuple(planes)]
                close(r["Mean1"], arr[6, 5])
                close(r["Mean2"], arr[2:7, 3:7].mean())
        for bad in [dict(type="point", points=[[60, 32]]), dict(type="point", points=[[0, 1], [1, 1]])]:
            with self.assertRaises(ValueError):
                lab(dict(s, rois=[one, bad]), src=[stack])
