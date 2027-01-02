"""Read project descriptors and their relationships. Observations come from CSV only."""

from __future__ import annotations

import math
import re
import zipfile

import workbook_fits
import workbook_peaks
import workbook_survival
from core import MAX_COLS, MAX_ROWS, integer, require

# Disk subcolumn order. A displayed interval can have a different convention
# from the deviations in storage. Never turn these into raw observations.
SUMMARY = {
    "y_sd": ["Mean", "SD"],
    "y_se": ["Mean", "SEM"],
    "y_cv": ["Mean", "CV"],
    "y_sd_n": ["Mean", "SD", "N"],
    "y_se_n": ["Mean", "SEM", "N"],
    "y_cv_n": ["Mean", "CV", "N"],
    "y_plus_minus": ["Mean", "Plus", "Minus"],
    "y_high_low": ["Mean", "Plus", "Minus"],
}


def text(v, default="", length=120):
    if isinstance(v, dict):
        v = v.get("text", v.get("string", v.get("value")))
    if type(v) not in (int, float, str):
        return default
    return re.sub(r"[\x00-\x1f\x7f]", " ", str(v)[:length]).strip() or default


def key(v):
    if isinstance(v, dict):
        v = v.get("uid")
    return v if isinstance(v, str) and re.fullmatch(r"[\w-]{1,128}", v) else None


def items(v):
    return v if isinstance(v, list) else []


def obj(v):
    return v if isinstance(v, dict) else {}


def number(v):
    return type(v) in (float, int) and abs(v) <= 1e100 and math.isfinite(v)


def limits(v, stop):
    """Inclusive endpoints in the zero-based descriptor, bounded before expanding."""
    match = re.fullmatch(r"(\d{1,8})(?:~(\d{1,8}))?", str(v))
    require(match is not None, "Check the workbook range descriptor.")
    a = int(match[1])
    b = int(match[2] or match[1])
    require(0 <= a <= b < stop, "A workbook range is outside the supported table size.")
    return a, b


def subcolumns(data, count):
    reps = items(data.get("replicates"))
    if reps:
        require(len(reps) <= MAX_COLS, "Too many replicate columns.")
        return [obj(r) for r in reps]
    spans = items(data.get("replicate ranges"))
    if spans or data.get("format") == "y_replicates":
        require(len(spans) <= MAX_COLS, "Too many replicate ranges.")
        n = integer(count, "Replicate count", 1, MAX_COLS) if count is not None else 0
        indexed = {}
        for span in spans:
            a, b = limits(obj(span).get("range"), MAX_COLS)
            require(not n or b < n, "A replicate range exceeds the declared width.")
            for i in range(a, b + 1):
                require(i not in indexed, "Overlapping replicate ranges.")
                indexed[i] = obj(span.get("replicate"))
        return [indexed.get(i, {}) for i in range(n or max(indexed, default=0) + 1)]
    return [{}]


def excluded_rows(sub, n):
    def is_excluded(d):
        return any(v in ("EXCLUDED", "EXCLUDE", "EXCLUDED_VALUE") for v in items(d))

    if is_excluded(sub.get("commonAttributes")):
        return range(n)
    spans = []
    for part in items(sub.get("cellAttributes")):
        if is_excluded(obj(part).get("attributes")):
            for pair in re.split(r"[,;]", str(part.get("rows"))):
                spans.append(limits(pair.strip(), MAX_ROWS))
                require(len(spans) <= MAX_ROWS, "Too many exclusion ranges.")
    if not spans:
        return ()
    high = -1
    result = set()
    for a, b in sorted(spans):
        result.update(range(max(high + 1, a), min(b + 1, n)))
        high = max(b, high)
    return result


def outline(tb, read):
    """Map named data sets to physical or generated subcolumns in import order."""
    sets = tb.get("dataSets", [])
    require(isinstance(sets, list) and len(sets) <= MAX_COLS, "Check the worksheet data sets.")
    entries = []
    for field in ("rowTitlesDataSet", "xDataSet", "xDataSetId"):
        ref = tb.get(field)
        if ref and ref not in sets and ref not in entries:
            entries.append(ref)
    entries.extend(sets)
    labels, design, literal, props = [], [], [], []
    fmt = text(tb.get("dataFormat"))
    spec = dict(format=fmt, sets=[])
    series = []
    require(
        all(key(u) == u and u for u in entries) and len(set(entries)) == len(entries),
        "Check the column identifiers.",
    )
    for u in entries:
        item = read("data/sets/" + u + ".json")
        row = u == tb.get("rowTitlesDataSet")
        x = u in (tb.get("xDataSet"), tb.get("xDataSetId")) or "DS_ATTR_X" in items(item.get("attributes"))
        fallback = "Row" if row else "X" if x else "Column " + str(len(labels) + 1)
        label = text(item.get("title"), fallback)
        rep = subcolumns(item, tb.get("replicatesCount") if u in sets and not x else None)
        require(len(labels) + len(rep) <= MAX_COLS, "Too many worksheet subcolumns.")
        indices = list(range(len(labels), len(labels) + len(rep)))
        storage = text(item.get("format"), fmt)
        if row or x:
            if ("row" if row else "x") in spec:
                spec["uncertain"] = True
            spec["row" if row else "x"] = indices
        else:
            spec["sets"].append(dict(name=label, columns=indices, index=sets.index(u), storage=storage))
        roles = SUMMARY.get(storage, []) if not (row or x) else []
        if roles and len(roles) != len(rep):
            spec["uncertain"] = True
        obs = not (x or row) and tb.get("format") not in {"multivariable", "view", "contingency"}
        for j, sub in enumerate(rep):
            suffix = roles[j] if j < len(roles) else text(sub.get("title"), str(j + 1))
            if sub.get("@class") == "SeriesReplicate":
                start = sub.get("startValue")
                delta = sub.get("interval")
                if number(start) and number(delta):
                    series.append((len(labels), start, delta))
                else:
                    spec["uncertain"] = True
            props.append(sub)
            labels.append(label if len(rep) == 1 else label[:90] + " · " + suffix)
            design.append((label, suffix) if obs else None)
            literal.append(
                row
                or item.get("currentType") in ("label", "categorical")
                or sub.get("valueType") in ("text", "string")
            )
    return spec, labels, design, literal, props, series


def shift(spec):
    """The row-title field can be present in metadata but absent from CSV."""
    spec.pop("row", None)
    if "x" in spec:
        spec["x"] = [c - 1 for c in spec["x"]]
    for group in spec["sets"]:
        group["columns"] = [c - 1 for c in group["columns"]]


def refs(group, limit):
    v = items(group)
    require(len(v) <= limit, "Choose a project with fewer linked entries.")
    return [key(k) for k in v]


def fields(value, maximum, chars):
    """Return inert path/value pairs. Do not copy expressions into executable options."""
    dumped = []
    nodes = 0

    def visit(data, route):
        nonlocal chars, nodes
        nodes += 1
        if nodes > maximum * 5 + 500 or len(route) > 24 or len(dumped) >= maximum or chars < 1:
            return False
        if isinstance(data, dict):
            label = text(obj(obj(data.get("id")).get("col")).get("title"))
            if label and route and re.fullmatch("[0-9a-fA-F-]{20,}", route[-1]):
                route = [*route[:-1], label]
            for k, v in data.items():
                if k in {"@class", "$id", "uid", "tip", "description"}:
                    continue
                if not visit(v, [*route, text(k, "?", 120)]):
                    return False
        elif isinstance(data, list):
            for i, v in enumerate(data):
                if not visit(v, [*route, str(i + 1)]):
                    return False
        elif data is not None:
            path = " / ".join(route)[:720] or "Value"
            v = (
                data
                if number(data)
                else ("Yes" if data else "No") if isinstance(data, bool) else text(data, "", 720)
            )
            dumped.append([path, v])
            chars -= len(path) + len(str(v))
            if isinstance(data, str) and len(data) > 720:
                return False
        return True

    complete = visit(value, [])
    return dumped, not complete


def native(kind, p, r):
    """Offer narrowly mapped settings for explicit review, never run file instructions."""
    design = text(p.get("experimentalDesign"))
    options = obj(p.get("options"))
    calc = obj(p.get("calc"))
    alpha = options.get("significanceLevel")
    confidence = {}
    if alpha is not None:
        if not number(alpha) or not 1e-5 <= alpha <= 0.5:
            return
        confidence = {"confidence": 1 - alpha}
    if kind == "NONLINEAR_REGRESSION":
        return workbook_fits.proposal(p, r)
    if kind == "T_TESTS_AND_NONPARAMETRIC":
        if (
            options.get("pValueTailType") != "P_VALUE_TWO_TAILED"
            or type(options.get("swapDirection")) is not bool
        ):
            return
        method = {
            "WELCH_T_TEST": "welch",
            "UNPAIRED_T_TEST": "student",
            "PAIRED_T_TEST": "paired",
            "MANN_WHITNEY_TEST": "mann_whitney",
            "WILCOXON_TEST": "wilcoxon",
        }.get(design)
        if method:
            settings = dict(alternative="two-sided")
            if method in {"welch", "student", "paired"}:
                settings.update(confidence)
            return dict(
                method=method,
                options=settings,
                reverse=options["swapDirection"],
                scope="Two-sided comparison. Check sample order, pairing and confidence level.",
            )
    if kind == "ONE_WAY_ANOVA" and design == "ORDINARY_ANOVA":
        pairs = obj(p.get("postTests"))
        all_pairs = obj(obj(pairs.get("pairwiseTests")).get("pairwiseDesign")).get("type") == "ALL_VS_ALL"
        correction = obj(obj(r.get("ordinaryAnovaModel")).get("multipleComparisons")).get("method")
        tukey = all_pairs and pairs.get("type") == "PAIRWISE_TESTS" and correction == "Tukey"
        return dict(
            method="anova",
            options=dict(posthoc="tukey" if tukey else "none", **confidence),
            scope="Independent groups. "
            + ("Tukey comparisons for all pairs." if tukey else "Omnibus test only."),
        )
    if kind == "TWO_WAY_ANOVA" and design == "ORDINARY_ANOVA":
        return dict(
            method="factorial",
            options={"contrastSet": "none", "modelTerms": "all", "ssType": 2},
            shape="factorial",
            scope="Independent observations with interaction. Check sums of squares and balance. Post tests stay in the saved results.",
        )
    if kind == "NORMALITY_TESTS":
        raw, log = calc.get("testforNormality"), calc.get("testforLognormality")
        if type(raw) is bool and type(log) is bool and raw != log:
            return dict(
                method="normality",
                options=dict(scale="raw" if raw else "log"),
                scope="Column tests on "
                + ("raw" if raw else "log")
                + " values. The test selection depends on sample size.",
            )
    if kind == "AREA_UNDER_CURVE":
        base = obj(calc.get("baseline"))
        if base.get("useSpecificValue") is True and number(base.get("value")):
            return dict(
                method="auc",
                options=dict(baseline=base["value"]),
                scope="Trapezoid areas with a fixed baseline. Peak filters stay in the saved results.",
            )
    if kind == "SURVIVAL":
        return workbook_survival.proposal(p, r)


def project(document, paths, read, meta, tables, sheet_ids, collect, notes, *, drawings=None):
    """Inventory graph → data and layout → graph edges even when some inputs are missing."""
    sheets = obj(document.get("sheets"))
    attributes = obj(document.get("sheetAttributesMap"))
    analysis_ids = refs(sheets.get("analyses"), 1024)
    graph_ids = refs(sheets.get("graphs"), 2048)
    layout_ids = refs(sheets.get("layouts"), 512)
    output = dict(analyses=[], graphs=[], layouts=[])
    if collect is None:
        collect = []
    require(
        isinstance(collect, list)
        and len(collect) <= 24
        and all(type(i) == int and i in range(len(analysis_ids)) for i in collect),
        "Choose up to 24 analysis indices.",
    )
    if not (analysis_ids or graph_ids or layout_ids):
        return output
    by_id = {u: i for i, u in enumerate(sheet_ids)}
    graph_index = {u: i for i, u in enumerate(graph_ids) if u}
    by_set = {}
    result_owners = set()
    total = 0
    for i, (tb, _) in enumerate(tables):
        for j, u in enumerate(refs(tb.get("dataSets"), MAX_COLS)):
            if u:
                by_set[u] = (i, j) if u not in by_set else None
    broken = 0
    reported = 0
    remaining = 1200000

    def load(path):
        nonlocal broken
        if path not in paths:
            return {}
        try:
            return read(path)
        except (ValueError, RecursionError, RuntimeError, zipfile.BadZipFile):
            broken += 1
            return {}

    def basic(tag, u, i):
        s = load(tag + "s/" + u + "/sheet.json") if u else {}
        known = obj(attributes.get(u))
        return s, dict(
            title=text(s.get("title"), text(known.get("title"), tag.capitalize() + " " + str(i + 1)))
        )

    def inputs(s, entry):
        nonlocal total
        unknown = 0
        grouped = {}
        for u in refs(s.get("inputDataSets"), 4096):
            source = by_set.get(u)
            if source:
                sheet, pi = source
                grouped.setdefault(sheet, []).append(pi)
            else:
                unknown += 1
        for u in refs(s.get("inputSheets"), 256):
            if u in by_id:
                grouped.setdefault(by_id[u], [])
            else:
                unknown += 1
        total += len(grouped) + sum(map(len, grouped.values())) + unknown
        require(total <= 50000, "Choose a project with fewer cross-references.")
        entry["inputs"] = [dict(sheet=sheet, sets=indices) for sheet, indices in grouped.items()]
        entry["unresolved"] = unknown

    for i, u in enumerate(analysis_ids):
        prefix = f"analyses/{u}/"
        s = load(prefix + "sheet.json") if u else {}
        entry = dict(
            title=text(s.get("title"), text(obj(attributes.get(u)).get("title"), "Analysis " + str(i + 1))),
            kind=text(s.get("analysisClass"), "Analysis"),
            calculated=s.get("isCalculated") is True,
            views=[],
        )
        inputs(s, entry)
        declared = items(s.get("resultSheets"))
        require(len(declared) <= 512, "Too many linked results.")
        total += len(declared)
        require(total <= 50000, "Choose a project with fewer cross-references.")
        for j, v in enumerate(declared):
            vkey = key(v)
            detail = load(prefix + "result_sheets/" + vkey + ".json") if vkey and u else {}
            sheet = by_id.get(key(detail.get("dataSheet")))
            name = text(obj(v).get("title"), text(detail.get("name"), "Results " + str(j + 1)))
            entry["views"].append(dict(name=name, sheet=sheet, internal=detail.get("isInternal") is True))
            if sheet is not None and meta[sheet]["result"]:
                if sheet in result_owners:
                    meta[sheet].pop("analysis", None)
                    meta[sheet].pop("view", None)
                else:
                    meta[sheet].update(analysis=i, view=name)
                    result_owners.add(sheet)
        params = obj(load(prefix + "parameters.json").get("content")) if u else {}
        saved = obj(load(prefix + "results.json").get("content")) if u else {}
        entry["records"] = bool(params or saved)
        status = text(obj(saved.get("status")).get("error"))
        if status:
            entry["status"] = status
        equation = obj(obj(params.get("model")).get("equation"))
        entry["model"] = text(params.get("experimentalDesign"), text(equation.get("name")))
        totals = None
        if entry["kind"] == "SURVIVAL":
            linked = refs(s.get("inputDataSets"), 4096)
            totals = workbook_survival.summary(saved, linked)
            recipe = workbook_survival.proposal(params, saved, len(linked))
            if (
                recipe
                and "codes" in recipe
                and (not totals or not entry["calculated"] or s.get("isAllDataAnalyzed") is not True)
            ):
                recipe = None
        elif entry["kind"] == "AREA_UNDER_CURVE":
            # Never rerun a partial selection against the entire worksheet.
            recipe = None
            if (
                s.get("isCalculated", True) is True
                and s.get("isAllDataAnalyzed", True) is True
                and workbook_peaks.supported_input(entry, meta)
            ):
                if entry["calculated"] and len(entry["inputs"][0]["sets"]) <= 13:
                    recipe = workbook_peaks.proposal(params)
                if not recipe:
                    recipe = native(entry["kind"], params, saved)
                    if recipe and "peak" in obj(params.get("calc")):
                        recipe["totalsOnly"] = True
        else:
            recipe = native(entry["kind"], params, saved)
        if (
            recipe
            and not entry["unresolved"]
            and (recipe["method"] != "fit_series" or workbook_fits.supported_input(entry, meta))
        ):
            entry["proposal"] = recipe
            if totals:
                scale = workbook_survival.display(s, params, entry, meta, totals)
                if scale:
                    entry["survivalScale"] = scale
        if i in collect:
            settings, trim1 = fields(params, 600, min(60000, remaining))
            remaining -= sum(len(row[0]) + len(str(row[1])) for row in settings)
            results, trim2 = fields(saved, 3600, min(280000, remaining))
            remaining -= sum(len(row[0]) + len(str(row[1])) for row in results)
            entry["record"] = dict(settings=settings, results=results, limited=trim1 or trim2)
            if totals:
                entry["record"]["eventResults"] = totals
            if trim1 or trim2:
                reported += 1
            if entry.get("proposal", {}).get("method") == "peak_area":
                summaries = workbook_peaks.summary(saved, refs(s.get("inputDataSets"), 4096))
                if summaries:
                    entry["record"]["peakResults"] = summaries
            if entry.get("proposal", {}).get("method") == "fit_series":
                estimates_by_curve = workbook_fits.estimates(
                    params, saved, refs(s.get("inputDataSets"), 4096)
                )
                if estimates_by_curve:
                    entry["record"]["curveResults"] = estimates_by_curve
        output["analyses"].append(entry)
    for i, u in enumerate(graph_ids):
        s, entry = basic("graph", u, i)
        inputs(s, entry)
        fit = workbook_fits.linked_fit(entry, output["analyses"], meta)
        if fit is None:
            fit = workbook_survival.linked(entry, output["analyses"], meta)
        if fit is not None:
            entry["refitAnalysis"] = fit
        output["graphs"].append(entry)
    for i, u in enumerate(layout_ids):
        s, entry = basic("layout", u, i)
        links = refs(s.get("linkedGraphSheets"), 512)
        total += len(links)
        require(total <= 50000, "Choose a project with fewer cross-references.")
        entry["graphs"] = [graph_index.get(k) for k in links]
        output["layouts"].append(entry)
    if drawings is not None and (graph_ids or layout_ids):
        import workbook_drawing

        workbook_drawing.recover(drawings, output, graph_ids, layout_ids, notes)
    if broken:
        notes.append(f"Skipped {broken} unreadable project descriptor(s).")
    if reported:
        notes.append(
            f"Limited {reported} large analysis record(s). Full records remain in the original file."
        )
    if graph_ids or layout_ids:
        notes.append(
            "Graph titles, data links and layout membership are available. Check rebuilt graphs against the original. Not all formatting carries over."
        )
    if analysis_ids:
        notes.append("Saved results are snapshots. Review methods and settings before calculating again.")
    return output
