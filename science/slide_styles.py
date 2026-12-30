"""DrawingML values interpreted as editable Cellfolio style attributes."""

from __future__ import annotations

import colorsys
import math
import re

from core import require

THEME = {
    "dk1": "000000",
    "lt1": "ffffff",
    "dk2": "1f497d",
    "lt2": "eeece1",
    "accent1": "4f81bd",
    "accent2": "c0504d",
    "accent3": "9bbb59",
    "accent4": "8064a2",
    "accent5": "4bacc6",
    "accent6": "f79646",
    "hlink": "0000ff",
    "folHlink": "800080",
}
KEYS = {"tx1": "dk1", "tx2": "dk2", "bg1": "lt1", "bg2": "lt2"}
PRESET = {
    "red": "ff0000",
    "blue": "0000ff",
    "green": "008000",
    "white": "ffffff",
    "black": "000000",
    "yellow": "ffff00",
    "cyan": "00ffff",
    "gray": "808080",
    "orange": "ffa500",
    "purple": "800080",
    "magenta": "ff00ff",
    "ltGray": "d3d3d3",
    "dkGray": "a9a9a9",
    "pink": "ffc0cb",
    "navy": "000080",
    "teal": "008080",
    "gold": "ffd700",
}


def tag(node):
    return node.tag.rsplit("}", 1)[-1] if node is not None else ""


def find(node, path):
    if node is None:
        return None
    return node.find("/".join("{*}" + p for p in path.split("/")))


def attr(node, key, default=None):
    return node.get(key, default) if node is not None else default


def first(*items):
    return next((v for v in items if v is not None), None)


def pick(nodes, path):
    return next((v for n in nodes if (v := find(n, path)) is not None), None)


def get(nodes, key, default=None):
    return next((n.get(key) for n in nodes if n is not None and key in n.attrib), default)


def value(node, key):
    # r:id and the shape's own id are different attributes.
    if node is None:
        return None
    return next((v for k, v in node.attrib.items() if k.endswith("}" + key)), node.get(key))


def flag(v, default=False):
    return default if v is None else v in ("1", "true", "on", True, 1)


def numeric(v, default=0):
    try:
        n = float(v)
        if math.isfinite(n) and abs(n) <= 1e15:
            return n
    except (ValueError, TypeError, OverflowError):
        pass
    return default


def clamp(x, a=0, b=1):
    return min(b, max(a, x))


def ratio(x, default=0):
    return (
        numeric(x[:-1], 100 * default) / 100
        if isinstance(x, str) and x.endswith("%")
        else numeric(x, 100000 * default) / 100000
    )


def paragraphs(body):
    return [] if body is None else [p for p in body if tag(p) == "p"]


def text_content(body):
    return "\n".join("".join(n.text or "" for n in p.iter() if tag(n) == "t") for p in paragraphs(body))


def clean(s):
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", s or "")


def units(s):
    return len(s.encode("utf-16-le")) // 2


def face(name):
    name = (name or "").lower()
    if any(v in name for v in ("mono", "consolas", "courier", "menlo", "code")):
        return "mono"
    if any(v in name for v in ("times", "georgia", "cambria", "garamond", "palatino", "serif", "baskerville")):
        return "serif"
    return "inter" if name in ("inter", "aptos", "calibri", "segoe ui", "aptos display") else "sans"


def direct_color(element, theme):
    if element is None:
        return None
    if tag(element) in ("srgbClr", "schemeClr", "prstClr", "sysClr", "scrgbClr"):
        node = element
    else:
        node = next(
            (x for x in element if tag(x) in ("srgbClr", "schemeClr", "prstClr", "sysClr", "scrgbClr")), None
        )
    if node is None:
        return None
    v = node.get("val", "")
    if tag(node) == "schemeClr":
        v = theme.get(v, "")
    elif tag(node) == "sysClr":
        v = node.get("lastClr", "")
    elif tag(node) == "prstClr":
        v = PRESET.get(v, "")
    elif tag(node) == "scrgbClr":
        v = "".join(f"{round(255 * clamp(ratio(node.get(k)))):02x}" for k in "rgb")
    if not re.fullmatch("[a-fA-F0-9]{6}", v):
        return None
    rgb = tuple(int(v[i : i + 2], 16) / 255 for i in [0, 2, 4])
    alpha = 1
    for op in node:
        key = tag(op)
        q = ratio(op.get("val"))
        if key == "tint":
            rgb = tuple(clamp(1 - (1 - x) * q) for x in rgb)
        elif key == "shade":
            rgb = tuple(clamp(x * q) for x in rgb)
        elif key == "alpha":
            alpha = clamp(q)
        elif key == "alphaMod":
            alpha = clamp(alpha * q)
        elif key == "alphaOff":
            alpha = clamp(alpha + q)
        elif key in ("lumMod", "lumOff", "satMod", "satOff"):
            h, l, s = colorsys.rgb_to_hls(*rgb)
            if key == "lumMod":
                l = clamp(l * q)
            if key == "lumOff":
                l = clamp(l + q)
            if key == "satMod":
                s = clamp(s * q)
            if key == "satOff":
                s = clamp(s + q)
            rgb = colorsys.hls_to_rgb(h, l, s)
    return "#" + "".join(f"{round(clamp(c) * 255):02x}" for c in rgb), alpha


def palette(theme, maps):
    out = dict(THEME)
    scheme = find(theme, "themeElements/clrScheme")
    if scheme is not None:
        for node in scheme:
            c = direct_color(node, out)
            if c:
                out[tag(node)] = c[0][1:]
    mapping = dict(KEYS)
    for m in maps:
        if m is not None:
            mapping.update(m.attrib)
    return {**out, **{k: out[v] for k, v in mapping.items() if v in out}}


def paint(slide, nodes, fallback=None):
    for node in nodes:
        if node is None:
            continue
        if find(node, "noFill") is not None:
            return None
        if (solid := find(node, "solidFill")) is not None:
            c = direct_color(solid, slide.theme)
            if c:
                return c
        if (grad := find(node, "gradFill/gsLst")) is not None:
            c = next((v for s in grad if (v := direct_color(s, slide.theme))), None)
            if c:
                return c
        if (pattern := find(node, "pattFill/fgClr")) is not None:
            slide.warn("Pattern fills use their foreground color.")
            return direct_color(pattern, slide.theme) or fallback
        if tag(node) in ("fillRef", "lnRef", "fontRef", "bgRef"):
            if node.get("idx") == "0":
                return None
            c = direct_color(node, slide.theme)
            if c:
                return c
    return fallback


def text_info(slide, bodies, kind, defaults, box, font_ref=None, centered=False):
    body = bodies[0]
    paragraphs_list = paragraphs(body)
    lines = []
    total = 0
    base = None
    parts = []
    first_align = None
    leading = 1.15
    body_props = [find(b, "bodyPr") for b in bodies]
    fallback_size = 32 if kind in ("title", "ctrTitle") else 18
    first_def = [find(b, "p/pPr/defRPr") for b in bodies[1:]]
    para_count = 0
    for p in paragraphs_list:
        para_count += 1
        require(para_count <= 4000, "Use fewer paragraphs in a text box.")
        pr = find(p, "pPr")
        level = 1 + int(clamp(numeric(attr(pr, "lvl")), 0, 8))
        level_key = f"lvl{level}pPr"
        levels = (
            [pr] + [find(b, "lstStyle/" + level_key) for b in bodies] + [find(d, level_key) for d in defaults]
        )
        char_defaults = (
            [find(q, "defRPr") for q in levels[:1]] + first_def + [find(q, "defRPr") for q in levels[1:]]
        )
        if first_align is None:
            first_align = (
                get(levels[: 1 + len(bodies)], "algn", "ctr")
                if centered
                else get(levels, "algn", "ctr" if kind in ("subTitle", "ctrTitle") else "l")
            )
            spacing = pick(levels, "lnSpc/spcPct")
            if spacing is not None:
                leading = clamp(ratio(spacing.get("val"), 1) * 1.12, 1, 2.5)
        bullet = ""
        for props in levels:
            if find(props, "buNone") is not None:
                break
            if (n := find(props, "buChar")) is not None:
                bullet = n.get("char", "•")[:3] + " "
                break
            if (n := find(props, "buAutoNum")) is not None:
                bullet = str(para_count - 1 + int(numeric(n.get("startAt"), 1))) + ". "
                break
        pending = ("\n" if para_count > 1 else "") + bullet
        for node in p:
            if tag(node) not in ("r", "br", "fld"):
                continue
            t = find(node, "t")
            txt = pending + ("\n" if tag(node) == "br" else (t.text or "") if t is not None else "")
            pending = ""
            txt = clean(txt)
            if not txt:
                continue
            nodes = [find(node, "rPr")] + char_defaults
            fs = clamp(numeric(get(nodes, "sz"), fallback_size * 100) * 127 * slide.zoom, 0.1, 5000)
            color = paint(
                slide, nodes[: 1 + len(bodies)] + [font_ref] + nodes[1 + len(bodies) :], slide.default_text
            )
            name = attr(pick(nodes, "latin"), "typeface")
            if not name or name.startswith("+"):
                name = slide.major if kind in ("title", "ctrTitle") else slide.minor
            ft = face(name)
            if name and name.lower() not in ("inter", "dejavu sans", "dejavu serif", "dejavu sans mono"):
                slide.swapped.add(name[:64])
            style = {"font": ft, "fs": fs, "color": (color or slide.default_text)[0]}
            if not base:
                base = style.copy()
            flags = (
                int(flag(get(nodes, "b")))
                + 2 * flag(get(nodes, "i"))
                + 4 * (get(nodes, "u", "none") not in ("none", "0"))
            )
            baseline = ratio(get(nodes, "baseline"))
            if baseline > 0.18:
                flags |= 8
            elif baseline < -0.1:
                flags |= 16
            elif baseline:
                style["baseline"] = clamp(baseline, -4, 4)
            if get(nodes, "strike", "noStrike") != "noStrike":
                style["strike"] = True
            hi = direct_color(pick(nodes, "highlight"), slide.theme)
            if hi:
                style["highlight"] = hi[0]
            end = total + units(txt)
            require(end <= 4000, "Split text boxes longer than 4,000 characters in the presentation.")
            parts.append((total, end, flags, style))
            lines.append(txt)
            total = end
        if pending:
            lines.append(pending)
            end = total + units(pending)
            parts.append((total, end, 0, {}))
            total = end
    text = "".join(lines)
    require(units(text) <= 4000, "Split text boxes longer than 4,000 characters.")
    if not base or not text.strip():
        return None
    runs = []
    marks = []
    for start, end, flags, part in parts:
        if runs and runs[-1][2] == flags:
            runs[-1][1] = end
        else:
            runs.append([start, end, flags])
        style = {k: v for k, v in part.items() if k != "fs" and base.get(k) != v}
        if "fs" in part and part["fs"] != base["fs"]:
            style["scale"] = clamp(part["fs"] / base["fs"], 0.1, 10)
        if style:
            marks.append({"start": start, "end": end, "style": style})
    vert = {"ctr": "middle", "b": "bottom", "t": "top"}.get(get(body_props, "anchor"), "top")
    typeset = {"vertical": vert, "font": base["font"], "clip": False}
    if marks:
        typeset["marks"] = marks
    align = {"ctr": "middle", "r": "end"}.get(first_align, "start")
    if first_align in ("just", "justLow", "dist"):
        typeset["justify"] = True
    result = {
        "kind": "text",
        "text": text,
        "fs": base["fs"],
        "color": base["color"],
        "align": align,
        "leading": leading,
        "typeset": typeset,
        "runs": runs,
    }
    if len(runs) == 1:
        result.update(bold=bool(runs[0][2] & 1), italic=bool(runs[0][2] & 2), underline=bool(runs[0][2] & 4))
    if box:
        for k, default in [("lIns", 91440), ("rIns", 91440), ("tIns", 45720), ("bIns", 45720)]:
            if k.startswith(("l", "r")):
                max_pad = box["w"] * 0.42
            else:
                max_pad = box["h"] * 0.42
            pad = clamp(numeric(get(body_props, k), default) * slide.zoom, 0, max_pad)
            dim = "w" if k.startswith(("l", "r")) else "h"
            box[dim] = max(0.1, box[dim] - pad)
            if k.startswith("l"):
                box["x"] += pad
            if k.startswith("t"):
                box["y"] += pad
        box["rot"] += numeric(get(body_props, "rot")) / 60000
        if get(body_props, "vert") in ("vert", "vert270"):
            box["rot"] += 90 if get(body_props, "vert") == "vert" else -90
    return result
