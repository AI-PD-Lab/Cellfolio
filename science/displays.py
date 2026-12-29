"""Circular and compositional charts. Keep all plotted values as numbers."""

import numpy as np
from core import method, require, series
from plots import PLOTS, LABEL


def register(c, a, select, number, check, vector):
    c.update(
        radialScale=select(
            "Scale",
            "data=Common value scale|feature=Scale each spoke to its maximum|total=Share of each profile",
        ),
        angleUnit=select("Angles", "deg=Degrees|rad=Radians"),
        polarLine=select(
            "Connect", "row=In source order|angle=In angle order|loop=Close each loop|none=Points only"
        ),
        sectorCount=number("Sectors", 12, 3, 72, 1),
        sectorOrigin=number("First edge (degrees)", -15, -360, 360),
        roseScale=select("Encode frequency by", "area=Sector area|radius=Radius"),
        squareGrid=number("Cells per side", 10, 3, 40, 1),
        columnOrder=select("Order", "input=As entered|value=By value"),
    )
    a.update(
        radar="radar spider web chart multivariate profile comparison spokes star plot",
        polar="polar scatter lines r theta radial periodic circular response angle directional",
        rose="circular histogram directions orientation wind rose radial area petals bins",
        polar_area="categorical radial polar stacked bars Nightingale coxcomb rose diagram",
        ternary="ternary triangle triangular plot barycentric mixture composition three proportions",
        rings="concentric donuts doughnuts nested pie parts of whole layered rings share",
        waffle="waffle pictogram unit square chart grid percentage categories part to whole",
        treemap="nested rectangles treemap hierarchical grouped share area",
        sunburst="nested pie hierarchical sunburst partitions donut ring",
        stage_funnel="funnel cumulative attrition conversion pipeline stages proportions workflow",
        radial_bars="circular bar chart radial comparison gauge progress arc",
    )


def sample(name, rng):
    if name == "radar":
        return ["Dimension", "Small", "Medium", "Large"], [
            ["Accuracy", 0.64, 0.82, 0.87],
            ["Precision", 0.55, 0.65, 0.82],
            ["Recall", 0.57, 0.79, 0.92],
            ["Coverage", 0.86, 0.76, 0.68],
            ["Speed", 0.98, 0.73, 0.47],
            ["Reliability", 0.55, 0.75, 0.93],
        ]
    if name == "polar":
        return ["Angle", "Sensor 1", "Sensor 2"], [
            [d, 2.4 + 1.4 * np.cos(np.deg2rad(2 * d - 30)), 1.9 + 0.9 * np.cos(np.deg2rad(3 * d + 65))]
            for d in range(0, 361, 12)
        ]
    if name == "rose":
        return ["Direction (°)"], [
            [np.rad2deg(v) % 360] for v in np.r_[rng.vonmises(0.6, 3, 240), rng.vonmises(-1.9, 6, 150)]
        ]
    if name == "polar_area":
        return ["Month", "Site 1", "Site 2", "Site 3"], [
            [m, round(10 + 6 * np.sin(i * 0.65), 2), int(rng.integers(2, 7)), int(rng.integers(4, 8))]
            for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())
        ]
    if name == "ternary":
        return ["A", "B", "C", "Source"], [
            [*list(v), label]
            for label, par in zip(["Site 1", "Site 2", "Site 3"], [(11, 3, 2), (4, 9, 3), (3, 3, 7)])
            for v in rng.dirichlet(par, size=32)
        ]
    if name == "rings":
        return ["Component", "Baseline", "Midpoint", "Endpoint"], [
            ["North", 20, 42, 45],
            ["South", 10, 10, 9],
            ["East", 29, 15, 12],
            ["West", 12, 28, 44],
        ]
    if name in ("waffle", "radial_bars"):
        return ["Source", "Records"], [
            ["Direct", 42],
            ["Referral", 28],
            ["Archive", 16],
            ["Other", 8],
            ["Unknown", 4],
        ]
    if name in ("treemap", "sunburst"):
        return ["Collection", "Item", "Records"], [
            [k, v, n]
            for k, sub in [
                ("Images", {"Fluorescence": 54, "Brightfield": 23, "EM": 12}),
                ("Models", {"Prediction": 25, "Validation": 20, "Training": 15}),
                ("Tables", {"Time series": 28, "Counts": 12, "Other": 8}),
                ("Notes", {"Reports": 16, "Metadata": 9}),
            ]
            for v, n in sub.items()
        ]
    if name == "stage_funnel":
        return ["Stage", "N"], [
            ["Records", 1830],
            ["Unique", 1260],
            ["Screened", 923],
            ["Eligible", 480],
            ["Included", 325],
        ]
    return None


def named(a, lower=2, upper=24):
    labels, *values = a.complete(text=[0], minimum=lower)
    require(len(labels) <= upper, f"Use up to {upper} rows in this display.")
    require(len(set(labels)) == len(labels), "Use a different category name for each row.")
    data = np.asarray(values).T
    require(np.all(data >= 0), "Use nonnegative amounts.")
    require(data.max() > 0, "Include a positive amount.")
    return labels, data


@method(
    "radar",
    "Radar profiles",
    PLOTS,
    "categories",
    LABEL + " Use at least three categories measured on comparable scales.",
    ["radialScale"],
    2,
    13,
)
def radar(a):
    labels, data = named(a, 3)
    mode = a.opt("radialScale", "data")
    if mode != "data":
        divider = data.max(axis=1, keepdims=True) if mode == "feature" else data.sum(axis=0, keepdims=True)
        require(np.all(divider > 0), "Check the selected scale. A maximum or total is zero.")
        data = data / divider
        a.note(
            "Each dimension is divided by its maximum across profiles."
            if mode == "feature"
            else "Each value is divided by the sum of its profile."
        )
    a.table("Plotted profiles", a.names, zip(labels, *data.T))
    curves = [
        series(n, "radar", np.arange(len(labels)), y, paint=i)
        for i, (n, y) in enumerate(zip(a.names[1:], data.T))
    ]
    a.plot("Profiles", "", "", curves, categories=labels, **({"domain": [0, 1]} if mode != "data" else {}))


@method(
    "polar",
    "Polar plot",
    PLOTS,
    "polar",
    "Angle followed by one or more columns of nonnegative radii. By default, zero is at the top and angles increase clockwise.",
    ["angleUnit", "polarLine"],
    2,
    13,
)
def polar(a):
    angles, *values = a.complete()
    if a.opt("angleUnit", "deg") == "rad":
        angles = np.rad2deg(angles)
    require(np.min(values) >= 0, "Use nonnegative radii.")
    curves = []
    connection = a.opt("polarLine", "row")
    for j, (n, y) in enumerate(zip(a.names[1:], values)):
        order = np.argsort(angles, kind="stable") if connection == "angle" else np.arange(len(angles))
        if connection == "loop" and len(order) > 2:
            order = np.r_[order, order[0]]
        curves.append(
            series(n, "polarDots" if connection == "none" else "polar", angles[order] % 360, y[order], paint=j)
        )
    a.plot("Polar plot", "", "", curves)
    a.note("Angles wrap every 360°. Rows with missing values are omitted across series.")


@method(
    "rose",
    "Circular histogram",
    PLOTS,
    "directions",
    "Individual angles in one column. Optionally add a nonnegative weight column. Angles wrap at 360° or 2π.",
    ["angleUnit", "sectorCount", "sectorOrigin", "roseScale"],
    1,
    2,
)
@method(
    "polar_area",
    "Polar area chart",
    PLOTS,
    "categories",
    LABEL + " Each row gives the contributions within one sector.",
    ["roseScale"],
    2,
    13,
)
def rose(a):
    if a.key == "rose":
        angles, *others = a.complete()
        if a.opt("angleUnit", "deg") == "rad":
            angles = np.rad2deg(angles)
        weights = others[0] if others else np.ones(len(angles))
        require(
            np.all(weights >= 0) and weights.sum() > 0, "Weights must be nonnegative and have a positive sum."
        )
        first = a.number("sectorOrigin", -15)
        count = a.int("sectorCount", 12, 3, 72)
        edges = np.linspace(first, first + 360, count + 1)
        theta = (angles - first) % 360 + first
        y = np.histogram(theta, bins=edges, weights=weights)[0]
        names = [a.names[1] if others else "Count"]
        data = y[:, None]
        labels = [f"{(l + h) * 0.5 % 360:.4g}°" for l, h in zip(edges, edges[1:])]
        a.table("Sectors", ["From (°)", "To (°)", names[0], "Fraction"], zip(edges, edges[1:], y, y / y.sum()))
        a.note("Each sector includes its first edge and excludes its last edge. Labels give sector centers.")
    else:
        labels, data = named(a, 3, 72)
        edges = np.linspace(-180 / len(labels), 360 - 180 / len(labels), len(labels) + 1)
        names = a.names[1:]
        a.table("Contributions", [*a.names, "Total"], zip(labels, *data.T, data.sum(axis=1)))
    high = np.zeros(len(data))
    curves = []
    mode = a.opt("roseScale", "area")
    for j, (name, y) in enumerate(zip(names, data.T)):
        low = high.copy()
        high = high + y
        curves.append(
            series(
                name, "roseArea" if mode == "area" else "roseLength", edges[:-1], edges[1:], low, high, paint=j
            )
        )
    a.plot("Distribution of directions" if a.key == "rose" else "Polar area", "", "", curves, categories=labels)
    a.note(
        "Sector area is proportional to the plotted value. The radial grid uses a square root scale."
        if mode == "area"
        else "Radius is proportional to the plotted value. Area is not proportional to the value."
    )


@method(
    "ternary",
    "Ternary plot",
    PLOTS,
    "mixture",
    "Three columns of nonnegative component amounts. Add an optional fourth column of group names. Rows are normalized to their total.",
    [],
    3,
    4,
)
def ternary(a):
    u, v, w, *others = a.complete(text=[3])
    g = others[0] if others else np.full(len(u), "Mixture")
    names = list(dict.fromkeys(g))
    require(len(names) <= 32, "Use at most 32 groups.")
    raw = np.vstack([u, v, w])
    require(
        np.min(raw) >= 0 and np.all(raw.sum(axis=0) > 0),
        "Each row requires nonnegative parts and a positive sum.",
    )
    xyz = raw / raw.sum(axis=0)
    curves = [series(name, "ternary", *xyz[:, g == name], paint=i) for i, name in enumerate(names)]
    a.table(
        "Fractions", [*a.names[:3], "Total", a.names[3] if others else "Group"], zip(*xyz, raw.sum(axis=0), g)
    )
    a.plot("Composition", "", "", curves, categories=a.names[:3])
    a.note("Each corner represents 100% of one component. Opposite edges represent zero.")


def allocate(values, cells):
    ideal = values / values.sum() * cells
    sizes = np.floor(ideal).astype(int)
    extra = cells - int(sizes.sum())
    if extra:
        sizes[np.argsort(sizes - ideal, kind="stable")[:extra]] += 1
    return sizes


@method(
    "rings",
    "Concentric rings",
    PLOTS,
    "categories",
    LABEL + " Each numeric column is a ring. Values are scaled to the total of that column.",
    [],
    2,
    13,
)
def rings(a):
    names, data = named(a, 2, 24)
    require(np.all(data.sum(axis=0) > 0), "Each ring needs a positive total.")
    fractions = data / data.sum(axis=0)
    a.table("Fractions", a.names, zip(names, *fractions.T))
    curves = [series(n, "rings", np.arange(a.k - 1), y, paint=j) for j, (n, y) in enumerate(zip(names, data))]
    a.plot("Composition by group", "", "", curves, categories=a.names[1:])
    a.note(
        "Columns run from the innermost to the outermost ring. The angle of each arc represents the share within that ring."
    )


@method(
    "waffle",
    "Waffle chart",
    PLOTS,
    "parts",
    "Category names and counts or amounts. Each tile represents a fixed share of the total.",
    ["squareGrid", "columnOrder"],
    2,
    2,
)
@method(
    "radial_bars",
    "Circular bars",
    PLOTS,
    "parts",
    "Category names and amounts. Arc length in degrees represents the amount on a shared scale.",
    ["columnOrder"],
    2,
    2,
)
@method(
    "stage_funnel",
    "Stage funnel",
    PLOTS,
    "parts",
    "Sequential stage labels and nonnegative counts, largest first. The bar width is proportional to the count.",
    [],
    2,
    2,
)
def part(a):
    names, v = named(a, 1, 24)
    v = v[:, 0]
    if a.opt("columnOrder", "input") == "value":
        order = np.argsort(-v, kind="stable")
        names, v = names[order], v[order]
    shape = dict(waffle="waffle", radial_bars="radialBar", stage_funnel="stageFunnel")[a.key]
    if a.key == "stage_funnel":
        require(np.all(np.diff(v) <= 0), "Counts must stay constant or decrease through the stages.")
        a.table(
            "Progression",
            [a.names[0], a.names[1], "From start", "Lost from previous", "Retained from previous"],
            [
                [name, y, y / v[0], v[i - 1] - y if i else None, y / v[i - 1] if i and v[i - 1] else None]
                for i, (name, y) in enumerate(zip(names, v))
            ],
        )
    elif a.key == "waffle":
        n = a.int("squareGrid", 10, 3, 40) ** 2
        sizes = allocate(v, n)
        a.table(
            "Apportionment",
            [*a.names, "Fraction", "Tiles", "Tile share"],
            zip(names, v, v / v.sum(), sizes, sizes / n),
        )
        a.note("Tiles use largest-remainder rounding. Percentages in the key use the unrounded proportions.")
    else:
        a.table("Amounts", [*a.names, "Share"], zip(names, v, v / v.sum()))
    curves = [
        series(n, shape, [i], [y], *([[sizes[i]]] if shape == "waffle" else []), paint=i)
        for i, (n, y) in enumerate(zip(names, v))
    ]
    a.plot(a.meta["title"], "", "", curves, legend=shape == "waffle")


@method(
    "treemap",
    "Treemap",
    PLOTS,
    "hierarchy",
    "Group, item and positive amount. The area of each tile represents its share of the total.",
    [],
    3,
    3,
)
@method(
    "sunburst",
    "Sunburst",
    PLOTS,
    "hierarchy",
    "Group, item and positive amount. Inner arcs are groups. Outer arcs show the individual contributions.",
    [],
    3,
    3,
)
def hierarchy(a):
    g, n, x = a.complete(text=[0, 1])
    groups = list(dict.fromkeys(g))
    require(len(groups) <= 24 and len(x) <= 320, "Use up to 24 groups and 320 items.")
    require(np.all(x > 0), "Use strictly positive amounts.")
    require(len(set(zip(g, n))) == len(g), "Each group and item combination must be unique.")
    curves = []
    details = []
    for i, name in enumerate(groups):
        mask = g == name
        y = x[mask]
        ids = n[mask]
        order = np.argsort(-y, kind="stable")
        curves.append(series(name, a.key, np.arange(len(y)), y[order], labels=ids[order].tolist(), paint=i))
        details.extend([[name, ids[j], y[j], y[j] / y.sum(), y[j] / x.sum()] for j in order])
    a.table("Shares", [*a.names, "Within group", "Overall"], details)
    a.plot("Composition", "", "", curves, legend=a.key == "sunburst")
