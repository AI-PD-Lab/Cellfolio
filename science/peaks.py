"""Peak areas from linear interpolation, peak resolution and line-shape fitting."""

import numpy as np
from scipy import stats, optimize, integrate, signal
from core import method, require, series, finite, ci_header
from summary import SUMMARY
from regression import REG

SIGNAL = "Signals & series"
BASE = ["peakBase", "baseline", "peakClip", "peakFrom", "peakTo", "peakFirst", "peakLast"]
AREA = "Increasing X, then one or more signals. For a changing baseline, place it immediately after X. Use raw X units for widths. "
KEYWORDS = {
    "peak_area": "area under the curve AUC integrate chromatography peak areas crossings absolute net positive negative regions",
    "auc_replicates": "AUC replicate repeated measures area under curve SEM error confidence interval serial correlation",
    "peak_find": "detect local peaks height width half maximum prominence signal spectral chromatography",
    "peak_fit": "peak fitting deconvolution overlapping components Gaussian Lorentzian pseudo Voigt mixture shared FWHM",
}


def register(c, a, select, number, check, vector):
    c.update(
        peakBase=select(
            "Baseline",
            "constant=Constant|column=Column after X|edgeMean=Mean at edges|ends=Join endpoints|min=Minimum|first=First observation|median=Median",
        ),
        peakFirst=number("Mean at edges · first readings", 1, 0, 100000, 1),
        peakLast=number("Mean at edges · last readings", 0, 0, 100000, 1),
        peakClip=check("Restrict X range"),
        peakFrom=number("From X", 0),
        peakTo=number("To X", 10),
        peakSide=select("Regions", "both=Above and below|high=Above baseline|low=Below baseline"),
        peakMinimum=number("Minimum height", 0, 0),
        peakWidth=number("Minimum width in X", 0, 0),
        peakPoints=number("Minimum samples", 1, 1, 100000, 1),
        peakRelative=check("Use a percentage for height"),
        peakReference=select(
            "Height reference", "excursion=Largest distance from baseline|range=Signal maximum minus minimum"
        ),
        peakOverlay=check("Show signals together first"),
        peakInclude=check("Keep regions touching a boundary", True),
        aucMean=select(
            "Replicates", "subjects=One column per subject|independent=Independent samples at each X"
        ),
        peakDirection=select("Direction", "max=Peaks|min=Troughs"),
        peakRank=number("Minimum prominence", 0.15, 0),
        peakDistance=number("Minimum separation in X", 0, 0),
        peakFraction=number("Width at % of prominence down from peak", 50, 0.1, 100),
        peakShape=select("Line shape", "gauss=Gaussian|lorentz=Lorentzian|voigt=Pseudo-Voigt"),
        peakN=number("Components", 2, 1, 8, 1),
        peakStart=vector("Starting centers in X"),
        peakWidths=vector("Initial FWHM"),
        peakShare=check("Use one shared width"),
        peakOffset=select("Background", "linear=Fit a line|steady=Fit a constant|fixed=Known constant"),
        peakLock=check("Fix centers at supplied values"),
        peakSD=check("Use a measurement SD column"),
    )
    a.update(KEYWORDS)


def sample(name, rng):
    if name not in KEYWORDS:
        return None
    if name == "auc_replicates":
        x = np.linspace(0, 12, 25)
        b = np.arange(1, 9)
        y = b * 0.12 + np.outer(x * np.exp(-x * 0.49), b * 0.25 + 4) + rng.normal(0, 0.15, (len(x), len(b)))
        return ["Time", *["Sample " + str(i) for i in b]], np.column_stack([x, y]).tolist()
    x = np.linspace(0, 12, 241)
    if name == "peak_fit":
        y = (
            0.1
            + 0.05 * x
            + 3.1 * np.exp(-0.5 * ((x - 4.6) / 0.83) ** 2)
            + 2 * np.exp(-0.5 * ((x - 6.75) / 1.07) ** 2)
            + rng.normal(0, 0.043, len(x))
        )
    else:
        y = (
            2.8 * np.exp(-0.5 * ((x - 2.8) / 0.45) ** 2)
            + 1.4 * np.exp(-0.5 * ((x - 6) / 0.62) ** 2)
            - 0.87 * np.exp(-0.5 * ((x - 8.3) / 0.67) ** 2)
            + 2.2 * np.exp(-0.5 * ((x - 10) / 0.52) ** 2)
            - 0.08
        )
        if name == "peak_find":
            y += rng.normal(0, 0.027, len(y))
    return ["Time", "Signal"], np.column_stack([x, y]).tolist()


def clipped(a, x, values):
    if not a.opt("peakClip", False):
        return x, values
    start = a.number("peakFrom", 0)
    end = a.number("peakTo", 10)
    require(x[0] <= start < end <= x[-1], "Choose a nonempty interval inside the measured X range.")
    t = np.r_[start, x[(x > start) & (x < end)], end]
    return t, [np.interp(t, x, y) for y in values]


def inputs(a):
    x, *values = a.complete(minimum=2)
    require(
        len(x) == a.n,
        "Fill in gaps or choose an explicit way of handling missing values in Prepare before calculating areas.",
    )
    require(np.all(np.diff(x) > 0), "Sort the rows by increasing X without duplicates.")
    x, values = clipped(a, x, values)
    how = a.opt("peakBase", "constant")
    if how == "column":
        require(len(values) >= 2, "Choose a baseline and at least one signal after X.")
        t = values.pop(0)

    def base(y):
        if how == "column":
            return t
        if how == "edgeMean":
            first, last = a.int("peakFirst", 1, 0, 100000), a.int("peakLast", 0, 0, 100000)
            require(
                1 <= first + last <= len(y),
                "Choose at least one reading without overlap between the first and last windows.",
            )
            level = np.mean(np.r_[y[:first], y[len(y) - last :]])
            return np.full_like(y, level)
        if how == "ends":
            return np.interp(x, x[[0, -1]], y[[0, -1]])
        b = {"first": y[0], "min": y.min(), "median": np.median(y)}.get(how, a.number("baseline", 0))
        return np.full_like(y, b)

    return x, a.names[-len(values) :], values, np.array([base(y) for y in values])


def crossings(x, y, b):
    v = y - b
    idx = np.flatnonzero(((v[:-1] < 0) & (v[1:] > 0)) | ((v[:-1] > 0) & (v[1:] < 0)))
    extra = x[idx] - v[idx] * np.diff(x)[idx] / np.diff(v)[idx]
    t = np.unique(np.r_[x, extra])
    f = np.interp(t, x, v)
    f[np.searchsorted(t, extra)] = 0
    return t, f, np.interp(t, x, b)


def regions(t, f):
    """Split at exact baseline samples as well as interpolated crossings."""
    mark = np.flatnonzero(f != 0)
    if not len(mark):
        return
    for block in np.split(mark, np.flatnonzero(np.diff(mark) > 1) + 1):
        yield slice(max(0, block[0] - 1), min(len(f), block[-1] + 2))


def half_height(x, h, i):
    left = np.flatnonzero(h[:i] <= h[i] / 2)
    right = np.flatnonzero(h[i + 1 :] <= h[i] / 2)
    if not len(left) or not len(right):
        return None
    j = left[-1]
    k = i + right[0] + 1
    low = x[j] + (h[i] * 0.5 - h[j]) * (x[j + 1] - x[j]) / (h[j + 1] - h[j])
    high = x[k] + (h[i] * 0.5 - h[k]) * (x[k - 1] - x[k]) / (h[k - 1] - h[k])
    return high - low


@method(
    "peak_area",
    "Measure peak areas",
    SIGNAL,
    "xy",
    AREA + "A region runs from one baseline contact to the next.",
    [
        *BASE,
        "peakSide",
        "peakMinimum",
        "peakRelative",
        "peakReference",
        "peakWidth",
        "peakPoints",
        "peakInclude",
        "peakOverlay",
    ],
    2,
    14,
)
def areas(a):
    x, names, values, bases = inputs(a)
    direction = a.opt("peakSide", "both")
    width = a.number("peakWidth", 0)
    count = a.int("peakPoints", 1, 1, 100000)
    rows = []
    output = []
    total = 0.0
    accepted = 0
    overlay = a.opt("peakOverlay", False) and len(values) > 1
    together, profiles, settings = [], [], []
    shared = all(np.array_equal(bases[0], row) for row in bases)
    if overlay:
        require(
            (len(names) + (1 if shared else len(names))) * len(x) <= 50000,
            "Show separate signals to keep each graph within 50,000 points.",
        )
    edge_mode = a.opt("peakBase", "constant") == "edgeMean"
    first = a.int("peakFirst", 1, 0, 100000) if edge_mode else 0
    last = a.int("peakLast", 0, 0, 100000) if edge_mode else 0
    for ordinal, (name, y, b) in enumerate(zip(names, values, bases)):
        height = a.number("peakMinimum", 0, 0)
        if a.opt("peakRelative", False):
            require(height <= 100, "Use a height percentage of 0–100.")
            reference = np.ptp(y) if a.opt("peakReference", "excursion") == "range" else np.max(abs(y - b))
            height = height * reference / 100
        settings.append([name, b[0] if np.all(b == b[0]) else None, height, width, count, first, last])
        t, f, background = crossings(x, y, b)
        above = integrate.trapezoid(f.clip(min=0), t)
        below = integrate.trapezoid(f.clip(max=0), t)
        plus = 0.0
        minus = 0.0
        peaks = []
        charts = []
        sub = []
        for i, part in enumerate(regions(t, f)):
            xp = t[part]
            z = f[part]
            h = abs(z)
            j = int(np.argmax(h))
            samples = int(np.count_nonzero(z))
            high = z[j] > 0
            open_end = bool(z[0] != 0 or z[-1] != 0)
            keep = (
                (direction == "both" or (direction == "high") == high)
                and h[j] >= height
                and xp[-1] - xp[0] >= width
                and samples >= count
                and (not open_end or a.opt("peakInclude", True))
            )
            area = integrate.trapezoid(z, xp)
            base = background[part]
            if keep:
                peaks.append((xp[j], base[j] + z[j]))
                plus += max(0, area)
                minus += min(0, area)
                if len(charts) < 80:
                    v = base + z
                    charts.append(
                        series(
                            "Above" if high else "Below",
                            "band",
                            xp,
                            v,
                            np.minimum(base, v),
                            np.maximum(base, v),
                            paint=0 if high else 1,
                        )
                    )
            sub.append(
                [
                    name,
                    i + 1,
                    "Yes" if keep else "No",
                    "Above" if high else "Below",
                    xp[0],
                    xp[-1],
                    xp[-1] - xp[0],
                    samples,
                    xp[j],
                    base[j] + z[j],
                    z[j],
                    half_height(xp, h, j),
                    area,
                    "Open" if open_end else "Closed",
                ]
            )
        rows.extend(
            [*r, abs(r[12]) / (plus - minus) if r[2] == "Yes" and plus > minus else None] for r in sub
        )
        total += plus + minus
        accepted += len(peaks)
        output.append(
            [
                name,
                x[0],
                x[-1],
                above,
                below,
                above + below,
                above - below,
                len(peaks),
                plus,
                minus,
                plus + minus,
                plus - minus,
            ]
        )
        if (
            len(peaks) > len(charts)
            or sum(len(c["points"]) for c in charts) + len(peaks) + 2 * len(x) > 49000
        ):
            charts = []
            a.note("Shaded regions are omitted on dense profiles. See the table for each classification.")
        charts.extend([series("Signal", "line", x, y, paint=3), series("Baseline", "dash", x, b, paint=2)])
        if peaks:
            charts.append(series("Selected peaks", "points", *zip(*peaks), paint=1))
        profiles.append(("Peak regions · " + name, a.names[0], name, charts))
        if overlay:
            together.append(series(name, "line", x, y, paint=ordinal))
            if peaks:
                together.append(series(name + " · selected peaks", "points", *zip(*peaks), paint=ordinal))
            if not shared:
                together.append(series(name + " · baseline", "dash", x, b, paint=ordinal))
    if overlay:
        if shared:
            together.append(series("Baseline", "dash", x, bases[0], paint=len(values)))
        if sum(len(s["points"]) for s in together) > 50000:
            together = [s for s in together if s["shape"] != "points"]
            a.note("Peak markers are omitted on the combined plot. Check the region table for selections.")
        a.plot("Signals and selected peaks", a.names[0], "Signal", together)
    for profile in profiles:
        a.plot(*profile)
    a.highlight(
        ("Signals", len(names)),
        ("Selected", accepted),
        ("Net selected area", total) if len(names) == 1 else ("Regions", len(rows)),
    )
    a.table(
        "Areas",
        [
            "Signal",
            "From",
            "To",
            "Above",
            "Below",
            "Net",
            "Absolute",
            "Selected",
            "Selected above",
            "Selected below",
            "Selected net",
            "Selected absolute",
        ],
        output,
    )
    a.table(
        "Regions",
        [
            "Signal",
            "Region",
            "Kept",
            "Side",
            "From",
            "To",
            "Width",
            "Samples",
            "Peak X",
            "Peak Y",
            "Height",
            "FWHM",
            "Area",
            "Ends",
            "Fraction of selected absolute area",
        ],
        rows,
    )
    a.table(
        "Peak settings",
        [
            "Signal",
            "Fixed level",
            "Minimum height",
            "Minimum width",
            "Minimum samples",
            "First readings",
            "Last readings",
        ],
        settings,
    )
    if a.opt("peakRelative", False):
        a.note(
            "The height limit uses a percentage of the maximum minus the minimum signal in the selected interval."
            if a.opt("peakReference", "excursion") == "range"
            else "The height limit uses the greatest absolute distance from the baseline in the selected interval."
        )
    if edge_mode:
        a.note(
            "The horizontal baseline averages the first and last readings together. The windows are disjoint. Clipped endpoints contribute as interpolated readings."
        )
    a.note(
        "Piecewise linear trapezoids use interpolated baseline crossings and no extrapolation. Areas below baseline are negative. Total areas include all regions before filtering."
    )
    a.note(
        "A nonzero endpoint marks an open region. Height is signed relative to baseline. Samples count nonzero vertices. Width at half height requires two crossings around the largest excursion. Unresolved peaks in a single region are combined."
    )


def integration_weights(x):
    delta = np.diff(x) / 2
    return np.r_[delta, 0] + np.r_[0, delta]


@method(
    "auc_replicates",
    "Area with replicate uncertainty",
    SUMMARY,
    "replicates",
    AREA
    + "Enter one replicate per column, with at least two replicates. Choose whether rows are independent.",
    ["aucMean", *BASE, "confidence"],
    3,
    128,
)
def replicated(a):
    x, names, values, bases = inputs(a)
    require(len(values) >= 2, "Include at least two replicate columns.")
    mode = a.opt("aucMean", "subjects")
    data = np.asarray(values) - bases
    n, _ = data.shape
    weights = integration_weights(x)
    means = data.mean(axis=0)
    ses = data.std(axis=0, ddof=1) / np.sqrt(n)
    per = data @ weights
    avg = means @ weights
    if mode == "independent":
        require(
            a.opt("peakBase", "constant") in ("constant", "column"),
            "Separate samples require a fixed external baseline.",
        )
        require(
            not a.opt("peakClip", False) or all(v in [float(r[0]) for r in a.rows] for v in x[[0, -1]]),
            "For independent rows use observed X values as range limits.",
        )
        terms = (ses * weights) ** 2
        se = np.sqrt(terms.sum())
        df = terms.sum() ** 2 / np.sum(terms**2 / (n - 1)) if se else None
        a.note(
            "Samples at different X values are independent. The SE propagates the squared trapezoidal weights and row variances. Limits use Welch–Satterthwaite degrees of freedom."
        )
    else:
        df = n - 1
        se = per.std(ddof=1) / np.sqrt(n)
        a.table("Areas by subject", ["Subject", "Net area"], list(zip(names, per)))
        a.note(
            "Each column follows an independent subject across X. Uncertainty uses the between-subject variability of integrated areas, preserving within-subject dependence."
        )
    margin = stats.t.isf(a.alpha / 2, df) * se if df is not None else None
    a.highlight(("Mean net area", avg), ("SE", se), ("Replicates", n))
    a.table(
        "Area uncertainty",
        ["Mean net area", "SE", "df", *ci_header(a.level), "Replicates"],
        [
            [
                avg,
                se,
                df,
                avg - margin if margin is not None else None,
                avg + margin if margin is not None else None,
                n,
            ]
        ],
    )
    a.table(
        "Profile",
        [a.names[0], "Weight", "Corrected mean", "SE", "Area contribution"],
        np.column_stack([x, weights, means, ses, means * weights]),
    )
    radius = stats.t.isf(a.alpha / 2, n - 1) * ses
    a.plot(
        "Mean and pointwise interval",
        a.names[0],
        "Response minus baseline",
        [
            series("Mean", "band", x, means, means - radius, means + radius),
            series("Baseline", "dash", x[[0, -1]], [0, 0], paint=3),
        ],
    )
    a.note(
        "The net area is signed. The graph interval applies separately to each X value. An external baseline is treated as fixed."
    )


@method(
    "peak_find",
    "Find peaks and troughs",
    SIGNAL,
    "xy",
    "Increasing X then one signal. Rank local extrema by prominence and measure widths at a chosen fraction of that prominence.",
    ["peakDirection", "peakRank", "peakWidth", "peakDistance", "peakFraction"],
    2,
    2,
)
def detect(a):
    x, y = a.complete(minimum=3)
    require(len(x) == a.n and np.all(np.diff(x) > 0), "Use complete rows and strictly increasing X.")
    sign = 1 if a.opt("peakDirection", "max") == "max" else -1
    r = a.number("peakFraction", 50) / 100
    ids, props = signal.find_peaks(
        sign * y,
        prominence=a.number("peakRank", 0.15),
        width=(None, None),
        rel_height=r,
        plateau_size=(None, None),
    )
    left = np.interp(props["left_ips"], np.arange(len(x)), x)
    right = np.interp(props["right_ips"], np.arange(len(x)), x)
    gap = a.number("peakDistance", 0)
    minimum = a.number("peakWidth", 0)
    good = np.ones(len(x), bool)
    kept = []
    for i in np.argsort(-props["prominences"], kind="stable"):
        k = ids[i]
        if right[i] - left[i] < minimum or not good[k]:
            continue
        kept.append(i)
        if gap:
            good[np.searchsorted(x, x[k] - gap, side="right") : np.searchsorted(x, x[k] + gap)] = False
    kept.sort()
    points = ids[kept]
    a.highlight(("Detected", len(points)), ("Width level", 100 * r, "%"))
    a.table(
        "Detected peaks",
        [
            "Index",
            "Row",
            "X",
            "Y",
            "Prominence",
            "Width",
            "Width level",
            "Left X",
            "Right X",
            "Left base",
            "Right base",
            "Plateau samples",
        ],
        [
            [
                j + 1,
                ids[i] + 1,
                x[ids[i]],
                y[ids[i]],
                props["prominences"][i],
                right[i] - left[i],
                sign * props["width_heights"][i],
                left[i],
                right[i],
                x[props["left_bases"][i]],
                x[props["right_bases"][i]],
                props["plateau_sizes"][i],
            ]
            for j, i in enumerate(kept)
        ],
    )
    lines = [series("Signal", "line", x, y, paint=0)]
    if len(kept) <= 50:
        for i in kept:
            lines.append(
                series("Width", "dash", [left[i], right[i]], [sign * props["width_heights"][i]] * 2, paint=2)
            )
    if kept:
        lines.append(series("Detected", "points", x[points], y[points], paint=1))
    else:
        a.note("No peak met the current criteria. Reduce the prominence or width threshold.")
    a.plot("Local maxima" if sign > 0 else "Local minima", *a.names, lines)
    a.note(
        "Prominence uses the higher bounding saddle after orienting peaks upward. Close peaks are retained by decreasing prominence. Widths interpolate in X units. The first and last samples cannot be local extrema."
    )


def initial_centers(a, x, y, count, span):
    supplied = a.opt("peakStart", "")
    if supplied or a.opt("peakLock", False):
        centers = array_option(supplied, count, "starting centers")
    else:
        smoothed = signal.savgol_filter(y, min(31, 2 * (len(y) // 50) + 3), 2)
        candidates, props = signal.find_peaks(smoothed, prominence=0)
        chosen = []
        for i in np.argsort(-props["prominences"]):
            center = x[candidates[i]]
            if all(abs(q - center) >= span / (count * 8) for q in chosen):
                chosen.append(center)
            if len(chosen) == count:
                break
        if len(chosen) < count:
            a.note(
                "Fewer separated maxima than requested. Remaining centers start in the widest unassigned X intervals. Supply starting centers if needed."
            )
        while len(chosen) < count:
            neighbours = np.sort([x[0], x[-1], *chosen])
            i = np.argmax(np.diff(neighbours))
            chosen.append((neighbours[i] + neighbours[i + 1]) / 2)
        centers = np.sort(chosen)
    require(
        min(centers) >= x[0] and max(centers) <= x[-1] and np.all(np.diff(centers) > 0),
        "Enter distinct increasing centers within the observed X range.",
    )
    return np.asarray(centers)


def array_option(source, n, name):
    v = source.split(",") if isinstance(source, str) else source
    require(len(v) == n, f"Enter {n} comma-separated values for {name}.")
    return np.array([finite(u, name) for u in v])


@method(
    "peak_fit",
    "Separate overlapping peaks",
    REG,
    "xy",
    "Increasing X, signal and optional measurement SD. Fit 1–8 positive peaks or troughs over a common background. Optional starting centers must be in increasing order. Enter full widths at half maximum in X units.",
    [
        "peakShape",
        "peakDirection",
        "peakN",
        "peakStart",
        "peakLock",
        "peakShare",
        "peakWidths",
        "peakOffset",
        "baseline",
        "peakSD",
        "confidence",
    ],
    2,
    3,
)
def fit(a):
    x, y, *other = a.complete(minimum=7)
    require(
        len(x) == a.n and len(x) <= 12000 and np.all(np.diff(x) > 0),
        "Use 7 to 12,000 complete observations in increasing X order.",
    )
    require(
        bool(other) == a.opt("peakSD", False), "Choose the measurement SD setting only with three columns."
    )
    sd = other[0] if other else np.ones(len(x))
    require(
        sd.min() > 0 and np.ptp(y) > 0, "Use varying signal values and strictly positive measurement SDs."
    )
    shape = a.opt("peakShape", "gauss")
    count = a.int("peakN", 2, 1, 8)
    kind = a.opt("peakOffset", "linear")
    fixed = kind == "fixed"
    flat = kind != "linear"
    share = a.opt("peakShare", False)
    lock = a.opt("peakLock", False)
    sign = 1 if a.opt("peakDirection", "max") == "max" else -1
    span = x[-1] - x[0]
    middle = x[0] + span / 2
    flanks = max(1, len(x) // 20)
    start = (np.median(y[:flanks]) + np.median(y[-flanks:])) / 2
    slope = 0 if flat else (np.median(y[-flanks:]) - np.median(y[:flanks])) / span
    if fixed:
        start = a.number("baseline", 0)
    corrected = sign * (y - (start + slope * (x - middle)))
    centers = initial_centers(a, x, corrected, count, span)
    heights = np.maximum(np.interp(centers, x, corrected), np.ptp(y) * 0.1)
    nw = 1 if share else count
    widths = a.opt("peakWidths", "")
    minimum = max(np.diff(x).min() * 0.1, span * 1e-8)
    widths = array_option(widths, nw, "initial widths") if widths else np.full(nw, span / (count * 3))
    require(
        widths.min() >= minimum and widths.max() <= span * 4,
        "Choose positive starting widths resolvable in the measured range.",
    )
    labels = []
    start_values = []
    lo = []
    hi = []

    def parameter(label, v, left=-np.inf, right=np.inf):
        labels.append(label)
        start_values.append(v)
        lo.append(left)
        hi.append(right)
        return len(labels) - 1

    base = parameter("Background at middle X", start) if not fixed else None
    gradient = parameter("Background slope", slope) if not flat else None
    mix = parameter("Lorentzian height fraction", 0.5, 0, 1) if shape == "voigt" else None
    height_ids = [parameter(f"Height {i + 1}", v, 0) for i, v in enumerate(heights)]
    center_ids = [] if lock else [parameter(f"Center {i + 1}", v, x[0], x[-1]) for i, v in enumerate(centers)]
    width_ids = [
        parameter("Shared FWHM" if share else f"FWHM {i + 1}", v, minimum, span * 4)
        for i, v in enumerate(widths)
    ]
    if share:
        width_ids *= count
    df = len(x) - len(labels)
    require(
        df > 0 and len(labels) * len(x) <= 180000,
        "Use more observations than coefficients and at most 180,000 coefficient–observation pairs.",
    )

    def evaluate(theta, grid):
        back = (theta[base] if base is not None else start) + (
            theta[gradient] if gradient is not None else 0
        ) * (grid - middle)
        q = theta[mix] if mix is not None else float(shape == "lorentz")
        loc = centers if lock else theta[center_ids]
        w = theta[width_ids]
        peak = sign * theta[height_ids]
        u = (2 * (grid[None, :] - loc[:, None]) / w[:, None]) ** 2
        component = peak[:, None] * ((1 - q) * np.exp(-np.log(2) * u) + q / (1 + u))
        return back, component, loc, w, peak, q

    def objective(theta):
        b, g, *_ = evaluate(theta, x)
        return (b + g.sum(0) - y) / sd

    candidates = [("Maxima" if not a.opt("peakStart", "") else "Supplied", np.array(start_values))]
    if count > 1 and not lock and not a.opt("peakStart", ""):
        # Overlapping components can present as a single maximum. Also seed
        # by integrated signal mass and by even spacing on the X axis.
        for power in (1, 3):
            mass = np.maximum(0, corrected / max(np.ptp(corrected), np.finfo(float).tiny)) ** power
            areas = integrate.cumulative_trapezoid(mass, x, initial=0)
            if areas[-1] <= 0 or not np.isfinite(areas[-1]):
                continue
            z = areas / areas[-1]
            centers2 = np.interp((np.arange(count) + 0.5) / count, z, x)
            if len(np.unique(centers2)) < count:
                continue
            v = np.array(start_values)
            v[center_ids] = centers2
            v[height_ids] = np.maximum(np.interp(centers2, x, corrected), np.ptp(y) * 0.1)
            if not a.opt("peakWidths", ""):
                v[width_ids] = np.clip((np.interp(0.95, z, x) - np.interp(0.05, z, x)) / count, minimum, span)
            candidates.append(("Area" if power == 1 else "Peaks by intensity", v))
        uniform = np.array(start_values)
        uniform[center_ids] = np.linspace(x[0], x[-1], count + 2)[1:-1]
        uniform[height_ids] = np.maximum(np.interp(uniform[center_ids], x, corrected), np.ptp(y) * 0.1)
        candidates.append(("Equal intervals", uniform))
    fits = []
    attempts = []
    for label, guess in candidates:
        try:
            fit = optimize.least_squares(
                objective,
                guess,
                bounds=(lo, hi),
                x_scale="jac",
                jac="3-point",
                max_nfev=1500 if len(candidates) == 1 else 600,
                ftol=1e-11,
                gtol=1e-11,
                xtol=1e-11,
            )
            success = bool(fit.success and np.isfinite(fit.x).all() and np.isfinite(fit.cost))
        except (ValueError, RuntimeError, OverflowError, np.linalg.LinAlgError):
            success = False
        attempts.append([label, 2 * fit.cost if success else None, "Converged" if success else "Failed"])
        if success:
            fits.append((fit, guess, label))
    require(fits, "Fit did not converge. Choose fewer peaks or adjust the starting centers and widths.")
    model, start_values, label = min(fits, key=lambda entry: entry[0].cost)
    if len(candidates) > 1:
        a.table(
            "Starting positions",
            ["Strategy", "Weighted RSS", "Fit", "Used"],
            [[*v, "Yes" if v[0] == label else "No"] for v in attempts],
        )
        a.note(
            "Automatic starts use smoothed maxima, signal quantiles and equal spacing. The converged fit with the smallest weighted residual sum of squares is shown. Supply centers to use a single start."
        )
    theta = model.x
    background, parts, loc, w, height, q = evaluate(theta, x)
    predicted = background + parts.sum(0)
    rss = float(model.fun @ model.fun)
    rank = np.linalg.matrix_rank(model.jac)
    cond = np.linalg.cond(model.jac)
    effective = not np.any(model.active_mask) and rank == len(theta) and cond < 1e10
    cut = stats.t.isf(a.alpha / 2, df)
    if effective:
        _, sv, vt = np.linalg.svd(model.jac, full_matrices=False)
        cov = (vt.T / sv**2) @ vt * (rss / df)
        errors = np.sqrt(np.maximum(np.diag(cov), 0))
    else:
        errors = np.full_like(theta, np.nan)
        a.note(
            "At least one bound is active or the fit is ill-conditioned. Linearized uncertainty is omitted. Inspect positions, widths and the residuals."
        )
    score = 1 - np.sum((y - predicted) ** 2) / np.sum((y - y.mean()) ** 2)
    a.highlight(
        ("Components", count),
        ("R²", score),
        ("Residual df", df),
        ("RMSE", np.sqrt(np.mean((y - predicted) ** 2))),
    )
    names = ["Peak " + str(i + 1) for i in range(count)]
    a.table(
        "Fit diagnostics",
        [
            "Weighted RSS",
            "Residual df",
            "R²",
            "Rank",
            "Parameters",
            "Condition number",
            "Midpoint X",
            "Lorentzian fraction",
        ],
        [[rss, df, score, rank, len(theta), cond, middle, q]],
    )
    a.table(
        "Coefficients",
        ["Name", "Estimate", "SE", *ci_header(a.level), "Start"],
        [
            [label, v, e, v - cut * e, v + cut * e, init]
            for label, v, e, init in zip(labels, theta, errors, start_values)
        ],
    )
    g = np.sqrt(np.pi / (4 * np.log(2)))
    l = np.pi / 2
    factor = (1 - q) * g + q * l
    full_area = height * w * factor
    comp = []
    for i in range(count):
        area_se = None
        if effective:
            grad = np.zeros(len(theta))
            grad[height_ids[i]] = sign * w[i] * factor
            grad[width_ids[i]] = height[i] * factor
            if mix is not None:
                grad[mix] = height[i] * w[i] * (l - g)
            area_se = np.sqrt(max(0, grad @ cov @ grad))
        comp.append(
            [
                names[i],
                loc[i],
                height[i],
                w[i],
                full_area[i],
                area_se,
                integrate.trapezoid(parts[i], x),
                abs(full_area[i]) / np.sum(abs(full_area)) if np.any(full_area) else None,
            ]
        )
    a.table(
        "Components",
        ["Peak", "Center", "Height", "FWHM", "Full area", "Area SE", "Grid area", "Area fraction"],
        comp,
    )
    a.table(
        "Fitted profile",
        [a.names[0], a.names[1], "Background", "Fit", "Residual", *names],
        np.column_stack([x, y, background, predicted, y - predicted, parts.T]),
    )
    grid = np.linspace(x.min(), x.max(), 801)
    bg, curves, *_ = evaluate(theta, grid)
    layers = [series(names[i], "dash", grid, bg + c, paint=i + 2) for i, c in enumerate(curves)]
    layers.extend(
        [
            series("Background", "dash", grid, bg, paint=count + 2),
            series("Observed", "points", x, y, paint=1, pointRadius=max(1.0, min(4.1, 25 / np.sqrt(len(x))))),
            series("Fit", "line", grid, bg + curves.sum(0), paint=0),
        ]
    )
    a.plot("Separated components", *a.names[:2], layers)
    a.plot(
        "Residuals",
        a.names[0],
        "Observed − fitted",
        [
            series("Zero", "dash", x[[0, -1]], [0, 0], paint=2),
            series(
                "Residual", "points", x, y - predicted, pointRadius=max(1.2, min(4.1, 42 / np.sqrt(len(x))))
            ),
        ],
    )
    a.note(
        "Peaks retain their initial identifiers even if centers cross. Curves show each component plus the fitted background. Full areas integrate each component alone over all X. Grid areas use trapezoids over the observations."
    )
    if shape == "voigt":
        a.note(
            "The pseudo-Voigt profile blends unit-height Gaussian and Lorentzian peaks with common center and FWHM within each component. The fitted Lorentzian height fraction is shared."
        )
    if other:
        a.note(
            "SDs set relative inverse-variance weights. Standard errors also estimate a common residual scale."
        )
    a.note(
        "Intervals and area SEs use local linearization for the specified model and peak count. Overlap can make individual components weakly identified. Compare alternate starts and component counts."
    )
