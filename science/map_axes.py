"""Independent horizontal and vertical units for scans and polar projections.

The shared spatial calibration stays in pixels on mixed maps. A single physical
unit would give ordinary length and area tools invalid dimensions. Axis metadata
is kept separately so placement can display distance, time or angle correctly.
"""

from __future__ import annotations

import math


def _axis(label, unit, step, count):
    return dict(label=label, unit=unit, start=0.0, step=float(step), count=count)


def _reverse(axis):
    return {**axis, "start": axis["start"] + (axis["count"] - 1) * axis["step"], "step": -axis["step"]}


def _scaled(axis, count):
    factor = axis["count"] / count
    return {
        **axis,
        "start": axis["start"] + (factor - 1) * 0.5 * axis["step"],
        "step": axis["step"] * factor,
        "count": count,
    }


def _shift(axis, n, count):
    return {**axis, "start": axis["start"] + n * axis["step"], "count": count}


def _new_axes(key, source, out, params):
    cal = out.calibration
    if key == "scan.map":
        return out.metadata.get("scan_axes")
    if key == "tracking.kymograph":
        time = params.get("axis", "T") == "T"
        has_time = time and cal.frame_interval and cal.frame_interval > 0
        y_unit = (cal.time_unit if has_time else "frame") if time else cal.unit
        return dict(
            x=_axis(out.metadata["x_axis"], cal.unit, cal.pixel_width, out.width),
            y=_axis(out.metadata["y_axis"], y_unit, cal.pixel_height, out.height),
        )
    if key == "image.warp_polar":
        original = source.calibration
        log = out.metadata.get("polar") == "log"
        square = math.isclose(original.pixel_width, original.pixel_height, rel_tol=1e-8)
        # One radial increment has no constant physical length for log
        # spacing or for a polar transform of non-square source pixels.
        unit = original.unit if square and not log else "pixel"
        step = 1 if log else float(out.metadata["radius"]) / out.width
        if square and not log:
            step *= original.pixel_width
        label = "Log radius · column (px)" if log else "Radius (" + unit + ")"
        return dict(
            x=_axis(label, unit, step, out.width),
            y=_axis("Angle (°)", "°", 360.0 / out.height, out.height),
        )


def _transform(key, axes, out, params, roi):
    from lumen.core import roi as regions

    x, y = axes["x"], axes["y"]
    if key == "image.rotate90":
        right = params.get("direction", "Right") == "Right"
        return {"x": _reverse(y) if right else y, "y": x if right else _reverse(x)}
    if key in ("image.flip_h", "image.flip_v"):
        if roi and regions.is_area(roi):
            return None
        return dict(
            x=_reverse(x) if key == "image.flip_h" else x, y=_reverse(y) if key == "image.flip_v" else y
        )
    if key == "image.scale":
        if params.get("keep_canvas") and not params.get("create_new", True):
            return None
        return dict(x=_scaled(x, out.width), y=_scaled(y, out.height))
    if key == "image.crop" or (
        key == "image.duplicate" and params.get("crop_to_selection", True) and roi and regions.is_area(roi)
    ):
        left, top, _, _ = regions.bounding_box(roi)
        return dict(
            x=_shift(x, max(0, round(left)), out.width),
            y=_shift(y, max(0, round(top)), out.height),
        )
    if key.startswith(("image.transform", "registration.")) or key in {
        "image.rotate",
        "image.canvas_size",
        "image.perspective",
        "image.shear",
        "image.translate",
        "image.bin",
        "image.set_scale_from_line",
        "image.properties",
        "image.auto_crop",
        "image.from_results",
        "stacks.straighten",
        "stacks.reslice",
        "scan.straighten",
        "process.fft",
        "process.inverse_fft",
    }:
        return None
    if out.width == x["count"] and out.height == y["count"]:
        return axes
    return None


def update(key, source, out, params, roi, notes):
    """Update only the output. Copies may share the old metadata dictionary values."""
    make = key in ("tracking.kymograph", "image.warp_polar", "scan.map")
    previous = source.metadata.get("scan_axes")
    if make:
        axes = _new_axes(key, source, out, params)
    elif previous:
        if (
            out is not source
            and "scan_axes" not in out.metadata
            and key not in {"image.scale", "image.duplicate"}
        ):
            return
        axes = _transform(key, previous, out, params, roi)
    else:
        return
    if not axes:
        out.metadata.pop("scan_axes", None)
        notes.append(
            "This transform removed the map coordinates. Check the calibration before placing a scale bar."
        )
        return
    out.metadata["scan_axes"] = axes
    if axes["x"]["unit"] != axes["y"]["unit"]:
        cal = out.calibration
        cal.unit = "pixel"
        cal.pixel_width = cal.pixel_height = cal.pixel_depth = 1.0
        if make:
            notes.append(
                "Different axis units. Planar measurements use pixels. Place the map to add an axis-specific scale bar."
            )
