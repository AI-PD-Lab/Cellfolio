"""Additional worksheet-native charts. Input columns are preserved in result tables.

A glyph is always data, never SVG or executable text. The same renderer handles
preview, publication, revision history and MCP export on every supported client.
"""

import numpy as np
from scipy import stats

from core import method, require, series, finite, missing
from plots import PLOTS, WIDE, XY, LABEL, summary_range, range_label


def register(controls, aliases, select, number, check, vector):
    controls.update(
        firstMark=select(
            "First series",
            "linepoints=Line and points|line=Line|points=Scatter|smooth=Smooth|stem=Stems|step=Steps",
        ),
        otherMark=select(
            "Second series",
            "linepoints=Line and points|line=Line|points=Scatter|smooth=Smooth|stem=Stems|step=Steps",
        ),
        pairX=check("Separate X columns · X1, Y1, X2, Y2"),
        useTwoAxes=check("Use separate Y axes", True),
        graphOrientation=select("Layout", "normal=Vertical|horizontal=Horizontal"),
        rangeMode=select("Intervals", "endpoints=Lower and upper limits|delta=Asymmetric distances"),
        intervalFill=check("Fill the interval", True),
        showCenters=check("Show the center", True),
        cloud=select("Density side", "left=Left|right=Right"),
        ecdfKind=select(
            "Vertical scale", "cumulative=Cumulative fraction|survivor=Fraction above|count=Cumulative count"
        ),
        rug=check("Add individual marks", True),
        binMode=select("Vertical scale", "count=Counts|fraction=Fraction|density=Density|percent=Percent"),
        histogramMin=dict(label="Minimum edge", type="vector", default=""),
        histogramMax=dict(label="Maximum edge", type="vector", default=""),
        sortBy=select("Sort", "input=As entered|descending=High to low|ascending=Low to high"),
        cumulativeStart=number("Starting value", 0),
        showTotal=check("Add total", True),
        milestone=check("Show duration", False),
        stackPercent=check("Normalize stacks to 100%"),
        empiricalBand=select(
            "Envelope", "middle=10–90%, IQR and median|wide=5–95%, IQR and median|range=Range, IQR and median"
        ),
        scatterSummary=select(
            "Summary",
            "dotplot=Points and intervals|bars=Bars and intervals|boxplot=Box and whiskers|violin=Violin|beeswarm=Beeswarm|raincloud=Raincloud|points=Individual points",
        ),
        corridor=number("Margin", 0, 0),
        rankMode=select("Ranks", "highest=Largest first|lowest=Smallest first"),
        vectorScale=number("Vector length factor", 1, 0, 1e6),
        distanceUnits=check("Convert distances to percentages"),
    )
    controls["groupGraph"]["choices"].extend([["beeswarm", "Beeswarm"], ["raincloud", "Raincloud"]])
    aliases.update(
        dual_axis="double secondary second y axis two scales independent x variables left right",
        combo="bar and line overlaid mixed combined columns two axes combo",
        raincloud="rain cloud half violin raw data individual dots boxplot distribution",
        beeswarm="swarm strip dot scatter individual observations non-overlapping spread",
        ridge="ridgelines joy plot kernel densities distributions mountain stacked",
        density_plot="smooth KDE kernel density estimation gaussian overlay",
        hist="histogram bins frequency relative distribution overlaid stairs",
        cumulative="ecdf cumulative probability step non-exceedance complementary ccdf",
        long_groups="categorical one group column long tidy data box violin swarm",
        paired_change="slope chart before after difference paired spaghetti",
        dumbbell="connected dot plot comparisons pair linked points horizontal",
        waterfall="bridge increases decreases cumulative changes",
        gantt="interval timeline duration range bars horizontal floating",
        floating="floating bars high low ranges minimum maximum interval",
        candles="OHLC candlestick range comparison price open close",
        error_xy="two way error bars scatter asymmetric intervals x y uncertainties",
        quantile_band="median fan ribbon percentiles uncertainty quantile bands",
        stack_area="stacked area percent 100 percent stream density",
        tornado="sensitivity comparison population pyramid horizontal positive negative",
        butterfly="back to back horizontal population pyramid comparison",
        rank="bump chart rank movement leaderboard standings evolution",
        vector_field="quiver displacement arrows vector field",
        residuals_plot="difference from reference residual deviation zero",
        sequence_plot="index observation serial order run chart",
        replicates_long="long grouped xy replicates values x condition series errors",
        summary_columns="mean and error bars sd sem supplied precomputed summary data",
        nested_scatter="superplot nested individual observation biological technical repeat clusters",
    )


def sample(name, rng):
    if name in {"dual_axis", "combo"}:
        return ["Time (h)" if name == "dual_axis" else "Visit", "Response (%)", "Signal (a.u.)"], [
            [
                n if name == "dual_axis" else "V" + str(n + 1),
                round(81 * (1 - np.exp(-(n + 1) * 0.23)), 2),
                round(1540 * np.exp(-n * 0.35) + 310, 2),
            ]
            for n in range(10)
        ]
    if name in {"raincloud", "beeswarm", "ridge", "density_plot", "hist", "cumulative", "sequence_plot"}:
        h = ["Reference", "Group A", "Group B"]
        v = rng.normal(size=(42, 3)) * [0.65, 1.3, 1.06] + [3.25, 4.22, 5.92]
        return h, v.tolist()
    if name == "long_groups":
        return ["Condition", "Response"], [
            [g, round(float(x), 3)]
            for i, g in enumerate(["Control", "Early", "Late"])
            for x in rng.normal(3 + i, 1, 29)
        ]
    if name == "replicates_long":
        return ["Time", "Series", "Response"], [
            [t, k, v]
            for t in range(7)
            for i, k in enumerate(["Reference", "Comparison"])
            for v in rng.normal(1 + t * (0.9 + i * 0.6), 0.5 + t * 0.12, 5)
        ]
    if name == "nested_scatter":
        return ["Group", "Sample", "Value"], [
            [g, i + 1, v]
            for j, g in enumerate(["A", "B", "C"])
            for i in range(4)
            for v in rng.normal(6 + j * 0.94 + rng.normal(), 0.45, 12)
        ]
    if name == "paired_change":
        return ["Before", "After"], [[x, x + s] for x, s in zip(rng.normal(6, 1.6, 12), rng.normal(2, 1.7, 12))]
    if name == "tornado":
        return ["Category", "Low", "High"], [
            ["Item " + str(i), -x, y]
            for i, (x, y) in enumerate([(6, 4), (1, 5), (3, 3), (4, 7), (2, 2), (1, 1)], 1)
        ]
    if name in {"dumbbell", "gantt", "floating", "butterfly"}:
        return ["Category", "First", "Second"], [
            [k, v, v + d]
            for k, v, d in zip(
                ["Group A", "Group B", "Group C", "Group D", "Group E"], [2, 4, 7, 9, 13], [5, 7, 1, 6, 3]
            )
        ]
    if name == "summary_columns":
        return ["Condition", "Mean", "Low", "High"], [
            [k, v, v - 1.6, v + 1.9] for k, v in zip(["Control", "Early", "Late"], [4, 6, 9])
        ]
    if name == "waterfall":
        return ["Stage", "Change"], [
            ["Start", 35],
            ["Added", 18],
            ["Removed", -11],
            ["Corrected", 8],
            ["Excluded", -6],
        ]
    if name == "candles":
        return ["Interval", "Open", "High", "Low", "Close"], [
            [f"T{i + 1}", x, max(x, y) + 0.76, min(x, y) - 0.68, y]
            for i, (x, y) in enumerate(
                [(7, 8), (8, 7.53), (7.53, 9.3), (9.3, 11), (11, 12.4), (12.4, 11.1), (11.1, 13)]
            )
        ]
    if name == "error_xy":
        return ["X", "Y", "X low", "X high", "Y low", "Y high"], [
            [x, y, x - 0.21, x + 0.26, y - 0.5, y + 0.82]
            for x, y in enumerate([2, 4, 3.8, 5.4, 6.1, 7, 7.34], 1)
        ]
    if name == "quantile_band":
        return ["Time", *[f"Replicate {i + 1}" for i in range(12)]], [
            [x, *rng.normal(np.log1p(x) * 3, 1 + 0.07 * x, 12)] for x in range(19)
        ]
    if name == "stack_area":
        return ["Time", "Population A", "Population B", "Population C"], [
            [x, 4 + 0.3 * x, 1 + x * 0.1 + np.cos(x * 0.5), 5 - x * 0.19] for x in range(17)
        ]
    if name == "rank":
        return ["Stage", "North", "South", "East", "West"], [
            [f"Step {i + 1}", *rng.permutation(4)] for i in range(7)
        ]
    if name == "vector_field":
        return ["X", "Y", "dX", "dY"], [[x, y, -y * 0.19, x * 0.19] for y in range(-4, 5) for x in range(-5, 6)]
    if name == "residuals_plot":
        return ["Reference", "Observed", "Estimated"], [
            [x, x + a, x + b] for x, a, b in zip(range(24), rng.normal(0, 1, 24), rng.normal(0, 0.6, 24))
        ]
    return None


def quartiles(v):
    q1, m, q3 = np.percentile(v, [25, 50, 75])
    lo = min(v[v >= q1 - 1.5 * (q3 - q1)])
    hi = max(v[v <= q3 + 1.5 * (q3 - q1)])
    return m, q1, q3, lo, hi


def gaussian(v, mode, limit=True):
    require(len(v) >= 2 and np.ptp(v) > 0, "A density curve needs at least two distinct values per group.")
    require(len(v) <= 50000, "Use at most 50,000 values for a density curve.")
    kde = stats.gaussian_kde(v, bw_method=mode)
    pad = 0 if limit else float(np.sqrt(kde.covariance[0, 0])) * 3
    x = np.linspace(v.min() - pad, v.max() + pad, 132)
    return x, kde(x)


def grouped(a, groups, names, kind, y="Value", x="", tests=None):
    require(1 <= len(groups) <= 32, "Choose up to 32 categories.")
    require(sum(map(len, groups)) <= 42000, "Use fewer than 42,000 observations in the plot.")
    data = []
    marks = []
    has_box = kind in {"raincloud", "boxplot", "violin"}
    for i, (name, v) in enumerate(zip(names, groups)):
        require(len(v) >= (1 if kind == "points" else 2), f"{name} needs at least two values for a summary.")
        if kind in {"raincloud", "violin"}:
            values, d = gaussian(v, a.opt("bandwidth", "scott"))
            shape = (
                "violin"
                if kind == "violin"
                else "cloudRight"
                if a.opt("cloud", "left") == "right"
                else "cloudLeft"
            )
            marks.append(series(name, shape, np.full(len(values), i), values, d / d.max(), paint=i))
        if has_box:
            q = quartiles(v)
            marks.append(series(name, "box", [i], *[[s] for s in q], paint=i, narrow=kind != "boxplot"))
            data.append([name, len(v), *q])
            if not a.opt("showData", True):
                rare = v[(v < q[3]) | (v > q[4])]
                if len(rare):
                    marks.append(series(name, "points", np.full(len(rare), i), rare, paint=i))
        elif kind != "points":
            center, l, h = summary_range(a, v)
            name_shape = "barerror" if kind == "bars" else "cap"
            marks.append(series(name, name_shape, [i], [center], [l], [h], paint=i))
            data.append([name, len(v), center, l, h])
        if kind == "points" or a.opt("showData", True):
            shape = (
                "swarm"
                if kind == "beeswarm"
                else "rainRight"
                if kind == "raincloud" and a.opt("cloud", "left") == "left"
                else "rainLeft"
                if kind == "raincloud"
                else "strip"
            )
            marks.append(series(name, shape, np.full(len(v), i), v, paint=i))
    if has_box:
        a.table(
            "Plotted summaries", ["Group", "N", "Median", "Q1", "Q3", "Lower whisker", "Upper whisker"], data
        )
        a.note(
            "Boxes span interpolated quartiles. Whiskers end at the most extreme observations within 1.5 IQR of the box."
        )
        if kind in {"violin", "raincloud"}:
            a.note(
                "Gaussian kernel density, bounded by the observations and scaled to the same peak width in each group."
            )
    elif kind != "points":
        a.table("Plotted summaries", ["Group", "N", "Center", "Low", "High"], data)
        a.note(range_label(a) + ".")
    if kind in {"raincloud", "beeswarm"}:
        a.note(
            "Dots are displaced only along the category axis. Dense samples can overlap at the smallest marker size."
        )
    a.plot(
        {"raincloud": "Raincloud", "beeswarm": "Beeswarm"}.get(kind, a.meta["title"]),
        x,
        y,
        marks,
        categories=names,
        legend=False,
        tests=tests or [],
        horizontal=a.opt("graphOrientation", "normal") == "horizontal",
    )


@method(
    "raincloud",
    "Raincloud plot",
    PLOTS,
    "groups",
    WIDE,
    ["showData", "bandwidth", "cloud", "graphOrientation"],
    1,
    32,
)
@method("beeswarm", "Beeswarm plot", PLOTS, "groups", WIDE, ["error", "confidence", "graphOrientation"], 1, 32)
def group_views(a):
    grouped(a, a.groups(), a.names, a.key)


@method(
    "long_groups",
    "Categorical plot from long data",
    PLOTS,
    "long_groups",
    "Category and numeric observation, one row per observation. Choose a category order or keep order of appearance.",
    ["scatterSummary", "error", "confidence", "showData", "bandwidth", "cloud", "graphOrientation"],
    2,
    2,
)
def long_groups(a):
    labels, y = a.complete(text=[0])
    names = a.levels(0, labels)
    require(len(names) <= 32, "Choose up to 32 categories.")
    grouped(
        a,
        [y[labels == name] for name in names],
        names,
        a.opt("scatterSummary", "dotplot"),
        a.names[1],
        a.names[0],
    )


@method("ridge", "Ridgeline plot", PLOTS, "groups", WIDE, ["bandwidth", "rug"], 1, 24)
@method("density_plot", "Density curves", PLOTS, "groups", WIDE, ["bandwidth", "rug", "intervalFill"], 1, 24)
def density(a):
    curves = []
    ridge = a.key == "ridge"
    groups = a.groups()
    for i, (v, name) in enumerate(zip(groups, a.names)):
        x, d = gaussian(v, a.opt("bandwidth", "scott"), False)
        if ridge:
            curves.append(series(name, "ridge", np.full(len(x), i), x, d / d.max(), paint=i))
            if a.opt("rug", True):
                curves.append(series(name, "rug", np.full(len(v), i), v, paint=i))
        else:
            curves.append(series(name, "area" if a.opt("intervalFill", True) else "line", x, d, paint=i))
            if a.opt("rug", True):
                curves.append(series(name, "rugBottom", v, np.zeros(len(v)), paint=i))
        a.table(str(name) + " density", ["Value", "Density"], zip(x, d))
    a.plot(
        "Distribution by group" if ridge else "Density",
        "" if ridge else "Value",
        "Value" if ridge else "Density",
        curves,
        **({"categories": a.names, "horizontal": True, "legend": False} if ridge else {}),
    )
    a.note(
        "Gaussian kernel density estimated independently for each group. "
        + ("Ridgelines have equal peak height." if ridge else "The area under each full density is one.")
    )


def edge(a, key):
    v = a.opt(key, "")
    if isinstance(v, str):
        v = v.split()
    require(len(v) <= 1, "Use a single edge value or leave it blank.")
    return finite(v[0], "edge") if v else None


@method(
    "hist",
    "Histogram with shared bins",
    PLOTS,
    "groups",
    WIDE,
    ["bins", "histogramMin", "histogramMax", "binMode"],
    1,
    32,
)
def histogram(a):
    g = a.groups(1)
    values = np.concatenate(g)
    x0 = edge(a, "histogramMin")
    x1 = edge(a, "histogramMax")
    lo = x0 if x0 is not None else min(values)
    hi = x1 if x1 is not None else max(values)
    require(lo < hi, "Specify distinct minimum and maximum bin edges.")
    count = a.int("bins", 0, 0, 500)
    use = values[(values >= lo) & (values <= hi)]
    require(len(use), "No observations fall inside the requested limits.")
    if not count:
        iqr = np.ptp(np.percentile(use, [25, 75]))
        width = 2 * iqr * np.power(float(len(use)), -1 / 3)
        count = round(np.sqrt(len(use))) if not width else int(np.ceil(min(500, (hi - lo) / width)))
    limit = max(1, min(500, count))
    bins = np.linspace(lo, hi, limit + 1)
    require(np.all(np.diff(bins) > 0), "Reduce the bin count or rescale the data.")
    middle = (bins[:-1] + bins[1:]) * 0.5
    mode = a.opt("binMode", "count")
    out = []
    columns = []
    for i, (v, name) in enumerate(zip(g, a.names)):
        y, _ = np.histogram(v, bins)
        n = y.sum()
        require(n > 0, f"{name} has no observations within the requested limits.")
        if n < len(v):
            a.note(f"{name}: {len(v) - n} values outside the chosen interval were omitted.")
        if mode != "count":
            y = y / n
            if mode == "density":
                y = y / np.diff(bins)
            if mode == "percent":
                y = y * 100
        out.append(series(name, "hist", middle, y, bins[:-1], bins[1:], paint=i))
        columns.append(y)
    a.table("Plotted " + mode, ["From", "To", *a.names], zip(bins[:-1], bins[1:], *columns))
    a.plot("Histogram", "Value", mode.capitalize(), out, legend=len(out) > 1)
    a.note(
        "Shared left-closed bins. The final bin includes the upper edge. Each series is normalized over included observations only."
    )


@method("cumulative", "Empirical cumulative distribution", PLOTS, "groups", WIDE, ["ecdfKind"], 1, 32)
def ecdf(a):
    mode = a.opt("ecdfKind", "cumulative")
    curves = []
    groups = a.groups(1)
    minval = min(v.min() for v in groups)
    maxval = max(v.max() for v in groups)
    width = (maxval - minval) * 0.05 if maxval > minval else 1
    for i, (v, name) in enumerate(zip(groups, a.names)):
        x, count = np.unique(v, return_counts=True)
        y = count.cumsum()
        if mode != "count":
            y = y / len(v)
        if mode == "survivor":
            y = 1 - y
        curves.append(
            series(
                name,
                "step",
                [minval - width, *x, maxval + width],
                [int(mode == "survivor"), *y, y[-1]],
                paint=i,
            )
        )
        a.table(
            str(name) + " distribution",
            ["Value", "Count", "Cumulative", "Fraction"],
            zip(x, count, count.cumsum(), count.cumsum() / len(v)),
        )
    a.plot(
        "Empirical distribution",
        "Value",
        {"survivor": "Fraction above", "count": "Cumulative count", "cumulative": "Cumulative fraction"}[mode],
        curves,
    )


@method(
    "nested_scatter",
    "Nested scatter · SuperPlot",
    PLOTS,
    "nested_scatter",
    "Group, replicate ID and individual value. Replicate means get equal weight and define the summary.",
    ["confidence", "error", "showData", "graphOrientation"],
    3,
    3,
)
def nested_scatter(a):
    g, r, x = a.complete(text=[0, 1])
    groups = a.levels(0, g)
    require(len(groups) <= 24, "Use at most 24 groups.")
    out = []
    details = []
    summary = []
    ids = list(dict.fromkeys(r))
    require(len(ids) <= 64, "Use at most 64 distinct replicate labels.")
    total = 0
    for i, group in enumerate(groups):
        local = list(dict.fromkeys(r[g == group]))
        require(len(local) >= 2, "Give each group two or more independent replicate labels.")
        total += len(local)
        require(total <= 48, "Show at most 48 group and replicate combinations together.")
        means = []
        for j, label in enumerate(local):
            values = x[(g == group) & (r == label)]
            center = values.mean()
            means.append(center)
            pos = i + ((j + 0.5) / len(local) - 0.5) * 0.64
            paint = ids.index(label)
            if a.opt("showData", True):
                out.append(series(label, "nested", np.full(len(values), pos), values, paint=paint))
            out.append(series(label, "groupMean", [pos], [center], paint=paint))
            details.append([group, label, len(values), center])
        m, lo, hi = summary_range(a, np.asarray(means))
        summary.append([group, len(means), m, lo, hi])
        out.append(series(group, "cap", [i], [m], [lo], [hi], paint=64 + i))
    a.table("Replicate means", [a.names[0], a.names[1], "Observations", "Mean"], details)
    a.table("Group summaries", [a.names[0], "Replicates", "Center", "Low", "High"], summary)
    a.plot(
        "Replicate means",
        a.names[0],
        a.names[2],
        out,
        categories=groups,
        legend=False,
        horizontal=a.opt("graphOrientation", "normal") == "horizontal",
    )
    a.note(
        "Large symbols show replicate means. Same-colored symbols share an ID. The black summary uses the replicate means as equal-weight observations. "
        + range_label(a)
        + "."
    )


@method(
    "paired_change",
    "Paired changes",
    PLOTS,
    "paired",
    "One column per condition. Values in the same row belong together.",
    ["showCenters", "confidence", "error", "graphOrientation"],
    2,
    30,
)
def paired(a):
    values = a.complete(minimum=2)
    require(len(values[0]) <= 300, "Show at most 300 paired observations.")
    x = np.arange(len(values))
    out = [series("Pair", "link", x, row, paint=0) for row in zip(*values)]
    for i, v in enumerate(values):
        out.append(series(a.names[i], "points", np.full(len(v), i), v, paint=i))
    if a.opt("showCenters", True):
        for i, v in enumerate(values):
            m, lo, hi = summary_range(a, v)
            out.append(series(a.names[i], "cap", [i], [m], [lo], [hi], paint=i))
        a.note(range_label(a) + ".")
    delta = [v - values[0] for v in values[1:]]
    a.table("Change from first", [f"{k} − {a.names[0]}" for k in a.names[1:]], zip(*delta))
    a.plot(
        "Matched changes",
        "",
        "Value",
        out,
        categories=a.names,
        horizontal=a.opt("graphOrientation", "normal") == "horizontal",
        legend=False,
    )


def ordered(a, values):
    mode = a.opt("sortBy", "input")
    return (
        np.argsort(-values if mode == "descending" else values, kind="stable")
        if mode != "input"
        else np.arange(len(values))
    )


@method(
    "dumbbell",
    "Dumbbell comparison",
    PLOTS,
    "categories",
    "Category, first value and second value. Sort by the signed change.",
    ["sortBy"],
    3,
    3,
)
def dumbbell(a):
    names, x, y = a.complete(text=[0])
    idx = ordered(a, y - x)
    names = names[idx]
    x = x[idx]
    y = y[idx]
    t = np.arange(len(names))
    a.table("Changes", [*a.names, "Change"], zip(names, x, y, y - x))
    a.plot(
        "Change by category",
        "",
        "Value",
        [
            series("Links", "segments", t, x, t, y, paint=0, continueSeries=True),
            series(a.names[1], "points", t, x, paint=0),
            series(a.names[2], "points", t, y, paint=1),
        ],
        categories=names,
        horizontal=True,
    )


@method(
    "waterfall",
    "Waterfall chart",
    PLOTS,
    "change",
    "Names in the first column and signed changes in the second. Positive changes add to the cumulative value.",
    ["cumulativeStart", "showTotal", "graphOrientation"],
    2,
    2,
)
def waterfall(a):
    names, y = a.complete(text=[0])
    base = a.number("cumulativeStart", 0)
    end = base + np.cumsum(y)
    start = end - y
    require(len(names) <= 250, "Use up to 250 changes.")
    labels = names.tolist()
    result = [[k, u, v, w] for k, u, v, w in zip(names, start, y, end)]
    curves = []
    show = a.opt("showTotal", True)
    if len(names) > 1 or show:
        x = np.arange(len(names) - (0 if show else 1))
        curves.append(series("Connectors", "bridges", x, end[: len(x)], paint=0, continueSeries=True))
    for k, j, mask in [("Increase", 0, y >= 0), ("Decrease", 2, y < 0)]:
        if np.any(mask):
            curves.append(series(k, "floating", np.flatnonzero(mask), end[mask], start[mask], y[mask], paint=j))
    if show:
        labels.append("Total")
        curves.append(series("Total", "floating", [len(names)], [end[-1]], [0], [end[-1]], paint=1))
    a.table("Running totals", ["Stage", "Start", "Change", "End"], result)
    a.plot(
        "Waterfall",
        "",
        "Value",
        curves,
        categories=labels,
        horizontal=a.opt("graphOrientation", "normal") == "horizontal",
    )


@method(
    "floating",
    "Floating range bars",
    PLOTS,
    "categories",
    "Category, lower endpoint and upper endpoint. The bar spans the interval.",
    ["sortBy", "graphOrientation", "milestone"],
    3,
    3,
)
@method(
    "gantt",
    "Timeline · Gantt chart",
    PLOTS,
    "categories",
    "Activity, start and end. Use one time unit throughout.",
    ["sortBy", "milestone"],
    3,
    3,
)
def floating(a):
    names, x, y = a.complete(text=[0])
    require(np.all(x <= y), "Start or lower values must not exceed the end or upper values.")
    idx = ordered(a, x if a.key == "gantt" else y - x)
    names = names[idx]
    x = x[idx]
    y = y[idx]
    t = np.arange(len(names))
    a.table("Intervals", [*a.names, "Length"], zip(names, x, y, y - x))
    shape = series("Duration" if a.key == "gantt" else "Range", "floating", t, y, x, y - x, paint=0)
    if a.opt("milestone", False):
        shape["labels"] = [format(v, ".4g") for v in y - x]
    a.plot(
        "Timeline" if a.key == "gantt" else "Range by category",
        a.names[0],
        "Time" if a.key == "gantt" else "Value",
        [shape],
        categories=names,
        horizontal=a.key == "gantt" or a.opt("graphOrientation", "normal") == "horizontal",
        legend=False,
    )


@method(
    "candles",
    "Open, high, low and close",
    PLOTS,
    "ohlc",
    "Label, opening value, high, low and closing value. Candles are colored by the direction of change.",
    [],
    5,
    5,
)
def candles(a):
    labels, o, h, l, c = a.complete(text=[0])
    require(
        np.all((l <= np.minimum(o, c)) & (h >= np.maximum(o, c))),
        "High and low must include both the open and close.",
    )
    out = []
    for i, (name, mask) in enumerate([("Increase", c >= o), ("Decrease", c < o)]):
        if mask.any():
            out.append(
                series(name, "candle", np.flatnonzero(mask), c[mask], o[mask], l[mask], h[mask], paint=2 * i)
            )
    a.plot("Open and close", "", "Value", out, categories=labels)


@method(
    "tornado",
    "Tornado comparison",
    PLOTS,
    "categories",
    "Labels followed by two endpoints per category. Sort by interval length. Choose the reference point to split the bars.",
    ["cumulativeStart"],
    3,
    3,
)
@method(
    "butterfly",
    "Back-to-back bars",
    PLOTS,
    "categories",
    "Labels and two nonnegative magnitudes. The first is drawn to the left of zero.",
    ["sortBy"],
    3,
    3,
)
def comparison_bars(a):
    labels, x, y = a.complete(text=[0])
    base = a.number("cumulativeStart", 0)
    if a.key == "butterfly":
        require(np.all((x >= 0) & (y >= 0)), "Use nonnegative magnitudes on both sides.")
        idx = ordered(a, x + y)
        x = -x
    else:
        require(np.all((x <= base) & (y >= base)), "Each pair of limits must straddle the reference value.")
        idx = np.argsort(x - y, kind="stable")
    t = np.arange(len(labels))
    a.plot(
        "Comparison",
        "",
        "Value",
        [
            series(k, "floating", t, v[idx], np.full(len(t), base), v[idx], paint=i)
            for i, (k, v) in enumerate(zip(a.names[1:], [x, y]))
        ],
        categories=labels[idx],
        horizontal=True,
        rules=[["y", base, "Reference"]],
    )
    if a.key == "butterfly":
        a.note("Signs show direction. Negative plotted values represent the magnitude on the left.")


@method(
    "summary_columns",
    "Summary bars with supplied limits",
    PLOTS,
    "summary_columns",
    "Label, center, lower and upper limit. Alternatively use lower and upper distances from the center.",
    ["rangeMode", "graphOrientation"],
    4,
    4,
)
def summaries(a):
    names, x, l, h = a.complete(text=[0])
    if a.opt("rangeMode", "endpoints") == "delta":
        l, h = x - l, x + h
    require(np.all((l <= x) & (h >= x)), "Limits must contain their center.")
    a.plot(
        "Summary values",
        "",
        a.names[1],
        [series(a.names[1], "barerror", np.arange(len(x)), x, l, h, paint=0)],
        categories=names,
        legend=False,
        horizontal=a.opt("graphOrientation", "normal") == "horizontal",
    )
    a.note("The intervals use supplied values. No additional inference was performed.")


@method(
    "error_xy",
    "X and Y error bars",
    PLOTS,
    "xy_limits",
    "X, Y, X lower, X upper, Y lower, Y upper. Enter either limits or asymmetric distances.",
    ["rangeMode", "connect"],
    6,
    6,
)
def both_errors(a):
    x, y, l, h, b, t = a.complete()
    if a.opt("rangeMode", "endpoints") == "delta":
        l, h, b, t = x - l, x + h, y - b, y + t
    require(
        np.all((l <= x) & (h >= x) & (b <= y) & (t >= y)),
        "Every interval must contain its center. Use nonnegative distances.",
    )
    out = [series(a.names[1], "xyerror", x, y, l, h, b, t, paint=0)]
    if a.opt("connect", True):
        out.insert(0, series(a.names[1], "line", x, y, paint=0))
    a.plot("Uncertainty on both axes", *a.names[:2], out, legend=False)


@method(
    "quantile_band",
    "Quantile fan",
    PLOTS,
    "replicates",
    "X followed by replicate measurements per row. Draw the median with the inner and outer sample quantiles.",
    ["empiricalBand"],
    4,
    256,
)
def fan(a):
    rows = []
    outer = {"middle": 0.1, "wide": 0.05, "range": 0}[a.opt("empiricalBand", "middle")]
    for i, r in enumerate(a.rows):
        if missing(r[0]):
            continue
        x = finite(r[0], "X")
        v = np.asarray([finite(v, "observation") for v in r[1:] if not missing(v)])
        require(len(v) >= 3, f"Row {i + 1} needs at least three measurements.")
        rows.append([x, len(v), *np.quantile(v, [outer, 0.25, 0.5, 0.75, 1 - outer])])
    require(
        len(rows) >= 2 and np.all(np.diff([r[0] for r in rows]) > 0),
        "Use at least two rows ordered by increasing X.",
    )
    x, count, low, l, m, h, high = np.asarray(rows).T
    a.table(
        "Quantiles",
        [a.names[0], "N", f"P{100 * outer:g}", "P25", "Median", "P75", f"P{100 * (1 - outer):g}"],
        rows,
    )
    a.plot(
        "Sample quantiles",
        a.names[0],
        "Value",
        [series("Outer quantiles", "fan", x, m, low, high, l, h, paint=0)],
        legend=False,
    )
    a.note("Envelopes are interpolated sample quantiles, not confidence limits for an estimate.")


@method(
    "stack_area",
    "Stacked areas",
    PLOTS,
    "xy",
    XY + " Use increasing X and nonnegative magnitudes.",
    ["stackPercent"],
    3,
    32,
)
def stacked(a):
    x, *values = a.complete(minimum=2)
    require(np.all(np.diff(x) > 0), "Sort rows in strictly increasing X order.")
    data = np.asarray(values)
    require(np.all(data >= 0), "Use nonnegative magnitudes for stacked areas.")
    percent = a.opt("stackPercent", False)
    if percent:
        total = data.sum(axis=0)
        require(np.all(total > 0), "Each row requires a positive total for percentages.")
        data = 100 * data / total
    l = np.zeros(len(x))
    out = []
    for i, (name, y) in enumerate(zip(a.names[1:], data)):
        out.append(series(name, "stackArea", x, l + y, l, y, paint=i))
        l = l + y
    a.table("Plotted values", a.names, zip(x, *data))
    a.plot(
        "Composition",
        a.names[0],
        "Percent" if percent else "Value",
        out,
        bounds=[x[0], x[-1], 0, 100 if percent else None],
    )


@method(
    "rank",
    "Rank trajectories",
    PLOTS,
    "categories",
    "Stage names followed by score columns. Each series is ranked against the other columns within each stage.",
    ["rankMode"],
    3,
    32,
)
def bump(a):
    labels, *values = a.complete(text=[0], minimum=2)
    sign = -1 if a.opt("rankMode", "highest") == "highest" else 1
    ranks = stats.rankdata(sign * np.asarray(values), axis=0, method="average")
    t = np.arange(len(labels))
    a.table("Ranks", a.names, zip(labels, *ranks))
    a.plot(
        "Rank over time",
        a.names[0],
        "Rank",
        [series(name, "linepoints", t, v, paint=i) for i, (name, v) in enumerate(zip(a.names[1:], ranks))],
        categories=labels,
        invertY=True,
    )
    a.note("Tied values receive the mean rank.")


@method(
    "vector_field",
    "Vector field",
    PLOTS,
    "vectors",
    "Start X and Y followed by the two displacement components. Scale adjusts lengths in data units.",
    ["vectorScale"],
    4,
    4,
)
def vectors(a):
    x, y, u, v = a.complete()
    k = a.number("vectorScale", 1)
    length = np.hypot(u, v)
    angle = np.where(length > 0, np.degrees(np.arctan2(v, u)), np.nan)
    a.table(
        "Vectors",
        [*a.names, "Length", "Angle (degrees)"],
        zip(x, y, u, v, length, angle),
    )
    a.plot(
        "Vector field",
        a.names[0],
        a.names[1],
        [
            series(
                "Direction",
                "vectors",
                x,
                y,
                x + k * u,
                y + k * v,
                vectorScale=k,
                components=np.column_stack((u, v)).tolist(),
            )
        ],
        legend=False,
        equal=True,
    )
    a.note(
        "Lengths and angles use the original components. Angles run counterclockwise from positive X. Zero vectors have no direction. Use equal axis units to preserve visual angles."
    )


@method(
    "residuals_plot",
    "Differences from reference",
    PLOTS,
    "xy",
    "First column contains reference values. Plot every remaining column minus this reference against the reference.",
    ["distanceUnits", "corridor"],
    2,
    32,
)
def residuals(a):
    x, *values = a.complete()
    percent = a.opt("distanceUnits", False)
    if percent:
        require(np.all(x != 0), "Remove zero references to use percentages.")
    target = a.number("corridor", 0)
    rules = [["y", 0, "Zero"]]
    if target:
        rules.extend([["y", k * target, "Tolerance"] for k in (-1, 1)])
    y = (np.asarray(values) - x) * (100 / x if percent else 1)
    a.table("Differences", a.names, zip(x, *y))
    a.plot(
        "Differences",
        a.names[0],
        "Difference (%)" if percent else "Difference",
        [series(name, "points", x, v, paint=i) for i, (v, name) in enumerate(zip(y, a.names[1:]))],
        rules=rules,
    )


@method("sequence_plot", "Observation order", PLOTS, "groups", WIDE, ["mark"], 1, 32)
def sequence(a):
    out = []
    for j, key in enumerate(a.names):
        x = [i + 1 for i, row in enumerate(a.rows) if not missing(row[j])]
        y = a.col(j)
        out.append(series(key, a.opt("mark", "linepoints"), x, y, paint=j))
    a.plot("Observation order", "Row", "Value", out)


@method(
    "replicates_long",
    "Grouped XY with replicates",
    PLOTS,
    "rep_long",
    "X, series label and response. Repeated rows at the same X are summarized within each series.",
    ["error", "confidence", "connect", "showData"],
    3,
    3,
)
def long_replicates(a):
    x, g, y = a.complete(text=[1])
    out = []
    results = []
    names = a.levels(1, g)
    require(len(names) <= 32, "Select at most 32 series.")
    buckets = {name: {} for name in names}
    for t, name, v in zip(x, g, y):
        buckets[name].setdefault(t, []).append(v)
    for i, name in enumerate(names):
        rows = []
        for t, values in sorted(buckets[name].items()):
            v = np.asarray(values)
            require(
                len(v) >= 2 or a.opt("error", "ci") == "none",
                f"Provide replicates for {name} at {t:g} or select Mean only.",
            )
            m, l, h = summary_range(a, v)
            rows.append([t, m, l, h])
            results.append([t, name, len(v), m, l, h])
        if a.opt("showData", True):
            out.append(series(name, "nested", x[g == name], y[g == name], paint=i))
        out.append(
            series(name, "lineerror" if a.opt("connect", True) else "error", *np.asarray(rows).T, paint=i)
        )
    a.table("Summaries", [a.names[0], a.names[1], "N", "Center", "Low", "High"], results)
    a.plot(range_label(a), a.names[0], a.names[2], out)


@method(
    "dual_axis",
    "Two Y axes",
    PLOTS,
    "twoaxis",
    "X, left Y, right Y. For independent sampling times, select X1, Y1, X2, Y2 and turn on separate X columns.",
    ["pairX", "firstMark", "otherMark"],
    3,
    4,
)
@method(
    "combo",
    "Columns and line",
    PLOTS,
    "twoaxis",
    "Label, column height and line height. Both may share a scale or use separate axes.",
    ["otherMark", "useTwoAxes"],
    3,
    3,
)
def double_axis(a):
    combo = a.key == "combo"
    pair = not combo and a.opt("pairX", False)
    require(a.k == (4 if pair else 3), "Use four columns for independent X values or three for a shared X.")
    dual = not combo or a.opt("useTwoAxes", True)
    kinds = ["linepoints", "line", "points", "smooth", "stem", "step"]
    actions = [
        "bar" if combo else a.choice("firstMark", "linepoints", kinds),
        a.choice("otherMark", "linepoints", kinds),
    ]
    cats = []
    if combo:
        require(a.n <= 180, "Use up to 180 category labels.")
        require(not any(missing(r[0]) for r in a.rows), "Provide a category name for every row.")
        cats = [str(r[0])[:120] for r in a.rows]
    marks = []
    summary = []
    for j, shape in enumerate(actions):
        col = a.k - 1 if j else 1
        xc = 2 if pair and j else 0
        count = 0
        runs = []
        values = []
        for i, row in enumerate(a.rows):
            if missing(row[col]) or missing(row[xc]):
                if values:
                    runs.append(values)
                    values = []
                continue
            u = i if combo else finite(row[xc], a.names[xc])
            v = finite(row[col], a.names[col])
            values.append([u, v])
            count += 1
        if values:
            runs.append(values)
        require(count, "Each Y series needs at least one complete pair.")
        require(len(marks) + len(runs) <= 120, "Too many missing-data gaps. Choose a smaller range.")
        for k, r in enumerate(runs):
            if shape == "bar" and k:
                # A category retains its X slot even when a height is missing.
                marks[0]["points"].extend(r)
            else:
                marks.append(series(a.names[col], shape, *zip(*r), paint=j, continueSeries=bool(k)))
        summary.append([a.names[col], a.names[xc], count, a.n - count, "Second" if dual and j else "First"])
    a.table("Series", ["Y", "X", "Complete", "Omitted", "Default axis"], summary)
    a.plot(
        "Columns and line" if combo else "Two Y axes",
        a.names[0],
        a.names[1] if dual else "Value",
        marks,
        categories=cats,
        dual=dual,
    )
    if pair:
        a.note("Both X columns share one coordinate scale. Ensure their units are compatible.")
    if dual:
        a.note(
            "The Y axes have independent ranges. Check their labels before comparing slopes or apparent intersections."
        )
