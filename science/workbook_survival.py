"""Rebuild complete, unambiguous survival data links in a project.

Recorded numbers are a comparison target only. The caller must explicitly
choose a new calculation from the time and group-status columns.
"""

from __future__ import annotations

from workbook_fits import obj, number, ref


def inputs(p):
    data = obj(p.get("data"))
    event = data.get("eventCode")
    censor = data.get("censorCode")
    if all(number(x) and abs(x) <= 1000000 and x == int(x) for x in [event, censor]) and event != censor:
        return int(event), int(censor)


def summary(saved, linked):
    """Match complete summaries by input data-set ID, never by title or list order."""
    rows = obj(saved.get("dataSummary"))
    if not (
        1 <= len(linked) <= 20 and len(rows) == len(linked) and all(linked) and len(set(linked)) == len(linked)
    ):
        return
    out = [None] * len(linked)
    for row in rows.values():
        u = ref(obj(row).get("id"))
        if u not in linked or out[linked.index(u)] is not None:
            return
        v = obj(obj(row).get("value"))
        ec = v.get("eventCount")
        cc = v.get("censoredCount")
        if not (
            all(type(k) is int and 0 <= k <= 100000 for k in [ec, cc])
            and ec + cc
            and type(v.get("impossibleDataRowCount")) is int
            and v["impossibleDataRowCount"] == 0
        ):
            return
        median = v.get("medianSurvival")
        result = dict(events=ec, censored=cc)
        if number(median) and median >= 0:
            result["median"] = median
        out[linked.index(u)] = result
    return out


def proposal(p, saved, count=0):
    codes = inputs(p)
    if not codes:
        return
    event, censor = codes
    cfg = obj(p.get("calc"))
    graph = obj(p.get("graph"))
    standard = codes == (1, 0)
    # A custom code needs a complete calculation. In particular, never infer
    # a competing-risks design from arbitrary numbers in status columns.
    if not standard and not (
        count
        and obj(saved.get("status")).get("error") == "VALID"
        and set(obj(p.get("data"))) == {"eventCode", "censorCode"}
    ):
        return
    options = dict(censorTicks=graph.get("showCensoredSubjects") is not False)
    first = "twoGroupsLogrankTest" if count == 2 else "logrankTest"
    second = "twoGroupsGehanBreslowWilcoxonTest" if count == 2 else "gehanBreslowWilcoxonTest"
    if count >= 2 and cfg.get(second) is True:
        if cfg.get(first) is True:
            options["scoreWeights"] = "standard"
        elif cfg.get(first) is False:
            options["weighting"] = "gb"
    scope = f"Time and status by group. {event} = event, {censor} = censored."
    if not standard:
        scope += " The linked Events sheet uses 1 for an event and 0 for censoring."
    if options.get("scoreWeights"):
        scope += " Compare log-rank and Gehan–Breslow results. Saved p values use the unadjusted columns."
    scope += " Review group tests and interval settings."
    result = dict(method="survival", options=options, shape="survival", scope=scope)
    if not standard:
        result["codes"] = dict(eventCode=event, censorCode=censor)
    return result


def display(s, p, a, meta, totals):
    """Restrict graph replacement to the ordinary single-column staircase."""
    if not (
        s.get("isAllDataAnalyzed") is True
        and a["calculated"]
        and totals
        and a.get("status") == "VALID"
        and a.get("proposal", {}).get("method") == "survival"
        and len(a["inputs"]) == 1
    ):
        return
    source = a["inputs"][0]
    m = meta[source["sheet"]]
    if (
        m["result"]
        or m["kind"] != "survival"
        or m["format"] not in ("", "y_single")
        or len(source["sets"]) != len(totals)
    ):
        return
    cfg = obj(p.get("calc"))
    graph = obj(p.get("graph"))
    if (
        set(obj(p.get("data"))) != {"eventCode", "censorCode"}
        or cfg.get("tabulate") != "EVENT"
        or graph.get("errorBars") != "NONE"
        or type(graph.get("showCensoredSubjects")) is not bool
    ):
        return
    if cfg.get("probabilityAs") == "PERCENTAGE":
        return 100
    if cfg.get("probabilityAs") == "FRACTION":
        return 1


def linked(graph, analyses, meta):
    if graph["unresolved"] or len(graph["inputs"]) != 1:
        return
    v = graph["inputs"][0]
    m = meta[v["sheet"]]
    index = m.get("analysis")
    if (
        not m["result"]
        or m["format"] not in ("", "y_single")
        or index is None
        or m.get("view", "").casefold() != "survival proportions"
    ):
        return
    a = analyses[index]
    if not a.get("survivalScale") or v["sets"] != list(range(len(a["inputs"][0]["sets"]))):
        return
    if any(row["sheet"] == v["sheet"] and not row["internal"] for row in a["views"]):
        return index
