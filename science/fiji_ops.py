"""Named ImageJ/Fiji recipe operations. No general plugin or macro dispatch."""

from __future__ import annotations

from contextvars import ContextVar
import copy
import re
import numpy as np
from core import require, finite
from lumen.core.registry import op, Param, OpResult
from lumen.core.image import LumenImage
from pixel_ops import choice, check, count, number
import ij_runtime as ij

ADAPTERS = {}
SCOPE = ContextVar("cf_fiji_scope", default="stack")


def scoped(session, key, params, scope, roi):
    """Image operations batch the selected planes in a single adapter call."""
    token = SCOPE.set(scope)
    try:
        return session.run_op(key, params, scope=scope, roi=roi, record=False)
    finally:
        SCOPE.reset(token)


def describe(key):
    adapter, volume = ADAPTERS[key]
    return dict(
        source="Fiji",
        component=ij.ADAPTERS[adapter][0],
        scope_param=not volume,
        unavailable=ij.availability(adapter),
    )


def matrix(v):
    require(len(v) <= 20000, "Choose a kernel up to 31 × 31.")
    rows = [
        [finite(x, "kernel coefficient", -1e9, 1e9) for x in re.split(r"[\s,]+", r.strip())]
        for r in re.split("[;\n]", v)
        if r.strip()
    ]
    require(
        rows
        and len(rows) <= 31
        and len(rows[0]) <= 31
        and len(rows) % 2
        and len(rows[0]) % 2
        and all(len(r) == len(rows[0]) for r in rows),
        "Use a rectangular kernel with odd width and height, up to 31 × 31. Put each row on a separate line.",
    )
    return [len(rows[0]), len(rows), *(x for r in rows for x in r)]


def encode(schema, values):
    params = []
    for p in schema:
        v = values[p.name]
        if p.type == "choice":
            params.append(p.choices.index(v))
        elif p.type == "text":
            params.extend(matrix(v))
        else:
            params.append(v)
    return params


def measurement_table(name, records, positions, img):
    if not records:
        return None
    cols = list(dict.fromkeys(k for _, names, _ in records for k in names))
    unit = img.calibration.unit if img.calibration.scaled else "px"
    rows = []
    for i, labels, data in records:
        t, z, c = positions[i]
        for j, r in enumerate(data):
            d = dict(zip(labels, r))
            rows.append([t + 1, z + 1, c + 1, j + 1, unit, *[d.get(k) for k in cols]])
    return dict(name=name, columns=["Frame", "Slice", "Channel", "Index", "Length unit", *cols], rows=rows)


def prepare(key, volume, ctx, values, params):
    img = ctx.img
    h, w = img.height, img.width
    ctx.scope = SCOPE.get()
    if volume:
        require(
            ctx.scope == "stack",
            "This 3D operation processes the complete Z series. Use Make subset first to limit the input.",
        )
        z = img.nz
        coords = [(t, l, c) for t in range(img.nt) for c in range(img.nc) for l in range(z)]
    else:
        z = 1
        coords = ctx.planes()
    require(
        len(coords) * w * h <= 24000000 and z * w * h <= 16000000,
        "Choose fewer planes or smaller images. Fiji accepts up to 16 million samples per volume and 24 million per step.",
    )
    require(len(coords) // z <= 25000, "Use at most 25,000 planes per step.")
    if key in ("rank3d", "gaussian3d", "projection"):
        require(z >= 2, "Use a stack with at least two Z slices.")
    if key == "rank3d":
        work = w * h * len(coords) * np.prod([2 * r + 1 for r in params[1:]])
        require(work <= 1_200_000_000, "Reduce the 3D radius or use a smaller stack.")
    if key in ("hessian", "structure") and params[2] > 1:
        require(z >= 3, "The third eigenvalue requires a volume with at least three slices.")
    if key == "derivative":
        require(not values["order_z"] or z >= 2, "Use Z order 0 on a single plane.")
    if key in ("clahe", "local"):
        require(
            img.data.dtype == np.uint8 or key != "local",
            "Auto Local Threshold requires 8-bit data. Convert the image to 8-bit first.",
        )
        require(min(w, h) >= 3, "Use at least three pixels per dimension.")
    if key == "equalize":
        require(img.data.dtype != np.float32, "Histogram equalization requires 8- or 16-bit values.")
    if key == "particles":
        require(params[0] <= params[1] and params[2] <= params[3], "Check the area and circularity limits.")
    if key == "kernel":
        require(
            params[1] * params[2] * w * h * len(coords) <= 2500000000,
            "Choose a smaller kernel or crop the image first.",
        )
    if key in ("edm", "ultimate", "skeleton", "outline", "morphology", "watershed", "particles"):
        planes = np.empty((len(coords), h, w), np.uint8)
        for i, k in enumerate(coords):
            plane = img.data[k]
            require(
                np.all((plane == 0) | (plane == 1) | (plane == 255)),
                "Use a binary image with foreground values 1 or 255. Apply a threshold first.",
            )
            planes[i] = (plane != 0).astype(np.uint8) * 255
            if key in ("edm", "ultimate") and not params[0]:
                require(
                    not np.all(planes[i]), "Include background pixels or treat the image edges as background."
                )
    else:
        planes = np.stack([img.data[k] for k in coords])
        if img.data.dtype == np.float32:
            require(np.isfinite(planes).all(), "Resolve nonfinite pixels before processing with Fiji.")
    return planes, coords, z


def process(ctx, key, name, params, schema, result, volume, adapter):
    issue = ij.availability(adapter)
    require(not issue, issue)
    img = ctx.img
    cfg = encode(schema, params)
    planes, coords, z = prepare(key, volume, ctx, params, cfg)
    cal = img.calibration
    sizes = (cal.pixel_width, cal.pixel_height, cal.pixel_depth) if cal.scaled else (1, 1, 1)
    if adapter == "CellfolioFeatures" and cfg[1]:
        require(cal.scaled, "Set the pixel calibration first, or choose pixel units for feature size.")
    use_mask = ctx.mask
    if ctx.roi:
        require(use_mask is not None, "Use an area selection, or clear the line or point selection first.")
    version, data, records = ij.run(
        adapter, key, planes, z, cfg, sizes, use_mask if result == "table" else None
    )
    if key == "auto_threshold" and use_mask is not None:
        for i, _, entries in records:
            entries = np.array(entries)
            entries[0, -1] = np.count_nonzero(data[i][use_mask])
            records[i] = (i, records[i][1], entries)
    table = measurement_table(name, records, coords, img)
    detail = f"ImageJ {version} · {len(coords)} " + ("plane" if len(coords) == 1 else "planes")
    if result == "table":
        return OpResult(table=table, message=detail + f" · {sum(len(d) for _, _, d in records):,} measurements")
    n = img.nt * img.nc if key == "projection" else len(coords)
    require(data is not None and len(data) == n, "Fiji returned a different number of planes than expected.")
    if result == "replace":
        require(data.dtype == img.data.dtype, "Fiji returned an unexpected pixel type.")
        full = img.data.copy()
        for k, r in zip(coords, data):
            if use_mask is None:
                full[k] = r
            else:
                full[k][use_mask] = r[use_mask]
        return OpResult(data=full, rgb=img.rgb, table=table, message=detail)
    if use_mask is not None:
        data[:, ~use_mask] = 0
    if volume:
        full = data.reshape(img.nt, img.nc, -1, img.height, img.width).swapaxes(1, 2)
        channels = range(img.nc)
    else:
        t, z, c = (sorted({p[i] for p in coords}) for i in range(3))
        full = data.reshape(len(t), len(z), len(c), img.height, img.width)
        channels = c
    image = LumenImage(
        full,
        name=name + " · " + img.name[:54],
        axes="TZCYX",
        calibration=copy.copy(cal),
        rgb=img.rgb and result == "derive" and full.dtype == np.uint8,
        channel_names=[img.display.channels[i].name for i in channels],
    )
    if result == "mask":
        image.lut_is_binary = True
        image.calibration.value_unit = ""
        for chan in image.display.channels:
            chan.min, chan.max = 0.0, 255.0
    if key in ("edm", "ultimate"):
        image.calibration.value_unit = "px"
    return OpResult(new_images=[image], table=table, message=detail)


def add(
    key,
    name,
    group,
    description,
    schema=None,
    *,
    result="replace",
    volume=False,
    adapter=ij.BASE,
    keywords=None,
    rgb=True,
):
    schema = schema or []
    code = "fiji." + key
    ADAPTERS[code] = (adapter, volume)
    if result in ("mask", "derive", "float"):
        description += " Creates a new image. An area selection clips the output."
    elif result == "replace":
        description += " An area selection limits the changed pixels."

    @op(
        code,
        name,
        "Fiji/" + group,
        kind="analysis" if result == "table" else "image",
        description=description,
        params=schema,
        scope_param=not volume,
        roi_aware=True,
        preview=False,
        supports_rgb=rgb,
        keywords=["Fiji", "ImageJ", ij.ADAPTERS[adapter][0], *(keywords or [])],
    )
    def native(ctx, **values):
        return process(ctx, key, name, values, schema, result, volume, adapter)


def radius(value=2):
    return number("radius", "Radius · px", value, 0.5, 200)


def polarity():
    return check("light", "Light background")


def sigma_axes(dims):
    return [
        number("sigma_" + s, "Sigma " + s.upper() + " · px", 1.5 if s != "z" else 1.0, 0, 200) for s in dims
    ]


FILTER = "ImageJ filters"
MASK = "Threshold and masks"
VOLUME = "Z stacks"
FEATURE = "ImageScience features"
MEASURE = "Measurement"

add(
    "gaussian",
    "Gaussian blur",
    FILTER,
    "Gaussian blur with independent horizontal and vertical radii.",
    [*sigma_axes("xy"), number("accuracy", "Accuracy", 0.0002, 1e-8, 0.1, advanced=True)],
)
add(
    "rank",
    "Rank filters",
    FILTER,
    "Circular neighborhood filtering at the source bit depth. Convert to 32-bit first to preserve large variance values.",
    [
        choice("method", "Statistic", ["Median", "Mean", "Minimum", "Maximum", "Variance", "Open", "Close"]),
        radius(),
    ],
    keywords=["median", "variance", "minimum", "maximum", "opening", "closing"],
)
add(
    "outliers",
    "Remove outliers",
    FILTER,
    "Replace extreme bright or dark pixels with the local median.",
    [radius(), choice("side", "Pixels", ["Bright", "Dark"]), number("threshold", "Intensity gap", 50, 0, 1e12)],
)
add(
    "top_hat",
    "Top-hat filter",
    FILTER,
    "Separate small features from a smooth morphological background.",
    [radius(10), polarity(), check("background", "Show background only")],
)
add(
    "unsharp",
    "Unsharp mask",
    FILTER,
    "Sharpen fine edges using ImageJ’s unsharp filter.",
    [number("sigma", "Radius · px", 2, 0.1, 200), number("weight", "Mask weight", 0.6, 0.01, 0.99)],
)
add(
    "rolling_ball",
    "Subtract background",
    FILTER,
    "Estimate a spatially varying background with a rolling ball or sliding paraboloid.",
    [
        radius(50),
        check("background", "Show background only"),
        polarity(),
        check("paraboloid", "Sliding paraboloid"),
        check("smooth", "Smooth first", True),
        check("corners", "Correct corners", True, advanced=True),
    ],
    keywords=["rolling ball", "paraboloid"],
)
add(
    "edge",
    "Edges, sharpen or smooth",
    FILTER,
    "Use a 3 × 3 ImageJ operator on each selected plane.",
    [choice("filter", "Filter", ["Find edges", "Sharpen", "Smooth"])],
    keywords=["Sobel"],
)
add(
    "kernel",
    "Convolve with a kernel",
    FILTER,
    "Enter an odd matrix with one row per line. Supports up to 31 × 31 coefficients.",
    [
        check("normalize", "Normalize kernel", True),
        Param("kernel", "text", "0 -1 0\n-1 5 -1\n0 -1 0", "Kernel"),
    ],
    keywords=["matrix", "custom filter", "convolution"],
)
add(
    "equalize",
    "Histogram equalization",
    FILTER,
    "Equalize 8- or 16-bit data using the ImageJ histogram mapping.",
)
add(
    "normalize",
    "Enhance contrast",
    FILTER,
    "Stretch the selected planes. Normalized float values range from 0 to 1.",
    [number("saturation", "Saturated pixels · %", 0.35, 0, 99.99)],
)
add(
    "clahe",
    "Enhance local contrast",
    FILTER,
    "Contrast-limited adaptive histogram equalization with the Fiji mpicbg library.",
    [
        count("radius", "Block radius · px", 25, 1, 256),
        count("bins", "Histogram bins", 256, 2, 256),
        number("slope", "Maximum slope", 3, 1, 100),
        check("fast", "Interpolate local mappings", True),
    ],
    adapter="CellfolioClahe",
    keywords=["CLAHE"],
)
add(
    "auto_threshold",
    "Auto threshold",
    MASK,
    "Derive a threshold from each plane’s full histogram and report its range and foreground count.",
    [
        choice(
            "method",
            "Method",
            [
                "Otsu",
                "Default",
                "Huang",
                "Intermodes",
                "IsoData",
                "IJ_IsoData",
                "Li",
                "MaxEntropy",
                "Mean",
                "MinError",
                "Minimum",
                "Moments",
                "Percentile",
                "RenyiEntropy",
                "Shanbhag",
                "Triangle",
                "Yen",
            ],
        ),
        polarity(),
    ],
    result="mask",
    keywords=["Otsu", "Triangle", "Yen", "Li", "entropy"],
)
add(
    "local",
    "Auto Local Threshold",
    MASK,
    "Run Fiji’s local threshold plugin on 8-bit images. Parameters set to zero use plugin defaults.",
    [
        choice(
            "method",
            "Method",
            ["Phansalkar", "Bernsen", "Contrast", "Mean", "Median", "MidGrey", "Niblack", "Otsu", "Sauvola"],
        ),
        count("radius", "Radius · px", 15, 1, 128),
        number("parameter1", "Parameter 1", 0, -1e6, 1e6),
        number("parameter2", "Parameter 2", 0, -1e6, 1e6),
        check("invert", "Invert output"),
    ],
    result="mask",
    adapter="CellfolioLocal",
    keywords=["Phansalkar", "Niblack", "Bernsen", "Sauvola", "Otsu", "adaptive"],
)
add(
    "maxima",
    "Find maxima",
    MASK,
    "Find intensity peaks or split neighboring objects with the MaximumFinder watershed.",
    [
        number("prominence", "Prominence", 10, 0, 1e12),
        choice("output", "Output", ["Single points", "Within tolerance", "Segmented particles"]),
        check("strict", "Require full prominence"),
        check("exclude_edges", "Exclude edge maxima"),
    ],
    result="mask",
    keywords=["peaks", "watershed"],
)
add(
    "morphology",
    "Binary morphology",
    MASK,
    "Erode, dilate, open or close white objects on a black background.",
    [
        choice("operation", "Operation", ["Erode", "Dilate", "Open", "Close"]),
        count("iterations", "Iterations", 1, 1, 100),
        count("neighbors", "Neighbor count", 1, 1, 8),
    ],
    result="mask",
    keywords=["erode", "dilate"],
)
add(
    "watershed",
    "Watershed",
    MASK,
    "Separate touching white objects by the ImageJ Euclidean distance map.",
    result="mask",
)
add(
    "skeleton",
    "Skeletonize",
    MASK,
    "Thin white objects in a binary image to a single-pixel skeleton.",
    result="mask",
)
add(
    "outline",
    "Binary outline",
    MASK,
    "Trace outlines around binary objects with a one-pixel border.",
    result="mask",
)
for key, name, desc in [
    ("edm", "Euclidean distance map", "Measure foreground distances to background pixels in pixel units."),
    ("ultimate", "Ultimate eroded points", "Keep only distance maxima, with their distance values in pixels."),
]:
    add(
        key,
        name,
        MASK,
        desc,
        [check("edges", "Count edges as background")],
        result="float",
        keywords=["EDM", "distance transform"],
    )
add(
    "gaussian3d",
    "Gaussian blur 3D",
    VOLUME,
    "Blur each channel and time point across X, Y and Z.",
    sigma_axes("xyz"),
    volume=True,
)
add(
    "rank3d",
    "3D filters",
    VOLUME,
    "Filter full Z volumes. Radii are in pixels along each axis.",
    [
        choice("method", "Statistic", ["Mean", "Median", "Minimum", "Maximum", "Variance", "Local maximum"]),
        *[number("radius_" + s, "Radius " + s.upper(), 1, 0.1, 20) for s in "xyz"],
    ],
    result="derive",
    volume=True,
    keywords=["3d rank", "median", "variance"],
)
add(
    "projection",
    "Z projection",
    VOLUME,
    "Collapse every Z series independently for each channel and frame.",
    [choice("method", "Statistic", ["Maximum", "Minimum", "Average", "Sum", "Standard deviation", "Median"])],
    result="derive",
    volume=True,
)
add(
    "measure",
    "Measure selection",
    MEASURE,
    "Measure the selected area or full planes. Includes calibrated coordinates, moments, shape and intensity.",
    result="table",
    keywords=["Analyze", "area", "statistics", "Feret", "centroid"],
)
add(
    "particles",
    "Analyze particles",
    MEASURE,
    "Measure white objects in a binary image with ImageJ’s Particle Analyzer. Size limits are in square pixels.",
    [
        number("minimum", "Minimum size · px²", 0, 0, 1e12),
        number("maximum", "Maximum size · px²", 1e9, 0, 1e12),
        number("min_circularity", "Minimum circularity", 0, 0, 1),
        number("max_circularity", "Maximum circularity", 1, 0, 1),
        check("exclude_edges", "Exclude edge particles"),
        check("holes", "Include holes"),
        check("four", "Four-connected objects", False, advanced=True),
    ],
    result="table",
    keywords=["particles", "count", "centroid", "size", "area", "Feret"],
    rgb=False,
)
for key, name, desc, options in [
    (
        "derivative",
        "Gaussian derivatives",
        "Differentiate intensities along X, Y or Z.",
        [count("order_" + s, s.upper() + " order", int(s == "x"), 0, 6) for s in "xyz"],
    ),
    (
        "edges",
        "Gradient magnitude",
        "Find Gaussian gradient edges with optional non-maximum suppression.",
        [check("thin", "Thin edges")],
    ),
    ("laplacian", "Laplacian of Gaussian", "Compute the Laplacian at a selected spatial scale.", []),
    (
        "hessian",
        "Hessian eigenvalues",
        "Describe local curvature at a selected spatial scale.",
        [
            choice("eigenvalue", "Eigenvalue", ["First", "Second", "Third · 3D"]),
            check("absolute", "Use absolute values"),
        ],
    ),
    (
        "structure",
        "Structure tensor",
        "Compute local structure tensor eigenvalues characterizing orientation.",
        [
            choice("eigenvalue", "Eigenvalue", ["First", "Second", "Third · 3D"]),
            number("integration", "Integration scale", 2, 0.05, 500),
        ],
    ),
]:
    add(
        key,
        name,
        FEATURE,
        desc + " Process each channel and time point as a volume.",
        [
            number("scale", "Smoothing scale", 1, 0.05, 500),
            check("physical", "Use calibrated scale units"),
            *options,
        ],
        result="float",
        volume=True,
        adapter="CellfolioFeatures",
        keywords=["FeatureJ", "structure tensor" if key == "structure" else key],
    )
