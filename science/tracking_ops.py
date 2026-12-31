"""Trajectory exchange, spot corrections, and calibrated motion in an isolated Lumen session."""

from __future__ import annotations

from collections import defaultdict
import csv
import io
import json
from pathlib import Path
import re
import tempfile
import xml.etree.ElementTree as ET
import zipfile

from defusedxml.ElementTree import fromstring
import numpy as np
from lumen.core.ops import tracking as tr, tracking_extra as extra
from lumen.core.registry import op, OpResult, Param, OpContext

from core import clean, finite, integer, require
from pixel_ops import choice, check, count

CATEGORY = "Tracking/Trajectories"
EXPORTS = ("trackmate", "track_features", "tracks_csv")
MAX_SPOTS = 20000
MAX_EDGES = 48000
XML_LIMIT = 12 * 1024**2
ID_LIMIT = 2147483647
MODEL_HELP = {
    "coordinates": "X and Y are measured in pixels from the top left corner. The first pixel center is 0.5, 0.5. Frame t and slice z start at 0. Radius r is in pixels.",
    "inspect": "Request includeTracks to see current spot IDs and directed edges. Each change operates on the result of earlier changes. New IDs must be unused nonnegative integers. Edges connect different frames, with direction inferred from time.",
    "changes": [
        {"action": "add", "id": 43, "x": 12.5, "y": 14.5, "t": 0, "r": 3},
        {"action": "add", "id": 44, "x": 17.5, "y": 14.5, "t": 1, "r": 3},
        {"action": "link", "a": 43, "b": 44},
        {"action": "move", "id": 44, "x": 19.5},
        {"action": "style", "id": 43, "name": "Path A", "color": "#12b8da"},
        {"action": "unlink", "a": 43, "b": 44},
        {"action": "delete", "id": 44},
    ],
    "style": "Apply a name or color to the final track containing spot id. Delete a point to remove its incident edges. Use link to reconnect neighbors, including splits and merges.",
}


def sid(value):
    return integer(value, "spot ID", 0, ID_LIMIT)


def title(name):
    require(
        isinstance(name, str) and 1 <= len(name.strip()) <= 120 and not re.search(r"[\x00-\x1f]", name),
        "Use short, single-line track names.",
    )
    return name.strip()


def color(value):
    require(
        isinstance(value, str) and re.fullmatch(r"#[a-fA-F0-9]{6}", value), "Choose a six-digit track color."
    )
    return value


def model(session, img):
    ctx = OpContext(session, image=img)
    tracks, pool, spots = extra._model(ctx, img)
    require(
        len(spots) <= MAX_SPOTS,
        "Select a smaller area with up to 20,000 spots to edit or inspect trajectories.",
    )
    parts = []
    total = 0
    for t in tracks:
        edges = tr._track_edges(t)
        total += len(edges)
        require(total <= MAX_EDGES, "Inspect fewer track edges at a time.")
        parts.append(
            {
                "id": str(t["id"]),
                "name": str(t["name"])[:120],
                "color": t["color"],
                "spots": [int(p["id"]) for p in t["spots"]],
                "edges": edges,
                "summary": t["stats"],
            }
        )
    return clean(
        dict(
            spots=[
                {
                    k: p[k]
                    for k in ("id", "x", "y", "r", "t", "z", "quality", "intensity", "name", "manual")
                    if k in p
                }
                for p in spots.values()
            ],
            tracks=parts,
            display=extra.display_settings(session),
            palette=tr.PALETTE,
        )
    )


def store(session, img, spots, tracks, origin):
    session.settings.update(
        spots=spots,
        tracks=tracks,
        tracks_image=img.id,
        spots_meta={
            "image_id": img.id,
            "image_name": img.name,
            "channel": img.display.c,
            "radius_px": float(np.median([p["r"] for p in spots])) if spots else tr.MANUAL_RADIUS,
            "threshold": 0.0,
            "detector": origin,
        },
    )


def edge(spots, a, b):
    require(a in spots and b in spots, "Select two existing spots.")
    ta, tb = spots[a]["t"], spots[b]["t"]
    require(ta != tb, "Link two spots from different frames.")
    return (a, b) if ta < tb else (b, a)


def parse_model(text, img, only_filtered, units):
    try:
        # Never pass XML paths, embedded macros, readers or plugin settings to ImageJ.
        root = fromstring(text.encode("utf-8"), forbid_dtd=True, forbid_entities=True, forbid_external=True)
    except Exception:
        raise ValueError("Choose a valid TrackMate XML file without external references.") from None
    model = root if root.tag == "Model" else root.find("Model")
    require(model is not None, "This file has no TrackMate Model.")
    info = root.find("Settings/ImageData")
    cal = img.calibration
    pw, ph, pd, dt = 1.0, 1.0, 1.0, 1.0
    if units == "From file":

        def size(key, default):
            return finite(info.get(key, default) if info is not None else default, key, 1e-15, 1e12)

        pw, ph, pd = (
            size("pixelwidth", cal.pixel_width),
            size("pixelheight", cal.pixel_height),
            size("voxeldepth", cal.pixel_depth),
        )
        if info is not None:
            dt = finite(info.get("timeinterval", cal.frame_interval or 1), "Time interval", 0, 1e12) or 1.0
        else:
            dt = cal.frame_interval or 1.0
    spots = {}
    for group in model.iter("SpotsInFrame"):
        for el in group.findall("Spot"):
            i = sid(el.get("ID"))
            require(i not in spots and len(spots) < MAX_SPOTS, "Choose up to 20,000 spots with unique IDs.")
            t = el.get("FRAME", group.get("frame"))
            if t is None:
                t = round(finite(el.get("POSITION_T"), "Time") / dt)
            pos = {
                "x": finite(el.get("POSITION_X"), "X") / pw + tr.TM_OFFSET,
                "y": finite(el.get("POSITION_Y"), "Y") / ph + tr.TM_OFFSET,
            }
            require(
                0 <= pos["x"] <= img.width and 0 <= pos["y"] <= img.height,
                "Some positions lie outside the image. Check the source and coordinate units.",
            )
            p = dict(
                id=i,
                t=integer(t, "Frame", 0, img.nt - 1),
                z=integer(round(finite(el.get("POSITION_Z", 0), "Z") / pd), "Slice", 0, img.nz - 1),
                **pos,
                r=finite(finite(el.get("RADIUS", tr.MANUAL_RADIUS * pw)) / pw, "Radius", 1e-8, 16384),
                quality=finite(el.get("QUALITY", 1), "Quality"),
                trackmate_id=i,
                intensity=float("nan"),
            )
            if el.get("name"):
                p["name"] = title(el.get("name"))
            for key, local in tr._TM_SPOT_INTENSITY:
                value = tr._attr_float(el, key, tr._attr_float(el, key.replace("_CH1", "")))
                if np.isfinite(value):
                    p[local] = value
            if el.get("VISIBILITY") is not None:
                p["visibility"] = integer(el.get("VISIBILITY"), "Visibility", 0, 1)
            spots[i] = p
    require(spots, "This model has no spots.")
    visible = model.find("FilteredTracks")
    keep = (
        {sid(el.get("TRACK_ID")) for el in visible.findall("TrackID")}
        if only_filtered and visible is not None
        else None
    )
    tracks = []
    seen = set()
    used = set()
    n = 0
    for el in model.iter("Track"):
        k = sid(el.get("TRACK_ID", len(seen)))
        require(k not in seen, "Track IDs must be unique.")
        seen.add(k)
        if keep is not None and k not in keep:
            continue
        edges = set()
        members = set()
        for attr in el.findall("Edge"):
            a, b = edge(spots, sid(attr.get("SPOT_SOURCE_ID")), sid(attr.get("SPOT_TARGET_ID")))
            n += 1
            require(n <= MAX_EDGES, "Use a model with fewer than 48,000 links.")
            edges.add((a, b))
            members.update([a, b])
        if not members and el.get("CELLFOLIO_SPOT") is not None:
            i = sid(el.get("CELLFOLIO_SPOT"))
            require(i in spots, "A single-spot track refers to a missing spot.")
            members.add(i)
        if not members:
            continue
        require(not used.intersection(members), "Each spot must belong to at most one track.")
        used.update(members)
        ids = sorted(members, key=lambda i: (spots[i]["t"], i))
        idx = {i: j for j, i in enumerate(ids)}
        values = [spots[i] for i in ids]
        links = sorted(edges)
        stats = tr._track_stats(img, values, list(range(len(ids))), [(idx[a], idx[b]) for a, b in links])
        tracks.append(
            dict(
                id=str(k),
                name=title(el.get("name") or f"Track {k}"),
                color=color(el.get("CELLFOLIO_COLOR") or tr.PALETTE[len(tracks) % len(tr.PALETTE)]),
                spots=values,
                edges=[list(v) for v in links],
                stats=stats,
                trackmate_id=k,
            )
        )
    return list(spots.values()), tracks


@op(
    "tracking.load_model",
    "Import track model XML",
    CATEGORY,
    kind="analysis",
    roi_aware=False,
    keywords=["Fiji", "TrackMate", "import tracks", "XML", "spot tracking", "time lapse", "lineage"],
    params=[
        Param(
            "xml",
            "text",
            "",
            "Model XML",
            help="Choose a TrackMate XML file, or supply the Model XML directly. The image must already be open.",
        ),
        check("only_filtered", "Use visible tracks only", True),
        choice(
            "units",
            "Position units",
            ["From file", "Pixels"],
            help="Convert coordinates to pixels using the file scale or read pixels directly. Measurements use the current image calibration.",
        ),
        check("regions", "Save spot regions by frame", advanced=True),
    ],
)
def load(ctx, xml, only_filtered, units, regions):
    """Import points and their links, including splits and merges. Replaces tracking on this image. Spot features use channel 1 when present. Sub-slice Z is rounded to the closest plane."""
    img = ctx.img
    points, tracks = parse_model(xml, img, only_filtered, units)
    tr._tracks_for_image(ctx, img, create=True)
    tr._forget_undo(ctx.session, img)
    store(ctx.session, img, points, tracks, "TrackMate")
    res = extra._commit(ctx, img, tracks, f"Read {len(tracks)} tracks and {len(points)} spots.")
    if regions:
        res.rois_add = tr._spot_rois(img, points)
    return res


def manual(img, i, change, old):
    t = integer(change.get("t", old.get("t", img.display.t)), "Frame", 0, img.nt - 1)
    z = integer(change.get("z", old.get("z", img.display.z)), "Slice", 0, img.nz - 1)
    r = finite(change.get("r", old.get("r", tr.MANUAL_RADIUS)), "Radius", 0.125, 256)
    x = finite(change.get("x", old.get("x")), "X", 0, img.width)
    y = finite(change.get("y", old.get("y")), "Y", 0, img.height)
    saved = img.display.z
    try:
        img.display.z = z
        result = tr._manual_spot(img, x, y, t, r, i)
    finally:
        img.display.z = saved
    if "name" in old or "name" in change:
        result["name"] = title(change.get("name", old.get("name")))
    return result


@op(
    "tracking.edit_model",
    "Edit trajectories",
    CATEGORY,
    kind="analysis",
    roi_aware=False,
    keywords=[
        "Fiji",
        "TrackMate",
        "manual tracking",
        "mark spots",
        "movie",
        "link",
        "split",
        "merge",
        "track editor",
        "lineage",
        "move",
        "annotate",
    ],
    params=[
        Param(
            "changes",
            "text",
            "[]",
            "Spot and link changes",
            help="JSON list. Add or move with id, x, y, t, z, r. Link or unlink a and b. Style a track by spot id, name and color. Delete by id. Positions are in pixels, t and z start at zero.",
        )
    ],
)
def edit(ctx, changes):
    """Mark spots by hand or correct a detection. Link across frames to follow an object or branch. Re-measure edited points in the current channel. Undo the whole edit as a single step."""
    from images import fields

    img = ctx.img
    try:
        edits = json.loads(changes)
    except Exception:
        raise ValueError("Provide spot and link changes as a JSON list.") from None
    require(isinstance(edits, list) and 1 <= len(edits) <= 3000, "Make one to 3,000 edits per step.")
    tracks, pool, spots = extra._model(ctx, img)
    require(len(spots) <= MAX_SPOTS, "Edit up to 20,000 spots.")
    links = set(e for t in tracks for e in tr._track_edges(t))
    touched = set()
    used = set(spots)
    styles = []
    tr._push_undo(ctx.session, img, tracks, "Edit trajectories")
    count = 0
    for cmd in edits:
        require(isinstance(cmd, dict), "Provide each change as an object.")
        action = cmd.get("action")
        if action in ("link", "unlink"):
            fields(cmd, {"action", "a", "b"})
            a, b = edge(spots, sid(cmd.get("a")), sid(cmd.get("b")))
            if action == "link":
                require((a, b) not in links, "The spots are already linked.")
                links.add((a, b))
                touched.update((a, b))
            else:
                require((a, b) in links, "Select an existing link to remove.")
                links.remove((a, b))
            continue
        i = sid(cmd.get("id"))
        if action == "add":
            require(i not in used, "Each new spot needs an unused ID.")
            used.add(i)
        else:
            require(i in spots, "Select an existing spot.")
        if action in ("add", "move"):
            fields(cmd, {"action", "id", "x", "y", "r", "t", "z", "name"})
            current = spots.get(i, {})
            p = manual(img, i, cmd, current)
            count += img.width * img.height
            require(count <= 1_000_000_000, "Edit fewer points or use smaller images.")
            if p["t"] != current.get("t") and current:
                require(
                    all(i not in link for link in links),
                    "Remove links before moving a point to a different frame.",
                )
            spots[i] = p
            touched.add(i)
        elif action == "delete":
            fields(cmd, {"action", "id"})
            del spots[i]
            links = {e for e in links if i not in e}
        elif action == "style":
            fields(cmd, {"action", "id", "name", "color"})
            style = {}
            if "name" in cmd:
                style["name"] = title(cmd["name"])
            if "color" in cmd:
                style["color"] = color(cmd["color"])
            require(style, "Choose a name or color for the trajectory.")
            styles.append((i, style))
            touched.add(i)
        else:
            raise ValueError("Choose add, move, link, unlink, style or delete.")
    require(len(spots) <= MAX_SPOTS and len(links) <= MAX_EDGES, "Reduce the number of spots or links.")
    seed = []
    for t in tracks:
        chosen = [spots[p["id"]] for p in t["spots"] if p["id"] in spots]
        if chosen:
            seed.append(dict(t, spots=chosen, edges=[]))
    rebuilt = extra._rebuild(
        ctx, img, seed, extra_spots=[spots[i] for i in sorted(touched) if i in spots], extra_edges=sorted(links)
    )
    by_id = {s["id"]: track for track in rebuilt for s in track["spots"]}
    for i, style in styles:
        if i in by_id:
            by_id[i].update(style)
    store(ctx.session, img, list(spots.values()), rebuilt, "Track editor")
    return extra._commit(
        ctx,
        img,
        rebuilt,
        f"Applied {len(edits)} edits · {len(spots)} spots · {len(links)} links · {len(rebuilt)} tracks.",
    )


def trajectory_units(img):
    c = img.calibration
    return (
        (c.unit or "pixel") if c.scaled else "px",
        (c.time_unit or "s") if c.frame_interval > 0 else "frame",
        c.frame_interval or 1.0,
    )


@op(
    "tracking.motion",
    "Mean squared displacement",
    CATEGORY,
    kind="analysis",
    roi_aware=False,
    keywords=[
        "MSD",
        "tracking",
        "lag",
        "time average",
        "mobility",
        "diffusion",
        "motility",
        "speed",
        "motion",
        "trajectory",
    ],
    params=[
        choice("axes", "Dimensions", ["XY", "XYZ", "X", "Y", "Z"]),
        count("max_lag", "Maximum lag in frames", 20, 1, 1000),
        count("minimum", "Minimum points per trajectory", 3, 2, 20000),
        choice("gaps", "Missing frames", ["Use exact time differences", "Exclude pairs crossing gaps"]),
        choice("weight", "Weighting", ["Equal weight per trajectory", "Equal weight per pair"]),
    ],
)
def motion(ctx, axes, max_lag, minimum, gaps, weight):
    """Average squared displacement over all eligible starting times. Branched tracks and paths with repeated frames are excluded. Compare mean per trajectory with pooled pairs. The SD describes variation across trajectories, not independent samples within a trajectory."""
    img, tracks, _ = tr._export_model(ctx)
    px, time, dt = trajectory_units(img)
    c = img.calibration
    scale = np.array([c.pixel_width, c.pixel_height, c.pixel_depth])
    choose = ["XYZ".index(k) for k in axes]
    applied = min(max_lag, img.nt - 1)
    require(applied >= 1, "Use a time series with at least two frames.")
    total = sum(len(t["spots"]) for t in tracks)
    require(total * applied <= 5_000_000, "Reduce the maximum lag or the number of spots.")
    across = defaultdict(list)
    records = []
    used = 0
    branched = 0
    for track in tracks:
        points = sorted(track["spots"], key=lambda p: p["t"])
        if len(points) < minimum:
            continue
        times = np.array([p["t"] for p in points], dtype=np.int64)
        ids = [int(p["id"]) for p in points]
        if np.any(np.diff(times) <= 0) or set(tr._track_edges(track)) != set(zip(ids, ids[1:])):
            branched += 1
            continue
        data = np.asarray([[p["x"], p["y"], p["z"]] for p in points]) * scale
        data = data[:, choose]
        valid = False
        for lag in range(1, min(applied, int(times[-1] - times[0])) + 1):
            start = np.arange(len(times))
            end = np.searchsorted(times, times + lag)
            keep = end < len(times)
            start, end = start[keep], end[keep]
            keep = times[end] - times[start] == lag
            if gaps.startswith("Exclude"):
                keep &= end - start == lag
            if not np.any(keep):
                continue
            delta = data[end[keep]] - data[start[keep]]
            d = np.sum(delta * delta, axis=1)
            mean = float(np.mean(d))
            across[lag].append((mean, len(d)))
            records.append(
                [track["name"], track["id"], lag, dt * lag, len(d), mean, float(np.mean(np.sqrt(d)))]
            )
            require(len(records) <= 100000, "Reduce the number of trajectories or the lag range.")
            valid = True
        used += int(valid)
    require(
        across,
        "No linear track has enough valid observations. Check the minimum length, branches and time range.",
    )
    rows = []
    for lag, values in sorted(across.items()):
        means, n = np.array(values, float).T
        avg = float(np.mean(means))
        pooled = float(np.average(means, weights=n))
        sd = float(np.std(means, ddof=1)) if len(means) > 1 else None
        rows.append([lag, lag * dt, len(values), int(np.sum(n)), avg, pooled, sd])
    title = f"Mean squared displacement · {axes}"
    x = f"Lag ({time})"
    y = f"MSD ({px}²)"
    idx = 4 if weight == "Equal weight per trajectory" else 5
    ctx.session.tables["Motion by trajectory"] = dict(
        columns=["Trajectory", "ID", "Lag (frames)", x, "Pairs", y, f"Mean distance ({px})"], rows=records
    )
    table = {
        "name": "Motion by lag",
        "columns": [
            "Lag (frames)",
            x,
            "Trajectories",
            "Pairs",
            f"Mean MSD ({px}²)",
            f"Pooled MSD ({px}²)",
            f"Between-track SD ({px}²)",
        ],
        "rows": rows,
    }
    plot = {
        "title": title,
        "x_label": x,
        "y_label": y,
        "x": [r[1] for r in rows],
        "series": [dict(name=weight, values=[r[idx] for r in rows])],
    }
    return OpResult(
        table=table,
        plot=plot,
        message=f"Used {used} of {len(tracks)} tracks · {branched} complex or disconnected tracks excluded. {weight}.",
    )


def csv_table(table):
    def safe(v):
        if isinstance(v, str) and re.match(r"\s*[=+\-@]", v):
            return "'" + v
        return v

    out = io.StringIO(newline="")
    writer = csv.writer(out)
    writer.writerow(table["columns"])
    for row in table["rows"]:
        writer.writerow([safe(v) for v in row])
    return out.getvalue().encode("utf-8")


def export(session, img, kind):
    from sequence import file

    ctx = OpContext(session, image=img)
    _, tracks, spots = tr._export_model(ctx)
    require(any(t["spots"] for t in tracks), "Add a spot to a trajectory first.")
    if kind == "trackmate":
        with tempfile.TemporaryDirectory(prefix="tracks-") as tmp:
            p = Path(tmp) / "model.xml"
            tr.export_trackmate_xml(ctx, path=str(p), include_unlinked=True)
            require(p.stat().st_size <= XML_LIMIT, "Export fewer than 12 MiB of tracks at a time.")
            root = fromstring(p.read_bytes(), forbid_dtd=True)
        im = root.find("Settings/ImageData")
        if im is not None:
            im.set("filename", "image.tif")
            im.set("folder", "")
        for el, t in zip(root.iter("Track"), tracks):
            if len(t["spots"]) == 1:
                el.set("CELLFOLIO_SPOT", str(t["spots"][0]["id"]))
            el.set("CELLFOLIO_COLOR", t["color"])
        data = ET.tostring(root, encoding="utf-8", xml_declaration=True)
        require(len(data) <= XML_LIMIT, "Use fewer trajectories to keep the XML below 12 MiB.")
        return dict(**file(data, "application/xml", "xml"), basename="TrackMate")
    tables = extra.build_feature_tables(session, img, tracks, True)
    if kind == "tracks_csv":
        return dict(**file(csv_table(tables[0]), "text/csv", "csv"), basename="spots")
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED) as z:
        for name, tab in zip(("spots", "edges", "tracks"), tables):
            z.writestr(name + ".csv", csv_table(tab))
        px, time, _ = trajectory_units(img)
        z.writestr(
            "units.json",
            json.dumps(
                dict(
                    space=px,
                    time=time,
                    origin="Pixel centers at integers, frames start at zero. TrackMate conventions.",
                )
            ),
        )
    return dict(**file(out.getvalue(), "application/zip", "zip"), basename="track-features")


VIEW_TITLES = [
    "XY paths",
    "Distance from start",
    "Step speed",
    "X position",
    "Y position",
    "Z position",
    "Spot radius",
    "Mean intensity",
    "Detection quality",
]


@op(
    "tracking.profiles",
    "Plot trajectories",
    CATEGORY,
    kind="analysis",
    roi_aware=False,
    keywords=[
        "Fiji",
        "TrackMate",
        "track chart",
        "XY",
        "speed profile",
        "motion",
        "trajectory",
        "intensity over time",
        "migration plot",
        "spider plot",
    ],
    params=[
        choice("view", "Plot", VIEW_TITLES),
        Param("tracks", "string", "", "Track IDs", help="All tracks by default. Separate IDs with a comma."),
        check(
            "align",
            "Start each trajectory at the origin",
            True,
            help="Use elapsed time and subtract the first position of each track. Distance and speed include Z.",
        ),
        check("marks", "Show spot positions", True),
        check("colors", "Use trajectory colors", True),
        count("minimum", "Minimum points per trajectory", 2, 1, 20000),
        check("break_gaps", "Break across missing frames", False, advanced=True),
    ],
)
def profiles(ctx, view, tracks, align, marks, colors, minimum, break_gaps):
    """Plot paths at equal spatial scale or compare trajectories over time. Splits and merges follow their recorded links. Positions use TrackMate pixel centers. Step speeds use the elapsed time between detections."""
    img, items, _ = tr._export_model(ctx)
    px, time, dt = trajectory_units(img)
    c = img.calibration
    scale = np.array([c.pixel_width, c.pixel_height, c.pixel_depth])
    selected = None
    if tracks.strip():
        require(re.fullmatch(r"[,\s0-9]+", tracks), "Use numeric trajectory IDs separated by commas.")
        selected = {sid(v) for v in re.split(r"[,\s]+", tracks.strip()) if v}
        require(
            selected and selected.issubset({int(t["id"]) for t in items}),
            "Select trajectory IDs present in this image.",
        )
    rows = []
    lines = []
    palette = []
    xy = view == VIEW_TITLES[0]
    x = f"X ({px})" if xy else f"{'Elapsed time' if align else 'Time'} ({time})"
    y = [
        f"Y ({px})",
        f"Distance ({px})",
        f"Speed ({px}/{time})",
        f"X ({px})",
        f"Y ({px})",
        f"Z ({px})",
        f"Radius ({px})",
        "Mean intensity",
        "Quality",
    ][VIEW_TITLES.index(view)]

    def pos(p):
        return np.array([p["x"] - tr.TM_OFFSET, p["y"] - tr.TM_OFFSET, p["z"]]) * scale

    for t in items:
        if selected is not None and int(t["id"]) not in selected:
            continue
        if len(t["spots"]) < minimum:
            continue
        first = min(t["spots"], key=tr._spot_key)
        offset = pos(first)
        initial = len(lines)
        idx = len(palette)

        def draw(pts):
            if not pts:
                return
            lines.append(
                dict(
                    shape="linepoints" if marks or len(pts) == 1 else "line",
                    points=pts,
                    name=t["name"],
                    paint=idx,
                    continueSeries=len(lines) > initial,
                )
            )
            require(len(lines) <= 384, "Choose fewer tracks or allow paths to cross gaps.")

        for branch, pts in enumerate(tr._branches(t)):
            previous = None
            part = []
            for p in pts:
                if previous is not None and break_gaps and p["t"] > previous["t"] + 1:
                    draw(part)
                    part = []
                    previous = None
                v = pos(p)
                coord = v - offset if align else v
                a = coord[0] if xy else (p["t"] - (first["t"] if align else 0)) * dt
                if xy:
                    b = coord[1]
                elif view == "Distance from start":
                    b = np.linalg.norm(v - offset)
                elif view == "Step speed":
                    b = (
                        np.linalg.norm(v - pos(previous)) / ((p["t"] - previous["t"]) * dt)
                        if previous is not None and p["t"] > previous["t"]
                        else None
                    )
                elif view.endswith("position"):
                    b = coord["XYZ".index(view[0])]
                elif view == "Spot radius":
                    b = p["r"] * c.pixel_width
                elif view == "Mean intensity":
                    b = p.get("intensity")
                else:
                    b = p.get("quality")
                previous = p
                if b is None or not np.isfinite(b):
                    draw(part)
                    part = []
                    continue
                rows.append([t["id"], t["name"], branch + 1, p["id"], p["t"], a, b])
                require(len(rows) <= 50000, "Select fewer trajectories for a graph.")
                part.append([float(a), float(b)])
            draw(part)
        if len(lines) > initial:
            palette.append(t["color"])
    require(lines, "No matching measurements. Check the ID list, minimum length and time series.")
    plot = dict(title=view, x=x, y=y, series=lines, equal=xy, invertY=xy, legend=len(palette) <= 10)
    if colors:
        plot["colors"] = palette
    table = {
        "name": "Trajectory coordinates",
        "columns": ["Track ID", "Trajectory", "Branch", "Spot ID", "Frame", x, y],
        "rows": rows,
    }
    return OpResult(
        table=table,
        plot={"trajectory": plot},
        message=f"{view} · {len(palette)} trajectories · {len(rows)} plotted positions.",
    )
