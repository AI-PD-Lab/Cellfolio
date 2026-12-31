"""Build the native science worker on a clean host for a desktop release."""

import os
from pathlib import Path
import platform
import subprocess
import sys
import venv

root = Path(__file__).resolve().parents[1]
env = root / ".science-build" / "python"
exe = env / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
requirements = root / "science/requirements.txt"


def run(*args, cwd=root):
    subprocess.run(args, cwd=cwd, check=True)


if __name__ == "__main__":
    if sys.version_info[:2] != (3, 14):
        raise SystemExit("Use Python 3.14 for the pinned release build.")
    venv.create(env, with_pip=True)
    pip = [exe, "-m", "pip", "--disable-pip-version-check"]
    if sys.platform == "darwin" and platform.machine() == "x86_64":
        # There is no Intel Mac wheel. The source distribution also omits its
        # native sources. Pin the matching repository and the required submodules.
        source = root / ".science-build/rawpy"
        revision = "2705f5b223c162c3cbc48474fe1a01c3cf09fa4f"
        if "rawpy==0.28.0" not in requirements.read_text(encoding="utf-8").splitlines():
            raise SystemExit("Check the Intel Mac camera decoder version.")
        run("git", "init", "-q", source)
        run("git", "fetch", "--depth=1", "https://github.com/letmaik/rawpy.git", revision, cwd=source)
        run("git", "checkout", "--detach", revision, cwd=source)
        run(
            "git",
            "submodule",
            "update",
            "--init",
            "--depth=1",
            "external/LibRaw",
            "external/LibRaw-cmake",
            cwd=source,
        )
        # Let the camera decoder inherit the science engine's deployment
        # target instead of requiring the OS of the current build machine.
        os.environ["MACOSX_DEPLOYMENT_TARGET"] = "14.0"
        run(*pip, "install", "--no-deps", source)
    run(*pip, "install", "--no-cache-dir", "-r", requirements)
    run(*pip, "check")
    run(exe, "-I", "-B", "-c", "import rawpy, numpy, imagecodecs, pypdfium2; print(rawpy.libraw_version)")
    run(exe, "-I", "-B", "science/freeze.py")
