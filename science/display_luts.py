"""Channel palettes in linear light, perceptual Oklab and ImageJ LUT formats.

Channel colors are part of the display recipe. Register named 256 × 3 tables
only during one replay and keep the exact knots with exported ImageJ stacks.
"""

from __future__ import annotations

import base64
import functools
import re
from threading import RLock

import numpy as np

from core import finite, require

# Björn Ottosson, A perceptual color space for image processing, 2021 matrices.
# https://bottosson.github.io/posts/oklab/ and CSS Color 4, §10 and Appendix A.
_LMS = np.array(
    [
        [0.4122214708, 0.5363325363, 0.0514459929],
        [0.2119034982, 0.6806995451, 0.1073969566],
        [0.0883024619, 0.2817188376, 0.6299787005],
    ]
)
_LAB = np.array(
    [
        [0.2104542553, 0.7936177850, -0.0040720468],
        [1.9779984951, -2.4285922050, 0.4505937099],
        [0.0259040371, 0.7827717662, -0.8086757660],
    ]
)
_MODES = ["rgb", "linear", "oklab", "steps"]
_HEX = re.compile(r"#[0-9a-fA-F]{6}")
_NAMES = {}
_LOCK = RLock()


def hex_colors(table):
    return ["#%02x%02x%02x" % tuple(rgb) for rgb in table]


def interpolate(colors, positions, mode, samples=256):
    x = np.arange(samples) / (samples - 1)
    rgb = np.array([list(bytes.fromhex(c[1:])) for c in colors], dtype=np.float64) / 255
    if mode == "steps":
        # The boundary between adjacent colors is halfway between their stops.
        centers = np.asarray(positions)
        rgb = rgb[np.searchsorted((centers[:-1] + centers[1:]) / 2, x, side="right")]
    else:
        linear = mode in ("linear", "oklab")
        if linear:
            rgb = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
        if mode == "oklab":
            rgb = np.cbrt(rgb @ _LMS.T) @ _LAB.T
        rgb = np.stack([np.interp(x, positions, c) for c in rgb.T], axis=1)
        if mode == "oklab":
            rgb = ((rgb @ np.linalg.inv(_LAB.T)) ** 3) @ np.linalg.inv(_LMS.T)
        if linear:
            rgb = np.clip(rgb, 0, 1)
            rgb = np.where(rgb <= 0.0031308, 12.92 * rgb, 1.055 * rgb ** (1 / 2.4) - 0.055)
    return np.floor(255 * rgb + 0.5).clip(0, 255).astype(np.uint8)


def parse(raw):
    from lumen.core.luts import parse_lut_bytes

    require(
        isinstance(raw, dict) and not set(raw) - {"name", "colors", "positions", "mode", "bytes"},
        "Check the palette settings.",
    )
    name = raw.get("name", "Custom")
    require(
        isinstance(name, str) and 1 <= len(name.strip()) <= 72 and name.isprintable(),
        "Choose a short color map name.",
    )
    name = name.strip()
    if "bytes" in raw:
        require(not set(raw) - {"name", "bytes"}, "Choose a LUT file or color stops.")
        require(isinstance(raw["bytes"], str) and 0 < len(raw["bytes"]) <= 90000, "Choose a LUT under 64 KiB.")
        try:
            data = base64.b64decode(raw["bytes"], validate=True)
            require(len(data) <= 65536, "Maximum LUT size is 64 KiB.")
            table = parse_lut_bytes(data)
        except (ValueError, TypeError, ArithmeticError, IndexError):
            raise ValueError("Choose an ImageJ .lut file or a text table with 256 RGB rows.") from None
        return dict(name=name, colors=hex_colors(table), mode="rgb"), table

    colors = raw.get("colors")
    require(isinstance(colors, list) and 2 <= len(colors) <= 256, "Supply 2 to 256 colors.")
    require(
        all(isinstance(c, str) and _HEX.fullmatch(c) for c in colors), "Use six-digit hex colors like #08a199."
    )
    mode = raw.get("mode", "rgb")
    require(mode in _MODES, "Use rgb, linear, oklab or steps interpolation.")
    definition = dict(name=name, colors=[c.lower() for c in colors], mode=mode)
    if "positions" in raw:
        positions = raw["positions"]
        require(
            isinstance(positions, list) and len(positions) == len(colors), "Enter a position for each color."
        )
        positions = [finite(p, "stop position", 0, 1) for p in positions]
        require(
            positions[0] == 0 and positions[-1] == 1 and np.all(np.diff(positions) > 0),
            "Place the first stop at 0 and the last at 1. Keep stops in increasing order.",
        )
        definition["positions"] = positions
    else:
        positions = np.arange(len(colors)) / (len(colors) - 1)
    return definition, interpolate(colors, positions, mode)


def scoped(fn):
    @functools.wraps(fn)
    def run(*args, **kwargs):
        # The local worker is serial. Also isolate concurrent direct callers.
        with _LOCK:
            before = set(_NAMES)
            try:
                return fn(*args, **kwargs)
            finally:
                for key in set(_NAMES) - before:
                    from lumen.core.luts import unregister_lut

                    unregister_lut(key)
                    del _NAMES[key]

    return run


def register(raw):
    from lumen.core.luts import BUILTIN_NAMES, register_lut

    palette, table = parse(raw)
    for name, existing in _NAMES.items():
        if palette == existing:
            return name
    require(len(_NAMES) < 2048, "Use fewer custom color maps in a single recipe.")
    # Keep two editable definitions separate even when their samples coincide.
    name = palette["name"]
    base, i = name, 1
    while name in BUILTIN_NAMES or name in _NAMES:
        i += 1
        name = f"{base} {i}"
    name = register_lut(name, table)
    _NAMES[name] = palette
    return name


def snapshot(display):
    state = display.to_dict()
    for channel in state["channels"]:
        name = channel["lut"]
        if name in _NAMES:
            channel["palette"] = _NAMES[name]
    return state


def pack(channel):
    entry = [channel.lut, float(channel.gamma), bool(channel.inverted), bool(channel.visible)]
    if channel.lut in _NAMES:
        entry.append(_NAMES[channel.lut])
    return entry


def recover(settings, table, channel):
    from lumen.core.luts import apply_lut, BUILTIN_NAMES

    if not isinstance(settings, list) or len(settings) not in (4, 5):
        return False
    name, gamma, inverted, visible = settings[:4]
    if not (
        isinstance(name, str)
        and type(gamma) in (float, int)
        and 0.01 <= gamma <= 100
        and type(inverted) == type(visible) == bool
    ):
        return False
    if len(settings) == 5:
        try:
            name = register(settings[4])
        except (ValueError, TypeError):
            return False
    elif name not in BUILTIN_NAMES:
        return False
    if not np.array_equal(table, apply_lut(np.arange(256), name, 0, 255, inverted, gamma).T):
        return False
    channel.lut, channel.gamma, channel.inverted, channel.visible = name, gamma, inverted, visible
    return True


def catalog():
    from lumen.core.luts import BUILTIN_NAMES, get_lut, lut_groups

    return dict(
        lutGroups=lut_groups(),
        lutModes=_MODES,
        swatches={
            name: hex_colors(get_lut(name)[np.rint(np.linspace(0, 255, 17)).astype(int)])
            for name in BUILTIN_NAMES
        },
    )


def as_file(table):
    from lumen.core.luts import lut_bytes

    return dict(
        type="application/octet-stream",
        ext="lut",
        basename="Palette",
        bytes=base64.b64encode(lut_bytes(table)).decode("ascii"),
    )


def export(img):
    from lumen.core.luts import get_lut

    return as_file(get_lut(img.display.channels[img.display.c].lut))


def palette_job(body):
    import images

    images.runtime()
    from lumen.core.luts import BUILTIN_NAMES, get_lut

    require(isinstance(body, dict) and set(body) in ({"palette"}, {"lut"}), "Choose a named LUT or a palette.")
    if "lut" in body:
        require(body["lut"] in BUILTIN_NAMES, "Choose an installed lookup table from the Image Lab catalog.")
        table = get_lut(body["lut"])
        palette = dict(name=body["lut"], mode="rgb", colors=hex_colors(table))
    else:
        palette, table = parse(body["palette"])
    return dict(palette=palette, table=hex_colors(table), file=as_file(table))
