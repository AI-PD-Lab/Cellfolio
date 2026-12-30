"""Reference and exploratory spectral analysis, with independent array calculations."""

import sys
import unittest
from pathlib import Path

import numpy as np
from numpy.testing import assert_allclose as close
from scipy.optimize import nnls

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import decode, lab, runtime, tiff

runtime()
import unmix


def process(command, src="spectra", settings=None, **params):
    step = {"op": "spectra." + command, "params": params, **(settings or {})}
    result = lab(step, src=src, export="tiff", returnPreview=False)
    data, _ = decode({"name": "result.ome.tif", "bytes": result["file"]["bytes"]}, [])
    return data, {t["name"]: t["rows"] for t in result["tables"]}


def matrix(v):
    return "\n".join("\t".join(map(str, row)) for row in v)


class Spectra(unittest.TestCase):
    def test_nnls(self):
        rng = np.random.default_rng(411)
        for k in (1, 2, 4, 8, 12):
            bands = rng.uniform(size=(k, k + 3)) * np.geomspace(0.04, 4, k)[:, None]
            obs = rng.normal(0.3, 0.4, (221, k + 3))
            actual = unmix.Fit(bands, True).solve(obs)
            expected = np.stack([nnls(bands.T, row)[0] for row in obs])
            close(actual, expected, rtol=1.0e-7, atol=2.0e-11)
            close(
                unmix.Fit(bands, False).solve(obs),
                np.linalg.lstsq(bands.T, obs.T, rcond=None)[0].T,
                atol=1.0e-11,
            )

    def test_projection(self):
        rng = np.random.default_rng(53)
        amounts = rng.random((2, 3, 2, 11, 13))
        signatures = np.array([[1, 0.5, 0.1], [0.1, 0.4, 1]])
        bands = np.einsum("tzkyx,kc->tzcyx", amounts, signatures)
        inputs = [tiff((bands + 7).astype("f"), "TZCYX")]
        out, tables = process("unmix", inputs, matrix=matrix(signatures), background="7", include_error=True)
        self.assertEqual(out.data.dtype, np.float32)
        close(out.data[:, :, :2], amounts, atol=1.5e-6)
        self.assertLess(out.data[:, :, 2].max(), 2.0e-6)
        self.assertEqual(len(tables["Source signatures"]), 2)
        frac, _ = process("unmix", inputs, matrix=matrix(signatures), background="7", result="Fractions")
        close(frac.data, amounts / amounts.sum(2, keepdims=True), atol=1.0e-5)
        for mode, expect in [("Reconstruction", bands), ("Residual channels", np.zeros_like(bands))]:
            out, _ = process("unmix", inputs, matrix=matrix(signatures), background="7", result=mode)
            close(out.data, expect, atol=2.0e-6)

    def test_saved_areas(self):
        rois = [
            {"type": "rect", "x": 30, "y": 51 + i * 96, "w": 22, "h": 22, "name": "Area " + str(i + 1)}
            for i in range(3)
        ]
        chosen = {"rois": rois}
        img, _ = decode({"sample": "spectra"}, [])
        _, profile = process("profile", settings=chosen)
        for i, r in enumerate(rois):
            y = r["y"]
            actual = img.data[0, 0, :, y : y + 22, 30:52]
            close(profile["Area spectra"][i][1:], actual.mean((1, 2)))
            close(profile["Within-area SD"][i][2:], actual.std((1, 2), ddof=1))
        out, t = process(
            "unmix", settings=chosen, source="Saved regions", indices="3,2,1", normalization="Unit peak"
        )
        self.assertEqual(out.calibration.pixel_width, img.calibration.pixel_width)
        self.assertEqual(t["Source signatures"][0][0], "Area 3")
        close([row[1:] for row in t["Source signatures"]], unmix.DEMO[::-1], atol=0.006)
        self.assertLess(t["Separation checks"][0][-1], 0.017)

    def test_optical_density(self):
        rng = np.random.default_rng(24)
        signals = rng.random((2, 9, 13))
        ref = np.array([[0.25, 0.78, 0.42], [0.46, 0.86, 0.06]])
        od = np.einsum("kyx,kc->cyx", signals, ref)
        x = (250.5 * np.exp(-od) - 0.5).astype("f")
        out, _ = process(
            "unmix", [tiff(x, "CYX")], space="Optical density", white="250", offset=0.5, matrix=matrix(ref)
        )
        close(out.data[0, 0], signals, atol=5.0e-7)
        with self.assertRaises(ValueError):
            process("unmix", [tiff(x, "CYX")], space="Optical density", white="20", matrix=matrix(ref))

    def test_decompositions(self):
        base, _ = decode({"sample": "spectra"}, [])
        y = base.data[0, 0].reshape(5, -1)
        pca, t = process("discover", method="Standardized PCA", components=5, result="Reconstruction")
        close(pca.data, base.data, atol=0.002)
        close(t["Explained variance"][-1][-1], 100.0)
        self.assertEqual(len(t["PCA scaling"]), 5)
        pc, t = process("discover", method="PCA", components=2, samples=1700, seed=10)
        keep = np.random.default_rng(10).choice(y.shape[1], 1700, replace=False)
        z = y - y[:, keep].mean(1, keepdims=True)
        axes = np.linalg.eigh(np.cov(z[:, keep]))[1][:, ::-1].T[:2]
        close(abs(pc.data[0, 0].reshape(2, -1)), abs(axes @ z), atol=0.004)
        out, t = process("discover", components=3)
        self.assertLess(t["Separation checks"][0][-1], 0.03)
        self.assertGreaterEqual(out.data.min(), 0.0)
        second, _ = process("discover", components=3)
        close(out.data, second.data)

    def test_mixer(self):
        img, _ = decode({"sample": "spectra"}, [])
        out, t = process("mix", matrix="A: 1 0 0 -0.5 0\nB: 0 1 1 0 0", bias="4,2")
        a, b, c, d, _ = img.data[0, 0].astype(float)
        close(out.data[0, 0], [a - 0.5 * d + 4, b + c + 2])
        self.assertEqual(t["Channel mixer"][1][:2], ["B", 2.0])

    def test_invalid(self):
        for raw in [
            "Red: 1,2",
            "1 NaN 1 1 1",
            "1,0,0,0,0\n3,0,0,0,0",
            "0,0,0,0,0",
            "-1 0 0 0 0",
            "1 0 0 0 0\n1 0 1e-8 0 0",
        ]:
            with self.assertRaises(ValueError):
                process("unmix", matrix=raw)
        with self.assertRaises(ValueError):
            process("unmix", solver="Least squares", result="Fractions")
        with self.assertRaises(ValueError):
            process("profile", src="spots")


if __name__ == "__main__":
    unittest.main()
