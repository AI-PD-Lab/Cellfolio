"""Bidirectional ImageJ recorder command tables for Cellfolio recipes.

Only Lumen's declarative parameter readers for reviewed operations are used.
Never pass input to IJ.run, the IJ macro interpreter, or a plugin loader.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass

import images
from core import finite, integer, require
from ijm_reader import options, stringify

PARTICLES = dict(
    display="display_results",
    clear="clear_results",
    summarize="summarize",
    add="add_to_manager",
    exclude="exclude_on_edges",
    include="include_holes",
    stack="all_planes",
    record="record_starts",
    composite="composite_rois",
    in_situ="in_situ_show",
    pixel="pixel_units",
)
# Keys for custom pure readers that combine more than one ImageJ option.
EXTRA = {
    "filters.gaussian": "radius:n",
    "filters.gaussian3d": "y:n",
    "filters.rank3d": "y:n",
    "process.enhance_contrast": "normalize",
    "process.clahe": "maximum:n",
    "process.subtract_background": "disable sliding",
    "image.bin": "bin:t",
    "color.arrange": "new:t",
    "threshold.local": "method:t",
    "stacks.delete_slice": "delete:t",
    "stacks.to_hyperstack": "order:t",
    "overlay.scale_bar": "thickness:n height:n color:t hide overlay",
    "overlay.calibration_bar": "label:t overlay",
    "analyze.find_maxima": "prominence:n noise:n",
    "analyze.surface_plot": "smooth",
    "analyze.multi_measure": "one",
    "analyze.calibrate": "function:t",
    "stacks.montage_to_stack": "columns:n rows:n images_per_row:n images_per_column:n",
    "filters.shape_index": "sigma:n gaussian:n radius:n",
    "process.inverse_fft": "32-bit",
}
# Extra mappings outside SIMPLE_MAPPINGS. No names derived from imported text.
DIRECT = {
    "Invert": "edit.invert",
    "Log": "math.log",
    "Exp": "math.exp",
    "Square": "math.square",
    "Square Root": "math.sqrt",
    "Reciprocal": "math.reciprocal",
    "Abs": "math.abs",
    "NaN Background": "math.nan_background",
    "Open": "binary.open",
    "Erode": "binary.erode",
    "Dilate": "binary.dilate",
    "Close-": "binary.close",
    "Outline": "binary.outline",
    "Distance Map": "binary.distance_map",
    "Ultimate Points": "binary.ultimate_points",
    "Voronoi": "binary.voronoi",
    "8-bit": "type.8bit",
    "16-bit": "type.16bit",
    "32-bit": "type.32bit",
    "RGB Color": "type.rgb",
    "Apply LUT": "type.apply_lut",
    "Make Binary": "binary.make",
    "Flip Horizontally": "image.flip_h",
    "Flip Vertically": "image.flip_v",
    "Add Selection...": "overlay.add",
}
SPECIAL = {
    "Analyze Particles...": ("analyze.particles", "size:t circularity:t show:t " + " ".join(PARTICLES)),
    "Z Project...": ("stacks.z_project", "projection:t start:n stop:n all"),
    "Convert to Mask": ("threshold.apply", "method:t background:t calculate only"),
    "Duplicate...": ("image.duplicate", "title:t duplicate"),
    "Translate...": ("image.translate", "x:n y:n interpolation:t stack"),
    "Rotate... ": ("image.rotate", "angle:n interpolation:t enlarge stack"),
    "Histogram": ("analyze.histogram", "bins:n stack"),
    "Add Slice": ("stacks.add_slice", "add:t"),
    "Scale...": ("image.scale", "x:n y:n z:n width:n height:n interpolation:t average create"),
}
for _item in ("Add", "Subtract", "Multiply", "Divide", "Min", "Max", "Gamma", "Set", "AND", "OR", "XOR"):
    SPECIAL[_item + "..."] = ("math." + _item.lower(), "value:" + ("t" if _item.isupper() else "n"))
PROJECTIONS = [
    "Max Intensity",
    "Min Intensity",
    "Average Intensity",
    "Sum Slices",
    "Standard Deviation",
    "Median",
]
NATIVE_PROJECTIONS = ["Maximum", "Minimum", "Average", "Sum", "Standard deviation", "Median"]
AXIS = {"slice": "Z", "channel": "C", "frame": "T"}
RANK = {"filters." + k.lower(): k for k in ("Mean", "Median", "Maximum", "Minimum", "Variance")}
EDGES = {"process.find_edges": "Find edges", "process.sharpen": "Sharpen", "process.smooth": "Smooth"}
BINARY = {"binary.open": "Open", "binary.close": "Close", "binary.erode": "Erode", "binary.dilate": "Dilate"}
NOISE = {"noise.add", "noise.add_specified", "noise.salt_pepper"}


def quoted(s):
    return json.dumps(s, ensure_ascii=False)


def format_run(name, pairs):
    words = []
    for key, value in pairs.items():
        if isinstance(value, bool):
            if value:
                words.append(key)
        elif value is not None:
            v = stringify(value)
            require(
                not any(c in v for c in ("[", "]", "&", "\x00")), "Simplify the text option before exporting."
            )
            if not v or re.search(r"""[\s='"\\]""", v):
                v = "[" + v + "]"
            words.append(key + "=" + v)
    return "run(" + quoted(name) + (", " + quoted(" ".join(words)) if words else "") + ");"


def pair(s, label, cap):
    items = s.split("-")
    require(len(items) == 2, "Provide minimum–maximum for " + label + ".")
    low = finite(items[0], label, 0, cap)
    if items[1].lower() == "infinity" and cap > 1:
        return low, 0
    return low, finite(items[1], label, low, cap)


def describe(pattern):
    out = {}
    for part in pattern.split():
        name, _, kind = part.partition(":")
        out[name] = {"n": "num", "t": "text", "": "flag"}[kind]
    return out


def checks(op, raw):
    require(isinstance(raw, dict), "Supply named settings.")
    fields = {p.name: p for p in op.params}
    images.fields(raw, set(fields))
    out = {}
    for name, value in raw.items():
        if value is None:
            continue
        p = fields[name]
        if p.type == "int":
            value = integer(value, name, -1e12, 1e12)
        elif p.type == "float":
            value = finite(value, name, -1e12, 1e12)
        elif p.type == "bool":
            images.bool_value(value, name)
        elif p.type in {"string", "color", "text", "choice"}:
            require(
                isinstance(value, str) and len(value) <= (16384 if p.type == "text" else 2048),
                "Provide a short value for " + name + ".",
            )
        else:
            raise ValueError("This parameter requires an image or interactive input.")
        out[name] = p.coerce(value)
    return out


def custom_params(key, o):
    if key.startswith("math.") and "value" in o:
        return dict(value=o["value"])
    if key == "analyze.particles":
        lo, hi = pair(o.get("size", "0-Infinity"), "size", 1e12)
        lc, hc = pair(o.get("circularity", "0-1"), "circularity", 1)
        return dict(
            min_size=lo,
            max_size=hi,
            min_circularity=lc,
            max_circularity=hc,
            show=o.get("show", "Nothing"),
            **{p: k in o for k, p in PARTICLES.items()},
        )
    if key == "stacks.z_project":
        return dict(method=o.get("projection", "Max Intensity"), start=o.get("start", 1), stop=o.get("stop", 0))
    if key == "threshold.apply":
        bg = o.get("background", "Dark").lower()
        require(bg in ("dark", "light"), "Choose Dark or Light for background.")
        require(not ("calculate" in o and "only" in o), "Use either calculate or only.")
        return dict(
            method=o.get("method", "Current"),
            dark_background=bg == "dark",
            per_plane="calculate" in o,
            only_current_plane="only" in o,
        )
    if key == "image.duplicate":
        return dict(title=o.get("title", ""), what="Whole stack" if "duplicate" in o else "Current plane")
    if key == "image.translate":
        return dict(dx=o.get("x", 0), dy=o.get("y", 0), interpolation=o.get("interpolation", "None"))
    if key == "image.rotate":
        return dict(
            angle=o.get("angle", 15), interpolation=o.get("interpolation", "Bilinear"), enlarge="enlarge" in o
        )
    if key == "image.scale":
        return dict(
            x_scale=o.get("x", 1),
            y_scale=o.get("y", 1),
            z_scale=o.get("z", 1),
            width=o.get("width", 0),
            height=o.get("height", 0),
            interpolation=o.get("interpolation", "Bilinear"),
            average_when_downsizing="average" in o,
            create_new="create" in o,
        )
    if key == "analyze.histogram":
        return dict(bins=o.get("bins", 256), all_planes="stack" in o)
    if key == "stacks.add_slice":
        val = o.get("add", "slice")
        require(val in AXIS, "Choose channel, slice or frame.")
        return dict(axis=AXIS[val])
    return {}


def custom_options(key, p):
    if key.startswith("math.") and "value" in p:
        return dict(value=p["value"])
    if key == "analyze.particles":
        return dict(
            size=stringify(p["min_size"]) + "-" + (stringify(p["max_size"]) if p["max_size"] else "Infinity"),
            circularity=stringify(p["min_circularity"]) + "-" + stringify(p["max_circularity"]),
            show=p["show"],
            **{k: p[f] for k, f in PARTICLES.items()},
        )
    if key == "stacks.z_project":
        return dict(projection=p["method"], start=p["start"], stop=p["stop"] or None, all=True)
    if key == "threshold.apply":
        return (
            dict(
                method=p["method"] if p["method"] != "Current" else None,
                background="Dark" if p["dark_background"] else "Light",
                calculate=p["per_plane"],
                only=p["only_current_plane"],
            )
            if p["method"] != "Current" or p["per_plane"] or p["only_current_plane"]
            else {}
        )
    if key == "image.duplicate":
        return dict(title=p["title"] or None, duplicate=p["what"] == "Whole stack")
    if key == "image.translate":
        return dict(x=p["dx"], y=p["dy"], interpolation=p["interpolation"])
    if key == "image.rotate":
        return dict(angle=p["angle"], interpolation=p["interpolation"], enlarge=p["enlarge"])
    if key == "image.scale":
        return dict(
            x=p["x_scale"],
            y=p["y_scale"],
            z=p["z_scale"],
            width=p["width"] or None,
            height=p["height"] or None,
            interpolation=p["interpolation"],
            average=p["average_when_downsizing"],
            create=p["create_new"],
        )
    if key == "analyze.histogram":
        return dict(bins=p["bins"], stack=p["all_planes"])
    if key in ("stacks.add_slice", "stacks.delete_slice"):
        return {
            ("add" if key == "stacks.add_slice" else "delete"): next(
                n for n, v in AXIS.items() if v == p["axis"]
            )
        }
    if key == "process.enhance_contrast":
        return dict(normalize=p["normalize"])
    if key == "process.clahe":
        return dict(maximum=p["clip_limit"] * 100)
    if key == "process.subtract_background":
        return dict(disable=not p["smooth"], sliding=p["method"] == "Sliding paraboloid")
    if key == "image.bin":
        return dict(bin=p["method"].lower())
    if key == "color.arrange":
        return dict(new=p["order"].replace(",", "").replace(" ", ""))
    if key == "threshold.local":
        return dict(method=p["method"])
    if key == "stacks.to_hyperstack":
        return dict(order=p["order"])
    if key == "overlay.scale_bar":
        return dict(height=p["thickness"], color=p["color"], hide=not p["show_label"], overlay=True)
    if key == "overlay.calibration_bar":
        return dict(label=p["color"], overlay=True)
    if key == "analyze.find_maxima":
        return dict(prominence=p["prominence"])
    if key == "analyze.surface_plot":
        return dict(smooth=bool(p["smoothing"]))
    if key == "analyze.multi_measure":
        return dict(one=p["one_row_per_slice"])
    if key == "stacks.montage_to_stack":
        return dict(columns=p["columns"], rows=p["rows"])
    if key == "filters.shape_index":
        return dict(sigma=p["sigma"])
    if key == "process.inverse_fft":
        return {"32-bit": p["output"] == "32-bit"}
    if key == "filters.gaussian3d":
        return dict(y=p["sigma_xy"])
    if key == "filters.rank3d":
        return dict(y=p["radius_xy"])
    return {}


@dataclass
class Entry:
    op: object
    name: str
    spec: dict
    plane: bool = False
    readers: dict | None = None
    lut: str | None = None

    def translate(self, raw):
        from lumen.core import ij_compat as ij

        key = self.op.id
        for field, v in raw.items():
            kind = self.spec.get(field)
            require(kind, f"“{field[:45]}” is not a supported option for {self.name}.")
            if kind == "num":
                finite(v, field, -1e12, 1e12)
            if kind == "flag":
                require(v is True, field + " is a flag. Omit it to switch it off.")
            else:
                require(v is not True, "Give " + field + " a value.")
        if self.lut:
            p = {"lut": self.lut}
        elif self.readers is not None:
            if key in ("filters.gaussian3d", "filters.rank3d") and "y" in raw:
                require(
                    "x" in raw and float(raw["x"]) == float(raw["y"]),
                    "Use matching X and Y radii for this operation.",
                )
            if key == "filters.gaussian":
                require(not ("sigma" in raw and "radius" in raw), "Use sigma or legacy radius, not both.")
            if key == "process.clahe":
                require(float(raw.get("maximum", 3)) <= 20, "Use a maximum slope up to 20.")
            if key == "stacks.delete_slice":
                require(raw.get("delete", "slice") in AXIS, "Choose channel, slice or frame.")
            if key == "color.arrange":
                require(re.fullmatch(r"[1-9]{1,9}", raw.get("new", "")), "Use an ordered list such as new=321.")
            p = ij._collect_params(ij.Options(raw), self.readers)
        else:
            p = custom_params(key, raw)
        return dict(
            op=key, params=checks(self.op, p), scope="plane" if self.plane and "stack" not in raw else "stack"
        )

    def record(self, p, scope):
        from lumen.core import ij_compat as ij

        if self.lut:
            require(p.get("lut") == self.lut, "Select the corresponding color map.")
            return format_run(self.name, {})
        pairs = custom_options(self.op.id, p)
        for param, source in (self.readers or {}).items():
            if isinstance(source, ij.const):
                require(source.value == p[param], "Choose the matching command variant.")
            else:
                option = source if isinstance(source, str) else getattr(source, "key", None)
                if option is not None and param in p:
                    pairs[option] = p[param]
        if self.plane and scope == "stack":
            pairs["stack"] = True
        if self.op.id in ("image.flip_h", "image.flip_v", "image.rotate", "image.translate"):
            pairs["stack"] = True
        if self.op.id in ("binary.skeletonize", "binary.watershed") and all(
            p.get(x.name) == x.default for x in self.op.params
        ):
            pairs = {k: v for k, v in pairs.items() if k == "stack"}
        return format_run(self.name, pairs)


def entries(ops, luts):
    from lumen.core import ij_compat as ij

    records = {}
    for key, mappings in ij.SIMPLE_MAPPINGS.items():
        if key not in ops or key in ("stacks.combine", "stacks.concatenate"):
            continue
        op = ops[key]
        for names, readers, flag in mappings:
            spec = describe(EXTRA.get(key, ""))
            for param, source in readers.items():
                if isinstance(source, str):
                    pp = next(p for p in op.params if p.name == param)
                    spec[source] = "num" if pp.type in ("int", "float") else "text"
                elif hasattr(source, "key"):
                    spec[source.key] = source.kind
            plane = flag and op.kind == "plane"
            if plane:
                spec["stack"] = "flag"
            name = next((x for x in names if x.endswith("...")), names[0])
            entry = Entry(op, name, spec, plane, readers)
            for alias in names:
                if alias != "Exact Signed Euclidean Distance Transform (3D)":
                    records[alias] = entry
    for name, (key, pattern) in {**{k: (v, "") for k, v in DIRECT.items()}, **SPECIAL}.items():
        if key not in ops:
            continue
        op = ops[key]
        spec = describe(pattern)
        plane = op.kind == "plane"
        if plane or key in ("image.flip_h", "image.flip_v"):
            spec["stack"] = "flag"
        records[name] = Entry(op, name, spec, plane)
    for lut in luts:
        if lut not in records:
            records[lut] = Entry(ops["color.lut"], lut, {}, lut=lut)
    return records


def native(op, p):
    """Eligible native adapter and settings. Unavailable settings stay in Lumen."""
    if op in RANK:
        return "fiji.rank", dict(method=RANK[op], radius=p["radius"])
    if op in EDGES:
        return "fiji.edge", dict(filter=EDGES[op])
    if op in BINARY and p["radius"] == 1 and not p["pad_edges"]:
        return "fiji.morphology", dict(operation=BINARY[op], iterations=p["iterations"], neighbors=p["count"])
    if op == "filters.gaussian" and not p["scaled_units"]:
        return "fiji.gaussian", dict(sigma_x=p["sigma"], sigma_y=p["sigma"])
    if op == "filters.gaussian3d":
        return "fiji.gaussian3d", dict(sigma_x=p["sigma_xy"], sigma_y=p["sigma_xy"], sigma_z=p["sigma_z"])
    if op == "filters.rank3d":
        return "fiji.rank3d", dict(
            method=p["filter"], radius_x=p["radius_xy"], radius_y=p["radius_xy"], radius_z=p["radius_z"]
        )
    if op == "noise.remove_outliers":
        return "fiji.outliers", dict(radius=p["radius"], threshold=p["threshold"], side=p["which"])
    if op == "filters.unsharp":
        return "fiji.unsharp", dict(sigma=p["radius"], weight=p["weight"])
    if op == "filters.tophat":
        return "fiji.top_hat", dict(
            radius=p["radius"], light=p["light_background"], background=p["dont_subtract"]
        )
    if op == "filters.convolve":
        return "fiji.kernel", dict(normalize=p["normalize"], kernel=p["kernel"])
    if op == "process.subtract_background":
        return "fiji.rolling_ball", dict(
            radius=p["radius"],
            background=p["create_background"],
            light=p["light_background"],
            paraboloid=p["method"] == "Sliding paraboloid",
            smooth=p["smooth"],
        )
    if op == "binary.watershed" and p["method"] == "ImageJ EDM/UEP" and p["tolerance"] == 0.5:
        return "fiji.watershed", {}
    if op == "binary.skeletonize" and p["method"] == "ImageJ":
        return "fiji.skeleton", {}
    if op == "binary.outline" and p["mode"] == "ImageJ (black background)":
        return "fiji.outline", {}
    if op == "threshold.local":
        return "fiji.local", dict(
            method=p["method"], radius=p["radius"], parameter1=p["parameter_1"], invert=not p["white_objects"]
        )
    if op == "stacks.z_project" and p["axis"] == "Z" and p["start"] == 1 and p["stop"] == 0:
        return "fiji.projection", dict(method=NATIVE_PROJECTIONS[PROJECTIONS.index(p["method"])])
    return None


def native_record(op, p, scope):
    stack = scope == "stack"
    if op == "fiji.gaussian":
        require(p["sigma_x"] == p["sigma_y"], "Gaussian Blur needs matching X and Y in an ImageJ recording.")
        return format_run("Gaussian Blur...", dict(sigma=p["sigma_x"], stack=stack))
    if op == "fiji.gaussian3d":
        return format_run("Gaussian Blur 3D...", dict(x=p["sigma_x"], y=p["sigma_y"], z=p["sigma_z"]))
    if op == "fiji.rank":
        require(p["method"] in RANK.values(), "Use one of Mean, Median, Minimum, Maximum or Variance.")
        return format_run(p["method"] + "...", dict(radius=p["radius"], stack=stack))
    if op == "fiji.rank3d":
        require(p["method"] in RANK.values(), "Use a supported 3D rank filter.")
        return format_run(p["method"] + " 3D...", dict(x=p["radius_x"], y=p["radius_y"], z=p["radius_z"]))
    if op == "fiji.edge":
        return format_run("Find Edges" if p["filter"] == "Find edges" else p["filter"], dict(stack=stack))
    if op == "fiji.morphology":
        return format_run("Close-" if p["operation"] == "Close" else p["operation"], dict(stack=stack))
    if op == "fiji.outliers":
        return format_run(
            "Remove Outliers...",
            dict(radius=p["radius"], threshold=p["threshold"], which=p["side"], stack=stack),
        )
    if op == "fiji.unsharp":
        return format_run("Unsharp Mask...", dict(radius=p["sigma"], mask=p["weight"], stack=stack))
    if op == "fiji.top_hat":
        return format_run(
            "Top Hat...", {"radius": p["radius"], "light": p["light"], "don't": p["background"], "stack": stack}
        )
    if op == "fiji.kernel":
        return format_run("Convolve...", dict(text1=p["kernel"], normalize=p["normalize"], stack=stack))
    if op == "fiji.rolling_ball":
        return format_run(
            "Subtract Background...",
            dict(
                rolling=p["radius"],
                light=p["light"],
                create=p["background"],
                sliding=p["paraboloid"],
                disable=not p["smooth"],
                stack=stack,
            ),
        )
    if op in ("fiji.skeleton", "fiji.outline", "fiji.watershed"):
        return format_run(
            {"fiji.skeleton": "Skeletonize", "fiji.outline": "Outline", "fiji.watershed": "Watershed"}[op],
            dict(stack=stack),
        )
    if op == "fiji.local":
        return format_run(
            "Auto Local Threshold",
            dict(
                method=p["method"],
                radius=p["radius"],
                parameter_1=p["parameter1"],
                parameter_2=p["parameter2"],
                white=not p["invert"],
                stack=stack,
            ),
        )
    if op == "fiji.projection":
        return format_run(
            "Z Project...", dict(projection=PROJECTIONS[NATIVE_PROJECTIONS.index(p["method"])], all=True)
        )
    raise ValueError("This Fiji adapter has no equivalent recorder command.")


def translate(records, ops, name, settings, prefer):
    require(isinstance(name, str) and name in records, f"Unsupported recorder command “{str(name)[:65]}”.")
    desc = records[name]
    raw = options(settings)
    params = None
    notes = []
    key = desc.op.id
    if key == "threshold.local" and "parameter_2" in raw:
        p2 = finite(raw.pop("parameter_2"), "parameter_2")
        if p2:
            require(prefer, "Select the Fiji engine to use parameter_2.")
    else:
        p2 = 0
    if key in ("filters.gaussian3d", "filters.rank3d") and prefer and "y" in raw:
        y = finite(raw.pop("y"), "Y radius")
    else:
        y = None
    step = desc.translate(raw)
    if prefer:
        target = native(key, desc.op.coerce_params(step["params"]))
        if target:
            new_key, params = target
            if y is not None:
                params["sigma_y" if key == "filters.gaussian3d" else "radius_y"] = y
            if p2:
                params["parameter2"] = p2
            step.update(op=new_key, params=checks(ops[new_key], params))
    if key in ("image.flip_h", "image.flip_v", "image.rotate", "image.translate") and "stack" not in raw:
        notes.append(
            "Geometric transforms apply to the entire stack. Extract a plane first to transform just that plane."
        )
    if key == "stacks.z_project" and "all" not in raw:
        notes.append("Z projection produces one projection per time point.")
    if key in NOISE:
        notes.append("Noise is reproducible in Cellfolio. ImageJ will generate a new random sample.")
    if key.startswith("overlay.") and key.endswith("_bar") and "overlay" not in raw:
        notes.append("The bar stays editable in the display overlay.")
    return step, notes
