"""Replayable image restoration with explicit forward and adjoint operators.

H maps an image to a blurred observation on the same grid. Reflection copies
edge samples, so its adjoint must sum those copies. FFTs speed up convolution
without changing the choice of boundary conditions. Samples are never clipped
to an 8-bit display range in this module.
"""

from __future__ import annotations

import copy
import math

import numpy as np
from core import require
from image_files import check_size
from lumen.core.image import LumenImage
from lumen.core.registry import OpResult, Param, op
from pixel_ops import check, choice, count, labels, number
from scipy import fft, special
from scipy import ndimage as ndi

GROUP = "Process/Restore detail"
MODES = ["Richardson–Lucy", "Landweber", "Least squares · CG", "Wiener", "Smoothness · CG"]
PSFS = ["Gaussian", "Motion", "Disk", "Airy", "Measured image"]
EDGES = ["Reflect", "Zero", "Periodic"]
DIMS = ["2D planes", "3D volumes"]
OUT = ["Restored", "Predicted blur", "Residual"]
GUIDE = {
    "interpretation": "Restoration estimates an image from a blur model. Check the point spread function (PSF), boundaries and residuals. Record estimates separately from original observations. Sharp edges and tiny structures can be artifacts.",
    "kernel": "A measured PSF is a separate open image sampled on the same pixel grid. Choose a channel and the active time. The 2D fit takes the active slice. Use a cropped, odd-sized window centered on the measured response. Positive mass is normalized to one.",
    "methods": {
        "Richardson–Lucy": "For nonnegative measurements with Poisson noise. Optional total-variation denoising after each update reduces roughness. Background is part of the predicted signal.",
        "Landweber": "Projected gradient steps for least squares. The step size uses an upper bound on the squared operator norm. Early stopping can limit noise amplification.",
        "Least squares · CG": "Conjugate gradients solve the normal equations with a ridge penalty. Optional positivity is applied after convergence.",
        "Smoothness · CG": "Conjugate gradients with a first-difference penalty and free boundaries. Optional positivity is applied after convergence.",
        "Wiener": "Fourier inverse with a constant noise-to-signal power ratio. Reflect and Zero solve on the extended image and crop the result. Periodic solves on the original grid.",
    },
    "examples": [
        {
            "label": "Restore spots",
            "sources": [{"sample": "spots"}],
            "recipe": {"steps": [{"op": "restore.detail", "params": {"iterations": 8, "sigma": 1.1}}]},
        },
        {
            "label": "Motion and inverse",
            "sources": [{"sample": "rgb"}],
            "recipe": {
                "steps": [
                    {"op": "restore.blur", "params": {"kernel": "Motion", "length": 7, "angle": 20}},
                    {
                        "op": "restore.detail",
                        "params": {
                            "method": "Wiener",
                            "kernel": "Motion",
                            "length": 7,
                            "angle": 20,
                            "penalty": 0.001,
                        },
                    },
                ]
            },
        },
    ],
}


def optics():
    return [
        choice("dimension", "Process", DIMS),
        choice("kernel", "Point spread function", PSFS),
        number("sigma", "Gaussian σ (px)", 1.25, 0.12, 50),
        number("z_sigma", "Axial σ (slices)", 0.8, 0.12, 16, advanced=True),
        number("radius", "Disk / first dark ring (px)", 2.0, 0.25, 56, advanced=True),
        number("length", "Motion length (px)", 7.0, 0.5, 160, advanced=True),
        number("angle", "Motion angle (°)", 0.0, -360.0, 360.0, advanced=True),
        Param("measured", "image", None, "PSF image", advanced=True),
        count("channel", "PSF channel", 1, 1, 96, advanced=True),
        number("dark", "PSF background", 0.0, -1.0e9, 1.0e9, advanced=True),
        choice("center", "PSF center", ["As given", "Peak", "Centroid"], advanced=True),
    ]


def gaussian(s):
    v = np.arange(-math.ceil(4 * s), math.ceil(4 * s) + 1) / s
    return np.exp(-0.5 * v * v)


def psf(ctx, dimension, kernel, sigma, z_sigma, radius, length, angle, measured, channel, dark, center):
    volume = dimension == DIMS[1]
    if kernel == "Measured image":
        require(measured, "Choose a second open image containing the point spread function.")
        src = ctx.get_image(measured)
        require(src is not ctx.img and channel <= src.nc, "Choose another image and a valid reference channel.")
        area = src.data[src.display.t, :, channel - 1]
        if not volume:
            area = area[src.display.z]
        require(not volume or len(area) > 1, "Use a PSF with multiple slices for a volume.")
        require(
            area.size <= 2_000_000 and all(v % 2 for v in area.shape),
            "Crop the measured PSF to odd dimensions and at most two million samples.",
        )
        require(np.isfinite(area).all(), "The PSF contains missing or infinite values.")
        p = np.maximum(area.astype(np.float64) - dark, 0.0)
        require(np.any(p), "The PSF is empty after background subtraction.")
        if center != "As given":
            location = np.unravel_index(p.argmax(), p.shape) if center == "Peak" else ndi.center_of_mass(p)
            p = ndi.shift(
                p, np.array(p.shape) // 2 - location, order=1, mode="grid-constant", cval=0.0, prefilter=False
            )
    else:
        if kernel == "Gaussian":
            line = gaussian(sigma)
            p = np.outer(line, line)
        elif kernel == "Motion":
            # Deposit a centered line using triangular subpixel weights.
            h = math.ceil(length / 2)
            p = np.zeros((h * 2 + 1, h * 2 + 1))
            a = np.deg2rad(angle)
            steps = np.linspace(-length / 2, length / 2, 1 + 2 * math.ceil(24 * length))
            x = h + steps * np.cos(a)
            y = h + steps * np.sin(a)
            left = np.floor(x).astype(int)
            top = np.floor(y).astype(int)
            for i in [0, 1]:
                for j in [0, 1]:
                    wt = np.maximum(0, 1 - np.abs(left + i - x)) * np.maximum(0, 1 - np.abs(top + j - y))
                    np.add.at(p, ((top + j).clip(0, 2 * h), (left + i).clip(0, 2 * h)), wt)
        else:
            r = math.ceil(radius * (4 if kernel == "Airy" else 1))
            y, x = np.ogrid[-r : r + 1, -r : r + 1]
            if kernel == "Disk":
                p = np.zeros((2 * r + 1, 2 * r + 1))
                for u in (np.arange(6) - 2.5) / 6:
                    for v in (np.arange(6) - 2.5) / 6:
                        p += (x + u) ** 2 + (y + v) ** 2 <= radius**2
            else:
                q = 3.8317059702075125 * np.hypot(x, y) / radius
                p = np.square(np.divide(2 * special.j1(q), q, where=q > 0, out=np.ones_like(q)))
        if volume:
            z = gaussian(z_sigma)
            require(p.size * len(z) <= 2000000, "Choose a smaller 3D PSF.")
            p = z[:, None, None] * p[None]
    require(p.sum() > 0, "The point spread function is empty.")
    return p / p.sum()


class Forward:
    """Linear map from the original grid to a same-size cropped observation."""

    def __init__(self, shape, p, boundary):
        require(
            len(shape) == p.ndim and all(s % 2 == 1 for s in p.shape),
            "Use an odd PSF in the same dimension as the image.",
        )
        self.boundary = boundary
        self.shape = shape
        self.radius = [k // 2 if boundary != "Periodic" else 0 for k in p.shape]
        self.extent = tuple(n + 2 * r for n, r in zip(shape, self.radius))
        require(
            all(k <= n for n, k in zip(self.extent, p.shape)), "Use a smaller kernel on this periodic image."
        )
        self.core = tuple(slice(k, k + s) for k, s in zip(self.radius, shape))
        kernel = np.zeros(self.extent)
        kernel[tuple(slice(0, s) for s in p.shape)] = p
        kernel = np.roll(kernel, [-(s // 2) for s in p.shape], axis=tuple(range(p.ndim)))
        self.freq = fft.rfftn(kernel)
        self.index = [np.pad(np.arange(n), r, mode="symmetric") for r, n in zip(self.radius, shape)]
        self.mass = np.maximum(self.adjoint(np.ones(shape)), 0.0)

    def extend(self, x):
        if self.boundary == "Periodic":
            return x
        return np.pad(
            x, [(r, r) for r in self.radius], mode="symmetric" if self.boundary == "Reflect" else "constant"
        )

    def forward(self, x):
        return fft.irfftn(fft.rfftn(self.extend(x)) * self.freq, self.extent)[self.core].copy()

    def adjoint(self, y):
        if self.boundary == "Periodic":
            padded = y
        else:
            padded = np.zeros(self.extent)
            padded[self.core] = y
        conv = fft.irfftn(fft.rfftn(padded) * np.conj(self.freq), self.extent)
        if self.boundary != "Reflect":
            return conv[self.core].copy()
        for axis, (n, r) in enumerate(zip(self.shape, self.radius)):
            if not r:
                continue
            extended = np.moveaxis(conv, axis, 0)
            center = extended[r : r + n].copy()
            np.add.at(center, self.index[axis][:r], extended[:r])
            np.add.at(center, self.index[axis][-r:], extended[-r:])
            conv = np.moveaxis(center, 0, axis)
        return conv

    def wiener(self, data, penalty):
        denom = np.abs(self.freq) ** 2 + penalty
        filt = np.divide(np.conj(self.freq), denom, where=denom > 1.0e-15, out=np.zeros_like(self.freq))
        return fft.irfftn(fft.rfftn(self.extend(data)) * filt, self.extent)[self.core].copy()


def roughness(x):
    """DᵀD with first differences, no penalty across opposite boundaries."""
    y = np.zeros_like(x)
    for d in range(x.ndim):
        values = np.moveaxis(y, d, 0)
        delta = np.diff(np.moveaxis(x, d, 0), axis=0)
        values[1:] += delta
        values[:-1] -= delta
    return y


def inner(x, y):
    return float(np.sum(x * y))


def restore(a, obs, method, iterations, penalty, background, damping, positive, tol, tv):
    original = obs.astype(float)
    require(np.isfinite(original).all(), "Mask or replace nonfinite samples before restoration.")
    target = original - background
    norm = max(float(np.max(np.abs(original))), abs(background))
    if norm == 0:
        return target, [[0, 0.0, 0.0]]
    y = target / norm
    history = []

    def record(step, estimate, change, residual):
        rms = norm * np.sqrt(np.mean(residual**2))
        relative = np.linalg.norm(change.ravel()) / max(np.linalg.norm(estimate.ravel()), 1.0e-24)
        history.append([step, rms, relative])
        return tol > 0 and relative <= tol

    if method == "Wiener":
        x = a.wiener(y, penalty)
        if positive:
            np.maximum(x, 0.0, out=x)
        record(1, x, x - y, a.forward(x) - y)
        return norm * x, history
    if method in ("Least squares · CG", "Smoothness · CG"):
        beta = a.adjoint(y)
        x = np.zeros_like(y)
        r = beta.copy()
        p = r.copy()
        residual = -y.copy()
        q = inner(r, r)
        start = q
        for it in range(1, iterations + 1):
            v = a.forward(p)
            w = a.adjoint(v) + penalty * (roughness(p) if method == "Smoothness · CG" else p)
            denom = inner(p, w)
            if denom <= 0 or q <= 1.0e-27 * start:
                break
            step = q / denom
            x += step * p
            residual += step * v
            r -= step * w
            if record(it, x, step * p, residual):
                break
            qnext = inner(r, r)
            p = r + (qnext / q) * p
            q = qnext
        if positive:
            np.maximum(x, 0.0, out=x)
            if history:
                history[-1][1] = norm * np.sqrt(np.mean((a.forward(x) - y) ** 2))
        if not history:
            record(0, x, x, a.forward(x) - y)
        return norm * x, history
    factor = damping / (max(a.mass.max(), 1.0) + penalty)
    if method == "Richardson–Lucy":
        require(
            background >= 0 and original.min() >= 0,
            "Richardson–Lucy requires nonnegative data and background. Choose a least-squares method for signed samples.",
        )
        x = np.full_like(y, max(y.mean(), 1.0e-7))
        floor = 1.0e-12
        if tv > 0:
            from skimage.restoration import denoise_tv_chambolle
    else:
        x = y.copy()
        if positive:
            np.maximum(x, 0.0, out=x)
    prediction = a.forward(x)
    for it in range(1, iterations + 1):
        if method == "Richardson–Lucy":
            ratio = (original / norm) / np.maximum(floor, prediction + background / norm)
            update = a.adjoint(ratio)
            estimate = x * np.divide(
                np.maximum(0.0, update), a.mass, out=np.ones_like(update), where=a.mass > floor
            )
            if tv > 0:
                estimate = denoise_tv_chambolle(estimate, weight=tv, max_num_iter=12, channel_axis=None)
                np.maximum(estimate, 0.0, out=estimate)
        else:
            estimate = x + factor * (a.adjoint(y - prediction) - penalty * x)
            if positive:
                np.maximum(estimate, 0.0, out=estimate)
        change = estimate - x
        x = estimate
        prediction = a.forward(x)
        if record(it, x, change, prediction - y):
            break
    return norm * x, history


def diagnostics(ctx, p):
    img = ctx.img
    steps = [img.calibration.pixel_depth, img.calibration.pixel_height, img.calibration.pixel_width][-p.ndim :]
    names = "ZYX"[-p.ndim :]
    rows = []
    for i, (name, step) in enumerate(zip(names, steps)):
        weights = p.sum(axis=tuple(j for j in range(p.ndim) if j != i))
        u = np.arange(len(weights)) - len(weights) // 2
        center = weights @ u
        width = np.sqrt(np.sum((u - center) ** 2 * weights))
        rows.append([name, len(weights), center, width, step, step * width])
    ctx.session.tables["PSF axes"] = {
        "columns": [
            "Axis",
            "Extent",
            "Centroid (px)",
            "SD (px)",
            "Grid spacing",
            "SD (" + (img.calibration.unit or "px") + ")",
        ],
        "rows": rows,
    }
    ctx.session.tables["PSF summary"] = {
        "columns": ["Dimensions", "Sum", "Peak", "Effective samples"],
        "rows": [[p.ndim, p.sum(), p.max(), 1 / inner(p, p)]],
    }


@op(
    "restore.psf",
    "Build a point spread function",
    GROUP,
    kind="image",
    scope_param=False,
    params=optics(),
    keywords=["psf", "point spread", "deconvolution", "optical", "airy", "gaussian", "motion", "kernel"],
)
def build(ctx, **args):
    """Build a centered, unit-sum PSF using the input pixel grid. The analytic 3D models combine a lateral profile with an independent Gaussian axial profile. Use measured PSFs to model directional aberrations."""
    p = psf(ctx, **args)
    diagnostics(ctx, p)
    cal = copy.deepcopy(ctx.img.calibration)
    cal.value_unit = ""
    result = LumenImage(
        p.astype("f"),
        name="PSF · " + args["kernel"],
        axes="ZYX"[-p.ndim :],
        calibration=cal,
        channel_names=["Point response"],
    )
    result.display.z = result.nz // 2
    v = p.reshape(-1, p.shape[-1])
    center = v[len(v) // 2]
    plot = {
        "title": "PSF cross section",
        "x_label": "X offset (px)",
        "y_label": "Weight",
        "x": (np.arange(len(center)) - len(center) // 2).tolist(),
        "series": [{"name": "PSF", "values": center.tolist()}],
    }
    return OpResult(
        new_images=[result],
        plot=plot,
        message="Normalized kernel. Reference and target must have the same sampling.",
    )


def common():
    return [
        choice("boundary", "Edges", EDGES),
        number("background", "Background", 0, -1.0e10, 1.0e10, advanced=True),
        *optics(),
    ]


@op(
    "restore.detail",
    "Restore detail · deconvolution",
    GROUP,
    kind="image",
    scope_param=False,
    keywords=[
        "PSF",
        "inverse",
        "deblur",
        "blur",
        "Richardson Lucy",
        "Landweber",
        "Wiener",
        "CGLS",
        "total variation",
        "restore",
        "regularization",
        "deconvolution",
        "3D",
    ],
    params=[
        choice("method", "Method", MODES),
        count("iterations", "Iteration limit", 10, 1, 160),
        number("penalty", "Regularization", 0.01, 0, 50),
        choice("result", "Output", OUT),
        *common(),
        check("positive", "Nonnegative output", True, advanced=True),
        number("damping", "Landweber step", 0.95, 0.01, 1.9, advanced=True),
        number("tol", "Relative stop · 0 for fixed", 0.0, 0.0, 1.0, advanced=True),
        number("tv", "TV denoising · Lucy", 0.0, 0.0, 0.5, advanced=True),
    ],
)
def detail(ctx, method, iterations, penalty, background, damping, positive, tol, tv, boundary, result, **args):
    """Estimate a new image from blurred observations. Choose one PSF for all channels, Z planes and frames. Inspect residuals before using the result. Regularization controls noise amplification and cannot recreate missing information."""
    return process(
        ctx,
        boundary,
        background,
        result,
        {
            "method": method,
            "iterations": iterations,
            "penalty": penalty,
            "damping": damping,
            "positive": positive,
            "tol": tol,
            "tv": tv,
        },
        args,
    )


@op(
    "restore.blur",
    "Blur with a point spread function",
    GROUP,
    kind="image",
    scope_param=False,
    params=common(),
    keywords=["PSF", "simulate", "blur", "motion", "point spread", "disk", "airy", "convolution", "3D"],
)
def blur(ctx, boundary, background, **args):
    """Apply a unit-sum model of blur and add an optional constant background. For volumes all slices of each channel are processed together."""
    return process(ctx, boundary, background, "Blurred", None, args)


def process(ctx, boundary, background, result, settings, args):
    img = ctx.img
    volume = args["dimension"] == DIMS[1]
    require(not volume or img.nz > 1, "Use multiple Z slices for volume deconvolution.")
    p = psf(ctx, **args)
    dims = img.data.shape[-2:]
    if volume:
        dims = (img.nz, *dims)
    count = img.data.size // math.prod(dims)
    footprint = math.prod(s + (k - 1 if boundary != "Periodic" else 0) for k, s in zip(p.shape, dims))
    iters = 1 if not settings or settings["method"] == "Wiener" else settings["iterations"]
    tv = bool(settings and settings["tv"] and settings["method"] == MODES[0])
    require(
        footprint <= (3_000_000 if tv else 5_000_000)
        and footprint * iters * count <= (45_000_000 if tv else 150_000_000)
        and count * iters <= 40000,
        "Choose a smaller area, fewer iterations or separate planes for this restoration.",
    )
    require(
        sum(v.nbytes for v in ctx.session.images.values()) + img.data.size * 4 <= 400 * 1024**2,
        "Use a smaller input for this 32-bit result.",
    )
    check_size(img.width, img.height, img.nc, img.nz, img.nt)
    diagnostics(ctx, p)
    a = Forward(dims, p, boundary)
    data = np.empty(img.data.shape, dtype=np.float32)
    rows = []
    steps = []
    errors = []
    for t in range(img.nt):
        for c in range(img.nc):
            for z in [None] if volume else range(img.nz):
                indices = (t, slice(None) if volume else z, c)
                raw = img.data[indices].astype(float)
                require(np.isfinite(raw).all(), "Input images must have finite samples.")
                if settings:
                    est, trace = restore(a, raw, background=background, **settings)
                    predicted = a.forward(est) + background
                    residual = raw - predicted
                    err = np.sqrt(np.mean(residual**2))
                    errors.append(err)
                    src = {"Restored": est, "Predicted blur": predicted, "Residual": residual}[result]
                    steps.extend([[t + 1, z + 1 if z is not None else "Volume", c + 1, *v] for v in trace])
                    actual = trace[-1][0]
                else:
                    src = a.forward(raw) + background
                    err = actual = None
                require(
                    np.isfinite(src).all() and np.abs(src).max() <= np.finfo("f").max,
                    "Restoration diverged. Use fewer iterations or stronger regularization.",
                )
                # Eliminate roundoff with nonnegative convolution. Preserve signed signals.
                if (
                    (not settings or result == "Predicted blur")
                    and raw.min() >= 0
                    and background >= 0
                    and (not settings or settings["positive"])
                ):
                    np.maximum(src, 0, out=src)
                data[indices] = src
                rows.append(
                    [
                        t + 1,
                        z + 1 if z is not None else "Volume",
                        c + 1,
                        actual,
                        err,
                        float(src.min()),
                        float(src.mean()),
                        float(src.max()),
                    ]
                )
    title = "Point spread blur" if not settings else settings["method"] + " · " + result
    output = LumenImage(
        data,
        name=title,
        axes="TZCYX",
        calibration=copy.deepcopy(img.calibration),
        channel_names=[c.name for c in img.display.channels],
    )
    output.display.mode = img.display.mode
    output.display.c = img.display.c
    output.display.z = img.display.z
    output.display.t = img.display.t
    for new, old in zip(output.display.channels, img.display.channels):
        new.lut = old.lut
        new.visible = old.visible
        if result != "Residual":
            new.min, new.max = old.min, old.max
            new.gamma = old.gamma
            new.inverted = old.inverted
    if steps:
        ctx.session.tables["Solver iterations"] = {
            "columns": ["Time", "Slice", "Channel", "Iteration", "RMSE", "Relative change"],
            "rows": steps,
        }
    plot = None
    if iters > 1 and steps and len(steps) > 1:
        labels_by_iter = {}
        for *_, iteration, rms, _ in steps:
            labels_by_iter.setdefault(iteration, []).append(rms)
        if len(labels_by_iter) > 1:
            plot = {
                "title": "Restoration convergence",
                "x_label": "Iteration",
                "y_label": "RMSE",
                "x": sorted(labels_by_iter),
                "series": [
                    {
                        "name": "Mean RMSE (running fits)",
                        "values": [np.mean(labels_by_iter[k]) for k in sorted(labels_by_iter)],
                    }
                ],
            }
    unit = "volume" if volume else "plane"
    msg = args["kernel"] + " PSF · " + boundary + " · " + str(count) + " " + unit + ("s" if count != 1 else "")
    if errors:
        msg += f" · mean residual RMS {np.mean(errors):.5g}. Inspect artifacts before measuring."
    if args["kernel"] == "Measured image":
        msg += " The supplied PSF uses its original grid. Check the sampling."
    return OpResult(
        new_images=[output],
        plot=plot,
        table=labels(
            "Restored images" if settings else "Blurred images",
            ["Time", "Slice", "Channel", "Iterations", "Residual RMS", "Min", "Mean", "Max"],
            rows,
        ),
        message=msg,
    )
