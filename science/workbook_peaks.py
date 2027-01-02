"""Translate a bounded set of saved area settings without running source expressions."""

import math


def obj(v):
    return v if isinstance(v, dict) else {}


def number(x):
    return type(x) in (float, int) and abs(x) <= 1e100 and math.isfinite(x)


def count(x):
    return type(x) is int and 0 <= x <= 100000


def proposal(p):
    calc = obj(p.get("calc"))
    if set(calc) - {"baseline", "peak"} or any(k not in {"calc", "output"} for k in p):
        return
    base = obj(calc.get("baseline"))
    if set(base) - {"useSpecificValue", "value", "firstRowsMeanCount", "lastRowsMeanCount"}:
        return
    if base.get("useSpecificValue") is True and number(base.get("value")):
        options = dict(peakBase="constant", baseline=base["value"])
        description = "Fixed horizontal baseline."
    elif base.get("useSpecificValue") is False:
        first, last = base.get("firstRowsMeanCount"), base.get("lastRowsMeanCount")
        if not (count(first) and count(last) and 1 <= first + last <= 100000):
            return
        options = dict(peakBase="edgeMean", peakFirst=first, peakLast=last)
        description = f"Horizontal baseline from the first {first} and last {last} readings together."
    else:
        return
    filters = obj(calc.get("peak"))
    height = obj(filters.get("height"))
    width = obj(filters.get("width"))
    positive = filters.get("calcPositivePeaksOnly")
    narrow = width.get("ignoreNarrowPeak")
    percentage = height.get("minimumAmplitudePercentage")
    if (
        set(filters) - {"height", "width", "calcPositivePeaksOnly"}
        or set(height) - {"definePeakByAmplitudePercentage", "minimumAmplitudePercentage"}
        or set(width) - {"ignoreNarrowPeak", "adjacentPointCount"}
        or type(positive) is not bool
        or type(narrow) is not bool
        or height.get("definePeakByAmplitudePercentage") is not True
        or not number(percentage)
        or not 0 <= percentage <= 100
    ):
        return
    samples = width.get("adjacentPointCount") if narrow else 1
    if not count(samples) or samples < 1:
        return
    options.update(
        peakSide="high" if positive else "both",
        peakRelative=True,
        peakReference="range",
        peakMinimum=percentage,
        peakPoints=samples,
        peakWidth=0,
        peakInclude=True,
        peakOverlay=True,
    )
    side = "Above baseline only" if positive else "Above and below baseline"
    return dict(
        method="peak_area",
        options=options,
        scope=f"{description} {side}. Keep regions at least {percentage:g}% of each signal’s range with at least {samples} nonbaseline reading(s). Check crossings and partial ends.",
    )


def supported_input(entry, meta):
    if entry["unresolved"] or len(entry["inputs"]) != 1:
        return False
    source = entry["inputs"][0]
    info = meta[source["sheet"]]
    return (
        not info["result"]
        and info["kind"] == "xy"
        and info["format"] in ("", "y_single")
        and 1 <= len(source["sets"]) <= 31
        and len(source["sets"]) == len(set(source["sets"]))
    )


def _peaks(source, n):
    if n == 0 and not source:
        return []
    if not isinstance(source, dict) or len(source) != n or len(source) > 128:
        return
    peaks = []
    for spec in source.values():
        t = obj(spec)
        if not all(number(t.get(k)) for k in ("firstX", "lastX", "peakX", "peakY", "area")):
            return
        if not t["firstX"] <= t["peakX"] <= t["lastX"] or t["firstX"] == t["lastX"]:
            return
        peaks.append(
            {
                k: t[k]
                for k in ("firstX", "lastX", "peakX", "peakY", "area", "areaPercentage")
                if number(t.get(k))
            }
        )
    peaks.sort(key=lambda t: t["firstX"])
    if any(a["lastX"] > b["firstX"] for a, b in zip(peaks, peaks[1:])):
        return
    return peaks


def summary(saved, linked):
    """Align values by data-set UID only. Do not trust display names or serialized order."""
    samples = obj(saved.get("samples"))
    if (
        len(samples) != len(linked)
        or not 1 <= len(linked) <= 13
        or len(set(linked)) != len(linked)
        or not all(linked)
    ):
        return
    mapping = {}
    remaining = 256
    for sample in samples.values():
        uid = obj(obj(obj(sample).get("id")).get("col")).get("uid")
        value = obj(obj(sample).get("value"))
        if not isinstance(uid, str) or uid not in linked or uid in mapping or value.get("status") != "VALID":
            return
        main = obj(value.get("summary"))
        info = {
            k: main[k] for k in ("baseline", "totalArea", "totalPeakArea", "netArea") if number(main.get(k))
        }
        n = main.get("peakCount")
        if count(n):
            info["peakCount"] = n
            if n <= remaining:
                values = _peaks(value.get("peaks"), n)
                if values is not None:
                    info["peaks"] = values
                    remaining -= n
        mapping[uid] = info
    return [mapping[u] for u in linked]
