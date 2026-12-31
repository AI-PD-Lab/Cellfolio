"""Plot recipes. Return editable values and geometry, never markup."""

import numpy as np
from scipy import stats
from core import method, require, interval, series, finite, missing
from summary import WIDE

PLOTS = "Make a graph"
XY = "First column X. One or more Y columns. Missing values break lines."
LABEL = "Category names in the first column. Remaining columns contain values."


@method("xy", "XY lines & points", PLOTS, "xy", XY, ["mark"], 2, 32)
def xy(a):
    shape = a.choice("mark", "linepoints", ["points", "line", "linepoints", "step", "area", "stem", "smooth"])
    curves = []
    for j in range(1, a.k):
        x = []
        y = []
        run = 0

        def flush():
            nonlocal run
            if len(x):
                curves.append(series(a.names[j], shape, x, y, paint=j - 1, continueSeries=bool(run)))
                run += 1
                x.clear()
                y.clear()

        for i, r in enumerate(a.rows):
            if missing(r[j]) or missing(r[0]):
                flush()
                continue
            x.append(finite(r[0], f"X in row {i + 1}"))
            y.append(finite(r[j], f"Y in row {i + 1}"))
        flush()
        require(run, "Every series needs at least one complete pair.")
    require(len(curves) <= 120, "Too many gaps. Select fewer series or remove empty rows.")
    a.plot("XY plot", a.names[0], a.names[1] if a.k == 2 else "Value", curves)


@method(
    "replicates",
    "XY replicates",
    PLOTS,
    "replicates",
    "X followed by adjacent series. Enter raw replicates or choose a saved summary and error format. Series width counts Y columns in each group.",
    ["seriesData", "seriesWidth", "seriesPoints", "error", "confidence", "connect"],
    3,
    256,
)
def xy_replicates(a):
    if a.opt("seriesData", "raw") != "raw" or a.opt("seriesWidth", 0) or a.opt("seriesPoints", False):
        from grouped_series import draw

        return draw(a)
    pts = []
    rows = []
    for i, r in enumerate(a.rows):
        x = finite(r[0], f"X in row {i + 1}")
        v = np.array([finite(u) for u in r[1:] if not missing(u)])
        require(len(v) >= 2, f"Use at least two observations in row {i + 1}.")
        center, lo, hi = summary_range(a, v)
        pts.append([x, center, lo, hi])
        rows.append([x, len(v), center, lo, hi])
    title = range_label(a)
    a.table(title, ["X", "N", "Center", "Low", "High"], rows)
    a.plot(
        title,
        a.names[0],
        "Response",
        [series(title, "lineerror" if a.opt("connect", True) else "error", *zip(*pts))],
        legend=False,
    )


def summary_range(a, v):
    mode = a.choice("error", "ci", ["ci", "sem", "sd", "iqr", "none"])
    center = np.mean(v)
    if mode == "iqr":
        return tuple(np.percentile(v, [50, 25, 75]))
    if mode == "ci":
        return (center, *interval(center, stats.sem(v), len(v) - 1, a.level))
    e = np.std(v, ddof=1) if mode == "sd" else stats.sem(v) if mode == "sem" else 0
    return (center, center - e, center + e)


def range_label(a):
    return {
        "iqr": "Median and IQR",
        "ci": f"Mean and {100 * a.level:g}% CI",
        "sd": "Mean ± SD",
        "sem": "Mean ± SEM",
        "none": "Mean",
    }[a.opt("error", "ci")]


@method("violin", "Violin plot", PLOTS, "groups", WIDE, ["showData", "bandwidth"], 1, 32)
@method("boxplot", "Box and whiskers", PLOTS, "groups", WIDE, ["showData"], 1, 32)
@method("dotplot", "Individual observations", PLOTS, "groups", WIDE, ["error", "confidence"], 1, 32)
@method(
    "meanbar", "Bars with individual values", PLOTS, "groups", WIDE, ["error", "confidence", "showData"], 1, 32
)
@method(
    "before_after",
    "Before and after",
    PLOTS,
    "paired",
    "One matched observation per condition and row.",
    [],
    2,
    24,
)
def plot_group(a):
    paired = a.key == "before_after"
    groups = a.complete(minimum=1) if paired else a.groups(2)
    if paired:
        require(len(groups[0]) <= 300, "Use up to 300 paired observations.")
        curves = [series("Pair", "link", np.arange(a.k), v, paint=0) for v in zip(*groups)]
        curves.extend(
            series(name, "points", np.full(len(v), j), v, paint=j)
            for j, (name, v) in enumerate(zip(a.names, groups))
        )
        a.plot("Matched observations", "", "Value", curves, categories=a.names, legend=False)
        return
    group_drawing(a, groups, a.key)


def group_drawing(a, groups, kind):
    if kind in {"raincloud", "beeswarm"}:
        from charts import grouped

        return grouped(a, groups, a.names, kind, tests=a.pairs)
    require(min(map(len, groups)) >= 2, "Use at least two observations per group for summaries.")
    curves = []
    details = []
    for i, (name, v) in enumerate(zip(a.names, groups)):
        if kind in ("boxplot", "violin"):
            q1, mid, q3 = np.percentile(v, [25, 50, 75])
            low = min(v[v >= q1 - 1.5 * (q3 - q1)])
            high = max(v[v <= q3 + 1.5 * (q3 - q1)])
            if kind == "violin":
                require(np.ptp(v) > 0, "A violin plot requires variation in each group.")
                bandwidth = a.choice("bandwidth", "scott", ["scott", "silverman"])
                grid = np.linspace(min(v), max(v), 96)
                density = stats.gaussian_kde(v, bw_method=bandwidth)(grid)
                curves.append(
                    series(name, "violin", np.full(len(grid), i), grid, density / density.max(), paint=i)
                )
            curves.append(
                series(name, "box", [i], [mid], [q1], [q3], [low], [high], paint=i, narrow=kind == "violin")
            )
            details.append([name, len(v), mid, q1, q3, low, high])
            if not a.opt("showData", True):
                unusual = v[(v < low) | (v > high)]
                if len(unusual):
                    curves.append(series(name, "points", np.full(len(unusual), i), unusual, paint=i))
        else:
            c, lo, hi = summary_range(a, v)
            details.append([name, len(v), c, lo, hi])
            curves.append(
                series(name, "barerror" if kind == "meanbar" else "cap", [i], [c], [lo], [hi], paint=i)
            )
        if kind == "dotplot" or a.opt("showData", True):
            curves.append(series(name, "strip", np.full(len(v), i), v, paint=i))
    title = {"boxplot": "Box and whiskers", "violin": "Violin plot"}.get(kind, a.meta["title"])
    if kind in ("boxplot", "violin"):
        h = ["Group", "N", "Median", "Q1", "Q3", "Low whisker", "High whisker"]
        a.note(
            "Boxes span interpolated quartiles. Whiskers end at the most extreme observations within 1.5 IQR of the box."
        )
        if kind == "violin":
            a.note("Gaussian kernel density, bounded by the observed range and scaled to equal peak width.")
    else:
        h = ["Group", "N", "Center", "Low", "High"]
        title = range_label(a)
    a.table("Plotted values", h, details)
    a.plot(title, "", "Value", curves, categories=a.names, legend=False, tests=a.pairs)


@method("bars", "Grouped & stacked bars", PLOTS, "categories", LABEL, ["barMode"], 2, 32)
def bars(a):
    labels, *values = a.complete(text=[0])
    require(len(labels) <= 160, "Use at most 160 categories.")
    mode = a.choice("barMode", "bar", ["bar", "stack", "percent", "horizontal"])
    if mode in ("stack", "percent"):
        require(np.min(values) >= 0, "Stacked bars use nonnegative values.")
        if mode == "percent":
            total = np.sum(values, axis=0)
            require(np.all(total > 0), "One or more totals are zero.")
            values = 100 * np.asarray(values) / total
    curves = [
        series(n, "stack" if mode in ("stack", "percent") else "bar", np.arange(len(v)), v)
        for n, v in zip(a.names[1:], values)
    ]
    a.plot(
        "Composition" if mode in ("stack", "percent") else "Comparison",
        a.names[0],
        "Share (%)" if mode == "percent" else "Value",
        curves,
        categories=labels,
        horizontal=mode == "horizontal",
    )


@method(
    "bubble",
    "Bubble plot",
    PLOTS,
    "bubble",
    "X, Y and a nonnegative bubble area. Optional fourth column for point labels.",
    [],
    3,
    4,
)
def bubble(a):
    x, y, v, *labels = a.complete(text=[3])
    require(np.all(v >= 0) and max(v) > 0, "Areas must be nonnegative and not all zero.")
    a.plot(
        "Bubble plot",
        a.names[0],
        a.names[1],
        [series(a.names[2], "bubble", x, y, v, labels=labels[0] if labels else [])],
        legend=False,
    )
    a.note("Bubble area is proportional to " + a.names[2] + ".")


@method("heatmap", "Heatmap", PLOTS, "categories", LABEL, ["cluster", "standardize"], 2, 121)
def heatmap(a):
    names, *values = a.complete(text=[0])
    x = np.array(values).T
    h = np.array(a.names[1:])
    require(len(names) <= 150, "Use up to 150 rows.")
    if a.opt("standardize", True):
        sd = x.std(0)
        require(np.all(sd > 0), "Turn off standardization or remove constant columns.")
        x = (x - x.mean(0)) / sd
    if a.opt("cluster", False):
        from scipy.cluster.hierarchy import linkage, leaves_list

        index = lambda data: leaves_list(linkage(data, method="average")) if len(data) > 1 else np.array([0])
        ri = index(x)
        ci = index(x.T)
        x = x[ri, :][:, ci]
        names = names[ri]
        h = h[ci]
        a.note(
            "Rows and columns are ordered by average-linkage hierarchical clustering using Euclidean distance."
        )
    yy, xx = np.indices(x.shape)
    a.table("Heatmap values", [a.names[0], *h], [[name, *r] for name, r in zip(names, x)])
    a.plot(
        "Heatmap",
        "",
        "",
        [series("Value", "heat", xx.ravel(), yy.ravel(), x.ravel())],
        categories=h,
        rowLabels=names,
        legend=False,
    )


@method(
    "intervals",
    "Ribbon, error bars or forest plot",
    PLOTS,
    "interval",
    "X or label, estimate, absolute lower limit, absolute upper limit. Use a forest plot for named rows.",
    ["intervalStyle"],
    4,
    4,
)
def intervals(a):
    mode = a.choice("intervalStyle", "band", ["band", "error", "lineerror", "forest"])
    names, y, l, h = a.complete(text=[0] if mode == "forest" else [])
    require(np.all((l <= y) & (y <= h)), "Lower and upper limits must contain each estimate.")
    if mode == "forest":
        x = np.arange(len(y))
        require(len(y) <= 80, "Use at most 80 estimates.")
    else:
        x = names
        if mode == "band":
            require(np.all(np.diff(x) > 0), "Sort the rows by increasing X for the ribbon.")
    a.plot(
        "Estimates",
        a.names[0],
        a.names[1],
        [series(a.names[1], "error" if mode == "forest" else mode, x, y, l, h)],
        categories=names if mode == "forest" else [],
        horizontal=mode == "forest",
        legend=False,
    )


@method(
    "volcano",
    "Volcano plot",
    PLOTS,
    "volcano",
    "Signed log₂ change and p value. Optional third column for labels. Use adjusted probabilities when appropriate.",
    ["pThreshold", "changeThreshold", "topLabels"],
    2,
    3,
)
def volcano(a):
    x, p, *labels = a.complete(text=[2])
    require(min(p) > 0 and max(p) <= 1, "Use probabilities above zero and at most one.")
    threshold = a.number("pThreshold", 0.05, 1e-100, 1)
    delta = a.number("changeThreshold", 1, 0, 1e6)
    count = a.int("topLabels", 6, 0, 40)
    up = (p <= threshold) & (x >= delta)
    down = (p <= threshold) & (x <= -delta) & ~up
    z = -np.log10(p)
    top = set(np.argsort(p)[:count])
    curves = []
    for i, (name, selection) in enumerate([("Other", ~(up | down)), ("Lower", down), ("Higher", up)]):
        ids = np.where(selection)[0]
        if len(ids):
            curves.append(
                series(
                    name,
                    "points",
                    x[ids],
                    z[ids],
                    labels=[str(labels[0][j]) if labels and j in top else "" for j in ids],
                    paint=[5, 0, 1][i],
                )
            )
    a.plot(
        "Volcano plot",
        a.names[0],
        "−log₁₀ p",
        curves,
        rules=[["x", -delta], ["x", delta], ["y", -np.log10(threshold)]],
    )
    a.table(
        "Thresholds",
        ["Class", "Count"],
        [["Lower", down.sum()], ["Other", (~(up | down)).sum()], ["Higher", up.sum()]],
    )
    a.note("Probabilities are plotted as supplied. No additional multiple-testing adjustment was applied.")


@method(
    "pie",
    "Pie & donut",
    PLOTS,
    "categories",
    "Category in the first column and a positive quantity in the second.",
    ["donut"],
    2,
    2,
)
def pie(a):
    names, v = a.complete(text=[0])
    require(len(names) <= 25 and np.all(v > 0), "Use up to 25 positive slices.")
    a.table(
        "Composition", ["Category", "Value", "Percent"], [[n, x, 100 * x / sum(v)] for n, x in zip(names, v)]
    )
    a.plot(
        a.names[1],
        "",
        "",
        [series("Composition", "donut" if a.opt("donut", True) else "pie", range(len(v)), v)],
        categories=names,
    )


@method(
    "qq",
    "Quantile comparison",
    PLOTS,
    "groups",
    "Compare two numeric columns using their sample quantiles.",
    [],
    2,
    2,
)
def qq(a):
    x, y = a.groups()
    q = np.linspace(0, 1, min(len(x), len(y)))
    a.plot(
        "Quantile comparison",
        *a.names,
        [
            series("Quantiles", "points", np.quantile(x, q), np.quantile(y, q)),
            series("Identity", "dash", [min(x), max(x)], [min(x), max(x)]),
        ],
        legend=False,
    )
