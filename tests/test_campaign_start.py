"""Verify the standalone campaign data build in a directory with no JS."""
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class StartData(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.script = self.root / "start-data.py"
        shutil.copyfile(ROOT / "native/wild-runtime/campaign/start-data.py", self.script)
        self.shapes = json.loads((ROOT / "content/manifests/center-footprints.json").read_text(encoding="utf-8"))
        self.ids = {
            "cultures": [{"id": name} for name in reversed(self.shapes["cultures"])],
            "biomes": [{"id": name} for name in "a b c d e f".split()]
        }
        self.output = self.root / "empty directory/output.h"

    def generate(self, option, value, *, invalid=False):
        for name, data in [("selector", self.ids), ("data", value)]:
            (self.root / name).write_text(json.dumps(data), encoding="utf-8")
        result = subprocess.run(
            [sys.executable, "-I", self.script, "selector", self.output, option, "data"],
            cwd=self.root, capture_output=True, text=True)
        if invalid:
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse(self.output.exists())
            return
        self.assertEqual(result.returncode, 0, result.stderr)
        pieces = re.findall(r'R"WG\((.*?)\)WG"', self.output.read_text(encoding="ascii"))
        self.assertTrue(all(len(piece) <= 4096 for piece in pieces))
        return json.loads("".join(pieces))

    def test_matrix(self):
        rows = self.generate("--balance", {"initial_money": 5179})
        self.assertEqual(len(rows), 6)
        for bi, row in enumerate(rows):
            self.assertEqual(len(row), 5)
            for ci, entry in enumerate(row):
                self.assertEqual(entry["biome"], self.ids["biomes"][bi]["id"])
                self.assertEqual(entry["culture"], self.ids["cultures"][ci]["id"])
                self.assertEqual(entry["villages"][0]["culture"], entry["culture"])
                self.assertEqual(entry["villages"][0]["buildings"], [])
                self.assertEqual(entry["ledger"], {"balance": {"n": "5179", "d": "1"}, "entries": {}})
                self.assertTrue(entry["initialPreparation"])
                self.assertIsNone(entry["raid"])
                self.assertEqual(entry["elapsed"], 0)

    def test_previews(self):
        sites = json.loads((ROOT / "content/manifests/site-previews.json").read_text(encoding="utf-8"))
        self.ids["biomes"] = [{"id": name} for name in
                              dict.fromkeys(s["biome"] for s in sites["sites"])]
        packs = []
        for culture in self.ids["cultures"]:
            name = culture["id"]
            site = next(s for s in sites["sites"] if s["culture"] == name and s["biome"] == "gran-canon")
            units = [{"key": key, "kind": "house", "min": [-1, 0, -1], "max": [1, 1, 1],
                      "hull": [[-1, -1], [1, -1], [1, 1], [-1, 1]]} for key in site["transforms"]]
            packs.append({"id": "saheliano" if name == "saheliana" else name, "units": units})

        def build():
            for name, data in [("selector", self.ids), ("data", {"initial_money": 3000}),
                               ("sites", sites), ("packs", packs)]:
                (self.root / name).write_text(json.dumps(data), encoding="utf-8")
            return subprocess.run([sys.executable, "-I", self.script, "selector", self.output,
                                   "--balance", "data", "--previews", "sites", "packs"],
                                  cwd=self.root, capture_output=True, text=True)

        completed = build()
        self.assertEqual(completed.returncode, 0, completed.stderr)
        output = self.output.read_text(encoding="utf-8").replace(')WG"\nR"WG(', '')
        states = [json.loads(s) for s in re.findall(r'R"WG\((.*?)\)WG"', output)]
        self.assertEqual(len(states), 30)
        for i, state in enumerate(states):
            b, c = divmod(i, 5)
            self.assertEqual(state["biome"], self.ids["biomes"][b]["id"])
            self.assertEqual(state["culture"], self.ids["cultures"][c]["id"])
            self.assertEqual(state["ledger"]["balance"]["n"], "3000")
            self.assertEqual(state["rng"], int(state["seed"]) & 0xffffffff)
            self.assertEqual(state["elapsed"], 0)
            village = state["villages"][0]
            self.assertEqual(village["entry"], {"x": village["x"], "z": village["z"]})
            self.assertEqual(len(village["buildings"]), len(packs[c]["units"]))
            for unit in village["buildings"]:
                self.assertEqual("yaw" in unit, state["biome"] == "gran-canon")
                self.assertEqual(len(unit["footprint"]), 4)
        self.output.unlink()
        packs[0]["units"].pop()
        self.assertNotEqual(build().returncode, 0)
        self.assertFalse(self.output.exists())

    def test_independent_layout(self):
        packs = []
        for record in self.ids["cultures"]:
            key = record["id"]
            unit = {"key": key, "kind": "house", "min": [-1, 0, -.5], "max": [0, 1, .5],
                    "hull": [[-1, -.5], [0, -.5], [0, .5]]}
            packs.append({"id": "saheliano" if key == "saheliana" else key, "units": [unit]})
        for name, data in [("selector", self.ids), ("packs", packs[::-1]), ("shapes", self.shapes)]:
            (self.root / name).write_text(json.dumps(data), encoding="utf-8")
        subprocess.run([sys.executable, "-I", self.script, "selector", self.output,
                        "--footprints", "shapes", "--villages", "packs"], check=True, cwd=self.root)
        designs = self.output.read_text(encoding="utf-8").split("worldVillageDesigns[]", 1)[1]
        rows = re.findall(r'\{"([a-z-]+)", R"WG\((.*?)\)WG"\}', designs)
        self.assertEqual(len(rows), len(packs))
        for key, raw in rows:
            unit, = json.loads(raw)
            self.assertEqual((unit["key"], unit["x"], unit["z"]), (key, -8, 0))
            self.assertNotIn("yaw", unit)
            self.assertEqual(unit["footprint"][0], {"x": -16, "z": -8})

    def test_invalid_start(self):
        for amount in (-1, True, 2.5, 2**53):
            self.generate("--balance", {"initial_money": amount}, invalid=True)
        self.ids["biomes"][0] = self.ids["biomes"][1]
        self.generate("--balance", {"initial_money": 10}, invalid=True)

    def test_centers(self):
        output = self.generate("--footprints", self.shapes)
        self.assertEqual(output, {name: {k: shape[k] for k in ("hull", "radius")}
                                  for name, shape in self.shapes["cultures"].items()})

    def test_malformed_center(self):
        shape = next(iter(self.shapes["cultures"].values()))
        shape["radius"] *= 0.5
        self.generate("--footprints", self.shapes, invalid=True)
        self.shapes["cultures"].popitem()
        self.generate("--footprints", self.shapes, invalid=True)


if __name__ == "__main__":
    unittest.main()
