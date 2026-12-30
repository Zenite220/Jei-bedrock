#!/usr/bin/env python3
"""Load a finished .mcaddon, both packs, in a plain world without experiments or test code, and use a router from the console.

Usage: python3 -I tests/run_package.py <server> <new or old work folder> <modular_routers.mcaddon>
"""
import json
import random
import shutil
import subprocess
import sys
import time
import zipfile
from pathlib import Path

if len(sys.argv) != 4:
    sys.exit(__doc__)
server, work, addon = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
KINDS = {"data": "behavior", "resources": "resource"}
for name in ("development_behavior_packs", "development_resource_packs", "worlds"):
    shutil.rmtree(work / name, ignore_errors=True)
world = work / "worlds/test"
world.mkdir(parents=True)
for f in server.iterdir():
    if f.name not in ("worlds", "server.properties", "development_behavior_packs", "development_resource_packs", "config", "level.dat.beta") \
            and not f.name.startswith("ContentLog") and not (work / f.name).exists():
        (work / f.name).symlink_to(f.resolve())
if (server / "config").exists():
    shutil.copytree(server / "config", work / "config", dirs_exist_ok=True)
with zipfile.ZipFile(addon) as z:
    for name in [n for n in z.namelist() if n.count("/") == 1 and n.endswith("/manifest.json")]:
        folder = name.split("/")[0]
        manifest = json.loads(z.read(name))
        kind = next(KINDS[m["type"]] for m in manifest["modules"] if m["type"] in KINDS)
        for member in z.namelist():
            if member.startswith(folder + "/"):
                z.extract(member, work / f"development_{kind}_packs")
        (world / f"world_{kind}_packs.json").write_text(json.dumps([{"pack_id": manifest["header"]["uuid"], "version": manifest["header"]["version"]}]))
        print(kind, "pack", folder)
port = random.randint(20000, 29000)
(work / "server.properties").write_text(f"""server-name=package
gamemode=creative
difficulty=peaceful
allow-cheats=true
max-players=2
online-mode=false
server-port={port}
server-portv6={port + 1}
enable-lan-visibility=false
level-name=test
level-type=FLAT
texturepack-required=true
content-log-file-enabled=false
content-log-console-output-enabled=true
content-log-level=warning
""")
log = work / "package.log"
AT = "8 100 8"
COMMANDS = ["tickingarea add 0 0 0 31 0 31 t", f"setblock {AT} modularrouters:modular_router", f"setblock 8 100 7 chest",
            "summon armor_stand 3 100 3", f"replaceitem block {AT} slot.container 0 dirt 5",
            "modularrouters:config baseTickRate", "modularrouters:config baseTickRate 10", f"testforblock {AT} modularrouters:modular_router"]
with log.open("w") as out:
    p = subprocess.Popen(["./bedrock_server"], cwd=work, stdin=subprocess.PIPE, stdout=out, stderr=subprocess.STDOUT, text=True, env={"LD_LIBRARY_PATH": "."})
    try:
        end = time.time() + 30
        while "Server started" not in log.read_text(errors="replace") and time.time() < end:
            time.sleep(0.2)
        for command in COMMANDS:
            p.stdin.write(command + "\n")
            p.stdin.flush()
            time.sleep(1.5 if command.startswith("ticking") else 0.4)
        time.sleep(1.5)
        p.stdin.write("stop\n")
        p.stdin.flush()
        p.wait(15)
    finally:
        if p.poll() is None:
            p.kill()
text = log.read_text(errors="replace")
print("\n".join(line[:300] for line in text.splitlines() if any(s in line for s in ("Pack Stack", "Scripting", "ERROR", "WARN", "modularrouters", "Modular", "baseTick", "Found", "block", "Slot", "item"))))
ok = "Server started" in text and "Successfully found the block" in text and "] ERROR" not in text.replace(" ERROR]", "] ERROR")
print("RESULT", "loads and works" if ok else "PROBLEM")
sys.exit(not ok)
