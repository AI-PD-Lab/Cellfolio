"""Resolve recorded overlay commands to ordinary, editable image operations.

No shared clipboard, windows or global drawing state. For queries on the actual
layer list we ask the same private preview that handles pixel and table reads.
"""

from __future__ import annotations

import json
import re
from core import integer, finite, require
from ijm_inputs import boolean, text


READS = {"Overlay.size", "Overlay.getSize", "Overlay.hidden", "Overlay.indexAt", "Overlay.getType"}
PROPERTIES = READS - {"Overlay.indexAt", "Overlay.getType"}
BARE = {
    "Overlay." + k
    for k in ("add", "show", "hide", "clear", "remove", "measure", "flatten", "addRoi", "addSelection")
}
STYLES = {"setColor", "setLineWidth", "setFont", "setJustification"}
COLORS = {
    "red": "ff0000",
    "green": "00ff00",
    "blue": "0000ff",
    "cyan": "00ffff",
    "magenta": "ff00ff",
    "yellow": "ffff00",
    "white": "ffffff",
    "black": "000000",
    "gray": "808080",
    "grey": "808080",
    "orange": "ffc800",
    "pink": "ffafaf",
    "lightgray": "c0c0c0",
    "darkgray": "404040",
}


def color(value, fill=False):
    key = text(value, 40).lower().strip()
    key = COLORS.get(key, key.removeprefix("#").removeprefix("0x"))
    require(
        re.fullmatch(r"[a-f0-9]{6}(?:[a-f0-9]{2})?", key),
        "Use a color name or six hexadecimal digits, optionally prefixed by fill opacity.",
    )
    alpha = 255 if len(key) == 6 else int(key[:2], 16)
    rgb = "#" + key[-6:]
    if fill:
        return dict(fill=rgb, fill_opacity=100 * alpha / 255)
    require(alpha == 255, "Set transparency on the interior of a shape. Choose an opaque line color.")
    return rgb


def line_width(value, fill=False):
    return finite(value, "line width", 0 if fill else 0.01, 48)


def index(value):
    return integer(value, "zero-based overlay index", 0, 4999)


def inside(img, row, x, y, readings):
    """Use pixel centers for area shapes. Reject unsupported click targets."""
    from lumen.core.roi import roi_rect_mask, int_bounds

    require(
        row["type"] in ("rect", "oval", "freehand", "polygon", "mask"),
        "Use area annotations only when reading Overlay.indexAt.",
    )
    l, t, w, h = int_bounds(row)
    if not (l <= x < l + w and t <= y < t + h):
        return False
    require(w * h <= 4_000_000, "Use smaller areas for overlay membership tests.")
    readings.spend(w * h)
    (l, t, w, h), mask = roi_rect_mask(row, (img.height, img.width))
    return l <= x < l + w and t <= y < t + h and (mask is None or bool(mask[y - t, x - l]))


def options(raw, allowed):
    words = {s.lower() for s in re.split(r"[\s,]+", text(raw, 80, empty=True)) if s}
    require(words <= allowed, "Choose supported font options. " + ", ".join(sorted(allowed)) + ".")
    return words


class Overlays:
    def __init__(self, frame, emit):
        self.frame = frame
        self.emit = emit
        self.ink = "#ffff00"
        self.width = 1
        self.text = dict(font_size=14, bold=False, align="Left")
        self.labels = dict(font_size=12, bold=False, background=False, labels="Numbers", color="#ffffff")
        self.labeling = None
        self.label_line = None
        self.pending = []
        self.length = 0
        self.move = None
        self.just_line = False
        self.styled = False
        self.used = False
        self.hidden = False

    def rows(self):
        # Even a previously resolved preview needs to see commands added since
        # the last query. The preview increments its cursor on each applied step.
        readings = self.frame.readings
        readings.needed = True
        require(
            readings.context is not None, "Supply image sources to read or position existing overlay items."
        )
        img = readings.sync()
        require(len(img.overlay) <= 5000, "Read at most 5,000 overlay entries.")
        self.frame.bound.add("overlay items")
        return img

    def value(self, name, line, args):
        require(
            not self.pending, "Finish the current path with Overlay.add or Overlay.show before inspecting it."
        )
        img = self.rows()
        rows = img.overlay
        readings = self.frame.readings
        readings.spend(len(rows))
        if name == "Overlay.getBounds":
            i = index(args[0])
            require(i < len(rows), "Choose an existing overlay item.")
            from image_overlays import bounds, VECTORS

            r = rows[i]
            require(r["type"] in VECTORS | {"strokes"}, "Read the bounds of a region or drawing.")
            x, y, w, h = bounds(r)
            readings.add(name, line, item=i, x=x, y=y, width=w, height=h)
            return [x, y, w, h]
        if name == "Overlay.getType":
            from ijm_selection import TYPES

            require(len(args) == 1, "Give a zero-based overlay index.")
            i = integer(args[0], "overlay index", -1, 4999)
            require(i < len(rows) or not rows, "Choose an existing overlay item.")
            result = -1
            if i >= 0 and rows:
                kind = rows[i].get("type")
                require(kind in TYPES, "Read the type of a vector selection.")
                result = TYPES[kind][0]
            readings.add(name, line, item=i, value=result)
            return result
        if name == "Overlay.indexAt":
            require(len(args) == 2, "Supply the X and Y pixel coordinates.")
            x, y = (integer(v, "point", -1000000, 1000000) for v in args)
            value = next((i for i in reversed(range(len(rows))) if inside(img, rows[i], x, y, readings)), -1)
            readings.add(name, line, x=x, y=y, value=value)
            return value
        require(not args, "Read the overlay property without arguments.")
        if name == "Overlay.hidden":
            result = int(bool(rows) and all(r.get("cf_hidden") for r in rows))
        else:
            result = len(rows)
        readings.add(name, line, value=result)
        return result

    def step(self, line, key, **p):
        self.used = True
        self.emit(line, "@overlayStep", [key, p])

    def edit(self, line, action, indices="", **fields):
        self.step(line, "overlay.edit", action=action, indices=indices, **fields)

    def mark(self, line, kind, **p):
        self.step(line, "overlay.annotate", kind=kind, color=self.ink, stroke_width=self.width, **p)
        if self.labeling and kind != "Text":
            self.label_line = line
        if self.hidden:
            self.edit(line, "Hide", "last")

    def labels_step(self):
        if self.label_line is not None:
            if self.labeling:
                self.edit(self.label_line, "Show labels", **self.labels)
            elif self.labeling is False:
                self.edit(self.label_line, "Hide labels")
            self.label_line = None

    def style(self, name, args):
        self.styled = True
        if name == "setColor":
            if len(args) == 3:
                self.ink = "#" + "".join(f"{integer(v, 'RGB component', 0, 255):02x}" for v in args)
            else:
                require(len(args) == 1, "Give a color or three RGB values.")
                self.ink = color(args[0])
        elif name == "setLineWidth":
            require(len(args) == 1, "Supply the annotation line width.")
            self.width = integer(args[0], "line width", 1, 48)
        elif name == "setFont":
            require(len(args) in (2, 3), "Give the font, size and optional style.")
            text(args[0], 100)
            flags = options(
                args[2] if len(args) == 3 else "", {"bold", "plain", "antialiased", "antialias", "smooth"}
            )
            self.text.update(font_size=integer(args[1], "font size", 4, 300), bold="bold" in flags)
            self.frame.notes.append(
                "Text uses Cellfolio’s bundled typeface at the chosen size. Check its baseline and spacing."
            )
        else:
            require(
                len(args) == 1 and isinstance(args[0], str) and args[0].lower() in ("left", "right", "center"),
                "Choose left, center or right alignment.",
            )
            self.text["align"] = args[0].title()

    def path(self, name, args):
        require(len(args) == (4 if name == "drawLine" else 2), "Check the overlay line coordinates.")
        xy = [finite(v, "drawing coordinate", 0, 1000000) for v in args]
        self.just_line = name == "drawLine" and not self.pending
        self.length += len(xy) // 2
        require(
            self.length <= 5000 and len(self.pending) <= 512, "Keep paths below 5,000 points and 512 strokes."
        )
        if name == "moveTo":
            self.move = xy
        elif name == "drawLine":
            self.pending.append([xy[:2], xy[2:]])
            self.move = None
        elif self.move is not None or not self.pending:
            self.pending.append([self.move or [0, 0], xy])
            self.move = None
        else:
            self.pending[-1].append(xy)

    def flush(self, line):
        if self.pending:
            data = json.dumps(self.pending, separators=(",", ":"))
            require(len(data) <= 16384, "Use shorter recorded paths.")
            if self.just_line:
                a, b = self.pending[0]
                self.mark(line, "Line", x=a[0], y=a[1], x2=b[0], y2=b[1])
            else:
                self.mark(line, "Path", points=data)
        self.pending = []
        self.move = None
        self.length = 0

    def pin(self, args):
        require(len(args) in (1, 3), "Use a stack index or channel, Z slice and time point.")
        if len(args) == 1:
            raw = integer(args[0], "stack position", 0, 1000000)
            if raw == 0:
                return dict(c=0, z=0, t=0)
            _, _, nc, nz, nt = self.frame.dimensions()
            i = integer(raw, "stack position", 1, nc * nz * nt) - 1
            return dict(c=i % nc + 1, z=(i // nc) % nz + 1, t=i // (nc * nz) + 1)
        return {k: integer(v, k, 0, self.frame.shape.get(k, 1000000)) for k, v in zip("czt", args)}

    def add_selection(self, line, args):
        require(len(args) <= 3, "Give stroke color, optional width and optional fill color.")
        settings = {"stroke_width": self.width}
        active = self.frame.selection.active
        # Preserve a region's own color and name when they are known.
        settings["color"] = active.get("color", self.ink) if isinstance(active, dict) else self.ink
        if args and args[0] != "":
            settings["color"] = color(args[0])
        if len(args) >= 2:
            settings["stroke_width"] = line_width(args[1], len(args) == 3)
        if len(args) == 3 and args[2] != "":
            settings.update(color(args[2], True))
        self.step(line, "overlay.annotate", kind="Selection", **settings)
        if self.labeling:
            self.label_line = line
        if self.hidden:
            self.edit(line, "Hide", "last")

    def label(self, line, cmd, args):
        if cmd == "setLabelFontSize":
            require(len(args) in (1, 2), "Use the label size and optional style.")
            flags = options(
                args[1] if len(args) == 2 else "", {"scale", "bold", "background", "back", "antialiased"}
            )
            self.labels.update(
                font_size=integer(args[0], "label size", 4, 300),
                bold="bold" in flags,
                background=bool(flags & {"back", "background"}),
            )
            self.frame.notes.append("Label size is measured in image pixels. Check the preview at export size.")
        else:
            require(len(args) == 1, "Choose one label setting.")
            if cmd == "drawLabels":
                self.labeling = boolean(args[0])
            elif cmd == "useNamesAsLabels":
                self.labels["labels"] = "Names or numbers" if boolean(args[0]) else "Numbers"
            else:
                self.labels["color"] = color(args[0])
                self.labeling = True
        if self.labeling is not None:
            self.label_line = line

    def remove_named(self, line, args):
        require(len(args) == 1, "Give a single annotation name to remove.")
        raw = text(args[0], 120)
        rows = self.rows().overlay
        readings = self.frame.readings
        readings.spend(len(rows))
        matches = [str(i + 1) for i, r in enumerate(rows) if r.get("name") == raw]
        ids = ",".join(matches)
        require(len(matches) <= 1000 and len(ids) <= 2048, "Remove fewer matching annotations at once.")
        readings.add("Overlay.removeRois", line, label=raw, count=len(matches))
        if ids:
            self.edit(line, "Remove", ids)

    def revise(self, line, cmd, args):
        if cmd == "setPosition":
            self.flush(line)
            self.edit(line, "Set position", "last", **self.pin(args))
        elif cmd == "moveSelection":
            require(len(args) == 3, "Give the overlay index and new X,Y coordinates.")
            self.edit(line, "Move to", str(index(args[0]) + 1), target_x=args[1], target_y=args[2])
        elif cmd == "removeRois":
            self.remove_named(line, args)
        elif cmd in ("setStrokeWidth", "setStrokeColor", "setFillColor"):
            require(len(args) == 1, "Give one drawing setting.")
            if cmd == "setStrokeWidth":
                self.edit(line, "Line width", stroke_width=line_width(args[0]))
            elif cmd == "setStrokeColor":
                self.edit(line, "Recolor", color=color(args[0]))
            else:
                self.edit(line, "Fill", "last", **color(args[0], True))
        elif cmd in (
            "removeSelection",
            "removeRoi",
            "activateSelection",
            "activateSelectionAndWait",
            "activateRoi",
            "update",
        ):
            require(len(args) == 1, "Give a zero-based overlay index.")
            selected = str(index(args[0]) + 1)
            if cmd.startswith("remove"):
                self.edit(line, "Remove", selected)
            elif cmd == "update":
                self.edit(line, "Update", selected)
                self.frame.notes.append(
                    "Update replaces the outline and keeps the existing name, position and drawing style."
                )
            else:
                self.edit(line, "Select", selected)
                self.frame.stale = "Overlay.activateSelection"
                self.frame.position.clear()
        else:
            raise ValueError(
                f"Unsupported overlay command “{cmd[:64]}”. Keep drawing and inspection steps in the recording."
            )

    def reset(self):
        self.hidden = False
        self.labeling = self.label_line = None
        self.pending = []
        self.length = 0
        self.move = None

    def statement(self, line, name, args):
        if name in STYLES:
            self.style(name, args)
            return True
        if not name.startswith("Overlay."):
            if name == "run" and args and isinstance(args[0], str):
                key = args[0].strip().lower().rstrip(".")
                if self.styled:
                    require(
                        key
                        not in (
                            "draw",
                            "fill",
                            "add selection",
                            "label",
                            "draw labels",
                            "clear",
                            "clear outside",
                        ),
                        "Use drawing settings only with overlay commands. Set pixel colors in a separate step.",
                    )
                if key == "remove overlay":
                    self.reset()
                elif key in (
                    "flatten",
                    "burn in overlay",
                    "list elements",
                    "to roi manager",
                    "from roi manager",
                ):
                    require(not self.pending, "Finish the current path with Overlay.add or Overlay.show first.")
                    self.labels_step()
                    if key == "flatten":
                        self.reset()
            return False
        cmd = name[8:]
        if name in BARE and cmd not in ("addSelection", "addRoi"):
            require(not args, f"Use {name} without arguments.")
        if cmd in ("drawLabels", "useNamesAsLabels", "setLabelFontSize", "setLabelColor"):
            self.label(line, cmd, args)
        elif cmd in ("moveTo", "lineTo", "drawLine"):
            self.path(cmd, args)
        elif cmd in ("drawRect", "drawEllipse", "drawString"):
            self.flush(line)
            if cmd == "drawString":
                require(len(args) in (3, 4), "Provide text, an X,Y anchor and an optional angle.")
                self.mark(
                    line,
                    "Text",
                    text=text(args[0], 512),
                    x=args[1],
                    y=args[2],
                    angle=args[3] if len(args) == 4 else 0,
                    **self.text,
                )
            else:
                require(len(args) == 4, "Give the left edge, top, width and height.")
                self.mark(line, "Rectangle" if cmd == "drawRect" else "Ellipse", **dict(zip("xywh", args)))
        elif cmd in ("addRoi", "addSelection"):
            self.add_selection(line, args)
        elif cmd == "add":
            self.flush(line)
        elif cmd in ("clear", "remove"):
            self.reset()
            self.step(line, "overlay.remove")
        elif cmd in ("show", "hide"):
            if cmd == "show":
                self.flush(line)
            self.labels_step()
            self.edit(line, cmd.title())
            self.hidden = cmd == "hide"
        elif cmd in ("measure", "flatten"):
            require(not self.pending, "Finish the current path with Overlay.add or Overlay.show first.")
            self.labels_step()
            if cmd == "measure":
                self.step(line, "overlay.measure", append=False)
                self.step(line, "selection.none")
                self.frame.selection.change(None)
                self.frame.notes.append(
                    "Measure replaces Measurements with rows for regions at their saved planes. Text and multi-stroke decorations are excluded."
                )
            else:
                self.step(line, "overlay.flatten")
                self.frame.stale = "Overlay.flatten"
                self.frame.shape.clear()
                self.frame.position.clear()
                self.reset()
                self.frame.notes.append(
                    "Flatten renders the displayed plane as an RGB copy. Measure the original values before this step."
                )
        else:
            self.revise(line, cmd, args)
        return True

    def finish(self):
        require(
            not self.pending and self.move is None, "Finish the current path with Overlay.add or Overlay.show."
        )
        self.labels_step()
        require(not self.styled or self.used, "Use the drawing settings with overlay annotations.")


def recording(key, p):
    """Emit only equivalent local drawing instructions. Validate them again in write_step."""
    from ijm import quoted, argument_list, stringify
    from image_overlays import stroke_list, ink
    from types import SimpleNamespace

    if key == "overlay.measure":
        require(not p["append"] and not p["current_plane_only"], "Measure all overlay regions with Append off.")
        return "Overlay.measure;"
    color = quoted(ink(p["color"]).lower())

    def fill():
        alpha = round(p["fill_opacity"] * 2.55 + 1e-10)
        require(0 <= alpha <= 255, "Set fill opacity from zero to one hundred percent.")
        return quoted(f"{alpha:02x}" + ink(p["fill"])[1:].lower())

    def pin():
        return "Overlay.setPosition(" + argument_list(p[k] for k in "czt") + ");"

    if key == "overlay.annotate":
        kind = p["kind"]
        require(not p["label"], "Save named drawings in a Cellfolio recipe or name the original selection.")
        lines = []
        if kind == "Selection":
            paint = ", " + fill() if p["fill_opacity"] else ""
            lines.append("Overlay.addSelection(" + color + ", " + stringify(p["stroke_width"]) + paint + ");")
        else:
            width = integer(p["stroke_width"], "line width", 1, 48)
            lines = [f"setColor({color});", f"setLineWidth({width});"]
            if kind == "Text":
                require(not p["background"], "Keep a text background in a Cellfolio recipe.")
                style = "bold antialiased" if p["bold"] else "plain antialiased"
                lines.extend(
                    [
                        f'setFont("SansSerif", {p["font_size"]}, "{style}");',
                        "setJustification(" + quoted(p["align"].lower()) + ");",
                        "Overlay.drawString("
                        + quoted(text(p["text"], 512))
                        + ", "
                        + argument_list([p["x"], p["y"]])
                        + ", "
                        + stringify(p["angle"])
                        + ");",
                    ]
                )
            elif kind in ("Ellipse", "Rectangle"):
                name = "drawEllipse" if kind == "Ellipse" else "drawRect"
                lines.append("Overlay." + name + "(" + argument_list(p[k] for k in "xywh") + ");")
            elif kind == "Line":
                lines.append("Overlay.drawLine(" + argument_list(p[k] for k in ("x", "y", "x2", "y2")) + ");")
                lines.append("Overlay.add;")
            elif kind == "Path":
                for stroke in stroke_list(p["points"], SimpleNamespace(width=1000000, height=1000000)):
                    lines.append("Overlay.moveTo(" + argument_list(stroke[0]) + ");")
                    lines.extend("Overlay.lineTo(" + argument_list(v) + ");" for v in stroke[1:])
                lines.append("Overlay.add;")
            else:
                raise ValueError("Choose a supported drawing shape.")
            if p["fill_opacity"]:
                require(kind in ("Rectangle", "Ellipse"), "Fill an area annotation.")
                lines.append("Overlay.setFillColor(" + fill() + ");")
        if any(p[k] for k in "czt"):
            lines.append(pin())
        return "\n".join(lines)

    action = p["action"]
    ids = p["indices"].strip().lower()
    if not ids:
        if action in ("Hide", "Show"):
            return "Overlay." + action.lower() + ";"
        if action == "Recolor":
            return f"Overlay.setStrokeColor({color});"
        if action == "Line width":
            return "Overlay.setStrokeWidth(" + stringify(p["stroke_width"]) + ");"
        if action == "Hide labels":
            return "Overlay.drawLabels(false);"
        if action == "Show labels":
            require(
                p["labels"] in ("Numbers", "Names or numbers") and p["place"] == "Above",
                "Use number labels or names with fallback numbers above the annotations.",
            )
            flags = " ".join(v for k, v in (("bold", "bold"), ("background", "back")) if p[k])
            use_names = "true" if p["labels"] == "Names or numbers" else "false"
            return "\n".join(
                [
                    "Overlay.drawLabels(true);",
                    f"Overlay.useNamesAsLabels({use_names});",
                    f"Overlay.setLabelColor({color});",
                    f"Overlay.setLabelFontSize({p['font_size']}, {quoted(flags)});",
                ]
            )
    if ids == "last":
        if action == "Fill":
            return "Overlay.setFillColor(" + fill() + ");"
        if action == "Set position":
            return pin()
    if re.fullmatch(r"[1-9][0-9]{0,3}", ids):
        i = integer(int(ids), "overlay number", 1, 5000) - 1
        if action == "Move to":
            return "Overlay.moveSelection(" + argument_list([i, p["target_x"], p["target_y"]]) + ");"
        cmds = {"Select": "activateSelection", "Remove": "removeSelection", "Update": "update"}
        if action in cmds:
            return f"Overlay.{cmds[action]}({i});"
    raise ValueError("Keep this annotation edit in a Cellfolio recipe.")


def equal_fields(p, actual, following):
    """Normalize equivalent color syntax, JSON formatting and byte-based opacity."""
    # Coordinate pins and fills follow their new drawing as separate commands.
    # Check that they address exactly that drawing before comparing the settings.
    for step in following:
        extra = step["params"]
        require(
            p.get("kind")
            and step["op"] == "overlay.edit"
            and extra.get("indices") == "last"
            and extra["action"] in ("Fill", "Set position"),
            "Use a Cellfolio recipe to preserve these edits.",
        )
        fields = "czt" if extra["action"] == "Set position" else ("fill", "fill_opacity")
        actual.update({k: extra[k] for k in fields})
    for name in ("color", "fill"):
        if p[name].lower() == actual[name].lower():
            actual[name] = p[name]

    def alpha(p):
        return round(p["fill_opacity"] * 2.55 + 1e-10)

    if alpha(p) == alpha(actual):
        actual["fill_opacity"] = p["fill_opacity"]
    if p.get("kind") == "Path":
        if json.loads(p["points"]) == json.loads(actual["points"]):
            actual["points"] = p["points"]
