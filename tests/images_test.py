"""Scientific image checks, independent of Electron and of the user's Lumen session."""

import base64
import io
import json
from pathlib import Path
import sys
import unittest

import numpy as np
from PIL import Image
import tifffile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from images import image_job, image_catalog, runtime, params_for, REVIEWED
from image_files import decode, encode_tiff, EXAMPLES


def lab(*steps, src="spots", settings=None, **args):
    return image_job(
        {
            "sources": [{"sample": src}] if isinstance(src, str) else src,
            "recipe": {"steps": [{"op": s} if isinstance(s, str) else s for s in steps], **(settings or {})},
            **args,
        }
    )


def tiff(data, axes="YX"):
    buffer = io.BytesIO()
    tifffile.imwrite(buffer, data, photometric="minisblack", metadata={"axes": axes}, ome=True)
    return dict(name="Image.ome.tif", bytes=base64.b64encode(buffer.getvalue()).decode())


class Images(unittest.TestCase):
    def test_commands(self):
        meta = image_catalog()
        self.assertEqual(set(d["id"] for d in meta["commands"]), REVIEWED)
        self.assertGreaterEqual(len(meta["luts"]), 50)
        self.assertNotIn("LUMEN_PLUGINS", __import__("os").environ)
        json.dumps(meta, allow_nan=False)
        from lumen.core.session import Session

        session = Session()
        session.add_image(decode({"sample": "spots"}, [])[0])
        for key, op in runtime()[1].items():
            with self.subTest(op=key):
                params = {p.name: p.default for p in op.params if p.default is not None}
                if key == "edit.paint_stroke":
                    params["points"] = "[[1,2],[5,4]]"
                params_for(op, params, session)

    def test_ome_roundtrip(self):
        runtime()
        for key in EXAMPLES:
            with self.subTest(sample=key):
                original, _ = decode({"sample": key}, [])
                restored, _ = decode({"name": "result.ome.tif", "bytes": encode_tiff(original)}, [])
                np.testing.assert_array_equal(original.data, restored.data)
                self.assertEqual(original.calibration.pixel_width, restored.calibration.pixel_width)
                self.assertEqual(original.calibration.frame_interval, restored.calibration.frame_interval)
                self.assertEqual(original.data.dtype, restored.data.dtype)

    def test_particles_threshold_and_measurement(self):
        result = lab("threshold.compute", "threshold.apply", "analyze.particles")
        self.assertEqual(result["regionCount"], 30)
        self.assertEqual(len(result["tables"][0]["rows"]), 30)
        self.assertEqual(result["tables"][1]["rows"][0][1], 30)
        self.assertIsNone(result["threshold"])
        self.assertTrue(result["preview"].startswith("data:image/png;base64,"))
        self.assertTrue(lab("threshold.compute", thresholdPreview=True)["thresholdPreview"])
        self.assertNotIn("thresholdPreview", lab("threshold.compute", thresholdPreview=True, export="png"))

    def test_crop_histogram_profile_and_region(self):
        raw = np.arange(100, dtype=np.uint16).reshape(10, 10)
        select = dict(type="rect", x=2, y=3, w=3, h=4)
        src = [tiff(raw)]
        out = lab(
            {
                "op": "analyze.measure",
                "roi": select,
                "calibration": {"pixel_width": 2, "pixel_height": 3, "unit": "µm"},
            },
            "analyze.plot_profile",
            "image.crop",
            "analyze.histogram",
            src=src,
            export="tiff",
        )
        data = tifffile.imread(io.BytesIO(base64.b64decode(out["file"]["bytes"])))
        np.testing.assert_array_equal(data, raw[3:7, 2:5])
        self.assertIsNone(out["region"])
        profiles, hist, measure = out["tables"]
        np.testing.assert_allclose(measure["rows"][0][1:], [72, 48, 32, 64])
        np.testing.assert_allclose(profiles["rows"], [[0, 47], [2, 48], [4, 49]])
        self.assertEqual(sum(r[2] for r in hist["rows"]), 12)
        self.assertEqual(out["plots"][0]["series"][0]["shape"], "line")
        self.assertEqual(out["plots"][1]["series"][0]["shape"], "hist")
        self.assertEqual(out["histogram"]["n"], 12)
        self.assertEqual(out["histogram"]["max"], 64)

    def test_scope_and_visibility(self):
        raw = np.arange(600, dtype=np.uint16).reshape(2, 3, 10, 10)
        src = [tiff(raw, "ZCYX")]
        expected = raw.copy()
        expected[1, 2] += 5
        out = lab(
            {"op": "math.add", "scope": "plane", "position": {"z": 1, "c": 2}, "params": {"value": 5}},
            src=src,
            settings={
                "display": {
                    "channels": [{"visible": False}, {"lut": "Magenta", "inverted": True}, {"gamma": 0.9}]
                }
            },
            export="tiff",
            probe=[[1, 1]],
        )
        data = tifffile.imread(io.BytesIO(base64.b64decode(out["file"]["bytes"])))
        np.testing.assert_array_equal(data, expected)
        self.assertEqual(out["pixels"][0], [1, 1, 311, 411, 516])
        self.assertFalse(out["images"][0]["display"]["channels"][0]["visible"])
        res = lab("stacks.z_project", src=src, export="tiff", returnPreview=False)
        self.assertEqual(res["image"], 1)
        np.testing.assert_array_equal(
            tifffile.imread(io.BytesIO(base64.b64decode(res["file"]["bytes"]))), raw.max(axis=0)
        )
        data = np.zeros((20, 20), dtype=np.uint16)
        calc = lab(
            {"op": "process.calculator", "params": {"operation": "Add", "image1": 0, "image2": 1}},
            src=[tiff(data + 2), tiff(data + 5)],
            probe=[[9, 8]],
        )
        self.assertEqual(calc["pixels"], [[9, 8, 7]])

    def test_transparency_and_immutability(self):
        data = np.full((45, 34, 4), 255, "u1")
        data[:8, :, 3] = 50
        buf = io.BytesIO()
        Image.fromarray(data).save(buf, format="PNG")
        source = dict(name="transparent.png", bytes=base64.b64encode(buf.getvalue()).decode())
        res = lab(
            "edit.invert",
            src=[source],
            settings=dict(cutout="inside", roi=dict(type="rect", x=1, y=1, w=12, h=12)),
        )
        png = Image.open(io.BytesIO(base64.b64decode(res["preview"].split(",")[-1])))
        self.assertEqual(png.getpixel((4, 4)), (0, 0, 0, 50))
        self.assertEqual(png.getpixel((20, 20))[3], 0)
        self.assertEqual(lab(src=[source], probe=[[4, 4]])["pixels"], [[4, 4, 255, 255, 255]])

    def test_plane_regions_and_scale_units(self):
        plan = dict(
            position={"z": 4},
            rois=[
                dict(type="rect", x=5, y=10, w=40, h=50, position={"z": 3}, name="First"),
                dict(type="oval", x=160, y=150, w=30, h=30, name="Second"),
            ],
        )
        result = lab(src="stack", settings=plan)
        self.assertEqual([r["position"]["z"] for r in result["regions"]], [3, 4])
        replay = lab(
            {"op": "filters.gaussian", **plan},
            src="stack",
            settings=dict(rois=[dict(regionIndex=1, name="Renamed")], regionIndex=0),
        )
        self.assertEqual(replay["region"]["name"], "Renamed")
        self.assertEqual(replay["region"]["position"]["z"], 4)
        overlay = lab("stacks.z_project", "overlay.scale_bar", src="stack")
        self.assertIn("µm", overlay["history"][-1]["message"])
        from lumen.core.overlay_render import _font

        self.assertNotEqual(bytes(_font(18).getmask("µ")), bytes(_font(18).getmask("�")))

    def test_reproducible_noise(self):
        factory = np.random.default_rng
        source = [tiff(np.ones((2, 32, 32), dtype=np.uint8) * 125, "ZYX")]

        def noise(seed):
            output = lab(
                dict(op="noise.add_specified", seed=seed), src=source, export="tiff", returnPreview=False
            )
            return tifffile.imread(io.BytesIO(base64.b64decode(output["file"]["bytes"])))

        first = noise(12)
        np.testing.assert_array_equal(first, noise(12))
        self.assertFalse(np.array_equal(first[0], first[1]))
        self.assertFalse(np.array_equal(first, noise(13)))
        self.assertIs(np.random.default_rng, factory)

    def test_denials(self):
        for op in (
            "script.run_ij_macro",
            "file.open_url",
            "math.expression",
            "plugins.install_from",
            "segment.load_classifier",
            "registration.align_folder",
            "batch.process_folder",
            "tracking.export_tracks",
            "file.revert",
            "help.check_updates",
            "edit.paste",
            "__proto__",
        ):
            with self.subTest(op=op), self.assertRaises(ValueError):
                lab(op)
        for step in (
            dict(op="image.crop", roi={"type": "rect", "x": 4000, "w": 1, "h": 3, "y": 1}),
            dict(op="image.scale", params=dict(width=1_000_000_000)),
            dict(op="filters.gaussian", params=dict(sigma=float("inf"))),
            dict(op="math.add", params=dict(path="/tmp/result")),
            dict(op="color.lut", params=dict(lut="../../../any")),
            dict(op="analyze.plot_profile", roi=None),
            dict(op="edit.paint_stroke", params=dict(points="[[0,1000000000]]")),
        ):
            with self.assertRaises(ValueError):
                lab(step)
        with self.assertRaises(ValueError):
            image_job({"sources": [dict(path="/tmp/source.png")]})


if __name__ == "__main__":
    unittest.main()
