from pathlib import Path
import sys
import base64
import unittest

import imagecodecs as ic
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from images import runtime, image_job
from image_files import decode
import dynamic_range as hdr


class DynamicRange(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runtime()

    def test_compare_encodings(self):
        src = {"sample": "hdr"}
        light, _ = decode(src, [])
        self.assertGreater(light.data.max(), 10)
        for fmt in ("exr", "hdr"):
            result = image_job(dict(sources=[src], recipe={}, export=fmt, returnPreview=False))
            restored, _ = decode(dict(name="x." + fmt, bytes=result["file"]["bytes"]), [])
            if fmt == "exr":
                np.testing.assert_array_equal(light.data, restored.data)
            else:
                max_error = np.abs(light.data - restored.data) / light.data.max(axis=2, keepdims=True)
                self.assertLess(float(max_error.max()), 1 / 128)

    def test_exr_float_alpha_and_grayscale(self):
        for channels in range(1, 5):
            for dtype in (np.float16, np.float32):
                data = np.random.default_rng(42).normal(1, 3, (82, 119, channels)).astype(dtype)
                if channels in (2, 4):
                    data[:, :, -1] = np.linspace(0, 1, 119)
                raw = ic.exr_encode(data, planar=False)
                src, info = hdr.decode(raw, "frame.exr", "exr", 0, 0, [])
                self.assertEqual(info["hdr"]["alpha"], channels in (2, 4))
                self.assertEqual(src.nc, 1 if channels < 3 else 3)
                again = hdr.encode(src, "exr", [])
                actual = ic.exr_decode(base64.b64decode(again["bytes"]), planar=False)
                np.testing.assert_allclose(actual.reshape(data.shape), data.astype(np.float32), rtol=2e-7)
                with self.assertRaisesRegex(ValueError, "nonnegative"):
                    hdr.encode(src, "hdr", [])

    def test_fractional_coverage_follows_transform(self):
        image = np.random.default_rng(3).uniform(0.05, 1, (73, 99, 4)).astype("f")
        encoded = base64.b64encode(ic.exr_encode(image, planar=False)).decode()
        out = image_job(
            {
                "sources": [{"name": "in.exr", "bytes": encoded}],
                "recipe": {"steps": [{"op": "image.flip_h"}]},
                "export": "exr",
            }
        )
        restored = ic.exr_decode(base64.b64decode(out["file"]["bytes"]), planar=False)
        np.testing.assert_allclose(restored, image[:, ::-1], rtol=2e-7)

    def test_orientation(self):
        image = np.arange(12 * 24 * 3, dtype="f").reshape(12, 24, 3)
        encoded = ic.rgbe_encode(image)
        stored = ic.rgbe_decode(encoded)
        for horizontal in ("+", "-"):
            for vertical in ("+", "-"):
                for transpose in (False, True):
                    first, second = (
                        (horizontal + "X", vertical + "Y") if transpose else (vertical + "Y", horizontal + "X")
                    )
                    text = f"{first} 12 {second} 24".encode()
                    raw = encoded.replace(b"-Y 12 +X 24", text)
                    x = stored.transpose(1, 0, 2) if transpose else stored
                    if horizontal == "-":
                        x = x[:, ::-1]
                    if vertical == "+":
                        x = x[::-1]
                    img, _ = hdr.decode(raw, "scene.hdr", "hdr", 0, 0, [])
                    np.testing.assert_array_equal(np.moveaxis(img.data[0, 0], 0, -1), x)

    def test_round_trip_srgb_and_brackets(self):
        ramp = np.linspace(0, 4, 8192).astype("f")
        np.testing.assert_allclose(ramp, hdr.to_linear(hdr.srgb(ramp)), atol=2e-6)
        original = hdr.linear_view(hdr.target())
        for exposure in [-3, 0, 3]:
            frame = hdr.linear_view(decode(dict(sample="hdr", bracket=exposure), [])[0])
            np.testing.assert_allclose(frame, np.minimum(1, original * 2.0**exposure), atol=2e-5)
        for request in [dict(sample="spots", bracket=3), dict(sample="hdr", bracket=-99)]:
            with self.assertRaises(ValueError):
                decode(request, [])

    def test_reject_unsupported_sources(self):
        for ext in ["exr", "hdr"]:
            with self.assertRaises(ValueError):
                hdr.decode(b"invalid file", "x", ext, 0, 0, [])
        with self.assertRaisesRegex(ValueError, "grayscale or RGB"):
            hdr.decode(ic.exr_encode(np.zeros((12, 17, 5), np.float32), planar=False), "x", "exr", 0, 0, [])
        with self.assertRaisesRegex(ValueError, "three RGB"):
            hdr.encode(decode({"sample": "stack"}, [])[0], "exr", [])


if __name__ == "__main__":
    unittest.main()
