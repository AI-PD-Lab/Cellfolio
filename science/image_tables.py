"""Reproducible table operations within a single local image recipe.

No paths, connections or code. Work on new rows, since recording previews can
initially share unmodified records with the source measurement session.
"""

from __future__ import annotations

import json
import math
from types import SimpleNamespace
import numpy as np
from core import finite, missing, require
from pixel_ops import choice, count, number
from lumen.core.registry import op, OpResult, Param

PRIMARY = "Measurements"
LIMIT = 100000
ACTIONS = [
    "Set number",
    "Set text",
    "Set column",
    "Rename column",
    "Delete column",
    "Delete rows",
    "Sort ascending",
    "Sort descending",
    "Copy table",
    "Copy plot data",
    "Rename table",
    "Create or reset",
    "Clear",
]
GUIDE = {
    "scope": "Use the name Measurements for the main results or give an existing local table name. The alias Results also addresses Measurements. A step never edits a worksheet outside the image recipe.",
    "rows": "Rows start at 1. Set number and Set text also accept 0 to append. Delete rows includes both ends. Sorts are stable, with missing entries last. New columns start blank.",
    "plots": "Use Copy plot data to copy the values behind a graph into a named table. Choose a one-based plot table with row and its exact title with table. The original plot stays unchanged.",
    "values": "Set column takes a JSON array of numbers and text, for example [0,1,2]. It replaces the entire column, leaving any trailing cells blank. Use a formula for values that must update when the measurements change.",
    "formula": 'Enter a single worksheet expression using column letters or col("Mean"). Name a new column. Each recipe replay recalculates the entire column. Invalid numerical values are left blank. Examples include col("Mean") - mean(col("Mean")), col("Area") * col("Mean") and running_mean(col("Mean")).',
}


def title(v, group="column"):
    require(
        isinstance(v, str)
        and v.strip()
        and len(v) <= 120
        and all(c.isprintable() for c in v)
        and v not in {"__proto__", "constructor", "prototype"},
        f"Use a short, visible {group} name.",
    )
    return v


def table_name(v):
    return PRIMARY if v == "Results" else title(v, "table")


def cell(v):
    if isinstance(v, str):
        require(
            len(v) <= 2048 and "\x00" not in v and all(c.isprintable() or c in "\n\t\r" for c in v),
            "Use text up to 2,048 characters.",
        )
        return v
    require(type(v) in (float, int), "Set a number or a text value.")
    return finite(v, "cell value", -1e12, 1e12)


def unpack(raw):
    try:
        data = json.loads(raw)
    except (ValueError, TypeError, RecursionError):
        raise ValueError("Enter an array of numbers or strings, such as [1,2,3].") from None
    require(isinstance(data, list) and 1 <= len(data) <= 5000, "Set between one and 5,000 column values.")
    return [cell(v) for v in data]


def source(session, name):
    if name == PRIMARY:
        columns, rows = session.results.columns, session.results.rows
    else:
        require(name in session.tables, f"Choose an existing results table or create “{name}” first.")
        table = session.tables[name]
        columns, rows = table.get("columns", []), table.get("rows", [])
    require(
        len(columns) <= 256 and len(rows) <= LIMIT and len(columns) * len(rows) <= 1000000,
        "Use a table within 256 columns, 100,000 rows and one million cells.",
    )
    require(
        len(set(columns)) == len(columns) and all(isinstance(v, str) for v in columns),
        "Choose a table with unique headings.",
    )
    return columns, rows


def at(r, cols, i):
    v = r.get(cols[i]) if isinstance(r, dict) else r[i] if i < len(r) else None
    if isinstance(v, np.generic):
        v = v.item()
    return None if isinstance(v, float) and not math.isfinite(v) else v


def copy_table(session, name):
    cols, values = source(session, name)
    return list(cols), [dict(r) if isinstance(r, dict) else dict(zip(cols, r)) for r in values]


def store(session, name, headers, rows, replace=None):
    sizes = {key: len(t.get("columns", [])) * len(t.get("rows", [])) for key, t in session.tables.items()}
    sizes[PRIMARY] = len(session.results.columns) * len(session.results.rows)
    if replace is not None:
        sizes.pop(replace, None)
    sizes[name] = len(headers) * len(rows)
    require(
        len(headers) <= 256 and len(rows) <= LIMIT and sum(sizes.values()) <= 1000000 and len(sizes) <= 65,
        "Use up to 64 named tables and one million cells in total, with 256 columns and 100,000 rows per table.",
    )
    if name == PRIMARY:
        session.results.columns = headers
        session.results.rows = rows
    else:
        if replace is not None:
            session.tables.pop(replace)
        session.tables[name] = {"name": name, "columns": headers, "rows": rows}
    return OpResult(message=f"{name} · {len(rows)} rows, {len(headers)} columns")


def sorted_rows(rows, key, reverse):
    pairs = []
    absent = []
    for r in rows:
        v = r.get(key)
        if isinstance(v, np.generic):
            v = v.item()
        if missing(v) or isinstance(v, float) and not math.isfinite(v):
            absent.append(r)
        else:
            require(type(v) in (int, float, str), "Choose a column of numbers or labels.")
            pairs.append((v, r))
    require(
        len({isinstance(v, str) for v, r in pairs}) < 2,
        "Choose a column containing just numbers or just labels.",
    )
    return [r for v, r in sorted(pairs, key=lambda p: p[0], reverse=reverse)] + absent


def destination(session, v):
    name = table_name(v)
    require(name != PRIMARY and name not in session.tables, "Use a new name for this table.")
    return name


def table_param():
    return Param("table", "string", PRIMARY, "Table", help="Measurements or a named local table.")


@op(
    "results.edit",
    "Edit results",
    "Analyze/Results",
    kind="analysis",
    scope_param=False,
    keywords=[
        "setResult",
        "label",
        "rename",
        "delete results",
        "sort results",
        "edit measurements",
        "named table",
        "copy table",
    ],
    params=[
        choice("action", "Change", ACTIONS),
        table_param(),
        Param("column", "string", "Value", "Column"),
        count("row", "Row", 1, 0, LIMIT, help="Rows start at 1. Use 0 to append a new row."),
        count("last", "Through row", 1, 1, LIMIT),
        number("value", "Value", 0, -1e12, 1e12),
        Param("label", "string", "Sample", "Text"),
        Param("target", "string", "Adjusted", "New name"),
        Param("values", "text", "[1, 2, 3]", "Values", help="An array of numbers or quoted labels."),
    ],
)
def edit(ctx, action, table, column, row, last, value, label, target, values):
    """Label, sort, copy or revise a results table in a replayable step. Use a separate table to keep measurements intact. Numbers in this editor start at 1."""
    s = ctx.session
    if action == "Copy plot data":
        plots = getattr(s, "_plot_tables", [])
        require(1 <= row <= len(plots), "Choose a plot table from an earlier step.")
        t = plots[row - 1]
        require(t["name"] == table, "Plot data changed. Choose the source table again.")
        headers = list(t["headers"])
        require(len(set(headers)) == len(headers), "Choose plot data with unique headings.")
        dest = destination(s, target)
        return store(s, dest, headers, [dict(zip(headers, r)) for r in t["rows"]])
    name = table_name(table)
    if action == "Create or reset":
        return store(s, name, [], [])
    headers, rows = copy_table(s, name)
    if action == "Clear":
        return store(s, name, [], [])
    if action == "Copy table":
        return store(s, destination(s, target), headers, rows)
    if action == "Rename table":
        require(name != PRIMARY, "Copy the main Measurements table to give it a new name.")
        return store(s, destination(s, target), headers, rows, replace=name)
    if action == "Delete rows":
        require(1 <= row <= last <= len(rows), "Choose an existing range of rows including its last row.")
        del rows[row - 1 : last]
    else:
        key = title(column)
        if action in ("Set number", "Set text", "Set column"):
            if key not in headers:
                headers.append(key)
            if action == "Set column":
                data = unpack(values)
                rows.extend({} for _ in range(max(0, len(data) - len(rows))))
                for i, r in enumerate(rows):
                    r[key] = data[i] if i < len(data) else ""
            else:
                j = (row - 1) if row else len(rows)
                require(0 <= j <= len(rows), "Choose an existing row or append immediately after the last row.")
                if j == len(rows):
                    rows.append({})
                rows[j][key] = cell(value) if action == "Set number" else cell(label)
        else:
            require(key in headers, f"Choose an existing column in {name}.")
            if action == "Rename column":
                dest = title(target)
                require(dest not in headers, "Use a new column name.")
                headers[headers.index(key)] = dest
                for r in rows:
                    if key in r:
                        r[dest] = r.pop(key)
            elif action == "Delete column":
                require(len(headers) > 1 or not rows, "Clear a table to remove its last column.")
                headers.remove(key)
                for r in rows:
                    r.pop(key, None)
            else:
                require(action in ("Sort ascending", "Sort descending"), "Choose how to edit the table.")
                rows = sorted_rows(rows, key, action == "Sort descending")
    return store(s, name, headers, rows)


@op(
    "results.calculate",
    "Calculate a results column",
    "Analyze/Results",
    kind="analysis",
    scope_param=False,
    keywords=[
        "derived column",
        "results formula",
        "running mean",
        "subtract baseline",
        "normalize measurements",
        "ratio",
    ],
    params=[
        table_param(),
        Param("column", "string", "Centered", "New column"),
        Param(
            "formula",
            "text",
            'col("Mean") - mean(col("Mean"))',
            "Calculation",
            help='Use column letters or col("Mean"). Use ** for powers.',
        ),
    ],
)
def calculate(ctx, table, column, formula):
    """Add a calculated column to the result of earlier steps. Computed again for each image. Use worksheet functions and a new heading. Undefined results stay blank."""
    import sheet_formula

    session = ctx.session
    name = table_name(table)
    headers, rows = copy_table(session, name)
    key = title(column)
    require(key not in headers, f"“{key}” already exists in {name}. Give the calculated column a new name.")
    require(rows and headers, "Measure the image or choose an existing results table first.")
    data = SimpleNamespace(
        n=len(rows),
        k=len(headers),
        names=headers,
        key="measurements",
        rows=[[at(r, headers, i) for i in range(len(headers))] for r in rows],
    )
    f = sheet_formula.Formula(data)
    vector = f.read(formula)
    for r, v in zip(rows, vector):
        value = sheet_formula.result(v)
        require(
            value is None or type(value) in (str, int, float),
            "Use a formula returning a number or label per row.",
        )
        r[key] = value
    headers.append(key)
    return store(session, name, headers, rows)
