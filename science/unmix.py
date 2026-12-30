"""Reference spectra, channel separation and spectral transforms on raw samples.

The isolated worker never reads a reference from an arbitrary path. It accepts
numbers in a recipe, area means from the current image or a decomposition of
the supplied planes. Axes are T, Z, measured channel, Y, X throughout.
"""

from __future__ import annotations

import copy
import re
import warnings

import numpy as np
from core import finite, require
from image_files import check_size
from lumen.core.image import Calibration, LumenImage
from lumen.core.registry import OpResult, Param, op
from pixel_ops import area_masks, check, choice, count, labels, number, picked

SECTION = "Image/Spectral tools"
SPACE = ["Intensity", "Optical density"]
NORM = ["As entered", "Unit peak", "Unit length", "Unit sum"]
SOURCES = ["Matrix", "Saved regions"]
OUTPUTS = ["Components", "Fractions", "Reconstruction", "Residual channels", "Residual magnitude"]
SOLVE = ["Nonnegative", "Least squares"]
TILE = 32768
DEMO = np.array([[1, 0.65, 0.16, 0.03, 0.01], [0.05, 0.48, 1, 0.48, 0.12], [0, 0.02, 0.15, 0.72, 1]])
NAMES = ["Short", "Middle", "Long"]
COLORS = ["Cyan", "Magenta", "Yellow", "Green", "Red", "Blue"]
DEMO_TEXT = "\n".join(f"{name}: " + ", ".join(map(str, row)) for name, row in zip(NAMES, DEMO))
GUIDE = {
    "format": "One vector per row. Optional name followed by a colon, then one value per input channel in order. Separate values with commas, spaces or tabs. Matrix rows are sources and columns are observations. Keep exact scales for quantitative coefficients.",
    "reference": "Saved regions take the average of each channel inside each selected area at the active Z and T. Select one pure area per source. Set a background before measuring or fitting if needed. Optical density is −ln((signal + offset) / (white + offset)).",
    "example": {
        "sources": [{"sample": "spectra"}],
        "recipe": {"steps": [{"op": "spectra.unmix", "params": {"matrix": DEMO_TEXT, "include_error": True}}]},
    },
    "limits": "The synthetic matrix is only for the example. For measurements, inspect the signatures, conditioning and residual image. Blind estimates can vary with initialization, scaling and component count. Display lookup tables are ignored.",
    "presets": [
        {"title": "Five-band example", "channels": 5, "matrix": DEMO_TEXT},
        {"title": "RGB identity", "channels": 3, "matrix": "R: 1, 0, 0\nG: 0, 1, 0\nB: 0, 0, 1"},
        {"title": "Two-band example", "channels": 2, "matrix": "A: 1, 0.17\nB: 0.23, 1"},
    ],
}


def synthetic():
    """Three independent test patterns measured in five partly overlapping bands."""
    y, x = np.mgrid[0:336, 0:464]
    fields = []
    for i, (cx, cy) in enumerate([(173, 174), (266, 124), (292, 211)]):
        r = np.hypot((x - cx) * (1 + 0.12 * i), y - cy)
        target = 0.58 * np.exp(-(((r - 67) / 10) ** 2)) + 0.18 * np.exp(-((r / 48) ** 2))
        rng = np.random.default_rng(42 + i)
        for t in range(24):
            a = rng.uniform(0, 2 * np.pi)
            d = rng.uniform(15, 86)
            target += rng.uniform(0.36, 1) * np.exp(
                -((x - cx - d * np.cos(a)) ** 2 + (y - cy - d * np.sin(a)) ** 2) / rng.uniform(6, 70)
            )
        # Unmixed reference patches in the left margin, plus an unused dark area.
        target[:, :80] = 0
        target[46 + i * 96 : 84 + i * 96, 24:62] = 1
        fields.append(target)
    result = np.einsum("byx,bc->cyx", np.array(fields), DEMO)
    result += np.random.default_rng(179).uniform(0, 0.006, result.shape)
    data = np.round(17000 * result).clip(0, 65535).astype("u2")
    out = LumenImage(
        data[None, None],
        name="Spectral mixture",
        calibration=Calibration(pixel_width=0.42, pixel_height=0.42, unit="µm"),
        channel_names=[f"Band {i + 1}" for i in range(5)],
    )
    out.metadata["cellfolio_spectral_example"] = True
    for c, lut in zip(out.display.channels, ["Blue", "Cyan", "Green", "Yellow", "Red"]):
        c.lut = lut
        c.max = 19000
    return out


def common():
    return [
        choice("space", "Channel values", SPACE),
        Param(
            "background",
            "string",
            "",
            "Background per band",
            help="One value or a list in channel order. Blank means zero.",
            advanced=True,
        ),
        Param(
            "white",
            "string",
            "",
            "White for optical density",
            help="Blank uses the integer maximum or 1 for floating-point data.",
            advanced=True,
        ),
        number("offset", "Positive log offset", 1.0e-6, 1.0e-10, 1.0e7, advanced=True),
    ]


def reference():
    return [
        choice("source", "Reference spectra", SOURCES),
        Param(
            "matrix",
            "text",
            "",
            "Named reference rows",
            help="One source per line. Start with a name and a colon. Include one value per band.",
        ),
        Param(
            "indices",
            "string",
            "",
            "Saved areas",
            help="List numbers such as 1,2,4. Blank includes all saved areas.",
        ),
        choice("normalization", "Normalize references", NORM),
    ]


def outputs():
    return [
        choice("result", "Output", OUTPUTS),
        check("include_error", "Append residual magnitude", False),
    ]


def vector(text, c, default, title):
    raw = text.strip()
    if not raw:
        return np.full(c, default, float)
    items = re.split(r"[\s,;]+", raw)
    require(
        len(items) in (1, c) and not re.search(r"[,;]\s*[,;]", raw),
        f"{title} needs one number or a list of {c} values.",
    )
    return np.broadcast_to(np.array([finite(v, title, -1.0e12, 1.0e12) for v in items]), (c,))


def read_matrix(raw, c, limit=24):
    rows = []
    names = []
    for i, line in enumerate(u.strip() for u in raw.splitlines() if u.strip()):
        require(i < limit, f"Choose up to {limit} output components.")
        label, sep, values = line.partition(":")
        if not sep:
            values = label
            label = ""
        name = label.strip()[:70] or f"Source {i + 1}"
        require(name not in names, "Give every component a different name.")
        cells = re.split(r"[\s,;]+", values.strip())
        require(
            len(cells) == c and not re.search(r"[,;]\s*[,;]", values),
            f"{name} needs {c} values, one for each channel.",
        )
        rows.append([finite(v, "Reference value", -1.0e9, 1.0e9) for v in cells])
        names.append(name)
    require(rows, "Enter the reference rows or choose saved regions.")
    return names, np.array(rows)


def transform(img, space, background, white, offset):
    require(2 <= img.nc <= 96, "Use an RGB or multichannel image with at least two measured bands.")
    bg = vector(background, img.nc, 0, "Background")
    density = space == SPACE[1]
    if density:
        maximum = np.iinfo(img.data.dtype).max if img.data.dtype.kind == "u" else 1.0
        high = vector(white, img.nc, maximum, "White") - bg
        require(np.all(high > 0), "Specify white values higher than the background.")

    def apply(inputs):
        x = np.asarray(inputs, dtype=np.float64) - bg
        require(np.isfinite(x).all(), "Fix nonfinite channel values before measuring spectra.")
        if density:
            require(
                (x >= 0).all() and (x <= high * (1 + 1e-8)).all(),
                "For optical density, keep readings between the background and white for every band.",
            )
            x = -np.log(np.clip((x + offset) / (high + offset), 1.0e-300, 1.0))
        return x

    return apply


def normalize(data, normalization):
    ref = np.atleast_2d(data)
    if normalization == "As entered":
        return ref
    if normalization == "Unit length":
        scale = np.linalg.norm(ref, axis=1)
    elif normalization == "Unit peak":
        scale = np.abs(ref).max(1)
    else:
        require(np.all(ref >= 0), "Unit sums require nonnegative signatures.")
        scale = ref.sum(1)
    require((scale > 0).all(), "A reference is empty after background correction.")
    return ref / scale[:, None]


def regions(ctx, indices, apply, all_when_empty=False):
    img = ctx.img
    current = img.data[img.display.t, img.display.z]
    if all_when_empty and not indices.strip() and not ctx.session.roi_manager.rois and not ctx.roi:
        boxes = [(0, {"name": "Whole plane"}, 0, 0, np.ones((img.height, img.width), bool))]
    else:
        targets = picked(ctx, indices, -1, False)
        require(len(targets) <= 64, "Choose at most 64 spectral regions.")
        boxes = area_masks(img, targets, max(1, 80000000 // img.nc))
    values = []
    notes = []
    names = []
    for i, r, x, y, mask in boxes:
        h, w = mask.shape
        label = (r.get("name") or f"Area {i}")[:64]
        if label in names:
            label = f"{i} · {label}"
        n = 0
        mean = m2 = np.zeros(img.nc)
        rows = max(1, TILE // w)
        for j in range(0, h, rows):
            b = mask[j : j + rows]
            if not b.any():
                continue
            block = apply(current[:, y + j : y + j + len(b), x : x + w][:, b].T)
            bmean = block.mean(0)
            delta = bmean - mean
            m2 = m2 + np.square(block - bmean).sum(0) + delta**2 * (n * len(block) / (n + len(block)))
            mean = mean + delta * (len(block) / (n + len(block)))
            n += len(block)
        require(n > 0, "A reference area is empty.")
        names.append(label)
        values.append(mean)
        sd = np.sqrt(m2 / (n - 1)) if n > 1 else [None] * img.nc
        notes.append([label, n, *sd])
    return names, np.array(values), notes


def bands(img):
    return [str(i + 1) + " · " + (c.name or "Channel")[:65] for i, c in enumerate(img.display.channels)]


def curves(names, refs, ylabel):
    return {
        "title": "Spectral profiles",
        "x": list(range(1, refs.shape[1] + 1)),
        "x_label": "Channel",
        "y_label": ylabel,
        "series": [{"name": k, "values": r.tolist()} for k, r in zip(names, refs)],
    }


@op(
    "spectra.profile",
    "Measure channel spectra",
    SECTION,
    kind="analysis",
    scope_param=False,
    roi_aware=True,
    keywords=[
        "unmix",
        "channel profile",
        "reference",
        "fluorescence",
        "color",
        "RGB",
        "spectrometer",
        "mean",
        "region",
    ],
    params=[
        Param("indices", "string", "", "Saved areas"),
        choice("normalization", "Normalize", NORM),
        *common(),
    ],
)
def profile(ctx, indices, normalization, **args):
    """Measure channel means and sample deviations in the current Z/T plane. Supply numbered saved areas or use the active area. With no areas the entire plane is measured. Deviations are reported before normalization."""
    fn = transform(ctx.img, **args)
    names, values, notes = regions(ctx, indices, fn, True)
    mat = normalize(values, normalization)
    headers = bands(ctx.img)
    ctx.session.tables["Within-area SD"] = {"columns": ["Area", "Pixels", *headers], "rows": notes}
    return OpResult(
        table=labels("Area spectra", ["Area", *headers], [[k, *row] for k, row in zip(names, mat)]),
        plot=curves(names, mat, args["space"] if normalization == NORM[0] else normalization),
        message=f"Measured {len(names)} areas at Z {ctx.img.display.z + 1}, T {ctx.img.display.t + 1}.",
    )


class Fit:
    """Batched NNLS with a cached least-squares solution on each active face.

    Validate primal and dual feasibility per pixel. An independent Lawson–Hanson
    implementation handles the small subset that can cycle between faces.
    """

    def __init__(self, ref, positive):
        self.ref = ref
        self.scale = np.linalg.norm(ref, axis=1)
        require(np.all(self.scale > 0), "Remove empty source signatures.")
        self.unit = ref / self.scale[:, None]
        self.condition = np.linalg.cond(self.unit)
        require(self.condition < 1.0e6, "Reference spectra are redundant or too close to separate.")
        self.inverse = np.linalg.pinv(self.unit)
        self.positive = positive
        self.cache = {}
        self.bits = 1 << np.arange(len(ref))

    def solve(self, obs):
        out = obs @ self.inverse
        if not self.positive or np.all(out >= 0):
            return out / self.scale
        tol = np.maximum(1.0e-300, np.max(np.abs(obs), axis=1)) * 1.0e-11
        active = np.flatnonzero((out < 0).any(1))
        which = (out > 0) @ self.bits
        k = len(self.ref)
        for _ in range(k * 2 + 3):
            if not len(active):
                break
            members = which[active]
            order = np.argsort(members, kind="stable")
            ordered = members[order]
            boundaries = np.flatnonzero(np.diff(ordered)) + 1
            for ids in np.split(active[order], boundaries):
                mask = which[ids[0]]
                out[ids] = 0
                if not mask:
                    continue
                if mask not in self.cache:
                    cols = np.flatnonzero(self.bits & mask)
                    self.cache[mask] = (cols, np.linalg.pinv(self.unit[cols]))
                cols, inv = self.cache[mask]
                out[np.ix_(ids, cols)] = obs[ids] @ inv
            values = out[active]
            potential = (obs[active] - values @ self.unit) @ self.unit.T
            free = (members[:, None] & self.bits) > 0
            violation = np.where(free, -values, potential)
            pick = violation.argmax(1)
            bad = violation[np.arange(len(active)), pick] > tol[active]
            active = active[bad]
            which[active] ^= self.bits[pick[bad]]
        if len(active):
            from scipy.optimize import nnls

            require(
                len(active) < 4096,
                "Nonnegative fit is unstable. Choose more distinct signatures or use least squares.",
            )
            for i in active:
                out[i] = nnls(self.unit.T, obs[i])[0]
        np.maximum(out, 0, out=out)
        return out / self.scale


def ensure(ctx, n):
    img = ctx.img
    check_size(img.width, img.height, n, img.nz, img.nt)
    size = img.width * img.height * img.nt * img.nz
    require(
        sum(im.nbytes for im in ctx.session.images.values()) + size * n * 4 <= 400 * 1024**2,
        "Use a smaller image for this spectral result.",
    )
    require(size * img.nc * n <= 720_000_000, "Reduce the image size or number of components.")


def tiles(img):
    height = max(1, min(384, TILE // img.width))
    for t in range(img.nt):
        for z in range(img.nz):
            for y in range(0, img.height, height):
                sel = (t, z, slice(None), slice(y, y + height))
                raw = img.data[sel]
                yield sel, raw.reshape(img.nc, -1).T


def deposit(out, sel, block):
    require(
        np.max(np.abs(block)) < np.finfo("f").max,
        "Rescale the input or signatures to keep output in float range.",
    )
    out[sel] = block.T.reshape(out[sel].shape)


def make_image(img, data, names, title, unit="", error=False, split=False):
    calibration = copy.deepcopy(img.calibration)
    calibration.value_unit = unit
    result = LumenImage(data, name=title, axes="TZCYX", calibration=calibration, channel_names=names)
    result.display.mode = "single" if split or len(names) == 1 else "composite"
    result.display.t = img.display.t
    result.display.z = img.display.z
    for i, c in enumerate(result.display.channels):
        plane = data[:, :, i]
        c.lut = "Grays" if split or len(names) == 1 else COLORS[i % len(COLORS)]
        c.min = min(float(np.min(plane)), 0.0)
        c.max = max(float(np.max(plane)), c.min + 1.0e-10)
        c.visible = not (error and i == len(names) - 1)
        if not c.visible:
            c.lut = "Grays"
    return result


def project(
    ctx,
    apply,
    names,
    signature,
    *,
    result,
    include_error,
    positive=True,
    mean=None,
    scale=None,
    learn="",
    space=SPACE[0],
):
    img = ctx.img
    k = len(signature)
    lower = mean is not None
    require(1 <= k <= min(img.nc, 12), "Use up to 12 sources and at least one measured band per source.")
    require(result != "Fractions" or positive, "Fractions require a nonnegative model.")
    require(not positive or (signature >= 0).all(), "Nonnegative separation needs nonnegative source spectra.")
    size = img.width * img.height * img.nt * img.nz
    if positive:
        require(size * k * k <= 350_000_000, "Use fewer sources or a smaller stack with nonnegative fitting.")
    fit = Fit(signature, positive)
    estimated_nmf = positive and bool(learn)
    if fit.condition > 100:
        learn += " Closely related spectra can amplify noise."
    split = result.startswith("Residual") or lower and result == "Components"
    if result in OUTPUTS[:2]:
        channels = names[:]
    elif result == OUTPUTS[4]:
        channels = ["Residual RMS"]
    else:
        channels = bands(img)
    append = include_error and result != "Residual magnitude"
    if append:
        channels.append("Residual RMS")
    ensure(ctx, len(channels))
    dest = np.empty((img.nt, img.nz, len(channels), img.height, img.width), np.float32)
    per_band = np.zeros(img.nc)
    energy = np.zeros(img.nc)
    total = np.zeros(k)
    total_square = np.zeros(k)
    below = np.zeros(k)
    for sel, raw in tiles(img):
        signals = apply(raw)
        if estimated_nmf:
            require(np.all(signals >= 0), "NMF requires nonnegative measurements across all planes.")
        x = (signals - mean) / scale if lower else signals
        weights = fit.solve(x)
        pred = weights @ signature
        if lower:
            pred = mean + scale * pred
        diff = signals - pred
        per_band += np.sum(diff * diff, axis=0)
        energy += np.sum(signals * signals, axis=0)
        total += weights.sum(0)
        total_square += np.sum(weights * weights, axis=0)
        below += (weights < 0).sum(0)
        if result == "Components":
            block = weights
        elif result == "Fractions":
            norm = weights.sum(1, keepdims=True)
            block = np.divide(weights, norm, out=np.zeros_like(weights), where=norm > 0)
        elif result == "Reconstruction":
            block = pred
        elif result == "Residual channels":
            block = diff
        if append or result == "Residual magnitude":
            rms = np.sqrt(np.mean(diff * diff, axis=1, keepdims=True))
            block = np.column_stack([block, rms]) if append else rms
        deposit(dest, sel, block)
    headers = bands(img)
    ctx.session.tables["Residuals by channel"] = {
        "columns": ["Channel", "Signal RMS", "Residual RMS", "Relative residual"],
        "rows": [
            [h, np.sqrt(p / size), np.sqrt(e / size), np.sqrt(e / p) if p else None]
            for h, p, e in zip(headers, energy, per_band)
        ],
    }
    ctx.session.tables["Component statistics"] = {
        "columns": ["Component", "Mean", "RMS", "Negative (%)"],
        "rows": [
            [label, v / size, np.sqrt(q / size), 100 * b / size]
            for label, v, q, b in zip(names, total, total_square, below)
        ],
    }
    ratio = np.sqrt(per_band.sum() / energy.sum()) if energy.sum() > 0 else None
    ctx.session.tables["Separation checks"] = {
        "columns": [
            "Samples",
            "Bands",
            "Components",
            "Normalized condition number",
            "RMSE",
            "Relative residual",
        ],
        "rows": [[size, img.nc, k, fit.condition, np.sqrt(per_band.mean() / size), ratio]],
    }
    info = f"{k} components · normalized condition {fit.condition:.4g} · residual RMS {np.sqrt(per_band.mean() / size):.5g}."
    if append:
        info += " Residual RMS is hidden in the last channel."
    if space == SPACE[1]:
        info += " Residuals and reconstruction use optical density."
    output = make_image(img, dest, channels, "Separation · " + result, error=append, split=split)
    return OpResult(
        new_images=[output],
        table=labels(
            "Source signatures", ["Component", *headers], [[name, *vec] for name, vec in zip(names, signature)]
        ),
        plot=curves(names, signature, "Loading" if lower else "Reference"),
        message=info + " " + learn,
    )


@op(
    "spectra.unmix",
    "Unmix reference spectra",
    SECTION,
    kind="image",
    scope_param=False,
    roi_aware=True,
    keywords=[
        "unmixing",
        "bleedthrough",
        "cross talk",
        "stain",
        "deconvolution",
        "compensation",
        "color separation",
        "colour",
        "reference",
        "fluorescence",
        "NNLS",
    ],
    params=[*reference(), choice("solver", "Fit", SOLVE), *outputs(), *common()],
)
def separate(ctx, source, matrix, indices, normalization, solver, result, include_error, **args):
    """Separate measured bands into a new floating-point stack. Reference rows describe the signal in each measured band from one component. Use the same reference plane across all Z and T. Optical density expects transmitted light. Values are fitted coefficients. Component fractions divide each fit by its sum, with zero for empty fits."""
    img = ctx.img
    apply = transform(img, **args)
    if source == "Matrix":
        if not matrix.strip() and img.metadata.get("cellfolio_spectral_example"):
            matrix = DEMO_TEXT
        names, mat = read_matrix(matrix, img.nc, 12)
    else:
        names, mat, notes = regions(ctx, indices, apply)
        ctx.session.tables["Within-area SD"] = {"columns": ["Area", "Pixels", *bands(img)], "rows": notes}
    return project(
        ctx,
        apply,
        names,
        normalize(mat, normalization),
        positive=solver == SOLVE[0],
        result=result,
        include_error=include_error,
        space=args["space"],
    )


@op(
    "spectra.discover",
    "Discover spectral components",
    SECTION,
    kind="image",
    scope_param=False,
    keywords=[
        "unmixing",
        "blind separation",
        "NMF",
        "PCA",
        "dimensionality reduction",
        "spectral decomposition",
        "principal components",
        "nonnegative",
        "colour deconvolution",
    ],
    params=[
        choice("method", "Method", ["NMF", "PCA", "Standardized PCA"]),
        count("components", "Components", 2, 1, 12),
        *outputs(),
        *common(),
        count("samples", "Training pixels", 12000, 100, 100000, advanced=True),
        count("seed", "Seed", 42, 0, 2147483647, advanced=True),
        count("iterations", "NMF iteration limit", 400, 5, 1000, advanced=True),
    ],
)
def discover(ctx, method, components, result, include_error, samples, seed, iterations, **args):
    """Learn a basis from a random sample of all planes and project every pixel. NMF uses nonnegative factors with unit peaks. PCA uses signed loadings and centered samples. Review the reference curves and residuals. Estimated components are exploratory."""
    img = ctx.img
    apply = transform(img, **args)
    k = components
    n = img.nt * img.nz * img.height * img.width
    sampled = min(n, samples)
    require(
        k <= img.nc and sampled >= k + 1,
        "Choose fewer components than training pixels and at most one per measured band.",
    )
    require(sampled * img.nc <= 4000000, "Choose fewer training samples.")
    idx = np.random.default_rng(seed).choice(n, sampled, replace=False)
    t, z, y, x = np.unravel_index(idx, (img.nt, img.nz, img.height, img.width))
    data = apply(img.data[t, z, :, y, x])
    positive = method == "NMF"
    mean = scale = None
    note = f"Estimated from {sampled} sampled pixels. "
    if positive:
        from sklearn.decomposition import NMF
        from sklearn.exceptions import ConvergenceWarning

        require(np.all(data >= 0) and np.any(data > 0), "NMF requires nonnegative measurements with signal.")
        require(
            sampled * img.nc * k * iterations < 3_000_000_000,
            "Reduce NMF training pixels, iterations or components.",
        )
        model = NMF(n_components=k, max_iter=iterations, init="nndsvda", random_state=seed, tol=1.0e-5)
        with warnings.catch_warnings(record=True) as flags:
            warnings.simplefilter("always", ConvergenceWarning)
            model.fit(data / np.max(data))
        limited = any(issubclass(w.category, ConvergenceWarning) for w in flags)
        if limited:
            note += "NMF reached its iteration limit. Check alternative settings."
        ctx.session.tables["NMF training"] = {
            "columns": ["Total pixels", "Sampled", "Seed", "Iterations", "Reached limit", "Relative fit error"],
            "rows": [
                [
                    n,
                    sampled,
                    seed,
                    model.n_iter_,
                    "Yes" if limited else "No",
                    model.reconstruction_err_ / np.linalg.norm(data / np.max(data)),
                ]
            ],
        }
        ref = normalize(model.components_, "Unit peak")
        names = [f"Source {i + 1}" for i in range(k)]
    else:
        mean = data.mean(0)
        scale = np.ones(img.nc) if method == "PCA" else data.std(0, ddof=1)
        require(np.all(scale > 0), "Remove constant bands or use unscaled PCA.")
        _, singular, ref = np.linalg.svd((data - mean) / scale, full_matrices=False)
        require(
            singular[k - 1] > singular[0] * 1.0e-10,
            "Use fewer components. Sampled channels are linearly dependent.",
        )
        variance = singular**2 / (sampled - 1)
        fraction = variance / variance.sum()
        ctx.session.tables["Explained variance"] = {
            "columns": ["Component", "Variance", "Explained (%)", "Cumulative (%)"],
            "rows": [
                [f"PC {i + 1}", v, 100 * fraction[i], 100 * fraction[: i + 1].sum()]
                for i, v in enumerate(variance)
            ],
        }
        ctx.session.tables["PCA scaling"] = {
            "columns": ["Channel", "Mean", "Divisor"],
            "rows": list(zip(bands(img), mean, scale)),
        }
        # Orient each axis consistently for replay and plotting.
        ref = ref[:k]
        ref *= np.sign(ref[np.arange(k), np.abs(ref).argmax(1)])[:, None]
        names = [f"PC {i + 1}" for i in range(k)]
        note += f"{100 * fraction[:k].sum():.3g}% of sampled variance retained."
    return project(
        ctx,
        apply,
        names,
        ref,
        result=result,
        include_error=include_error,
        positive=positive,
        mean=mean,
        scale=scale,
        learn=note,
        space=args["space"],
    )


@op(
    "spectra.mix",
    "Mix channels with a matrix",
    SECTION,
    kind="image",
    scope_param=False,
    keywords=[
        "unmixing",
        "channel mixer",
        "RGB",
        "linear combination",
        "channel math",
        "recombine",
        "compensation",
        "color transform",
        "add",
        "subtract",
    ],
    params=[
        Param(
            "matrix",
            "text",
            "",
            "Output weights",
            help="One name and row per output. Provide one weight for each original channel.",
        ),
        Param("bias", "string", "", "Output offsets"),
        check("clip", "Set negative values to zero"),
        *common(),
    ],
)
def mix(ctx, matrix, bias, clip, **args):
    """One row per output channel. Multiply each input by its weight, sum the results and add the output offset. Signed values are supported. Each frame and slice is transformed independently."""
    img = ctx.img
    apply = transform(img, **args)
    if matrix.strip():
        names, mat = read_matrix(matrix, img.nc)
    else:
        require(img.nc <= 24, "Enter up to 24 channel combinations.")
        names = [channel.name or f"Output {i + 1}" for i, channel in enumerate(img.display.channels)]
        mat = np.eye(img.nc)
    offset = vector(bias, len(names), 0, "Output offsets")
    ensure(ctx, len(names))
    dest = np.empty((img.nt, img.nz, len(names), img.height, img.width), np.float32)
    for sel, raw in tiles(img):
        block = apply(raw) @ mat.T + offset
        deposit(dest, sel, np.maximum(0, block) if clip else block)
    output = make_image(img, dest, names, "Mixed channels")
    if len(names) == 3:
        for ch, lut in zip(output.display.channels, ("Red", "Green", "Blue")):
            ch.lut = lut
    return OpResult(
        new_images=[output],
        table=labels(
            "Channel mixer",
            ["Output", "Offset", *bands(img)],
            [[name, off, *v] for name, off, v in zip(names, offset, mat)],
        ),
        message="Applied the weights to all slices and frames.",
    )
