"""Tile-based image algebra over a closed set of numeric operations.

A formula is data. Inspect each parsed node, then map only the supported
arithmetic and indexing primitives to bounded NumPy operations. All reads
use the original planes, including when a formula shifts between Z or time.
"""

from __future__ import annotations

import ast
import math
import re

import numpy as np
from scipy import ndimage as ndi

from core import integer, require
from sheet_formula import UNARY, TWO, COMPARE, OPS
from image_files import check_size
from lumen.core.registry import op, OpResult, Param
from pixel_ops import choice, check


TILE = 65_536
SINGLE = {**UNARY, "finite": np.isfinite, "isnan": np.isnan, "round": np.rint, "not_": np.logical_not}
DUAL = {**TWO, "and_": np.logical_and, "or_": np.logical_or}
TRIPLE = {"where": np.where, "clip": lambda value, lo, hi: np.minimum(np.maximum(value, lo), hi)}
NAMES = {
    "v": "Original value",
    "x, y": "Column and row, starting at zero",
    "z, t, c": "Slice, time and channel indices, starting at zero",
    "w, h, nz, nt, nc": "Width, height, Z count, frames and channels",
    "X, Y, Z": "Calibrated coordinates at voxel centers",
    "T": "Elapsed time in the calibrated time unit",
    "dx, dy, dz, dt": "Voxel size and frame interval",
    "d, a": "Distance from center in pixels and counterclockwise angle in degrees",
    "lo, hi": "Display limits for this channel",
    "mean, median, sd, lowest, highest": "Finite plane summaries inside the selection. SD uses N−1.",
    "pi, e, nan": "Constants",
}
VARIABLES = {item.strip() for key in NAMES for item in key.split(",")}
FUNCTIONS = {
    "channel(2)": "Second channel at the same time and Z",
    "source(2)": "Matching channel of image 2, with broadcast for singleton axes",
    "source(2, 1)": "Channel 1 of image 2",
    "offset(1, -1)": "Original pixel one column right and one row above",
    "offset(0, 0, -1, 0)": "Shift X, Y, Z and time from the current plane",
    "pixel(x, y)": "Sample original plane at an absolute position, using the chosen interpolation",
    "percentile(99)": "Finite percentile of the plane inside the selection",
    "where(v > 0, log(v), 0)": "Choose values with a condition",
    "clip(v, 0, 255)": "Clamp to a range",
    "coalesce(v, 0)": "Replace nonfinite values",
}
EXAMPLES = {
    "Rescale to 0–1": "coalesce((v-lowest)/(highest-lowest), 0)",
    "Normalize by display range": "clip((v-lo)/(hi-lo), 0, 1)",
    "Z score within selection": "coalesce((v-mean)/sd, 0)",
    "Percentile contrast": "clip((v-percentile(2))/(percentile(98)-percentile(2)), 0, 1)",
    "Subtract local background": "v - (offset(1,0) + offset(-1,0) + offset(0,1) + offset(0,-1))/4",
    "Ratio · channel 1 / 2": "where(channel(2) != 0, channel(1) / channel(2), nan)",
    "Normalized channel difference": "coalesce((channel(1)-channel(2))/(channel(1)+channel(2)), 0)",
    "Mean of first two channels": "(channel(1)+channel(2))/2",
    "Flat field · image 2": "coalesce(v / source(2), 0)",
    "Dark and flat · images 2 and 3": "coalesce((v-source(2))/(source(3)-source(2)), 0)",
    "Detect finite values": "where(finite(v), 1, 0)",
    "Greater than mean + SD": "where(v > mean + sd, 1, 0)",
    "Change over time": "v - offset(0, 0, 0, -1)",
    "Three-plane Z average": "(v + offset(0, 0, -1) + offset(0, 0, 1))/3",
    "Horizontal derivative": "(offset(1,0)-offset(-1,0))/(2*dx)",
    "Gradient magnitude": "hypot((offset(1,0)-offset(-1,0))/(2*dx), (offset(0,1)-offset(0,-1))/(2*dy))",
    "Mirror horizontally": "pixel(w-1-x, y)",
    "Shift half a pixel": "pixel(x-0.5, y)",
    "Radial gradient": "d",
    "Calibration grid": "where((x % 32 < 2) or (y % 32 < 2), hi, v)",
}
GUIDE = "One numeric formula, up to 600 characters. Use + − * / ** ^ %, comparisons, and, or, not. No statements or scripts. Indices in channel() and source() start at 1. Spatial indices start at zero. Offsets and source numbers must be integer constants."
PRESETS = {
    "variables": NAMES,
    "functions": FUNCTIONS,
    "math": sorted(set(SINGLE) | set(DUAL) | set(TRIPLE)),
    "examples": EXAMPLES,
    "help": GUIDE,
}


def literal(node, lo, hi):
    sign = 1
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
        sign = -1 if isinstance(node.op, ast.USub) else 1
        node = node.operand
    require(
        isinstance(node, ast.Constant) and type(node.value) in (float, int),
        "Use constant integer offsets and indices.",
    )
    return integer(sign * node.value, "index", lo, hi)


class Formula:
    def __init__(self, source):
        require(
            isinstance(source, str) and 0 < len(source.strip()) <= 600 and source.isascii(),
            "Use one formula with up to 600 characters.",
        )
        source = source.strip()
        source = re.sub(r"^v\s*=(?!=)", "", source).strip().replace("^", "**")
        require(
            re.fullmatch(r"[a-zA-Z0-9_+\-*/().,!%<> =\n\t]+", source),
            "Use numbers, pixel variables and the listed functions.",
        )
        try:
            root = ast.parse(source, mode="eval")
        except (ValueError, SyntaxError, RecursionError):
            raise ValueError("Check the formula operators and parentheses.") from None
        self.cost = 0
        self.samples = 0
        require(sum(1 for _ in ast.walk(root)) <= 180, "Use a shorter pixel formula.")
        self.run = self.check(root.body)

    def check(self, node, depth=0):
        self.cost += 1
        require(depth <= 24, "Simplify the nested formula.")
        read = lambda value: self.check(value, depth + 1)
        if isinstance(node, ast.Constant) and type(node.value) in (float, int):
            require(abs(node.value) <= 1e100, "Use a smaller numeric constant.")
            value = np.float64(node.value)
            return lambda env: value
        if isinstance(node, ast.Name):
            key = node.id
            require(key in VARIABLES, "Unknown pixel variable. See Formula guide.")
            return lambda env: env.name(key)
        if isinstance(node, ast.BinOp) and type(node.op) in OPS:
            op = OPS[type(node.op)]
            a, b = read(node.left), read(node.right)
            return lambda env: op(a(env), b(env), dtype=np.float64)
        if isinstance(node, ast.BoolOp) and isinstance(node.op, (ast.And, ast.Or)):
            fn = np.logical_and if isinstance(node.op, ast.And) else np.logical_or
            tests = [read(n) for n in node.values]

            def evaluate(env):
                out = tests[0](env)
                for test in tests[1:]:
                    out = fn(out, test(env))
                return out

            return evaluate
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub, ast.Not)):
            v = read(node.operand)
            if isinstance(node.op, ast.Not):
                return lambda env: np.logical_not(v(env))
            if isinstance(node.op, ast.USub):
                return lambda env: np.negative(v(env), dtype=np.float64)
            return v
        if isinstance(node, ast.Compare) and all(type(o) in COMPARE for o in node.ops):
            fns = [COMPARE[type(o)] for o in node.ops]
            values = [read(n) for n in [node.left, *node.comparators]]

            def compare(env):
                left = values[0](env)
                result = True
                for compare, part in zip(fns, values[1:]):
                    right = part(env)
                    result = np.logical_and(result, compare(left, right))
                    left = right
                return result

            return compare
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and not node.keywords:
            name = node.func.id
            n = len(node.args)
            if name in SINGLE and n == 1:
                fn = SINGLE[name]
                x = read(node.args[0])
                return lambda env: fn(x(env))
            if name in DUAL and n == 2:
                fn = DUAL[name]
                a, b = map(read, node.args)
                return lambda env: fn(a(env), b(env))
            if name in TRIPLE and n == 3:
                fn = TRIPLE[name]
                a, b, c = map(read, node.args)
                return lambda env: fn(a(env), b(env), c(env))
            if name == "percentile" and n == 1:
                p = literal(node.args[0], 0, 100)
                return lambda env: env.summary(p)
            if name in ("pixel", "getPixel") and n == 2:
                self.samples += 1
                a, b = map(read, node.args)
                return lambda env: env.sample(a(env), b(env))
            if name == "offset" and 2 <= n <= 4:
                self.samples += 1
                args = [literal(x, -16384, 16384) for x in node.args]
                return lambda env: env.offset(*args)
            if name == "channel" and n == 1:
                c = literal(node.args[0], 1, 96) - 1
                return lambda env: env.reference(None, c)
            if name == "source" and 1 <= n <= 2:
                i = literal(node.args[0], 1, 128) - 1
                c = literal(node.args[1], 1, 96) - 1 if n == 2 else None
                return lambda env: env.reference(i, c)
            raise ValueError("Check the function name and number of inputs in Formula guide.")
        raise ValueError("Use simple pixel math with the listed functions only.")


class Plane:
    def __init__(self, ctx, t, z, c, interpolation, edge):
        self.ctx = ctx
        self.img = img = ctx.img
        self.t, self.z, self.c = t, z, c
        self.data = img.data[t, z, c]
        self.map = {
            "Reflect": "reflect",
            "Clamp": "nearest",
            "Wrap": "grid-wrap",
            "Zero": "grid-constant",
            "NaN": "constant",
        }[edge]
        self.pad = np.nan if edge == "NaN" else 0
        self.order = int(interpolation == "Linear")
        self.hist = {}
        self.values = None
        h, w = self.data.shape
        self.cx = (w - 1) / 2
        self.cy = (h - 1) / 2
        cal = img.calibration
        ch = img.display.channels[c]
        self.constants = dict(
            pi=np.pi,
            e=np.e,
            nan=np.nan,
            w=w,
            h=h,
            nz=img.nz,
            nc=img.nc,
            nt=img.nt,
            z=z,
            t=t,
            c=c,
            dx=cal.pixel_width,
            dy=cal.pixel_height,
            dz=cal.pixel_depth,
            dt=cal.frame_interval,
            Z=(z + 0.5) * cal.pixel_depth,
            T=t * cal.frame_interval,
            lo=ch.min,
            hi=ch.max,
        )
        self.constants = {key: np.float64(val) for key, val in self.constants.items()}

    def tile(self, rows):
        self.rows = rows
        self.shape = (rows.stop - rows.start, self.img.width)
        self.x = np.arange(self.img.width, dtype=float)[None, :]
        self.y = np.arange(rows.start, rows.stop, dtype=float)[:, None]

    def name(self, key):
        if key in self.constants:
            return self.constants[key]
        if key == "v":
            return self.data[self.rows].astype(float, copy=False)
        if key == "x":
            return self.x
        if key == "y":
            return self.y
        if key == "X":
            return (self.x + 0.5) * self.constants["dx"]
        if key == "Y":
            return (self.y + 0.5) * self.constants["dy"]
        if key == "d":
            return np.hypot(self.x - self.cx, self.y - self.cy)
        if key == "a":
            return np.mod(np.degrees(np.arctan2(self.cy - self.y, self.x - self.cx)), 360.0)
        return self.summary(key)

    def summary(self, key):
        if key in self.hist:
            return self.hist[key]
        require(len(self.hist) < 10, "Use at most 10 different plane summaries in one formula.")
        if self.values is None:
            valid = np.isfinite(self.data)
            if self.ctx.mask is not None:
                valid &= self.ctx.mask
            self.values = self.data[valid]
        values = self.values
        result = np.nan
        if values.size:
            if key == "sd":
                if values.size > 1:
                    result = values.std(dtype=float, ddof=1)
            elif key == "mean":
                result = values.mean(dtype=float)
            elif key == "median":
                result = np.median(values)
            elif key == "lowest":
                result = values.min()
            elif key == "highest":
                result = values.max()
            else:
                result = np.percentile(values, key)
        self.hist[key] = np.float64(result)
        return self.hist[key]

    def reference(self, i, c):
        if i is None:
            source = self.img
        else:
            require(i < len(self.ctx.session.images), "Select an existing image number in source().")
            source = list(self.ctx.session.images.values())[i]
            require(source.data.shape[-2:] == self.data.shape, "Use images with matching XY sizes.")
        require(
            source.nt in (1, self.img.nt) and source.nz in (1, self.img.nz),
            "Match the Z and time counts or supply one plane.",
        )
        if c is None:
            require(source.nc in (1, self.img.nc), "Specify a channel or use matching channel counts.")
            c = 0 if source.nc == 1 else self.c
        require(0 <= c < source.nc, "Choose an existing channel, starting at 1.")
        return source.data[self.t % source.nt, self.z % source.nz, c][self.rows].astype(float, copy=False)

    def axis(self, x, n):
        if 0 <= x < n:
            return x
        if self.map == "grid-wrap":
            return x % n
        if self.map == "nearest":
            return min(n - 1, max(0, x))
        if self.map == "reflect":
            p = x % (2 * n)
            return min(p, 2 * n - 1 - p)
        return None

    def offset(self, dx, dy, dz=0, dt=0):
        z = self.axis(self.z + dz, self.img.nz)
        t = self.axis(self.t + dt, self.img.nt)
        if z is None or t is None:
            return np.float64(self.pad)
        plane = self.img.data[t, z, self.c]
        if dx == dy == 0:
            return plane[self.rows].astype(float, copy=False)
        return self.sample(self.x + dx, self.y + dy, plane, 0)

    def sample(self, x, y, plane=None, order=None):
        x, y = np.broadcast_arrays(x, y, np.empty(self.shape, dtype=bool))[:2]
        valid = np.isfinite(x) & np.isfinite(y) & (np.abs(x) <= 1e7) & (np.abs(y) <= 1e7)
        coords = np.array([np.where(valid, y, 0.0), np.where(valid, x, 0.0)], dtype=float)
        sampled = ndi.map_coordinates(
            self.data if plane is None else plane,
            coords,
            order=self.order if order is None else order,
            mode=self.map,
            cval=self.pad,
            output=float,
            prefilter=False,
        )
        sampled[~valid] = np.nan
        return sampled


def compute(ctx, formula, interpolation, edge, missing, as_channel, float32):
    img = ctx.img
    compiled = Formula(formula)
    selected = (
        [(t, z, img.display.c) for t in range(img.nt) for z in range(img.nz)] if as_channel else ctx.planes()
    )
    work = len(selected) * img.width * img.height
    require(
        work * (compiled.cost + compiled.samples * 16) <= 1_400_000_000,
        "Reduce the number of planes, samples or operations.",
    )
    if as_channel:
        check_size(img.width, img.height, 1, img.nz, img.nt)
        require(
            sum(x.data.size for x in ctx.session.images.values()) + work <= 80_000_000,
            "Choose a smaller stack for a new channel.",
        )
        out = np.zeros((img.nt, img.nz, 1, img.height, img.width), dtype="f")
    else:
        out = img.data.astype("f" if float32 else img.dtype, copy=True)
    require(
        missing != "NaN" or out.dtype.kind == "f",
        "Use floating point for undefined pixels or choose another replacement.",
    )
    bounds = np.iinfo(out.dtype) if out.dtype.kind in "iu" else None
    n_bad = n_clip = 0
    stride = max(1, TILE // img.width)
    with np.errstate(all="ignore"):
        for t, z, c in selected:
            env = Plane(ctx, t, z, c, interpolation, edge)
            target = out[t, z, 0 if as_channel else c]
            for first in range(0, img.height, stride):
                rows = slice(first, min(first + stride, img.height))
                region = ctx.mask[rows] if ctx.mask is not None else None
                if region is not None and not region.any():
                    continue
                env.tile(rows)
                values = np.broadcast_to(np.asarray(compiled.run(env), dtype=float), env.shape)
                bad = ~np.isfinite(values)
                if out.dtype.kind == "f":
                    bad |= np.abs(values) > np.finfo(out.dtype).max
                n_bad += int(np.count_nonzero(bad if region is None else bad & region))
                if bad.any():
                    replacement = env.name("v") if missing == "Original" else np.nan if missing == "NaN" else 0
                    values = np.where(bad, replacement, values)
                if bounds is not None:
                    outside = (values < bounds.min) | (values > bounds.max)
                    n_clip += int(np.count_nonzero(outside if region is None else outside & region))
                    values = np.rint(np.clip(values, bounds.min, bounds.max))
                if region is None:
                    target[rows] = values
                else:
                    np.copyto(target[rows], values, casting="unsafe", where=region)
    return out, f"{len(selected)} planes · {n_bad} undefined ({missing.lower()}) · {n_clip} clipped."


def common():
    return [
        Param(
            "formula", "text", "v", "Formula", help="One result per pixel. Use v for its original intensity."
        ),
        choice("missing", "Undefined values", ["Zero", "NaN", "Original"]),
        choice("edge", "Outside the stack", ["Clamp", "Reflect", "Wrap", "Zero", "NaN"], advanced=True),
        choice("interpolation", "Sampling for pixel()", ["Linear", "Nearest"], advanced=True),
    ]


def autolevels(image, data, channels):
    for c in channels:
        a = data[image.display.t, image.display.z, c]
        valid = np.isfinite(a)
        if not valid.any():
            continue
        lo = float(np.min(a, where=valid, initial=math.inf if a.dtype.kind == "f" else np.iinfo(a.dtype).max))
        hi = float(np.max(a, where=valid, initial=-math.inf if a.dtype.kind == "f" else np.iinfo(a.dtype).min))
        if hi <= lo:
            delta = max(1.0, abs(hi) * 0.01)
            if hi <= 0:
                hi += delta
            else:
                lo -= delta
        ch = image.display.channels[c]
        ch.min, ch.max = lo, hi


@op(
    "pixels.formula",
    "Pixel formula",
    "Process/Math",
    kind="image",
    roi_aware=True,
    keywords=[
        "calculator",
        "expression",
        "arithmetic",
        "ratio",
        "equation",
        "pixel math",
        "gradient",
        "macro",
        "flat field",
        "warp",
        "register",
    ],
    params=[
        *common(),
        choice("output", "Precision", ["32-bit float", "Keep source type"]),
        check("auto", "Fit display to result", True),
    ],
)
def formula(ctx, formula, missing, edge, interpolation, output, auto):
    """Calculate intensities from coordinates, neighboring pixels, planes or other open images. Only pixels inside the selected area change. Integer output is rounded and clipped to the source type."""
    data, message = compute(ctx, formula, interpolation, edge, missing, False, output == "32-bit float")
    if auto:
        autolevels(ctx.img, data, {c for _, _, c in ctx.planes()})
    return OpResult(data=data, message=message)


@op(
    "pixels.channel",
    "Create calculated channel",
    "Process/Math",
    kind="image",
    roi_aware=True,
    scope_param=False,
    keywords=[
        "ratiometric",
        "mix",
        "channel math",
        "divide",
        "subtract",
        "linear combination",
        "expression",
        "ratio",
        "new image",
    ],
    params=[*common(), Param("label", "string", "Calculated", "New image and channel")],
)
def calculated_channel(ctx, formula, missing, edge, interpolation, label):
    """Create one floating-point channel for every Z slice and time point. The original stays open. Use channel(1), channel(2) and so on. Outside the selected area, output pixels are zero."""
    img = ctx.img
    data, message = compute(ctx, formula, interpolation, edge, missing, True, True)
    result = img.copy(name=label.strip()[:80] or "Calculated", data=data)
    result.overlay = []
    result.display.c = 0
    result.display.mode = "single"
    ch = result.display.channels[0]
    ch.lut = "Grays"
    ch.inverted = False
    ch.visible = True
    ch.gamma = 1.0
    ch.name = result.name
    autolevels(result, data, [0])
    return OpResult(new_images=[result], message=message)
