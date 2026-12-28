"""Compile the campaign templates, center hulls and village designs without running a game."""
import argparse
import json
import math
from pathlib import Path
import re


def identifiers(selector, key, count):
    names = [entry["id"] for entry in selector[key]]
    if (len(names) != count or len(set(names)) != count or
            not all(re.fullmatch(r"[a-z][a-z-]*", name) for name in names)):
        raise ValueError(f"Invalid selector {key}")
    return names


def empty_record(biome, culture, money):
    # The client supplies the real seed and slot. Site resolution and the
    # first simulation step belong to NativeSession.
    return {
        "saveVersion": 1, "terrainVersion": "4.1.10.3", "slotId": "native",
        "seed": "1", "rng": 1, "biome": biome, "culture": culture,
        "day": 1, "time": 0, "elapsed": 0, "completedNights": 0,
        "cinematicSeenAct": 0, "postgame": False, "result": None,
        "initialPreparation": True,
        "ledger": {"balance": {"n": str(money), "d": "1"}, "entries": {}},
        "nextId": 2, "sequence": 1, "structures": [], "plants": [],
        "workers": [], "people": [], "crates": [], "spells": [], "tasks": [],
        "villages": [{"id": "village-1", "culture": culture, "x": 0, "z": 0, "buildings": []}],
        "suppressed": [], "pauses": [], "hiringPaidDay": None,
        "hiringSelection": {"olderMale": 0, "olderFemale": 0, "youngMale": 0, "youngFemale": 0},
        "raid": None, "nightPlan": None, "dayPlan": None, "eventPlan": None,
        "cooldowns": {"shield": 0, "growth": 0, "multiply": 0, "attack": 0},
        "tutorial": {"step": "intro", "seen": []},
        "messages": [], "commandIds": [], "events": []
    }


def centers(manifest, cultures):
    records = manifest["cultures"]
    if manifest["schema"] != "wg-center-footprints/1" or set(records) != set(cultures):
        raise ValueError("Center manifest does not match selector")
    result = {}
    for culture, shape in records.items():
        hull, radius = shape["hull"], shape["radius"]
        if not (len(hull) >= 3 and all(len(point) == 2 and
                all(type(v) in (float, int) and math.isfinite(v) for v in point) for point in hull)):
            raise ValueError(f"Invalid hull for {culture}")
        if (type(radius) not in (int, float) or not math.isfinite(radius) or radius <= 0 or
                not math.isclose(radius, max(math.hypot(*p) for p in hull), rel_tol=1e-10)):
            raise ValueError(f"Invalid radius for {culture}")
        result[culture] = {"hull": hull, "radius": radius}
    return result


def point(pair):
    x, z = pair
    if not all(type(v) in (float, int) and math.isfinite(v) for v in (x, z)):
        raise ValueError("Invalid site coordinates")
    return {"x": x, "z": z}


def buildings(site, units):
    # The five riverbank layouts use individual authored transforms.
    # Other previews translate the village pack as a single 16 m unit.
    transforms = site.get("transforms", {})
    keys = {u["key"] for u in units}
    if not units or len(keys) != len(units) or (transforms and set(transforms) != keys):
        raise ValueError("Village units and transforms disagree")
    if (site["biome"] == "gran-canon") != bool(transforms):
        raise ValueError("Riverbank transforms required only for canyon sites")
    result = []
    for u in units:
        lo, hi = u["min"], u["max"]
        key = u["key"]
        cx, cz = ((lo[i] + hi[i]) * 8 for i in (0, 2))
        hx, hz = ((hi[i] - lo[i]) * 8 for i in (0, 2))
        if not (hx > 0 and hz > 0 and len(u["hull"]) >= 3):
            raise ValueError(f"Invalid village geometry for {key}")
        ox, oz = site["origin"]
        unit = {"key": key, "kind": u["kind"], "x": ox + cx, "z": oz + cz,
                "radius": math.hypot(hx, hz), "unit": key}
        if transforms:
            x, z, degrees = transforms[key]
            if degrees not in (0, 90):
                raise ValueError(f"Invalid orientation for {key}")
            unit.update(point((x, z)))
            yaw = unit["yaw"] = math.pi / 2 if degrees else 0
            c, s = math.cos(yaw), math.sin(yaw)
            offsets = [(px * 16 - cx, pz * 16 - cz) for px, pz in u["hull"]]
            unit["footprint"] = [point((x + dx*c + dz*s, z - dx*s + dz*c)) for dx, dz in offsets]
        else:
            unit["footprint"] = [point((ox + px*16, oz + pz*16)) for px, pz in u["hull"]]
        result.append(unit)
    return result


def preview(record, site, units):
    seed = site["seed"]
    if type(seed) is not int or not 0 < seed < 2**53 or not (seed & 0xffffffff):
        raise ValueError("Expected a nonzero preview seed")
    record.update(seed=str(seed), rng=seed & 0xffffffff)
    v = record["villages"][0]
    v.update(point(site["origin"]))
    v["buildings"] = buildings(site, units)
    v["center"] = {"kind": "center", **point(site["center"]), "culture": site["culture"]}
    v["entry"] = point(site["origin"])
    v["suppress"] = []
    if site["biome"] == "manglares":
        record.update(mangroveNetwork=True, mangroveSettlementVersion=2)
    record["wildEngineWorldVersion"] = 1
    return record


def models_by_culture(packs):
    models = {pack["id"]: pack["units"] for pack in packs}
    if len(models) != len(packs):
        raise ValueError("Duplicate village pack")
    return {("saheliana" if key == "saheliano" else key): units for key, units in models.items()}


def village_designs(cultures, packs):
    models = models_by_culture(packs)
    # Store local coordinates. A foundation never inherits the bends of a
    # river, orientation or changes to the buildings at a previous site.
    rows = []
    for culture in cultures:
        units = buildings({"origin": (0, 0), "biome": None}, models[culture])
        rows.append("{" + json.dumps(culture) + ", " + literal(units) + "}")
    return ("static constexpr struct { const char *culture, *buildings; } "
            "worldVillageDesigns[] = {\n" + ",\n".join(rows) + "\n};\n").encode("utf-8")


def site_header(matrix, manifest, packs):
    sites = {(site["biome"], site["culture"]): site for site in manifest["sites"]}
    if manifest["schema"] != "wg-site-previews/1" or len(sites) != 30 or len(manifest["sites"]) != 30:
        raise ValueError("Expected one preview per selector combination")
    models = models_by_culture(packs)
    rows = []
    for row in matrix:
        literals = []
        for record in row:
            culture = record["culture"]
            site = sites[record["biome"], culture]
            units = models[culture]
            literals.append(literal(preview(record, site, units)))
        rows.append("{\n" + ",\n".join(literals) + "\n}")
    body = "#pragma once\nstatic constexpr const char* worldSites[6][5] = {\n"
    return (body + ",\n".join(rows) + "\n};\n").encode("utf-8")


def literal(value):
    data = json.dumps(value, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    if ')WG"' in data or len(data.encode("utf-8")) >= 65536:
        raise ValueError("Unsupported C++ string literal")
    pieces = [data[i:i+4096] for i in range(0, len(data), 4096)]
    return "\n".join(f'R"WG({part})WG"' for part in pieces)


def header(name, value):
    return f"#pragma once\nstatic constexpr char {name}[] = {literal(value)};\n".encode("utf-8")


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("selector", type=Path)
    parser.add_argument("destination", type=Path)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--balance", type=Path)
    source.add_argument("--footprints", type=Path)
    parser.add_argument("--villages", type=Path)
    parser.add_argument("--previews", nargs=2, type=Path, metavar=("SITES", "VILLAGES"))
    args = parser.parse_args()
    if args.villages and not args.footprints:
        parser.error("--villages requires --footprints")
    if args.previews and not args.balance:
        parser.error("--previews requires --balance")
    selector = load(args.selector)
    cultures = identifiers(selector, "cultures", 5)
    if args.balance:
        biomes = identifiers(selector, "biomes", 6)
        money = load(args.balance)["initial_money"]
        if type(money) is not int or not 0 <= money <= 2**53 - 1:
            raise ValueError("Invalid opening balance")
        matrix = [[empty_record(b, c, money) for c in cultures] for b in biomes]
        if args.previews:
            output = site_header(matrix, *map(load, args.previews))
        else:
            output = header("campaignTemplates", matrix)
    else:
        output = header("worldCenterGeometry", centers(load(args.footprints), cultures))
        if args.villages:
            output += village_designs(cultures, load(args.villages))
    args.destination.parent.mkdir(parents=True, exist_ok=True)
    args.destination.write_bytes(output)


if __name__ == "__main__":
    main()
