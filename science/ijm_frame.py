"""Resolve recorder metadata against a supplied, bounded image description.

Only values present in the description or explicitly set in the recording may be
read. No filename, open window or host application is consulted.
"""

from __future__ import annotations

import math
import re
from core import finite, integer, require
import ijm_selection
import ijm_tables
from ijm_pixels import OUTPUTS as PIXEL_OUTPUTS

CAL = ("pixel_width", "pixel_height", "pixel_depth", "unit")
AXES = {
    "Stack.setChannel": "c",
    "Stack.setSlice": "z",
    "Stack.setFrame": "t",
    "Stack.setPosition": "czt",
    "setSlice": "z",
}
SCALARS = {"getWidth", "getHeight", "nSlices", "getSliceNumber", "Stack.getFrameInterval", "Stack.getFrameRate"}
QUERIES = (
    ijm_selection.QUERIES
    | PIXEL_OUTPUTS
    | {
        "getDimensions",
        "Stack.getDimensions",
        "getPixelSize",
        "getVoxelSize",
        "Stack.getPosition",
        "Stack.getDisplayMode",
        "Stack.getActiveChannels",
        "Stack.getUnits",
        "getMinAndMax",
    }
)
MODES = {"composite": "composite", "color": "single", "grayscale": "grayscale"}
UNCHANGED = {
    "image.flip_h",
    "image.flip_v",
    "image.flip_z",
    "image.rename",
    "image.translate",
    "stacks.set_slice_label",
    "stacks.remove_slice_labels",
    "stacks.label_slices",
    "color.lut",
    "color.invert_lut",
    "color.show_lut",
}
MAX_CHANNELS = 96


def fields(obj):
    require(isinstance(obj, dict), "Supply image metadata as an object.")
    return obj


def scale_text(x):
    require(
        isinstance(x, str) and 0 < len(x) <= 20 and not any(ord(ch) < 32 for ch in x),
        "Use a short calibration unit.",
    )
    return x


class Frame:
    def __init__(self, description, records, create):
        self.records = records
        self.table = ijm_tables.PRIMARY
        self.notes = []
        self.bound = set()
        self.stale = None
        self.shape = {}
        self.position = {}
        self.display = {}
        self.mode = None
        self.calibration = {}
        self.rgb = False
        self.selection = ijm_selection.Selection(
            self, fields(description) if description is not None else None, create
        )
        self.readings = None
        if description is not None:
            self.restore(description)

    def restore(self, description):
        self.stale = None
        self.display.clear()
        fields(description)
        raw = fields(description.get("shape", {}))
        if raw:
            self.shape = {k: integer(raw.get(k, 1 if k in "czt" else None), k, 1, 1000000) for k in "xyczt"}
            require(math.prod(self.shape[k] for k in "czt") <= 1e9, "Use fewer image planes.")
        self.rgb = description.get("rgb", False) is True
        d = fields(description.get("display", {}))
        for key in "czt":
            self.position[key] = integer(d.get(key, 0), key, 0, self.shape.get(key, 1000000) - 1)
        self.mode = d.get("mode")
        require(self.mode in (None, *MODES.values()), "Check the channel display mode.")
        channels = d.get("channels", [])
        require(
            isinstance(channels, list) and len(channels) <= MAX_CHANNELS, "Supply up to 96 display channels."
        )
        for i, c in enumerate(channels):
            self.display[i] = {k: v for k, v in fields(c).items() if k in ("visible", "min", "max")}
        self.calibration = dict(fields(description.get("calibration", {})))

    def check(self, category):
        if self.stale and self.readings:
            self.readings.sync()
        require(
            not self.stale, f"Read {category} before “{self.stale}” or start a second recording on its result."
        )
        self.bound.add(category)

    def dimensions(self):
        self.check("dimensions")
        require(self.shape, "Provide image.shape with x and y to read dimensions.")
        return [self.shape[k] for k in "xyczt"]

    def cal(self, key):
        self.check("calibration")
        v = self.calibration.get(key)
        if key in ("unit", "time_unit", "value_unit"):
            if key == "value_unit" and v == "":
                return ""
            return scale_text(v)
        return finite(v, key, 0 if key == "frame_interval" else 1e-15, 1e12)

    def current(self):
        self.check("position")
        require(all(k in self.position for k in "czt"), "Supply image metadata or use Stack.setPosition first.")
        return [self.position[k] + 1 for k in "czt"]

    def channel(self):
        if "c" not in self.position:
            require(not self.stale, "Set a channel explicitly after changing the image.")
            self.notes.append("No channel was given. Display settings target channel 1.")
        k = self.position.get("c", 0)
        require(0 <= k < MAX_CHANNELS, "Use up to 96 display channels.")
        return k

    def scalar(self, name):
        if name in ("getWidth", "getHeight", "nSlices", "getSliceNumber"):
            w, h, nc, nz, nt = self.dimensions()
            if name == "getWidth":
                return w
            if name == "getHeight":
                return h
            if name == "nSlices":
                return nc * nz * nt
            c, z, t = self.current()
            return c + nc * (z - 1 + nz * (t - 1))
        dt = self.cal("frame_interval")
        if name == "Stack.getFrameInterval":
            return dt
        require(
            self.cal("time_unit").lower() in ("s", "sec", "second", "seconds") and dt > 0,
            "Use a positive frame interval in seconds for frame rate.",
        )
        return 1 / dt

    def query(self, name):
        if name in ijm_selection.QUERIES:
            return self.selection.output(name)
        if name in ("getDimensions", "Stack.getDimensions"):
            return self.dimensions()
        if name == "Stack.getPosition":
            return self.current()
        if name == "getPixelSize":
            return [self.cal(k) for k in ("unit", "pixel_width", "pixel_height")]
        if name == "getVoxelSize":
            return [self.cal(k) for k in CAL]
        if name == "Stack.getUnits":
            return [self.cal("unit")] * 3 + [self.cal("time_unit"), self.cal("value_unit")]
        self.check("display")
        if name == "Stack.getDisplayMode":
            require(self.mode is not None, "Supply the current display mode.")
            return ["color" if self.mode == "single" else self.mode]
        if name == "Stack.getActiveChannels":
            nc = self.dimensions()[2]
            require(nc <= MAX_CHANNELS, "Read up to 96 visible channels.")
            values = [self.display.get(i, {}).get("visible") for i in range(nc)]
            require(all(isinstance(x, bool) for x in values), "Supply visibility for every channel.")
            return ["".join("1" if flag else "0" for flag in values)]
        c = self.display.get(self.channel(), {})
        require("min" in c and "max" in c, "Provide a current display range or set it first.")
        return [finite(c[k], k, -1e12, 1e12) for k in ("min", "max")]

    def observe(self, name, args):
        if name in ijm_tables.STATEMENTS:
            return ijm_tables.statement(self, name, args)
        k = None
        if name == "run" and args and isinstance(args[0], str):
            record = self.records.get(args[0])
            if record:
                k = record.op.id
                if k not in UNCHANGED and (
                    k.startswith(("stacks.", "image.", "type.", "color."))
                    or k
                    in ("adjust.coordinates", "process.enhance_contrast", "results.to_image", "overlay.flatten")
                ):
                    self.stale = args[0][:80]
                    self.position.clear()
                    self.shape.clear()
        name, args = self.selection.observe(name, args, k)
        if name == "setSlice" and self.shape and len(args) == 1:
            w, h, nc, nz, nt = self.dimensions()
            i = integer(args[0], "plane", 1, nc * nz * nt) - 1
            if nc != 1 or nt != 1:
                name, args = "Stack.setPosition", [i % nc + 1, (i // nc) % nz + 1, i // (nc * nz) + 1]
        if name in AXES:
            axes = AXES[name]
            require(len(axes) == len(args), "Choose one-based stack coordinates.")
            for key, v in zip(axes, args):
                self.position[key] = integer(v, key, 1, self.shape.get(key, 100000)) - 1
        if name == "setVoxelSize" and len(args) == 4:
            self.calibration.update(dict(zip(CAL, args)))
        if name in ("Stack.setFrameInterval", "Stack.setFrameRate", "Stack.setTUnit"):
            require(len(args) == 1, "Give a single frame interval, frame rate or time unit.")
            if name == "Stack.setTUnit":
                change = {"time_unit": scale_text(args[0])}
            elif name == "Stack.setFrameRate":
                change = {"time_unit": "sec", "frame_interval": 1 / finite(args[0], "frame rate", 1e-12, 1e12)}
            else:
                change = {"frame_interval": finite(args[0], "frame interval", 0, 1e12)}
            self.calibration.update(change)
            return "@calibration", [change]
        if name == "Stack.setDisplayMode":
            require(
                len(args) == 1 and isinstance(args[0], str) and args[0].lower() in MODES,
                "Select composite, color or grayscale display.",
            )
            self.mode = MODES[args[0].lower()]
            return "@mode", [self.mode]
        if name == "Stack.setActiveChannels":
            require(
                len(args) == 1 and isinstance(args[0], str) and re.fullmatch("[01]{1,96}", args[0]),
                "Set visible channels with a string of ones and zeros.",
            )
            require(
                len(args[0]) == self.shape.get("c", len(args[0])), "Provide one visibility flag per channel."
            )
            for i, flag in enumerate(args[0]):
                self.display.setdefault(i, {})["visible"] = flag == "1"
            return "@visible", args
        if name in ("setMinAndMax", "resetMinAndMax"):
            require(not self.rgb, "Split RGB planes before translating a display range.")
            i = self.channel()
            change = {}
            if name == "setMinAndMax":
                require(
                    len(args) == 2,
                    "Provide minimum and maximum display values. RGB pixel changes are not display settings.",
                )
                lo, hi = (finite(v, "range", -1e12, 1e12) for v in args)
                require(hi > lo, "Set the upper display limit above the lower limit.")
                change.update(min=lo, max=hi)
            else:
                require(not args, "Reset the active channel without arguments.")
                self.notes.append(
                    "Reset uses the Image Lab automatic display range. Check the resulting limits."
                )
                change.update(auto=True)
            data = self.display.setdefault(i, {})
            for k in ("min", "max", "auto"):
                data.pop(k, None)
            data.update(change)
            return "@range", [i, change]
        return name, args


def apply_setting(pending, name, args):
    if name in ("@region", "@property"):
        pending.pop("regionIndex", None)
        pending["roi"] = args[0]
        return
    if name == "@calibration":
        pending.setdefault("calibration", {}).update(args[0])
        return
    display = pending.setdefault("display", {})
    if name == "@mode":
        display["mode"] = args[0]
        return
    channels = display.setdefault("channels", [])
    count = len(args[0]) if name == "@visible" else args[0] + 1
    while len(channels) < count:
        channels.append({})
    if name == "@visible":
        for i, flag in enumerate(args[0]):
            channels[i]["visible"] = flag == "1"
    else:
        d = channels[args[0]]
        for k in ("auto", "min", "max"):
            d.pop(k, None)
        d.update(args[1])
