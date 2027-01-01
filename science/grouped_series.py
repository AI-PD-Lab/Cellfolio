"""Adjacent series in a wide worksheet. Preserve input order, gaps and units."""

from __future__ import annotations

import re
import numpy as np
from core import MAX_ROWS, finite, integer, missing, require, series

WIDTHS = {
    "sd": 2,
    "se": 2,
    "cv": 2,
    "sdn": 3,
    "sen": 3,
    "cvn": 3,
    "distances": 3,
    "bounds": 3,
}
LABELS = {
    "sd": "Mean ± SD",
    "se": "Mean ± SEM",
    "cv": "Mean ± CV (%)",
    "distances": "Mean with asymmetric errors",
    "bounds": "Mean with supplied limits",
}


def blocks(a, width):
    require(
        a.k >= 2 and width >= 1 and (a.k - 1) % width == 0,
        "Select X or row labels first, followed by equal groups of columns.",
    )
    used = set()
    for start in range(1, a.k, width):
        labels = a.names[start : start + width]
        bases = [s.split(" · ", 1)[0].strip() for s in labels]
        if len(set(bases)) != 1:
            bases = [
                re.sub(
                    r"(?i)(?:[\s._-]+(?:rep(?:licate)?\s*)?\d+|[\s._-]+(?:mean|sd|se|sem|n|cv|upper|lower|low|high|plus|minus))$",
                    "",
                    s,
                ).strip()
                for s in labels
            ]
        label = (
            bases[0]
            if width > 1 and len(set(bases)) == 1 and bases[0]
            else (labels[0] if width == 1 else (labels[0][:56] + " to " + labels[-1][:56]))
        )
        name = label
        i = 1
        while name in used:
            i += 1
            name = label[:108] + f" ({i})"
        used.add(name)
        yield name, start


def calculate_table(a):
    """One row per observation, with the original row and replicate positions."""
    mode = a.opt("reshape", "blocks")
    event = mode == "events"
    if event:
        occurred = a.int("eventCode", 1, -1000000, 1000000)
        censored = a.int("censorCode", 0, -1000000, 1000000)
        require(occurred != censored, "Choose different event and censoring codes.")
    width = 1 if event else a.int("seriesWidth", 0, 0, 255) or (a.k - 1)
    groups = list(blocks(a, width))
    h = (
        ["Time", "Status", "Group", "Input row"]
        if event
        else ["Row label", "Group", "Value", "Replicate", "Input row"]
    )
    rows = []
    for i, row in enumerate(a.rows):
        for name, start in groups:
            for j in range(width):
                value = row[start + j]
                if missing(value):
                    continue
                require(not missing(row[0]), f"Enter a time or row label for row {i + 1}.")
                require(len(rows) < MAX_ROWS, "Use fewer than 100,001 non-empty measurements.")
                if event:
                    t = finite(row[0], f"Time in row {i + 1}", 0)
                    d = integer(value, f"Status in row {i + 1}", -1000000, 1000000)
                    require(
                        d in (occurred, censored),
                        f"Status in row {i + 1} must be {occurred} for an event or {censored} for censoring.",
                    )
                    rows.append([t, int(d == occurred), name, i + 1])
                else:
                    rows.append([row[0], name, value, j + 1, i + 1])
    require(rows, "Include non-empty measurements after the first column.")
    a.table("Events by group" if event else "Observations by group", h, rows)
    if event:
        a.note(
            f"Every nonblank status is a separate observation. Times use the original units. Original code {occurred} becomes 1 for an event and {censored} becomes 0 for censoring."
        )
    else:
        a.note(
            "Groups follow consecutive blocks of columns after the first. Replicate is position within a block and does not imply matching."
        )


def summary_row(values, mode, i):
    def read(v, label):
        return finite(v, f"{label} in row {i + 1}")

    def span(v):
        return finite(v, f"Error size in row {i + 1}", 0)

    avg = read(values[0], "Mean")
    n = None
    if mode in ("sdn", "sen", "cvn") and not missing(values[2]):
        n = integer(values[2], f"N in row {i + 1}", 1, 1000000000)
    if missing(values[1]) or (mode in ("distances", "bounds") and missing(values[2])):
        return n, avg, None, None
    if mode == "distances":
        lo = avg - span(values[2])
        hi = avg + span(values[1])
    elif mode == "bounds":
        lo, hi = read(values[1], "Lower limit"), read(values[2], "Upper limit")
        require(lo <= avg <= hi, f"Enter lower and upper limits around the mean in row {i + 1}.")
    else:
        delta = span(values[1])
        if mode in ("cv", "cvn"):
            delta *= abs(avg) / 100
        lo, hi = avg - delta, avg + delta
    return n, avg, lo, hi


def draw(a):
    from plots import summary_range, range_label

    mode = a.choice("seriesData", "raw", ["raw", *WIDTHS])
    raw = mode == "raw"
    width = (a.int("seriesWidth", 0, 0, 255) or (a.k - 1)) if raw else WIDTHS[mode]
    groups = list(blocks(a, width))
    require(len(groups) <= 32, "Select up to 32 data sets.")
    connect = a.opt("connect", True)
    points = raw and a.opt("seriesPoints", False)
    rows = []
    curves = []
    count = 0
    singleton = 0
    plain = raw and a.opt("error", "ci") == "none"
    title = range_label(a) if raw else LABELS[mode.removesuffix("n")]
    for j, (name, offset) in enumerate(groups):
        runs = []
        current = []
        dots = []
        missing_error = False
        for i, r in enumerate(a.rows):
            v = r[offset : offset + width]
            if all(missing(x) for x in v):
                if current:
                    runs.append(current)
                    current = []
                continue
            x = finite(r[0], f"X in row {i + 1}")
            if raw:
                samples = np.array([finite(u, f"{name} in row {i + 1}") for u in v if not missing(u)])
                n = len(samples)
                if n < 2 and not plain:
                    center, lo, hi = samples[0], None, None
                    singleton += 1
                else:
                    center, lo, hi = summary_range(a, samples)
                if points:
                    dots.extend([x, value] for value in samples)
            else:
                require(not missing(v[0]), f"Supply the mean for {name} in row {i + 1}.")
                n, center, lo, hi = summary_row(v, mode, i)
            if lo is None:
                missing_error = True
                count += 1
            current.append([x, center, lo, hi])
            rows.append([x, name, n, center, None if plain else lo, None if plain else hi, i + 1])
            require(len(rows) <= MAX_ROWS, "Select up to 100,000 values after summarizing.")
        if current:
            runs.append(current)
        require(runs, f"Enter values for {name} or remove its columns.")
        if dots:
            curves.append(series(name, "nested", *zip(*dots), paint=j))
        for k, run in enumerate(runs):
            if plain or missing_error:
                curves.append(
                    series(
                        name,
                        "linepoints" if connect else "points",
                        [v[0] for v in run],
                        [v[1] for v in run],
                        paint=j,
                        continueSeries=bool(k),
                    )
                )
                full = [v for v in run if v[2] is not None]
                if full and not plain:
                    curves.append(series(name, "error", *zip(*full), paint=j, continueSeries=True))
            else:
                curves.append(
                    series(
                        name, "lineerror" if connect else "error", *zip(*run), paint=j, continueSeries=bool(k)
                    )
                )
    if count:
        a.note(
            f"{count} center(s) have no error bar. {singleton} had a single observation. No missing uncertainty was replaced with zero."
        )
    if not raw:
        a.note(
            "Whiskers use supplied uncertainties. Sample counts stay in the results. They are not measurements or extra series."
        )
        if mode in ("cv", "cvn"):
            a.note("CV is entered as a percentage. Error size is the absolute mean times CV divided by 100.")
    a.table(title, ["X", "Series", "N", "Center", "Low", "High", "Input row"], rows)
    a.plot(title, a.names[0], "Response", curves, legend=len(groups) > 1)
