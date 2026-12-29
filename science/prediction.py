"""Prediction on held-out data, with fold-specific preparation and transparent scores.

Training rows, validation rows and rows to predict are kept separate. The final
refit is used for model summaries and for new observations with no response.
No model object or executable data is serialized.
"""

from dataclasses import dataclass
import warnings
import numpy as np
from core import method, require, missing, finite, series
from clustering import sklearn_version

PREDICT = "Predict and validate"
CLASSIFY = {"predict_class", "compare_class"}
COMPARE = {"compare_class", "compare_numeric"}
LINEAR = {"ridge", "elastic", "lasso", "logistic", "l1_logistic", "elastic_logistic"}
TREE = {"tree", "forest", "extra", "boost"}
SIZE = {"forest", "extra", "boost"}
MODEL = {
    "ridge": "Ridge regression",
    "linear": "Linear regression",
    "lasso": "Lasso",
    "elastic": "Elastic net",
    "robust": "Huber regression",
    "pls": "Partial least squares",
    "logistic": "Logistic · L2",
    "l1_logistic": "Logistic · L1",
    "elastic_logistic": "Logistic · elastic net",
    "lda": "Linear discriminant",
    "qda": "Quadratic discriminant",
    "gaussian": "Gaussian naïve Bayes",
    "neighbors": "Nearest neighbors",
    "tree": "Decision tree",
    "forest": "Random forest",
    "extra": "Extra trees",
    "boost": "Gradient boosting",
    "svm": "Support vector machine",
    "neural": "Neural network",
}
SHARED = ["neighbors", "tree", "forest", "extra", "boost", "svm", "neural"]
REG = ["ridge", "linear", "lasso", "elastic", "robust", "pls", *SHARED]
CLS = ["logistic", "l1_logistic", "elastic_logistic", "lda", "qda", "gaussian", *SHARED]
VALIDATE = ["modelValidate", "foldCount", "forecastGap", "modelFactors", "modelMissing", "modelScale", "seed"]
CLASS = ["classFocus", "classCutoff"]
PARAMS = [
    "modelPenalty",
    "modelTune",
    "penaltyMix",
    "neighborCount",
    "treeCount",
    "treeDepth",
    "leafSize",
    "boostRate",
    "modelKernel",
    "modelCost",
    "neuralWidth",
    "modelSteps",
]
REGPARAMS = ["plsCount", "svmEpsilon"]
INSPECT = ["modelInspect", "permutationTimes"]
HELP = "Choose a response followed by predictors. Leave the response blank for new rows to predict. Validation uses training-only preprocessing."
SCHEMES = {
    "folds": "Shuffled folds",
    "groups": "Group by subject",
    "assigned": "Preassigned folds",
    "set": "Separate test set",
    "forecast": "Walk forward",
}
KEYWORDS = {
    "predict_numeric": "machine learning ML regression train predict holdout cross validation CV linear ridge L1 L2 lasso elastic net robust Huber PLS random forest kNN neural network support vector regression",
    "predict_class": "machine learning ML train predict classification cross validation logistic L1 L2 lasso elastic net LDA QDA discriminant naive Bayes KNN SVM decision tree random forest neural network",
    "compare_numeric": "compare regression models out of fold RMSE random forest PLS regularization predictions benchmark validation",
    "compare_class": "compare classifiers held out ROC precision recall accuracy Brier log loss benchmark validation",
}


def register(c, a, select, number, check, vector):
    def menu(values):
        return "|".join(k + "=" + MODEL[k] for k in values)

    def choices(vals, first):
        return [first] + [k for k in vals if k != first]

    c.update(
        regressor=select("Regression model", menu(REG)),
        classifier=select("Classifier", menu(CLS)),
        compareReg=select("Second model", menu(choices(REG, "forest"))),
        thirdReg=select("Third model", "none=None|" + menu(REG)),
        compareCls=select("Second model", menu(choices(CLS, "forest"))),
        thirdCls=select("Third model", "none=None|" + menu(CLS)),
        modelValidate=select("Validation", "|".join(k + "=" + v for k, v in SCHEMES.items())),
        foldCount=number("Validation folds", 5, 2, 20, 1),
        forecastGap=number("Gap in rows", 0, 0, 500, 1),
        modelFactors=number("Categorical predictors first", 0, 0, 24, 1),
        modelMissing=select(
            "Missing predictors", "omit=Omit incomplete rows|impute=Training median or missing level"
        ),
        modelScale=check("Standardize numeric predictors", True),
        classFocus=dict(type="classLabel", label="Class for ROC and precision", default="", maximum=100),
        classCutoff=number("Binary decision threshold", 0.5, 0, 1),
        modelPenalty=number("Penalty α", 1, 1e-8, 1e7),
        modelTune=check("Choose penalty in nested folds"),
        penaltyMix=number("L1 fraction", 0.5, 0.001, 0.999),
        neighborCount=number("Number of neighbors", 5, 1, 1000, 1),
        treeCount=number("Number of trees", 75, 5, 500, 1),
        treeDepth=number("Maximum depth (0 = unlimited)", 4, 0, 48, 1),
        leafSize=number("Minimum rows per leaf", 2, 1, 500, 1),
        boostRate=number("Learning rate", 0.08, 0.0001, 2),
        modelKernel=select("SVM kernel", "rbf=Radial basis|linear=Linear|poly=Polynomial"),
        modelCost=number("SVM cost C", 1, 1e-6, 1e6),
        neuralWidth=number("Hidden layer width", 12, 2, 128, 1),
        modelSteps=number("Maximum iterations", 1000, 25, 10000, 1),
        plsCount=number("PLS components", 2, 1, 40, 1),
        svmEpsilon=number("SVR ε", 0.1, 0, 1e5),
        modelInspect=check("Held-out permutation importance"),
        permutationTimes=number("Repeats per feature", 5, 2, 30, 1),
    )
    a.update(KEYWORDS)


def sample(name, rng):
    if name not in KEYWORDS:
        return None
    n = 114
    x = rng.normal(size=(n, 4))
    x[:, 1] += 0.45 * x[:, 0]
    eta = 1.8 * x[:, 0] - 0.9 * x[:, 1] + 0.65 * x[:, 2] + 1.1 * x[:, 2] ** 2 - 0.8
    if name in CLASSIFY:
        from scipy.special import expit

        y = (rng.random(n) < expit(eta)).astype(int)
        title = "Class"
    else:
        y = (eta + rng.normal(0, 0.8, n)).round(5)
        title = "Response"
    return [title, "A", "B", "C", "D"], [
        [v if i < n - 3 else None, *row] for i, (v, row) in enumerate(zip(y.tolist(), x.round(5).tolist()))
    ]


def label(v):
    if isinstance(v, (float, int)) and float(v).is_integer():
        return str(int(v))
    return str(v).strip()


@dataclass
class Study:
    classification: bool
    X: np.ndarray
    y: np.ndarray
    known: np.ndarray
    unseen: np.ndarray
    rows: np.ndarray
    features: list
    factors: int
    blocks: np.ndarray
    scheme: str
    classes: list
    focus: int
    threshold: float
    standardize: bool
    seed: int


def prepare(a):
    classification = a.key in CLASSIFY
    scheme = a.opt("modelValidate", "folds")
    split = scheme in {"groups", "assigned", "set"}
    start = 1 + int(split)
    features = a.names[start:]
    require(features, "Choose at least one predictor in addition to the response and validation column.")
    require(
        a.n <= 12000 and len(features) <= 100 and a.n * len(features) <= 480000,
        "Use up to 12,000 rows, 100 features and 480,000 measurements for prediction.",
    )
    factors = a.int("modelFactors", 0, 0, min(len(features), 24))
    keep_missing = a.opt("modelMissing", "omit") == "impute"
    rows = []
    targets = []
    measurements = []
    blocks = []
    known = []
    unseen = []
    for i, r in enumerate(a.rows):
        obs = r[start:]
        if all(missing(v) for v in obs) or (not keep_missing and any(missing(v) for v in obs)):
            a._dropped.add((i, None))
            continue
        measured = not missing(r[0])
        if measured and split:
            require(not missing(r[1]), f"Assign a validation group or split in row {i + 1}.")
        blocks.append(label(r[1]) if measured and split else "")
        measures = []
        for j, v in enumerate(obs):
            if j < factors:
                if missing(v):
                    measures.append("(Missing)")
                else:
                    require(len(label(v)) <= 100, "Use category labels of at most 100 characters.")
                    measures.append(label(v))
            else:
                measures.append(
                    np.nan if missing(v) else finite(v, f"{features[j]} in row {i + 1}", -1e35, 1e35)
                )
        if measured:
            known.append(len(rows))
        else:
            unseen.append(len(rows))
        targets.append(
            (label(r[0]) if classification else finite(r[0], "response in row " + str(i + 1), -1e35, 1e35))
            if measured
            else None
        )
        rows.append(i + 1)
        measurements.append(measures)
    require(
        len(known) >= 8,
        "Use at least eight complete rows with observed responses, plus any new rows to predict.",
    )
    x = np.array(measurements, dtype=object)
    require(
        all(len(set(x[known, j])) <= 40 for j in range(factors)),
        "Use at most 40 levels for each categorical predictor. Remove row IDs from the features.",
    )
    require(
        sum(len(set(x[known, j])) for j in range(factors)) + len(features) - factors <= 160,
        "Reduce the number of encoded features to 160.",
    )
    classes = []
    focus = 0
    threshold = 0.5
    if classification:
        classes = sorted({targets[j] for j in known})
        require(
            2 <= len(classes) <= 12 and all(len(k) <= 100 for k in classes),
            "Use 2–12 classes with labels of at most 100 characters.",
        )
        target = a.opt("classFocus", "") or classes[-1]
        require(target in classes, "Choose a class present in the response column.")
        focus = classes.index(target)
        threshold = a.number("classCutoff", 0.5, 0, 1)
        y = np.array([classes.index(v) if v is not None else -1 for v in targets], int)
    else:
        y = np.asarray(targets, float)
        require(np.ptp(y[known]) > 0, "Use a varying numeric response.")
    if keep_missing:
        a.note(
            "Each training split determines its own numeric medians. A missing category is represented by a separate level. Rows without any predictor measurements are omitted."
        )
    if factors:
        a.note(
            "Categorical predictors precede numeric predictors. Indicator coding omits the first sorted level. Levels absent from training use the reference coding."
        )
    if unseen:
        a.note(
            f"{len(unseen)} row(s) with blank responses are reserved for prediction and excluded from validation and training."
        )
    return Study(
        classification,
        x,
        y,
        np.asarray(known, int),
        np.asarray(unseen, int),
        np.array(rows),
        features,
        factors,
        np.asarray(blocks),
        scheme,
        classes,
        focus,
        threshold,
        a.opt("modelScale", True),
        a.seed,
    )


def folds(study, idx, count, *, inner=False, gap=0):
    from sklearn.model_selection import (
        GroupKFold,
        StratifiedGroupKFold,
        KFold,
        StratifiedKFold,
        TimeSeriesSplit,
    )

    s = study
    group = s.blocks[idx]
    x = s.X[idx]
    y = s.y[idx]
    kind = s.scheme
    if inner and kind == "set":
        kind = "folds"
    seed = s.seed + (10019 if inner else 0)
    if kind == "set":
        labels = np.array([v.strip().lower() for v in group])
        train = np.isin(labels, ["0", "train", "training"])
        test = np.isin(labels, ["1", "test", "validation", "validate"])
        require(
            (train | test).all() and train.sum() >= 4 and test.sum() >= 2,
            "Mark each observed row as train or test (0 or 1). Use at least four training and two test observations.",
        )
        result = [("Test", idx[train], idx[test])]
    elif kind == "assigned":
        ids = list(dict.fromkeys(group))
        require(2 <= len(ids) <= 20, "Use 2–20 distinct held-out fold labels.")
        result = [(v, idx[group != v], idx[group == v]) for v in ids]
    else:
        if inner:
            count = min(count, len(idx))
        if kind == "groups":
            ngroups = len(set(group))
            if inner:
                count = min(count, ngroups)
            require(2 <= count <= ngroups, "Use fewer folds or provide more independent groups.")
            cls = StratifiedGroupKFold if s.classification else GroupKFold
            splitter = cls(n_splits=count, shuffle=True, random_state=seed).split(x, y, group)
        elif kind == "forecast":
            require(count < len(idx), "Choose fewer validation folds.")
            splitter = TimeSeriesSplit(n_splits=count, gap=gap).split(x)
        else:
            if s.classification:
                minimum = np.bincount(y, minlength=len(s.classes)).min()
                if inner:
                    count = min(count, minimum)
                require(
                    2 <= count <= minimum,
                    "Reduce folds or supply more observations per class. Every class must cover all stratified folds.",
                )
            require(count <= len(idx), "Use at most one fold per measured row.")
            cls = StratifiedKFold if s.classification else KFold
            splitter = cls(n_splits=int(count), shuffle=True, random_state=seed).split(x, y)
        result = [(str(i + 1), idx[fit], idx[hold]) for i, (fit, hold) in enumerate(splitter)]
    for name, train, test in result:
        require(
            len(train) >= 3 and len(test) > 0,
            "Use at least three observations per training fold and one validation observation.",
        )
        if s.classification:
            require(
                len(set(s.y[train])) == len(s.classes),
                "Each training split must include every class. Change validation or supply more observations.",
            )
        if s.factors < s.X.shape[1]:
            require(
                np.isfinite(np.asarray(s.X[train, s.factors :], float)).any(axis=0).all(),
                "A numeric feature is completely missing in one training split.",
            )
    return result


def processor(s):
    from sklearn.compose import ColumnTransformer
    from sklearn.impute import SimpleImputer
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import StandardScaler, OneHotEncoder

    transformers = []
    if s.factors < len(s.features):
        steps = [("impute", SimpleImputer(strategy="median", keep_empty_features=True))]
        if s.standardize:
            steps.append(("scale", StandardScaler()))
        transformers.append(("numeric", Pipeline(steps), list(range(s.factors, len(s.features)))))
    if s.factors:
        transformers.append(
            (
                "category",
                OneHotEncoder(handle_unknown="ignore", drop="first", sparse_output=False),
                list(range(s.factors)),
            )
        )
    return ColumnTransformer(transformers, sparse_threshold=0, n_jobs=1)


def estimator(a, s, key, train, penalty, seed):
    from sklearn import linear_model as lm
    from sklearn.pipeline import Pipeline
    from sklearn.ensemble import (
        RandomForestClassifier,
        RandomForestRegressor,
        ExtraTreesClassifier,
        ExtraTreesRegressor,
        GradientBoostingClassifier,
        GradientBoostingRegressor,
    )
    from sklearn.neighbors import KNeighborsClassifier, KNeighborsRegressor
    from sklearn.neural_network import MLPClassifier, MLPRegressor
    from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor
    from sklearn.svm import SVC, SVR

    cat = s.classification
    iterations = a.int("modelSteps", 1000, 25, 10000)
    mix = a.number("penaltyMix", 0.5, 0.001, 0.999)
    if key == "ridge":
        m = lm.Ridge(alpha=penalty)
    elif key == "linear":
        m = lm.LinearRegression()
    elif key == "lasso":
        m = lm.Lasso(alpha=penalty, max_iter=iterations)
    elif key == "elastic":
        m = lm.ElasticNet(alpha=penalty, l1_ratio=mix, max_iter=iterations)
    elif key == "robust":
        m = lm.HuberRegressor(max_iter=iterations)
    elif key == "pls":
        from sklearn.cross_decomposition import PLSRegression

        count = a.int("plsCount", 2, 1, 40)
        require(
            count <= len(train) - 1 and count <= len(s.features),
            "Use at most as many PLS components as predictors and fewer than the number of training rows.",
        )
        m = PLSRegression(n_components=count, scale=False, max_iter=iterations)
    elif key in ("logistic", "l1_logistic", "elastic_logistic"):
        ratio = {"logistic": 0.0, "l1_logistic": 1.0, "elastic_logistic": mix}[key]
        m = lm.LogisticRegression(
            alpha=penalty,
            solver="lbfgs" if ratio == 0 else "saga",
            l1_ratio=ratio,
            max_iter=iterations,
            random_state=seed,
        )
    elif key in ("lda", "qda"):
        from sklearn.discriminant_analysis import LinearDiscriminantAnalysis, QuadraticDiscriminantAnalysis

        m = LinearDiscriminantAnalysis() if key == "lda" else QuadraticDiscriminantAnalysis()
    elif key == "gaussian":
        from sklearn.naive_bayes import GaussianNB

        m = GaussianNB()
    elif key == "neighbors":
        k = a.int("neighborCount", 5, 1, 1000)
        require(k <= len(train), "Use fewer neighbors than the smallest training set.")
        m = (KNeighborsClassifier if cat else KNeighborsRegressor)(n_neighbors=k, n_jobs=1)
    elif key in TREE:
        depth = a.int("treeDepth", 4, 0, 48)
        common = dict(max_depth=depth or None, min_samples_leaf=a.int("leafSize", 2, 1, 500), random_state=seed)
        if key == "tree":
            m = (DecisionTreeClassifier if cat else DecisionTreeRegressor)(**common)
        else:
            common["n_estimators"] = a.int("treeCount", 75, 5, 500)
            if key == "boost":
                m = (GradientBoostingClassifier if cat else GradientBoostingRegressor)(
                    learning_rate=a.number("boostRate", 0.08, 0.0001, 2), **common
                )
            else:
                cls = (
                    (RandomForestClassifier if cat else RandomForestRegressor)
                    if key == "forest"
                    else (ExtraTreesClassifier if cat else ExtraTreesRegressor)
                )
                m = cls(n_jobs=1, **common)
    elif key == "neural":
        require(len(train) <= 3000, "Use up to 3,000 rows for a neural network.")
        m = (MLPClassifier if cat else MLPRegressor)(
            hidden_layer_sizes=(a.int("neuralWidth", 12, 2, 128),),
            activation="relu",
            solver="lbfgs",
            max_iter=iterations,
            random_state=seed,
        )
    elif key == "svm":
        require(len(train) <= 4000, "Use up to 4,000 training rows for a support vector machine.")
        kw = dict(
            C=a.number("modelCost", 1, 1e-6, 1e6),
            kernel=a.opt("modelKernel", "rbf"),
            gamma="scale",
            cache_size=64,
        )
        if cat:
            from sklearn.calibration import CalibratedClassifierCV

            require(
                s.scheme != "forecast",
                "Use another classifier for walk-forward validation. The SVM needs internal calibration splits.",
            )
            partitions = folds(s, train, 3, inner=True)
            index = {k: j for j, k in enumerate(train)}
            cv = [(np.array([index[j] for j in x]), np.array([index[j] for j in y])) for _, x, y in partitions]
            require(
                all(len(np.unique(s.y[b])) == len(s.classes) for _, _, b in partitions),
                "Calibration needs examples of each class in every internal fold.",
            )
            base = Pipeline([("features", processor(s)), ("predictor", SVC(**kw, random_state=seed))])
            return CalibratedClassifierCV(base, method="sigmoid", cv=cv, n_jobs=1, ensemble=True)
        m = SVR(**kw, epsilon=a.number("svmEpsilon", 0.1, 0, 1e5))
    else:
        raise ValueError("Choose a supported model.")
    return Pipeline([("features", processor(s)), ("predictor", m)])


def fit(a, s, key, train, penalty, seed):
    model = estimator(a, s, key, train, penalty, seed)
    return model.fit(s.X[train], s.y[train])


def predict(s, model, x):
    if s.classification:
        p = np.asarray(model.predict_proba(x))
        require(
            p.shape == (len(x), len(s.classes))
            and np.isfinite(p).all()
            and np.all(p >= 0)
            and np.allclose(p.sum(axis=1), 1, atol=1e-7),
            "Probabilities are undefined. Inspect the training data and model assumptions.",
        )
        return p
    values = np.asarray(model.predict(x), float).reshape(-1)
    require(np.isfinite(values).all(), "Predictions are not finite. Inspect the predictors.")
    return values


def point_loss(s, y, p):
    if s.classification:
        return -np.log(np.clip(p[np.arange(len(y)), y], 1e-15, 1))
    return (p - y) ** 2


def loss(s, values):
    return float(np.mean(values) if s.classification else np.sqrt(np.mean(values)))


def tune(a, s, key, train, seed):
    initial = a.number("modelPenalty", 1, 1e-8, 1e7)
    if key not in LINEAR or not a.opt("modelTune", False):
        return initial, None
    sets = folds(s, train, 3, inner=True, gap=a.int("forecastGap", 0, 0, 500))
    scores = []
    for value in initial * 10.0 ** np.arange(-2, 3):
        losses = []
        for j, (_, tr, te) in enumerate(sets):
            model = fit(a, s, key, tr, value, seed + j)
            pred = predict(s, model, s.X[te])
            losses.extend(point_loss(s, s.y[te], pred))
        scores.append((value, loss(s, losses)))
    return min(scores, key=lambda item: item[1])[0], scores


def hard(s, p):
    if len(s.classes) == 2:
        return np.where(p[:, s.focus] >= s.threshold, s.focus, 1 - s.focus)
    return p.argmax(axis=1)


def metrics(s, idx, values):
    from sklearn import metrics as sk

    y = s.y[idx]
    p = values[idx]
    if s.classification:
        prediction = hard(s, p)
        pr = p[:, s.focus]
        target = (y == s.focus).astype(int)
        both = 0 < target.sum() < len(y)
        cm = sk.confusion_matrix(y, prediction, labels=range(len(s.classes)))
        denom = cm.sum(axis=1)
        recall = np.mean(cm.diagonal() / denom) if denom.min() > 0 else None
        return [
            len(idx),
            float(np.mean(prediction == y)),
            recall,
            sk.f1_score(y, prediction, labels=range(len(s.classes)), average="macro", zero_division=0),
            loss(s, point_loss(s, y, p)),
            np.mean((pr - target) ** 2),
            sk.roc_auc_score(target, pr) if both else None,
            sk.average_precision_score(target, pr) if both else None,
        ]
    error = p - y
    total = np.sum((y - y.mean()) ** 2)
    return [
        len(idx),
        np.sqrt(np.mean(error**2)),
        np.abs(error).mean(),
        np.median(np.abs(error)),
        np.mean(error),
        1 - np.sum(error**2) / total if total > 0 else None,
        np.corrcoef(y, p)[0, 1] if total > 0 and np.ptp(p) > 0 else None,
    ]


def baseline(s, train):
    if s.classification:
        return np.bincount(s.y[train], minlength=len(s.classes)) / len(train)
    return s.y[train].mean()


def describe_fit(a, s, key, model):
    """Report the final refit, not a combination of incompatible fold models."""
    if not hasattr(model, "named_steps"):
        return
    pre = model.named_steps["features"]
    fitted = model.named_steps["predictor"]
    names = []
    offset = []
    scale = []
    description = []
    if "numeric" in pre.named_transformers_:
        block = pre.named_transformers_["numeric"].named_steps
        median = block["impute"].statistics_
        for i, k in enumerate(s.features[s.factors :]):
            m = block["scale"].mean_[i] if "scale" in block else 0
            d = block["scale"].scale_[i] if "scale" in block else 1
            names.append(k)
            offset.append(m)
            scale.append(d)
            description.append([k, k, m, d, median[i], ""])
    if "category" in pre.named_transformers_:
        encoder = pre.named_transformers_["category"]
        for k, levels in zip(s.features, encoder.categories_):
            for level in levels[1:]:
                name = k + " = " + str(level)
                names.append(name)
                offset.append(0)
                scale.append(1)
                description.append([k, name, 0, 1, "", str(levels[0])])
    a.table("Final encoding", ["Predictor", "Term", "Center", "Scale", "Median", "Reference"], description)
    if hasattr(fitted, "coef_") and key != "svm":
        beta = np.atleast_2d(fitted.coef_)
        if key == "pls":
            intercept = np.asarray(fitted.predict(np.zeros((1, len(names))))).reshape(-1)
        else:
            intercept = np.atleast_1d(fitted.intercept_)
        raw = beta / np.asarray(scale)
        raw_intercept = intercept - raw @ np.asarray(offset)
        response = [a.names[0]] if not s.classification else s.classes[1:] if len(s.classes) == 2 else s.classes
        table = []
        for j, k in enumerate(response):
            table.append([k, "Intercept", intercept[j], raw_intercept[j]])
            for term, v, w in zip(names, beta[j], raw[j]):
                table.append([k, term, v, w])
        a.table("Final coefficients", ["Response", "Term", "Processed coefficient", "Original scale"], table)
        if key in {"logistic", "l1_logistic", "elastic_logistic"}:
            a.note(
                "Coefficients are on the logit scale. Binary logistic coefficients model the second sorted class against the first, regardless of the ROC focus."
            )
        elif key == "lda":
            a.note("Discriminant coefficients define class scores.")
        if len(beta) == 1 and len(names) <= 24:
            order = np.argsort(np.abs(beta[0]))
            a.plot(
                "Final coefficients",
                "",
                "Processed coefficient",
                [series("Coefficient", "bar", np.arange(len(names)), beta[0, order])],
                categories=[names[i] for i in order],
                horizontal=True,
                legend=False,
            )
    if hasattr(fitted, "feature_importances_"):
        values = fitted.feature_importances_
        a.table(
            "Training impurity importance",
            ["Term", "Importance"],
            [[names[i], values[i]] for i in np.argsort(-values)],
        )
        a.note(
            "Impurity importance describes training splits. It favors features with many cut points. Use held-out permutation importance to check predictive reliance."
        )
    if key == "pls":
        for name, load in [("PLS weights", fitted.x_weights_), ("PLS loadings", fitted.x_loadings_)]:
            a.table(
                name,
                ["Term", *[f"PLS {j + 1}" for j in range(load.shape[1])]],
                [[n, *v] for n, v in zip(names, load)],
            )


def predicted_rows(a, s, idx, values, assignments, heading, actual):
    if s.classification:
        predicted = hard(s, values)
        headers = ["Predicted", *[f"P({k})" for k in s.classes]]
        outputs = [[s.classes[j], *v] for j, v in zip(predicted, values)]
    else:
        headers = ["Predicted", *(["Residual"] if actual else [])]
        outputs = [[v, *([s.y[i] - v] if actual else [])] for i, v in zip(idx, values)]
    leading = ["Input row", *(["Fold", "Observed"] if actual else [])]

    def left(j):
        if not actual:
            return [s.rows[j]]
        y = s.classes[s.y[j]] if s.classification else s.y[j]
        return [s.rows[j], assignments[j], y]

    a.table(heading, [*leading, *headers], [[*left(j), *v] for j, v in zip(idx, outputs)])


def importance(a, s, values, losses, held):
    error = loss(s, point_loss(s, s.y[held], values[held]))
    change = np.mean(losses, axis=2)
    if not s.classification:
        change = np.sqrt(change)
    change -= error
    order = np.argsort(-change.mean(axis=1))
    measure = "Δ log loss" if s.classification else "Δ RMSE"
    a.table(
        "Permutation importance",
        ["Predictor", measure, "Shuffle SD", "Repeats"],
        [[s.features[j], change[j].mean(), change[j].std(ddof=1), change.shape[1]] for j in order],
    )
    order = order[:20][::-1]
    a.plot(
        "Held-out permutation importance",
        "",
        measure,
        [series("Increase in loss", "bar", np.arange(len(order)), change.mean(axis=1)[order])],
        categories=[s.features[j] for j in order],
        horizontal=True,
        legend=False,
    )
    a.note(
        "Increase in pooled held-out loss after permuting one raw predictor within each validation split. Shuffle SD describes variability over shuffles. Correlation or repeated measures can distort importance. It is not a causal effect."
    )


def regress_plots(a, s, idx, by_key):
    y = s.y[idx]
    marks = []
    residuals = []
    curves = []
    extrema = [min(y), max(y)]
    for j, (key, value) in enumerate(by_key.items()):
        p = value[idx]
        marks.append(series(MODEL[key], "points", y, p, paint=j))
        residuals.append(series(MODEL[key], "points", p, y - p, paint=j))
        curves.append(
            series(MODEL[key], "line", np.sort(np.abs(y - p)), (np.arange(len(y)) + 1) / len(y), paint=j)
        )
        extrema.extend([min(p), max(p)])
    bounds = [min(extrema), max(extrema)]
    a.plot(
        "Held-out predictions",
        "Observed",
        "Predicted",
        marks + [series("Identity", "dash", bounds, bounds, paint=5)],
    )
    a.plot(
        "Held-out residuals",
        "Predicted",
        "Observed − predicted",
        residuals + [series("Zero", "dash", bounds, [0, 0], paint=5)],
    )
    a.plot("Absolute errors", "Absolute error", "Cumulative fraction", curves, legend=len(curves) > 1)
    if s.scheme == "forecast":
        a.plot(
            "Forward validation",
            "Input row",
            a.names[0],
            [
                series("Observed", "linepoints", s.rows[idx], y, paint=5),
                *[
                    series(MODEL[key], "line", s.rows[idx], value[idx], paint=j)
                    for j, (key, value) in enumerate(by_key.items())
                ],
            ],
        )


def classification_plots(a, s, idx, by_key):
    from sklearn import metrics as sk

    y = s.y[idx]
    target = (y == s.focus).astype(int)
    roc = []
    pr = []
    calibration = []
    matrices = []
    table = []
    for j, (key, value) in enumerate(by_key.items()):
        p = value[idx]
        score = p[:, s.focus]
        predicted = hard(s, p)
        if 0 < target.sum() < len(y):
            fpr, tpr, cut = sk.roc_curve(target, score, drop_intermediate=False)
            roc.append(series(MODEL[key], "line", fpr, tpr, paint=j))
            precision, recall, thresholds = sk.precision_recall_curve(target, score)
            pr.append(series(MODEL[key], "line", recall[::-1], precision[::-1], paint=j))
            a.table(
                "ROC · " + MODEL[key],
                ["Threshold", "False positive rate", "Sensitivity"],
                [[v if np.isfinite(v) else "Above maximum", x, z] for v, x, z in zip(cut, fpr, tpr)],
            )
        bins = np.minimum(9, np.floor(10 * score).astype(int))
        pairs = []
        for k in np.unique(bins):
            keep = bins == k
            x = score[keep].mean()
            z = target[keep].mean()
            pairs.append([x, z])
            table.append([MODEL[key], int(k) + 1, sum(keep), x, z])
        calibration.append(series(MODEL[key], "linepoints", *np.asarray(pairs).T, paint=j))
        cm = sk.confusion_matrix(y, predicted, labels=np.arange(len(s.classes)))
        matrices.append((key, cm))
        a.table(
            "Observed × predicted · " + MODEL[key],
            ["Observed", *s.classes],
            [[v, *r] for v, r in zip(s.classes, cm)],
        )
    if roc:
        a.plot(
            "Held-out ROC · " + s.classes[s.focus],
            "False positive rate",
            "Sensitivity",
            roc + [series("Chance", "dash", [0, 1], [0, 1], paint=5)],
            bounds=[0, 1, 0, 1],
        )
        a.plot(
            "Precision–recall · " + s.classes[s.focus],
            "Recall",
            "Precision",
            pr + [series("Prevalence", "dash", [0, 1], [target.mean()] * 2, paint=5)],
            bounds=[0, 1, 0, 1],
        )
    else:
        a.note(
            "Only one response class was available for the ROC focus in validation. AUC and precision–recall are unavailable."
        )
    a.plot(
        "Calibration · " + s.classes[s.focus],
        "Predicted probability",
        "Observed fraction",
        calibration + [series("Ideal", "dash", [0, 1], [0, 1], paint=5)],
        bounds=[0, 1, 0, 1],
    )
    a.table("Calibration", ["Model", "Probability bin", "N", "Mean prediction", "Observed fraction"], table)
    from validation import grid

    for key, cm in matrices:
        grid(a, "Confusion · " + MODEL[key], cm, s.classes, s.classes)


def training(a):
    s = prepare(a)
    sklearn_version(a)
    family = CLS if s.classification else REG
    key = "classifier" if s.classification else "regressor"
    keys = [a.opt(key, family[0])]
    if a.key in COMPARE:
        option = "Cls" if s.classification else "Reg"
        keys.append(a.opt("compare" + option, "forest"))
        extra = a.opt("third" + option, "none")
        if extra != "none":
            keys.append(extra)
        require(len(set(keys)) == len(keys), "Choose distinct models to compare.")
    count = a.int("foldCount", 5, 2, 20)
    gap = a.int("forecastGap", 0, 0, 500)
    partitions = folds(s, s.known, count, gap=gap)
    held = np.sort(np.concatenate([test for name, train, test in partitions]))
    final = partitions[0][1] if s.scheme == "set" else s.known
    require(len(held) == len(set(held)), "Validation rows must be disjoint across folds.")
    inspect = a.opt("modelInspect", False)
    repeats = a.int("permutationTimes", 5, 2, 30)
    if inspect:
        require(
            len(s.features) * len(held) * repeats <= 320000
            and len(s.features) * len(partitions) * repeats <= 800,
            "Reduce the number of folds, features or shuffles to inspect importance.",
        )
    if any(k in SIZE for k in keys):
        require(
            len(partitions) * a.int("treeCount", 75, 5, 500) * len(held) <= 20_000_000,
            "Reduce folds, trees or rows for this ensemble.",
        )
    if a.opt("modelTune", False) or "svm" in keys and s.classification:
        require(len(partitions) <= 10, "Use at most ten outer folds for internal calibration or tuning.")
    n = len(s.rows)
    shape = (n, len(s.classes)) if s.classification else (n,)
    by_key = {}
    new = {}
    perf = []
    byfold = []
    tunings = []
    assignment = np.full(n, "", object)
    final_model = None
    reference = np.full(shape, np.nan)
    results = (
        [
            "N",
            "Accuracy",
            "Balanced accuracy",
            "Macro F1",
            "Log loss",
            "Focus Brier",
            "Focus ROC AUC",
            "Focus AP",
        ]
        if s.classification
        else ["N", "RMSE", "MAE", "Median AE", "Mean bias", "R²", "Pearson r"]
    )
    for m in keys:
        full = np.full(shape, np.nan)
        shuffled = np.zeros((len(s.features), repeats, n)) if inspect else None
        for number, (fold, train, test) in enumerate(partitions):
            seed = s.seed + 31 * number
            penalty, sweep = tune(a, s, m, train, seed)
            if sweep is not None:
                tunings.extend([[MODEL[m], fold, v, e, "Yes" if penalty == v else ""] for v, e in sweep])
            model = fit(a, s, m, train, penalty, seed)
            full[test] = predict(s, model, s.X[test])
            reference[test] = baseline(s, train)
            assignment[test] = fold
            byfold.append([MODEL[m], fold, len(train), *metrics(s, test, full)])
            if inspect and len(test) > 1:
                for j in range(len(s.features)):
                    tmp = s.X[test].copy()
                    for r in range(repeats):
                        tmp[:, j] = s.X[a.rng.permutation(test), j]
                        shuffled[j, r, test] = point_loss(s, s.y[test], predict(s, model, tmp))
            elif inspect:
                raise ValueError("Permutation importance requires at least two held-out rows in each fold.")
        by_key[m] = full
        perf.append([MODEL[m], *metrics(s, held, full)])
        if len(keys) == 1 or len(s.unseen):
            penalty, sweep = tune(a, s, m, final, s.seed)
            if sweep is not None:
                tunings.extend([[MODEL[m], "Final", v, e, "Yes" if penalty == v else ""] for v, e in sweep])
            final_model = fit(a, s, m, final, penalty, s.seed)
            if len(s.unseen):
                new[m] = predict(s, final_model, s.X[s.unseen])
    perf.append(["Training prior" if s.classification else "Training mean", *metrics(s, held, reference)])
    a.table("Held-out performance", ["Model", *results], perf)
    a.table("Validation folds", ["Model", "Fold", "Training N", *results], byfold)
    if len(keys) == 1:
        v = perf[0]
        if s.classification:
            a.highlight(
                ("Held out", len(held)), ("Accuracy", 100 * v[2], "%"), ("ROC AUC", v[7]), ("Log loss", v[5])
            )
        else:
            a.highlight(("Held out", len(held)), ("RMSE", v[2]), ("MAE", v[3]), ("R²", v[6]))
    else:
        col = 5 if s.classification else 2
        a.highlight(
            ("Held out", len(held)),
            *[(r[0] + (" · Log loss" if s.classification else " · RMSE"), r[col]) for r in perf[:-1]],
        )
    if s.classification:
        a.table(
            "Focus class probabilities",
            ["Truth", *[MODEL[k] for k in keys]],
            [[int(s.y[i] == s.focus), *[by_key[k][i, s.focus] for k in keys]] for i in held],
        )
        classification_plots(a, s, held, by_key)
        a.note(
            f"Focus = {s.classes[s.focus]} versus the rest for ROC AUC, average precision (AP), calibration and Brier score. Log loss uses all classes and a probability floor of 10⁻¹⁵."
        )
        if len(s.classes) == 2:
            a.note(f"Classify as {s.classes[s.focus]} at probability ≥ {s.threshold:g}.")
        else:
            a.note(
                "Predicted class is the largest probability. The binary threshold does not apply to multiclass responses."
            )
    else:
        a.table(
            "Held-out estimates",
            ["Observed", *[MODEL[k] for k in keys]],
            [[s.y[i], *[by_key[k][i] for k in keys]] for i in held],
        )
        regress_plots(a, s, held, by_key)
    for k in keys:
        predicted_rows(a, s, held, by_key[k][held], assignment, "Predictions · " + MODEL[k], True)
        if len(s.unseen):
            predicted_rows(a, s, s.unseen, new[k], None, "New rows · " + MODEL[k], False)
    a.table(
        "Split assignments",
        ["Input row", "Validation fold", "Validation unit"],
        [[s.rows[i], assignment[i] or "Training only", s.blocks[i]] for i in s.known],
    )
    if tunings:
        a.table(
            "Inner validation",
            [
                "Model",
                "Outer fold",
                "Penalty α",
                "Inner log loss" if s.classification else "Inner RMSE",
                "Selected",
            ],
            tunings,
        )
        a.note(
            "Nested validation selects a penalty from five powers of ten centered at α using only each outer training set. The final refit tunes on all eligible training rows."
        )
    if len(keys) == 1:
        describe_fit(a, s, keys[0], final_model)
        if inspect:
            importance(a, s, by_key[keys[0]], shuffled[:, :, held], held)
    else:
        a.note(
            "Models share the same validation rows. Choosing the winner on these scores can bias its reported performance. Use an independent test set to confirm a choice."
        )
    a.note(
        "All performance metrics are pooled over held-out predictions. Training statistics are recomputed for every split. Precompute only transformations independent of held-out observations."
    )
    if s.scheme == "set":
        a.note(
            "Test rows are excluded from the final refit. Never use these outcomes to choose model settings."
        )
    elif s.scheme == "forecast":
        a.note(
            "Walk-forward splits follow the current row order. Initial training-only rows have no held-out predictions. Do not mix future information into a predictor."
        )
    elif s.scheme == "groups":
        a.note(
            "Each subject or group appears in only one validation fold. Assign related observations to the same group."
        )
    elif s.scheme == "folds":
        a.note(
            "Shuffled folds assume independent observations. Use grouped validation for repeated measurements."
        )
    else:
        a.note("All rows with the same fold label are held out together.")
    if "svm" in keys and s.classification:
        a.note(
            "Support vector probabilities use sigmoid calibration inside each training set, with internal splits isolated from the held-out observations."
        )


@method(
    "predict_numeric",
    "Predict a number",
    PREDICT,
    "predict",
    HELP,
    ["regressor", *VALIDATE, *PARAMS, *REGPARAMS, *INSPECT],
    2,
    102,
)
@method(
    "predict_class",
    "Predict a class",
    PREDICT,
    "predict",
    HELP,
    ["classifier", *CLASS, *VALIDATE, *PARAMS, *INSPECT],
    2,
    102,
)
@method(
    "compare_numeric",
    "Compare regression models",
    PREDICT,
    "predict",
    "Use the same validation folds to compare two or three regressors. " + HELP,
    ["regressor", "compareReg", "thirdReg", *VALIDATE, *PARAMS, *REGPARAMS],
    2,
    102,
)
@method(
    "compare_class",
    "Compare classifiers",
    PREDICT,
    "predict",
    "Compare two or three models on identical splits. " + HELP,
    ["classifier", "compareCls", "thirdCls", *CLASS, *VALIDATE, *PARAMS],
    2,
    102,
)
def run(a):
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", message="Found unknown categories.*", category=UserWarning)
        training(a)
