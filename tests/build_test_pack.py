#!/usr/bin/env python3
"""Copy BP/ to a folder and add test modules, a test energy item and one of the test scripts.

Usage: python3 -I tests/build_test_pack.py <repo> <out> <script name>[:part] [--players]
Part 1 is the tests that can run side by side, 2 the others, so that two servers can share the work. Any other
text picks the tests with that text in their name.
--players also loads Mojang's GameTest module, for simulated players. It needs the beta script API.
"""
import json
import shutil
import sys
from pathlib import Path

repo, out = Path(sys.argv[1]), Path(sys.argv[2])
script, _, part = sys.argv[3].partition(":")
shutil.rmtree(out, ignore_errors=True)
shutil.copytree(repo / "BP", out)
shutil.copytree(repo / "tests/pack/scripts", out / "scripts/test")
(out / "scripts/test/part.js").write_text(f"export const PART = {json.dumps(part)};\n")
(out / "scripts/test_main.js").write_text(f'import "./main.js";\nimport "./test/{script}.js";\n')
m = json.loads((out / "manifest.json").read_text())
next(x for x in m["modules"] if x["type"] == "script")["entry"] = "scripts/test_main.js"
m["dependencies"] = [d for d in m["dependencies"] if "module_name" in d]  # the server has no resource pack
if "--players" in sys.argv:
    m["dependencies"] = [{"module_name": "@minecraft/server", "version": "2.13.0-beta"}, {"module_name": "@minecraft/server-ui", "version": "2.5.0-beta"},
                         {"module_name": "@minecraft/server-gametest", "version": "1.0.0-beta"}]
(out / "manifest.json").write_text(json.dumps(m, indent=1))


def item(name, tag, **extra):
    (out / f"items/test_{name}.json").write_text(json.dumps({"format_version": "1.26.70", "minecraft:item": {
        "description": {"identifier": f"modularrouters:test_{name}"},
        "components": {"minecraft:max_stack_size": 1, "minecraft:tags": {"tags": [f"modularrouters:{tag}"]}, **extra}}}))


for n in "abcdefghij":
    item(f"module_{n}", "module")
item("battery", "energy_item", **{"minecraft:durability": {"max_durability": 500}})
