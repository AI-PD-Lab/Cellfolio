"""Regression models with fixed, named equations and inspectable fit diagnostics."""

import numpy as np
from scipy import stats, optimize, interpolate, special
from curve_library import MODELS, extra_equation
from core import method, require, interval, ci_header, series, finite, missing

from model_checks import covariance, linear_checks

LINEAR = ["linearErrors", "linearLags", "fitChecks"]
REG = "Regression & curves"
XY = "X followed by Y, one complete pair per row."
MULTI = "Numeric predictors first. The last column is the outcome."


def report_model(a, result, names, ratio=False):
    params = result.params
    se = result.bse
    limits = result.conf_int(alpha=a.alpha)
    rows = []
    for name, b, s, ci, t, p in zip(names, params, se, limits, result.tvalues, result.pvalues):
        rows.append([name, b, s, *ci, t, p, *([np.exp(b), *np.exp(ci)] if ratio else [])])
    a.table(
        "Model coefficients",
        [
            "Term",
            "Estimate",
            "SE",
            *ci_header(a.level),
            "Statistic",
            "p",
            *(["Odds ratio", "OR low", "OR high"] if ratio else []),
        ],
        rows,
    )


@method("linear", "Linear regression", REG, "xy", XY, ["confidence", "intercept", "band", *LINEAR], 2, 2)
@method(
    "weighted",
    "Weighted linear regression",
    REG,
    "weighted",
    "X, Y, and a positive relative weight for each pair.",
    ["confidence", "intercept", "band", "predictionWeight", *LINEAR],
    3,
    3,
)
@method(
    "multiple",
    "Multiple linear regression",
    REG,
    "multivariate",
    MULTI,
    ["confidence", "intercept", *LINEAR],
    2,
    40,
)
@method("polynomial", "Polynomial regression", REG, "xy", XY, ["degree", "confidence", "band", *LINEAR], 2, 2)
@method(
    "logistic",
    "Logistic regression",
    REG,
    "logistic",
    "One or more numeric predictors followed by an outcome coded 0 or 1.",
    ["confidence"],
    2,
    40,
)
@method(
    "robust", "Robust linear regression", REG, "xy", XY + " Uses Huber’s M estimator.", ["confidence"], 2, 2
)
def linear(a):
    import statsmodels.api as sm
    from statsmodels.tools.sm_exceptions import PerfectSeparationWarning
    import warnings

    columns = a.complete(minimum=4)
    degree = a.int("degree", 2, 1, 6) if a.key == "polynomial" else 1
    features = columns[:-1]
    y = columns[-1]
    w = None
    label = a.names[-1]
    if a.key == "weighted":
        x, y, w = columns
        require(np.all(w > 0), "Weights must be positive.")
        features = [x]
        label = a.names[1]
    x = features[0]
    simple = len(features) == 1
    names = a.names[: len(features)]
    if degree > 1:
        names = [a.names[0] + ("^" + str(i) if i != 1 else "") for i in range(1, degree + 1)]
    include = a.opt("intercept", True) if a.key in ("linear", "multiple", "weighted") else True
    if include:
        names = ["Intercept", *names]

    def design(cols):
        values = [cols[0] ** j for j in range(1, degree + 1)] if degree > 1 else cols
        return np.column_stack(([np.ones(len(cols[0]))] if include else []) + values)

    X = design(features)
    require(
        len(y) > X.shape[1] and np.linalg.matrix_rank(X) == X.shape[1],
        "The model needs more independent observations than coefficients. Check redundant columns.",
    )
    logit = a.key == "logistic"
    robust = a.key == "robust"
    if logit:
        require(set(y) == {0.0, 1.0}, "Logistic regression needs both 0 and 1 outcomes.")
        with warnings.catch_warnings():
            warnings.simplefilter("error", PerfectSeparationWarning)
            try:
                r = sm.GLM(y, X, family=sm.families.Binomial()).fit(maxiter=120)
            except PerfectSeparationWarning:
                raise ValueError(
                    "Perfect separation. Finite logistic coefficients are not identifiable."
                ) from None
        require(
            r.converged and np.isfinite(r.bse).all() and np.max(np.abs(X @ r.params)) < 80,
            "The model did not yield stable, finite coefficients. Check for separation.",
        )
        a.table(
            "Logistic fit",
            ["N", "Deviance", "Null deviance", "Log likelihood", "AIC"],
            [[len(y), r.deviance, r.null_deviance, r.llf, r.aic]],
        )
    elif robust:
        r = sm.RLM(y, X, M=sm.robust.norms.HuberT()).fit(maxiter=120)
        require(r.fit_history["iteration"] < 120, "Robust regression did not converge.")
        a.note("Huber M-estimation with tuning constant 1.345, MAD scale and H1 covariance.")
    else:
        r = (sm.WLS(y, X, weights=w) if w is not None else sm.OLS(y, X)).fit()
        r = covariance(a, r)
        a.table(
            "Fit diagnostics",
            [
                "N",
                "Residual df",
                "R²" if include else "Uncentered R²",
                "Adjusted R²",
                "Residual SD",
                "F",
                "p (F)",
                "AIC",
                "BIC",
            ],
            [
                [
                    len(y),
                    r.df_resid,
                    r.rsquared,
                    r.rsquared_adj,
                    np.sqrt(r.mse_resid),
                    r.fvalue,
                    r.f_pvalue,
                    r.aic,
                    r.bic,
                ]
            ],
        )
        if w is not None:
            a.note(
                "Weighted least squares uses relative inverse-variance weights. Residual variance is estimated from the data."
            )
        if include and not simple:
            from statsmodels.stats.outliers_influence import variance_inflation_factor

            a.table(
                "Collinearity",
                ["Predictor", "VIF"],
                [[n, variance_inflation_factor(X, i)] for i, n in enumerate(names) if i],
            )
    report_model(a, r, names, logit)
    predictions = r.predict(X)
    a.table(
        "Predictions",
        [*a.names[: len(features)], "Observed", "Fitted", "Residual", *(["Huber weight"] if robust else [])],
        np.column_stack([*features, y, predictions, y - predictions, *([r.weights] if robust else [])]),
    )
    if simple:
        grid = np.linspace(x.min(), x.max(), 180)
        xx = design([grid])
        pred = r.predict(xx)
        lines = [series("Observations", "points", x, y, paint=0)]
        if not robust and a.opt("band", "confidence") != "none":
            if w is not None and a.opt("band", "confidence") == "prediction":
                weight = a.number("predictionWeight", 1, 1e-10, 1e10)
                frame = r.get_prediction(xx, weights=np.full(len(grid), weight)).summary_frame(alpha=a.alpha)
                a.note(f"The prediction band assumes a new observation with relative weight {weight:g}.")
            else:
                frame = r.get_prediction(xx).summary_frame(alpha=a.alpha)
            prediction = a.opt("band", "confidence") == "prediction" and not logit
            k = "obs" if prediction else "mean"
            lo, hi = frame[k + "_ci_lower"], frame[k + "_ci_upper"]
            lines.append(series("Fit", "band", grid, pred, lo, hi, paint=1))
            a.note(
                f"The shaded region is a pointwise {100 * a.level:g}% {'prediction' if prediction else 'confidence'} interval."
            )
        else:
            lines.append(series("Fit", "line", grid, pred, paint=1))
        a.plot(a.meta["title"], a.names[0], label, lines, **({"bounds": [None, None, 0, 1]} if logit else {}))
    else:
        lo = min(y.min(), predictions.min())
        hi = max(y.max(), predictions.max())
        a.plot(
            "Observed and fitted",
            "Predicted",
            label,
            [series("Data", "points", predictions, y), series("Identity", "dash", [lo, hi], [lo, hi])],
            legend=False,
        )
    a.plot(
        "Residuals",
        "Fitted",
        "Observed − fitted",
        [
            series("Observations", "points", predictions, y - predictions),
            series("Zero", "dash", [min(predictions), max(predictions)], [0, 0]),
        ],
        legend=False,
    )

    if not logit and not robust:
        linear_checks(a, features, X, y, predictions, w, label)


@method(
    "deming",
    "Deming regression",
    REG,
    "xy",
    XY + " Specify the ratio of Y to X error variance.",
    ["varianceRatio", "confidence"],
    2,
    2,
)
def deming(a):
    x, y = a.complete(minimum=4)
    ratio = a.number("varianceRatio", 1, 1e-10, 1e10)
    n = len(x)

    def fit(mx, my, sxx, syy, sxy):
        require(
            np.all(np.abs(sxy) > 1e-14 * np.sqrt(np.maximum(sxx * syy, 0))),
            "Deming slope is undefined when covariance vanishes.",
        )
        d = syy - ratio * sxx
        slope = (d + np.sqrt(d**2 + 4 * ratio * sxy * sxy)) / (2 * sxy)
        return np.array([my - slope * mx, slope])

    mx = x.mean()
    my = y.mean()
    dx = x - mx
    dy = y - my
    xx = dx @ dx
    yy = dy @ dy
    xy = dx @ dy
    params = fit(mx, my, xx, yy, xy)
    wt = n / (n - 1)
    jack = fit(mx - dx / (n - 1), my - dy / (n - 1), xx - wt * dx * dx, yy - wt * dy * dy, xy - wt * dx * dy)
    se = np.std(jack, axis=1) * np.sqrt(n - 1)
    a.table(
        "Deming coefficients",
        ["Term", "Estimate", "Jackknife SE", *ci_header(a.level)],
        [
            [name, b, s, *interval(b, s, n - 1, a.level)]
            for name, b, s in zip(["Intercept", "Slope"], params, se)
        ],
    )
    xx = np.array([min(x), max(x)])
    a.plot(
        "Deming regression",
        *a.names,
        [series("Observations", "points", x, y), series("Fit", "line", xx, params[0] + params[1] * xx)],
    )
    a.note(
        "Constant ratio of Y to X measurement-error variance. Uncertainty uses a leave-one-pair-out jackknife."
    )


@method(
    "spline",
    "Spline or LOWESS curve",
    REG,
    "xy",
    XY + " X values must be distinct.",
    ["smoother", "span"],
    2,
    2,
)
def spline(a):
    x, y = a.complete(minimum=4)
    order = np.argsort(x)
    x = x[order]
    y = y[order]
    require(min(np.diff(x)) > 0, "Use distinct X values.")
    mode = a.choice("smoother", "pchip", ["pchip", "cubic", "lowess", "linear"])
    xx = np.linspace(x.min(), x.max(), 300)
    if mode == "lowess":
        from statsmodels.nonparametric.smoothers_lowess import lowess

        span = a.number("span", 0.5, 0.01, 1)
        require(span * len(x) >= 3 and len(x) <= 8000, "Use 3–8,000 points within the smoothing span.")
        yy = lowess(y, x, frac=span, it=3, xvals=xx)
    elif mode == "pchip":
        yy = interpolate.PchipInterpolator(x, y)(xx)
    elif mode == "linear":
        yy = np.interp(xx, x, y)
    else:
        yy = interpolate.CubicSpline(x, y)(xx)
    a.table("Curve", a.names, np.column_stack([xx, yy]))
    a.plot("Smoothed curve", *a.names, [series("Input", "points", x, y), series(mode.upper(), "line", xx, yy)])


EQUATIONS = {
    "exp_zero": "Plateau (1 − exp(−k x))",
    "exp_decay": "Plateau + (Start − Plateau) exp(−k x)",
    "exp_rise": "Start + (Plateau − Start) (1 − exp(−k x))",
    "exponential": "A exp(k x)",
    "biphasic": "Plateau + A exp(−k1 x) + B exp(−k2 x)",
    "saturation": "Top x / (K + x)",
    "saturation_offset": "Offset + Top x / (K + x)",
    "logistic4": "Bottom + (Top − Bottom) / (1 + exp(−slope (x − midpoint)))",
    "hill4": "Bottom + (Top − Bottom) x^h / (K^h + x^h)",
    "hill3": "Top x^h / (K^h + x^h)",
    "gaussian": "Offset + Amplitude exp(−0.5 ((x − Center)/SD)²)",
    "power": "A x^b",
    "logarithm": "Intercept + Slope ln(x)",
    "gompertz": "Bottom + (Top − Bottom) exp(−exp(−k (x − midpoint)))",
    "weibull": "Plateau (1 − exp(−(x / Scale)^Shape))",
    "sine": "Offset + Amplitude sin(2π Frequency x + Phase)",
    **{k: m["formula"] for k, m in MODELS.items()},
}


def equation(mode, x, y):
    width = float(np.ptp(x))
    require(width > 0, "The fit requires variation in X.")
    start = float(y[np.argmin(x)])
    end = float(y[np.argmax(x)])
    k = 1 / width
    mid = np.median(x)
    pos = x[x > 0]
    half = np.median(pos) if len(pos) else 1.0
    e = lambda z: np.exp(np.clip(z, -500, 500))
    hill = lambda x, K, h: special.expit(h * (np.log(np.maximum(x, 1e-300)) - np.log(K))) * (x > 0)
    if mode in ("saturation", "saturation_offset", "hill3", "hill4", "weibull"):
        require(x.min() >= 0, "This equation needs nonnegative X values.")
    if mode in ("logarithm", "power"):
        require(x.min() > 0, "This equation needs positive X values.")
    if mode in MODELS:
        return extra_equation(mode, x, y)
    if mode == "exp_zero":
        return lambda x, t, k: t * (-np.expm1(np.clip(-k * x, -500, 500))), ["Plateau", "k"], [end, k], [1]
    if mode in ("exp_decay", "exp_rise"):
        if mode == "exp_decay":
            return (
                lambda x, start, floor, k: floor + (start - floor) * e(-k * x),
                ["Start", "Plateau", "k"],
                [start, end, k],
                [2],
            )
        return (
            lambda x, start, top, k: start + (top - start) * (-np.expm1(np.clip(-k * x, -500, 500))),
            ["Start", "Plateau", "k"],
            [start, end, k],
            [2],
        )
    if mode == "exponential":
        return lambda x, A, k: A * e(k * x), ["A", "k"], [start, k if end > start else -k], []
    if mode == "biphasic":
        return (
            lambda x, d, b, k, c, j: d + b * e(-k * x) + c * e(-j * x),
            ["Plateau", "A", "k1", "B", "k2"],
            [end, 0.5 * (start - end), k, 0.5 * (start - end), 5 * k],
            [2, 4],
        )
    if mode == "saturation":
        return lambda x, A, K: A * x / (K + x), ["Top", "K"], [end, half], [1]
    if mode == "saturation_offset":
        return lambda x, b, A, K: b + A * x / (K + x), ["Offset", "Top", "K"], [start, end - start, half], [2]
    if mode == "logistic4":
        return (
            lambda x, b, t, m, s: b + (t - b) * special.expit(s * (x - m)),
            ["Bottom", "Top", "Midpoint", "Slope"],
            [start, end, mid, 4 * k],
            [3],
        )
    if mode == "hill3":
        return lambda x, t, K, h: t * hill(x, K, h), ["Top", "K", "h"], [end, half, 1.0], [1, 2]
    if mode == "hill4":
        return (
            lambda x, b, t, K, h: b + (t - b) * hill(x, K, h),
            ["Bottom", "Top", "K", "h"],
            [start, end, half, 1.0],
            [2, 3],
        )
    if mode == "gaussian":
        return (
            lambda x, b, A, m, s: b + A * e(-0.5 * ((x - m) / s) ** 2),
            ["Offset", "Amplitude", "Center", "SD"],
            [min(y), np.ptp(y), x[np.argmax(y)], width / 5],
            [3],
        )
    if mode == "power":
        return lambda x, A, b: A * x**b, ["A", "b"], [y[0] / x[0], 1.0], []
    if mode == "logarithm":
        return lambda x, a, b: a + b * np.log(x), ["Intercept", "Slope"], [start, end - start], []
    if mode == "gompertz":
        return (
            lambda x, b, t, m, k: b + (t - b) * e(-e(-k * (x - m))),
            ["Bottom", "Top", "Midpoint", "k"],
            [start, end, mid, 4 * k],
            [3],
        )
    if mode == "weibull":
        return (
            lambda x, t, s, h: t * (1 - e(-((x / s) ** h))),
            ["Plateau", "Scale", "Shape"],
            [end, half, 1.0],
            [1, 2],
        )
    if mode == "sine":
        return (
            lambda x, d, b, f, p: d + b * np.sin(2 * np.pi * f * x + p),
            ["Offset", "Amplitude", "Frequency", "Phase"],
            [np.mean(y), np.ptp(y) / 2, k, 0],
            [2],
        )
    raise ValueError("Choose a supported equation.")


def vector(a, name, n, default):
    val = a.opt(name, None)
    if val is None or val == "":
        return np.array(default, float)
    if isinstance(val, str):
        val = val.split(",")
    require(
        isinstance(val, list) and len(val) == n, f"Set all {n} entries in {name}, or leave the field blank."
    )
    return np.array([d if missing(v) else finite(v, name) for v, d in zip(val, default)])


@method(
    "nonlinear",
    "Nonlinear regression",
    REG,
    "curve",
    XY + " Optionally supply measurement SD as a third column.",
    ["equation", "initial", "lower", "upper", "confidence", "absolute"],
    2,
    3,
)
def nonlinear(a):
    columns = a.complete(minimum=4)
    x, y = columns[:2]
    sd = columns[2] if a.k > 2 else None
    if sd is not None:
        require(np.all(sd > 0), "Every SD must be positive.")
    require(len(x) <= 25000 and np.ptp(y) > 0, "Use up to 25,000 observations with variation in the response.")
    mode = a.opt("equation", "exp_decay")
    fn, names, start, positive = equation(mode, x, y)
    n = len(names)
    require(
        len(x) > n and len(np.unique(x)) >= n,
        f"Fit needs more than {n} pairs, with at least {n} distinct X values.",
    )
    p0 = vector(a, "initial", n, start)
    lo = vector(a, "lower", n, [-np.inf] * n)
    hi = vector(a, "upper", n, [np.inf] * n)
    for j in positive:
        lo[j] = max(lo[j], 1e-15)
    require(
        np.all(lo < hi) and np.all(p0 >= lo) and np.all(p0 <= hi),
        "Check initial values and bounds. Order: " + ", ".join(names),
    )
    absolute = bool(a.opt("absolute", False)) and sd is not None
    try:
        params, cov = optimize.curve_fit(
            fn,
            x,
            y,
            p0=p0,
            sigma=sd,
            bounds=(lo, hi),
            absolute_sigma=absolute,
            method="trf",
            x_scale="jac",
            max_nfev=2500,
            jac="3-point",
            diff_step=1e-5,
            ftol=1e-12,
            xtol=1e-12,
        )
    except (ValueError, RuntimeError, OverflowError, np.linalg.LinAlgError):
        raise ValueError(
            "Fit failed. Check units, bounds and initial values, in order: " + ", ".join(names)
        ) from None
    pred = fn(x, *params)
    require(np.all(np.isfinite(pred)), "The model returned non-finite predictions.")
    residual = y - pred
    df = len(x) - n
    rss = residual @ residual
    weighted = np.sum((residual / (sd if sd is not None else 1)) ** 2)
    xx = np.linspace(x.min(), x.max(), 240)
    yy = fn(xx, *params)
    factor = stats.norm.ppf(1 - a.alpha / 2) if absolute else stats.t.ppf(1 - a.alpha / 2, df)
    good = (
        np.isfinite(cov).all()
        and np.linalg.cond(cov) < 1e14
        and not (
            np.any(np.isclose(lo, params, rtol=1e-7, atol=1e-12))
            or np.any(np.isclose(hi, params, rtol=1e-7, atol=1e-12))
        )
    )
    errors = np.sqrt(np.diag(cov)) if good else np.full(n, np.nan)
    a.table(
        "Fitted parameters",
        ["Parameter", "Estimate", "SE", *ci_header(a.level), "Initial"],
        [[name, v, s, v - factor * s, v + factor * s, r] for name, v, s, r in zip(names, params, errors, p0)],
    )
    a.table(
        "Goodness of fit",
        ["N", "Residual df", "RSS", "Weighted RSS", "Residual SD", "R² (unweighted)"],
        [[len(y), df, rss, weighted, np.sqrt(rss / df), 1 - rss / np.sum((y - np.mean(y)) ** 2)]],
    )
    a.table(
        "Residuals", [a.names[0], "Observed", "Fitted", "Residual"], np.column_stack([x, y, pred, residual])
    )
    lines = [series("Observed", "points", x, y)]
    if good:
        jac = []
        for i, p in enumerate(params):
            step = np.cbrt(np.finfo(float).eps) * (abs(p) if p else 1.0)
            pl = params.copy()
            ph = params.copy()
            pl[i] = max(p - step, lo[i])
            ph[i] = min(p + step, hi[i])
            jac.append((fn(xx, *ph) - fn(xx, *pl)) / (ph[i] - pl[i]))
        uncertainty = np.sqrt(np.maximum(0, np.einsum("in,ij,jn->n", np.array(jac), cov, np.array(jac))))
        low = yy - factor * uncertainty
        high = yy + factor * uncertainty
        a.table("Fitted curve", ["X", "Fitted", *ci_header(a.level)], np.column_stack([xx, yy, low, high]))
        lines.append(series("Fit", "band", xx, yy, low, high))
        a.note(
            "Asymptotic, pointwise intervals via local linearization. Inspect residuals and parameter identifiability before interpreting the fit."
        )
    else:
        lines.append(series("Fit", "line", xx, yy))
        a.note(
            "Parameters are at a bound or covariance is poorly conditioned. Uncertainty estimates are suppressed."
        )
    a.plot("Nonlinear regression", *a.names[:2], lines)
    a.plot(
        "Residuals",
        a.names[0],
        "Observed − fitted",
        [series("Residuals", "points", x, residual), series("Zero", "dash", [xx[0], xx[-1]], [0, 0])],
        legend=False,
    )
    a.note(
        "Model: "
        + EQUATIONS[mode]
        + ". "
        + (
            "Unweighted least squares."
            if sd is None
            else "Weights are 1/SD². "
            + ("Supplied SDs are treated as absolute." if absolute else "A common residual scale is estimated.")
        )
    )


@method(
    "interpolate",
    "Interpolate a standard curve",
    REG,
    "calibration",
    "Known X, measured Y and optional unknown Y. Unknown Y may occupy separate rows.",
    ["smoother"],
    2,
    3,
)
def interpolate_curve(a):
    known = []
    unknown = []
    for i, r in enumerate(a.rows):
        require(missing(r[0]) == missing(r[1]), f"Complete the calibration pair in row {i + 1}.")
        if not missing(r[0]):
            known.append((finite(r[0]), finite(r[1])))
        if len(r) == 3 and not missing(r[2]):
            unknown.append((i + 1, finite(r[2])))
    require(len(known) >= 3, "Supply at least three complete calibration pairs.")
    x, y = np.array(sorted(known)).T
    require(
        np.all(np.diff(x) > 0) and (np.all(np.diff(y) > 0) or np.all(np.diff(y) < 0)),
        "Use distinct X values with a strictly monotonic response.",
    )
    mode = a.choice("smoother", "pchip", ["pchip", "linear"])
    model = interpolate.PchipInterpolator(x, y) if mode == "pchip" else lambda xx: np.interp(xx, x, y)
    data = []
    for i, v in unknown:
        value = optimize.brentq(lambda z: model(z) - v, x[0], x[-1]) if min(y) <= v <= max(y) else None
        data.append([i, v, value, "In range" if value is not None else "Outside range"])
    a.table("Interpolated values", ["Row", "Response", "Estimated X", "Status"], data)
    xx = np.linspace(min(x), max(x), 250)
    a.table("Calibration curve", a.names[:2], np.column_stack([xx, model(xx)]))
    a.plot(
        "Standard curve",
        *a.names[:2],
        [series("Standards", "points", x, y), series("Curve", "line", xx, model(xx))],
    )
    a.note("Interpolation is restricted to the range of measured standards. No extrapolation.")
