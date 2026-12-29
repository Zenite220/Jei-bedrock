"""Opens a copy of the finished showcase world and walks through it (walk.js): every multiblock stays whole, every screen opens, buttons answer.

    BDS=/path/to/bedrock-server python3 tools/world/walk.py [world.mcworld]"""
import json
import os
import re
import shutil
import struct
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("PACKS", ROOT + "/build/packed")
os.environ.setdefault("LIMIT", "110")
sys.path.insert(0, ROOT + "/tools/tests")
import run_bds as B  # noqa: E402

B.WORK = ROOT + "/build/walk"
d = B.prepare("shipped.js", 47300)
w = d + "/worlds/w"
shutil.rmtree(w)
zipfile.ZipFile(sys.argv[1] if len(sys.argv) > 1 else ROOT + "/dist/Modern_Industrialization_Vitrine.mcworld").extractall(w)
flat = {"biome_id": 1, "block_layers": [{"block_name": f"minecraft:{n}", "count": c} for n, c in (("bedrock", 1), ("dirt", 2), ("grass_block", 1))], "encoding_version": 6, "structure_options": None, "world_version": "version.post_1_18"}
level = B.nbt({"LevelName": "w", "StorageVersion": 10, "Generator": 2, "RandomSeed": 0, "GameType": 1, "commandsEnabled": True, "SpawnX": 0, "SpawnY": -60, "SpawnZ": 0, "FlatWorldLayers": json.dumps(flat),
               "experiments": {"gametest": True, "experiments_ever_used": True, "saved_with_toggled_experiments": True}})
open(w + "/level.dat", "wb").write(struct.pack("<ii", 10, len(level)) + level)
bp = w + "/behavior_packs/p"
os.makedirs(bp + "/scripts/show")
shutil.copy(ROOT + "/tools/world/walk.js", bp + "/scripts/show/walk.js")
open(bp + "/scripts/main.js", "a").write('\nimport "./show/walk.js";\n')
m = json.load(open(bp + "/manifest.json"))
m["dependencies"].append({"module_name": "@minecraft/server-gametest", "version": "1.0.0-beta"})
json.dump(m, open(bp + "/manifest.json", "w"))
out = B.start(d, 0, "SHOW END", 1)
print("\n".join(x[:400] for x in out.splitlines() if re.search(r"SHOW|ERROR\] \[Scr", x)))
