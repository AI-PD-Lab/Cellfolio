"""Recognize complete, independent numeric curve designs in workbook metadata.

Use only literal identifiers for known models and structure-based result checks.
The native fitting engine receives a built-in model name, never a file expression.
"""

from __future__ import annotations

import math
import re


# Definition, native model and source parameter names in native parameter order.
SIGNATURES = {
    "Y=YIntercept+Slope*X": ("line", ("YIntercept", "Slope")),
    "Y=Slope*X+YIntercept": ("line", ("YIntercept", "Slope")),
    "Y=Intercept+Slope*X": ("line", ("Intercept", "Slope")),
    "Y=Slope*X+Intercept": ("line", ("Intercept", "Slope")),
    "Y=Slope*X": ("proportional", ("Slope",)),
    "Y=A+B*X+C*X^2": ("quadratic", ("A", "B", "C")),
    "Y=Vmax*X/(Km+X)": ("saturation", ("Vmax", "Km")),
    "Y=(Y0-Plateau)*exp(-K*X)+Plateau": ("exp_decay", ("Y0", "Plateau", "K")),
    "Y=Plateau+(Y0-Plateau)*exp(-K*X)": ("exp_decay", ("Y0", "Plateau", "K")),
    "Y=Y0+(Plateau-Y0)*(1-exp(-K*X))": ("exp_rise", ("Y0", "Plateau", "K")),
    "Y=Plateau*(1-exp(-K*X))": ("exp_zero", ("Plateau", "K")),
    "Y=Y0*exp(K*X)": ("exponential", ("Y0", "K")),
}
for midpoint in ("IC50", "EC50"):
    SIGNATURES[f"Y=Bottom+(Top-Bottom)/(1+({midpoint}/X)^HillSlope)"] = (
        "hill4",
        ("Bottom", "Top", midpoint, "HillSlope"),
    )
    SIGNATURES[f"Y=Bottom+(Top-Bottom)/(1+10^((Log{midpoint}-X)*HillSlope))"] = (
        "logdose",
        ("Bottom", "Top", "Log" + midpoint, "HillSlope"),
    )


def obj(v):
    return v if isinstance(v, dict) else {}


def number(v):
    return type(v) in (int, float) and abs(v) <= 1e100 and math.isfinite(v)


def mapping(params):
    model = obj(params.get("model"))
    equation = obj(model.get("equation"))
    definition = equation.get("definition")
    supplied = equation.get("parameters")
    if not isinstance(definition, str) or len(definition) > 256:
        return
    if re.search(r"\w[ \t\r\n]+\w", definition):
        return
    signature = SIGNATURES.get(re.sub(r"[ \t\r\n]+", "", definition))
    if not signature:
        return
    code, order = signature
    if not (isinstance(supplied, list) and len(supplied) == len(order) and all(k in supplied for k in order)):
        return
    if (
        model.get("constraints") != {}
        or equation.get("defaultConstraints", {}) != {}
        or equation.get("intermediateVariables", []) != []
        or any(k not in {"equation", "initialValues", "constraints"} for k in model)
    ):
        return
    starting = model.get("initialValues", {})
    if not isinstance(starting, dict):
        return
    for name, values in starting.items():
        if not (
            name in order
            and isinstance(values, list)
            and len(values) <= 16
            and all(obj(v).get("isAuto") is True for v in values)
        ):
            return
    data = obj(params.get("data"))
    bounds = obj(data.get("range"))
    settings = obj(params.get("method"))
    if (
        data.get("handleReplicatesAs") != "INDIVIDUAL"
        or any(obj(bounds.get(k)).get("enabled") is not False for k in ("minX", "maxX"))
        or set(data) - {"handleReplicatesAs", "range"}
        or set(settings) - {"fittingMethod", "weighting", "outliers", "convergence"}
        or settings.get("fittingMethod") != "LS"
        or obj(settings.get("weighting")).get("type") != "NO_WEIGHTING"
        or obj(settings.get("outliers")).get("method") != "DO_NOT_HANDLE"
        or obj(params.get("modelComparison")).get("type") != "NO_COMPARISON"
        or obj(params.get("interpolation")).get("enabled") is not False
    ):
        return
    return code, order


def proposal(p, saved):
    matched = mapping(p)
    if not matched:
        return
    model, order = matched
    level = obj(p.get("confidence")).get("confidenceLevel", 95)
    if not (number(level) and 50 <= level <= 99.999):
        return
    scope = "Independent, unweighted least squares on the individual values. Each curve has its own residual variance. Check that replicates are independent."
    if model in ("hill4", "logdose"):
        scope += " The native slope is positive. For a negative saved slope, the two plateaus swap and the slope changes sign."
    scope += " Check the point estimates below. Native starts and intervals may differ."
    if obj(saved.get("status")).get("warning"):
        scope += " Review the warnings in the saved results."
    return dict(
        method="fit_series",
        options=dict(
            equation=model,
            curveObservations="values",
            curveWeights="equal",
            curveLoss="linear",
            confidence=level / 100,
            band="none",
        ),
        scope=scope,
    )


def singleton(raw):
    """Only take one unambiguous value. Never match a label by display position."""
    if isinstance(raw, dict) and len(raw) == 1:
        return obj(next(iter(raw.values()))).get("value")


def ref(v):
    uid = obj(obj(v).get("col")).get("uid")
    return uid if isinstance(uid, str) and 1 <= len(uid) <= 128 else None


def estimates(params, results, linked):
    """Join saved models by the original data-set UID. Do not rely on JSON order."""
    matched = mapping(params)
    if not matched or not 1 <= len(linked) <= 16 or not all(linked) or len(set(linked)) != len(linked):
        return
    model, order = matched
    out = [None] * len(linked)
    models = obj(results.get("models"))
    if len(models) != len(linked):
        return
    for entry in models.values():
        u = ref(obj(entry).get("id"))
        if u not in linked or out[linked.index(u)] is not None:
            return
        values = obj(obj(entry).get("value"))
        if values.get("status") != "COMPLETED":
            return
        coefficients = obj(values.get("parameters"))
        numbers = [obj(singleton(coefficients.get(name))).get("estimate") for name in order]
        if not all(number(v) for v in numbers):
            return
        flip = model in ("hill4", "logdose") and numbers[-1] < 0
        if flip:
            numbers[0], numbers[1] = numbers[1], numbers[0]
            numbers[-1] *= -1
        stats = obj(values.get("goodnessOfFit"))
        measures = {
            "df": stats.get("df"),
            "R²": singleton(stats.get("r2")),
            "RSS": singleton(stats.get("ss")),
            "Residual scale": stats.get("syx"),
        }
        out[linked.index(u)] = dict(
            estimates=numbers, reversed=flip, summary={k: v for k, v in measures.items() if number(v)}
        )
    return out


def supported_input(entry, meta):
    if entry["unresolved"] or len(entry["inputs"]) != 1:
        return False
    source = entry["inputs"][0]
    info = meta[source["sheet"]]
    return (
        not info["result"]
        and info["kind"] == "xy"
        and info["format"] in ("", "y_single", "y_replicates")
        and 1 <= len(source["sets"]) <= 16
        and len(set(source["sets"])) == len(source["sets"])
    )


def linked_fit(graph, analyses, meta):
    """Only offer to redraw a complete graph from the same raw series in order."""
    if graph["unresolved"] or len(graph["inputs"]) != 2:
        return
    source, result = sorted(graph["inputs"], key=lambda d: meta[d["sheet"]]["result"])
    m = meta[result["sheet"]]
    ref = m.get("analysis")
    if not m["result"] or ref is None or m.get("view", "").lower() not in ("curve", "curves"):
        return
    a = analyses[ref]
    if (
        a.get("proposal", {}).get("method") != "fit_series"
        or a.get("status", "VALID") != "VALID"
        or a["inputs"] != [source]
        or result["sets"] != list(range(len(source["sets"])))
        or not any(v["sheet"] == result["sheet"] and not v["internal"] for v in a["views"])
    ):
        return
    return ref
