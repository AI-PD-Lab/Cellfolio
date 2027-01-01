# Built-in image processing

Required Notice: Copyright (c) 2026 Jetzu (https://github.com/Jetzu/Lumen)

This directory contains a source subset of [Lumen 0.1.1 at f7d8fdf](https://github.com/Jetzu/Lumen/tree/f7d8fdfe83bbae42975f62963b0c99f0b1e982ad). Read the [license](LICENSE.md) and [upstream component notes](LEGAL.md). The latter describe the upstream project as a whole. Cellfolio ships a smaller set.

Cellfolio uses Lumen's images, measurements, numeric routines, command definitions and file readers as a library. The included command initializer uses fixed imports. The overlay renderer calls Cellfolio’s annotation painter after testing the plane position. The macro recorder table contains just the option readers and mappings. The macro interpreter, plugin loader, Java bridge, assistant, application, web services and unneeded commands are omitted. Source whitespace is normalized. Cellfolio selects the operations it exposes in `science/image-operations.txt` and implements its own file boundary, display, editing, figure links and request handling.

The library is present in this repository. No other imaging application is required to build or run it. To audit the vendored files, maintainers can optionally run `python scripts/vendor_lumen.py /path/to/Jetzu-Lumen --check` against a Git checkout containing the pinned revision.
