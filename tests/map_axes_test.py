"""Independent coordinate checks on generated maps and image edits."""

from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from images import image_job

line = dict(type="line", x1=25.5, y1=47.5, x2=125.5, y2=47.5, width=1)


def run(sample, *steps, **extra):
    result = image_job(dict(sources=[dict(sample=sample)], recipe=dict(steps=list(steps), **extra)))
    return result["images"][result["image"]]


def step(op, **params):
    return dict(op=op, params=params)


class Coordinates(unittest.TestCase):
    def test_distance_time_scans_are_independently_calibrated(self):
        for flip in (False, True):
            img = run(
                "motion",
                {**step("scan.map", axis="Time", first=2, last=40, every=2, transpose=flip), "roi": line},
            )
            axes = img["scanAxes"]
            time, along = ("x", "y") if flip else ("y", "x")
            self.assertEqual(axes[time]["unit"], "s")
            self.assertAlmostEqual(axes[time]["step"], 1)
            # The second frame starts half a second after frame one.
            self.assertAlmostEqual(axes[time]["start"], 0.5)
            self.assertEqual(axes[along]["unit"], "µm")
            self.assertAlmostEqual(axes[along]["step"] * (axes[along]["count"] - 1), 20)
            self.assertEqual(img["calibration"]["unit"], "pixel")

    def test_tracking_separates_time_and_depth(self):
        for axis in ("T", "Z"):
            img = run(
                "timelapse" if axis == "T" else "stack", {**step("tracking.kymograph", axis=axis), "roi": line}
            )
            axes = img["scanAxes"]
            self.assertEqual(axes["x"]["unit"], "µm")
            self.assertEqual(axes["y"]["unit"], "sec" if axis == "T" else "µm")
            self.assertEqual(img["calibration"]["unit"], "pixel" if axis == "T" else "µm")
            if axis == "T":
                self.assertEqual(axes["y"]["step"], 2)
                self.assertEqual(img["calibration"]["pixel_height"], 1)
        img = run(
            "timelapse", {**step("tracking.kymograph"), "roi": line, "calibration": {"frame_interval": 0}}
        )
        self.assertEqual(img["scanAxes"]["y"]["unit"], "frame")
        self.assertEqual(img["scanAxes"]["y"]["step"], 1)

    def test_polar_scales_respect_spacing_and_angle(self):
        for scaling in ("linear", "log"):
            for height in (1, 2):
                out = run(
                    "spots",
                    {
                        **step("image.warp_polar", radius=120, radii=100, angles=180, scaling=scaling),
                        "calibration": dict(pixel_width=1, pixel_height=height, unit="nm"),
                    },
                )
                x, y = out["scanAxes"]["x"], out["scanAxes"]["y"]
                self.assertEqual(out["calibration"]["unit"], "pixel")
                self.assertEqual(y["unit"], "°")
                self.assertEqual(y["step"], 2)
                self.assertEqual(x["unit"], "nm" if scaling == "linear" and height == 1 else "pixel")
                self.assertAlmostEqual(x["step"], 1.2 if scaling == "linear" else 1)

    def test_coordinates_follow_crop_flip_resize_and_rotation(self):
        polar = step("image.warp_polar", radius=120, radii=100, angles=180)
        crop = dict(op="image.crop", roi=dict(type="rect", x=5, y=7, w=80, h=50))
        im = run("spots", polar, crop, step("image.flip_v"), step("image.rotate90", direction="Left"))
        a = im["scanAxes"]
        self.assertEqual(a["x"]["start"], 112)
        self.assertEqual(a["x"]["step"], -2)
        self.assertEqual(a["x"]["count"], 50)
        self.assertEqual(a["y"]["count"], 80)
        self.assertEqual(a["y"]["unit"], "µm")
        im = run("spots", polar, step("image.scale", x_scale=2, y_scale=1.5))
        self.assertAlmostEqual(im["scanAxes"]["y"]["count"] * im["scanAxes"]["y"]["step"], 360)
        self.assertAlmostEqual(im["scanAxes"]["x"]["count"] * im["scanAxes"]["x"]["step"], 42)
        self.assertNotIn("scanAxes", run("spots", polar, step("image.rotate", angle=25)))
        self.assertNotIn("scanAxes", run("spots", polar, calibration=dict(unit="mm")))
        self.assertNotIn("scanAxes", run("spots", polar, image=0))
        self.assertEqual(run("spots", polar, step("process.smooth"))["scanAxes"]["y"]["unit"], "°")


if __name__ == "__main__":
    unittest.main()
