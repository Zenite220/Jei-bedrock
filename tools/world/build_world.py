#!/usr/bin/env python3
"""Makes the showcase world: flat, with every machine, multiblock, block and item of the add-on, and the packs inside.

    BDS=/path/to/bedrock-server tools/world/build_world.py -> dist/Modern_Industrialization_Vitrine.mcworld

A server builds it with builder.js, which the finished world does not contain; then the world is opened once more with the plain packs and
checked by check.js in a copy. Run tools/package.py first."""
import glob
import json
import os
import re
import shutil
import struct
import sys
import time
import uuid
import zipfile

os.environ.setdefault("PACKS", os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))) + "/build/packed")
os.environ.setdefault("LIMIT", "400")
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE) + "/tests")
import run_bds as B

NAME, PORT = "Modern Industrialization", int(os.environ.get("PORT", 47000))
B.WORK = B.ROOT + "/build/world"


def own_packs():
    """The packs inside the world get ids of their own: beside an older version of the add-on that is installed on the device, the game could take that one instead."""
    to = B.ROOT + "/build/world_packs"
    shutil.rmtree(to, ignore_errors=True)
    shutil.copytree(B.PACKS, to)
    ids, new = {}, lambda u: ids.setdefault(u, str(uuid.uuid5(uuid.NAMESPACE_URL, "showcase/" + u)))
    for x in ("BP", "RP"):
        m = json.load(open(f"{to}/{x}/manifest.json"))
        for o in (m["header"], *m["modules"], *(q for q in m.get("dependencies", []) if "uuid" in q)):
            o["uuid"] = new(o["uuid"])
        json.dump(m, open(f"{to}/{x}/manifest.json", "w"))
        for f in glob.glob(f"{to}/{x}/texts/*.lang"):
            t = open(f, encoding="utf-8").read()
            open(f, "w", encoding="utf-8", newline="\n").write(re.sub(r"(?m)^pack\.name=.*$", lambda q: q[0].rstrip() + " (mapa)", t))
    return to


B.PACKS = own_packs()


def with_script(d, name):
    bp = d + "/worlds/w/behavior_packs/p"
    os.makedirs(bp + "/scripts/show", exist_ok=True)
    shutil.copy(f"{HERE}/{name}", bp + "/scripts/show/")
    open(bp + "/scripts/main.js", "a").write(f'\nimport "./show/{name}";\n')


def plain(d):
    bp = d + "/worlds/w/behavior_packs/p"
    shutil.rmtree(bp)
    shutil.copytree(B.PACKS + "/BP", bp)


def lines(x):
    out = [re.sub(r"^\[\S+ \S+ ", "", l)[:600] for l in x.splitlines() if not re.search(r"\[(Recipes|Item|Blocks)\]", l) and re.search(r"SHOW| ERROR\]|\[MI\]", l) and not B.expected("shipped", l)]
    print("\n".join(l for l in out if "SHOW MAP" not in l), flush=True)
    return any(re.search(r"SHOW (ERROR|BROKEN|IDLE|WRONG)| ERROR\]|\[MI\]", l) for l in out) or "SHOW END" not in x


d = B.prepare("shipped.js", PORT)                        # no experiments
w = d + "/worlds/w"
level = B.nbt({"LevelName": NAME, "StorageVersion": 10, "Generator": 2, "RandomSeed": 1, "GameType": 1, "commandsEnabled": True, "SpawnX": 0, "SpawnY": -60, "SpawnZ": 0,
               "FlatWorldLayers": json.dumps({"biome_id": 1, "block_layers": [{"block_name": "minecraft:" + n, "count": c} for n, c in (("bedrock", 1), ("dirt", 2), ("grass_block", 1))], "encoding_version": 6, "structure_options": None, "world_version": "version.post_1_18"})})
open(w + "/level.dat", "wb").write(struct.pack("<ii", 10, len(level)) + level)
open(w + "/levelname.txt", "w").write(NAME)
with_script(d, "builder.js")
bad = lines(B.start(d, 0, "SHOW END", 3))
plain(d)
open(w + "/levelname.txt", "w").write(NAME)
out = B.ROOT + "/dist/Modern_Industrialization_Vitrine.mcworld"
if os.path.exists(out):
    os.remove(out)
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for root, _, files in os.walk(w):
        for f in sorted(files):
            p = os.path.join(root, f)
            if f != "LOCK":
                z.write(p, os.path.relpath(p, w))
print(os.path.getsize(out), "bytes")
# ---- as a player gets it: unpacked into a new folder, looked at by another script
shutil.rmtree(w)
with zipfile.ZipFile(out) as z:
    z.extractall(w)
with_script(d, "check.js")
bad |= lines(B.start(d, 1, "SHOW END", 1))
sys.exit("something is wrong" if bad else None)
