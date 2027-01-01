"""Circular means, axial orientations and uniformity tests for independent readings."""

import numpy as np

from core import method, require, adjust, series
from summary import SUMMARY


TAU = np.pi * 2
TOL = 64 * np.finfo(float).eps
SETTINGS = [
    "angleInput",
    "angleKind",
    "angleUnit",
    "angleFrame",
    "angleTest",
    "angleTarget",
    "angleDraws",
    "angleBoot",
    "confidence",
    "seed",
    "sectorCount",
]


def register(controls, aliases, select, number):
    aliases["direction_stats"] = (
        "circular mean direction resultant length Rayleigh Kuiper angle statistics orientation "
        "axial vector heading compass radians degrees turn displacement V test periodic rotation bearing"
    )
    controls.update(
        angleInput=select(
            "Measurements",
            "angles=Angles, one column per group|components=Displacement (dX, dY)|"
            "positions=Start and end positions|turns=Paired angles (end – start)",
        ),
        angleKind=select("Period", "direction=Directions (360°)|axis=Axes (180°)"),
        angleFrame=select(
            "Positive angles",
            "math=From +X toward +Y|compass=From north toward east",
        ),
        angleTest=select(
            "Uniformity test", "rayleigh=Rayleigh|kuiper=Kuiper|v=V test toward target|none=No test"
        ),
        angleTarget=number("Target in input units", 0, -1e9, 1e9),
        angleDraws=number("Null simulations", 4999, 99, 99999, 1),
        angleBoot=number("Mean resamples · 0 to skip", 1999, 0, 50000, 1),
    )


def sample(name, rng):
    if name == "direction_stats":
        readings = rng.vonmises([np.deg2rad(350), np.deg2rad(68)], [5.2, 2.1], size=(38, 2))
        return ["Blue field", "Green field"], np.round(np.rad2deg(readings) % 360, 2).tolist()


def measurements(a, mode, period, radians, compass):
    def degrees(v):
        require(np.all(np.abs(v) <= 1e12), "Reduce very large angles to one turn before analysis.")
        return np.rad2deg(v) if radians else v

    if mode == "angles":
        return [(name, degrees(v), 0) for name, v in zip(a.names, a.groups(1))]
    require(
        a.k == (4 if mode == "positions" else 2),
        {
            "components": "Choose the displacement columns dX and dY.",
            "positions": "Choose start X, start Y, end X and end Y.",
            "turns": "Choose starting and ending angles for the same readings.",
        }[mode],
    )
    values = a.complete()
    if mode == "turns":
        start, end = map(degrees, values)
        # The signed turn is useful in the table even when the summary is wrapped.
        delta = ((end - start + period / 2) % period) - period / 2
        a.table("Paired changes", ["Start (°)", "End (°)", "Signed change (°)"], zip(start, end, delta))
        a.note(
            "Each row contributes one end-minus-start change. Exactly half a turn uses the negative endpoint."
        )
        return [("Angle change", delta, 0)]
    if mode == "positions":
        x, y, x2, y2 = values
        dx = x2 - x
        dy = y2 - y
    else:
        dx, dy = values
    nonzero = (dx != 0) | (dy != 0)
    count = int((~nonzero).sum())
    require(nonzero.any(), "All displacements are zero. Add a nonzero vector to define a direction.")
    theta = np.rad2deg(np.arctan2(dx, dy) if compass else np.arctan2(dy, dx))
    a.table(
        "Displacements",
        ["dX", "dY", "Length", "Heading (°)"],
        zip(dx, dy, np.hypot(dx, dy), np.where(nonzero, wrap(theta, period), np.nan)),
    )
    a.note(
        "Each nonzero displacement contributes one reading regardless of length. "
        f"The angular summaries and tests omit {count} zero displacements."
    )
    return [("Displacement", theta[nonzero], count)]


def wrap(x, period):
    v = np.remainder(x, period)
    return np.where((v < period * TOL) | (period - v < period * TOL), 0.0, v)


def center(phase):
    cx, sy = np.mean(np.cos(phase)), np.mean(np.sin(phase))
    r = float(min(1, np.hypot(cx, sy)))
    if np.ptp(phase) == 0:
        return float(phase[0]), 1.0
    if r <= TOL:
        return None, 0.0
    return float(np.arctan2(sy, cx)), r


def blocks(n, draws):
    size = max(1, min(2048, 200000 // n))
    for start in range(0, draws, size):
        yield min(size, draws - start)


def statistic(x, kind, target):
    # x is a proportion of one period. The last dimension is the sample.
    n = x.shape[-1]
    if kind == "kuiper":
        ordered = np.sort(x, axis=-1)
        d = ordered - np.arange(n) / n
        return np.max(d, axis=-1) - np.min(d, axis=-1) + 1 / n
    phase = x * TAU
    if kind == "v":
        return np.cos(phase - target).sum(axis=-1)
    return n * (np.cos(phase).mean(axis=-1) ** 2 + np.sin(phase).mean(axis=-1) ** 2)


def uniformity(x, kind, target, draws, rng):
    observed = float(statistic(x, kind, target))
    count = 0
    for b in blocks(len(x), draws):
        v = statistic(rng.random((b, len(x))), kind, target)
        count += int(np.sum(v >= observed - TOL * max(1, abs(observed))))
    return observed, count, (count + 1) / (draws + 1)


def bootstrap(phase, mu, level, draws, rng):
    if not draws:
        return None, "Off"
    if mu is None:
        return None, "Undefined mean"
    if len(phase) < 5:
        return None, "Fewer than five readings"
    # Center on the observed mean before taking quantiles, so the 0/360
    # discontinuity does not split a narrow interval into two remote tails.
    x = np.cos(phase - mu)
    y = np.sin(phase - mu)
    offsets = []
    for b in blocks(len(phase), draws):
        indices = rng.integers(len(phase), size=(b, len(phase)))
        c = x[indices].mean(axis=-1)
        s = y[indices].mean(axis=-1)
        if (np.hypot(c, s) <= TOL).any():
            return None, "A resample had no direction"
        offsets.extend(np.arctan2(s, c))
    alpha = (1 - level) / 2
    low, high = np.quantile(offsets, [alpha, 1 - alpha])
    if high - low >= np.pi or max(abs(low), abs(high)) >= np.pi / 2:
        return None, "Unstable mean across resamples"
    return (float(low), float(high)), "Available"


@method(
    "direction_stats",
    "Circular statistics",
    SUMMARY,
    "directions",
    "One column of angles per group. Also accepts dX and dY, start and end coordinates, or two paired "
    "headings. Use axes for measurements where opposite directions are equivalent.",
    SETTINGS,
    1,
    12,
)
def directions(a):
    mode = a.choice("angleInput", "angles", ("angles", "components", "positions", "turns"))
    axis = a.choice("angleKind", "direction", ("direction", "axis")) == "axis"
    compass = a.choice("angleFrame", "math", ("math", "compass")) == "compass"
    radians = a.choice("angleUnit", "deg", ("deg", "rad")) == "rad"
    test = a.choice("angleTest", "rayleigh", ("rayleigh", "kuiper", "v", "none"))
    count = a.int("sectorCount", 12, 3, 72)
    resamples = a.int("angleBoot", 1999, 0, 50000)
    require(resamples == 0 or resamples >= 100, "Use at least 100 resamples or enter 0 to omit the interval.")
    draws = 0 if test == "none" else a.int("angleDraws", 4999, 99, 99999)
    order = 2 if axis else 1
    period = 360 / order
    target = a.number("angleTarget", 0, -1e9, 1e9) if test == "v" else 0
    target = float(wrap(np.rad2deg(target) if radians else target, period))
    data = measurements(a, mode, period, radians, compass)
    total = sum(len(v) for _, v, _ in data)
    require(
        total * (draws + resamples) <= 50000000,
        "Choose fewer simulations or resamples for this many readings. Keep the total below 50 million generated readings.",
    )
    if axis:
        a.note(
            "Opposite directions describe the same axis. Calculations use doubled angles, then halve directions, arc limits and angular deviations. Each sector appears twice on the plot."
        )
    a.note(
        "Angles in results are degrees. Zero points north and increases toward east."
        if compass
        else "Angles in results are degrees and increase from positive X toward positive Y."
    )
    if mode == "angles":
        a.note("Each column is summarized separately and blanks are omitted within that column.")
    summary = []
    intervals = []
    checks = []
    sectors = []
    tests = {"v": "V", "kuiper": "Kuiper", "rayleigh": "Rayleigh"}
    for i, (name, angle, skipped) in enumerate(data):
        values = wrap(angle, period)
        n = len(values)
        phase = values * (TAU / period)
        mu, r = center(phase)
        mean = None if mu is None else float(wrap(mu * period / TAU, period))
        sd = None if not r else np.sqrt(max(0, -2 * np.log(r))) * period / TAU
        summary.append([name, n, skipped, mean, r, 1 - r, sd])
        if mean is None:
            a.note(f"{name} has a vanishing resultant. The mean direction and circular SD are undefined.")
        interval, status = bootstrap(phase, mu, a.level, resamples, np.random.default_rng([a.seed, 0, i]))
        bounds = None
        if interval is not None:
            bounds = np.asarray(interval) * period / TAU
            lo, hi = wrap(mean + bounds, period)
            intervals.append([name, mean, lo, hi, hi < lo, bounds[1] - bounds[0], resamples, status])
        else:
            intervals.append([name, mean, None, None, None, None, resamples, status])
            if resamples:
                a.note(f"{name} has no mean interval. {status}.")
        if draws and n >= 2:
            observed, above, p = uniformity(
                values / period, test, target * TAU / period, draws, np.random.default_rng([a.seed, 1, i])
            )
            checks.append([name, n, tests[test], target if test == "v" else None, observed, above, draws, p])
        elif draws:
            a.note(f"{name} needs at least two readings to test uniformity.")
        half = 0.5 * period / count
        edges = np.linspace(-half, period - half, count + 1)
        indices = np.floor((values + half) * (count / period) + 1e-12).astype(int) % count
        freq = np.bincount(indices, minlength=count)
        sectors.extend((name, lo, hi, int(f), f / n) for lo, hi, f in zip(edges, edges[1:], freq))
        detail = {
            "period": int(period),
            "n": n,
            "resultant": r,
            "mean": mean,
            "compass": compass,
            "level": a.level,
        }
        if bounds is not None:
            detail["offsets"] = bounds.tolist()
        elif resamples:
            detail["intervalNote"] = "zero" if mu is None else "small" if n < 5 else "unstable"
        if n <= 2000:
            detail["readings"] = values.tolist()
        a.plot(
            name + " · " + ("Axial orientation" if axis else "Direction"),
            "",
            "",
            [series(name, "directionSector", edges[:-1], edges[1:], freq)],
            legend=False,
            direction=detail,
        )
    a.table(
        "Circular summary",
        ["Sample", "N", "Zero vectors", "Mean (°)", "Resultant length", "Circular variance", "Circular SD (°)"],
        summary,
    )
    if resamples:
        a.table(
            f"Mean interval · {100 * a.level:g}%",
            [
                "Sample",
                "Mean (°)",
                "From (°)",
                "To (°)",
                "Crosses zero",
                "Arc (°)",
                "Resamples requested",
                "Status",
            ],
            intervals,
        )
        a.note(
            "Intervals use percentiles of bootstrap deviations around the observed mean. Read from the first limit to the second in increasing angles, passing through zero if marked. Intervals are omitted for small or unstable samples."
        )
    if checks:
        if len(checks) > 1:
            corrected = adjust([r[-1] for r in checks])
        else:
            corrected = [checks[0][-1]]
        a.table(
            "Tests of uniformity",
            [
                "Sample",
                "N",
                "Test",
                "Target (°)",
                "Statistic",
                "At least as large",
                "Simulations",
                "P",
                "Holm P",
            ],
            [row + [adj] for row, adj in zip(checks, corrected)],
        )
        a.note(
            {
                "rayleigh": "Rayleigh Z = N × squared mean resultant length. It targets a preferred direction. Multiple peaks can cancel.",
                "v": "V is the sum of cosines relative to the target. Choose the target before viewing these measurements. The test addresses uniformity against clustering toward that target.",
                "kuiper": "Kuiper V is the sum of the two one-sided distances from the uniform distribution. Rounded and grouped readings can invalidate a continuous null.",
            }[test]
        )
        a.note(
            f"Monte Carlo P = (1 + number at least as large) / (1 + simulations). Null angles are independent and uniform over one period. Holm adjusts across the {len(checks)} tested samples. Seed {a.seed}."
        )
    if draws or resamples:
        a.note(
            "Tests and intervals assume independent sampling units. Adjacent vectors in a field or repeated frames from one track may be dependent."
        )
    a.table("Direction sectors", ["Sample", "From (°)", "To (°)", "Count", "Fraction"], sectors)
    a.note(
        "Bins center the first sector on zero and include the lower edge. All estimates use the unbinned readings."
    )
