"""Reproducible preparation of tabular and XY data, with explicit missing-data policies."""

from collections import Counter, defaultdict
from datetime import datetime, timezone
import math
import numpy as np
from core import method, require, missing, finite, MAX_COLS, MAX_CELLS, MAX_ROWS
from summary import DATA
from sheet_formula import Formula, calculated, truth, FUNCS, GUIDE
import worksheet_windows


def register(c, a, select, number, check, vector):
    def expression(label, default, maximum=600):
        return dict(label=label, type="sheetExpression", default=default, maximum=maximum)

    def anchor(title, default):
        return select(
            title,
            default
            + "|first=First filled row|last=Last filled row|given=Entered value|start=Average of first rows|end=Average of last rows|row=Specific row",
        )

    units = "M=M|mM=mM|uM=µM|nM=nM|pM=pM|fM=fM|mgL=mg/L|ugml=µg/mL|ngml=ng/mL"
    merge = (
        "mean=Mean|median=Median|sum=Sum|sd=Sample SD|count=Count|first=First|last=Last|min=Minimum|max=Maximum"
    )
    c.update(
        worksheetMath=expression("Calculated columns", "Change = B - A", 1800),
        worksheetWhen=expression("Keep rows when", "B >= mean(B)"),
        includeInput=check("Keep selected input columns", True),
        keepFailed=check("Return rows that fail the condition"),
        showSourceRow=check("Include original row numbers"),
        inputUnit=select("Input units", "uM=µM|" + units.replace("uM=µM|", "")),
        outputUnit=select("Output units", units),
        doseTransform=select("Output scale", "log=Log₁₀|raw=Linear|neglog=−log₁₀|ln=Natural log"),
        doseInput=select("Input scale", "raw=Linear|log=Log₁₀|neglog=−log₁₀|ln=Natural log"),
        molecularMass=number("Molar mass (g/mol)", 500, 1e-12, 1e12),
        zeroDose=select(
            "Nonpositive log input", "error=Stop with a warning|omit=Omit that row|blank=Leave blank"
        ),
        keepFirst=check("Keep the first column as a label"),
        normLow=anchor("Low reference", "minimum=Minimum"),
        normHigh=anchor("High reference", "maximum=Maximum"),
        lowLevel=number("Low input", 0),
        highLevel=number("High input", 1),
        lowRows=number("Low row or count", 1, 1, 100000, 1),
        highRows=number("High row or count", 1, 1, 100000, 1),
        startAt=number("Output at low", 0),
        endAt=number("Output at high", 100),
        normAcross=select(
            "Normalize",
            "column=Each column|pooled=All values together|row=Each row|controls=First two columns are controls",
        ),
        restrictNorm=check("Clip to output range"),
        baselineFrom=select(
            "Baseline",
            "first=First observation|last=Last observation|min=Minimum|max=Maximum|mean=Column mean|median=Column median|column=First value column|row=Specific row|range=Average of first rows|fixed=Entered value",
        ),
        baselineDo=select(
            "Apply",
            "minus=Subtract|plus=Add|ratio=Divide|multiply=Multiply|percent=Percent of baseline|change=Percent change|log2=Log₂ ratio|invert=Baseline minus value",
        ),
        baselineValue=number("Baseline value", 1),
        baselineN=number("Row or count", 1, 1, 100000, 1),
        undefined=select("Undefined values", "blank=Leave blank|error=Stop with a warning"),
        fractionOver=select(
            "Divide by", "column=Column total|row=Row total|grand=Overall total|control=First value column"
        ),
        totalAbsolute=check("Use absolute values for totals"),
        asPercent=check("Show percent", True),
        rowFirst=number("Start at row", 1, 1, 100000, 1),
        rowLast=number("End at row · 0 for last", 0, 0, 100000, 1),
        rowStride=number("Step", 2, 1, 100000, 1),
        rowRun=number("Rows per step", 1, 1, 100000, 1),
        thinMode=select(
            "Operation",
            "select=Keep selected|omit=Remove selected|average=Average each block|median=Median of each block",
        ),
        fillMode=select(
            "Fill blanks with",
            "linear=Linear interpolation|previous=Previous value|next=Next value|nearest=Nearest observation|mean=Column mean|median=Column median|fixed=Entered value|zero=Zero",
        ),
        extendEdges=check("Extend nearest values at ends"),
        fillConstant=number("Fill value", 0),
        fillGap=number("Maximum gap · 0 for all", 0, 0, 100000, 1),
        cleanSpaces=check("Trim and collapse spaces", True),
        cleanCase=select("Letter case", "none=Keep|lower=Lowercase|upper=Uppercase|title=Title case"),
        blankMode=select("Drop rows", "empty=Entirely blank|any=Any blank|none=Keep all"),
        duplicates=select(
            "Duplicates", "none=Keep|first=Keep first|last=Keep last|unique=Keep singletons only"
        ),
        keyCount=number("Key columns from left · 0 for all", 0, 0, 256, 1),
        sortColumn=number("First sort column", 1, 1, 256, 1),
        sortSecond=number("Second sort column · 0 for none", 0, 0, 256, 1),
        sortReverse=check("Descending"),
        sortType=select("Compare", "auto=Automatic|number=Numbers|text=Text"),
        summaryKeys=number("Grouping columns on left", 1, 1, 8, 1),
        summarizeMode=select("Statistic", merge),
        pivotMode=select("Duplicate cells", merge + "|error=Stop with a warning"),
        emptyZero=check("Fill empty combinations with zero"),
        unpivotKeys=number("Identifier columns to keep", 1, 0, 255, 1),
        keepBlankLong=check("Include blank measurements"),
        gridCount=number("Grid locations", 50, 2, 5000, 1),
        resampleMode=select(
            "Interpolate",
            "linear=Linear|pchip=Shape-preserving cubic|spline=Natural cubic spline|previous=Previous observation|nearest=Nearest observation",
        ),
        gridLog=check("Logarithmic X spacing"),
        gridRange=select("X range", "common=Overlap|union=Full range|custom=Enter limits"),
        gridStart=number("Start X", 0),
        gridEnd=number("End X", 10),
        intervalCount=number("Number of intervals", 8, 1, 5000, 1),
        xCenter=select("X values", "average=Mean of X|mid=Interval midpoint|left=Left edge"),
        dateFormat=select(
            "Input format",
            "iso=ISO date or datetime|dmy=DD/MM/YYYY|mdy=MM/DD/YYYY|europe=DD.MM.YYYY|seconds=Unix seconds|days=Days since 1970",
        ),
        dateUnit=select(
            "Output",
            "epoch=Days since 1970|unix=Unix seconds|dates=ISO dates|elapsed=Days from first|hours=Hours from first|minutes=Minutes from first|time=Decimal hours of day",
        ),
    )
    a.update(
        calculate="formula math expression spreadsheet derive transform custom columns math calculate add multiply subtract divide round conditional arithmetic group summary window moving averages aggregate grouped cumulative standardize rank countif sumif meanif",
        select_rows="filter rows select transform extract where subset search condition query specific keep remove",
        concentration="transform concentrations log dose to molar units serial dilution nM µM mg/l pM mg per liter X",
        normalize="normalize normalization scale transform min max reference positive negative control percentage",
        baseline="remove subtract baseline column math comparison ratio percent change fold change paired difference background",
        fractions="fraction of total percent proportions row column whole",
        thin_rows="prune rows subset thin downsample skip rows average reduce decimate",
        swap_xy="transpose X and Y coordinates switch axes reverse columns",
        fill_missing="impute fill interpolate forward backward missing data gaps previous carried",
        clean_rows="clean whitespace duplicates unique remove incomplete blanks trim clean",
        sort_rows="sort order rank variable key rearrange columns",
        summarize_by="group by aggregate summarize records combine tall long categorical grouped",
        pivot_table="pivot unstack grouped long tidy two way wide aggregate",
        unpivot="unpivot stack reshape convert grouped wide long tidy tall",
        bin_xy="reduce bin XY average replicate combine range",
        resample_xy="interpolate X regrid resample regular spline uneven missing values",
        date_values="convert dates times elapsed time duration clock ISO timestamp calendar",
    )


def sample(name, rng):
    if name in ("calculate", "select_rows"):
        return ["Before", "After", "Cohort"], [
            [x, x + i, "A" if j < 4 else "B"]
            for j, (x, i) in enumerate(zip([9, 7, 10, 8, 3, 7, 8, 11], [4, 2, 7, -1, 6, 5, 0, 4]))
        ]
    if name == "concentration":
        return ["Dose", "Signal"], [
            [10.0**k, round(float(100 / (1 + 10 ** (-k))), 4)] for k in np.arange(-3, 3.2, 0.5)
        ]
    if name in ("normalize", "baseline", "fractions", "thin_rows", "swap_xy"):
        return ["Series A", "Series B", "Series C"], [
            [x, 2 * x + 3, 17 - x] for x in [2, 3, 4, 5, 6, 8, 9, 10, 13, 16]
        ]
    if name == "fill_missing":
        return ["A", "B"], [[None, 4], [3, None], [None, None], [None, 8], [6, 9], [7, None], [11, 12]]
    if name in ("sort_rows", "clean_rows"):
        return ["Class", "Visit", "Score"], [
            [" A ", 1, 5],
            ["B", 2, 6],
            ["A", 2, 4],
            ["B", 2, 6],
            [None, None, None],
            [" c", None, 3],
        ]
    if name in ("pivot_table", "summarize_by"):
        return ["Site", "Visit", "Response"], [
            [x, y, z]
            for x, y, z in [
                ["B", 1, 3],
                ["A", 2, 8],
                ["A", 2, 10],
                ["B", 2, 6],
                ["A", 1, 4],
                ["B", 3, 9],
                ["A", 1, 6],
            ]
        ]
    if name == "unpivot":
        return ["ID", "Before", "After"], [["A", 1, 3], ["B", 2, 6], ["C", 4, 9], ["D", 3, 8]]
    if name in ("bin_xy", "resample_xy"):
        x = np.sort(rng.uniform(1, 12, 65))
        return ["Time", "Signal", "Control"], [[t, np.sin(t * 0.68) + t / 4, np.cos(t / 2) + 2] for t in x]
    if name == "date_values":
        return ["Date", "Score"], [
            ["2025-08-01T10:00:00Z", 3],
            ["2025-08-02T12:15:00Z", 7],
            ["2025-08-05T13:00:00Z", 4],
        ]
    return None


def names(values):
    out = []
    seen = set()
    for v in values:
        base = str(v).strip()[:120] or "Column"
        s = base
        k = 1
        while s in seen:
            k += 1
            suffix = f" ({k})"
            s = base[: 120 - len(suffix)] + suffix
        seen.add(s)
        out.append(s)
    return out


def checked(a, title, headers, rows):
    require(rows, "No rows meet these settings.")
    require(
        len(rows) <= MAX_ROWS and len(headers) <= MAX_COLS and len(rows) * len(headers) <= MAX_CELLS,
        "The result is too large. Select fewer columns or rows.",
    )
    a.table(title, names(headers), rows)


def matrix(a, first=None):
    if first is None:
        first = int(a.opt("keepFirst", False))
    require(a.k > first, "Select at least one numeric value column.")
    data = np.array(
        [
            [np.nan if missing(v) else finite(v, a.names[j]) for j, v in enumerate(r[first:], first)]
            for r in a.rows
        ]
    )
    return first, data


def keep(a, title, first, data, exclude=0):
    checked(
        a,
        title,
        [*a.names[:first], *a.names[first + exclude :]],
        [r[:first] + v.tolist() for r, v in zip(a.rows, data)],
    )


def finite_values(a, x, y):
    mask = np.isfinite(x) & ~np.isfinite(y)
    if np.any(mask):
        require(
            a.opt("undefined", "blank") != "error",
            "The transformation is undefined for one or more cells. Check reference values and zeros.",
        )
        a.note(f"{int(mask.sum())} transformed values are undefined and have been left blank.")
    return np.where(np.isfinite(y), y, np.nan)


@method(
    "calculate",
    "Calculated columns",
    DATA,
    "calculator",
    "Add a named result on each line. Use input letters A, B and C in selection order, or refer to column headings with col().",
    ["worksheetMath", "includeInput"],
)
def calculator(a):
    calculated(a)


@method(
    "select_rows",
    "Filter by expression",
    DATA,
    "calculator",
    "Return the selected columns for rows that meet a condition. For example B >= mean(B) or A == 'Test'.",
    ["worksheetWhen", "keepFailed", "showSourceRow"],
)
def filter_rows(a):
    mask = truth(Formula(a).read(a.opt("worksheetWhen", "B >= mean(B)" if a.k > 1 else "A >= mean(A)")))
    if a.opt("keepFailed", False):
        mask = ~mask
    number = a.opt("showSourceRow", False)
    rows = [([i + 1] if number else []) + r for i, r in enumerate(a.rows) if mask[i]]
    checked(a, "Filtered rows", (["Input row"] if number else []) + a.names, rows)
    a.note(f"Kept {len(rows)} of {a.n} rows in the source order.")


def unit_molar(symbol, mass):
    # mass input is converted to g/L, then divided by g/mol.
    if symbol in ("mgL", "ugml", "ngml"):
        return (1e-6 if symbol == "ngml" else 1e-3) / mass
    return {"M": 1, "mM": 1e-3, "uM": 1e-6, "nM": 1e-9, "pM": 1e-12, "fM": 1e-15}[symbol]


@method(
    "concentration",
    "Convert concentrations",
    DATA,
    "dosex",
    "Convert X concentrations between molar or mass units. Other selected columns are carried through unchanged.",
    ["inputUnit", "doseInput", "outputUnit", "doseTransform", "molecularMass", "zeroDose"],
)
def dose(a):
    unit = a.opt("inputUnit", "uM")
    output = a.opt("outputUnit", "M")
    yscale = a.opt("doseTransform", "log")
    xscale = a.opt("doseInput", "raw")
    mass = a.number("molecularMass", 500, 1e-12, 1e12)
    factor = unit_molar(unit, mass) / unit_molar(output, mass)
    shown = {"uM": "µM", "ugml": "µg/mL", "mgL": "mg/L", "ngml": "ng/mL"}.get(output, output)
    label = {"raw": "X", "log": "log₁₀ X", "neglog": "−log₁₀ X", "ln": "ln X"}[yscale] + f" ({shown})"
    rows = []
    skipped = 0
    for i, r in enumerate(a.rows):
        v = r[0]
        if missing(v):
            rows.append([None, *r[1:]])
            continue
        x = finite(v, f"X at row {i + 1}")
        if xscale == "raw" and x <= 0:
            require(x == 0 or yscale != "raw", "Use nonnegative linear concentrations.")
            if yscale == "raw":
                result = 0.0
            else:
                mode = a.opt("zeroDose", "error")
                require(
                    mode != "error",
                    f"The logarithm is undefined at row {i + 1}. Choose how to handle nonpositive values.",
                )
                skipped += 1
                if mode == "omit":
                    continue
                result = None
        else:
            lx = (
                math.log10(x)
                if xscale == "raw"
                else x
                if xscale == "log"
                else -x
                if xscale == "neglog"
                else x / math.log(10)
            ) + math.log10(factor)
            if yscale == "raw":
                require(
                    -300 <= lx <= 100, "This transformed concentration is outside the supported numeric range."
                )
                result = 10.0**lx
            else:
                result = lx if yscale == "log" else -lx if yscale == "neglog" else lx * math.log(10)
        rows.append([result, *r[1:]])
    require(any(r[0] is not None for r in rows), "No positive concentrations remain.")
    checked(a, "Converted concentrations", [label, *a.names[1:]], rows)
    if skipped:
        a.note(f"Handled {skipped} nonpositive concentrations using the selected rule.")
    if (unit in ("mgL", "ugml", "ngml")) != (output in ("mgL", "ugml", "ngml")):
        a.note(
            f"Mass and molarity use a molar mass of {mass:g} g/mol. Check that value before using the conversion."
        )
    a.note(
        "Logarithms use numerical concentrations in the specified units. Any logarithmic input is converted before units are changed."
    )


def ref(a, data, name, axis):
    low = name == "low"
    k = a.opt("normLow" if low else "normHigh", "minimum" if low else "maximum")
    n = a.int(name + "Rows", 1, 1, 100000)
    if k == "given":
        return a.number(name + "Level", 0 if low else 1)
    if axis is None:
        data = data.reshape(-1, 1)
        axis = 0
    transposed = data if axis == 0 else data.T
    if k == "row":
        require(n <= transposed.shape[0], "Choose a reference row inside the selected range.")
        stat = transposed[n - 1]
    elif k in ("start", "end"):
        require(n <= transposed.shape[0], "Choose a smaller number of reference values.")
        stat = np.nanmean(transposed[:n] if k == "start" else transposed[-n:], axis=0)
    elif k in ("first", "last"):
        v = transposed if k == "first" else transposed[::-1, :]
        valid = np.isfinite(v)
        stat = np.where(valid.any(axis=0), v[np.argmax(valid, axis=0), np.arange(v.shape[1])], np.nan)
    else:
        stat = (np.nanmin if k == "minimum" else np.nanmax)(data, axis=axis)
    return stat[None, :] if axis == 0 else stat[:, None]


@method(
    "normalize",
    "Normalize to references",
    DATA,
    "numeric",
    "Map low and high references to any output interval. Choose column, row, pooled or two paired control columns.",
    [
        "keepFirst",
        "normAcross",
        "normLow",
        "lowLevel",
        "lowRows",
        "normHigh",
        "highLevel",
        "highRows",
        "startAt",
        "endAt",
        "restrictNorm",
        "undefined",
    ],
)
def normalize(a):
    first, x = matrix(a)
    mode = a.opt("normAcross", "column")
    target = a.number("startAt", 0)
    upper = a.number("endAt", 100)
    require(target != upper, "Use two different output values.")
    controls = mode == "controls"
    if controls:
        require(x.shape[1] >= 3, "Select two control columns followed by measurements.")
        lo = x[:, :1]
        hi = x[:, 1:2]
        x = x[:, 2:]
    else:
        axis = {"column": 0, "row": 1, "pooled": None}[mode]
        lo = ref(a, x, "low", axis)
        hi = ref(a, x, "high", axis)
    with np.errstate(all="ignore"):
        z = target + (x - lo) * (upper - target) / (hi - lo)
    z = finite_values(a, x, z)
    require(np.isfinite(z).any(), "No valid normalized values. Check that high and low references differ.")
    if a.opt("restrictNorm", False):
        z = np.clip(z, min(target, upper), max(target, upper))
    keep(a, "Normalized values", first, z, 2 if controls else 0)
    if mode == "column":
        n = x.shape[1]
        a.table(
            "Reference levels",
            ["Column", "Low", "High"],
            list(zip(a.names[first:], np.broadcast_to(lo, (1, n))[0], np.broadcast_to(hi, (1, n))[0])),
        )
    elif mode == "pooled":
        a.table(
            "Reference levels", ["Low", "High"], [[float(np.asarray(lo).item()), float(np.asarray(hi).item())]]
        )
    else:
        a.table(
            "Reference levels",
            ["Row", "Low", "High"],
            list(
                zip(range(1, a.n + 1), np.broadcast_to(lo, (a.n, 1))[:, 0], np.broadcast_to(hi, (a.n, 1))[:, 0])
            ),
        )
    a.note(
        "Reference rows count from 1. Row normalization uses column positions for these settings. Pooled references use row-major order."
    )


@method(
    "baseline",
    "Baseline and column math",
    DATA,
    "numeric",
    "Subtract or combine a per-column baseline, a reference column, a row or a constant. Missing inputs remain blank.",
    ["keepFirst", "baselineFrom", "baselineN", "baselineValue", "baselineDo", "undefined"],
)
def baseline(a):
    first, x = matrix(a)
    k = a.opt("baselineFrom", "first")
    n = a.int("baselineN", 1, 1, 100000)
    if k == "column":
        require(x.shape[1] >= 2, "Choose a reference column followed by measurements.")
        ref = x[:, :1]
        x = x[:, 1:]
    elif k == "fixed":
        ref = a.number("baselineValue", 1)
    elif k in ("row", "range"):
        require(n <= len(x), "Choose a baseline inside the worksheet.")
        ref = x[n - 1] if k == "row" else np.nanmean(x[:n], axis=0)
    elif k in ("first", "last"):
        y = x if k == "first" else x[::-1]
        ref = y[np.argmax(np.isfinite(y), axis=0), np.arange(y.shape[1])]
    else:
        ref = {"mean": np.nanmean, "median": np.nanmedian, "min": np.nanmin, "max": np.nanmax}[k](x, axis=0)
    operation = a.opt("baselineDo", "minus")
    with np.errstate(all="ignore"):
        z = {
            "minus": lambda: x - ref,
            "plus": lambda: x + ref,
            "multiply": lambda: x * ref,
            "ratio": lambda: x / ref,
            "change": lambda: 100 * (x - ref) / ref,
            "percent": lambda: 100 * x / ref,
            "invert": lambda: ref - x,
            "log2": lambda: np.log2(x / ref),
        }[operation]()
    keep(a, "Baseline-adjusted values", first, finite_values(a, x, z), int(k == "column"))
    if k != "column":
        a.table(
            "Baselines",
            ["Column", "Reference"],
            list(zip(a.names[first:], np.broadcast_to(ref, (x.shape[1],)))),
        )
    if k == "column":
        a.note("The first value column is the row-matched reference. It is not repeated in the output.")


@method(
    "fractions",
    "Fraction of total",
    DATA,
    "numeric",
    "Divide by a row, column or overall sum. Select a reference column to compare each row to a control.",
    ["keepFirst", "fractionOver", "totalAbsolute", "asPercent", "undefined"],
)
def fractions(a):
    first, x = matrix(a)
    k = a.opt("fractionOver", "column")
    obs = np.abs(x) if a.opt("totalAbsolute", False) else x
    if k == "control":
        require(x.shape[1] >= 2, "Use two or more numeric columns.")
        totals = obs[:, :1]
        x = x[:, 1:]
    else:
        totals = np.nansum(obs, axis={"row": 1, "column": 0, "grand": None}[k], keepdims=True)
    percent = a.opt("asPercent", True)
    with np.errstate(all="ignore"):
        z = x * (100 if percent else 1) / totals
    keep(a, "Percent" if percent else "Fractions", first, finite_values(a, x, z), int(k == "control"))
    a.note(
        "Missing values do not contribute to totals. A zero denominator gives a blank or stops the calculation, according to the selected setting."
    )


@method(
    "thin_rows",
    "Prune or pool rows",
    DATA,
    "worksheet",
    "Choose an inclusive row range, stride and block length. Merge numeric blocks or select rows without changing values.",
    ["rowFirst", "rowLast", "rowStride", "rowRun", "thinMode", "showSourceRow"],
)
def thin(a):
    start = a.int("rowFirst", 1, 1, a.n) - 1
    end = a.int("rowLast", 0, 0, a.n) or a.n
    require(end > start, "Choose a final row at or after the first.")
    step = a.int("rowStride", 2, 1, 100000)
    n = a.int("rowRun", 1, 1, step)
    mode = a.opt("thinMode", "select")
    number = a.opt("showSourceRow", False)
    rows = []
    if mode in ("select", "omit"):
        for i, r in enumerate(a.rows):
            if (start <= i < end and (i - start) % step < n) == (mode == "select"):
                rows.append(([i + 1] if number else []) + r)
    else:
        x = matrix(a, 0)[1]
        for j in range(start, end, step):
            v = x[j : min(j + n, end)]
            rows.append(
                ([j + 1] if number else [])
                + (np.nanmean if mode == "average" else np.nanmedian)(v, axis=0).tolist()
            )
    checked(a, "Selected rows", (["Input row"] if number else []) + a.names, rows)


@method(
    "swap_xy",
    "Transpose X and Y",
    DATA,
    "xy",
    "Use one X column followed by one or more Y columns. Each Y becomes the new X in a separate result.",
    [],
    2,
    40,
)
def swap_xy(a):
    for j in range(1, a.k):
        a.table(a.names[j] + " vs " + a.names[0], [a.names[j], a.names[0]], [[r[j], r[0]] for r in a.rows])
    a.note("Paired rows retain their original order, including blanks.")


@method(
    "fill_missing",
    "Fill missing values",
    DATA,
    "numeric",
    "Fill blank cells within each selected numeric column. A separate mask identifies cells that were filled. Row spacing is uniform.",
    ["keepFirst", "fillMode", "fillConstant", "extendEdges", "fillGap"],
)
def fill(a):
    first, x = matrix(a)
    k = a.opt("fillMode", "linear")
    limit = a.int("fillGap", 0, 0, 100000) or a.n
    extend = a.opt("extendEdges", False)
    z = x.copy()
    for j, col in enumerate(x.T):
        good = np.isfinite(col)
        known = np.flatnonzero(good)
        if not len(known) and k not in ("fixed", "zero"):
            continue
        sizes = np.diff(np.r_[-1, known, a.n]) - 1
        gaps = np.repeat(sizes, sizes)
        idx = np.flatnonzero(~good)[gaps <= limit]
        if not len(idx):
            continue
        if k in ("fixed", "zero", "mean", "median"):
            z[idx, j] = {
                "fixed": lambda: a.number("fillConstant", 0),
                "zero": lambda: 0,
                "mean": lambda: np.mean(col[known]),
                "median": lambda: np.median(col[known]),
            }[k]()
            continue
        if not extend:
            idx = idx[(idx > known[0]) & (idx < known[-1])]
        if k == "linear":
            z[idx, j] = np.interp(idx, known, col[known])
        else:
            hit = np.searchsorted(known, idx)
            low = known[np.maximum(hit - 1, 0)]
            high = known[np.minimum(hit, len(known) - 1)]
            at = (
                low
                if k == "previous"
                else high
                if k == "next"
                else np.where(idx - low <= high - idx, low, high)
            )
            z[idx, j] = col[at]
    mask = np.isfinite(z) & ~np.isfinite(x)
    keep(a, "Completed values", first, z)
    a.table("Imputed cells · 1 means filled", a.names[first:], mask.astype(int).tolist())
    a.note(
        f"Filled {mask.sum()} cells. Treat imputed values as estimates. Interpolation and distances are measured in rows, independent of any label column."
    )


@method(
    "clean_rows",
    "Clean rows and duplicates",
    DATA,
    "worksheet",
    "Standardize text, remove blanks and choose how to resolve duplicate rows or keys. All retained rows stay in source order.",
    ["cleanSpaces", "cleanCase", "blankMode", "duplicates", "keyCount", "showSourceRow"],
)
def clean_rows(a):
    mode = a.opt("cleanCase", "none")
    clean = a.opt("cleanSpaces", True)
    drop = a.opt("blankMode", "empty")
    duplicate = a.opt("duplicates", "none")
    n = a.int("keyCount", 0, 0, a.k) or a.k
    show = a.opt("showSourceRow", False)

    def tidy(v):
        if not isinstance(v, str):
            return v
        v = " ".join(v.split()) if clean else v
        text = {"none": lambda: v, "upper": v.upper, "lower": v.lower, "title": v.title}[mode]()
        require(len(text) <= 4096, "Trim long text values before changing case.")
        return text

    data = []
    for i, raw in enumerate(a.rows):
        r = list(map(tidy, raw))
        if (drop == "empty" and all(map(missing, r))) or (drop == "any" and any(map(missing, r))):
            continue
        key = tuple(None if missing(v) else v for v in r[:n])
        data.append((i, r, key))
    keys = Counter(key for _, _, key in data)
    seen = set()
    out = []
    for i, r, key in reversed(data) if duplicate == "last" else data:
        if duplicate == "unique" and keys[key] > 1:
            continue
        if duplicate in ("first", "last") and key in seen:
            continue
        seen.add(key)
        out.append(([i + 1] if show else []) + r)
    if duplicate == "last":
        out.reverse()
    checked(a, "Cleaned rows", (["Input row"] if show else []) + a.names, out)
    a.table(
        "Row audit",
        ["Input rows", "Dropped for blanks", "Duplicate keys", "Dropped for duplicates", "Retained rows"],
        [[a.n, a.n - len(data), sum(m > 1 for m in keys.values()), len(data) - len(out), len(out)]],
    )


@method(
    "sort_rows",
    "Sort rows",
    DATA,
    "worksheet",
    "Sort by one or two selected columns. Indices start at 1. Ties stay in source order and blanks sort last.",
    ["sortColumn", "sortSecond", "sortType", "sortReverse", "showSourceRow"],
)
def sort_rows(a):
    ix = a.int("sortColumn", 1, 1, a.k) - 1
    k = a.int("sortSecond", 0, 0, a.k)
    mode = a.opt("sortType", "auto")
    reverse = a.opt("sortReverse", False)
    show = a.opt("showSourceRow", False)
    rows = list(enumerate(a.rows))
    for j in [k - 1, ix] if k else [ix]:
        goods = [r for r in rows if not missing(r[1][j])]
        blanks = [r for r in rows if missing(r[1][j])]
        try:
            if mode == "text":
                raise ValueError()
            values = {i: finite(r[j], a.names[j]) for i, r in goods}
        except ValueError:
            if mode == "number":
                raise
            values = {i: str(r[j]).casefold() for i, r in goods}
        rows = sorted(goods, key=lambda r: values[r[0]], reverse=reverse) + blanks
    checked(
        a,
        "Ordered rows",
        (["Input row"] if show else []) + a.names,
        [([i + 1] if show else []) + r for i, r in rows],
    )


def statistic(values, k):
    if k == "count":
        return len(values)
    if not values:
        return None
    if k in ("first", "last"):
        return values[0 if k == "first" else -1]
    if k == "error":
        require(len(values) == 1, "There is more than one observation in a cell. Choose a summary.")
        return values[0]
    x = np.array([finite(v, "value to summarize") for v in values])
    if k == "sd":
        return np.std(x, ddof=1) if len(x) > 1 else None
    return {"mean": np.mean, "median": np.median, "sum": np.sum, "min": np.min, "max": np.max}[k](x)


@method(
    "summarize_by",
    "Group and summarize",
    DATA,
    "worksheet",
    "Choose one or more grouping columns, followed by values. Group order follows the first occurrence of each combination.",
    ["summaryKeys", "summarizeMode"],
    2,
)
def summarize_by(a):
    n = a.int("summaryKeys", 1, 1, min(a.k - 1, 8))
    k = a.opt("summarizeMode", "mean")
    groups = {}
    for i, r in enumerate(a.rows):
        if any(missing(v) for v in r[:n]):
            a._dropped.add((i, None))
            continue
        groups.setdefault(tuple(r[:n]), []).append(r)
    checked(
        a,
        "Groups",
        a.names,
        [
            list(ids) + [statistic([r[i] for r in rows if not missing(r[i])], k) for i in range(n, a.k)]
            for ids, rows in groups.items()
        ],
    )
    a.table(
        "Number of rows",
        names([*a.names[:n], "Rows"]),
        [list(ids) + [len(rows)] for ids, rows in groups.items()],
    )
    a.note(
        "Value columns omit blanks separately within each group. Group sizes include rows with missing measurements."
    )


@method(
    "pivot_table",
    "Pivot table",
    DATA,
    "worksheet",
    "Row key, column key and value. Combine duplicate cells or stop on duplicates. Empty cells remain blank by default.",
    ["pivotMode", "emptyZero"],
    3,
    3,
)
def pivot(a):
    group = {}
    columns = {}
    for i, (r, c, v) in enumerate(a.rows):
        if missing(r) or missing(c):
            a._dropped.add((i, None))
            continue
        columns[c] = True
        cell = group.setdefault(r, defaultdict(list))[c]
        if not missing(v):
            cell.append(v)
        require(
            len(columns) < MAX_COLS and (len(columns) + 1) * len(group) <= MAX_CELLS,
            "Choose a column variable with fewer levels.",
        )
    mode = a.opt("pivotMode", "mean")
    empty = 0 if a.opt("emptyZero", False) else None
    h = names([a.names[0], *columns])
    checked(
        a,
        "Pivoted measurements",
        h,
        [
            [r] + [statistic(values[c], mode) if values.get(c) else empty for c in columns]
            for r, values in group.items()
        ],
    )
    a.table(
        "Observations per cell",
        h,
        [[r] + [len(values.get(c, [])) for c in columns] for r, values in group.items()],
    )


@method(
    "unpivot",
    "Make data long",
    DATA,
    "worksheet",
    "Keep left-hand identifiers. Stack the other columns into one variable and one value column.",
    ["unpivotKeys", "keepBlankLong"],
)
def unpivot(a):
    n = a.int("unpivotKeys", 1, 0, a.k - 1)
    keep_blank = a.opt("keepBlankLong", False)
    out = []
    for row in a.rows:
        for i, v in enumerate(row[n:], n):
            if keep_blank or not missing(v):
                out.append([*row[:n], a.names[i], v])
            require(
                len(out) <= MAX_ROWS and len(out) * (n + 2) <= MAX_CELLS,
                "Select fewer values to keep the result within worksheet limits.",
            )
    checked(a, "Long data", [*a.names[:n], "Variable", "Value"], out)


@method(
    "bin_xy",
    "Summarize by X interval",
    DATA,
    "xy",
    "Use one numeric X column followed by measurements. Group values into equal X intervals, keeping empty intervals visible.",
    ["intervalCount", "xCenter", "summarizeMode"],
    2,
)
def bin_xy(a):
    n = a.int("intervalCount", 8, 1, 5000)
    require(a.k * n <= MAX_CELLS, "Choose fewer intervals or columns.")
    mode = a.opt("summarizeMode", "mean")
    xmode = a.opt("xCenter", "average")
    x = matrix(a, 0)[1]
    obs = x[np.isfinite(x[:, 0])]
    require(len(obs) > 0 and np.ptp(obs[:, 0]) > 0, "Use two or more distinct X values.")
    edges = np.linspace(np.min(obs[:, 0]), np.max(obs[:, 0]), n + 1)
    require(np.all(np.diff(edges) > 0), "Reduce the interval count or rescale X.")
    membership = np.searchsorted(edges[1:-1], obs[:, 0], side="right")
    cells = [[] for _ in range(n)]
    for i, r in zip(membership, obs):
        cells[i].append(r)
    result = []
    info = []
    for j, g in enumerate(cells):
        start, end = edges[j : j + 2]
        center = start if xmode == "left" else (start + end) / 2
        if xmode == "average" and g:
            center = np.mean([r[0] for r in g])
        result.append(
            [center] + [statistic([r[i] for r in g if np.isfinite(r[i])], mode) for i in range(1, a.k)]
        )
        info.append([j + 1, start, end, len(g)])
    checked(a, "Binned values", a.names, result)
    a.table("Interval counts", ["Interval", "Left", "Right", "Rows"], info)
    if a.n > len(obs):
        a.note(f"Skipped {a.n - len(obs)} rows without X.")
    a.note(
        "Each interval includes the left edge. Only the last interval includes the right edge. Mean X falls back to the midpoint for empty intervals. Counts omit blank measurements separately."
    )


@method(
    "resample_xy",
    "Resample X and Y",
    DATA,
    "xy",
    "Use one numeric X column and one or more measurements. Interpolate onto a shared linear or log grid within observed ranges.",
    ["resampleMode", "gridCount", "gridRange", "gridStart", "gridEnd", "gridLog"],
    2,
)
def resample(a):
    from scipy.interpolate import CubicSpline, PchipInterpolator, interp1d

    n = a.int("gridCount", 50, 2, 5000)
    require(a.k * n <= MAX_CELLS, "Choose fewer output locations or columns.")
    mode = a.opt("resampleMode", "linear")
    interval = a.opt("gridRange", "common")
    input_data = matrix(a, 0)[1]
    xs = input_data[:, 0]
    details = []
    sets = []
    for name, y in zip(a.names[1:], input_data.T[1:]):
        ok = np.isfinite(xs) & np.isfinite(y)
        loc, ix, counts = np.unique(xs[ok], return_inverse=True, return_counts=True)
        require(len(loc) > 1, f"Choose at least two distinct X values with observations for {name}.")
        values = np.bincount(ix, weights=y[ok]) / counts
        sets.append((loc, values))
        details.append([name, len(ix), len(loc), int(np.sum(counts > 1)), loc[0], loc[-1]])
    starts = [x[0] for x, y in sets]
    ends = [x[-1] for x, y in sets]
    if interval == "custom":
        lo, hi = a.number("gridStart", 0), a.number("gridEnd", 10)
    elif interval == "common":
        lo, hi = max(starts), min(ends)
    else:
        lo, hi = min(starts), max(ends)
    require(hi > lo, "Use an increasing grid or choose the full X range for non-overlapping series.")
    log = a.opt("gridLog", False)
    require(not log or lo > 0, "Use positive X limits for a logarithmic grid.")
    grid = (np.geomspace if log else np.linspace)(lo, hi, n)
    require(np.all(np.diff(grid) > 0), "Use fewer points or rescale X.")
    cols = [grid]
    for x, y in sets:
        if mode == "pchip":
            fit = PchipInterpolator(x, y, extrapolate=False)
        elif mode == "spline":
            fit = CubicSpline(x, y, bc_type="natural", extrapolate=False)
        else:
            fit = interp1d(x, y, kind=mode, bounds_error=False, fill_value=np.nan, assume_sorted=True)
        vals = fit(grid)
        require(np.isfinite(vals).any(), "There are no grid points in one or more observed X ranges.")
        cols.append(vals)
    checked(a, "Interpolated grid", a.names, np.column_stack(cols).tolist())
    a.table(
        "Interpolation sources",
        ["Series", "Pairs", "X locations", "Repeated locations", "Start", "End"],
        details,
    )
    a.note(
        "At repeated X locations the mean of available measurements is used. Interpolation uses the original X scale. Values outside observed ranges stay blank. Do not treat interpolated points as independent observations."
    )


def timestamp(value, kind):
    if kind in ("seconds", "days"):
        stamp = finite(value, "timestamp") * (86400 if kind == "days" else 1)
        return datetime.fromtimestamp(stamp, timezone.utc)
    s = str(value).strip()
    if kind == "iso":
        d = datetime.fromisoformat(s.replace("Z", "+00:00"))
    else:
        fmt = {"dmy": "%d/%m/%Y", "mdy": "%m/%d/%Y", "europe": "%d.%m.%Y"}[kind]
        if " " in s:
            fmt += " %H:%M:%S" if s.count(":") == 2 else " %H:%M"
        d = datetime.strptime(s, fmt)
    return d.astimezone(timezone.utc) if d.tzinfo else d.replace(tzinfo=timezone.utc)


@method(
    "date_values",
    "Dates and elapsed time",
    DATA,
    "worksheet",
    "Convert the first column to dates or numeric time values. Timezone offsets are converted to UTC. The other columns pass through unchanged.",
    ["dateFormat", "dateUnit"],
)
def date_values(a):
    kind = a.opt("dateFormat", "iso")
    units = a.opt("dateUnit", "epoch")
    name = {
        "dates": "Date (UTC)",
        "time": "Hour (UTC)",
        "epoch": "Days since 1970",
        "unix": "Unix seconds",
        "elapsed": "Elapsed days",
        "hours": "Elapsed hours",
        "minutes": "Elapsed minutes",
    }[units]
    first = None
    rows = []
    for i, r in enumerate(a.rows):
        v = r[0]
        out = None
        if not missing(v):
            try:
                d = timestamp(v, kind)
            except (ValueError, OverflowError, OSError):
                raise ValueError(f"Check the date format in input row {i + 1}.") from None
            if first is None:
                first = d
            if units == "dates":
                out = d.date().isoformat()
            elif units == "time":
                out = (d - d.replace(hour=0, minute=0, second=0, microsecond=0)).total_seconds() / 3600
            elif units in ("epoch", "unix"):
                out = d.timestamp() / (86400 if units == "epoch" else 1)
            else:
                out = (d - first).total_seconds() / {"elapsed": 86400, "hours": 3600, "minutes": 60}[units]
        rows.append([out, *r[1:]])
    require(first is not None, "Use a column with dates or timestamps.")
    checked(a, "Converted time", [name, *a.names[1:]], rows)
    a.note(
        "Dates with no time zone use UTC. Elapsed time is relative to the first nonblank input, "
        + first.isoformat()
        + "."
    )
