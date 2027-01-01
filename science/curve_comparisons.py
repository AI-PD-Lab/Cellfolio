"""Prespecified comparisons for candidate curves on a common response."""

from itertools import combinations
import numpy as np
from scipy import stats, special
from core import adjust, require
from model_checks import curve_checks
from curve_bootstrap import bootstrap

# Only identities with interior null values and identifiable remaining
# coefficients. A disappearing component in a mixture is not such a case.
SUBMODELS = {
    ("proportional", "line"): "Intercept = 0",
    ("proportional", "quadratic"): "A = 0, C = 0",
    ("line", "quadratic"): "C = 0",
    ("saturation", "saturation_offset"): "Offset = 0",
    ("saturation", "hill3"): "h = 1",
    ("saturation", "hill4"): "Bottom = 0, h = 1",
    ("saturation_offset", "hill4"): "h = 1",
    ("hill3", "hill4"): "Bottom = 0",
    ("logdose_fixed", "logdose"): "Hill = 1",
    ("logistic4", "logistic5"): "Shape = 1",
    ("exp_zero", "exp_rise"): "Start = 0",
    ("exp_zero", "exp_decay"): "Start = 0",
}


def restrictions(small, large, settings):
    r, f = small.fit, large.fit
    if r.p == f.p:
        return None, "Same number of free parameters."
    if (r.mode, f.mode) in SUBMODELS and not r.formula and not f.formula:
        for i in [small.index, large.index]:
            opts = settings[i][3]
            if any(k in opts and opts[k] not in ("", []) for k in ("lower", "upper", "fixed")):
                return None, "User constraints require checking the model relationship."
        return SUBMODELS[r.mode, f.mode], None

    same = r.mode == f.mode and "".join((r.formula or "").split()) == "".join((f.formula or "").split())
    if not same or r.names != f.names:
        return None, "No verified nested relationship."
    fixes = []
    for i, name in enumerate(r.names):
        ri, fi = r.indices[0, i], f.indices[0, i]
        if fi < 0:
            if ri >= 0 or r.fixed[i] != f.fixed[i]:
                return None, "Fixed values disagree or constrain different parameters."
        elif ri < 0:
            if not f.low[fi] < r.fixed[i] < f.high[fi]:
                return None, "A fixed value lies on or outside a parameter boundary."
            fixes.append(f"{name} = {r.fixed[i]:.12g}")
        elif r.low[ri] != f.low[fi] or r.high[ri] != f.high[fi]:
            return None, "Different bounds on free parameters."
    if len(fixes) != f.p - r.p:
        return None, "No verified fixed-parameter restriction."
    return ", ".join(fixes), None


def regular(f):
    if f is None or not f.regular:
        return False
    if f.known:
        return True
    gross = sum(np.sum((t.y / t.scale) ** 2) for t in f.data)
    return f.rss > 100 * np.finfo(float).eps ** 2 * max(gross, np.finfo(float).tiny)


def pair_test(first, second, settings, weights):
    # A withheld comparison remains visible in the results. Always use
    # the complete set of requested pairs for multiplicity correction.
    def unavailable(reason):
        return [first.name, second.name, None, None, None, None, None, None, None, None, None, None, reason]

    if not regular(first.fit) or not regular(second.fit):
        return unavailable("A fit failed, is nonregular or lacks a residual variance estimate.")
    small, large = sorted([first, second], key=lambda r: r.fit.p)
    r, f = small.fit, large.fit
    null, reason = restrictions(small, large, settings)
    if reason:
        return unavailable(reason)
    if weights != "equal":
        return unavailable("Weights depend on observed responses. Use specified weights for testing.")
    if r.known != f.known or r.n != f.n or r.data[0] is not f.data[0]:
        return unavailable("The fits must use the same observations and measurement errors.")
    diff = r.rss - f.rss
    if diff < -1e-8 * max(r.rss, f.rss, np.finfo(float).tiny):
        return unavailable("Larger model has higher weighted RSS. Check convergence and starting values.")
    diff = max(0.0, diff)
    df = f.p - r.p
    if f.known:
        name, stat, den = "Δχ²", diff, None
        p = stats.chi2.sf(stat, df)
    else:
        name, stat, den = "Extra sum of squares F", (diff / df) / (f.rss / f.df), f.df
        p = stats.f.sf(stat, df, den)
    if not np.isfinite(stat) or not np.isfinite(p):
        return unavailable("The comparison statistic is not finite. Check numerical scaling.")
    return [first.name, second.name, small.name, large.name, null, name, diff, df, den, stat, p, None, "Tested"]


def comparisons(a, rows, settings, criterion, metric):
    choice = a.opt("curvePairs", "none")
    if choice == "none":
        return
    pairs = list(combinations(rows, 2)) if choice == "all" else [(rows[0], r) for r in rows[1:]]
    weights = a.opt("curveWeights", "equal")
    results = [pair_test(x, y, settings, weights) for x, y in pairs]
    adjusted = adjust([r[10] if r[10] is not None else 1.0 for r in results])
    for r, p in zip(results, adjusted):
        if r[10] is not None:
            r[11] = p
    a.table(
        "Nested curve tests",
        ["First", "Second", "Test", "Statistic", "p", "Holm p"],
        [
            [r[0], r[1], ("F" if r[5] == "Extra sum of squares F" else r[5] or "Skipped"), *r[9:12]]
            for r in results
        ],
    )
    if any(r[5] is None for r in results):
        a.note("See Status in Curve test details for the reason each test was skipped.")
    a.table(
        "Curve test details",
        [
            "First",
            "Second",
            "Reduced",
            "Full",
            "Null constraint",
            "Test",
            "Δ weighted RSS",
            "df",
            "Residual df",
            "Statistic",
            "p",
            "Holm p",
            "Status",
        ],
        results,
    )
    a.note(
        "Only verified nested restrictions are tested. F uses the residual mean square of the full model. Known independent measurement SDs use Δχ². Nonlinear reference distributions are approximate. Check error assumptions and model plausibility."
    )
    a.note(
        f"Holm adjustment covers all {len(pairs)} requested pairs. Untestable pairs count conservatively as p = 1 for adjustment only. Choose comparisons before inspecting results."
    )
    if criterion in ("rmse", "mae"):
        return
    support = []
    for first, second in pairs:
        if first.score is None or second.score is None:
            continue
        d = second.score - first.score
        if not np.isfinite(d):
            continue
        support.append([first.name, second.name, d, d / 2, special.expit(d / 2), special.expit(-d / 2)])
    a.table(
        "Pairwise model support",
        [
            "First",
            "Second",
            "Δ " + metric + " (second − first)",
            "Log support ratio (first / second)",
            "Weight · first",
            "Weight · second",
        ],
        support,
    )
    if support:
        a.note(
            "Support compares the two eligible models in each row. A positive difference favors the first. The log ratio is half the criterion difference. Weights sum to one within the pair and are conditional on that pair and criterion."
        )


def diagnostics(a, rows, ordered):
    single = a.opt("curveRefitScope", "model") == "model" and a.opt("curveBootstrap", "none") != "none"
    if a.opt("fitChecks", "basic") == "basic" and not single and a.opt("curveOmit", "none") == "none":
        return
    index = a.int("reviewCurve", 0, 0, 10)
    require(index <= len(rows), "Choose an existing model number for diagnostics.")
    if index == 0 and (len(ordered) < 2 or ordered[0].rank == ordered[1].rank):
        a.note("A unique leading model is unavailable. Choose a specific candidate for diagnostics.")
        return
    r = rows[index - 1] if index else ordered[0]
    f = r.fit
    if not regular(f):
        a.note("Diagnostics unavailable for " + r.name + ". Check convergence, bounds and residual variation.")
        return
    a.table(
        "Diagnostic model",
        ["Model", "Input order", "Rank", "N", "Free", "df", "Weighted RSS"],
        [[r.name, r.index + 1, r.rank, f.n, f.p, f.df, f.rss]],
    )
    a.note(
        "Diagnostic model · "
        + r.name
        + ". Residuals and leverage use the full-sample fit. Any checks after model selection are exploratory."
    )
    first_plot = len(a.out["plots"])
    curve_checks(a, f)
    if single:
        bootstrap(a, f)
    for plot in a.out["plots"][first_plot:]:
        plot["subtitle"] = r.name + (" · " + plot["subtitle"] if plot.get("subtitle") else "")
