"""Data contracts shared by the scientific workspace and local MCP."""

from __future__ import annotations

import math
import csv
import io
import warnings

import numpy as np
from scipy import stats
import scipy

MAX_ROWS = 100000
MAX_COLS = 256
MAX_CELLS = 1000000
MAX_OUTPUT = 50000
METHODS = {}
RUNNERS = {}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def finite(v, name="value", lo=-1e100, hi=1e100):
    try:
        x = float(v)
        if isinstance(v, bool) or not math.isfinite(x) or not lo <= x <= hi:
            raise ValueError
        return x
    except (TypeError, ValueError, OverflowError):
        if lo == -1e100 and hi == 1e100:
            raise ValueError(f"Check {name}. Enter a number or select a numeric column.") from None
        raise ValueError(f"Check {name}. Enter a finite number between {lo:g} and {hi:g}.") from None


def integer(v, name, lo, hi):
    x = finite(v, name, lo, hi)
    require(x.is_integer(), f"Use a whole number for {name}.")
    return int(x)


def clean(obj):
    if isinstance(obj, dict):
        return {str(k): clean(v) for k, v in obj.items()}
    if isinstance(obj, (tuple, list)):
        return [clean(v) for v in obj]
    if isinstance(obj, np.ndarray):
        return clean(obj.tolist())
    if isinstance(obj, np.generic):
        return clean(obj.item())
    if isinstance(obj, float) and not math.isfinite(obj):
        return None
    if isinstance(obj, (str, float, bool, int)) or obj is None:
        return obj
    return str(obj)


def missing(v):
    return v is None or isinstance(v, str) and not v.strip()


def category_label(v):
    """Match the worksheet's shortest decimal labels for numeric category codes."""
    if type(v) is float and math.isfinite(v):
        if not v:
            return "0"
        n = abs(v)
        if 1e-6 <= n < 1e21:
            from decimal import Decimal

            s = format(Decimal(repr(v)), "f")
            return s[:-2] if s.endswith(".0") else s
        return str(v).replace("e-0", "e-")
    return str(v).strip()


def rows_to_table(headers, rows):
    require(isinstance(headers, list) and 1 <= len(headers) <= MAX_COLS, "Provide 1 to 256 column headings.")
    require(
        isinstance(rows, list) and 1 <= len(rows) <= MAX_ROWS and len(headers) * len(rows) <= MAX_CELLS,
        "Use 1–100,000 rows and at most one million cells.",
    )
    require(
        all(isinstance(h, str) and h.strip() and len(h) <= 120 for h in headers),
        "Name each column using up to 120 characters.",
    )
    headers = [h.strip() for h in headers]
    require(len(set(headers)) == len(headers), "Column headings must be unique.")
    for i, r in enumerate(rows):
        require(isinstance(r, list) and len(r) == len(headers), f"Row {i + 1} must have {len(headers)} cells.")
        for v in r:
            require(
                v is None or type(v) in (str, int, float) and len(str(v)) <= 4096,
                "Use only text and numbers in data cells.",
            )
    return {"headers": headers, "rows": rows}


def import_table(payload):
    kind = payload.get("format", "csv")
    if kind in {"xlsx", "xls", "pzfx", "prism", "prismt"}:
        from workbooks import read_workbook

        return read_workbook(payload)
    require(kind in {"csv", "tsv", "semicolon", "auto"}, "Choose CSV, TSV, Excel or Prism data.")
    text = payload.get("text", "")
    require(
        isinstance(text, str) and 0 < len(text) <= 20000000,
        "Choose a nonempty delimited table under 20 MB.",
    )
    sheets = []
    sep = {"csv": ",", "tsv": "\t", "semicolon": ";"}.get(kind)
    if not sep:
        try:
            sep = csv.Sniffer().sniff(text[:4096], delimiters=",\t;").delimiter
        except csv.Error:
            sep = ","
    grid = []
    for row in csv.reader(io.StringIO(text.lstrip("\ufeff")), delimiter=sep, strict=True):
        if not row:
            continue
        require(len(grid) <= MAX_ROWS and len(row) <= MAX_COLS, "Choose a smaller table.")
        grid.append(row)
    require(len(grid) > 1, "Include headings and at least one data row.")
    grid = grid[next((i for i, row in enumerate(grid) if any(not missing(v) for v in row)), len(grid)) :]
    while grid and all(missing(v) for v in grid[-1]):
        grid.pop()
    require(len(grid) > 1, "The selected sheet has no data.")
    w = max(len(r) for r in grid)
    while w and all(len(r) < w or missing(r[w - 1]) for r in grid):
        w -= 1
    require(len(grid) * w <= MAX_CELLS + MAX_COLS, "Choose a smaller table.")
    grid = [(r[:w] + [None] * w)[:w] for r in grid]
    h = [f"Column {j + 1}" if missing(v) else str(v).strip() for j, v in enumerate(grid[0])]
    return {"table": rows_to_table(h, grid[1:]), "sheets": sheets}


def method(key, title, section, design, help_text, controls=(), minimum=1, maximum=MAX_COLS):
    def register(fn):
        require(key not in METHODS, "Duplicate analysis")
        METHODS[key] = {
            "id": key,
            "title": title,
            "section": section,
            "design": design,
            "help": help_text,
            "controls": list(controls),
            "min": minimum,
            "max": maximum,
        }
        RUNNERS[key] = fn
        return fn

    return register


def interval(mean, se, df, level):
    z = stats.t.ppf((1 + level) / 2, df)
    return [mean - z * se, mean + z * se]


def adjust(p, method="holm"):
    values = np.asarray(p, dtype=float)
    require(
        values.ndim == 1
        and len(values)
        and np.isfinite(values).all()
        and np.all((0 <= values) & (values <= 1)),
        "P values must be finite and between 0 and 1.",
    )
    if method == "none":
        return values
    from statsmodels.stats.multitest import multipletests

    require(
        method in ("holm", "bonferroni", "sidak", "holm-sidak", "fdr_bh", "fdr_by", "hommel", "simes-hochberg"),
        "Unknown adjustment.",
    )
    if method == "hommel":
        require(len(values) < 2000, "Use fewer than 2,000 p values for Hommel adjustment.")
    return multipletests(values, method=method)[1]


def series(name, shape, x, y, *extra, **style):
    arrays = [np.asarray(z) for z in [x, y, *extra]]
    require(all(len(z) == len(arrays[0]) for z in arrays), "Plot columns must have equal lengths.")
    points = np.column_stack(arrays).astype(float)
    require(np.isfinite(points).all(), "Plot points must be finite. Check for undefined values.")
    return {"name": str(name)[:120], "shape": shape, "points": points.tolist(), **style}


def ci_header(level):
    return [f"{100 * level:g}% CI low", f"{100 * level:g}% CI high"]


class Analysis:
    def __init__(self, body):
        require(isinstance(body, dict), "Supply a method, table and options.")
        self.key = body.get("method")
        require(isinstance(self.key, str) and self.key in METHODS, "Choose a method from the analysis catalog.")
        meta = METHODS[self.key]
        self.meta = meta
        self.options = body.get("options", {})
        require(isinstance(self.options, dict), "Provide analysis options as an object.")
        self.level = finite(self.options.get("confidence", 0.95), "confidence", 0.5, 0.99999)
        self.alpha = 1 - self.level
        self.seed = integer(self.options.get("seed", 42), "seed", 0, 2147483647)
        self.rng = np.random.default_rng(self.seed)
        table = body.get("table") or {}
        if not table and meta.get("settingsOnly"):
            table = {"headers": ["Design"], "rows": [[meta["title"]]]}
        require(isinstance(table, dict), "Provide a data table.")
        data = rows_to_table(table.get("headers"), table.get("rows"))
        all_cols = data["headers"]
        columns = self.options.get("columns", list(range(len(all_cols))))
        require(isinstance(columns, list) and len(columns) <= len(all_cols), "Check selected columns.")
        indices = []
        for col in columns:
            if isinstance(col, str):
                require(col in all_cols, f"Column {col} is unavailable.")
                col = all_cols.index(col)
            require(
                type(col) == int and col in range(len(all_cols)) and col not in indices,
                "Select each input column once.",
            )
            indices.append(col)
        require(
            meta["min"] <= len(indices) <= meta["max"],
            f"{meta['title']} needs {meta['min']}–{meta['max']} columns. {meta['help']}",
        )
        self.names = [all_cols[i] for i in indices]
        self.rows = [[row[i] for i in indices] for row in data["rows"]]
        self.n = len(self.rows)
        self.k = len(self.names)
        self.out = {
            "title": meta["title"],
            "method": self.key,
            "notes": [],
            "tables": [],
            "plots": [],
            "confidence": self.level,
            "rows": self.n,
            "columns": self.names,
            "software": {"numpy": np.__version__, "scipy": scipy.__version__},
        }
        self._dropped = set()
        self.pairs = []
        from category_order import LevelOrder

        self.order = LevelOrder(self)
        self.levels = self.order.levels

    def opt(self, key, default):
        return self.options.get(key, default)

    def number(self, key, default, lo=-1e100, hi=1e100):
        return finite(self.opt(key, default), key, lo, hi)

    def int(self, key, default, lo, hi):
        return integer(self.opt(key, default), key, lo, hi)

    def choice(self, key, default, values):
        value = self.opt(key, default)
        require(value in values, f"Choose a valid {key}.")
        return value

    def col(self, j, minimum=1):
        a = []
        for i, row in enumerate(self.rows):
            if missing(row[j]):
                self._dropped.add((i, j))
                continue
            a.append(finite(row[j], f"{self.names[j]} in row {i + 1}"))
        require(len(a) >= minimum, f"{self.names[j]} needs at least {minimum} observations.")
        return np.asarray(a, float)

    def groups(self, minimum=2):
        return [self.col(i, minimum) for i in range(self.k)]

    def complete(self, text=(), minimum=1):
        a = []
        for i, row in enumerate(self.rows):
            if any(missing(v) for v in row):
                self._dropped.add((i, None))
                continue
            a.append(
                [
                    (category_label(v) if j in self.order.slots else str(v).strip())
                    if j in text
                    else finite(v, f"{self.names[j]} in row {i + 1}")
                    for j, v in enumerate(row)
                ]
            )
        require(len(a) >= minimum, f"Use at least {minimum} complete rows.")
        return [np.asarray(c, dtype=str if j in text else float) for j, c in enumerate(zip(*a))]

    def group_labels(self, columns, first, n):
        """One label per complete row. A tuple, not its display name, defines a group."""
        if not columns:
            return np.repeat("All", n), ["All"]
        values = list(zip(*columns))
        mapping = {}
        used = set()
        sizes = {}
        for combo in values:
            if combo not in mapping:
                require(len(mapping) < 20, "Use at most 20 distinct factor combinations.")
                full = " · ".join(combo)
                short = full[:88]
                key = short
                counter = 2
                while key in used:
                    key = short + " (" + str(counter) + ")"
                    counter += 1
                mapping[combo] = key
                used.add(key)
            sizes[combo] = sizes.get(combo, 0) + 1
        mapping = self.order.combinations(columns, first, mapping)
        if len(columns) > 1 or any(len(str(c[0])) > 88 for c in mapping):
            self._group_definitions = (
                ["Group ID", "N", *self.names[first : first + len(columns)]],
                [[name, sizes[c], *c] for c, name in mapping.items()],
            )
        return np.asarray([mapping[combo] for combo in values]), list(mapping.values())

    def note(self, value):
        if value not in self.out["notes"]:
            self.out["notes"].append(value)

    def highlight(self, *values):
        """Show compact, unrounded result values above the graph in the workspace."""
        self.out["highlights"] = [
            {"name": t[0], "value": t[1], **({"unit": t[2]} if len(t) > 2 else {})}
            for t in values
            if t[1] is not None
        ][:4]

    def table(self, name, headers, rows):
        rows = list(rows)
        if not rows:
            return
        require(all(len(r) == len(headers) for r in rows), "Result column mismatch.")
        require(
            len(rows) * len(headers) <= MAX_CELLS, "Result exceeds one million cells. Choose a smaller range."
        )
        self.out["tables"].append({"name": name, "headers": list(headers), "rows": rows})

    def plot(self, title, x, y, series_list, **style):
        if not series_list:
            return
        if any(len(style.get(key, [])) > 2000 for key in ("categories", "rowLabels")):
            self.note("Reduce the plot to 2,000 categories per axis.")
            return
        if (
            sum(len(s["points"]) for s in series_list) > MAX_OUTPUT
            or len(series_list) > 384
            or sum(s["shape"] != "link" for s in series_list) > 120
        ):
            self.note(
                "The numerical tables are complete. Reduce the input for a graph under 50,000 points and 120 series."
            )
            return
        self.out["plots"].append(
            {"title": str(title)[:120], "x": str(x)[:120], "y": str(y)[:120], "series": series_list, **style}
        )

    def pair(self, i, j, p, test=None, adjusted=False):
        if p is None or not np.isfinite(p):
            return
        require(0 <= p <= 1 and i != j, "Invalid comparison result.")
        self.pairs.append(
            dict(
                a=min(i, j),
                b=max(i, j),
                p=float(p),
                test=str(test or self.meta["title"])[:120],
                adjusted=bool(adjusted),
            )
        )

    def compare(self, groups, paired=False):
        if self.k > 40 or sum(map(len, groups)) > MAX_OUTPUT:
            return
        display = self.opt("groupGraph", "points")
        if display != "points":
            from plots import group_drawing

            group_drawing(self, groups, display)
            return
        pts = []
        if paired and len(groups[0]) <= 300:
            for i, vs in enumerate(zip(*groups)):
                pts.append(series("Pairs", "link", range(self.k), vs, paint=0))
        for i, group in enumerate(groups):
            pts.append(series(self.names[i], "strip", np.full(len(group), i), group, paint=i))
        self.plot("Observations", "", "Value", pts, categories=self.names, legend=False, tests=self.pairs)

    def finish(self):
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            RUNNERS[self.key](self)
            self.order.report()
            if hasattr(self, "_group_definitions"):
                self.table("Group definitions", *self._group_definitions)
        if self._dropped:
            paired = sum(j is None for i, j in self._dropped)
            if paired:
                self.note(f"{paired} incomplete row(s) omitted as whole rows.")
            rest = len(self._dropped) - paired
            if rest:
                self.note(f"{rest} missing value(s) omitted independently within columns.")
        for w in caught:
            if not issubclass(w.category, (DeprecationWarning, FutureWarning)):
                self.note(str(w.message)[:320])
        out = clean(self.out)
        if any(v is None for table in out["tables"] for r in table["rows"] for v in r):
            out["notes"].append(
                "Empty cells indicate missing, undefined, unavailable or non-finite quantities."
            )
        require(
            out["tables"] or out["plots"],
            out["notes"][0] if out["notes"] else "No results. Check the input data.",
        )
        return out
