"""An adaptive recording must see the same local planes as the recipe it produces."""

from pathlib import Path
import sys
import unittest
import numpy as np

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import runtime, image_job, tiff

runtime()
import ijm


def query(code, pixels, axes="YX", **kwargs):
    return ijm.job({"source": code, "sources": [tiff(pixels, axes)], **kwargs})


def limits(out):
    channel = out["recipe"]["display"]["channels"][-1]
    return [channel["min"], channel["max"]]


class PixelReader(unittest.TestCase):
    def setUp(self):
        self.data = np.arange(100, dtype=np.uint16).reshape(10, 10)

    def test_selected_physical_area_and_raw_pixels(self):
        code = """setVoxelSize(0.5, 0.25, 1, "um");
        makeRectangle(2,1,6,8);
        getStatistics(a,m,low,high,s,hist);
        getRawStatistics(n,m2,lo2,hi2,s2,raw);
        if (n==48 && a==6 && hist.length==256 && raw.length==88 && raw[87]==1 && raw[11]==0) {
            setMinAndMax(m-s, m2+s2);
        }"""
        r = query(code, self.data)
        v = self.data[1:9, 2:8]
        s = v.std(ddof=1)
        np.testing.assert_allclose(limits(r), [v.mean() - s, v.mean() + s])
        self.assertEqual(r["reads"][0]["area"], 6)
        self.assertEqual(r["reads"][1]["pixels"], 48)
        self.assertEqual([x["line"] for x in r["reads"]], [3, 4])
        self.assertNotIn("histogram", r["reads"][0])
        self.assertNotIn("sources", r)

    def test_bin_ranges_and_large_raw_16_bit_histogram(self):
        code = """getHistogram(x,y,4);
        getHistogram(0,bins,65536);
        if (bins.length==65536 && bins[99]==1 && bins[101]==0 && y[2]==25) {
            setMinAndMax(x[1],x[3]);
        }"""
        np.testing.assert_allclose(limits(query(code, self.data)), [24.75, 74.25])
        v = self.data.astype(np.uint8)
        out = query("getHistogram(x,y,256);setMinAndMax(y[100],x[99]+y[0]);", v)
        self.assertEqual(limits(out), [0, 100])
        # Every block uses one bin scale, rather than a new scale for every block.
        r = query(
            "getHistogram(x,y,4,0,100);setMinAndMax(y[0],y[3]);",
            np.array([0] * 140000 + [90] * 150000, dtype=np.float32).reshape(500, 580),
        )
        self.assertEqual(limits(r), [140000, 150000])

    def test_plane_switch_bilinear_pixel_and_profile(self):
        data = np.stack([self.data, self.data + 100, self.data + 200])
        code = """Stack.setSlice(2);
        a=getPixel(2.5,3.5);
        b=getPixel(3);
        makeLine(2,2,7,2);
        p=getProfile();
        setSlice(3);
        if (p[0]==122 && p[5]==127 && b==103 && bitDepth==16) {
           setMinAndMax(a, getValue(4,3));
        }"""
        r = query(code, data, "ZYX")
        self.assertEqual(limits(r), [137.5, 234])
        self.assertEqual([x["z"] for x in r["reads"]], [2, 2, 2, 3, 3])
        self.assertEqual(r["reads"][2]["samples"], 6)
        r = query("makeRectangle(1,1,4,4);a=getProfile();setMinAndMax(a[0],a[3]);", self.data)
        self.assertEqual(limits(r), [26, 29])

    def test_float_missing_and_empty_pixels(self):
        x = self.data.astype(np.float32)
        x[0, 0] = np.nan
        r = query("getRawStatistics(n,m,lo,hi,s,h);setMinAndMax(m, n);", x)
        self.assertEqual(limits(r), [50, 99])
        self.assertEqual(r["reads"][0]["bins"], 256)
        self.assertTrue(any("missing" in s for s in r["notes"]))
        with self.assertRaisesRegex(ValueError, "Line 1"):
            query("a=getPixel(0,0);setThreshold(a,1);", x)

    def test_after_processing_is_private_and_matches_native_table(self):
        code = """run("Gaussian Blur...", "sigma=2");
        getStatistics(a,m,lo,hi,sd,hist);
        setThreshold(m,hi);
        getThreshold(low,high);
        run("Convert to Mask");
        getRawStatistics(n,rawMean);
        run("Measure");
        table=getResult("Mean", nResults-1);
        setMinAndMax(low,table);"""
        for prefer in [False, True]:
            req = {
                "sources": [tiff(self.data)],
                "recording": {"source": code, "preferFiji": prefer},
                "returnPreview": False,
            }
            before = image_job({**req, "checkRecording": True})
            self.assertEqual(before["history"], [])
            self.assertEqual(before["tables"], [])
            actual = image_job(req)
            self.assertEqual(before["recording"], actual["recording"])
            seen = actual["recording"]["reads"]
            self.assertEqual([v["after"] for v in seen], [1, 2, 3, 4, 4])
            self.assertAlmostEqual(seen[0]["mean"], 49.5, places=1)
            self.assertGreater(seen[0]["min"], 0)
            self.assertEqual(seen[-1]["value"], actual["tables"][0]["rows"][0][2])
            self.assertEqual(seen[2]["mean"], 127.5)
            self.assertEqual(seen[2]["mean"], seen[-1]["value"])
            self.assertEqual(actual["history"][0]["op"], "fiji.gaussian" if prefer else "filters.gaussian")

    def test_crop_and_series_never_replay_edits_twice(self):
        r = query(
            """makeRectangle(2,2,4,4); run("Crop");
        x=getWidth(); y=getHeight();
        for(i=0;i<3;i++){
            run("Add...", "value=1");
            a=getPixel(0,0);
        }
        setMinAndMax(x+y,a);""",
            self.data,
        )
        self.assertEqual(limits(r), [8, 25])
        self.assertEqual([x["value"] for x in r["reads"]], [23, 24, 25])
        self.assertEqual(len(r["recipe"]["steps"]), 4)

    def test_base_recipe_supplies_its_table_active_region_and_rendering_is_excluded(self):
        seed = {
            "steps": [{"op": "analyze.measure", "roi": dict(type="rect", x=0, y=0, w=4, h=4, name="First")}],
            "roi": dict(type="rect", x=6, y=6, w=4, h=4, name="Second"),
            "display": {"channels": [{"min": 10, "max": 30}]},
        }
        r = query(
            """getRawStatistics(n,second);x=getResult("Mean");k=getResultString("Label",0);
        if (k=="First" && nResults==1 && n==16){setMinAndMax(x,second);}""",
            self.data,
            baseRecipe=seed,
        )
        self.assertEqual(limits(r), [16.5, 82.5])
        self.assertFalse(r["recipe"]["steps"])

    def test_issues_never_return_partial_plans_or_untrusted_reads(self):
        code = 'getRawStatistics(n,m);run("Measure");'
        need = ijm.job({"source": code, "review": True})
        self.assertTrue(need["needsPixels"])
        self.assertNotIn("recipe", need)
        for text in (
            'w=getPixel(-1,0);run("Measure");',
            'getStatistics(a,b,b);run("Measure");',
            'getHistogram(x,y,65537);run("Measure");',
            'getHistogram(x,y,1,1,0);run("Measure");',
            'run("Measure");x=getResult("NotAColumn");',
            'run("Add Noise");getStatistics(a,b);run("Measure");',
            'getRawStatistics(n,m);eval("anything");',
            'x=getValue("user.name");run("Measure");',
            'run("Measure");run("Clear Results");x=getResult("Mean");',
        ):
            with self.subTest(text=text):
                r = query(text, self.data, review=True)
                self.assertIn("Line 1", r["issue"])
                for key in ("reads", "recipe", "needsPixels"):
                    self.assertNotIn(key, r)
        with self.assertRaises(ValueError):
            query(code, self.data, image={"shape": {"x": 10, "y": 10}})
        with self.assertRaises(ValueError):
            ijm.job({"source": code, "baseRecipe": {"steps": []}})

    def test_all_new_examples_are_reproducible(self):
        for ex in ijm.PIXEL_EXAMPLES:
            for src in ("spots", "stack"):
                with self.subTest(example=ex["name"], src=src):
                    spec = {"sources": [{"sample": src}]}
                    plan = ijm.job({**spec, "source": ex["text"]})
                    actual = image_job({**spec, "recording": {"source": ex["text"]}, "returnPreview": False})
                    repeat = image_job({**spec, "recipe": plan["recipe"], "returnPreview": False})
                    self.assertEqual(actual["tables"], repeat["tables"])
                    self.assertEqual(actual["recording"]["reads"], plan["reads"])
                    self.assertEqual(actual["recording"]["recipe"], plan["recipe"])


if __name__ == "__main__":
    unittest.main()
