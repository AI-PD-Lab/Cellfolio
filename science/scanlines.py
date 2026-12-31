"""Calibrated path sampling for profiles, straightened strips and space-time images.

All paths use pixel-edge coordinates (center of the first pixel at 0.5).
Distances and normals live in physical coordinates. Frames, slices and sample
indices are zero-based in the structured interface and one-based in tables.
"""

from __future__ import annotations

import base64
import json
import re
import warnings
import numpy as np
from scipy import ndimage as ndi

from lumen.core.image import LumenImage, Calibration
from lumen.core.registry import op, OpResult, Param
from lumen.core.roi import is_line, line_points
from pixel_ops import choice, count, number, check
from core import finite, integer, require, series

FOLDER = "Analyze/Line scans"
MAX_LINE = 8192
MAX_BAND = 750000
MAX_SCAN = 2_500_000
MAX_WORK = 55_000_000
MAX_PLOT = 50000
PROFILE = ["Mean", "Maximum", "Minimum", "Median", "Sum", "Standard deviation"]
AXIS = ["Time", "Z slices"]
INTERP = ["Linear", "Nearest"]
CHANNELS = ["Current", "Visible", "All"]
SCAN_FIELDS = dict(
    profile="scan.profile samples one line at the current time and slice. scan.compare uses saved lines at the current time and slice. scan.straighten creates a float strip without changing the source.",
    scan="scan.kinetics creates a kymograph for measuring motion in time or across slices. scan.map opens a space-time or depth-distance image. Set includeScan to return the most recent matrix and tracks.",
    coords="Use roi type line or polyline. Pixel centers start at (0.5, 0.5). Channel, frame and slice positions start at zero. Time starts at zero and uses frame units if there is no interval. Z uses slice spacing.",
    grid="Along-path sampling uses equal calibrated intervals including both ends. The default pitch is the smaller pixel dimension. Transverse samples are one pitch apart. Zero width follows the ROI. Rotating a line also rotates its sampling band.",
    edges="Exclude samples outside the image and nonfinite intensities. Interpolation holds the boundary value to the pixel edge. Missing data are null in tables. Standard deviation is the population value across each band.",
    motion="traces is an array of up to 24 named paths. Each anchors list contains [absolute zero-based frame or slice index, fraction of path length] pairs in increasing frame order. Fractions are 0–1 in scan direction. Use mode Manual, Bright or Dark. Guided tracking holds all anchors fixed. Inspect results visually before interpreting slopes.",
    chart="Choose view Kymograph to keep pixel values on a plot with editable calibrated axes and vector traces. Up to 1,000,000 samples. Use ramp and stretch for the initial palette and contrast. The first series defines the extent of the matrix at pixel edges.",
    matrix="includeScan returns the last scan in scan.values, a base64 little-endian float32 array with shape [number of planes, samples] in row-major order. Missing entries are NaN. scan.centers maps columns back to original X and Y in pixels.",
    example={
        "op": "scan.kinetics",
        "roi": {"type": "line", "x1": 10.5, "y1": 20.5, "x2": 80.5, "y2": 20.5},
        "params": {
            "width": 3,
            "traces": [{"name": "Object 1", "mode": "Manual", "anchors": [[0, 0.2], [3, 0.55]]}],
        },
    },
)


def basic(strip=False):
    return [
        count(
            "width",
            "Band width",
            0,
            0,
            400,
            help="Number of transverse samples. Use 0 for the selection width.",
        ),
        number(
            "spacing",
            "Maximum step",
            0,
            0,
            1e12,
            help="Distance in calibrated units. Use 0 to follow the smaller pixel size.",
        ),
        *([] if strip else [choice("reduce", "Across width", PROFILE)]),
        choice("interpolation", "Sample pixels", INTERP),
        check("reverse", "Reverse path"),
    ]


def channel():
    return choice("channels", "Channels", CHANNELS)


def along():
    return [
        choice("axis", "Scan across", AXIS),
        count("first", "First plane", 1, 1, 4096, help="Count frames or slices starting at one."),
        count("last", "Last plane", 0, 0, 4096, help="Use 0 for the last frame or slice."),
        count("every", "Every Nth plane", 1, 1, 4096),
    ]


def channel_ids(img, which):
    if which == "Current":
        return [img.display.c]
    channels = [i for i, c in enumerate(img.display.channels) if which == "All" or c.visible]
    require(channels, "Show at least one channel.")
    return channels


def channel_label(img, c):
    name = img.display.channels[c].name.strip()
    return f"C{c + 1}" if not name or name == f"C{c + 1}" else f"C{c + 1} · {name[:72]}"


def unit_scale(img):
    c = img.calibration
    factors = np.array([c.pixel_width, c.pixel_height], dtype=float)
    require(
        np.isfinite(factors).all() and np.min(factors) >= 1e-15 and np.max(factors) <= 1e12,
        "Check the pixel calibration.",
    )
    return factors


def points_of(img, roi, reverse=False):
    require(is_line(roi), "Draw a line or polyline on the source first.")
    points = np.array(line_points(roi), float)
    require(
        2 <= len(points) <= 12000 and np.all((points >= 0) & (points <= [img.width, img.height])),
        "Use a line inside the active image.",
    )
    if reverse:
        points = points[::-1]
    keep = np.r_[True, np.any(np.diff(points, axis=0) != 0, axis=1)]
    points = points[keep]
    require(len(points) > 1, "Choose a path with distinct positions.")
    return points


class PathGrid:
    """Resample each path uniformly before sampling the image, including anisotropic voxels."""

    def __init__(self, img, roi, *, width=0, spacing=0, interpolation="Linear", reverse=False, reduce="Mean"):
        self.unit = img.calibration.unit or "pixel"
        self.scale = unit_scale(img)
        self.pitch = float(self.scale.min())
        self.reducer = reduce
        self.linear = interpolation == "Linear"
        points = points_of(img, roi, reverse)
        deltas = np.diff(points, axis=0) * self.scale
        length = np.hypot(*deltas.T)
        require(np.isfinite(length).all() and np.all(length > 0), "Check path segment lengths.")
        self.vertices = points
        self.boundaries = np.r_[0, np.cumsum(length)]
        self.length = float(self.boundaries[-1])
        require(np.all(np.diff(self.boundaries) > 0), "Remove very short or repeated segments.")
        requested = spacing or self.pitch
        require(
            np.isfinite(requested)
            and requested > 0
            and requested * float(MAX_LINE - 1) >= self.length * (1 - 1e-12),
            f"Increase the step to at least {self.length / (MAX_LINE - 1):.5g} {self.unit} or shorten the line.",
        )
        intervals = max(1, int(np.ceil(self.length / requested - 1e-10)))
        self.n = intervals + 1
        self.step = self.length / intervals
        self.x = np.linspace(0, self.length, self.n)
        self.width = width or max(1, int(round(roi.get("width", 1))))
        require(
            1 <= self.width <= 400 and self.n * self.width <= MAX_BAND,
            "Reduce the path width or increase the sampling step.",
        )
        self.centers = self.xy(self.x)
        idx = np.clip(np.searchsorted(self.boundaries, self.x, side="right") - 1, 0, len(deltas) - 1)
        direction = deltas / length[:, None]
        tangents = direction[idx].copy()
        # At a corner both segments contribute their unit direction. At a
        # complete reversal, keep the outgoing normal instead of dividing by zero.
        corner = (idx > 0) & np.isclose(self.x, self.boundaries[idx], rtol=0, atol=self.length * 1e-13)
        if corner.any():
            mix = tangents[corner] + direction[idx[corner] - 1]
            norm = np.hypot(*mix.T)
            valid = norm > 1e-7
            tangents[np.flatnonzero(corner)[valid]] = mix[valid] / norm[valid, None]
        offsets = self.pitch * (np.arange(self.width) - (self.width - 1) / 2)
        normals = np.column_stack((-tangents[:, 1], tangents[:, 0]))
        self.normal = normals / self.scale
        positions = self.centers[None, :, :] + offsets[:, None, None] * self.normal[None, :, :]
        self.valid = np.all((positions >= -1e-9) & (positions <= [img.width + 1e-9, img.height + 1e-9]), axis=2)
        # Input points on the outer half pixel belong to the edge pixel.
        self.coord = np.ascontiguousarray((positions[:, :, [1, 0]] - 0.5).transpose(2, 0, 1))
        self.per_plane = self.width * self.n

    def xy(self, distance):
        return np.stack([np.interp(distance, self.boundaries, v) for v in self.vertices.T], axis=-1)

    def strip(self, plane):
        values = ndi.map_coordinates(
            plane, self.coord, output=np.float64, order=int(self.linear), mode="nearest", prefilter=False
        )
        if self.linear and plane.dtype.kind == "f" and not np.isfinite(values).all():
            # A NaN neighbor with exactly zero interpolation weight must
            # never erase a measured pixel at an integer sample location.
            bad = ~np.isfinite(values)
            y, x = self.coord[:, bad]
            y, x = np.clip(y, 0, plane.shape[0] - 1), np.clip(x, 0, plane.shape[1] - 1)
            i, j = np.floor(y).astype(int), np.floor(x).astype(int)
            a, b = y - i, x - j
            acc = np.zeros_like(x)
            for ii, w in ((i, 1 - a), (np.minimum(i + 1, plane.shape[0] - 1), a)):
                for jj, v in ((j, 1 - b), (np.minimum(j + 1, plane.shape[1] - 1), b)):
                    factor = w * v
                    used = factor > 0
                    acc[used] += plane[ii[used], jj[used]] * factor[used]
            values[bad] = acc
        values[~self.valid | ~np.isfinite(values)] = np.nan
        return values

    def profile(self, plane):
        block = self.strip(plane)
        mask = np.isfinite(block)
        present = mask.sum(axis=0)
        if self.width == 1 and self.reducer != "Standard deviation":
            return block[0], present
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)
            reducer = {
                "Mean": np.nanmean,
                "Sum": np.nansum,
                "Minimum": np.nanmin,
                "Maximum": np.nanmax,
                "Median": np.nanmedian,
                "Standard deviation": np.nanstd,
            }[self.reducer]
            values = reducer(block, axis=0)
        values[present == 0] = np.nan
        return values, present

    def info(self):
        return dict(
            samples=self.n,
            length=self.length,
            step=self.step,
            unit=self.unit,
            width=self.width,
            pitch=self.pitch,
            centers=self.centers.tolist(),
            start=self.vertices[0].tolist(),
            end=self.vertices[-1].tolist(),
            edges=[
                (self.centers + sign * self.normal * (self.width * self.pitch / 2)).tolist() for sign in (-1, 1)
            ],
            reducer=self.reducer,
            clipped=int((~self.valid).sum()),
        )


def data_table(name, headers, rows):
    return {"name": name, "columns": headers, "rows": rows}


def plot_segments(title, xlabel, ylabel, curves):
    """Missing samples split lines. A new segment retains the original paint."""
    marks = []
    for i, (name, x, y) in enumerate(curves):
        ok = np.isfinite(y)
        bounds = np.flatnonzero(np.diff(np.r_[False, ok, False].astype(int))).reshape(-1, 2)
        for j, (a, b) in enumerate(bounds):
            require(len(marks) < 384, "Too many gaps. Change the path or choose fewer series.")
            marks.append(
                series(name, "line" if b - a > 1 else "points", x[a:b], y[a:b], paint=i, continueSeries=j > 0)
            )
    require(marks, "The selection contains no finite measurements.")
    return dict(title=title, x=xlabel, y=ylabel, series=marks, legend=len(curves) > 1)


def pack(grid, values, **extra):
    return dict(**grid.info(), **extra, _matrix=values)


def public_scan(record):
    if record.get("_matrix") is None:
        return record
    out = {k: v for k, v in record.items() if k != "_matrix"}
    vals = record["_matrix"]
    require(
        not np.any(np.abs(vals[np.isfinite(vals)]) > np.finfo("f").max),
        "Intensity is too large for a 32-bit preview.",
    )
    out.update(
        rows=vals.shape[0],
        values=base64.b64encode(np.ascontiguousarray(vals, dtype="<f4").tobytes()).decode("ascii"),
    )
    return out


@op(
    "scan.profile",
    "Line profiles by channel",
    FOLDER,
    kind="analysis",
    roi_aware=False,
    requires_roi="line",
    params=[channel(), *basic()],
    keywords=["profile plot", "curve", "line scan", "multichannel", "intensity", "width"],
)
def profile(ctx, channels, **options):
    """Sample a line or polyline at equal physical distances. Compare channels with one position table, using calibrated normal offsets across the band."""
    img = ctx.img
    grid = PathGrid(img, ctx.roi, **options)
    ids = channel_ids(img, channels)
    require(len(ids) <= 32 and grid.n * len(ids) <= MAX_PLOT, "Use fewer channels or a larger step.")
    labels = [channel_label(img, i) for i in ids]
    values, counts = map(
        np.asarray, zip(*(grid.profile(img.data[img.display.t, img.display.z, i]) for i in ids))
    )
    xlabel = f"Distance ({grid.unit})"
    plot = plot_segments(
        "Line profiles",
        xlabel,
        grid.reducer + " intensity",
        [(label, grid.x, v) for label, v in zip(labels, values)],
    )
    headers = [xlabel, "X (px)", "Y (px)", *labels, *["Samples · " + name for name in labels]]
    rows = np.column_stack((grid.x, grid.centers, values.T, counts.T))
    return OpResult(
        table=data_table("Line profiles", headers, rows.tolist()),
        plot=dict(trajectory=plot, scan=pack(grid, values, kind="profile", labels=labels, channels=ids)),
        message=f"{grid.n} distances · {grid.step:.5g} {grid.unit} apart · {len(ids)} channels.",
    )


@op(
    "scan.compare",
    "Compare saved line profiles",
    FOLDER,
    kind="analysis",
    roi_aware=False,
    params=[
        Param(
            "indices",
            "string",
            "",
            "Saved lines",
            help="All saved lines, or selected region numbers starting at one, separated by commas.",
        ),
        choice("distance", "Horizontal axis", ["Calibrated", "Percent of length"]),
        choice("normalize", "Intensity", ["Raw", "Range 0–1", "Subtract start"]),
        *basic(),
    ],
    keywords=["ROI manager", "multi plot", "profile plot", "curves", "line widths"],
)
def compare(ctx, indices, distance, normalize, **options):
    """Plot saved lines on the current plane in physical units or as a fraction of each line's length. Each line uses its own path and name."""
    img = ctx.img
    saved = ctx.session.roi_manager.rois
    if indices.strip():
        require(
            re.fullmatch(r"\s*\d{1,5}(\s*,\s*\d{1,5})*\s*", indices), "List saved lines by number, such as 1,3."
        )
        ids = [int(v) - 1 for v in indices.split(",")]
        require(
            len(set(ids)) == len(ids) and all(0 <= i < len(saved) and is_line(saved[i]) for i in ids),
            "Choose unique saved line or polyline numbers.",
        )
    else:
        ids = [i for i, r in enumerate(saved) if is_line(r)]
    require(1 <= len(ids) <= 32, "Save one to 32 lines in Regions or choose fewer lines.")
    percent = distance == "Percent of length"
    unit = img.calibration.unit or "pixel"
    curves, rows = [], []
    for i in ids:
        roi = saved[i]
        grid = PathGrid(img, roi, **options)
        require(len(rows) + grid.n <= MAX_PLOT, "Increase the step size or use fewer paths.")
        values, samples = grid.profile(img.current_plane())
        valid = np.isfinite(values)
        require(valid.any(), f"No measurements for saved line {i + 1}.")
        signal = values.copy()
        if normalize == "Range 0–1":
            lo, hi = np.nanmin(values), np.nanmax(values)
            require(hi > lo, f"Line {i + 1} is constant. Choose raw intensity.")
            signal = (values - lo) / (hi - lo)
        if normalize == "Subtract start":
            require(valid[0], "The start of a line is missing.")
            signal -= values[0]
        label = f"{i + 1} · {roi.get('name') or 'Line'}"
        fraction = 100 * grid.x / grid.length
        curves.append((label, fraction if percent else grid.x, signal))
        rows.extend(
            [label, *row]
            for row in np.column_stack((grid.x, fraction, grid.centers, values, signal, samples)).tolist()
        )
    xlabel = f"Distance ({unit})"
    return OpResult(
        table=data_table(
            "Compared profiles",
            ["Path", xlabel, "Progress (%)", "X (px)", "Y (px)", "Intensity", "Plotted", "Samples"],
            rows,
        ),
        plot={
            "trajectory": plot_segments(
                "Compared profiles",
                "Progress (%)" if percent else xlabel,
                "Intensity" if normalize == "Raw" else normalize,
                curves,
            )
        },
    )


def time_points(img, axis, first, last, every):
    axis_t = axis == "Time"
    total = img.nt if axis_t else img.nz
    require(1 <= first <= (last or total) <= total, "Check the first and last plane of the scan.")
    ids = np.arange(first - 1, last or total, every, dtype=int)
    require(len(ids) >= 2, "Choose at least two frames or two slices along the scan axis.")
    cal = img.calibration
    step = cal.frame_interval if axis_t else cal.pixel_depth
    unit = cal.time_unit if axis_t else cal.unit
    if axis_t and not step:
        step, unit = 1, "frame"
    unit = unit or ("frame" if axis_t else "slice")
    require(np.isfinite(step) and step > 0, "Check the frame interval or Z calibration.")
    return ids, ids * step, unit, ("Time" if axis_t else "Z") + f" ({unit})"


def scan_plane(img, axis, ids, c, grid):
    d = img.display
    require(
        len(ids) * grid.n <= MAX_SCAN and len(ids) * grid.per_plane <= MAX_WORK,
        "Reduce the number of planes, use a narrower path or increase the sampling step.",
    )
    vals = np.empty((len(ids), grid.n), float)
    for i, k in enumerate(ids):
        plane = img.data[k, d.z, c] if axis == "Time" else img.data[d.t, k, c]
        vals[i] = grid.profile(plane)[0]
    require(np.isfinite(vals).any(), "No finite samples fell inside the image. Change the path or width.")
    return vals


def sample_row(data, idx):
    # A missing pixel with zero weight does not invalidate its neighbor.
    rows = np.arange(len(idx))
    i = np.floor(idx).astype(int)
    a = data[rows, i]
    b = data[rows, np.minimum(i + 1, data.shape[1] - 1)]
    f = idx - i
    return np.where(f == 0, a, a * (1 - f) + b * f)


MODES = ["Manual", "Bright", "Dark"]
VIEWS = ["Distance", "Displacement", "Signed rate", "Intensity", "Kymograph"]
COLORS = ["#6845c2", "#087f81", "#bc4865", "#1c62b4", "#bf6c09", "#47702e", "#8d5b97", "#326574"]


def refine(matrix, rows, expected, radius, regularity, dark):
    """Shortest path over signed offsets within each anchor interval.

    Candidate columns lie close to the manually drawn line. Each frame has
    independent intensity scaling within its search window. The transition cost
    favors a continuous offset from that line. Fixed endpoints remain exact.
    """
    if len(rows) < 3:
        return expected
    n = matrix.shape[1]
    slots = np.arange(-radius, radius + 1)
    centers = np.floor(expected + 0.5).astype(int)
    candidate = centers[:, None] + slots[None, :]
    diff = candidate - expected[:, None]
    legal = (candidate >= 0) & (candidate < n) & (np.abs(diff) <= radius + 1e-10)
    legal[[0, -1]] = slots == 0
    values = matrix[rows[:, None], np.clip(candidate, 0, n - 1)]
    inside = legal & np.isfinite(values)
    require(
        np.all(inside[1:-1].any(axis=1)),
        "Guided tracking crossed a missing row. Add a manual trace or shorten it.",
    )
    lower = np.min(np.where(inside, values, np.inf), axis=1, keepdims=True)
    upper = np.max(np.where(inside, values, -np.inf), axis=1, keepdims=True)
    lower[[0, -1]], upper[[0, -1]] = 0.0, 1.0
    span = upper - lower
    cost = np.divide(
        (values - lower if dark else upper - values), span, out=np.zeros_like(values), where=span > 0
    )
    cost += 0.07 * (diff / radius) ** 2
    cost[~inside] = np.inf
    cost[[0, -1], radius] = 0
    diff[[0, -1], radius] = 0
    previous = cost[0]
    back = np.empty(candidate.shape, np.int16)
    for t in range(1, len(rows)):
        penalty = (diff[t - 1, :, None] - diff[t, None, :]) ** 2 * (0.075 * regularity)
        score = previous[:, None] + penalty
        picks = score.argmin(axis=0)
        back[t] = picks
        previous = score[picks, np.arange(len(slots))] + cost[t]
    chosen = np.empty(len(rows), int)
    chosen[-1] = radius
    for t in range(len(rows) - 1, 0, -1):
        chosen[t - 1] = back[t, chosen[t]]
    found = candidate[np.arange(len(rows)), chosen].astype(float)
    found[0], found[-1] = expected[0], expected[-1]
    # Sub-sample interpolation only on an isolated local extremum.
    use = np.flatnonzero(
        (found > 0) & (found < n - 1) & (np.arange(len(rows)) > 0) & (np.arange(len(rows)) < len(rows) - 1)
    )
    loc = found[use].astype(int)
    a, b, c = matrix[rows[use, None], loc[:, None] + np.arange(-1, 2)].T
    denom = a + c - 2 * b
    turn = (a > b) & (c > b) if dark else (a < b) & (c < b)
    good = turn & np.isfinite(denom) & (denom != 0)
    delta = np.divide(0.5 * (a - c), denom, out=np.zeros_like(a), where=good)
    new = loc + np.clip(delta, -0.5, 0.5)
    found[use] = np.clip(new, expected[use] - radius, expected[use] + radius)
    return found


def tracks_of(spec, ids, n, radius):
    try:
        paths = json.loads(spec.strip() or "[]") if isinstance(spec, str) else spec
    except (ValueError, TypeError, RecursionError):
        raise ValueError("Check the list of traces and anchors.") from None
    require(isinstance(paths, list) and len(paths) <= 24, "Use up to 24 traces.")
    lookup = {int(k): i for i, k in enumerate(ids)}
    names = set()
    work = total = 0
    for j, item in enumerate(paths):
        require(
            isinstance(item, dict) and set(item) <= {"anchors", "name", "mode", "color"},
            "Each trace uses anchors and optional name, mode or color.",
        )
        name = item.get("name", f"Trace {j + 1}")
        require(
            isinstance(name, str) and 1 <= len(name.strip()) <= 60 and name.strip() not in names,
            "Give traces distinct names of up to 60 characters.",
        )
        name = name.strip()
        names.add(name)
        mode = item.get("mode", "Manual")
        require(mode in MODES, "Choose Manual, Bright or Dark tracking.")
        color = item.get("color", COLORS[j % len(COLORS)])
        require(
            isinstance(color, str) and re.fullmatch(r"#[A-Fa-f0-9]{6}", color), "Use a six-digit trace color."
        )
        anchors = item.get("anchors")
        require(
            isinstance(anchors, list) and 2 <= len(anchors) <= len(ids),
            "Place two or more anchors in different planes.",
        )
        steps, columns = [], []
        for p in anchors:
            require(isinstance(p, list) and len(p) == 2, "Supply each anchor as [plane, distance fraction].")
            k = integer(p[0], "plane index", 0, 4095)
            require(k in lookup, "An anchor falls outside the sampled frames or slices. Adjust the scan range.")
            index = lookup[k]
            require(not steps or index > steps[-1], "Order anchors by increasing frame or slice index.")
            steps.append(index)
            columns.append(finite(p[1], "distance fraction", 0, 1) * (n - 1))
        count = steps[-1] - steps[0] + 1
        total += count
        if mode != "Manual":
            work += count * (2 * radius + 1) ** 2
        require(
            total <= 45000 and work <= 55_000_000, "Reduce the length, number or search radius of the traces."
        )
        yield name, mode, color, np.asarray(steps), np.asarray(columns)


def analyze_tracks(grid, values, ids, coord, unit, label, params):
    axis = params["axis"]
    t = axis == "Time"
    span = "Time" if t else "Depth"
    rate = "Velocity" if t else "Slope"
    plane = "Frame" if t else "Slice"
    spatial = grid.unit
    r = f"{spatial}/{unit}"
    step_fields = [
        "Trace",
        plane,
        label,
        f"Distance ({spatial})",
        "X (px)",
        "Y (px)",
        f"Displacement ({spatial})",
        f"Step ({spatial})",
        f"{rate} ({r})",
        f"Absolute {rate.lower()} ({r})",
        "Intensity",
        "Anchor",
    ]
    summary_fields = [
        "Trace",
        "Mode",
        "Planes",
        f"Start ({unit})",
        f"Stop ({unit})",
        f"{span} span ({unit})",
        f"Displacement ({spatial})",
        f"Traveled ({spatial})",
        f"Net {rate.lower()} ({r})",
        f"Mean absolute {rate.lower()} ({r})",
        f"Linear slope ({r})",
        "R²",
        "Mean intensity",
    ]
    step_rows, totals, curves, colors, tracks = [], [], [], [], []
    view = params["view"]
    paths = tracks_of(params["traces"], ids, grid.n, params["search"])
    for name, mode, color, steps, columns in paths:
        rows = np.arange(steps[0], steps[-1] + 1)
        u = coord[rows]
        pos = np.interp(rows, steps, columns)
        if mode != "Manual":
            for a, b in zip(steps[:-1], steps[1:]):
                s = slice(a - steps[0], b - steps[0] + 1)
                pos[s] = refine(values, rows[s], pos[s], params["search"], params["regularity"], mode == "Dark")
        dist = pos * grid.step
        delta = dist - dist[0]
        xy = grid.xy(dist)
        y = sample_row(values[rows], pos)
        dif = np.diff(dist)
        velocity = dif / np.diff(u)
        elapsed = u[-1] - u[0]
        run = np.sum(np.abs(dif))
        du = u - u.mean()
        slope = np.dot(du, dist - dist.mean()) / np.dot(du, du)
        var = np.sum((dist - dist.mean()) ** 2)
        r2 = None if np.ptp(dist) == 0 else min(1.0, max(0.0, float(slope * slope * np.dot(du, du) / var)))
        anchor = np.isin(rows, steps)
        totals.append(
            [
                name,
                mode,
                len(u),
                u[0],
                u[-1],
                elapsed,
                delta[-1],
                run,
                delta[-1] / elapsed,
                run / elapsed,
                slope,
                r2,
                np.nanmean(y) if np.isfinite(y).any() else None,
            ]
        )
        for i, k in enumerate(rows):
            step_rows.append(
                [
                    name,
                    int(ids[k] + 1),
                    u[i],
                    dist[i],
                    *xy[i],
                    delta[i],
                    dif[i - 1] if i else None,
                    velocity[i - 1] if i else None,
                    abs(velocity[i - 1]) if i else None,
                    y[i],
                    bool(anchor[i]),
                ]
            )
        curves.append(
            (
                name,
                (u[1:] + u[:-1]) / 2 if view == "Signed rate" else u,
                {"Distance": dist, "Displacement": delta, "Signed rate": velocity, "Intensity": y}[view],
            )
        )
        colors.append(color)
        tracks.append(
            dict(
                name=name, color=color, mode=mode, rows=rows.tolist(), columns=pos.tolist(), summary=totals[-1]
            )
        )
    report = {}
    plot = None
    if curves:
        ylabel = {
            "Distance": f"Distance ({spatial})",
            "Displacement": f"Displacement ({spatial})",
            "Signed rate": f"{rate} ({r})",
            "Intensity": "Intensity",
        }[view]
        plot = plot_segments("Motion along path" if t else "Position along path", label, ylabel, curves)
        plot["colors"] = colors
        report = {
            "Trace summary": data_table("Trace summary", summary_fields, totals),
            "Trace measurements": data_table("Trace measurements", step_fields, step_rows),
        }
    return tracks, plot, report, summary_fields


def map_graph(grid, values, coord, label, tracks, ramp, stretch, channel):
    """Preserve the quantitative grid behind editable, calibrated vector axes."""
    require(values.size <= 1_000_000, "Use a wider step or fewer frames for a graph up to a million samples.")
    values = np.asarray(values, dtype="<f4")
    selected = values[np.isfinite(values)]
    require(len(selected), "No finite values are available for this map.")
    low, high = map(float, (selected.min(), selected.max()))
    if stretch:
        # Match the interactive preview. Never alter the stored values.
        flat = values.ravel()
        picks = flat[:: max(1, len(flat) // 30000)]
        picks = np.sort(picks[np.isfinite(picks)])
        if len(picks):
            a, b = map(float, (picks[int(len(picks) * 0.008)], picks[int(len(picks) * 0.998)]))
            if b > a:
                low, high = a, b
    if low == high:
        margin = max(1, abs(low)) * 0.01
        low -= margin
        high += margin
    dy = (coord[1] - coord[0]) / 2
    dx = grid.step / 2
    xlo, xhi, ylo, yhi = -dx, grid.length + dx, coord[0] - dy, coord[-1] + dy
    curves = [series("Intensity", "raster", [xlo, xhi], [ylo, yhi])]
    for t in tracks:
        curves.append(series(t["name"], "line", np.asarray(t["columns"]) * grid.step, coord[t["rows"]]))
    return dict(
        title="Kymograph · " + channel,
        x=f"Distance ({grid.unit})",
        y=label,
        series=curves,
        invertY=True,
        bounds=[xlo, xhi, ylo, yhi],
        domain=[low, high],
        legend=len(tracks) > 1,
        colors=["#182C4D", *[t["color"] for t in tracks]],
        raster=dict(
            width=grid.n,
            height=len(coord),
            values=base64.b64encode(values.tobytes()).decode("ascii"),
            ramp={"Night": "night", "Ember": "ember", "Gray": "mono", "Invert": "negative"}[ramp],
        ),
    )


def scan_info(img, axis, first, last, every, options, c):
    ids, coord, unit, label = time_points(img, axis, first, last, every)
    grid = PathGrid(img, options.pop("roi"), **options)
    return grid, ids, coord, unit, label, scan_plane(img, axis, ids, c, grid)


@op(
    "scan.kinetics",
    "Measure kymograph paths",
    FOLDER,
    kind="analysis",
    roi_aware=False,
    requires_roi="line",
    params=[
        *along(),
        *basic(),
        Param(
            "traces",
            "text",
            "[]",
            "Traces",
            help='List of traces, for example [{"name":"A","anchors":[[0,0.2],[1,0.6]]}]. Use zero-based frame or slice, then distance fraction.',
        ),
        count(
            "search",
            "Search radius (samples)",
            8,
            1,
            64,
            help="Bright or Dark follows a feature within this distance of your guide line.",
        ),
        number(
            "regularity", "Continuity", 1, 0, 20, help="Higher values favor smaller changes from your guide."
        ),
        choice("view", "Plot traces as", VIEWS),
        choice("ramp", "Map palette", ["Night", "Ember", "Gray", "Invert"]),
        check("stretch", "Stretch map contrast", True),
        check(
            "matrix",
            "Include intensity table",
            help="Report one column per sampled frame or slice. Up to 255 columns of measurements.",
        ),
    ],
    keywords=[
        "kymograph",
        "kymo",
        "space time",
        "velocity",
        "speed",
        "time lapse",
        "line scan",
        "trace",
        "slope",
    ],
)
def kinetics(ctx, axis, first, last, every, traces, search, regularity, view, matrix, ramp, stretch, **options):
    """Measure intensity along a line over time or depth. Draw manual paths or guide bright and dark feature tracking. Time slopes are signed velocities along the path. Depth slopes compare two spatial axes."""
    img = ctx.img
    c = img.display.c
    grid, ids, coord, unit, label, values = scan_info(
        img, axis, first, last, every, {**options, "roi": ctx.roi}, c
    )
    params = dict(
        axis=axis,
        traces=traces,
        search=search,
        regularity=regularity,
        view="Distance" if view == "Kymograph" else view,
    )
    tracks, plot, tables, summary_fields = analyze_tracks(grid, values, ids, coord, unit, label, params)
    rows = []
    for i, y in enumerate(values):
        good = np.isfinite(y)
        if good.any():
            peak = int(np.nanargmax(y))
            rows.append(
                [ids[i] + 1, coord[i], np.sum(good), np.nanmean(y), np.nanmin(y), y[peak], grid.x[peak]]
            )
        else:
            rows.append([ids[i] + 1, coord[i], 0, None, None, None, None])
    table = data_table(
        "Path over " + ("time" if axis == "Time" else "depth"),
        [
            "Frame" if axis == "Time" else "Slice",
            label,
            "Samples",
            "Mean",
            "Minimum",
            "Maximum",
            f"First maximum ({grid.unit})",
        ],
        rows,
    )
    tables[table["name"]] = table
    if view == "Kymograph":
        plot = map_graph(grid, values, coord, label, tracks, ramp, stretch, channel_label(img, c))
    if not plot:
        plot = plot_segments(
            table["name"],
            label,
            "Mean intensity",
            [(channel_label(img, c), coord, np.asarray([row[3] for row in rows], float))],
        )
    if matrix:
        require(
            len(ids) <= 255 and grid.n * (len(ids) + 1) <= 400000,
            "Select fewer planes or fewer distances for an intensity worksheet.",
        )
        titles = [f"Distance ({grid.unit})"] + [f"{int(k + 1)} · {v:.7g} {unit}" for k, v in zip(ids, coord)]
        tables["Scan intensities"] = data_table(
            "Scan intensities", titles, np.column_stack([grid.x, values.T]).tolist()
        )
    ctx.session.tables.update(tables)
    scan = pack(
        grid,
        values,
        kind="kinetics",
        axis=axis,
        planes=ids.tolist(),
        positions=coord.tolist(),
        axisUnit=unit,
        axisLabel=label,
        channel=c,
        channelName=channel_label(img, c),
        tracks=tracks,
        summaryFields=summary_fields,
    )
    return OpResult(
        plot={"trajectory": plot, "scan": scan},
        message=f"{len(ids)} planes · {grid.n} distances · {len(tracks)} traces. "
        + (
            "Rates follow the direction of the selected path."
            if axis == "Time"
            else "Depth slopes are spatial ratios."
        ),
    )


@op(
    "scan.map",
    "Make a kymograph image",
    FOLDER,
    kind="analysis",
    roi_aware=False,
    requires_roi="line",
    params=[channel(), *along(), *basic(), check("transpose", "Put time or Z on the horizontal axis")],
    keywords=[
        "space time",
        "motion",
        "line scan",
        "kymograph",
        "track movement",
        "time lapse",
        "multichannel",
    ],
)
def make_map(ctx, channels, axis, first, last, every, transpose, **options):
    """Create a float32 distance-time or distance-depth image with one plane per selected channel. See Scan coordinates for the exact calibration of both axes. Intensity values are unscaled."""
    img = ctx.img
    chan = channel_ids(img, channels)
    ids, coord, unit, label = time_points(img, axis, first, last, every)
    grid = PathGrid(img, ctx.roi, **options)
    require(
        len(ids) * grid.n * len(chan) <= 12_000_000 and len(ids) * grid.per_plane * len(chan) <= MAX_WORK,
        "Choose fewer channels, a narrower path or fewer planes.",
    )
    planes = np.empty((len(chan), len(ids), grid.n), np.float32)
    for i, c in enumerate(chan):
        x = scan_plane(img, axis, ids, c, grid)
        require(not np.any(np.abs(x[np.isfinite(x)]) > np.finfo("f").max), "Intensity exceeds a 32-bit image.")
        planes[i] = x
    if transpose:
        planes = np.transpose(planes, (0, 2, 1))
    xlabel = f"Distance ({grid.unit})"
    meta = [[xlabel, 0, grid.step, grid.n], [label, coord[0], coord[1] - coord[0], len(ids)]]
    if transpose:
        meta.reverse()
    out = LumenImage(
        planes, name="Kymograph · " + img.name, axes="CYX", channel_names=[channel_label(img, i) for i in chan]
    )
    out.calibration = Calibration(value_unit=img.calibration.value_unit)
    # A length and a duration cannot share one spatial calibration.
    if axis == "Z slices" and unit == grid.unit:
        out.calibration = Calibration(
            pixel_width=meta[0][2], pixel_height=meta[1][2], unit=unit, value_unit=img.calibration.value_unit
        )
    for ch, c in zip(out.display.channels, chan):
        ch.lut = img.display.channels[c].lut
    units = (unit, grid.unit) if transpose else (grid.unit, unit)
    out.metadata["scan_axes"] = {
        axis_name: dict(label=v[0], start=v[1], step=v[2], count=v[3], unit=axis_unit)
        for axis_name, v, axis_unit in zip(("x", "y"), meta, units)
    }
    out.display.mode = img.display.mode
    out.display.c = chan.index(img.display.c) if img.display.c in chan else 0
    return OpResult(
        new_images=[out],
        clear_roi=True,
        table=data_table(
            "Scan coordinates",
            ["Axis", "Quantity", "Start", "Step", "Samples"],
            [[axis_id, *v] for axis_id, v in zip("XY", meta)],
        ),
        message=f"X · {meta[0][0]}. Y · {meta[1][0]}. See Scan coordinates for origin and spacing on each axis.",
    )


@op(
    "scan.straighten",
    "Straighten a calibrated strip",
    FOLDER,
    kind="analysis",
    roi_aware=False,
    requires_roi="line",
    params=[channel(), *basic(strip=True), choice("planes", "Planes", ["Current", "Whole stack"])],
    keywords=["reslice", "resample", "curve", "straighten", "strip", "kymograph"],
)
def straighten(ctx, channels, planes, **options):
    """Resample an image or hyperstack on an equally spaced path grid. The new image uses calibrated sampling across and along the selection. Samples beyond the source are missing."""
    img = ctx.img
    grid = PathGrid(img, ctx.roi, **options)
    chan = channel_ids(img, channels)
    whole = planes == "Whole stack"
    times = range(img.nt) if whole else [img.display.t]
    slices = range(img.nz) if whole else [img.display.z]
    n = len(times) * len(slices) * len(chan) * grid.per_plane
    require(n <= 16_000_000, "Choose a smaller band or fewer planes for straightening.")
    data = np.empty((len(times), len(slices), len(chan), grid.width, grid.n), np.float32)
    for i, t in enumerate(times):
        for j, z in enumerate(slices):
            for k, c in enumerate(chan):
                y = grid.strip(img.data[t, z, c])
                require(
                    not np.any(np.abs(y[np.isfinite(y)]) > np.finfo("f").max),
                    "Intensity exceeds a 32-bit image.",
                )
                data[i, j, k] = y
    require(np.isfinite(data).any(), "Choose a strip intersecting the source image.")
    out = LumenImage(
        data, name="Strip · " + img.name, axes="TZCYX", channel_names=[channel_label(img, i) for i in chan]
    )
    cal = img.calibration.to_dict()
    cal.update(pixel_width=grid.step, pixel_height=grid.pitch)
    out.calibration = Calibration(**cal)
    for ch, c in zip(out.display.channels, chan):
        ch.lut = img.display.channels[c].lut
    out.display.mode = img.display.mode
    out.display.c = chan.index(img.display.c) if img.display.c in chan else 0
    if whole:
        out.display.t, out.display.z = img.display.t, img.display.z
    return OpResult(
        new_images=[out],
        clear_roi=True,
        message=f"{grid.n} samples · {grid.step:.5g} by {grid.pitch:.5g} {grid.unit} per pixel. Missing values are outside the source or nonfinite.",
    )


def moving_peaks():
    """Two independent synthetic signals with known opposite velocities.

    Each frame advances 5 and -3 pixels along X. The center positions follow
    a shared curved guide. The Y component therefore varies with position.
    """
    centers = np.arange(288, dtype=np.float32) + 0.5
    x = centers[None, :]
    y = np.arange(144, dtype=np.float32)[:, None] + 0.5

    def axis(p):
        return 68 + 14 * np.sin((p - 30) * 0.022)

    rng = np.random.default_rng(1281)
    data = np.empty((45, 1, 2, 144, 288), np.uint16)
    base = np.exp(-0.5 * ((y - axis(x)) / 2.2) ** 2)
    for c in range(2):
        background = 1050 + 270 * base + 310 * np.sin((x + y * 1.5) * 0.045) ** 2 + 150 * np.sin(y / 3) ** 2
        for t in range(45):
            signal = background + base * (4200 if c == 0 else 2100)
            for x0, a, width in (
                [(28.5 + 5 * t, 39000, 3.8), (177.5 + 1.15 * t, 17200, 3)]
                if c == 0
                else [(239.5 - 3 * t, 45500, 4.2), (108.5 - 0.85 * t, 15500, 2.4)]
            ):
                signal = signal + a * np.exp(-0.5 * ((x - x0) ** 2 + (y - axis(x0)) ** 2) / width**2)
            signal += rng.normal(0, 440, (144, 288))
            data[t, 0, c] = np.clip(signal, 0, 65535)
    img = LumenImage(
        data,
        name="Motion along a path · simulated",
        axes="TZCYX",
        calibration=Calibration(
            pixel_width=0.2, pixel_height=0.2, unit="µm", frame_interval=0.5, time_unit="s"
        ),
        channel_names=["Forward", "Reverse"],
    )
    for ch, lut in zip(img.display.channels, ["Cyan", "Magenta"]):
        ch.lut = lut
        ch.min = 500
        ch.max = 41000
    return img
