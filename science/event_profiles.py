"""Conditional event curves for named, fixed predictor profiles.

The baseline jump calculation is always Breslow. Model-based intervals
propagate the baseline martingale variance plus the derivative through
the coefficient estimates. For clustered or subdistribution fits, use
case-weight derivatives for both terms and retain their covariance.
"""

from itertools import combinations

import numpy as np
from core import adjust, ci_header, finite, missing, require, series
from event_comparisons import numeric_list
from model_terms import as_level
from scipy import stats
from time_events import step_data


def register(c, methods, aliases, select, check, vector):
    c.update(
        eventProfiles=dict(
            type="eventProfiles",
            label="Predictor profiles",
            default={},
            help="Use {fields:['Group','Score'], rows:[{name:'Low',values:['A',-1]},{name:'High',values:['B',1]}]}. Match all predictor names in order after the time, event and optional fields. Use observed category labels and original numeric units. The first row is the reference. Supply 1–12 profiles.",
        ),
        eventBands=check("Profile confidence bands"),
        profileCompare=select(
            "Compare profile hazards", "first=With first profile|all=All pairs|none=No comparisons"
        ),
        profileTimes=vector("Read profiles at times"),
    )
    for name in ("cox", "cox_intervals", "fine_gray"):
        controls = methods[name]["controls"]
        pos = controls.index("confidence") + 1
        controls[pos:pos] = ["eventProfiles", "eventBands", "profileTimes", "profileCompare", "adjust"]
        aliases[name] += " named covariate profiles conditional probability curves bands adjusted ratios"


def settings(a, design, center, scale):
    plan = a.opt("eventProfiles", {})
    if plan == {}:
        require(
            not a.opt("eventBands", False) and not a.opt("profileTimes", ""),
            "Define predictor profiles before requesting readings or confidence bands.",
        )
        return None
    require(
        isinstance(plan, dict) and set(plan) == {"fields", "rows"},
        "Use fields and rows to specify predictor profiles.",
    )
    fields = a.names[-design.k :]
    require(
        fields == plan["fields"],
        "Predictor columns changed. Review profile values and the order of the assigned predictors.",
    )
    rows = plan["rows"]
    require(isinstance(rows, list) and 1 <= len(rows) <= 12, "Set up 1–12 profiles.")
    names, values = [], []
    for row in rows:
        require(
            isinstance(row, dict) and set(row) == {"name", "values"}, "Each profile needs a name and values."
        )
        name = row["name"]
        require(
            isinstance(name, str) and 0 < len(name.strip()) <= 64 and name.strip() not in names,
            "Give each profile a distinct name up to 64 characters.",
        )
        names.append(name.strip())
        v = row["values"]
        require(isinstance(v, list) and len(v) == len(fields), "Match one profile entry to each predictor.")
        values.append(v)
    columns = {}
    for i in design.needed:
        vals = [row[i] for row in values]
        require(
            all(not missing(v) and type(v) in (str, int, float) for v in vals),
            f"Provide {fields[i]} in every profile.",
        )
        if i in design.levels:
            col = np.array([as_level(v) for v in vals])
            require(all(v in design.levels[i] for v in col), f"Use observed categories for {fields[i]}.")
        else:
            col = np.asarray([finite(v, fields[i], -1e40, 1e40) for v in vals])
            observed = design.values[i]
            if np.any(col < observed.min()) or np.any(col > observed.max()):
                a.note(f"One or more profiles extrapolate beyond the fitted range of {fields[i]}.")
        columns[i] = col
    z = (design.build(design.terms, columns, len(rows))[:, 1:] - center) / scale
    require(np.isfinite(z).all() and np.max(np.abs(z)) < 1e10, "Check predictor values in your profiles.")
    a.table(
        "Predictor profiles",
        ["Profile", *(fields[i] for i in design.needed)],
        [[name, *(columns[i][j] for i in design.needed)] for j, name in enumerate(names)],
    )
    if len(fields) != len(design.needed):
        a.note(
            "Only predictors present in the model enter these curves. See Predictor profiles for the values used."
        )
    return names, z


def estimates(risk, detail, group=None, influence=None):
    """Terms of Var(log H_z) common to all z. No case-by-time table is kept.

    Returns the weighted mean design vector, baseline log variance at
    fixed coefficients and covariance of that component with the fit.
    Normalization cancels the multiplicative shift in exponential weights.
    """
    w = detail["weights"]
    denom = risk.totals(w)
    mu = risk.totals(risk.x * w[:, None]) / denom[:, None]
    jump = risk.n / denom
    H = np.cumsum(jump)
    mean = np.cumsum(mu * jump[:, None], axis=0) / H[:, None]
    if influence is None:
        return mean, np.cumsum(jump / denom) / H**2, np.zeros_like(mean)
    # Derivative L of the baseline at fixed beta. For each time store
    # only ||L||^2 and L times the subject-by-coefficient influence.
    size = len(risk.t)
    require(
        risk.nt * size <= 90000000,
        "The robust profile band needs a smaller table or fewer distinct event times. You can also show the fitted curves without bands.",
    )
    unique, idx = np.unique(group, return_inverse=True)
    b = influence[unique]
    order = np.argsort(idx) if len(unique) == size else None
    chunks = max(1, min(192, 600000 // size))
    grad = risk.denominator_derivative(w)
    variance = np.empty(risk.nt)
    cov = np.zeros_like(mean)
    last = np.zeros(len(unique))
    for lo in range(0, risk.nt, chunks):
        hi = min(lo + chunks, risk.nt)
        d = grad(lo, hi) * (-jump[lo:hi, None])
        use = (risk.at >= lo) & (risk.at < hi)
        d[risk.at[use] - lo, risk.deaths[use]] += 1
        d /= denom[lo:hi, None]
        if len(unique) == size:
            grouped = d[:, order]
        else:
            grouped = np.zeros((hi - lo, len(unique)))
            np.add.at(grouped.T, idx, d.T)
        L = last + np.cumsum(grouped, axis=0)
        last = L[-1].copy()
        L /= H[lo:hi, None]
        variance[lo:hi] = np.einsum("ij,ij->i", L, L)
        cov[lo:hi] = L @ b
    return mean, variance, cov


def log_se(z, covariance, components):
    mean, variance, cross = components
    dz = z - mean
    total = variance + np.einsum("ij,ij->i", dz @ covariance + 2 * cross, dz)
    require(np.isfinite(total).all(), "Unstable profile uncertainty. Check model and predictor units.")
    return np.sqrt(np.maximum(0, total))


def comparisons(a, names, z, beta, cov, caption):
    choice = a.opt("profileCompare", "first")
    if len(names) < 2 or choice == "none":
        return
    pairs = [(j, i) for i, j in combinations(range(len(names)), 2) if i == 0 or choice == "all"]
    diff = np.array([z[j] - z[i] for j, i in pairs])
    loghr = diff @ beta
    se = np.sqrt(np.maximum(0, np.einsum("ij,ij->i", diff @ cov, diff)))
    critical = stats.norm.isf(a.alpha / 2)
    require(
        np.max(abs(loghr) + critical * se) < 200,
        "Profile hazard ratios are unstable. Choose less extreme predictor values.",
    )
    valid = se > 0
    p = np.full(len(pairs), np.nan)
    p[valid] = 2 * stats.norm.sf(np.abs(loghr[valid] / se[valid]))
    correction = a.opt("adjust", "holm")
    adj = p.copy()
    if valid.any():
        adj[valid] = adjust(p[valid], correction)
    if not valid.all():
        a.note(
            "Some profiles are identical in the fitted terms. Their hazard ratio is fixed at one and no test is reported."
        )
    hr = np.exp(loghr)
    lo = np.exp(loghr - critical * se)
    hi = np.exp(loghr + critical * se)
    a.table(
        "Profile comparisons",
        ["Numerator", "Denominator", caption, *ci_header(a.level), "p", "Adjusted p"],
        [[names[j], names[i], *v] for (j, i), v in zip(pairs, zip(hr, lo, hi, p, adj))],
    )
    a.plot(
        "Profile comparisons",
        "Profiles",
        caption,
        [series(caption, "error", range(len(hr)), hr, lo, hi)],
        categories=[names[j] + " / " + names[i] for j, i in pairs],
        horizontal=True,
        legend=False,
        rules=[["y", 1, ""]],
    )
    a.note(
        f"Ratios compare complete profiles within a stratum, including interactions. Individual Wald intervals are unadjusted. P value adjustment across profile comparisons uses {correction}."
    )


def transform(h, kind):
    if kind == "rate":
        return h
    return -np.expm1(-h) if kind == "incidence" else np.exp(-h)


def bands(h, kind, se, critical):
    require(
        np.max(critical * se) < 250, "Profile intervals are unstable. Choose less extreme predictor values."
    )
    low = transform(h * np.exp(-critical * se), kind)
    high = transform(h * np.exp(critical * se), kind)
    return (high, low) if kind == "survival" else (low, high)


def profile_curves(a, design, center, scale, beta, cov, parts, levels, subject, entry=None, influence=None):
    spec = settings(a, design, center, scale)
    if spec is None:
        return
    names, values = spec
    timed = a.key == "cox_intervals"
    if a.key == "fine_gray":
        kind, label, ratio = "incidence", "Cumulative incidence", "Subdistribution HR"
    elif timed and a.opt("intervalMode", "terminal") == "recurrent":
        kind, label, ratio = "rate", "Cumulative rate", "Rate ratio"
    else:
        kind, label, ratio = "survival", "Survival", "Hazard ratio"
    origin = 1.0 if kind == "survival" else 0.0
    ci = a.opt("eventBands", False)
    critical = stats.norm.isf(a.alpha / 2)
    if influence is not None:
        _, groups = np.unique(subject, return_inverse=True)
    total = sum(model.nt for _, model, _ in parts) * len(names)
    require(total <= 90000, "Use fewer profiles or distinct event times to stay below 90,000 curve readings.")
    lp = values @ beta
    require(np.max(np.abs(lp)) < 150, "Check the units and range of profile values.")
    times = numeric_list(a, "profileTimes")
    samples, curves, mids = [], [], []
    for level, (indices, model, detail) in zip(levels, parts):
        initial = 0.0 if entry is None else float(min(entry[indices]))
        maximum = max(model.t)
        show = np.r_[initial, model.grid]
        tail = maximum > model.grid[-1]
        if tail:
            show = np.r_[show, maximum]
        if ci:
            terms = estimates(model, detail, groups[indices] if influence is not None else None, influence)
        series_list = []
        for i, (name, z) in enumerate(zip(names, values)):
            hazard = detail["baseline"] * np.exp(lp[i])
            y = transform(hazard, kind)
            if ci:
                se = log_se(z, cov, terms)
                low, high = bands(hazard, kind, se, critical)
                data = np.column_stack([y, low, high])
            else:
                data = y[:, None]
            curves.extend([[level, name, t, *row] for t, row in zip(model.grid, data)])
            if kind == "survival":
                mids.append(
                    [
                        level,
                        name,
                        *(next((t for t, val in zip(model.grid, vec) if val <= 0.5), None) for vec in data.T),
                    ]
                )
            for t in times:
                j = np.searchsorted(model.grid, t, side="right") - 1
                if t < initial or t > maximum:
                    sample = [None] * data.shape[1]
                elif j < 0:
                    sample = [origin] * data.shape[1]
                else:
                    sample = data[j]
                samples.append([level, name, t, *sample])
            if tail:
                data = np.vstack((data, data[-1]))
            if ci:
                sx, sy = step_data(show[1:], data[:, 0], origin)
                sx[0] = initial
                series_list.append(
                    series(
                        name, "band", sx, sy, *(step_data(show[1:], v, origin)[1] for v in data.T[1:]), paint=i
                    )
                )
            else:
                series_list.append(series(name, "step", show, np.r_[origin, data[:, 0]], paint=i))
        title = label + " by profile" + (" · " + str(level) if len(levels) > 1 else "")
        a.plot(
            title,
            a.names[2 if timed else 0],
            label,
            series_list,
            bounds=[initial, None, 0, None if kind == "rate" else 1],
            legend=True,
        )
    headers = ["Stratum", "Profile", "Time", label] + (ci_header(a.level) if ci else [])
    a.table("Profile curves", headers, curves)
    a.table("Profile readings", headers, samples)
    if mids:
        a.table(
            "Profile medians",
            ["Stratum", "Profile", "Median"] + (["Lower curve crossing", "Upper curve crossing"] if ci else []),
            mids,
        )
        a.note(
            "Median times use the first fitted survival at or below 0.5. Blank crossings are not reached within observed follow-up."
        )
    comparisons(a, names, values, beta, cov, ratio)
    a.note(
        "Model estimates hold the listed predictors fixed over time. Each curve starts at the earliest entry in its stratum and stops at the last observation. Time readings are taken after any event at that time. Readings outside follow-up are blank."
    )
    if ci:
        method = (
            "Case-weight derivatives include baseline and coefficient uncertainty and their covariance."
            if influence is not None
            else "Model-based estimates include Breslow baseline and fitted coefficient uncertainty."
        )
        a.note(
            f"Pointwise {100 * a.level:g}% intervals use the log cumulative hazard scale. {method} These are confidence limits for the fitted curve, not prediction limits for individuals."
        )
    if timed:
        a.note(
            "Profiles represent hypothetical constant values. They do not extrapolate an individual subject’s future covariate history."
        )
