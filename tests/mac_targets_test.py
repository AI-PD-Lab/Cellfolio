"""Read synthetic build headers without executing code from a package."""

import struct
import sys
import tempfile
import unittest
from io import BytesIO
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "desktop"))
from mac_targets import CPUS, SYSTEM_PROVIDER, requirement, verify_targets


def header(arch, major, modern=True):
    command = (
        struct.pack("<6I", 0x32, 24, 1, major << 16, 0, 0)
        if modern
        else struct.pack("<4I", 0x24, 16, major << 16, 0)
    )
    return (
        struct.pack("<8I", 0xFEEDFACF, CPUS[arch], 0, 6, 2, len(command) + 8, 0, 0)
        + struct.pack("<II", 0xC, 8)
        + command
    )


class MacTargets(unittest.TestCase):
    def test_native(self):
        for arch in CPUS:
            for modern in (False, True):
                data = header(arch, 14, modern)
                self.assertEqual(requirement(BytesIO(data), CPUS[arch]), (14, 0, 0))
        self.assertIsNone(requirement(BytesIO(b"data"), CPUS["arm64"]))
        with self.assertRaises(ValueError):
            requirement(BytesIO(header("arm64", 14)), CPUS["x64"])

    def test_both_slices(self):
        x86 = header("x64", 13, False)
        arm = header("arm64", 14)
        for magic, record in [(0xCAFEBABE, ">5I"), (0xCAFEBABF, ">IIQQII")]:
            start = 8 + 2 * struct.calcsize(record)
            last = [0] if magic == 0xCAFEBABE else [0, 0]
            data = (
                struct.pack(">II", magic, 2)
                + struct.pack(record, CPUS["x64"], 0, start, len(x86), *last)
                + struct.pack(record, CPUS["arm64"], 0, start + len(x86), len(arm), *last)
                + x86
                + arm
            )
            self.assertEqual(requirement(BytesIO(data), CPUS["x64"]), (13, 0, 0))
            self.assertEqual(requirement(BytesIO(data), CPUS["arm64"]), (14, 0, 0))

    def test_enforce_only_required_components(self):
        with tempfile.TemporaryDirectory() as work:
            app = Path(work) / "Cellfolio.app"
            (app / SYSTEM_PROVIDER).parent.mkdir(parents=True)
            (app / SYSTEM_PROVIDER).write_bytes(header("arm64", 26))
            (app / "camera").write_bytes(header("arm64", 14))
            verify_targets(app, "arm64")
            (app / "camera").write_bytes(header("arm64", 15))
            with self.assertRaisesRegex(ValueError, "camera requires macOS"):
                verify_targets(app, "arm64")
            (app / "camera").write_bytes(header("arm64", 14)[:36])
            with self.assertRaisesRegex(ValueError, "camera"):
                verify_targets(app, "arm64")
