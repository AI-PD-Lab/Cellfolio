"""Time-series diagnostics, decomposition, forecasting, shifts and trends."""

import numpy as np
from scipy import stats
from core import method, require, series, finite, missing, ci_header
from spectral import sampled
from peaks import SIGNAL

BASE = "Equally spaced increasing X and one response. "
PREDICT = (
    "Set aside final observations to check forecasts, or leave this at zero to forecast beyond the series."
)
AR = [
    "arTerms",
    "arDiff",
    "arMA",
    "arDrift",
    "arSeason",
    "seasonLength",
    "seasonAR",
    "seasonDiff",
    "seasonMA",
    "seriesReserve",
]
KEYWORDS = {
    "autocorrelation": "stationary time series lags ACF PACF autocorrelation Ljung Box test KPSS ADF Dickey Fuller white noise",
    "seasonal": "STL seasonal trend decomposition LOESS additive multiplicative MSTL multiple periods time",
    "arima": "forecast future predict time ARIMA autoregressive integrated moving average SARIMA",
    "arimax": "forecast with predictors exogenous regressor ARIMAX SARIMAX known covariates",
    "holt_winters": "exponential smoothing forecast Holt Winters ETS seasonal damping trend",
    "change_points": "change detection structural shifts segmentation optimal breakpoints step changes mean trend",
    "sen_trend": "Theil Sen slope Kendall trend time nonparametric sequential robustness",
}


def register(c, a, select, number, check, vector):
    c.update(
        trendDirection=select("Alternative", "two-sided=Either direction|greater=Increasing|less=Decreasing"),
        seriesDiff=number("Successive differences", 0, 0, 2, 1),
        seriesLags=number("Lags · 0 auto", 0, 0, 200, 1),
        seriesTrend=select("Unit-root tests", "c=Level|ct=Level and trend"),
        seriesSeason=select(
            "Decomposition",
            "stl=STL|mstl=Multiple seasons · MSTL|add=Classical additive|mul=Classical multiplicative",
        ),
        seasonLength=number("Season in observations", 12, 2, 500, 1),
        seasonOther=number("Second season", 4, 2, 500, 1),
        seasonRobust=check("Robust seasonal fit", True),
        seasonalWindow=number("Seasonal smoother · odd", 7, 7, 501, 1),
        arTerms=number("Autoregressive order p", 1, 0, 6, 1),
        arDiff=number("Differences d", 1, 0, 2, 1),
        arMA=number("Moving average order q", 0, 0, 6, 1),
        arDrift=select("Trend", "auto=Automatic|n=None|c=Constant|t=Linear|ct=Constant and linear"),
        arSeason=check("Seasonal terms"),
        seasonAR=number("Seasonal AR order P", 1, 0, 2, 1),
        seasonDiff=number("Seasonal differences D", 0, 0, 1, 1),
        seasonMA=number("Seasonal MA order Q", 0, 0, 2, 1),
        seriesHorizon=number("Future observations", 12, 1, 500, 1),
        seriesReserve=number("Hold out last rows · 0 for future", 0, 0, 1000, 1),
        holtTrend=select("Trend", "add=Additive|mul=Multiplicative|none=None"),
        holtDamped=check("Damp the trend", True),
        holtSeason=select("Seasonal pattern", "add=Additive|mul=Multiplicative|none=None"),
        holtDraws=number("Forecast simulations", 1200, 100, 10000, 1),
        changeModel=select("Fit within each segment", "mean=Level|line=Line"),
        changeCriterion=select("Select changes", "penalty=Penalize added segments|fixed=Set number of changes"),
        changeK=number("Changes", 2, 0, 24, 1),
        changeLength=number("Shortest segment", 6, 2, 2000, 1),
        changePenalty=number("Penalty · 0 auto", 0, 0),
    )
    a.update(KEYWORDS)


def sample(name, rng):
    if name not in KEYWORDS:
        return None
    x = np.arange(1, 121)
    if name == "change_points":
        y = np.repeat([10, 14, 9, 12], [30, 40, 22, 28]) + rng.normal(0, 0.65, len(x))
    elif name == "autocorrelation":
        y = rng.normal(size=len(x))
        for i in range(1, len(x)):
            y[i] += 0.65 * y[i - 1]
    elif name == "sen_trend":
        y = 4 + 0.06 * x + rng.normal(0, 1.3, len(x))
        y[[33, 52, 98]] += 10
    else:
        z = np.sin(2 * np.pi * x / 12)
        y = 10 + 0.1 * x + 1.6 * z + rng.normal(0, 0.35, len(x))
        if name == "arimax":
            return ["Month", "Level", "Covariate"], [
                [i, y[i - 1] if i <= 108 else None, z[i - 1]] for i in range(1, 121)
            ]
    return ["Month", "Level"], np.column_stack([x, y]).tolist()


def version(a):
    import statsmodels

    a.out["software"]["statsmodels"] = statsmodels.__version__


@method(
    "autocorrelation",
    "Autocorrelation and stationarity",
    SIGNAL,
    "xy",
    BASE + "Inspect autocorrelations and partial autocorrelations after optional differencing.",
    ["seriesDiff", "seriesLags", "seriesTrend", "confidence"],
    2,
    2,
)
def acf_diagnostics(a):
    from statsmodels.tsa.stattools import acf, pacf, adfuller, kpss
    from statsmodels.stats.diagnostic import acorr_ljungbox

    version(a)
    x, rate, z = sampled(a, 20, 20000)
    d = a.int("seriesDiff", 0, 0, 2)
    y = np.diff(z, n=d)
    n = len(y)
    require(np.ptp(y) > 0, "The differenced series must vary.")
    count = a.int("seriesLags", 0, 0, 200) or min(40, n // 3)
    require(1 <= count < n // 2, "The lag count must be less than half the analyzed series length.")
    coeff, ci = acf(y, nlags=count, alpha=a.alpha, fft=True)
    part, pi = pacf(y, nlags=count, method="ywm", alpha=a.alpha)
    ljung = acorr_ljungbox(y, lags=count, return_df=True)
    mode = a.opt("seriesTrend", "c")
    adf, p1, used, nobs, *_ = adfuller(y, regression=mode, autolag="AIC")
    stat, p2, bw, _ = kpss(y, regression=mode, nlags="auto")
    a.highlight(("Lag 1", coeff[1]), ("Ljung–Box p", ljung.lb_pvalue.iloc[-1]), ("ADF p", p1), ("KPSS p", p2))
    a.table(
        "Stationarity",
        ["Test", "Null", "Statistic", "p", "Lags", "N"],
        [
            ["ADF", "Unit root", adf, p1, used, nobs],
            ["KPSS", "Stationary" if mode == "c" else "Trend stationary", stat, p2, bw, n],
        ],
    )
    lags = np.arange(1, count + 1)
    a.table(
        "Serial dependence",
        [
            "Lag",
            "Delay",
            "ACF",
            *["ACF " + s for s in ci_header(a.level)],
            "PACF",
            *["PACF " + s for s in ci_header(a.level)],
            "Ljung–Box Q",
            "p",
        ],
        np.column_stack(
            [lags, lags / rate, coeff[1:], ci[1:], part[1:], pi[1:], ljung.lb_stat, ljung.lb_pvalue]
        ),
    )
    for name, val, intervals in [("Autocorrelation", coeff, ci), ("Partial autocorrelation", part, pi)]:
        bounds = intervals[1:] - val[1:, None]
        # Center the tabulated confidence bands at zero for the diagnostic plots.
        z = np.r_[0.5, lags, count + 0.5]
        low, high = [np.r_[v[0], v, v[-1]] for v in bounds.T]
        a.plot(
            name,
            "Lag (observations)",
            name,
            [
                series("Limits", "band", z, np.zeros(len(z)), low, high, paint=3),
                series(name, "stem", lags, val[1:], paint=0),
            ],
            legend=False,
        )
    a.plot(
        "Analyzed series",
        a.names[0],
        a.names[1] + (" · difference " + str(d) if d else ""),
        [series("Observed", "line", x[d:], y)],
        legend=False,
    )
    a.note(
        "ADF tests a unit-root null with AIC lag selection. KPSS tests stationarity using an automatic bandwidth. Its p value is bounded by the reference table. The two tests have opposite null hypotheses."
    )
    a.note(
        "ACF limits use Bartlett standard errors. Partial correlations use Yule–Walker estimates and asymptotic standard errors. Plotted limits are shifted to zero. Ljung–Box p values test through the named lag without adjusting across lags."
    )


@method(
    "seasonal",
    "Seasonal decomposition",
    SIGNAL,
    "xy",
    BASE + "Enter season lengths in numbers of observations, for example 12 successive monthly measurements.",
    ["seriesSeason", "seasonLength", "seasonOther", "seasonRobust", "seasonalWindow"],
    2,
    2,
)
def decomposition(a):
    from statsmodels.tsa.seasonal import STL, MSTL, seasonal_decompose

    version(a)
    x, rate, y = sampled(a, 12, 12000)
    kind = a.opt("seriesSeason", "stl")
    period = a.int("seasonLength", 12, 2, 500)
    other = a.int("seasonOther", 4, 2, 500)
    periods = sorted([period, other]) if kind == "mstl" else [period]
    require(
        len(set(periods)) == len(periods) and max(periods) * 2 < len(x),
        "Use distinct season lengths with more than two full cycles each.",
    )
    if kind in ("stl", "mstl"):
        span = a.int("seasonalWindow", 7, 7, 501)
        require(span % 2 == 1, "Choose an odd seasonal smoother.")
        kw = {"robust": a.opt("seasonRobust", True)}
        model = (
            STL(y, period=period, seasonal=span, **kw)
            if kind == "stl"
            else MSTL(y, periods=periods, windows=[span] * len(periods), stl_kwargs=kw)
        ).fit()
    else:
        require(kind != "mul" or y.min() > 0, "Multiplicative seasonality requires positive measurements.")
        model = seasonal_decompose(
            y, model="additive" if kind == "add" else "multiplicative", period=period, extrapolate_trend="freq"
        )
    trend = np.asarray(model.trend)
    seasonal = np.asarray(model.seasonal).reshape(len(x), -1)
    residual = np.asarray(model.resid)
    reconstructed = trend * seasonal.prod(axis=1) if kind == "mul" else trend + seasonal.sum(axis=1)
    require(
        np.isfinite(np.c_[trend, seasonal, residual]).all(),
        "The seasonal decomposition is undefined. Check the periods or scale.",
    )
    names = ["Season · " + str(p) for p in periods]
    a.table(
        "Decomposition",
        [a.names[0], "Observed", "Trend", *names, "Remainder", "Reconstruction"],
        np.column_stack([x, y, trend, seasonal, residual, reconstructed]),
    )
    a.plot(
        "Observed and trend",
        *a.names,
        [series("Observed", "line", x, y, paint=3), series("Trend", "line", x, trend, paint=0)],
    )
    for i, name in enumerate(names):
        a.plot(
            name,
            a.names[0],
            "Seasonality",
            [series(name, "line", x, seasonal[:, i], paint=i + 1)],
            legend=False,
        )
    a.plot(
        "Remainder", a.names[0], "Remainder", [series("Remainder", "line", x, residual, paint=4)], legend=False
    )
    a.highlight(
        ("Cycles", len(y) / periods[-1]),
        ("Season length", periods[-1]),
        ("Remainder SD", np.std(residual, ddof=1)),
    )
    a.note(
        "Reconstruction excludes the remainder. Components multiply for a multiplicative model and add otherwise. Classical decomposition linearly extrapolates the trend at the endpoints. Inspect edge effects."
    )


def forecast_inputs(a):
    hold = a.int("seriesReserve", 0, 0, 1000)
    if a.key == "arimax":
        require(a.n <= 5100, "Use up to 5,100 rows including future values.")
        x = np.array([finite(r[0], a.names[0]) for r in a.rows])
        exog = np.array([[finite(r[i], a.names[i]) for i in range(2, a.k)] for r in a.rows])
        future = next((i for i, r in enumerate(a.rows) if missing(r[1])), a.n)
        require(
            all(missing(r[1]) for r in a.rows[future:]),
            "Leave blanks only at the end of the response, with predictors filled for every row.",
        )
        require(not hold or future == len(x), "Use either a holdout or empty future responses.")
        h = hold or len(x) - future
        require(
            0 < h <= 1000,
            "Provide 1 to 1,000 future rows with blank response and known predictors, or reserve final observations.",
        )
        y = np.array([finite(r[1], a.names[1]) for r in a.rows[:future]])
        train = exog[:-h]
        require(
            len(train) >= 20
            and np.all(np.diff(x) > 0)
            and np.allclose(np.diff(x), np.diff(x).mean(), rtol=1e-5, atol=0),
            "Use at least 20 training rows with equally spaced increasing X.",
        )
        require(
            np.linalg.matrix_rank(np.column_stack([np.ones(len(train)), train])) == a.k - 1,
            "Predictors need variation and independence in the training rows.",
        )
        a.note(
            "Forecasts condition on the supplied future predictors. They must be available at the time of forecasting."
        )
        return x[:-h], y[: len(train)], x[-h:], y[-h:] if hold else None, train, exog[-h:]
    x, rate, y = sampled(a, 20, 5100)
    if hold:
        require(len(x) - hold >= 20, "Leave at least 20 training observations.")
        return x[:-hold], y[:-hold], x[-hold:], y[-hold:], None, None
    h = a.int("seriesHorizon", 12, 1, 500)
    return x, y, x[-1] + np.arange(1, h + 1) / rate, None, None, None


def fit_arima(a, x, y, h, train, extension):
    from statsmodels.tsa.arima.model import ARIMA

    p, d, q = [
        a.int(k, v, 0, maximum) for k, v, maximum in [("arTerms", 1, 6), ("arDiff", 1, 2), ("arMA", 0, 6)]
    ]
    sorder = (0, 0, 0, 0)
    if a.opt("arSeason", False):
        sorder = (
            a.int("seasonAR", 1, 0, 2),
            a.int("seasonDiff", 0, 0, 1),
            a.int("seasonMA", 0, 0, 2),
            a.int("seasonLength", 12, 2, 500),
        )
        P, D, Q, s = sorder
        require(
            any(sorder[:3]) and len(y) > 2 * s,
            "Use at least one seasonal term and more than two training cycles.",
        )
        require(
            (P == 0 or p < s) and (Q == 0 or q < s),
            "The same lag cannot be both an ordinary and seasonal term.",
        )
    P, D, Q, s = sorder
    size = max(p + s * P, q + s * Q + 1) + d + s * D
    require(
        size <= 48 and size * size * len(y) <= 1600000 and len(y) >= max(20, 3 * (p + q + P + Q + a.k)),
        "Reduce model order or season length, or adjust the number of training rows.",
    )
    trend = a.opt("arDrift", "auto")
    if trend == "auto":
        trend = "c" if d + D == 0 else "n"
    require(
        d + D == 0 or trend == "n" or (trend == "t" and d + D == 1),
        "Choose no trend after differencing, or a linear drift for one difference.",
    )
    model = ARIMA(y, exog=train, order=(p, d, q), seasonal_order=sorder, trend=trend)
    fit = model.fit(method_kwargs={"maxiter": 200})
    require(
        fit.mle_retvals.get("converged", False),
        "ARIMA did not converge. Reduce the order, change differencing or rescale the series.",
    )
    forecast = fit.get_forecast(h, exog=extension)
    pred = np.asarray(forecast.predicted_mean)
    lo, hi = np.asarray(forecast.conf_int(alpha=a.alpha)).T
    first = max(d + s * D, int(fit.loglikelihood_burn))
    names = dict(zip([f"x{i + 1}" for i in range(a.k - 2)], a.names[2:]))
    if trend in ("t", "ct") and train is not None:
        names = dict(zip([f"x{i + 2}" for i in range(a.k - 2)], a.names[2:]))
        names["x1"] = "Time index"
    a.table(
        "Coefficients",
        ["Term", "Estimate", "SE", *ci_header(a.level), "p"],
        [
            [names.get(key, key), v, se, *bounds, prob]
            for key, v, se, bounds, prob in zip(
                fit.param_names, fit.params, fit.bse, fit.conf_int(alpha=a.alpha), fit.pvalues
            )
        ],
    )
    a.table(
        "Model",
        ["Order", "Seasonal order", "Trend", "Log likelihood", "AIC", "AICc", "BIC"],
        [[str((p, d, q)), str(sorder), trend, fit.llf, fit.aic, fit.aicc, fit.bic]],
    )
    a.note(
        "ARIMA uses maximum likelihood with stationary AR and invertible MA components. Intervals use the fitted state-space forecast variance and condition on model choice and parameter estimates. Early diffuse observations are omitted from fit diagnostics."
    )
    return pred, lo, hi, np.asarray(fit.fittedvalues), first, p + q + P + Q, fit.aic


def fit_holt(a, x, y, h):
    from statsmodels.tsa.holtwinters import ExponentialSmoothing

    convert = lambda k: None if k == "none" else k
    trend = convert(a.opt("holtTrend", "add"))
    season = convert(a.opt("holtSeason", "add"))
    damp = bool(a.opt("holtDamped", True)) and trend is not None
    period = a.int("seasonLength", 12, 2, 500) if season else None
    require(
        not period or (len(y) >= 2 * period and period <= 100),
        "Use at least two training seasons of at most 100 observations.",
    )
    require(
        "mul" not in (trend, season) or y.min() > 0, "Multiplicative components require positive measurements."
    )
    m = ExponentialSmoothing(
        y,
        trend=trend,
        seasonal=season,
        damped_trend=damp,
        seasonal_periods=period,
        initialization_method="estimated",
    )
    fit = m.fit(optimized=True)
    require(
        getattr(fit, "mle_retvals", None) is None or fit.mle_retvals.success,
        "Exponential smoothing failed to converge. Simplify the model.",
    )
    pred = fit.forecast(h)
    draws = a.int("holtDraws", 1200, 100, 10000)
    require(
        draws * h <= 2000000, "Reduce forecast length or simulations to at most two million generated values."
    )
    sampled_errors = a.rng.choice(fit.resid - np.mean(fit.resid), size=(h, draws), replace=True)
    generated = np.asarray(
        fit.simulate(h, repetitions=draws, anchor="end", error="add", random_errors=sampled_errors)
    ).reshape(h, draws)
    lo, hi = np.quantile(generated, [a.alpha / 2, 1 - a.alpha / 2], axis=1)
    a.table(
        "Coefficients",
        ["Term", "Value"],
        [
            [key, v]
            for key, v in fit.params.items()
            if isinstance(v, (float, int, np.number)) and not isinstance(v, bool) and np.isfinite(v)
        ],
    )
    a.table(
        "Model",
        ["Trend", "Damped", "Season", "Period", "SSE", "AIC", "AICc", "BIC", "Draws", "Seed"],
        [
            [
                trend or "None",
                "Yes" if damp else "No",
                season or "None",
                period,
                fit.sse,
                fit.aic,
                fit.aicc,
                fit.bic,
                draws,
                a.seed,
            ]
        ],
    )
    a.table(
        "States",
        [a.names[0], "Level", *(["Trend"] if trend else []), *(["Season"] if season else [])],
        np.column_stack([x, fit.level, *([fit.trend] if trend else []), *([fit.season] if season else [])]),
    )
    a.note(
        "Holt–Winters intervals simulate centered, resampled one-step errors with fixed coefficients, initial forecast states and additive innovations. Inspect residual dependence and avoid interpreting them as parameter intervals."
    )
    return pred, lo, hi, fit.fittedvalues, 0, 0, fit.aic


@method(
    "arima",
    "ARIMA and seasonal forecasts",
    SIGNAL,
    "xy",
    BASE + PREDICT,
    [*AR, "seriesHorizon", "confidence"],
    2,
    2,
)
@method(
    "arimax",
    "Forecast with known predictors",
    SIGNAL,
    "xy",
    "X, response and predictors. Fill predictor values in future rows and leave the future response blank, or hold out final complete rows.",
    [*AR, "confidence"],
    3,
    10,
)
@method(
    "holt_winters",
    "Exponential smoothing forecast",
    SIGNAL,
    "xy",
    BASE + PREDICT,
    [
        "holtTrend",
        "holtDamped",
        "holtSeason",
        "seasonLength",
        "seriesReserve",
        "seriesHorizon",
        "holtDraws",
        "seed",
        "confidence",
    ],
    2,
    2,
)
def forecast(a):
    from statsmodels.stats.diagnostic import acorr_ljungbox

    version(a)
    x, y, future, test, exog, extension = forecast_inputs(a)
    h = len(future)
    require(np.ptp(y) > 0, "The training response is constant.")
    pred, lo, hi, fit, first, modeldf, aic = (
        fit_holt(a, x, y, h) if a.key == "holt_winters" else fit_arima(a, x, y, h, exog, extension)
    )
    require(
        np.isfinite(np.c_[pred, lo, hi]).all() and np.isfinite(fit[first:]).all(),
        "Forecasts are not finite. Simplify the model or adjust the measurement scale.",
    )
    residual = y[first:] - fit[first:]
    diagnostics = []

    def evaluate(title, truth, fitted):
        e = truth - fitted
        rmse = np.sqrt(np.mean(e**2))
        diagnostics.append([title, len(truth), np.mean(e), np.mean(abs(e)), rmse])
        return rmse

    train_rmse = evaluate("Training", y[first:], fit[first:])
    a.table(
        "Forecast",
        [
            a.names[0],
            "Forecast",
            f"{100 * a.level:g}% PI low",
            f"{100 * a.level:g}% PI high",
            *(["Observed", "Error"] if test is not None else []),
        ],
        np.column_stack([future, pred, lo, hi, *([test, test - pred] if test is not None else [])]),
    )
    a.table(
        "Training fit",
        [a.names[0], "Observed", "One-step fit", "Residual"],
        np.column_stack([x[first:], y[first:], fit[first:], residual]),
    )
    frequency = min(len(residual) // 3, max(10, modeldf + 2))
    if frequency > modeldf and np.std(residual) > 0:
        q = acorr_ljungbox(residual, lags=[frequency], model_df=modeldf, return_df=True)
        a.table(
            "Residual autocorrelation",
            ["Lags", "Ljung–Box Q", "df", "p"],
            [[frequency, q.lb_stat.iloc[0], frequency - modeldf, q.lb_pvalue.iloc[0]]],
        )
    layers = [
        series("Training", "line", x, y, paint=0),
        series(
            "Forecast",
            "band",
            np.r_[x[-1], future],
            np.r_[y[-1], pred],
            np.r_[y[-1], lo],
            np.r_[y[-1], hi],
            paint=1,
        ),
    ]
    if test is not None:
        test_rmse = evaluate("Holdout", test, pred)
        coverage = np.mean((test >= lo) & (test <= hi)) * 100
        layers.append(series("Holdout", "points", future, test, paint=2, pointRadius=2.6))
        a.highlight(
            ("Training rows", len(y)), ("Held out", h), ("Test RMSE", test_rmse), ("PI coverage", coverage, "%")
        )
        a.note(
            "The forecast starts at the end of the training rows. Held-out responses are used only for evaluation. This is a fixed-origin forecast without refitting."
        )
    else:
        a.highlight(("Training rows", len(y)), ("Horizon", h), ("Fit RMSE", train_rmse), ("AIC", aic))
    a.table("Errors", ["Sample", "N", "Mean error", "MAE", "RMSE"], diagnostics)
    a.plot("Holdout forecast" if test is not None else "Forecast", *a.names[:2], layers)
    a.plot(
        "One-step fit",
        *a.names[:2],
        [series("Observed", "line", x, y), series("Fit", "dash", x[first:], fit[first:])],
    )
    a.plot(
        "Training residuals",
        a.names[0],
        "Observed − fitted",
        [
            series("Zero", "dash", x[[first, -1]], [0, 0], paint=3),
            series("Residual", "line", x[first:], residual, paint=0),
        ],
    )


def partition(x, y, length, line, number, penalty):
    """Minimum squared error for each partition from cumulative cross-products."""
    n = len(x)
    scaled = (x - x[0]) / (x[-1] - x[0])
    centered = y - y.mean()
    cumulative = lambda v: np.r_[0, np.cumsum(v)]
    sy, ss = cumulative(centered), cumulative(centered**2)
    if line:
        sx, sxx, sxy = [cumulative(v) for v in (scaled, scaled**2, scaled * centered)]

    def cost(start, end):
        size = end - start
        v = sy[end] - sy[start]
        err = ss[end] - ss[start] - v**2 / size
        if line:
            u = sx[end] - sx[start]
            cov = sxy[end] - sxy[start] - u * v / size
            span = sxx[end] - sxx[start] - u**2 / size
            require(
                np.all(span > 0),
                "A segment has almost identical X values. Rescale X or increase the minimum length.",
            )
            err -= cov**2 / span
        return np.maximum(err, 0)

    if number is not None:
        # Row k is the optimum through each end, using exactly k segments.
        previous = np.full(n + 1, np.inf)
        previous[0] = 0
        pred = np.zeros((number + 2, n + 1), int)
        for k in range(1, number + 2):
            current = np.full(n + 1, np.inf)
            starts = np.arange((k - 1) * length, n + 1)
            for e in range(k * length, n + 1 - (number + 1 - k) * length):
                valid = starts[: e - k * length + 1]
                values = previous[valid] + cost(valid, e)
                j = np.argmin(values)
                current[e] = values[j]
                pred[k, e] = valid[j]
            previous = current
        edges = [n]
        for k in range(number + 1, 0, -1):
            edges.append(pred[k, edges[-1]])
    else:
        dp = np.full(n + 1, np.inf)
        dp[0] = -penalty
        prev = np.zeros(n + 1, int)
        starts = np.r_[0, np.arange(length, n + 1)]
        for e in range(length, n + 1):
            valid = starts[: max(1, e - 2 * length + 2)]
            options = dp[valid] + cost(valid, e)
            j = np.argmin(options)
            dp[e] = options[j] + penalty
            prev[e] = valid[j]
        edges = [n]
        while edges[-1]:
            edges.append(prev[edges[-1]])
    return edges[::-1]


@method(
    "change_points",
    "Find changes in level or slope",
    SIGNAL,
    "xy",
    "Increasing X and one signal. Fit separate levels or independent lines. Set a change count or a cost per extra segment.",
    ["changeModel", "changeLength", "changeCriterion", "changeK", "changePenalty"],
    2,
    2,
)
def changes(a):
    x, y = a.complete(minimum=8)
    require(
        a.n == len(x) and a.n <= 5000 and np.all(np.diff(x) > 0),
        "Use up to 5,000 complete rows with increasing X.",
    )
    length = a.int("changeLength", 6, 2, 2000)
    line = a.opt("changeModel", "mean") == "line"
    require(
        length >= 2 + int(line) and length <= a.n,
        "Each segment needs two measurements for a mean or three for a line.",
    )
    number = a.int("changeK", 2, 0, 24) if a.opt("changeCriterion", "penalty") == "fixed" else None
    if number is not None:
        require(
            (number + 1) * length <= len(x) and (number + 1) * len(x) ** 2 <= 40000000,
            "Use enough rows for the chosen segment lengths and reduce fixed changes or row count for larger series.",
        )
    penalty = a.number("changePenalty", 0)
    if not penalty and number is None:
        noise = stats.median_abs_deviation(np.diff(y), scale="normal") / np.sqrt(2)
        if noise == 0:
            noise = np.std(np.diff(y)) / np.sqrt(2)
        penalty = max(noise**2, np.var(y) * 1.0e-12) * np.log(len(x)) * (2 + int(line))
        a.note(
            "Automatic penalty uses a robust noise estimate from first differences with an SD fallback, multiplied on the variance scale by log(N) and 2 for levels or 3 for lines. This is a heuristic. Assess sensitivity to penalty and minimum length."
        )
    edges = partition(x, y, length, line, number, penalty)
    summary = []
    lines = [series("Observed", "points", x, y, paint=1, pointRadius=2.2)]
    fitted = np.empty(len(y))
    groups = np.empty(len(y), int)
    for k, (i, j) in enumerate(zip(edges, edges[1:])):
        segment = x[i:j]
        yy = y[i:j]
        slope = stats.linregress(segment, yy).slope if line else 0
        val = yy.mean() + slope * (segment - segment.mean())
        summary.append(
            [
                k + 1,
                i + 1,
                j,
                x[i],
                x[j - 1],
                len(val),
                yy.mean(),
                slope,
                np.sum((yy - val) ** 2),
                val[0] - fitted[i - 1] if i > 0 else None,
            ]
        )
        fitted[i:j] = val
        groups[i:j] = k + 1
        lines.append(series("Fit", "line", segment[[0, -1]], val[[0, -1]], paint=0))
    a.highlight(
        ("Changes", len(edges) - 2),
        ("Segments", len(edges) - 1),
        ("RSS", np.sum((y - fitted) ** 2)),
        ("Penalty", penalty if number is None else None),
    )
    a.table(
        "Segments",
        ["Segment", "First row", "Last row", "From", "To", "N", "Mean", "Slope", "RSS", "Boundary step"],
        summary,
    )
    a.table(
        "Segment fit",
        [a.names[0], "Measured", "Segment", "Fit", "Residual"],
        np.column_stack([x, y, groups, fitted, y - fitted]),
    )
    if len(lines) > 116:
        lines = [lines[0], series("Fit", "line", x, fitted, paint=0)]
        a.note("The drawing connects neighboring segment endpoints to fit a large number of changes.")
    a.plot("Changes in trend" if line else "Changes in level", *a.names, lines)
    a.note(
        "Dynamic programming minimizes total residual squares for the selected number of changes or with a penalty for each added change. Neighboring lines are not constrained to meet. Estimated locations are descriptive, without significance tests."
    )


@method(
    "sen_trend",
    "Theil–Sen slope and trend",
    SIGNAL,
    "xy",
    "Increasing X and one signal. Estimate the median pairwise slope and test for monotone association.",
    ["confidence", "trendDirection"],
    2,
    2,
)
def trend(a):
    x, y = a.complete(minimum=4)
    require(
        len(x) <= 3500 and np.all(np.diff(x) > 0) and np.ptp(y) > 0,
        "Use up to 3,500 observations with increasing X and varying values.",
    )
    slope, offset, low, high = stats.theilslopes(y, x, alpha=a.level, method="joint")
    tau, p = stats.kendalltau(x, y, alternative=a.opt("trendDirection", "two-sided"), method="auto")
    a.highlight(("Slope", slope), ("Kendall τ", tau), ("p", p))
    a.table(
        "Trend",
        ["Slope", *ci_header(a.level), "Intercept", "Kendall τ-b", "p", "N"],
        [[slope, low, high, offset, tau, p, len(x)]],
    )
    edge = x[[0, -1]]
    a.plot(
        "Theil–Sen line",
        *a.names,
        [
            series("Data", "points", x, y, paint=1, pointRadius=2.9),
            series("Median slope", "line", edge, offset + slope * edge, paint=0),
        ],
    )
    a.note(
        "The joint intercept is the median of Y − slope × X. The two-sided slope interval and Kendall test assume independent observations. Serial dependence can invalidate the uncertainty estimates."
    )
