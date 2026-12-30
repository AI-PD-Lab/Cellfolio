"""ImageJ command exchange uses a finite grammar and the Image Lab registry."""

from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import lab, runtime

runtime()
import ijm


class Exchange(unittest.TestCase):
    def test_command_round_trip(self):
        guide = ijm.job({})
        self.assertGreaterEqual(guide["operations"], 174)
        self.assertGreaterEqual(guide["count"], 245)
        for command in guide["commands"]:
            for native in [False] + ([True] if command.get("fiji") else []):
                with self.subTest(command=command["command"], native=native):
                    r = ijm.job(dict(source=command["example"], preferFiji=native))
                    self.assertEqual(len(r["steps"]), 1)
                    self.assertEqual(r["steps"][0]["op"], command["fiji" if native else "op"])
                    recorded = ijm.job(dict(recipe=r["recipe"]))
                    self.assertTrue(recorded["complete"], recorded)
                    after = ijm.job(dict(source=recorded["text"], preferFiji=native))
                    self.assertEqual(after["steps"][0]["op"], r["steps"][0]["op"])
                    self.assertEqual(after["recipe"], r["recipe"])

    def test_examples_are_calculable(self):
        for ex in ijm.EXAMPLES:
            r = ijm.read(ex["text"])
            result = lab(
                settings=r["recipe"],
                src="stack" if ex["name"] == "Maximum projection" else "spots",
                returnPreview=False,
            )
            self.assertEqual(len(result["history"]), len(r["steps"]))
            if ex["name"] == "Count bright objects":
                self.assertEqual(len(result["tables"][0]["rows"]), 30)
            if ex["name"] == "Measure a row of regions":
                self.assertEqual(len(result["tables"][0]["rows"]), 4)

    def test_construction_and_units(self):
        source = """
        macro "Examine three frames" {
          setVoxelSize(0.5, 0.4, 3, "µm");
          for (t=3; t>=1; t--) {
             Stack.setPosition(1,1,t);
             makeRectangle(5+t*10, 4, 20, 10);
             run("Measure");
          }
        }
        """
        r = ijm.read(source)
        self.assertEqual(r["name"], "Examine three frames")
        steps = r["recipe"]["steps"]
        self.assertEqual([s["position"]["t"] for s in steps], [2, 1, 0])
        self.assertEqual([s["roi"]["x"] for s in steps], [35, 25, 15])
        results = lab(settings=r["recipe"], src="timelapse", returnPreview=False)
        table = results["tables"][0]
        self.assertEqual(len(table["rows"]), 3)
        area = next(i for i, v in enumerate(table["headers"]) if v.startswith("Area"))
        self.assertAlmostEqual(table["rows"][0][area], 40)
        text = ijm.record(r["recipe"])["text"]
        self.assertEqual(ijm.read(text)["recipe"], r["recipe"])

    def test_snippets(self):
        for text in ijm.SNIPPETS:
            with self.subTest(text=text):
                recipe = ijm.read(text)["recipe"]
                record = ijm.record(recipe)
                self.assertTrue(record["complete"], record)
                self.assertEqual(ijm.read(record["text"])["recipe"], recipe)

    def test_literal_options(self):
        r = ijm.read("""/*recorded*/ var a = 1+2*3; b = "point ";
        run("Gaussian Blur...", "sigma=&a stack");
        run("Find Maxima...", "prominence=" + (a*4) + " output=[" + b + "Selection] strict");
        setThreshold(1e-2, 1.5e+2);
        run("Analyze Particles...", "size=2-Infinity circularity=0.1-0.8 display add");""")
        p = [s["params"] for s in r["recipe"]["steps"]]
        self.assertEqual(p[0]["sigma"], 7)
        self.assertEqual(p[1]["prominence"], 28)
        self.assertEqual(p[1]["output"], "Point Selection")
        self.assertTrue(p[1]["strict"])
        self.assertEqual((p[2]["lower"], p[2]["upper"]), (0.01, 150))
        self.assertEqual((p[3]["min_size"], p[3]["max_size"], p[3]["max_circularity"]), (2, 0, 0.8))
        self.assertTrue(p[3]["add_to_manager"])
        self.assertFalse(p[3]["summarize"])

    def test_native_variants(self):
        r = ijm.read(
            'run("Gaussian Blur 3D...", "x=1 y=2 z=3"); run("Auto Local Threshold", "method=Bernsen radius=5 parameter_2=1 white stack");',
            True,
        )["recipe"]
        self.assertEqual(r["steps"][0]["params"], {"sigma_x": 1, "sigma_y": 2, "sigma_z": 3})
        self.assertEqual(r["steps"][1]["params"]["parameter2"], 1)
        self.assertEqual(ijm.read(ijm.record(r)["text"], True)["recipe"], r)
        with self.assertRaises(ValueError):
            ijm.read('run("Median 3D...", "x=1 y=2 z=3");')

    def test_blocked(self):
        for bad in (
            'open("test.tif");',
            'run("Open...", "open=test.tif");',
            'File.open("test");',
            'Ext.setId("x");',
            'exec("file");',
            'call("custom");',
            'saveAs("Tiff", "a");',
            'run("Macro...", "code=[v=v+2]");',
            'run("Install...");',
            'run("Close All");',
            'run("Gaussian Blur...", "sigma=nan");',
            'run("Gaussian Blur...", "sigma=2 sigma=5");',
            'run("Gaussian Blur...", "stack=false");',
            'run("Gaussian Blur...", "sigma=&a");',
            'run("Gaussian Blur...", "sigmax=2");',
            'run("Gaussian Blur...", "sigma=[2");',
            'for(i=0;i<81;i++) {run("Invert");}',
            'while (1) run("Invert");',
            "var a=getTitle();",
            'run("Add...", "value=" + 1/0);',
            'run("Log"); /*',
            'run("Invert");' * 81,
            'run("Measure");' + " " * 65536,
            'run("Measure", ""); run("Open...");',
            "for(i=0;i<80;i++){for(j=0;j<80;j++){for(k=0;k<80;k++) {}}}",
            "makePolygon(1,2,3);",
            "setThreshold(10,5);",
            'setOption("BlackBackground",false);',
            'makeSelection("line",newArray(1,2),newArray(1,2));',
            'run("Measure");close()',
        ):
            with self.subTest(text=bad[:65]), self.assertRaises(ValueError):
                ijm.job(dict(source=bad))
        with self.assertRaisesRegex(ValueError, "Line 3"):
            ijm.read('// Start\nrun("Measure");\nrun("Save");')
        with self.assertRaises(ValueError):
            ijm.job(dict(recipe={}, source='run("Invert");'))

    def test_unsupported_steps_are_never_silently_removed(self):
        data = ijm.record(
            dict(
                steps=[
                    dict(op="math.add"),
                    dict(op="measure.mark"),
                    dict(op="filters.gaussian", scope="slice"),
                    dict(op="analyze.particles", params={"auto_threshold": True}),
                    dict(op="image.duplicate", params={"what": "Current channel"}),
                ]
            )
        )
        self.assertFalse(data["complete"])
        self.assertIsNone(data["text"])
        self.assertEqual([v["step"] for v in data["issues"]], [2, 3, 4, 5])
        data = ijm.record(
            dict(steps=[dict(op="measure.mark", enabled=False), dict(op="math.add")], layers=[{}])
        )
        self.assertTrue(data["complete"])
        self.assertEqual(len(data["notes"]), 2)
        self.assertNotIn("measure.mark", data["text"])


if __name__ == "__main__":
    unittest.main()
