"""Build the optional platform-native Cellfolio Science runtime for the desktop."""

from __future__ import annotations

import importlib.metadata
import json
import os
from pathlib import Path
import shutil
import sys
import re

HERE = Path(__file__).resolve().parent
WORK = HERE.parent / ".science-build"
LUMEN = Path(os.environ.get("CELLFOLIO_LUMEN", "/Applications/Lumen.app/Contents/Resources")).resolve()
STAGED = WORK / "sources"


def notices(out):
    dst = out / "Notices"
    dst.mkdir(parents=True, exist_ok=True)
    for name in ("LICENSE.md", "LEGAL.md"):
        if (LUMEN / name).is_file():
            shutil.copyfile(LUMEN / name, dst / ("Lumen-" + name))
    names = []
    for dist in importlib.metadata.distributions():
        name = dist.metadata.get("Name")
        version = dist.version
        if not name:
            # Some environments keep RECORD and the licenses without METADATA.
            directory = next((f.parts[0] for f in dist.files or [] if f.parts[0].endswith(".dist-info")), None)
            if not directory or "-" not in directory:
                raise ValueError(f"Cannot identify distribution for notices: {dist!r}")
            name, version = directory.removesuffix(".dist-info").rsplit("-", 1)
        folder = dst / re.sub("[^a-zA-Z0-9._-]", "_", name)
        folder.mkdir(exist_ok=True)
        for f in dist.files or []:
            if ".." in f.parts or not f.parts[0].endswith("dist-info"):
                continue
            if "licenses" in f.parts or f.name.lower().startswith(
                ("license", "notice", "copying", "copyright", "authors")
            ):
                to = folder.joinpath(*f.parts[1:])
                to.parent.mkdir(exist_ok=True, parents=True)
                if Path(dist.locate_file(f)).is_file():
                    shutil.copyfile(dist.locate_file(f), to)
        content = dist.metadata.get("License") or dist.metadata.get("License-Expression")
        if content:
            (folder / "metadata-license.txt").write_text(content, encoding="utf-8")
        if not any(folder.iterdir()):
            (folder / "package.txt").write_text(
                "\n".join(dist.metadata.get_all("Project-URL") or [dist.metadata.get("Home-page", name)]),
                encoding="utf-8",
            )
        names.append(f"{name} {version}")
    (dst / "Components.txt").write_text(
        "Lumen • Required Notice: Copyright (c) 2026 Jetzu (https://github.com/Jetzu/Lumen)\nPolyForm Noncommercial License 1.0.0. See Lumen-LICENSE.md.\n\nPython packages in the build environment\n"
        + "\n".join(sorted(names, key=str.lower))
        + "\n",
        encoding="utf-8",
    )
    for candidate in (Path(sys.base_prefix) / "LICENSE", Path(os.__file__).parent / "LICENSE.txt"):
        if candidate.is_file():
            shutil.copyfile(candidate, dst / "Python-license.txt")
            break


def freeze():
    import PyInstaller.__main__

    if not (LUMEN / "lumen/core/ops/__init__.py").is_file() or not (LUMEN / "LICENSE.md").is_file():
        raise SystemExit(
            "Set CELLFOLIO_LUMEN to the directory containing the lumen package and its LICENSE.md."
        )
    if STAGED.exists():
        shutil.rmtree(STAGED)
    STAGED.mkdir(parents=True)
    release = STAGED / "cellfolio-version.txt"
    release.write_text(
        json.loads((HERE.parent / "package.json").read_text(encoding="utf-8"))["version"], encoding="ascii"
    )
    app = STAGED / "lumen"
    app.mkdir(parents=True)
    shutil.copyfile(LUMEN / "lumen/__init__.py", app / "__init__.py")
    # Core only. Do not copy any assistant, server, UI or user plugin directory.
    shutil.copytree(
        LUMEN / "lumen/core",
        app / "core",
        ignore=shutil.ignore_patterns("agent", "__pycache__", "*.pyc", ".DS_Store"),
    )
    sys.path.insert(0, str(STAGED))
    os.environ["PYTHONPATH"] = str(STAGED)
    os.environ["MPLBACKEND"] = "Agg"
    os.environ["MPLCONFIGDIR"] = str(WORK / "matplotlib")
    os.environ["LUMEN_HOME"] = str(WORK / "empty-lumen-home")
    os.environ.pop("LUMEN_PLUGINS", None)
    os.environ["PYINSTALLER_CONFIG_DIR"] = str(WORK / "cache")
    sys.path.insert(0, str(HERE))
    from ij_runtime import compile_classes

    adapters = STAGED / "fiji"
    shutil.copytree(HERE / "fiji", adapters, ignore=shutil.ignore_patterns("*.class", "*.pyc", "__pycache__"))
    compiled = compile_classes(adapters)
    print("Precompiled local Fiji adapters", compiled)
    cmd = [
        "--noconfirm",
        "--onedir",
        "--noupx",
        "--name",
        "CellfolioScience",
        "--distpath",
        str(WORK / "dist"),
        "--workpath",
        str(WORK / "build"),
        "--specpath",
        str(WORK),
        "--paths",
        str(STAGED),
        "--paths",
        str(HERE),
        "--add-data",
        str(HERE / "image-operations.txt") + ":.",
        "--add-data",
        str(release) + ":.",
        "--add-data",
        str(adapters) + ":fiji",
        "--collect-submodules",
        "lumen.core.ops",
        "--collect-submodules",
        "imagecodecs",
        "--collect-submodules",
        "statsmodels.tsa.statespace",
        "--collect-data",
        "pypdfium2",
        "--collect-all",
        "pypdfium2_raw",
        "--collect-data",
        "skimage",
        "--copy-metadata",
        "scipy",
        "--copy-metadata",
        "scikit-learn",
        "--copy-metadata",
        "statsmodels",
        "--collect-data",
        "pydicom",
        "--collect-data",
        "astropy",
        "--collect-data",
        "nd2",
        "--collect-data",
        "matplotlib",
        "--collect-data",
        "tzdata",
        "--hidden-import",
        "scipy.special._ufuncs_cxx",
        "--hidden-import",
        "PIL.WebPImagePlugin",
        "--hidden-import",
        "statsmodels.formula.api",
        "--hidden-import",
        "lumen.core.ops",
        "--hidden-import",
        "statsmodels.api",
        "--hidden-import",
        "lumen.core.luts",
        "--hidden-import",
        "sklearn.utils._cython_blas",
        "--hidden-import",
        "sklearn.tree._utils",
    ]
    for name in (
        "tkinter",
        "_tkinter",
        "IPython",
        "pytest",
        "torch",
        "tensorflow",
        "notebook",
        "unittest.mock",
        "setuptools.tests",
        "sphinx",
        "pandas.tests",
        "numpy.tests",
        "scipy.tests",
        "astropy.tests",
        "sklearn.tests",
        "statsmodels.tests",
        "statsmodels.tsa.tests",
        "matplotlib.tests",
        "mpl_toolkits.tests",
        "skimage.data._fetchers.tests",
    ):
        cmd.extend(["--exclude-module", name])
    PyInstaller.__main__.run([*cmd, str(HERE / "worker.py")])
    out = WORK / "dist/CellfolioScience"
    notices(out)
    print(out)


if __name__ == "__main__":
    freeze()
