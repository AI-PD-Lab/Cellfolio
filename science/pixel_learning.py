"""Portable pixel/voxel training sets, validation brushes and uncertainty maps.

Training sets contain bounded data and fixed settings. A recipient re-fits the
estimator locally. They never deserialize an external Python or Java object.
"""

from __future__ import annotations

import base64
import json
import re
import zlib
import numpy as np
from lumen.core import roi as R
from lumen.core.ops import segmentation as seg, segmentation3d as vol, classifier_ops as clf
from lumen.core.registry import op, OpResult, Param, REGISTRY
from core import clean, finite, integer, require
from pixel_ops import choice, check, number
from image_files import check_size
from sequence import file

DIMS = {"segment.train_classifier": 2, "segment3d.train_classifier": 3}
KEYS = {2: seg.CLASSIFIER_KEY, 3: vol.CLASSIFIER3D_KEY}
KINDS = {2: "classifier", 3: "classifier3d"}
FORMATS = {v: k for k, v in KINDS.items()}
FIT = {n: k for k, n in DIMS.items()}
STORE = "cellfolio_learning"
VERSION = "cellfolio.training.v1"
MAX_BYTES = 12 * 1024**2
MAX_FEATURE_VALUES = 8_000_000
CATEGORIES = "Segmentation/Pixel learning"
MODEL = choice("model", "Training", ["Pixel (2D)", "Voxel (3D)"])
CLASS_OPTIONS = [
    "classes",
    "channels",
    "class_colors",
    "features",
    "min_sigma",
    "max_sigma",
    "classifier",
    "n_trees",
    "max_depth",
    "features_per_node",
    "balance_classes",
    "svm_max_samples",
    "k_neighbors",
    "hidden_units",
]
CHECK = "check:"


def columns(dim):
    return CLASS_OPTIONS + (
        ["membrane_thickness", "membrane_patch_size", "max_pixels_per_class"]
        if dim == 2
        else ["max_voxels_per_class"]
    )


def settings(cfg, dim, dtype, ratio):
    common = (cfg["channels"], cfg["features"], cfg["max_sigma"], np.dtype(dtype))
    if dim == 3:
        return vol._settings3d(*common, ratio, min_sigma=cfg["min_sigma"])
    return seg._feature_settings(
        *common,
        min_sigma=cfg["min_sigma"],
        membrane_thickness=cfg["membrane_thickness"],
        membrane_patch_size=cfg["membrane_patch_size"],
    )


def validate(cfg):
    names = seg._parse_classes(cfg["classes"])
    require(
        2 <= len(names) <= 32
        and all(
            len(n) <= 96
            and not n.lower().startswith(("check:", "class:"))
            and re.search(r"[\x00-\x1f]", n) is None
            for n in names
        ),
        "Use 2–32 unique class names up to 96 characters. Class: and Check: are reserved for brush strokes.",
    )
    require(
        0 < cfg["min_sigma"] <= cfg["max_sigma"] <= 128, "Use positive, increasing filter scales up to 128."
    )
    require(len(set(cfg["features"])) == len(cfg["features"]), "Choose each feature only once.")
    return names


def check_cost(img, n, dim, features=0, all_planes=False):
    planes = (img.nz if dim == 3 or all_planes else 1) * (img.nt if all_planes else 1)
    check_size(img.width, img.height, n, img.nz if dim == 3 or all_planes else 1, img.nt if all_planes else 1)
    require(
        img.width * img.height * n * planes <= 72_000_000,
        "Use fewer planes, classes or a smaller field of view.",
    )
    require(
        img.width * img.height * features <= 100_000_000,
        "Select fewer features, or crop or downsample before training.",
    )


def train(session, key, params, scope, roi):
    """Retain exactly the sampled training matrix, after any balancing.

    Lumen assembles and fits in a single call. Its sampling function is
    temporarily wrapped in this serial worker and restored even on error.
    """
    img = session.active
    dim = DIMS[key]
    cfg = REGISTRY.get(key).coerce_params(params)
    names = validate(cfg)
    check_cost(img, len(names), dim)
    preserved = session.roi_manager.rois
    learning = [r for r in preserved if not str(r.get("name", "")).lower().strip().startswith(CHECK)]
    session.roi_manager.rois = learning
    parts = []
    previous = clf.assemble_training_set

    def collect(*args, **kwargs):
        X, y, counts = previous(*args, **kwargs)
        if X.size <= MAX_FEATURE_VALUES and len(y) <= 250000:
            parts.append(X.astype("<f4", copy=False))
        return X, y, counts

    clf.assemble_training_set = collect
    try:
        labels = seg._class_rois(session, img, names)
        reply = session.run_op(key, params, scope=scope, roi=roi, record=False)
    finally:
        session.roi_manager.rois = preserved
        clf.assemble_training_set = previous
    model = session.settings[KEYS[dim]]
    session.settings.setdefault(STORE, {})[dim] = dict(
        samples=parts[0] if parts else None,
        trained_on=img.id,
        rois=[r for _, r in labels],
        params={k: cfg[k] for k in columns(dim)},
    )
    model["accuracy_kind"] = model["accuracy_kind"] or "none"
    return reply


def info(session):
    rows = []
    for dim, item in session.settings.get(STORE, {}).items():
        model = session.settings[KEYS[dim]]
        accuracy = model.get("accuracy")
        rows.append(
            dict(
                dimensions=dim,
                classes=model["classes"],
                colors=model["colors"],
                classifier=model["classifier"],
                features=model["n_features"],
                counts=model["n_samples"],
                fitted=model["n_fitted"],
                accuracy=accuracy,
                estimate=model["accuracy_kind"],
                exportable=item.get("samples") is not None,
                restored=not item["trained_on"],
            )
        )
    return clean(rows)


def export(session, kind):
    dim = FORMATS[kind]
    item = session.settings.get(STORE, {}).get(dim)
    require(item, "Train a classifier before exporting the training set.")
    model = session.settings[KEYS[dim]]
    X = item["samples"]
    require(
        X is not None and X.shape[1] <= 1024,
        "Use fewer training samples per class or fewer feature groups, then train again.",
    )
    import sklearn

    content = dict(
        format=VERSION,
        dimensions=dim,
        estimatorVersion=sklearn.__version__,
        featureVersion=clf.FEATURE_VERSION,
        dtype=model["trained_dtype"],
        ratio=model["settings"].get("trained_z_ratio", 1),
        params=item["params"],
        features=model["feature_names"],
        counts=model["n_samples"],
        values=base64.b64encode(zlib.compress(X.astype("<f4", copy=False).tobytes())).decode("ascii"),
    )
    data = json.dumps(clean(content), ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode(
        "utf-8"
    )
    require(
        len(data) <= MAX_BYTES,
        "Reduce the number of examples per class or feature groups to fit the 12 MiB limit.",
    )
    return dict(**file(data, "application/json", "cftrain"), basename=f"training-{dim}D")


def decode_bundle(raw, session):
    from images import params_for, fields

    try:
        data = json.loads(raw)
    except Exception:
        raise ValueError("Choose a Cellfolio training set (.cftrain).") from None
    fields(
        data,
        {
            "format",
            "dimensions",
            "params",
            "estimatorVersion",
            "featureVersion",
            "dtype",
            "ratio",
            "features",
            "counts",
            "values",
        },
    )
    require(
        data.get("format") == VERSION and data.get("featureVersion") == clf.FEATURE_VERSION,
        "Choose a compatible Cellfolio training set.",
    )
    dim = integer(data.get("dimensions"), "Training dimensions", 2, 3)
    command = REGISTRY.get(FIT[dim])
    cfg = data.get("params")
    fields(cfg, set(columns(dim)))
    require(set(cfg) == set(columns(dim)), "This training set is missing settings.")
    cfg = command.coerce_params(params_for(command, cfg, session))
    names = validate(cfg)
    dtype = data.get("dtype")
    require(
        dtype in ("uint8", "uint16", "uint32", "int8", "int16", "int32", "float32", "float64"),
        "Use a supported training pixel type.",
    )
    active = settings(cfg, dim, dtype, finite(data.get("ratio"), "Z spacing", 1e-8, 1e8))
    features = data.get("features")
    require(
        isinstance(features, list)
        and 1 <= len(features) <= 1024
        and all(isinstance(s, str) and 0 < len(s) <= 180 for s in features),
        "Invalid feature names.",
    )
    counts = data.get("counts")
    require(isinstance(counts, list) and len(counts) == len(names), "The number of classes has changed.")
    counts = [integer(v, "Training count", 1, 250000) for v in counts]
    n = sum(counts)
    f = len(features)
    require(
        n <= 250000 and n * f <= MAX_FEATURE_VALUES and isinstance(data.get("values"), str),
        "This training set is too large or incomplete.",
    )
    if cfg["classifier"] in ("Random forest", "Extra trees"):
        require(
            n * cfg["n_trees"] <= 36_000_000,
            "Reduce the sample size or number of trees before exchanging this training set.",
        )
    size = n * f * 4
    try:
        stream = zlib.decompressobj()
        packed = base64.b64decode(data["values"], validate=True)
        value = stream.decompress(packed, size + 1)
        require(
            len(value) == size and stream.eof and not stream.unused_data and not stream.unconsumed_tail,
            "Wrong size",
        )
        X = np.frombuffer(value, dtype="<f4").reshape(n, f)
    except Exception:
        raise ValueError("This training set is incomplete or has invalid sample dimensions.") from None
    require(np.isfinite(X).all(), "Use only finite sample features.")
    return dim, cfg, names, active, features, counts, X, data


@op(
    "segment.restore_training",
    "Reuse classifier training",
    CATEGORIES,
    kind="analysis",
    roi_aware=False,
    keywords=[
        "weka",
        "classifier",
        "segmentation",
        "load",
        "training",
        "import",
        "cftrain",
        "predict",
        "probabilities",
    ],
    params=[
        Param("training", "text", "", "Training set", help="Choose a .cftrain file or paste its JSON."),
        check("apply_now", "Apply to this image", True),
        choice("output", "Output", ["Labels", "Probabilities", "Both", "Overlay"]),
        check("all_planes", "All slices and frames"),
        number("overlay_opacity", "Overlay opacity", 0.5, 0.05, 1, advanced=True),
    ],
)
def restore(ctx, training, apply_now, output, all_planes, overlay_opacity):
    """Refit a classifier from a portable feature matrix and the original settings. This uses numeric data only. Keep the image channel order and pixel type consistent with training."""
    import sklearn

    dim, cfg, names, active, features, counts, X, data = decode_bundle(training, ctx.session)
    img = ctx.img
    check_cost(img, len(names), dim, len(features), all_planes)
    require(not apply_now or dim == 2 or img.nz > 1, "Use a Z stack with a voxel classifier.")
    colors = clf.parse_colors(cfg["class_colors"], len(names))
    parts = [[x] for x in np.split(X, np.cumsum(counts)[:-1])]
    prefix = "Classifier 3D" if dim == 3 else "Classifier"
    model, row = seg._fit_and_store(
        ctx,
        img,
        vol.MODEL_KIND if dim == 3 else seg.MODEL_KIND_2D,
        KEYS[dim],
        prefix,
        names,
        colors,
        active,
        parts,
        features,
        cfg["classifier"],
        cfg["n_trees"],
        cfg["max_depth"],
        cfg["features_per_node"],
        cfg["balance_classes"],
        max(counts),
        cfg["svm_max_samples"],
        cfg["k_neighbors"],
        cfg["hidden_units"],
    )
    model.update(trained_on="Imported feature set", trained_dtype=data["dtype"])
    ctx.session.settings.setdefault(STORE, {})[dim] = dict(
        samples=X, trained_on=None, rois=[], params={k: cfg[k] for k in columns(dim)}
    )
    text = f"Refit {model['classifier']} on {sum(counts)} examples."
    if data.get("estimatorVersion") != sklearn.__version__:
        text += " Different scikit-learn version. Check predictions against the original."
    if str(img.dtype) != data["dtype"]:
        text += " Training used a different pixel type."
    result = OpResult(table=clf.publish_tables(ctx.session, model, prefix), message=text)
    if apply_now:
        apply = seg._apply_model if dim == 2 else vol._apply_model3d
        new, description = apply(
            img, model, all_planes, output, ctx=ctx, session=ctx.session, overlay_opacity=overlay_opacity
        )
        result.new_images = new
        result.message += f" {description}"
    return result


def fitted(ctx, kind):
    dim = 2 if kind == MODEL.choices[0] else 3
    model = ctx.session.settings.get(KEYS[dim])
    require(model is not None, f"Train or load a {dim}D classifier first.")
    check_cost(ctx.img, len(model["classes"]), dim, int(model["n_features"]))
    return dim, model, ctx.session.settings[STORE][dim]


def probabilities(img, t, z, dim, model):
    config = model["settings"]
    if dim == 2:
        F, _ = seg._image_features(img, t, z, config)
    else:
        F = vol._image_chunk_features(img, t, z, z + 1, config)[0][0]
    nf = F.shape[-1]
    require(nf == model["n_features"], "Use the training channel count and order.")
    k = len(model["classes"])
    return clf.predict_proba(model["model"], F.reshape(-1, nf), k).reshape(img.height, img.width, k)


def ratio(num, den):
    return float(num / den) if den else None


@op(
    "segment.assess",
    "Check classifier on marked regions",
    CATEGORIES,
    kind="analysis",
    roi_aware=False,
    keywords=[
        "weka",
        "validation",
        "test",
        "classifier",
        "sensitivity",
        "recall",
        "precision",
        "Jaccard",
        "F1",
        "confusion matrix",
        "pixel",
        "voxel",
    ],
    params=[MODEL, check("current", "Current plane only")],
)
def assess(ctx, model, current):
    """Compare predictions with separate Check strokes. Excludes overlap with the original training regions. Measures pixels, not independent samples. Use separate images for an external evaluation."""
    img = ctx.img
    dim, record, backup = fitted(ctx, model)
    names = record["classes"]
    k = len(names)
    lookup = {n.strip().lower(): i for i, n in enumerate(names)}
    checks = {}
    for roi in ctx.session.roi_manager.to_list():
        if roi.get("image_id") and roi["image_id"] != img.id:
            continue
        name = roi.get("name", "").strip().lower()
        if not name.startswith(CHECK):
            continue
        label = name[len(CHECK) :].strip()
        require(label in lookup, "Name each check region check: followed by a class in the model.")
        t, z = seg._roi_plane(roi, img)
        if current and (t, z) != (img.display.t, img.display.z):
            continue
        checks.setdefault((t, z), []).append((lookup[label], roi))
    require(checks, "Paint separate Check strokes on this image for one or more classes.")
    omitted = conflict = 0
    confusion = np.zeros((k, k), dtype=np.int64)
    score = 0.0
    H, W = img.height, img.width
    for (t, z), pairs in checks.items():
        labels = np.full((H, W), -1, dtype=np.int16)
        overlap = np.zeros((H, W), bool)
        for i, r in pairs:
            mask = R.to_mask(r, (H, W)).astype(bool)
            overlap |= mask & (labels >= 0) & (labels != i)
            labels[mask] = i
        labels[overlap] = -1
        conflict += int(overlap.sum())
        if img.id == backup["trained_on"]:
            for r in backup["rois"]:
                if seg._roi_plane(r, img) == (t, z):
                    mask = R.to_mask(r, (H, W)).astype(bool)
                    omitted += int(np.sum(mask & (labels >= 0)))
                    labels[mask] = -1
        keep = labels >= 0
        if not keep.any():
            continue
        probs = probabilities(img, t, z, dim, record)[keep]
        truth = labels[keep].astype(int)
        score += float(np.sum((probs.astype(float) - np.eye(k)[truth]) ** 2))
        confusion += np.bincount(k * truth + np.argmax(probs, axis=1), minlength=k * k).reshape(k, k)
    total = int(confusion.sum())
    require(total, "No check pixels remain after removing overlap and conflicting labels.")
    correct = int(np.trace(confusion))
    metrics = []
    for i, name in enumerate(names):
        n = int(confusion[i].sum())
        m = int(confusion[:, i].sum())
        tp = int(confusion[i, i])
        metrics.append(
            [name, n, m, tp, ratio(tp, m), ratio(tp, n), ratio(2 * tp, m + n), ratio(tp, n + m - tp)]
        )
    ctx.session.tables["Classifier confusion"] = dict(
        columns=["Marked / predicted", *names], rows=[[s, *confusion[i].tolist()] for i, s in enumerate(names)]
    )
    ctx.session.tables["Classifier checks"] = dict(
        columns=[
            "Check pixels",
            "Correct",
            "Accuracy",
            "Brier score",
            "Training overlap excluded",
            "Ambiguous pixels excluded",
        ],
        rows=[[total, correct, correct / total, score / total, omitted, conflict]],
    )
    return OpResult(
        table=dict(
            name="Classifier by class",
            columns=["Class", "Marked", "Predicted", "Correct", "Precision", "Recall", "F1", "Jaccard"],
            rows=metrics,
        ),
        message=f"{correct}/{total} check pixels matched · {omitted} training overlaps and {conflict} conflicting pixels excluded. This is a pixel-level check.",
    )


@op(
    "segment.uncertainty",
    "Classifier uncertainty map",
    CATEGORIES,
    kind="analysis",
    roi_aware=False,
    keywords=["weka", "entropy", "confidence", "segmentation", "uncertainty", "pixel", "voxel", "review"],
    params=[
        MODEL,
        choice("measure", "Score", ["Normalized entropy", "One minus maximum", "One minus margin"]),
        number("threshold", "Flag scores at least", 0.5, 0, 1),
        check("mask", "Also create a review mask"),
    ],
)
def uncertainty(ctx, model, measure, threshold, mask):
    """Show disagreement between the predicted class probabilities on this plane. Brighter pixels have higher uncertainty. These scores are not calibrated error probabilities."""
    img = ctx.img
    dim, record, _ = fitted(ctx, model)
    p = probabilities(img, img.display.t, img.display.z, dim, record).astype(float)
    if measure == "Normalized entropy":
        u = -np.sum(p * np.log(np.maximum(p, 1e-100)), axis=-1) / np.log(p.shape[-1])
    elif measure == "One minus margin":
        top = np.partition(p, -2, axis=-1)
        u = 1.0 - (top[..., -1] - top[..., -2])
    else:
        u = 1.0 - np.max(p, axis=-1)
    u = np.clip(u, 0, 1)
    flags = u >= threshold
    out = seg._prob_image(u[None], [measure], "Uncertainty", img)
    out.display.channels[0].lut = "Fire"
    new = [out]
    if mask:
        m = seg.LumenImage(flags.astype("u1") * 255, name="Review pixels", axes="YX")
        m.calibration = type(img.calibration)(**img.calibration.to_dict())
        m.display.channels[0].min = 0
        m.display.channels[0].max = 255
        m.display.channels[0].lut = "Grays"
        new.append(m)
    result = dict(
        name="Prediction uncertainty",
        columns=[
            "Score",
            "Mean",
            "Median",
            "95th percentile",
            "Threshold",
            "Flagged pixels",
            "Fraction flagged",
        ],
        rows=[
            [
                measure,
                float(np.mean(u)),
                float(np.median(u)),
                float(np.percentile(u, 95)),
                threshold,
                int(flags.sum()),
                float(flags.mean()),
            ]
        ],
    )
    return OpResult(
        new_images=new, table=result, message=f"Review {int(flags.sum())} pixels with scores ≥ {threshold:g}."
    )
