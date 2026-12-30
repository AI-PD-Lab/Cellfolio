import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.resolve()))
from images_test import lab, tiff, runtime

runtime()
import pixel_learning as learn
import numpy as np
import json, base64, io, tifffile


def data(dim=2):
    src = np.tile(np.r_[np.zeros(24), np.full(24, 240)], (36, 1)).astype("u1")
    src += np.random.default_rng(42).integers(0, 12, src.shape, dtype="u1")
    if dim == 2:
        return tiff(src)
    return tiff(np.stack([src] * 5), "ZYX")


def box(x, y, label):
    return dict(type="rect", x=x, y=y, w=8, h=6, name=label)


def strokes():
    return [
        box(3, 3, "class:background"),
        box(30, 3, "class:foreground"),
        box(3, 18, "check:background"),
        box(32, 18, "check:foreground"),
    ]


def train(dim=2, rois=None, **params):
    args = dict(features=["Gaussian"], max_sigma=2, n_trees=20, apply_now=False)
    args.update(params)
    return dict(op=learn.FIT[dim], rois=rois if rois is not None else strokes(), params=args)


def apply(*ops, dim=2, kind="tiff", **kw):
    return lab(*ops, src=[data(dim)], export=kind, returnPreview=False, **kw)


def file(result):
    return base64.b64decode(result["file"]["bytes"])


def pix(result):
    return tifffile.imread(io.BytesIO(file(result)))


def restore(value, **opts):
    return dict(op="segment.restore_training", params=dict(training=value, **opts))


def table(result, title):
    return next(t for t in result["tables"] if t["name"] == title)["rows"]


class Classifier(unittest.TestCase):
    def test_matrix_roundtrip(self):
        for method in learn.clf.CLASSIFIER_CHOICES:
            with self.subTest(method=method):
                model = train(classifier=method)
                table = apply(model, kind="classifier")
                raw = file(table)
                record = json.loads(raw)
                self.assertEqual(record["format"], "cellfolio.training.v1")
                self.assertEqual(record["counts"], [48, 48])
                self.assertNotIn("trained_on", record)
                self.assertEqual(len(record["features"]), 3)
                out = apply(model, dict(op="segment.apply_classifier", params=dict(output="Probabilities")))
                again = apply(restore(raw.decode(), output="Probabilities"))
                np.testing.assert_allclose(pix(again), pix(out), rtol=0, atol=2e-6)
                self.assertTrue(again["classifiers"][0]["restored"])

    def test_voxels(self):
        job = train(3, channels="All channels", output="Labels", apply_now=True)
        table = apply(job, kind="classifier3d", dim=3)
        ref = apply(job, dim=3)
        actual = apply(restore(file(table).decode(), output="Labels"), dim=3)
        np.testing.assert_array_equal(pix(ref), pix(actual))
        self.assertEqual(pix(actual).shape, (5, 36, 48))
        self.assertFalse(pix(actual)[:, :, :20].any())
        self.assertTrue(pix(actual)[:, :, 28:].all())

    def test_validation(self):
        for d in (2, 3):
            rois = strokes() + [box(3, 3, "check:foreground"), box(32, 18, "check:background")]
            out = apply(
                train(d, rois=rois),
                dict(op="segment.assess", params=dict(model=learn.MODEL.choices[d - 2])),
                dim=d,
            )
            self.assertEqual(out["classifiers"][0]["counts"], [48, 48])
            self.assertEqual(table(out, "Classifier checks")[0], [48, 48, 1.0, 0.0, 48, 48])
            self.assertEqual(table(out, "Classifier confusion")[0], ["background", 48, 0])
            self.assertEqual(table(out, "Classifier by class")[0][4:], [1.0, 1.0, 1.0, 1.0])
            self.assertIsNone(table(out, "Classifier by class")[1][4])
        with self.assertRaisesRegex(ValueError, "check pixels"):
            apply(train(rois=strokes()[:2] + [box(3, 3, "check:foreground")]), "segment.assess")
        other = apply(train(rois=strokes()[:2] + [box(3, 18, "check:foreground")]), "segment.assess")
        self.assertEqual(table(other, "Classifier checks")[0][:4], [48, 0, 0.0, 2.0])

    def test_marks(self):
        def trace(i, tag):
            return dict(type="polyline", points=[[i, 6], [i + 3, 11], [i, 21]], name="class:" + tag, width=4)

        out = apply(
            train(
                rois=[trace(6, "background"), trace(30, "foreground")],
                class_colors="#223355,#cc3355",
                apply_now=True,
                output="Overlay",
            )
        )
        self.assertGreater(min(out["classifiers"][0]["counts"]), 30)
        self.assertEqual(out["classifiers"][0]["colors"], ["#223355", "#cc3355"])
        self.assertEqual(out["regionCount"], 2)

    def test_overlay_and_planes(self):
        from PIL import Image

        def photo(options):
            res = lab(
                train(class_colors="#223355,#cc3355", apply_now=True, output="Overlay", overlay_opacity=1),
                src=[data()],
                settings=options,
                export="png",
            )
            return np.asarray(Image.open(io.BytesIO(base64.b64decode(res["preview"].split(",")[1]))))

        img = photo({"overlays": True})
        np.testing.assert_array_equal(img[8, 6, :3], [34, 51, 85])
        np.testing.assert_array_equal(img[8, 38, :3], [204, 51, 85])
        self.assertFalse(np.array_equal(photo({"overlays": False}), img))

    def test_features(self):
        step = train(
            features=["Gaussian", "Hessian", "Laplacian", "Variance"],
            rois=[{**r, "h": 16} for r in strokes()[:2]],
            max_pixels_per_class=100,
        )
        model = apply(step, kind="classifier")
        self.assertEqual(model["classifiers"][0]["counts"], [100, 100])
        result = apply(restore(file(model).decode(), apply_now=False), "segment.apply_classifier")
        first = apply(step, "segment.apply_classifier")
        np.testing.assert_array_equal(pix(result), pix(first))

    def test_uncertainty(self):
        d = 2
        for method in ["Normalized entropy", "One minus maximum", "One minus margin"]:
            out = apply(train(d), dict(op="segment.uncertainty", params=dict(measure=method)), dim=d)
            self.assertTrue((pix(out) >= 0).all() and (pix(out) <= 1).all())
            self.assertEqual(pix(out).dtype, np.float32)
        out = apply(
            train(3),
            dict(op="segment.uncertainty", params=dict(model="Voxel (3D)", mask=True, threshold=0)),
            dim=3,
        )
        self.assertTrue((pix(out) == 255).all())
        self.assertEqual(len(out["images"]), 3)
        self.assertEqual(table(out, "Prediction uncertainty")[0][-1], 1.0)

    def test_guards(self):
        data = json.loads(file(apply(train(), kind="classifier")))
        for mod in [
            dict(values="not encoded"),
            dict(counts=[-3, 99]),
            dict(features=["wrong"]),
            dict(values=data["values"][:-10]),
            dict(dtype="object"),
            dict(path="samples"),
            dict(params={**data["params"], "input": "bad"}),
            dict(featureVersion=0),
            dict(format="unknown"),
        ]:
            with self.assertRaises(ValueError):
                apply(restore(json.dumps({**data, **mod})))
        for bad in ["", "{}", "[]", "gASVtest"]:
            with self.assertRaises(ValueError):
                apply(restore(bad))
        with self.assertRaises(ValueError):
            apply(train(rois=strokes()[2:]))
        with self.assertRaises(ValueError):
            apply(train(min_sigma=4, max_sigma=1))
        with self.assertRaises(ValueError):
            apply("segment.uncertainty")
        self.assertNotEqual(learn.clf.assemble_training_set.__name__, "collect")


if __name__ == "__main__":
    unittest.main()
