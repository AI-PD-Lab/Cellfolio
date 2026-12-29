"""Independent-study meta-analysis on explicit analysis and reporting scales."""

import numpy as np
from scipy import stats, optimize, special
from core import method, require, series, ci_header, missing
from plots import PLOTS

META = "Combine studies"
SETTINGS = ["poolKind", "poolTest", "confidence", "poolPrediction", "poolOmit", "poolAsymmetry", "studyOrder"]
INPUT = "Use independent studies, one estimate per row. "
EFFECT = "Study, estimate and SE. For a ratio, provide the SE of its natural logarithm. "
KEYWORDS = {
    "forest": "forest caterpillar confidence intervals horizontal study weights estimate lower upper summary ratio",
    "meta": "meta-analysis inverse variance REML Paule Mandel DerSimonian Laird HKSJ leave-one-out weights forest funnel Egger log ratios",
    "meta_means": "meta-analysis independent mean difference continuous outcomes Hedges g standardized means",
    "meta_binary": "meta-analysis binary events odds ratio relative risk risk ratio risk difference continuity correction",
    "meta_correlation": "meta-analysis Pearson correlation Fisher Z study summary",
    "meta_moderators": "meta-analysis regression moderator test subgroup comparison categorical continuous meta regression",
}


def register(c, a, select, number, check, vector):
    c.update(
        forestScale=select("Effect scale", "identity=Linear|log=Ratio · log axis"),
        forestSummary=check("Last row is the summary"),
        studyOrder=select("Order studies", "input=Worksheet order|weight=Largest weight first|value=By effect"),
        poolKind=select(
            "Model",
            "reml=Random · REML|pm=Random · Paule–Mandel|dl=Random · DerSimonian–Laird|common=Common effect",
        ),
        poolTest=select("Pooled interval", "modified=Modified Hartung–Knapp|hk=Hartung–Knapp|normal=Normal"),
        poolScale=select("Estimate column", "identity=Effect|ratio=Ratio|log=Log ratio"),
        poolMeans=select("Effect", "raw=Mean difference|smd=Hedges g"),
        poolBinary=select("Effect", "rr=Risk ratio|or=Odds ratio|rd=Risk difference"),
        poolZero=select("A cell is zero", "add=Add 0.5 to all cells of that study|omit=Omit that study"),
        poolPredictor=select("Moderator", "number=Numeric|group=Subgroup"),
        poolPrediction=check("Show a prediction interval", True),
        poolOmit=check("Repeat leaving each study out", True),
        poolAsymmetry=check("Egger regression for asymmetry", False),
    )
    a.update(KEYWORDS)


def sample(name, rng):
    if name not in KEYWORDS:
        return None
    ids = ["Study " + chr(65 + i) for i in range(12)]
    size = np.array([45, 90, 82, 57, 38, 120, 40, 67, 86, 142, 71, 97])
    se = np.array([0.21, 0.17, 0.19, 0.24, 0.31, 0.11, 0.34, 0.23, 0.19, 0.09, 0.19, 0.16])
    theta = np.array([0.41, 0.2, -0.18, 0.06, 0.94, 0.11, 0.58, 0.35, 0.42, 0.49, 0.76, 0.62])
    if name == "forest":
        return ["Study", "Effect", "Lower limit", "Upper limit", "Weight"], [
            [n, d, d - 1.96 * s, d + 1.96 * s, round(1 / s**2, 4)] for n, d, s in zip(ids, theta, se)
        ]
    if name == "meta_binary":
        return ["Study", "Events A", "N A", "Events B", "N B"], [
            [k, int(rng.binomial(n, 0.22)), int(n), int(rng.binomial(n + 2, 0.36)), int(n + 2)]
            for k, n in zip(ids, size)
        ]
    if name == "meta_means":
        return ["Study", "Mean A", "SD A", "N A", "Mean B", "SD B", "N B"], [
            [k, v + 3, 1.1, int(n), 3.0, 1.02, int(n + 4)] for k, n, v in zip(ids, size, theta)
        ]
    if name == "meta_correlation":
        return ["Study", "Correlation", "N"], [[k, np.tanh(d), int(n)] for k, d, n in zip(ids, theta, size)]
    moderator = name == "meta_moderators"
    return ["Study", "Estimate", "SE"] + (["Duration"] if moderator else []), [
        [k, d, s] + ([i + 1] if moderator else []) for i, (k, d, s) in enumerate(zip(ids, theta, se))
    ]


def inverse(scale, x):
    if scale == "identity":
        return np.asarray(x)
    if scale == "fisher":
        return np.tanh(x)
    require(np.max(np.abs(x)) < 220, "The interval exceeds the supported ratio range. Check the effect scale.")
    return np.exp(x)


def forest_graph(
    a, title, heading, names, y, low, high, weights, scale, *, summary=None, interval=None, groups=None
):
    """Rows hold the estimate, two limits, relative weight, row type and ratio flag."""
    log = int(scale == "log")
    order = np.arange(len(y))
    if a.opt("studyOrder", "input") == "weight":
        order = np.argsort(-weights, kind="stable")
    if a.opt("studyOrder", "input") == "value":
        order = np.argsort(y, kind="stable")
    blocks = []
    if groups is not None:
        for name, ids, avg in groups:
            selection = set(ids)
            blocks.extend(
                (names[i], [y[i], low[i], high[i], weights[i], 0, log]) for i in order if i in selection
            )
            blocks.append((name, [*avg, weights[ids].sum(), 1, log]))
    else:
        blocks = [(names[i], [y[i], low[i], high[i], weights[i], 0, log]) for i in order]
    pages = max(1, (len(blocks) + 39) // 40)
    for page in range(pages):
        chunk = blocks[page * 40 : (page + 1) * 40]
        if summary is not None:
            chunk.append((summary[0], [*summary[1:], 0.0, 1, log]))
        if interval is not None:
            chunk.append(("Prediction interval", [*interval, 0.0, 2, log]))
        labels, values = zip(*chunk)
        a.plot(
            title + (f" · {page + 1}/{pages}" if pages > 1 else ""),
            heading,
            "Study",
            [series(heading, "forestRows", *np.asarray(values).T, labels=list(labels))],
            legend=False,
            rowLabels=[
                "Estimate [interval]"
                if a.key == "forest"
                else f"Estimate [{a.level:.3%} CI]".replace(".000%", "%")
            ],
        )
    if pages > 1:
        a.note(
            "The forest plot is split into pages of 40 rows. Overall estimates and weights use the full set of studies."
        )


@method(
    "forest",
    "Weighted forest plot",
    PLOTS,
    "forest",
    "Label, estimate, lower and upper confidence limits, then optional nonnegative weight. Enter absolute limits. Mark the final row as a supplied summary if needed.",
    ["forestScale", "forestSummary", "studyOrder"],
    4,
    5,
)
def forest(a):
    if a.opt("forestSummary", False):
        require(
            not any(missing(v) for v in a.rows[-1][:4]),
            "Enter a label, estimate and both limits for the final summary row.",
        )
        if a.k == 5:
            a.rows[-1][4] = 0.0
    name, y, low, high, *other = a.complete(text=[0])
    require(len(y) <= 400, "Use up to 400 rows.")
    require(np.all((low <= y) & (y <= high)), "Each estimate must lie between its limits.")
    scale = a.opt("forestScale", "identity")
    if scale == "log":
        require(np.min(low) > 0, "Use only positive limits on a logarithmic ratio scale.")
    n = len(y) - int(a.opt("forestSummary", False))
    require(n > 0, "Provide at least one row before the summary.")
    weights = other[0][:n] if other else np.ones(n)
    require(np.min(weights) >= 0 and np.max(weights) > 0, "Use nonnegative weights with a positive sum.")
    weights = weights / weights.sum() * 100
    summary = [name[-1], y[-1], low[-1], high[-1]] if n < len(y) else None
    forest_graph(
        a, "Forest plot", a.names[1], name[:n], y[:n], low[:n], high[:n], weights, scale, summary=summary
    )
    a.table(
        "Forest rows",
        [*a.names[:4], "Weight (%)"],
        [[name[i], y[i], low[i], high[i], weights[i] if i < n else None] for i in range(len(y))],
    )
    a.note(
        "Markers show the supplied values. Weights are scaled to 100% over individual rows. No pooling is performed."
    )


def transform(a):
    """Return labels, values, variances, reporting transform, axis and moderator."""
    extra = None
    require(a.n <= 400, "Use up to 400 studies for evidence synthesis.")
    if a.key in ("meta", "meta_moderators"):
        cat = a.opt("poolPredictor", "number") == "group"
        names, y, se, *rest = a.complete(text=[0, 3] if cat else [0], minimum=2)
        require(se.min() > 0, "All standard errors must be positive.")
        if rest:
            extra = rest[0]
        kind = a.opt("poolScale", "identity")
        if kind == "ratio":
            require(y.min() > 0, "Enter positive ratios and standard errors on the log scale.")
            y = np.log(y)
        scale = "identity" if kind == "identity" else "log"
        a.note(
            "Inverse-variance analysis uses reported estimates and standard errors"
            + (" on the natural log scale. Ratios are exponentiated for display." if scale == "log" else ".")
        )
        return names, y, se**2, scale, "Ratio" if scale == "log" else a.names[1], extra
    if a.key == "meta_correlation":
        names, r, n = a.complete(text=[0], minimum=2)
        require(
            n.min() >= 4 and np.all(n == np.floor(n)) and np.max(np.abs(r)) < 1,
            "Use integer N ≥ 4 and Pearson correlations strictly between −1 and 1.",
        )
        a.note(
            "Pearson correlations are pooled on the Fisher z scale with variance 1/(N − 3). The summary and forest are back-transformed."
        )
        return names, np.arctanh(r), 1 / (n - 3), "fisher", "Correlation", extra
    if a.key == "meta_means":
        names, a1, s1, n1, a0, s0, n0 = a.complete(text=[0], minimum=2)
        require(
            np.all((n1 >= 2) & (n0 >= 2) & (n1 == np.floor(n1)) & (n0 == np.floor(n0)))
            and min(s0.min(), s1.min()) >= 0,
            "Use nonnegative SDs and integer sample sizes of at least two per group.",
        )
        if a.opt("poolMeans", "raw") == "smd":
            df = n1 + n0 - 2
            pooled = np.sqrt(((n1 - 1) * s1**2 + (n0 - 1) * s0**2) / df)
            require(pooled.min() > 0, "Standardized effects need nonzero pooled SD.")
            correction = np.exp(special.gammaln(df / 2) - 0.5 * np.log(df / 2) - special.gammaln((df - 1) / 2))
            y = (a1 - a0) * correction / pooled
            v = 1 / n1 + 1 / n0 + y**2 / (2 * df)
            a.note(
                "Hedges g is mean A minus mean B, divided by pooled SD and corrected using the gamma-function ratio. Approximate variance is 1/N A + 1/N B + g²/(2 df)."
            )
            return names, y, v, "identity", "Hedges g", extra
        a.note("Independent arms. Mean A minus mean B, with sampling variance SD² A / N A + SD² B / N B.")
        return names, a1 - a0, s1**2 / n1 + s0**2 / n0, "identity", "Mean difference", extra
    names, ea, na, eb, nb = a.complete(text=[0], minimum=2)
    cells = np.column_stack([ea, na - ea, eb, nb - eb])
    require(
        np.all(cells >= 0) and np.all(cells == np.floor(cells)) and min(na.min(), nb.min()) >= 1,
        "Use whole-number counts between zero and each group total.",
    )
    measure = a.opt("poolBinary", "rr")
    same = ((ea == 0) & (eb == 0)) | ((ea == na) & (eb == nb))
    zero = (cells == 0).any(axis=1)
    keep = ~zero if a.opt("poolZero", "add") == "omit" else np.ones(len(cells), bool)
    if measure != "rd":
        keep &= ~same
    if not keep.all():
        a.table(
            "Omitted studies",
            ["Study", "Reason"],
            [
                [names[i], "Both arms at same extreme" if same[i] else "Zero cell"]
                for i in np.flatnonzero(~keep)
            ],
        )
        a.note(
            f"{sum(~keep)} study or studies omitted due to zero counts. Check the chosen effect and correction."
        )
    require(sum(keep) >= 2, "Too few studies remain after zero-cell handling.")
    if (keep & zero).any():
        cells[keep & zero] += 0.5
        a.note(
            f"Added 0.5 to all four cells of {sum(keep & zero)} retained study or studies with a zero cell. Sparse outcomes can be sensitive to the correction."
        )
    ea, fa, eb, fb = cells[keep].T
    na = ea + fa
    nb = eb + fb
    if measure == "or":
        y = np.log(ea / fa) - np.log(eb / fb)
        v = 1 / ea + 1 / fa + 1 / eb + 1 / fb
        title = "Odds ratio"
    elif measure == "rr":
        y = np.log(ea / na) - np.log(eb / nb)
        v = 1 / ea - 1 / na + 1 / eb - 1 / nb
        title = "Risk ratio"
    else:
        pa = ea / na
        pb = eb / nb
        y = pa - pb
        v = pa * (1 - pa) / na + pb * (1 - pb) / nb
        title = "Risk difference"
    a.note(
        "The comparison is A versus B. Inverse-variance pooling uses log ratios or raw risk differences. Study intervals are normal approximations."
    )
    return names[keep], y, v, "identity" if measure == "rd" else "log", title, extra


def weighted(y, v, x, tau):
    weights = 1 / (v + tau)
    h = x.T * weights
    info = h @ x
    cov = np.linalg.inv(info)
    beta = cov @ h @ y
    residual = y - x @ beta
    q = weights @ (residual**2)
    return q, beta, cov, weights, info


def estimate_tau(y, v, x, kind):
    df = len(y) - x.shape[1]
    q, b, cov, w, info = weighted(y, v, x, 0.0)
    if kind == "common":
        return 0.0
    if kind == "dl":
        denom = w.sum() - np.trace(cov @ ((x.T * w**2) @ x))
        require(denom > 0, "Heterogeneity cannot be estimated from these designs.")
        return max(0.0, (q - df) / denom)
    scale = max(float(np.var(y)), float(np.median(v)), 1e-30)
    if kind == "pm":
        if q <= df:
            return 0.0
        f = lambda t: weighted(y, v, x, t)[0] - df
        upper = scale
        while f(upper) > 0 and upper < scale * 1e10:
            upper *= 2
        require(f(upper) <= 0, "Paule–Mandel variance failed to converge.")
        return optimize.brentq(f, 0.0, upper, xtol=scale * 1e-13)

    def objective(t):
        val, b, c, w, info = weighted(y, v, x, t * scale)
        sign, det = np.linalg.slogdet(info)
        require(sign > 0, "Check the study design matrix.")
        return np.log(v + t * scale).sum() + det + val

    search = optimize.minimize_scalar(objective, bounds=(0, 1000), method="bounded", options={"xatol": 1e-12})
    require(search.success and search.x < 999.9, "REML variance estimation did not converge.")
    return scale * search.x if search.fun + 1e-12 < objective(0) else 0.0


def pool(y, v, x, kind, test, alpha):
    df = len(y) - x.shape[1]
    require(
        df > 0 and np.linalg.matrix_rank(x) == x.shape[1],
        "The model needs more independent studies than coefficients and varying moderator values.",
    )
    tau = estimate_tau(y, v, x, kind)
    q0 = weighted(y, v, x, 0)[0]
    q, beta, cov, w, info = weighted(y, v, x, tau)
    use_t = test != "normal" and kind != "common"
    factor = (max(1.0, q / df) if test == "modified" else q / df) if use_t else 1.0
    scale = cov * factor
    ref = stats.t(df) if use_t else stats.norm
    critical = ref.isf(alpha / 2)
    error = np.sqrt(np.maximum(0, np.diag(scale)))
    lo = beta - critical * error
    hi = beta + critical * error
    ratio = np.divide(beta, error, out=np.full_like(beta, np.nan), where=error > 0)
    return dict(
        df=df,
        tau=tau,
        q=q,
        q0=q0,
        beta=beta,
        cov=scale,
        w=w,
        error=error,
        lo=lo,
        hi=hi,
        p=2 * ref.sf(np.abs(ratio)),
        critical=critical,
        modified=factor,
        use_t=use_t,
    )


def diagnostics(a, names, y, v, kind, test, scale, model, heading):
    n = len(y)
    x = np.ones((n, 1))
    mean = model["beta"][0]
    axis = {"identity": heading, "log": "Log " + heading.lower(), "fisher": "Fisher z"}[scale]
    se = np.sqrt(v)
    h = max(se) * 1.12
    z = stats.norm.isf(a.alpha / 2)
    a.plot(
        "Funnel plot",
        axis,
        "Standard error",
        [
            series("Studies", "points", y, se),
            series("Pooled estimate", "line", [mean, mean], [0, h], paint=2),
            series("Pseudo limits", "dash", [mean - z * h, mean, mean + z * h], [h, 0, h], paint=1),
        ],
        invertY=True,
        bounds=[None, None, 0, h],
    )
    a.note(
        "The funnel boundaries use the sampling SE around the pooled estimate. Asymmetry may have several causes and is not proof of selective publication."
    )
    if a.opt("poolAsymmetry", False):
        if n < 10 or np.ptp(se) < 1e-14:
            a.note("Egger regression requires at least ten studies and variation in standard errors.")
        else:
            precision = 1 / se
            regression = stats.linregress(precision, y / se)
            inter = regression.intercept
            error = regression.intercept_stderr
            gap = stats.t.isf(a.alpha / 2, n - 2) * error
            p = 2 * stats.t.sf(abs(inter / error), n - 2) if error > 0 else None
            a.table(
                "Egger regression",
                ["Intercept", "SE", *ci_header(a.level), "p"],
                [[inter, error, inter - gap, inter + gap, p]],
            )
            lim = [precision.min(), precision.max()]
            a.plot(
                "Standardized effect against precision",
                "Precision",
                "Effect / SE",
                [
                    series("Studies", "points", precision, y / se),
                    series("Fit", "line", lim, inter + regression.slope * np.asarray(lim)),
                ],
            )
            a.note(
                "Egger regression fits effect / SE to 1 / SE. The intercept test assumes independent normal errors. For odds ratios, standardized mean differences or marked heterogeneity, effect–SE dependence may invalidate it."
            )
    if a.opt("poolOmit", True) and n >= 3:
        if n > 120:
            a.note("Leave-one-out diagnostics are limited to 120 studies.")
            return
        rows = []
        for i in range(n):
            j = np.arange(n) != i
            fit = pool(y[j], v[j], x[j], kind, test, a.alpha)
            values = inverse(scale, [fit[c][0] for c in ["beta", "lo", "hi"]])
            rows.append([names[i], *values, fit["tau"], fit["beta"][0] - mean])
        a.table(
            "Leave one study out",
            ["Omitted study", heading, *ci_header(a.level), "τ²", "Change on analysis scale"],
            rows,
        )
        a.plot(
            "Leave-one-out sensitivity",
            "Omitted study",
            "Change on analysis scale",
            [series("Change", "bar", np.arange(n), [r[-1] for r in rows])],
            categories=names,
            horizontal=True,
            legend=False,
        )


def moderator_test(a, model):
    delta = model["beta"][1:]
    cov = model["cov"][1:, 1:]
    if np.linalg.matrix_rank(cov) != len(delta):
        a.note("The moderator covariance is singular. No omnibus test is reported.")
        return
    statistic = delta @ np.linalg.solve(cov, delta)
    k = len(delta)
    df = model["df"]
    if model["use_t"]:
        a.table(
            "Moderators", ["F", "df 1", "df 2", "p"], [[statistic / k, k, df, stats.f.sf(statistic / k, k, df)]]
        )
    else:
        a.table("Moderators", ["χ²", "df", "p"], [[statistic, k, stats.chi2.sf(statistic, k)]])


@method("meta", "Pool independent estimates", META, "studies", INPUT + EFFECT, ["poolScale", *SETTINGS], 3, 3)
@method(
    "meta_means",
    "Pool mean differences",
    META,
    "studies",
    INPUT + "Study, mean A, SD A, N A, mean B, SD B and N B. Groups are independent.",
    ["poolMeans", *SETTINGS],
    7,
    7,
)
@method(
    "meta_binary",
    "Pool binary outcomes",
    META,
    "studies",
    INPUT + "Study, events A, total A, events B and total B. Groups are independent.",
    ["poolBinary", "poolZero", *SETTINGS],
    5,
    5,
)
@method(
    "meta_correlation",
    "Pool correlations",
    META,
    "studies",
    INPUT + "Study, Pearson correlation and sample size.",
    SETTINGS,
    3,
    3,
)
@method(
    "meta_moderators",
    "Meta-regression and subgroups",
    META,
    "studies",
    INPUT + EFFECT + "Column four is a numeric moderator or a subgroup.",
    ["poolScale", "poolPredictor", "poolKind", "poolTest", "confidence", "studyOrder"],
    4,
    4,
)
def synthesis(a):
    names, y, v, scale, title, mod = transform(a)
    n = len(y)
    require(np.isfinite(v).all() and np.min(v) > 0, "Every study must have positive finite sampling variance.")
    if len(set(names)) < n:
        a.note("Study labels repeat. Verify that all effects are independent before pooling.")
    kind = a.opt("poolKind", "reml")
    test = a.opt("poolTest", "modified")
    z = stats.norm.isf(a.alpha / 2)
    x = np.ones((n, 1))
    terms = ["Intercept"]
    grouped = False
    if mod is not None:
        grouped = a.opt("poolPredictor", "number") == "group"
        if grouped:
            keys = list(dict.fromkeys(mod))
            require(2 <= len(keys) <= 12, "Choose a subgroup column with 2 to 12 levels.")
            x = np.column_stack([x, *[(mod == k).astype(float) for k in keys[1:]]])
            terms = [keys[0] + " (reference)", *[k + " vs " + keys[0] for k in keys[1:]]]
        else:
            x = np.column_stack([x, mod - mod.mean()])
            terms = ["At mean moderator", a.names[3]]
    m = pool(y, v, x, kind, test, a.alpha)
    q = m["q0"]
    df = m["df"]
    i2 = max(0.0, 1 - df / q) if q > 0 else 0
    values = inverse(scale, np.column_stack([y, y - z * np.sqrt(v), y + z * np.sqrt(v)]))
    avg = inverse(scale, np.column_stack([m["beta"], m["lo"], m["hi"]]))
    weights = m["w"] / m["w"].sum() * 100
    a.highlight(
        ("Studies", n),
        ("Pooled" if mod is None else terms[0], avg[0, 0]),
        ("I²", 100 * i2, "%"),
        ("τ²", m["tau"]),
    )
    summary = ["Pooled" if mod is None else "At mean moderator", *avg[0]]
    if mod is None:
        a.table(
            "Pooled effect",
            [title, *ci_header(a.level), "p", "Analysis estimate", "SE on analysis scale"],
            [[*avg[0], m["p"][0], m["beta"][0], m["error"][0]]],
        )
    else:
        a.table(
            "Coefficients",
            ["Term", "Analysis estimate", "SE", *ci_header(a.level), "p"],
            [
                [k, v, s, lo, hi, p]
                for k, v, s, lo, hi, p in zip(terms, m["beta"], m["error"], m["lo"], m["hi"], m["p"])
            ],
        )
        moderator_test(a, m)
        a.note(
            "Moderator coefficients are on the analysis scale. They describe associations across studies. Study-level associations need not apply to individuals."
        )
    a.table(
        "Residual heterogeneity" if mod is not None else "Heterogeneity",
        ["Cochran Q", "df", "p", "I² (%)", "H²", "τ²", "τ"],
        [[q, df, stats.chi2.sf(q, df), 100 * i2, q / df, m["tau"], np.sqrt(m["tau"])]],
    )
    a.table(
        "Study estimates",
        ["Study", title, *ci_header(a.level), "Weight (%)", "Analysis estimate", "SE on analysis scale"],
        [[k, *r, w, d, np.sqrt(var)] for k, r, w, d, var in zip(names, values, weights, y, v)],
    )
    a.table(
        "Model details",
        ["Model", "Pooled interval", "Residual Q at fitted τ²", "Variance multiplier", "Critical value"],
        [[kind, test if kind != "common" else "normal", m["q"], m["modified"], m["critical"]]],
    )
    interval = None
    if mod is None and a.opt("poolPrediction", True) and kind != "common":
        if df > 1:
            half = stats.t.isf(a.alpha / 2, df - 1) * np.sqrt(m["tau"] + m["error"][0] ** 2)
            center = m["beta"][0]
            if scale == "log" and abs(center) + half >= 220:
                a.note(
                    "Prediction limits extend beyond the supported ratio range. The prediction interval is omitted."
                )
            else:
                interval = inverse(scale, [center, center - half, center + half])
                a.table("Prediction interval", ["Lower", "Upper", "df"], [[*interval[1:], df - 1]])
                a.note(
                    "Approximate interval for the true effect in a new comparable study, using t with K − 2 degrees of freedom. Prediction limits may be unreliable with few studies or uncertain heterogeneity."
                )
        else:
            a.note("The prediction interval requires at least three independent studies.")
    subtotals = None
    if grouped:
        summary = None
        subtotals = []
        out = []
        for key in keys:
            ids = np.flatnonzero(mod == key)
            row = x[ids[0]]
            fitted = row @ m["beta"]
            err = np.sqrt(max(0, row @ m["cov"] @ row))
            estimate = inverse(scale, [fitted, fitted - m["critical"] * err, fitted + m["critical"] * err])
            out.append([key, len(ids), *estimate, weights[ids].sum()])
            subtotals.append((key + " · pooled", ids, estimate))
        a.table("Subgroup estimates", ["Subgroup", "Studies", title, *ci_header(a.level), "Weight (%)"], out)
        a.note(
            "Subgroups share one residual heterogeneity variance. Weights are percentages across all studies."
        )
    forest_graph(
        a,
        "Study estimates",
        title,
        names,
        *values.T,
        weights,
        scale,
        summary=summary,
        interval=interval,
        groups=subtotals,
    )
    if mod is not None and not grouped:
        line = np.linspace(mod.min(), mod.max(), 151)
        design = np.column_stack([np.ones(len(line)), line - mod.mean()])
        pred = design @ m["beta"]
        gap = m["critical"] * np.sqrt(np.maximum(0, np.sum((design @ m["cov"]) * design, axis=1)))
        a.plot(
            "Meta-regression",
            a.names[3],
            title,
            [
                series(
                    "Fit",
                    "band",
                    line,
                    inverse(scale, pred),
                    inverse(scale, pred - gap),
                    inverse(scale, pred + gap),
                    paint=0,
                ),
                series("Studies", "bubble", mod, values[:, 0], weights, paint=1),
            ],
            rowLabels=["Weight (%)"],
        )
        a.table(
            "Moderator grid",
            [a.names[3], title, *ci_header(a.level)],
            np.column_stack(
                [line, inverse(scale, pred), inverse(scale, pred - gap), inverse(scale, pred + gap)]
            ),
        )
    if mod is None:
        diagnostics(a, names, y, v, kind, test, scale, m, title)
    labels = {"reml": "REML", "dl": "DerSimonian–Laird", "pm": "Paule–Mandel", "common": "Common effect"}
    a.note(
        labels[kind]
        + ". The inverse-variance model assumes independent studies. Q, H² and I² use common-effect weights. Heterogeneity is expressed on the analysis scale."
    )
    if m["use_t"]:
        a.note(
            (
                "Modified Hartung–Knapp bounds the variance multiplier below by one."
                if test == "modified"
                else "Hartung–Knapp uses the residual weighted mean square, even below one."
            )
            + f" Pooled limits use t with {df} degrees of freedom."
        )
    if n < 5:
        a.note("Very few studies. Between-study variance and uncertainty are imprecisely estimated.")
