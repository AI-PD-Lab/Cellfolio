"""Reference solids, channel order, camera conventions and calibrated slicing."""

import base64
import io
import math
from pathlib import Path
import struct
import sys
import unittest

from PIL import Image
import numpy as np

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import lab, tiff, runtime

runtime()
from volume_mesh import mask_for, mesh
from volume_view import config, geometry, rotation, camera
from image_files import decode


def show(a, kind="volume", **kw):
    opts = dict(channel=0, height=176, axes=False, scaleBar=False, **kw)
    return lab(
        src=[tiff(a, axes="ZYX")],
        export=kind,
        volume=opts,
        settings=dict(display=dict(mode="single", channels=[dict(min=0, max=255, lut="Grays")])),
    )


def bitmap(result):
    return np.asarray(Image.open(io.BytesIO(base64.b64decode(result["preview"].split(",")[1]))))


class Volume(unittest.TestCase):
    def test_isolated_voxel_and_winding(self):
        mask = np.zeros((5, 6, 8), bool)
        mask[2, 2, 4] = True
        vertices, faces, area, solid = mesh(mask, np.ones(3))
        self.assertEqual(len(vertices), 6)
        self.assertEqual(len(faces), 8)
        self.assertAlmostEqual(area, math.sqrt(3))
        self.assertAlmostEqual(solid, 1 / 6)
        center = np.array([4.5, 2.5, 2.5])
        np.testing.assert_allclose(vertices.mean(0), center)
        for a, b, c in vertices[faces]:
            self.assertGreater(np.dot(a - center, np.cross(b - a, c - a)), 0)
        _, _, _, solid = mesh(mask, np.array([2, 4, 5]))
        self.assertAlmostEqual(solid, 40 / 6)

    def test_calibrated_cube_and_formats(self):
        a = np.zeros((14, 32, 28), dtype="u2")
        a[1:12, 3:22, 2:14] = 300
        args = dict(
            src=[tiff(a, axes="ZYX")],
            settings=dict(calibration=dict(pixel_width=0.2, pixel_height=0.4, pixel_depth=1.5, unit="µm")),
        )
        op = dict(op="volume.measure", params=dict(level="Raw value", threshold=300), **args["settings"])
        values = lab(op, **args)["tables"][0]["rows"][0]
        for kind in ("obj", "stl", "ply"):
            result = lab(**args, export=kind, volume=dict(zScale=5, zoom=2, threshold=300))
            obj = result["surface"]
            self.assertEqual(obj["unit"], "µm")
            self.assertEqual(obj["voxels"], 11 * 19 * 12)
            self.assertAlmostEqual(obj["voxelVolume"], 11 * 19 * 12 * 0.2 * 0.4 * 1.5)
            self.assertAlmostEqual(obj["voxelVolume"], values[4])
            self.assertAlmostEqual(obj["meshVolume"], values[5])
            self.assertAlmostEqual(obj["area"], values[6])
            np.testing.assert_allclose(obj["bounds"], [[0.4, 1.2, 1.5], [2.8, 8.8, 18]], atol=1e-6)
            np.testing.assert_allclose(obj["centroid"], [1.6, 5, 9.75])
            blob = base64.b64decode(result["file"]["bytes"])
            if kind == "stl":
                self.assertEqual(struct.unpack_from("<I", blob, 80)[0], obj["triangles"])
                self.assertEqual(len(blob), 84 + 50 * obj["triangles"])
                tri = struct.unpack_from("<12f", blob, 84)
                abc = np.array(tri[3:]).reshape(3, 3)
                normal = np.cross(abc[1] - abc[0], abc[2] - abc[0])
                np.testing.assert_allclose(normal / np.linalg.norm(normal), tri[:3], atol=2e-6)
            elif kind == "ply":
                self.assertTrue(blob.startswith(b"ply\nformat binary_little_endian"))
                rows = blob.split(b"end_header\n", 1)[1]
                self.assertEqual(len(rows), obj["vertices"] * 12 + obj["triangles"] * 13)
            else:
                self.assertEqual(blob.count(b"\nv "), obj["vertices"])
                self.assertEqual(blob.count(b"\nf "), obj["triangles"])

    def test_component_choices_and_edges(self):
        a = np.zeros((7, 13, 13), "u1")
        a[:2, :2, :2] = 255
        a[3, 4, 5] = a[3, 5, 6] = 100
        a[4, 6, 7] = 110
        img = decode(tiff(a, axes="ZYX"), [])[0]
        self.assertEqual(mask_for(img, 0, 0, 100, 2).sum(), 8)
        self.assertEqual(mask_for(img, 0, 0, 100, 1, True, True, 6).sum(), 1)
        self.assertEqual(mask_for(img, 0, 0, 100, 1, True, True, 18).sum(), 2)
        self.assertEqual(mask_for(img, 0, 0, 100, 1, True, True, 26).sum(), 3)
        self.assertEqual(mask_for(img, 0, 0, 100, 2, False, True, 6).sum(), 0)
        self.assertEqual(mask_for(img, 0, 0, 100, 9, True, False, 6).sum(), 0)

    def test_surface_of_sphere(self):
        z, y, x = np.ogrid[-17:18, -31:32, -31:32]
        r = 25
        a = x * x + y * y + 4 * z * z <= r * r
        v, f, area, solid = mesh(a, np.array([1.0, 1.0, 2.0]))
        self.assertAlmostEqual(solid / (4 * math.pi * r**3 / 3), 1, delta=0.01)
        self.assertAlmostEqual(area / (4 * math.pi * r * r), 1, delta=0.15)
        self.assertGreater(len(v), 2000)
        tri = np.sort(np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), axis=1)
        counts = np.unique(tri, axis=0, return_counts=True)[1]
        self.assertTrue((counts == 2).all())

    def test_center_plane_and_peak(self):
        a = np.zeros((5, 21, 21), "u1")
        a[4] = 241
        a[2] = 80
        a[0] = 110
        for mode, expect in [("slice", 80), ("maximum", 241)]:
            view = show(a, mode=mode, azimuth=0, elevation=0, depthFade=0, transparent=True)
            pic = bitmap(view)
            self.assertEqual(pic.shape, (176, 176, 4))
            self.assertEqual(pic[0, 0, 3], 0)
            self.assertAlmostEqual(int(pic[88, 88, 0]) * int(pic[88, 88, 3]) / 255, expect, delta=1)
        view = show(a, mode="slice", azimuth=0, elevation=0, section=0.1)
        self.assertAlmostEqual(int(bitmap(view)[88, 88, 0]), 110, delta=1)

    def test_ortho_planes(self):
        a = np.zeros((12, 24, 32), "u1")
        a[3, 8, 19] = 255
        view = show(a, mode="ortho", x=19, y=8, z=3, crosshair=False, interpolation="nearest")
        pic = bitmap(view)
        self.assertEqual(view["volume"]["position"], dict(x=19, y=8, z=3))
        for panel in view["volume"]["panels"]:
            x, y, w, h = panel["rect"]
            values = {"X": 19.5 / 32, "Y": 8.5 / 24, "Z": 3.5 / 12}
            xk, yk = panel["axes"]
            self.assertEqual(pic[y + int(values[yk] * h), x + int(values[xk] * w), 0], 255)

    def test_named_presentation_and_modes(self):
        a = np.zeros((14, 32, 28), "u2")
        a[1:12, 3:22, 2:14] = 255
        for mode in ("surface", "volume", "slice", "maximum", "depth", "ortho"):
            opts = dict(view="3d", mode=mode, height=140, cutoff=0.3, depthMap="Fire", scaleBar=True)
            placed = lab(src=[tiff(a, axes="ZYX")], settings={"presentation": opts}, export="png", maxSide=105)
            view = lab(src=[tiff(a, axes="ZYX")], volume=opts, export="volume")
            self.assertEqual(placed["preview"], view["preview"])
            self.assertEqual(list(bitmap(view).shape[:2][::-1]), view["volume"]["size"])
            self.assertGreaterEqual(max(view["volume"]["size"]), 139)

    def test_active_channel_and_camera(self):
        img = decode({"sample": "volume"}, [])[0]
        cfg = config(img, dict(azimuth=24, elevation=-71, roll=23))
        r = rotation(cfg)
        np.testing.assert_allclose(r.T @ r, np.eye(3), atol=1e-7)
        self.assertAlmostEqual(np.linalg.det(r), 1.0)
        params = camera(img, cfg, 120, 1)
        center = params["matrix"] @ ((np.array(params["shape"]) - 1) / 2) + params["offset"]
        np.testing.assert_allclose(center, (np.array([img.nz, img.height, img.width]) - 1) / 2)
        s = lab(
            src="volume",
            settings={"position": {"c": 1}},
            export="volume",
            maxSide=105,
            volume=dict(mode="surface", largest=True),
        )
        self.assertEqual(s["volume"]["channels"], [1])
        self.assertGreater(s["volume"]["voxels"], 1000)

    def test_orbit(self):
        import zipfile

        a = np.zeros((8, 32, 28), "u2")
        a[1:4, 3:22, 2:14] = 255
        data = dict(
            src=[tiff(a, axes="ZYX")], volume=dict(mode="maximum"), orbit=dict(axis="roll", frames=4, size=112)
        )
        for kind in ("apng", "gif", "webp", "frames", "sheet"):
            result = lab(export=kind, **data)
            self.assertEqual(result["sequence"]["angles"], [0, 90, 180, 270])
            if kind == "sheet":
                self.assertEqual(bitmap(result).shape, (230, 230, 4))
                continue
            raw = io.BytesIO(base64.b64decode(result["file"]["bytes"]))
            if kind == "frames":
                with zipfile.ZipFile(raw) as files:
                    self.assertIn(b"Roll 270", files.read("index.csv"))
                    self.assertEqual(len(files.namelist()), 5)
            else:
                self.assertEqual(Image.open(raw).n_frames, 4)
        data["orbit"].update(turn=-180, frames=3)
        self.assertEqual(lab(export="sheet", **data)["sequence"]["angles"], [0, -90, -180])
        with self.assertRaises(ValueError):
            lab(**data, export="tiff")

    def test_guards(self):
        for conf in [
            dict(roll=None),
            dict(channel=8),
            dict(background="#fff"),
            dict(file="x"),
            dict(clipFront=0.75, clipBack=0.4),
            dict(mode="invalid"),
            dict(x=600),
            dict(cutoff=-0.5),
        ]:
            with self.assertRaises(ValueError):
                lab(src="volume", export="volume", volume=conf, maxSide=130)
        with self.assertRaisesRegex(ValueError, "two"):
            lab(src="spots", export="obj")
        with self.assertRaisesRegex(ValueError, "foreground"):
            lab(src="stack", export="stl", volume=dict(threshold=8e9))


if __name__ == "__main__":
    unittest.main()
