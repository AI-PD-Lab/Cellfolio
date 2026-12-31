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

    def test_select_context_and_bound_state(self):
        image = {
            "shape": {"x": 401, "y": 306, "c": 2, "t": 3, "z": 5},
            "display": {
                "t": 1,
                "c": 1,
                "z": 2,
                "mode": "composite",
                "channels": [{"visible": True}, {"visible": False, "min": 10, "max": 1000}],
            },
            "calibration": {
                "pixel_width": 0.5,
                "pixel_height": 0.4,
                "pixel_depth": 3,
                "unit": "µm",
                "time_unit": "sec",
                "frame_interval": 0.25,
            },
        }
        code = """
        getDimensions(w,h,channels,slices,frames);
        Stack.getPosition(channel,z,t);
        getVoxelSize(sx,sy,sz,unit);
        Stack.getDisplayMode(m);
        Stack.getActiveChannels(flags);
        getMinAndMax(low,high);
        Stack.setDisplayMode(m); Stack.setActiveChannels(flags);
        setMinAndMax(low, high/2);
        start=getSliceNumber();
        setSlice(start+1);
        setVoxelSize(sx,sy,sz,unit); Stack.setFrameInterval(Stack.getFrameInterval()*2); Stack.setTUnit("min");
        makeRectangle(floor(w/2),maxOf(0,h-50),25/sx,12/sy);
        run("Measure");
        setSlice(nSlices);
        run("Measure");
        """
        r = ijm.job({"source": code, "image": image})
        self.assertEqual(r["bindings"], ["calibration", "dimensions", "display", "position"])
        a, b = r["recipe"]["steps"]
        self.assertEqual(a["position"], dict(c=0, z=3, t=1))
        self.assertEqual(b["position"], dict(c=1, z=4, t=2))
        self.assertEqual(a["roi"], dict(x=200, y=256, type="rect", w=50, h=30))
        self.assertEqual(a["calibration"]["frame_interval"], 0.5)
        self.assertEqual(
            a["display"],
            dict(mode="composite", channels=[dict(visible=True), dict(visible=False, min=10, max=500)]),
        )
        saved = ijm.record(r["recipe"])
        self.assertTrue(saved["complete"], saved)
        self.assertEqual(ijm.read(saved["text"])["recipe"], r["recipe"])

    def test_arrays_arithmetic_and_strides(self):
        code = """
        xs = Array.getSequence(6);
        ys = newArray(6);
        for (i=0;i<xs.length;i++) {
          xs[i] = 15 + xs[i]*20;
          ys[i] = round(100+15*sin(i*PI/6));
        }
        total=0;
        for (i=5;i>=0;i-=2) {
          total+=1;
          makePoint(xs[i],ys[i]);
          run("Measure");
        }
        makeSelection("polyline",xs,ys);
        run("Measure");
        xs[0]=100;
        run("Add...", "value=" + d2s(total/2,1) + " stack");
        """
        plan = ijm.read(code)["recipe"]
        self.assertEqual(len(plan["steps"]), 5)
        self.assertEqual([s["roi"]["points"][0][0] for s in plan["steps"][:4]], [115, 75, 35, 15])
        self.assertEqual(plan["steps"][4]["params"]["value"], 1.5)
        self.assertEqual(
            ijm.read(
                'r=newArray(1,2.5,4);for(i=0;i<=lengthOf(r)-1;i+=2){v=r[i]; run("Median...", "radius=&v");}'
            )["recipe"]["steps"][-1]["params"]["radius"],
            4,
        )

    def test_recorded_examples_use_real_image_and_read_back(self):
        for sample in ["spots", "stack"]:
            result = lab(src=sample, settings={"steps": []}, returnPreview=False)
            image = result["images"][result["image"]]
            for ex in ijm.BOUND_EXAMPLES:
                with self.subTest(sample=sample, example=ex["name"]):
                    r = ijm.job({"source": ex["text"], "image": image})
                    plan = r["recipe"]
                    self.assertTrue(r["bindings"])
                    after = lab(src=sample, settings=plan, returnPreview=False)
                    self.assertEqual(len(after["history"]), len(plan["steps"]))
                    recorded = ijm.record(plan)
                    self.assertTrue(recorded["complete"], recorded)
                    self.assertEqual(ijm.read(recorded["text"])["recipe"], plan)
            if sample == "stack":
                p = ijm.read(
                    'Stack.setChannel(2); Stack.setActiveChannels("01"); setMinAndMax(50,20000); Stack.setFrameInterval(3); run("Measure");',
                    image=image,
                )["recipe"]
                after = lab(src=sample, settings=p, returnPreview=False)
                final = after["images"][after["image"]]
                self.assertEqual(final["calibration"]["frame_interval"], 3)
                self.assertEqual(final["display"]["channels"][1]["max"], 20000)
                self.assertFalse(final["display"]["channels"][0]["visible"])

    def test_incomplete_or_stale_metadata_and_bounds(self):
        image = {"shape": {"x": 200, "y": 120, "c": 2}}
        for text in (
            'makeRectangle(0,0,getWidth(),getHeight());run("Crop");w=getWidth();run("Measure");',
            'setSlice(3);run("Measure");',
            'getMinAndMax(x,y); run("Measure");',
            'getDimensions(w,h,w,z,t);run("Measure");',
            'Stack.setActiveChannels("01x");',
            "Stack.setChannel(0);",
            'getPixelSize(unit,sx,sy);run("Measure");',
            'a=Array.getSequence(5001);run("Measure");',
            'a=newArray(10);x=a[10];run("Measure");',
            'a=newArray(1,2);a[1]=a;run("Measure");',
            'for(i=0;i<7;i+=0){run("Measure");}',
            'for(i=1;i<=200;i+=2){run("Measure");}',
            'for(i=0;i<5;i++){i++;run("Measure");}',
            'x=round(exp(100000));run("Measure");',
            'x=File.open("image");run("Measure");',
            "setMinAndMax(25,10);",
            "setMinAndMax(10,20,1);",
            "Stack.setFrameRate(-1);",
        ):
            with self.subTest(text=text), self.assertRaisesRegex(ValueError, "Line"):
                ijm.job({"source": text, "image": image})
        with self.assertRaises(ValueError):
            ijm.read("w=getWidth();run('Measure');")
        with self.assertRaises(ValueError):
            ijm.job({"source": "setMinAndMax(1,10);", "image": {"rgb": True}})
        self.assertFalse(ijm.record({"display": {"channels": [{"lut": "Red"}]}})["complete"])

    def test_select_a_named_recording_and_change_its_settings(self):
        image = {"shape": dict(x=400, y=300, c=2, z=9, t=1)}
        source = ijm.BOUND_EXAMPLES[0]["text"]
        default = ijm.job(dict(source=source, image=image))
        self.assertEqual(len(default["entries"]), 2)
        self.assertEqual(len(default["recipe"]["steps"]), 9)
        self.assertEqual(default["name"], "Measure a row")
        self.assertEqual([x["type"] for x in default["fields"]], ["number", "choice", "boolean"])
        self.assertEqual(default["recipe"]["steps"][0]["roi"]["type"], "oval")
        inputs = {"Window count": 5, "Shape": "Rectangle", "Keep regions": False}
        revised = ijm.job(dict(source=source, image=image, inputs=inputs))
        self.assertEqual(len(revised["recipe"]["steps"]), 6)
        self.assertEqual(revised["recipe"]["steps"][0]["roi"], dict(x=8, y=118, w=64, h=64, type="rect"))
        self.assertTrue(all(not b["then"] for b in revised["branches"]))
        selected = ijm.job(dict(source=source, image=image, entry=1, inputs={"Plane spacing": 4}))
        self.assertEqual(len(selected["steps"]), 5)
        self.assertEqual(selected["recipe"]["steps"][-1]["position"], dict(c=0, z=8, t=0))
        self.assertGreater(selected["steps"][0]["line"], selected["entries"][1]["line"])
        for item in (default, revised, selected):
            out = ijm.record(item["recipe"])
            self.assertTrue(out["complete"], out)
            self.assertEqual(ijm.read(out["text"])["recipe"], item["recipe"])

    def test_control_types_and_conditions(self):
        text = """
        Dialog.create("Grid");
        Dialog.addNumber("Size", 2, 1, 4, "px");
        Dialog.addString("Prefix", "A");
        Dialog.addCheckboxGroup(1,2,newArray("Short", "Long"),newArray(true,false));
        Dialog.addRadioButtonGroup("Side", newArray("left","right"),1,2,"left");
        Dialog.addChoice("Band",newArray("green","red"),"red");
        Dialog.show();
        band=Dialog.getChoiceIndex();
        side=Dialog.getRadioButton();
        label=Dialog.getString();
        length=Dialog.getNumber();
        a=Dialog.getCheckbox();
        b=Dialog.getCheckbox();
        more=getBoolean("Extra");
        word=getString("Suffix", "test");
        if (a && !b && length>1 && side=="left" && band==1) {
          run("Median...", "radius=&length");
        } else { run("Invert"); }
        if (more || (length>=5 && label!="A")) {run("Measure");}
        """
        r = ijm.read(text)
        self.assertEqual(r["steps"][0]["op"], "filters.median")
        self.assertEqual(len(r["steps"]), 1)
        self.assertEqual(r["fields"][0]["unit"], "px")
        r = ijm.read(text, inputs={"Short": False, "Extra": True, "Side": "right", "Band": "green"})
        self.assertEqual([v["op"] for v in r["steps"]], ["edit.invert", "analyze.measure"])
        r = ijm.read(
            'x=getNumber("Length",1); y=getNumber("Length",2); makeRectangle(x,y,10,10);',
            inputs={"Length": 4, "Length ·": 7},
        )
        self.assertEqual(r["recipe"]["roi"]["y"], 7)
        self.assertEqual(r["recipe"]["roi"]["x"], 4)

    def test_a_recorder_issue_never_returns_a_partial_recipe(self):
        source = ijm.BOUND_EXAMPLES[0]["text"]
        for item in [
            {"inputs": {"Window count": 17}},
            {"inputs": {"Shape": "Square"}},
            {"entry": 2},
            {"inputs": {"missing": 33}},
            {"inputs": {"Keep regions": "y"}},
            {"entry": 1, "inputs": {"Plane spacing": 0}},
        ]:
            with self.subTest(item=item):
                trial = ijm.job(dict(source=source, image={"shape": {"x": 200, "y": 100}}, review=True, **item))
                self.assertIn("issue", trial)
                self.assertNotIn("recipe", trial)
                self.assertEqual(len(trial["entries"]), 2)
                with self.assertRaises(ValueError):
                    ijm.job(dict(source=source, image={"shape": {"x": 200, "y": 100}}, **item))
        for bad in [
            'Dialog.create("X");Dialog.addFile("File","path");Dialog.show();run("Invert");',
            'Dialog.create("X");Dialog.addHelp("url");Dialog.show();run("Measure");',
            'if(getBoolean("Open")){run("Measure");}else{open("file");}',
            'if (true) {run("Measure");} else {',
            'x=Dialog.getNumber();run("Measure");',
            'macro "A"{run("Invert");} run("Measure");',
            'run("Measure"); x=getString("Value","a"); run(x);',
            'x=getNumber("Test",1);' * 33 + 'run("Measure");',
            'macro "A" {run("Measure");}' * 65,
        ]:
            with self.subTest(bad=bad[:60]), self.assertRaises(ValueError):
                ijm.job(dict(source=bad))
        file = 'macro "Unsupported" {open("file");}\nmacro "Independent" {run("Measure");}'
        r = ijm.job(dict(source=file, review=True))
        self.assertNotIn("recipe", r)
        self.assertEqual(len(r["entries"]), 2)
        self.assertEqual(ijm.job(dict(source=file, entry=1))["steps"][0]["line"], 2)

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
