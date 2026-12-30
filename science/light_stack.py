"""Exposure brackets and editable stack reductions in the local image session.

Shifts are applied to a working copy only. Statistics use independent component
samples; display levels and graph annotations never enter the calculation.
"""

from __future__ import annotations

import copy
import math
import re
from dataclasses import dataclass

import numpy as np
from scipy import ndimage as ndi

from core import finite, integer, require
from dynamic_range import COEFFICIENTS, SCENE, scene, srgb, to_linear
from light_ops import INPUT
from camera_raw import rgb_image
from lumen.core.image import LumenImage
from lumen.core.registry import op, OpResult, Param
from pixel_ops import choice, count, number, check


SOURCES = ["Automatic", "Open images", "Z slices", "Time frames"]
ALIGN = ["None", "Pixel", "Subpixel"]
OPS = [
    "Median",
    "Mean",
    "Maximum",
    "Minimum",
    "Range",
    "Mid-range",
    "Total",
    "Standard deviation",
    "Variance",
    "Skewness",
    "Kurtosis",
    "Entropy",
    "Percentile",
    "Trimmed mean",
    "Sigma-clipped mean",
    "RMS",
    "Median absolute deviation",
    "Coefficient of variation",
    "Interquartile range",
    "Maximum index",
    "Minimum index",
]
HDR = ["HDR radiance", "Exposure fusion"]
COMMON = [
    choice("axis", "Combine", SOURCES),
    Param(
        "images",
        "string",
        "",
        "Inputs",
        help="Image, slice or frame numbers from 1, e.g. 1,3,5 or 2-9. Blank includes all.",
    ),
    choice("align", "Align translations", ALIGN),
    count("reference", "Anchor in list (0 = middle)", 0, 0, 512, advanced=True),
    Param(
        "offsets",
        "text",
        "",
        "Additional XY shifts",
        advanced=True,
        help="One X,Y pair per chosen input, in pixels. Positive values shift right and down. Blank adds no correction.",
    ),
    check("crop", "Crop to common area", True, advanced=True),
    count("max_shift", "Largest shift (px)", 96, 1, 4096, advanced=True),
]
GUIDE = {
    "selection": "Choose open images at their current Z/T or the Z slices or time frames of the active image. List indices from 1 in images, or leave empty. The anchor counts from 1 in the chosen list. Automatic uses open images when more than one exists, otherwise Z then time.",
    "alignment": "Pixel and Subpixel estimate translations by phase correlation. Additional XY shifts are in pixels, positive right and down. With crop off, missing edge samples are excluded. Check reported shifts and common area.",
    "stack": "Statistical operators use stored values per channel unless Linear light is chosen. Population standard deviation and variance, standardized third moment and Pearson kurtosis, Shannon entropy of exact stored or interpolated codes in bits. Undefined standardized moments of constant data use zero. Maximum and minimum index return input numbers from 1, first on ties.",
    "exposures": "Offsets in stops relative to the anchor. A longer exposure has positive EV. Enter one value per input in ev, e.g. -2,0,2. Without explicit values, Automatic tries shutter × ISO / f-number² then estimates from overlapping, unclipped pixels. Use linear RAW development or consistent sRGB processing for radiance.",
    "ghost": "A threshold in stops suppresses well-exposed samples that disagree with the anchor. Disable with 0. Review motion edges and highlights. Fusion blends contrast, saturation and exposure pyramids for appearance. Radiance yields a relative light estimate, not calibrated radiometry.",
    "example": {
        "sources": [{"sample": "hdr", "bracket": ev} for ev in [-4, 0, 4]],
        "recipe": {
            "steps": [{"op": "light.merge", "params": {"ev": "-4,0,4"}}],
            "tone": {"curve": "Photographic", "white": 4, "compression": 95},
        },
    },
}


@dataclass
class Frame:
    array: np.ndarray
    label: str
    index: int
    ev: float | None
    parent: object


def indices(raw, n):
    if not raw.strip():
        return list(range(n))
    out = []
    for token in re.split(r"[\s,;]+", raw.strip()):
        a, sep, b = token.partition("-")
        first = integer(a, "Input number", 1, n) - 1
        last = integer(b, "Last input", 1, n) - 1 if sep else first
        direction = 1 if first <= last else -1
        out.extend(range(first, last + direction, direction))
        require(len(out) <= 512, "Select at most 512 inputs.")
    require(len(out) == len(set(out)), "Each input can be chosen only once.")
    return out


def ev_of(source, meta):
    if "ev" in meta:
        return meta["ev"]
    values = meta.get("camera", {}).get("exposure") or meta.get("exposure")
    if values:
        try:
            t, iso, f = [float(values[k]) for k in ("shutter_speed", "iso_speed", "aperture")]
            value = math.log2(t * iso / (100 * f * f))
            return value + float(source.get("develop", {}).get("exposure", 0)) if math.isfinite(value) else None
        except (KeyError, TypeError, ValueError, ZeroDivisionError, OverflowError):
            return None


def collect(ctx, axis, images, photo):
    opened = list(ctx.session.images.values())
    a = ctx.img
    if axis == "Automatic":
        axis = "Open images" if len(opened) > 1 else "Z slices" if a.nz > 1 else "Time frames"
    n = {"Open images": len(opened), "Z slices": a.nz, "Time frames": a.nt}[axis]
    ids = indices(images, n)
    require(
        2 <= len(ids) <= (12 if photo else 512),
        "Use 2–12 inputs for a merge." if photo else "Use 2–512 images, slices or frames.",
    )
    frames = []
    for i in ids:
        im = opened[i] if axis == "Open images" else a
        z = i if axis == "Z slices" else im.display.z
        t = i if axis == "Time frames" else im.display.t
        label = im.name if axis == "Open images" else f"{'Z' if axis == 'Z slices' else 'T'} {i + 1}"
        arr = np.moveaxis(im.data[t, z], 0, -1)
        if photo:
            require(
                im.nc in (1, 3) and im.dtype.kind in "uf",
                "Merge unsigned or floating-point gray or RGB planes.",
            )
            require(
                getattr(im, "_cf_alpha", None) is None or im._cf_alpha.min() == 255,
                "Flatten transparency over a common background before exposure merging.",
            )
        require(np.isfinite(arr).all(), "Replace NaN and infinite input samples before stacking.")
        if frames:
            first = frames[0]
            require(first.array.shape == arr.shape, "Match input widths, heights and channel counts first.")
            c, b = first.parent.calibration, im.calibration
            require(
                c.unit == b.unit
                and np.allclose(
                    [c.pixel_width, c.pixel_height], [b.pixel_width, b.pixel_height], rtol=1e-5, atol=0
                ),
                "Match pixel calibration across the selected images first.",
            )
            if not photo:
                require(arr.dtype == first.array.dtype, "Use the same pixel type for a statistics stack.")
            elif im.nc == 3:
                require(
                    getattr(first.parent, "_cf_scene_color", SCENE) == getattr(im, "_cf_scene_color", SCENE),
                    "Convert inputs to the same working color space.",
                )
        frames.append(Frame(arr, label, i + 1, getattr(im, "_cf_ev", None), im))
    return frames


def working(data, transfer):
    if transfer is None:
        return data.astype(np.float32, copy=False)
    require(data.dtype.kind in "uf", "Linear light requires unsigned integers or float data.")
    array = data.astype(np.float32, copy=False)
    if data.dtype.kind == "u":
        array = array / float(np.iinfo(data.dtype).max)
    if transfer == "sRGB" or transfer == "Auto" and data.dtype.kind == "u" and data.shape[-1] == 3:
        array = to_linear(array)
    return array


def luminance(x):
    return (
        x[..., 0]
        if x.shape[-1] == 1
        else x @ COEFFICIENTS
        if x.shape[-1] == 3
        else np.mean(x, axis=-1, dtype=np.float32)
    )


def registration_target(data):
    h, w = data.shape[:2]
    stride = max(1, int(math.ceil(max(h, w) / 1400)))
    # Smooth before decimation for large frames.
    if stride > 1:
        value = ndi.uniform_filter(luminance(data), size=stride, mode="reflect")[::stride, ::stride]
    else:
        value = luminance(data.astype(np.float32, copy=False))
    value = value.astype(np.float32, copy=False)
    q0, q1 = np.percentile(value, [0.5, 99.5])
    if q1 <= q0:
        q0, q1 = float(value.min()), float(value.max())
    require(
        q1 > q0 and min(h, w) >= 8,
        "Insufficient detail to estimate alignment. Disable alignment or enter shifts.",
    )
    normalized = np.log1p(30 * np.clip((value - q0) / (q1 - q0), 0, 1))
    edges = normalized - ndi.gaussian_filter(normalized, 2)
    return edges.astype("f"), stride


def translations(frames, ref, align, offsets, max_shift):
    n = len(frames)
    shifts = np.zeros((n, 2))
    if offsets.strip():
        values = [x.strip() for x in re.split("[;\n]", offsets.strip()) if x.strip()]
        require(len(values) == n, "Include an X,Y offset for every input.")
        for i, v in enumerate(values):
            xy = re.split(r"[,\s]+", v)
            require(len(xy) == 2, "Enter two values per offset, X then Y.")
            shifts[i] = [finite(x, "Offset", -4096, 4096) for x in xy]
    if align != "None":
        from skimage.registration import phase_cross_correlation

        anchor, stride = registration_target(frames[ref].array)
        require(n * anchor.size < 70_000_000, "Choose fewer or smaller frames for automatic registration.")
        for i, f in enumerate(frames):
            if i == ref:
                continue
            image, _ = registration_target(f.array)
            yx, err, _ = phase_cross_correlation(
                anchor,
                image,
                upsample_factor=min(50, stride * (10 if align == "Subpixel" else 1)),
                normalization=None,
            )
            move = np.asarray(yx[::-1], float) * stride
            if align == "Pixel":
                move = np.rint(move)
            require(
                np.isfinite(err) and np.all(np.abs(move) <= max_shift),
                f"Input {f.index} shifted too far or lacks structure. Check alignment settings.",
            )
            shifts[i] += move
    return shifts


def rectangle(frames, shifts, crop):
    h, w = frames[0].array.shape[:2]
    if not crop:
        return (0, 0, w, h)
    xmin, ymin = np.maximum(0, np.ceil(shifts.max(axis=0))).astype(int)
    xmax, ymax = np.minimum([w, h], np.floor(shifts.min(axis=0) + [w, h])).astype(int)
    require(xmax > xmin and ymax > ymin, "The shifted images have no common area.")
    return (int(xmin), int(ymin), int(xmax), int(ymax))


def aligned(frame, shift, area, transfer=None):
    x, y, x1, y1 = area
    sx, sy = shift
    a = frame.array
    if sx == sy == 0:
        return working(a[y:y1, x:x1], transfer)
    h, w, c = a.shape
    x0 = max(0, math.floor(x - sx))
    y0 = max(0, math.floor(y - sy))
    xe = min(w, math.ceil(x1 - sx))
    ye = min(h, math.ceil(y1 - sy))
    if x0 >= xe or y0 >= ye:
        return np.full((y1 - y, x1 - x, c), np.nan, dtype="f")
    roi = working(a[y0:ye, x0:xe], transfer)
    # Interpolate AFTER linearizing intensities. Channel axes are not shifted.
    out = np.empty((y1 - y, x1 - x, c), "f")
    for j in range(c):
        ndi.affine_transform(
            roi[:, :, j],
            np.eye(2),
            [y - y0 - sy, x - x0 - sx],
            output=out[:, :, j],
            order=1,
            mode="constant",
            cval=np.nan,
            prefilter=False,
        )
    return out


def prepare(ctx, axis, images, align, reference, offsets, crop, max_shift, photo=False):
    from image_files import MAX_SAMPLES

    frames = collect(ctx, axis, images, photo)
    anchor = reference - 1 if reference else len(frames) // 2
    require(0 <= anchor < len(frames), "The reference must be in the chosen list.")
    shifts = translations(frames, anchor, align, offsets, max_shift)
    area = rectangle(frames, shifts, crop)
    total = sum(im.data.size for im in ctx.session.images.values())
    count = (area[2] - area[0]) * (area[3] - area[1]) * frames[0].array.shape[-1]
    require(
        total + count <= MAX_SAMPLES,
        "Choose smaller inputs. Sources and result must fit within 80 million samples.",
    )
    return frames, anchor, shifts, area


def report(title, frames, ref, shifts, extra=(), values=None):
    rows = [
        [
            f.index,
            f.label,
            i == ref,
            float(shifts[i, 0]),
            float(shifts[i, 1]),
            *(values[i] if values is not None else []),
        ]
        for i, f in enumerate(frames)
    ]
    return dict(
        name=title, columns=["Input", "Name", "Reference", "Shift X (px)", "Shift Y (px)", *extra], rows=rows
    )


def shannon(a, n):
    # Count equal-value runs in each column. No quantization or palette conversion.
    x = np.sort(a, axis=0)
    s = np.zeros(x.shape[1:], dtype="d")
    r = np.zeros(x.shape[1:], dtype=np.int32)
    for i, plane in enumerate(x):
        r += np.isfinite(plane)
        end = (plane != x[i + 1]) if i + 1 < len(x) else np.ones(s.shape, dtype=bool)
        s += np.where(end, r * np.log2(np.maximum(1, r)), 0)
        r[end] = 0
    return np.maximum(0, np.log2(n) - s / n)


def order_value(x, n, q):
    # Linear interpolation of a quantile for the valid observations per pixel.
    index = (n - 1) * q
    low = index.astype(int).clip(0, len(x) - 1)
    high = np.minimum(low + 1, n - 1)

    def take(k):
        return np.take_along_axis(x, k[None], axis=0)[0]

    return take(low) * (1 - (index - low)) + take(high) * (index - low)


def statistics(a, method, numbers, q, trim, sigma):
    valid = np.isfinite(a)
    n = valid.sum(axis=0)
    require(
        n.min() > 0, "The shifts leave uncovered pixels. Keep the anchor fixed, or crop to the common area."
    )
    if method == "Median":
        return np.nanmedian(a, axis=0)
    if method == "Mean":
        return np.nanmean(a, axis=0, dtype="d")
    if method == "Total":
        return np.nansum(a, axis=0, dtype="d")
    if method == "Maximum":
        return np.nanmax(a, axis=0)
    if method == "Minimum":
        return np.nanmin(a, axis=0)
    if method == "Median absolute deviation":
        return np.nanmedian(np.abs(a - np.nanmedian(a, axis=0)), axis=0)
    if method in ("Range", "Mid-range"):
        hi, lo = np.nanmax(a, axis=0), np.nanmin(a, axis=0)
        return hi - lo if method == "Range" else (hi + lo) / 2
    if method in ("Maximum index", "Minimum index"):
        at = np.nanargmax(a, axis=0) if method == "Maximum index" else np.nanargmin(a, axis=0)
        return np.asarray(numbers)[at]
    if method == "Entropy":
        return shannon(a, n)
    if method in ("Percentile", "Trimmed mean", "Interquartile range"):
        ordered = np.sort(a, axis=0)
        if method == "Percentile":
            return order_value(ordered, n, q / 100)
        if method == "Interquartile range":
            return order_value(ordered, n, 0.75) - order_value(ordered, n, 0.25)
        cut = np.floor(n * trim / 100)
        i = np.arange(len(a))[:, None, None, None]
        return np.nanmean(ordered, axis=0, where=(i >= cut) & (i < n - cut), dtype="d")
    d = a.astype("d", copy=False)
    if method == "RMS":
        return np.sqrt(np.nanmean(d * d, axis=0))
    if method == "Sigma-clipped mean":
        for _ in range(5):
            center = np.nanmean(d, axis=0)
            std = np.nanstd(d, axis=0)
            out = np.abs(d - center) > sigma * std
            out &= out.sum(axis=0) < np.isfinite(d).sum(axis=0)
            if not out.any():
                break
            d = np.where(out, np.nan, d)
        return np.nanmean(d, axis=0)
    mean = np.nanmean(d, axis=0)
    z = d - mean
    var = np.nanmean(z * z, axis=0)
    if method == "Variance":
        return var
    std = np.sqrt(var)
    if method == "Standard deviation":
        return std
    if method == "Coefficient of variation":
        return np.divide(std, np.abs(mean), out=np.zeros_like(std), where=mean != 0)
    z = np.divide(z, std, out=np.zeros_like(z), where=std > 0)
    return np.nanmean(z ** (3 if method == "Skewness" else 4), axis=0)


@op(
    "light.stack",
    "Blend or measure a stack",
    "Light/Stacks",
    kind="analysis",
    roi_aware=False,
    keywords=[
        "stack",
        "reduce noise",
        "live",
        "mean",
        "entropy",
        "statistics",
        "object removal",
        "sigma clipping",
        "registration",
        "long exposure",
        "median",
        "temporal projection",
    ],
    params=[
        choice("method", "Operator", OPS),
        *COMMON,
        choice("space", "Input values", ["Stored pixels", "Linear light"]),
        number("percentile", "Percentile", 75, 0, 100, advanced=True),
        number("trim", "Trim each tail (%)", 10, 0, 49, advanced=True),
        number("sigma", "Outlier threshold (SD)", 2, 0.5, 10, advanced=True),
    ],
)
def stack(ctx, method, space, percentile, trim, sigma, **common):
    """Combine planes per channel into a new 32-bit image. Choose a median for moving objects or a mean to reduce noise. Variance and standard deviation use N. Entropy counts exact values in bits. Undefined moments and variation of a zero mean are shown as zero."""
    frames, ref, shifts, area = prepare(ctx, **common)
    anchor = frames[ref].parent
    left, top, right, bottom = area
    channels = anchor.nc
    result = np.empty((bottom - top, right - left, channels), "f")
    numbers = [f.index for f in frames]
    require(
        result.shape[1] * channels * len(frames) <= 5000000,
        "Choose fewer planes or channels before stacking such a wide image.",
    )
    batch = max(1, 1500000 // (result.shape[1] * channels * len(frames)))
    transfer = None if space == "Stored pixels" else "Auto"
    if transfer:
        require(channels in (1, 3), "Use stored pixels for a multichannel stack.")
    for start in range(top, bottom, batch):
        end = min(bottom, start + batch)
        area = (left, start, right, end)
        data = np.stack([aligned(f, d, area, transfer) for f, d in zip(frames, shifts)])
        block = statistics(data, method, numbers, percentile, trim, sigma)
        require(
            np.isfinite(block).all() and np.max(np.abs(block)) <= np.finfo("f").max,
            "This statistic exceeds the 32-bit range. Normalize the stack before reducing it.",
        )
        result[start - top : end - top] = block
    label = f"{method} · {len(frames)} inputs"
    colors = anchor.rgb or getattr(anchor, "_cf_color_data", False) or transfer
    photometric = method in (
        "Median",
        "Mean",
        "Maximum",
        "Minimum",
        "Total",
        "Mid-range",
        "Trimmed mean",
        "Percentile",
        "Sigma-clipped mean",
        "RMS",
    )
    if colors and channels == 3 and photometric and (transfer or anchor.dtype.kind == "f"):
        output = scene(result, label, getattr(anchor, "_cf_scene_color", SCENE))
    else:
        output = LumenImage(
            np.moveaxis(result, -1, 0).copy(),
            name=label,
            axes="CYX",
            channel_names=[c.name for c in anchor.display.channels],
        )
        if colors and channels == 3:
            output.display.mode = "composite"
            low = float(result.min())
            high = float(result.max())
            for chan, lut in zip(output.display.channels, ("Red", "Green", "Blue")):
                chan.lut = lut
                chan.min = min(0.0, low)
                chan.max = max(chan.min + 1e-10, high)
    output.calibration = copy.deepcopy(anchor.calibration)
    if (
        method
        in ("Entropy", "Skewness", "Kurtosis", "Coefficient of variation", "Maximum index", "Minimum index")
        or transfer
    ):
        output.calibration.value_unit = {
            "Entropy": "bits",
            "Maximum index": "index",
            "Minimum index": "index",
        }.get(method, "")
    elif method == "Variance" and output.calibration.value_unit:
        output.calibration.value_unit += "²"
    return OpResult(
        new_images=[output],
        table=report("Stack alignment", frames, ref, shifts),
        message=label
        + f" · {space} · top left {left}, {top}. Uncovered samples are excluded. Alpha is omitted.",
    )


def matched(samples, ref):
    # Regress pairwise log-light differences on the overlap graph. This also
    # covers brackets where the shortest and longest exposures do not overlap.
    n = len(samples)
    equations = []
    response = []
    for i in range(n):
        for j in range(i):
            x = samples[i]
            y = samples[j]
            valid = np.isfinite(x) & np.isfinite(y) & (x > 0.005) & (y > 0.005) & (x < 0.96) & (y < 0.96)
            total = int(np.count_nonzero(valid))
            if total < max(8, int(x.size * 0.002)):
                continue
            log_diff = np.log2(x[valid]) - np.log2(y[valid])
            delta = float(np.median(log_diff))
            mad = float(np.median(np.abs(log_diff - delta)))
            weight = math.sqrt(total) / (0.08 + mad)
            row = np.zeros(n)
            row[i] = weight
            row[j] = -weight
            equations.append(np.delete(row, ref))
            response.append(delta * weight)
    if equations:
        values, _, rank, _ = np.linalg.lstsq(np.stack(equations), response, rcond=None)
        if rank == n - 1:
            return np.insert(values, ref, 0.0)
    raise ValueError("Too few overlapping, unclipped samples. Check alignment or enter EV for every input.")


def stops(frames, ref, shifts, area, method, raw, transfer):
    if raw.strip():
        values = [finite(v, "Exposure", -24, 24) for v in re.split(r"[\s,;]+", raw.strip())]
        require(len(values) == len(frames), "Specify one EV value per input, e.g. −2, 0, 2.")
        ev = np.asarray(values) - values[ref]
        mode = "Entered"
    elif method == "Equal":
        ev = np.zeros(len(frames))
        mode = method
    elif method in ("Automatic", "Metadata") and all(f.ev is not None for f in frames):
        ev = np.asarray([f.ev for f in frames]) - frames[ref].ev
        mode = "Metadata"
    else:
        require(method != "Metadata", "Exposure metadata is incomplete. Estimate offsets or enter EV manually.")
        x, y, x1, y1 = area
        stride = max(1, int(math.ceil(math.sqrt((x1 - x) * (y1 - y) / 80000))))
        sample = []
        for f, d in zip(frames, shifts):
            # Only keep sampled pixels. Avoid retaining working planes through views.
            a = aligned(f, d, area, transfer)
            sample.append(a[::stride, ::stride].ravel().copy())
            del a
        ev = matched(sample, ref)
        mode = "Estimated"
    require(np.max(np.abs(ev)) <= 24, "Use exposures within 24 stops of the anchor.")
    return ev.astype("f"), mode


def correct(data, factor, ref, ghost):
    finite = np.isfinite(data).all(axis=-1)
    require(finite.any(axis=0).all(), "Uncovered pixels. Keep the anchor fixed or crop the result.")
    values = np.clip(np.nan_to_num(data, copy=False), 0, 1e16)
    peak = values.max(axis=-1)
    allowed = finite.copy()
    rejected = np.zeros_like(finite)
    if ghost > 0:
        l = values[..., 0] if values.shape[-1] == 1 else values @ COEFFICIENTS
        normal = (peak < 0.985) & (l > 0.002) & finite
        stops = np.log2(np.maximum(1e-10, l / factor[:, None, None]))
        rejected = normal & normal[ref] & (np.abs(stops - stops[ref]) > ghost)
        allowed &= ~rejected
    return values, peak, allowed, rejected


def radiance(data, factor, ref, ghost):
    a, peak, allowed, rejected = correct(data, factor, ref, ghost)
    # A shared RGB confidence avoids hue shifts when one channel is saturated.
    # A very small reliability floor favors the darkest usable highlight or
    # brightest usable shadow if all available observations are clipped.
    well = np.maximum(0, np.minimum(peak - 0.0005, 0.995 - peak))
    floor = np.where(peak >= 0.995, 1e-7 / (factor[:, None, None] + 1e-8), 1e-7 * factor[:, None, None])
    weights = np.where(allowed, np.where(well > 0, well**1.25, 0), 0)
    missing = weights.sum(axis=0) == 0
    if missing.any():
        weights[:, missing] = np.where(allowed, floor, 0)[:, missing]
    weights /= weights.sum(axis=0)
    merged = np.sum(a * (weights / factor[:, None, None])[..., None], axis=0)
    return merged, weights.sum(axis=(1, 2), dtype=float), rejected.sum(axis=(1, 2))


def reduce_plane(x):
    kernel = np.asarray([1, 4, 6, 4, 1], "f") / 16
    return ndi.convolve1d(ndi.convolve1d(x, kernel, axis=0, mode="mirror"), kernel, axis=1, mode="mirror")[
        ::2, ::2
    ].copy()


def expand(x, shape):
    kernel = np.asarray([1, 4, 6, 4, 1], "f") / 8
    out = np.zeros(shape, dtype="f")
    out[::2, ::2] = x
    return ndi.convolve1d(ndi.convolve1d(out, kernel, axis=0, mode="mirror"), kernel, axis=1, mode="mirror")


def fusion(data, factor, ref, ghost, contrast, saturation, well, levels):
    # Exposure fusion (Mertens, Kautz and Van Reeth). Compute display-referred
    # weights and blend the corresponding Laplacian pyramids across scales.
    a, _, valid, rejected = correct(data, factor, ref, ghost)
    n, h, w, c = a.shape
    levels = min(levels, int(math.log2(max(2, min(h, w)))))
    weights = np.empty((n, h, w), dtype="f")
    for i, item in enumerate(a):
        v = srgb(np.clip(item, 0, 1))
        a[i] = v
        confidence = np.ones((h, w), "f")
        if contrast:
            confidence *= (np.abs(ndi.laplace(luminance(v))) + 1e-4) ** contrast
        if saturation and c == 3:
            confidence *= (np.std(v, axis=-1) + 1e-4) ** saturation
        if well:
            confidence *= np.exp(-np.sum((v - 0.5) ** 2, axis=-1) * well / 0.08)
        weights[i] = np.where(valid[i], confidence + 1e-14, 0.0)
    weights /= weights.sum(axis=0)
    average = weights.sum(axis=(1, 2), dtype=float)
    layers = [None] * levels
    for v, weight, keep in zip(a, weights, valid):
        # Edge samples from outside the shift mask must not darken coarse levels.
        if not keep.all():
            replacement = np.where(valid[ref, :, :, None], a[ref], 0)
            v = np.where(keep[..., None], v, replacement)
        for k in range(levels):
            if k < levels - 1:
                small = reduce_plane(v)
                detail = v - expand(small, v.shape)
            else:
                detail = v
            term = detail * weight[..., None]
            if layers[k] is None:
                layers[k] = term
            else:
                layers[k] += term
            if k < levels - 1:
                v = small
                weight = reduce_plane(weight)
    result = layers.pop()
    while layers:
        detail = layers.pop()
        result = expand(result, detail.shape) + detail
    return np.clip(result, 0, 1), average, rejected.sum(axis=(1, 2))


@op(
    "light.merge",
    "Merge exposures",
    "Light/HDR",
    kind="analysis",
    roi_aware=False,
    keywords=[
        "HDR",
        "radiance",
        "32-bit",
        "bracket",
        "exposure fusion",
        "deghost",
        "RAW",
        "EXR",
        "tripod",
        "align",
    ],
    params=[
        choice("method", "Method", HDR),
        *COMMON,
        Param(
            "ev",
            "string",
            "",
            "Exposure offsets (EV)",
            help="In the order listed. A longer exposure has positive EV. Leave blank for detection.",
        ),
        number(
            "ghost",
            "Motion rejection (EV)",
            0,
            0,
            10,
            help="Exclude well-exposed samples differing from the anchor by more than this many stops. Zero disables rejection.",
        ),
        choice("transfer", "Input transfer", INPUT, advanced=True),
        choice("source", "Exposure source", ["Automatic", "Metadata", "Estimate", "Equal"], advanced=True),
        number("contrast", "Fusion contrast", 1, 0, 2, advanced=True),
        number("saturation", "Fusion saturation", 1, 0, 2, advanced=True),
        number("well", "Fusion exposure", 1, 0, 2, advanced=True),
        count("levels", "Fusion scales", 6, 1, 10, advanced=True),
    ],
)
def merge(ctx, method, ev, ghost, transfer, source, contrast, saturation, well, levels, **common):
    """Combine bracketed inputs into relative linear HDR or a 16-bit sRGB exposure fusion. Use consistent camera settings and a stationary scene. Inspect the alignment table and motion artifacts. The result is not calibrated radiometry."""
    frames, ref, shifts, area = prepare(ctx, **common, photo=True)
    anchor = frames[ref].parent
    left, top, right, bottom = area
    channels = anchor.nc
    n = len(frames)
    if (
        method == "Exposure fusion"
        and not ev.strip()
        and not ghost
        and source == "Automatic"
        and not all(f.ev is not None for f in frames)
    ):
        # Exposure times are immaterial to fusion without motion rejection.
        source = "Equal"
    offsets, mode = stops(frames, ref, shifts, area, source, ev.replace("−", "-"), transfer)
    factor = np.exp2(offsets)
    h, w = bottom - top, right - left
    if method == "Exposure fusion":
        require(
            h * w * n * (channels + 1) <= 32_000_000,
            "For pyramid fusion choose smaller inputs, or use HDR radiance.",
        )
        values = np.stack([aligned(f, d, area, transfer) for f, d in zip(frames, shifts)])
        if min(h, w) < 2:
            raise ValueError("Choose images at least 2 × 2 pixels.")
        data, weights, rejected = fusion(values, factor, ref, ghost, contrast, saturation, well, levels)
        pixels = np.rint(data * 65535).astype("u2")
        if channels == 3:
            out = rgb_image(pixels, "Exposure fusion")
        else:
            out = LumenImage(pixels[:, :, 0].copy(), "Exposure fusion", axes="YX")
    else:
        data = np.empty((h, w, channels), "f")
        weights = np.zeros(n)
        rejected = np.zeros(n, dtype=int)
        batch = max(1, 1800000 // (w * n * channels))
        for y in range(top, bottom, batch):
            end = min(bottom, y + batch)
            box = (left, y, right, end)
            values = np.stack([aligned(f, d, box, transfer) for f, d in zip(frames, shifts)])
            merged, used, masked = radiance(values, factor, ref, ghost)
            data[y - top : end - top] = merged
            weights += used
            rejected += masked
        out = scene(data, "HDR radiance", getattr(anchor, "_cf_scene_color", SCENE))
    out.calibration = copy.deepcopy(anchor.calibration)
    out.calibration.value_unit = ""
    values = [
        [float(off), float(weight / (h * w)), int(skip)]
        for off, weight, skip in zip(offsets, weights, rejected)
    ]
    table = report(
        "Bracket alignment", frames, ref, shifts, ["Relative EV", "Mean weight", "Motion exclusions"], values
    )
    message = f"{method} · {mode} EV · crop origin {left}, {top}. "
    message += (
        "Use Tone mapping for the display. Radiance is relative to the anchor."
        if method == "HDR radiance"
        else "Perceptual blend. Weights shown are for the finest scale."
    )
    return OpResult(new_images=[out], table=table, message=message)
