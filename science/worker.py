"""Local worker for the editor and MCP. One JSON request/response per line."""

from __future__ import annotations

import contextlib
import json
import os
from pathlib import Path
import sys
import tempfile
import warnings

if not getattr(sys, "frozen", False):
    sys.path.insert(0, str(Path(__file__).resolve().parent))

MAX = 100 * 1024**2
HERE = Path(__file__).resolve().parent
VERSION = (
    (HERE / "cellfolio-version.txt").read_text(encoding="ascii").strip()
    if getattr(sys, "frozen", False)
    else json.loads((HERE.parent / "package.json").read_text(encoding="utf-8"))["version"]
)


def hygiene(home):
    # No inherited plugin paths or access tokens. The parent starts this process
    # with a minimal environment. This applies to standalone development too.
    for name in (
        "LUMEN_PLUGINS",
        "LUMEN_HOME",
        "PYTHONPATH",
        "PYTHONSTARTUP",
        "JAVA_HOME",
        "IJ_DIR",
        "FIJI_HOME",
        "CLASSPATH",
        "BIOFORMATS_JAR",
        "MATPLOTLIBRC",
    ):
        os.environ.pop(name, None)
    for name in (
        "HOME",
        "USERPROFILE",
        "XDG_CACHE_HOME",
        "XDG_CONFIG_HOME",
        "MPLCONFIGDIR",
        "JOBLIB_TEMP_FOLDER",
        "TMPDIR",
        "TMP",
        "TEMP",
    ):
        os.environ[name] = home
    tempfile.tempdir = home
    os.environ["MPLBACKEND"] = "Agg"
    for name in (
        "LOKY_MAX_CPU_COUNT",
        "OMP_NUM_THREADS",
        "MKL_NUM_THREADS",
        "OPENBLAS_NUM_THREADS",
        "VECLIB_MAXIMUM_THREADS",
        "NUMEXPR_NUM_THREADS",
        "BLIS_NUM_THREADS",
    ):
        os.environ[name] = "1"
    sys.dont_write_bytecode = True

    # The operation allow-list is the primary boundary. This also prevents
    # accidental calls out to network services, shell tools and plugin bridges.
    def local_only(event, args):
        if event == "subprocess.Popen":
            # Never grant a general process or script interface. The ImageJ
            # adapter checks the executable, every argument, cwd and environment.
            fiji = sys.modules.get("ij_runtime")
            if fiji is not None and fiji.fixed_launch(args, root):
                return
        if event in (
            "socket.connect",
            "socket.bind",
            "socket.getaddrinfo",
            "subprocess.Popen",
            "os.system",
            "os.exec",
            "os.spawn",
            "os.posix_spawn",
            "webbrowser.open",
        ):
            raise PermissionError("External services are disabled during local processing.")
        if event == "open" and len(args) == 3 and isinstance(args[0], (bytes, str)):
            path, mode, flags = args
            if (
                int(flags or 0) & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND)
            ) and path != os.devnull:
                if not Path(os.fsdecode(path)).resolve().is_relative_to(root):
                    raise PermissionError("Writing outside the temporary workspace is disabled.")

    root = Path(home).resolve()
    sys.addaudithook(local_only)


def calculate(data):
    if not isinstance(data, dict):
        raise ValueError("Provide a JSON object.")
    params = data.get("input", {})
    if not isinstance(params, dict):
        raise ValueError("Provide parameters in input.")
    op = data.get("action")
    if op == "ping":
        return dict(version=VERSION)
    if op == "print_proof":
        from print_proof import run as print_proof

        return print_proof(params)
    if op == "pdf_document":
        from pdf_files import read_pdf

        return read_pdf(params)
    if op == "slide_document":
        from slide_files import read_slides

        return read_slides(params)
    if op == "layer_document":
        from layer_files import exchange

        return exchange(params)
    if op == "image_macro":
        from ijm import job

        return job(params)
    if op == "color_lut":
        from color_lut import job

        return job(params)
    if op == "image_palette":
        from display_luts import palette_job

        return palette_job(params)
    if op in ("image_catalog", "image"):
        import images

        if op == "image_catalog":
            return images.image_catalog()
        return images.image_job(params)
    if op == "read_regions":
        from regions import import_regions

        return import_regions(params)
    if op == "workbook":
        from workbooks import write_workbook

        return write_workbook(params)
    if op in ("catalog", "sample", "analyze", "import"):
        import catalog

        if op == "catalog":
            return catalog.analysis_catalog()
        if op == "sample":
            return catalog.sample(params.get("method"))
        if op == "analyze":
            return catalog.analyze(params)
        if op == "import":
            from core import import_table

            return import_table(params)
    raise ValueError("Unknown science action.")


def handle(line):
    try:
        if len(line) > MAX:
            raise ValueError("Input exceeds 100 MiB.")
        data = json.loads(line, parse_constant=lambda _: None)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", FutureWarning)
            warnings.simplefilter("ignore", DeprecationWarning)
            result = calculate(data)
        encoded = json.dumps(
            {"ok": True, "data": result}, separators=(",", ":"), ensure_ascii=False, allow_nan=False
        ).encode("utf-8")
        if len(encoded) > MAX:
            raise ValueError("Output exceeds 100 MiB. Reduce the table or image size.")
        return encoded
    except Exception as error:
        if os.environ.get("CELLFOLIO_SCIENCE_DEBUG") == "1":
            import traceback

            traceback.print_exc(file=sys.stderr)
        if isinstance(error, (FileNotFoundError, PermissionError)):
            message = "The operation needs an unavailable file or external service."
        elif isinstance(error, (KeyError, AttributeError, TypeError, IndexError)):
            message = "Check the input format, column types and required parameters."
        elif isinstance(error, MemoryError):
            message = "Use a smaller image, region or data range."
        else:
            message = str(error)[:450] or "Check the input and settings."
        return json.dumps({"ok": False, "error": message}).encode("utf-8")


def main():
    with tempfile.TemporaryDirectory(prefix="cf-science-") as home:
        hygiene(home)
        transport = sys.stdout.buffer
        with contextlib.redirect_stdout(sys.stderr):
            for line in sys.stdin.buffer:
                transport.write(handle(line) + b"\n")
                transport.flush()


if __name__ == "__main__":
    main()
