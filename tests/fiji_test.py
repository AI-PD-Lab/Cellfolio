"""Roundtrip checks against the optional installed ImageJ and Fiji libraries."""

from pathlib import Path
import base64, io, os, sys, unittest
import numpy as np
from numpy.testing import assert_allclose as close, assert_array_equal as equal
import tifffile

sys.path.insert(0, str(Path(__file__).parent))
from images_test import lab, tiff, image_catalog, runtime
import ij_runtime as ij


def data(*steps, src):
    r = lab(*steps, src=src, returnPreview=False, export="tiff")
    return tifffile.imread(io.BytesIO(base64.b64decode(r["file"]["bytes"])))


class Protocol(unittest.TestCase):
    def test_only_reviewed_adapters(self):
        meta = image_catalog()
        cmds = [v for v in meta["commands"] if v["id"].startswith("fiji.")]
        self.assertGreaterEqual(len(cmds), 30)
        for v in cmds:
            self.assertEqual(v["source"], "Fiji")
            self.assertIn(v["component"], meta["fiji"]["components"])
            self.assertEqual(not v["unavailable"], meta["fiji"]["components"][v["component"]])
        for step in (
            {"op": "fiji.measure", "params": {"file": "other.tif"}},
            {"op": "fiji.script"},
            {"op": "fiji.gaussian", "params": {"sigma_x": 512}},
            {"op": "fiji.kernel", "params": {"kernel": "1 1;2 3"}},
        ):
            with self.assertRaises(ValueError):
                lab(step, returnPreview=False)

    def test_adapter_allowlist(self):
        root = ij.workspace().parent.resolve()
        self.assertFalse(ij.fixed_launch(("java", ["java"], str(ij.workspace()), {}), root))
        if not ij.status()["available"]:
            return
        command = ij.command(ij.BASE)
        args = [command[0], command, str(ij.workspace()), ij.environment()]
        self.assertTrue(ij.fixed_launch(args, root))
        for index, bad in [
            (0, "java"),
            (1, command + ["other"]),
            (2, str(root)),
            (3, {**ij.environment(), "CLASSPATH": "other"}),
        ]:
            altered = args.copy()
            altered[index] = bad
            self.assertFalse(ij.fixed_launch(altered, root))
        self.assertFalse(ij.fixed_launch(args, root / "different"))


@unittest.skipUnless(ij.status()["available"], "Install Fiji to run headless ImageJ tests")
class Native(unittest.TestCase):
    def test_measure_and_mask(self):
        v = np.arange(128, dtype=np.uint16).reshape(8, 16) + 34000
        roi = {"type": "rect", "x": 2, "y": 1, "w": 6, "h": 4}
        result = lab(
            dict(op="fiji.measure", roi=roi, calibration=dict(pixel_width=2, pixel_height=3, unit="µm")),
            src=[tiff(v)],
            returnPreview=False,
        )
        self.assertIn("ImageJ", result["engine"])
        t = result["tables"][0]
        obj = dict(zip(t["headers"], t["rows"][0]))
        region = v[1:5, 2:8]
        close(
            [obj[k] for k in ("Mean", "Area", "X", "Y", "Min", "Max", "StdDev")],
            [np.mean(region), 144, 10, 9, np.min(region), np.max(region), np.std(region, ddof=1)],
        )
        self.assertEqual(obj["Length unit"], "µm")

    def test_one_plane_and_clip(self):
        v = np.zeros((3, 2, 31, 37), dtype="u2")
        v[:, :, 16, 16] = 40000
        step = dict(
            op="fiji.gaussian",
            params=dict(sigma_x=1.5, sigma_y=1.5),
            scope="plane",
            position={"z": 1, "c": 1},
            roi={"type": "rect", "x": 16, "y": 8, "w": 12, "h": 18},
        )
        result = data(step, src=[tiff(v, "ZCYX")])
        self.assertEqual(result.dtype, v.dtype)
        equal(result[0], v[0])
        equal(result[2], v[2])
        equal(result[:, 0], v[:, 0])
        equal(result[:, :, :, :16], v[:, :, :, :16])
        self.assertLess(result[1, 1, 16, 16], 40000)
        self.assertGreater(result[1, 1, 16, 17], 0)
        again = data({**step, "roi": None}, src=[tiff(v, "ZCYX")])
        self.assertGreater(again[1, 1, 16, 15], 0)
        close(again[1, 1].astype(float).sum(), 40000, atol=25)

    def test_multichannel_projection(self):
        v = np.random.default_rng(42).integers(0, 60000, size=(2, 4, 3, 12, 16), dtype="u2")
        src = [tiff(v, "TZCYX")]
        for name, fn in [
            ("Maximum", np.max),
            ("Minimum", np.min),
            ("Sum", np.sum),
            ("Standard deviation", lambda x, axis: np.std(x, axis=axis, ddof=1)),
        ]:
            with self.subTest(method=name):
                z = data({"op": "fiji.projection", "params": {"method": name}}, src=src)
                close(z, fn(v, axis=1), rtol=3e-6)

    def test_binary_and_particle_tables(self):
        v = np.zeros((36, 52), dtype=np.uint8)
        v[2:10, 2:13] = 255
        v[25:30, 26:38] = 255
        raw = lab("fiji.particles", src=[tiff(v)], returnPreview=False)
        t = raw["tables"][0]
        area = t["headers"].index("Area")
        equal(sorted(row[area] for row in t["rows"]), [60, 88])
        mask = data("fiji.morphology", src=[tiff(v)])
        self.assertEqual(np.count_nonzero(mask), 6 * 9 + 3 * 10)
        d = data("fiji.edm", src=[tiff(v)])
        from scipy.ndimage import distance_transform_edt

        equal(d, distance_transform_edt(v))
        with self.assertRaises(ValueError):
            lab("fiji.edm", src=[tiff(v // 2)])

    def test_threshold_report(self):
        v = np.repeat(np.arange(16, dtype=np.uint8), 16).reshape(16, 16) * 14
        roi = dict(type="rect", x=5, y=6, w=7, h=8)
        step = dict(op="fiji.auto_threshold", roi=roi, params=dict(method="Otsu"))
        out = lab(step, src=[tiff(v)], returnPreview=False)
        mask = data(step, src=[tiff(v)])
        lo, hi, pixels = out["tables"][0]["rows"][0][-3:]
        equal(np.count_nonzero(mask), pixels)
        equal(mask[6:14, 5:12] > 0, (v[6:14, 5:12] >= lo) & (v[6:14, 5:12] <= hi))
        equal(mask[:, :5], np.zeros((16, 5)))
        self.assertGreater(pixels, 0)
        self.assertLess(pixels, 56)

    def test_float_kernel_and_volumes(self):
        v = np.arange(2000, dtype="f4").reshape(5, 20, 20) / 70.0
        source = [tiff(v, "ZYX")]
        z = data(dict(op="fiji.kernel", params=dict(kernel="0 0 0;0 2 0;0 0 0", normalize=False)), src=source)
        close(z, 2 * v, atol=1e-6)
        g = data("fiji.gaussian3d", src=source)
        self.assertGreater(g[0, 10, 10], v[0, 10, 10])
        self.assertLess(g[-1, 10, 10], v[-1, 10, 10])
        close(g[2, 10, 10], v[2, 10, 10], rtol=1e-5)
        self.assertEqual(g.dtype, v.dtype)

    @unittest.skipUnless(
        os.environ.get("CELLFOLIO_FIJI_ALL"), "Set CELLFOLIO_FIJI_ALL to exercise every installed adapter"
    )
    def test_all_steps(self):
        a = np.zeros((80, 80), dtype="u1")
        a[16:45, 8:26] = 150
        a[25:43, 27:46] = 255
        a[40:48, 35:60] = 189
        a[57:76, 65:77] = 67
        binary = {"edm", "ultimate", "morphology", "outline", "skeleton", "watershed", "particles"}
        for item in image_catalog()["commands"]:
            if item["source"] != "Fiji" or item["unavailable"]:
                continue
            d = item["id"]
            k = d.split(".")[1]
            vol = not item["scope_param"]
            pixels = (
                np.stack([a // 4, a // 2, a, a // 2, a // 4])
                if vol
                else (a > 0).astype("u1") * 255
                if k in binary
                else a
            )
            with self.subTest(command=d):
                r = lab(d, src=[tiff(pixels, "ZYX" if vol else "YX")], returnPreview=False)
                self.assertEqual(r["history"][0]["engine"], "ImageJ")
                self.assertAlmostEqual(r["histogram"]["n"], 80 * 80)
                self.assertTrue(r["history"][0]["version"])
                if k in ("local", "auto_threshold", "morphology", "skeleton"):
                    self.assertEqual(r["histogram"]["min"], 0)
                    self.assertEqual(r["histogram"]["max"], 255)


if __name__ == "__main__":
    unittest.main()
