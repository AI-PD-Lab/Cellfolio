"""Collect notices for the bundled WASM reader after an optional rebuild."""

from pathlib import Path
import json
import subprocess
from collections import defaultdict
from html.parser import HTMLParser


def command(*args):
    return subprocess.check_output(args, text=True).strip()


class Extract(HTMLParser):
    def __init__(self):
        super().__init__()
        self.lines = []
        self.show = False

    def handle_starttag(self, tag, attrs):
        if tag == "body":
            self.show = True
        if tag in ("p", "h1", "h2", "li", "tr", "h3", "pre", "code", "br"):
            self.lines.append("\n")

    def handle_data(self, data):
        if self.show:
            self.lines.append(data)


def clean(data):
    return "\n".join(line.rstrip() for line in data.splitlines()).strip()


def build():
    meta = json.loads(
        command(
            "cargo",
            "metadata",
            "--offline",
            "--locked",
            "--format-version",
            "1",
            "--filter-platform",
            "wasm32-unknown-unknown",
        )
    )
    out = [
        "Cellfolio standalone Affinity reader",
        command("rustc", "-V"),
        "craft-affinity, craft-media and craft-png © 2026 ArtCraft Team and the craft-libs contributors",
        "https://github.com/storytold/craft-libs · MIT license",
        clean(Path("upstream/LICENSE-MIT").read_text()),
    ]
    blocks = defaultdict(list)
    for p in meta["packages"]:
        name = p["name"]
        if name in ("cellfolio-affinity", "craft-affinity", "craft-media", "craft-png"):
            continue
        d = Path(p["manifest_path"]).parent
        files = [
            f
            for f in sorted(d.iterdir())
            if f.is_file()
            and f.name.lower().startswith(("license", "notice", "copying", "copyright", "authors"))
        ]
        if not files:
            raise ValueError(f"Check license for {name}")
        for f in files:
            blocks[clean(f.read_text(encoding="utf-8"))].append(f"{name} {p['version']} · {f.name}")
    for block, components in blocks.items():
        out.extend([", ".join(sorted(components)), block])
    docs = Path(command("rustc", "--print", "sysroot")) / "share/doc/rust"
    extract = Extract()
    extract.feed((docs / "COPYRIGHT-library.html").read_text())
    lib = clean("".join(extract.lines))
    if len(lib) < 10000:
        raise ValueError("Check Rust library notices")
    out.extend(["Rust standard library", lib])
    Path("NOTICES.txt").write_text("\n\n".join(out) + "\n", encoding="utf-8")


if __name__ == "__main__":
    build()
