"""Independent forward and inverse checks, including asymmetric blur on a reflected volume."""

import sys
import unittest
from pathlib import Path

import numpy as np
from numpy.testing import assert_allclose as close
from scipy import ndimage as ndi

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import decode, image_catalog, lab, runtime, tiff

runtime()
import restoration as f


def run(name, src, **params):
    result = lab(
        {"op": "restore." + name, "params": params, "image": 0}, src=src, returnPreview=False, export="tiff"
    )
    img, _ = decode({"name": "result.ome.tif", "bytes": result["file"]["bytes"]}, [])
    return img.data, {r["name"]: r["rows"] for r in result["tables"]}


def solve(op, obs, method, **args):
    options = {
        "iterations": 10,
        "penalty": 0.08,
        "background": 0,
        "damping": 0.92,
        "positive": False,
        "tol": 0.0,
        "tv": 0.0,
    }
    options.update(args)
    return f.restore(op, obs, method, **options)


class Restoration(unittest.TestCase):
    def test_operator(self):
        rng = np.random.default_rng(42)
        for dims in [(9, 11), (4, 7, 8), (3, 2, 1)]:
            x, y = rng.normal(size=(2, *dims))
            k = rng.random((3,) * len(dims))
            k /= k.sum()
            for boundary, mode in zip(f.EDGES, ["reflect", "constant", "wrap"]):
                if boundary == "Periodic" and min(dims) < 3:
                    continue
                op = f.Forward(dims, k, boundary)
                close(op.forward(x), ndi.convolve(x, k, mode=mode), atol=2.0e-14)
                close(np.sum(op.forward(x) * y), np.sum(x * op.adjoint(y)), atol=1.0e-13)

    def test_restoration_vs_explicit_matrix(self):
        shape = (4, 6)
        k = np.array([[0, 0.01, 0], [0.09, 0.72, 0.05], [0, 0.05, 0.08]])
        rng = np.random.default_rng(5)
        x = rng.uniform(size=shape)
        n = x.size
        eye = np.eye(n)
        op = f.Forward(shape, k, "Reflect")
        H = np.stack([ndi.convolve(row.reshape(shape), k, mode="reflect").ravel() for row in eye]).T
        D = np.vstack([np.diff(eye.reshape(*shape, n), axis=d).reshape(-1, n) for d in [0, 1]])
        y = H @ x.ravel() + 0.05
        for model, regularizer in [(f.MODES[2], eye), (f.MODES[4], D.T @ D)]:
            m, _ = solve(op, y.reshape(shape), model, iterations=100, background=0.05)
            expected = np.linalg.solve(H.T @ H + 0.08 * regularizer, H.T @ (y - 0.05))
            close(m.ravel(), expected, atol=1.0e-10)
        m, _ = solve(op, y.reshape(shape), f.MODES[0], iterations=3, background=0.05)
        target = np.full(n, (y - 0.05).mean())
        for _ in range(3):
            target *= H.T @ (y / (H @ target + 0.05)) / (H.T @ np.ones(n))
        close(m.ravel(), target, atol=1.0e-12)
        m, _ = solve(op, y.reshape(shape), f.MODES[1], iterations=3, background=0.05)
        target = y - 0.05
        for _ in range(3):
            target += 0.92 / (max(H.sum(0)) + 0.08) * (H.T @ (y - 0.05 - H @ target) - 0.08 * target)
        close(m.ravel(), target, atol=1.0e-12)

    def test_periodic_wiener(self):
        rng = np.random.default_rng(42)
        x = rng.normal(size=(8, 9))
        k = rng.random((3, 3))
        k /= k.sum()
        op = f.Forward(x.shape, k, "Periodic")
        out, _ = solve(op, x, "Wiener", penalty=0.12)
        H = np.stack([ndi.convolve(row.reshape(x.shape), k, mode="wrap").ravel() for row in np.eye(x.size)]).T
        close(out.ravel(), np.linalg.solve(H.T @ H + 0.12 * np.eye(len(H)), H.T @ x.ravel()))

    def test_measured(self):
        rng = np.random.default_rng(123)
        x = rng.uniform(size=(2, 4, 3, 13, 16)).astype("f")
        k = rng.uniform(size=(3, 5, 7)).astype("f")
        inputs = [tiff(x, "TZCYX"), tiff(k, "ZYX")]
        out, t = run(
            "blur", inputs, kernel="Measured image", dimension="3D volumes", measured=1, boundary="Reflect"
        )
        for r in range(x.shape[0]):
            for c in range(x.shape[2]):
                close(
                    out[r, :, c],
                    ndi.convolve(x[r, :, c].astype(float), k / k.astype(float).sum(), mode="reflect"),
                    rtol=2.0e-6,
                )
        self.assertEqual(len(t["Blurred images"]), 6)
        self.assertEqual(len(t["PSF axes"]), 3)

    def test_regularized_and_output(self):
        opts = {"iterations": 6, "sigma": 1.2, "tv": 0.001}
        out, t = run("detail", "spots", **opts)
        raw, _ = decode({"sample": "spots"}, [])
        pred, _ = run("detail", "spots", result="Predicted blur", **opts)
        err, _ = run("detail", "spots", result="Residual", **opts)
        close(pred + err, raw.data, atol=0.007)
        self.assertEqual(len(t["Solver iterations"]), 6)
        self.assertLess(t["Solver iterations"][-1][4], t["Solver iterations"][0][4])
        self.assertGreaterEqual(out.min(), 0.0)
        _long, stats = run("detail", "spots", tol=0.1, iterations=40)
        self.assertLess(len(stats["Solver iterations"]), 40)

    def test_psfs(self):
        for kernel in f.PSFS[:-1]:
            k, _ = run("psf", "spots", kernel=kernel, angle=31, dimension="3D volumes")
            close(k.sum(), 1, atol=1.0e-6)
            close(k, k[::-1, ::-1, :, ::-1, ::-1], atol=1.0e-7)
        k = np.zeros((5, 5), dtype="f")
        k[3, 1] = 1.0
        for rule in ["Centroid", "Peak"]:
            profile, _ = run("psf", [tiff(k), tiff(k)], kernel="Measured image", measured=1, center=rule)
            self.assertEqual(profile[0, 0, 0, 2, 2], 1.0)
        info = next(i for i in image_catalog()["commands"] if i["id"] == "restore.detail")
        self.assertEqual(len(info["restorationGuide"]["examples"]), 2)

    def test_invalid(self):
        with self.assertRaises(ValueError):
            run("detail", "spots", dimension="3D volumes")
        with self.assertRaises(ValueError):
            run("blur", "spots", kernel="Measured image")
        with self.assertRaises(ValueError):
            run("detail", [tiff(-np.ones((8, 8), dtype="f"))])
        with self.assertRaises(ValueError):
            run("blur", "volume", dimension="3D volumes", sigma=40, z_sigma=16)
        with self.assertRaises(ValueError):
            run("blur", [tiff(np.ones((8, 8), dtype="f"))] * 2, kernel="Measured image", measured=1)


if __name__ == "__main__":
    unittest.main()
