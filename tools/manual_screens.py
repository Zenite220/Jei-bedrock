#!/usr/bin/env python3
"""Keeps what the machine screens held in tests/manual.js: data/manual_screens.json {name: [machine, slots]}. Run it after a change of the screens.

    BDS=... tools/tests/run_bds.py manual.js; tools/manual_screens.py"""
from common import *

shots = {}
for l in open(f"{ROOT}/build/bds/manual/run0.txt", encoding="utf-8"):
    if m := re.search(r"PROBE SHOT (\S+) (\d+) \|(.*)\|$", l.rstrip("\n")):
        shots.setdefault(m[1], {})[int(m[2])] = m[3]
dump_lines(f"{DATA}/manual_screens.json", {n: json.loads("".join(p[i] for i in sorted(p))) for n, p in sorted(shots.items())})
print(len(shots), "screens")
