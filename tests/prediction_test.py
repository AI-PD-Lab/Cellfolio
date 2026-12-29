"""Independent fits, group segregation and out-of-sample guarantees."""

import unittest
import sys
import os
from pathlib import Path
import numpy as np
from numpy.testing import assert_allclose as close

for k in ["LOKY_MAX_CPU_COUNT", "OMP_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"]:
    os.environ[k] = "1"
sys.path.insert(0, str(Path(__file__).parent))
from science_test import run, sample
from prediction import REG, CLS
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import roc_auc_score, mean_squared_error, log_loss
from sklearn.model_selection import cross_val_predict, KFold, StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler


def tables(result):
    return {t["name"]: t["rows"] for t in result["tables"]}


def first(t, key):
    return next(r for n, r in t.items() if n.startswith(key))


class Prediction(unittest.TestCase):
    def test_numeric(self):
        r = tables(run("predict_numeric"))
        values = np.asarray(sample("predict_numeric")["rows"][:-3])
        x = values[:, 1:]
        y = values[:, 0]
        fit = make_pipeline(StandardScaler(), Ridge())
        pred = cross_val_predict(fit, x, y, cv=KFold(5, shuffle=True, random_state=42))
        close(np.array(r["Held-out estimates"])[:, 1], pred, atol=1e-10)
        close(r["Held-out performance"][0][2], np.sqrt(mean_squared_error(y, pred)))
        new = np.array(sample("predict_numeric")["rows"][-3:])[:, 1:].astype(float)
        forecast = fit.fit(x, y).predict(new)
        close(np.array(first(r, "New rows"))[:, 1], forecast)
        beta = np.array([v[3] for v in r["Final coefficients"]])
        close(new @ beta[1:] + beta[0], forecast)
        self.assertEqual(len(r["Split assignments"]), 111)

    def test_classification(self):
        out = tables(run("predict_class"))
        values = np.asarray(sample("predict_class")["rows"][:-3])
        x = values[:, 1:]
        y = values[:, 0]
        fit = make_pipeline(StandardScaler(), LogisticRegression(alpha=1, solver="lbfgs"))
        p = cross_val_predict(
            fit, x, y, cv=StratifiedKFold(5, shuffle=True, random_state=42), method="predict_proba"
        )
        close(np.asarray(out["Focus class probabilities"])[:, 1], p[:, 1])
        close(out["Held-out performance"][0][7], roc_auc_score(y, p[:, 1]))
        close(out["Held-out performance"][0][5], log_loss(y, p))
        other = tables(run("predict_class", classFocus="0", classCutoff=0.7))
        close(np.asarray(other["Focus class probabilities"])[:, 1], p[:, 0])
        close([int(row[3]) for row in first(other, "Predictions · ")], (p[:, 0] < 0.7).astype(int))
        self.assertEqual(len(first(out, "New rows")), 3)

    def test_group_and_fold_separation(self):
        rows = [[i, "S" + str(i // 3), i % 4, np.sin(i).item()] for i in range(60)]
        for scheme in ("groups", "assigned"):
            r = tables(run("predict_numeric", rows, modelValidate=scheme))
            membership = {}
            for _, fold, group in r["Split assignments"]:
                if group in membership:
                    self.assertEqual(membership[group], fold)
                membership[group] = fold
            self.assertEqual(len(set(membership.values())), 5 if scheme == "groups" else 20)
        rows = [[i, "F" + str(i % 4), i % 4, np.sin(i).item()] for i in range(24)]
        r = tables(run("predict_numeric", rows, modelValidate="assigned", modelTune=True))
        self.assertEqual(len(r["Inner validation"]), 25)
        self.assertEqual(sum(row[-1] == "Yes" for row in r["Inner validation"]), 5)

    def test_external_targets_do_not_affect_training(self):
        training = [[0.3 + 2 * i, "train", i, "A" if i % 2 else "B"] for i in range(12)]
        new = [[None, "", 5, "A"]]

        def setup(value):
            rows = [
                [v[0], v[1], v[3], v[2]]
                for v in training + [[value, "test", 1000, "C"], [value, "test", None, "A"]] + new
            ]
            return tables(
                run(
                    "predict_numeric",
                    rows,
                    modelValidate="set",
                    modelMissing="impute",
                    modelFactors=1,
                    modelTune=True,
                )
            )

        a = setup(100)
        b = setup(10000000)
        for k in ("Final encoding", "Final coefficients", "Inner validation"):
            self.assertEqual(a[k], b[k])
        self.assertEqual(first(a, "New rows"), first(b, "New rows"))
        self.assertNotEqual(a["Held-out performance"], b["Held-out performance"])
        close([row[1] for row in a["Held-out estimates"]], [row[1] for row in b["Held-out estimates"]])
        self.assertEqual(a["Final encoding"][0][4], 5.5)

    def test_time_order(self):
        data = [[float(i * i), i] for i in range(36)]
        r = tables(run("predict_numeric", data, modelValidate="forecast", forecastGap=2, foldCount=3))
        rows = r["Split assignments"]
        for fold in r["Validation folds"]:
            firstTest = min(i for i, k, _ in rows if k == fold[1])
            self.assertEqual(firstTest - 1, fold[2] + 2)
        self.assertEqual(r["Held-out performance"][0][1], 27)

    def test_permutation(self):
        rng = np.random.default_rng(42)
        x = rng.normal(size=(90, 2))
        rows = np.column_stack([x[:, 0], x]).tolist()
        r = tables(run("predict_numeric", rows, regressor="linear", modelInspect=True, permutationTimes=3))
        importance = r["Permutation importance"]
        self.assertEqual(importance[0][0], "b")
        self.assertGreater(importance[0][1], 0.9)
        self.assertLess(abs(importance[1][1]), 1e-12)

    def test_compare_and_multiclass(self):
        rows = [["ABC"[i % 3], i % 4, i % 5, i % 6] for i in range(90)]
        r = tables(run("compare_class", rows, thirdCls="neighbors", treeCount=10, classFocus="A"))
        self.assertEqual(len(r["Held-out performance"]), 4)
        self.assertEqual(len(r["Focus class probabilities"][0]), 4)
        for name, values in r.items():
            if name.startswith("Predictions · "):
                probs = np.array([r[4:] for r in values])
                close(probs.sum(axis=1), 1)
                self.assertEqual([r[3] for r in values], ["ABC"[j] for j in probs.argmax(axis=1)])

    def test_all_estimators(self):
        for name, models in [("predict_class", CLS), ("predict_numeric", REG)]:
            for model in models:
                with self.subTest(method=name, model=model):
                    args = {("classifier" if name == "predict_class" else "regressor"): model}
                    r = tables(run(name, foldCount=3, treeCount=10, **args))
                    self.assertTrue(np.isfinite(r["Held-out performance"][0][2]))
                    self.assertEqual(len(first(r, "New rows")), 3)

    def test_refusals(self):
        for key, options in [
            ("compare_class", dict(thirdCls="forest")),
            ("predict_numeric", dict(modelFactors=7)),
            ("predict_class", dict(classFocus="missing")),
            ("predict_class", dict(modelValidate="set")),
            ("predict_numeric", dict(neighborCount=660, regressor="neighbors")),
        ]:
            with self.assertRaises(ValueError):
                run(key, **options)


if __name__ == "__main__":
    unittest.main()
