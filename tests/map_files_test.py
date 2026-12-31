"""Independent MRC fixtures, including nonstandard axis storage."""

import base64
import io
import itertools
from pathlib import Path
import struct
import tempfile
import unittest

import mrcfile
import numpy as np
from images_test import lab, decode, tiff


def map_input(a, order="XYZ", endian="<", mode=2, extra=320, ispg=1, angles=(90, 90, 90)):
    # Test fixtures are generated from known (T)ZYX values.
    b = bytearray(1024 + extra)
    dims = dict(zip("XYZ", a.shape[-3:][::-1]))
    nvolumes = a.shape[0] if a.ndim == 4 else 1
    nx, ny, nz = (dims[k] for k in order)
    b[208:212] = b"MAP "
    b[212:214] = b"DA" if endian == "<" else bytes([17, 17])
    struct.pack_into(endian + "4i", b, 0, nx, ny, nz * nvolumes, mode)
    struct.pack_into(endian + "3i", b, 16, *(dict(X=11, Y=-4, Z=5)[k] for k in order))
    struct.pack_into(endian + "3i", b, 28, *dims.values())
    struct.pack_into(endian + "3f", b, 40, *(v * (2**i) for i, v in enumerate(dims.values())))
    struct.pack_into(endian + "3f", b, 52, *angles)
    struct.pack_into(endian + "3i", b, 64, *("XYZ".index(k) + 1 for k in order))
    struct.pack_into(endian + "2i", b, 88, ispg, extra)
    struct.pack_into(endian + "3f", b, 196, 1, -3.25, 4)
    src = "TZYX"[-a.ndim :]
    permuted = a.transpose(*(src.index(k) for k in (("T" if a.ndim == 4 else "") + "".join(order)[::-1])))
    fmt = {0: "i1", 1: "i2", 2: "f", 3: "i2", 4: "c8", 6: "u2", 12: "f2"}[mode]
    if mode == 3:
        permuted = np.stack((permuted.real, permuted.imag), axis=-1)
    return bytes(b) + permuted.astype(endian + fmt).tobytes()


def mapped(raw, suffix="map"):
    return {"name": "sample." + suffix, "bytes": base64.b64encode(raw).decode()}


class VolumeMaps(unittest.TestCase):
    def setUp(self):
        self.data = (np.arange(5 * 4 * 3).reshape(3, 4, 5) - 27).astype("f")

    def test_six_axis_permutations_and_endian(self):
        for axes, endian in itertools.product(itertools.permutations("XYZ"), "<>"):
            with self.subTest(order=axes, endian=endian):
                notes = []
                im, meta = decode(mapped(map_input(self.data, axes, endian), "CCP4"), notes)
                np.testing.assert_array_equal(im.data[0, :, 0], self.data)
                self.assertEqual(im.calibration.unit, "Å")
                self.assertEqual(
                    (im.calibration.pixel_width, im.calibration.pixel_height, im.calibration.pixel_depth),
                    (1, 2, 4),
                )
                self.assertEqual(meta["map"]["start"], [11, -4, 5])
                self.assertEqual(meta["map"]["origin"], (1, -3.25, 4))
                self.assertEqual(bool(notes), axes != tuple("XYZ"))
                self.assertTrue(im.data.flags.writeable)

    def test_modes(self):
        for mode, endian in itertools.product([0, 1, 2, 3, 4, 6, 12], "<>"):
            with self.subTest(mode=mode, endian=endian):
                arr = self.data
                if mode == 6:
                    arr = arr + 64535
                if mode in (3, 4):
                    arr = arr + 4j
                notes = []
                im, meta = decode(mapped(map_input(arr, "XZY", endian, mode), "rec"), notes)
                np.testing.assert_allclose(
                    im.data[0, :, 0], np.abs(arr) if np.iscomplexobj(arr) else arr, rtol=2e-7
                )
                self.assertEqual(meta["map"]["mode"], mode)
                self.assertEqual(any("magnitude" in v for v in notes), mode in (3, 4))

    def test_mrc_volume_stack_and_planes(self):
        a = np.stack([self.data, self.data + 2000, self.data * -6])
        out = lab(
            src=[mapped(map_input(a, "YXZ", ">", ispg=401), "mrcs")],
            settings={"position": {"t": 1}},
            export="mrc_stack",
        )
        self.assertEqual(out["sources"][0]["shape"], {"t": 3, "z": 3, "c": 1, "y": 4, "x": 5})
        self.assertEqual(out["sources"][0]["map"]["storageOrder"], "YXZ")
        restored, _ = decode({"name": "file.mrc", "bytes": out["file"]["bytes"]}, [])
        np.testing.assert_array_equal(restored.data[:, :, 0], a)
        with tempfile.TemporaryDirectory() as folder:
            p = Path(folder) / "check.mrc"
            p.write_bytes(base64.b64decode(out["file"]["bytes"]))
            self.assertTrue(mrcfile.validate(p, print_file=io.StringIO()))
            with mrcfile.open(p) as m:
                self.assertTrue(m.is_volume_stack())
                np.testing.assert_array_equal(m.data, a)
                self.assertEqual(float(m.voxel_size.y), 2)
                self.assertEqual(float(m.header.origin.y), 0)

    def test_export_active_channel_and_current_time(self):
        a = np.arange(2 * 3 * 2 * 6 * 5, dtype=np.uint8).reshape((2, 3, 2, 6, 5))
        src = [tiff(a, axes="TZCYX")]
        out = lab(
            src=src,
            settings={
                "position": {"t": 1, "z": 2, "c": 1},
                "calibration": dict(pixel_width=0.21, pixel_height=0.4, pixel_depth=0.9, unit="µm"),
            },
            export="mrc",
        )
        restored, meta = decode({"name": "file.mrc", "bytes": out["file"]["bytes"]}, [])
        self.assertEqual(restored.data.dtype, np.uint16)
        np.testing.assert_array_equal(restored.data[0, :, 0], a[1, :, 1])
        np.testing.assert_allclose(meta["map"]["spacing"], [2100, 4000, 9000])
        self.assertTrue(any("channel 2, frame 2" in n for n in out["notes"]))

    def test_plane_no_scale_and_invalid_volume_series(self):
        a = self.data[2]
        out = lab(src=[tiff(a)], export="mrc")
        notes = []
        restored, meta = decode({"name": "file.mrc", "bytes": out["file"]["bytes"]}, notes)
        self.assertFalse(restored.calibration.scaled)
        self.assertTrue(any("pixels" in n for n in notes))
        np.testing.assert_array_equal(restored.data[0, 0, 0], a)
        self.assertEqual(meta["map"]["spaceGroup"], 0)
        with self.assertRaisesRegex(ValueError, "multiple slices"):
            lab(src=[tiff(a)], export="mrc_stack")

    def test_malformed_headers_and_oblique_cells(self):
        oblique = map_input(self.data, angles=(90, 110, 90))
        notes = []
        im, _ = decode(mapped(oblique), notes)
        self.assertFalse(im.calibration.scaled)
        self.assertTrue(any("oblique" in n for n in notes))
        a = bytearray(map_input(self.data))
        a[212:216] = b"\0" * 4
        im, _ = decode(mapped(bytes(a)), notes)
        self.assertTrue(any("byte-order" in n for n in notes))
        np.testing.assert_array_equal(im.data[0, :, 0], self.data)
        for offset, v in [(0, -1), (12, 101), (64, 2), (92, -1), (92, 12001), (208, 0)]:
            malformed = bytearray(map_input(self.data))
            struct.pack_into("<i", malformed, offset, v)
            with self.subTest(offset=offset), self.assertRaises(ValueError):
                decode(mapped(bytes(malformed)), [])
        for bad in [
            b"bad",
            map_input(self.data)[:-1],
            map_input(self.data, "ZXY", ispg=401),
            map_input(self.data * np.nan),
        ]:
            with self.assertRaises(ValueError):
                decode(mapped(bad), [])
