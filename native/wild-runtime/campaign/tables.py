"""Compile immutable campaign tables. No game session or JavaScript runtime."""
import argparse
from decimal import Decimal
from fractions import Fraction
import json
import math
from pathlib import Path
import re
from string import Template


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def require(condition, label):
    if not condition:
        raise ValueError(label)


def number(n, *, integer=False, zero=False):
    valid = type(n) is int or (not integer and type(n) is float)
    require(valid and math.isfinite(n) and (n >= 0 if zero else n > 0), f"Invalid quantity {n!r}")
    if integer:
        require(n <= 2147483647, "Integer exceeds C++ range")
    return int(n) if int(n) == n else n


def js(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def fields(source, keys):
    return ", ".join(str(number(source[k])) for k in keys.split())


def row(*values, sep=","):
    return "{" + sep.join(str(v) for v in values) + "}"


def identifier(value):
    require(re.fullmatch(r"[a-zA-Z0-9_-]+", value), f"Invalid id {value}")
    return js(value)


def lookup(records):
    result = {obj["id"]: obj for obj in records}
    require(len(result) == len(records), "Duplicate identifiers")
    return result


def lessons(guide, catalog):
    translations = {}
    for line in catalog.read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.startswith("#"):
            source, translation = line.split("\t", 1)
            require(source not in translations and translation.strip(), "Invalid translation")
            translations[source] = translation
    messages = guide["messages"]
    require(all(key in messages for key in guide["steps"].values()), "Missing guide step")
    english = {key: translations[value["text"]] for key, value in messages.items()}
    text = js({"steps": guide["steps"], "messages": messages, "english": english})
    require(')WG"' not in text and len(text.encode("utf-8")) < 65536, "Unsupported lesson text")
    return "\n".join(f'R"WG({text[i:i+4096]})WG"' for i in range(0, len(text), 4096))


def posts(frame):
    require(len(frame) == 2, "Expected two gateposts")
    result = []
    for points in frame:
        x, z = zip(*points)
        bounds = min(x), max(x), min(z), max(z)
        require(all(math.isfinite(v) for v in (*x, *z)) and min(x) < max(x) and min(z) < max(z),
                "Invalid gate frame")
        result.append(row(*bounds))
    return row(*result)


def work_times(durations):
    # The initial job plants and waters in succession. Sum the authored
    # durations before converting them to the host's floating point format.
    values = fields(durations, "plant water harvest pickup repair")
    initial = Decimal(str(durations["plant"])) + Decimal(str(durations["water"]))
    return f"{values}, {initial}"


def farm_markers(actor, source):
    # A model may have been repacked since calibration. Verify the authored
    # gesture source and clip lengths, not the container hash.
    require(any(s["sha256"] == source["scriptSha256"] for s in actor["exporterScripts"]),
            "Wrong farm gesture source")
    for clip in ("Plant", "Harvest", "Water"):
        require(actor["actions"][clip]["duration"] == source["durations"][clip],
                f"Stale {clip} contact markers")
    f = source["fractions"]
    values = fields(f, "sowStart seedDrop harvestContact pourStart pourEnd")
    require(f["sowStart"] < f["seedDrop"] < 1 and f["harvestContact"] < 1
            and f["pourStart"] < f["pourEnd"] <= 1, "Invalid farm contacts")
    return "{" + values + "}"


def footsteps(data, workers, animals):
    # Contact markers use the original continuous clip clocks, not rounded poses.
    require(data["schema"] == "wg-footsteps/1", "Unsupported footstep calibration")
    sources = data["sources"]
    result = []
    for model in (*workers, *animals):
        clips = sources[model]["clips"]
        names = ({"walk": "Walk_Skip", "run": "Run", "carry": "Carry_Crate"}
                 if model in workers else {"Walking": "Walking", "Running": "Running"})
        for key, name in names.items():
            clip = clips[name]
            duration = number(clip["duration"])
            contacts = []
            last = -1
            for contact in clip["contacts"]:
                at = number(contact["time"], zero=True)
                x, z = contact["point"]
                require(last <= at < duration and math.isfinite(x) and math.isfinite(z),
                        f"Invalid footstep for {model}/{key}")
                last = at
                contacts.append(row(at, x, z))
            require(1 <= len(contacts) <= 4, "Invalid footprint count")
            result.append("    " + row(identifier(model), js(key), duration, len(contacts),
                                       row(*contacts), sep=", ") + ",")
    return "\n".join(result)


def workers(actions, recovery, wages, farm):
    require(farm["schema"] == "wg-farm-actions/1", "Unsupported farm calibration")
    names = "Idle Walk_Skip Run Plant Water Harvest Carry_Crate Alert Fall Worker_GetUp Dig".split()
    result = []
    for profile in ("olderMale", "olderFemale", "youngMale", "youngFemale"):
        clips = []
        actor = actions[profile]
        rising = recovery["profiles"][profile]
        require(actor["sha256"] == rising["targetSha256"], f"Recovery model mismatch for {profile}")
        for name in names:
            clip = rising if name == "Worker_GetUp" else actor["actions"][name]
            loop = name != "Worker_GetUp" and bool(clip.get("loop"))
            clips.append(row(number(clip["duration"]), js(loop), sep=", "))
        speed = number(wages["young_work_speed"]) if profile.startswith("young") else 1
        bonus = js(profile.endswith("Male"))
        result.append("    " + row(js(profile), speed, bonus, row(*clips, sep=", "),
                                   farm_markers(actor, farm["sources"][profile]), sep=", ") + ",")
    return "\n".join(result)


def day_groups(raids, species):
    # Small static table of admissible daytime groups. The session picks one
    # only when it commits a plan. The order follows the authored species.
    first, last = (number(n, integer=True) for n in raids["day_threat"])
    require(first <= last, "Inverted daytime threat range")
    require(raids["max_budget_spend_fraction"] == 1, "Unsupported upper budget")
    fraction = Decimal(str(number(raids["min_budget_spend_fraction"])))
    require(fraction <= 1, "Invalid minimum spend")
    groups, ranges = [], []
    for budget in range(first, last + 1):
        start = len(groups)
        limit = raids["max_animals"]
        limit = budget if limit is None else number(limit, integer=True)

        def visit(i, rest, group):
            if i == len(species):
                if budget - rest >= fraction * budget:
                    groups.append(js(group))
                return
            animal = species[i]
            cost = number(animal["threat_cost"], integer=True)
            maximum = min(rest // cost, limit - len(group))
            if animal["max_per_raid"] is not None:
                maximum = min(maximum, number(animal["max_per_raid"], integer=True, zero=True))
            for n in range(maximum + 1):
                visit(i + 1, rest - cost*n, group + str(i)*n)

        visit(0, budget, "")
        require(len(groups) > start, f"No groups for budget {budget}")
        ranges.append(row(start, len(groups) - start))
    return ",".join(groups), ",".join(ranges)


def pressure(balance, tuning, candidate, active, actions, attack):
    composition = candidate["composition"]
    ids = composition["species"]
    animals = balance["animals"]
    require(ids == [a["id"] for a in animals] == ["warthog", "hyena", "buffalo", "lion", "rhino"],
            "Unexpected spatial profile order")
    reference = candidate["reference"]
    require(reference["coneRadians"] == math.pi/2 and reference["centralWeight"] == 1, "Invalid attack cone")
    require(active["firstScaledNight"] == len(ids)+1, "Invalid introduction length")
    pop = candidate["population"]
    require(math.isclose(sum(composition["final"]), 1), "Species weights must sum to one")
    strikes = tuning["strike_clips"]
    require(len(strikes) == len(set(strikes)) == 4, "Expected four attack clips")
    kinds = []
    for i, animal in enumerate(animals):
        name = animal["id"]
        clips = actions["animals"][name]
        magic = attack["profiles"][name]
        durations = [number(clips["clips"][clip]["duration"]) for clip in strikes]
        body = number(clips["presentation"]["footprint"]["radius"])
        require(body <= 2, "Unsupported spatial profile")
        # Spatial context 1 is reserved for workers.
        context = i + int(i > 0)
        low, high, damage = (number(animal[k], integer=True) for k in
                             ("hit_budget_min", "hit_budget_max", "structure_hit_damage"))
        require(low <= high, "Invalid hit budget")
        kinds.append(row(js(name), low, high, damage,
                         number(candidate["speciesCropBaseDamage"][i], integer=True),
                         number(candidate["speciesBaseAttackRadii"][i]), number(composition["final"][i]),
                         body, context, number(magic["resilience"]), number(magic["stun"]), row(*durations)))
    tiers = []
    for tier in balance["threat_tiers"]:
        mask = 0
        for name in tier["unlocked_species"]:
            mask |= 1 << ids.index(name)
        high = tier["attraction_max_exclusive"]
        tiers.append(row(number(tier["attraction_min"], zero=True), -1 if high is None else number(high), mask))
    raids = balance["raids"]
    minimum = number(raids["day_attraction_min"], zero=True)
    require(minimum >= balance["threat_tiers"][-1]["attraction_min"] and mask == (1 << len(ids))-1,
            "Daytime formations require all species")
    formations, ranges = day_groups(raids, animals)
    half = number(active["halfSaturation"])
    factors = []
    for name in ("count", "hits", "structure"):
        pair = [number(v, zero=True) for v in active[name]]
        require(len(pair) == 2 and sum(pair) <= 1, "Invalid pressure scale")
        factors.append(pair)
    require(0 <= raids["day_probability"] <= 1, "Invalid daytime chance")
    return dict(**calendar(balance, candidate, active), **harvest_ratio(balance),
                day_minimum=minimum, day_chance=number(raids["day_probability"], zero=True),
                ranges=ranges, formations=formations, strikes=",".join(map(identifier, strikes)),
                animals=",".join(kinds), tiers=",".join(tiers), identity=identifier(active["id"]),
                signature=js(js([half, *factors])), version=number(active["version"], integer=True),
                wave_limit=number(candidate["waveActiveLimit"], integer=True),
                intro=number(pop["introStartAtNight6"], integer=True),
                rise=number(pop["introRisePerNight"], integer=True),
                hit_steps=number(candidate["hitPressureSteps"], integer=True), ema=number(candidate["ema"]["alpha"]),
                spacing=number(reference["spacing"]), peripheral=number(reference["peripheralWeight"]),
                mean=number(candidate["q"]["meanMultiplier"]), count_power=number(pop["pressurePower"]),
                half=half, count=js(factors[0])[1:-1], hits=js(factors[1])[1:-1], structure=js(factors[2])[1:-1])


def calendar(balance, candidate, active):
    def minutes(stamp):
        hour, minute = map(int, stamp.split(":"))
        require(0 <= hour < 24 and 0 <= minute < 60, "Invalid clock reading")
        return hour * 60 + minute

    clock = balance["clock"]
    cycle = number(clock["cycle_seconds_at_1x"], integer=True)
    day = number(clock["day_seconds"], integer=True)
    start = minutes(clock["dawn"])
    pace = 1440 / cycle

    def offset(stamp):
        return (minutes(stamp) - start) % 1440

    require(day + clock["night_seconds"] == cycle and offset(clock["night_start"]) * cycle == day * 1440,
            "Inconsistent day and night boundaries")
    wages = balance["workers"]
    shifts = [offset(wages[k + "_shift_end"]) * cycle / 1440 for k in ("male", "female")]
    require(all(t.is_integer() and 0 < t <= day for t in shifts), "Invalid shift limits")
    raids = balance["raids"]
    morning, afternoon = map(offset, raids["day_window"])
    evening, night = map(offset, raids["night_window"])
    require(0 <= morning < afternoon <= day * pace <= evening < night <= 1440,
            "Raid window crosses the wrong half of the day")
    events = balance["events"]
    for key in ("probability", "negative_probability", "species_specific_probability"):
        require(0 <= number(events[key], zero=True) <= 1, "Invalid event probability")
    levels = events["positive_magnitudes"]
    require(len(levels) == 3 and .05 <= levels[0] < levels[1] < levels[2] == events["negative_magnitude_max"],
            "Unexpected severity intervals")
    pressure, pop = candidate["pressure"], candidate["population"]
    require(pressure["lastNight"] > pressure["firstNight"] and pressure["logDenominator"] > 1 and
            math.isclose(pressure["dayWeight"] + pressure["valueWeight"], 1), "Invalid pressure curve")
    # Night launches have always used the first full second within the window.
    return dict(dawn=start, cycle=cycle, day=day, male_end=int(shifts[0]), female_end=int(shifts[1]),
                victory=number(balance["postgame"]["after_completed_nights"], integer=True),
                pace=pace, morning=morning, daylight_span=afternoon-morning,
                night_start=(evening * cycle + 1439) // 1440, night_span=(night-evening) * cycle / 1440,
                event_chance=events["probability"], negative=events["negative_probability"],
                specific=events["species_specific_probability"], levels=js(levels)[1:-1],
                group_size=number(events["min_plants_for_species_event"], integer=True),
                intro_end=active["firstScaledNight"], base=number(pop["base"], integer=True),
                span=number(pop["span"], integer=True), day_weight=number(pressure["dayWeight"]),
                value_weight=number(pressure["valueWeight"]), value_scale=number(pressure["valueScale"]),
                log_base=number(pressure["logDenominator"]),
                first=number(pressure["firstNight"], integer=True), last=number(pressure["lastNight"], integer=True))


def harvest_ratio(balance):
    ratio = Fraction(str(number(balance["workers"]["male_harvest_multiplier"])))
    # Exact per-crate amounts include the weather bonus and passive blessing.
    # Reject data that would overflow a 64-bit ledger before fraction reduction.
    top = max(crop["base_harvest_value"] for crop in balance["crops"])
    require(ratio.denominator * 100 <= 2147483647 and
            max(ratio.numerator, ratio.denominator) * top * 300 < 2**63, "Harvest multiplier too large")
    return dict(harvest_n=ratio.numerator, harvest_d=ratio.denominator)


def compile_data(balance, gates, content, translations):
    manifests = content / "manifests"
    tuning = load(content / "balance/campaign.json")
    require(tuning["schema"] == "wg-campaign/1", "Unsupported campaign data")
    spells = lookup(balance["spells"])
    shield, attack = spells["shield"], spells["attack"]
    cooldown = number(shield["cooldown_seconds"])
    require(cooldown >= shield["duration_seconds"] > 0, "Invalid shield duration")
    durations = [number(spells[k]["duration_seconds"], zero=True) for k in ("shield", "growth", "multiply", "attack")]
    timing = tuning["guardian"]
    require(timing["release"] < timing["impact"] <= timing["gesture_end"], "Invalid guardian markers")
    center, wages = balance["work_center"], balance["workers"]
    walk = load(manifests / "worker-locomotion.json")
    metres = number(walk["longTripMetres"])*number(wages["daily_run_distance_long_trips"])
    crops, walls = [], []
    for crop in balance["crops"]:
        crops.append(row(identifier(crop["id"]), number(crop["plant_cost"], integer=True),
                         number(crop["total_waters"], integer=True),
                         number(crop["derived_tolerance_seconds"], zero=True),
                         number(crop["base_harvest_value"], integer=True)))
    require(set(lookup(balance["walls"])) == set(gates["frames"]) == set(gates["scales"]),
            "Wall types and gate calibrations disagree")
    for wall in balance["walls"]:
        name = wall["id"]
        walls.append(row(identifier(name), number(wall["cost"], integer=True), number(wall["hp"], integer=True),
                         number(gates["scales"][name]), number(wall["gate_hp"], integer=True),
                         posts(gates["frames"][name]), sep=", "))
    blessing = tuning["awakening"]
    threshold = Decimal(1)-Decimal(str(center["collapse_damage_fraction"]))
    require(0 < threshold < 1 and 0 < tuning["wall"]["collapse_fraction_remaining"] < 1, "Invalid collapse limit")
    values = pressure(balance, tuning, load(content / "balance/raid_pressure_candidate.json"),
                      load(content / "balance/raid_pressure_v1.json"), load(manifests / "animal-actions.json"), attack)
    values.update(
        strides=footsteps(load(manifests / "footsteps.json"), load(manifests / "worker-actions.json"),
                          load(manifests / "animal-actions.json")["animals"]),
        wall_threshold=number(tuning["wall"]["collapse_fraction_remaining"]),
        wall_seconds=number(tuning["wall"]["collapse_seconds"]),
        center_threshold=threshold, center_seconds=number(center["collapse_seconds"]),
        magic_damage=number(attack["damage"]), magic_release=number(timing["release"]),
        magic_impact=number(timing["impact"]), gesture_end=number(timing["gesture_end"]),
        blessing=fields(blessing, "maximum radius growth harvest overlapCap waterTolerance plantHitPoints "
                                  "wallReduction neighborReduction"),
        diminishing=number(blessing["diminishing"]), center_price=number(center["cost"], integer=True),
        center_health=number(center["max_hp"], integer=True),
        center_radius=number(tuning["center"]["first_placement_radius"]),
        crop_health=number(balance["raids"]["crop_hit_points"], integer=True),
        crops=", ".join(crops), walls=", ".join(walls), wall_unit=number(tuning["wall"]["unit"]),
        farm_power=fields(tuning["farm_power"], "growth multiply plantGrowthCap plantMultiplyCap referenceGrowth"),
        durations=", ".join(map(str, durations)),
        shield_radius=number(tuning["shield"]["radius"] if shield["radius_m"] is None else shield["radius_m"]),
        shield_cooldown=cooldown, terms=", ".join(str(n) for n in
            (number(wages["young_wage"], integer=True), number(wages["older_wage"], integer=True), metres)),
        run_threshold=number(wages["run_start_pending_tasks_per_worker_over"], zero=True),
        worker_radius=number(tuning["worker"]["radius"]),
        exit_seconds=number(tuning["worker"]["recovery_exit_seconds"]),
        work_times=work_times(tuning["worker"]["work_seconds"]),
        workers=workers(load(manifests / "worker-actions.json"), load(manifests / "worker-recovery.json"),
                        wages, load(manifests / "farm-actions.json")),
        lessons=lessons(load(manifests / "guide-messages.json"), translations))
    source = Path(__file__).with_name("tables.h.in").read_text(encoding="utf-8")
    return Template(source).substitute(values)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("balance", "gates", "content", "translations", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    text = compile_data(load(args.balance), load(args.gates), args.content, args.translations)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(text.encode("utf-8"))


if __name__ == "__main__":
    main()
