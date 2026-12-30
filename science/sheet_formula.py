"""Column calculations from a closed set of operations. No code execution,
file access, imports, attribute lookup, user-defined functions or dynamic indexing.
"""

import ast
import re
import numpy as np
import worksheet_windows as windows
from core import finite, missing, require, integer, MAX_CELLS, MAX_COLS

UNARY = {
    "abs": np.abs,
    "sqrt": np.sqrt,
    "square": np.square,
    "exp": np.exp,
    "ln": np.log,
    "log": np.log,
    "log10": np.log10,
    "log2": np.log2,
    "log1p": np.log1p,
    "floor": np.floor,
    "ceil": np.ceil,
    "sin": np.sin,
    "cos": np.cos,
    "tan": np.tan,
    "asin": np.arcsin,
    "acos": np.arccos,
    "atan": np.arctan,
    "asinh": np.arcsinh,
    "sinh": np.sinh,
    "cosh": np.cosh,
    "tanh": np.tanh,
    "sign": np.sign,
    "degrees": np.degrees,
    "radians": np.radians,
    "logit": lambda x: np.log(x / (1 - x)),
    "expit": lambda x: 1 / (1 + np.exp(-x)),
}
TWO = {
    "min": np.minimum,
    "max": np.maximum,
    "hypot": np.hypot,
    "atan2": np.arctan2,
    "pow": np.power,
    "mod": np.mod,
    "coalesce": lambda u, v: np.where(np.isfinite(u), u, v),
}
COLLECT = {
    "mean": np.nanmean,
    "median": np.nanmedian,
    "sum": np.nansum,
    "sd": lambda x: np.nanstd(x, ddof=1),
    "count": lambda x: np.count_nonzero(np.isfinite(x)),
    "lowest": np.nanmin,
    "highest": np.nanmax,
}
FUNCS = sorted(
    set(UNARY)
    | set(TWO)
    | set(COLLECT)
    | windows.CONDITIONAL
    | windows.SUMMARY
    | {"window"}
    | {
        "where",
        "clip",
        "lag",
        "lead",
        "rolling",
        "diff",
        "cumsum",
        "round",
        "isblank",
        "contains",
        "matches",
        "col",
        "percentile",
        "rowmean",
        "rowsum",
        "rowmin",
        "rowmax",
        "zscore",
        "rank",
        "running_mean",
    }
)
OPS = {
    ast.Add: np.add,
    ast.Sub: np.subtract,
    ast.Mult: np.multiply,
    ast.Div: np.divide,
    ast.Pow: np.power,
    ast.Mod: np.mod,
}
COMPARE = {
    ast.Eq: np.equal,
    ast.NotEq: np.not_equal,
    ast.Lt: np.less,
    ast.Gt: np.greater,
    ast.LtE: np.less_equal,
    ast.GtE: np.greater_equal,
}
GUIDE = 'A, B and C refer to columns in input order. Use col("Heading") to look up a column by name. row starts at 1. Operators include + - * / ** %, comparisons, and, or, not. Column summaries ignore blanks. Use isblank(A) to find missing cells. Numerical expressions are evaluated within each row. Comparisons with missing values are false. For example, where(A > 0, log10(A), blank), diff(A), rolling(A, 3), rowmean(A, B), contains(A, "case") and A == "Test".'


GUIDE += " " + windows.HELP


def column(index):
    code = ""
    i = index + 1
    while i:
        i, r = divmod(i - 1, 26)
        code = chr(65 + r) + code
    return code


def num(x):
    v = np.asarray(x)
    if v.dtype.kind in "OSU":
        try:
            return v.astype(float)
        except (ValueError, TypeError):
            raise ValueError(
                "A formula uses text where numeric values are needed. Check column order or use a text comparison."
            ) from None
    return v.astype(float, copy=False)


def text_blank(v):
    return missing(v) or isinstance(v, (float, np.floating)) and not np.isfinite(v)


def blanks(x):
    if np.asarray(x).dtype.kind in "OSU":
        a = np.asarray(x, dtype=object)
        return np.frompyfunc(text_blank, 1, 1)(a).astype(bool) if a.ndim else np.asarray(text_blank(a.item()))
    return ~np.isfinite(x)


def truth(x):
    a = np.asarray(x)
    return ~blanks(a) & (a != 0) if a.dtype.kind not in "OSU" else ~blanks(a)


def broadcast(x, n):
    a = np.asarray(x)
    require(a.ndim <= 1 and a.size in (1, n), "Use an expression producing one value per row.")
    return np.broadcast_to(a, (n,))


def scalar(value, label, lo, hi):
    require(np.ndim(value) == 0, f"Use a constant for {label}.")
    return integer(value, label, lo, hi)


def normalize_result(x):
    result = np.asarray(x)
    if result.dtype.kind in "fiu":
        return np.where(np.isfinite(result), result, np.nan)
    return result


class Formula:
    def __init__(self, a):
        self.data = a
        self.names = list(a.names)
        self.n = a.n
        self.aliases = {column(i): i for i in range(a.k)}
        self.cached = {}
        self.work = 0

    def append(self, name, values):
        require(
            bool(name) and len(name) <= 120 and name not in self.names,
            "Use unique calculated column names of at most 120 characters.",
        )
        self.cached[len(self.names)] = values
        self.aliases[column(len(self.names))] = len(self.names)
        self.names.append(name)

    def series(self, j):
        if j not in self.cached:
            values = [None if missing(row[j]) else row[j] for row in self.data.rows]
            try:
                arr = np.array(values, dtype=float)
                require(not np.isinf(arr).any(), "Choose finite input values.")
            except (TypeError, ValueError):
                arr = np.array(values, dtype=object)
            self.cached[j] = arr
        return self.cached[j]

    def raw(self, node, fallback):
        # Quoted tests must distinguish the identifier "001" from the number 1.
        j = self.aliases.get(node.id) if isinstance(node, ast.Name) else None
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "col":
            j = self.names.index(node.args[0].value)
        if j is not None and j < self.data.k:
            return np.array([row[j] if not missing(row[j]) else None for row in self.data.rows], dtype=object)
        return fallback

    def read(self, s):
        require(
            isinstance(s, str) and 1 <= len(s.strip()) <= 600, "Enter an expression of up to 600 characters."
        )
        try:
            root, self.starts, self.ends = windows.parse(s.strip())
        except (SyntaxError, ValueError, MemoryError, RecursionError):
            raise ValueError(
                'Check the expression. Use ** for powers, == for equality, and column letters or col("Heading").'
            ) from None
        self.work += len(list(ast.walk(root)))
        require(
            self.work <= 360 and self.work * self.n <= 18000000,
            "Use fewer or shorter expressions on this worksheet.",
        )
        with np.errstate(all="ignore"):
            result = self.visit(root.body)
        if self.data.key == "calculate":
            self.tokens = self.bound_code(root, s.strip())
        return broadcast(result, self.n)

    def bound_code(self, root, expression):
        # Record the exact locations of column references. The worksheet can
        # then move a column without altering matching text in quoted strings.
        raw = expression.encode("utf-8")
        refs = []
        for node in ast.walk(root):
            if isinstance(node, ast.Name) and node.id in self.aliases:
                refs.append((node.col_offset, node.end_col_offset, "letter", self.names[self.aliases[node.id]]))
            elif isinstance(node, ast.Call) and node.func.id == "col":
                refs.append((node.col_offset, node.end_col_offset, "heading", node.args[0].value))
        parts = []
        start = 0
        for offset, end, kind, heading in sorted(refs):
            offset, end = self.starts[offset], self.ends[end]
            if offset > start:
                parts.append(raw[start:offset].decode("utf-8"))
            parts.append(dict(kind=kind, heading=heading))
            start = end
        if start < len(raw):
            parts.append(raw[start:].decode("utf-8"))
        return parts

    def visit(self, x):
        if isinstance(x, ast.Constant):
            if type(x.value) is bool:
                return x.value
            if type(x.value) is str:
                require(len(x.value) <= 120, "Use a shorter text value.")
                return x.value
            require(type(x.value) in (float, int), "Use numbers, column letters or text values.")
            return finite(x.value, "constant")
        if isinstance(x, ast.Name):
            if x.id in self.aliases:
                return self.series(self.aliases[x.id])
            if x.id == "row":
                return np.arange(1, self.n + 1, dtype=float)
            if x.id in ("pi", "e", "blank"):
                return {"pi": np.pi, "e": np.e, "blank": np.nan}[x.id]
            raise ValueError('Unknown column or constant. Use A, B, C, row, pi, e, blank or col("Heading").')
        if isinstance(x, ast.UnaryOp):
            if isinstance(x.op, ast.Not):
                return np.logical_not(truth(self.visit(x.operand)))
            require(type(x.op) in (ast.UAdd, ast.USub), "Use +, − or not.")
            return (1 if isinstance(x.op, ast.UAdd) else -1) * num(self.visit(x.operand))
        if isinstance(x, ast.BinOp):
            op = OPS.get(type(x.op))
            require(op is not None, "Use +, -, *, /, %, or **.")
            return normalize_result(op(num(self.visit(x.left)), num(self.visit(x.right))))
        if isinstance(x, ast.Compare):
            left = x.left
            a = self.visit(left)
            result = True
            for op, node in zip(x.ops, x.comparators):
                b = self.visit(node)
                fn = COMPARE.get(type(op))
                require(fn is not None, "Use ==, !=, <, <=, > or >= to compare values.")
                valid = ~blanks(a) & ~blanks(b)
                if np.asarray(a).dtype.kind in "OSU" or np.asarray(b).dtype.kind in "OSU":
                    require(type(op) in (ast.Eq, ast.NotEq), "Compare text with == or !=.")
                    if isinstance(b, str):
                        a = self.raw(left, a)
                    if isinstance(a, str):
                        b = self.raw(node, b)
                    p, q = np.asarray(a, dtype=object), np.asarray(b, dtype=object)
                else:
                    p, q = num(a), num(b)
                result = result & valid & fn(p, q)
                a = b
                left = node
            return result
        if isinstance(x, ast.BoolOp):
            fn = np.logical_and if isinstance(x.op, ast.And) else np.logical_or
            t = truth(self.visit(x.values[0]))
            for v in x.values[1:]:
                t = fn(t, truth(self.visit(v)))
            return t
        require(
            isinstance(x, ast.Call) and isinstance(x.func, ast.Name) and x.func.id in FUNCS and not x.keywords,
            "Use worksheet functions and column names only.",
        )
        name = x.func.id
        n = len(x.args)
        require(1 <= n <= 16, "Use 1–16 arguments per function.")
        if name == "col":
            require(
                n == 1 and isinstance(x.args[0], ast.Constant) and x.args[0].value in self.names,
                "Choose a column by its exact heading.",
            )
            return self.series(self.names.index(x.args[0].value))
        if (
            name == "window"
            or name in windows.CONDITIONAL
            or name
            in (
                "stderr",
                "stdev",
                "standardize",
                "center",
                "counta",
                "variance",
                "rangeof",
                "firstvalue",
                "lastvalue",
                "count",
            )
            or (name in ("min", "max") and n == 1)
        ):
            return windows.compute(self, x)
        args = [self.visit(v) for v in x.args]
        if name == "isblank" and n == 1:
            return blanks(args[0])
        if name == "where" and n == 3:
            yes, no = args[1:]
            if any(np.asarray(v).dtype.kind in "OSU" for v in (yes, no)):
                return np.where(truth(args[0]), np.asarray(yes, dtype=object), np.asarray(no, dtype=object))
            return np.where(truth(args[0]), yes, no)
        if name in ("contains", "matches") and n == 2:
            text = args[1]
            require(isinstance(text, str), "Enter text in quotes for the second argument.")
            seq = broadcast(self.raw(x.args[0], args[0]), self.n)
            return np.array(
                [
                    not text_blank(v)
                    and (text.casefold() in str(v).casefold() if name == "contains" else text == str(v))
                    for v in seq
                ]
            )
        vals = [num(v) for v in args]
        y = vals[0]
        if n == 1 and name in UNARY:
            return normalize_result(UNARY[name](y))
        if n == 2 and name in TWO:
            return normalize_result(TWO[name](*vals))
        if n == 1 and name in COLLECT:
            a = broadcast(y, self.n)
            return COLLECT[name](a) if name == "count" or np.isfinite(a).any() else np.nan
        if n == 3 and name == "clip":
            require(np.all(vals[1] <= vals[2]), "Check the lower and upper clipping limits.")
            return np.clip(*vals)
        if n in (1, 2) and name == "round":
            return np.round(y, scalar(vals[1], "digits", -12, 12) if n == 2 else 0)
        if n == 2 and name == "percentile":
            require(vals[1].ndim == 0, "Use a single percentile.")
            return np.nanpercentile(broadcast(y, self.n), finite(vals[1], "percentile", 0, 100))
        if name in ("rowmean", "rowmin", "rowmax", "rowsum"):
            data = np.vstack([broadcast(v, self.n) for v in vals])
            return np.where(
                np.any(np.isfinite(data), axis=0),
                {"rowmean": np.nanmean, "rowmin": np.nanmin, "rowmax": np.nanmax, "rowsum": np.nansum}[name](
                    data, axis=0
                ),
                np.nan,
            )
        y = broadcast(y, self.n)
        if name == "zscore" and n == 1:
            return normalize_result((y - np.nanmean(y)) / np.nanstd(y, ddof=1))
        if name == "rank" and n == 1:
            from scipy.stats import rankdata

            return rankdata(y, nan_policy="omit")
        if name in ("diff", "lag", "lead") and n in (1, 2):
            k = scalar(vals[1], "lag", 1, self.n) if n == 2 else 1
            prev = np.full(self.n, np.nan)
            if name == "lead":
                prev[:-k] = y[k:]
            else:
                prev[k:] = y[:-k]
            return y - prev if name == "diff" else prev
        if name in ("running_mean", "cumsum", "rolling") and n == (2 if name == "rolling" else 1):
            count = np.cumsum(np.isfinite(y))
            sums = np.nancumsum(y)
            if name == "rolling":
                k = scalar(vals[1], "window", 1, self.n)
                count[k:] -= count[:-k].copy()
                sums[k:] -= sums[:-k].copy()
            return np.where(count > 0, sums if name == "cumsum" else sums / count, np.nan)
        raise ValueError(f"Check the arguments to {name}.")


def result(v):
    if isinstance(v, np.generic):
        v = v.item()
    if isinstance(v, float) and not np.isfinite(v):
        return None
    if isinstance(v, bool):
        return int(v)
    return v


def calculated(a):
    expressions = a.opt("worksheetMath", "Change = B - A" if a.k > 1 else "Centered = A - mean(A)")
    lines = [line.strip() for line in expressions.splitlines() if line.strip()]
    require(1 <= len(lines) <= 12, "Enter one to twelve calculated columns, one per line.")
    keep = a.opt("includeInput", True)
    require(
        (a.k if keep else 0) + len(lines) <= MAX_COLS
        and ((a.k if keep else 0) + len(lines)) * a.n <= MAX_CELLS,
        "Too many result cells. Omit the input columns or use fewer rows.",
    )
    f = Formula(a)
    tokens = []
    out = []
    for j, line in enumerate(lines):
        match = re.fullmatch(r"([^=<>!]+?)\s*=(?!=)\s*(.+)", line)
        if match and (
            match[1].count("(") != match[1].count(")") or re.search(r"\)\s*(where|over)\s+.+", match[1], re.I)
        ):
            match = None
        name, expr = (match[1].strip(), match[2]) if match else (f"Result {j + 1}", line)
        try:
            values = f.read(expr)
            f.append(name, values)
            tokens.extend([("\n" if j else "") + (name + " = " if match else ""), *f.tokens])
        except ValueError as exc:
            raise ValueError(f"Formula {j + 1}: {exc}") from None
        column_data = [result(x) for x in values]
        omitted = sum(missing(v) for v in column_data)
        if omitted:
            a.note(f"{name} has {omitted} blank or undefined value(s).")
        out.append(column_data)
    a.out["columnCode"] = tokens
    a.table(
        "Calculated columns",
        f.names if keep else f.names[a.k :],
        [([*r] if keep else []) + list(extra) for r, extra in zip(a.rows, zip(*out))],
    )
    a.note(
        "Column letters follow the selected order. Each new column can use earlier results. Blank inputs and undefined numerical results remain blank."
    )
