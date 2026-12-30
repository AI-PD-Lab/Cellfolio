"""Convert editable PowerPoint geometry, theme colors and text into figure layers."""

from __future__ import annotations

import math
import re
from collections import Counter

from core import require
from slide_styles import (
    attr,
    clamp,
    clean,
    direct_color,
    find,
    first,
    flag,
    numeric,
    paint,
    palette,
    pick,
    ratio,
    tag,
    text_info,
    value,
)
from slide_values import import_chart, import_table

SHAPES = {
    "triangle": "triangle",
    "rtTriangle": "triangle",
    "diamond": "diamond",
    "trapezoid": "trapezoid",
    "parallelogram": "parallelogram",
    "plus": "plus",
    "mathPlus": "plus",
    "mathMultiply": "times",
    "heart": "heart",
    "teardrop": "teardrop",
    "moon": "crescent",
    "donut": "ring",
    "pie": "pie",
    "arc": "arc",
    "chord": "segment",
    "sun": "sun",
    "rightArrow": "arrow",
    "downArrow": "arrow",
    "leftArrow": "arrow",
    "upArrow": "arrow",
    "leftRightArrow": "doubleArrow",
    "upDownArrow": "doubleArrow",
    "chevron": "chevron",
    "pentagon": "pentagon",
    "bentArrow": "bentArrow",
    "quadArrow": "fourArrow",
    "circularArrow": "circularArrow",
    "uturnArrow": "return",
    "curvedRightArrow": "curvedArrow",
    "flowChartPredefinedProcess": "process",
    "can": "cylinder",
    "flowChartMagneticDisk": "cylinder",
    "cube": "box",
    "funnel": "funnel",
    "flowChartDocument": "document",
    "foldedCorner": "page",
    "flowChartDisplay": "monitor",
    "flowChartDelay": "delay",
    "flowChartPreparation": "preparation",
    "flowChartOffpageConnector": "reference",
    "flowChartSort": "sort",
    "wedgeRectCallout": "callout",
    "wedgeRoundRectCallout": "speech",
    "flowChartTerminator": "capsule",
    "flowChartDecision": "diamond",
    "flowChartInputOutput": "parallelogram",
    "bevel": "beveled",
    "frame": "frame",
}
POLYGONS = {"regularPentagon": 5, "hexagon": 6, "heptagon": 7, "octagon": 8, "decagon": 10, "dodecagon": 12}
GRAPHICS = {"pic", "sp", "cxnSp", "graphicFrame", "grpSp", "AlternateContent", "contentPart"}


def transform(m, x, y):
    a, b, c, d, tx, ty = m
    return a * x + c * y + tx, b * x + d * y + ty


def compose(m, n):
    a, b, c, d, _, _ = m
    e, f, g, h, x, y = n
    return (a * e + c * f, b * e + d * f, a * g + c * h, b * g + d * h, *transform(m, x, y))


def pair(xfrm, key, axis=("x", "y")):
    element = find(xfrm, key)
    return tuple(numeric(attr(element, k)) for k in axis)


def box_metrics(slide, trans, parent, group=False):
    x, y = pair(trans, "off")
    w, h = pair(trans, "ext", ("cx", "cy"))
    if w < 0 or h < 0:
        return None
    r = math.radians(numeric(attr(trans, "rot")) / 60000)
    cs, sn = math.cos(r), math.sin(r)
    flip_x = flag(attr(trans, "flipH"))
    flip_y = flag(attr(trans, "flipV"))
    sx = -1 if flip_x else 1
    sy = -1 if flip_y else 1
    center = compose(parent, (cs * sx, sn * sx, -sn * sy, cs * sy, x + w / 2, y + h / 2))
    if group:
        dx, dy = pair(trans, "chOff")
        cw, ch = pair(trans, "chExt", ("cx", "cy"))
        if min(cw, ch) <= 0:
            return parent
        result = compose(center, (w / cw, 0, 0, h / ch, -(dx + cw / 2) * w / cw, -(dy + ch / 2) * h / ch))
        require(
            all(math.isfinite(v) and abs(v) < 1e10 for v in result), "A nested group has invalid coordinates."
        )
        return result
    a, b, c, d, cx, cy = center
    sw, sh = math.hypot(a, b), math.hypot(c, d)
    if a * d - b * c < 0:
        if flip_x:
            a, b = -a, -b
            flip_y = False
        else:
            flip_x = False
            flip_y = True
    else:
        flip_x = flip_y = False
    rot = math.degrees(math.atan2(b, a))
    if abs(a * c + b * d) > 1e-5 * max(sw * sh, 1e-12):
        slide.warn("A skewed group was approximated by a rotated frame.")
    width = w * sw
    height = h * sh
    if max(abs(cx) + width / 2, abs(cy) + height / 2, width, height) > 49999:
        slide.warn("An object outside the supported page area was skipped.")
        return None
    slide.zoom = slide.deck.scale
    return {"x": cx - width / 2, "y": cy - height / 2, "w": width, "h": height, "rot": rot}, flip_x, flip_y


def custom_geometry(node, flip_x, flip_y):
    if node is None:
        return None
    out = []
    ops = {"moveTo": ("M", 1), "lnTo": ("L", 1), "quadBezTo": ("Q", 2), "cubicBezTo": ("C", 3)}
    for path in node.findall("{*}path"):
        w, h = numeric(path.get("w")), numeric(path.get("h"))
        if w <= 0 or h <= 0:
            return None
        for op in path:
            k = tag(op)
            if k == "close":
                out.append("Z")
                continue
            if k not in ops or len(op) != ops[k][1]:
                return None
            out.append(ops[k][0])
            for p in op:
                x, y = numeric(p.get("x"), None), numeric(p.get("y"), None)
                if x is None or y is None:
                    return None
                x = x / w
                y = y / h
                if max(abs(x), abs(y)) > 100:
                    return None
                out.append(f"{100 * (1 - x if flip_x else x):.6g} {100 * (1 - y if flip_y else y):.6g} ")
                if len(out) > 30000:
                    return None
    d = "".join(out)
    if not d.startswith("M") or len(d) >= 1000000:
        return None
    return {"kind": "path", "d": d, "matrix": [0.01, 0, 0, 0.01, 0, 0], "evenOdd": True}


def placeholder(node):
    if node is None:
        return None
    return next((v for n in node if tag(n).startswith("nv") and (v := find(n, "nvPr/ph")) is not None), None)


def drawing(node):
    return find(node, "cSld/spTree")


def place_map(node):
    by_id = {}
    by_type = {}
    root = drawing(node)
    if root is not None:
        for obj in root:
            ph = placeholder(obj)
            if ph is None:
                continue
            by_id.setdefault(ph.get("idx", "0"), obj)
            by_type.setdefault(ph.get("type", "obj"), obj)
    return by_id, by_type


def add_shape(name, o):
    if name in SHAPES:
        spec = {"type": SHAPES[name]}
        if name == "rtTriangle":
            spec["values"] = {"apex": 0}
        if name == "leftArrow":
            o["rot"] += 180
        if name in ("downArrow", "upArrow", "upDownArrow"):
            o["rot"] += -90 if name == "upArrow" else 90
            change = (o["w"] - o["h"]) / 2
            o.update(x=o["x"] + change, y=o["y"] - change, w=o["h"], h=o["w"])
    elif name in POLYGONS:
        spec = {"type": "polygon", "values": {"sides": POLYGONS[name]}}
    elif re.fullmatch(r"star(4|5|6|7|8|10|12|16|24|32)", name):
        spec = {"type": "star", "values": {"points": int(name[4:])}}
    else:
        return False
    o.update(kind="path", shapePreset=spec)
    return True


class Slide:
    def __init__(self, deck, path, root, templates):
        self.deck = deck
        self.warn = deck.warn
        self.path = path
        self.root = root
        self.templates = templates
        self.zoom = deck.scale
        self.layout_path = deck.part(path, "slideLayout")
        self.layout = deck.xml(self.layout_path) if self.layout_path else None
        self.master_path = deck.part(self.layout_path, "slideMaster")
        self.master = deck.xml(self.master_path) if self.master_path else None
        theme_path = deck.part(self.master_path, "theme")
        theme = deck.xml(theme_path) if theme_path else None
        self.theme = palette(
            theme,
            [
                find(self.master, "clrMap"),
                find(self.layout, "clrMapOvr/overrideClrMapping"),
                find(root, "clrMapOvr/overrideClrMapping"),
            ],
        )
        self.major = attr(find(theme, "themeElements/fontScheme/majorFont/latin"), "typeface")
        self.minor = attr(find(theme, "themeElements/fontScheme/minorFont/latin"), "typeface")
        self.default_text = ("#" + self.theme["tx1"], 1)
        self.layout_slots = place_map(self.layout)
        self.master_slots = place_map(self.master)
        self.prefix = deck.serial + "-" + str(deck.page) + "-"
        self.seq = 0
        self.swapped = set()
        self.things = []
        self.tally = Counter()
        self.ops = 0

    def uid(self):
        self.seq += 1
        return self.prefix + str(self.seq)

    def picture(self, path, obj, box, flip_x, flip_y):
        ref = find(obj, "blipFill/blip")
        key = value(ref, "embed")
        if not key or not (img := self.deck.part(path, "image", key)):
            self.warn("A linked or unsupported picture was omitted. Embed the picture to include it.")
            return None
        data = self.deck.image(img)
        if not data:
            return None
        out = dict(kind="image", src=data, **box)
        if flip_x:
            out["flip"] = True
        if flip_y:
            out["flip"] = not flip_x
            out["rot"] += 180
        crop = find(obj, "blipFill/srcRect")
        shape = attr(find(obj, "spPr/prstGeom"), "prst", "rect")
        mask = {"ellipse": "oval", "hexagon": "hex", "diamond": "diamond", "roundRect": "round"}.get(
            shape, "rect"
        )
        if crop is not None or mask != "rect":
            left, top, right, bottom = [ratio(attr(crop, k)) for k in ("l", "t", "r", "b")]
            w = 1 - right - left
            h = 1 - top - bottom
            if min(left, top, right, bottom) >= 0 and min(w, h) >= 0.00001:
                out["crop"] = {"x": left, "y": top, "w": w, "h": h, "shape": mask}
            else:
                self.warn("A picture crop outside the source bounds was omitted.")
        opacity = ratio(attr(find(ref, "alphaModFix"), "amt"), 1)
        if opacity != 1:
            out["opacity"] = clamp(opacity)
        if any(tag(n) not in ("alphaModFix", "extLst") for n in ref):
            self.warn("PowerPoint picture filters were not reproduced.")
        return out

    def shape(self, obj, nodes, box, flip_x, flip_y):
        styles = [find(n, "spPr") for n in nodes]
        preset = pick(styles, "prstGeom")
        name = attr(preset, "prst", "rect")
        connector = tag(obj) == "cxnSp" or name in ("line", "lineInv", "straightConnector1")
        fill = paint(self, styles + [pick(nodes, "style/fillRef")])
        stroke = pick(styles, "ln")
        ref = pick(nodes, "style/lnRef")
        ln = paint(self, [stroke, ref], self.default_text if connector or stroke is not None else None)
        size = clamp(numeric(attr(stroke, "w"), 12700) * self.zoom, 0.1, 100)
        dash = attr(find(stroke, "prstDash"), "val", "solid")
        if connector:
            if not ln:
                return None
            if name not in ("line", "lineInv", "straightConnector1"):
                self.warn("Elbow and curved connectors were simplified to straight lines.")
            head, tail = [attr(find(stroke, k), "type", "none") for k in ("headEnd", "tailEnd")]
            if name == "lineInv":
                flip_y = not flip_y
            if head != "none" and tail == "none":
                flip_x, flip_y, tail, head = not flip_x, not flip_y, head, "none"
            kind = "line" if tail == "none" else "leader" if tail == "oval" else "arrow"
            item = dict(
                **box,
                kind=kind,
                color=ln[0],
                opacity=ln[1],
                weight=size,
                rx=flip_x,
                ry=flip_y,
                dashed=dash != "solid",
            )
            if head != "none":
                item["tip"] = "double"
            elif tail == "arrow":
                item["tip"] = "open"
            return item
        if not fill and not ln:
            return None
        if not box["w"] or not box["h"]:
            return None
        out = dict(**box, kind="rect", radius=0, color=(fill or ln)[0], opacity=(fill or ln)[1])
        if ln:
            out.update(stroke=ln[0], weight=size)
        if not fill:
            out.update(noFill=True)
        if (grad := pick(styles, "gradFill")) is not None:
            stops = find(grad, "gsLst")
            if stops is not None and len(stops) >= 2:
                left, right = direct_color(stops[0], self.theme), direct_color(stops[-1], self.theme)
                if left and right:
                    out["gradient"] = {
                        "ramp": "radial" if find(grad, "path") is not None else "linear",
                        "angle": numeric(attr(find(grad, "lin"), "ang")) / 60000 % 360,
                        "fill": left[0],
                        "end": right[0],
                    }
                if len(stops) > 2:
                    self.warn("Multi-stop gradients use the first and last colors.")
        custom = pick(styles, "custGeom/pathLst")
        if custom is not None:
            curve = custom_geometry(custom, flip_x, flip_y)
            if curve:
                out.update(curve)
            else:
                self.warn("An unsupported freeform drawing was replaced by its frame.")
        elif name in ("ellipse", "flowChartConnector"):
            out["kind"] = "ellipse"
        elif name in ("roundRect", "round1Rect", "round2SameRect"):
            adjust = attr(find(preset, "avLst/gd"), "fmla", "val 16667")
            out["radius"] = min(
                5000, clamp(ratio(adjust.split()[-1], 0.16667), 0, 0.5) * min(box["w"], box["h"])
            )
        elif name not in ("rect", "flowChartProcess", "rectangularCallout"):
            if not add_shape(name, out):
                self.warn("An unsupported shape was replaced by its frame.")
            else:
                out["mirrorPreset"] = [flip_x, flip_y]
                self.warn("Preset shapes use the closest editable Cellfolio geometry.")
        return out

    def add(self, obj, title, parts, path):
        if not parts:
            return
        if len(parts) > 1 and len(path) < 24:
            path = path + [{"id": self.uid(), "name": title or "Shape"}]
        for v in parts:
            if title:
                v["layerName"] = title
            v["id"] = self.uid()
            if path:
                v["group"] = path[0]["id"]
                v["folders"] = path
            self.things.append(v)
            self.tally[v["kind"]] += 1
            require(
                len(self.things) <= 1500, "A slide can contain up to 1,500 layers. Simplify the source slide."
            )

    def walk(self, path, tree, parent, groups, template=False):
        if tree is None:
            return
        for obj in tree:
            kind = tag(obj)
            if kind not in GRAPHICS:
                continue
            self.ops += 1
            require(self.ops <= 5000, "Use fewer objects on each slide.")
            if kind == "AlternateContent":
                part = first(find(obj, "Fallback"), find(obj, "Choice"))
                if part is not None:
                    self.walk(path, part, parent, groups, template)
                continue
            nv = next((v for v in obj if tag(v).startswith("nv")), None)
            info = find(nv, "cNvPr")
            if flag(attr(info, "hidden")):
                continue
            title = clean(attr(info, "name", "")).strip()[:100]
            ph = placeholder(obj)
            if ph is not None and template:
                continue
            nodes = [obj]
            role = ""
            if ph is not None:
                hint = self.layout_slots[0].get(ph.get("idx", "0"))
                role = ph.get("type", attr(placeholder(hint), "type", "obj"))
                master_role = {"ctrTitle": "title", "subTitle": "body", "obj": "body"}.get(role, role)
                nodes += [hint, self.master_slots[1].get(master_role)]
            tr = first(pick(nodes, "spPr/xfrm"), find(obj, "xfrm"), find(obj, "grpSpPr/xfrm"))
            if tr is None and kind != "grpSp":
                self.warn("An object without usable placement information was skipped.")
                continue
            context = box_metrics(self, tr, parent, kind == "grpSp")
            if context is None:
                continue
            if kind == "grpSp":
                require(len(groups) < 23, "Simplify groups nested over 23 levels.")
                self.walk(path, obj, context, [*groups, {"id": self.uid(), "name": title or "Group"}], template)
                continue
            box, flip_x, flip_y = context
            parts = []
            if kind == "pic":
                item = self.picture(path, obj, box, flip_x, flip_y)
                if item:
                    parts.append(item)
            elif kind in ("sp", "cxnSp"):
                item = self.shape(obj, nodes, box, flip_x, flip_y)
                if item:
                    parts.append(item)
                if (body := find(obj, "txBody")) is not None:
                    text_box = box.copy()
                    mode = (
                        "titleStyle" if role in ("title", "ctrTitle") else "bodyStyle" if role else "otherStyle"
                    )
                    defaults = [find(self.master, "txStyles/" + mode), self.deck.defaults]
                    text = text_info(
                        self,
                        [body] + [find(n, "txBody") for n in nodes[1:]],
                        role,
                        defaults,
                        text_box,
                        pick(nodes, "style/fontRef"),
                        bool(item and not role),
                    )
                    if text:
                        text_box["w"] = max(0.1, text_box["w"])
                        text_box["h"] = max(0.1, text_box["h"])
                        text.update(text_box)
                        parts.append(text)
                if find(obj, "spPr/effectLst") is not None:
                    self.warn("Shadows and other Office effects were omitted.")
            elif kind == "graphicFrame":
                g = find(obj, "graphic/graphicData")
                if (table := find(g, "tbl")) is not None:
                    parts.append(import_table(self, table, box))
                elif (chart := find(g, "chart")) is not None:
                    rel = value(chart, "id")
                    part = self.deck.part(path, "chart", rel) if rel else None
                    if part:
                        converted = import_chart(self, self.deck.xml(part), box)
                        if converted:
                            parts.append(converted)
                    else:
                        self.warn("A linked chart could not be imported.")
                else:
                    self.warn("A SmartArt, media or embedded document frame was omitted.")
            else:
                self.warn("A non-drawing object was omitted.")
            self.add(obj, title, parts, groups)

    def render(self):
        z = self.deck.scale
        base = (z, 0, 0, z, 0, 0)
        if self.templates:
            if flag(self.root.get("showMasterSp"), True) and flag(attr(self.layout, "showMasterSp"), True):
                self.walk(
                    self.master_path,
                    drawing(self.master),
                    base,
                    [{"id": self.uid(), "name": "Master artwork"}],
                    True,
                )
            self.walk(
                self.layout_path,
                drawing(self.layout),
                base,
                [{"id": self.uid(), "name": "Layout artwork"}],
                True,
            )
        self.walk(self.path, drawing(self.root), base, [])
        papers = [find(v, "cSld/bg") for v in (self.root, self.layout, self.master)]
        bg = paint(
            self, [first(find(p, "bgPr"), find(p, "bgRef")) for p in papers], ("#" + self.theme["bg1"], 1)
        )
        if self.swapped:
            self.warn("Local typefaces substituted for " + ", ".join(sorted(self.swapped)[:5]) + ".")
        if find(self.root, "timing") is not None:
            self.warn("Only still artwork is imported.")
        return {
            "id": self.uid(),
            "w": self.deck.w,
            "h": self.deck.h,
            "paper": (bg or ("#ffffff", 1))[0],
            "things": self.things,
            "counts": dict(self.tally),
        }
