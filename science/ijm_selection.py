"""Translate bounded selection queries to concrete, editable regions.

Only active and saved vector geometry supplied for this preview can be read.
A command that needs pixel analysis invalidates its dependent selection reads.
"""

from __future__ import annotations

from types import SimpleNamespace
import ijm_manager as manager
import numpy as np
from core import finite, integer, require

TYPES = {
    "rect": (0, "Rectangle"),
    "oval": (1, "Oval"),
    "polygon": (2, "Polygon"),
    "freehand": (3, "Freehand"),
    "line": (5, "Straight Line"),
    "polyline": (6, "Polyline"),
    "mask": (9, "Composite"),
    "point": (10, "Point"),
}
QUERIES = {
    "getSelectionBounds",
    "getSelectionCoordinates",
    "getLine",
    "Roi.getBounds",
    "Roi.getFloatBounds",
    "Roi.getCoordinates",
    "Roi.getContainedPoints",
}
READS = {
    "selectionType",
    "selectionName",
    "Roi.size",
    "Roi.getType",
    "Roi.getName",
    "Roi.getGroup",
    "Roi.contains",
    "selectionContains",
    "roiManager",
    "RoiManager.size",
    "RoiManager.getName",
    "RoiManager.getIndex",
    "RoiManager.selected",
}
MUTATIONS = {
    "Roi.setGroup",
    "Roi.move",
    "Roi.translate",
    "Roi.setName",
    "setSelectionName",
    "Roi.setStrokeWidth",
}
UNKNOWN = object()
LIMIT = 5000


class Selection:
    def __init__(self, frame, description, create):
        self.frame = frame
        self.create = create
        self.active = description.get("region") if description is not None else UNKNOWN
        listed = (description or {}).get("regions", [])
        require(isinstance(listed, list) and len(listed) <= 1000, "Provide up to 1,000 saved vector regions.")
        self.original = self.active
        self.inherited = None
        self.saved = dict(enumerate(listed))
        self.total = integer(
            (description or {}).get("regionCount", len(listed)), "saved regions", len(listed), 1000000
        )
        self.existing = self.total
        self.initialized = description is not None
        self.manager_stale = False
        manager.clear(self)
        self.budget = 0
        self.checked = None
        self.pixel_mask = None
        self.vertices = None

    def change(self, r):
        self.active = r
        self.checked = None
        self.pixel_mask = None
        self.vertices = None

    def validate(self, r):
        from images import region

        dims = self.frame.shape
        require(
            isinstance(r, dict) and isinstance(r.get("type"), str) and r.get("type") in TYPES,
            "Provide the active vector selection.",
        )
        # Manager previews may omit the compressed pixels of a mask. They have
        # exact bounds, but are never substituted for its full geometry.
        if r["type"] == "mask":
            result = {k: integer(r.get(k), k, 0 if k in "xy" else 1, 1000000) for k in ("x", "y", "w", "h")}
            return {**result, "type": "mask", "name": str(r.get("name", ""))[:120]}
        if "points" in r:
            require(
                isinstance(r["points"], list) and len(r["points"]) <= LIMIT,
                "Read up to 5,000 selection points.",
            )
        img = SimpleNamespace(width=dims.get("x", 1000000), height=dims.get("y", 1000000))
        v = region(r, img)
        v.pop("id", None)
        return v

    def current(self, optional=False):
        self.frame.check("selection")
        require(
            self.active is not UNKNOWN,
            "Supply the current image selection or draw a new region before reading it.",
        )
        if self.active is None:
            require(optional, "Draw a selection before reading its geometry.")
            return None
        if self.checked is None:
            self.checked = self.validate(self.active)
            if self.active is self.original and self.checked["type"] != "mask":
                self.inherited = self.checked
        return self.checked

    def manager(self):
        self.frame.check("saved regions")
        manager.ensure(self)

    def coordinates(self, r):
        from lumen.core.roi import polygon_points, line_points

        if self.vertices is not None:
            return self.vertices
        t = r["type"]
        require(t != "mask", "Selection coordinates require a vector outline, not a composite mask.")
        if t in ("line", "polyline"):
            points = np.asarray(line_points(r), float)
        elif t == "point":
            points = np.asarray(r["points"], float)
        else:
            if t == "oval":
                require(max(r["w"], r["h"]) <= 65536, "Use a smaller oval for coordinates.")
            points = polygon_points(r)
        require(1 <= len(points) <= LIMIT, "Read up to 5,000 selection points.")
        self.vertices = points
        return points

    def pixels(self, r):
        from lumen.core.roi import roi_rect_mask, int_bounds

        require(
            r["type"] in ("rect", "oval", "polygon", "freehand"),
            "Use a rectangle, oval or polygon area to read selected pixels.",
        )
        if self.pixel_mask is not None:
            return self.pixel_mask
        _, _, w, h = int_bounds(r)
        require(w * h <= 1_000_000, "Read a smaller selection area.")
        self.budget += w * h
        require(self.budget <= 4_000_000, "Reduce repeated pixel membership checks.")
        dims = self.frame.shape
        self.pixel_mask = roi_rect_mask(r, (dims.get("y", 1000000), dims.get("x", 1000000)))
        return self.pixel_mask

    def output(self, name):
        from lumen.core.roi import int_bounds, bounding_box

        r = self.current(optional=name in ("getSelectionBounds", "getLine"))
        if name == "getLine":
            if not r or r["type"] != "line":
                return [-1] * 4 + [(r or {}).get("width", 1)]
            return [r[k] for k in ("x1", "y1", "x2", "y2", "width")]
        if r is None:
            return [0, 0, *self.frame.dimensions()[:2]]
        if name == "Roi.getFloatBounds":
            return bounding_box(r)
        if name in ("Roi.getBounds", "getSelectionBounds"):
            if r["type"] == "point":
                p = np.asarray(r["points"])
                lo, hi = np.floor(p.min(0) + 0.5).astype(int), np.floor(p.max(0) + 0.5).astype(int)
                return [int(x) for x in (*lo, *(hi - lo + 1))]
            return int_bounds(r)
        if name == "Roi.getContainedPoints":
            (x, y, w, h), mask = self.pixels(r)
            n = w * h if mask is None else int(mask.sum())
            require(0 < n <= LIMIT, "Use an area containing 1 to 5,000 pixels.")
            j, i = np.nonzero(mask if mask is not None else np.ones((h, w), bool))
            return [(i + x).tolist(), (j + y).tolist()]
        return self.coordinates(r).T.tolist()

    def value(self, name, args):
        if name == "roiManager" or name.startswith("RoiManager."):
            self.manager()
            if name == "RoiManager.selected":
                require(not args, "Read the number of selected regions without arguments.")
                return len(self.multiple) if self.multiple is not None else int(self.selected >= 0)
            if name == "RoiManager.getIndex":
                require(
                    len(args) == 1 and isinstance(args[0], str) and 0 < len(args[0]) <= 120,
                    "Choose a saved region by its name.",
                )
                require(
                    len(self.saved) == self.total, "Supply all saved region names before looking up an index."
                )
                return next(
                    (i for i, r in self.saved.items() if isinstance(r, dict) and r.get("name") == args[0]), -1
                )
            if name == "RoiManager.getName":
                require(len(args) == 1, "Give a zero-based region number.")
                i = integer(args[0], "region", 0, self.total - 1)
                r = self.saved.get(i)
                require(
                    isinstance(r, dict) and isinstance(r.get("name", ""), str),
                    "Supply the named region for this index.",
                )
                return r.get("name", "")[:120]
            if name == "RoiManager.size":
                require(not args, "Read the number of saved regions without arguments.")
                return self.total
            require(
                len(args) == 1 and isinstance(args[0], str) and args[0].lower() in ("index", "count", "size"),
                "Read the saved region count or the index selected in this recording.",
            )
            return self.total if args[0].lower() in ("count", "size") else self.selected
        r = self.current(optional=name == "selectionType")
        if name in ("selectionContains", "Roi.contains"):
            require(len(args) == 2, "Give pixel coordinates X and Y.")
            x, y = [integer(v, "point", -1000000, 1000000) for v in args]
            (x0, y0, w, h), mask = self.pixels(r)
            return bool(x0 <= x < x0 + w and y0 <= y < y0 + h and (mask is None or mask[y - y0, x - x0]))
        require(not args, "Read a selection property without arguments.")
        if not r:
            return -1
        if name == "Roi.getGroup":
            return r.get("group", 0)
        if name == "Roi.size":
            return len(self.coordinates(r))
        if name in ("selectionName", "Roi.getName"):
            return r.get("name", "")
        return TYPES[r["type"]][1 if name == "Roi.getType" else 0]

    def edit(self, name, args):
        from lumen.core.roi import translate, bounding_box

        r = self.current().copy()
        require(r["type"] != "mask", "Draw a vector region to change the selection.")
        if name == "Roi.setGroup":
            require(len(args) == 1, "Give a group number.")
            r["group"] = integer(args[0], "group", 0, 255)
        elif name in ("Roi.setName", "setSelectionName"):
            require(
                len(args) == 1
                and isinstance(args[0], str)
                and 0 < len(args[0]) <= 120
                and all(ord(ch) >= 32 for ch in args[0]),
                "Give the selection a short name.",
            )
            r["name"] = args[0]
        elif name == "Roi.setStrokeWidth":
            require(r["type"] in ("line", "polyline") and len(args) == 1, "Set the width of a line selection.")
            r["width"] = finite(args[0], "width", 0.01, 400)
        else:
            require(len(args) == 2, "Give an X and a Y value.")
            x, y = [finite(v, "offset", -1000000, 1000000) for v in args]
            if name == "Roi.move":
                x0, y0, _, _ = bounding_box(r)
                x -= x0
                y -= y0
            r = translate(r, x, y)
        self.change(self.validate(r))
        return (
            "@property"
            if name in ("Roi.setName", "setSelectionName", "Roi.setStrokeWidth", "Roi.setGroup")
            else "@region"
        ), [self.active]

    def observe(self, name, args, op):
        if name in MUTATIONS:
            return self.edit(name, args)
        if name in ("RoiManager.select", "RoiManager.selectByName"):
            require(len(args) == 1, "Give a single saved region name or index.")
            selected = args[0] if name == "RoiManager.select" else self.value("RoiManager.getIndex", args)
            require(selected != -1, "No saved region has that name.")
            name, args = "roiManager", ["Select", selected]
        if (
            name in manager.ALIASES
            or name == "roiManager"
            and args
            and isinstance(args[0], str)
            and (args[0].lower() not in ("select", "add") or len(args) == 2 and isinstance(args[1], list))
        ):
            return manager.statement(self, name, args)
        if name in self.create[0]:
            self.change(self.create[1](name, args))
        elif name == "roiManager" and args and isinstance(args[0], str):
            which = args[0].lower()
            if which == "add" and len(args) == 1:
                if self.active is not UNKNOWN and self.active is not None:
                    # Store a snapshot. Later moves always create a fresh region.
                    from lumen.core.roi import RoiManager

                    self.saved[self.total] = RoiManager().add(
                        self.validate(self.active), position=dict(self.frame.position)
                    )
                self.total += 1
                manager.clear(self)
            if which == "select" and len(args) == 2:
                if self.manager_stale and self.frame.readings and self.frame.readings.context is not None:
                    self.manager()
                manager.clear(self)
                self.selected = integer(args[1], "region index", 0, 4999)
                if self.initialized and not self.manager_stale:
                    require(self.selected < self.total, "Choose an existing saved region.")
                self.change(self.saved.get(self.selected, UNKNOWN) if not self.manager_stale else UNKNOWN)
                position = {}
                if isinstance(self.active, dict):
                    coords = self.active.get("position", {})
                    axes = self.active.get("axes", "czt")
                    require(
                        isinstance(coords, dict) and isinstance(axes, str), "Check the saved region position."
                    )
                    position = {
                        k: integer(coords[k], k, 0, self.frame.shape.get(k, 100000) - 1)
                        for k in "czt"
                        if k in coords and k in axes and self.frame.shape.get(k, 1) > 1
                    }
                    self.frame.position.update(position)
                if (
                    self.selected < self.existing
                    and isinstance(self.active, dict)
                    and self.active.get("type") != "mask"
                ):
                    self.manager()
                    # Keep self-contained vector geometry when importing metadata.
                    return (
                        ("@selected", [dict(roi=self.current(), position=position)])
                        if position
                        else ("@region", [self.current()])
                    )
                if position:
                    return "@selected", [dict(regionIndex=self.selected, position=position)]
        elif op:
            if op in ("selection.none", "overlay.add"):
                self.change(None)
            elif op == "selection.all" and self.frame.shape:
                self.change(dict(type="rect", x=0, y=0, w=self.frame.shape["x"], h=self.frame.shape["y"]))
            elif op == "selection.bounding_box" and self.active is not UNKNOWN and self.active:
                from lumen.core.roi import bounding_box

                x, y, w, h = bounding_box(self.validate(self.active))
                self.change(dict(type="rect", x=x, y=y, w=w, h=h))
            elif op.startswith("selection.") or self.frame.stale:
                self.change(UNKNOWN)
            if op in ("overlay.to_roi_manager", "analyze.particles") or self.frame.stale:
                self.manager_stale = True
                manager.clear(self)
        return name, args
