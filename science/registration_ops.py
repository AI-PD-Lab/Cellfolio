"""Image registration on explicitly supplied image sets, no directory, plugin or file commands."""

from __future__ import annotations

import math
import re
import numpy as np
from lumen.core.ops import registration as basic, stitching_extra as tiles, registration_bspline as spline
from lumen.core.registry import op, OpResult, Param
from core import integer, finite, require
from pixel_ops import choice, check, number, count, labels
from image_files import check_size, MAX_SAMPLES, MAX_BATCH_BYTES

CATEGORY = "Registration/Mosaics"
SPLINE = "Registration/B-spline"
KEY = "cellfolio_tile_configuration"
REGISTRATION = ("warp", "warp_inverse", "warp_raw", "tile_config")
ORDERED = choice("order", "Acquisition order", basic.ORDERS)
TILE_LIST = Param(
    "images",
    "string",
    "",
    "Tile numbers",
    help="All open images by default. To reorder, enter image numbers like 2,1,4,3.",
)
GRID = [
    count("across", "Columns", 2, 1, 24),
    ORDERED,
    number("overlap_x", "X overlap (%)", 10, 0, 95),
    number("overlap_y", "Y overlap (%)", 10, 0, 95),
]
POSITIONS = Param(
    "positions",
    "text",
    "",
    "Tile positions",
    help="One X,Y or X,Y,Z per line in pixels. You can also paste Fiji TileConfiguration text.",
)
CHANNEL = count(
    "channel",
    "Registration channel",
    0,
    0,
    96,
    help="Average all channels with 0. Otherwise enter a channel number starting at 1.",
)
FUSION = choice("fusion", "Blend", tiles.FUSIONS)
PEAKS = count("check_peaks", "Correlation peaks", 5, 1, 32, advanced=True)
BASE = [
    FUSION,
    check("refine", "Refine with image overlap", True),
    check("subpixel", "Subpixel alignment", True),
    CHANNEL,
    choice("timelapse", "Time series", tiles.TIMELAPSE, advanced=True),
    number("correlation", "Minimum correlation", 0.3, -1, 1, advanced=True),
    number("relative", "Relative displacement limit", 2.5, 0, 100, advanced=True),
    number("absolute", "Absolute displacement limit", 3.5, 0, 1024, advanced=True),
    count("downsample", "Downsample for alignment", 1, 1, 16, advanced=True),
    PEAKS,
]
INTERPOLATION = choice("interpolation", "Interpolation", basic.INTERP)


def selection(ctx, images):
    opened = list(ctx.session.images.values())
    if images.strip():
        require(re.fullmatch(r"[,\s0-9]+", images), "Enter image numbers separated by commas.")
        indices = [
            integer(x, "Image number", 1, len(opened)) - 1 for x in re.split(r"[\s,]+", images.strip()) if x
        ]
        require(len(indices) == len(set(indices)), "Choose each tile only once.")
        opened = [opened[i] for i in indices]
    require(2 <= len(opened) <= 24, "Add at least two tiles. Choose up to 24 open images.")
    first = opened[0]
    for img in opened[1:]:
        require(
            img.nt == first.nt and img.nc == first.nc and img.nz == first.nz and img.rgb == first.rgb,
            "Use the same time, Z, color mode and channel counts for all tiles.",
        )
        require(img.dtype == first.dtype, "Convert all tiles to the same pixel type first.")
    a = first.calibration
    for img in opened[1:]:
        b = img.calibration
        same = a.unit == b.unit and np.allclose(
            [a.pixel_width, a.pixel_height], [b.pixel_width, b.pixel_height], rtol=1e-5, atol=0
        )
        if first.nz > 1:
            same &= math.isclose(a.pixel_depth, b.pixel_depth, rel_tol=1e-5)
        if first.nt > 1:
            same &= a.time_unit == b.time_unit and math.isclose(
                a.frame_interval, b.frame_interval, rel_tol=1e-5
            )
        require(
            same,
            "Match the calibration across source images, or resample them to the same spacing before stitching.",
        )
    return opened


def parse_positions(text, total):
    if not text.strip():
        return None
    rows = []
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#") or re.fullmatch(r"dim\s*=\s*[23]", line, flags=re.I):
            continue
        # The path in a Fiji tile configuration is a label, never a source.
        config = re.search(r";\s*\(([^()]+)\)\s*$", line)
        for part in [config.group(1)] if config else line.split(";"):
            if not part.strip():
                continue
            bits = re.split(r"[,\s]+", part.strip().strip("()").strip())
            require(len(bits) in (2, 3) and len(rows) < total, "Give each tile an X,Y or X,Y,Z position.")
            vals = [finite(v, "tile position", -1e6, 1e6) for v in bits]
            rows.append(vals + [0.0] * (3 - len(vals)))
    require(len(rows) == total, "Supply one position for each open tile in the selected order.")
    return np.array(rows, dtype=float)


def grid_positions(items, across, order, overlap_x, overlap_y):
    h, w = items[0].height, items[0].width
    require(all(i.width == w and i.height == h for i in items), "Choose matching tile dimensions for a grid.")
    require(len(items) % across == 0, "Choose a column count that divides the number of tiles.")
    points = []
    for i in range(len(items)):
        row, col = basic._grid_order(i, across, len(items) // across, order)
        points.append([col * w * (1 - overlap_x / 100), row * h * (1 - overlap_y / 100), 0.0])
    return np.asarray(points, dtype=float)


def format_points(points):
    if points is None:
        return ""
    return "\n".join(",".join(f"{n:.10g}" for n in p) for p in points)


def output_size(ctx, items, offsets, blend):
    # offsets are in Z,Y,X order, normalized to the smallest tile origin.
    require(
        np.isfinite(offsets).all() and np.max(np.abs(offsets)) <= 32768, "Check the separation between tiles."
    )
    d, h, w = np.max(
        np.floor(offsets).astype(int) + np.array([[v.nz, v.height, v.width] for v in items]), axis=0
    )
    c = items[0].nc * (len(items) if blend == "Overlay into composite" else 1)
    t = items[0].nt
    check_size(w, h, c, d, t)
    count = int(w) * int(h) * int(d) * int(c) * int(t)
    require(
        count + sum(a.data.size for a in ctx.session.images.values()) <= MAX_SAMPLES and count <= 34_000_000,
        "The assembled image is too large. Crop or downsample the tiles.",
    )
    if blend == "Median":
        require(count * len(items) <= 40_000_000, "Select fewer tiles or use Average blending.")
    return int(d), int(c), int(h), int(w)


def remember(ctx, result):
    report = result.table
    require(report is not None and report["rows"], "No connected tiles remain.")
    header = report["columns"]
    first = [r for r in report["rows"] if "Frame" not in header or r[header.index("Frame")] == 1]
    ctx.session.settings[KEY] = [
        dict(
            tile=int(r[0]),
            name=str(r[1]),
            position=[float(r[header.index(k)]) for k in ("X", "Y", "Z") if k in header],
        )
        for r in first
    ]
    return result


def mosaic(
    ctx,
    items,
    points,
    fusion,
    refine,
    channel,
    timelapse,
    subpixel,
    correlation,
    relative,
    absolute,
    downsample,
    check_peaks,
):
    if points is None:
        require(refine, "Provide positions or enable overlap registration.")
    if points is not None:
        z = points[:, 2]
        require(items[0].nz > 1 or np.ptp(z) == 0, "Use Z coordinates only for stacks.")
    require(channel <= items[0].nc, "Select a channel present in every tile.")
    multiple = timelapse == tiles.TIMELAPSE[1] and items[0].nt > 1
    total_pairs = len(items) * (len(items) - 1) // 2
    if refine:
        require(
            total_pairs * (items[0].nt if multiple else 1) <= 480,
            "Reduce the number of tile pairs or reuse the same positions across time.",
        )
        require(
            all(v.height * v.width * v.nz <= 12_000_000 for v in items),
            "Downsample the tiles before registration.",
        )
    # Request positions alone first, so surprising overlap estimates cannot
    # trigger an unbounded allocation before the result dimensions are known.
    result = tiles.stitch_collection(
        ctx,
        layout="Open images",
        images=",".join(v.id for v in items),
        positions=format_points(points),
        compute_overlap=refine,
        channel=channel,
        timelapse=timelapse,
        check_peaks=check_peaks,
        regression_threshold=correlation,
        max_avg_displacement=relative,
        abs_displacement=absolute,
        subpixel=subpixel,
        downsample=downsample,
        fusion="Do not fuse",
        output="Open image",
    )
    remember(ctx, result)
    if fusion == "Do not fuse":
        return result
    header = result.table["columns"]
    t = items[0].nt
    plans = []
    shapes = []
    for frame in range(t if multiple else 1):
        chosen = [r for r in result.table["rows"] if not multiple or r[header.index("Frame")] == frame + 1]
        ids = [int(r[0]) - 1 for r in chosen]
        require(ids, "A frame has no connected tiles.")
        actual = np.array(
            [[r[header.index(k)] if k in header else 0 for k in ("Z", "Y", "X")] for r in chosen], dtype=float
        )
        if not refine and points is not None:
            actual = points[ids, ::-1].copy()
            actual -= actual.min(0)
            if not subpixel:
                actual = np.rint(actual)
            actual = np.where(np.abs(actual - np.rint(actual)) < 1e-6, np.rint(actual), actual)
        current = [items[i] for i in ids]
        shapes.append(output_size(ctx, current, actual, fusion))
        plans.append((ids, actual))
    dims = tuple(np.max(shapes, axis=0))
    check_size(dims[3], dims[2], dims[1], dims[0], t)
    require(
        t * math.prod(dims) + sum(im.data.size for im in ctx.session.images.values()) <= MAX_SAMPLES
        and t * math.prod(dims) <= 34_000_000,
        "Assembled stack is too large.",
    )
    if multiple:
        require(
            fusion != "Overlay into composite" or all(p[0] == plans[0][0] for p in plans),
            "Some frames lost tiles. Choose another blend mode.",
        )
        assembled = np.zeros((t, *dims), dtype="f")
    for frame, (ids, actual) in enumerate(plans):
        data = [items[i].data[frame : frame + 1] if multiple else items[i].data for i in ids]
        shifted, masks = tiles._placed(data, list(actual), subpixel)
        fused = tiles.fuse_tiles(shifted, np.floor(actual).astype(int), fusion, ctx, masks=masks)
        if multiple:
            _, d, c, h, w = fused.shape
            assembled[frame, :d, :c, :h, :w] = fused[0]
        else:
            assembled = fused
    indices, original = plans[0]
    reference = items[indices[0]]
    res = tiles._finish_stitched(
        reference, assembled, fusion, "Stitched mosaic", original, list(range(len(indices)))
    )
    result.new_images = [res]
    result.message += f" · {res.width} × {res.height} · {fusion}"
    return result


@op(
    "registration.tile_grid",
    "Stitch a tile grid",
    CATEGORY,
    kind="analysis",
    roi_aware=False,
    keywords=["Fiji", "Lumen", "stitching", "positions", "grid", "overlap", "fuse", "snake", "tiles"],
    params=[TILE_LIST, *GRID, *BASE],
)
def grid(ctx, images, across, order, overlap_x, overlap_y, **kw):
    """Assemble open images in acquisition order. Turn off refinement to keep the specified grid. Blending and measurements use whole tiles."""
    items = selection(ctx, images)
    return mosaic(ctx, items, grid_positions(items, across, order, overlap_x, overlap_y), **kw)


@op(
    "registration.tile_collection",
    "Stitch by position or overlap",
    CATEGORY,
    kind="analysis",
    roi_aware=False,
    keywords=["Fiji", "Lumen", "stitching", "TileConfiguration", "mosaic", "overlap", "fuse", "tiles"],
    params=[TILE_LIST, POSITIONS, *BASE],
)
def collection(ctx, images, positions, **kw):
    """Find relative positions of supplied images, or read XY and XYZ coordinates from a pasted list. TileConfiguration filenames are ignored. Turn off refinement to use the exact positions."""
    items = selection(ctx, images)
    return mosaic(ctx, items, parse_positions(positions, len(items)), **kw)


@op(
    "registration.elastic_tiles",
    "Elastic tile montage",
    CATEGORY,
    kind="analysis",
    roi_aware=False,
    keywords=["Fiji", "Lumen", "montage", "alignment", "optical flow", "mesh", "grid", "stitching"],
    params=[
        TILE_LIST,
        choice("layout", "Initial alignment", ["Detect overlaps", "Grid", "Coordinates"]),
        *GRID,
        POSITIONS,
        CHANNEL,
        choice("method", "Local displacement", ["TV-L1", "ILK"]),
        INTERPOLATION,
        count("downscale", "Downsample", 2, 1, 16, advanced=True),
        number("smoothing", "Smoothing", 3, 0, 50, advanced=True),
        count("mesh_spacing", "Mesh spacing", 32, 12, 512, advanced=True),
        number("stiffness", "Stiffness", 1, 0.01, 100, advanced=True),
        number("min_correlation", "Minimum correlation", 0.3, 0, 1, advanced=True),
        number("max_displacement", "Maximum local shift", 20, 0.1, 80, advanced=True),
    ],
)
def elastic(ctx, images, layout, across, order, overlap_x, overlap_y, positions, channel, **settings):
    """Align overlapping tiles with optical flow and a deformable mesh. The alignment estimated on the middle Z plane of the first frame applies to all planes. Review displacements before using a montage."""
    items = selection(ctx, images)
    require(channel <= items[0].nc, "Select a channel present in every tile.")
    margin = math.ceil(settings["max_displacement"] * 3 + 4)
    h = sum(t.height for t in items) + margin * 2
    w = sum(t.width for t in items) + margin * 2
    require(
        len(items) <= 12 and h * w * items[0].nc * items[0].nz * items[0].nt < 36_000_000,
        "Choose fewer or smaller tiles for elastic stitching.",
    )
    require(
        sum(
            (math.ceil(t.height / settings["mesh_spacing"]) + 1)
            * (math.ceil(t.width / settings["mesh_spacing"]) + 1)
            for t in items
        )
        < 14000,
        "Increase mesh spacing or use fewer tiles.",
    )
    points = None
    if layout == "Grid":
        points = grid_positions(items, across, order, overlap_x, overlap_y)
    if layout == "Coordinates":
        points = parse_positions(positions, len(items))
        require(points is not None and np.ptp(points[:, 2]) == 0, "Provide XY positions for the whole stack.")
        require(
            np.ptp(points[:, 0]) <= w and np.ptp(points[:, 1]) <= h,
            "Use neighboring tiles with overlapping positions.",
        )
    result = tiles.elastic_montage(
        ctx,
        layout="Open images",
        images=",".join(v.id for v in items),
        positions=format_points(points),
        channel=channel,
        output="Open image",
        **settings,
    )
    return remember(ctx, result)


def safety(source, target_width, target_height):
    check_size(target_width, target_height, source.nc, source.nz, source.nt)
    require(
        min(source.width, source.height, target_width, target_height) >= 2,
        "Register images at least 2 × 2 pixels.",
    )
    require(
        max(source.width * source.height, target_width * target_height) <= 6_000_000,
        "Crop or downsample to at most six megapixels per plane before warping.",
    )


def pairs(text):
    if not text.strip():
        return ""
    require(len(text) < 12000, "Choose up to 512 landmark pairs.")
    rows = []
    for row in re.split(r"[;\n]", text.strip()):
        if not row.strip():
            continue
        point = re.split(r"[,\s]+", row.strip())
        require(len(point) == 2 and len(rows) < 512, "Give X,Y pairs on separate lines.")
        rows.append(",".join(str(finite(n, "landmark", -1e5, 1e5)) for n in point))
    return "; ".join(rows)


def spline_params():
    from copy import deepcopy
    from lumen.core.registry import REGISTRY

    source = {p.name: p for p in REGISTRY.get("registration.bunwarpj").params}
    keys = (
        "target",
        "mode",
        "source_landmarks",
        "target_landmarks",
        "interpolation",
        "output_field",
        "output_target",
        "initial_deformation",
        "final_deformation",
        "subsampling",
        "divergence_weight",
        "curl_weight",
        "landmark_weight",
        "image_weight",
        "consistency_weight",
        "stop_threshold",
        "max_iterations",
    )
    controls = []
    for i, k in enumerate(keys):
        p = deepcopy(source[k])
        p.advanced = i >= 7
        if k.endswith("_landmarks"):
            p.help = "X,Y pairs in pixels. Match the same points on each image in order."
        if k == "max_iterations":
            p.max = 400
        if k.endswith("_weight"):
            p.max = 10000
        controls.append(p)
    return controls


@op(
    "registration.spline_align",
    "B-spline registration",
    SPLINE,
    kind="analysis",
    roi_aware=False,
    keywords=["Fiji", "Lumen", "bUnwarpJ", "elastic", "landmarks", "transform", "non-rigid"],
    params=spline_params(),
)
def align(ctx, target, source_landmarks, target_landmarks, **params):
    """Warp the active source onto a target image. Use matching landmarks, image intensity or both. Retain the deformation in the recipe for inspection, export and reuse on another image."""
    require(target, "Choose a second image as the target.")
    img = ctx.img
    other = ctx.get_image(target)
    safety(img, other.width, other.height)
    if params["output_target"]:
        safety(other, img.width, img.height)
    require(
        len(source_landmarks.strip()) == 0 or len(target_landmarks.strip()) > 0,
        "Set corresponding landmarks on the target.",
    )
    return spline.bunwarpj(
        ctx,
        target=target,
        source_landmarks=pairs(source_landmarks),
        target_landmarks=pairs(target_landmarks),
        save_direct="",
        save_inverse="",
        store=True,
        **params,
    )


DIRECTION = choice("direction", "Mapping", ["Direct", "Inverse"])
TARGET = Param("target", "image", None, "Target size", help="Optional reference for the output pixel grid.")


def stored(ctx, direction="Direct"):
    state = ctx.session.settings.get(spline.BUNWARPJ_KEY) or {}
    tr = state.get(direction.lower())
    require(
        tr is not None,
        f"No {direction.lower()} transform in this recipe. Register images or import a transform first.",
    )
    return tr


def get_field(ctx, direction):
    tr = stored(ctx, direction)
    ux, uy = spline.transform_field(tr)
    require(np.isfinite(ux).all() and np.isfinite(uy).all(), "The deformation has nonfinite coordinates.")
    return ux, uy


@op(
    "registration.spline_warp",
    "Apply B-spline transform",
    SPLINE,
    kind="analysis",
    roi_aware=False,
    keywords=["bUnwarpJ", "Fiji", "reuse", "coordinates", "deformation", "warp"],
    params=[DIRECTION, TARGET, INTERPOLATION, check("invert", "Invert numerically")],
)
def warp(ctx, direction, target, interpolation, invert):
    """Apply a stored direct or inverse mapping to the active image. Select the input image above. Nearest sampling preserves segmentation labels."""
    tr = stored(ctx, direction)
    other = ctx.get_image(target) if target else None
    h, w = (other.height, other.width) if other else (tr["height"], tr["width"])
    safety(ctx.img, w, h)
    if tr["kind"] == "raw":
        require((h, w) == (tr["height"], tr["width"]), "Use the same target size for a dense mapping.")
    return spline.bunwarpj_apply(
        ctx, file="", direction=direction, target=target, interpolation=interpolation, invert=invert
    )


def read_transform(text, w, h):
    content = text.strip()
    require(0 < len(content) <= 120000, "Paste a bUnwarpJ transform up to 120,000 characters.")
    if content.lower().startswith("intervals"):
        m = re.match(r"Intervals\s*=\s*(\d+)", content, re.I)
        require(m, "Check the number of grid intervals.")
        n = integer(m.group(1), "Grid intervals", 1, 64)
        shape = (n + 3, n + 3)
        headings = ("X Coeffs", "Y Coeffs")
    else:
        m = re.match(r"Width\s*=\s*(\d+)\s+Height\s*=\s*(\d+)", content, re.I)
        require(m, "Paste an elastic coefficient table or a dense coordinate map.")
        w = integer(m.group(1), "Width", 2, 16384)
        h = integer(m.group(2), "Height", 2, 16384)
        require(w * h <= 30000, "Choose a smaller dense map or B-spline coefficients.")
        shape = (h, w)
        headings = ("X Trans", "Y Trans")
    a, b = [content.find(tag) for tag in headings]
    require(0 < a < b, "Check the two bUnwarpJ table headers.")
    values = []
    for raw in [content[a + len(headings[0]) : b], content[b + len(headings[1]) :]]:
        numbers = re.sub(r"^\s*-{3,}", "", raw).split()
        require(len(numbers) == math.prod(shape), "Check the number of values in both transform tables.")
        values.append(np.asarray([finite(x, "mapping value", -1e6, 1e6) for x in numbers]).reshape(shape))
    if headings[0] == "X Coeffs":
        return dict(kind="elastic", width=w, height=h, intervals=n, cx=values[0], cy=values[1])
    return dict(kind="raw", width=w, height=h, x=values[0], y=values[1])


def field_image(ux, uy, name):
    return spline._field_image(np.stack([uy, ux]).astype("f"), name, like=None)


@op(
    "registration.spline_import",
    "Import bUnwarpJ transform",
    SPLINE,
    kind="analysis",
    roi_aware=False,
    keywords=["ImageJ", "Fiji", "load", "elastic", "warp", "coefficient", "bUnwarpJ", "apply"],
    params=[
        Param(
            "transform",
            "text",
            "",
            "Transform text",
            help="Paste the Intervals or Width transform. Up to 120,000 characters.",
        ),
        TARGET,
        DIRECTION,
        check("output_field", "Show displacement image"),
    ],
)
def imported(ctx, transform, target, direction, output_field):
    """Read an elastic coefficient grid or a dense bUnwarpJ mapping from supplied text. Then apply or inspect the mapping. The optional target sets scale for elastic coordinates."""
    reference = ctx.get_image(target) if target else ctx.img
    tr = read_transform(transform, reference.width, reference.height)
    safety(ctx.img, tr["width"], tr["height"])
    state = ctx.session.settings.get(spline.BUNWARPJ_KEY) or {}
    direct = tr if direction == "Direct" else state.get("direct")
    inverse = tr if direction == "Inverse" else state.get("inverse")
    if direct is not None:
        spline._store(ctx, direct, inverse, ctx.img.name, reference.name)
    else:
        ctx.session.settings[spline.BUNWARPJ_KEY] = dict(
            direct=None, inverse=tr, source=ctx.img.name, target=reference.name
        )
    new = [field_image(*spline.transform_field(tr), "Displacement")] if output_field else []
    return OpResult(
        new_images=new,
        message=f"Stored {direction.lower()} {tr['kind']} mapping · {tr['width']} × {tr['height']}",
    )


def raw_map(ux, uy):
    h, w = ux.shape
    return dict(kind="raw", width=w, height=h, x=ux + np.arange(w)[None, :], y=uy + np.arange(h)[:, None])


@op(
    "registration.spline_inverse",
    "Invert deformation field",
    SPLINE,
    kind="analysis",
    roi_aware=False,
    keywords=["B-spline", "bUnwarpJ", "inverse", "mapping"],
    params=[
        DIRECTION,
        count("iterations", "Iterations", 15, 1, 80),
        check("output_field", "Show displacement image"),
    ],
)
def inverse(ctx, direction, iterations, output_field):
    """Numerically invert a mapping and retain it in the opposite direction. Inspect the consistency error and Jacobian before reuse. An approximate inverse is unreliable for folded regions."""
    ux, uy = get_field(ctx, direction)
    require(ux.size * iterations <= 100_000_000, "Use fewer iterations or a smaller stack.")
    vx, vy = spline.invert_field(ux, uy, iterations=iterations)
    inv = raw_map(vx, vy)
    prior = stored(ctx, direction)
    a, b = (prior, inv) if direction == "Direct" else (inv, prior)
    spline._store(ctx, a, b, "Source", "Target")
    new = [field_image(vx, vy, "Inverse field")] if output_field else []
    return OpResult(
        new_images=new,
        message=f"Inverse stored · mean round-trip error {spline.warping_index(ux, uy, vx, vy):.4g} px",
    )


@op(
    "registration.spline_fit",
    "Fit a B-spline grid to a field",
    SPLINE,
    kind="analysis",
    roi_aware=False,
    keywords=["bUnwarpJ", "convert", "displacement", "elastic", "coefficients"],
    params=[DIRECTION, count("intervals", "Grid intervals", 4, 1, 32)],
)
def refit(ctx, direction, intervals):
    """Convert a dense or elastic mapping to a cubic B-spline grid. Replaces that direction in the recipe. Check the fit error before exporting."""
    ux, uy = get_field(ctx, direction)
    h, w = ux.shape
    require(intervals <= min(h, w), "Choose fewer intervals than the shortest image side.")
    cx, cy = spline.field_to_coeffs(ux, uy, intervals)
    tr = dict(kind="elastic", width=w, height=h, cx=cx, cy=cy, intervals=intervals)
    vx, vy = spline.transform_field(tr)
    delta = np.hypot(ux - vx, uy - vy)
    require(np.isfinite(delta).all(), "The grid fit did not produce finite coefficients.")
    state = ctx.session.settings[spline.BUNWARPJ_KEY]
    state[direction.lower()] = tr
    if state.get("direct") is not None:
        spline._store(ctx, state["direct"], state.get("inverse"), "Source", "Target")
    report = {
        "Label": direction,
        "Intervals": intervals,
        "RMS error (px)": float(np.sqrt(np.mean(delta**2))),
        "Max error (px)": float(delta.max()),
    }
    return OpResult(
        results=[report], message=f"Fitted {intervals} intervals · RMS error {report['RMS error (px)']:.4g} px"
    )


@op(
    "registration.spline_check",
    "Check deformation and folds",
    SPLINE,
    kind="analysis",
    roi_aware=False,
    keywords=[
        "Fiji",
        "Lumen",
        "Jacobian",
        "bUnwarpJ",
        "round trip",
        "inverse consistency",
        "displacement",
        "elastic",
        "grid",
        "mapping",
    ],
    params=[
        DIRECTION,
        choice(
            "diagnostic",
            "Additional image",
            ["None", "Displacement", "Magnitude", "Jacobian", "Folds", "Warped grid"],
        ),
        count("spacing", "Grid spacing", 24, 2, 512, advanced=True),
    ],
)
def inspect(ctx, direction, diagnostic, spacing):
    """Report the displacement and determinant of the sampling map. Nonpositive Jacobians flag potential folds. If both mappings exist, check the round trip in their common image area."""
    from lumen.core.image import LumenImage

    ux, uy = get_field(ctx, direction)
    h, w = ux.shape
    mag = np.hypot(ux, uy)
    x_y, x_x = np.gradient(ux)
    y_y, y_x = np.gradient(uy)
    jacobian = (1 + x_x) * (1 + y_y) - x_y * y_x
    invalid = jacobian <= 0
    data = [
        direction,
        w,
        h,
        float(mag.mean()),
        float(mag.max()),
        float(jacobian.min()),
        float(jacobian.mean()),
        float(jacobian.max()),
        int(invalid.sum()),
        float(invalid.mean()),
    ]
    heads = [
        "Transform",
        "Width",
        "Height",
        "Mean shift (px)",
        "Max shift (px)",
        "Min Jacobian",
        "Mean Jacobian",
        "Max Jacobian",
        "Nonpositive",
        "Fraction nonpositive",
    ]
    other = ctx.session.settings[spline.BUNWARPJ_KEY].get("direct" if direction == "Inverse" else "inverse")
    if other is not None:
        heads.append("Round trip (px)")
        data.append(spline.warping_index(ux, uy, *spline.transform_field(other)))
    new = []
    if diagnostic == "Displacement":
        new.append(field_image(ux, uy, "Displacement"))
    elif diagnostic != "None":
        value = mag if diagnostic == "Magnitude" else jacobian
        if diagnostic == "Folds":
            value = invalid.astype("u1") * 255
        elif diagnostic == "Warped grid":
            cx = np.mod(np.arange(w)[None, :] + ux + 0.5, spacing)
            cy = np.mod(np.arange(h)[:, None] + uy + 0.5, spacing)
            value = ((cx < 1) | (cy < 1)).astype("u1") * 255
        new.append(LumenImage(value.astype("f"), name=diagnostic, axes="YX"))
    return OpResult(
        table=labels("Deformation check", heads, [data]),
        new_images=new,
        message=f"{invalid.sum():,} pixels with a nonpositive Jacobian · {mag.mean():.3g} px mean displacement",
    )


def table_text(data):
    require(np.isfinite(data).all(), "Nonfinite coordinate found in the transform.")
    return "\n".join(" ".join(f"{n:.10g}" for n in row) for row in data)


def export(session, kind):
    from types import SimpleNamespace
    from sequence import file

    if kind == "tile_config":
        records = session.settings.get(KEY)
        require(records, "Stitch a tile grid or collection before exporting coordinates.")
        rows = [
            "# Tile numbers follow the selected order. Rename these placeholders to the corresponding tile files.",
            "dim = " + str(len(records[0]["position"])),
            "",
        ]
        for r in records:
            values = ", ".join(f"{v:.10g}" for v in r["position"])
            rows.append(f"tile-{r['tile']:03d}.tif; ; ({values})")
        name = "TileConfiguration"
    else:
        ctx = SimpleNamespace(session=session)
        direction = "Inverse" if kind == "warp_inverse" else "Direct"
        tr = stored(ctx, direction)
        name = "Mapping-" + direction.lower()
        if tr["kind"] == "elastic" and kind != "warp_raw":
            rows = [
                "Intervals=" + str(tr["intervals"]),
                "",
                "X Coeffs -----------------------------------",
                table_text(tr["cx"]),
                "",
                "Y Coeffs -----------------------------------",
                table_text(tr["cy"]),
            ]
        else:
            require(tr["width"] * tr["height"] <= 1_700_000, "For a large grid, export B-spline coefficients.")
            if tr["kind"] != "raw":
                tr = raw_map(*get_field(ctx, direction))
            rows = [
                "Width=" + str(tr["width"]),
                "Height=" + str(tr["height"]),
                "",
                "X Trans -----------------------------------",
                table_text(tr["x"]),
                "",
                "Y Trans -----------------------------------",
                table_text(tr["y"]),
            ]
    data = ("\n".join(rows) + "\n").encode("utf-8")
    require(len(data) <= MAX_BATCH_BYTES, "Use B-spline coefficients or a smaller mapping.")
    return dict(**file(data, "text/plain", "txt"), basename=name)
