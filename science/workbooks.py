"""Read bounded data tables only. No workbook code, links, macros or graph scripts run."""

from __future__ import annotations

import base64
import csv
import io
import json
import math
import re
import zipfile
import xml.etree.ElementTree as ET
from contextlib import ExitStack
from itertools import zip_longest

import defusedxml.ElementTree as safe_xml

from core import MAX_ROWS, MAX_COLS, MAX_CELLS, integer, missing, require, rows_to_table

NS = "http://graphpad.com/prism/Prism.htm"
MAX_DOC = 36 * 1024 * 1024
MAX_SHEETS = 120
MAX_BOOK = 2500000
FLOAT = re.compile(r"^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$")
ILLEGAL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]")
PRISM_TYPES = {
    "columns": ("OneWay", "none"),
    "xy": ("XY", "numbers"),
    "grouped": ("TwoWay", "none"),
    "survival": ("Survival", "numbers"),
    "contingency": ("Contingency", "none"),
    "nested": ("TwoWay", "none"),
    "parts": ("PartsOfWhole", "none"),
    "variables": ("OneWay", "none"),
}
FORMATS = {
    "SD": ["Mean", "SD"],
    "SE": ["Mean", "SE"],
    "CV": ["Mean", "CV"],
    "SDN": ["Mean", "SD", "N"],
    "SEN": ["Mean", "SE", "N"],
    "CVN": ["Mean", "CV", "N"],
    "low-high": ["Mean", "Low", "High"],
    "upper-lower-limits": ["Mean", "Upper", "Lower"],
}


def title(v, default=""):
    if isinstance(v, dict):
        v = v.get("text", v.get("value", default))
    value = str(default if v is None or v == "" else v).strip()[:120]
    return value or default


def names(headers):
    used = set()
    out = []
    for j, key in enumerate(headers):
        text = title(key, f"Column {j + 1}")
        v = text
        n = 1
        while v in used:
            n += 1
            suffix = f" ({n})"
            v = text[: 120 - len(suffix)] + suffix
        used.add(v)
        out.append(v)
    return out


def value(v, *, text=False):
    if missing(v):
        return None
    if isinstance(v, (float, int)) and not isinstance(v, bool):
        require(math.isfinite(v), "A workbook value is not a finite number.")
        return v
    raw = str(v)
    require(len(raw) <= 4096, "Keep workbook cells under 4,096 characters.")
    if not text and FLOAT.fullmatch(raw.strip()):
        x = raw.strip()
        if re.fullmatch(r"[+-]?\d+", x) and (len(x.lstrip("+-")) > 15 or re.fullmatch(r"[+-]?0\d+", x)):
            return raw
        number = float(x)
        if math.isfinite(number):
            return int(number) if number.is_integer() and abs(number) < 1e15 else number
    return raw


def xml_text(el):
    return "".join(el.itertext()).strip() if el is not None else ""


def xml_tag(el):
    return el.tag.rsplit("}", 1)[-1]


def get_zip(raw):
    require(zipfile.is_zipfile(io.BytesIO(raw)), "Choose a .prism, .prismt or .xlsx workbook.")
    z = zipfile.ZipFile(io.BytesIO(raw))
    parts = z.infolist()
    require(
        len(parts) <= 18000
        and len(set(z.namelist())) == len(parts)
        and sum(f.file_size for f in parts) <= 240_000_000
        and all(not f.flag_bits & 1 for f in parts),
        "Choose a smaller, unencrypted workbook.",
    )
    return z


def grid_table(grid):
    grid = grid[next((i for i, r in enumerate(grid) if any(not missing(v) for v in r)), len(grid)) :]
    while grid and all(missing(v) for v in grid[-1]):
        grid.pop()
    require(len(grid) >= 2, "The worksheet must include headings and data.")
    width = max(len(r) for r in grid)
    while width and all(len(r) < width or missing(r[width - 1]) for r in grid):
        width -= 1
    require(width <= MAX_COLS and width * (len(grid) - 1) <= MAX_CELLS, "Choose a smaller table.")
    h = names((grid[0] + [None] * width)[:width])
    return rows_to_table(h, [(r + [None] * width)[:width] for r in grid[1:]])


def spreadsheet(raw, stack):
    import openpyxl

    with get_zip(raw) as z:
        require("xl/workbook.xml" in z.namelist(), "Choose an Excel workbook.")
        require(
            sum(p.file_size for p in z.infolist()) <= 120_000_000,
            "Choose an Excel workbook under 120 MB uncompressed.",
        )
    wb = openpyxl.load_workbook(io.BytesIO(raw), read_only=True, data_only=True, keep_links=False)
    stack.callback(wb.close)
    meta = [
        dict(
            name=t.title,
            kind="Excel",
            rows=max(0, (t.max_row or 1) - 1),
            columns=t.max_column,
            hidden=t.sheet_state != "visible",
        )
        for t in wb.worksheets
    ]

    def get(i, _):
        t = wb.worksheets[i]
        require(
            (t.max_row or 1) <= MAX_ROWS + 1
            and (t.max_column or 1) <= MAX_COLS
            and (t.max_row or 1) * (t.max_column or 1) <= MAX_CELLS + MAX_COLS,
            "Choose a smaller sheet.",
        )
        grid = []
        for row in t.iter_rows(values_only=True):
            require(len(grid) <= MAX_ROWS and len(row) <= MAX_COLS, "Choose a smaller sheet.")
            grid.append([v if type(v) in (float, int, str) or v is None else str(v) for v in row])
        return grid_table(grid), []

    return meta, get, ["The first row supplies headings. Formula cells use their saved values."]


def column_title(col, fallback):
    return title(xml_text(col.find("{*}Title")), fallback)


def xml_table(tb, params):
    include = bool(params.get("includeExcluded"))
    exclude = 0
    extras = []
    kind = tb.get("ExtTableType") or tb.get("TableType", "OneWay")
    yformat = tb.get("YFormat", "replicates")
    replicates = FORMATS.get(yformat, [])
    sublabels = []
    for sub in tb.findall("{*}SubColumnTitles/{*}Subcolumn"):
        sublabels.append([xml_text(v) for v in sub.findall("{*}d")])
    labels = []
    arrays = []
    design = []
    yidx = 0
    for col in tb:
        tag = xml_tag(col)
        if tag not in ("RowTitlesColumn", "XColumn", "YColumn", "XAdvancedColumn"):
            continue
        if tag == "XAdvancedColumn" and tb.find("{*}XColumn") is not None:
            continue
        ycol = tag == "YColumn"
        rowcol = tag == "RowTitlesColumn"
        literal = rowcol or col.get("MVType", "").endswith("Label")
        heading = column_title(col, ("Y" + str(yidx + 1)) if ycol else "Row" if rowcol else "X")
        subs = col.findall("{*}Subcolumn")
        require(len(subs) <= MAX_COLS, "Too many subcolumns for one worksheet.")
        for ix, sub in enumerate(subs):
            values = []
            for cell in sub.findall("{*}d"):
                text = xml_text(cell) or cell.get("UserText") or ""
                if literal and cell.get("UserText") is not None:
                    text = cell.get("UserText")
                if not literal and cell.get("CellType") in ("Integer", "Decimal") and not FLOAT.fullmatch(text):
                    if FLOAT.fullmatch(cell.get("UserText", "")):
                        text = cell.get("UserText")
                    elif text.count(",") == 1 and FLOAT.fullmatch(text.replace(",", ".")):
                        text = text.replace(",", ".")
                omitted = cell.get("Excluded", "").lower() in {"1", "true", "yes"}
                if (
                    not literal
                    and cell.get("CellType") != "Text"
                    and (text.startswith("*") or text.endswith("*"))
                ):
                    unmarked = text.strip("*").strip()
                    if FLOAT.fullmatch(unmarked):
                        text = unmarked
                        omitted = True
                if omitted:
                    exclude += 1
                    if not include:
                        text = ""
                values.append(value(text, text=literal or cell.get("CellType") == "Text"))
            if rowcol and not any(not missing(v) for v in values):
                continue
            if rowcol:
                heading = column_title(sub, heading)
            suffix = column_title(sub, "")
            if ycol and not suffix:
                if ix < len(replicates):
                    suffix = replicates[ix]
                elif ix < len(sublabels) and yidx < len(sublabels[ix]):
                    suffix = sublabels[ix][yidx]
            if len(subs) > 1 and not suffix:
                suffix = str(ix + 1)
            label = heading if len(subs) <= 1 else heading + " · " + suffix
            labels.append(label)
            arrays.append(values)
            design.append((heading, suffix or "1") if ycol else None)
        if ycol:
            yidx += 1
    if tb.get("XFormat") == "series" and tb.find("{*}XColumn") is None:
        start = float(tb.get("StartAt", 0))
        interval = float(tb.get("Interval", 1))
        require(math.isfinite(start) and math.isfinite(interval), "Check the numeric X series.")
        labels.insert(0, "X")
        arrays.insert(0, [start + i * interval for i in range(max(map(len, arrays), default=0))])
        design.insert(0, None)
    if exclude:
        extras.append(
            f"{exclude} excluded value(s) " + ("included by request." if include else "imported as blanks.")
        )
    if kind == "Survival":
        extras.append(
            "Prism survival indicators are separate group columns. Check the event and censoring codes before fitting."
        )
    if replicates:
        extras.append("Summary and uncertainty columns are separate. They are not raw replicates.")
    if tb.get("XFormat") in {"date", "time", "startenddate"}:
        extras.append("Check time units. The X values use the saved Prism representation.")
    if tb.get("XFormat") == "error" and len(labels) > 1:
        extras.append("The X values include error subcolumns.")
    return arrange(
        labels,
        arrays,
        design,
        params,
        extras,
        summary=bool(replicates) or kind in ("MultipleVariables", "Contingency"),
    )


def arrange(labels, arrays, design, params, extras, summary=False):
    require(arrays and max(map(len, arrays), default=0) > 0, "This Prism table has no data rows.")
    width = len(arrays)
    height = max(map(len, arrays))
    require(
        height <= MAX_ROWS and width <= MAX_COLS and height * width <= MAX_CELLS,
        "This table is too large for one worksheet.",
    )
    if params.get("layout") == "long" and not summary and any(design):
        keep = [i for i, v in enumerate(design) if v is None]
        obs = [i for i, v in enumerate(design) if v is not None]
        h = names(["Source row"] + [labels[i] for i in keep] + ["Data set", "Replicate", "Value"])
        rows = []
        for idx, row in enumerate(zip_longest(*arrays)):
            for j in obs:
                if row[j] is None:
                    continue
                rows.append([idx + 1] + [row[k] for k in keep] + [*design[j], row[j]])
                require(
                    len(rows) <= MAX_ROWS and len(rows) * len(h) <= MAX_CELLS,
                    "Use wide format for a large Prism table.",
                )
        require(rows, "The table has no non-empty measurements.")
        extras.append(
            "Long format contains one row per non-empty measurement. Data set and replicate identify its origin."
        )
        return rows_to_table(h, rows), extras
    if params.get("layout") == "long":
        extras.append("Kept as separate columns to preserve the table design.")
    return rows_to_table(names(labels), [list(r) for r in zip_longest(*arrays)]), extras


def prism_xml(raw):
    try:
        root = safe_xml.fromstring(raw, forbid_dtd=True, forbid_entities=True, forbid_external=True)
    except Exception as e:
        raise ValueError("Choose a valid Prism XML data file without external references.") from e
    require(xml_tag(root) == "GraphPadPrismFile", "Expected a GraphPadPrismFile XML document.")
    order = {r.get("ID"): i for i, r in enumerate(root.findall("{*}TableSequence/{*}Ref"))}
    tables = sorted(root.findall("{*}Table"), key=lambda e: order.get(e.get("ID"), len(order)))
    require(tables, "No supported Prism XML data tables. Save standard tables as PZFX or CSV.")
    meta = []
    for i, t in enumerate(tables):
        kind = t.get("ExtTableType") or t.get("TableType", "Prism")
        cols = [col for col in t if xml_tag(col) in ("XColumn", "YColumn", "RowTitlesColumn")]
        subs = [sub for col in cols for sub in col.findall("{*}Subcolumn") if len(sub)]
        meta.append(
            dict(
                name=column_title(t, "Table " + str(i + 1)),
                kind=kind,
                columns=len(subs),
                rows=max((len(sub.findall("{*}d")) for sub in subs), default=0),
                replicates=t.get("Replicates", "1"),
            )
        )
    warning = [
        "Imports data tables. Prism graphs, analyses, scripts, notes and layouts stay in the original file."
    ]
    if root.find("{*}HugeTable") is not None:
        warning.append("HugeTable data is not supported. Save those sheets as CSV.")
    return meta, lambda i, params: xml_table(tables[i], params), warning


def modern(raw, stack, payload):
    from workbook_projects import SUMMARY, excluded_rows, key, obj, outline, project, shift, text

    include_results = payload.get("includeResults", False)
    z = stack.enter_context(get_zip(raw))
    paths = set(z.namelist())
    budget = 260_000_000

    def content(path):
        nonlocal budget
        require(path in paths and z.getinfo(path).file_size <= MAX_DOC, "Missing or oversized workbook entry.")
        budget -= z.getinfo(path).file_size
        require(budget >= 0, "Too much linked data in one project. Choose fewer worksheets.")
        return z.read(path)

    def read(path):
        data = json.loads(content(path).decode("utf-8-sig"))
        require(isinstance(data, dict), "Expected a worksheet descriptor.")
        return data

    def uid(v):
        require(isinstance(v, str) and key(v), "Unexpected table identifier.")
        return v

    require("document.json" in paths, "This archive does not contain a workbook document.")
    document = read("document.json")
    order = obj(document.get("sheets")).get("data", [])
    require(isinstance(order, list) and len(order) <= 4096, "Check the workbook index.")
    ordered = [uid(k) for k in order]
    require(len(set(ordered)) == len(ordered), "The workbook repeats a sheet identifier.")
    routes = [f"data/sheets/{k}/sheet.json" for k in ordered]
    if include_results or not routes:
        declared = set(routes)
        routes.extend(
            n for n in sorted(paths) if n not in declared and re.fullmatch(r"data/sheets/[\w-]+/sheet\.json", n)
        )
    require(len(routes) <= 4096, "This workbook contains too many sheets.")
    meta = []
    tables = []
    identifiers = []
    skipped = 0
    for k in routes:
        s = read(k)
        tb = obj(s.get("table"))
        flags = s.get("flags")
        derived = tb.get("format") == "view" or isinstance(flags, list) and "ANALYSIS_VIEW" in flags
        if derived and not include_results:
            continue
        if not tb.get("uid"):
            skipped += 1
            continue
        prefix = "data/tables/" + uid(tb.get("uid")) + "/"
        if prefix + "data.csv" not in paths:
            skipped += 1
            continue
        details = read(prefix + "content.json") if prefix + "content.json" in paths else {}
        meta.append(
            dict(
                name=text(s.get("title"), "Table " + str(len(tables) + 1)),
                kind=text(tb.get("format"), "Worksheet"),
                format=text(tb.get("dataFormat")),
                columns=details.get("numberOfColumns") if type(details.get("numberOfColumns")) == int else None,
                rows=details.get("numberOfRows") if type(details.get("numberOfRows")) == int else None,
                result=derived,
            )
        )
        identifiers.append(k.split("/")[2])
        tables.append((tb, prefix))
    require(tables, "No embedded data tables were found. Save the worksheets as PZFX or XLSX.")
    notes = ["Check exclusions, category codes and subcolumn order against the original before analysis."]
    if skipped:
        notes.append(f"Skipped {skipped} sheet(s) without embedded CSV data.")
    links = project(document, paths, read, meta, tables, identifiers, payload.get("records"), notes, drawings=z)

    def get(i, params):
        tb, prefix = tables[i]
        extra = []
        csv_data = content(prefix + "data.csv").decode("utf-8-sig")
        spec, labels, design, istext, props, series = outline(tb, lambda n: read(n) if n in paths else {})
        rows = []
        width = 0
        for line in csv.reader(io.StringIO(csv_data, newline=""), strict=True):
            width = max(width, len(line))
            require(
                len(rows) < MAX_ROWS and width <= MAX_COLS and width * (len(rows) + 1) <= MAX_CELLS,
                "Choose a smaller table.",
            )
            rows.append(line)
        require(width and rows, "Workbook data table is empty.")
        # An implicit arithmetic sequence has no physical CSV column. Only
        # reconstruct it when the storage width accounts for every column.
        if spec.get("row") == [0] and width == len(labels) - len(series) - 1:
            labels, design, istext, props = labels[1:], design[1:], istext[1:], props[1:]
            series = [(j - 1, start, delta) for j, start, delta in series if j]
            shift(spec)
        if series and width + len(series) == len(labels):
            require(len(rows) * len(labels) <= MAX_CELLS, "Choose a smaller table.")
            for r, line in enumerate(rows):
                line.extend([None] * (width - len(line)))
                for j, start, delta in series:
                    line.insert(j, start + delta * r)
            width = len(labels)
            extra.append("Reconstructed generated values from the saved start and interval.")
        if width != len(labels):
            extra.append("Column counts differ from the metadata. Check the CSV order before analysis.")
            labels = names([None] * width)
            design, props, istext = [None] * width, [{}] * width, [False] * width
            spec["uncertain"] = True
        fmt = spec["format"]
        summary = fmt in SUMMARY or any(word in fmt.lower() for word in ("sd", "sem", "cv", "error", "limit"))
        storage = {item["storage"] for item in spec["sets"]}
        summary = summary or any(k in SUMMARY for k in storage)
        if summary and fmt not in storage and storage:
            extra.append(
                "Kept the stored measurement units. The original worksheet displays a converted uncertainty format."
            )
        if summary:
            extra.append("Each series keeps its summary and uncertainty columns. These are not raw replicates.")
        if meta[i]["result"]:
            extra.append("Saved result. Changes to source data will not recalculate these values.")
        exclusions = [excluded_rows(sub, len(rows)) for sub in props]
        arrays = [[] for _ in range(width)]
        excluded = 0
        for r, row in enumerate(rows):
            for j, x in enumerate(row):
                marked = (
                    not istext[j]
                    and isinstance(x, str)
                    and (x.startswith("*") or x.endswith("*"))
                    and FLOAT.fullmatch(x.strip("*"))
                )
                if marked or r in exclusions[j]:
                    excluded += 1
                    if marked:
                        x = x.strip("*")
                    if not params.get("includeExcluded"):
                        x = None
                arrays[j].append(value(x, text=istext[j]))
            for j in range(len(row), width):
                arrays[j].append(None)
        if excluded:
            extra.append(
                f"{excluded} marked value{'s' if excluded != 1 else ''} "
                + ("included." if params.get("includeExcluded") else "left blank.")
            )
        if not spec.get("uncertain") and (params.get("layout") != "long" or summary or not any(design)):
            meta[i]["mapping"] = spec
        return arrange(labels, arrays, design, params, extra, summary=summary)

    return meta, get, notes, links


def legacy_excel(raw, stack):
    import xlrd

    require(
        raw.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"), "Choose an Excel 97–2003 workbook or save as XLSX."
    )
    wb = xlrd.open_workbook(file_contents=raw, on_demand=True, formatting_info=False)
    stack.callback(wb.release_resources)
    meta = [dict(name=k, kind="Excel 97–2003") for k in wb.sheet_names()]

    def get(i, _):
        sh = wb.sheet_by_index(i)
        require(
            sh.nrows <= MAX_ROWS + 1 and sh.ncols <= MAX_COLS and sh.nrows * sh.ncols <= MAX_CELLS + MAX_COLS,
            "Choose a smaller Excel worksheet.",
        )

        def getval(c):
            if c.ctype == xlrd.XL_CELL_DATE:
                return str(xlrd.xldate_as_datetime(c.value, wb.datemode))
            if c.ctype in (xlrd.XL_CELL_EMPTY, xlrd.XL_CELL_BLANK):
                return None
            if c.ctype == xlrd.XL_CELL_ERROR:
                return xlrd.error_text_from_code.get(c.value, "#ERROR")
            if c.ctype == xlrd.XL_CELL_BOOLEAN:
                return str(bool(c.value))
            return c.value

        data = grid_table([[getval(c) for c in sh.row(r)] for r in range(sh.nrows)])
        wb.unload_sheet(i)
        return data, []

    return meta, get, ["The first row supplies headings. Formula cells use their saved values."]


def read_workbook(payload):
    kind = payload.get("format")
    require(kind in {"xlsx", "xls", "prism", "prismt", "pzfx"}, "Choose an Excel or Prism workbook.")
    require(payload.get("layout", "wide") in {"wide", "long"}, "Choose wide or long format.")
    if kind == "pzfx" and payload.get("text") and not payload.get("bytes"):
        raw = payload["text"].encode("utf-8")
    else:
        try:
            raw = base64.b64decode(payload.get("bytes", ""), validate=True)
        except Exception as e:
            raise ValueError("Provide the original workbook as base64.") from e
    require(0 < len(raw) <= MAX_DOC, "Choose a workbook up to 36 MiB.")
    with ExitStack() as stack:
        project = None
        if kind == "xlsx":
            meta, get, notes = spreadsheet(raw, stack)
        elif kind == "xls":
            meta, get, notes = legacy_excel(raw, stack)
        elif kind == "pzfx":
            meta, get, notes = prism_xml(raw)
        else:
            meta, get, notes, project = modern(raw, stack, payload)
        require(meta, "No data sheets in the workbook.")
        result = dict(sheets=[m["name"] for m in meta], details=meta, notes=notes)
        if project is not None:
            result["project"] = project
        if payload.get("listOnly"):
            return result
        bulk = payload.get("all") or "indices" in payload
        indices = (
            list(range(len(meta))) if payload.get("all") else payload.get("indices", [payload.get("sheet", 0)])
        )
        require(
            isinstance(indices, list) and 1 <= len(indices) <= MAX_SHEETS, "Select 1–120 sheets per import."
        )
        indices = [integer(i, "Sheet", 0, len(meta) - 1) for i in indices]
        require(len(set(indices)) == len(indices), "Select each sheet only once.")
        total = 0
        tables = []
        for i in indices:
            name = meta[i]["name"]
            try:
                table, extra = get(i, payload)
            except ValueError as exc:
                if payload.get("skipEmpty") and any(
                    v in str(exc)
                    for v in (
                        "has no data rows",
                        "include headings and data",
                        "data table is empty",
                        "no non-empty measurements",
                    )
                ):
                    notes.append(f"{name} is empty and was skipped.")
                    continue
                raise ValueError(f"{name} · {exc}") from exc
            total += len(table["rows"]) * len(table["headers"])
            require(total <= MAX_BOOK, "Import up to 2.5 million cells at a time.")
            if not bulk:
                notes.extend(extra)
                return dict(**result, table=table)
            tables.append(dict(**table, name=name, index=i, notes=extra))
        require(tables, "Select a worksheet with data.")
        return dict(**result, tables=tables)


def clean_title(name, used, excel):
    width = 31 if excel else 120
    if excel:
        name = re.sub(r"[\\\/?*\[\]:]", " ", name).strip().strip("'").strip()
        if name.casefold() == "history":
            name += " data"
    name = (name or "Sheet")[:width].rstrip("' ")
    actual = name
    i = 1
    while actual.casefold() in used:
        i += 1
        tail = f" ({i})"
        actual = name[: width - len(tail)] + tail
    used.add(actual.casefold())
    return actual


def excel_write(tables):
    from openpyxl import Workbook
    from openpyxl.cell import WriteOnlyCell
    from openpyxl.styles import Font, PatternFill, Alignment
    from openpyxl.utils import get_column_letter

    book = Workbook(write_only=True)
    book.properties.creator = "Cellfolio"
    head = Font(name="Aptos", bold=True, color="FFFFFF", size=11)
    fill = PatternFill("solid", fgColor="4836A6")
    alignment = Alignment(horizontal="left", vertical="center")
    for data in tables:
        t = book.create_sheet(data["name"])
        t.freeze_panes = "A2"
        headers = data["headers"]
        rows = data["rows"]
        t.sheet_view.showGridLines = True
        t.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{len(rows) + 1}"
        t.row_dimensions[1].height = 22
        first = []
        for j, h in enumerate(headers):
            t.column_dimensions[get_column_letter(j + 1)].width = min(
                60, max(len(h) + 6, 14, *[len(str(r[j])) + 3 for r in rows[:120]])
            )
            c = WriteOnlyCell(t, h)
            c.data_type = "s"
            c.fill = fill
            c.font = head
            c.alignment = alignment
            first.append(c)
        t.append(first)
        for row in rows:
            vals = []
            for v in row:
                if isinstance(v, str):
                    v = value(v)
                if isinstance(v, str) or isinstance(v, int) and abs(v) >= 10**15:
                    c = WriteOnlyCell(t, str(v))
                    c.data_type = "s"
                    vals.append(c)
                else:
                    vals.append(v)
            t.append(vals)
    with io.BytesIO() as out:
        book.save(out)
        return out.getvalue()


def is_numeric(v):
    if missing(v):
        return True
    if isinstance(v, (float, int)):
        return math.isfinite(v) and not (isinstance(v, int) and abs(v) >= 10**15)
    return (
        bool(FLOAT.fullmatch(str(v).strip()))
        and not re.fullmatch(r"[+-]?(?:0\d+|\d{16,})", str(v).strip())
        and math.isfinite(float(v))
    )


def sub_names(headers, i):
    parts = [h.split(" · ", 1) for h in headers]
    if all(len(p) == 2 and p[0] == parts[0][0] for p in parts):
        return parts[0][0], [p[1] for p in parts]
    if len(parts) == 1:
        return headers[0], ["1"]
    # Preserve the original heading as the subcolumn title for arbitrary input.
    base = re.sub(r"[\s._/-]*(?:[Rr]ep(?:licate)?\s*)?[0-9]+$", "", headers[0]).rstrip()
    if not base or not all(h.startswith(base) for h in headers):
        base = "Data " + str(i + 1)
    return base, headers


def make_prism_table(root, data, index, options, notes):
    cols = data["headers"]
    rows = data["rows"]
    opts = {**options, **data}
    numeric = [all(is_numeric(r[j]) for r in rows) for j in range(len(cols))]
    kind = opts.get("prismType", "auto")
    auto_row = not numeric[0] and len(cols) > 1 and all(numeric[1:])
    if kind == "auto":
        kind = "columns" if all(numeric) or (auto_row and opts.get("rowTitles", True)) else "variables"
    require(kind in PRISM_TYPES, "Choose a Prism table design.")
    rowlabels = bool(opts.get("rowTitles", auto_row and kind != "variables"))
    xcol = kind in {"xy", "survival"}
    ystart = int(rowlabels) + int(xcol)
    require(ystart < len(cols), f"{data['name']} needs at least one measurement column.")
    mode = opts.get("yFormat", "replicates")
    require(mode in FORMATS or mode == "replicates", "Choose raw replicates or a supported uncertainty format.")
    summary = mode != "replicates"
    rep = len(FORMATS[mode]) if summary else integer(opts.get("replicates", 1), "Replicates", 1, MAX_COLS)
    if kind not in {"grouped", "xy", "nested"}:
        require(rep == 1 and not summary, "Use grouped or XY format for replicate or summary columns.")
    if kind == "nested":
        require(not summary, "Nested tables need raw values.")
    require((len(cols) - ystart) % rep == 0, f"{data['name']} needs a multiple of {rep} measurement columns.")
    if kind != "variables":
        for j in range(int(rowlabels), len(cols)):
            require(
                numeric[j],
                f"{cols[j]} contains non-numeric values. Use Multiple variables or enable row titles.",
            )
    if kind in {"survival", "contingency", "parts"}:
        for i, r in enumerate(rows):
            if kind == "survival":
                require(
                    not missing(r[ystart - 1]) and float(r[ystart - 1]) >= 0, f"Check the time in row {i + 1}."
                )
            for v in r[ystart:]:
                if missing(v):
                    continue
                n = float(v)
                if kind == "survival":
                    require(n in (0, 1), f"Use 0 for censored and 1 for events in row {i + 1}.")
                elif kind == "contingency":
                    require(n >= 0 and n.is_integer(), f"Use integer counts in row {i + 1}.")
                else:
                    require(n >= 0, f"Use nonnegative amounts in row {i + 1}.")
    tabtype, xf = PRISM_TYPES[kind]
    tb = ET.SubElement(
        root, "Table", ID="Table" + str(index), TableType=tabtype, XFormat=xf, EVFormat="AsteriskAfterNumber"
    )
    if kind in {"xy", "grouped", "nested", "parts"}:
        tb.set("YFormat", mode)
        if not summary:
            tb.set("Replicates", str(rep))
    if kind == "nested":
        tb.set("ExtTableType", "Nested")
    if kind == "variables":
        tb.set("ExtTableType", "MultipleVariables")
        if "Uses Prism 8 or later for multiple variables." not in notes:
            notes.append("Uses Prism 8 or later for multiple variables.")
    ET.SubElement(tb, "Title").text = data["name"]

    def add_values(parent, j, row=False):
        col = ET.SubElement(parent, "Subcolumn")
        if row:
            ET.SubElement(col, "Title").text = cols[j]
        for r in rows:
            v = r[j]
            d = ET.SubElement(col, "d")
            if missing(v):
                continue
            val = str(v)
            d.text = val
            if kind == "variables" and not row:
                d.set("UserText", val)
                d.set(
                    "CellType",
                    "Text" if not numeric[j] else "Integer" if re.fullmatch(r"[+-]?\d+", val) else "Decimal",
                )

    if rowlabels:
        add_values(ET.SubElement(tb, "RowTitlesColumn", Width="128"), 0, True)
    ygroups = [(j, *sub_names(cols[j : j + rep], idx)) for idx, j in enumerate(range(ystart, len(cols), rep))]
    if rep > 1 and not summary:
        titles = ET.SubElement(tb, "SubColumnTitles", OwnSet="1")
        for r in range(rep):
            sub = ET.SubElement(titles, "Subcolumn")
            for _, _, subtitles in ygroups:
                ET.SubElement(sub, "d").text = subtitles[r]

    def decimals(j, n):
        return str(
            min(
                9,
                max(
                    (
                        len(str(r[i]).split(".")[1].rstrip("0"))
                        if "." in str(r[i]) and "e" not in str(r[i]).lower()
                        else 5
                        if "e" in str(r[i]).lower()
                        else 0
                        for r in rows
                        for i in range(j, j + n)
                        if numeric[i] and not missing(r[i])
                    ),
                    default=0,
                ),
            )
        )

    if xcol:
        j = int(rowlabels)
        x = ET.SubElement(tb, "XColumn", Width="100", Decimals=decimals(j, 1), Subcolumns="1")
        ET.SubElement(x, "Title").text = cols[j]
        add_values(x, j)
    for j, label, _ in ygroups:
        y = ET.SubElement(
            tb, "YColumn", Width=str(min(1600, 98 * rep)), Decimals=decimals(j, rep), Subcolumns=str(rep)
        )
        if kind == "variables":
            y.set("MVType", "Manual|Continues" if numeric[j] else "Manual|Label")
        ET.SubElement(y, "Title").text = label
        for k in range(rep):
            add_values(y, j + k)


def prism_write(tables, options, notes):
    root = ET.Element("GraphPadPrismFile", xmlns=NS, PrismXMLVersion="5.00")
    seq = ET.SubElement(root, "TableSequence", Selected="1")
    for i in range(len(tables)):
        ref = ET.SubElement(seq, "Ref", ID="Table" + str(i))
        if i == 0:
            ref.set("Selected", "1")
    for i, t in enumerate(tables):
        make_prism_table(root, t, i, options, notes)
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def write_workbook(payload):
    fmt = payload.get("format", "xlsx")
    require(fmt in {"xlsx", "pzfx"}, "Choose Excel XLSX or Prism PZFX.")
    tables = payload.get("tables")
    require(isinstance(tables, list) and 1 <= len(tables) <= MAX_SHEETS, "Export 1–120 worksheets at once.")
    names = set()
    total = 0
    data = []
    for i, raw in enumerate(tables):
        require(isinstance(raw, dict), "Check the worksheet data.")
        t = rows_to_table(raw.get("headers"), raw.get("rows"))
        name = title(raw.get("name"), "Sheet " + str(i + 1))
        require(
            not ILLEGAL.search(name) and all(not ILLEGAL.search(v) for v in t["headers"]),
            "Remove unsupported control characters in worksheet names.",
        )
        total += len(t["headers"]) * len(t["rows"])
        require(total <= MAX_BOOK, "Export up to 2.5 million cells at a time.")
        for row in t["rows"]:
            for v in row:
                if isinstance(v, str):
                    require(not ILLEGAL.search(v), "Remove unsupported control characters in data cells.")
                if isinstance(v, (int, float)):
                    require(math.isfinite(v), "Only finite numbers can be saved.")
        data.append(dict(raw, **t, name=clean_title(name, names, fmt == "xlsx")))
    notes = []
    if fmt == "xlsx":
        mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        out = excel_write(data)
    else:
        mime = "application/xml"
        out = prism_write(data, payload, notes)
        notes.append(
            "PZFX contains editable data tables. Cellfolio plots and analysis settings stay in Cellfolio."
        )
    require(len(out) <= MAX_DOC, "Export smaller workbooks up to 36 MiB.")
    return dict(
        format=fmt,
        bytes=base64.b64encode(out).decode("ascii"),
        mimeType=mime,
        sheets=[d["name"] for d in data],
        notes=notes,
    )
