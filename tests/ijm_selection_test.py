"""Local regions can supply values to the bounded recorder translator."""

from pathlib import Path
import sys
import unittest
import numpy as np

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import runtime, image_job, tiff

runtime()
import ijm


def plan(source, **description):
    return ijm.read(source, image={"shape": dict(x=120, y=80), **description})


def check_copy(case, output):
    result = ijm.record(output["recipe"])
    case.assertTrue(result["complete"], result["issues"])
    case.assertEqual(ijm.read(result["text"])["recipe"], output["recipe"])


class Selection(unittest.TestCase):
    def test_select_translate_and_read_saved_geometry(self):
        src = """makeRectangle(2,7,10,7);
Roi.setName("Window");
roiManager("Add");
m=roiManager("count");
Roi.translate(12,1);
getSelectionBounds(x,y,w,h);
run("Measure");
roiManager("Select",m-1);
if(selectionType==0 && roiManager("index")==0 && Roi.getName=="Window") {
    Roi.move(0,0);
    run("Measure");
}
roiManager("Select",0);
getSelectionBounds(left,top,width,height);
makeOval(left,top,width,height);
run("Measure");"""
        r = plan(src)
        steps = r["recipe"]["steps"]
        self.assertEqual(len(steps), 4)
        self.assertEqual([x.get("regionLine") for x in r["steps"]], [1, 5, 10, 15])
        self.assertEqual([(t["roi"]["x"], t["roi"]["y"]) for t in steps], [(2, 7), (14, 8), (0, 0), (2, 7)])
        self.assertEqual(steps[3]["roi"]["type"], "oval")
        self.assertEqual(r["bindings"], ["saved regions", "selection"])
        check_copy(self, r)

    def test_measure_windows_and_check_selected_pixels(self):
        original = np.arange(80 * 120, dtype=np.uint16).reshape(80, 120)
        tpl = ijm.BOUND_EXAMPLES[-1]["text"]
        src = {"sources": [tiff(original)], "returnPreview": False}
        bound = dict(type="rect", x=12, y=14, w=72, h=49)
        r = plan(tpl, region=bound)
        self.assertEqual(r["recipe"]["steps"][0]["roi"]["x"], 13)
        self.assertEqual(r["steps"][0]["regionLine"], 12)
        self.assertEqual(r["steps"][2]["regionLine"], 14)
        check_copy(self, r)
        job = image_job({**src, "recipe": r["recipe"]})
        self.assertEqual([item["name"] for item in job["regions"]], ["Column 1", "Column 2", "Column 3"])
        rows = job["tables"][0]["rows"]
        self.assertEqual(len(rows), 3)
        for i, row in enumerate(rows):
            patch = original[15:62, 13 + i * 24 : 35 + i * 24]
            self.assertEqual(row[:2], ["Column " + str(i + 1), patch.size])
            np.testing.assert_allclose(row[2:], [patch.mean(), patch.min(), patch.max()])
        full = image_job({**src, "recording": {"source": tpl, "inputs": {"Columns": 2}}})
        self.assertEqual(full["regionCount"], 2)
        self.assertEqual(full["regions"][1]["x"], 63)
        self.assertIn("dimensions", full["recording"]["bindings"])
        self.assertNotIn("region", full["recording"])

    def test_containment_coordinate_lists_and_lines(self):
        r = plan("""makeRectangle(5,5,4,4);
        Roi.getContainedPoints(a,b);
        getSelectionCoordinates(u,v);
        if(selectionContains(5,5) && !Roi.contains(9,8) && Roi.getType=="Rectangle" && Roi.size==4){
            makeLine(u[0],v[0],a[15],b[15],2);
            getLine(x1,y1,x2,y2,lw);
            if(x1==5 && y1==5 && x2==8 && y2==8) {Roi.setStrokeWidth(lw+1);}
        }
        run("Measure");""")
        self.assertEqual(r["recipe"]["steps"][0]["roi"], dict(type="line", x1=5, y1=5, x2=8, y2=8, width=3))
        check_copy(self, r)
        r = plan("""getLine(x1,y1,x2,y2,lw);
        if(x1==-1 && selectionType==-1){
            getSelectionBounds(x,y,w,h);
            makeOval(x,y,w/2,h/2);
            Roi.getCoordinates(px,py);
            makePoint(px[0],py[0]);
        }""")
        self.assertEqual(r["recipe"]["roi"]["type"], "point")
        np.testing.assert_allclose(r["recipe"]["roi"]["points"], [[60, 20]], atol=0.01)

    def test_saved_index_and_names_are_bound_to_this_input(self):
        src = """makeRectangle(2,7,10,8);
        roiManager("Add");
        Roi.setName("Second");
        roiManager("Add");
        s=RoiManager.getName(0);
        RoiManager.selectByName("Second");
        i=RoiManager.getIndex(s);
        if(i==0 && RoiManager.selected==1 && roiManager("index")==1) {
          RoiManager.select(i);
          Roi.translate(1,2);
          run("Measure");
        }"""
        r = plan(src)
        self.assertEqual(len(r["steps"]), 3)
        self.assertEqual(
            r["recipe"]["steps"][-1]["roi"], dict(x=3, y=9, w=10, h=8, name="0011-0007", type="rect")
        )
        check_copy(self, r)

    def test_external_shapes_and_data_dependent_edits(self):
        r = plan(
            """n=RoiManager.size;
        for(i=0;i<n;i++){
            roiManager("Select",i);
            if(RoiManager.getName(i)=="left"){Roi.translate(50,0);}
            run("Measure");
        }""",
            regions=[
                dict(type="rect", x=7, y=2, w=3, h=4, name="left"),
                dict(type="oval", x=18, y=3, w=6, h=7, name="right"),
            ],
        )
        self.assertEqual([s["roi"]["x"] for s in r["recipe"]["steps"]], [57, 18])
        check_copy(self, r)
        roi = dict(type="polygon", points=[[4.25, 8], [6, 12.5], [3, 12]], name="Cut")
        r = plan(
            """Roi.getFloatBounds(x,y,w,h); if(w==3 && h==4.5 && selectionName=="Cut"){run("Measure");}""",
            region=roi,
        )
        self.assertEqual(r["recipe"]["steps"][0]["roi"], roi)
        r = plan('makePolygon(5,10,2,7,22,25);run("To Bounding Box");Roi.move(1,2);run("Measure");')
        self.assertEqual(r["recipe"]["steps"][1]["roi"], dict(type="rect", x=1, y=2, w=20, h=18))

    def test_unknown_stale_and_excessive_geometry_fail_before_applying(self):
        for source in [
            "Roi.getCoordinates(u,v);",
            "getSelectionBounds(x,x,w,h);",
            "makeOval(2,3,9,10);Roi.move(115,72);",
            "makeLine(2,3,9,10);Roi.getContainedPoints(x,y);",
            "makeRectangle(0,0,120,80);Roi.getContainedPoints(x,y);",
            'makeOval(5,5,10,10);run("Fit Ellipse");Roi.getBounds(x,y,w,h);',
            'makeOval(5,5,10,10);run("Crop");width=Roi.size;',
            'roiManager("Select",7);r=selectionType;',
            'roiManager("Open","file");',
            'makeOval(5,5,10,10);Roi.setName("bad\\nname");',
            "makeRectangle(0,0,100,50);for(i=0;i<80;i++){Roi.getContainedPoints(a,b);}",
        ]:
            with self.subTest(source=source):
                out = ijm.job(
                    {
                        "source": 'run("Measure");' + source,
                        "image": {"shape": {"x": 120, "y": 80}},
                        "review": True,
                    }
                )
                self.assertIn("issue", out)
                self.assertNotIn("recipe", out)
        with self.assertRaises(ValueError):
            ijm.read('getSelectionBounds(x,y,w,h);run("Measure");')
