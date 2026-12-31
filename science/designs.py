"""Factorial designs, estimated means and planned contrasts for the graph editor."""

from __future__ import annotations
import math
from functools import reduce
from collections import Counter
from itertools import product, combinations
import numpy as np
from scipy import stats, linalg
from core import method, require, series, ci_header
from contrast_plans import read_plan, adjust_families

ANOVA = "Analysis of variance"
FOLLOW = ["contrastFactor", "compareAt", "contrastSet", "family", "adjust", "confidence"]


def levels(a, xs, first=0):
    return [a.levels(j, x) for j, x in enumerate(xs, first)]


def effect_matrix(dims, terms):
    # Orthonormal rows isolate the requested term. The remaining factors are
    # averaged with equal weights, including in an unbalanced factorial.
    return reduce(
        np.kron, [linalg.helmert(k) if i in terms else np.ones((1, k)) / np.sqrt(k) for i, k in enumerate(dims)]
    )


def subsets(n):
    for k in range(1, n + 1):
        yield from combinations(range(n), k)


def label(values):
    return " · ".join(map(str, values))


def sig(a, mean, se, df):
    q = stats.t.ppf(1 - a.alpha / 2, df) if df is not None else stats.norm.ppf(1 - a.alpha / 2)
    return mean - q * se, mean + q * se


def tail(value, df):
    return 2 * (stats.t.sf(abs(value), df) if df is not None else stats.norm.sf(abs(value)))


def contrasts(a, factors, levels, estimates, covariance, df, *, plot=True, independent=False):
    cells = list(product(*levels))
    estimates = np.asarray(estimates)
    cov = np.asarray(covariance)
    require(
        len(estimates) == len(cells) and cov.shape == (len(cells), len(cells)) and np.isfinite(cov).all(),
        "Cannot estimate all cell means and uncertainties.",
    )
    se = np.sqrt(np.maximum(0, np.diag(cov)))
    varying = callable(df)
    interval_df = np.array([df(row) for row in np.eye(len(cells))]) if varying else df
    extra = ["df"] if varying else []
    low, high = sig(a, estimates, se, interval_df)
    a.table(
        "Estimated means",
        [*factors, "Estimate", "SE", *ci_header(a.level), *extra],
        [
            [*g, v, e, l, h, *([interval_df[i]] if varying else [])]
            for i, (g, v, e, l, h) in enumerate(zip(cells, estimates, se, low, high))
        ],
    )
    one_way = bool(a.meta.get("comparisonInput"))
    requested = a.opt(a.meta.get("contrastSelector", "contrastSet"), "all")
    planned = requested == "planned"
    require(planned or a.opt("contrastPlan", {}) == {}, "Choose planned comparisons to use the supplied plan.")
    family = a.opt("family", "study")
    require(
        family == "study" or (family == "named") == planned,
        "Choose across all contrasts or a grouping that matches the selected plan.",
    )
    plan = read_plan(a, factors, cells) if planned else []
    scope = "simple" if planned else a.opt("compareAt", "simple")
    flat = scope == "cells"
    if flat:
        require(len(cells) <= 40, "Use up to 40 cells for all-pairs graphs or choose one comparison factor.")
        names = [label(g) for g in cells]
        require(
            len(set(t[:120] for t in names)) == len(names),
            "Use shorter, distinct level names to identify each cell.",
        )
        levels = [names]
        factors = [" × ".join(factors)]
        cells = list(product(*levels))
    linked = None
    if plot and len(cells) <= 100:
        # Keep the first factor on the X axis and the other factors in the key.
        lines = []
        for j, g in enumerate(product(*levels[1:])):
            idx = [cells.index((x, *g)) for x in levels[0]]
            lines.append(
                series(
                    label(g) if g else "Estimated mean",
                    "lineerror" if g else "error",
                    np.arange(len(idx)),
                    estimates[idx],
                    low[idx],
                    high[idx],
                    paint=j,
                )
            )
        a.plot("Estimated means", factors[0], a.names[-1], lines, categories=levels[0], legend=len(levels) > 1)
        if len(levels) == 1 and len(cells) <= 40:
            linked = a.out["plots"][-1]
    if requested == "none":
        return
    key = "first" if flat or planned else a.opt("contrastFactor", "first")
    target = {
        "first": 0,
        "second": 1,
        "third": 2,
        "fourth": 3,
        "fifth": 4,
        "sixth": 5,
        "seventh": 6,
        "all": -1,
    }[key]
    require(target < len(factors), "Choose a contrast factor included in this design.")
    details, vectors, keys = [], [], []
    margins = []

    def add(info, vec, group):
        mean = vec @ estimates
        variance = vec @ cov @ vec
        require(
            variance > 1e-14 * (vec @ vec) * np.max(np.diag(cov)),
            "A contrast has zero variance. Check the model terms and replication.",
        )
        err = math.sqrt(variance)
        t = mean / err
        dof = df(vec) if varying else df
        p = tail(t, dof)
        details.append([*info, mean, err, *sig(a, mean, err, dof), t, *([dof] if varying else []), p])
        vectors.append(vec)
        keys.append(group)
        require(len(details) <= 3500, "Request fewer contrasts. Choose a control or adjacent comparisons.")

    if planned:
        for name, group, vec in plan:
            parts = [", ".join(label(cells[i]) for i in np.flatnonzero(vec * sign > 0)) for sign in [1, -1]]
            add([name, group, *parts], vec, (group,))
        # The graph uses the cells represented in the plan, in factor order.
        # Do not draw pair brackets for averages or higher-order differences.
        indices = np.flatnonzero(np.any(np.stack(vectors) != 0, axis=0))
        pair_rows = [
            j for j, v in enumerate(vectors) if np.count_nonzero(v) == 2 and max(v) == 1 and min(v) == -1
        ]
        linked = None
        if one_way:
            # Attach to the raw groups or reported summaries. Their categories
            # include groups omitted from the plan.
            indices = np.arange(len(cells))
            linked = a.out["plots"][0] if a.out["plots"] else {}
        elif pair_rows and len(indices) <= 40:
            name = "Compared slopes" if a.key == "longitudinal" else "Compared means"
            ticklabels = [label(cells[i]) for i in indices]
            if len({s[:120] for s in ticklabels}) == len(ticklabels):
                line = series(
                    name, "error", np.arange(len(indices)), estimates[indices], low[indices], high[indices]
                )
                a.plot(
                    name,
                    " × ".join(factors),
                    "Slope" if a.key == "longitudinal" else a.names[-1],
                    [line],
                    categories=ticklabels,
                    legend=False,
                )
                linked = a.out["plots"][-1]
    factors_to_compare = [] if planned else range(len(levels)) if target == -1 else [target]
    for j in factors_to_compare:
        rest = [k for k in range(len(factors)) if k != j]
        contexts = [()] if scope == "marginal" else list(product(*(levels[k] for k in rest)))
        for context in contexts:
            title = (
                label([factors[k] + " = " + v for k, v in zip(rest, context)])
                if context
                else "All cells"
                if flat
                else "Marginal mean"
            )
            weights = []
            for item in levels[j]:
                vec = np.array(
                    [group[j] == item and all(group[k] == v for k, v in zip(rest, context)) for group in cells],
                    float,
                )
                vec /= vec.sum()
                weights.append(vec)
                val = vec @ estimates
                err = np.sqrt(max(0, vec @ cov @ vec))
                if scope == "marginal":
                    dof = df(vec) if varying else df
                    margins.append(
                        [factors[j], title, item, val, err, *sig(a, val, err, dof), *([dof] if varying else [])]
                    )
            for u, v in combinations(range(len(weights)), 2):
                if requested == "control" and u != 0:
                    continue
                if requested == "adjacent" and v != u + 1:
                    continue
                vec = weights[v] - weights[u]
                add([factors[j], title, levels[j][v], levels[j][u]], vec, (j, context))
    if not details:
        return
    if scope == "marginal":
        a.table(
            "Marginal means",
            ["Factor", "Scope", "Level", "Estimate", "SE", *ci_header(a.level), *extra],
            margins,
        )
    correction = adjust_families(a, details, vectors, keys, cov, df, independent=independent, planned=planned)
    title = "Planned contrasts" if planned else "Pairwise contrasts"
    if linked is not None:
        for i, r in enumerate(details):
            if planned:
                if i not in pair_rows:
                    continue
                x1, x2 = [list(indices).index(pos) for pos in (np.argmin(vectors[i]), np.argmax(vectors[i]))]
            else:
                x1, x2 = levels[0].index(r[3]), levels[0].index(r[2])
            a.pair(x1, x2, r[-2], title + " · " + correction, correction != "none")
        linked["tests"] = a.pairs
    headers = (
        ["Comparison", "Family", "Positive terms", "Negative terms", "Estimate"]
        if planned
        else ["Factor", "Within", "Level", "Reference", "Difference"]
    )
    ci = ci_header(a.level)
    if a.opt("contrastInference", "pointwise") != "pointwise":
        ci = [correction + " " + s for s in ci]
    a.table(
        title,
        [*headers, "SE", *ci, "t" if df is not None else "z", *extra, "p", "Adjusted p", "Tests in family"],
        details,
    )
    if len(details) <= 60:
        names = [
            r[0] if planned else (r[1] + " · " if r[1] != "Marginal mean" else "") + r[2] + " − " + r[3]
            for r in details
        ]
        x = np.arange(len(details))
        a.plot(
            "Planned differences" if planned else "Pairwise differences",
            "Contrast",
            "Estimate" if planned else "Mean difference",
            [
                series("Difference", "error", x, *[[r[k] for r in details] for k in (4, 6, 7)]),
                series("No difference", "dash", [-0.5, len(details) - 0.5], [0, 0]),
            ],
            horizontal=True,
            categories=names,
            legend=False,
        )
    a.note(
        "Estimates use the weights in Planned coefficients and the fitted covariance. Only simple pairs are eligible for brackets."
        if planned
        else "Differences are level minus reference in the reported order."
    )
    if scope == "marginal" and len(levels) > 1:
        a.note(
            "Marginal means average the other factor levels equally. Check interactions before summarizing a main effect."
        )


def independent_contrasts(a, xs, grouped, mse, df):
    lev = levels(a, xs)
    groups = list(product(*lev))
    means = [grouped.loc[g, "mean"] for g in groups]
    cov = np.diag([mse / grouped.loc[g, "count"] for g in groups])
    contrasts(a, a.names[:-1], lev, means, cov, df, independent=True)


@method(
    "within",
    "Two- or three-way repeated measures ANOVA",
    ANOVA,
    "within",
    "Subject, two or three within-subject factors, outcome. Supply one value per subject in every condition.",
    FOLLOW,
    4,
    5,
)
@method(
    "split_plot",
    "Mixed-design ANOVA",
    ANOVA,
    "split_plot",
    "Unique subject ID, group, one or two repeated factors, outcome. Every subject needs one value per repeated condition.",
    FOLLOW,
    4,
    5,
)
@method(
    "crossed_split",
    "Three-way ANOVA · one repeated factor",
    ANOVA,
    "crossed_split",
    "Unique subject ID, two between-subject factors, one repeated factor and outcome. Each subject belongs to a single group combination. Use complete measurements.",
    FOLLOW,
    5,
    5,
)
def repeated(a):
    from sphericity import Sphericity

    checks = Sphericity()
    between = {"within": 0, "split_plot": 1, "crossed_split": 2}[a.key]
    start = 1 + between
    ids, *xs, y = a.complete(text=range(a.k - 1), minimum=8)
    subjects = list(dict.fromkeys(ids))
    n = len(subjects)
    sid = {v: i for i, v in enumerate(subjects)}
    group_vars = xs[:between]
    group_lev = levels(a, group_vars, 1)
    lev = levels(a, xs[between:], start)
    group_dims = [len(v) for v in group_lev]
    dims = [len(u) for u in lev]
    d = math.prod(dims)
    g = math.prod(group_dims)
    require(min([*group_dims, *dims]) >= 2, "Use at least two levels per factor.")
    require(d * g <= 120 and n * d <= 300000, "Use up to 120 cells and 300,000 observations.")
    groups = list(product(*group_lev))
    gl = [label(row) if row else "All" for row in groups]
    index = {v: i for i, v in enumerate(groups)}
    per_subject = np.full(n, -1, dtype=int)
    for i, key in enumerate(ids):
        gi = index[tuple(var[i] for var in group_vars)]
        require(
            per_subject[sid[key]] in (-1, gi),
            "Each subject must belong to exactly one group combination. Use unique subject IDs.",
        )
        per_subject[sid[key]] = gi
    sizes = np.bincount(per_subject, minlength=g)
    require(min(sizes) >= 2, "Include at least two subjects for every combination of between-subject factors.")
    require(
        n * d == len(y),
        "One observation per subject and repeated condition is required. Use a mixed-effects model for incomplete records.",
    )
    ci = {v: i for i, v in enumerate(product(*lev))}
    values = np.full((n, d), np.nan)
    for key, k, v in zip(ids, zip(*xs[between:]), y):
        values[sid[key], ci[k]] = v
    require(np.isfinite(values).all(), "Check repeated or missing subject and condition pairs.")
    means = np.array([values[per_subject == i].mean(0) for i in range(g)])
    residual = values - means[per_subject]
    nu = n - g
    pool = residual.T @ residual / nu
    result = []
    adjusted = []

    for terms in ([()] if between else []) + list(subsets(len(lev))):
        c = effect_matrix(dims, terms)
        r = len(c)
        scores = means @ c.T
        v = c @ pool @ c.T
        error = float(np.trace(v)) * nu
        title = " × ".join(a.names[start + i] for i in terms)
        eps, hf, full = checks.contrast_space(title, v, nu) if terms else (1, 1, False)
        # C tests combinations of the cell means. (C diag(1/n_g) Cᵀ)^-1
        # accounts for unequal group sizes. Non-tested factors have equal
        # level weights, equivalent to Type III with sum contrasts.
        for bt in ([()] if terms else []) + list(subsets(between)):
            name = " × ".join([a.names[1 + i] for i in bt] + ([title] if terms else []))
            weights = effect_matrix(group_dims, bt) if between else np.ones((1, 1))
            delta = weights @ scores
            h = delta.T @ np.linalg.solve((weights / sizes) @ weights.T, delta)
            ss = max(0.0, float(np.trace(h)))
            df1, df2 = len(weights) * r, nu * r
            require(error > 1e-25 * max(ss, 1e-30), "No residual variation for " + name + ".")
            f = ss / df1 / (error / df2)
            result.append([name, f, df1, df2, stats.f.sf(f, df1, df2), ss, error, ss / (ss + error)])
            adjusted.append([name, eps, eps * df1, eps * df2, f, stats.f.sf(f, eps * df1, eps * df2)])
            checks.test(name, f, df1, df2, h, v * nu, nu, hf, full)
    a.table(
        "Mixed-design ANOVA" if between else "Within-subject ANOVA",
        ["Term", "F", "df 1", "df 2", "p", "SS", "Error SS", "Partial eta²"],
        result,
    )
    a.table(
        "Greenhouse–Geisser",
        ["Term", "Epsilon", "Adjusted df 1", "Adjusted df 2", "F", "Corrected p"],
        adjusted,
    )
    checks.tables(a)
    a.note(
        "The first table assumes sphericity. The correction uses each effect’s covariance of orthonormal subject contrasts. Pairwise tests use pooled subject covariance with "
        + str(nu)
        + " residual degrees of freedom."
    )
    if between:
        a.table(
            "Subject groups",
            [*a.names[1:start], "N subjects", "Measurements per subject"],
            [[*row, count, d] for row, count in zip(groups, sizes)],
        )
        a.note(
            "Between-subject factors precede the repeated factors. Type III tests average equally over other levels and account for unequal group sizes."
        )
    cov = linalg.block_diag(*[pool / size for size in sizes])
    contrasts(a, a.names[1:-1], group_lev + lev, means.ravel(), cov, nu)
    from effects import within_effects

    within_effects(a, [(r[0], r[5], r[6], r[2], r[3]) for r in result])
    if len(lev) == 1 and n <= 160:
        plots = [
            series(a.names[0] + " " + v, "link", np.arange(d), row, paint=int(key))
            for v, key, row in zip(subjects, per_subject, values)
        ]
        plots.extend(
            series(k, "linepoints", np.arange(d), row, paint=i) for i, (k, row) in enumerate(zip(gl, means))
        )
        a.plot("Individual trajectories", a.names[start], a.names[-1], plots, categories=lev[0], legend=False)
    if len(lev) == 1 and between:
        curves = []
        for i, (name, mu, size) in enumerate(zip(gl, means, sizes)):
            low, high = sig(a, mu, np.sqrt(np.diag(pool) / size), nu)
            curves.append(series(name, "lineerror", np.arange(d), mu, low, high, paint=i))
        count = len(a.out["plots"])
        a.plot("Change by group", a.names[start], a.names[-1], curves, categories=lev[0], legend=True)
        if a.key == "crossed_split" and len(a.out["plots"]) > count:
            a.out["plots"].insert(0, a.out["plots"].pop())


def small_effects(a, ids, y, indicator, lev, factor_names, method, nested=False):
    from small_sample import RandomIntercept

    fit = RandomIntercept(indicator, y, ids, method)
    dims = list(map(len, lev))
    rows = []
    for terms in subsets(len(dims)):
        c = effect_matrix(dims, terms)
        rows.append([" × ".join(factor_names[i] for i in terms), *fit.test(c)])
    a.table("Fixed effects", ["Term", "F", "Numerator df", "Denominator df", "F scale", "p"], rows)
    name = "Unit within group" if nested else "Subject"
    a.table(
        "Variance components",
        [name, "Residual", "Intraclass correlation", "N units" if nested else "N subjects", "N rows"],
        [[fit.unit, fit.residual, fit.unit / (fit.unit + fit.residual), len(set(ids)), len(y)]],
    )
    correction = (
        "Kenward–Roger adjusted covariance and scaled F tests"
        if fit.kr
        else "Satterthwaite degrees of freedom using observed information"
    )
    a.note(
        "REML random intercept for "
        + name.lower()
        + ". "
        + correction
        + ". Each mean and contrast uses its own degrees of freedom. Omnibus tests weight cells equally."
    )
    if nested:
        a.note(
            "Unit IDs are nested within group. Unequal replication is allowed. Each group uses independent units, with one shared within-unit variance."
        )
    else:
        a.note(
            "A common residual variance and independent random intercepts imply compound symmetry. Missing observations require an ignorable missingness mechanism."
        )
    contrasts(a, factor_names, lev, fit.means, fit.cov, fit.degrees)


@method(
    "mixed_factorial",
    "Factorial mixed-effects model",
    ANOVA,
    "split_plot",
    "Subject ID, one to three categorical factors, response. A random intercept links repeated values within subject. Unbalanced observations are allowed.",
    ["estimateMethod", "dfMethod", *FOLLOW],
    3,
    5,
)
def mixed_factorial(a):
    import statsmodels.api as sm

    ids, *xs, y = a.complete(text=range(a.k - 1), minimum=9)
    lev = levels(a, xs, 1)
    dims = [len(l) for l in lev]
    m = int(np.prod(dims))
    n = len(set(ids))
    require(
        2 <= min(dims) and m <= 48 and 3 <= n < len(y) and m + 2 < len(y) <= 12000,
        "Use 2–48 cells and at least three subjects with repeated observations.",
    )
    require(max(Counter(ids).values()) <= 500, "Keep at most 500 observations per subject.")
    order = {k: i for i, k in enumerate(product(*lev))}
    idx = np.array([order[ob] for ob in zip(*xs)])
    require(len(set(idx)) == m, "All combinations of fixed effects must be observed.")
    indicator = np.eye(m)[idx, :]
    reml = a.opt("estimateMethod", "reml") == "reml"
    method = a.opt("dfMethod", "wald")
    if method != "wald":
        require(reml, "Choose restricted maximum likelihood for small-sample inference.")
        return small_effects(a, ids, y, indicator, lev, a.names[1:-1], method)
    try:
        fit = sm.MixedLM(y, indicator, groups=ids).fit(reml=reml, method=["bfgs", "lbfgs", "cg"], disp=False)
        cov = np.asarray(fit.cov_params()[:m, :m])
    except (ValueError, np.linalg.LinAlgError, ZeroDivisionError):
        raise ValueError(
            "The fixed effects or subject variance are unidentifiable. Check the design."
        ) from None
    require(
        fit.converged and np.isfinite(cov).all() and np.linalg.eigvalsh(cov).min() > 0,
        "The mixed model did not yield stable variance estimates. Check subject replication.",
    )
    means = fit.fe_params
    rows = []
    for terms in subsets(len(dims)):
        c = effect_matrix(dims, terms)
        diff = c @ means
        chi = diff @ np.linalg.solve(c @ cov @ c.T, diff)
        rows.append([" × ".join(a.names[i + 1] for i in terms), chi, len(diff), stats.chi2.sf(chi, len(diff))])
    a.table("Fixed effects", ["Term", "Wald χ²", "df", "p"], rows)
    var = fit.cov_re[0, 0]
    a.table(
        "Variance components",
        ["Subject", "Residual", "Intraclass correlation", "N subjects", "N rows"],
        [[var, fit.scale, var / (var + fit.scale), n, len(y)]],
    )
    a.note(
        ("REML" if reml else "ML")
        + " random-intercept model. The fixed effects include all interactions. Omnibus tests use equal-weight contrasts and asymptotic Wald χ² statistics. Pairwise tests use Wald z, without a small-sample correction."
    )
    if n < 20:
        a.note("Large-sample mixed-model tests can be inaccurate with few subjects.")
    if var < 1e-6 * fit.scale:
        a.note("The estimated subject variance is near zero.")
    contrasts(a, a.names[1:-1], lev, means, cov, None)


@method(
    "ancova",
    "ANCOVA and slope comparison",
    ANOVA,
    "ancova",
    "Group, continuous covariate X, outcome Y. Fit a shared slope or group-specific slopes and compare adjusted means.",
    ["slopes", "anchorX", "reference", "contrastSet", "adjust", "confidence"],
    3,
    3,
)
def ancova(a):
    import statsmodels.api as sm

    g, x, y = a.complete(text=[0], minimum=6)
    lev = a.levels(0, g)
    k = len(lev)
    require(2 <= k <= 30 and 2 * k < len(y) <= 30000, "Use 2–30 groups with residual degrees of freedom.")
    require(all(np.ptp(x[g == v]) > 0 for v in lev), "The covariate must vary within each group.")
    center = x.mean() if a.opt("anchorX", "mean") == "mean" else a.number("reference", 0)
    z = x - center
    d = np.column_stack([g == v for v in lev]).astype(float)
    one = sm.OLS(y, np.column_stack([d, z])).fit()
    many = sm.OLS(y, np.column_stack([d, d * z[:, None]])).fit()
    require(
        many.model.rank == 2 * k and many.ssr > 1e-25 * np.sum((y - y.mean()) ** 2),
        "Check nonzero variation and group replication.",
    )
    f, p, df = many.compare_f_test(one)
    a.table("Test of equal slopes", ["F", "df 1", "df 2", "p"], [[f, df, many.df_resid, p]])
    common = a.opt("slopes", "common") == "common"
    fit = one if common else many
    q = stats.t.ppf(1 - a.alpha / 2, fit.df_resid)

    def test(mat):
        result = fit.f_test(mat)
        return [float(result.fvalue), float(result.df_num), float(result.df_denom), float(result.pvalue)]

    rows = [["Group", *test(np.column_stack([linalg.helmert(k), np.zeros((k - 1, 1 if common else k))]))]]
    if common:
        rows.append([a.names[1], *test(np.eye(k + 1)[-1:])])
    else:
        rows.append(["All slopes zero", *test(np.eye(2 * k)[k:])])
    a.table("Adjusted tests", ["Term", "F", "df 1", "df 2", "p"], rows)
    slopes = []
    plots = []
    residuals = []
    for i, group in enumerate(lev):
        ind = g == group
        j = k if common else k + i
        b = fit.params[j]
        se = fit.bse[j]
        slopes.append(
            [group, int(ind.sum()), b, se, b - q * se, b + q * se, fit.pvalues[j], center, fit.params[i]]
        )
        xx = np.array([np.min(x[ind]), np.max(x[ind])])
        if center < min(xx) or center > max(xx):
            a.note(
                "The reference X lies outside the observed range in at least one group. Its adjusted mean is an extrapolation."
            )
        plots.extend(
            [
                series(group, "points", x[ind], y[ind], paint=i),
                series(group + " fit", "line", xx, fit.params[i] + b * (xx - center), paint=i),
            ]
        )
        residuals.append(series(group, "points", fit.fittedvalues[ind], fit.resid[ind], paint=i))
    a.table(
        "Regression by group",
        ["Group", "N", "Slope", "SE", *ci_header(a.level), "p", "Reference X", "Adjusted Y"],
        slopes,
    )
    a.plot("Adjusted regression", a.names[1], a.names[2], plots)
    contrasts(a, [a.names[0]], [lev], fit.params[:k], fit.cov_params()[:k, :k], fit.df_resid)
    a.plot("Residuals", "Fitted", "Residual", residuals)
    a.table("Residuals", a.names + ["Fitted", "Residual"], zip(g, x, y, fit.fittedvalues, fit.resid))
    a.note(
        "Group differences are evaluated at X = "
        + f"{center:.6g}"
        + (". A common slope is imposed." if common else ". Each group has its own slope.")
    )
    a.note(
        "Ordinary least squares with independent errors and common residual variance. Specify the slope model based on the design, independently of the interaction test."
    )


@method(
    "longitudinal",
    "Longitudinal regression",
    ANOVA,
    "longitudinal",
    "Subject ID, group, numeric time, response. Compare trends across groups using a random intercept and optional random slope.",
    [
        "randomSlope",
        "estimateMethod",
        "dfMethod",
        "anchorX",
        "reference",
        "contrastSet",
        "confidence",
        "adjust",
    ],
    4,
    4,
)
def trend(a):
    import statsmodels.api as sm

    ids, groups, x, y = a.complete(text=[0, 1], minimum=12)
    lev = a.levels(1, groups)
    k = len(lev)
    subjects = list(dict.fromkeys(ids))
    require(
        2 <= k <= 12 and 6 <= len(subjects) and len(y) <= 10000 and max(Counter(ids).values()) <= 500,
        "Use 2–12 groups, at least 6 subjects and up to 500 records per subject.",
    )
    membership = {}
    times = {}
    for v, g, time in zip(ids, groups, x):
        require(membership.setdefault(v, g) == g, "Each participant must belong to a single group.")
        times.setdefault(v, set()).add(time)
    slope = bool(a.opt("randomSlope", False))
    require(
        all(
            sum(membership[v] == g and len(times[v]) >= (3 if slope else 2) for v in subjects) >= 3 for g in lev
        ),
        "Each group needs three subjects with repeated visits. Random slopes require at least three visits.",
    )
    center = x.mean() if a.opt("anchorX", "mean") == "mean" else a.number("reference", 0)
    sd = np.std(x)
    z = (x - center) / sd
    fixed = np.column_stack([groups == v for v in lev]).astype(float)
    design = np.column_stack([fixed, fixed * z[:, None]])
    random = np.column_stack([np.ones(len(y)), z]) if slope else None
    reml = a.opt("estimateMethod", "reml") == "reml"
    method = a.opt("dfMethod", "wald")
    if method != "wald":
        require(reml, "Choose restricted maximum likelihood for small-sample inference.")
    try:
        fit = sm.MixedLM(y, design, groups=ids, exog_re=random).fit(
            reml=reml,
            method=["bfgs", "lbfgs", "cg"],
            disp=False,
            **({"gtol": 1e-8, "maxiter": 500} if method != "wald" else {}),
        )
        cov = fit.cov_params()[: 2 * k, : 2 * k]
    except (ValueError, np.linalg.LinAlgError, ZeroDivisionError):
        raise ValueError("Check replication. Try the random intercept without a random slope.") from None
    require(
        fit.converged and np.isfinite(cov).all() and np.linalg.eigvalsh(cov).min() > 0,
        "The longitudinal fit did not converge. Check replication.",
    )
    corrected = None
    if method != "wald":
        from small_sample import CorrelatedEffects

        corrected = CorrelatedEffects(design, y, ids, random if slope else np.ones((len(y), 1)), fit, method)
        cov = corrected.cov
    extra = ["df"] if corrected else []
    beta = fit.fe_params
    rows = []
    lines = []
    predictions = []
    for i, name in enumerate(lev):
        b = beta[k + i] / sd
        s = np.sqrt(cov[k + i, k + i]) / sd
        df = corrected.degrees(np.eye(2 * k)[k + i]) if corrected else None
        rows.append(
            [
                name,
                len(set(ids[groups == name])),
                center,
                beta[i],
                b,
                s,
                *sig(a, b, s, df),
                *([df] if corrected else []),
                tail(b / s, df),
            ]
        )
        t = x[groups == name]
        xx = np.linspace(t.min(), t.max(), 100)
        d = np.zeros((len(xx), 2 * k))
        d[:, i] = 1
        d[:, k + i] = (xx - center) / sd
        yy = d @ beta
        se = np.sqrt(np.einsum("ij,jk,ik->i", d, cov, d))
        dfs = np.array([corrected.degrees(vec) for vec in d]) if corrected else None
        low, high = sig(a, yy, se, dfs)
        lines.append(series(name, "band", xx, yy, low, high, paint=i))
        predictions.extend(
            [
                [name, u, v, e, l, h, *([dfs[j]] if corrected else [])]
                for j, (u, v, e, l, h) in enumerate(zip(xx, yy, se, low, high))
            ]
        )
    a.table(
        "Longitudinal trends",
        [
            "Group",
            "Subjects",
            "Reference time",
            "Response at reference",
            "Slope",
            "Slope SE",
            *ci_header(a.level),
            *extra,
            "p",
        ],
        rows,
    )
    a.table(
        "Random effects",
        ["Intercept variance", "Slope variance", "Covariance", "Residual variance"],
        [
            [
                fit.cov_re[0, 0],
                fit.cov_re[1, 1] / sd**2 if slope else None,
                fit.cov_re[0, 1] / sd if slope else None,
                fit.scale,
            ]
        ],
    )
    c = linalg.helmert(k)
    tests = []
    for title, v, C in [
        ("Groups at reference", beta[:k], cov[:k, :k]),
        ("Time × group", beta[k:], cov[k:, k:]),
    ]:
        if corrected:
            matrix = np.zeros((k - 1, 2 * k))
            start = len(tests) * k
            matrix[:, start : start + k] = c
            tests.append([title, *corrected.test(matrix)])
        else:
            z = c @ v
            chi = z @ np.linalg.solve(c @ C @ c.T, z)
            tests.append([title, chi, k - 1, stats.chi2.sf(chi, k - 1)])
    headers = (
        ["Term", "F", "Numerator df", "Denominator df", "F scale", "p"]
        if corrected
        else ["Term", "Wald χ²", "df", "p"]
    )
    a.table("Fixed effects", headers, tests)
    a.plot("Population trends", a.names[2], a.names[3], lines)
    a.table("Population trends", ["Group", "Time", "Estimate", "SE", *ci_header(a.level), *extra], predictions)
    slope_df = (lambda v: corrected.degrees(np.r_[np.zeros(k), v])) if corrected else None
    contrasts(a, [a.names[1]], [lev], beta[k:] / sd, cov[k:, k:] / sd**2, slope_df, plot=False)
    a.note(
        "Estimated means and pairwise contrasts refer to slopes per unit time. Shaded bands are pointwise intervals for population means. Repeated observations share subject-specific "
        + ("intercepts and slopes." if slope else "intercepts.")
    )
    if corrected:
        a.note(
            "REML with "
            + (
                "Kenward–Roger adjusted covariance and scaled F tests."
                if corrected.kr
                else "Satterthwaite degrees of freedom from the observed information."
            )
        )
        return
    a.note(
        ("REML" if reml else "ML")
        + " fixed effects use large-sample Wald tests. Inference may be unreliable with few subjects."
    )
