"""Evaluation of supplied predictions and agreement between independent ratings."""

import numpy as np
from scipy import stats
from core import method, require, ci_header, series

METRICS = "Model evaluation"
AGREE = "Agreement & accuracy"
BINARY = "Binary truth (0 or 1), then one score per model. Higher scores predict class 1."


def split(a):
    import sklearn

    a.out["software"]["scikit-learn"] = sklearn.__version__
    y, *scores = a.complete(minimum=4)
    require(np.isin(y, [0, 1]).all() and 0 < np.sum(y) < len(y), "The first column must contain both 0 and 1.")
    require(len(scores) * len(y) <= 180000, "Use up to 180,000 predictions.")
    return y.astype(int), scores


def frac(x, n):
    return x / n if n else None


def limits(x, n, alpha):
    if not n:
        return [None, None, None]
    from statsmodels.stats.proportion import proportion_confint

    return [x / n, *proportion_confint(x, n, alpha=alpha, method="wilson")]


def grid(a, name, matrix, cols, rows, *, unit=False):
    yy, xx = np.indices(matrix.shape)
    a.plot(
        name,
        "Predicted",
        "Observed",
        [series(name, "heat", xx.ravel(), yy.ravel(), matrix.ravel())],
        categories=cols,
        rowLabels=rows,
        legend=False,
        domain=[0, 1 if unit else max(1, float(matrix.max()))],
    )


@method("precision_recall", "Precision–recall and gain", METRICS, "roc", BINARY, [], 2, 16)
def pr(a):
    from sklearn.metrics import precision_recall_curve, average_precision_score, roc_auc_score

    y, scores = split(a)
    baseline = y.mean()
    table = []
    summary = []
    pr = []
    gain = []
    lift = []
    for i, (name, s) in enumerate(zip(a.names[1:], scores)):
        p, r, t = precision_recall_curve(y, s)
        ap = average_precision_score(y, s)
        # Descending thresholds. Each tied set enters the curve together.
        order = np.argsort(-s, kind="stable")
        keep = np.r_[s[order][:-1] != s[order][1:], True]
        tested = np.arange(1, len(s) + 1)[keep] / len(s)
        found = np.cumsum(y[order])[keep] / sum(y)
        summary.append([name, len(y), int(y.sum()), baseline, ap, roc_auc_score(y, s)])
        table.extend(
            [
                [name, cut, pp, rr, 2 * pp * rr / (pp + rr) if pp + rr else 0, u, h, h / u]
                for cut, pp, rr, u, h in zip(t[::-1], p[-2::-1], r[-2::-1], tested, found)
            ]
        )
        # Rectangle heights agree with non-interpolated average precision.
        pr.append(
            series(
                name + " · " + format(ap, ".3f"),
                "line",
                np.repeat(r[::-1], 2)[:-1],
                np.r_[1, np.repeat(p[-2::-1], 2)],
                paint=i,
            )
        )
        gain.append(series(name, "line", np.r_[0, tested], np.r_[0, found], paint=i))
        lift.append(series(name, "line", tested, found / tested, paint=i))
    a.table(
        "Model performance", ["Score", "N", "Positive", "Prevalence", "Average precision", "ROC AUC"], summary
    )
    a.table(
        "Precision and recall",
        ["Score", "Threshold ≥", "Precision", "Recall", "F1", "Fraction selected", "Gain", "Lift"],
        table,
    )
    a.plot(
        "Precision–recall",
        "Recall",
        "Precision",
        pr,
        bounds=[0, 1, 0, 1],
        rules=[["y", baseline, "Prevalence"]],
    )
    a.plot(
        "Cumulative gain",
        "Fraction selected",
        "Fraction of positives",
        gain + [series("Random", "dash", [0, 1], [0, 1])],
        bounds=[0, 1, 0, 1],
    )
    a.plot("Lift", "Fraction selected", "Lift", lift, bounds=[0, 1, 0, None], rules=[["y", 1, "Random"]])
    a.note(
        "Average precision weights each precision by the increment in recall. Equal scores enter together. All models use the same complete observations."
    )


@method(
    "threshold",
    "Binary confusion matrix",
    METRICS,
    "probability",
    BINARY + " Use a prespecified classification threshold.",
    ["decision", "confidence"],
    2,
    11,
)
def threshold(a):
    y, scores = split(a)
    cut = a.number("decision", 0.5)
    results = []
    metrics = []
    tables = []
    for name, p in zip(a.names[1:], scores):
        group = p >= cut
        tp = int(sum(group & (y == 1)))
        fp = int(sum(group & (y == 0)))
        tn = int(sum(~group & (y == 0)))
        fn = int(sum(~group & (y == 1)))
        n = len(y)
        den = np.sqrt(float((tp + fp) * (tp + fn) * (tn + fp) * (tn + fn)))
        mcc = frac(tp * tn - fp * fn, den)
        expected = ((tp + fp) * (tp + fn) + (tn + fn) * (tn + fp)) / n**2
        kappa = frac((tp + tn) / n - expected, 1 - expected)
        tpr = tp / (tp + fn)
        tnr = tn / (tn + fp)
        results.append(
            [
                name,
                cut,
                tp,
                fp,
                tn,
                fn,
                (tp + tn) / n,
                (tpr + tnr) / 2,
                frac(2 * tp, 2 * tp + fp + fn),
                mcc,
                kappa,
                tpr + tnr - 1,
            ]
        )
        for title, x, total in [
            ("Sensitivity", tp, tp + fn),
            ("Specificity", tn, tn + fp),
            ("Precision", tp, tp + fp),
            ("Negative predictive value", tn, tn + fn),
            ("Accuracy", tp + tn, n),
        ]:
            metrics.append([name, title, x, total, *limits(x, total, a.alpha)])
        tables.extend([[name, 0, tn, fp], [name, 1, fn, tp]])
        grid(a, name + " · confusion matrix", np.array([[tn, fp], [fn, tp]]), ["0", "1"], ["0", "1"])
    a.table(
        "Classification summary",
        [
            "Score",
            "Threshold",
            "TP",
            "FP",
            "TN",
            "FN",
            "Accuracy",
            "Balanced accuracy",
            "F1",
            "MCC",
            "Cohen κ",
            "Youden J",
        ],
        results,
    )
    a.table(
        "Performance intervals",
        ["Score", "Metric", "Numerator", "Denominator", "Estimate", *ci_header(a.level)],
        metrics,
    )
    a.table("Confusion matrices", ["Score", "Actual", "Predicted 0", "Predicted 1"], tables)
    a.note(
        "Scores at or above the threshold predict class 1. Intervals use the Wilson score method for each proportion. Evaluate decisions on held-out predictions."
    )


@method(
    "calibration",
    "Probability calibration",
    METRICS,
    "probability",
    "Binary truth (0 or 1), then predicted probabilities from 0 to 1.",
    ["calibrationBins", "binStrategy", "confidence"],
    2,
    16,
)
def calibration(a):
    y, scores = split(a)
    k = a.int("calibrationBins", 8, 2, 100)
    method = a.opt("binStrategy", "uniform")
    curves = []
    details = []
    rows = []
    for i, (name, p) in enumerate(zip(a.names[1:], scores)):
        require(np.all((p >= 0) & (p <= 1)), "Supply probabilities between 0 and 1.")
        edges = (
            np.linspace(0, 1, k + 1)
            if method == "uniform"
            else np.unique(np.quantile(p, np.linspace(0, 1, k + 1)))
        )
        if len(edges) == 1:
            edges = np.r_[0.0, 1.0]
        idx = np.searchsorted(edges[1:-1], p, side="right")
        values = []
        counts = []
        abs_error = []
        for j in np.unique(idx):
            select = idx == j
            n = int(sum(select))
            u = p[select].mean()
            good = int(y[select].sum())
            est, low, high = limits(good, n, a.alpha)
            values.append([u, est, low, high])
            counts.append(n)
            abs_error.append(abs(u - est))
            details.append([name, int(j) + 1, edges[j], edges[j + 1], n, u, est, low, high])
        ece = np.average(abs_error, weights=counts)
        logloss = -np.mean(np.log(np.clip(np.where(y, p, 1 - p), np.finfo(float).eps, 1)))
        rows.append(
            [name, len(y), len(values), p.mean(), y.mean(), np.mean((p - y) ** 2), logloss, ece, max(abs_error)]
        )
        curves.append(series(name, "lineerror", *np.asarray(values).T, paint=i))
    a.table(
        "Calibration summary",
        [
            "Score",
            "N",
            "Occupied bins",
            "Mean prediction",
            "Observed fraction",
            "Brier score",
            "Log loss",
            "ECE",
            "Maximum gap",
        ],
        rows,
    )
    a.table(
        "Calibration bins",
        ["Score", "Bin", "From", "To", "N", "Prediction", "Observed", *ci_header(a.level)],
        details,
    )
    a.plot(
        "Probability calibration",
        "Mean predicted probability",
        "Observed fraction",
        curves + [series("Ideal", "dash", [0, 1], [0, 1])],
        bounds=[0, 1, 0, 1],
    )
    a.note(
        "Wilson intervals are pointwise. ECE is the count-weighted mean absolute gap across occupied bins and depends on binning. Internal boundaries belong to the higher bin. Log loss uses natural logs with probabilities clipped at machine epsilon."
    )


@method(
    "confusion",
    "Multiclass confusion matrix",
    METRICS,
    "labels",
    "Observed class, then predicted class. Text labels are supported.",
    ["normalization", "kappaWeight"],
    2,
    2,
)
def confusion(a):
    from sklearn.metrics import (
        confusion_matrix,
        cohen_kappa_score,
        matthews_corrcoef,
        precision_recall_fscore_support,
    )

    y, p = a.complete(text=[0, 1], minimum=3)
    keys = list(dict.fromkeys([*y, *p]))
    require(2 <= len(keys) <= 80, "Use 2–80 observed or predicted classes.")
    weight = a.opt("kappaWeight", "none")
    if weight != "none":
        try:
            keys = sorted(keys, key=float)
            require(
                all(np.isfinite(float(k)) for k in keys) and len({float(k) for k in keys}) == len(keys),
                "Use distinct ordered numeric levels for weighted κ.",
            )
        except ValueError:
            raise ValueError("Use numeric class codes in ascending order for weighted κ.") from None
    matrix = confusion_matrix(y, p, labels=keys)
    mode = a.opt("normalization", "none")
    view = matrix if mode == "none" else confusion_matrix(y, p, labels=keys, normalize=mode)
    grid(a, "Confusion matrix", view, keys, keys, unit=mode != "none")
    accuracy = np.trace(matrix) / len(y)
    cohen = cohen_kappa_score(y, p, labels=keys, weights=weight if weight != "none" else None)
    a.table(
        "Classification",
        ["N", "Accuracy", "Cohen κ", "MCC"],
        [[len(y), accuracy, cohen, matthews_corrcoef(y, p)]],
    )
    a.table(
        "Counts", ["Actual", *["Predicted " + k for k in keys]], [[k, *row] for k, row in zip(keys, matrix)]
    )
    metrics = precision_recall_fscore_support(y, p, labels=keys, zero_division=0)
    a.table(
        "Per-class metrics",
        ["Class", "Precision", "Recall", "F1", "Support"],
        [[k, *r] for k, r in zip(keys, zip(*metrics))],
    )
    a.table(
        "Averages",
        ["Method", "Precision", "Recall", "F1"],
        [
            [v, *precision_recall_fscore_support(y, p, labels=keys, zero_division=0, average=v)[:3]]
            for v in ["micro", "macro", "weighted"]
        ],
    )
    a.note(
        "Rows are observed classes. Columns are predictions. Counts are unchanged by heatmap normalization. Per-class metrics with zero denominators are set to zero."
    )
    if weight != "none":
        a.note("Weighted κ uses ascending numeric order and " + weight + " penalties on distances in rank.")


@method(
    "prediction",
    "Regression prediction scores",
    METRICS,
    "predictions",
    "Observed response, then predictions from each model in matched order.",
    [],
    2,
    26,
)
def regression(a):
    y, *pred = a.complete(minimum=3)
    require(np.ptp(y) > 0, "Use varying observed values for R².")
    rows = []
    lines = []
    res = []
    columns = []
    base = np.sum((y - y.mean()) ** 2)
    lo = min(np.min(v) for v in [y, *pred])
    hi = max(np.max(v) for v in [y, *pred])
    for i, (name, p) in enumerate(zip(a.names[1:], pred)):
        delta = p - y
        mae = np.mean(abs(delta))
        rmse = np.sqrt(np.mean(delta**2))
        r2 = 1 - np.sum(delta**2) / base
        ccc = (
            2 * np.mean((y - y.mean()) * (p - p.mean())) / (np.var(y) + np.var(p) + (y.mean() - p.mean()) ** 2)
        )
        r = stats.pearsonr(y, p).statistic if np.ptp(p) > 0 else None
        rows.append([name, len(y), mae, np.median(abs(delta)), rmse, np.mean(delta), r2, r, ccc])
        lines.append(series(name, "points", y, p, paint=i))
        res.append(series(name, "points", p, delta, paint=i))
        columns.extend([[name, v, u, d] for v, u, d in zip(y, p, delta)])
    a.table(
        "Prediction scores",
        ["Model", "N", "MAE", "Median AE", "RMSE", "Mean bias", "R²", "Pearson r", "Concordance"],
        rows,
    )
    a.table("Prediction errors", ["Model", "Observed", "Predicted", "Prediction − observed"], columns)
    a.plot(
        "Observed versus predicted",
        a.names[0],
        "Predicted",
        lines + [series("Identity", "dash", [lo, hi], [lo, hi])],
        bounds=[lo, hi, lo, hi],
    )
    a.plot("Prediction errors", "Predicted", "Prediction − observed", res, rules=[["y", 0, ""]])
    a.note(
        "All models use the same complete rows. Prediction R² compares squared error against the observed mean and can be negative. Concordance uses Lin’s coefficient with population moments."
    )


@method(
    "icc",
    "Intraclass correlation",
    AGREE,
    "ratings",
    "One numeric column per rater. Each row is a subject measured by all raters.",
    [],
    2,
    60,
)
def icc(a):
    x = np.column_stack(a.complete(minimum=3))
    n, k = x.shape
    ms_subject = k * np.var(x.mean(1), ddof=1)
    ms_rater = n * np.var(x.mean(0), ddof=1)
    err = x - x.mean(0) - x.mean(1)[:, None] + x.mean()
    ms_error = np.sum(err**2) / ((n - 1) * (k - 1))
    ms_within = np.mean(np.var(x, axis=1, ddof=1))
    require(ms_subject + ms_within > 0, "Use ratings with variation.")
    cases = [
        ["One-way random", "ICC(1)", ms_subject - ms_within, (k - 1) * ms_within, 0],
        [
            "Two-way absolute agreement",
            "ICC(A)",
            ms_subject - ms_error,
            (k - 1) * ms_error + k * (ms_rater - ms_error) / n,
            (ms_rater - ms_error) / n,
        ],
        ["Two-way consistency", "ICC(C)", ms_subject - ms_error, (k - 1) * ms_error, 0],
    ]
    rows = [
        [label, key, frac(numer, ms_subject + single), frac(numer, ms_subject + avg)]
        for label, key, numer, single, avg in cases
    ]
    a.table("Reliability", ["Model", "Form", "Single measure", "Mean of all raters"], rows)
    a.table(
        "Mean squares",
        ["Subjects", "Raters", "Residual", "Within subjects", "N subjects", "Raters (k)"],
        [[ms_subject, ms_rater, ms_error, ms_within, n, k]],
    )
    if k <= 20 and n <= 200:
        a.compare(list(x.T), True)
    a.note(
        "The one-way model treats rater effects as within-subject variation. Absolute agreement includes systematic rater differences. Consistency removes them. Choose according to the sampling design. Negative estimates are retained."
    )
