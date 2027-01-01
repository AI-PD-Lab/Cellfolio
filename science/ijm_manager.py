"""Translate a bounded ROI list into editable region steps. No window commands."""

from core import integer, finite, require

VISIBLE = {
    "show all": "Show outlines",
    "show all without labels": "Show outlines",
    "show all with labels": "Show numbers",
    "show none": "Hide outlines",
}
MEASURE = {"measure", "multi measure", "multi-measure", "multi-measure append", "multi-measure one"}
ALIASES = {
    "RoiManager.setGroup": "group",
    "RoiManager.setPosition": "position",
    "RoiManager.selectGroup": "select group",
    "RoiManager.selectPosition": "select position",
    "RoiManager.translate": "move",
    "RoiManager.scale": "scale",
    "RoiManager.rotate": "rotate",
}
MANAGER_STEP = "@managerStep"


def ranges(ids):
    if not ids:
        return ""
    values = []
    start = end = ids[0]
    for i in [*ids[1:], None]:
        if i is not None and i == end + 1:
            end = i
        else:
            values.append(str(start + 1) if start == end else f"{start + 1}-{end + 1}")
            start = end = i
    return ",".join(values)


def position_args(frame, args):
    if len(args) == 3:
        return {k: integer(v, k, 0, frame.shape.get(k, 100000)) for k, v in zip("czt", args)}
    require(len(args) == 1, "Give a one-based plane or channel, slice and frame. Zero removes a binding.")
    if not args[0]:
        return dict(c=0, z=0, t=0)
    _, _, nc, nz, nt = frame.dimensions()
    plane = integer(args[0], "plane", 1, nc * nz * nt) - 1
    return dict(
        c=plane % nc + 1 if nc > 1 else 0,
        z=plane // nc % nz + 1 if nz > 1 or nc == nt == 1 else 0,
        t=plane // nc // nz + 1 if nt > 1 else 0,
    )


def change_args(f, name, args, indices):
    p = dict(indices=indices)
    if name == "rename" and len(args) == 1:
        require(isinstance(args[0], str), "Give a saved region name.")
        p.update(action="Rename", label=args[0])
    elif name == "update" and not args:
        p["action"] = "Update"
    elif name == "delete" and not args:
        p["action"] = "Delete" if indices else "Clear"
    elif name == "reset" and not args:
        p = dict(action="Clear")
    elif name == "sort" and not args:
        p = dict(action="Sort by name")
    elif name == "group" and len(args) == 1:
        p.update(action="Set group", group=integer(args[0], "group", 0, 255))
    elif name == "position":
        p.update(action="Set position", **position_args(f, args))
    elif name == "remove slice info" and not args:
        p.update(action="Set position", c=0, z=0, t=0)
    elif name == "move" and len(args) == 2:
        p.update(
            action="Move",
            dx=finite(args[0], "X offset", -1000000, 1000000),
            dy=finite(args[1], "Y offset", -1000000, 1000000),
        )
    elif name == "scale" and len(args) == 3:
        require(
            args[2] in (True, False), "Choose true to scale about each region center or false for the origin."
        )
        p.update(
            action="Scale",
            sx=finite(args[0], "X scale", 0.001, 1000),
            sy=finite(args[1], "Y scale", 0.001, 1000),
            pivot="Region center" if args[2] else "Image origin",
        )
        if args[2]:
            f.notes.append(
                "Centered scaling keeps each region’s bounds center fixed and retains fractional coordinates."
            )
    elif name == "rotate" and len(args) in (1, 3):
        p.update(action="Rotate", angle=finite(args[0], "angle", -36000, 36000), pivot="Region center")
        if len(args) == 3:
            p.update(
                pivot="Custom",
                cx=finite(args[1], "center X", -1000000, 1000000),
                cy=finite(args[2], "center Y", -1000000, 1000000),
            )
        f.notes.append(
            "Rotation uses clockwise degrees in image space. A tilted oval becomes a 128-point contour."
        )
    else:
        raise ValueError(
            "Choose a supported saved-region action. Opening and saving files from a recording are unavailable."
        )
    return p


def command(op, params):
    return MANAGER_STEP, [op, params]


def clear(s):
    s.selected = -1
    s.multiple = None


def choose(s, ids, temporary=False):
    require(ids and len(ids) <= 1000, "Choose 1 to 1,000 saved regions.")
    require(len(set(ids)) == len(ids), "Select each region only once.")
    s.selected = ids[0]
    s.multiple = ids if temporary or len(ids) > 1 else None
    if s.multiple is not None:
        return "@list", []
    return "roiManager", ["Select", s.selected]


def ensure(s):
    if s.manager_stale:
        preview = s.frame.readings
        require(preview is not None, "Supply the original image to read an updated list of regions.")
        preview.sync()
        data = preview.session.roi_manager.rois
        s.saved = dict(enumerate(data[:1000]))
        s.total = len(data)
        s.existing = 0
        s.initialized = True
        s.manager_stale = False
        clear(s)
    require(s.initialized, "Supply saved regions or start with a reset before referring to the list.")


def listed(s):
    require(
        len(s.saved) == s.total and s.total <= 1000 and all(isinstance(v, dict) for v in s.saved.values()),
        "Supply all saved regions or use a shorter list.",
    )
    rows = list(s.saved.values())
    require(
        all(
            isinstance(v.get("name", ""), str)
            and isinstance(v.get("position", {}), dict)
            and isinstance(v.get("axes", "czt"), str)
            for v in rows
        ),
        "Use valid saved regions.",
    )
    # Metadata from a preview can be supplied independently of the pixels.
    # Check its numeric geometry before applying any affine transformations.
    checked = []
    for row in rows:
        points = row.get("points", [])
        require(isinstance(points, list), "Provide valid saved points.")
        s.budget += len(points) + 1
        require(s.budget <= 250000, "Simplify the saved outlines or shorten the recording.")
        v = s.validate(row)
        coords = {
            k: integer(n, k, 0, 1000000) for k, n in row.get("position", {}).items() if k in ("c", "z", "t")
        }
        from regions import attributes

        checked.append(attributes(row, dict(v, position=coords)))
    return checked


def statement(s, name, args):
    from region_series import change

    if name in ALIASES:
        key = ALIASES[name]
    else:
        require(args and isinstance(args[0], str), "Choose a saved-region command.")
        key = args[0].strip().lower()
        args = args[1:]
    if key == "select" and len(args) == 1 and isinstance(args[0], list):
        items = [integer(v, "region index", 0, 4999) for v in args[0]]
        if s.initialized and not s.manager_stale:
            require(all(i < s.total for i in items), "Choose existing saved regions.")
        return choose(s, items, True)
    if key in ("select group", "select position"):
        s.manager()
        rows = listed(s)
        if key == "select group":
            require(len(args) == 1, "Give the region group number.")
            group = integer(args[0], "group", 0, 255)
            ids = [i for i, r in enumerate(rows) if r.get("group", 0) == group]
        else:
            require(len(args) == 3, "Give channel, slice and time. Zero matches any position on that axis.")
            axes = position_args(s.frame, args)
            ids = [
                i
                for i, r in enumerate(rows)
                if all(
                    not n or (k in r.get("axes", "czt") and r.get("position", {}).get(k, -1) == n - 1)
                    for k, n in axes.items()
                )
            ]
        require(ids, "No saved regions match. Check the group or plane.")
        return choose(s, ids, True)
    if key == "deselect" and not args:
        clear(s)
        return "@list", []
    selected = s.multiple if s.multiple is not None else ([s.selected] if s.selected >= 0 else [])
    spec = ranges(selected)
    require(len(spec) <= 2048, "Choose fewer disjoint regions.")
    if s.multiple is not None:
        clear(s)
    if key in VISIBLE and not args:
        s.frame.notes.append(
            "The region overlay shows a snapshot at this step. Repeat Show All after changing the list."
        )
        return command("regions.manage", dict(action=VISIBLE[key]))
    if key in MEASURE and not args:
        single = key == "measure"
        long = single or key == "multi-measure one"
        p = dict(
            indices=spec,
            planes="Saved positions" if single else "All planes",
            layout="One row per region" if long else "One row per plane",
            append=single or key == "multi-measure append",
        )
        if s.initialized and not s.manager_stale:
            require(s.total > 0, "Save regions before measuring the list.")
        if not single:
            s.frame.notes.append(
                "Multi Measure scans C, Z and time with channels varying fastest. The table includes Ch, Slice and Frame."
            )
        return command("regions.readout", p)
    if key in ("rename", "update"):
        require(len(selected) == 1, "Select one saved region before renaming or updating it.")
    p = change_args(s.frame, key, args, spec)
    if p["action"] == "Clear":
        s.saved = {}
        s.total = s.existing = 0
        s.initialized = True
        s.manager_stale = False
        clear(s)
    elif (s.initialized and not s.manager_stale) or (
        s.manager_stale and s.frame.readings and s.frame.readings.context is not None
    ):
        s.manager()
        rows = listed(s)
        active = s.current() if key == "update" else None
        if key == "update":
            require(active["type"] != "mask", "Draw a vector region for an update.")
        result = change(rows, p, active, s.frame.shape)
        s.saved = dict(enumerate(result))
        s.total = len(result)
        if key in ("delete", "sort"):
            clear(s)
        if key == "update":
            s.change(result[selected[0]])
        if (
            key == "rename"
            and isinstance(s.active, dict)
            and s.active.get("name") == rows[selected[0]].get("name")
        ):
            s.change(dict(s.active, name=result[selected[0]]["name"]))
    return command("regions.manage", p)


def recording(key, p):
    from ijm import quoted, argument_list
    from region_series import selected

    ids = selected(p["indices"], 5000) if p["indices"].strip() else []
    prefix = 'roiManager("Deselect");\n'
    if ids:
        if len(ids) == 1:
            # One numeric argument to newArray is a length. An explicit array
            # assignment keeps the current drawing available for Update.
            prefix = f'cfPick = newArray(1);\ncfPick[0] = {ids[0]};\nroiManager("Select", cfPick);\n'
        else:
            prefix = 'roiManager("Select", newArray(' + argument_list(ids) + "));\n"

    def cmd(label):
        return "roiManager(" + quoted(label) + ");"

    if key == "regions.readout":
        if p["planes"] == "Saved positions" and p["layout"] == "One row per region" and p["append"]:
            return prefix + cmd("Measure")
        require(p["planes"] == "All planes", "Use saved positions with Append or measure the whole stack.")
        if p["layout"] == "One row per plane":
            return prefix + cmd("Multi-measure append" if p["append"] else "Multi Measure")
        require(not p["append"], "Use a Cellfolio recipe to append individual rows for each plane.")
        return prefix + cmd("Multi-measure one")
    action = p["action"]
    if action == "Clear":
        return cmd("Reset")
    if action == "Sort by name":
        return cmd("Sort")
    for title, value in VISIBLE.items():
        if action == value:
            require(
                action == "Hide outlines"
                or (not ids and p.get("color", "#FFCC21").lower() == "#ffcc21" and p.get("width", 1.5) == 1.5),
                "Keep selected outlines or a custom outline style in a Cellfolio recipe.",
            )
            return cmd(title.title())
    if action in ("Delete", "Update", "Rename"):
        require(
            (len(ids) == 1 or action == "Delete" and ids),
            "Choose one region by number, or use explicit numbers to delete.",
        )
        return prefix + (
            cmd(action) if action != "Rename" else 'roiManager("Rename", ' + quoted(p["label"]) + ");"
        )
    if action == "Set group":
        return prefix + "RoiManager.setGroup(" + str(p["group"]) + ");"
    if action == "Set position":
        return prefix + "RoiManager.setPosition(" + argument_list([p[k] for k in "czt"]) + ");"
    if action == "Move":
        return prefix + "RoiManager.translate(" + argument_list([p["dx"], p["dy"]]) + ");"
    if action == "Scale" and p["pivot"] != "Custom":
        flag = "true" if p["pivot"] == "Region center" else "false"
        return prefix + "RoiManager.scale(" + argument_list([p["sx"], p["sy"]]) + ", " + flag + ");"
    if action == "Rotate" and p["pivot"] != "Image origin":
        coords = [p["cx"], p["cy"]] if p["pivot"] == "Custom" else []
        return prefix + "RoiManager.rotate(" + argument_list([p["angle"], *coords]) + ");"
    raise ValueError("Keep this saved-region edit in a Cellfolio recipe.")
