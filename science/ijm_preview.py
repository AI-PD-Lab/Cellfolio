"""On-demand recorder measurements using a private, bounded Image Lab session.

A recording is data, never a program. Only the listed Cellfolio operations may
precede a pixel query. The validated recipe, not recorder text, is what runs.
"""

from __future__ import annotations

from copy import deepcopy
from core import require

# These do not modify an image's pixel storage. Selection snapshots and table
# changes are private to the recorder. All other supported operations copy first.
READ_ONLY = {
    "analyze.measure",
    "analyze.clear_results",
    "regions.manage",
    "regions.readout",
    "results.edit",
    "results.calculate",
    "overlay.add",
    "overlay.annotate",
    "overlay.edit",
    "overlay.measure",
    "overlay.scale_bar",
    "overlay.calibration_bar",
    "overlay.from_manager",
    "overlay.remove",
    "overlay.to_roi_manager",
    "analyze.particles",
    "selection.none",
    "selection.all",
    "selection.bounding_box",
    "selection.add_to_manager",
    "selection.convex_hull",
    "threshold.set",
    "threshold.compute",
    "image.rename",
    "color.lut",
    "color.invert_lut",
}
TRANSFORMS = {
    "overlay.flatten",
    "image.crop",
    "image.flip_h",
    "image.flip_v",
    "image.flip_z",
    "image.rotate90",
    "image.translate",
    "type.8bit",
    "type.16bit",
    "type.32bit",
    "edit.invert",
    "edit.clear",
    "edit.clear_outside",
    "edit.fill",
    "process.smooth",
    "process.sharpen",
    "process.find_edges",
    "math.abs",
    "math.min",
    "math.max",
    "math.add",
    "math.subtract",
    "math.multiply",
    "math.divide",
    "math.square",
    "math.sqrt",
    "math.log",
    "math.exp",
    "math.gamma",
    "math.set",
    "filters.mean",
    "filters.maximum",
    "filters.minimum",
    "filters.median",
    "filters.gaussian",
    "filters.unsharp",
    "filters.variance",
    "noise.despeckle",
    "binary.fill_holes",
    "binary.make",
    "binary.outline",
    "threshold.apply",
    "fiji.gaussian",
    "fiji.edge",
    "fiji.rank",
    "fiji.unsharp",
    "fiji.outline",
}
MAX_WORK = 64_000_000


class Preview:
    def __init__(self, frame, context, calls, prefer):
        self.frame = frame
        self.context = context
        self.calls = calls
        self.prefer = prefer
        self.at = 0
        self.session = None
        self.needed = False
        self.work = 0
        self.step = 0
        self.roi = None
        self.log = []
        self.pending = {}
        self.report = dict(notes=[], history=[], plots=[], tables=[])

    def spend(self, count):
        self.work += count
        require(self.work <= MAX_WORK, "Read a smaller region or reduce repeated image calculations.")

    def start(self):
        from lumen.core.session import Session

        self.needed = True
        require(self.context is not None, "Supply sources to read pixels or measurement results.")
        source, roi = self.context
        self.roi = deepcopy(roi)
        session = Session()
        source_image = source.active
        # A read-only view keeps a single pixel or plane query inexpensive on a
        # large stack. All metadata and tables are local to this translation.
        view = source_image.data.view()
        view.flags.writeable = False
        img = source_image.copy(data=view)
        img.metadata = deepcopy(source_image.metadata)
        session.add_image(img)
        if source_image.id in source.thresholds:
            session.thresholds[img.id] = dict(source.thresholds[source_image.id])
        session.measure_options = dict(source.measure_options)
        session.measurements = list(source.measurements)
        session.results.rows = list(source.results.rows)
        session.results.columns = list(source.results.columns)
        # Table operations copy records before any change.
        session.tables = dict(source.tables)
        session.roi_manager.rois.extend(dict(v) for v in source.roi_manager.rois)
        self.session = session

    def apply(self, step, ops):
        from images import run_step

        key, params = step["op"], step.get("params", {})
        allowed = key in READ_ONLY or key in TRANSFORMS
        require(allowed, f"Read pixels before “{ops[key].name}” or start a second recording on its result.")
        img = self.session.active
        self.step += 1
        require(self.step <= 80, "Use up to 80 processing steps.")
        if key in TRANSFORMS:
            require(img.nbytes <= 64 * 1024**2, "Use a stack window up to 64 MiB for intermediate filters.")
            count = img.data.size
            for field in ("radius", "sigma", "sigma_x", "sigma_y"):
                if field in params:
                    require(float(params[field]) <= 32, "Preview a filter radius or sigma up to 32 pixels.")
            if "radius" in params and key not in {"filters.unsharp"}:
                count *= max(1, float(params["radius"]) ** 2 / 4)
            self.spend(count)
            if not img.data.flags.writeable:
                img.data = img.data.copy()
        if key == "overlay.measure":
            self.spend(img.width * img.height * len(img.overlay))
        if key == "regions.readout":
            from region_series import limits

            _, _, work = limits(img, self.session.roi_manager.rois, params)
            self.spend(work)
        if key == "analyze.particles":
            require(
                params.get("show", "Nothing") == "Nothing"
                and not params.get("in_situ_show")
                and not params.get("intensity_image"),
                "For recorder readings use Analyze Particles without creating a result image.",
            )
            size = img.data.size if params.get("all_planes") else img.width * img.height
            require(size <= 2_097_152, "Choose a smaller plane to read a list of particles.")
            self.spend(size)
        if key == "analyze.measure":
            require(img.width * img.height <= 4_194_304, "Use a smaller plane to read a Results row.")
            self.spend(img.width * img.height)
        if key == "threshold.compute":
            self.spend(img.data.size)
        self.roi = run_step(self.session, step, self.step - 1, ops, self.report, self.roi)

    def sync(self):
        import ijm
        import images

        if self.session is None:
            self.start()
        if self.at < len(self.calls):
            ops, records = ijm.tables()
            # Incremental translation avoids replaying filters for every pixel
            # or every variable read by a loop.
            while self.at < len(self.calls):
                line, name, args = self.calls[self.at]
                self.at += 1
                try:
                    step = ijm.convert(name, args, ops, records, self.pending, [], self.prefer)
                    if step:
                        self.apply({**self.pending, **step}, ops)
                        self.pending = {}
                except (ValueError, KeyError, TypeError, ArithmeticError, IndexError, RuntimeError) as error:
                    raise ValueError(f"Preview of line {line}. {str(error)[:245]}") from None
            if self.pending:
                self.roi = images.configure(self.session, self.pending, self.roi)
        if self.frame.stale:
            self.frame.restore(images.brief(self.session.active))
            self.frame.selection.change(self.roi)
        self.frame.bound.add("pixels")
        return self.session.active

    def add(self, name, line, **values):
        require(len(self.log) < 240, "Read up to 240 pixel or table queries per recording.")
        d = self.session.active.display
        self.log.append(dict(line=line, call=name, after=self.step, c=d.c + 1, z=d.z + 1, t=d.t + 1, **values))
