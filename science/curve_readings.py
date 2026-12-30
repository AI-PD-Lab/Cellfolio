"""User-selected curve summaries and contrasts using the full joint covariance."""

import re
from itertools import combinations
import numpy as np
from scipy import optimize, special, stats, integrate
from core import adjust, ci_header, finite, require, series
from curve_library import expression

KINDS = {
    "parameter": "Parameter or expression",
    "response": "Y at X",
    "inverse": "X at Y",
    "level": "X at % change",
    "area": "Area under the fit",
    "slope": "Slope at X",
}
LEVELS = "exp_decay exp_rise exp_zero exp_half exp_lag hill3 hill4 hill_drop hill_unit logdose logdose_fixed saturation saturation_offset logistic4 logistic5 normal_cdf gompertz weibull stretched".split()
COMPARISONS = {"none": "No comparisons", "first": "Against the first curve", "pairs": "All pairs"}
ADJUST = {"holm": "Holm", "bonferroni": "Bonferroni", "fdr_bh": "Benjamini–Hochberg", "none": "Unadjusted"}
RANGE = {"difference": "Difference", "ratio": "Ratio"}
DEFAULT = dict(targets=[], compare="none", contrast="difference", adjust="holm")
GUIDE = dict(
    kinds=KINDS,
    levels=LEVELS,
    comparisons=COMPARISONS,
    scales=RANGE,
    adjustments=ADJUST,
    example={
        "targets": [
            {"kind": "parameter", "formula": "ln(2)/k", "name": "Half-life"},
            {"kind": "response", "value": 2},
            {"kind": "area", "from": 0, "to": 4},
            {"kind": "level", "value": 75},
        ],
        "compare": "first",
        "contrast": "difference",
        "adjust": "holm",
    },
    help="Supply options.curveReadings with 1–12 targets. Each has a kind and optional name. Use value for X, Y or percent, formula for an expression using fitted parameter names, and from and to for area (signed integral). Predictions, slopes, inverse readings and areas stay within the observed X range. A level uses the model's full transition, including extrapolation where noted. Contrasts are later minus first or later divided by first. Estimates share the fitted covariance. Intervals are pointwise delta approximations.",
)


def register(c, aliases, methods):
    c["curveReadings"] = dict(type="curveReadings", label="Derived values", default=DEFAULT, guide=GUIDE)
    for k in ("constrained", "formula_fit", "global_fit", "fit_groups", "formula_groups", "fit_standard"):
        methods[k]["controls"].append("curveReadings")
        aliases[k] = (
            aliases.get(k, "")
            + " curve summaries derived quantities parameter difference ratios prediction inverse interpolation levels AUC slope EC50 half-life"
        )


def level(key, b, f):
    """X at fraction f along the transition from the starting side to the final side."""
    if key in ("exp_zero", "hill3", "hill_drop", "saturation", "saturation_offset", "weibull"):
        amplitude = b[1] if key == "saturation_offset" else b[0]
    elif key == "hill_unit":
        amplitude = 100
    else:
        amplitude = b[1] - b[0]
    require(amplitude != 0, "No transition between plateaus")
    if key in ("exp_decay", "exp_rise", "exp_zero"):
        return -np.log1p(-f) / b[-1]
    if key == "exp_half":
        return -np.log1p(-f) * b[-1] / np.log(2)
    if key == "exp_lag":
        return b[-2] - np.log1p(-f) / b[-1]
    if key in ("hill3", "hill4", "hill_drop", "hill_unit"):
        return b[-2] * np.exp(special.logit(f) / b[-1])
    if key in ("saturation", "saturation_offset"):
        return b[-1] * f / (1 - f)
    if key == "logistic4":
        return b[2] + special.logit(f) / b[3]
    if key == "logdose_fixed":
        return b[2] + special.logit(f) / np.log(10)
    if key == "logdose":
        return b[2] + special.logit(f) / (np.log(10) * b[3])
    if key == "logistic5":

        def logexpm1(r):
            return r + np.log(-np.expm1(-r))

        return b[2] + (logexpm1(np.log(2) / b[4]) - logexpm1(-np.log(f) / b[4])) / b[3]
    if key == "normal_cdf":
        return b[2] + b[3] * special.ndtri(f)
    if key == "gompertz":
        return b[2] - np.log(-np.log(f)) / b[3]
    if key in ("weibull", "stretched"):
        return b[-2] * (-np.log1p(-f)) ** (1 / b[-1])
    raise ValueError("This equation has no defined percentage transition.")


def target(p, v):
    require(
        isinstance(v, dict) and isinstance(v.get("kind"), str) and v.get("kind") in KINDS,
        "Select a derived value.",
    )
    kind = v["kind"]
    fields = {"parameter": {"formula"}, "area": {"from", "to"}}.get(kind, {"value"})
    require(
        set(v) - {"kind", "name"} == fields, "Use " + ", ".join(sorted(fields)) + " for " + KINDS[kind] + "."
    )
    if kind == "parameter":
        f = v["formula"]
        require(
            isinstance(f, str) and not re.search(r"\bx\b", f),
            "Use fitted coefficients only in a parameter expression.",
        )
        fn, keys = expression(f)
        require(
            set(keys) <= set(p.names), "Use parameter names from this equation. Check the spelling and case."
        )
        require(keys, "Use at least one fitted parameter name.")
        indexes = [p.names.index(k) for k in keys]
        label = f.strip()

        def evaluate(b, lo, hi):
            return float(fn(0, *b[indexes]))
    elif kind == "area":
        start, end = finite(v["from"], "area start"), finite(v["to"], "area end")
        require(start < end, "Use a positive-width area interval.")
        label = f"Area · {start:g} to {end:g}"

        def evaluate(b, lo, hi):
            require(lo <= start < end <= hi, "Outside observed X range")
            x = np.linspace(start, end, 1025)
            y = p.fn(x, *b)
            val = integrate.simpson(y, x=x)
            half = integrate.simpson(y[::2], x=x[::2])
            require(
                abs(val - half) <= 1e-5 * max(abs(val), np.max(np.abs(y)) * (end - start), 1e-24),
                "Integral unstable at this resolution",
            )
            return val
    else:
        z = finite(v["value"], KINDS[kind])
        if kind == "level":
            require(
                p.formula is None and p.mode in LEVELS, "Choose a model with a defined percentage transition."
            )
            require(0 < z < 100, "Enter a percentage strictly between 0 and 100.")
            label = f"X at {z:g}% change"

            def evaluate(b, lo, hi):
                return level(p.mode, b, z / 100)

        if kind == "response":
            label = f"Y at X = {z:g}"

            def evaluate(b, lo, hi):
                require(lo <= z <= hi, "Outside observed X range")
                return p.fn(np.asarray([z]), *b)[0]

        if kind == "slope":
            label = f"Slope at X = {z:g}"

            def evaluate(b, lo, hi):
                require(lo < z < hi, "Choose an interior X")
                if p.formula is None:
                    if p.mode in ("line", "proportional"):
                        return b[-1]
                    if p.mode == "quadratic":
                        return b[1] + 2 * z * b[2]
                # Central differences at two resolutions. Check one-sided derivatives
                # independently so a corner is not averaged into a misleading slope.
                h = min(1e-4 * (hi - lo), (hi - z) * 0.25, (z - lo) * 0.25)
                for _ in range(5):
                    xx = z + h * np.arange(-2, 3)
                    require(np.all(np.diff(xx) > 0), "Insufficient X precision")
                    a, left, center, right, c = p.fn(xx, *b)
                    d1 = (3 * center - 4 * left + a) / (2 * h)
                    d2 = (-3 * center + 4 * right - c) / (2 * h)
                    fine = (right - left) / (2 * h)
                    coarse = (c - a) / (4 * h)
                    scale = max(abs(fine), abs(coarse), np.ptp(p.fn(np.asarray([lo, z, hi]), *b)) / (hi - lo))
                    delta = scale * 1e-4 + 16 * np.finfo(float).eps * abs(center) / h
                    if abs(d1 - d2) <= delta and abs(fine - coarse) <= delta:
                        return (4 * fine - coarse) / 3
                    h /= 4
                raise ValueError("Slope is not smooth at this X")

        if kind == "inverse":
            label = f"X at Y = {z:g}"

            def evaluate(b, lo, hi):
                xx = np.linspace(lo, hi, 513)
                yy = p.fn(xx, *b)
                d = np.diff(yy)
                require((d >= 0).all() or (d <= 0).all(), "This fit is not monotone")
                require(min(yy[0], yy[-1]) <= z <= max(yy[0], yy[-1]), "Outside fitted Y range")
                require(np.count_nonzero(yy == z) < 2, "No unique solution at this Y")
                root = optimize.brentq(
                    lambda x: p.fn(np.array([x]), *b)[0] - z,
                    lo,
                    hi,
                    xtol=max(np.finfo(float).tiny, (hi - lo) * 1e-13),
                )
                require(
                    np.isclose(p.fn(np.asarray([root]), *b)[0], z, rtol=1e-7, atol=1e-8 * np.ptp(yy)),
                    "No continuous solution",
                )
                return root

    label = v.get("name", label[:80])
    require(
        isinstance(label, str) and 0 < len(label.strip()) <= 80 and not any(ord(q) < 32 for q in label),
        "Choose a reading label up to 80 characters.",
    )
    return label.strip(), evaluate


def estimate(p, i, fn):
    t = p.data[i]
    b = p.params[i]
    lo, hi = t.x.min(), t.x.max()

    def read(b):
        v = fn(b, lo, hi)
        require(np.isfinite(v) and abs(v) <= 1e100, "Undefined at the fitted values")
        return float(v)

    value = read(b)
    if p.cov is None:
        return value, None
    grad = np.zeros(p.p)
    try:
        for j, idx in enumerate(p.indices[i]):
            if idx < 0:
                continue
            plus, minus = b.copy(), b.copy()
            h = 1e-5 * max(abs(b[j]), 1e-4)
            h = min(h, 0.45 * (b[j] - p.low[idx]), 0.45 * (p.high[idx] - b[j]))
            require(h > 0, "Estimate at a limit")
            plus[j] += h
            minus[j] -= h
            up, down = read(plus), read(minus)
            require(
                abs(up + down - 2 * value) <= 0.01 * abs(up - down) + 1e-7 * max(1, abs(value)),
                "Non-smooth estimate",
            )
            grad[idx] += (up - down) / (2 * h)
        return value, grad if np.isfinite(grad).all() else None
    except (ValueError, ArithmeticError, RuntimeError):
        return value, None


def uncertainty(p, g):
    if g is None or p.cov is None:
        return None
    var = g @ p.cov @ g
    return float(np.sqrt(var)) if var > 0 and np.isfinite(var) else None


def contrast(p, values, ratio, q, first, second):
    left, g1 = values[first]
    right, g2 = values[second]
    if left is None or right is None:
        return [None] * 5 + ["Missing estimate"]
    if ratio and min(left, right) <= 0:
        return [None] * 5 + ["Requires positive estimates"]
    z = np.log(right) - np.log(left) if ratio else right - left
    fx = np.exp if ratio else float
    if ratio and abs(z) > 220:
        return [None] * 5 + ["Extreme ratio"]
    change = fx(z)
    if g1 is None or g2 is None:
        return [change, None, None, None, None, "No covariance"]
    g = g2 / right - g1 / left if ratio else g2 - g1
    se = uncertainty(p, g)
    if not se:
        return [change, None, None, None, None, "No independent uncertainty"]
    lower, upper = z - se * q, z + se * q
    valid = not ratio or max(abs(lower), abs(upper)) <= 220
    prob = 2 * (stats.norm.sf(abs(z / se)) if p.known else stats.t.sf(abs(z / se), p.df))
    return [
        change,
        se,
        fx(lower) if valid else None,
        fx(upper) if valid else None,
        prob,
        "OK" if valid else "Unbounded at this scale",
    ]


def readings(a, p):
    options = a.opt("curveReadings", {})
    require(isinstance(options, dict) and set(options) <= set(DEFAULT), "Check the derived value settings.")
    opts = {**DEFAULT, **options}
    todo = opts["targets"]
    require(isinstance(todo, list) and len(todo) <= 12, "Use up to 12 derived values.")
    for key, group in [("compare", COMPARISONS), ("contrast", RANGE), ("adjust", ADJUST)]:
        require(isinstance(opts[key], str) and opts[key] in group, "Choose a valid contrast or adjustment.")
    if not todo:
        return
    q = stats.norm.ppf(1 - a.alpha / 2) if p.known else stats.t.ppf(1 - a.alpha / 2, p.df)
    compare = opts["compare"]
    ratio = opts["contrast"] == "ratio"
    k = len(p.data)
    pairs = []
    if compare != "none":
        require(k > 1, "Comparisons need at least two fitted curves.")
        pairs = list(combinations(range(k), 2)) if compare == "pairs" else [(0, j) for j in range(1, k)]
    data = []
    tests = []
    seen = set()
    with np.errstate(all="ignore"):
        for target_obj in todo:
            label, fn = target(p, target_obj)
            require(label.casefold() not in seen, "Use distinct names for the derived values.")
            seen.add(label.casefold())
            values = []
            report = []
            for j, t in enumerate(p.data):
                try:
                    v, g = estimate(p, j, fn)
                    se = uncertainty(p, g)
                    note = "OK" if se else "Point estimate only"
                    if target_obj["kind"] == "level" and not t.x.min() <= v <= t.x.max():
                        note = "Extrapolated"
                except (ValueError, ArithmeticError, RuntimeError) as err:
                    v = g = se = None
                    note = str(err)[:160]
                low = v - q * se if se else None
                high = v + q * se if se else None
                data.append([label, t.name, v, se, low, high, note])
                values.append((v, g))
                if se and np.isfinite([low, high]).all():
                    report.append((t.name, v, low, high))
            if len(report) >= 2:
                groups, y, l, h = zip(*report)
                a.plot(
                    label,
                    "Curve",
                    "Estimate",
                    [series(label, "error", np.arange(len(groups)), y, l, h)],
                    categories=list(groups),
                    legend=False,
                )
            for first, second in pairs:
                result = contrast(p, values, ratio, q, first, second)
                tests.append([label, p.data[second].name, p.data[first].name, *result[:-1], None, result[-1]])
    a.table("Derived values", ["Measure", "Curve", "Estimate", "SE", *ci_header(a.level), "Status"], data)
    a.note(
        "Derived intervals use the delta method with the full fitted parameter covariance. They are pointwise and reflect uncertainty in the mean curve. Blank limits indicate no usable covariance or a fixed quantity."
    )
    if any(v["kind"] == "level" for v in todo):
        a.note(
            "Percentage is measured along the model transition from its starting to its final plateau, also for decreasing curves. X remains on the input scale. Estimates beyond the observed X limits are marked."
        )
    if any(v["kind"] == "area" for v in todo):
        a.note(
            "Area integrates the fitted mean curve above zero with its sign using Simpson quadrature, without baseline subtraction."
        )
    if pairs:
        valid = [j for j, t in enumerate(tests) if t[-3] is not None]
        if valid:
            for j, val in zip(valid, adjust([tests[j][-3] for j in valid], opts["adjust"])):
                tests[j][-2] = val
        a.table(
            "Derived comparisons",
            [
                "Measure",
                "Curve",
                "Reference",
                "Ratio" if ratio else "Difference",
                "SE log ratio" if ratio else "SE",
                *ci_header(a.level),
                "p",
                "Adjusted p",
                "Status",
            ],
            tests,
        )
        a.note(
            "Contrasts use shared and unshared parameter covariance. "
            + (
                "Ratios compare positive values on the natural log scale."
                if ratio
                else "Differences subtract the reference estimate."
            )
            + " "
            + ADJUST[opts["adjust"]]
            + " adjustment over "
            + str(len(valid))
            + " estimable comparisons. Confidence limits remain pointwise."
        )
