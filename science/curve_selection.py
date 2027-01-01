"""Model comparison for one response, with independently refitted validation folds."""

from copy import copy
from dataclasses import dataclass
import json
import numpy as np
from scipy import special, stats
from core import method, require, series, ci_header
from fit import Problem, Trace, traces, PARAMS
from regression import REG, EQUATIONS, equation
from curve_library import MODELS, expression
from curve_comparisons import comparisons, diagnostics
from curve_stability import stability

DEFAULT = ["line", "quadratic", "exp_decay"]
META = {}
INFO = {"aicc": "AICc", "aic": "AIC", "bic": "BIC"}
SCORE = {**INFO, "rmse": "Validation RMSE", "mae": "Validation MAE"}
GUIDE = {
    "curveModels": "List 2–10 equation IDs, or objects with equation and optional name, initial, fixed, lower and upper. For a custom model replace equation with formula. Parameters are in catalog order or first appearance. Use null for automatic values.",
    "example": [
        "line",
        "quadratic",
        {"formula": "C+A*exp(-k*x)", "name": "Offset decay", "initial": [1, 6, 0.5], "lower": [None, None, 0]},
    ],
    "validation": "Use curveSplit randomX, blocks, interleaved or rows with curveFolds 2–10. All candidates use the same complete observations and held-out rows. Values of X are kept together except for rows. With curveSplit none, use AICc, AIC or BIC.",
    "comparison": "Use curvePairs first or all for nested tests and pairwise support. Only verified restrictions receive a test. Holm adjustment covers the requested pairs. Set fitChecks to patterns, influence or all. reviewCurve is the one-based input number, or zero for a unique leader.",
    "ranking": "Gaussian weighted likelihood on the full sample, or pooled out-of-fold error in Y units. No automatic causal claim, test or post-selection inference. Custom starts and bounds must be chosen without consulting the held-out observations.",
}

# Display samples are evaluated by the same model functions as analyses. They
# help locate a shape without fitting dozens of unchecked models to a worksheet.
FAMILIES = {
    "Trends": {
        "line": [1, 0.7],
        "proportional": [0.8],
        "quadratic": [6, -2.8, 0.34],
        "piecewise": [4, 2, -1, 0.45],
        "plateau_line": [4, 5, 1],
        "logarithm": [2, 1.7],
        "power": [1, 1.75],
    },
    "Exponential": {
        "exp_decay": [7, 1, 0.65],
        "exp_rise": [1, 7, 0.65],
        "exp_zero": [7, 0.65],
        "exponential": [1, 0.45],
        "exp_half": [8, 1, 1.7],
        "exp_base": [3, 1, 0.4],
        "exp_lag": [1, 7, 2, 0.8],
        "biphasic": [0.5, 4, 0.2, 6, 2.1],
        "two_rise": [1, 4, 0.16, 6, 2.1],
        "exp_quench": [0.5, 5, 0.3, 1.8],
        "stretched": [7, 1, 3.8, 2.4],
    },
    "Saturation": {
        "saturation": [7, 1.2],
        "saturation_offset": [2, 5, 1.8],
        "double_saturation": [3, 0.5, 6, 6],
        "sat_linear": [6, 0.9, 0.42],
        "hill3": [7, 3, 3],
        "hill4": [2, 7, 3, 4],
        "hill_drop": [7, 3, 4],
        "hill_unit": [3, 3.4],
    },
    "Sigmoids": {
        "logistic4": [1, 7, 4, 1.4],
        "logdose": [1, 7, 4, 0.9],
        "logdose_fixed": [1, 7, 4],
        "logistic5": [1, 7, 3, 1.5, 3],
        "logistic_growth": [0.18, 7, 1.1],
        "normal_cdf": [0, 1, 4, 1.35],
        "gompertz": [1, 7, 3.8, 1.3],
        "weibull": [7, 3, 2.3],
    },
    "Peaks & waves": {
        "gaussian": [0.2, 6, 4, 0.95],
        "lorentzian": [0.2, 6, 4, 0.68],
        "double_peak": [0.2, 6, 2.8, 0.75, 3, 5.7, 0.58],
        "log_peak": [0.2, 6, 3, 0.43],
        "sine": [2, 1, 0.245, 0],
        "damped": [2, 1, 0.33, 0, 0.24],
    },
}


def register(c, a, select, number, check):
    c.update(
        curveModels=dict(type="curveModels", label="Candidate equations", default=DEFAULT),
        curveScore=select("Rank models by", "|".join(k + "=" + v for k, v in SCORE.items())),
        curveSplit=select(
            "Validation",
            "none=No validation|randomX=Shuffle unique X|interleaved=Every kth X|blocks=Consecutive X blocks|rows=Shuffle independent rows",
        ),
        curveFolds=number("Folds", 5, 2, 10, 1),
        curveAverage=check("Weighted average curve", False),
        curvePairs=select(
            "Pairwise comparisons", "none=Scores only|first=First vs each other model|all=All pairs"
        ),
        reviewCurve=number("Model to check", 0, 0, 10, 1),
    )
    a["curve_set"] = (
        "compare multiple nonlinear models AICc AIC BIC equation selection Akaike weights prediction K fold validation fit by X custom regression average nested F test evidence ratio residual diagnostics leverage PRESS model stability bootstrap model averaging resampling out of bag"
    )
    titles = dict(c["equation"]["choices"])
    for family, items in FAMILIES.items():
        for key, example in items.items():
            domain = MODELS.get(key, {}).get("domain")
            if key in ("power", "logarithm"):
                domain = "positive"
            if key in ("saturation", "saturation_offset", "hill4", "hill3", "weibull"):
                domain = "nonnegative"
            x = np.linspace(0.05 if domain == "positive" else 0, 8, 49)
            fn, names, _, positive = equation(key, x, x)
            raw = fn(x, *example)
            require(np.isfinite(raw).all() and np.ptp(raw) > 0, "Check model gallery " + key)
            META[key] = dict(
                title=titles[key],
                family=family,
                domain=domain or "all",
                positive=[names[j] for j in positive],
                example=example,
                path=np.round((raw - raw.min()) / np.ptp(raw), 4).tolist(),
            )


def sample(name, rng):
    if name != "curve_set":
        return
    x = np.repeat(np.linspace(0, 8, 17), 2)
    return ["Time", "Signal"], np.column_stack(
        [x, 1.4 + 7 * np.exp(-0.64 * x) + rng.normal(0, 0.17, len(x))]
    ).tolist()


def spec(options):
    candidates = options.get("curveModels", DEFAULT)
    require(isinstance(candidates, list) and 2 <= len(candidates) <= 10, "Choose 2–10 candidate models.")
    names = set()
    signatures = set()
    result = []
    for i, entry in enumerate(candidates):
        if isinstance(entry, str):
            entry = {"equation": entry}
        require(
            isinstance(entry, dict) and set(entry) <= {"equation", "formula", "name", *PARAMS},
            "Use an equation or formula and optional name, starts, bounds and fixed values.",
        )
        eq, formula = entry.get("equation"), entry.get("formula")
        require(("formula" in entry) != ("equation" in entry), "Choose one equation or formula per candidate.")
        if "formula" in entry:
            require(
                isinstance(formula, str) and 1 <= len(formula) <= 320,
                "Enter a custom formula up to 320 characters.",
            )
            _, params = expression(formula)
            require(params, "Use at least one free coefficient in each custom formula.")
            default = "Formula " + str(i + 1)
        else:
            require(isinstance(eq, str) and eq in EQUATIONS and eq in META, "Choose a known model ID.")
            default = META[eq]["title"]
        label = entry.get("name", default)
        require(
            isinstance(label, str) and 1 <= len(label.strip()) <= 64 and not any(ord(v) < 32 for v in label),
            "Use model labels up to 64 characters.",
        )
        name = label.strip()
        require(name.casefold() not in names, "Use unique names for all candidate models.")
        names.add(name.casefold())
        for k in PARAMS:
            v = entry.get(k)
            if v is not None:
                require(
                    isinstance(v, (str, list))
                    and len(v) <= 320
                    and (
                        isinstance(v, str)
                        or all(
                            w is None or isinstance(w, (float, int, str)) and not isinstance(w, bool) for w in v
                        )
                    ),
                    "Check the parameter list for " + name + ".",
                )
        constrained = tuple((k, json.dumps(entry[k])) for k in ("lower", "upper", "fixed") if entry.get(k))
        key = eq if formula is None else "".join(formula.split())
        if not constrained and eq in ("exp_rise", "exp_decay", "exp_half"):
            key = "exp_decay"
        signature = (formula is not None, key, constrained)
        require(
            signature not in signatures,
            "Choose distinct models. Rising, falling and half-life forms are equivalent with free endpoints.",
        )
        signatures.add(signature)
        result.append((name, eq, formula, {k: entry[k] for k in PARAMS if entry.get(k) is not None}))
    return result


def partition(x, scheme, k, seed):
    if scheme == "none":
        return None
    ids = np.arange(len(x)) if scheme == "rows" else np.unique(x, return_inverse=True)[1]
    units = np.arange(int(ids.max()) + 1)
    require(len(units) >= k, "Use at least as many independent rows or distinct X values as folds.")
    if scheme in ("randomX", "rows"):
        units = np.random.default_rng(seed).permutation(units)
    if scheme == "blocks":
        folds = np.empty(len(units), int)
        for f, group in enumerate(np.array_split(units, k)):
            folds[group] = f
    else:
        folds = np.empty(len(units), int)
        folds[units] = np.arange(len(units)) % k
    return folds[ids]


def predict(problem, x):
    fit = problem.fn(x, *problem.params[0])
    require(np.isfinite(fit).all(), "Undefined prediction. Check the equation domain and X range.")
    return fit


def validate_curve(sub, t, split, key, formula):
    held = np.empty_like(t.x)
    diagnostics = []
    for i in range(split.max() + 1):
        keep = split != i
        train = Trace(t.name, t.x[keep], t.y[keep], t.scale[keep])
        require(
            len(train.x) >= 3 and np.ptp(train.x) > 0 and np.ptp(train.y) > 0,
            "Training folds need three points with varying X and Y.",
        )
        # No full-data initialization is passed to the optimizer.
        fit = Problem(sub, [train], key, formula=formula).solve()
        require(fit.regular, "A training fit was singular, poorly conditioned or at a bound.")
        test = t.x[~keep]
        held[~keep] = predict(fit, test)
        delta = t.y[~keep] - held[~keep]
        beyond = int(np.sum((test < train.x.min()) | (test > train.x.max())))
        diagnostics.append(
            [i + 1, len(train.x), len(test), beyond, np.sqrt(np.mean(delta**2)), np.mean(np.abs(delta))]
        )
    return held, diagnostics


@dataclass
class Candidate:
    name: str
    eq: str
    formula: str
    index: int
    status: str = "Ready"
    fit: object = None
    fitted: object = None
    path: object = None
    score: object = None
    rank: object = None
    weight: object = None
    aic: object = None
    aicc: object = None
    bic: object = None
    rmse: object = None
    mae: object = None


def score_fit(a, t, x, split, setting, criterion, folds, held):
    rows = []
    for index, (name, key, formula, params) in enumerate(setting):
        row = Candidate(name, key, formula, index)
        rows.append(row)
        sub = copy(a)
        sub.options = {**a.options, **params}
        try:
            with np.errstate(over="ignore", under="ignore", divide="ignore", invalid="ignore"):
                fit = Problem(sub, [t], key, formula=formula).solve()
                path = predict(fit, x)
                fitted = predict(fit, t.x)
                row.fit, row.path, row.fitted = fit, path, fitted
                require(fit.regular, "Excluded from ranking. Singular, poorly conditioned or at a bound.")
                row.aic, row.aicc, row.bic = fit.information()
                if (
                    not fit.known
                    and fit.rss
                    <= np.finfo(float).eps ** 2 * max(np.sum((t.y / t.scale) ** 2), np.finfo(float).tiny) * 100
                ):
                    row.aic = row.aicc = row.bic = None
                if split is not None:
                    try:
                        pred, info = validate_curve(sub, t, split, key, formula)
                        error = t.y - pred
                        folds.extend([[name, *r] for r in info])
                        held[name] = pred
                        row.rmse = np.sqrt(np.mean(error**2))
                        row.mae = np.mean(np.abs(error))
                    except (ValueError, ArithmeticError, np.linalg.LinAlgError) as err:
                        row.status = "Validation unavailable. " + str(err)
                value = getattr(row, criterion)
                if value is not None and np.isfinite(value):
                    row.score = float(value)
                elif row.status == "Ready":
                    row.status = "No finite " + SCORE[criterion] + ". Check residual variation and sample size."
        except (ValueError, ArithmeticError, np.linalg.LinAlgError) as err:
            row.status = str(err)[:300]
    return rows


@method(
    "curve_set",
    "Compare candidate curves",
    REG,
    "curve",
    "X and one response Y. Optional column 3 gives measurement SD. Fit 2–10 candidate models to the same observations and choose a shared validation split.",
    [
        "curveModels",
        "curveScore",
        "curveSplit",
        "curveFolds",
        "seed",
        "absolute",
        "curveWeights",
        "curveAverage",
        "curvePairs",
        "fitChecks",
        "reviewCurve",
        "showData",
        "confidence",
    ],
    2,
    3,
)
def compare(a):
    t = traces(a)[0]
    candidates = spec(a.options)
    criterion = a.opt("curveScore", "aicc")
    metric = SCORE[criterion]
    split = a.opt("curveSplit", "none")
    k = a.int("curveFolds", 5, 2, 10)
    require(criterion in INFO or split != "none", "Choose a validation split to rank by prediction error.")
    require(
        not a.opt("curveAverage", False) or criterion in INFO,
        "A weighted curve needs an information criterion.",
    )
    require(
        not a.opt("absolute", False) or a.k == 3, "Provide the measurement SD column for absolute uncertainty."
    )
    n = len(t.x)
    require(
        n * len(candidates) <= 50000 and (split == "none" or n * len(candidates) * k <= 180000),
        "Use fewer observations, models or validation folds.",
    )
    assignment = partition(t.x, split, k, a.seed)
    x = np.linspace(t.x.min(), t.x.max(), 241)
    folds = []
    held = {}
    rows = score_fit(a, t, x, assignment, candidates, criterion, folds, held)
    ordered = sorted((r for r in rows if r.score is not None), key=lambda r: r.score)
    if not any(r.fit for r in rows):
        raise ValueError(
            "No candidate could be fitted. " + " ".join(r.name + " · " + r.status for r in rows[:3])
        )
    weights = None
    best = ordered[0].score if ordered else None
    if len(ordered) > 1:
        if criterion in INFO:
            weights = special.softmax(-0.5 * np.array([r.score - best for r in ordered]))
        rank = 1
        for i, r in enumerate(ordered):
            if i and not np.isclose(r.score, ordered[i - 1].score, rtol=1e-12, atol=1e-14):
                rank = i + 1
            r.rank = rank
            if weights is not None:
                r.weight = weights[i]
        a.highlight(("Compared", len(ordered)), ("N", n), (metric, best), ("Leading weight", ordered[0].weight))
    else:
        a.note(
            "Fewer than two eligible models. No rankings or comparison weights are available. Review model status."
        )
    if len(ordered) < len(rows):
        a.note(
            "The comparison excludes unsuccessful fits, nonregular estimates and missing scores. Check the status column."
        )
    if criterion in INFO:
        a.note(
            "The Gaussian likelihood uses the same observations and scale factors throughout. Relative support is exp(−Δ/2) normalized over eligible models. K counts free coefficients and the residual variance unless measurement SD is absolute."
        )
    if a.opt("curveWeights", "equal") != "equal":
        a.note(
            "Observed Y determines weights. Information criteria and coefficient intervals are conditional on these weights."
        )
    if split != "none":
        a.note(
            "Each training fold is refitted from scratch. Validation RMSE and MAE pool held-out errors in response units. Reusing these errors for selection gives an optimistic estimate of selected-model performance."
        )
        a.note(
            "Shuffled rows assume independent observations. Replicate X values may be split."
            if split == "rows"
            else "Replicates at the same X are held out together. Inspect validation folds for predictions beyond the training range."
        )
        if split == "blocks":
            a.note(
                "Contiguous blocks hold out adjacent X values. This is not a forward-only time series forecast."
            )
    a.note(
        "Inspect residuals, fit status and scientific plausibility. Coefficient intervals condition on the chosen model and ignore model selection."
    )
    ranked = ordered + [r for r in rows if r.score is None]
    a.table(
        "Model ranking",
        ["Model", "Rank", metric, "Δ " + metric, "Weight", "Status", "Equation"],
        [
            [
                r.name,
                r.rank,
                r.score,
                r.score - best if r.rank else None,
                r.weight,
                r.status,
                r.formula or EQUATIONS[r.eq],
            ]
            for r in ranked
        ],
    )
    a.table(
        "Fit and prediction",
        [
            "Model",
            "N",
            "Free",
            "RSS",
            "Weighted RSS",
            "AIC",
            "AICc",
            "BIC",
            "Validation RMSE",
            "Validation MAE",
            "Jacobian rank",
            "Condition",
        ],
        [
            [
                r.name,
                n,
                r.fit.p,
                np.sum((t.y - r.fitted) ** 2),
                r.fit.rss,
                r.aic,
                r.aicc,
                r.bic,
                r.rmse,
                r.mae,
                r.fit.rank,
                r.fit.condition,
            ]
            for r in rows
            if r.fit
        ],
    )
    parameters = []
    for r in rows:
        if not r.fit:
            continue
        p = r.fit
        q = stats.norm.ppf(1 - a.alpha / 2) if p.known else stats.t.ppf(1 - a.alpha / 2, p.df)
        for j, key in enumerate(p.names):
            idx = p.indices[0, j]
            v = p.params[0, j]
            se = None if idx < 0 or p.cov is None else np.sqrt(max(p.cov[idx, idx], 0))
            parameters.append(
                [
                    r.name,
                    key,
                    "Fixed" if idx < 0 else "Fit",
                    v,
                    se,
                    None if se is None else v - q * se,
                    None if se is None else v + q * se,
                ]
            )
    a.table("Coefficients", ["Model", "Parameter", "Type", "Estimate", "SE", *ci_header(a.level)], parameters)
    a.table(
        "Validation folds", ["Model", "Fold", "Trained", "Held out", "Beyond training X", "RMSE", "MAE"], folds
    )
    a.table(
        "Held-out predictions",
        ["Model", "Fold", "X", "Observed", "Prediction", "Error"],
        [
            [name, assignment[i] + 1, t.x[i], t.y[i], v, t.y[i] - v]
            for name, pred in held.items()
            for i, v in enumerate(pred)
        ],
    )
    curves = []
    if a.opt("showData", True):
        curves.append(series("Observed", "points", t.x, t.y, paint=len(rows)))
    fitted = [r for r in rows if r.fit]
    for r in fitted:
        curves.append(series(r.name, "line", x, r.path, paint=r.index))
    paths = [r.path for r in fitted]
    labels = [r.name for r in fitted]
    if a.opt("curveAverage", False) and weights is not None:
        mean = np.average([r.path for r in ordered], axis=0, weights=weights)
        curves.append(series("Weighted mean", "dash", x, mean, paint=len(rows) + 1))
        paths.append(mean)
        labels.append("Weighted mean")
        a.note(
            "Dashed line is the full-sample average of predicted responses using information-criterion weights."
        )
    a.table("Curves on a common grid", ["X", *labels], np.column_stack([x, *paths]))
    a.plot("Candidate curves", *a.names[:2], curves)
    if len(ordered) > 1:
        a.plot(
            "Comparison by " + metric,
            "Model",
            "Δ " + metric,
            [series("Difference", "bar", np.arange(len(ordered)), [v.score - best for v in ordered])],
            categories=[v.name for v in ordered],
            legend=False,
        )
    a.plot(
        "Residuals",
        a.names[0],
        "Observed − fitted",
        [series(r.name, "points", t.x, t.y - r.fitted, paint=r.index) for r in fitted]
        + [series("Zero", "dash", [x[0], x[-1]], [0, 0])],
    )
    if held:
        a.plot(
            "Held-out predictions",
            "Observed",
            "Predicted",
            [series(r.name, "points", t.y, held[r.name], paint=r.index) for r in rows if r.name in held]
            + [series("Equality", "dash", [t.y.min(), t.y.max()], [t.y.min(), t.y.max()])],
        )
    comparisons(a, rows, candidates, criterion, metric)
    diagnostics(a, rows, ordered)
    stability(a, rows, ordered, candidates, criterion, metric, x)
