"""Run one recipe independently on subsets and preserve linked graph data."""

import math
from collections import Counter
from core import MAX_CELLS, MAX_OUTPUT, adjust, missing, require, rows_to_table

# These methods emit ordinary Cartesian plots or numeric tables. Simulations,
# global estimators, matrix layouts and models with cross-group designs are separate.
METHODS = frozenset(
    """xy replicates before_after meanbar dotplot boxplot violin bars bubble intervals volcano qq beeswarm raincloud long_groups grouped_values paired_values density_plot ridge hist cumulative nested_scatter paired_change dumbbell waterfall gantt floating candles butterfly tornado summary_columns error_xy quantile_band stack_area rank vector_field residuals_plot sequence_plot replicates_long combo dual_axis describe row_summary outliers auc esd rout auc_replicates normality distribution compare_distributions fit_distribution test_distribution variance repeated friedman kruskal brown_forsythe welch_anova anova summary_anova anova_long planned_trend contrasts one_sample paired student welch sign signed_rank wilcoxon mann_whitney permutation bootstrap multi_t equivalence ratio_test trimmed_t variance_ratio summary_t t_long partial_corr repeated_corr robust logistic polynomial multiple weighted linear deming spline contingency proportions two_proportions roc bland_altman concordance passing_bablok peak_area peak_find spectrum lag_correlation""".split()
)
WIDE = frozenset(
    "xy cumulative qq density_plot hist distribution normality linear deming robust polynomial spline".split()
)
PAIRS = frozenset(
    "student paired welch sign wilcoxon mann_whitney anova repeated friedman kruskal brown_forsythe welch_anova anova_long t_long equivalence trimmed_t".split()
)
ADJUST = {
    "none": "Separate panels",
    "holm": "Holm",
    "bonferroni": "Bonferroni",
    "fdr_bh": "Benjamini–Hochberg",
    "fdr_by": "Benjamini–Yekutieli",
}
LIMIT = 36


def guide(key):
    return {
        "wide": key in WIDE,
        "adjust": ADJUST if key in PAIRS else {"none": ADJUST["none"]},
        "maxPanels": LIMIT,
        "usage": "Set options.facet.by to one or two heading names or zero-based column indices. Keep these out of options.columns. The first field defines rows and the second columns. One field wraps. Use order input, ascending or descending. Missing grouping labels are omitted by default. Set missing to panel or error. For wide methods use series:true instead of by to split selected measurements. Adjust applies only to unadjusted comparison brackets across all panels. Other statistics and source tables remain panel-specific.",
        "example": {"by": ["Condition"], "order": "input", "missing": "omit"},
    }


def sample():
    rows = []
    for i, environment in enumerate(["Shade", "Light"]):
        for j, site in enumerate(["North", "Center", "South"]):
            for t in range(8):
                rows.append(
                    [
                        environment,
                        site,
                        t,
                        round(
                            (12 + j * 4 + i * 8) * (1 - math.exp(-0.45 * t)) + 0.7 * math.sin(1.7 * t + j), 2
                        ),
                        round(
                            (10 + j * 3 + i * 5) * (1 - math.exp(-0.33 * t)) + 0.6 * math.cos(1.5 * t + j), 2
                        ),
                    ]
                )
    return dict(headers=["Condition", "Site", "Time (d)", "Line A", "Line B"], rows=rows)


def index(headers, key):
    if isinstance(key, str) and key in headers:
        return headers.index(key)
    require(
        type(key) is int and key in range(len(headers)),
        "Choose existing columns for both panel labels and measurements.",
    )
    return key


def value_key(value):
    # Distinguish missing labels, numeric values and text. Integers and their
    # floating-point equivalents belong to the same numerical level.
    if missing(value):
        return 2, ""
    if type(value) in (float, int):
        require(math.isfinite(value), "Grouping values must be finite.")
        return 0, value
    require(len(value) <= 120, "Use at most 120 characters per panel label.")
    return 1, value


def shown(pair):
    t, v = pair
    if t == 2:
        return "(missing)"
    if t == 1:
        return v
    return str(int(v)) if int(v) == v else str(v)


def split(key, data, options, fac):
    headers, rows = data["headers"], data["rows"]
    order = fac.get("order", "input")
    blank = fac.get("missing", "omit")
    series = fac.get("series", False)
    require(order in ("input", "ascending", "descending"), "Choose input, ascending or descending panel order.")
    require(blank in ("omit", "panel", "error"), "Choose omit, panel or error for missing labels.")
    require(type(series) is bool, "Choose whether to split columns.")
    by = fac.get("by", [])
    require(
        isinstance(by, list) and ((series and not by) or (not series and 1 <= len(by) <= 2)),
        "Choose one or two grouping fields, or use series alone.",
    )
    indexes = [index(headers, k) for k in by]
    require(len(set(indexes)) == len(indexes), "Choose two different grouping fields.")
    cols = options.get("columns", [i for i in range(len(headers)) if i not in indexes])
    require(isinstance(cols, list) and 1 <= len(cols) <= len(headers), "Choose measurement columns to plot.")
    selected = [index(headers, k) for k in cols]
    require(not set(indexes).intersection(selected), "Remove grouping fields from the measurement columns.")
    require(len(set(selected)) == len(selected), "Select each measurement column once.")
    names = [headers[i] for i in indexes]
    panels = {}
    levels = [{} for _ in by]
    skipped = 0
    if series:
        require(key in WIDE, "This method needs grouping fields to split into panels.")
        first = 1 if key in ("xy", "linear", "robust", "polynomial", "deming", "spline", "qq") else 0
        require(
            first + 1 <= len(selected) <= first + LIMIT,
            "Choose up to 36 measurement columns, plus X if required.",
        )
        names = ["Series"]
        levels = [{}]
        for j in selected[first:]:
            label = value_key(headers[j])
            levels[0][label] = None
            panels[(label,)] = (rows, selected[:first] + [j])
    else:
        for i, row in enumerate(rows):
            group = tuple(value_key(row[j]) for j in indexes)
            if any(k[0] == 2 for k in group):
                require(blank != "error", f"Missing panel label in row {i + 1}.")
                if blank == "omit":
                    skipped += 1
                    continue
            for values, label in zip(levels, group):
                values[label] = None
            if group not in panels:
                require(len(panels) < LIMIT, "Use up to 36 panels. Choose a grouping column with fewer levels.")
                panels[group] = ([], selected)
            panels[group][0].append(row)
    require(panels, "No observations have usable panel labels.")
    axes = []
    for values in levels:
        items = list(values)
        if order != "input":
            items.sort(
                key=lambda t: (t[0], t[1].casefold() if t[0] == 1 else t[1]), reverse=order == "descending"
            )
        labels = [shown(v) for v in items]
        require(
            len(set(labels)) == len(labels),
            "Two panel labels display identically. Use a single type per grouping column or rename the missing category.",
        )
        axes.append({k: i for i, k in enumerate(items)})
    require(math.prod(map(len, axes)) <= LIMIT, "Use a row-by-column grid of 36 positions or fewer.")
    specifications = []
    for group, (part, columns) in panels.items():
        labels = list(map(shown, group))
        pos = [axis[v] for axis, v in zip(axes, group)]
        specifications.append(dict(pos=pos, labels=labels, rows=part, columns=columns))
    specifications.sort(key=lambda p: p["pos"])
    return names, selected, skipped, specifications


def combined_tables(names, outputs, series):
    pools = {}
    for spec, result in outputs:
        used = Counter()
        for table in result["tables"]:
            title = table["name"]
            if series:
                # The panel field already identifies this Y variable.
                variable = spec["labels"][0]
                if (
                    variable in table["headers"]
                    and "Measurement"
                    not in table["headers"][: table["headers"].index(variable)]
                    + table["headers"][table["headers"].index(variable) + 1 :]
                ):
                    table = dict(
                        table, headers=["Measurement" if k == variable else k for k in table["headers"]]
                    )
                if title.startswith(variable + " "):
                    title = "Measurement " + title[len(variable) + 1 :]
            used[title] += 1
            slot = title, used[title]
            if slot not in pools:
                headings = []
                for name in names:
                    label = "Panel · " + name[:110]
                    while label in table["headers"] or label in headings:
                        label = "_" + label
                    headings.append(label)
                pools[slot] = dict(name=title, headers=headings + table["headers"], rows=[])
            target = pools[slot]
            require(
                target["headers"][len(names) :] == table["headers"],
                f"Panel table “{title}” has different columns across groups. Use the same input categories or split this method manually.",
            )
            target["rows"].extend(spec["labels"] + r for r in table["rows"])
    return list(pools.values())


def comparisons(names, outputs, correction):
    entries = []
    for spec, result in outputs:
        for j, plot in enumerate(result["plots"]):
            for test in plot.get("tests", []):
                namesx = plot["categories"]
                entries.append((spec["labels"], plot["title"], namesx[test["a"]], namesx[test["b"]], test))
    if not entries:
        require(
            correction == "none",
            "There are no linked comparison brackets to adjust. Choose a group comparison and enable comparisons.",
        )
        return None
    if correction != "none":
        require(
            not any(t["adjusted"] for *_, t in entries),
            "Within-panel adjustment is already active. Choose unadjusted pairwise comparisons first or keep separate panels.",
        )
        require(
            all(any(p.get("tests") for p in r["plots"]) for _, r in outputs),
            "Every panel must produce comparisons to apply one adjustment.",
        )
    values = adjust([test["p"] for *_, test in entries], correction)
    rows = []
    for (group, title, a, b, test), p in zip(entries, values):
        rows.append(
            group + [title, a, b, test["test"], test["p"], test["adjusted"], float(p), ADJUST[correction]]
        )
        if correction != "none":
            test.update(
                p=float(p),
                adjusted=True,
                test=(test["test"] + " · " + ADJUST[correction] + " across panels")[:120],
            )
    return dict(
        name="Panel comparisons",
        headers=["Panel · " + k[:110] for k in names]
        + [
            "Plot",
            "First",
            "Second",
            "Test",
            "P within panel",
            "Adjusted within",
            "P displayed",
            "Across panels",
        ],
        rows=rows,
    )


def combined_plots(names, outputs, series):
    n = len(outputs[0][1]["plots"])
    require(
        all(len(result["plots"]) == n for _, result in outputs),
        "Panels produced different numbers of graphs. Check sample sizes and categories.",
    )
    combined = []
    for idx in range(n):
        base = outputs[0][1]["plots"][idx]
        curves = []
        cells = []
        stable = {}
        keyed = outputs[0][1]["method"] in {
            "long_groups",
            "paired_values",
            "grouped_values",
            "t_long",
            "anova_long",
            "replicates_long",
            "nested_scatter",
        }
        npoints = 0
        for spec, result in outputs:
            plot = result["plots"][idx]
            require(plot["title"] == base["title"] or series, "Different plot types in this panel set.")
            data = {k: v for k, v in plot.items() if k != "series"}
            # Contiguous series slices keep worksheet and layer editing flat.
            cells.append(
                dict(
                    position=spec["pos"],
                    labels=spec["labels"],
                    rows=len(spec["rows"]),
                    count=len(plot["series"]),
                    plot=data,
                )
            )
            for j, s in enumerate(plot["series"]):
                npoints += len(s["points"])
                paint = s.get("paint", j)
                if keyed and (s["shape"] != "link" or result["method"] == "paired_values"):
                    paint = stable.setdefault(s["name"], len(stable))
                curves.append({**s, "paint": paint})
        require(
            len(curves) <= 384 and npoints <= MAX_OUTPUT,
            "Keep each set of panels under 384 series and 50,000 points.",
        )
        out = {k: base[k] for k in ("title", "x", "y", "legend", "horizontal", "dual", "invertY") if k in base}
        if series and any(c["plot"].get("y") != out.get("y") for c in cells):
            out["y"] = "Measurement"
        out.update(series=curves, facets={"by": names, "cells": cells, "series": series})
        combined.append(out)
    return combined


def analyze(body, runner):
    key = body.get("method")
    require(isinstance(key, str) and key in METHODS, "Choose a panel-enabled method from the catalog.")
    options = dict(body["options"])
    fac = options.pop("facet")
    require(
        isinstance(fac, dict) and set(fac) <= {"by", "series", "missing", "order", "adjust"},
        "Check panel grouping settings.",
    )
    correction = fac.get("adjust", "none")
    require(
        isinstance(correction, str) and correction in guide(key)["adjust"],
        "Choose a supported correction across panels.",
    )
    t = body.get("table")
    require(isinstance(t, dict), "Provide the table to split into panels.")
    data = rows_to_table(t.get("headers"), t.get("rows"))
    headers = data["headers"]
    names, selected, skipped, specs = split(key, data, options, fac)
    outputs = []
    notes = []
    n_cells = 0
    # Keep factor order (including the sign of a long-format comparison)
    # consistent where each subset contains the same levels in a different order.
    categorical = {"t_long": 0, "anova_long": 0, "long_groups": 0, "replicates_long": 1, "nested_scatter": 0}
    categorical.update(grouped_values=0, paired_values=0)
    if key in categorical and len(selected) > categorical[key]:
        col = selected[categorical[key]]
        ranking = dict.fromkeys(str(row[col]).strip() for row in data["rows"])
        ordering = {v: i for i, v in enumerate(ranking)}
        for spec in specs:
            spec["rows"].sort(key=lambda row: ordering[str(row[col]).strip()])
    for spec in specs:
        tag = " · ".join(spec["labels"])
        # Remove unrelated columns for wide panels to bound the work and prevent
        # grouping values entering the model. The ordered headers stay intact.
        chosen = spec["columns"]
        table = dict(
            headers=[headers[i] for i in chosen], rows=[[row[i] for i in chosen] for row in spec["rows"]]
        )
        try:
            part = runner(
                dict(method=key, options={**options, "columns": list(range(len(chosen)))}, table=table)
            )
        except (ValueError, TypeError, ArithmeticError) as err:
            raise ValueError(f"Panel {tag} · {err}") from err
        n_cells += sum(len(o["rows"]) * (len(o["headers"]) + len(names)) for o in part["tables"])
        require(n_cells <= MAX_CELLS, "Keep combined panel tables under one million cells.")
        outputs.append((spec, part))
        for note in part["notes"]:
            notes.append(f"{tag} · {note}"[:500])
    raw = outputs[0][1]
    result = {k: v for k, v in raw.items() if k not in ("tables", "plots", "notes", "rows", "columns")}
    tables = combined_tables(names, outputs, fac.get("series", False))
    comparison = comparisons(names, outputs, correction)
    if comparison:
        tables.append(comparison)
    plots = combined_plots(names, outputs, fac.get("series", False))
    index_table = dict(
        name="Panel inputs",
        headers=["Panel · " + v[:110] for v in names] + ["Input rows", "Selected columns"],
        rows=[s["labels"] + [len(s["rows"]), len(s["columns"])] for s in specs],
    )
    tables.append(index_table)
    warnings = [
        f"{len(specs)} independent calculations grouped by {', '.join(names)}. Panel sizes count input rows before method-specific omissions. No statistics are pooled."
    ]
    if skipped:
        warnings.append(f"{skipped} row(s) omitted because a grouping label was missing.")
    if correction == "none":
        warnings.append("No adjustment across panels. Each panel keeps its own comparison settings.")
    else:
        warnings.append(
            f"{ADJUST[correction]} applied to all {len(comparison['rows'])} linked pairwise P values across panels. Source result tables retain their original values. See Panel comparisons for displayed P values."
        )
    if len(notes) + len(warnings) > 199:
        warnings.append("Additional panel warnings are in the Panel notes table.")
        tables.append(dict(name="Panel notes", headers=["Warning"], rows=[[s] for s in notes]))
    if any(
        any(
            c["plot"].get("categories") != p["facets"]["cells"][0]["plot"].get("categories")
            for c in p["facets"]["cells"]
        )
        for p in plots
    ):
        warnings.insert(
            0,
            "Panel categories differ. Labels are local to each panel. Use a consistent set of categories for direct comparisons.",
        )
    if any(k in options for k in ("seed", "permutations", "bootstrap")):
        warnings.insert(
            0,
            "Each panel runs the same method settings, including the starting random seed. Resamples are not independent across panels.",
        )
    return dict(
        **result,
        tables=tables,
        plots=plots,
        notes=(warnings + notes)[:200],
        rows=len(data["rows"]) - skipped,
        columns=[headers[i] for i in selected],
        panels={"by": names, "count": len(specs), "omitted": skipped, "adjust": correction},
    )
