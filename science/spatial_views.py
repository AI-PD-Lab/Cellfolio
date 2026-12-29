"""Spatial displays. Only numeric geometry, labels and explicit data ranges leave Python."""

from collections import defaultdict
import numpy as np
from core import method, require, series
from plots import PLOTS


def register(c, a, select, number, check, vector):
    c.update(
        spaceGrid=number("Samples per axis", 32, 5, 96, 1),
        spaceMode=select(
            "Surface",
            "grid=Measured grid|linear=Linear interpolation|cubic=Cubic interpolation|nearest=Nearest neighbor",
        ),
        spaceMerge=select("Repeated locations", "mean=Mean|median=Median|sum=Sum|error=Reject duplicates"),
        heightBands=number("Color intervals", 9, 2, 32, 1),
        densitySpan=number("Kernel width multiplier", 1, 0.05, 12),
        spaceBins=number("Bins across", 24, 2, 120, 1),
        spaceUnit=select(
            "Bin value", "count=Count|percent=Percent of rows|mean=Mean of third column|sum=Sum of third column"
        ),
        spaceCut=number("Minimum count per bin", 1, 1, 100000, 1),
        spaceArrow=number("Vector multiplier", 1, 0.000001, 1000000),
        spaceNormalize=check("Normalize vectors to unit length"),
    )
    a.update(
        color_scatter="colored scatter colormap spatial coordinates expression heat dots intensity values continuous gradient XY",
        color_bubble="bubble areas radius continuous color by value XY scatter",
        color_3d="3D cloud scatter XYZ color by fourth variable continuous coordinates heat colormap",
        scatter3d="XYZ scatter 3D dimensional cloud multivariate groups ordinal z",
        trajectory3d="line 3D scatter path connected ordered 3-dimensional time trajectory spatial",
        surface3d="mesh wireframe elevation topography 3D response surface X Y Z",
        bars3d="3D bars grouped categorical heights matrix grid columns signed",
        vectors3d="vector field arrows directions quiver spatial 3D",
        ridges3d="stack waterfall 3D lines mountains spectra staggered curtain ridgeline",
        contours="contour isolines level elevation response surface bands geography XYZ",
        density_contours="density contours 2D bivariate distribution probability concentration kernel Gaussian KDE",
        hexbin="hexagonal 2D histogram honeycomb counts distribution binning dense scatter",
        bins2d="2D histogram heat map bivariate frequency binned scatter count density",
    )


def sample(name, rng):
    if name in ("color_scatter", "color_bubble", "color_3d"):
        n = 34 if name == "color_bubble" else 144
        t = np.linspace(0, 4 * np.pi, n)
        x = np.cos(t) + rng.normal(0, 0.14, n)
        y = np.sin(t) + rng.normal(0, 0.14, n)
        c = 2 * x - y + 0.2 * t + rng.normal(0, 0.4, n)
        if name == "color_bubble":
            return ["X", "Y", "Area", "Response"], np.column_stack([x, y, rng.uniform(1, 9, n), c]).round(
                5
            ).tolist()
        if name == "color_3d":
            return ["X", "Y", "Depth", "Response"], np.column_stack([x, y, t, c]).round(5).tolist()
        return ["X", "Y", "Response"], np.column_stack([x, y, c]).round(5).tolist()
    if name in ("scatter3d", "trajectory3d"):
        cloud = name == "scatter3d"
        rows = []
        for i, k in enumerate(["Left", "Center", "Right"] if cloud else ["I", "II"]):
            if cloud:
                for x, y, z in rng.normal(size=(64, 3)):
                    rows.append([x + 3.1 * i, y * 1.35 + i, z * 0.65 + i * 1.4 + 0.42 * x, k])
            else:
                for t in np.linspace(0, 4 * np.pi, 81):
                    rows.append([np.cos(t + i * np.pi), np.sin(t + i * np.pi), t, k])
        return ["X", "Y", "Z", "Track"], rows
    if name == "bars3d":
        return ["Model", "Test set", "Score"], [
            [c, r, round(float(z), 2)]
            for i, c in enumerate(["A", "B", "C", "D", "E"])
            for j, r in enumerate(["I", "II", "III", "IV"])
            for z in [1.4 + i * 0.7 + j + rng.uniform(-1.3, 1.3)]
        ]
    if name == "ridges3d":
        return ["Shift"] + [f"{2 * i} h" for i in range(10)], [
            [
                t,
                *[
                    np.exp(-0.6 * (t - i * 0.45) ** 2) + 0.55 * np.exp(-1.6 * (t + 2.6 - i * 0.2) ** 2)
                    for i in range(10)
                ],
            ]
            for t in np.linspace(-5, 8, 90)
        ]
    if name == "vectors3d":
        return ["X", "Y", "Z", "dX", "dY", "dZ"], [
            [x, y, z, -0.69 * y, 0.69 * x, (1 - x * x - y * y) * 0.68]
            for x in [-1, 0, 1]
            for y in [-1, 0, 1]
            for z in [-1, 0, 1]
            if x or y or z
        ]
    if name in ("surface3d", "contours"):
        n = 27 if name == "surface3d" else 45
        return ["X", "Y", "Height"], [
            [
                x,
                y,
                1.1 * np.exp(-0.36 * ((x + 0.77) ** 2 + (y - 0.7) ** 2))
                + 0.87 * np.exp(-0.3 * ((x - 2.4) ** 2 + (y + 1.6) ** 2))
                - 0.43 * np.exp(-((x + 0.38) ** 2 + (y + 2.1) ** 2)),
            ]
            for y in np.linspace(-4, 4, n)
            for x in np.linspace(-4, 4, n)
        ]
    if name in ("density_contours", "hexbin", "bins2d"):
        x, y = rng.normal(size=(2, 1800))
        v = rng.random(len(x)) < 0.37
        return ["Distance", "Response"], np.column_stack(
            [x + 2.6 * v, 1.5 + v * 1.9 + 0.3 * x + y * 0.66]
        ).tolist()
    return None


@method(
    "scatter3d",
    "3D scatter",
    PLOTS,
    "xyz",
    "Numeric X, Y, Z. Add a fourth column for group names and a fifth for point labels.",
    [],
    3,
    5,
)
@method(
    "trajectory3d",
    "3D trajectories",
    PLOTS,
    "xyz",
    "X, Y, Z in path order. Optionally add a track column and then a label column. Use separate tracks for discontinuities.",
    [],
    3,
    5,
)
def scatter(a):
    x, y, z, *other = a.complete(text=range(3, a.k))
    paths = a.key == "trajectory3d"
    require(len(x) <= 12000, "Show up to 12,000 locations.")
    groups = defaultdict(list)
    for i, group in enumerate(other[0] if other else [a.names[2]] * len(x)):
        groups[group].append(i)
    require(len(groups) <= 40, "Use at most 40 groups.")
    marks = []
    summary = []
    for group, idx in groups.items():
        require(not paths or len(idx) > 1, "Each trajectory needs at least two locations.")
        points = np.array([x[idx], y[idx], z[idx]])
        name = str(group)[:120]
        marks.append(
            series(
                name,
                "trackXYZ" if paths else "pointXYZ",
                *points,
                labels=[s[:120] for s in other[1][idx]] if len(other) == 2 else [],
            )
        )
        summary.append(
            [
                group,
                len(idx),
                *points.mean(axis=1),
                *([np.linalg.norm(np.diff(points, axis=1), axis=0).sum()] if paths else []),
            ]
        )
    a.table(
        "Tracks" if paths else "Groups",
        ["Group", "n", "Mean X", "Mean Y", "Mean Z"] + (["Length"] if paths else []),
        summary,
    )
    a.plot(
        "Trajectories" if paths else "Spatial observations",
        *a.names[:2],
        marks,
        rowLabels=[a.names[2]],
        legend=len(groups) > 1,
    )
    if paths:
        a.note(
            "Length is the sum of Euclidean distances in the original coordinates. Compare distances only when all three axes use compatible units. Each track joins complete rows in worksheet order."
        )


@method(
    "vectors3d",
    "3D vector field",
    PLOTS,
    "vectors",
    "Numeric origins X, Y, Z followed by vector components dX, dY, dZ. Values are displacements.",
    ["spaceNormalize", "spaceArrow"],
    6,
    6,
)
def vectors(a):
    data = np.array(a.complete())
    v = data[3:]
    norms = np.linalg.norm(v, axis=0)
    require(
        len(norms) <= 3600 and norms.max() > 0,
        "Use up to 3,600 vectors including at least one with nonzero length.",
    )
    if a.opt("spaceNormalize", False):
        v = v / np.where(norms > 0, norms, 1)
    ends = data[:3] + v * a.number("spaceArrow", 1, 1e-6, 1e6)
    a.table(
        "Displacements",
        ["Origin X", "Origin Y", "Origin Z", "Tip X", "Tip Y", "Tip Z", "Magnitude"],
        np.vstack([data[:3], ends, norms]).T,
    )
    a.plot(
        "Vector field",
        *a.names[:2],
        [series("Magnitude", "arrowXYZ", *data[:3], *ends, norms)],
        rowLabels=[a.names[2]],
        legend=False,
    )
    a.note("Color uses the original vector magnitude, before scaling or normalization.")


@method(
    "ridges3d",
    "3D waterfall",
    PLOTS,
    "xy",
    "X followed by one column of Y values per trace. Traces follow worksheet column order.",
    [],
    2,
    41,
)
def ridges(a):
    x, *columns = a.complete(minimum=2)
    require(
        len(x) * len(columns) <= 20000 and np.ptp(x) > 0,
        "Use at most 20,000 heights and two distinct X values.",
    )
    require(len(x) == len(np.unique(x)), "Each X value must occur once.")
    ix = np.argsort(x)
    a.table(
        "Trace ranges",
        ["Trace", "Minimum", "Maximum", "X of maximum"],
        [[name, y.min(), y.max(), x[y.argmax()]] for name, y in zip(a.names[1:], columns)],
    )
    a.plot(
        "Signal profiles",
        a.names[0],
        "Trace",
        [
            series(label, "ridgeXYZ", x[ix], np.full(len(x), i), y[ix])
            for i, (label, y) in enumerate(zip(a.names[1:], columns))
        ],
        categories=a.names[1:],
        rowLabels=["Signal"],
        legend=False,
    )


def combine(a, x, y, z):
    rule = a.choice("spaceMerge", "mean", ["mean", "median", "sum", "error"])
    samples = defaultdict(list)
    for u, v, w in zip(x, y, z):
        samples[(u, v)].append(w)
    if len(samples) < len(x):
        require(rule != "error", "Repeated coordinates. Choose a summary for repeated locations.")
        a.note(f"Combined {len(x) - len(samples)} repeated locations using the {rule}.")
    fun = {"mean": np.mean, "median": np.median, "sum": np.sum, "error": np.mean}[rule]
    return [
        [u, v, fun(values) if len(values) > 1 else values[0], len(values)] for (u, v), values in samples.items()
    ]


@method(
    "bars3d",
    "3D columns",
    PLOTS,
    "xyz",
    "Two categorical position columns followed by a numeric height. Missing locations remain unfilled.",
    ["spaceMerge"],
    3,
    3,
)
def columns(a):
    x, y, z = a.complete(text=[0, 1])
    rows = combine(a, x, y, z)
    a.table("Heights", [*a.names, "Rows in location"], rows)
    xs = list(dict.fromkeys(x))
    ys = list(dict.fromkeys(y))
    require(
        max(len(xs), len(ys)) <= 32 and len(rows) <= 600,
        "Limit each axis to 32 categories and the chart to 600 columns.",
    )
    series_data = np.array([[xs.index(u), ys.index(v), w] for u, v, w, _ in rows]).T
    a.plot(
        a.names[2],
        *a.names[:2],
        [series(a.names[2], "columnXYZ", *series_data)],
        categories=xs,
        rowLabels=ys,
        legend=False,
    )
    a.note("Columns start at zero. Rotate the graph to check for overlapping columns.")


def grid(a):
    x, y, z = a.complete(minimum=3)
    rows = combine(a, x, y, z)
    x, y, z, n = np.array(rows).T
    require(len(x) >= 3 and np.ptp(x) > 0 and np.ptp(y) > 0, "Use at least three locations spanning both axes.")
    a.table("Sampled locations", [*a.names, "Observations"], rows)
    mode = a.choice("spaceMode", "grid", ["grid", "linear", "nearest", "cubic"])
    if mode == "grid":
        xx, xind = np.unique(x, return_inverse=True)
        yy, yind = np.unique(y, return_inverse=True)
        require(len(xx) * len(yy) == len(x), "For an incomplete grid, choose interpolation under Surface.")
        require(
            max(len(xx), len(yy)) <= 180 and len(x) <= 10000,
            "Use a measured grid with at most 10,000 points and up to 180 per axis, or interpolate.",
        )
        zz = np.empty((len(yy), len(xx)))
        zz[yind, xind] = z
    else:
        from scipy.interpolate import griddata
        from scipy.spatial import QhullError

        m = a.int("spaceGrid", 32, 5, 96)
        xx = np.linspace(x.min(), x.max(), m)
        yy = np.linspace(y.min(), y.max(), m)
        require(len(x) <= 30000, "Interpolate up to 30,000 distinct samples.")
        try:
            zz = griddata((x, y), z, (xx[None, :], yy[:, None]), method=mode, rescale=False)
        except QhullError:
            raise ValueError(
                "Check that locations span an area. Interpolation requires noncollinear coordinates."
            ) from None
        a.note(
            f"Displayed a {m} × {m} grid using {mode} interpolation in the input coordinate system. "
            + (
                "Nearest neighbors cover the full bounding rectangle, even beyond the sampled region."
                if mode == "nearest"
                else "Locations outside the convex hull remain blank."
            )
        )
    require(np.isfinite(zz).sum() >= 3, "Too few locations for this surface. Increase the grid resolution.")
    return xx, yy, zz, np.array([x, y, z])


def store_grid(a, x, y, z):
    a.table(
        "Surface grid",
        ["X", "Y", "Height"],
        [[u, v, z[j, i] if np.isfinite(z[j, i]) else None] for j, v in enumerate(y) for i, u in enumerate(x)],
    )


@method(
    "surface3d",
    "3D surface",
    PLOTS,
    "xyz",
    "X, Y and height. Start with a rectangular grid or choose interpolation for scattered measurements.",
    ["spaceMode", "spaceGrid", "spaceMerge"],
    3,
    3,
)
def surface(a):
    x, y, z, _ = grid(a)
    store_grid(a, x, y, z)
    j, i = np.nonzero(np.isfinite(z))
    require(
        np.any(
            np.isfinite(z[:-1, :-1])
            & np.isfinite(z[1:, :-1])
            & np.isfinite(z[:-1, 1:])
            & np.isfinite(z[1:, 1:])
        ),
        "Use a finer grid to draw at least one complete cell.",
    )
    a.plot(
        "Response surface",
        *a.names[:2],
        [series(a.names[2], "meshXYZ", x[i], y[j], z[j, i], i, j)],
        legend=False,
    )
    a.note(
        "Only complete surface tiles are drawn. Colors are determined by the average of each tile’s four corners."
    )


def density(a):
    from scipy.stats import gaussian_kde

    xy = np.array(a.complete(minimum=4))
    m = a.int("spaceGrid", 32, 5, 96)
    require(
        xy.shape[1] <= 20000 and m * m * xy.shape[1] <= 60000000, "Use fewer points or a coarser kernel grid."
    )
    spread = np.ptp(xy, axis=1)
    require(
        np.all(spread > 0) and np.linalg.matrix_rank((xy - xy[:, :1]) / spread[:, None]) == 2,
        "Both coordinates need variation. Use points that span an area.",
    )
    width = a.number("densitySpan", 1, 0.05, 12)
    try:
        estimate = gaussian_kde(xy, bw_method=lambda obj: obj.scotts_factor() * width)
    except (ValueError, np.linalg.LinAlgError):
        raise ValueError("Both coordinates need variation. Use points that span an area.") from None
    std = np.sqrt(np.diag(estimate.covariance))
    x, y = [np.linspace(q.min() - 2 * s, q.max() + 2 * s, m) for q, s in zip(xy, std)]
    positions = np.array(np.meshgrid(x, y)).reshape(2, -1)
    z = estimate(positions).reshape(m, m)
    a.table(
        "Smoothing",
        ["Observations", "Bandwidth factor", "SD along X", "SD along Y"],
        [[xy.shape[1], estimate.factor, *std]],
    )
    a.note(
        "Gaussian kernel with Scott’s rule times the width multiplier. Contours indicate estimated probability density, not probability mass or confidence intervals."
    )
    return x, y, z, np.vstack([xy, np.zeros(xy.shape[1])])


@method(
    "contours",
    "Contour map",
    PLOTS,
    "xyz",
    "Numeric X, Y and Z. Choose an interpolation method if measurements do not form a grid.",
    ["spaceMode", "spaceGrid", "spaceMerge", "heightBands"],
    3,
    3,
)
@method(
    "density_contours",
    "Density contours",
    PLOTS,
    "xy",
    "X and Y coordinates. Estimate a two-dimensional distribution using Gaussian kernels.",
    ["densitySpan", "spaceGrid", "heightBands"],
    2,
    2,
)
def terrain(a):
    import contourpy

    kde = a.key == "density_contours"
    x, y, z, sites = density(a) if kde else grid(a)
    store_grid(a, x, y, z)
    lo = float(np.nanmin(z))
    hi = float(np.nanmax(z))
    require(lo < hi, "Use data with different heights to draw contours.")
    levels = np.linspace(lo, hi, a.int("heightBands", 9, 2, 32) + 1)
    require(np.all(np.diff(levels) > 0), "Reduce the number of contour intervals or rescale the heights.")
    gen = contourpy.contour_generator(
        x=x, y=y, z=z, fill_type="OuterOffset", line_type="Separate", corner_mask=False
    )
    bands = []
    lines = []
    summary = []
    count = 0
    segments = 0
    for i, (l, h) in enumerate(zip(levels, levels[1:])):
        paths, offsets = gen.filled(l if i else np.nextafter(l, -np.inf), h)
        midpoint = (l + h) * 0.5
        for path, offset in zip(paths, offsets):
            for ring, (j, k) in enumerate(zip(offset, offset[1:])):
                bands.extend([u, v, midpoint, count, ring] for u, v in path[j:k])
            count += 1
        if i:
            for path in gen.lines(l):
                lines.extend([u, v, l, segments] for u, v in path)
                segments += 1
        summary.append([l, h, midpoint, len(paths)])
        require(
            len(lines) + len(bands) < 48000, "Too many contour vertices. Reduce intervals or grid resolution."
        )
    require(bands, "No complete contour cells. Try a finer grid or a different interpolation method.")
    a.table("Contour intervals", ["Low", "High", "Color value", "Regions"], summary)
    marks = [series("Density" if kde else a.names[2], "contourBands", *np.array(bands).T)]
    if lines:
        marks.append(series("Levels", "isoLines", *np.array(lines).T))
    if sites.shape[1] + len(bands) + len(lines) <= 50000:
        marks.append(series("Sites", "fieldSites", *sites))
    else:
        a.note(
            "The optional sample overlay is too large for this graph. All observations still contribute to the map."
        )
    a.plot("Bivariate density" if kde else "Contour map", *a.names[:2], marks, domain=[lo, hi], legend=False)
    a.out["software"]["contourpy"] = contourpy.__version__
    a.note(
        "Each color represents the midpoint of a height interval. The first interval includes both ends. Subsequent intervals include only their upper end."
    )


@method(
    "hexbin",
    "Hexagonal bins",
    PLOTS,
    "xy",
    "X and Y coordinates. Add an optional measurement column to display means or sums.",
    ["spaceBins", "spaceUnit", "spaceCut"],
    2,
    3,
)
@method(
    "bins2d",
    "2D histogram",
    PLOTS,
    "xy",
    "X and Y coordinates. Count observations in a grid or map a third measurement.",
    ["spaceBins", "spaceUnit", "spaceCut"],
    2,
    3,
)
def bins(a):
    hexagons = a.key == "hexbin"
    unit = a.choice("spaceUnit", "count", ["count", "percent", "mean", "sum"])
    if unit in ("mean", "sum"):
        require(a.k == 3, "Select the third column containing the measurements.")
        x, y, z = a.complete()
    else:
        # Count a coordinate even if an extra, unused measurement is missing.
        if a.k > 2:
            a.rows = [r[:2] for r in a.rows]
            a.note("Count and percent use the first two selected columns only.")
        x, y = a.complete()
        z = np.ones_like(x)
    require(np.ptp(x) > 0 and np.ptp(y) > 0, "Use different coordinates along each axis.")
    n = a.int("spaceBins", 24, 2, 120)
    minimum = a.int("spaceCut", 1, 1, 100000)
    ny = max(2, round(n * 0.69))
    dx = np.ptp(x) / n
    dy = np.ptp(y) / ny
    require(dx > 0 and dy > 0, "Rescale the coordinate values before binning.")
    cells = defaultdict(list)
    for u, v, w in zip((x - x.min()) / dx, (y - y.min()) / dy, z):
        if hexagons:
            # Even rows and half-shifted odd rows form two rectangular sublattices.
            # Compare squared distances in normalized triangular lattice units.
            i, j = round(u), 2 * round(v / 2)
            k, l = np.floor(u) + 0.5, 2 * np.floor(v / 2) + 1
            if (u - i) ** 2 + 0.75 * (v - j) ** 2 > (u - k) ** 2 + 0.75 * (v - l) ** 2:
                i, j = k, l
        else:
            i, j = min(int(u), n - 1) + 0.5, min(int(v), ny - 1) + 0.5
        cells[(i, j)].append(w)
    rows = []
    for (i, j), values in sorted(cells.items()):
        m = len(values)
        stat = {"count": m, "percent": 100 * m / len(x), "sum": sum(values), "mean": sum(values) / m}[unit]
        rows.append([x.min() + i * dx, y.min() + j * dy, m, stat, m >= minimum])
    label = {"count": "Count", "percent": "Percent", "sum": "Sum", "mean": "Mean"}[unit]
    a.table("Bin centers", ["X center", "Y center", "Rows", label, "Shown"], rows)
    draw = [[u, v, w, dx, dy] for u, v, _, w, keep in rows if keep]
    require(draw, "No bin reaches the minimum count. Reduce the cut-off or use fewer bins.")
    a.plot(
        "Hexagonal bins" if hexagons else "Binned distribution",
        *a.names[:2],
        [series(label, "hexField" if hexagons else "rectField", *np.array(draw).T)],
        legend=False,
    )
    a.note(
        f"Bin spacing is {dx:.6g} in X and {dy:.6g} between rows in Y. "
        + (
            "Hexagons use nearest centers on a staggered lattice scaled to the data."
            if hexagons
            else "Internal boundaries belong to the higher bin. Maximum edges are included."
        )
    )
    if unit == "percent":
        a.note("Percentages refer to all complete coordinates before the minimum-count filter.")


@method(
    "color_scatter",
    "Color-mapped scatter",
    PLOTS,
    "features",
    "X, Y and a continuous value for color. Optionally add labels in the last column. Choose a palette and scale in Style.",
    [],
    3,
    4,
)
@method(
    "color_bubble",
    "Color-mapped bubbles",
    PLOTS,
    "features",
    "X, Y, nonnegative area, color value and optional label. Marker area is proportional to the third variable.",
    [],
    4,
    5,
)
@method(
    "color_3d",
    "Color-mapped 3D scatter",
    PLOTS,
    "features",
    "X, Y, Z, color value and optional label. Rotate the graph independently of the continuous color scale.",
    [],
    4,
    5,
)
def colored(a):
    n = 3 if a.key == "color_scatter" else 4
    cols = a.complete(text=[n] if a.k > n else [])
    xyz = a.key == "color_3d"
    require(len(cols[0]) <= (12000 if xyz else 50000), "Use up to 12,000 locations in 3D and 50,000 in 2D.")
    if a.key == "color_bubble":
        require(
            cols[2].min() >= 0 and cols[2].max() > 0, "Areas must be nonnegative and include a positive value."
        )
    opts = dict(labels=cols[-1]) if len(cols) > n else {}
    shape = {"color_scatter": "heatPoints", "color_bubble": "heatBubble", "color_3d": "colorXYZ"}[a.key]
    a.table("Locations", a.names, list(zip(*cols)))
    a.plot(
        a.meta["title"],
        *a.names[:2],
        [series(a.names[n - 1], shape, *cols[:n], **opts)],
        legend=False,
        **({"rowLabels": [a.names[2]]} if n == 4 else {}),
    )
