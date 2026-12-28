"""Exercise the data-only balance export without a JS source tree or runtime."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class BalanceExport(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.script = self.root / "tools/generate_balance.py"
        self.script.parent.mkdir()
        shutil.copyfile(ROOT / "tools/generate_balance.py", self.script)
        self.data = self.root / "content/balance"
        self.data.mkdir(parents=True)
        for name in ("balance_confirmado.json", "player_revisions.json"):
            shutil.copyfile(ROOT / "content/balance" / name, self.data / name)
        self.output = self.root / "build output/balance.json"

    def export(self, *args, valid=True):
        result = subprocess.run(
            [sys.executable, "-I", "-O", str(self.script), "--json", str(self.output), *args],
            cwd=self.root, capture_output=True, text=True,
        )
        self.assertEqual(result.returncode == 0, valid, result.stderr)
        self.assertFalse((self.root / "src").exists())
        return result.stderr

    def test_standalone(self):
        self.export("--check", valid=False)
        self.assertFalse(self.output.exists())
        self.export()
        self.export("--check")
        # A configure pass with unchanged inputs should not invalidate the
        # downstream native headers or trigger another configure.
        import os
        os.utime(self.output, (1000000000, 1000000000))
        stamp = self.output.stat().st_mtime_ns
        self.export()
        self.assertEqual(stamp, self.output.stat().st_mtime_ns)
        data = json.loads(self.output.read_text(encoding="utf-8"))
        self.assertEqual(data["work_center"]["cost"], 800)
        self.assertEqual(data["workers"]["older_wage"], 30)
        self.output.write_bytes(b"{}")
        self.assertIn("stale", self.export("--check", valid=False))
        self.assertEqual(self.output.read_bytes(), b"{}")

    def test_matches_reference(self):
        # The migration check can disappear when the legacy target is retired.
        reference = ROOT / "src/simulation/balance.js"
        if not reference.exists():
            self.skipTest("Legacy balance unavailable")
        self.export()
        module = reference.read_text(encoding="utf-8")
        payload = module.split("export const BALANCE = ", 1)[1].strip()
        self.assertEqual(payload, self.output.read_text(encoding="utf-8").strip() + ";")

    def test_edits_and_rejection(self):
        path = self.data / "player_revisions.json"
        revisions = json.loads(path.read_text(encoding="utf-8"))
        revisions["initial_money"] += 1
        path.write_text(json.dumps(revisions), encoding="utf-8")
        self.export()
        original = self.output.read_bytes()
        self.assertEqual(json.loads(original)["initial_money"], revisions["initial_money"])
        for key, value, reason in [
            ("crop_hit_points", 0, "resistance"),
            ("crop_harvest_values", {"invalid": 5}, "Harvest"),
            ("night_attraction_boundaries", [0] * len(revisions["night_attraction_boundaries"]), "bound"),
        ]:
            with self.subTest(key=key):
                path.write_text(json.dumps({**revisions, key: value}), encoding="utf-8")
                self.assertIn(reason, self.export(valid=False))
                self.assertEqual(self.output.read_bytes(), original)


if __name__ == "__main__":
    unittest.main()
