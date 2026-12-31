# Image processing checks

All 30 legacy image operations run inside Cellfolio. Their original identifiers remain valid in saved projects and MCP requests. The implementations have finite validation coverage. Check your measurements before replacing a validated analysis.

## Reference data

The JSON manifest in this directory describes 321 input and output comparisons. The accompanying NPZ archive contains only synthetic pixel arrays and expected numeric results. Each input contains a mixture of gradients, isolated peaks, binary regions and deterministic noise, or a binary mask with touching objects and a hole. The default stack is 5 × 39 × 43. The files include 8-bit and 16-bit integers and 32-bit floating-point intensities. Load arrays with `allow_pickle=False`.

The stored reference results come from the earlier adapters at revision `1f9c063`. The reference engine was version 1.54p, with local thresholding 1.11.0, histogram equalization 1.6.0 and scale-space measurements 3.0.0. The tests read the expected results locally.

Each row specifies the operation, source, plane count, settings, block depth and optional pixel spacing and mask. Image values and result tables are compared directly. Integer outputs must match exactly. Floating-point comparisons use a per-image absolute tolerance of 0.00002 times the largest absolute reference value and a relative tolerance of 0.000002. Table values use 0.000002 for both tolerances.

Two cases at Gaussian scales 1.3 and 1.79 are marked `ties`. In a plane with a linear intensity ramp the old edge detector retained 37 and 20 pixels, respectively, on essentially equal gradients. Cellfolio uses strict local maxima at the working precision and suppresses these ties. The test checks the affected plane, the number and direction of differences and the unthinned neighbor values. All other planes still have to match. For 3D local maxima the old implementation returned no image. A separate test checks tied maxima and all three supported bit depths.

## Sources

- [Cellfolio image algorithms](../../science/ij_runtime.py)
- [Embedded Lumen library and notices](../../science/lumen/UPSTREAM.md)
