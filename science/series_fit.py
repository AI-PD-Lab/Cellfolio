"""Independent fits across adjacent sets of replicate columns.

Use a separate least-squares problem, residual variance and covariance for each
data set. Keep row and subcolumn identities attached to every observation.
"""

from __future__ import annotations

from copy import copy
from dataclasses import dataclass

import numpy as np
from core import MAX_OUTPUT, method, finite, require, missing, series
from fit import REG, PARAMS, Trace, Problem, report, scales
from grouped_series import blocks
from plots import range_label, summary_range


@dataclass
class Response:
    name: str
    x: np.ndarray
    y: np.ndarray
    row: np.ndarray
    replicate: np.ndarray
    trace: Trace


def responses(a):
    """Collapse only the selected measurement unit, never an entire worksheet row."""
    width = a.int("curveWidth", 1, 1, 255)
    groups = list(blocks(a, width))
    require(len(groups) <= 16, "Fit up to 16 independent curves. Check the columns per curve.")
    require(a.n * (a.k - 1) <= 250000, "Select a smaller block of measurements.")
    policy = a.choice("curveObservations", "values", ["values", "row", "level"])
    count = 0
    for name, first in groups:
        cells = []
        for i, row in enumerate(a.rows):
            for sub in range(width):
                j = first + sub
                if missing(row[0]) or missing(row[j]):
                    a._dropped.add((i, j))
                    continue
                count += 1
                require(count <= 25000, "Use up to 25,000 complete pairs.")
                x = finite(row[0], f"X in row {i + 1}")
                y = finite(row[j], f"{a.names[j]} in row {i + 1}")
                cells.append((x, y, i + 1, sub + 1))
        require(cells, f"No complete X and response pairs in {name}.")
        xx, yy, ids, reps = np.asarray(cells).T
        x, y, rows = xx, yy, ids
        if policy != "values":
            units = {}
            for i, unit in enumerate(ids if policy == "row" else xx):
                units.setdefault(unit, []).append(i)
            firsts = [indices[0] for indices in units.values()]
            x, rows = xx[firsts], ids[firsts]
            y = np.array([np.mean(yy[group]) for group in units.values()])
        require(
            len(y) >= 3 and np.ptp(x) > 0 and np.ptp(y) > 0,
            f"Use at least three observations with varying X and Y in {name}.",
        )
        t = Trace(name, x, y, scales(a.opt("curveWeights", "equal"), y, None), rows.astype(int))
        yield Response(name, xx, yy, ids.astype(int), reps.astype(int), t)


def summaries(a, response, index):
    levels = {}
    for x, y in zip(response.x, response.y):
        levels.setdefault(x, []).append(y)
    rows = []
    for x, v in sorted(levels.items()):
        mode = a.opt("error", "ci")
        if len(v) > 1 or mode in ("none", "iqr"):
            avg, lo, hi = summary_range(a, v)
        else:
            avg = v[0]
            lo = hi = None
        rows.append([response.name, x, len(v), avg, lo, hi])
    observations = []
    show = a.opt("curveDisplay", "values")
    if show in ("values", "both"):
        observations.append(
            series(
                response.name + " · Values", "points", response.x, response.y, paint=index, continueSeries=True
            )
        )
    if show in ("summary", "both"):
        points = [
            [x, y, lo if lo is not None else y, hi if hi is not None else y] for _, x, _, y, lo, hi in rows
        ]
        observations.append(
            series(
                response.name + " · " + range_label(a), "error", *zip(*points), paint=index, continueSeries=True
            )
        )
    return rows, observations


@method(
    "fit_series",
    "Fit independent curves",
    REG,
    "global_fit",
    "Common X, then one or more adjacent response columns per curve. Each curve has its own parameters, residual scale and uncertainty. Set columns per curve for replicate data.",
    [
        "equation",
        "curveWidth",
        "curveObservations",
        "curveDisplay",
        "error",
        *PARAMS,
        "curveWeights",
        "curveLoss",
        "lossScale",
        "confidence",
        "band",
        "profile",
        "fitChecks",
        "seriesReview",
    ],
    2,
    256,
)
def fit_independent(a):
    data = list(responses(a))
    mode = a.opt("equation", "exp_decay")
    obs = a.opt("curveObservations", "values")
    checks = a.opt("fitChecks", "basic")
    selected = a.int("seriesReview", 1, 1, 16) - 1
    omit = a.opt("curveOmit", "none") != "none"
    require(
        (checks == "basic" and not omit) or selected < len(data),
        "Choose an existing curve for the diagnostic plots.",
    )
    is_profile = a.opt("profile", False)
    a.note(
        "Each curve is fitted separately. Its residual variance and degrees of freedom use only that curve. A common response scale is not assumed."
    )
    a.note(
        {
            "values": "Every complete response is an independent observation. Check whether replicates are independent before interpreting uncertainty.",
            "row": "Each nonempty row contributes its mean of available replicates. Equal X values on separate rows remain separate observations.",
            "level": "Each distinct X contributes one mean of all available values. Diagnostic row numbers refer to the first contributing row.",
        }[obs]
    )
    if a.opt("curveDisplay", "values") in ("summary", "both"):
        a.note(
            "Displayed summaries use original values at each X and do not change the fit. "
            + range_label(a)
            + ". Error bars requiring a variance are omitted for singletons."
        )
    if omit:
        a.note(
            "Omission refits use "
            + data[selected].name
            + " only. Each fitted observation counts once after any averaging."
        )
    if checks != "basic":
        a.note(
            "Detailed diagnostic plots refer to "
            + data[selected].name
            + ". Review tables include all curves with available diagnostics."
        )
    tables = {}
    rows = []
    dots = []
    resid = []
    display = []
    diagnostic = []
    total = 0
    raw = []
    for i, r in enumerate(data):
        t = r.trace
        # The single-curve reporting path uses this curve's degrees of freedom
        # in every band, profile, lack-of-fit test and influence calculation.
        local = copy(a)
        local.out = dict(notes=[], tables=[], plots=[])
        local.options = {**a.options, "showData": False}
        if omit and i != selected:
            local.options["curveOmit"] = "none"
        local.names = [a.names[0], t.name]
        try:
            p = Problem(local, [t], mode)
            total += p.p
            require(
                not is_profile or (total <= 24 and sum(len(g.trace.x) for g in data) <= 6000),
                "Profile intervals support up to 24 free parameters and 6,000 fitted observations across curves.",
            )
            p.solve()
            report(local, p)
        except ValueError as exc:
            raise ValueError(f"{t.name} · {exc}") from None
        for note in local.out["notes"]:
            if note.startswith(("Parameters are", "Classical residual", "Some parameter", "Robust loss")):
                note = t.name + " · " + note
            a.note(note)
        for table in local.out["tables"]:
            title = table["name"]
            headers = table["headers"]
            values = table["rows"]
            if headers[0] != "Curve":
                headers = ["Curve", *headers]
                values = [[t.name, *row] for row in values]
            h, out = tables.setdefault(title, (headers, []))
            require(h == headers, "Inconsistent result columns. Review this curve separately.")
            out.extend(values)
        fit, residual, *others = local.out["plots"]
        if selected == i:
            diagnostic = others
        summary, marks = summaries(a, r, i)
        rows.extend(summary)
        dots.extend(marks)
        display.append({**fit["series"][0], "name": t.name, "paint": i})
        resid.append({**residual["series"][0], "paint": i})
        if obs == "values":
            labels = list(zip(r.row, r.replicate))
        else:
            labels = [(n, None) for n in t.rows]
        predicted = p.fn(t.x, *p.params[0])
        raw.extend(
            [
                [t.name, k + 1, n, j, x, y, f, y - f]
                for k, ((n, j), x, y, f) in enumerate(zip(labels, t.x, t.y, predicted))
            ]
        )
    for key, (h, v) in tables.items():
        a.table(key, h, v)
    a.table(
        "Fit inputs",
        ["Curve", "Observation", "Input row", "Replicate", "X", "Response", "Fit", "Residual"],
        raw,
    )
    a.table("Replicate summaries", ["Curve", "X", "N", "Center", "Low", "High"], rows)
    if sum(len(s["points"]) for s in dots + display) > MAX_OUTPUT:
        raise ValueError("This overlay exceeds 50,000 points. Show individual values or summaries alone.")
    a.plot("Fitted curves", a.names[0], "Response", [*dots, *display], legend=len(data) <= 12)
    z = [min(r.trace.x.min() for r in data), max(r.trace.x.max() for r in data)]
    a.plot(
        "Residuals",
        a.names[0],
        "Observed − fitted",
        [*resid, series("Zero", "dash", z, [0, 0])],
        legend=1 < len(data) <= 12,
    )
    for plot in diagnostic:
        a.out["plots"].append({**plot, "title": (plot["title"] + " · " + data[selected].name)[:120]})
    a.highlight(
        ("Curves", len(data)), ("Values", sum(len(r.x) for r in data)), ("Fitted observations", len(raw))
    )
