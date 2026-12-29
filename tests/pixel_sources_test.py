from pathlib import Path
import base64, io, sys, unittest
import numpy as np
from PIL import Image
import tifffile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from images import image_job, runtime
from image_files import decode


def job(source, *steps, **extra):
    return image_job(
        dict(
            sources=[source],
            recipe=dict(steps=[s if isinstance(s, dict) else {"op": s} for s in steps]),
            **extra,
        )
    )


def pixels(out):
    return np.asarray(Image.open(io.BytesIO(base64.b64decode(out["preview"].split(",")[1]))).convert("RGBA"))


def file(name, b, **options):
    return dict(name=name, bytes=base64.b64encode(b).decode(), **options)


class Sources(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runtime()

    def test_canvas(self):
        src = {"canvas": dict(width=18, height=24, type="rgb", transparent=True, color="#623876")}
        data = job(src, probe=[[2, 3]])
        self.assertEqual(data["pixels"], [[2, 3, 98, 56, 118]])
        self.assertTrue((pixels(data)[..., 3] == 0).all())
        s = {"canvas": dict(width=16, height=22, type="uint16", value=35623, channels=3, slices=8, frames=4)}
        result = job(s, probe=[[1, 4]])
        self.assertEqual(result["images"][0]["shape"], dict(x=16, y=22, c=3, t=4, z=8))
        self.assertEqual(result["pixels"][0][2:], [35623] * 3)

    def test_stack_order(self):
        img = np.arange(3 * 4 * 2 * 7 * 5, dtype=">u2").reshape(3, 4, 2, 7, 5)
        b = b"HEADER" + b"__".join(y.tobytes() for y in img.reshape(-1, 7, 5))
        s = file(
            "cube.dat",
            b,
            raw=dict(
                width=5,
                height=7,
                type="uint16",
                frames=3,
                channels=4,
                slices=2,
                order="ZCT",
                endian="big",
                offset=6,
                gap=2,
            ),
        )
        im, info = decode(s, [])
        np.testing.assert_array_equal(im.data, img.transpose(0, 2, 1, 3, 4))
        self.assertEqual(info["used"], len(b))
        s["raw"]["gap"] = 3
        with self.assertRaisesRegex(ValueError, "Expected"):
            decode(s, [])

    def test_interleaved_and_signed(self):
        data = np.arange(60, dtype="u1").reshape(4, 5, 3)
        s = file(
            "rgb.raw",
            data.tobytes(),
            raw=dict(width=5, height=4, type="uint8", rgb=True, interleaved=True, flip=True),
        )
        im, _ = decode(s, [])
        self.assertTrue(im.rgb)
        np.testing.assert_array_equal(im.data[0, 0], data[::-1].transpose(2, 0, 1))
        v = np.arange(-15, 15, dtype="<i2")
        s = file("r", v.tobytes(), raw=dict(width=10, height=3, type="int16"))
        im, _ = decode(s, [])
        np.testing.assert_array_equal(im.data.ravel(), v)

    def test_matrix(self):
        im, _ = decode(file("mat.txt", b"# test\n1,2.4,3\n4,5,6\n", matrix=True), [])
        np.testing.assert_allclose(im.data[0, 0, 0], [[1, 2.4, 3], [4, 5, 6]])
        for data in [b"6,8\n3", b"1,NaN\n1,2", b"sin(x) 2", b" ", b"1e50"]:
            with self.assertRaises(ValueError):
                decode(file("mat.txt", data, matrix=True), [])

    def test_alpha_and_geometry(self):
        v = np.full((17, 23, 4), [100, 151, 121, 255], dtype=np.uint8)
        v[..., 3] = np.arange(391, dtype="i4").reshape(17, 23) % 256
        buf = io.BytesIO()
        Image.fromarray(v).save(buf, "PNG")
        src = file("input.png", buf.getvalue())
        out = job(src, "image.flip_h", dict(op="image.rotate90", params={"direction": "Right"}))
        np.testing.assert_array_equal(pixels(out), np.rot90(v[:, ::-1], k=-1))
        cut = dict(type="rect", x=2, y=5, w=8, h=3)
        for op in ("image.duplicate", "image.crop"):
            out = job(src, dict(op=op, roi=cut))
            np.testing.assert_array_equal(pixels(out), v[5:8, 2:10])
        out = job(src, dict(op="image.canvas_size", params={"width": 55, "height": 46, "position": "Top-Left"}))
        np.testing.assert_array_equal(pixels(out)[:17, :23], v)
        self.assertTrue((pixels(out)[18:, :, 3] == 0).all())
        for op in ["image.scale", "image.rotate", "image.translate", "image.bin"]:
            out = job(src, op)
            self.assertTrue((pixels(out)[..., 3] < 255).any())
        buf = io.BytesIO()
        tifffile.imwrite(buf, v, photometric="rgb")
        out = job(file("img.tif", buf.getvalue()))
        np.testing.assert_array_equal(pixels(out), v)

    def test_pixel_exports(self):
        import json, zipfile

        src = {"canvas": dict(width=14, height=18, type="float32", value=3.12345671, slices=3, channels=2)}
        img = decode(src, [])[0]
        self.assertEqual(img.data.dtype, np.float32)
        for mode in ("raw", "matrix"):
            out = job(src, export=mode)
            b = base64.b64decode(out["file"]["bytes"])
            if mode == "raw":
                with zipfile.ZipFile(io.BytesIO(b), "r") as z:
                    p = json.loads(z.read("Settings.json"))
                    im, _ = decode(file(p["name"], z.read(p["name"]), raw=p["raw"]), [])
                    np.testing.assert_array_equal(img.data, im.data)
            else:
                im, _ = decode(file("plane.tsv", b, matrix=True), [])
                np.testing.assert_array_equal(img.current_plane(), im.current_plane())

    def test_invalid_sizes(self):
        for size in [
            dict(width=0, height=2),
            dict(width=10000, height=10000),
            dict(width=256, height=256, slices=5000),
            dict(width=123, height=124, value=120000, type="uint16"),
        ]:
            with self.assertRaises(ValueError):
                job({"canvas": size})


if __name__ == "__main__":
    unittest.main()
