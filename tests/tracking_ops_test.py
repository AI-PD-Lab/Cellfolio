"""Reference trajectories with known speeds, sampling intervals, links, weights and gaps."""

import sys
import unittest
from pathlib import Path
import csv
import io
import xml.etree.ElementTree as ET
import zipfile

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import lab, runtime

runtime()
import tracking_ops, base64
import numpy as np

ids = [12, 19, 30, 31, 43]
changes = [dict(action="add", id=i, x=14.5 + 3 * k, y=13.5 + 4 * k, t=k, r=2) for k, i in enumerate(ids)] + [
    dict(action="link", a=i, b=j) for i, j in zip(ids, ids[1:])
]


def entry(changes):
    return dict(op="tracking.edit_model", params=dict(changes=changes))


def apply(*ops, **kw):
    return lab(*ops, src="timelapse", includeTracks=True, returnPreview=False, **kw)


def file(result):
    return base64.b64decode(result["file"]["bytes"])


def new(i, t, x, y=13.5):
    return dict(action="add", id=i, t=t, x=x, y=y, r=2)


def link(a, b):
    return dict(action="link", a=a, b=b)


def read(xml, **kwargs):
    return dict(op="tracking.load_model", params=dict(xml=xml, **kwargs))


def table(output, name):
    return next(t for t in output["tables"] if t["name"] == name)["rows"]


def measure(**kwargs):
    return dict(op="tracking.motion", params=kwargs)


class Trajectories(unittest.TestCase):
    def test_motion(self):
        result = apply(entry(changes), measure())
        rows = table(result, "Motion by lag")
        self.assertEqual(len(rows), 4)
        for k, r in enumerate(rows, 1):
            self.assertEqual(r[:4], [k, 2 * k, 1, 5 - k])
            self.assertAlmostEqual(r[4], (1.75 * k) ** 2)
            self.assertIsNone(r[6])
        self.assertEqual(result["plots"][0]["series"][0]["points"][0], [2, 3.0625])
        self.assertEqual(
            table(apply(entry(changes), measure(axes="X")), "Motion by lag")[0][4], (3 * 0.35) ** 2
        )

    def test_profiles(self):
        def plot(view, **kw):
            return apply(entry(changes), dict(op="tracking.profiles", params=dict(view=view, **kw)))["plots"][0]

        xy = plot("XY paths")
        self.assertTrue(xy["equal"] and xy["invertY"])
        np.testing.assert_allclose(xy["series"][0]["points"], np.outer(np.arange(5), [1.05, 1.4]))
        speed = plot("Step speed")
        np.testing.assert_allclose(
            speed["series"][0]["points"], np.array([[2 * k, 0.875] for k in range(1, 5)])
        )
        dist = plot("Distance from start")
        self.assertAlmostEqual(dist["series"][0]["points"][-1][1], 7)
        self.assertFalse("colors" in plot("Mean intensity", colors=False))
        history = changes + [new(53, 3, 9), link(30, 53), link(43, 53)]
        series = apply(entry(history), "tracking.profiles")["plots"][0]["series"]
        self.assertEqual(len(series), 2)
        self.assertEqual(sum(len(s["points"]) - 1 for s in series), 6)
        self.assertTrue(series[1]["continueSeries"])

    def test_motion_weight_and_gaps(self):
        edits = changes + [new(50, 0, 9), new(51, 1, 10), new(52, 3, 12), link(50, 51), link(51, 52)]
        steps = [entry(edits), measure(weight="Equal weight per pair")]
        res = apply(*steps)
        rows = table(res, "Motion by lag")
        self.assertEqual(rows[0][:4], [1, 2, 2, 5])
        self.assertAlmostEqual(rows[0][4], (1.75**2 + 0.35**2) / 2)
        self.assertAlmostEqual(rows[0][5], (4 * 1.75**2 + 0.35**2) / 5)
        self.assertEqual(rows[1][3], 4)
        self.assertAlmostEqual(res["plots"][0]["series"][0]["points"][0][1], rows[0][5])
        checked = apply(steps[0], measure(gaps="Exclude pairs crossing gaps"))
        self.assertEqual(table(checked, "Motion by lag")[1][3], 3)

    def test_edit_lineage(self):
        steps = changes + [
            new(53, 3, 9),
            link(30, 53),
            link(43, 53),
            dict(action="style", id=19, name="One", color="#ef5350"),
        ]
        out = apply(entry(steps), export="trackmate")
        tr = out["tracking"]["tracks"][0]
        self.assertEqual(tr["name"], "One")
        self.assertEqual(tr["summary"]["N splits"], 1)
        self.assertEqual(tr["summary"]["N merges"], 1)
        root = ET.fromstring(file(out))
        self.assertEqual(root.find("Settings/ImageData").get("folder"), "")
        self.assertEqual(root.find("Settings/ImageData").get("filename"), "image.tif")
        self.assertEqual(len(root.findall(".//Track/Edge")), 6)
        self.assertAlmostEqual(float(root.find(".//Spot").get("POSITION_X")), 14 * 0.35)
        again = apply(read(file(out).decode()))
        other = again["tracking"]["tracks"][0]
        self.assertEqual(set(map(tuple, tr["edges"])), set(map(tuple, other["edges"])))
        self.assertEqual((tr["color"], tr["name"]), (other["color"], other["name"]))
        np.testing.assert_allclose(
            sorted([p["id"], p["x"], p["y"]] for p in out["tracking"]["spots"]),
            sorted([p["id"], p["x"], p["y"]] for p in again["tracking"]["spots"]),
        )
        with self.assertRaisesRegex(ValueError, "linear track"):
            apply(entry(steps), measure())

    def test_manual_corrections(self):
        fix = [
            dict(action="move", id=12, x=5.5, r=1.5),
            dict(action="unlink", a=30, b=19),
            dict(action="delete", id=31),
            link(43, 30),
        ]
        out = apply(entry(changes), entry(fix))
        self.assertEqual(len(out["tracking"]["tracks"]), 2)
        self.assertEqual(out["tracking"]["tracks"][0]["spots"], [12, 19])
        self.assertEqual(out["tracking"]["tracks"][1]["spots"], [30, 43])
        first = out["tracking"]["spots"][0]
        self.assertEqual([first["x"], first["r"]], [5.5, 1.5])
        self.assertTrue(np.isfinite(first["intensity"]))

    def test_unlinked(self):
        result = apply(entry(changes + [new(99, 1, 6)]), export="trackmate")
        self.assertEqual(len(result["tracking"]["tracks"]), 2)
        loaded = apply(read(file(result).decode()))
        self.assertEqual(len(loaded["tracking"]["tracks"]), 2)
        self.assertEqual(loaded["tracking"]["tracks"][1]["spots"], [99])

    def test_model_and_features(self):
        out = apply("tracking.track", export="trackmate")
        a = out["tracking"]
        self.assertGreater(len(a["tracks"]), 10)
        value = file(out).decode()
        b = apply(read(value), export="track_features")
        self.assertEqual(len(a["spots"]), len(b["tracking"]["spots"]))
        with zipfile.ZipFile(io.BytesIO(file(b))) as z:
            self.assertEqual(set(z.namelist()), {"tracks.csv", "edges.csv", "spots.csv", "units.json"})
            self.assertEqual(len(z.read("spots.csv").splitlines()) - 1, len(a["spots"]))
            self.assertEqual(
                len(z.read("edges.csv").splitlines()) - 1, sum(len(t["edges"]) for t in a["tracks"])
            )
        c = apply(read(value), export="tracks_csv")
        rows = list(csv.DictReader(io.StringIO(file(c).decode())))
        self.assertEqual(len(rows), len(a["spots"]))
        self.assertIn("MEAN_INTENSITY_CH1", rows[0])
        root = ET.fromstring(value)
        root.find("Model/FilteredTracks").clear()
        self.assertFalse(apply(read(ET.tostring(root, encoding="unicode")))["tracking"]["tracks"])
        self.assertEqual(
            len(apply(read(ET.tostring(root, encoding="unicode"), only_filtered=False))["tracking"]["tracks"]),
            len(a["tracks"]),
        )

    def test_export_name(self):
        result = apply(entry(changes + [dict(action="style", id=12, name="=A1")]), export="track_features")
        with zipfile.ZipFile(io.BytesIO(file(result))) as z:
            self.assertIn(b"'=A1", z.read("tracks.csv"))

    def test_review(self):
        res = apply("tracking.track")
        pts = res["tracking"]["spots"]
        i = pts[0]["id"]
        changed = apply("tracking.track", entry([dict(action="move", id=i, x=30.5)]))
        self.assertEqual(next(p["x"] for p in changed["tracking"]["spots"] if p["id"] == i), 30.5)
        self.assertEqual(len(changed["tracking"]["spots"]), len(pts))
        self.assertEqual(len(changed["tracking"]["tracks"]), len(res["tracking"]["tracks"]))

    def test_arguments(self):
        for tag in [
            read("<!DOCTYPE Model><Model/>"),
            read("<Model/>"),
            read('<Model><SpotsInFrame><Spot ID="0" POSITION_X="nan"/></SpotsInFrame></Model>'),
            entry([new(1, 0, 2), new(2, 0, 3), link(1, 2)]),
            entry([new(1, 0, 3), new(1, 2, 4)]),
            entry([new(2, 10000, 1)]),
            entry([new(0, 0, 1), dict(action="style", id=0, color="red")]),
            entry([new(1, 0, 7), link(1, 9)]),
            entry(changes + [dict(action="move", id=19, t=2)]),
            entry([{"action": "add", "path": "/tmp/path"}]),
        ]:
            with self.assertRaises(ValueError):
                apply(tag)


if __name__ == "__main__":
    unittest.main()
