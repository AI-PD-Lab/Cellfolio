# ImageJ compatibility checks

All 30 `fiji.*` commands run inside Cellfolio. Their names are retained so saved projects and MCP requests keep working. They do not execute external code. These are independent implementations with finite validation coverage. Check your measurements before replacing a validated analysis.

## Reference data

`imagej.json` describes 321 input and output comparisons. `imagej.npz` contains only synthetic pixel arrays and expected numeric results. Each input contains a mixture of gradients, isolated peaks, binary regions and deterministic noise, or a binary mask with touching objects and a hole. The default stack is 5 × 39 × 43. The files include 8-bit and 16-bit integers and 32-bit floating-point intensities. Load arrays with `allow_pickle=False`.

The references were measured with the [earlier numeric adapters](https://github.com/Jetzu/Cellfolio/tree/1f9c06399d008631065ebdc300fcef7ec02dc08f/science/fiji) using ImageJ 1.54p, Auto Local Threshold 1.11.0, mpicbg 1.6.0 and ImageScience 3.0.0. No third-party executable or application is needed for these comparisons.

Each row specifies the operation, source, plane count, settings, block depth and optional pixel spacing and mask. Image values and result tables are compared directly. Integer outputs must match exactly. Floating-point comparisons use a per-image absolute tolerance of 0.00002 times the largest absolute reference value and a relative tolerance of 0.000002. Table values use 0.000002 for both tolerances.

Two cases at Gaussian scales 1.3 and 1.79 are marked `ties`. In a plane with a linear intensity ramp the old edge detector retained 37 and 20 pixels, respectively, on essentially equal gradients. Cellfolio uses strict local maxima at the working precision and suppresses these ties. The test checks the affected plane, the number and direction of differences and the unthinned neighbor values. All other planes still have to match. For 3D local maxima the old implementation returned no image. A separate test checks tied maxima and all three supported bit depths.

## Method references

- [ImageJ image processing](https://imagej.net/ij/docs/guide/146-29.html), [3D Gaussian filter](https://imagej.net/ij/developer/source/ij/plugin/GaussianBlur3D.java.html) and [3D neighborhood conventions](https://imagej.net/ij/developer/source/ij/process/StackProcessor.java.html)
- [Local threshold methods and parameter conventions](https://imagej.net/plugins/auto-local-threshold)
- [Contrast-limited adaptive histogram equalization](https://imagej.net/plugins/clahe)
- [FeatureJ derivatives](https://imagescience.org/meijering/software/featurej/derivatives/) and [directional edge suppression](https://imagescience.org/meijering/software/featurej/edges/)
- [Embedded Lumen library and notices](../../science/lumen/UPSTREAM.md)
