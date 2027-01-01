"""Bounded numeric queries for the recording translator, in active C/Z/T order."""

from __future__ import annotations

import numpy as np
from core import integer, finite, require
from ijm_preview import Preview

STATS = {"getRawStatistics", "getStatistics"}
OUTPUTS = STATS | {"getThreshold", "getHistogram"}
READS = {"getPixel", "getValue", "getProfile", "getResult", "getResultString", "nResults", "bitDepth"}
MAX_ARRAY = 65536
MAX_AREA = 16_777_216


def checked(value, name):
    return finite(value, name, -1e12, 1e12)


def histogram(data, count=256, bounds=None):
    """Use one common bin scale for the entire selection, even across tiles."""
    from lumen.core.ops._imagej_measure import macro_histogram

    if bounds is not None:
        require(data.dtype != np.uint8, "Set histogram limits on a 16-bit or floating-point plane.")
        lo, hi = bounds
        require(hi > lo, "Use increasing histogram limits.")
        if data.dtype == np.uint16:
            require(
                0 <= lo < hi <= 65535 and lo.is_integer() and hi.is_integer(),
                "Set whole 16-bit limits between 0 and 65,535.",
            )
    if data.dtype == np.uint16 and count == 65536:
        require(bounds is None, "Omit limits for a full 16-bit histogram.")
        return np.arange(count), np.bincount(data, minlength=count)
    if bounds is None and data.dtype != np.uint8:
        bounds = [float(data.min()), float(data.max())]
    counts = np.zeros(count, np.int64)
    for start in range(0, len(data), 131072):
        block = data[start : start + 131072].reshape(1, -1)
        if bounds and (block.max() < bounds[0] or block.min() > bounds[1]):
            # Still ask for the common bin coordinates if every sample is outside.
            if start:
                continue
        levels, partial = macro_histogram(block, None, None, count, *(bounds or []))
        counts += partial
    return levels, counts


class Pixels(Preview):
    def profile(self, plane):
        from lumen.core.ops._imagej_roi import profile_plot
        from lumen.core.roi import line_length, int_bounds

        roi = self.roi
        require(
            roi and roi["type"] in ("rect", "line", "polyline"), "Draw a rectangle or a line for a profile."
        )
        if roi["type"] == "rect":
            x, y, w, h = int_bounds(roi)
            require(1 <= w <= MAX_ARRAY and 0 < w * h <= MAX_AREA, "Use a smaller rectangle for the profile.")
            self.spend(w * h)
            plane = plane[y : y + h, x : x + w]
            roi = dict(type="rect", x=0, y=0, w=w, h=h)
        else:
            samples = line_length(roi) + 2
            require(
                samples <= MAX_ARRAY and samples * roi.get("width", 1) <= 1_000_000,
                "Draw a shorter or thinner line for the profile.",
            )
            self.spend(samples * roi.get("width", 1))
        p = profile_plot(plane, roi)
        require(
            0 < p.size <= MAX_ARRAY and np.isfinite(p).all() and np.abs(p).max() <= 1e12,
            "Choose a profile with finite values inside the image.",
        )
        return p

    def area(self, img):
        from lumen.core.roi import roi_rect_mask, int_bounds
        from lumen.core.ops._imagej_measure import clip_rect_mask

        plane = img.current_plane()
        roi = self.roi
        if roi and roi["type"] in ("line", "polyline"):
            require(roi.get("width", 1) <= 1, "Use getProfile for a wide line.")
            p = self.profile(plane)
            if (
                roi["type"] == "line"
                and (roi["x1"] == roi["x2"] or roi["y1"] == roi["y2"])
                and all(float(roi[k]).is_integer() for k in ("x1", "x2", "y1", "y2"))
            ):
                p = p[:-1]
            data = p.astype(np.float32)
        elif roi and roi["type"] == "point":
            require(len(roi["points"]) == 1, "Use Measure and getResult for a list of points.")
            x, y = np.floor(np.asarray(roi["points"][0]) + 0.5).astype(int)
            require(0 <= x < plane.shape[1] and 0 <= y < plane.shape[0], "Move the point inside the image.")
            data = plane[y : y + 1, x : x + 1].ravel()
        else:
            if roi:
                _, _, w, h = int_bounds(roi)
                require(w * h <= MAX_AREA, "Use a smaller selection to read pixels.")
            rect, mask = roi_rect_mask(roi, plane.shape)
            (x, y, w, h), mask = clip_rect_mask(rect, mask, img.width, img.height)
            require(0 < w * h <= MAX_AREA, "Choose an area up to 16 million pixels for a recorder query.")
            self.spend(w * h)
            part = plane[y : y + h, x : x + w]
            data = part.ravel() if mask is None else part[np.asarray(mask, bool)]
        if data.dtype.kind == "f":
            require(not np.isinf(data).any(), "Use a region without infinite values.")
            if np.isnan(data).any():
                self.frame.notes.append("Statistics skip missing pixels.")
                data = data[np.isfinite(data)]
        require(len(data) > 0, "Select an area containing finite pixels.")
        return data

    def output(self, name, line, count, args):
        img = self.sync()
        require(not img.rgb, "Split RGB channels before reading intensity statistics.")
        if name == "getThreshold":
            r = self.session.thresholds.get(img.id) or {}
            lo, hi = [checked(r.get(k, -1), k) for k in ("lower", "upper")]
            self.add(name, line, lower=lo, upper=hi)
            return [lo, hi]
        data = self.area(img)
        if name == "getHistogram":
            require(len(args) in (1, 3), "Supply a bin count and optional lower and upper limits.")
            bins = integer(args[0], "bins", 1, MAX_ARRAY)
            bounds = [checked(x, "limit") for x in args[1:]] or None
            levels, frequencies = histogram(data, bins, bounds)
            self.add(name, line, bins=bins, pixels=int(frequencies.sum()), peak=int(np.argmax(frequencies)))
            return [levels.tolist(), frequencies.tolist()]
        raw = name == "getRawStatistics"
        n = len(data)
        area = n if raw else checked(n * img.calibration.pixel_width * img.calibration.pixel_height, "area")
        mean = checked(np.mean(data, dtype=np.float64), "mean")
        lo, hi = checked(data.min(), "minimum"), checked(data.max(), "maximum")
        values = [area, mean, lo, hi]
        details = dict(zip(("pixels" if raw else "area", "mean", "min", "max"), values[:count]))
        if not raw:
            details["areaUnit"] = str(img.calibration.unit or "px")[:20] + "²"
        if count >= 5:
            sd = checked(np.std(data, ddof=1, dtype=np.float64), "standard deviation") if n > 1 else 0
            values.append(sd)
            details["sd"] = sd
        if count == 6:
            if raw and data.dtype == np.uint16:
                hist = np.bincount(data)
            else:
                hist = histogram(data)[1]
            details["bins"] = len(hist)
            values.append(hist.tolist())
        self.add(name, line, **details)
        return values[:count]

    def value(self, name, line, args):
        from lumen.core.ops._imagej_measure import interpolated_value

        img = self.sync()
        rows = self.session.results.rows
        if name in ("nResults", "bitDepth"):
            require(not args, "Read the value without arguments.")
            value = len(rows) if name == "nResults" else (24 if img.rgb else int(img.dtype.itemsize * 8))
            self.add(name, line, value=value)
            return value
        if name in ("getResult", "getResultString"):
            require(
                len(args) in (1, 2) and isinstance(args[0], str),
                "Give a Results column and an optional row number.",
            )
            require(rows, "Run Measure before reading Results.")
            row = integer(args[1], "row", -1, len(rows) - 1) if len(args) == 2 else -1
            if row == -1:
                row = len(rows) - 1
            col = args[0]
            require(
                col in rows[row] and rows[row][col] is not None,
                "Use a column in that Results row. Available columns include "
                + ", ".join(list(rows[row])[:10])[:150]
                + ".",
            )
            result = rows[row][col]
            if name == "getResultString":
                self.add(name, line, row=row, column=col[:64])
                return str(result)[:512]
            v = checked(result, "numeric result")
            self.add(name, line, row=row, column=col[:64], value=v)
            return v
        require(not img.rgb, "Split RGB channels before reading individual pixels.")
        plane = img.current_plane()
        if name == "getProfile":
            require(not args, "Read a profile without arguments.")
            v = self.profile(plane)
            self.add(name, line, samples=len(v), min=float(v.min()), max=float(v.max()))
            return v.tolist()
        if name == "getPixel" and len(args) == 1:
            y, x = divmod(integer(args[0], "pixel", 0, plane.size - 1), img.width)
        else:
            require(len(args) == 2, "Give X and Y in image pixels.")
            x, y = [checked(a, "coordinate") for a in args]
        require(0 <= x < img.width and 0 <= y < img.height, "Choose a pixel inside the active plane.")
        value = float(plane[int(y), int(x)]) if x == int(x) and y == int(y) else interpolated_value(plane, x, y)
        value = checked(value, "pixel value")
        self.add(name, line, x=x, y=y, value=value)
        return value
