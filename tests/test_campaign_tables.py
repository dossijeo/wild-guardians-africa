"""Standalone checks for the campaign table compiler."""
import json
from pathlib import Path
import runpy
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
TOOLS = runpy.run_path(str(ROOT / "native/wild-runtime/campaign/tables.py"))
DATA = ROOT / "content"


class Tables(unittest.TestCase):
    def setUp(self):
        self.balance = TOOLS["load"](DATA / "balance/balance_confirmado.json")
        self.raids = self.balance["raids"]
        self.species = self.balance["animals"]
        self.raids["max_animals"] = None
        for species in self.species:
            species["max_per_raid"] = None

    def groups(self):
        formations, ranges = TOOLS["day_groups"](self.raids, self.species)
        groups = json.loads("[" + formations + "]")
        spans = json.loads("[" + ranges.replace("{", "[").replace("}", "]") + "]")
        return [groups[start:start + count] for start, count in spans]

    def test_daytime(self):
        groups = self.groups()
        self.assertEqual(list(map(len, groups)), [9, 15, 18, 23])
        self.assertEqual(groups[0], ["3", "11", "02", "011", "002", "0001", "00001", "000000", "0000000"])
        for budget, band in enumerate(groups, 7):
            self.assertEqual(len(set(band)), len(band))
            for group in band:
                cost = sum(self.species[int(i)]["threat_cost"] for i in group)
                self.assertLessEqual(cost, budget)
                self.assertGreaterEqual(cost, 0.75 * budget)

    def test_limits(self):
        self.raids["max_animals"] = 4
        self.species[0]["max_per_raid"] = 0
        for band in self.groups():
            self.assertTrue(band)
            for group in band:
                self.assertLessEqual(len(group), 4)
                self.assertNotIn("0", group)
        self.raids["max_animals"] = 1
        self.raids["day_threat"] = [30, 30]
        with self.assertRaises(ValueError):
            self.groups()

    def test_invalid_budget(self):
        self.species[1]["threat_cost"] = 0
        with self.assertRaises(ValueError):
            self.groups()

    def test_missing_translation(self):
        with tempfile.TemporaryDirectory() as directory:
            catalog = Path(directory) / "messages.tsv"
            catalog.write_text("Uno\tOne\n", encoding="utf-8")
            guide = {"steps": {"first": "a"}, "messages": {"a": {"text": "Dos"}}}
            with self.assertRaises(KeyError):
                TOOLS["lessons"](guide, catalog)

    def test_schedule(self):
        candidate = TOOLS["load"](DATA / "balance/raid_pressure_candidate.json")
        active = TOOLS["load"](DATA / "balance/raid_pressure_v1.json")
        calendar = TOOLS["calendar"](self.balance, candidate, active)
        self.assertEqual((calendar["dawn"], calendar["cycle"]), (425, 600))
        self.assertEqual((calendar["male_end"], calendar["female_end"]), (250, 300))
        self.assertEqual((calendar["morning"], calendar["daylight_span"]), (115, 420))
        self.assertEqual((calendar["night_start"], calendar["night_span"]), (323, 225))
        self.balance["workers"].update(male_shift_end="16:41", female_shift_end="18:17")
        shifts = TOOLS["calendar"](self.balance, candidate, active)
        self.assertEqual((shifts["male_end"], shifts["female_end"]), (240, 280))
        self.balance["raids"]["night_window"] = ["20:05", "04:05"]
        changed = TOOLS["calendar"](self.balance, candidate, active)
        self.assertEqual((changed["night_start"], changed["night_span"]), (325, 200))
        self.balance["clock"]["day_seconds"] += 1
        with self.assertRaises(ValueError):
            TOOLS["calendar"](self.balance, candidate, active)

    def test_harvest_ratio(self):
        self.assertEqual(TOOLS["harvest_ratio"](self.balance), {"harvest_n": 6, "harvest_d": 5})
        self.balance["workers"]["male_harvest_multiplier"] = 1.125
        self.assertEqual(TOOLS["harvest_ratio"](self.balance), {"harvest_n": 9, "harvest_d": 8})
        self.balance["workers"]["male_harvest_multiplier"] = 10**17
        with self.assertRaises(ValueError):
            TOOLS["harvest_ratio"](self.balance)

    def test_work_times(self):
        times = TOOLS["load"](DATA / "balance/campaign.json")["worker"]["work_seconds"]
        self.assertEqual(TOOLS["work_times"](times), "3.8, 3.4, 3.6, 1, 3.8, 7.2")
        times.update(plant=2.3, water=0.1, pickup=0.7)
        self.assertEqual(TOOLS["work_times"](times), "2.3, 0.1, 3.6, 0.7, 3.8, 2.4")
        for key in times:
            with self.assertRaises(ValueError):
                TOOLS["work_times"]({**times, key: 0})

    def test_farm_contacts(self):
        actions = TOOLS["load"](DATA / "manifests/worker-actions.json")
        markers = TOOLS["load"](DATA / "manifests/farm-actions.json")["sources"]
        for profile, source in markers.items():
            actor = actions[profile]
            self.assertTrue(TOOLS["farm_markers"](actor, source))
            for invalid in ({"scriptSha256": "wrong"}, {"durations": {"Plant": 0}},
                            {"fractions": {**source["fractions"], "pourStart": 1}},
                            {"fractions": {**source["fractions"], "seedDrop": 0.01}}):
                with self.assertRaises(ValueError):
                    TOOLS["farm_markers"](actor, {**source, **invalid})

    def test_posts(self):
        self.assertEqual(TOOLS["posts"]([[[-2, 1], [-1, 0]], [[2, 0], [1, 1]]]),
                         "{{-2,-1,0,1},{1,2,0,1}}")
        with self.assertRaises(ValueError):
            TOOLS["posts"]([[[0, 0], [0, 1]], [[2, 0], [1, 1]]])


if __name__ == "__main__":
    unittest.main()
