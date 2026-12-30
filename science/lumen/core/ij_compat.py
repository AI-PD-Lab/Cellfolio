"""ImageJ recorder option readers from Lumen, for the Cellfolio recipe translator."""
from __future__ import annotations
import re
from typing import Any
from .registry import REGISTRY

SIMPLE_MAPPINGS = {}
def simple(*names, lumen, params=None, notes='', stack_flag=True):
    SIMPLE_MAPPINGS.setdefault(lumen, []).append((tuple(names), dict(params or {}), stack_flag))

class Options(dict):
    """Parsed ImageJ option string. Values are the raw option text (str) or True for bare flags – like ImageJ's
    Macro.getValue(), text is never re-typed (``title=007`` stays "007"); use num()/rng()/flag()/str() to interpret."""

    def flag(self, key: str) -> bool:
        return bool(self.get(key, False)) if not isinstance(self.get(key), str) else True

    def num(self, key: str, default: float = 0.0) -> float:
        """Parse the value as a number on demand (int for integer literals, like the old typed parser)."""
        v = self.get(key)
        if isinstance(v, bool) or v is None:
            return default
        if isinstance(v, (int, float)):
            return v
        s = str(v).strip()
        try:
            return int(s) if re.fullmatch(r"[-+]?\d+", s) else float(s)
        except ValueError:
            return default

    def str(self, key: str, default: str = "") -> str:  # noqa: A003
        v = self.get(key)
        if v is None or v is True:
            return default
        return str(v)

    def rng(self, key: str, default: tuple[float, float] = (0.0, 0.0)) -> tuple[float, float]:
        """'20-Infinity' → (20, inf); '0.50-1.00' → (0.5, 1.0)."""
        v = self.get(key)
        if v is None or v is True:
            return default
        if isinstance(v, (int, float)):
            return float(v), default[1]
        parts = re.split(r"(?<=[\d.yY])\s*-\s*", str(v).strip(), maxsplit=1)
        try:
            lo = float(parts[0])
            hi = float("inf") if len(parts) < 2 or parts[1].lower().startswith("inf") else float(parts[1])
            return lo, hi
        except ValueError:
            return default

def _color_hex(name: Any, default: str = "#ffff00") -> str:
    from .overlay_render import parse_color
    if name is None or name is True:
        return default
    r, g, b = parse_color(name, None) or (None, None, None)
    if r is None:
        return default
    return f"#{r:02x}{g:02x}{b:02x}"

def _collect_params(o: Options, params: dict[str, Any] | None) -> dict[str, Any]:
    """Op params from an option string: `params` maps op param → option key, a callable(o) or a constant (wrapped in `const`)."""
    p: dict[str, Any] = {}
    for k, src in (params or {}).items():
        if isinstance(src, const):
            p[k] = src.value
        elif callable(src):
            v = src(o)
            if v is not None:
                p[k] = v
        elif src in o:
            p[k] = o[src]
    return p

class const:
    def __init__(self, value: Any) -> None:
        self.value = value

def _keyed(fn, key: str, kind: str):
    # the option key and kind are kept on the reader so the recorder → ImageJ-macro export (ij_export.py) can invert it
    fn.key = key
    fn.kind = kind
    return fn

def flag(key: str):
    return _keyed(lambda o: o.flag(key), key, "flag")

def num(key: str, default: float | None = None):
    return _keyed(lambda o: (o.num(key, default) if (key in o or default is not None) else None), key, "num")

def text(key: str, default: str | None = None):
    return _keyed(lambda o: (o.str(key, default) if (key in o or default is not None) else None), key, "text")

def _gauss_sigma(o: Options) -> float:
    # ImageJ GaussianBlur.showDialog: legacy macros pass radius=, converted as sigma = radius / 2.5
    if "sigma" not in o and "radius" in o:
        return o.num("radius", 5.0) / 2.5
    return o.num("sigma", 2.0)

simple("Gaussian Blur...", lumen="filters.gaussian", params={"sigma": _keyed(_gauss_sigma, "sigma", "num"), "scaled_units": flag("scaled")}, notes="sigma (or legacy radius/2.5) → sigma; 'scaled' → sigma in calibrated units; 'stack' → all planes")

simple("Median...", lumen="filters.median", params={"radius": num("radius", 2.0)})

simple("Mean...", lumen="filters.mean", params={"radius": num("radius", 2.0)})

simple("Minimum...", lumen="filters.minimum", params={"radius": num("radius", 2.0)})

simple("Maximum...", lumen="filters.maximum", params={"radius": num("radius", 2.0)})

simple("Variance...", lumen="filters.variance", params={"radius": num("radius", 2.0)})

simple("Unsharp Mask...", lumen="filters.unsharp", params={"radius": num("radius", 1.0), "weight": num("mask", 0.6)}, notes="radius → radius, mask → weight")

simple("Convolve...", lumen="filters.convolve", params={"kernel": text("text1", ""), "normalize": flag("normalize")}, notes="text1 → kernel")

simple("Top Hat...", lumen="filters.tophat", params={"radius": num("radius", 15.0), "light_background": flag("light"), "dont_subtract": flag("don't")})

simple("Gaussian Blur 3D...", lumen="filters.gaussian3d", params={"sigma_xy": num("x", 2.0), "sigma_z": num("z", 1.0)}, stack_flag=False)

for _n, _f in (("Median 3D...", "Median"), ("Mean 3D...", "Mean"), ("Minimum 3D...", "Minimum"), ("Maximum 3D...", "Maximum"), ("Variance 3D...", "Variance")):
    simple(_n, lumen="filters.rank3d", params={"filter": const(_f), "radius_xy": num("x", 2.0), "radius_z": num("z", 1.0)}, stack_flag=False, notes="x → radius_xy, z → radius_z")

simple("Smooth", lumen="process.smooth")

simple("Sharpen", lumen="process.sharpen")

simple("Find Edges", lumen="process.find_edges")

simple("Enhance Contrast", "Enhance Contrast...", lumen="process.enhance_contrast",
       params={"saturated": num("saturated", 0.35), "normalize": lambda o: o.flag("normalize") or (o.flag("process_all") and not o.flag("equalize")),
               "equalize": flag("equalize"), "process_all": flag("process_all"), "use_stack_histogram": flag("use")}, stack_flag=False,
       notes="saturated normalize equalize process_all use; ImageJ's ContrastEnhancer normalizes every slice when 'process_all' is given without 'equalize'")

simple("Enhance Local Contrast (CLAHE)", "CLAHE", lumen="process.clahe",
       params={"block_size": num("blocksize", 127), "bins": num("histogram", 256), "clip_limit": lambda o: min(0.2, o.num("maximum", 3.0) / 100.0)}, notes="blocksize, histogram, maximum/100 → clip_limit")

simple("Subtract Background...", lumen="process.subtract_background",
       params={"radius": num("rolling", 50.0), "light_background": flag("light"), "create_background": flag("create"), "smooth": lambda o: not o.flag("disable"),
               "method": lambda o: "Sliding paraboloid" if o.flag("sliding") else "Rolling ball"}, notes="rolling → radius; light; create; sliding → Sliding paraboloid; disable → no smoothing")

simple("Bandpass Filter...", lumen="process.fft_bandpass",
       params={"large": num("filter_large", 40.0), "small": num("filter_small", 3.0), "suppress": text("suppress", "None"), "tolerance": num("tolerance", 5.0),
               "autoscale": flag("autoscale"), "saturate": flag("saturate")})

simple("FFT", lumen="process.fft", stack_flag=False)

simple("Add Noise", lumen="noise.add")

simple("Add Specified Noise...", lumen="noise.add_specified", params={"sd": num("standard", 25.0)}, notes="standard → sd")

simple("Salt and Pepper", lumen="noise.salt_pepper", params={"percent": num("percent", 2.5)})

simple("Despeckle", lumen="noise.despeckle")

simple("Remove Outliers...", lumen="noise.remove_outliers", params={"radius": num("radius", 2.0), "threshold": num("threshold", 50.0), "which": text("which", "Bright")})

simple("Remove NaNs...", lumen="noise.remove_nans", params={"radius": num("radius", 2.0)})

for _dir in ("North", "Northeast", "East", "Southeast", "South", "Southwest", "West", "Northwest"):
    simple(_dir, lumen="process.shadows", params={"direction": const(_dir)}, notes="Process ▸ Shadows")

simple("Macro...", lumen="math.macro", params={"code": text("code", "v=v")}, notes="Process ▸ Math ▸ Macro: code=[v=v+50*sin(d/10)] with v x y z w h a d (ImageJ's pixel-wise macro); 'stack' → all planes")

simple("Fill", lumen="edit.fill")

simple("Clear", lumen="edit.clear")

simple("Clear Outside", lumen="edit.clear_outside")

simple("Crop", lumen="image.crop", stack_flag=False)

simple("Rotate 90 Degrees Right", lumen="image.rotate90", params={"direction": const("Right")}, stack_flag=False)

simple("Rotate 90 Degrees Left", lumen="image.rotate90", params={"direction": const("Left")}, stack_flag=False)

_SETUP_DIALOG = "'stack' → every plane, otherwise only the current plane (IJ.setupDialog)"

simple("Flip Z", lumen="image.flip_z", stack_flag=False)

simple("Canvas Size...", lumen="image.canvas_size", params={"width": num("width"), "height": num("height"), "position": text("position", "Center"), "zero_fill": flag("zero")}, stack_flag=False)

simple("Bin...", lumen="image.bin", params={"x": num("x", 2), "y": num("y", 2), "z": num("z", 1), "method": lambda o: o.str("bin", "average").capitalize()}, stack_flag=False)

simple("Rename...", lumen="image.rename", params={"title": text("title", "")}, stack_flag=False)

simple("Coordinates...", lumen="adjust.coordinates", params={"origin_x": num("left", 0.0), "origin_y": num("top", 0.0)}, stack_flag=False)

simple("Bleach Correction", lumen="adjust.bleach_correction", params={"method": text("correction", "Simple Ratio"), "background": num("background", 0)},
       notes="Image ▸ Adjust ▸ Bleach Correction (Miura's CorrectBleach): correction=[Simple Ratio|Exponential Fit|Histogram Matching] background=0")

simple("RGB Stack", lumen="type.rgb_stack", stack_flag=False)

simple("HSB Stack", lumen="type.hsb_stack", stack_flag=False)

simple("Lab Stack", lumen="type.lab_stack", stack_flag=False)

simple("Split Channels", lumen="color.split", stack_flag=False)

simple("Arrange Channels...", lumen="color.arrange", params={"order": lambda o: ",".join(ch for ch in o.str("new", "") if ch.isdigit())}, stack_flag=False)

simple("Invert LUT", lumen="color.invert_lut", stack_flag=False)

simple("Fill Holes", lumen="binary.fill_holes")

simple("Skeletonize", lumen="binary.skeletonize", params={"method": text("method")}, notes="ImageJ's lookup-table thinning; method=[Zhang-Suen|Lee|Thin (Guo-Hall)|Medial axis] is a Lumen extension")

simple("Watershed", lumen="binary.watershed", params={"method": text("method"), "tolerance": num("tolerance")}, notes="ImageJ's EDM/UEP watershed; method=[Distance transform (h-maxima)] / tolerance= are Lumen extensions")

def _local_threshold_method(o: Options) -> str:
    spec = REGISTRY.get("threshold.local")
    choices = next(p.choices for p in spec.params if p.name == "method")
    m = o.str("method", "Sauvola")
    low = {c.lower(): c for c in choices}
    return low.get(m.lower().replace("midgray", "midgrey"), m)

simple("Auto Local Threshold", lumen="threshold.local", params={"method": _local_threshold_method, "radius": num("radius", 15), "parameter_1": num("parameter_1", 0.0), "white_objects": flag("white")},
       notes="Fiji: method=Bernsen|Contrast|Mean|Median|MidGrey|Niblack|Otsu|Phansalkar|Sauvola radius= parameter_1= white (parameter_2 is ignored)")

simple("Grouped Z Project...", lumen="stacks.grouped_z_project", params={"method": text("projection", "Max Intensity"), "group_size": num("group", 2)}, stack_flag=False)

simple("Reverse", lumen="stacks.reverse", stack_flag=False)

simple("Delete Slice", lumen="stacks.delete_slice", params={"axis": lambda o: {"channel": "C", "frame": "T"}.get(o.str("delete", "slice"), "Z")}, stack_flag=False)

simple("Make Montage...", lumen="stacks.montage", params={"columns": num("columns", 0), "rows": num("rows", 0), "scale": num("scale", 1.0), "border": num("border", 0)}, stack_flag=False,
       notes="first/last/increment/label are ignored")

simple("Stack to Images", lumen="stacks.to_images", stack_flag=False)

simple("Images to Stack", lumen="stacks.images_to_stack", params={"title": text("name", "Stack"), "name_filter": text("title", "")}, stack_flag=False)

simple("Concatenate...", lumen="stacks.concatenate", params={"image1": text("image1"), "image2": text("image2"), "title": text("title", "Concatenated")}, stack_flag=False, notes="image3+ are ignored")

simple("Stack to Hyperstack...", lumen="stacks.to_hyperstack", params={"channels": num("channels", 1), "slices": num("slices", 1), "frames": num("frames", 1), "order": lambda o: o.str("order", "xyczt").split("(")[0]}, stack_flag=False)

simple("Plot Z-axis Profile", lumen="stacks.z_profile", stack_flag=False)

simple("Reduce...", lumen="stacks.reduce", params={"factor": num("reduction", 2)}, stack_flag=False)

simple("3D Project...", lumen="stacks.project3d", params={"method": text("projection", "Brightest Point"), "axis": text("axis", "Y-Axis"), "angle_step": num("rotation", 10), "total_rotation": num("total", 360),
                                                            "initial_angle": num("initial", 0), "lower_threshold": num("lower", 1), "upper_threshold": num("upper", 255), "depth_cueing": num("surface", 0),
                                                            "interpolate": flag("interpolate")}, stack_flag=False)

simple("Orthogonal Views", lumen="stacks.orthogonal_views", stack_flag=False)

simple("Combine...", lumen="stacks.combine", params={"image1": text("stack1"), "image2": text("stack2"), "vertical": flag("combine")}, stack_flag=False)

simple("Straighten...", lumen="stacks.straighten", params={"line_width": num("line", 20), "all_planes": flag("process")}, stack_flag=False)

simple("Select All", lumen="selection.all", stack_flag=False)

simple("Select None", lumen="selection.none", stack_flag=False)

simple("Convex Hull", lumen="selection.convex_hull", stack_flag=False)

simple("Fit Ellipse", lumen="selection.fit_ellipse", stack_flag=False)

simple("To Bounding Box", lumen="selection.bounding_box", stack_flag=False)

simple("Rotate...", lumen="selection.rotate", params={"angle": num("angle", 15.0)}, stack_flag=False, notes="Edit ▸ Selection ▸ Rotate (no trailing space); falls back to Image ▸ Rotate without a selection")

simple("Scale... ", lumen="selection.scale", params={"x_scale": num("x", 1.5), "y_scale": num("y", 1.5), "centered": flag("centered")}, stack_flag=False, notes="Edit ▸ Selection ▸ Scale (trailing space)")

simple("Interpolate", lumen="selection.interpolate", params={"interval": num("interval", 1.0), "smooth": flag("smooth"), "adjust": flag("adjust")}, stack_flag=False,
       notes="interval smooth adjust (ImageJ's macro default interval is 1)")

simple("Line Width...", lumen="selection.line_width", params={"width": num("line", 1)}, stack_flag=False)

simple("Create Mask", lumen="selection.create_mask", stack_flag=False)

simple("Create Selection", lumen="selection.create", stack_flag=False)

simple("Make Inverse", lumen="selection.inverse", stack_flag=False)

simple("Line to Area", lumen="selection.line_to_area", stack_flag=False)

simple("Area to Line", lumen="selection.area_to_line", stack_flag=False)

simple("Flatten", lumen="overlay.flatten", stack_flag=False)

simple("Remove Overlay", lumen="overlay.remove", stack_flag=False)

simple("From ROI Manager", lumen="overlay.from_manager", stack_flag=False)

simple("To ROI Manager", lumen="overlay.to_roi_manager", stack_flag=False)

simple("List Elements", lumen="overlay.list", stack_flag=False)

simple("Scale Bar...", lumen="overlay.scale_bar", params={"length": num("width", 0), "thickness": lambda o: o.num("height", o.num("thickness", 6)), "font_size": num("font", 14),
                                                          "position": text("location", "Lower Right"), "color": lambda o: _color_hex(o.get("color"), "#ffffff"), "show_label": lambda o: not o.flag("hide")}, stack_flag=False)

simple("Calibration Bar...", lumen="overlay.calibration_bar", params={"position": text("location", "Upper Right"), "ticks": num("number", 5), "decimals": num("decimal", 0), "font_size": num("font", 12),
                                                                      "color": lambda o: _color_hex(o.get("label"), "#ffffff")}, stack_flag=False)

simple("Burn In Overlay", lumen="overlay.burn_in", stack_flag=False)

simple("Measure", lumen="analyze.measure", stack_flag=False)

simple("Clear Results", lumen="analyze.clear_results", stack_flag=False)

simple("Summarize", lumen="analyze.summarize", stack_flag=False)

simple("Plot Profile", lumen="analyze.plot_profile", stack_flag=False)

simple("Distribution...", lumen="analyze.distribution", params={"column": text("parameter", "Area"), "bins": num("or", 20)}, stack_flag=False)

simple("Find Maxima...", lumen="analyze.find_maxima", params={"prominence": lambda o: o.num("prominence", o.num("noise", 10.0)), "output": text("output", "Point Selection"), "exclude_edges": flag("exclude"),
                                                             "light_background": flag("light"), "strict": flag("strict"), "above_lower_threshold": flag("above")}, stack_flag=False)

simple("Curve Fitting...", lumen="analyze.curve_fit", params={"function": text("fit", "Straight Line")}, stack_flag=False)

simple("Fractal Box Count...", lumen="analyze.fractal_box_count", params={"box_sizes": text("box", "2,3,4,6,8,12,16,32,64")}, stack_flag=False)

simple("Surface Plot...", lumen="analyze.surface_plot", params={"smoothing": lambda o: 1.0 if o.flag("smooth") else 0.0, "wireframe": flag("wireframe"), "invert": flag("invert")}, stack_flag=False)

simple("Label", lumen="analyze.label", stack_flag=False)

simple("Multi Measure", lumen="analyze.multi_measure", params={"one_row_per_slice": lambda o: o.flag("one")}, stack_flag=False)

simple("Angle", lumen="analyze.angle", stack_flag=False)

simple("Gel Analyzer", lumen="analyze.gel_lanes", stack_flag=False, notes="Lumen's one-step gel analysis: lanes = rectangles in the ROI Manager")

def _calibrate_function(o: Options) -> str:
    choices = next(p.choices for p in REGISTRY.get("analyze.calibrate").params if p.name == "function")
    f = o.str("function", "Straight Line")
    low = {c.lower(): c for c in choices}
    return low.get(f.lower(), f)

simple("Calibrate...", lumen="analyze.calibrate", params={"function": _calibrate_function, "unit": text("unit", "OD"), "pixel_values": text("text1", ""), "standards": text("text2", "")}, stack_flag=False,
       notes="function=[None|Straight Line|2nd Degree Polynomial|3rd Degree Polynomial|Exponential|Exponential with Offset|Exponential Recovery|Power|Log|Rodbard|Rodbard (NIH Image)|Gamma Variate|Chapman-Richards|Uncalibrated OD] unit= text1=[pixel values] text2=[standards]")

simple("Close", lumen="file.close", stack_flag=False)

simple("Close All", lumen="file.close_all", stack_flag=False)

simple("Revert", lumen="file.revert", stack_flag=False)

simple("Cut", lumen="edit.cut", stack_flag=False, notes="all channels of the current plane; the selection is cleared to the background value")

simple("Copy", lumen="edit.copy", stack_flag=False, notes="internal clipboard")

simple("Paste", lumen="edit.paste_with_mode", params={"mode": const("Current setting")}, stack_flag=False, notes="at the selection or centred; honours the Paste Control transfer mode (setPasteMode)")

simple("Internal Clipboard", lumen="file.new_from_clipboard", stack_flag=False, notes="File ▸ New ▸ Internal Clipboard: the pixels copied with Copy / Cut become a new image")

simple("Fit Circle", lumen="selection.fit_circle", stack_flag=False, notes="Edit ▸ Selection ▸ Fit Circle (no options)")

simple("Fit Rectangle", lumen="selection.fit_rectangle", stack_flag=False, notes="Edit ▸ Selection ▸ Fit Rectangle: minimum-area rotated rectangle")

simple("Select Bounding Box", "Select Bounding Box (guess background color)", lumen="selection.select_bounding_box", stack_flag=False, notes="Fiji Edit ▸ Selection ▸ Select Bounding Box; the background is guessed from the image border")

simple("Open Next", lumen="file.open_next", params={"close_current": const(True)}, stack_flag=False, notes="File ▸ Open Next: the next image file of the current image's folder replaces it")

simple("Auto Crop", "Auto Crop (guess background color)", lumen="image.auto_crop", stack_flag=False, notes="Fiji Image ▸ Crop ▸ Auto Crop: trims to the bounding box of everything that differs from the border colour")

simple("Show LUT", lumen="color.show_lut", stack_flag=False, notes="Image ▸ Color ▸ Show LUT (no options)")

simple("Display LUTs", lumen="color.display_luts", stack_flag=False, notes="Image ▸ Color ▸ Display LUTs (no options)")

simple("Montage to Stack...", lumen="stacks.montage_to_stack", params={"columns": lambda o: int(o.num("columns", o.num("images_per_row", 2))), "rows": lambda o: int(o.num("rows", o.num("images_per_column", 2))),
                                                                       "border": num("border", 0)}, stack_flag=False, notes="Image ▸ Stacks ▸ Tools ▸ Montage to Stack: columns= rows= (ImageJ's StackMaker: images_per_row= images_per_column=) border=")

simple("Remove Slice Labels", lumen="stacks.remove_slice_labels", stack_flag=False, notes="Image ▸ Stacks ▸ Tools ▸ Remove Slice Labels")

simple("Set Label...", lumen="stacks.set_slice_label", params={"label": text("label", "")}, stack_flag=False, notes="Image ▸ Stacks ▸ Tools ▸ Set Label: label= → the current plane's label")

simple("Statistics", lumen="stacks.statistics", stack_flag=False, notes="Image ▸ Stacks ▸ Statistics: whole-stack voxel statistics (table 'Stack Statistics' + Results row)")

simple("Make Subset...", lumen="stacks.make_subset", params={"channels": text("channels", ""), "slices": text("slices", ""), "frames": text("frames", "")}, stack_flag=False,
       notes="ImageJ SubHyperstackMaker: channels=1-2 slices=1-5-2 frames=1,3 (all ranges apply together)")

simple("Image to Results", lumen="image.to_results", stack_flag=False, notes="Image ▸ Transform ▸ Image to Results: pixel values of the current plane (or selection bounds) → Results")

simple("Results to Image", lumen="image.from_results", stack_flag=False, notes="Image ▸ Transform ▸ Results to Image: numeric Results columns → 32-bit image")

simple("Dither", lumen="binary.dither", notes="Floyd–Steinberg dithering of the current plane ('stack' → all planes)")

simple("Show Circular Masks", lumen="filters.show_circular_masks", stack_flag=False, notes="Process ▸ Filters ▸ Show Circular Masks (no options)")

simple("Normalize Local Contrast", lumen="filters.normalize_local_contrast", params={"block_radius_x": num("block_radius_x", 40), "block_radius_y": num("block_radius_y", 40), "standard_deviations": num("standard_deviations", 3.0),
                                                                                   "center": flag("center"), "stretch": flag("stretch")}, notes="Fiji Process ▸ Filters: block_radius_x= block_radius_y= standard_deviations= center stretch stack")

simple("ROF Denoise", lumen="filters.rof_denoise", params={"theta": num("theta", 25.0)}, notes="Fiji Process ▸ Filters ▸ ROF Denoise: theta=")

simple("Retinex", lumen="process.retinex", params={"level": text("level", "Uniform"), "scale": num("scale", 240.0), "scale_division": num("scale_division", 3), "dynamic": num("dynamic", 1.2)}, stack_flag=False,
       notes="Fiji Process ▸ Retinex: level=Uniform|Low|High scale= scale_division= dynamic=")

simple("Shape Index Map", lumen="filters.shape_index", params={"sigma": lambda o: o.num("sigma", o.num("gaussian", o.num("radius", 2.0)))}, notes="Fiji Process ▸ Shape Index Map: sigma= (gaussian= / radius= accepted)")

simple("Exact Euclidean Distance Transform (3D)", "Exact Signed Euclidean Distance Transform (3D)", lumen="binary.distance_map_3d", stack_flag=False,
       notes="Fiji Process ▸ Binary: 3-D EDT (32-bit, calibrated); the signed variant is approximated by the unsigned transform")

simple("Redisplay Power Spectrum", lumen="process.fft_redisplay_power_spectrum", stack_flag=False, notes="Process ▸ FFT ▸ Redisplay Power Spectrum (no options)")

simple("Inverse FFT", lumen="process.inverse_fft", params={"output": lambda o: "32-bit" if o.flag("32-bit") else "Original type"}, stack_flag=False,
       notes="Process ▸ FFT ▸ Inverse FFT of a power-spectrum image (black / white painted regions filter); '32-bit' keeps a float result (Lumen)")

simple("Swap Quadrants", lumen="process.fft_swap_quadrants", notes="Process ▸ FFT ▸ Swap Quadrants ('stack' → all planes)")

simple("Analyze Line Graph", lumen="analyze.line_graph", stack_flag=False, notes="Analyze ▸ Tools ▸ Analyze Line Graph (no options); a rectangle selection limits the plot area")

simple("About Plugins", "About Plugins...", lumen="help.about_plugins", stack_flag=False, notes="Help ▸ About Plugins: table of the loaded command modules")

simple("Fit Circle to Image", lumen="selection.fit_circle_to_image", params={"method": "method"}, stack_flag=False,
       notes="Edit ▸ Selection ▸ Fit Circle to Image: circle through the thresholded / non-zero pixels (method= optional)")

simple("Points from Mask", lumen="selection.points_from_mask", params={"step": "step", "max_points": "max_points"}, stack_flag=False,
       notes="Edit ▸ Selection ▸ Points from Mask: step= max_points= → multi-point selection of the mask pixels")

simple("Linear Gradient", lumen="edit.linear_gradient", params={"angle": "angle"}, stack_flag=False, notes="Image ▸ Drawing ▸ Linear Gradient: angle= (foreground → background colour)")

simple("Radial Gradient", lumen="edit.radial_gradient", params={"radius": "radius"}, stack_flag=False, notes="Image ▸ Drawing ▸ Radial Gradient: radius= (0 = to the corners)")

simple("Kill Borders", lumen="morpho.kill_borders", notes="MorphoLibJ Binary Images ▸ Kill Borders (stack → every plane)")

simple("Fill Holes (Binary/Gray)", lumen="morpho.fill_holes", notes="MorphoLibJ Binary Images ▸ Fill Holes (Binary/Gray): grayscale hole filling by reconstruction")

simple("Area Opening", lumen="morpho.area_opening", params={"min_area": "pixel"}, notes="MorphoLibJ Binary Images ▸ Area Opening: pixel= (minimum area)")

simple("Directional Filtering", lumen="morpho.directional_filter", params={"type": "type", "operation": "operation", "line_length": "line", "n_directions": "direction"},
       notes="MorphoLibJ Filters ▸ Directional Filtering: type=Max|Min operation=[Opening|Closing|Erosion|Dilation|Mean|Median] line= (length) direction= (number of directions)")

simple("Label Size Opening", lumen="morpho.label_size_opening", params={"min_size": "min_size"}, notes="MorphoLibJ Labels ▸ Label Size Opening: min_size= (pixels / voxels)")
