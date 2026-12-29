"""Fixed adapters for a local Fiji installation.

Fiji is optional. Its jars and Java runtime are never downloaded or copied
into a project. Only a fixed adapter and the libraries for that adapter are
placed on the class path. No application preference or plugin directory is
loaded. Inputs contain numeric pixels, one selection and bounded settings.
"""

from functools import lru_cache
from collections import OrderedDict
import hashlib
import io
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import tempfile
import numpy as np
from core import require

SOURCE = Path(__file__).resolve().with_name("fiji")
BASE = "CellfolioIJ"
ADAPTERS = {
    BASE: ("ImageJ", "jars", r"ij(?:-1\.[0-9]+[a-z]?[0-9]*)?\.jar"),
    "CellfolioLocal": ("Auto Local Threshold", "plugins", r"Auto_Local_Threshold-[0-9.]+\.jar"),
    "CellfolioClahe": ("mpicbg", "jars", r"mpicbg-[0-9.]+\.jar"),
    "CellfolioFeatures": ("ImageScience", "jars", r"imagescience(?:-[0-9.]+)?\.jar"),
}
TYPES = {8: np.dtype("u1"), 16: np.dtype(">u2"), 32: np.dtype(">f4")}
MAGIC = b"CFJ3"
EXEC_EXT = ".exe" if os.name == "nt" else ""
UNAVAILABLE = "This operation needs ImageJ in a local Fiji installation. Install Fiji with its Java runtime, then reopen Cellfolio."
WORK = None
# The private worker can replay a multi-step preview on a slider move. Cache
# only immutable adapter replies, keyed by every input byte. Cleared on exit.
_REPLIES = OrderedDict()
_CACHE_SIZE = 32 * 1024 * 1024


def roots():
    # The optional override belongs to the process owner. There is no API
    # option for callers to set a library, executable or installation path.
    override = os.environ.get("CELLFOLIO_FIJI_HOME")
    if override and Path(override).is_absolute():
        yield Path(override)
        return
    if sys.platform == "darwin":
        yield from map(Path, ("/Applications/Fiji", "/Applications/Fiji.app", "/Applications/ImageJ.app"))
    elif sys.platform == "win32":
        yield from map(Path, ("C:/Program Files/Fiji", "C:/Program Files/Fiji.app", "C:/Fiji.app"))
    else:
        yield from map(Path, ("/opt/Fiji", "/opt/Fiji.app", "/usr/local/Fiji.app"))


def version_key(path):
    return [int(i) for i in re.findall("[0-9]+", path.name)], path.name


def programs(root):
    candidates = []
    for pattern in (
        "java/*/*/bin",
        "java/*/*/Contents/Home/bin",
        "java/*/*/*/Contents/Home/bin",
        "java/*/*/jre/bin",
        "java/*/bin",
        "java/bin",
        "jre/bin",
    ):
        candidates += sorted(root.glob(pattern), reverse=True)
    suffix = (
        {"arm64", "aarch64"}
        if hasattr(os, "uname") and os.uname().machine in ("arm64", "aarch64")
        else {"x64", "amd64", "x86_64"}
    )
    candidates.sort(key=lambda path: not any(s in str(path).lower() for s in suffix))

    def allowed(path):
        return path.is_file() and os.access(path, os.X_OK) and path.resolve().is_relative_to(root.resolve())

    for directory in candidates:
        java = directory / ("java" + EXEC_EXT)
        javac = directory / ("javac" + EXEC_EXT)
        if allowed(java):
            return java, javac if allowed(javac) else None
    return None, None


def inspect_installation(root):
    lib = {}
    for key, (_, folder, pattern) in ADAPTERS.items():
        choices = [
            p
            for p in (root / folder).glob("*.jar")
            if re.fullmatch(pattern, p.name) and p.is_file() and p.resolve().is_relative_to(root.resolve())
        ]
        if choices:
            lib[key] = max(choices, key=version_key)
    java, compiler = programs(root)
    return lib, java, compiler


@lru_cache(maxsize=1)
def installation():
    for root in roots():
        if not root.is_dir() or os.pathsep in str(root):
            continue
        lib, java, compiler = inspect_installation(root)
        if BASE in lib and java:
            return lib, java, compiler
    return {}, None, None


def shipped(adapter):
    return (SOURCE / (adapter + ".class")).is_file()


def availability(adapter):
    lib, java, compiler = installation()
    if BASE not in lib or not java:
        return UNAVAILABLE
    if adapter not in lib:
        return f"Fiji needs its {ADAPTERS[adapter][0]} component. Update Fiji, then reopen Cellfolio."
    if not (shipped(adapter) and shipped(BASE)) and (
        not compiler or not (SOURCE / (adapter + ".java")).is_file()
    ):
        return "This adapter needs a Java development kit in the Fiji installation. Use a prebuilt Cellfolio desktop edition or install Fiji with a JDK."
    return ""


def status():
    lib, java, _ = installation()
    return dict(
        available=not availability(BASE),
        version=lib[BASE].stem.removeprefix("ij-") if BASE in lib else None,
        components={v[0]: not availability(k) for k, v in ADAPTERS.items()},
        help=availability(BASE) or "Local Fiji · headless ImageJ. Only the listed operations can run.",
    )


def workspace():
    global WORK
    if WORK is None:
        WORK = tempfile.TemporaryDirectory(prefix="cellfolio-ij-")
    return Path(WORK.name)


def environment():
    root = str(workspace())
    env = {k: os.environ[k] for k in ("WINDIR", "SystemRoot", "SYSTEMROOT") if k in os.environ}
    env.update(HOME=root, TMPDIR=root, TEMP=root, TMP=root, USERPROFILE=root, LANG="en_US.UTF-8")
    return env


def paths(lib, key):
    return [str(lib[BASE])] + ([str(lib[key])] if key != BASE else [])


def compile_classes(dest, *, ready=None):
    """Compile our own known source files. Java 8 bytecode also runs on newer Fiji."""
    lib, _, compiler = installation()
    if not compiler or BASE not in lib:
        return []
    keys = [key for key in lib if (SOURCE / (key + ".java")).is_file() and (ready is None or key in ready)]
    if not keys:
        return []
    dest.mkdir(parents=True, exist_ok=True)
    cmd = compiler_args(compiler, dest, lib, keys)
    try:
        job = subprocess.run(
            cmd, cwd=workspace(), env=environment(), timeout=30, capture_output=True, check=False
        )
    except (OSError, subprocess.TimeoutExpired):
        raise ValueError("The installed Fiji compiler could not prepare the ImageJ adapters.") from None
    if job.returncode:
        if os.environ.get("CELLFOLIO_SCIENCE_DEBUG") == "1":
            print(job.stderr.decode(errors="replace")[:1100], file=sys.stderr)
        raise ValueError(
            "Fiji could not prepare the selected adapter. Check the installed Java and ImageJ versions."
        )
    return keys


def command(adapter):
    require(adapter in ADAPTERS, "Unsupported Fiji adapter.")
    problem = availability(adapter)
    require(not problem, problem)
    lib, java, _ = installation()
    folder = SOURCE
    if not shipped(adapter) or not shipped(BASE):
        folder = workspace() / "classes"
        if not (folder / (adapter + ".class")).is_file():
            compile_classes(folder, ready={BASE, adapter})
    return java_args(java, folder, lib, adapter)


def compiler_args(compiler, dest, lib, keys):
    cmd = [
        str(compiler),
        "-J-Xmx128m",
        "-J-Duser.home=" + str(workspace()),
        "-proc:none",
        "-g:none",
        "-source",
        "8",
        "-target",
        "8",
        "-encoding",
        "UTF-8",
        "-d",
        str(dest),
        "-cp",
        os.pathsep.join([str(dest)] + [str(lib[key]) for key in keys]),
    ]
    cmd.extend(str(SOURCE / (key + ".java")) for key in keys)
    return cmd


def java_args(java, folder, lib, adapter):
    return [
        str(java),
        "-Djava.awt.headless=true",
        "-Duser.home=" + str(workspace()),
        "-Djava.io.tmpdir=" + str(workspace()),
        "-Dfile.encoding=UTF-8",
        "-XX:+UseSerialGC",
        "-XX:-UsePerfData",
        "-Xms8m",
        "-Xmx512m",
        "-cp",
        os.pathsep.join([str(folder), *paths(lib, adapter)]),
        adapter,
    ]


def fixed_launch(args, root):
    """Match the entire audit event against a known adapter invocation.

    Only the runtime directory below the private worker, the exact clean
    environment and a fixed class path are permitted. Image data, operation
    IDs and control values never appear in the argument vector.
    """
    if WORK is None or len(args) != 4:
        return False
    exe, argv, cwd, env = args
    if not exe or not isinstance(argv, (list, tuple)) or not cwd or env != environment():
        return False
    folder = workspace()
    if not folder.resolve().is_relative_to(root) or str(cwd) != str(folder):
        return False
    lib, java, compiler = installation()
    if BASE not in lib or not java:
        return False
    exe = os.fsdecode(exe)
    for adapter in lib:
        if adapter not in ADAPTERS:
            continue
        if exe == str(java):
            src = SOURCE if shipped(BASE) and shipped(adapter) else folder / "classes"
            if list(argv) == java_args(java, src, lib, adapter):
                return True
        if compiler and exe == str(compiler):
            keys = [key for key in lib if key in (BASE, adapter)]
            if list(argv) == compiler_args(compiler, folder / "classes", lib, keys):
                return True
    return False


def string(buf):
    size = struct.unpack(">H", buf.read(2))[0]
    return buf.read(size).decode("utf-8", errors="replace")[:120]


def value(buf):
    return struct.unpack(">i", buf.read(4))[0]


def unpack(data, stacks, depth, h, w):
    reader = io.BytesIO(data)
    require(reader.read(4) == MAGIC, "The Fiji component could not start. Check the local installation.")
    version = string(reader)
    require(value(reader) == stacks, "Incomplete Fiji stack.")
    images = []
    records = []
    for i in range(stacks):
        levels = value(reader)
        require(0 <= levels <= depth, "Unexpected number of planes from ImageJ.")
        for _ in range(levels):
            dtype = TYPES.get(value(reader))
            require(dtype is not None, "ImageJ returned an unsupported pixel type.")
            images.append(
                np.frombuffer(reader.read(w * h * dtype.itemsize), dtype=dtype, count=w * h).reshape(h, w)
            )
        n = value(reader)
        require(0 <= n <= 256, "Too many measurement columns.")
        names = [string(reader) for _ in range(n)]
        rows = value(reader)
        require(0 <= rows <= 100000 and rows * n <= 750000 and (not rows or n > 0), "Too many measurements.")
        if rows:
            values = np.frombuffer(reader.read(n * rows * 8), dtype=">f8", count=rows * n).reshape(rows, n)
            records.append((i, names, values))
    require(reader.read(1) == b"", "Unexpected data after ImageJ reply.")
    return version, np.stack(images) if images else None, records


def run(adapter, action, planes, depth, settings, calibration, mask):
    """One JVM per operation, with all selected planes in a single pipe."""
    n, h, w = planes.shape
    require(
        0 < depth <= 25000 and n % depth == 0 and 0 < n // depth <= 25000,
        "Select fewer planes or smaller volumes.",
    )
    require(
        n * h * w <= 24000000 and h * w * depth <= 16000000,
        "Choose a smaller region or stack for Fiji. Limit each volume to 16 million samples, 24 million across the step.",
    )
    require(len(settings) <= 1024 and np.isfinite(settings).all(), "Check the numeric settings.")
    bits = planes.dtype.itemsize * 8
    require(
        planes.dtype in (np.uint8, np.uint16, np.float32), "Choose 8-bit, unsigned 16-bit or 32-bit image data."
    )
    key = action.encode("ascii")
    buf = io.BytesIO()
    buf.write(MAGIC)
    buf.write(struct.pack(">H", len(key)) + key)
    buf.write(struct.pack(">6i", w, h, bits, depth, n // depth, len(settings)))
    buf.write(np.asarray([*settings, *calibration], dtype=">f8").tobytes())
    buf.write(struct.pack(">?", mask is not None))
    if mask is not None:
        require(mask.shape == (h, w) and mask.any(), "Draw an area with at least one pixel.")
        buf.write((mask.astype(np.uint8) * 255).tobytes())
    for plane in planes:
        buf.write(plane.astype(TYPES[bits], copy=False).tobytes())
    payload = buf.getvalue()
    token = (adapter, hashlib.sha256(payload).digest())
    if token in _REPLIES:
        _REPLIES.move_to_end(token)
        return unpack(_REPLIES[token], n // depth, depth, h, w)
    try:
        result = subprocess.run(
            command(adapter),
            input=payload,
            cwd=workspace(),
            env=environment(),
            capture_output=True,
            timeout=50,
            check=False,
        )
    except subprocess.TimeoutExpired:
        raise ValueError("Fiji took over 50 seconds. Try smaller radii, images or stacks.") from None
    except OSError:
        raise ValueError("Could not start the Java runtime supplied with Fiji.") from None
    if result.returncode:
        detail = result.stderr.decode(errors="replace")
        if os.environ.get("CELLFOLIO_SCIENCE_DEBUG") == "1":
            print(detail[:1500], file=sys.stderr)
        issue = re.search(r"CellfolioIJ: (\w+): ([^\n]*)", detail)
        if issue and issue.group(1) == "OutOfMemoryError":
            raise ValueError("This operation needs more memory. Choose a smaller stack.")
        if issue and issue.group(1) in ("NoClassDefFoundError", "UnsatisfiedLinkError", "NoSuchMethodError"):
            raise ValueError("The installed Fiji component is incompatible. Update Fiji and reopen Cellfolio.")
        if issue and re.fullmatch(r"[a-zA-Z0-9 ,.+()–-]{1,125}", issue.group(2)):
            raise ValueError("Fiji reported “" + issue.group(2) + "”.")
        raise ValueError(
            "ImageJ could not complete this operation. Check the image type, parameters and installed Fiji components."
        )
    try:
        parsed = unpack(result.stdout, n // depth, depth, h, w)
        if len(result.stdout) <= _CACHE_SIZE // 2:
            _REPLIES[token] = result.stdout
            while len(_REPLIES) > 64 or sum(map(len, _REPLIES.values())) > _CACHE_SIZE:
                _REPLIES.popitem(last=False)
        return parsed
    except (struct.error, UnicodeError, IndexError):
        raise ValueError("Fiji returned incomplete image data.") from None
