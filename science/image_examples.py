"""Repeatable Image Lab starting points made exclusively from simulated data.

Each entry names the sources, any required setup, and the final editable
operation or adjustment. Reading an example does not open a project.
"""

from __future__ import annotations

import base64
from copy import deepcopy
from functools import lru_cache

from core import require


def cutouts():
    """A transparent three-cell drawing with a soft rim and opaque inner shapes."""
    import numpy as np
    from PIL import Image, ImageDraw
    from lumen.core.image import LumenImage

    scale = 4
    body = Image.new("RGBA", (400 * scale, 300 * scale))
    painter = ImageDraw.Draw(body)

    for x, y, r in [(145, 160, 79), (270, 98, 51), (304, 206, 32)]:

        def cell(dx, dy, w, h, fill):
            a, b = x + dx * r, y + dy * r
            painter.ellipse(
                [round(scale * t) for t in (a - r * w / 2, b - r * h / 2, a + r * w / 2, b + r * h / 2)],
                fill=fill,
            )

        cell(0, 0, 2.1, 2.1, "#3988BD48")
        cell(0, 0, 1.98, 1.98, "#135889")
        cell(0, 0, 1.82, 1.82, "#32BCBC")
        cell(-0.08, -0.09, 1.53, 1.52, "#67E0D0")
        cell(-0.15, 0.06, 1.07, 1.14, "#413979")
        cell(-0.21, 0.02, 0.89, 0.92, "#7463C7")
        cell(-0.10, 0.14, 0.38, 0.38, "#352D6A")
        for a, b, d in [
            (-0.31, -0.27, 0.1),
            (0.5, -0.35, 0.2),
            (0.62, -0.13, 0.14),
            (0.5, 0.4, 0.14),
            (-0.47, -0.07, 0.15),
        ]:
            cell(a, b, d, d, "#D7F2FE")

    data = np.asarray(body.resize((400, 300), Image.Resampling.LANCZOS))
    img = LumenImage(data[:, :, :3].copy(), name="Cell cutouts · simulated", axes="YXS", rgb=True)
    img._cf_alpha = data[:, :, 3].copy()
    return img


def _step(op, params=None, **kwargs):
    return {"op": op, "params": params or {}, **kwargs}


def _inputs(sources):
    if isinstance(sources, str):
        sources = [sources]
    return [dict(sample=s) if isinstance(s, str) else s for s in sources]


def _catalog():
    out = {}

    def add(source, commands, params=None, before=(), **extra):
        for op in commands.split():
            prior = [_step(key) if isinstance(key, str) else key for key in before]
            out[op] = dict(sources=_inputs(source), recipe=dict(steps=prior + [_step(op, params, **extra)]))

    def effects(source, commands, **params):
        for name in commands.split():
            layer = dict(kind="adjust", effect=name, params=params)
            out["effect:" + name] = dict(sources=_inputs(source), recipe={"steps": [], "layers": [layer]})

    # Use the same path for each scan of the simulated time series.
    import math

    def path(dy=0):
        points = [[16.5 + 8 * i, dy + 68 + 14 * math.sin((16.5 + 8 * i - 30) * 0.022)] for i in range(33)]
        return dict(type="polyline", points=points, width=5)

    box = {"type": "rect", "x": 84, "y": 38, "w": 157, "h": 141}
    regions = [
        {"type": "rect", "x": 43, "y": 48, "w": 144, "h": 132, "name": "A"},
        {"type": "oval", "x": 148, "y": 131, "w": 187, "h": 122, "name": "B"},
    ]
    line = {"type": "line", "x1": 40, "y1": 54, "x2": 335, "y2": 249, "width": 6}
    polygon = {"type": "polygon", "points": [[8, 8], [95, 8], [95, 65], [8, 65]]}
    training = [
        {"name": "class:background", "type": "rect", "x": 3, "y": 3, "w": 8, "h": 6},
        {"name": "class:foreground", "type": "rect", "x": 30, "y": 3, "w": 8, "h": 6},
        {"name": "check:background", "type": "rect", "x": 3, "y": 18, "w": 8, "h": 6},
        {"name": "check:foreground", "type": "rect", "x": 30, "y": 18, "w": 8, "h": 6},
    ]
    seeds = {"type": "point", "points": [[23, 22], [63, 43], [85, 30]]}
    learn = _step(
        "segment.train_classifier",
        {"features": ["Gaussian"], "max_sigma": 2, "n_trees": 16, "apply_now": False},
        rois=training,
    )
    learn3d = _step(
        "segment3d.train_classifier",
        {"features": ["Gaussian"], "max_sigma": 2, "n_trees": 16, "apply_now": False},
        rois=training,
    )
    track = _step(
        "tracking.edit_model",
        {
            "changes": [
                {"action": "add", "id": 12, "x": 14.5, "y": 13.5, "t": 0, "r": 2},
                {"action": "add", "id": 19, "x": 17.5, "y": 17.5, "t": 1, "r": 2},
                {"action": "add", "id": 30, "x": 20.5, "y": 21.5, "t": 2, "r": 2},
                {"action": "add", "id": 31, "x": 23.5, "y": 25.5, "t": 3, "r": 2},
                {"action": "add", "id": 43, "x": 26.5, "y": 29.5, "t": 4, "r": 2},
                {"action": "link", "a": 12, "b": 19},
                {"action": "link", "a": 19, "b": 30},
                {"action": "link", "a": 30, "b": 31},
                {"action": "link", "a": 31, "b": 43},
            ]
        },
    )
    two_tracks = _step(
        "tracking.edit_model",
        {
            "changes": [
                {"action": "add", "id": 12, "x": 14.5, "y": 13.5, "t": 0, "r": 2},
                {"action": "add", "id": 19, "x": 17.5, "y": 17.5, "t": 1, "r": 2},
                {"action": "add", "id": 30, "x": 20.5, "y": 21.5, "t": 2, "r": 2},
                {"action": "add", "id": 31, "x": 23.5, "y": 25.5, "t": 3, "r": 2},
                {"action": "add", "id": 43, "x": 26.5, "y": 29.5, "t": 4, "r": 2},
                {"action": "link", "a": 12, "b": 19},
                {"action": "link", "a": 30, "b": 31},
                {"action": "link", "a": 31, "b": 43},
            ]
        },
    )
    align = _step(
        "registration.spline_align",
        {"target": 1, "max_iterations": 4, "source_landmarks": "4,4;32,19", "target_landmarks": "4,4;32,19"},
    )
    lane = _step("analyze.gel_select_lane", roi={"type": "rect", "x": 10, "y": 12, "w": 72, "h": 48})

    add(
        "timelapse",
        (
            "adjust.bleach_correction registration.align_time_3d registration.descriptor_series "
            "registration.drift_correct timelapse.phase_map tracking.detect_spots "
            "tracking.load_model tracking.manual_new_track tracking.track"
        ),
    )
    add(
        "spots",
        (
            "adjust.brightness_contrast_apply adjust.coordinates adjust.window_level "
            "analyze.calibrate analyze.clear_results analyze.directionality analyze.find_maxima "
            "analyze.fractal_box_count analyze.histogram analyze.line_graph analyze.measure "
            "analyze.measure_calibrated analyze.set_measurements analyze.skeleton "
            "analyze.surface_plot binary.make edit.flood_fill edit.invert edit.linear_gradient "
            "edit.radial_gradient edit.set_background edit.set_colors edit.set_foreground "
            "fiji.auto_threshold fiji.clahe fiji.derivative fiji.edge fiji.edges fiji.equalize "
            "fiji.gaussian fiji.hessian fiji.kernel fiji.laplacian fiji.maxima fiji.measure "
            "fiji.normalize fiji.outliers fiji.rank fiji.rolling_ball fiji.structure fiji.top_hat "
            "fiji.unsharp filters.bilateral filters.convolve filters.dog filters.frangi "
            "filters.gaussian filters.maximum filters.mean filters.median filters.minimum "
            "filters.nlmeans filters.normalize_local_contrast filters.rof_denoise "
            "filters.shape_index filters.show_circular_masks filters.tophat filters.unsharp "
            "filters.variance image.auto_crop image.auto_crop_selection image.bin "
            "image.canvas_size image.duplicate image.flip_h image.flip_v image.properties "
            "image.rotate image.rotate90 image.scale image.shear image.to_results image.translate "
            "image.warp_polar math.abs math.add math.and math.divide math.exp math.gamma math.log "
            "math.max math.min math.multiply math.or math.reciprocal math.set math.sqrt "
            "math.square math.subtract math.xor noise.add noise.add_specified noise.despeckle "
            "noise.remove_nans noise.remove_outliers noise.salt_pepper overlay.calibration_bar "
            "overlay.clear_type overlay.flatten overlay.grid overlay.remove overlay.scale_bar "
            "pixels.channel pixels.formula process.clahe process.enhance_contrast process.fft "
            "process.fft_bandpass process.fft_options process.fft_swap_quadrants "
            "process.find_edges process.laplacian process.retinex process.shadows process.sharpen "
            "process.smooth process.subtract_background segment.active_contour "
            "segment.restore_training segment.superpixels selection.all selection.create "
            "selection.fit_circle_to_image selection.none selection.points_from_mask "
            "selection.rounded_rect selection.select_bounding_box selection.specify selection.wand "
            "threshold.apply threshold.compute threshold.histogram threshold.local threshold.set "
            "type.16bit type.32bit type.8bit type.apply_lut type.rgb"
        ),
    )
    add(
        "rgb",
        (
            "adjust.color_threshold segment.color_clustering type.8bit_color type.hsb_stack "
            "type.lab_stack type.rgb_stack"
        ),
    )

    add(
        "spots",
        ("analyze.angle analyze.plot_profile selection.line_to_area selection.line_width"),
        before=[_step("overlay.add", {"color": "#32CBD2", "stroke_width": 3.5}, roi=line)],
        roi=line,
    )
    add("spots", "analyze.calibrated_values", before=["analyze.calibrate"])
    add(
        "stack",
        (
            "analyze.coloc_costes analyze.colocalization analyze.measure_stack "
            "analyze.stack_histogram color.bake_lut color.channel_names color.display_luts "
            "color.invert_lut color.lut color.show_lut color.split fiji.gaussian3d fiji.projection "
            "fiji.rank3d filters.gaussian3d filters.rank3d image.flip_z "
            "registration.align_channels registration.align_stack registration.multi_channel_3d "
            "registration.stack_focus stacks.add_slice stacks.delete_slice "
            "stacks.grouped_z_project stacks.hyperstack_to_stack stacks.label_slices "
            "stacks.make_subset stacks.montage stacks.montage_to_stack stacks.orthogonal_views "
            "stacks.reduce stacks.reorder stacks.reslice stacks.reverse stacks.set_slice_label "
            "stacks.slice_labels_to_results stacks.statistics stacks.substack stacks.to_images "
            "stacks.z_profile stacks.z_project"
        ),
    )
    add(
        ["spots", "spots"],
        ("analyze.compare_images process.calculator process.fd_math registration.pairwise_stitch"),
        {"image1": 0, "image2": 1},
    )
    add("spots", "analyze.curve_fit", {"source": "Values", "x_column": "0 1 2 3 4", "y_column": "1 4 5 7 11"})
    add("spots", "analyze.distribution analyze.summarize image.from_results", before=["analyze.measure"])
    add("spots", "analyze.gel_label_peaks analyze.gel_plot_lanes", before=[lane])
    add(
        "spots",
        (
            "analyze.gel_lanes analyze.gel_select_lane analyze.label selection.area_to_line "
            "selection.band selection.bounding_box selection.convex_hull selection.create_mask "
            "selection.enlarge selection.fit_circle selection.fit_ellipse selection.fit_rectangle "
            "selection.interpolate selection.inverse selection.properties selection.rotate "
            "selection.scale"
        ),
        before=[_step("overlay.add", {"color": "#32CBD2", "stroke_width": 3.5}, roi=box)],
        roi=box,
    )
    add(
        "spots",
        (
            "analyze.label_objects morpho.analyze_regions morpho.crop_label "
            "morpho.fill_label_holes morpho.keep_largest_label morpho.label_morphology "
            "morpho.label_size_opening morpho.labels_to_boundaries morpho.labels_to_rgb "
            "morpho.remove_label_at morpho.remove_largest_label morpho.replace_label "
            "segment.expand_labels segment.labels_to_rois segment.merge_touching_labels "
            "segment.remove_border_labels segment.shrink_labels"
        ),
        before=["binary.make", "binary.label"],
    )
    add(
        "stack",
        "analyze.multi_measure regions.trace",
        before=[
            _step(
                "overlay.add",
                {"color": "#32CBD2", "stroke_width": 3.5},
                roi={"type": "rect", "x": 8, "y": 4, "w": 41, "h": 32, "name": "A"},
            ),
            _step(
                "overlay.add",
                {"color": "#FF7CA1", "stroke_width": 3.5},
                roi={"type": "oval", "x": 33, "y": 21, "w": 52, "h": 40, "name": "B"},
            ),
        ],
        rois=[
            {"type": "rect", "x": 8, "y": 4, "w": 41, "h": 32, "name": "A"},
            {"type": "oval", "x": 33, "y": 21, "w": 52, "h": 40, "name": "B"},
        ],
    )
    add(
        "spots",
        (
            "analyze.particles binary.close binary.convex_hull binary.dilate binary.distance_map "
            "binary.dither binary.erode binary.fill_holes binary.label binary.median binary.open "
            "binary.outline binary.remove_small binary.signed_distance_map binary.skeletonize "
            "binary.ultimate_points binary.voronoi binary.watershed morpho.area_opening "
            "morpho.chamfer_distance_map morpho.directional_filter morpho.extended_min_max "
            "morpho.fill_holes morpho.filters morpho.kill_borders morpho.microstructure_analysis "
            "morpho.morphological_segmentation morpho.region_adjacency_graph "
            "morpho.regional_min_max"
        ),
        before=["binary.make"],
    )
    add("spots", "analyze.skeleton_longest_path", before=["binary.make", "binary.skeletonize"])

    add("stack", "binary.distance_map_3d morpho.filters_3d", before=["binary.make"])

    add("stack", "color.arrange", {"order": "2,1"})
    add(["spots", "spots"], "color.merge", {"c1": 0, "c2": 1, "keep_source": True})

    add(
        "spots",
        ("edit.clear edit.clear_outside edit.draw edit.fill overlay.add selection.add_to_manager"),
        roi=box,
    )
    add("spots", "edit.paint_stroke", {"points": "[[15,12],[22,31],[56,27]]"})

    add(
        "spots",
        ("fiji.edm fiji.morphology fiji.outline fiji.particles fiji.skeleton fiji.ultimate fiji.watershed"),
        before=["fiji.auto_threshold"],
    )
    add("spots", "fiji.local segment.multi_otsu", before=["type.8bit"])

    add("spots", "image.crop segment.morph_snakes", roi={"type": "rect", "x": 10, "y": 12, "w": 72, "h": 48})
    add("spots", "image.perspective", {"corners": "8,8;95,8;95,65;8,65"})
    add("spots", "image.rename", {"title": "Synthetic points"})
    add(
        "spots",
        "image.set_scale_from_line",
        roi={"type": "line", "x1": 12, "y1": 13, "x2": 98, "y2": 63, "width": 3},
    )
    add(
        ["spots", "spots"],
        "image.transform_landmark_correspondences",
        {"source_points": "8,8;95,8;95,65;8,65", "target_points": "10,8;96,10;95,65;8,68", "target": 1},
    )
    add(
        "spots",
        "image.transform_landmarks image.transform_mls",
        {"source_points": "8,8;95,8;95,65;8,65", "target_points": "10,8;96,10;95,65;8,68"},
    )

    add(
        [{"sample": "hdr", "bracket": -1}, {"sample": "hdr", "bracket": 0}, {"sample": "hdr", "bracket": 1}],
        "light.merge light.stack",
    )
    add("hdr", "light.tonemap")

    add("spots", "math.nan_background", before=["type.32bit", "threshold.compute"])

    add(
        "spots",
        "measure.mark",
        {
            "marks": [
                {
                    "type": "point",
                    "name": "Group A",
                    "color": "#27d6b3",
                    "points": [[12.5, 10.5]],
                    "t": 0,
                    "z": 0,
                    "c": 0,
                },
                {"type": "point", "name": "Group B", "color": "#ff695f", "points": [[18.5, 20.5]]},
                {"type": "line", "name": "Width", "points": [[5, 7], [20, 12]]},
                {"type": "angle", "name": "Angle", "points": [[5, 7], [20, 12], [23, 4]]},
            ]
        },
    )
    add(
        "spots",
        "measure.neighbors",
        before=[
            _step(
                "measure.mark",
                {
                    "marks": [
                        {
                            "type": "point",
                            "name": "Group A",
                            "color": "#27d6b3",
                            "points": [[12.5, 10.5]],
                            "t": 0,
                            "z": 0,
                            "c": 0,
                        },
                        {"type": "point", "name": "Group B", "color": "#ff695f", "points": [[18.5, 20.5]]},
                        {"type": "line", "name": "Width", "points": [[5, 7], [20, 12]]},
                        {"type": "angle", "name": "Angle", "points": [[5, 7], [20, 12], [23, 4]]},
                    ]
                },
            )
        ],
    )

    add("volume", "mesh.measure volume.measure")

    add("stack", "morpho.analyze_regions_3d", before=["binary.make", "binary.label"])
    add(
        "spots",
        "morpho.assign_measure_to_label",
        before=["binary.make", "binary.label", "analyze.label_objects"],
    )
    add(["spots", "spots"], "morpho.binary_overlay", {"mask_image": 0}, before=["binary.make"])
    add(["spots", "spots"], "morpho.dilate_labels", {"mask_image": 0}, before=["binary.make", "binary.label"])
    add(
        ["spots", "spots"],
        "morpho.geodesic_distance_map morpho.impose_min_max morpho.reconstruct",
        {"marker_image": 0},
        before=["binary.make"],
    )
    add(["spots", "spots"], "morpho.intensity_measurements", {"intensity_image": 0}, before=["binary.make"])
    add(
        ["spots", "spots"],
        "morpho.label_overlap_measures",
        {"reference_image": 0},
        before=["binary.make", "binary.label"],
    )
    add(["spots", "spots"], "morpho.label_overlay", {"label_image": 0}, before=["binary.make", "binary.label"])
    add(
        ["spots", "spots"],
        "morpho.marker_watershed",
        {"marker_image": 0, "mask_image": 1},
        before=["binary.make"],
    )
    add("spots", "morpho.merge_labels", {"labels": "1,2"}, before=["binary.make", "binary.label"])
    add("spots", "morpho.select_label", {"label": 1}, before=["binary.make", "binary.label"])

    add(["spots", "spots"], "overlay.add_image", {"image": 1, "x": 24, "y": 12, "opacity": 70, "scale": 0.5})
    add("spots", "overlay.arrow", roi=line)
    outline = dict(kind="Ellipse", x=44, y=54, w=95, h=78, label="Field A", color="#26e1c8", stroke_width=3)
    add("spots", "overlay.annotate", outline)
    add("spots", "overlay.edit", dict(action="Show labels", color="#ffffff", background=True, font_size=16),
        before=[_step("overlay.annotate", outline), _step("overlay.annotate", dict(outline, x=158, y=138, label="Field B"))])
    add(["spots", "spots"], "overlay.burn_image selection.image_to_selection", {"image": 0})
    add(
        "spots",
        "overlay.burn_in overlay.list overlay.measure overlay.to_roi_manager",
        before=[_step("overlay.add", roi={"type": "rect", "x": 10, "y": 12, "w": 72, "h": 48})],
    )
    add("spots", "overlay.from_manager regions.overlap regions.stats", rois=regions)
    add("spots", "regions.manage", {"action":"Show names","width":2}, rois=regions)
    add("spots", "regions.readout", {"planes":"Displayed plane"}, rois=regions)
    readings = [_step("regions.readout", {"planes":"Displayed plane"}, rois=regions)]
    add("spots", "results.edit", {"action":"Set text","column":"Sample","row":1,"label":"Left window"}, before=readings)
    add("spots", "results.calculate", {"column":"Centered","formula":'col("Mean") - mean(col("Mean"))'}, before=readings)
    add("spots", "overlay.text", {"text": "Region A", "color": "#F0F697", "font_size": 28})
    add("timelapse", "overlay.time_stamp", {"font_size": 24})

    add(["spots", "spots"], "process.fft_custom_filter", {"filter": 0})
    add("spots", "process.fft_redisplay_power_spectrum process.inverse_fft", before=["process.fft"])
    add("timelapse", "process.optic_flow", {"downscale": 4, "num_warp": 2, "num_iter": 3})

    add(
        "spots",
        "regions.bands regions.combine",
        before=[
            _step(
                "overlay.add",
                {"color": "#32CBD2", "stroke_width": 3.5},
                roi={"type": "rect", "x": 43, "y": 48, "w": 144, "h": 132, "name": "A"},
            ),
            _step(
                "overlay.add",
                {"color": "#FF7CA1", "stroke_width": 3.5},
                roi={"type": "oval", "x": 148, "y": 131, "w": 187, "h": 122, "name": "B"},
            ),
        ],
        rois=regions,
    )

    add(
        ["spots", "spots"],
        "registration.apply_deformation",
        {"field": 3},
        before=[
            _step(
                "registration.elastic_pair", {"target": 1, "num_warp": 1, "num_iter": 2, "output_field": True}
            )
        ],
        image=0,
    )
    add(
        ["spots", "spots"],
        (
            "registration.block_matching_2d registration.descriptor_registration "
            "registration.extract_correspondences registration.feature_correspondences "
            "registration.register_to_image registration.spline_import"
        ),
        {"target": 1},
    )
    add("stack", "registration.elastic_align", {"downscale": 2, "num_warp": 2, "num_iter": 4})
    add(
        ["spots", "spots"],
        "registration.elastic_pair",
        {"target": 1, "num_warp": 1, "num_iter": 2, "output_field": True},
    )
    add(["spots", "spots"], "registration.elastic_tiles", {"across": 2})
    add(
        "spots",
        "registration.landmark_pairs",
        {"source_roi": "landmarks:A", "target_roi": "landmarks:B"},
        rois=[
            {"type": "point", "points": [[8, 8], [95, 8], [95, 65], [8, 65]], "name": "landmarks:A"},
            {"type": "point", "points": [[10, 8], [96, 10], [95, 65], [8, 68]], "name": "landmarks:B"},
        ],
    )
    add(["spots", "spots"], "registration.phase_correlation", {"target": 0})
    add(["volume", "volume"], "registration.register_3d", {"target": 1})
    add(
        ["spots", "spots"],
        "registration.spline_align",
        {"target": 1, "max_iterations": 4, "source_landmarks": "4,4;32,19", "target_landmarks": "4,4;32,19"},
    )
    add(
        ["spots", "spots"],
        (
            "registration.spline_check registration.spline_fit registration.spline_inverse "
            "registration.spline_warp"
        ),
        before=[align],
    )
    add(["spots", "spots"], "registration.tile_collection", {"positions": "0,0;320,0", "refine": False})
    add(["spots", "spots"], "registration.tile_grid", {"across": 2, "overlap_x": 5, "refine": False})

    add(["spots", "spots"], "restore.blur restore.detail restore.psf", {"measured": 0})

    add(
        "motion",
        "scan.compare",
        before=[
            _step("overlay.add", {"color": "#32CBD2", "stroke_width": 3.5}, roi=path()),
            _step("overlay.add", {"color": "#FF7CA1", "stroke_width": 3.5}, roi=path(32)),
        ],
        rois=[path(), path(32)],
    )
    add(
        "motion",
        "scan.kinetics",
        {
            "width": 5,
            "axis": "Time",
            "view": "Kymograph",
            "ramp": "Night",
            "stretch": False,
            "search": 10,
            "traces": [
                {
                    "name": "Forward",
                    "mode": "Bright",
                    "color": "#F3FFFD",
                    "anchors": [[0, 0.047905775], [44, 0.907710277]],
                }
            ],
        },
        before=[_step("overlay.add", {"color": "#32CBD2", "stroke_width": 3.5}, roi=path())],
        position={"c": 0, "z": 0, "t": 0},
        roi=path(),
    )
    add("motion", "scan.map scan.straighten", {"width": 5}, roi=path())
    add(
        "motion",
        "scan.profile",
        {"width": 5},
        before=[_step("overlay.add", {"color": "#32CBD2", "stroke_width": 3.5}, roi=path())],
        roi=path(),
    )

    add(
        "spots",
        ("segment.apply_classifier segment.assess segment.classifier_info segment.uncertainty"),
        before=[learn],
    )
    add(
        "spots",
        "segment.classifier_overlay",
        before=[learn, _step("segment.apply_classifier", {"output": "Overlay"})],
    )
    add(
        ["spots", "spots"],
        "segment.label_filter",
        {"intensity_image": 0},
        before=["binary.make", "binary.label"],
    )
    add(
        "spots",
        "segment.random_walker",
        rois=[
            {"name": "class:background", "type": "rect", "x": 3, "y": 3, "w": 8, "h": 6},
            {"name": "class:foreground", "type": "rect", "x": 30, "y": 3, "w": 8, "h": 6},
        ],
    )
    add(
        "spots",
        "segment.rois_to_labels",
        rois=[
            {"type": "rect", "x": 8, "y": 4, "w": 41, "h": 32, "name": "A"},
            {"type": "oval", "x": 33, "y": 21, "w": 52, "h": 40, "name": "B"},
        ],
    )
    add("spots", "segment.seeded_watershed", roi=seeds)
    add(
        "spots",
        "segment.train_classifier",
        {"features": ["Gaussian"], "max_sigma": 2, "n_trees": 16, "apply_now": False},
        rois=training,
    )

    add("volume", "segment3d.apply_classifier", before=[learn3d])
    add(
        "volume",
        (
            "segment3d.expand_labels_3d segment3d.filter_labels_3d segment3d.labels_to_rois_3d "
            "segment3d.measure_labels_3d"
        ),
        before=["binary.make", "segment3d.label_3d"],
    )
    add("volume", "segment3d.label_3d segment3d.watershed_3d", before=["binary.make"])
    add(
        "volume",
        "segment3d.random_walker_3d",
        {"downsample": 4},
        rois=[
            {"name": "class:background", "type": "rect", "x": 3, "y": 3, "w": 8, "h": 6},
            {"name": "class:foreground", "type": "rect", "x": 30, "y": 3, "w": 8, "h": 6},
        ],
    )
    add("volume", "segment3d.seeded_watershed_3d", roi=seeds)
    add(
        "volume",
        "segment3d.train_classifier",
        {"features": ["Gaussian"], "max_sigma": 2, "n_trees": 16, "apply_now": False},
        rois=training,
    )

    add(
        "spots",
        "selection.fit_spline",
        before=[_step("overlay.add", {"color": "#32CBD2", "stroke_width": 3.5}, roi=polygon)],
        roi=polygon,
    )

    add("spectra", "spectra.discover spectra.mix spectra.profile spectra.unmix")

    add(["stack", "stack"], "stacks.combine stacks.concatenate", {"image1": 0, "image2": 1})
    add(["spots", "spots", "spots"], "stacks.images_to_stack")
    add(["stack", "stack"], "stacks.insert", {"source": 0})
    add(
        "timelapse",
        "stacks.interpolate_rois",
        rois=[
            {"type": "rect", "x": 10, "y": 12, "w": 72, "h": 48, "name": "A", "position": {"t": 0}},
            {"type": "rect", "x": 30, "y": 12, "w": 72, "h": 48, "name": "B", "position": {"t": 8}},
        ],
    )
    add(
        "stack",
        "stacks.project3d",
        {"angle_step": 45, "total_rotation": 180, "max_size": 128, "all_channels": False},
    )
    add("stack", "stacks.radial_reslice", {"n_angles": 10})
    add("stack", "stacks.reduce_dimensionality", {"keep_slices": False})
    add("stack", "stacks.remove_slice_labels", before=[_step("stacks.set_slice_label", {"label": "Section A"})])
    add(
        "stack",
        "stacks.reslice_line stacks.straighten",
        roi={"type": "line", "x1": 12, "y1": 13, "x2": 98, "y2": 63, "width": 3},
    )
    add("stack", "stacks.to_hyperstack", {"channels": 2, "slices": 3, "frames": 3})

    add("timelapse", "tracking.add_spot", {"x": 42, "y": 40, "t": 5, "radius": 3}, before=[track])
    add(
        "timelapse",
        (
            "tracking.clear_tracks tracking.feature_tables tracking.filter_spots "
            "tracking.filter_tracks tracking.link_spots tracking.motion tracking.profiles "
            "tracking.set_display tracking.tracks_to_rois"
        ),
        before=["tracking.track"],
    )
    add("timelapse", "tracking.delete_spot", {"spot_id": 19}, before=[track])
    add(
        "timelapse",
        "tracking.edit_model",
        {
            "changes": [
                {"action": "add", "id": 12, "x": 14.5, "y": 13.5, "t": 0, "r": 2},
                {"action": "add", "id": 19, "x": 17.5, "y": 17.5, "t": 1, "r": 2},
                {"action": "add", "id": 30, "x": 20.5, "y": 21.5, "t": 2, "r": 2},
                {"action": "add", "id": 31, "x": 23.5, "y": 25.5, "t": 3, "r": 2},
                {"action": "add", "id": 43, "x": 26.5, "y": 29.5, "t": 4, "r": 2},
                {"action": "link", "a": 12, "b": 19},
                {"action": "link", "a": 19, "b": 30},
                {"action": "link", "a": 30, "b": 31},
                {"action": "link", "a": 31, "b": 43},
            ]
        },
    )
    add(
        "timelapse",
        "tracking.kymograph",
        roi={"type": "line", "x1": 12, "y1": 13, "x2": 98, "y2": 63, "width": 3},
    )
    add("timelapse", "tracking.link_two_spots", {"spot_a": 19, "spot_b": 30}, before=[two_tracks])
    add(
        "timelapse",
        "tracking.manual_add_point",
        {"x": 32, "y": 34, "t": 0, "advance": False},
        before=["tracking.manual_new_track"],
    )
    add(
        "timelapse",
        "tracking.manual_delete_point",
        {"t": 0},
        before=[
            "tracking.manual_new_track",
            _step("tracking.manual_add_point", {"x": 32, "y": 34, "t": 0, "advance": False}),
        ],
    )
    add("timelapse", "tracking.merge_tracks", {"track_id": 0, "other_id": 1}, before=[two_tracks])
    add("timelapse", "tracking.split_track", {"track_id": 0, "frame": 2}, before=[track])
    add(
        "timelapse",
        "tracking.undo_edit",
        before=[track, _step("tracking.add_spot", {"x": 42, "y": 40, "t": 5, "radius": 3})],
    )
    add("timelapse", "tracking.unlink_spots", {"spot_a": 19, "spot_b": 30}, before=[track])

    add(["spots", "spots", "spots"], "type.slices_to_rgb", before=["stacks.images_to_stack"])

    effects(
        "rgb",
        (
            "light exposure shadows curves auto invert hsl vibrance balance warmth mono tint split "
            "gradient selective gaussian box motion median sharp clarity highpass bloom vignette "
            "poster threshold solarize pixel edge noise twirl lens color_lut filmic compression "
            "dehaze even equalize midtone neutral zone recover wheels cmyk band lab simulate "
            "channel_view preserve photo_filter palette guided wavelet deconvolve frequency "
            "local_contrast minimum maximum aperture focus spin zoom aberration lens_correct "
            "diffuse light_beams wave ripple mirror kaleidoscope polar sphere displace offset "
            "tiles diffusion shards emboss sketch comic bands screen hatch dither stained "
            "pixel_shift split_light lighting fade_border"
        ),
    )
    effects("rgb", "levels", low=20, high=214, gamma=1.55)
    effects("rgb", "mixer", target="Red", red=40, blue=65, green=-10)
    effects("cutouts", "outline", radius=5, color="#173983")
    effects("cutouts", "shadow", strength=68, dx=10, dy=12)
    effects("rgb", "dust", radius=3, threshold=6)
    effects("cutouts", "defringe unmatte bevel inner_shadow inner_glow")
    effects("cutouts", "clean_edge", radius=6, strength=88)
    effects("cutouts", "alpha_levels", low=95, high=206, gamma=0.35)
    effects("cutouts", "outer_glow", radius=14, strength=90)
    effects("cutouts", "extrude", length=24)
    effects("cutouts", "outline_blur", radius=8, color="#584EBC")

    return out


RECIPES = _catalog()
# File readers need a valid file in their own format. Generate each one with
# the built-in writer, using the corresponding simulated source and settings.
_IMPORTS = {
    "segment.restore_training": ("segment.train_classifier", "classifier", "training"),
    "tracking.load_model": ("tracking.edit_model", "trackmate", "xml"),
    "registration.spline_import": ("registration.spline_align", "warp", "transform"),
}


@lru_cache(maxsize=3)
def _export_sample(op):
    from images import image_job

    before, kind, key = _IMPORTS[op]
    request = deepcopy(RECIPES[before])
    result = image_job({**request, "export": kind, "returnPreview": False})
    return key, base64.b64decode(result["file"]["bytes"]).decode("utf-8")


def example(args):
    require(isinstance(args, dict) and set(args) == {"id"}, "Provide the image operation or effect ID.")
    key = args["id"]
    require(isinstance(key, str) and 0 < len(key) <= 120, "Choose an Image Lab example.")
    key = key.removeprefix("image:")
    if key.startswith("classic."):
        key = "fiji." + key[8:]
    require(key in RECIPES, "Choose an image operation ID or effect: followed by a layer effect ID.")
    request = deepcopy(RECIPES[key])
    if key in _IMPORTS:
        param, value = _export_sample(key)
        request["recipe"]["steps"][-1]["params"][param] = value
    return request
