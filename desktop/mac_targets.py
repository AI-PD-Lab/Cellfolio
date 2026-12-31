"""Verify the deployment target of every native file in a packaged Mac app."""

import struct
from pathlib import Path

CPUS = {"arm64": 0x0100000C, "x64": 0x01000007}
TARGET = (14, 0, 0)
# The optional system provider is discovered only on macOS 26 and later.
# The built-in chat model and all editor features still run on the base OS.
SYSTEM_PROVIDER = Path("Contents/Resources/CellfolioAssistant")


def unpack(stream, format_string):
    return struct.unpack(format_string, stream.read(struct.calcsize(format_string)))


def requirement(stream, cpu):
    """Read LC_BUILD_VERSION or LC_VERSION_MIN_MACOSX for one native slice."""
    magic = stream.read(4)
    if magic in (b"\xca\xfe\xba\xbe", b"\xca\xfe\xba\xbf"):
        (count,) = unpack(stream, ">I")
        if not 0 < count <= 64:
            raise ValueError("Invalid architecture count")
        record = ">IIIII" if magic[-1] == 0xBE else ">IIQQII"
        slices = [unpack(stream, record) for _ in range(count)]
        offsets = [entry[2] for entry in slices if entry[0] == cpu]
        if not offsets:
            raise ValueError("Missing native architecture")
        stream.seek(offsets[0])
        magic = stream.read(4)
        if magic != b"\xcf\xfa\xed\xfe":
            raise ValueError("Expected a 64-bit native slice")
    if magic != b"\xcf\xfa\xed\xfe":
        return None
    target, _, _, count, size, _, _ = unpack(stream, "<7I")
    if target != cpu or count > 4096 or size > 32 * 1024**2:
        raise ValueError("Unexpected architecture or header dimensions")
    for _ in range(count):
        command, length = unpack(stream, "<II")
        if not 8 <= length <= size:
            raise ValueError("Invalid load command")
        if command in (0x32, 0x24):
            if length < 16:
                raise ValueError("Incomplete version command")
            first, second = unpack(stream, "<II")
            if command == 0x32 and first != 1:
                raise ValueError("Expected a macOS binary")
            version = second if command == 0x32 else first
            return version >> 16, (version >> 8) & 255, version & 255
        stream.seek(length - 8, 1)
        size -= length
    raise ValueError("Missing deployment target")


def verify_targets(bundle, arch):
    count = 0
    versions = set()
    for path in bundle.rglob("*"):
        if path.is_symlink() or not path.is_file():
            continue
        name = path.relative_to(bundle)
        try:
            with path.open("rb") as stream:
                version = requirement(stream, CPUS[arch])
        except (ValueError, struct.error) as error:
            raise ValueError(f"{name} · {error}") from error
        if version is None:
            continue
        if name == SYSTEM_PROVIDER and arch == "arm64":
            if version != (26, 0, 0):
                raise ValueError("Check the availability guard on the optional system provider")
            continue
        if version > TARGET:
            raise ValueError(f"{name} requires macOS {version}, above the declared target {TARGET}")
        count += 1
        versions.add(version)
    if not count:
        raise ValueError("The app has no native code")
    print(f"Native files checked on {arch} · {count}. Highest minimum OS is {max(versions)}.")
