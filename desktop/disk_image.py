"""Assemble and verify a drag-to-Applications image for this Mac architecture."""

import argparse
import json
from pathlib import Path
import platform
import plistlib
import subprocess
import tempfile

import dmgbuild

from mac_targets import TARGET, verify_targets

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "release"
VERSION = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
ARCH, KIND = {"arm64": ("arm64", "Apple-silicon"), "x86_64": ("x64", "Intel")}[platform.machine()]
APP = OUT / f"Cellfolio-darwin-{ARCH}" / "Cellfolio.app"
DEST = OUT / "downloads" / f"Cellfolio-macOS-{KIND}.dmg"


def run(*cmd):
    subprocess.run(cmd, check=True, cwd=ROOT, timeout=600)


def check(app):
    info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
    if info["CFBundleShortVersionString"] != VERSION or info["CFBundleIdentifier"] != "studio.cellfolio.editor":
        raise RuntimeError("The app version or identity is incorrect")
    if info.get("LSMinimumSystemVersion") != ".".join(map(str, TARGET[:2])):
        raise RuntimeError("The launch requirement differs from the native build target")
    verify_targets(app, ARCH)
    run("codesign", "--verify", "--deep", "--strict", app)


def make(bundle, build):
    if DEST.exists():
        raise FileExistsError("Choose a fresh downloads directory.")
    app = build / "Cellfolio.app"
    run("ditto", "--noextattr", "--norsrc", bundle, app)
    resources = app / "Contents/Resources"
    for binary in ["assistant/cellfolio_language.node", "science/CellfolioScience", "assistant/model.gguf"]:
        if not (resources / binary).is_file():
            raise FileNotFoundError(binary)
    if not (resources / "graphics/node_modules/@resvg/resvg-js").is_dir():
        raise RuntimeError("PNG renderer missing")
    # Distribution without a developer identity. No credentials are needed or read.
    sign = ["codesign", "--force", "--sign", "-", "--timestamp=none"]
    for file in [*sorted((resources / "assistant").glob("cellfolio_language*.node")), resources / "CellfolioAssistant"]:
        if file.is_file():
            run(*sign, file)
    run(*sign, "--deep", app)
    check(app)
    run("swift", ROOT / "desktop/InstallerBackground.swift", build)
    DEST.parent.mkdir(parents=True, exist_ok=True)
    dmgbuild.build_dmg(
        str(DEST),
        "Install Cellfolio",
        settings={
            "format": "UDZO",
            "filesystem": "HFS+",
            "files": [str(app)],
            "icon": str(ROOT / "desktop/app.icns"),
            "symlinks": {"Applications": "/Applications"},
            "background": str(build / "install.png"),
            "window_rect": ((160, 160), (620, 354)),
            "icon_locations": {"Cellfolio.app": (153, 177), "Applications": (467, 177)},
            "text_size": 14,
            "icon_size": 106,
        },
    )


def verify(build):
    run("hdiutil", "verify", DEST)
    mount = build / "mount"
    mount.mkdir()
    run("hdiutil", "attach", "-nobrowse", "-readonly", "-mountpoint", mount, DEST)
    try:
        if (mount / "Applications").readlink() != Path("/Applications") or not (mount / ".DS_Store").is_file():
            raise RuntimeError("Missing drag-to-Applications layout")
        # Check the app that a user gets after dragging it off the mounted disk.
        app = build / "Installed Copy" / "Cellfolio.app"
        app.parent.mkdir()
        run("ditto", mount / "Cellfolio.app", app)
    finally:
        run("hdiutil", "detach", mount)
    check(app)
    run("node", "desktop/verify-package.mjs", app / "Contents/MacOS/Cellfolio")
    print("Verified", DEST.name)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--app", type=Path, default=APP)
    cli.add_argument("--verify-only", action="store_true")
    args = cli.parse_args()
    if not args.verify_only:
        with tempfile.TemporaryDirectory(prefix="cellfolio-media-") as work:
            make(args.app, Path(work))
    with tempfile.TemporaryDirectory(prefix="cellfolio-review-") as work:
        verify(Path(work))
