import hashlib
from pathlib import Path
import runpy
import tempfile
import unittest

pack = runpy.run_path(str(Path(__file__).with_name("web-zip.py")))


class WebZip(unittest.TestCase):
    def setUp(self):
        names = ["index.html", "play.js", "wild-webgpu.js", "wild-webgpu.wasm",
                 "engine/campaign-worker.js", "engine/wild-native-worker.js",
                 "engine/wild-native-worker.wasm", "web-assets.js", "intro.mp4",
                 "media/timeline.wgm", "actors/guardian.wgf.bin", "tutorial/index.json"]
        names += [f"actors/{i}.wga.bin" for i in range(10)]
        names += [f"media/guides/{i}.webp" for i in range(50)]
        names += [f"site-{i}-{j}-{k}.json" for i in range(2) for j in range(6) for k in range(5)]
        self.files = dict.fromkeys(names, 1)

    def test_limits(self):
        pack["verify"](self.files)
        for addition in [{"../x": 1}, {"A": 1, "a": 1}, {"a": 200_000_000}, {"x" * 241: 1},
                         {str(i): 1 for i in range(1001)}, dict.fromkeys("abc", 167_000_000)]:
            with self.assertRaises(ValueError):
                pack["verify"](self.files | addition)
        del self.files["index.html"]
        with self.assertRaises(ValueError):
            pack["verify"](self.files)

    def test_repeatable(self):
        def generate(out, names):
            for name in names:
                file = out / "work" / "site" / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(b"x")
            pack["package"](out)
            result = next(out.glob("*.zip"))
            digest = hashlib.sha256(result.read_bytes()).hexdigest()
            self.assertEqual(next(out.glob("*.sha256")).read_text().split()[0], digest)
            return digest
        with tempfile.TemporaryDirectory() as temp:
            self.assertEqual(generate(Path(temp) / "one", self.files),
                             generate(Path(temp) / "two", reversed(self.files)))


if __name__ == "__main__":
    unittest.main()
