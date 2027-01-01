"""Convert reviewed ImageJ recording statements to and from nonexecuting recipes."""

from __future__ import annotations

import json
from functools import lru_cache

from core import clean, finite, integer, require
import images
from ijm_reader import Reader, stringify
from ijm_frame import Frame, apply_setting
from ijm_inputs import Inputs
from ijm_pixels import Pixels
from ijm_map import entries, checks, quoted, native_record, translate, format_run, NOISE, native

EXAMPLES = [
    dict(
        name="Count bright objects",
        text="""// Starting with bright objects on a dark background
run("Gaussian Blur...", "sigma=1.5 stack");
setAutoThreshold("Otsu dark");
setOption("BlackBackground", true);
run("Convert to Mask");
run("Watershed", "stack");
run("Analyze Particles...", "size=12-Infinity circularity=0.1-1.0 show=Nothing display clear add summarize stack");""",
    ),
    dict(
        name="Measure a row of regions",
        text="""// Each window becomes an editable measurement
for (i=0; i<4; i++) {
    makeRectangle(20 + i*30, 40, 24, 40);
    run("Measure");
}
run("Select None");""",
    ),
    dict(
        name="Background and contrast",
        text="""radius = 32;
run("Subtract Background...", "rolling=&radius sliding stack");
run("Median...", "radius=1 stack");
run("Enhance Contrast...", "saturated=0.35 normalize process_all");""",
    ),
    dict(
        name="Intensity profile",
        text="""makeLine(10, 40, 120, 40, 3);
run("Plot Profile");""",
    ),
    dict(
        name="Maximum projection",
        text="""// Requires a Z series
run("Z Project...", "projection=[Max Intensity] all");
run("Fire");
run("Measure");""",
    ),
]
BOUND_EXAMPLES = [
    dict(
        name="Adjustable measurement rows",
        text="""macro "Measure a row" {
    Dialog.create("Regions");
    Dialog.addSlider("Window count", 1, 12, 4);
    Dialog.addChoice("Shape", newArray("Oval", "Rectangle"));
    Dialog.addCheckbox("Keep regions", true);
    Dialog.show();
    n = round(Dialog.getNumber());
    shape = Dialog.getChoice();
    keep = Dialog.getCheckbox();

    getDimensions(w, h, c, z, t);
    size = maxOf(1, floor(minOf(w/n, h) * 0.8));
    for (i=0; i<n; i++) {
        x = floor((i+0.5)*w/n-size/2);
        y = floor((h-size)/2);
        if (shape=="Oval") {
            makeOval(x, y, size, size);
        } else {
            makeRectangle(x, y, size, size);
        }
        if (keep) { roiManager("Add"); }
        run("Measure");
    }
    run("Select None");
}

macro "Measure every nth plane" {
    stride = getNumber("Plane spacing", 2);
    for (i=1; i<=nSlices; i+=stride) {
        setSlice(i);
        run("Measure");
    }
}""",
    ),
    dict(
        name="Fit regions to the image",
        text="""// Fit four equal windows to the open image
getDimensions(w, h, channels, slices, frames);
side = maxOf(1, floor(minOf(w/5, h/3)));
for (i=0; i<4; i++) {
    x = floor((i+0.5)*w/4 - side/2);
    makeRectangle(x, floor((h-side)/2), side, side);
    run("Measure");
}
run("Select None");""",
    ),
    dict(
        name="Calibrated center",
        text="""// Center a 12-unit region on the source
getPixelSize(unit, pw, ph);
w = minOf(getWidth(), 12/pw);
h = minOf(getHeight(), 12/ph);
makeOval((getWidth()-w)/2, (getHeight()-h)/2, w, h);
run("Measure");""",
    ),
    dict(
        name="Every other plane",
        text="""// Up to 16 planes in C, Z, T order
for (i=1; i<=minOf(nSlices, 32); i+=2) {
  setSlice(i);
  run("Measure");
}""",
    ),
    dict(
        name="Columns inside a selection",
        text="""// Split the active bounds into equal columns. Without a selection use the image.
Dialog.create("Measure inside the selection");
Dialog.addSlider("Columns", 1, 10, 3);
Dialog.addCheckbox("Keep regions", true);
Dialog.show();
cols = round(Dialog.getNumber());
keep = Dialog.getCheckbox();

getSelectionBounds(left,top,w,h);
gap = floor(0.06 * minOf(w/cols,h));
step = floor(w/cols);
makeRectangle(left+gap,top+gap,step-2*gap,h-2*gap);
for (i=0;i<cols;i++) {
    if (i>0) { Roi.translate(step,0); }
    Roi.setName("Column "+(i+1));
    if (keep) { roiManager("Add"); }
    run("Measure");
}
run("Select None");""",
    ),
]
PIXEL_EXAMPLES = [
    dict(
        name="Highlight bright pixels",
        text="""// Choose a threshold from the selected pixels on each image.
Dialog.create("Highlight bright pixels");
Dialog.addSlider("Above mean (SD)", 0, 3, 1);
Dialog.addCheckbox("Smooth first", false);
Dialog.show();
factor = Dialog.getNumber();
smooth = Dialog.getCheckbox();

if (smooth) { run("Gaussian Blur...", "sigma=1"); }
getRawStatistics(n, mean, low, high, sd);
cutoff = minOf(high, mean + factor * sd);
setThreshold(cutoff, high);
getThreshold(lower, upper);
run("Convert to Mask");
run("Measure");""",
    ),
    dict(
        name="Compare two strips",
        text="""// Measure two strips. Center the display range on their means.
getSelectionBounds(left,top,w,h);
width = floor(w/4);
makeRectangle(left,top,width,h);
run("Measure");
Roi.translate(w-width,0);
run("Measure");
a = getResult("Mean", nResults-2);
b = getResult("Mean", nResults-1);
mid = (a+b)/2;
span = maxOf(1,abs(b-a));
setMinAndMax(mid-span,mid+span);
run("Select None");""",
    ),
]

REGION_EXAMPLES = [
    dict(name="Follow named regions",text="""// Save named windows and follow the same image coordinates through the stack.
Dialog.create("Measure a region series");
Dialog.addSlider("Windows", 1, 8, 3);
Dialog.addCheckbox("One row per plane", false);
Dialog.show();
count = round(Dialog.getNumber());
wide = Dialog.getCheckbox();

roiManager("Reset");
getSelectionBounds(left,top,w,h);
stride = floor(w/count);
gap = floor(minOf(stride,h)/8);
for (i=0;i<count;i++) {
    makeRectangle(left+stride*i+gap,top+gap,stride-2*gap,h-2*gap);
    Roi.setName("Window "+(i+1));
    roiManager("Add");
}
RoiManager.setPosition(0,0,0);
roiManager("Show All with labels");
if (wide) {
    roiManager("Multi Measure");
} else {
    roiManager("Multi-measure one");
}
run("Select None");"""),
    dict(name="Review detected objects",text="""// Find bright objects and identify the first few in scan order.
Dialog.create("Review detected objects");
Dialog.addSlider("First objects", 1, 8, 3);
Dialog.addSlider("Minimum area", 0, 100, 20);
Dialog.show();
count = round(Dialog.getNumber());
area = Dialog.getNumber();

roiManager("Reset");
getRawStatistics(pixels, mean, low, high);
if (high>low) {
    setAutoThreshold("Otsu dark");
    run("Analyze Particles...", "size="+area+"-Infinity show=Nothing add clear");
    n = roiManager("Count");
    if (n>0) {
        limit = minOf(n,count);
        for (i=0;i<limit;i++) {
            roiManager("Select",i);
            roiManager("Rename","Spot "+(i+1));
            RoiManager.setGroup(1);
        }
        roiManager("Deselect");
        roiManager("Show All with labels");
        first = getResult("Mean",0);
        run("Select None");
    }
}""")
]

TABLE_EXAMPLES = [
    dict(name="Rank four windows", text="""// Measure four windows inside the current selection.
// Add their values to Measurements and sort a separate summary.
getSelectionBounds(left,top,w,h);
first = nResults;
for (i=0; i<4; i++) {
    width = floor(w/4);
    makeRectangle(left+i*width,top,width,h);
    run("Measure");
    setResult("Label",first+i,"Window "+(i+1));
}
updateResults();

Table.create("Window signals");
for (i=0; i<4; i++) {
    Table.set("Window",i,getResultLabel(first+i));
    Table.set("Signal",i,getResult("Mean",first+i));
}
Table.sort("Signal");
Table.update;
run("Select None");"""),
    dict(name="Calculate signal totals", text="""// Preserve the original table while sorting a summary.
run("Measure");
signal = Table.getColumn("Mean", "Results");
area = Table.getColumn("Area", "Results");
total = newArray(signal.length);
for (i=0; i<signal.length; i++) {
    total[i] = signal[i]*area[i];
}
Table.create("Signal totals");
Table.setColumn("Mean",signal);
Table.setColumn("Area",area);
Table.setColumn("Integrated",total);
Table.sort("Integrated");
Table.update;"""),
]

OVERLAY_EXAMPLES = [
    dict(name="Label and measure two fields", text="""// Name two sampling windows. Only the displayed image gets labels.
// Replace the annotation list and Measurements for this input.
Overlay.clear;
getDimensions(w,h,c,z,t);
width=floor(w/4);
height=floor(h/3);
for (i=0;i<2;i++) {
    makeRectangle(floor(w/8)+i*floor(w/2),floor(h/3),width,height);
    Roi.setName("Field "+(i+1));
    if (i==0) {
        Overlay.addSelection("45dfcc",2);
    } else {
        Overlay.addSelection("ffd36b",2);
    }
}
Overlay.drawLabels(true);
Overlay.useNamesAsLabels(true);
Overlay.setLabelColor("white");
Overlay.setLabelFontSize(14,"bold back");
Overlay.show;
Overlay.measure;"""),
    dict(name="Attach a caption to an outline", text="""// Position a leader and caption from the bounds of a drawing.
// Replace the annotations without modifying the source pixels.
Overlay.clear;
getDimensions(w,h,c,z,t);
setLineWidth(2);
setColor("#80E7D7");
Overlay.drawEllipse(0,0,floor(w*0.32),floor(h*0.4));
Overlay.moveSelection(0,floor(w/9),floor(h/3));
Overlay.getBounds(0,x,y,width,height);
left=x+width;
top=y+height/2;
Overlay.moveTo(left,top);
Overlay.lineTo(left+w/10,top);
Overlay.lineTo(w*0.68,h*0.28);
Overlay.add;
setFont("SansSerif",maxOf(6,minOf(36,round(w/20))),"bold antialiased");
setJustification("center");
Overlay.drawString("Field 1",round(0.7*w),round(0.22*h));
Overlay.show;"""),
]

SNIPPETS = [
    'Stack.setDisplayMode("grayscale");',
    "Stack.setChannel(1); setMinAndMax(0, 250);",
    'Stack.setActiveChannels("11");',
    'Stack.setFrameInterval(0.5); Stack.setTUnit("sec");',
    'setAutoThreshold("Otsu dark");',
    "setThreshold(75, 255);",
    "makeRectangle(10, 12, 45, 50);",
    "makeOval(15, 20, 32, 32);",
    "makeLine(10, 20, 60, 40, 2);",
    "makePoint(20, 20);",
    "makePolygon(10, 10, 40, 50, 20, 50);",
    'makeSelection("polyline", newArray(10, 30, 60), newArray(10, 50, 15));',
    'Overlay.addSelection("yellow", 2);',
    "Overlay.drawRect(10, 12, 45, 50); Overlay.show;",
    "Overlay.drawEllipse(12, 10, 35, 38); Overlay.show;",
    'Overlay.drawString("Note", 28, 30); Overlay.show;',
    'roiManager("Add");',
    'roiManager("Select", 0);',
    "Stack.setPosition(1, 1, 1);",
    'setVoxelSize(0.25, 0.25, 1, "µm");',
]
SAMPLES = {
    "color.arrange": {"new": "321"},
    "filters.convolve": {"text1": "0 -1 0\n-1 5 -1\n0 -1 0", "normalize": True},
    "image.rename": {"title": "Result"},
    "image.canvas_size": {"width": "512", "height": "512", "position": "Center"},
    "analyze.particles": {
        "size": "10-Infinity",
        "show": "Nothing",
        "display": True,
        "summarize": True,
        "add": True,
    },
    "stacks.make_subset": {"slices": "1-3"},
    "image.translate": {"x": "8", "y": "2", "stack": True},
    "image.scale": {"x": "0.5", "y": "0.5", "average": True, "create": True},
}
POSITION = {
    "Stack.setChannel": "c",
    "Stack.setSlice": "z",
    "Stack.setFrame": "t",
    "Stack.setPosition": "czt",
    "setSlice": "z",
}
SHAPES = {
    "makeOval": "oval",
    "makeRectangle": "rect",
    "makePoint": "point",
    "makeLine": "line",
    "makePolygon": "polygon",
    "makeSelection": "",
}
CAL = ["pixel_width", "pixel_height", "pixel_depth", "unit"]


@lru_cache(maxsize=1)
def tables():
    _, ops, luts = images.runtime()
    return ops, entries(ops, luts)


def describe(q):
    _, records = tables()
    commands = []
    q = q.lower().strip()
    for name, r in records.items():
        key = r.op.id
        if name != r.name:
            continue
        if q and q not in (name + " " + key + " " + r.op.name + " " + " ".join(r.spec)).lower():
            continue
        raw = dict(SAMPLES.get(key, {}))
        step = r.translate(raw)
        p = r.op.coerce_params(step["params"])
        try:
            code = r.record(p, step["scope"])
        except ValueError:
            code = format_run(name, raw)
        item = dict(command=name, op=key, options=r.spec, example=code, category=r.op.category)
        native_op = native(key, p)
        if native_op:
            item["fiji"] = native_op[0]
        commands.append(item)
    return dict(
        commands=sorted(commands, key=lambda v: v["command"].strip().rstrip(".").lower()),
        count=len(commands),
        operations=len({v["op"] for v in commands}),
        examples=EXAMPLES + BOUND_EXAMPLES + PIXEL_EXAMPLES + REGION_EXAMPLES + TABLE_EXAMPLES + OVERLAY_EXAMPLES,
        metadata=[
            "getDimensions(w, h, c, z, t);",
            "getRawStatistics(n, mean, min, max, sd);",
            "getStatistics(area, mean, min, max, sd, hist);",
            "getHistogram(values, counts, 256);",
            "getThreshold(low, high);",
            "depth = bitDepth;",
            "value = getPixel(0, 0);",
            "value = getValue(0.5, 0.5);",
            "line = getProfile();",
            "rows = nResults;",
            'mean = getResult("Mean", nResults - 1);',
            'label = getResultString("Label", nResults - 1);',
            'setResult("Sample", nResults - 1, "Left");',
            'updateResults();',
            'label = getResultLabel(0);',
            'Table.create("Summary");',
            'Table.set("Value", 0, 3.2, "Summary");',
            'column = Table.getColumn("Mean", "Results");',
            'Table.setColumn("Signal", column, "Summary");',
            'Table.renameColumn("Value", "Adjusted", "Summary");',
            'Table.sort("Signal", "Summary");',
            'Table.deleteRows(1, 2, "Summary");',
            "getVoxelSize(sx, sy, sz, unit);",
            "Stack.getPosition(c, z, t);",
            "getMinAndMax(low, high);",
            "getPixelSize(unit, pw, ph);",
            "Stack.getActiveChannels(flags);",
            "Stack.getDisplayMode(mode);",
            "count = nSlices;",
            "center = getWidth() / 2;",
            "getSelectionBounds(x, y, w, h);",
            "Roi.getFloatBounds(x, y, w, h);",
            "getSelectionCoordinates(xs, ys);",
            "getLine(x1, y1, x2, y2, width);",
            "Roi.getContainedPoints(xs, ys);",
            "kind = selectionType;",
            "inside = selectionContains(10, 10);",
            'n = roiManager("count");',
            'Roi.setName("Area 1");',
            "Roi.translate(10, 0);",
            'roiManager("Reset");',
            'roiManager("Rename", "Window");',
            'roiManager("Update");',
            'roiManager("Select", newArray(0, 2));',
            'RoiManager.setGroup(3);',
            'RoiManager.selectGroup(3);',
            'RoiManager.setPosition(0, 2, 0);',
            'RoiManager.selectPosition(0, 2, 0);',
            'RoiManager.translate(8, 2);',
            'RoiManager.scale(1.2, 0.9, true);',
            'RoiManager.rotate(20);',
            'roiManager("Deselect");',
            'roiManager("Measure");',
            'roiManager("Multi Measure");',
            'roiManager("Show All with labels");',
            'roiManager("Delete");',
            'roiManager("Sort");',
            "Roi.move(20, 20);",
            "count = Overlay.size;",
            "Overlay.getBounds(0, x, y, w, h);",
            "i = Overlay.indexAt(10, 20);",
            "kind = Overlay.getType(0);",
            "Overlay.moveSelection(0, 20, 30);",
            "Overlay.activateSelection(0);",
            'Overlay.addSelection("green", 2, "55aaddcc");',
            "Overlay.setPosition(0, 1, 0);",
            "Overlay.moveTo(20, 30); Overlay.lineTo(32, 46); Overlay.add;",
            "Overlay.drawLabels(true); Overlay.useNamesAsLabels(true);",
            'Overlay.setLabelFontSize(14, "bold back");',
            "Overlay.show;",
            "Overlay.measure;",
        ],
        snippets=SNIPPETS,
        syntax="Recorder run statements, numeric and string variables, bounded arrays, arithmetic, comments, one or more named macros, simple local inputs and braced if/else choices. Select one macro by zero-based entry and pass inputs by key. Use fixed integer for loops with ++, --, += or -= and braces. Supply image to resolve dimensions, position, display and calibration at translation. For pixel, overlay and Results reads use sources and optional baseRecipe instead. Check reads before using the resolved recipe. Up to 80 steps. No scripts, files, plugin loading or code execution.",
        limits="Commands translate to Cellfolio settings. Compare the results before reusing a recording on research data. Scope, display defaults and plugin versions can affect output.",
    )


def roi_for(name, args):
    if name == "makeSelection":
        require(
            len(args) == 3 and args[0] in ("polygon", "polyline", "freehand", "point"),
            "Specify the selection type and two coordinate arrays.",
        )
        kind, x, y = args
        require(
            isinstance(x, list)
            and isinstance(y, list)
            and len(x) == len(y)
            and len(x) >= (3 if kind in ("polygon", "freehand") else 2),
            "Provide matching X and Y coordinates.",
        )
        return dict(type=kind, points=[[finite(a, "X", 0, 1e6), finite(b, "Y", 0, 1e6)] for a, b in zip(x, y)])
    xy = [finite(v, "coordinate", 0, 1e6) for v in args]
    kind = SHAPES[name]
    if kind in ("rect", "oval") and len(xy) == 4 and min(xy[2:]) > 0:
        return dict(type=kind, x=xy[0], y=xy[1], w=xy[2], h=xy[3])
    if kind == "line" and len(xy) in (4, 5) and xy[:2] != xy[2:4]:
        return dict(
            type=kind,
            x1=xy[0],
            y1=xy[1],
            x2=xy[2],
            y2=xy[3],
            width=finite(xy[4] if len(xy) == 5 else 1, "line width", 1, 1000),
        )
    if kind == "point" and len(xy) == 2:
        return dict(type=kind, points=[xy])
    if kind == "polygon" and 6 <= len(xy) <= 10000 and len(xy) % 2 == 0:
        return dict(type=kind, points=[xy[i : i + 2] for i in range(0, len(xy), 2)])
    raise ValueError(f"Check the dimensions or coordinates for {name}.")


def convert(name, args, ops, records, pending, notes, prefer):
    if name == "run":
        require(
            len(args) in (1, 2) and all(isinstance(s, str) for s in args),
            "Use a command name and optional settings string.",
        )
        step, warnings = translate(records, ops, args[0], args[1] if len(args) == 2 else "", prefer)
        notes.extend(warnings)
        return step
    if name in ("@managerStep", "@tableStep", "@overlayStep"):
        key, params = args
        return dict(op=key, params=checks(ops[key], params), scope="stack")
    if name == "@list":
        return None
    if name == "@selected":
        cfg = args[0]
        pending.pop("roi", None)
        pending.pop("regionIndex", None)
        pending.setdefault("position", {}).update(cfg["position"])
        pending.update({k: v for k, v in cfg.items() if k != "position"})
        return None
    if name.startswith("@"):
        apply_setting(pending, name, args)
    elif name in SHAPES:
        pending.pop("regionIndex", None)
        pending["roi"] = roi_for(name, args)
    elif name in POSITION:
        axes = POSITION[name]
        require(len(axes) == len(args), "Choose one-based stack coordinates.")
        pending.setdefault("position", {}).update({k: integer(v, k, 1, 100000) - 1 for k, v in zip(axes, args)})
        if name == "setSlice":
            notes.append("setSlice selects a Z slice. Use Stack.setPosition for a multichannel or time series.")
    elif name == "setVoxelSize":
        require(
            len(args) == 4 and isinstance(args[3], str) and 0 < len(args[3]) <= 20,
            "Supply width, height, depth and a short unit name.",
        )
        pending.setdefault("calibration", {}).update(
            {k: finite(v, k, 1e-15, 1e12) if k != "unit" else v for k, v in zip(CAL, args)}
        )
    elif name == "setThreshold":
        require(
            len(args) in (2, 3) and (len(args) == 2 or args[-1] in ("raw", "red", "no color")),
            "Provide raw lower and upper thresholds.",
        )
        lo = finite(args[0], "lower")
        hi = finite(args[1], "upper", lo)
        return dict(
            op="threshold.set", params=checks(ops["threshold.set"], dict(lower=lo, upper=hi)), scope="stack"
        )
    elif name == "setAutoThreshold":
        require(len(args) == 1 and isinstance(args[0], str), "Provide the name of the threshold method.")
        parts = args[0].strip().split()
        require(
            len(parts) == 1 or len(parts) == 2 and parts[1] in ("dark", "light"),
            "Choose a threshold method and optional dark or light background.",
        )
        p = checks(ops["threshold.compute"], dict(method=parts[0], dark_background="dark" in parts))
        return dict(op="threshold.compute", params=p, scope="stack")
    elif name == "setOption" and args == ["BlackBackground", True]:
        notes.append("Masks use white objects on black. No ImageJ preferences are changed.")
    elif name == "setBatchMode" and len(args) == 1 and isinstance(args[0], bool):
        notes.append("Run Batch in Image Lab to apply these steps to multiple sources.")
    elif name == "roiManager" and len(args) > 0 and isinstance(args[0], str):
        method = args[0].lower()
        if method == "add" and len(args) == 1:
            return dict(op="selection.add_to_manager", params={}, scope="stack")
        if method == "select" and len(args) == 2:
            pending.pop("roi", None)
            pending["regionIndex"] = integer(args[1], "region index", 0, 4999)
        else:
            raise ValueError("Use roiManager Add or Select with one index.")
    else:
        raise ValueError(f"“{name[:60]}” is outside the supported recorder format.")


def read(source, prefer=False, image=None, entry=0, inputs=None, review=False, *, context=None):
    ops, records = tables()
    frame = Frame(image, records, (SHAPES, roi_for))
    form = Inputs(inputs)
    reader = Reader(source, frame, form, entry)
    readings = frame.readings = Pixels(frame, context, reader.calls, prefer)
    try:
        result = translate_recording(reader, frame, records, ops, prefer)
    except ValueError as exc:
        if not review:
            raise
        result = {"issue": str(exc)[:350]}
        if frame.readings.needed and context is None:
            result["needsPixels"] = True
    finally:
        # The selection keeps a reference to its frame. Release the pixel
        # context promptly between files in a batch, including failed previews.
        frame.readings = None
    if not result.get("issue") and readings.log:
        result["reads"] = readings.log
    result.update(entry=reader.entry, entries=reader.entries, fields=form.fields, branches=form.branches)
    return result


def translate_recording(reader, frame, records, ops, prefer):
    notes = frame.notes
    pending = {}
    steps = []
    calls = []
    translated = reader.read()
    if frame.selection.inherited is not None:
        pending["roi"] = frame.selection.inherited
    region_line = None
    for line, name, args in translated:
        try:
            if (
                name in SHAPES
                or name in ("@region", "@selected")
                or name == "roiManager"
                and args
                and str(args[0]).lower() == "select"
            ):
                region_line = line
            step = convert(name, args, ops, records, pending, notes, prefer)
            if step:
                require(len(steps) < 80, "Use up to 80 processing steps.")
                pending.update(step)
                steps.append(pending)
                pending = {}
                op = ops[step["op"]]
                calls.append(
                    dict(
                        line=line,
                        **({"regionLine": region_line} if region_line else {}),
                        op=op.id,
                        name=op.name,
                        scope=step["scope"],
                        engine="ImageJ tools" if op.id.startswith("fiji.") else "Image Lab",
                    )
                )
                region_line = None
        except (ValueError, TypeError, KeyError, OverflowError, IndexError) as e:
            raise ValueError(f"Line {line}. {str(e)[:280]}") from None
    if len(reader.entries) > 1:
        notes.append(f"Only “{reader.title}” is included from this file.")
    if reader.form.branches:
        notes.append("The preview includes only the steps chosen by the current inputs.")
    if frame.bound:
        notes.append(
            "Fixed at translation from the selected image or earlier settings: "
            + ", ".join(sorted(frame.bound))
            + ". Translate again for different inputs."
        )
    require(steps or pending, "Include a supported command, region, calibration or stack position.")
    return dict(
        recipe=dict(steps=steps, **pending),
        **({"regionLine": region_line} if region_line else {}),
        bindings=sorted(frame.bound),
        name=reader.title,
        steps=calls,
        notes=list(dict.fromkeys(notes)),
    )


def argument_list(values):
    return ", ".join(stringify(finite(v, "coordinate", 0, 1e6)) for v in values)


def write_roi(r):
    require(isinstance(r, dict), "Provide a drawing region.")
    kind = r.get("type")
    if kind in ("rect", "oval"):
        return (
            ("makeOval" if kind == "oval" else "makeRectangle")
            + "("
            + argument_list(r.get(k) for k in ("x", "y", "w", "h"))
            + ");"
        )
    if kind == "line":
        return (
            "makeLine("
            + argument_list([r.get(k) for k in ("x1", "y1", "x2", "y2")] + [r.get("width", 1)])
            + ");"
        )
    pts = r.get("points", [])
    require(
        isinstance(pts, list)
        and 1 <= len(pts) <= 5000
        and all(isinstance(v, list) and len(v) == 2 for v in pts),
        "Only simple vector selections can be recorded.",
    )
    if kind == "point" and len(pts) == 1:
        return "makePoint(" + argument_list(pts[0]) + ");"
    if kind == "polygon":
        return "makePolygon(" + argument_list(j for pt in pts for j in pt) + ");"
    require(kind in ("freehand", "point", "polyline"), "Choose a line or shape selection.")
    return (
        "makeSelection("
        + quoted(kind)
        + ", newArray("
        + argument_list(p[0] for p in pts)
        + "), newArray("
        + argument_list(p[1] for p in pts)
        + "));"
    )


def write_display(d, position, prior):
    images.fields(d, {"channels", "mode"})
    out = []
    if "mode" in d:
        modes = {"single": "color", "grayscale": "grayscale", "composite": "composite"}
        require(d["mode"] in modes, "Choose composite, color or grayscale display.")
        out.append("Stack.setDisplayMode(" + quoted(modes[d["mode"]]) + ");")
    channels = d.get("channels", [])
    require(isinstance(channels, list) and len(channels) <= 96, "Use up to 96 channels.")
    if any("visible" in c for c in channels):
        require(all(isinstance(c.get("visible"), bool) for c in channels), "Set visibility on every channel.")
        flags = "".join("1" if c["visible"] else "0" for c in channels)
        out.append("Stack.setActiveChannels(" + quoted(flags) + ");")
    current = target = position.get("c", prior)
    for i, c in enumerate(channels):
        images.fields(c, {"min", "max", "auto", "visible"})
        if not any(k in c for k in ("min", "max", "auto")):
            continue
        if current != i:
            require("c" in position, "Set a channel position to record multiple display ranges.")
            out.append(f"Stack.setChannel({i + 1});")
            current = i
        if c.get("auto") is True and "min" not in c and "max" not in c:
            out.append("resetMinAndMax();")
        else:
            require(
                "min" in c and "max" in c and not c.get("auto"),
                "Give both display limits or choose automatic limits.",
            )
            out.append("setMinAndMax(" + stringify(c["min"]) + ", " + stringify(c["max"]) + ");")
    if target != current:
        out.append(f"Stack.setChannel({target + 1});")
    return out


def state_lines(step, prior=0):
    out = []
    require(step.get("image") is None, "A named source switch needs a Cellfolio recipe.")
    require("rois" not in step, "A saved collection of regions needs a Cellfolio recipe.")
    if "calibration" in step:
        v = step["calibration"]
        images.fields(v, set(CAL) | {"frame_interval", "time_unit"})
        if set(v).intersection(CAL):
            require(
                set(CAL).issubset(v) and isinstance(v["unit"], str),
                "Set all three pixel dimensions and a unit.",
            )
            out.append(
                "setVoxelSize(" + argument_list(v[k] for k in CAL[:-1]) + ", " + quoted(v["unit"]) + ");"
            )
        if "frame_interval" in v:
            out.append("Stack.setFrameInterval(" + stringify(v["frame_interval"]) + ");")
        if "time_unit" in v:
            require(isinstance(v["time_unit"], str), "Use a time unit.")
            out.append("Stack.setTUnit(" + quoted(v["time_unit"]) + ");")
    if "position" in step:
        pos = step["position"]
        images.fields(pos, set("czt"))
        for func, axis in list(POSITION.items())[:3]:
            if axis in pos:
                out.append(f"{func}({integer(pos[axis], axis, 0, 99999) + 1});")
    if step.get("display"):
        out.extend(write_display(step["display"], step.get("position", {}), prior))
    if "regionIndex" in step:
        require("roi" not in step, "Choose one selection.")
        out.append('roiManager("Select", ' + str(integer(step["regionIndex"], "index", 0, 4999)) + ");")
    elif "roi" in step:
        roi = step["roi"]
        out.append(write_roi(roi) if roi is not None else 'run("Select None");')
        if roi and roi.get("name"):
            out.append("Roi.setName(" + quoted(roi["name"]) + ");")
        if roi and "group" in roi:
            out.append("Roi.setGroup(" + str(integer(roi["group"],"group",0,255)) + ");")
        if roi and roi.get("type") == "polyline" and roi.get("width", 1) != 1:
            out.append("Roi.setStrokeWidth(" + stringify(roi["width"]) + ");")
    return out


def write_step(step, ops, records):
    key = step.get("op")
    require(isinstance(key, str) and key in ops, "Choose an Image Lab operation.")
    op = ops[key]
    p = op.coerce_params(checks(op, step.get("params", {})))
    scope = step.get("scope", "stack")
    require(scope in ("plane", "stack"), "ImageJ recordings support plane and stack scope.")
    if key == "threshold.compute":
        line = "setAutoThreshold(" + quoted(p["method"] + (" dark" if p["dark_background"] else "")) + ");"
    elif key == "threshold.set":
        line = "setThreshold(" + stringify(p["lower"]) + ", " + stringify(p["upper"]) + ");"
    elif key in ("overlay.annotate", "overlay.edit", "overlay.measure"):
        from ijm_overlay import recording

        line = recording(key, p)
    elif key == "results.edit":
        from ijm_tables import recording

        line = recording(p)
    elif key in ("regions.manage", "regions.readout"):
        from ijm_manager import recording

        line = recording(key, p)
    elif key == "selection.add_to_manager":
        line = 'roiManager("Add");'
    elif key.startswith("fiji."):
        line = native_record(key, p, scope)
    else:
        variants = [e for n, e in records.items() if n == e.name and e.op.id == key]
        require(variants, "No supported recorder equivalent for " + op.name + ".")
        problem = None
        for e in variants:
            try:
                line = e.record(p, scope)
                break
            except ValueError as exc:
                problem = exc
        else:
            raise problem
    # Recorder text is returned only after it has passed the same parser as
    # imported recordings. Never silently omit a non-default setting.
    expected, *following = read(line, key.startswith("fiji."))["recipe"]["steps"]
    require(expected["op"] == key, "The command would use a different operation.")
    actual = op.coerce_params(expected["params"])
    if key in ("overlay.annotate", "overlay.edit"):
        from ijm_overlay import equal_fields

        equal_fields(p, actual, following)
    if key == "results.edit" and p["action"] == "Set column":
        from image_tables import unpack

        if unpack(p["values"]) == unpack(actual["values"]):
            actual["values"] = p["values"]
    missing = [k for k in p if p[k] != actual[k]]
    require(not missing, "These settings cannot be preserved in the recording: " + ", ".join(missing) + ".")
    if op.kind == "plane" or key.startswith("fiji."):
        require(scope == expected["scope"], "This scope cannot be preserved in the recording.")
    return line


def record(recipe):
    ops, records = tables()
    images.fields(
        recipe,
        {
            "steps",
            "layers",
            "presentation",
            "cutout",
            "overlays",
            "image",
            "calibration",
            "display",
            "position",
            "roi",
            "regionIndex",
            "rois",
        },
    )
    steps = recipe.get("steps", [])
    require(isinstance(steps, list) and len(steps) <= 80, "Provide up to 80 recipe steps.")
    issues = []
    notes = []
    lines = ["// Cellfolio · Image Lab. Start with the source image open."]
    if any(recipe.get(k) for k in ("layers", "presentation", "cutout")) or recipe.get("overlays") is False:
        notes.append(
            "The recording covers processing steps. Save a Cellfolio recipe to keep display layers, cutouts and presentation."
        )
    active_channel = 0
    includes_clear = False
    for i, step in enumerate(steps, 1):
        try:
            images.fields(step, images.SAFE_FIELDS)
            if includes_clear:
                includes_clear = False
                continue
            if not images.bool_value(step.get("enabled", True), "Enabled"):
                notes.append(f"Disabled step {i} is omitted.")
                continue
            command = write_step(step, ops, records)
            state = state_lines(step, active_channel)
            active_channel = step.get("position", {}).get("c", active_channel)
            if step["op"] in ("overlay.annotate", "overlay.edit") and step.get("params", {}).get(
                "fill_opacity"
            ):
                notes.append(
                    "Recorded fill opacity is stored at the same 8-bit precision as the image preview."
                )
            if step["op"] == "overlay.measure":
                require(
                    i < len(steps)
                    and steps[i]
                    in (dict(op="selection.none", params={}, scope="stack"), dict(op="selection.none")),
                    "Follow Measure Overlay with Select None to preserve the selection state.",
                )
                includes_clear = True
            lines.extend(state)
            if step["op"] == "threshold.apply":
                lines.append('setOption("BlackBackground", true);')
            if step["op"] in NOISE:
                notes.append("ImageJ draws new random noise on each run.")
            lines.append(command)
        except (ValueError, TypeError, KeyError, IndexError, OverflowError) as e:
            issues.append(dict(step=i, message=str(e)[:280]))
    try:
        lines.extend(state_lines(recipe, active_channel))
    except (ValueError, TypeError, KeyError, IndexError, OverflowError) as e:
        issues.append(dict(message=str(e)[:280]))
    if not issues:
        text = "\n".join(lines) + "\n"
        try:
            read(text)
        except ValueError as exc:
            # Native-only alternatives such as asymmetric 3D kernels.
            try:
                read(text, True)
            except ValueError:
                issues.append(dict(message=str(exc)[:280]))
    return dict(
        complete=not issues, issues=issues, notes=list(dict.fromkeys(notes)), text=None if issues else text
    )


def job(body, *, context=None):
    images.fields(
        body,
        {
            "source",
            "recipe",
            "preferFiji",
            "query",
            "image",
            "entry",
            "inputs",
            "review",
            "sources",
            "baseRecipe",
        },
    )
    if "sources" in body:
        require(
            "image" not in body and "source" in body and "recipe" not in body and "query" not in body,
            "Supply the recording and its sources instead of an image description or recipe.",
        )
        spec = {k: v for k, v in body.items() if k not in ("sources", "baseRecipe")}
        return images.image_job(
            {"sources": body["sources"], "recipe": body.get("baseRecipe", {}), "returnPreview": False},
            inspect_recording=spec,
        )
    require("baseRecipe" not in body, "Supply sources with a base recipe.")
    require(
        not set(body).intersection({"image", "entry", "inputs", "review"}) or "source" in body,
        "Read metadata and inputs with a recording.",
    )
    q = body.get("query", "")
    require(isinstance(q, str) and len(q) <= 120, "Provide a short search term.")
    prefer = images.bool_value(body.get("preferFiji", False), "Prefer ImageJ tools")
    if "source" in body:
        require("recipe" not in body and not q, "Choose a recording or a recipe.")
        return clean(
            read(
                body["source"],
                prefer,
                body.get("image"),
                body.get("entry", 0),
                body.get("inputs"),
                images.bool_value(body.get("review", False), "review"),
                context=context,
            )
        )
    if "recipe" in body:
        require(not q, "Use query only to browse recorder commands.")
        return clean(record(body["recipe"]))
    return clean(describe(q))
