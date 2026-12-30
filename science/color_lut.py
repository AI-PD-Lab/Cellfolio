"""Portable RGB transforms for display layers and exchange with color editors.

Storage is red-fastest little-endian float32 with explicit dimensions. Tables
can also be supplied as plain .cube text. Every grid is revalidated on replay.
"""

from __future__ import annotations

import base64
import binascii
import io
import math
import re
from dataclasses import dataclass

import numpy as np
from core import finite, integer, require
from PIL import Image, ImageOps

# Public limits include a combined 65³ lattice and a 65,536-entry input shaper.
MAX_EDGE = 65
MAX_1D = 65536
MAX_VALUES = MAX_EDGE**3 + MAX_1D
MAX_FILE = 24 * 1024**2
INTERPOLATE = ["Tetrahedral", "Trilinear", "Nearest"]
SPACES = ["Display RGB", "Linear RGB"]
PRESETS = [
    "Soft print",
    "Neutral",
    "Cool shadows",
    "Late summer",
    "Cyanotype",
    "Ink & gold",
    "Muted film",
    "Rose monochrome",
    "High key",
    "Deep contrast",
]
POINTWISE = {
    "light",
    "exposure",
    "shadows",
    "levels",
    "curves",
    "invert",
    "hsl",
    "vibrance",
    "balance",
    "warmth",
    "mono",
    "tint",
    "split",
    "gradient",
    "mixer",
    "selective",
    "poster",
    "threshold",
    "solarize",
    "filmic",
    "midtone",
    "neutral",
    "zone",
    "recover",
    "wheels",
    "cmyk",
    "band",
    "lab",
    "simulate",
    "channel_view",
    "preserve",
    "photo_filter",
    "color_lut",
}
GUIDE = {
    "formats": ["cube", "3dl", "hald"],
    "interpolation": INTERPOLATE,
    "spaces": SPACES,
    "presets": PRESETS,
    "effects": sorted(POINTWISE),
    "example": {
        "kind": "adjust",
        "effect": "color_lut",
        "params": {
            "look": "Cool shadows",
            "strength": 72,
            "interpolation": "Tetrahedral",
            "space": "Display RGB",
        },
    },
    "usage": "The look field accepts a named preset, an object containing text from a .cube file, or a packed table from color_lut. Import samples the input domain in the selected color space. Values are clamped at the final display. Display adjustments do not change raw measurements.",
    "export": "Build a .cube, .3dl or Hald PNG by sampling a stack of visible, unmasked per-color adjustments, in bottom-to-top order. Spatial and adaptive effects cannot be represented by one RGB table.",
    "infer": "Two equally sized, registered sRGB images. The first is the input and the second its graded copy. A fitted matrix and smoothed residual lattice approximate global changes. Check held-out color errors. Image edits, cropping and differences in lighting or geometry can invalidate the fit.",
}


def title(value):
    return re.sub(r'[\x00-\x1f"\\/#]+', " ", str(value or "Imported look"))[:90].strip() or "Color table"


def bounds(lo=(0.0, 0.0, 0.0), hi=(1.0, 1.0, 1.0)):
    require(
        isinstance(lo, (tuple, list)) and isinstance(hi, (tuple, list)) and len(lo) == len(hi) == 3,
        "Use three domain values per channel boundary.",
    )
    v = np.array([[finite(x, "Domain", -1.0e8, 1.0e8) for x in row] for row in [lo, hi]])
    require((v[1] - v[0] > 1.0e-10).all(), "Each input maximum must exceed its minimum.")
    return v


def dims(n, m):
    require(
        (n == 0 or 2 <= n <= MAX_1D) and (m == 0 or 2 <= m <= MAX_EDGE) and (n or m),
        "Choose 2–65,536 samples in 1D and a 2–65 grid in 3D.",
    )


@dataclass
class Look:
    name: str
    n: int
    m: int
    data: np.ndarray
    pre: np.ndarray
    domain: np.ndarray

    def __post_init__(self):
        dims(self.n, self.m)
        require(
            self.data.shape == (self.n + self.m**3, 3)
            and np.isfinite(self.data).all()
            and np.abs(self.data).max() <= 1.0e6,
            "Use the declared number of finite color triples.",
        )
        self.data = self.data.astype("<f4", copy=False)
        self.name = title(self.name)

    def pack(self):
        return {
            "name": self.name,
            "shaper": self.n,
            "edge": self.m,
            "pre": self.pre.tolist(),
            "domain": self.domain.tolist(),
            "cubeData": base64.b64encode(self.data.tobytes()).decode("ascii"),
        }

    def sample(self, x, interpolation="Tetrahedral"):
        require(interpolation in INTERPOLATE, "Choose nearest, trilinear or tetrahedral interpolation.")
        shape = x.shape
        y = np.asarray(x, float).reshape(-1, 3)
        if self.n:
            scaled = (y - self.pre[0]) / (self.pre[1] - self.pre[0])
            k = np.clip(scaled, 0, 1) * (self.n - 1)
            lower = k.astype(np.int32).clip(0, self.n - 2)
            axes = np.arange(3)
            y = (lower + 1 - k) * self.data[lower, axes] + (k - lower) * self.data[lower + 1, axes]
        if self.m:
            v = (y - self.domain[0]) / (self.domain[1] - self.domain[0])
            v = v.clip(0, 1) * (self.m - 1)
            step = np.array([1, self.m, self.m**2], np.int32)
            if interpolation == "Nearest":
                y = self.data[self.n + np.rint(v).astype(np.int32) @ step]
            else:
                lo = v.astype(np.int32).clip(0, self.m - 2)
                d = v - lo
                idx = self.n + lo @ step
                if interpolation == "Trilinear":
                    y = np.zeros_like(d)
                    for corner in range(8):
                        mask = (corner & np.array([1, 2, 4])) != 0
                        y += self.data[idx + step[mask].sum()] * np.prod(
                            np.where(mask, d, 1 - d), axis=1, keepdims=True
                        )
                else:
                    order = np.argsort(-d, axis=1, kind="stable")
                    a, b, c = np.take_along_axis(d, order, axis=1).T
                    j = idx + step[order[:, 0]]
                    k = j + step[order[:, 1]]
                    y = (
                        self.data[idx] * (1 - a[:, None])
                        + self.data[j] * (a - b)[:, None]
                        + self.data[k] * (b - c)[:, None]
                        + self.data[idx + step.sum()] * c[:, None]
                    )
        return y.reshape(shape).astype("f")


def triples(lines, rows):
    require(len(lines) == rows, "The data length does not match the declared table size.")
    try:
        # Exact triples only, independent of the current numeric locale.
        require(all(len(row) == 3 for row in lines), "Use one R G B triple per row.")
        return np.asarray(lines, dtype=np.float64)
    except (TypeError, ValueError):
        raise ValueError("Check the color table for missing or non-numeric entries.") from None


def read_cube(text, name="Imported look"):
    require(
        isinstance(text, str) and 0 < len(text) <= MAX_FILE and "\0" not in text,
        "Provide a plain-text .cube table up to 24 MiB.",
    )
    rows = []
    fields = {}
    for line in text.lstrip("\ufeff").splitlines():
        content = line.partition("#")[0].strip()
        if not content:
            continue
        chunks = content.split()
        key = chunks[0].upper()
        if key == "TITLE":
            name = content[5:].strip().strip('"')
        elif key in (
            "LUT_1D_SIZE",
            "LUT_3D_SIZE",
            "DOMAIN_MIN",
            "DOMAIN_MAX",
            "LUT_1D_INPUT_RANGE",
            "LUT_3D_INPUT_RANGE",
        ):
            require(not rows and key not in fields, "Define each header once before the colors.")
            args = chunks[1:]
            require(
                len(args) == (1 if key.endswith("SIZE") else 2 if key.endswith("RANGE") else 3),
                "Check header " + key + ".",
            )
            fields[key] = args
        else:
            require(
                len(chunks) == 3 and len(rows) < MAX_VALUES, "Table is too long or contains an unknown header."
            )
            rows.append(chunks)
    n = integer(fields.get("LUT_1D_SIZE", [0])[0], "1D size", 0, MAX_1D)
    m = integer(fields.get("LUT_3D_SIZE", [0])[0], "3D size", 0, MAX_EDGE)
    dims(n, m)

    def domain(dim):
        key = "LUT_" + dim + "_INPUT_RANGE"
        if key in fields:
            require(
                not ("DOMAIN_MIN" in fields or "DOMAIN_MAX" in fields),
                "Use either DOMAIN or INPUT_RANGE headers.",
            )
            lo, hi = fields[key]
            return bounds([lo] * 3, [hi] * 3)
        return bounds(fields.get("DOMAIN_MIN", [0] * 3), fields.get("DOMAIN_MAX", [1] * 3))

    require(n or "LUT_1D_INPUT_RANGE" not in fields, "A 1D input range needs a shaper.")
    require(m or "LUT_3D_INPUT_RANGE" not in fields, "A 3D input range needs a grid.")
    pre = domain("1D") if n else bounds()
    cube = domain("3D") if m and (not n or "LUT_3D_INPUT_RANGE" in fields) else bounds()
    return Look(name, n, m, triples(rows, n + m**3), pre, cube)


def read_3dl(text, name="Imported 3DL", depth=None):
    """Integer Autodesk-style grids. Blue changes fastest in the source."""
    require(isinstance(text, str) and 0 < len(text) <= MAX_FILE, "Provide a .3dl file up to 24 MiB.")
    headers = None
    rows = []
    for raw in text.lstrip("\ufeff").splitlines():
        row = raw.partition("#")[0].strip().split()
        if not row:
            continue
        if row[0].lower() in ("3dmesh", "lut8", "gamma", "lut", "end", "lut12"):
            continue
        if row[0].lower() == "mesh":
            require(len(row) == 3, "Check the Mesh header.")
            if depth is None:
                depth = integer(row[2], "3DL bit depth", 8, 16)
        elif headers is None:
            require(4 <= len(row) <= MAX_EDGE, "Begin with 4–65 shaper positions.")
            headers = np.asarray([integer(v, "Shaper", 0, 65535) for v in row])
            require(
                headers[0] == 0 and (np.diff(headers) > 0).all(),
                "Choose increasing shaper positions starting at zero.",
            )
        else:
            require(len(rows) < MAX_EDGE**3, "3DL table is too large.")
            rows.append(row)
    require(headers is not None, "This 3DL table needs a shaper.")
    m = len(headers)
    rgb = triples(rows, m**3)
    require(
        np.isfinite(rgb).all() and np.all(rgb >= 0) and rgb.max() <= 65535 and (rgb == np.rint(rgb)).all(),
        "Use unsigned integers for 3DL values.",
    )
    bits = (
        integer(depth, "3DL bit depth", 8, 16)
        if depth is not None
        else next(v for v in [8, 10, 12, 14, 16] if 2**v > rgb.max())
    )
    require(rgb.max() < 2**bits, "Choose a larger 3DL output bit depth.")
    cube = rgb.reshape(m, m, m, 3).transpose(2, 1, 0, 3).reshape(-1, 3) / (2**bits - 1)
    n = int(headers[-1]) + 1
    shaper = np.interp(np.arange(n), headers, np.linspace(0, 1, m))
    return Look(name, n, m, np.vstack([np.repeat(shaper[:, None], 3, axis=1), cube]), bounds(), bounds())


def grid(edge):
    # Stored in file order, red varying fastest.
    t = np.linspace(0.0, 1.0, edge, dtype="f")
    b, g, r = np.meshgrid(t, t, t, indexing="ij")
    return np.stack([r, g, b], axis=-1).reshape(-1, 3)


def preset(name):
    require(name in PRESETS, "Choose a listed color look.")
    x = grid(17)
    y = x @ np.array([0.2126, 0.7152, 0.0722], dtype="f")
    shadow = (1 - y[:, None]) ** 2
    glare = y[:, None] ** 2

    def duotone(dark, light):
        return (np.array(dark) * (1 - y[:, None]) + np.array(light) * y[:, None]) / 255.0

    if name == "Soft print":
        v = (
            (x * 0.86 + y[:, None] * 0.14) * 0.92
            + 0.04
            + shadow * [0.016, 0.005, 0.03]
            + glare * [0.018, 0.006, -0.022]
        )
    elif name == "Cool shadows":
        v = x + shadow * [-0.04, 0.015, 0.1] + glare * [0.04, 0.012, -0.018]
    elif name == "Late summer":
        v = x * [1.07, 1.01, 0.92] + shadow * [0.012, 0.013, 0.028] + glare * [0.023, 0.008, -0.032]
    elif name == "Cyanotype":
        v = duotone([1, 31, 75], [238, 251, 249])
    elif name == "Ink & gold":
        v = duotone([23, 20, 45], [255, 213, 122])
    elif name == "Muted film":
        v = x * 0.65 + y[:, None] * 0.35 + shadow * [0.05, 0.03, 0.046] + glare * [0.01, 0.01, -0.02]
    elif name == "Rose monochrome":
        v = duotone([46, 16, 38], [254, 229, 224])
    elif name == "High key":
        v = (np.sqrt(x) * 0.75 + 0.25 * x) * 0.97 + 0.026
    elif name == "Deep contrast":
        v = 0.15 * x + 0.85 * x * x * (3 - 2 * x)
    else:
        v = x
    return Look(name, 0, 17, v.clip(0, 1), bounds(), bounds())


def swatches():
    """Preview fixed color chips through the same lattice used on the image."""
    keys = "171d35 37488c 5595ba 389984 95b449 f5c367 f39566 c35262 a96fa5 e5e2dc ffffff"
    x = np.frombuffer(bytes.fromhex(keys), dtype=np.uint8).reshape(-1, 3) / 255.0
    return {
        name: ["#" + pixel.tobytes().hex() for pixel in np.rint(preset(name).sample(x) * 255).astype("u1")]
        for name in PRESETS
    }


def blob(src, limit=MAX_FILE):
    data = src.get("bytes")
    require(
        isinstance(data, str) and 1 <= len(data) <= 4 * ((limit + 2) // 3), "Choose a smaller encoded file."
    )
    try:
        raw = base64.b64decode(data, validate=True)
    except (ValueError, binascii.Error):
        raise ValueError("Check the base64 data.") from None
    require(len(raw) <= limit, "Reduce the file size.")
    return raw


def photo_bytes(src, cap=16000000):
    require(isinstance(src, dict) and set(src) <= {"bytes", "name"}, "Supply named PNG, WebP or JPEG bytes.")
    with Image.open(io.BytesIO(blob(src)), formats=["PNG", "WEBP", "JPEG"]) as pic:
        require(pic.width * pic.height <= cap, "Use a smaller reference image.")
        require(not getattr(pic, "is_animated", False), "Supply a single frame.")
        return np.asarray(ImageOps.exif_transpose(pic).convert("RGBA"))


def unpackage(item):
    if isinstance(item, str):
        return preset(item)
    require(isinstance(item, dict), "Choose a named or imported lookup table.")
    if "cubeData" in item:
        require(
            set(item) == {"edge", "shaper", "name", "pre", "domain", "cubeData"},
            "Use the packed fields returned by color_lut.",
        )
        m = integer(item.get("edge"), "3D size", 0, MAX_EDGE)
        n = integer(item.get("shaper"), "1D size", 0, MAX_1D)
        dims(n, m)
        size = 12 * (m**3 + n)
        raw = blob({"bytes": item["cubeData"]}, size)
        require(len(raw) == size, "Check the color table dimensions.")
        for attr in ("pre", "domain"):
            require(isinstance(item[attr], list) and len(item[attr]) == 2, "Use two triples for each domain.")
        return Look(
            item["name"],
            n,
            m,
            np.frombuffer(raw, "<f4").reshape(-1, 3),
            bounds(*item["pre"]),
            bounds(*item["domain"]),
        )
    require(
        set(item) <= {"text", "bytes", "format", "name", "depth"} and ("text" in item) != ("bytes" in item),
        "Supply one lookup table as text or file bytes.",
    )
    name = title(str(item.get("name", "Table")).rsplit(".", 1)[0])
    fmt = item.get("format", "cube")
    if fmt == "hald":
        img = photo_bytes({k: item[k] for k in ("bytes", "name") if k in item}, 65**3)
        w, h = img.shape[:2]
        order = round(w ** (1 / 3))
        require(
            w == h == order**3 and 2 <= order <= 8 and (img[..., 3] == 255).all(),
            "Use an opaque Hald image of level 2–8, such as a 512 × 512 PNG.",
        )
        return Look(name, 0, order**2, img[..., :3].reshape(-1, 3) / 255.0, bounds(), bounds())
    require(fmt in ("cube", "3dl"), "Choose cube, 3dl or hald.")
    text = item.get("text")
    if text is None:
        text = blob(item).decode("utf-8-sig")
    return read_cube(text, name) if fmt == "cube" else read_3dl(text, name, item.get("depth"))


def apply(image, p):
    from photo_extra import linear_to_srgb, srgb_to_linear

    table = p["look"]
    out = image.copy()
    fraction = 0.01 * p["strength"]
    height, width = image.shape[:2]
    h = max(1, 65536 // width)
    for i in range(0, height, h):
        x = image[i : i + h, :, :3]
        linear = p["space"] == "Linear RGB"
        y = table.sample(srgb_to_linear(x) if linear else x, p["interpolation"])
        if linear:
            y = linear_to_srgb(y.clip(0, 1))
        out[i : i + h, :, :3] = x + fraction * (y.clip(0, 1) - x)
    return out


def compose(layers, size, name):
    """Sample only operations that are invariant to surrounding image content."""
    from photo import MODE_NAMES, blend, controls, fx_layer, mix

    require(isinstance(layers, list) and 1 <= len(layers) <= 48, "Choose between one and 48 adjustment layers.")
    require(len(layers) * size**3 <= 5400000, "Choose a smaller table size or fewer layers.")
    rgba = np.ones((size, size * size, 4), dtype="f")
    rgba[..., :3] = grid(size).reshape(size, size * size, 3)
    count = 0
    for i, layer in enumerate(layers):
        require(
            isinstance(layer, dict) and isinstance(layer.get("visible", True), bool), "Choose valid layers."
        )
        if not layer.get("visible", True):
            continue
        label = "Layer " + str(i + 1)
        key = layer.get("effect")
        require(
            layer.get("kind") == "adjust" and isinstance(key, str) and key in POINTWISE,
            label + " is not a global color adjustment. Hide it or export the selected look.",
        )
        extras = layer.get("masks", [])
        require(isinstance(extras, list) and len(extras) <= 7, "Choose up to eight masks.")
        masks = [layer.get("mask"), *extras]
        require(
            all(mask is None or (isinstance(mask, dict) and mask.get("visible") is False) for mask in masks),
            label + " has a mask. Hide it or export a single look.",
        )
        strength = finite(layer.get("opacity", 1.0), "Layer opacity", 0, 1)
        mode = layer.get("blend", "normal")
        require(mode in MODE_NAMES and mode != "erase", label + " uses unsupported blending.")
        params = controls(key, layer.get("params", {}))
        require(
            key != "channel_view" or params.get("channel") != "Alpha",
            "An RGB lookup cannot represent an alpha channel.",
        )
        # Keep monochromatic thresholds, levels, masks and blend modes identical
        # to photo.render. Alpha is 1 on this color lattice by definition.
        result = fx_layer(rgba, key, params)
        if mode != "normal":
            result[..., :3] = blend(rgba[..., :3], result[..., :3], mode)
        rgba = mix(rgba, result, strength)
        count += 1
    require(count > 0, "Enable one or more color adjustments.")
    return Look(name, 0, size, rgba[..., :3].reshape(-1, 3), bounds(), bounds())


def infer(inputs, size, name, smoothing):
    """Approximate a global color transform from corresponding pixels.

    First fit an affine mapping with identity regularization in unobserved
    directions. Spread the local residuals on a smoothed RGB lattice. Report
    unseen-pixel errors so a poor match does not look like a verified grade.
    """
    from scipy.ndimage import gaussian_filter

    require(isinstance(inputs, list) and len(inputs) == 2, "Supply the original and a matching grade.")
    before, after = map(photo_bytes, inputs)
    require(
        before.shape == after.shape, "Before and after images must have identical dimensions and alignment."
    )
    valid = (before[..., 3] == 255) & (after[..., 3] == 255)
    ids = np.flatnonzero(valid)
    require(len(ids) >= 256, "Include at least 256 opaque pixel pairs.")
    rng = np.random.default_rng(413)
    ids = rng.choice(ids, min(len(ids), 135000), replace=False)
    test = max(32, len(ids) // 5)
    x, y = [img.reshape(-1, 4)[ids, :3].astype(float) / 255 for img in (before, after)]
    train = np.c_[x[test:], np.ones(len(x) - test)]
    delta = y[test:] - x[test:]
    ridge = (1.0e-6 * len(train)) * np.eye(4)
    coeff = np.linalg.solve(train.T @ train + ridge, train.T @ delta)
    lattice = grid(size)
    adjusted = lattice + np.c_[lattice, np.ones(len(lattice))] @ coeff
    residual = delta - train @ coeff
    cells = np.zeros((size**3, 4))
    rgb = x[test:] * (size - 1)
    lo = rgb.astype(int).clip(0, size - 2)
    d = rgb - lo
    step = np.array([1, size, size**2])
    for corner in range(8):
        mask = (corner & np.array([1, 2, 4])) != 0
        index = (lo + mask) @ step
        weight = np.prod(np.where(mask, d, 1 - d), axis=1)
        np.add.at(cells, index, np.column_stack([residual * weight[:, None], weight]))
    coverage = np.mean(cells[:, -1] > 0.0)
    sigma = max(0.2, smoothing * size / 17)
    blur = gaussian_filter(
        cells.reshape(size, size, size, 4), (sigma, sigma, sigma, 0.0), mode="nearest"
    ).reshape(-1, 4)
    adjusted += blur[:, :3] / (blur[:, 3:] + 1.0e-4 * len(train) / size**3)
    lookup = Look(name, 0, size, adjusted.clip(0, 1), bounds(), bounds())
    predicted = lookup.sample(x[:test])
    errors = (predicted - y[:test]) * 255
    return lookup, {
        "training": len(train),
        "heldOut": test,
        "occupiedFraction": float(coverage),
        "rmse": float(np.sqrt(np.mean(errors**2))),
        "mae": float(np.mean(abs(errors))),
        "p95": float(np.percentile(abs(errors), 95)),
        "note": "Errors use held-out pixels on a 0–255 scale. Unobserved colors are estimated. Inspect the result on a different image.",
    }


def write(look, fmt, size, interpolation):
    values = look.sample(grid(size), interpolation)
    if fmt == "hald":
        order = math.isqrt(size)
        require(order**2 == size and 2 <= order <= 8, "Choose 4, 9, 16, 25, 36, 49 or 64 for a Hald image.")
        pixels = np.rint(values.clip(0, 1).reshape(order**3, order**3, 3) * 255).astype("u1")
        out = io.BytesIO()
        Image.fromarray(pixels).save(out, format="PNG")
        return out.getvalue(), "png", "image/png"
    if fmt == "cube":
        content = f'TITLE "{look.name}"\nLUT_3D_SIZE {size}\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 1 1 1\n'
        content += "".join("{:.9g} {:.9g} {:.9g}\n".format(*tuple(row)) for row in values)
    elif fmt == "3dl":
        require(size in (5, 9, 17, 33, 65), "Choose 5, 9, 17, 33 or 65 samples for a 3DL grid.")
        header = f"3DMESH\nMesh {int(math.log2(size - 1))} 12\n"
        content = header + " ".join(map(str, np.rint(np.linspace(0, 1023, size)).astype(int))) + "\n"
        data = np.rint(values.clip(0, 1) * 4095).astype(int).reshape(size, size, size, 3)
        content += "".join("{} {} {}\n".format(*row) for row in data.transpose(2, 1, 0, 3).reshape(-1, 3))
    else:
        raise ValueError("Choose cube, 3dl or hald.")
    return content.encode("utf-8"), fmt, "text/plain"


def job(args):
    require(
        isinstance(args, dict)
        and set(args)
        <= {
            "look",
            "layers",
            "infer",
            "size",
            "name",
            "smoothing",
            "interpolation",
            "export",
            "includeLook",
            "samples",
        },
        "Choose listed color table settings.",
    )
    if not args:
        return GUIDE
    require(isinstance(args.get("includeLook", True), bool), "Choose whether to return the layer.")
    require("export" not in args or args["export"] in GUIDE["formats"], "Choose cube, 3dl or hald.")
    fmt = args.get("export")
    size = integer(args.get("size", 16 if fmt == "hald" else 17), "Cube edge", 2, MAX_EDGE)
    require(
        sum(k in args for k in ("look", "layers", "infer")) == 1,
        "Choose a look, adjustment layers or a pair of pictures.",
    )
    name = title(args.get("name", "Color grade"))
    result = {}
    if "layers" in args:
        table = compose(args["layers"], size, name)
    elif "infer" in args:
        table, info = infer(
            args["infer"], size, name, finite(args.get("smoothing", 0.65), "Smoothing", 0.0, 4.0)
        )
        result["fit"] = info
    else:
        table = unpackage(args["look"])
    method = args.get("interpolation", INTERPOLATE[0])
    require(method in INTERPOLATE, "Choose an interpolation method.")
    result.update(
        name=table.name, edge=table.m, shaper=table.n, domain=table.domain.tolist(), pre=table.pre.tolist()
    )
    if fmt:
        raw, ext, mime = write(table, fmt, size, method)
        result["file"] = {
            "basename": "color-grade",
            "type": mime,
            "ext": ext,
            "bytes": base64.b64encode(raw).decode(),
        }
    if args.get("includeLook", not fmt):
        result["layer"] = {
            "kind": "adjust",
            "effect": "color_lut",
            "params": {"look": table.pack(), "interpolation": method},
        }
    rows = args.get("samples")
    if rows is not None:
        require(
            isinstance(rows, list)
            and 1 <= len(rows) <= 4096
            and all(isinstance(v, list) and len(v) == 3 for v in rows),
            "Choose 1–4096 RGB samples.",
        )
        x = np.array([[finite(v, "RGB input", -65504, 65504) for v in row] for row in rows])
        result["mapped"] = table.sample(x, method).tolist()
    return result
