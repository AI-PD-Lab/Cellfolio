"""Regression cases for built-in filters on deterministic synthetic images."""

from pathlib import Path
import json
import sys
import unittest
from unittest.mock import patch

import numpy as np
from numpy.testing import assert_allclose, assert_array_equal

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "science"))
from ij_runtime import run
from scipy import ndimage as ndi

ROOT = Path(__file__).parent / "fixtures"


class Offline(unittest.TestCase):
    def test_numeric_reference(self):
        manifest = json.loads((ROOT / "imagej.json").read_text())
        self.assertEqual(len(manifest), 321)
        self.assertEqual(len({t["op"] for t in manifest}), 30)
        with (
            np.load(ROOT / "imagej.npz", allow_pickle=False) as inputs,
            patch("subprocess.Popen", side_effect=AssertionError("External process")),
        ):
            for i, case in enumerate(manifest):
                with self.subTest(case=i, tool=case["op"]):
                    k = case["op"]
                    a = inputs[case["dtype"]][: case["planes"]]
                    params = case["params"]
                    if "kernel" in params:
                        params["kernel"] = np.asarray(params["kernel"], dtype=np.float32)
                    cal = case.get("calibration", (1, 1, 1))
                    mask = inputs["mask"] if case.get("mask") else None
                    data, tables = run(k, a, case["depth"], params, cal, mask)
                    if "image" in case:
                        target = inputs[case["image"]]
                        self.assertEqual(data.dtype, target.dtype)
                        self.assertEqual(data.shape, target.shape)
                        if target.dtype == np.float32:
                            tol = 2.0e-5 * float(abs(target).max())
                            if "ties" in case:
                                # Suppress equal gradients on a ramp. The old plugin
                                # retained isolated maxima on floating-point ties.
                                z = case["ties"]
                                self.assertEqual(k, "edges")
                                self.assertTrue(params["thin"])
                                difference = np.abs(data[z] - target[z]) > tol
                                self.assertLessEqual(int(difference.sum()), 40)
                                self.assertTrue(np.all(data[z][difference] == 0))
                                unthinned = run(k, a, case["depth"], dict(params, thin=False), cal, None)[0][z]
                                assert_allclose(target[z][difference], unthinned[difference], rtol=2e-6)
                                # The retained pixels had a gradient matching a neighbor.
                                footprint = np.ones((3, 3), bool)
                                footprint[1, 1] = False
                                near = ndi.maximum_filter(unthinned, footprint=footprint)
                                assert_allclose(near[difference], unthinned[difference], rtol=2e-6)
                                target[z][difference] = 0
                            assert_allclose(data, target, rtol=2.0e-6, atol=tol)
                        else:
                            assert_array_equal(data, target)
                    else:
                        self.assertIsNone(data)
                    self.assertEqual(len(tables), len(case.get("tables", [])))
                    for (n, names, row), (index, source) in zip(tables, case.get("tables", [])):
                        self.assertEqual(n, index)
                        self.assertEqual(names, case["columns"])
                        assert_allclose(row, inputs[source], atol=2.0e-6, rtol=2.0e-6, equal_nan=True)

    def test_local_maximum_3d(self):
        # The legacy MAXLOCAL operation returned no image. Explicitly test
        # anisotropic neighborhoods, tied maxima, and unsigned / float data.
        for dt in [np.uint8, np.uint16, np.float32]:
            a = np.zeros((4, 5, 6), dt)
            a[1, 2, 1:4] = [5, 7, 7]
            a[0, 2, 1] = 9
            a[3, 4, 0] = 1
            r, t = run(
                "rank3d",
                a,
                4,
                dict(method="Local maximum", radius_x=1, radius_y=1, radius_z=1),
                (1, 1, 1),
                None,
            )
            self.assertEqual(r.dtype, a.dtype)
            self.assertEqual(t, [])
            a[1, 2, 1] = 0
            assert_array_equal(a, r)


if __name__ == "__main__":
    unittest.main()
