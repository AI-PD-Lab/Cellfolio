"""Diagnostics shared by simple, multiple, weighted and joint curve fits."""

import numpy as np
from scipy import stats, special
from core import series, require


def register(c, aliases, select, number, check, vector):
    c.update(
        fitChecks=select(
            "Fit diagnostics",
            "basic=Basic|patterns=Residual patterns|influence=Influence and PRESS|all=All diagnostics",
        ),
        linearErrors=select(
            "Standard errors",
            "standard=Classical|HC3=Robust HC3|HC2=Robust HC2|HC1=Robust HC1|HC0=Robust HC0|HAC=Newey–West",
        ),
        linearLags=number("Max autocorrelation lag", 1, 0, 500, 1),
        predictionWeight=number("Relative weight of new reading", 1, 1e-10, 1e10),
        calibrationMode=select(
            "Interpolate",
            "single=Individual readings|rows=Replicates across each row|columns=Replicates down each column|by_name=Group readings by sample ID",
        ),
        inverseBand=select(
            "Inverse limits",
            "mean=Mean curve confidence band|prediction=Independent unknown readings|off=Point estimates only",
        ),
        unknownScale=number("Scale estimated X by", 1, 1e-12, 1e12),
    )
    for k in (
        "linear",
        "weighted",
        "multiple",
        "polynomial",
        "constrained",
        "formula_fit",
        "global_fit",
        "fit_groups",
        "formula_groups",
        "fit_standard",
    ):
        aliases[k] = (
            aliases.get(k, "")
            + " leverage studentized residual diagnostics influence Cook PRESS runs normality pure error replicates lack of fit"
        )
    aliases["fit_standard"] += (
        " calibration replicate unknowns concentrations dilution uncertainty inverse limits"
    )
    for k in ("linear", "multiple", "weighted", "polynomial"):
        aliases[k] += " robust standard errors HC3 Newey West HAC"


def covariance(a, r):
    kind = a.opt("linearErrors", "standard")
    if kind == "standard":
        return r
    opts = {}
    if kind == "HAC":
        lag = a.int("linearLags", 1, 0, 500)
        require(lag < r.nobs, "Use an autocorrelation lag shorter than the number of observations.")
        opts = dict(maxlags=lag, use_correction=True)
        a.note(
            f"Newey–West covariance, Bartlett weights through lag {lag}, with a finite-sample correction. Input rows must follow a regular time order."
        )
    else:
        a.note(
            f"{kind} heteroscedasticity-consistent covariance. Coefficients and residuals still use the chosen least-squares fit."
        )
    require(
        a.opt("band", "confidence") != "prediction",
        "For robust errors choose confidence bands or no band. The variance for a new observation is unspecified.",
    )
    robust = r.get_robustcov_results(cov_type=kind, use_t=True, **opts)
    require(
        np.isfinite(robust.bse).all(),
        "Cannot estimate robust uncertainty. Check leverage or use classical errors.",
    )
    a.note(
        "Coefficient tests and pointwise intervals use the residual degrees of freedom. The F statistic uses the robust Wald test."
    )
    return robust


def runs(residual):
    """Conditional lower tail of the number of sign runs, computed in log space."""
    signs = np.sign(residual[residual != 0])
    u = int(np.sum(signs > 0))
    v = len(signs) - u
    count = int(np.sum(signs[1:] != signs[:-1])) + int(len(signs) > 0)
    if min(u, v) == 0:
        return count, u, v, None

    def choose(n, r):
        return special.gammaln(n + 1) - special.gammaln(r + 1) - special.gammaln(n - r + 1)

    events = np.arange(2, count + 1)
    up = (events + 1) // 2
    down = events // 2
    logcounts = np.logaddexp(
        choose(u - 1, up - 1) + choose(v - 1, down - 1), choose(u - 1, down - 1) + choose(v - 1, up - 1)
    )
    value = np.exp(special.logsumexp(logcounts) - choose(u + v, u))
    return count, u, v, min(1, value)


def lack_of_fit(a, groups, p, rss, known=False):
    """Weighted residual decomposition over distinct predictor and curve cells."""
    n = 0
    cells = 0
    pure = 0
    runstats = []
    for name, predictors, y, fitted, scale in groups:
        keys, index = np.unique(predictors, axis=0, return_inverse=True)
        index = index.ravel()
        w = 1 / scale**2
        total = np.bincount(index, weights=w)
        means = np.bincount(index, weights=w * y) / total
        pure += np.sum(w * (y - means[index]) ** 2)
        n += len(y)
        cells += len(keys)
        if predictors.ndim == 1:
            errors = np.bincount(index, weights=w * (y - fitted)) / total
            runstats.append([name, len(keys), *runs(errors)])
    if runstats:
        a.table(
            "Runs by increasing X", ["Curve", "Distinct X", "Runs", "Above", "Below", "p (few runs)"], runstats
        )
        a.note(
            "Runs use the sign of the weighted mean residual at each distinct X, omitting exact zeros. The lower tail is exact under exchangeable signs conditional on their counts. Fitting the curve affects this reference distribution."
        )
    pure_df = n - cells
    test_df = cells - p
    if not (pure_df > 0 and test_df > 0):
        return
    gap = max(0, rss - pure)
    if known:
        a.table(
            "Lack of fit",
            ["Source", "Scaled SS", "df", "p (χ²)"],
            [
                ["Lack of fit", gap, test_df, stats.chi2.sf(gap, test_df)],
                ["Pure error", pure, pure_df, stats.chi2.sf(pure, pure_df)],
            ],
        )
        a.note("With supplied absolute deviations, lack of fit is compared to the known error scale.")
    else:
        f = gap / test_df / (pure / pure_df) if pure > 0 else None
        a.table(
            "Lack of fit",
            ["Source", "Weighted SS", "df", "MS", "F", "p"],
            [
                [
                    "Lack of fit",
                    gap,
                    test_df,
                    gap / test_df,
                    f,
                    stats.f.sf(f, test_df, pure_df) if f is not None else None,
                ],
                ["Pure error", pure, pure_df, pure / pure_df, None, None],
                ["Residual", rss, n - p, rss / (n - p), None, None],
            ],
        )
        a.note(
            "The lack-of-fit test compares the model with separate weighted means at every distinct predictor setting within each curve. It assumes independent replicates on a common error scale after weighting."
        )


def residual_shapes(a, pred, err, observations):
    if len(err) < 3 or not np.ptp(err) > 0:
        return
    tests = []
    if len(err) <= 5000:
        sw = stats.shapiro(err)
        tests.append(["Shapiro–Wilk", sw.statistic, sw.pvalue])
    if len(err) >= 8:
        j = stats.jarque_bera(err)
        tests.append(["Jarque–Bera", j.statistic, j.pvalue])
    if len(err) >= 20:
        omnibus = stats.normaltest(err)
        tests.append(["D’Agostino–Pearson", omnibus.statistic, omnibus.pvalue])
    if len(err) >= 5:
        from statsmodels.stats.diagnostic import normal_ad, lilliefors

        with np.errstate(divide="ignore", invalid="ignore"):
            ad, p = normal_ad(err)
            if np.isfinite(ad) and np.isfinite(p):
                tests.append(["Anderson–Darling", ad, p])
            d, p = lilliefors(err, dist="norm", pvalmethod="table")
            tests.append(["Lilliefors", d, p])
        a.note(
            "The Lilliefors test estimates both normal parameters. Its tabulated p values stop at 0.001 and 0.99. The omnibus skewness and kurtosis check is shown for 20 or more residuals."
        )
    if np.ptp(pred) > 0 and np.ptp(err**2) > 0:
        # Studentized Breusch–Pagan with a prespecified single variance regressor.
        stat = len(err) * np.corrcoef(err**2, pred)[0, 1] ** 2
        tests.append(["Koenker · fitted values", stat, stats.chi2.sf(stat, 1)])
    a.table("Residual checks", ["Test", "Statistic", "p"], tests)
    a.note(
        "Residual checks use errors divided by the specified relative SD. Normality tests are descriptive because fitting induces dependence. The Koenker test screens for a change in variance with the fitted value."
    )
    (q, s), (b, m, r) = stats.probplot(err)
    line = np.array([q[0], q[-1]])
    a.plot(
        "Normal Q–Q",
        "Expected normal quantile",
        "Ordered residual",
        [series("Residuals", "points", q, s), series("Reference", "dash", line, b * line + m)],
        legend=False,
    )
    if observations <= 50000:
        a.plot(
            "Residual sequence",
            "Fit order",
            "Scaled residual",
            [
                series(
                    "Residuals",
                    "linepoints" if observations < 1000 else "line",
                    np.arange(1, observations + 1),
                    err,
                ),
                series("Zero", "dash", [1, observations], [0, 0]),
            ],
            legend=False,
        )


def influence(a, labels, ordinals, scaled, h, df, p, known=False):
    rss = scaled @ scaled
    variance = 1 if known else rss / df
    if not np.isfinite(variance) or variance <= 0:
        a.note("Standardized influence is unavailable for zero residual variance.")
        return
    h = np.clip(h, 0, 1)
    scale = np.where(1 - h > 1e-12, 1 - h, np.nan)
    press = scaled / scale
    student = scaled / np.sqrt(variance * scale)
    cooks = student**2 / p * h / scale
    deleted = np.full_like(h, np.nan)
    if known:
        deleted = student
    elif df > 1:
        sse = rss - scaled * press
        ok = sse > rss * 1e-13
        deleted[ok] = scaled[ok] / np.sqrt(scale[ok] * sse[ok] / (df - 1))
    dffits = deleted * np.sqrt(h / scale)
    valid = np.isfinite(student)
    a.table(
        "Observation influence",
        [
            "Response",
            "Row",
            "Leverage",
            "Internal residual",
            "Deleted residual",
            "Cook’s D",
            "DFFITS",
            "PRESS residual",
        ],
        [
            [lab, i, u, v, w, c, d, t]
            for lab, i, u, v, w, c, d, t in zip(labels, ordinals, h, student, deleted, cooks, dffits, press)
        ],
    )
    n = len(h)
    a.table(
        "Deletion summary",
        ["N", "Coefficients", "Max leverage", "PRESS", "Leave-one-out RMSE"],
        [[n, p, h.max(), press @ press, np.sqrt(np.mean(press**2))]],
    )
    a.note(
        "Influence uses the least-squares geometry. Internal residuals use the fit scale. Deleted residuals use the scale excluding that observation unless the error SD is known. PRESS and leave-one-out error use scaled residuals. Leverage one prevents deletion."
    )
    if np.any(valid):
        a.plot(
            "Leverage and residuals",
            "Leverage",
            "Standardized residual",
            [
                series("Observations", "points", h[valid], student[valid]),
                series("Zero", "dash", [0, h[valid].max()], [0, 0]),
            ],
            legend=False,
        )
        idx = np.arange(1, n + 1)
        a.plot(
            "Cook’s distance",
            "Fit order",
            "Cook’s D",
            [series("Influence", "stem", idx[valid], cooks[valid])],
            legend=False,
        )


def residual_views(a, groups, pred, scaled, h, ordinals, df, known):
    """Linked diagnostic views with one row identifier per fitted observation."""
    obs = np.concatenate([g[2] for g in groups])
    labs = [name for name, x, *_ in groups for _ in x]
    raw = obs - pred
    gap = np.maximum(0, 1 - np.clip(h, 0, 1))
    variance = 1.0 if known else scaled @ scaled / df
    student = np.full(len(h), np.nan)
    valid = (gap > 1e-12) & (variance > 0)
    if np.isfinite(variance):
        student[valid] = scaled[valid] / np.sqrt(variance * gap[valid])
    size = np.sqrt(np.abs(student))
    a.table(
        "Residual coordinates",
        [
            "Response",
            "Row",
            "Observed",
            "Fitted",
            "Residual",
            "Scaled residual",
            "Internal residual",
            "√|Internal residual|",
        ],
        zip(labs, ordinals, obs, pred, raw, scaled, student, size),
    )
    if len(pred) > 49998:
        a.note("Use fewer observations to display all residual graphs.")
        return

    def points(x, y, mask=None):
        items = []
        start = 0
        for label, xx, *_ in groups:
            loc = slice(start, start + len(xx))
            start += len(xx)
            subset = slice(None) if mask is None else mask[loc]
            if len(x[loc][subset]):
                items.append(series(label, "points", x[loc][subset], y[loc][subset], paint=len(items)))
        return items

    extent = [min(obs.min(), pred.min()), max(obs.max(), pred.max())]
    a.plot(
        "Observed and fitted",
        "Fitted",
        "Observed",
        points(pred, obs) + [series("Equality", "dash", extent, extent)],
        legend=len(groups) > 1,
    )
    span = [pred.min(), pred.max()]
    a.plot(
        "Residuals by fit",
        "Fitted",
        "Scaled residual",
        points(pred, scaled) + ([series("Zero", "dash", span, [0, 0])] if span[0] < span[1] else []),
        legend=len(groups) > 1,
    )
    valid = np.isfinite(size)
    if np.any(valid):
        a.plot(
            "Scale–location",
            "Fitted",
            "√|Internal residual|",
            points(pred, size, valid),
            legend=len(groups) > 1,
        )
        a.note(
            "The scale–location plot shows the square root of the absolute internally studentized residual. Look for changes in spread as fitted values increase. Cases with leverage one have no standardized residual."
        )


def checks(a, groups, p, known, hat, ordinals):
    mode = a.opt("fitChecks", "basic")
    if mode == "basic":
        return
    scaled = np.concatenate([(y - pred) / scale for _, _, y, pred, scale in groups])
    n = len(scaled)
    leverage = hat()
    if mode in ("patterns", "all"):
        pred = np.concatenate([g[3] for g in groups])
        lack_of_fit(a, groups, p, scaled @ scaled, known)
        residual_shapes(a, pred, scaled, n)
    if mode in ("influence", "all"):
        labels = [name for name, x, *_ in groups for _ in x]
        influence(a, labels, ordinals, scaled, leverage, n - p, p, known)
    if mode in ("patterns", "all"):
        residual_views(a, groups, pred, scaled, leverage, ordinals, n - p, known)


def linear_checks(a, features, X, y, pred, w, name):
    if a.opt("fitChecks", "basic") == "basic":
        return
    x = features[0] if len(features) == 1 else np.column_stack(features)
    scale = 1 / np.sqrt(w) if w is not None else np.ones(len(y))

    def hat():
        basis = np.linalg.qr(X / scale[:, None], mode="reduced")[0]
        return np.sum(basis**2, axis=1)

    rows = [i + 1 for i in range(a.n) if (i, None) not in a._dropped]
    checks(a, [(name, x, y, pred, scale)], X.shape[1], False, hat, rows)


def curve_checks(a, p):
    if a.opt("curveOmit", "none") != "none":
        from curve_omission import omitted

        omitted(a, p)
    if a.opt("fitChecks", "basic") == "basic":
        return
    if not p.regular:
        a.note(
            "Classical residual and influence diagnostics require a full-rank least-squares fit away from parameter limits."
        )
        return
    groups = [(t.name, t.x, t.y, p.fn(t.x, *beta), t.scale) for t, beta in zip(p.data, p.params)]

    def hat():
        jac = np.vstack([p.gradient(i, t.x) / t.scale[:, None] for i, t in enumerate(p.data)])
        return np.sum(np.linalg.qr(jac, mode="reduced")[0] ** 2, axis=1)

    ordinals = [int(t.rows[j]) if t.rows is not None else j + 1 for t in p.data for j in range(len(t.x))]
    checks(a, groups, p.p, p.known, hat, ordinals)
    a.note(
        "For nonlinear models, Lack of fit, Observation influence and Deletion summary use a local linear approximation. The optional omission tables use separate refits. Row numbers refer to input rows in curve order."
    )
