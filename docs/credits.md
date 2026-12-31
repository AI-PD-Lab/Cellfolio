[Cellfolio](../README.md) · [Artwork and credits](../README.md#artwork-and-credits) · [Build guide](../desktop/README.md)

# Sources and component notices

## Figure artwork

Cellfolio records a source and license for each built-in entry. Use **File → Artwork credits** for the current figure. Keep the text file with your exported image. When you change a sourced drawing, describe your changes and retain its attribution. Check the original entry if a journal needs more detail.

| Collection | Entries | Identification |
| --- | ---: | --- |
| [Reactome](https://reactome.org/icon-lib) | 2,569 | Stable Reactome identifiers link to [individual illustrations and metadata](https://github.com/reactome/reactome_illustrations/tree/main/icons). Each entry names its artist. [License](https://reactome.org/license). |
| [Bioicons](https://github.com/duerrsimon/bioicons/tree/main/static/icons) | 2,520 | 465 CC0, 1,376 CC BY 3.0 and 679 CC BY 4.0 drawings. Authorship varies by entry. |
| [Health Icons](https://healthicons.org/) | 727 | Recolored icons from the CC0 collection. |
| [Protein Data Bank](https://www.rcsb.org/) | 169 | Cellfolio projections from the [accession list](../desktop/accessions.txt). Cite the relevant structure and paper. Verify the projection in a molecular viewer. |
| Cellfolio | 601 | Includes 315 original ML components and 154 adjustable schematics. Cellfolio draws the [vessels and plates](../public/bio-lab.js) from editable vector paths, including the lettering. |

The **Bio icons** and **ML icons** tabs classify the same library by use. Their totals differ from the source collections above. The ML tab also includes 27 sourced icons. Personal artwork remains separate. Cellfolio cannot determine rights to uploaded images, pasted files or private collections. A file name in the credits is a reminder to identify the source.

## Editor components

- Vector geometry uses [Paper.js](../public/paper-license.txt) and [Clipper](../public/clipper-license.txt).
- Equations use [MathJax, New Computer Modern glyphs and mhchemParser](../public/equation-notices.txt). The [worker build](../scripts/vendor-equations.mjs) bundles the selected modules for offline use.
- Chemical editing and structure layout use [OpenChemLib](../public/openchemlib-license.txt). The [build inputs](../scripts/vendor-chem.mjs) describe the included files.
- The [layered drawing reader](https://github.com/storytold/craft-libs/tree/a9f0f456cd478e366efe76f9fd9a57e9f5e23efc) uses code from the ArtCraft team under the MIT license. The reader and its notices ship with Cellfolio.
- The included [on-device language model](../desktop/README.md#build-the-on-device-assistant) uses Qwen3 0.6B weights and llama.cpp. Their licenses and notices accompany the packaged model.
- Tracing uses [ImageTracerJS](../public/imagetracer.js).
- Type and interface assets include [Inter](../public/inter-license.txt), [DejaVu](../public/DejaVu-licence.txt) and [Lucide](../public/lucide-license.txt).
- The bundled [export and compression notices](../public/press-licenses.txt) cover components used in the offline editor. [vendor.mjs](../scripts/vendor.mjs) records the build inputs.
- MP4 video uses [h264-mp4-encoder](https://github.com/TrevorSundberg/h264-mp4-encoder) 2.0.0. The desktop package includes its MIT license and component notices, including the CC0 minih264 encoder.
- Desktop packaging uses Electron. The source and build dependencies are listed in [package-lock.json](../package-lock.json).

## Science components

The local science engine uses [Lumen](https://github.com/Jetzu/Lumen) 0.1.1. A [pinned subset of the processing library](../science/lumen/UPSTREAM.md) is part of the Cellfolio source. The packaged science edition includes the core and its notices. The Lumen user interface, assistant and personal plugins are separate.

> Required Notice: Copyright (c) 2026 Jetzu (https://github.com/Jetzu/Lumen)

[Lumen license, PolyForm Noncommercial 1.0.0](https://github.com/Jetzu/Lumen/blob/main/LICENSE.md) · [Lumen component notes](https://github.com/Jetzu/Lumen/blob/main/LEGAL.md)

The [science requirements](../science/requirements.txt) list the Python packages used for this build. The [build script](../science/freeze.py) collects distribution notices under `science/Notices/` in the app resources. That folder includes `Components.txt`, the Lumen license, Python notices and bundled third-party notices, including PDFium components. Preserve the relevant license files when distributing a build.

Cellfolio implements [adaptive filters and scale-space measurements](../tests/fixtures/README.md) with its embedded numeric library. The compatibility tests use synthetic images and saved reference results.

## Examples

[Motion along a path](../examples/motion-along-a-path.cellfolio) uses a generated two-channel image stack. The maps show the sampled intensity in each channel. Both velocity captions read the corresponding trace measurements.

The [paired cells example](../examples/cell-pair.cellfolio) uses synthetic intensity fields, Cellfolio schematics and a Magma display map. The worksheet and graph use pixel measurements from the embedded example stack. The drawings are illustrations and the two traces illustrate the software workflow. The [ML guide](ml.md) lists references for model diagrams. No project examples represent a reported experiment.
