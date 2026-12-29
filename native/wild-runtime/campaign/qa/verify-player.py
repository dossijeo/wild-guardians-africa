"""Audit one virtual campaign from its WGP1 log and consecutive native saves."""
import argparse
import hashlib
import json
from pathlib import Path


def check(ok, message):
    if not ok:
        raise ValueError(message)


def unique_pairs(items):
    result = {}
    for key, value in items:
        check(key not in result, f"duplicate key {key}")
        result[key] = value
    return result


def read(file):
    raw = file.read_bytes()
    return json.loads(raw, object_pairs_hook=unique_pairs), hashlib.sha256(raw).hexdigest()


def coins(value):
    check(value["d"] == "1", "expected whole coins")
    return int(value["n"])


def verify(directories):
    ledger, nights, chapters = {}, [], []
    totals = {name: [0, 0] for name in ("sales", "repairs", "purchases")}
    initial, balance, elapsed = None, None, 0
    for directory in directories:
        lines = (directory / "orders.log").read_text(encoding="utf-8").splitlines()
        if not nights:
            state, initial = read(directory / "game-start.json")
            check(state["day"] == 1 and state["completedNights"] == state["elapsed"] == 0,
                  "not a new campaign")
            balance = coins(state["ledger"]["balance"])
            check(not state["ledger"]["entries"], "opening entries")
        start = f"START nights={len(nights)} coins={balance} resume={int(bool(nights))}"
        check(lines[0] == start, f"unexpected opening in {directory}")
        check(lines[-1] == "PLAYER_CLOSED status=0", f"unclean process exit in {directory}")
        for line in lines:
            if not line.startswith("NIGHT "):
                continue
            row = json.loads(line[6:], object_pairs_hook=unique_pairs)
            n = len(nights) + 1
            check(n <= 100 and row["night"] == n and row["day"] == n + 1, f"sequence {n}")
            check(row["outcome"] == ("victory" if n == 100 else None), f"outcome {n}")
            check(row["movie"] == (n // 10 if n % 10 == 0 else 0), f"chapter {n}")
            if row["movie"]:
                chapters.append(row["movie"])
            check(row["micros"] > 0 and row["samples"] * 250000 >= row["micros"], f"time {n}")
            elapsed += row["micros"]
            suffix = "postgame" if n == 100 else f"night{n}"
            q, fingerprint = read(directory / f"game-{suffix}.json")
            check(q["day"] == n + 1 and q["completedNights"] == n and q["time"] == 0 and
                  round(q["elapsed"] * 1000000) == elapsed, f"dawn {n}")
            check(q["cinematicSeenAct"] == n // 10 and bool(q.get("postgame")) == (n == 100)
                  and not q.get("raid") and not q.get("result"), f"unexpected state {n}")
            entries = q["ledger"]["entries"]
            check(ledger.keys() <= entries.keys(), f"missing entries {n}")
            for key, amount in entries.items():
                value = coins(amount)
                if key in ledger:
                    check(value == ledger[key], f"changed entry {key} at {n}")
                    continue
                category = ("sales" if key.startswith("deliver:") else
                            "repairs" if key.startswith("repair:") else "purchases")
                check((category == "sales") == (value > 0), f"wrong sign {key}")
                totals[category][0] += 1
                totals[category][1] += value
                ledger[key] = value
                balance += value
            check(balance == coins(q["ledger"]["balance"]) == row["money"], f"balance {n}")
            nights.append(dict(row, sha256=fingerprint))
        check(lines[-2] == f"END nights={len(nights)}", "wrong end marker")
    check(len(nights) == 100 and chapters == list(range(1, 11)), "incomplete campaign")
    return dict(openingSha256=initial, completedNights=len(nights), elapsedMicros=elapsed,
                chapters=chapters, entries=len(ledger), totals=totals, money=balance, nights=nights)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runs", type=Path, nargs="+", help="ordered directories with orders.log and game-*.json")
    print(json.dumps(verify(parser.parse_args().runs), indent=2))
