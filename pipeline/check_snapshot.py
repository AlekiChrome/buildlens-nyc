#!/usr/bin/env python3
"""Refuse to publish a snapshot that looks worse than the last good one.

Usage: check_snapshot.py PREVIOUS_META NEW_META

Exits non-zero when a source's row count drops sharply or its "as of" date
moves backwards, so a scheduled refresh keeps the live data instead of
replacing it with a partial download.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

# A count may shrink a little as the city cleans records, but not by more than this.
MAX_DROP = 0.25
CHECKED_COUNTS = ("buildings", "permitRows", "violations", "complaints", "ecb")


def load(path: str) -> dict:
    return json.loads(Path(path).read_text())


def check(prev: dict, new: dict) -> list[str]:
    problems: list[str] = []

    prev_counts = prev.get("counts", {})
    new_counts = new.get("counts", {})
    for key in CHECKED_COUNTS:
        before = prev_counts.get(key)
        after = new_counts.get(key)
        if after is None:
            if before is not None:
                problems.append(f"{key}: missing from the new snapshot")
            continue
        if not before:
            continue
        if after < before * (1 - MAX_DROP):
            problems.append(f"{key}: dropped from {before:,} to {after:,}")

    prev_as_of = prev.get("asOf", {})
    new_as_of = new.get("asOf", {})
    for source, before in prev_as_of.items():
        after = new_as_of.get(source)
        if not after:
            problems.append(f"{source}: no 'as of' date in the new snapshot")
        elif before and after < before:
            problems.append(f"{source}: 'as of' moved back from {before} to {after}")

    return problems


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("usage: check_snapshot.py PREVIOUS_META NEW_META")
    prev, new = load(sys.argv[1]), load(sys.argv[2])
    problems = check(prev, new)
    if problems:
        print("Not publishing this snapshot:")
        for problem in problems:
            print(f"  - {problem}")
        raise SystemExit(1)
    print("Snapshot looks good:", json.dumps(new.get("counts", {})))


if __name__ == "__main__":
    main()
