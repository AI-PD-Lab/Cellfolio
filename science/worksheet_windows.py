"""Grouped, ordered calculations with explicit row frames and stable input order.

The notation is parsed as text into the same restricted expression tree as
other worksheet cells. No SQL, expression evaluation or user code is run.
"""

import ast
import io
import re
import tokenize
from dataclasses import dataclass

import numpy as np
from core import require

SUMMARY = {
    "mean",
    "median",
    "sum",
    "sd",
    "stdev",
    "stderr",
    "count",
    "counta",
    "lowest",
    "highest",
    "min",
    "max",
    "center",
    "standardize",
    "zscore",
    "rank",
    "firstvalue",
    "lastvalue",
    "variance",
    "rangeof",
}
CONDITIONAL = {f"{name}if" for name in SUMMARY if name not in ("center", "standardize", "zscore", "rank")}
ALIASES = {"min": "lowest", "max": "highest", "stdev": "sd", "standardize": "zscore"}
HELP = (
    "Add OVER group, WHERE test, ORDER BY keys or ROWS boundaries to a statistic. "
    "Example: MEAN(C) OVER A ORDER BY B ROWS 2 PRECEDING. Use parentheses in arithmetic, "
    "as in 100*C/(SUM(C) OVER A). List grouping or order keys with commas. ASC is the default, "
    "DESC reverses one key. Ties use worksheet order. Without ROWS, summaries appear on every "
    "row of the group, even when filtered. With ROWS, only contributing rows are in the window "
    "and other results are blank. Use WHERE tests or conditional functions such as SUMIF(C,B==1). "
    "SD and standard error use the sample variance. Tied ranks are averaged, starting at 1."
)
EXAMPLES = [
    "Group mean = MEAN(C) OVER A",
    "Percent = 100 * C / (SUM(C) OVER A)",
    "Change = C - (MEANIF(C, B == 0) OVER A)",
    "Running = SUM(C) OVER A ORDER BY B ROWS UNBOUNDED PRECEDING",
    "Moving = MEAN(C) OVER A ORDER BY B ROWS 1 PRECEDING 1 FOLLOWING",
    "Rank = RANK(C) OVER A",
]


@dataclass(frozen=True)
class Word:
    text: str
    start: int | None = None
    end: int | None = None


def clause(parts, i):
    v = parts[i].text.lower() if isinstance(parts[i], Word) else ""
    if v in ("over", "where", "rows"):
        return v, 1
    if (
        v == "order"
        and i + 1 < len(parts)
        and isinstance(parts[i + 1], Word)
        and parts[i + 1].text.lower() == "by"
    ):
        return "order", 2
    return "", 0


def split(tokens):
    args = [[]]
    for t in tokens:
        if isinstance(t, Word) and t.text == ",":
            args.append([])
        else:
            args[-1].append(t)
    require(all(args), "Provide a column or expression on each side of the comma.")
    return args


def call(name, args):
    out = [Word(name), Word("(")]
    for i, arg in enumerate(args):
        if i:
            out.append(Word(","))
        out.extend(arg)
    return out + [Word(")")]


def rowspec(parts):
    require(all(isinstance(t, Word) for t in parts), "Use ROWS n PRECEDING, n FOLLOWING, or both.")
    terms = " ".join(t.text.lower() for t in parts)
    terms = re.sub(r"\b(?:between|and)\b", " ", terms)
    terms = " ".join(terms.split())
    m = re.fullmatch(
        r"(?:(\d{1,6}|unbounded) preceding|current row)(?: (?:(\d{1,6}|unbounded) following|current row))?",
        terms,
    )
    if m:
        lo, hi = m.groups()
    else:
        n = re.fullmatch(r"(\d{1,6}|unbounded) following", terms)
        require(n is not None, "Use ROWS 2 PRECEDING, UNBOUNDED PRECEDING, 1 FOLLOWING or both boundaries.")
        lo, hi = None, n[1]

    def bound(x):
        return 100000 if x == "unbounded" else int(x or 0)

    return call("span", [[Word(str(bound(x)))] for x in (lo, hi)])


def expand(parts):
    out = []
    i = 0
    while i < len(parts):
        part = parts[i]
        if isinstance(part, list):
            out.extend(part)
            i += 1
            continue
        if i + 1 >= len(parts) or not isinstance(parts[i + 1], list):
            out.append(part)
            i += 1
            continue
        group = parts[i + 1]
        name = part.text.lower()
        base = [Word(name, part.start, part.end), *group]
        i += 2
        if name not in SUMMARY | CONDITIONAL or i >= len(parts) or not clause(parts, i)[0]:
            out.extend(base)
            continue
        args = [base]
        order = ["over", "where", "order", "rows"]
        prior = -1
        while i < len(parts):
            clause_name, delta = clause(parts, i)
            require(
                clause_name and order.index(clause_name) > prior,
                "Use each clause once, in the order OVER, WHERE, ORDER BY, ROWS.",
            )
            prior = order.index(clause_name)
            i += delta
            j = i
            while i < len(parts) and not clause(parts, i)[0]:
                i += 1
            vals = parts[j:i]
            require(vals, f"Complete the {clause_name.upper()} clause.")
            if clause_name == "rows":
                args.append(rowspec(vals))
                continue
            exprs = []
            for entry in split(vals):
                desc = False
                if (
                    clause_name == "order"
                    and isinstance(entry[-1], Word)
                    and entry[-1].text.lower() in ("asc", "desc")
                ):
                    desc = entry[-1].text.lower() == "desc"
                    entry = entry[:-1]
                    require(entry, "Choose a sorting expression.")
                seq = [child for term in entry for child in (term if isinstance(term, list) else [term])]
                exprs.append(call("descending", [seq]) if desc else seq)
            args.append(call({"over": "partition", "where": "include", "order": "ordered"}[clause_name], exprs))
        out.extend(call("window", args))
    return out


def parse(text):
    """Preserve UTF-8 source locations through normalization for column rebinding."""
    parts = [[]]
    starts = []
    offsets = [0]
    for c in text:
        offsets.append(offsets[-1] + len(c.encode("utf8")))
    try:
        stream = tokenize.generate_tokens(io.StringIO(text).readline)
        for t in stream:
            if t.type in (tokenize.NL, tokenize.NEWLINE, tokenize.ENDMARKER):
                continue
            require(
                t.type in (tokenize.NAME, tokenize.NUMBER, tokenize.STRING, tokenize.OP),
                "Use a single expression without comments or directives.",
            )
            v = t.string
            if t.type == tokenize.NAME and v.lower() in ("and", "or", "not"):
                v = v.lower()
            if v == "=":
                v = "=="
            word = Word(v, offsets[t.start[1]], offsets[t.end[1]])
            if v == "(":
                require(len(parts) < 32, "Use fewer nested parentheses.")
                starts.append(word)
                parts.append([])
            elif v == ")":
                require(len(parts) > 1, "Check the parentheses in the expression.")
                block = [starts.pop(), *expand(parts.pop()), word]
                parts[-1].append(block)
            else:
                parts[-1].append(word)
    except (tokenize.TokenError, IndexError, IndentationError) as exc:
        raise ValueError("Check parentheses and quoted strings in the expression.") from exc
    require(len(parts) == 1, "Check parentheses in the formula.")
    flat = expand(parts[0])
    buf = bytearray()
    left, right = {}, {}
    for t in flat:
        if buf:
            buf.extend(b" ")
        if t.start is not None:
            left[len(buf)] = t.start
        buf.extend(t.text.encode("utf8"))
        if t.end is not None:
            right[len(buf)] = t.end
    return ast.parse(buf.decode("utf8"), mode="eval"), left, right


def window_spec(node):
    require(
        isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and not node.keywords and node.args,
        "Use a summary statistic followed by grouping or order clauses.",
    )
    name = node.func.id
    if name != "window":
        return node, {}
    fn = node.args[0]
    require(
        isinstance(fn, ast.Call) and isinstance(fn.func, ast.Name) and not fn.keywords,
        "Choose the statistic for this window.",
    )
    ctx = {}
    for clause in node.args[1:]:
        require(
            isinstance(clause, ast.Call) and isinstance(clause.func, ast.Name) and not clause.keywords,
            "Invalid window clause.",
        )
        k = clause.func.id
        require(
            k in ("partition", "include", "ordered", "span") and k not in ctx,
            "Use one partition, filter, order and row frame per window.",
        )
        size = len(clause.args)
        require(
            (k == "span" and size == 2)
            or (k == "include" and size == 1)
            or (k in ("partition", "ordered") and 0 < size <= 8),
            "Use a single condition, and at most eight grouping and sorting keys.",
        )
        ctx[k] = clause.args
    return fn, ctx


def rolling_stats(y, start, end, name):
    """start and end are clipped to each group, and end is exclusive."""
    import pandas as pd

    class Indexer(pd.api.indexers.BaseIndexer):
        def get_window_bounds(self, num_values=0, min_periods=None, center=None, closed=None, step=None):
            return start, end

    if name in ("firstvalue", "lastvalue"):
        valid = np.flatnonzero(np.isfinite(y))
        if not len(valid):
            return np.full(len(start), np.nan)
        i = np.searchsorted(valid, start)
        j = np.searchsorted(valid, end)
        pick = i if name == "firstvalue" else j - 1
        return np.where(j > i, y[valid[np.clip(pick, 0, len(valid) - 1)]], np.nan)
    w = pd.Series(y, dtype=float).rolling(Indexer(), min_periods=1)
    if name in ("count", "counta"):
        counts = np.r_[0, np.cumsum(np.isfinite(y))]
        return (counts[end] - counts[start]).astype(float)
    if name == "variance":
        return w.var(ddof=1).to_numpy()
    if name == "sd":
        return w.std(ddof=1).to_numpy()
    if name == "stderr":
        return (w.std(ddof=1) / np.sqrt(w.count())).to_numpy()
    if name == "sum":
        return w.sum().to_numpy()
    if name == "median":
        return w.median().to_numpy()
    if name == "lowest":
        return w.min().to_numpy()
    if name == "highest":
        return w.max().to_numpy()
    if name == "rangeof":
        return (w.max() - w.min()).to_numpy()
    require(name == "mean", "Unsupported worksheet statistic.")
    return w.mean().to_numpy()


def moving_rank(y, start, end, eligible):
    """Average ascending ranks at the current row, including forward frames."""
    # Sorted value codes and a running frequency tree keep this O(n log n)
    # even for a cumulative rank on a full-length worksheet.
    vals = np.unique(y[eligible])
    codes = np.where(eligible, np.searchsorted(vals, y) + 1, 0)
    tree = [0] * (len(vals) + 1)

    def add(i, delta):
        k = int(codes[i])
        if not k:
            return
        while k < len(tree):
            tree[k] += delta
            k += k & -k

    def count(k):
        value = 0
        while k > 0:
            value += tree[k]
            k -= k & -k
        return value

    lo = hi = 0
    ans = np.full(len(y), np.nan)
    for i, k in enumerate(codes):
        while hi < end[i]:
            add(hi, 1)
            hi += 1
        while lo < start[i]:
            add(lo, -1)
            lo += 1
        if k:
            ans[i] = (1 + count(int(k) - 1) + count(int(k))) / 2
    return ans


def compute(f, node):
    from sheet_formula import broadcast, num, blanks, truth, scalar
    import pandas as pd

    fn, parts = window_spec(node)
    label = fn.func.id
    require(label in SUMMARY | CONDITIONAL, "Choose an allowed worksheet statistic.")
    conditional = label in CONDITIONAL
    require(len(fn.args) == (2 if conditional else 1), f"Check the arguments to {label}.")
    label = label[:-2] if conditional else label
    name = ALIASES.get(label, label)
    n = f.n
    # Evaluate all data references in the original row order. The position
    # of each row is restored after grouping and sorting.
    f.work += 4
    require(f.work <= 360 and f.work * n <= 18000000, "Use fewer or shorter windows.")

    def vec(v):
        return broadcast(f.visit(v), n)

    data = vec(fn.args[0])
    if name == "counta":
        values = np.where(blanks(data), np.nan, 1.0)
    elif name == "count" and data.dtype.kind in "OSU":
        values = pd.to_numeric(pd.Series(data), errors="coerce").to_numpy(dtype=float)
    else:
        values = num(data)
    valid = np.ones(n, dtype=bool)
    if conditional:
        valid &= truth(vec(fn.args[1]))
    if "include" in parts:
        valid &= truth(vec(parts["include"][0]))
    groups = []
    for field in parts.get("partition", []):
        raw = f.raw(field, vec(field))
        group = pd.factorize(np.asarray(raw), sort=False, use_na_sentinel=False)[0]
        groups.append(group)
    if not groups:
        codes = np.zeros(n, dtype=np.int64)
    elif len(groups) == 1:
        codes = groups[0]
    else:
        codes = pd.factorize(pd.MultiIndex.from_arrays(groups), sort=False)[0]
    sort = [codes]
    for field in parts.get("ordered", []):
        desc = (
            isinstance(field, ast.Call) and isinstance(field.func, ast.Name) and field.func.id == "descending"
        )
        if desc:
            require(len(field.args) == 1 and not field.keywords, "Choose one descending sort key.")
            field = field.args[0]
        q = vec(field)
        empty = blanks(q)
        if q.dtype.kind in "OSU":
            q = np.array(["" if e else str(v) for e, v in zip(empty, q)], dtype=object)
        # Numerical order when possible, lexical order otherwise. Missing
        # sort keys are always last. Equal keys retain worksheet order.
        r = pd.factorize(q, sort=True)[0]
        sort.extend([empty, -r if desc else r])
    order = np.lexsort(tuple(reversed(sort)))
    frame = "span" in parts
    if frame:
        order = order[valid[order]]
    answer = np.full(n, np.nan)
    if not len(order):
        return answer
    run = codes[order]
    breaks = np.flatnonzero(np.r_[True, run[1:] != run[:-1], True])
    lengths = np.diff(breaks)
    left = np.repeat(breaks[:-1], lengths).astype(np.int64)
    right = np.repeat(breaks[1:], lengths).astype(np.int64)
    if frame:
        low, high = [scalar(f.visit(z), "row bound", 0, 100000) for z in parts["span"]]
        i = np.arange(len(order))
        left = np.maximum(left, i - low)
        right = np.minimum(right, i + high + 1)
    current = values[order]
    eligible = valid[order] & np.isfinite(current)
    y = np.where(eligible, current, np.nan)
    if name == "rank":
        result = moving_rank(y, left, right, eligible)
    elif name in ("center", "zscore"):
        mean = rolling_stats(y, left, right, "mean")
        result = current - mean
        if name == "zscore":
            sd = rolling_stats(y, left, right, "sd")
            result = np.divide(result, sd, out=np.full_like(result, np.nan), where=sd > 0)
    else:
        result = rolling_stats(y, left, right, name)
    answer[order] = np.where(np.isfinite(result), result, np.nan)
    return answer
