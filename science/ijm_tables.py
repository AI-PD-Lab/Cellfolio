"""Translate a bounded set of measurement-table statements into Image Lab steps.

The active table is local to this one recording. Title arguments never name a
window or a file outside the private measurement session.
"""

from __future__ import annotations

import json
from core import integer, require

PROPERTIES = {"Table.size", "Table.title", "Table.headings"}
READS = PROPERTIES | {"Table.get", "Table.getString", "Table.getColumn", "Table.columnExists", "getResultLabel"}
UPDATES = {"updateResults", "Table.update"}
STATEMENTS = UPDATES | {
    "setResult",
    "Table.set",
    "Table.setColumn",
    "Table.create",
    "Table.reset",
    "Table.rename",
    "Table.deleteRows",
    "Table.deleteColumn",
    "Table.renameColumn",
    "Table.sort",
}
PRIMARY = "Measurements"


def external(s):
    return "Results" if s == PRIMARY else s


def resolve(f, args, n):
    from image_tables import table_name

    require(len(args) in (n, n + 1), "Check the table arguments. An optional table title goes last.")
    return table_name(args[n]) if len(args) > n else f.table


def statement(frame, name, args):
    from image_tables import cell, table_name, title, LIMIT

    def step(action, table, **options):
        return "@tableStep", ["results.edit", dict(action=action, table=table, **options)]

    if name in UPDATES:
        if name == "updateResults":
            require(not args, "Call updateResults without arguments.")
        else:
            resolve(frame, args, 0)
        return "@list", []
    if name == "Table.create":
        require(len(args) == 1, "Give a local table name.")
        frame.table = table_name(args[0])
        return step("Create or reset", frame.table)
    if name == "Table.reset":
        return step("Clear", resolve(frame, args, 0))
    if name == "Table.rename":
        require(len(args) == 2, "Give the current and new table names.")
        old, new = map(table_name, args)
        require(PRIMARY not in (old, new), "Use Copy table to duplicate Measurements.")
        if frame.table == old:
            frame.table = new
        return step("Rename table", old, target=new)
    if name in ("setResult", "Table.set"):
        if name == "setResult":
            require(len(args) == 3, "Give a column, row and value for setResult.")
            table = PRIMARY
        else:
            table = resolve(frame, args, 3)
        column = title(args[0])
        row = integer(args[1], "row", 0, LIMIT - 1) + 1
        value = cell(args[2])
        if column == "Label" and not isinstance(value, str):
            from ijm_reader import stringify

            value = stringify(value)
        if isinstance(value, str):
            return step("Set text", table, column=column, row=row, label=value)
        return step("Set number", table, column=column, row=row, value=value)
    if name == "Table.setColumn":
        table = resolve(frame, args, 2)
        data = args[1]
        require(isinstance(data, list) and 1 <= len(data) <= 5000, "Provide an array of 1–5,000 column values.")
        encoded = json.dumps([cell(v) for v in data], ensure_ascii=False, separators=(",", ":"))
        require(len(encoded) <= 16384, "Use a shorter column or split the recording.")
        return step("Set column", table, column=title(args[0]), values=encoded)
    if name == "Table.deleteRows":
        table = resolve(frame, args, 2)
        first = integer(args[0], "first row", 0, LIMIT - 1)
        last = integer(args[1], "last row", first, LIMIT - 1)
        return step("Delete rows", table, row=first + 1, last=last + 1)
    if name == "Table.renameColumn":
        table = resolve(frame, args, 2)
        return step("Rename column", table, column=title(args[0]), target=title(args[1]))
    require(name in ("Table.deleteColumn", "Table.sort"), "Choose a supported table edit.")
    table = resolve(frame, args, 1)
    return step("Sort ascending" if name == "Table.sort" else "Delete column", table, column=title(args[0]))


def value(preview, name, line, args):
    from ijm_pixels import checked
    from image_tables import at, source, title

    if name == "getResultLabel":
        require(len(args) == 1, "Give a zero-based result row.")
        table = PRIMARY
    else:
        n = 0 if name in PROPERTIES else 1 if name in ("Table.columnExists", "Table.getColumn") else 2
        table = resolve(preview.frame, args, n)
    preview.sync()
    cols, rows = source(preview.session, table)
    info = {"table": external(table)}
    if name == "Table.size":
        output = len(rows)
        info["value"] = output
    elif name == "Table.title":
        output = external(table)
    elif name == "Table.headings":
        output = "\t".join(cols)
        require(len(output) <= 16384, "Use fewer or shorter column headings.")
    elif name == "getResultLabel":
        j = integer(args[0], "row", 0, len(rows) - 1)
        v = at(rows[j], cols, cols.index("Label")) if "Label" in cols else None
        output = "" if v is None else str(v)[:512]
        info.update(row=j, column="Label")
    else:
        column = title(args[0])
        info["column"] = column
        if name == "Table.columnExists":
            output = column in cols
            info["value"] = output
        else:
            require(
                column in cols,
                "Use an existing table column. Available headings include " + ", ".join(cols[:10])[:160] + ".",
            )
            i = cols.index(column)
            if name == "Table.getColumn":
                require(len(rows) <= 5000, "Read up to 5,000 values at once.")
                preview.spend(len(rows))
                output = []
                for r in rows:
                    v = at(r, cols, i)
                    require(v is not None, "Use a complete column when reading an array.")
                    if isinstance(v, str):
                        require(len(v) <= 2048, "Choose a column of shorter values.")
                        output.append(v)
                    else:
                        output.append(checked(v, "table value"))
                info["samples"] = len(rows)
            else:
                j = integer(args[1], "row", 0, len(rows) - 1)
                v = at(rows[j], cols, i)
                info["row"] = j
                require(v is not None, "Choose a populated table cell.")
                if name == "Table.getString":
                    output = str(v)
                    require(len(output) <= 2048, "Choose a shorter label.")
                else:
                    require(not isinstance(v, str), "Use Table.getString to read text.")
                    output = checked(v, "table value")
                    info["value"] = output
    # Deliberately omit cell text and arrays from the review log.
    preview.add(name, line, **info)
    return output


def recording(p):
    from ijm_map import quoted
    from ijm_reader import stringify
    from image_tables import unpack, table_name

    name = external(table_name(p["table"]))
    action = p["action"]
    col = quoted(p["column"])
    group = quoted(name)
    if action == "Create or reset":
        return "Table.create(" + group + ");"
    if action == "Clear":
        return "Table.reset(" + group + ");"
    if action == "Rename table":
        return "Table.rename(" + group + ", " + quoted(p["target"]) + ");"
    if action in ("Set text", "Set number"):
        require(p["row"] >= 1, "Give an explicit row to export this table edit.")
        value = stringify(p["value"]) if action == "Set number" else quoted(p["label"])
        body = col + ", " + str(p["row"] - 1) + ", " + value
        if name == "Results":
            return "setResult(" + body + ");\nupdateResults();"
        return "Table.set(" + body + ", " + group + ");"
    if action == "Set column":
        values = unpack(p["values"])
        if len(values) == 1 and not isinstance(values[0], str):
            # A single numeric newArray argument is a length in the recorder format.
            return (
                "cfCell=newArray(1);\ncfCell[0]="
                + stringify(values[0])
                + ";\nTable.setColumn("
                + col
                + ", cfCell, "
                + group
                + ");"
            )
        parts = ", ".join(quoted(v) if isinstance(v, str) else stringify(v) for v in values)
        return "Table.setColumn(" + col + ", newArray(" + parts + "), " + group + ");"
    if action == "Delete rows":
        return f"Table.deleteRows({p['row'] - 1}, {p['last'] - 1}, {group});"
    if action == "Rename column":
        return "Table.renameColumn(" + col + ", " + quoted(p["target"]) + ", " + group + ");"
    if action == "Delete column":
        return "Table.deleteColumn(" + col + ", " + group + ");"
    if action == "Sort ascending":
        return "Table.sort(" + col + ", " + group + ");"
    raise ValueError("Keep the Cellfolio recipe for this type of table edit.")
