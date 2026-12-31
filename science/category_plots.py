"""Grouped observations, paired profiles and value-coloured strips.
A unit in a matched plot is a subject within a series. A path never spans series.
All drawing coordinates are in category units and observation values.
"""

from collections import defaultdict
import numpy as np
from core import method, require, series, MAX_OUTPUT
from plots import PLOTS, range_label, summary_range
from charts import quartiles, gaussian

DRAW = ["categoryLayer", "categoryEstimate", "error", "confidence", "connectEstimates", "bandwidth"]
LAYOUT = ["clusterGap", "graphOrientation"]
PAIRED = "paired_values"
GROUPED = "grouped_values"
GRADIENT = "color_strip"


def register(c, a, select, number, check, vector):
    c.update(
        categoryLayer=select(
            "Distribution",
            "bars=Bars|plain=No background|box=Box and whiskers|violin=Violin and box|rain=Half violin and box",
        ),
        categoryEstimate=select("Summary mark", "auto=Automatic|dot=Symbol|tick=Line|off=No mark or interval"),
        connectEstimates=check("Connect summary values"),
        categoryDots=select(
            "Observations", "auto=Automatic|strip=Jitter|swarm=Beeswarm|aligned=Aligned|hide=Hide"
        ),
        clusterGap=number("Gap between clusters (%)", 18, 0, 65),
        subjectRule=select(
            "Incomplete subjects",
            "available=Leave gaps|bridge=Connect observed visits|complete=Complete subjects only|reject=Require every visit",
        ),
        subjectDuplicates=select(
            "Repeated rows per visit",
            "reject=Report duplicates|mean=Use subject mean|median=Use subject median",
        ),
        subjectPaths=check("Show subject paths", True),
        subjectSpread=number("Subject spread (%)", 26, 0, 65),
    )
    a.update(
        grouped_values="grouped side by side tidy long data series layer categorical dots point summary mean median bar box violin bee swarm scatter raincloud grouped replicate",
        paired_values="matched subject visits before after longitudinal trajectories slopes individual connecting lines repeated paired bars group strip points",
        color_strip="continuous value gradient colored strip dots categorical scatter heat points group distributions",
    )


def sample(name, rng):
    if name not in {PAIRED, GROUPED, GRADIENT}:
        return
    rows = []
    for j in range(2 if name != GRADIENT else 1):
        for i in range(9 if name == PAIRED else 16):
            start = rng.normal(6.6 + j * 0.4, 1.3)
            for k, stage in enumerate(["Baseline", "Day 3", "Day 7", "Day 14"]):
                signal = round(start + (k if k < 3 else 1.45) * (0.8 + 1.35 * j) + rng.normal(0, 0.61), 2)
                if name == GRADIENT:
                    rows.append([stage, signal, round(2.2 * signal + rng.normal(0, 4), 2)])
                else:
                    rows.append(
                        [
                            stage,
                            signal,
                            *([f"S{j * 10 + i + 1:02d}"] if name == PAIRED else []),
                            ["Reference", "Comparison"][j],
                        ]
                    )
    return [
        "Visit",
        "Signal",
        *(["Subject"] if name == PAIRED else []),
        "Score" if name == GRADIENT else "Cohort",
    ], rows


def runs(points, bridge=False):
    """Split at missing positions, without introducing fictitious observations."""
    block = []
    for pt in points:
        if pt is None:
            if not bridge:
                if len(block) > 1:
                    yield block
                block = []
        else:
            block.append(pt)
    if len(block) > 1:
        yield block


def subjects(a, categories, cohorts, c, y, ids, g):
    rule = a.opt("subjectRule", "available")
    dupe = a.opt("subjectDuplicates", "reject")
    require(len(categories) >= 2, "Choose at least two visits or categories for paired observations.")
    units = {code: {} for code in cohorts}
    for key, label, value, code in zip(ids, c, y, g):
        record = units[code].setdefault(key, {})
        record.setdefault(label, []).append(value)
    n_drop = n_partial = n_pool = 0
    used = []
    keep = {}
    for code, group in units.items():
        cohort = {}
        for key, record in group.items():
            if len(record) < len(categories):
                n_partial += 1
                require(rule != "reject", f"{key} in {code} is missing one or more visits.")
                if rule == "complete":
                    n_drop += 1
                    continue
            clean = {}
            for label, values in record.items():
                if len(values) > 1:
                    n_pool += 1
                    require(
                        dupe != "reject",
                        f"{key} in {code} has multiple values at {label}. Check IDs or combine replicates within each subject.",
                    )
                value = (
                    values[0]
                    if len(values) == 1
                    else float((np.median if dupe == "median" else np.mean)(values))
                )
                clean[label] = value
                used.append([code, key, label, len(values), value])
            cohort[key] = clean
        require(cohort, f"{code} has no subjects left. Check the visit order and incomplete records.")
        keep[code] = cohort
    a.table("Subject values", ["Series", "Subject", "Category", "Rows", "Value"], used)
    a.note(
        "Each subject ID is matched only within its series. Each measured subject contributes once per visit. Intervals describe individual visits."
    )
    if n_pool:
        a.note(f"Combined replicates at {n_pool} subject visits using the {dupe}.")
    if n_partial:
        reason = (
            "excluded" if n_drop else "joined at observed visits" if rule == "bridge" else "shown with gaps"
        )
        a.note(f"{n_partial} incomplete subject records {reason}.")
    return keep


def mark(name, shape, records, paint, **kw):
    return series(name, shape, *zip(*records), paint=paint, **kw)


@method(
    GROUPED,
    "Grouped distributions",
    PLOTS,
    "category_layers",
    "Category, response, then an optional series. Layer bars, boxes or violins with individual values and summaries.",
    [*DRAW, "categoryDots", *LAYOUT],
    2,
    3,
)
@method(
    PAIRED,
    "Paired profiles by subject",
    PLOTS,
    "category_layers",
    "Visit, response, subject ID, then an optional series. Subject paths follow category order, independent of worksheet row order.",
    ["subjectRule", "subjectDuplicates", "subjectPaths", "subjectSpread", *DRAW, *LAYOUT],
    3,
    4,
)
@method(
    GRADIENT,
    "Strip plot by continuous color",
    PLOTS,
    "category_layers",
    "Category, response, and numeric color value. Set the color map and limits under Style.",
    [*DRAW, "graphOrientation"],
    3,
    3,
)
def draw(a):
    matched = a.key == PAIRED
    color = a.key == GRADIENT
    gi = 3 if matched else 2
    split = not color and a.k > gi
    text = [0] + ([2] if matched else []) + ([gi] if split else [])
    cols = a.complete(text=text)
    c, y = cols[:2]
    g = cols[gi] if split else np.repeat(a.names[1], len(c))
    categories = a.levels(0, c)
    cohorts = a.levels(gi, g) if split else [a.names[1]]
    require(
        max(len(v) for v in categories + cohorts) <= 120, "Keep category and series names under 121 characters."
    )
    n = len(categories)
    m = len(cohorts)
    require(
        n <= 60 and m <= 16 and n * m <= 160,
        "Use up to 60 categories, 16 series and 160 combinations per plot.",
    )
    require(len(y) <= 42000, "Use up to 42,000 observations in the plot.")
    layer = a.opt("categoryLayer", "bars")
    estimate = a.opt("categoryEstimate", "auto")
    trend = a.opt("connectEstimates", False)
    dots = a.opt("categoryDots", "auto")
    if estimate == "auto":
        estimate = "tick" if layer == "plain" else "auto" if layer == "bars" else "off"
    if dots == "auto":
        dots = "swarm" if layer == "rain" else "strip"
    require(
        layer != "plain" or dots != "hide" or estimate != "off" or trend,
        "Choose a visible layer, observations or summary values.",
    )
    require(
        layer != "rain" or dots in ("hide", "swarm") or matched or color,
        "Choose automatic or beeswarm points for a half violin.",
    )
    empty = False
    cells = defaultdict(list)
    paths = []
    span = (1 - a.number("clusterGap", 18, 0, 65) / 100) / m if m > 1 else 0.94

    def pos(j, k):
        return k + span * (j - (m - 1) / 2)

    if matched:
        records = subjects(a, categories, cohorts, c, y, cols[2], g)
        spread = a.number("subjectSpread", 26, 0, 65) / 100
        for j, (group, items) in enumerate(records.items()):
            # A stable horizontal offset per subject keeps points on their
            # own path and prevents a large value from influencing placement.
            for idx, (key, visits) in enumerate(sorted(items.items())):
                fraction = (idx + 0.5) / len(items)
                shift = span * (
                    0.15 + 0.44 * spread * fraction if layer == "rain" else spread * (fraction - 0.5)
                )
                trace = []
                for k, cat in enumerate(categories):
                    if cat not in visits:
                        trace.append(None)
                        continue
                    v = visits[cat]
                    point = pos(j, k) + shift
                    trace.append((point, v))
                    cells[group, cat].append((v, point))
                if a.opt("subjectPaths", True):
                    for part in runs(trace, a.opt("subjectRule", "available") == "bridge"):
                        paths.append(mark(group, "link", part, j))
        require(len(paths) <= 260, "Use fewer subjects or turn off subject paths to keep the graph responsive.")
    else:
        for i, (category, group, value) in enumerate(zip(c, g, y)):
            cells[group, category].append((value, cols[2][i] if color else None))
    distribution = []
    summary = []
    symbols = []
    results = []
    few = degenerate = 0
    for j, group in enumerate(cohorts):
        bars, boxes, means, points, track = [], [], [], [], []
        for k, category in enumerate(categories):
            data = cells.get((group, category))
            if not data:
                track.append(None)
                empty = True
                continue
            at = pos(j, k)
            v = np.asarray([u[0] for u in data])
            q = quartiles(v)
            bad = len(v) < 2 and a.opt("error", "ci") in ("ci", "sem", "sd")
            if bad:
                center = lo = hi = v[0]
                few += 1
            else:
                center, lo, hi = summary_range(a, v)
            track.append((at, center))
            results.append([category, group, len(v), center, None if bad else lo, None if bad else hi, *q])
            if layer == "bars":
                bars.append((at, center, lo, hi) if estimate == "auto" else (at, center, center, center))
            if layer in ("box", "violin", "rain"):
                if layer != "box":
                    if len(v) >= 2 and np.ptp(v) > 0:
                        h, d = gaussian(v, a.opt("bandwidth", "scott"))
                        shape = "cloudLeft" if layer == "rain" else "violin"
                        distribution.append(series(group, shape, np.full(len(h), at), h, d / d.max(), paint=j))
                    else:
                        degenerate += 1
                boxes.append((at, *q))
            if estimate in ("tick", "dot"):
                means.append((at, center, lo, hi))
            if matched:
                points.extend((x, value) for value, x in data)
            elif color:
                points.extend((at, value, z) for value, z in data)
            elif dots == "swarm":
                symbols.append(
                    series(group, "rainRight" if layer == "rain" else "swarm", np.full(len(v), at), v, paint=j)
                )
            elif dots != "hide":
                points.extend((at, value) for value in v)
            elif layer in ("box", "violin", "rain"):
                points.extend((at, value) for value in v if value < q[3] or value > q[4])
        if bars:
            distribution.append(mark(group, "barerror", bars, j))
        if boxes:
            distribution.append(mark(group, "box", boxes, j, narrow=layer != "box"))
        if points:
            shape = "heatPoints" if color else "points" if matched or dots in ("aligned", "hide") else "strip"
            symbols.append(mark(a.names[2] if color else group, shape, points, j, pointRadius=3.1))
        if trend:
            for part in runs(track):
                summary.append(mark(group, "line", part, j))
        if means:
            summary.append(mark(group, "cap" if estimate == "tick" else "error", means, j, pointRadius=4.5))
    a.table(
        "Category summaries",
        [
            "Category",
            "Series",
            "N",
            "Center",
            "Low",
            "High",
            "Median",
            "Q1",
            "Q3",
            "Lower whisker",
            "Upper whisker",
        ],
        results,
    )
    a.note(
        range_label(a) + ". Box whiskers end at the most extreme observations within 1.5 IQR of the box."
        if layer in {"box", "rain", "violin"}
        else range_label(a) + "."
    )
    if layer in {"violin", "rain"}:
        a.note("Each density uses the observed range and is scaled to its own peak.")
    if few:
        a.note(f"Left out intervals for {few} cells with only one observation.")
    if degenerate:
        a.note(f"Left out density estimates for {degenerate} cells with fewer than two distinct values.")
    if empty:
        a.note("Empty combinations are left blank. Lines between estimates stop at gaps.")
    marks = distribution + paths + summary + symbols
    require(
        marks and len({s["paint"] for s in marks}) == m,
        "Add points or summary marks. Each series needs at least one visible value.",
    )
    require(
        len(marks) - len(paths) <= 120
        and len(marks) <= 384
        and sum(len(s["points"]) for s in marks) <= MAX_OUTPUT,
        "Choose fewer categories, hide the density or use jitter instead of beeswarm points for a smaller graph.",
    )
    a.plot(
        a.meta["title"],
        a.names[0],
        a.names[1],
        marks,
        categories=categories,
        legend=m > 1,
        slotWidth=span,
        horizontal=a.opt("graphOrientation", "normal") == "horizontal",
        **({"jitterColor": True} if color else {}),
    )
