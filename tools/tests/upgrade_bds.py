#!/usr/bin/env python3
"""upgrade_bds.py OLD_BP OLD_RP: builds a world with older packs, then opens it with the current ones (tests/upgrade.js)."""
import os
import re
import shutil
import sys

old = [os.path.abspath(p) for p in sys.argv[1:3]]
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "run_bds.py")).read().split("\njobs = ")[0]
exec(compile(src, os.path.join(os.path.dirname(os.path.abspath(__file__)), "run_bds.py"), "exec"))

new = prepare("upgrade.js", 20100)
w = new + "/worlds/w"
packs = {f"{w}/behavior_packs/p": old[0], f"{w}/resource_packs/p": old[1]}
for p, o in packs.items():
    shutil.move(p, new + "/new_" + p.split("/")[-2])
    shutil.copytree(o, p)
bp = f"{w}/behavior_packs/p"
shutil.copytree(HERE, bp + "/scripts/tests", ignore=shutil.ignore_patterns("*.py", "__pycache__"))
open(bp + "/scripts/main.js", "a").write('import "./tests/upgrade.js";\nimport { start } from "./tests/kit.js";\nstart();\n')
m = json.load(open(bp + "/manifest.json"))
m["dependencies"].append({"module_name": "@minecraft/server-gametest", "version": "1.0.0-beta"})
json.dump(m, open(bp + "/manifest.json", "w"))


def lists():
    for n, p in zip(("behavior", "resource"), packs):
        h = json.load(open(p + "/manifest.json"))["header"]
        json.dump([{"pack_id": h["uuid"], "version": h["version"]}], open(f"{w}/world_{n}_packs.json", "w"))


lists()
bad = False
for n in range(2):
    x = start(new, n)
    print(f"--- run {n}\n" + "\n".join(l[:400] for l in x.splitlines() if re.search(SHOW + "|PROBE ok", l)))
    bad |= "FAIL" in x or "PROBE END" not in x
    if n and re.search(r"passed, 0 checks", x):
        print("FAIL nothing was checked: the first run left no world of the old release")
        bad = True
    for p in packs:
        if n == 0:
            shutil.rmtree(p)
            shutil.move(new + "/new_" + p.split("/")[-2], p)
    lists()
sys.exit(bad)
