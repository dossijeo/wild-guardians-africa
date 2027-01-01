import json
import os
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

import windows_zip as package


class WindowsPackageTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.stage = self.root / "stage"
        self.sdl = self.root / "sdl.txt"
        self.sdl.write_bytes(b"SDL")
        for name in package.FILES:
            target = self.stage / name
            target.parent.mkdir(parents=True, exist_ok=True)
            data = name.encode()
            if name.endswith(".wrs"):
                data = b"WRS1" + bytes(12) + (24 + len(data)).to_bytes(8, "little") + data
            target.write_bytes(data)
        self.write_exe(b"Wild Native\0")

    def write_exe(self, data):
        app = self.stage / package.APP
        app.write_bytes(data)
        (self.stage / "validation-stage.json").write_text(json.dumps(
            {"authority": "NativeSession", "exeSha256": package.digest(app)}), encoding="utf-8")

    def test_roundtrip(self):
        def generate(name):
            dest = self.root / name
            package.write_package(self.stage, self.sdl, dest)
            with ZipFile(dest / package.ARCHIVE) as archive:
                self.assertEqual(set(archive.namelist()), package.FILES | {"licenses/SDL3.txt"})
            return package.digest(dest / package.ARCHIVE)
        first = generate("a")
        os.utime(self.stage / package.APP, (1700000000, 1700000000))
        self.assertEqual(first, generate("b"))

    def test_missing_data(self):
        (self.stage / "world/actors/guardian.wrs").unlink()
        with self.assertRaisesRegex(ValueError, "missing"):
            package.inventory(self.stage)

    def test_profile(self):
        (self.stage / "private-profile").mkdir()
        (self.stage / "private-profile/player.json").write_bytes(b"{}")
        with self.assertRaisesRegex(ValueError, "player.json"):
            package.inventory(self.stage)

    def test_qa_exe(self):
        self.write_exe(b"Validation stage or private profile is invalid")
        with self.assertRaisesRegex(ValueError, "WILD_WINDOWS_BETA"):
            package.inventory(self.stage)

    def test_truncated_wrs(self):
        (self.stage / "world/actors/guardian.wrs").write_bytes(b"WRS1")
        with self.assertRaisesRegex(ValueError, "Invalid WRS"):
            package.inventory(self.stage)


if __name__ == "__main__":
    unittest.main()
