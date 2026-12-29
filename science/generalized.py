"""Generalized linear models with explicit responses, offsets and contrasts."""

from collections import Counter
import numpy as np
from scipy import stats
from core import method, require, ci_header, series

REG = "Regression & curves"


def inputs(a, first, last):
    values = a.complete(text=range(last), minimum=6)
    cols = []
    names = []
    numeric = []
    count = len(values[0])
    if a.opt("intercept", True) and a.key != "ordinal":
        cols.append(np.ones(count))
        names.append("Intercept")
    groups = []
    require(first < last, "Choose at least one predictor before the response.")
    for j in range(first, last):
        v = values[j]
        name = a.names[j]
        kind = a.opt("predictors", "auto")
        force = kind == "firstFactor" and j == first
        try:
            x = np.array(v, float)
        except (ValueError, TypeError):
            if kind == "numeric":
                raise ValueError("Check numeric predictor " + name + ".") from None
            force = True
        if not force:
            require(
                np.isfinite(x).all() and np.max(abs(x)) <= 1e100 and np.ptp(x) > 0,
                f"{name} must contain finite values with variation.",
            )
            numeric.append((len(cols), x, name))
            cols.append(x)
            names.append(name)
        else:
            levels = list(dict.fromkeys(v))
            require(2 <= len(levels) <= 24, "Use 2–24 levels for " + name + ".")
            groups.append((name, len(cols), levels))
            include_first = not cols and a.key != "ordinal"
            for k in levels if include_first else levels[1:]:
                cols.append((v == k).astype(float))
                names.append(name + " · " + k)
            if not include_first:
                a.note(name + " is categorical with reference " + levels[0] + ".")
    require(
        len(cols) <= 50 and len(cols) + 1 < count <= 50000 and len(cols) * count <= 700000,
        "Use up to 50 coefficients with enough independent observations.",
    )
    X = np.column_stack(cols)
    require(
        np.linalg.matrix_rank(X) == X.shape[1],
        "The model has dependent predictors. Remove redundant columns or levels.",
    )
    return values, X, names, numeric, groups


def coefficients(a, names, beta, errors, limits, pvalues, ratio=""):
    extra = [ratio, ratio + " low", ratio + " high"] if ratio else []
    rows = []
    for k, b, se, ci, p in zip(names, beta, errors, limits, pvalues):
        rows.append(
            [k, b, se, *ci, b / se if se > 0 else None, p, *([np.exp(b), *np.exp(ci)] if ratio else [])]
        )
    a.table("Model coefficients", ["Term", "Estimate", "SE", *ci_header(a.level), "z", "p", *extra], rows)
    k = 1 if names[0] == "Intercept" and len(names) > 1 else 0
    values = np.asarray([r[7:10] if ratio else r[1:2] + r[3:5] for r in rows[k:]], float)
    if np.isfinite(values).all() and np.max(abs(values)) <= 1e90:
        a.plot(
            "Coefficient intervals",
            "Term",
            ratio or "Estimate",
            [series(ratio or "Estimate", "error", np.arange(len(values)), *values.T)],
            categories=names[k:],
            horizontal=True,
            legend=False,
            rules=[["y", 1 if ratio else 0, ""]],
        )


def mean_prediction(a, fit, X, source, y, exposure=None):
    idx, x, axis = source
    xx = np.linspace(x.min(), x.max(), 144)
    origin = X.mean(0)
    design = np.tile(origin, (len(xx), 1))
    design[:, idx] = xx
    eta = design @ fit.params[: len(origin)]
    cov = fit.cov_params()[: len(origin), : len(origin)]
    se = np.sqrt(np.maximum(0, np.einsum("ij,jk,ik->i", design, cov, design)))
    q = stats.norm.ppf(1 - a.alpha / 2)
    inverse = fit.model.family.link.inverse
    yy = inverse(eta)
    first, second = inverse(eta - q * se), inverse(eta + q * se)
    lo = np.minimum(first, second)
    hi = np.maximum(first, second)
    if not np.isfinite(np.array([lo, hi, yy])).all() or np.max(abs(hi)) > 1e90:
        a.note("Predictions diverged. Check scales and model identifiability.")
        return
    a.table("Predicted means", ["X", "Mean", *ci_header(a.level)], zip(xx, yy, lo, hi))
    plots = [series("Predicted", "band", xx, yy, lo, hi)]
    if a.opt("showData", True):
        plots.append(series("Observed", "points", x, y if exposure is None else y / exposure, paint=1))
    a.plot("Fitted response", axis, "Rate per unit" if exposure is not None else "Mean response", plots)
    if len(a.out["plots"]) > 1 and a.out["plots"][-1]["title"] == "Fitted response":
        a.out["plots"].insert(0, a.out["plots"].pop())
    a.note(
        "The expected response varies over "
        + axis
        + ". Other design columns use their sample means. Intervals are pointwise on the link scale and transformed back."
    )


def choose_family(sm, family, a):
    links = sm.families.links
    if family == "binomial":
        link = {"logit": links.Logit, "probit": links.Probit, "cloglog": links.CLogLog}[
            a.opt("binLink", "logit")
        ]
        return sm.families.Binomial(link=link())
    if family == "poisson":
        return sm.families.Poisson()
    if family == "negative":
        return sm.families.NegativeBinomial(alpha=a.number("dispersion", 1, 1e-8, 1e6))
    if family == "gamma":
        return sm.families.Gamma(link=links.Log())
    return sm.families.Gaussian()


def response(y, family):
    require(np.ptp(y) > 0, "The response must vary.")
    if family in {"negative", "poisson"}:
        require(np.all((y >= 0) & (y == np.floor(y))) and max(y) < 1e10, "Enter nonnegative integer counts.")
    if family == "binomial":
        require(np.isin(y, [0, 1]).all(), "Enter a 0/1 response or use the grouped binomial model.")
    if family == "gamma":
        require(min(y) > 0, "Gamma responses must be positive.")


OPTIONS = ["predictors", "intercept", "uncertainty", "confidence", "showData"]


@method(
    "poisson",
    "Poisson regression",
    REG,
    "poisson",
    "Predictor columns, optional exposure, then integer counts. Each row is an independent observation.",
    ["exposure", *OPTIONS],
    2,
    30,
)
@method(
    "negative_binomial",
    "Negative binomial regression",
    REG,
    "poisson",
    "Predictors, optional exposure, then counts. Variance equals μ + αμ². Choose a fixed dispersion parameter.",
    ["dispersion", "exposure", *OPTIONS],
    2,
    30,
)
@method(
    "grouped_logit",
    "Grouped binomial regression",
    REG,
    "trials",
    "Predictors, successes, total trials. Outcomes are counts, not percentages.",
    ["binLink", *OPTIONS],
    3,
    30,
)
@method(
    "gamma",
    "Gamma regression",
    REG,
    "gamma",
    "Predictors then a positive continuous response. Uses a log link.",
    OPTIONS,
    2,
    30,
)
@method(
    "binary_link",
    "Binary response model",
    REG,
    "logistic",
    "Predictors then a 0/1 response. Choose logit, probit or complementary log–log.",
    ["binLink", *OPTIONS],
    2,
    30,
)
@method(
    "gee",
    "Generalized estimating equations",
    REG,
    "gee",
    "Cluster ID, predictors, response. Each cluster contributes repeated observations. Uses robust sandwich covariance.",
    ["geeFamily", "workingCorrelation", "predictors", "intercept", "confidence", "showData"],
    3,
    30,
)
def fit_glm(a):
    import statsmodels
    import statsmodels.api as sm

    a.out["software"]["statsmodels"] = statsmodels.__version__
    gee = a.key == "gee"
    family = (
        a.opt("geeFamily", "gaussian")
        if gee
        else {
            "poisson": "poisson",
            "negative_binomial": "negative",
            "grouped_logit": "binomial",
            "gamma": "gamma",
            "binary_link": "binomial",
        }[a.key]
    )
    grouped = a.key == "grouped_logit"
    with_exposure = a.opt("exposure", False)
    first = int(gee)
    last = a.k - (2 if grouped or with_exposure else 1)
    values, X, names, numeric, groups = inputs(a, first, last)
    extra = {}
    fam = choose_family(sm, family, a)
    expo = None
    if grouped:
        wins, n = values[-2:]
        require(
            np.all((n > 0) & (n == np.floor(n)) & (wins >= 0) & (wins <= n) & (wins == np.floor(wins)))
            and max(n) < 1e10,
            "Use integer successes between zero and total, and positive total trials.",
        )
        y = wins / n
        require(np.ptp(y) > 0, "The observed fractions must vary.")
        response_data = np.column_stack([wins, n - wins])
    else:
        response_data = y = values[-1]
        response(y, family)
        if with_exposure:
            expo = values[-2]
            require(np.all(expo > 0), "All exposure times or populations must be positive.")
            extra["offset"] = np.log(expo)
            a.note("Log exposure is an offset with coefficient one. Predictions show rates per unit exposure.")
    try:
        if gee:
            ids = values[0]
            cnt = Counter(ids)
            require(
                5 <= len(cnt) < len(y) and max(cnt.values()) <= 350 and len(y) <= 12000,
                "Use at least five clusters, with repeated rows and ≤350 observations per cluster.",
            )
            structure = a.opt("workingCorrelation", "exchangeable")
            work = sm.cov_struct.Exchangeable() if structure == "exchangeable" else sm.cov_struct.Independence()
            r = sm.GEE(y, X, groups=ids, family=fam, cov_struct=work).fit(maxiter=120, cov_type="robust")
            require(len(cnt) > X.shape[1], "Use more independent clusters than coefficients.")
        else:
            se = a.opt("uncertainty", "model")
            extra_fit = {"cov_type": "HC0"} if se == "robust" else {"scale": "X2"} if se == "pearson" else {}
            r = sm.GLM(response_data, X, family=fam, **extra).fit(maxiter=140, **extra_fit)
    except (np.linalg.LinAlgError, ZeroDivisionError, OverflowError):
        raise ValueError("The model is unstable. Check the response and predictors.") from None
    require(
        r.converged and np.isfinite(r.params).all() and np.isfinite(r.bse).all() and np.all(r.bse > 0),
        "No stable fit. Check response, replication and model complexity.",
    )
    if family == "binomial":
        require(
            np.max(abs(X @ r.params)) < 70 and np.max(np.abs(r.fittedvalues - y)) > 1e-8,
            "Complete separation or perfect fit. Examine predictor overlap.",
        )
    ratio = (
        "Odds ratio"
        if family == "binomial" and a.opt("binLink", "logit") == "logit"
        else "Rate ratio"
        if family in ("poisson", "negative")
        else "Mean ratio"
        if family == "gamma"
        else ""
    )
    coefficients(a, names, r.params, r.bse, r.conf_int(alpha=a.alpha), r.pvalues, ratio)
    if gee:
        rho = work.dep_params if structure == "exchangeable" else 0.0
        a.table(
            "Cluster summary",
            ["Clusters", "N", "Working structure", "Correlation", "Scale"],
            [[len(cnt), len(y), structure, rho, r.scale]],
        )
        a.note(
            "Population-averaged coefficients use robust covariance by cluster and asymptotic normal tests. Inference may be unreliable with few clusters."
        )
    else:
        a.table(
            "Generalized linear model",
            [
                "N rows",
                "Residual df",
                "Deviance",
                "Null deviance",
                "Pearson χ²",
                "Pearson χ² / df",
                "Scale",
                "Log likelihood",
                "AIC",
            ],
            [
                [
                    len(y),
                    r.df_resid,
                    r.deviance,
                    r.null_deviance,
                    r.pearson_chi2,
                    r.pearson_chi2 / r.df_resid,
                    r.scale,
                    r.llf if se != "pearson" else None,
                    r.aic if se != "pearson" else None,
                ]
            ],
        )
        a.note(
            {
                "model": "Model-based covariance.",
                "robust": "Huber–White HC0 sandwich covariance.",
                "pearson": "Covariance scaled by the Pearson χ² divided by its residual degrees of freedom. Likelihood measures omitted.",
            }[se]
        )
        if family == "poisson" and r.pearson_chi2 / r.df_resid > 1.5:
            a.note("Pearson χ² / df exceeds 1.5. Inspect overdispersion, exposure and clustering.")
    if family == "negative":
        a.note(
            "NB2 model with fixed α = "
            + str(a.opt("dispersion", 1))
            + ". Intervals condition on this dispersion."
        )
    if numeric:
        mean_prediction(a, r, X, numeric[0], y, expo)
    fit = np.asarray(r.fittedvalues)
    a.table(
        "Observed and fitted",
        ["Observed", "Fitted", "Residual", "Pearson residual"],
        zip(y, fit, y - fit, r.resid_pearson),
    )
    a.plot(
        "Pearson residuals",
        "Fitted",
        "Pearson residual",
        [series("Residual", "points", fit, r.resid_pearson)],
        legend=False,
        rules=[["y", 0, ""]],
    )
    a.note(
        "Family · "
        + family
        + ". Link · "
        + fam.link.__class__.__name__
        + ". Inference uses large-sample normal tests."
    )


@method(
    "ordinal",
    "Ordinal regression",
    REG,
    "ordinal",
    "Predictors then an ordered response coded as ascending integers. The model estimates common slopes and separate thresholds.",
    ["ordinalLink", "predictors", "confidence"],
    2,
    21,
)
def ordinal(a):
    import statsmodels
    from statsmodels.miscmodels.ordinal_model import OrderedModel

    a.out["software"]["statsmodels"] = statsmodels.__version__
    v, X, names, numeric, _ = inputs(a, 0, a.k - 1)
    y = v[-1]
    levels, codes = np.unique(y, return_inverse=True)
    require(
        3 <= len(levels) <= 15
        and np.all(y == np.floor(y))
        and len(y) > len(levels) + len(names) + 1
        and len(y) <= 12000,
        "Use 3–15 ordered integer response levels with adequate replication.",
    )
    require(
        np.linalg.matrix_rank(np.column_stack([np.ones(len(y)), X])) == len(names) + 1,
        "Remove constant or linearly dependent predictors.",
    )
    model = OrderedModel(codes, X, distr=a.opt("ordinalLink", "logit"))
    r = model.fit(method="bfgs", disp=False, maxiter=300)
    k = len(names)
    require(
        r.mle_retvals.get("converged") and np.isfinite(r.params).all() and np.isfinite(r.bse).all(),
        "Unstable fit. Check ordinal categories and predictors.",
    )
    coefficients(
        a,
        names,
        r.params[:k],
        r.bse[:k],
        r.conf_int(alpha=a.alpha)[:k],
        r.pvalues[:k],
        "Odds ratio" if a.opt("ordinalLink", "logit") == "logit" else "",
    )
    limits = model.transform_threshold_params(r.params)[1:-1]
    a.table(
        "Thresholds", ["Lower category", "Upper category", "Threshold"], zip(levels[:-1], levels[1:], limits)
    )
    labels = [str(int(v)) for v in levels]
    probabilities = np.asarray(model.predict(r.params, exog=X))
    a.table(
        "Fitted probabilities",
        ["Observed", "Predicted", *["Pr(" + s + ")" for s in labels]],
        [[v, levels[np.argmax(row)], *row] for v, row in zip(y, probabilities)],
    )
    a.table("Model fit", ["N", "Log likelihood", "AIC", "BIC"], [[len(y), r.llf, r.aic, r.bic]])
    if numeric:
        idx, x, name = numeric[0]
        xx = np.linspace(x.min(), x.max(), 200)
        design = np.tile(X.mean(0), (len(xx), 1))
        design[:, idx] = xx
        probs = np.asarray(model.predict(r.params, exog=design))
        a.plot(
            "Category probabilities",
            name,
            "Probability",
            [series(s, "line", xx, p, paint=i) for i, (p, s) in enumerate(zip(probs.T, labels))],
            bounds=[None, None, 0, 1],
        )
        a.out["plots"].insert(0, a.out["plots"].pop())
    a.note(
        "Positive coefficients shift probability toward higher categories. The ordinal model assumes parallel slopes across category thresholds. Curves hold other design columns at their means."
    )
