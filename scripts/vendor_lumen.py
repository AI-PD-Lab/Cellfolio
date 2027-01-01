"""Maintenance only. Refresh the embedded scientific image library from a reviewed upstream revision.

No checkout is needed to run Cellfolio, its tests or its packaging process.
The public repository, provenance and notices are recorded in science/lumen/.
"""

import argparse
import ast
from pathlib import Path
import subprocess

REVISION = "f7d8fdfe83bbae42975f62963b0c99f0b1e982ad"
ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "science/lumen"
LIBRARY = (
    "__init__ fitting ij_autothreshold ij_compat image io lazy luts measure overlay_render "
    "profile registry render roi session threshold undo"
).split()
MODULES = (
    "_imagej _imagej_binary _imagej_measure _imagej_roi _imagej_types _util "
    "analysis_extra analysis_more analyze binary bleach calculator classifier_ops color colors edit edit_extra "
    "enhance extras filters gel math_ops mesh_ops morpho_extra morpho_ops noise overlay_extra paint process_extra "
    "registration registration3d registration_bspline registration_extra registration_features segmentation "
    "segmentation3d stacks stacks_extra stitching_extra threshold_ops timelapse_ops tracking tracking_extra "
    "transform transform_extra transform_mls types_ops"
).split()
READERS = "__init__ _ole dm3 zvi".split()


def option_readers(source):
    """Keep the original reader functions and mappings, without the macro interpreter or command dispatch."""
    lines = source.splitlines()
    out = [
        '"""ImageJ recorder option readers from Lumen, for the Cellfolio recipe translator."""',
        "from __future__ import annotations",
        "import re",
        "from typing import Any",
        "from .registry import REGISTRY\n",
        "SIMPLE_MAPPINGS = {}",
        "def simple(*names, lumen, params=None, notes='', stack_flag=True):",
        "    SIMPLE_MAPPINGS.setdefault(lumen, []).append((tuple(names), dict(params or {}), stack_flag))\n",
    ]
    readers = {
        "Options",
        "_color_hex",
        "_collect_params",
        "const",
        "_keyed",
        "flag",
        "num",
        "text",
        "_gauss_sigma",
        "_local_threshold_method",
        "_calibrate_function",
    }
    for node in ast.parse(source).body:
        if (
            getattr(node, "name", "") in readers
            or isinstance(node, (ast.Assign, ast.AnnAssign))
            and getattr(getattr(node, "targets", [None])[0], "id", "") == "_SETUP_DIALOG"
            or isinstance(node, (ast.Expr, ast.For))
            and any(isinstance(x, ast.Call) and getattr(x.func, "id", "") == "simple" for x in ast.walk(node))
        ):
            out.extend(lines[node.lineno - 1 : node.end_lineno])
            out.append("")
    return "\n".join(out)


def overlay_painter(source):
    """Use the same application renderer for a preview, a flattened copy and burned pixels."""
    target = '        if typ == "text":\n            _draw_text(draw, o, W, H)'
    if source.count(target) != 1:
        raise ValueError("Check the overlay renderer before updating the built-in library.")
    return source.replace(
        target,
        (
            "        from image_overlays import render_custom\n"
            "        if render_custom(im, draw, o, index, img):\n"
            "            continue\n"
        )
        + target,
    )


def files(read):
    yield "__init__.py", read("lumen/__init__.py")
    for notice in ("LICENSE.md", "LEGAL.md"):
        yield notice, read(notice)
    libraries = [*LIBRARY, *("ops/" + name for name in MODULES), *("readers/" + name for name in READERS)]
    for name in libraries:
        source = read("lumen/core/" + name + ".py")
        if name == "ij_compat":
            source = option_readers(source)
        elif name == "overlay_render":
            source = overlay_painter(source)
        elif name == "ops/overlay_extra":
            source = source.replace(
                "    items = [(i, o) for i, o in enumerate(img.overlay, 1) if o in _overlay_shaped(img)]",
                "    shapes = {id(o) for o in _overlay_shaped(img)}\n"
                "    items = [(i, o) for i, o in enumerate(img.overlay, 1) if id(o) in shapes]",
            )
        elif name == "ops/extras":
            source = source[: source.index('@op("script.run_ij_macro"')].rstrip() + "\n"
        yield "core/" + name + ".py", "\n".join(line.rstrip() for line in source.splitlines()).rstrip() + "\n"
    yield (
        "core/ops/__init__.py",
        (
            '"""Only modules built into Cellfolio. No directory scanning, file imports or user extensions."""\n\n'
            + "from . import (\n"
            + "".join(f"    {name},\n" for name in MODULES if not name.startswith("_"))
            + ")\n"
        ),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "checkout", type=Path, help="Local Git checkout of Jetzu/Lumen containing the pinned revision"
    )
    parser.add_argument("--check", action="store_true", help="Compare source only")
    args = parser.parse_args()

    def read(name):
        return subprocess.check_output(["git", "-C", str(args.checkout), "show", f"{REVISION}:{name}"]).decode(
            "utf-8"
        )

    for name, contents in files(read):
        path = DEST / name
        if args.check:
            if not path.is_file() or path.read_text(encoding="utf-8") != contents:
                raise SystemExit("Local changes in " + name)
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(contents, encoding="utf-8")


if __name__ == "__main__":
    main()
