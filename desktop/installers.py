"""Produce installable x64 and arm64 packages from the native Linux build."""

from pathlib import Path
import argparse
import json
import os
import platform
import shutil
import stat
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "release"
DOWNLOADS = OUT / "downloads"
VERSION = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
ARCHES = {"x86_64": ("x64", "amd64"), "aarch64": ("arm64", "arm64")}
ENTRY = """[Desktop Entry]
Type=Application
Name=Cellfolio
Comment=Draw scientific figures, analyze measurements and edit images
Exec=/opt/cellfolio/Cellfolio -- %U
Icon=cellfolio
StartupWMClass=Cellfolio
Terminal=false
Categories=Science;Graphics;VectorGraphics;
Keywords=figure;vector;analysis;illustration;graph;image;
MimeType=x-scheme-handler/cellfolio;application/vnd.cellfolio+json;application/vnd.cellfolio.package;
"""
MIME = """<?xml version="1.0" encoding="UTF-8"?>
<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">
  <mime-type type="application/vnd.cellfolio+json">
    <comment>Cellfolio Project</comment>
    <sub-class-of type="application/json"/>
    <icon name="cellfolio"/>
    <glob pattern="*.cellfolio"/>
  </mime-type>
  <mime-type type="application/vnd.cellfolio.package">
    <comment>Cellfolio Package</comment>
    <sub-class-of type="application/zip"/>
    <icon name="cellfolio"/>
    <glob pattern="*.cfpack"/>
  </mime-type>
</mime-info>
"""
DESKTOP = "usr/share/applications/cellfolio.desktop"
XML = "usr/share/mime/packages/cellfolio.xml"
HELPER = "opt/cellfolio/chrome-sandbox"


def write(root, rel, content):
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")
    return path


def build_tree(tree, nodearch):
    app = tree / "opt/cellfolio"
    original = OUT / f"Cellfolio-linux-{nodearch}"
    # The frozen worker contains relative links to its native libraries.
    shutil.copytree(original, app, symlinks=True)
    for filename in [
        "Cellfolio",
        "chrome-sandbox",
        "resources/science/CellfolioScience",
        "resources/assistant/model.gguf",
        "resources/assistant/cellfolio_language.node",
    ]:
        if not (app / filename).is_file():
            raise SystemExit(f"Cannot ship without {filename}")
    for f in app.rglob("*"):
        if f.is_symlink() and (not f.exists() or not f.resolve().is_relative_to(app.resolve())):
            raise SystemExit("Non-portable application symlink " + str(f))
    write(tree, DESKTOP, ENTRY)
    write(tree, XML, MIME)
    subprocess.run(["desktop-file-validate", str(tree / DESKTOP)], check=True)
    # Store the original icon at its actual resolution.
    icon = ROOT / "desktop/app.png"
    with icon.open("rb") as file:
        header = file.read(24)
    w, h = (int.from_bytes(header[i : i + 4], "big") for i in [16, 20])
    if w != h or w < 32:
        raise ValueError("Expected a square artwork file")
    dest = tree / f"usr/share/icons/hicolor/{w}x{h}/apps/cellfolio.png"
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(icon, dest)
    tree.chmod(0o755)
    for f in tree.rglob("*"):
        if not f.is_symlink():
            f.chmod(0o755 if f.is_dir() or (f.stat().st_mode & 0o111) else 0o644)
    if (tree / HELPER).is_symlink():
        raise ValueError("Expected a regular sandbox helper")
    (tree / HELPER).chmod(stat.S_ISUID | 0o755)
    return dest.relative_to(tree)


def deb(tree, arch):
    dest = DOWNLOADS / f"Cellfolio-Linux-{arch}.deb"
    size = sum(f.stat().st_size for f in tree.rglob("*") if not f.is_symlink() and f.is_file()) // 1024
    write(
        tree,
        "DEBIAN/control",
        f"""Package: cellfolio
Version: {VERSION}
Architecture: {arch}
Maintainer: Cellfolio Studio <Jetzu@users.noreply.github.com>
Homepage: https://github.com/Jetzu/Cellfolio
Section: science
Priority: optional
Installed-Size: {size}
Depends: libgtk-3-0 | libgtk-3-0t64, libnss3, libxss1, libxtst6, libgbm1, libasound2 | libasound2t64, libatk-bridge2.0-0 | libatk-bridge2.0-0t64, libdrm2, libxkbcommon0, libx11-6, libxfixes3, libxdamage1, libxcomposite1, libxrandr2, libc6 (>= 2.35), libstdc++6, shared-mime-info
Recommends: desktop-file-utils
Description: Scientific figure editor with local image analysis and graphing
 Create layered illustrations, analyze measurements, prepare scientific images
 and export figures. Includes a local assistant and project library.
""",
    )
    subprocess.run(
        ["dpkg-deb", "--root-owner-group", "-Zxz", "-z2", "--threads-max=2", "--build", tree, dest], check=True
    )
    if subprocess.check_output(["dpkg-deb", "-f", dest, "Version"], text=True).strip() != VERSION:
        raise ValueError("Unexpected package version")


def rpm(tree, arch, icon):
    top = tree.parent / "rpmbuild"
    for folder in ["BUILD", "BUILDROOT", "RPMS", "SOURCES", "SPECS", "SRPMS"]:
        (top / folder).mkdir(parents=True, exist_ok=True)
    # No stripping or rewriting of the already-built executables. In particular
    # the science runtime has a data archive appended to its launcher.
    desc = write(
        top,
        "SPECS/cellfolio.spec",
        f"""%global __os_install_post %{{nil}}
%global debug_package %{{nil}}
%global _build_id_links none
%global _binary_payload w3.zstdio
Name: cellfolio
Version: {VERSION}
Release: 1
Summary: Scientific figure editor with local image analysis and graphing
License: LicenseRef-Cellfolio AND PolyForm-Noncommercial-1.0.0 AND MIT AND Apache-2.0
URL: https://github.com/Jetzu/Cellfolio
AutoReqProv: no
Requires: gtk3, nss, libXScrnSaver, libXtst, mesa-libgbm, alsa-lib, at-spi2-core, libdrm, libxkbcommon, libX11, libXfixes, libXdamage, libXcomposite, libXrandr, glibc >= 2.35, libstdc++, shared-mime-info
%description
Draw scientific illustrations, analyze measurements and edit images locally.
Includes the processing engine, artwork library and assistant.
%install
mkdir -p "%{{buildroot}}"
cp -a "{tree}/opt" "{tree}/usr" "%{{buildroot}}/"
%files
%defattr(-,root,root,-)
/opt/cellfolio
/{icon}
/{XML}
/{DESKTOP}
""",
    )
    subprocess.run(["rpmbuild", "-bb", "--define", f"_topdir {top}", desc], check=True)
    (source,) = (top / "RPMS").rglob("*.rpm")
    target = DOWNLOADS / f"Cellfolio-Linux-{arch}.rpm"
    shutil.copy2(source, target)
    info = subprocess.check_output(["rpm", "-qp", "--qf", "%{VERSION} %{ARCH}", target], text=True).strip()
    if info != f"{VERSION} {arch}":
        raise ValueError(f"Unexpected package metadata: {info}")
    files = subprocess.check_output(["rpm", "-qplv", target], text=True)
    if not any(row.startswith("-rwsr-xr-x") and row.endswith("/" + HELPER) for row in files.splitlines()):
        raise ValueError("Missing or incorrect sandbox helper")
    shutil.rmtree(top)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--rpm", action="store_true", help="Include the native RPM")
    opts = parser.parse_args()
    arch = platform.machine()
    if platform.system() != "Linux" or arch not in ARCHES or os.getuid() == 0:
        raise SystemExit("Build on a native x64 or arm64 Linux runner as a regular user.")
    nodearch, debarch = ARCHES[arch]
    DOWNLOADS.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(prefix="cellfolio-deb-") as work:
        tree = Path(work) / "tree"
        icon = build_tree(tree, nodearch)
        if opts.rpm:
            rpm(tree, arch, icon)
        deb(tree, debarch)


if __name__ == "__main__":
    main()
