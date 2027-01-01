[Cellfolio](../../README.md)  /  [Getting started](../guide.md)  /  [MCP](../mcp.md)

# Image operations and layer effects

The Image Lab catalog has 437 operations and 104 layer effects. Use `science_catalog` for accepted parameters and `image_example` for an editable example with simulated data. Use the operation ID or prefix a layer effect with `effect:`. Source identifies the implementation. All operations are built in. The layer list covers non-destructive adjustments and filters.

Generated from the Cellfolio 3.9.0-dev catalogs by [reference.mjs](../../scripts/reference.mjs).

[Artwork](artwork.md) · [Data methods](data.md) · [Image tools](images.md) · [MCP tools](mcp.md)

## Analyze (25)

| Operation | ID | Source |
| --- | --- | --- |
| Angle | `analyze.angle` | Lumen |
| Calibrate (intensity) | `analyze.calibrate` | Lumen |
| Calibrated Values (32-bit) | `analyze.calibrated_values` | Lumen |
| Clear Results | `analyze.clear_results` | Lumen |
| Colocalization (Costes) | `analyze.coloc_costes` | Lumen |
| Colocalization (2 channels) | `analyze.colocalization` | Lumen |
| Curve Fitting | `analyze.curve_fit` | Lumen |
| Distribution | `analyze.distribution` | Lumen |
| Find Maxima | `analyze.find_maxima` | Lumen |
| Fractal Box Count | `analyze.fractal_box_count` | Lumen |
| Histogram | `analyze.histogram` | Lumen |
| Labels… (ROI names / values as overlay) | `analyze.label` | Lumen |
| Measure Labels | `analyze.label_objects` | Lumen |
| Measure | `analyze.measure` | Lumen |
| Measure (calibrated values) | `analyze.measure_calibrated` | Lumen |
| Measure Stack | `analyze.measure_stack` | Lumen |
| Multi Measure (ROI Manager) | `analyze.multi_measure` | Lumen |
| Analyze Particles | `analyze.particles` | Lumen |
| Plot Profile | `analyze.plot_profile` | Lumen |
| Set Measurements | `analyze.set_measurements` | Lumen |
| Analyze Skeleton | `analyze.skeleton` | Lumen |
| Skeleton Longest Shortest Path | `analyze.skeleton_longest_path` | Lumen |
| Stack Histogram | `analyze.stack_histogram` | Lumen |
| Summarize Results | `analyze.summarize` | Lumen |
| Surface Plot | `analyze.surface_plot` | Lumen |

## Analyze/3D (1)

| Operation | ID | Source |
| --- | --- | --- |
| Measure thresholded 3D surface | `volume.measure` | Cellfolio |

## Analyze/Gels (4)

| Operation | ID | Source |
| --- | --- | --- |
| Gels ▸ Label Peaks | `analyze.gel_label_peaks` | Lumen |
| Gel Analyzer (lanes) | `analyze.gel_lanes` | Lumen |
| Gels ▸ Plot Lanes | `analyze.gel_plot_lanes` | Lumen |
| Gels ▸ Select Lane | `analyze.gel_select_lane` | Lumen |

## Analyze/Line scans (5)

| Operation | ID | Source |
| --- | --- | --- |
| Compare saved line profiles | `scan.compare` | Cellfolio |
| Measure kymograph paths | `scan.kinetics` | Cellfolio |
| Make a kymograph image | `scan.map` | Cellfolio |
| Line profiles by channel | `scan.profile` | Cellfolio |
| Straighten a calibrated strip | `scan.straighten` | Cellfolio |

## Analyze/Manual measurements (2)

| Operation | ID | Source |
| --- | --- | --- |
| Cell counter and rulers | `measure.mark` | Cellfolio |
| Distances between counted points | `measure.neighbors` | Cellfolio |

## Analyze/Regions (7)

| Operation | ID | Source |
| --- | --- | --- |
| Intensity around region edges | `regions.bands` | Cellfolio |
| Combine saved regions | `regions.combine` | Cellfolio |
| Manage saved regions | `regions.manage` | Cellfolio |
| Region distances and overlap | `regions.overlap` | Cellfolio |
| Measure a region series | `regions.readout` | Cellfolio |
| Measure regions by channel | `regions.stats` | Cellfolio |
| Trace saved regions | `regions.trace` | Cellfolio |

## Analyze/Results (2)

| Operation | ID | Source |
| --- | --- | --- |
| Calculate a results column | `results.calculate` | Cellfolio |
| Edit results | `results.edit` | Cellfolio |

## Analyze/Tools (4)

| Operation | ID | Source |
| --- | --- | --- |
| Compare Images | `analyze.compare_images` | Lumen |
| Directionality | `analyze.directionality` | Lumen |
| Analyze Line Graph | `analyze.line_graph` | Lumen |
| Grid | `overlay.grid` | Lumen |

## Classic/Filters (11)

| Operation | ID | Source |
| --- | --- | --- |
| Enhance local contrast | `classic.clahe` | Cellfolio |
| Edges, sharpen or smooth | `classic.edge` | Cellfolio |
| Histogram equalization | `classic.equalize` | Cellfolio |
| Gaussian blur | `classic.gaussian` | Cellfolio |
| Convolve with a kernel | `classic.kernel` | Cellfolio |
| Enhance contrast | `classic.normalize` | Cellfolio |
| Remove outliers | `classic.outliers` | Cellfolio |
| Rank filters | `classic.rank` | Cellfolio |
| Subtract background | `classic.rolling_ball` | Cellfolio |
| Top-hat filter | `classic.top_hat` | Cellfolio |
| Unsharp mask | `classic.unsharp` | Cellfolio |

## Classic/Measurement (2)

| Operation | ID | Source |
| --- | --- | --- |
| Measure selection | `classic.measure` | Cellfolio |
| Analyze particles | `classic.particles` | Cellfolio |

## Classic/Scale-space features (5)

| Operation | ID | Source |
| --- | --- | --- |
| Gaussian derivatives | `classic.derivative` | Cellfolio |
| Gradient magnitude | `classic.edges` | Cellfolio |
| Hessian eigenvalues | `classic.hessian` | Cellfolio |
| Laplacian of Gaussian | `classic.laplacian` | Cellfolio |
| Structure tensor | `classic.structure` | Cellfolio |

## Classic/Threshold and masks (9)

| Operation | ID | Source |
| --- | --- | --- |
| Auto threshold | `classic.auto_threshold` | Cellfolio |
| Euclidean distance map | `classic.edm` | Cellfolio |
| Auto Local Threshold | `classic.local` | Cellfolio |
| Find maxima | `classic.maxima` | Cellfolio |
| Binary morphology | `classic.morphology` | Cellfolio |
| Binary outline | `classic.outline` | Cellfolio |
| Skeletonize | `classic.skeleton` | Cellfolio |
| Ultimate eroded points | `classic.ultimate` | Cellfolio |
| Watershed | `classic.watershed` | Cellfolio |

## Classic/Z stacks (3)

| Operation | ID | Source |
| --- | --- | --- |
| Gaussian blur 3D | `classic.gaussian3d` | Cellfolio |
| Z projection | `classic.projection` | Cellfolio |
| 3D filters | `classic.rank3d` | Cellfolio |

## Edit (10)

| Operation | ID | Source |
| --- | --- | --- |
| Clear | `edit.clear` | Lumen |
| Clear Outside | `edit.clear_outside` | Lumen |
| Draw | `edit.draw` | Lumen |
| Fill | `edit.fill` | Lumen |
| Flood Fill | `edit.flood_fill` | Lumen |
| Invert | `edit.invert` | Lumen |
| Paint Stroke | `edit.paint_stroke` | Lumen |
| Set Background Value | `edit.set_background` | Lumen |
| Colour Settings | `edit.set_colors` | Lumen |
| Set Foreground Value | `edit.set_foreground` | Lumen |

## Edit/Selection (28)

| Operation | ID | Source |
| --- | --- | --- |
| Add to ROI Manager | `selection.add_to_manager` | Lumen |
| Select All | `selection.all` | Lumen |
| Area to Line | `selection.area_to_line` | Lumen |
| Make Band | `selection.band` | Lumen |
| To Bounding Box | `selection.bounding_box` | Lumen |
| Convex Hull | `selection.convex_hull` | Lumen |
| Create Selection | `selection.create` | Lumen |
| Create Mask | `selection.create_mask` | Lumen |
| Enlarge | `selection.enlarge` | Lumen |
| Fit Circle | `selection.fit_circle` | Lumen |
| Fit Circle to Image | `selection.fit_circle_to_image` | Lumen |
| Fit Ellipse | `selection.fit_ellipse` | Lumen |
| Fit Rectangle | `selection.fit_rectangle` | Lumen |
| Fit Spline | `selection.fit_spline` | Lumen |
| Image to Selection… | `selection.image_to_selection` | Lumen |
| Interpolate / Smooth | `selection.interpolate` | Lumen |
| Make Inverse | `selection.inverse` | Lumen |
| Line to Area | `selection.line_to_area` | Lumen |
| Line Width | `selection.line_width` | Lumen |
| Select None | `selection.none` | Lumen |
| Points from Mask | `selection.points_from_mask` | Lumen |
| Properties… | `selection.properties` | Lumen |
| Rotate Selection | `selection.rotate` | Lumen |
| Rounded Rectangle… | `selection.rounded_rect` | Lumen |
| Scale Selection | `selection.scale` | Lumen |
| Select Bounding Box (guess background) | `selection.select_bounding_box` | Lumen |
| Specify | `selection.specify` | Lumen |
| Wand (trace region) | `selection.wand` | Lumen |

## Image (7)

| Operation | ID | Source |
| --- | --- | --- |
| Crop | `image.crop` | Lumen |
| Duplicate | `image.duplicate` | Lumen |
| Properties / Set Scale | `image.properties` | Lumen |
| Rename | `image.rename` | Lumen |
| Rotate | `image.rotate` | Lumen |
| Scale | `image.scale` | Lumen |
| Set Scale from Line | `image.set_scale_from_line` | Lumen |

## Image/Adjust (13)

| Operation | ID | Source |
| --- | --- | --- |
| Bleach Correction... | `adjust.bleach_correction` | Lumen |
| Apply Display Range to Pixels (B&amp;C Apply) | `adjust.brightness_contrast_apply` | Lumen |
| Color Threshold | `adjust.color_threshold` | Lumen |
| Coordinates (origin) | `adjust.coordinates` | Lumen |
| Window/Level | `adjust.window_level` | Lumen |
| Auto Crop | `image.auto_crop` | Lumen |
| Auto Crop (selection) | `image.auto_crop_selection` | Lumen |
| Canvas Size | `image.canvas_size` | Lumen |
| Apply Threshold → Mask | `threshold.apply` | Lumen |
| Compute Auto Threshold | `threshold.compute` | Lumen |
| Threshold Histogram | `threshold.histogram` | Lumen |
| Auto Local Threshold | `threshold.local` | Lumen |
| Set Threshold | `threshold.set` | Lumen |

## Image/Color (4)

| Operation | ID | Source |
| --- | --- | --- |
| Arrange Channels | `color.arrange` | Lumen |
| Set Channel Names | `color.channel_names` | Lumen |
| Merge Channels | `color.merge` | Lumen |
| Split Channels | `color.split` | Lumen |

## Image/Drawing (2)

| Operation | ID | Source |
| --- | --- | --- |
| Linear Gradient | `edit.linear_gradient` | Lumen |
| Radial Gradient | `edit.radial_gradient` | Lumen |

## Image/Hyperstacks (5)

| Operation | ID | Source |
| --- | --- | --- |
| Hyperstack to Stack | `stacks.hyperstack_to_stack` | Lumen |
| Make Subset | `stacks.make_subset` | Lumen |
| Reduce Dimensionality | `stacks.reduce_dimensionality` | Lumen |
| Re-order Hyperstack | `stacks.reorder` | Lumen |
| Stack to Hyperstack | `stacks.to_hyperstack` | Lumen |

## Image/Lookup Tables (6)

| Operation | ID | Source |
| --- | --- | --- |
| Bake LUT into RGB | `color.bake_lut` | Lumen |
| Display LUTs | `color.display_luts` | Lumen |
| Invert LUT | `color.invert_lut` | Lumen |
| Set LUT | `color.lut` | Lumen |
| Show LUT | `color.show_lut` | Lumen |
| Apply LUT | `type.apply_lut` | Lumen |

## Image/Overlay (18)

| Operation | ID | Source |
| --- | --- | --- |
| Add Selection to Overlay | `overlay.add` | Lumen |
| Add Image to Overlay | `overlay.add_image` | Lumen |
| Draw an annotation | `overlay.annotate` | Cellfolio |
| Add Arrow | `overlay.arrow` | Lumen |
| Burn Image Overlay | `overlay.burn_image` | Lumen |
| Burn In Overlay | `overlay.burn_in` | Lumen |
| Calibration Bar | `overlay.calibration_bar` | Lumen |
| Clear Overlay Items of Type | `overlay.clear_type` | Lumen |
| Edit annotations | `overlay.edit` | Cellfolio |
| Flatten | `overlay.flatten` | Lumen |
| Overlay from ROI Manager | `overlay.from_manager` | Lumen |
| List Overlay Elements | `overlay.list` | Lumen |
| Measure Overlay | `overlay.measure` | Lumen |
| Remove Overlay | `overlay.remove` | Lumen |
| Scale Bar | `overlay.scale_bar` | Lumen |
| Add Text | `overlay.text` | Lumen |
| Time Stamp | `overlay.time_stamp` | Lumen |
| Overlay to ROI Manager | `overlay.to_roi_manager` | Lumen |

## Image/Spectral tools (4)

| Operation | ID | Source |
| --- | --- | --- |
| Discover spectral components | `spectra.discover` | Cellfolio |
| Mix channels with a matrix | `spectra.mix` | Cellfolio |
| Measure channel spectra | `spectra.profile` | Cellfolio |
| Unmix reference spectra | `spectra.unmix` | Cellfolio |

## Image/Stacks (27)

| Operation | ID | Source |
| --- | --- | --- |
| Add Slice | `stacks.add_slice` | Lumen |
| Combine | `stacks.combine` | Lumen |
| Concatenate | `stacks.concatenate` | Lumen |
| Delete Slice | `stacks.delete_slice` | Lumen |
| Grouped Z Project | `stacks.grouped_z_project` | Lumen |
| Images to Stack | `stacks.images_to_stack` | Lumen |
| Insert | `stacks.insert` | Lumen |
| Interpolate ROIs (keyframes) | `stacks.interpolate_rois` | Lumen |
| Label Slices (time stamp) | `stacks.label_slices` | Lumen |
| Make Montage | `stacks.montage` | Lumen |
| Montage to Stack | `stacks.montage_to_stack` | Lumen |
| Orthogonal Views | `stacks.orthogonal_views` | Lumen |
| 3D Project | `stacks.project3d` | Lumen |
| Radial Reslice | `stacks.radial_reslice` | Lumen |
| Reduce | `stacks.reduce` | Lumen |
| Remove Slice Labels | `stacks.remove_slice_labels` | Lumen |
| Reslice | `stacks.reslice` | Lumen |
| Reslice (line) | `stacks.reslice_line` | Lumen |
| Reverse | `stacks.reverse` | Lumen |
| Set Slice Label | `stacks.set_slice_label` | Lumen |
| Slice Labels to Results | `stacks.slice_labels_to_results` | Lumen |
| Stack Statistics | `stacks.statistics` | Lumen |
| Straighten | `stacks.straighten` | Lumen |
| Make Substack | `stacks.substack` | Lumen |
| Stack to Images | `stacks.to_images` | Lumen |
| Plot Z-axis Profile | `stacks.z_profile` | Lumen |
| Z Project | `stacks.z_project` | Lumen |

## Image/Transform (14)

| Operation | ID | Source |
| --- | --- | --- |
| Bin | `image.bin` | Lumen |
| Flip Horizontally | `image.flip_h` | Lumen |
| Flip Vertically | `image.flip_v` | Lumen |
| Flip Z | `image.flip_z` | Lumen |
| Results to Image | `image.from_results` | Lumen |
| Perspective Correction (4 corners) | `image.perspective` | Lumen |
| Rotate 90° | `image.rotate90` | Lumen |
| Shear | `image.shear` | Lumen |
| Image to Results | `image.to_results` | Lumen |
| Landmark Correspondences (two images) | `image.transform_landmark_correspondences` | Lumen |
| Landmark Transform (Rigid / Similarity / Affine / Perspective) | `image.transform_landmarks` | Lumen |
| Moving Least Squares Deformation | `image.transform_mls` | Lumen |
| Translate | `image.translate` | Lumen |
| Polar Transform | `image.warp_polar` | Lumen |

## Image/Type (9)

| Operation | ID | Source |
| --- | --- | --- |
| 16-bit | `type.16bit` | Lumen |
| 32-bit | `type.32bit` | Lumen |
| 8-bit | `type.8bit` | Lumen |
| 8-bit Color | `type.8bit_color` | Lumen |
| HSB Stack | `type.hsb_stack` | Lumen |
| Lab Stack | `type.lab_stack` | Lumen |
| RGB Color | `type.rgb` | Lumen |
| RGB Stack | `type.rgb_stack` | Lumen |
| Stack to RGB (slices as R, G, B) | `type.slices_to_rgb` | Lumen |

## Light/HDR (2)

| Operation | ID | Source |
| --- | --- | --- |
| Merge exposures | `light.merge` | Cellfolio |
| Bake tone mapping | `light.tonemap` | Cellfolio |

## Light/Stacks (1)

| Operation | ID | Source |
| --- | --- | --- |
| Blend or measure a stack | `light.stack` | Cellfolio |

## Plugins/3D (1)

| Operation | ID | Source |
| --- | --- | --- |
| Measure Surface (3D) | `mesh.measure` | Lumen |

## Plugins/MorphoLibJ (36)

| Operation | ID | Source |
| --- | --- | --- |
| Analyze Regions | `morpho.analyze_regions` | Lumen |
| Analyze Regions 3D | `morpho.analyze_regions_3d` | Lumen |
| Area Opening | `morpho.area_opening` | Lumen |
| Assign Measure to Label | `morpho.assign_measure_to_label` | Lumen |
| Binary Overlay | `morpho.binary_overlay` | Lumen |
| Chamfer Distance Map | `morpho.chamfer_distance_map` | Lumen |
| Crop Label | `morpho.crop_label` | Lumen |
| Dilate Labels | `morpho.dilate_labels` | Lumen |
| Directional Filtering | `morpho.directional_filter` | Lumen |
| Extended Min &amp; Max | `morpho.extended_min_max` | Lumen |
| Fill Holes (Binary / Gray) | `morpho.fill_holes` | Lumen |
| Fill Label Holes | `morpho.fill_label_holes` | Lumen |
| Morphological Filters | `morpho.filters` | Lumen |
| Morphological Filters (3D) | `morpho.filters_3d` | Lumen |
| Geodesic Distance Map | `morpho.geodesic_distance_map` | Lumen |
| Impose Min &amp; Max | `morpho.impose_min_max` | Lumen |
| Intensity Measurements 2D/3D | `morpho.intensity_measurements` | Lumen |
| Keep Largest Label | `morpho.keep_largest_label` | Lumen |
| Kill Borders | `morpho.kill_borders` | Lumen |
| Label Morphological Filters | `morpho.label_morphology` | Lumen |
| Label Overlap Measures | `morpho.label_overlap_measures` | Lumen |
| Label Overlay | `morpho.label_overlay` | Lumen |
| Label Size Opening | `morpho.label_size_opening` | Lumen |
| Label Boundaries | `morpho.labels_to_boundaries` | Lumen |
| Labels To RGB | `morpho.labels_to_rgb` | Lumen |
| Marker-controlled Watershed | `morpho.marker_watershed` | Lumen |
| Merge Labels | `morpho.merge_labels` | Lumen |
| Microstructure Analysis | `morpho.microstructure_analysis` | Lumen |
| Morphological Segmentation | `morpho.morphological_segmentation` | Lumen |
| Morphological Reconstruction | `morpho.reconstruct` | Lumen |
| Region Adjacency Graph | `morpho.region_adjacency_graph` | Lumen |
| Regional Min &amp; Max | `morpho.regional_min_max` | Lumen |
| Remove Label at Point | `morpho.remove_label_at` | Lumen |
| Remove Largest Label | `morpho.remove_largest_label` | Lumen |
| Replace / Remove Labels | `morpho.replace_label` | Lumen |
| Select Label | `morpho.select_label` | Lumen |

## Plugins/Registration (19)

| Operation | ID | Source |
| --- | --- | --- |
| Align Channels | `registration.align_channels` | Lumen |
| Align Stack (StackReg / SIFT) | `registration.align_stack` | Lumen |
| Correct 3D Drift (phase correlation) | `registration.align_time_3d` | Lumen |
| Apply Deformation | `registration.apply_deformation` | Lumen |
| Block Matching (sparse displacement field) | `registration.block_matching_2d` | Lumen |
| Descriptor-based Registration (2D/3D) | `registration.descriptor_registration` | Lumen |
| Descriptor-based Series Registration (2D/3D + t) | `registration.descriptor_series` | Lumen |
| Correct Drift (3D) | `registration.drift_correct` | Lumen |
| Elastic Alignment (Optical Flow) | `registration.elastic_align` | Lumen |
| Elastic Registration (bUnwarpJ-style) | `registration.elastic_pair` | Lumen |
| Extract Correspondences (SIFT / MOPS / ORB / Block matching) | `registration.extract_correspondences` | Lumen |
| Extract SIFT Correspondences | `registration.feature_correspondences` | Lumen |
| Register with Manual Landmarks | `registration.landmark_pairs` | Lumen |
| Align Channels (3D) | `registration.multi_channel_3d` | Lumen |
| Pairwise Stitching | `registration.pairwise_stitch` | Lumen |
| Phase Correlation | `registration.phase_correlation` | Lumen |
| Register 3D Volume to Image | `registration.register_3d` | Lumen |
| Register to Image | `registration.register_to_image` | Lumen |
| Extended Depth of Field (Stack Focuser) | `registration.stack_focus` | Lumen |

## Plugins/Segmentation (28)

| Operation | ID | Source |
| --- | --- | --- |
| Active Contour (Chan-Vese) | `segment.active_contour` | Lumen |
| Apply Pixel Classifier | `segment.apply_classifier` | Lumen |
| Classifier Info | `segment.classifier_info` | Lumen |
| Classifier Overlay | `segment.classifier_overlay` | Lumen |
| Color Clustering | `segment.color_clustering` | Lumen |
| Expand Labels | `segment.expand_labels` | Lumen |
| Filter Labels | `segment.label_filter` | Lumen |
| Labels to ROIs | `segment.labels_to_rois` | Lumen |
| Merge Touching Labels | `segment.merge_touching_labels` | Lumen |
| Morphological Snakes | `segment.morph_snakes` | Lumen |
| Multi-Otsu Threshold | `segment.multi_otsu` | Lumen |
| Random Walker | `segment.random_walker` | Lumen |
| Remove Border Labels | `segment.remove_border_labels` | Lumen |
| ROIs to Labels | `segment.rois_to_labels` | Lumen |
| Seeded Watershed | `segment.seeded_watershed` | Lumen |
| Shrink Labels | `segment.shrink_labels` | Lumen |
| Superpixels | `segment.superpixels` | Lumen |
| Train Pixel Classifier | `segment.train_classifier` | Lumen |
| Apply 3D Pixel Classifier | `segment3d.apply_classifier` | Lumen |
| Expand Labels 3D | `segment3d.expand_labels_3d` | Lumen |
| Filter Labels 3D | `segment3d.filter_labels_3d` | Lumen |
| Label 3D (Connected Components) | `segment3d.label_3d` | Lumen |
| Labels to ROIs 3D | `segment3d.labels_to_rois_3d` | Lumen |
| Measure Labels 3D | `segment3d.measure_labels_3d` | Lumen |
| Random Walker 3D | `segment3d.random_walker_3d` | Lumen |
| Seeded Watershed 3D | `segment3d.seeded_watershed_3d` | Lumen |
| Train 3D Pixel Classifier | `segment3d.train_classifier` | Lumen |
| Distance Watershed 3D | `segment3d.watershed_3d` | Lumen |

## Plugins/Time Lapse (1)

| Operation | ID | Source |
| --- | --- | --- |
| Phase Map | `timelapse.phase_map` | Lumen |

## Plugins/Tracking (20)

| Operation | ID | Source |
| --- | --- | --- |
| Add Spot | `tracking.add_spot` | Lumen |
| Clear Tracks | `tracking.clear_tracks` | Lumen |
| Delete Spot | `tracking.delete_spot` | Lumen |
| Detect Spots | `tracking.detect_spots` | Lumen |
| Feature Tables (Spots / Edges / Tracks) | `tracking.feature_tables` | Lumen |
| Filter Spots | `tracking.filter_spots` | Lumen |
| Filter Tracks | `tracking.filter_tracks` | Lumen |
| Kymograph | `tracking.kymograph` | Lumen |
| Link Spots (LAP) | `tracking.link_spots` | Lumen |
| Link Two Spots | `tracking.link_two_spots` | Lumen |
| Manual Tracking: Add Point | `tracking.manual_add_point` | Lumen |
| Manual Tracking: Delete Point | `tracking.manual_delete_point` | Lumen |
| Manual Tracking: New Track | `tracking.manual_new_track` | Lumen |
| Merge Two Tracks | `tracking.merge_tracks` | Lumen |
| Track Display Settings | `tracking.set_display` | Lumen |
| Split Track at Frame | `tracking.split_track` | Lumen |
| Track (detect + link) | `tracking.track` | Lumen |
| Tracks to ROIs | `tracking.tracks_to_rois` | Lumen |
| Undo Track Edit | `tracking.undo_edit` | Lumen |
| Unlink Two Spots | `tracking.unlink_spots` | Lumen |

## Process (11)

| Operation | ID | Source |
| --- | --- | --- |
| Image Calculator | `process.calculator` | Lumen |
| CLAHE (Local Contrast) | `process.clahe` | Lumen |
| Enhance Contrast | `process.enhance_contrast` | Lumen |
| Find Edges | `process.find_edges` | Lumen |
| Laplacian of Gaussian | `process.laplacian` | Lumen |
| Optic Flow (Dense) | `process.optic_flow` | Lumen |
| Retinex | `process.retinex` | Lumen |
| Shadows | `process.shadows` | Lumen |
| Sharpen | `process.sharpen` | Lumen |
| Smooth | `process.smooth` | Lumen |
| Subtract Background | `process.subtract_background` | Lumen |

## Process/Binary (19)

| Operation | ID | Source |
| --- | --- | --- |
| Close | `binary.close` | Lumen |
| Convex Hull (binary) | `binary.convex_hull` | Lumen |
| Dilate | `binary.dilate` | Lumen |
| Distance Map | `binary.distance_map` | Lumen |
| Distance Map 3D | `binary.distance_map_3d` | Lumen |
| Dither | `binary.dither` | Lumen |
| Erode | `binary.erode` | Lumen |
| Fill Holes | `binary.fill_holes` | Lumen |
| Label Connected Components | `binary.label` | Lumen |
| Make Binary | `binary.make` | Lumen |
| Binary Median (majority) | `binary.median` | Lumen |
| Open | `binary.open` | Lumen |
| Outline | `binary.outline` | Lumen |
| Remove Small Objects | `binary.remove_small` | Lumen |
| Signed Distance Map | `binary.signed_distance_map` | Lumen |
| Skeletonize | `binary.skeletonize` | Lumen |
| Ultimate Points | `binary.ultimate_points` | Lumen |
| Voronoi | `binary.voronoi` | Lumen |
| Watershed | `binary.watershed` | Lumen |

## Process/FFT (8)

| Operation | ID | Source |
| --- | --- | --- |
| FD Math | `process.fd_math` | Lumen |
| FFT | `process.fft` | Lumen |
| Bandpass Filter (FFT) | `process.fft_bandpass` | Lumen |
| Custom Filter (FFT) | `process.fft_custom_filter` | Lumen |
| FFT Options | `process.fft_options` | Lumen |
| Redisplay Power Spectrum | `process.fft_redisplay_power_spectrum` | Lumen |
| Swap Quadrants | `process.fft_swap_quadrants` | Lumen |
| Inverse FFT | `process.inverse_fft` | Lumen |

## Process/Filters (19)

| Operation | ID | Source |
| --- | --- | --- |
| Bilateral Filter | `filters.bilateral` | Lumen |
| Convolve | `filters.convolve` | Lumen |
| Difference of Gaussians | `filters.dog` | Lumen |
| Ridge / Vessel Filter | `filters.frangi` | Lumen |
| Gaussian Blur | `filters.gaussian` | Lumen |
| Gaussian Blur 3D | `filters.gaussian3d` | Lumen |
| Maximum | `filters.maximum` | Lumen |
| Mean | `filters.mean` | Lumen |
| Median | `filters.median` | Lumen |
| Minimum | `filters.minimum` | Lumen |
| Non-local Means Denoise | `filters.nlmeans` | Lumen |
| Normalize Local Contrast | `filters.normalize_local_contrast` | Lumen |
| 3D Filters (Median / Mean / Min / Max) | `filters.rank3d` | Lumen |
| ROF Denoise | `filters.rof_denoise` | Lumen |
| Shape Index | `filters.shape_index` | Lumen |
| Show Circular Masks | `filters.show_circular_masks` | Lumen |
| Top Hat | `filters.tophat` | Lumen |
| Unsharp Mask | `filters.unsharp` | Lumen |
| Variance | `filters.variance` | Lumen |

## Process/Math (20)

| Operation | ID | Source |
| --- | --- | --- |
| Abs | `math.abs` | Lumen |
| Add | `math.add` | Lumen |
| AND | `math.and` | Lumen |
| Divide | `math.divide` | Lumen |
| Exp | `math.exp` | Lumen |
| Gamma | `math.gamma` | Lumen |
| Log | `math.log` | Lumen |
| Max | `math.max` | Lumen |
| Min | `math.min` | Lumen |
| Multiply | `math.multiply` | Lumen |
| NaN Background | `math.nan_background` | Lumen |
| OR | `math.or` | Lumen |
| Reciprocal | `math.reciprocal` | Lumen |
| Set | `math.set` | Lumen |
| Square Root | `math.sqrt` | Lumen |
| Square | `math.square` | Lumen |
| Subtract | `math.subtract` | Lumen |
| XOR | `math.xor` | Lumen |
| Create calculated channel | `pixels.channel` | Cellfolio |
| Pixel formula | `pixels.formula` | Cellfolio |

## Process/Noise (6)

| Operation | ID | Source |
| --- | --- | --- |
| Add Noise | `noise.add` | Lumen |
| Add Specified Noise | `noise.add_specified` | Lumen |
| Despeckle | `noise.despeckle` | Lumen |
| Remove NaNs | `noise.remove_nans` | Lumen |
| Remove Outliers | `noise.remove_outliers` | Lumen |
| Salt and Pepper | `noise.salt_pepper` | Lumen |

## Process/Restore detail (3)

| Operation | ID | Source |
| --- | --- | --- |
| Blur with a point spread function | `restore.blur` | Cellfolio |
| Restore detail · deconvolution | `restore.detail` | Cellfolio |
| Build a point spread function | `restore.psf` | Cellfolio |

## Registration/B-spline (6)

| Operation | ID | Source |
| --- | --- | --- |
| B-spline registration | `registration.spline_align` | Cellfolio |
| Check deformation and folds | `registration.spline_check` | Cellfolio |
| Fit a B-spline grid to a field | `registration.spline_fit` | Cellfolio |
| Import bUnwarpJ transform | `registration.spline_import` | Cellfolio |
| Invert deformation field | `registration.spline_inverse` | Cellfolio |
| Apply B-spline transform | `registration.spline_warp` | Cellfolio |

## Registration/Mosaics (3)

| Operation | ID | Source |
| --- | --- | --- |
| Elastic tile montage | `registration.elastic_tiles` | Cellfolio |
| Stitch by position or overlap | `registration.tile_collection` | Cellfolio |
| Stitch a tile grid | `registration.tile_grid` | Cellfolio |

## Segmentation/Pixel learning (3)

| Operation | ID | Source |
| --- | --- | --- |
| Check classifier on marked regions | `segment.assess` | Cellfolio |
| Reuse classifier training | `segment.restore_training` | Cellfolio |
| Classifier uncertainty map | `segment.uncertainty` | Cellfolio |

## Tracking/Trajectories (4)

| Operation | ID | Source |
| --- | --- | --- |
| Edit trajectories | `tracking.edit_model` | Cellfolio |
| Import track model XML | `tracking.load_model` | Cellfolio |
| Mean squared displacement | `tracking.motion` | Cellfolio |
| Plot trajectories | `tracking.profiles` | Cellfolio |

## Layer effects

### Light

| Effect | ID | Purpose |
| --- | --- | --- |
| Brightness &amp; contrast | `light` |  |
| Exposure | `exposure` |  |
| Shadows &amp; highlights | `shadows` |  |
| Levels | `levels` |  |
| Curves | `curves` |  |
| Auto levels | `auto` |  |
| Invert | `invert` |  |

### Color

| Effect | ID | Purpose |
| --- | --- | --- |
| Hue, saturation &amp; lightness | `hsl` |  |
| Vibrance | `vibrance` |  |
| Color balance | `balance` |  |
| White balance | `warmth` |  |
| Black &amp; white | `mono` |  |
| Recolor | `tint` |  |
| Split toning | `split` |  |
| Gradient map | `gradient` |  |
| Channel mixer | `mixer` |  |
| Selective color | `selective` |  |
| Color lookup · LUT | `color_lut` | Apply a saved color grade to the display. Import .cube, .3dl or Hald PNG, or estimate a look from matching images. |

### Detail

| Effect | ID | Purpose |
| --- | --- | --- |
| Gaussian blur | `gaussian` |  |
| Box blur | `box` |  |
| Motion blur | `motion` |  |
| Median | `median` |  |
| Unsharp mask | `sharp` |  |
| Clarity | `clarity` |  |
| High pass | `highpass` |  |
| Bloom | `bloom` |  |

### Effects

| Effect | ID | Purpose |
| --- | --- | --- |
| Vignette | `vignette` |  |
| Posterize | `poster` |  |
| Threshold | `threshold` |  |
| Solarize | `solarize` |  |
| Mosaic | `pixel` |  |
| Detect edges | `edge` |  |
| Grain | `noise` |  |
| Outline | `outline` |  |
| Drop shadow | `shadow` |  |
| Twirl | `twirl` |  |
| Lens distortion | `lens` |  |

### Develop

| Effect | ID | Purpose |
| --- | --- | --- |
| Filmic contrast | `filmic` |  |
| Local tone compression | `compression` |  |
| Haze removal | `dehaze` |  |
| Even lighting | `even` |  |
| Equalize histogram | `equalize` |  |
| Midtone contrast | `midtone` |  |
| Neutral gray | `neutral` | Pick an area that should look gray. |
| Tonal ranges | `zone` |  |
| Highlight recovery | `recover` | Neutralizes bright color fringes in the display. Clipped source values cannot be recovered. |

### Color tools

| Effect | ID | Purpose |
| --- | --- | --- |
| Three-way color | `wheels` |  |
| Selective ink | `cmyk` |  |
| Hue band | `band` |  |
| Lab color | `lab` |  |
| Color vision proof | `simulate` | Approximate color vision or grayscale in linear sRGB. This proof layer appears in display exports. |
| Isolate channel | `channel_view` |  |
| Selective desaturation | `preserve` |  |
| Photo filter | `photo_filter` |  |
| Palette quantization | `palette` |  |

### Restoration

| Effect | ID | Purpose |
| --- | --- | --- |
| Edge-preserving blur | `guided` |  |
| Multiscale denoise | `wavelet` |  |
| Dust &amp; scratches | `dust` |  |
| Iterative sharpen | `deconvolve` |  |
| Frequency separation | `frequency` | High shows the residual around 50% gray. Recombined preserves the original when detail gain is zero. |
| Local contrast | `local_contrast` |  |
| Minimum filter | `minimum` |  |
| Maximum filter | `maximum` |  |
| Defringe | `defringe` |  |
| Color to alpha | `unmatte` | Reconstructs transparency around the selected matte color, including antialiased edges. |
| Extend edge colors | `clean_edge` |  |
| Alpha levels | `alpha_levels` |  |

### Optics

| Effect | ID | Purpose |
| --- | --- | --- |
| Lens blur | `aperture` |  |
| Depth of field | `focus` |  |
| Radial blur | `spin` |  |
| Zoom blur | `zoom` |  |
| Chromatic aberration | `aberration` |  |
| Lens correction | `lens_correct` |  |
| Diffusion | `diffuse` |  |
| Light rays | `light_beams` |  |

### Distort

| Effect | ID | Purpose |
| --- | --- | --- |
| Wave | `wave` |  |
| Ripple | `ripple` |  |
| Mirror | `mirror` |  |
| Kaleidoscope | `kaleidoscope` |  |
| Polar coordinates | `polar` |  |
| Spherize | `sphere` |  |
| Displace | `displace` |  |
| Offset and wrap | `offset` |  |
| Repeat tiles | `tiles` |  |
| Scatter | `diffusion` |  |
| Glitch | `shards` |  |

### Illustration

| Effect | ID | Purpose |
| --- | --- | --- |
| Emboss | `emboss` |  |
| Pencil | `sketch` |  |
| Ink outlines | `comic` |  |
| Contour lines | `bands` |  |
| Halftone | `screen` |  |
| Crosshatch | `hatch` |  |
| Ordered dither | `dither` |  |
| Stained glass | `stained` |  |
| Color separation | `pixel_shift` |  |
| Gradient lighting | `split_light` |  |

### Light and relief

| Effect | ID | Purpose |
| --- | --- | --- |
| Lighting | `lighting` |  |
| Bevel &amp; emboss | `bevel` |  |
| Inner shadow | `inner_shadow` |  |
| Inner glow | `inner_glow` |  |
| Outer glow | `outer_glow` |  |
| Long shadow | `extrude` |  |
| Feather border | `fade_border` |  |
| Outline glow | `outline_blur` |  |
