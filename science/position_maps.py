"""Sparse heatmaps. Read measured values without inventing zeros or shifting positions."""

from collections import Counter, defaultdict
import re
import numpy as np
from core import category_label
from core import method, require, finite, integer, missing, series
from plots import PLOTS

SIZES = {
    "6": (2, 3),
    "12": (3, 4),
    "24": (4, 6),
    "48": (6, 8),
    "96": (8, 12),
    "384": (16, 24),
    "1536": (32, 48),
    "3456": (48, 72),
}
SUMMARIES = ["error", "mean", "median", "min", "max", "sum", "count", "mode"]
SCALES = [
    "none",
    "row",
    "column",
    "global",
    "centerRow",
    "centerColumn",
    "rangeRow",
    "rangeColumn",
    "log2",
    "log10",
]
VALUES = ["mapValues", "mapSummary", "mapScale"]
PLATE = ["plateSize", "plateRows", "plateColumns"]


def register(c, a, select, number, check, vector):
    c.update(
        plateSize=select(
            "Layout",
            "auto=Smallest standard size|extent=To last row and column|"
            + "|".join(f"{size}={size}  ·  {n} × {m}" for size, (n, m) in SIZES.items())
            + "|custom=Custom",
        ),
        plateRows=number("Rows for custom layout", 8, 1, 160, 1),
        plateColumns=number("Columns for custom layout", 12, 1, 200, 1),
        plateAddress=select("Location columns", "well=Address and value|pair=Row, column and value"),
        mapValues=select("Cell contents", "number=Numbers|category=Categories"),
        mapSummary=select(
            "Repeated positions",
            "error=Require unique positions|mean=Mean|median=Median|min=Minimum|max=Maximum|sum=Sum|count=Count nonblank values|mode=Most frequent category",
        ),
        mapScale=select(
            "Value transformation",
            "none=Original scale|row=Z-score by row|column=Z-score by column|global=Z-score across all cells|centerRow=Center rows|centerColumn=Center columns|rangeRow=Scale rows to 0–1|rangeColumn=Scale columns to 0–1|log2=Log₂|log10=Log₁₀",
        ),
        mapOrder=select("Axis order", "input=As entered|natural=Natural sort|reverse=Reverse order"),
    )
    a.update(
        plate_map="well plate heatmap long locations A01 position color coded signals grid circles",
        plate_grid="well plate heat map matrix wide rounded wells plate grid intensity",
        factor_map="sparse heatmap pivot factor rows columns categorical values matrix aggregate",
        sparse_map="heat map heatmap matrix wide sparse categorical missing values tile map",
    )


def sample(name, rng):
    if name not in ("plate_map", "plate_grid", "factor_map", "sparse_map"):
        return None
    h, w = (8, 12) if name.startswith("plate") else (6, 8)
    data = []
    for i in range(h):
        row = []
        for j in range(w):
            value = 1.6 * np.cos(0.61 * j - 0.4 * i) + 1.4 * np.sin(i * 0.52) - 0.25 * i + 0.2 * rng.normal()
            row.append(None if (i, j) in ((0, 3), (4, 7), (5, 0)) else round(value, 2))
        data.append(row)
    if name == "plate_map":
        return ["Position", "Signal"], [
            [letters(i + 1) + str(j + 1), data[i][j]] for i in range(h) for j in range(w)
        ]
    if name == "factor_map":
        return ["Feature", "Time", "Score"], [
            [f"Set {i + 1}", f"T{j + 1}", data[i][j]] for i in range(h) for j in range(w)
        ]
    return ["Row", *[str(i + 1) for i in range(w)]], [[letters(i + 1), *row] for i, row in enumerate(data)]


def letters(n):
    label = ""
    while n:
        n, r = divmod(n - 1, 26)
        label = chr(65 + r) + label
    return label


def label(v, title):
    require(not missing(v), f"Enter {title}. Empty values are allowed only in data cells.")
    s = category_label(v)
    require(len(s) <= 120, f"Keep {title} under 121 characters.")
    return s


def vertical(v):
    if isinstance(v, str) and re.fullmatch(r"[a-zA-Z]{1,2}", v.strip()):
        n = 0
        for char in v.strip().upper():
            n = 26 * n + ord(char) - 64
        require(n <= 160, "Use rows A–FD or 1–160.")
        return n
    return integer(v, "row", 1, 160)


def address(v):
    text = label(v, "the position")
    hit = re.fullmatch(r"([a-zA-Z]{1,2})[\s:._-]*0*([1-9][0-9]{0,2})", text)
    require(hit, f"Use a position such as A01 or AB12. Check “{text}”.")
    return vertical(hit[1]), integer(hit[2], "column", 1, 200)


def layout(a, extent):
    size = a.choice("plateSize", "auto", ["auto", "extent", "custom", *SIZES])
    if size == "auto":
        dims = next(((r, c) for r, c in SIZES.values() if r >= extent[0] and c >= extent[1]), extent)
    elif size == "extent":
        dims = extent
    elif size == "custom":
        dims = (a.int("plateRows", 8, 1, 160), a.int("plateColumns", 12, 1, 200))
    else:
        dims = SIZES[size]
    require(
        dims[0] >= extent[0] and dims[1] >= extent[1],
        f"The data reach {letters(extent[0])}{extent[1]}. Choose a larger layout.",
    )
    if size == "auto":
        a.note(
            f"Used {dims[0]} rows and {dims[1]} columns to fit the observed addresses. Set the exact plate size if additional positions are empty."
        )
    return dims


def positions(a, plate, wide):
    locations = []
    if wide:
        columns = a.names[1:]
        if plate:
            if all(re.fullmatch(r"[0-9]+", s) for s in columns):
                columns = [integer(s, "column", 1, 200) for s in columns]
                require(
                    len(set(columns)) == len(columns),
                    "Each numeric column heading must identify a different position.",
                )
            else:
                require(
                    not any(re.fullmatch(r"[0-9]+", s) for s in columns),
                    "Use all numeric column names or a set of nonnumeric headers in left-to-right order.",
                )
                require(len(columns) <= 200, "Choose up to 200 values per row.")
                columns = list(range(1, a.k))
                a.note("Nonnumeric headers were mapped to columns 1 onward in worksheet order.")
        for row in a.rows:
            v = vertical(row[0]) if plate else label(row[0], "a row name")
            locations.extend((v, c, x) for c, x in zip(columns, row[1:]))
    elif plate:
        kind = a.choice("plateAddress", "well", ["well", "pair"])
        require(
            a.k == (2 if kind == "well" else 3),
            "Choose Address and value for two columns or Row, column and value for three.",
        )
        for r in a.rows:
            if all(missing(x) for x in r):
                continue
            u, v = address(r[0]) if kind == "well" else (vertical(r[0]), integer(r[1], "column", 1, 200))
            locations.append((u, v, r[-1]))
    else:
        for r in a.rows:
            if all(missing(x) for x in r):
                continue
            locations.append((label(r[0], "a row factor"), label(r[1], "a column factor"), r[2]))
    require(locations, "Enter at least one position.")
    if plate:
        rows, cols = layout(a, (max(r[0] for r in locations), max(r[1] for r in locations)))
        return (
            [letters(i + 1) for i in range(rows)],
            [str(i + 1) for i in range(cols)],
            [(u - 1, v - 1, x) for u, v, x in locations],
        )
    order = a.choice("mapOrder", "input", ["input", "natural", "reverse"])

    def axis(k):
        values = a.levels(k, (row[k] for row in locations))
        if order == "natural":
            return sorted(
                values,
                key=lambda v: tuple(
                    int(s) if i % 2 else s.casefold() for i, s in enumerate(re.split(r"([0-9]+)", v))
                ),
            )
        return list(reversed(values)) if order == "reverse" else values

    y, x = axis(0), axis(1)
    require(
        len(y) <= 250 and len(x) <= 200 and len(x) * len(y) <= 40000,
        "Use at most 250 rows, 200 columns and 40,000 cells.",
    )
    lookup_y = {s: i for i, s in enumerate(y)}
    lookup_x = {s: i for i, s in enumerate(x)}
    return y, x, [(lookup_y[u], lookup_x[v], z) for u, v, z in locations]


def transform(a, cells, scale):
    if scale == "none":
        return cells
    if scale in ("log2", "log10"):
        require(all(v > 0 for v in cells.values()), "Log scaling needs strictly positive cell values.")
        fun = np.log2 if scale == "log2" else np.log10
        a.note(f"Plotted {scale} of each displayed summary. Empty cells remain empty.")
        return {k: float(fun(v)) for k, v in cells.items()}
    blocks = defaultdict(list)
    for k in cells:
        i = 0 if scale.lower().endswith("row") else 1
        blocks[k[i] if scale != "global" else 0].append(k)
    output = {}
    skipped = 0
    for keys in blocks.values():
        vals = np.asarray([cells[k] for k in keys], float)
        if scale.startswith("center"):
            vals = vals - vals.mean()
        else:
            width = np.ptp(vals) if scale.startswith("range") else vals.std(ddof=0)
            if np.ptp(vals) == 0 or width == 0:
                skipped += 1
                continue
            center = vals.min() if scale.startswith("range") else vals.mean()
            vals = (vals - center) / width
        output.update(zip(keys, vals.tolist()))
    if skipped:
        a.note(
            f"Left {skipped} constant or single-value groups blank because the requested scaling is undefined."
        )
    if scale in ("row", "column", "global"):
        a.note(
            "Z-scores use the mean and population SD over observed cell summaries. Missing cells do not enter either calculation."
        )
    require(output, "No variable group remains. Choose original scale or centering instead.")
    return output


def summarize(a, data, categorical, method):
    groups = defaultdict(list)
    for u, v, x in data:
        if not missing(x):
            groups[u, v].append(
                label(x, "a category") if categorical or method == "count" else finite(x, "the measurement")
            )
    require(groups, "Include at least one measured value.")
    duplicates = sum(len(values) - 1 for values in groups.values())
    require(
        not duplicates or method != "error", "Repeated positions found. Choose how to combine repeated values."
    )
    require(
        not categorical or method in ("mode", "error", "count"),
        "Use a unique category at each position or combine repeated categories with the mode.",
    )
    require(categorical or method != "mode", "Select Categories to calculate the most frequent label.")
    if duplicates:
        a.note(
            f"Combined {duplicates} repeated values using {method}. The counts table reports contributing values."
        )
    out = {}
    for k, values in groups.items():
        if method == "count":
            out[k] = len(values)
        elif method == "mode":
            tally = Counter(values).most_common()
            require(
                len(tally) == 1 or tally[0][1] > tally[1][1],
                "There is no unique most frequent category at a repeated position.",
            )
            out[k] = tally[0][0]
        elif method == "error":
            out[k] = values[0]
        else:
            out[k] = float(
                {"mean": np.mean, "median": np.median, "min": min, "max": max, "sum": sum}[method](values)
            )
    return out, {k: len(values) for k, values in groups.items()}


@method(
    "plate_map",
    "Well plate · position list",
    PLOTS,
    "plate",
    "Choose address and value (A1 or A01), or change the location format for row, column and value. Missing wells stay empty.",
    ["plateAddress", *PLATE, *VALUES],
    2,
    3,
)
@method(
    "plate_grid",
    "Well plate · grid",
    PLOTS,
    "plate",
    "Choose a row letter or number and the value columns. Numeric headers set the column positions, other names use left-to-right order.",
    [*PLATE, *VALUES],
    2,
    201,
)
@method(
    "factor_map",
    "Heatmap · row and column factors",
    PLOTS,
    "factor_grid",
    "Choose row factor, column factor and value. Preserve empty combinations or combine repeats explicitly.",
    ["mapOrder", *VALUES],
    3,
    3,
)
@method(
    "sparse_map",
    "Heatmap · sparse grid",
    PLOTS,
    "sparse_grid",
    "Choose row labels and one or more value columns. Keep missing cells, text categories and constant rows.",
    ["mapOrder", *VALUES],
    2,
    201,
)
def map_grid(a):
    plate = a.key.startswith("plate")
    wide = a.key in ("plate_grid", "sparse_map")
    categorical = a.choice("mapValues", "number", ["number", "category"]) == "category"
    method = a.choice("mapSummary", "error", SUMMARIES)
    scale = a.choice("mapScale", "none", SCALES)
    rows, cols, data = positions(a, plate, wide)
    raw, counts = summarize(a, data, categorical, method)
    categorical = categorical and method != "count"
    require(not categorical or scale == "none", "Keep categories on the original scale.")

    def grid(name, d):
        a.table(
            name,
            ["Row label", *cols],
            [[row, *[d.get((i, j)) for j in range(len(cols))]] for i, row in enumerate(rows)],
        )

    grid("Measured values" if method == "error" else "Position summaries", raw)
    if any(v > 1 for v in counts.values()):
        grid("Observations per position", counts)
    values = transform(a, raw, scale)
    if scale != "none":
        grid("Displayed values", values)
    levels = list(dict.fromkeys(values.values())) if categorical else []
    require(len(levels) <= 32, "Use up to 32 categories for the legend.")
    lookup = {v: i for i, v in enumerate(levels)}
    if levels:
        cnt = Counter(values.values())
        a.table("Categories", ["Label", "Positions"], [[v, cnt[v]] for v in levels])
    ordered = sorted(values)
    empty = len(rows) * len(cols) - len(raw)
    if empty:
        a.note(
            f"{empty} of {len(rows) * len(cols)} positions have no measurement. Empty positions are not zeros."
        )
    name = "Well plate" if plate else "Heatmap"
    key = a.names[-1] if not wide else "Value"
    a.plot(
        name,
        "",
        "",
        [
            series(
                key,
                "heat",
                [k[1] for k in ordered],
                [k[0] for k in ordered],
                [lookup[values[k]] if levels else values[k] for k in ordered],
            )
        ],
        categories=cols,
        rowLabels=rows,
        legend=False,
        gridMeta={
            "plate": plate,
            "levels": levels,
            "counts": [counts[k] for k in ordered],
            "unit": key,
            "scale": scale,
        },
    )
