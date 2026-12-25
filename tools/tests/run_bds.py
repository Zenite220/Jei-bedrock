#!/usr/bin/env python3
"""Runs test suites on a Bedrock Dedicated Server, each suite on its own server instance, all at the same time.

    BDS=/path/to/bedrock-server tools/tests/run_bds.py [suite.js[:N] ...]

terrain.js runs in a normally generated world, all others in a flat one. shipped.js is no suite: it loads the packs exactly as they ship, in a world without experiments, and expects a clean log.
suite.js:2 runs the suite twice on the same world (a real server stop and start in between). The server folder is
only read; instances live in build/bds/. Exits non-zero when a test fails, a suite does not finish, or the content
log or the scripts report an error."""
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HERE, BDS, WORK = os.path.dirname(os.path.abspath(__file__)), os.path.abspath(os.environ["BDS"]), ROOT + "/build/bds"
LIMIT = int(os.environ.get("LIMIT", 100))


def nbt(d):
    def s(x):
        return struct.pack("<H", len(x.encode())) + x.encode()

    def put(k, v):
        if isinstance(v, dict):
            return b"\x0a" + s(k) + b"".join(put(a, b) for a, b in v.items()) + b"\0"
        if isinstance(v, bool):
            return b"\x01" + s(k) + bytes([v])
        return b"\x03" + s(k) + struct.pack("<i", v) if isinstance(v, int) else b"\x08" + s(k) + s(v)
    return b"\x0a\x00\x00" + b"".join(put(a, b) for a, b in d.items()) + b"\0"


def prepare(suite, port):
    d = f"{WORK}/{suite[:-3]}"
    shutil.rmtree(d, ignore_errors=True)
    os.makedirs(d + "/worlds/w")
    for f in os.listdir(BDS):
        if f not in ("worlds", "server.properties", "Dedicated_Server.txt", "config") and not f.endswith(".log"):
            os.symlink(f"{BDS}/{f}", f"{d}/{f}")
    os.makedirs(d + "/config/default")
    json.dump({"allowed_modules": ["@minecraft/server", "@minecraft/server-ui", "@minecraft/server-gametest"]}, open(d + "/config/default/permissions.json", "w"))
    open(d + "/server.properties", "w").write(
        f"server-name=t\ngamemode=creative\ndifficulty=easy\nallow-cheats=true\nmax-players=20\nonline-mode=false\nserver-port={port}\nserver-portv6={port + 1}\n"
        "enable-lan-visibility=false\nlevel-name=w\ntick-distance=4\nview-distance=8\nplayer-idle-timeout=0\ncontent-log-file-enabled=false\ncontent-log-console-output-enabled=true\n"
        "default-player-permission-level=operator\ntexturepack-required=false\n")
    level = nbt({"LevelName": "w", "StorageVersion": 10, "Generator": 1 if suite == "terrain.js" else 2, "RandomSeed": 1, "GameType": 1, "commandsEnabled": True, "SpawnX": 0, "SpawnY": 100, "SpawnZ": 0,
                 **({} if suite == "shipped.js" else {"experiments": {"gametest": True, "experiments_ever_used": True, "saved_with_toggled_experiments": True}})})
    w = d + "/worlds/w"
    open(w + "/level.dat", "wb").write(struct.pack("<ii", 10, len(level)) + level)
    open(w + "/levelname.txt", "w").write("w")
    bp, rp = w + "/behavior_packs/p", w + "/resource_packs/p"
    shutil.copytree(ROOT + "/BP", bp)
    if suite != "shipped.js":
        shutil.copytree(HERE, bp + "/scripts/tests", ignore=shutil.ignore_patterns("*.py", "__pycache__"))
        open(bp + "/scripts/main.js", "a").write(f'import "./tests/{suite}";\nimport {{ start }} from "./tests/kit.js";\nstart();\n')
        m = json.load(open(bp + "/manifest.json"))
        m["dependencies"].append({"module_name": "@minecraft/server-gametest", "version": "1.0.0-beta"})
        json.dump(m, open(bp + "/manifest.json", "w"))
    shutil.copytree(ROOT + "/RP", rp)
    for n, p in (("behavior", bp), ("resource", rp)):
        h = json.load(open(p + "/manifest.json"))["header"]
        json.dump([{"pack_id": h["uuid"], "version": h["version"]}], open(f"{w}/world_{n}_packs.json", "w"))
    return d


def start(d, n, until="PROBE END", more=0.0):
    log = f"{d}/run{n}.txt"
    read = lambda: open(log, errors="replace").read()
    with open(log, "w") as out:
        p = subprocess.Popen(["./bedrock_server"], cwd=d, stdin=subprocess.PIPE, stdout=out, stderr=out, env={**os.environ, "LD_LIBRARY_PATH": "."})
        t = time.time()
        while time.time() - t < LIMIT and p.poll() is None and until not in read():
            if re.search(r"ERROR\] \[Scripting\] Plugin .* ran with error", read()):
                time.sleep(1)                     # the scripts never started: no need to wait for the limit
                break
            time.sleep(0.25)
        time.sleep(more)
        try:
            p.stdin.write(b"stop\n")
            p.stdin.flush()
            p.wait(20)
        except (OSError, subprocess.TimeoutExpired):
            p.kill()
            p.wait()
    return read()


SHOW = r"PROBE (?!ok|END)|ERROR|\[MI\]|\[(Blocks|Item|Recipes|Json|Molang|Texture|Geometry|Entity|Components)\]"


def suite(job):
    i, spec = job
    name, _, times = spec.partition(":")
    d, out, bad, t = prepare(name, 20000 + 10 * i), [], False, time.time()
    if name == "shipped.js":
        x = start(d, 0, "Server started.", 5)
        out = [re.sub(r"^\[\S+ \S+ ", "", line)[:900] for line in x.splitlines() if re.search(r" (WARN|ERROR)\]", line)]
        bad = bool(out) or "Server started." not in x
        times = 0
    for n in range(int(times if times != "" else 1)):
        x = start(d, n)
        out += [re.sub(r"^\[\S+ \S+ ", "", line)[:900] for line in x.splitlines() if re.search(SHOW, line)]
        r = re.search(r"PROBE RESULT (\d+) of (\d+)", x)
        bad |= "PROBE END" not in x or not r or r[1] != r[2] or bool(re.search(r" ERROR\]|\[MI\]", x))
    print(f"--- {'FAIL' if bad else 'ok'} {spec} ({time.time() - t:.0f} s)\n" + "\n".join(out), flush=True)
    return bad


jobs = list(enumerate(sys.argv[1:] or ["screens.js", "extras.js", "multiblocks.js", "factory.js", "coverage.js", "controllers.js", "crafting.js", "multiplayer.js", "terrain.js", "machines.js", "recipes.js", "pipes.js", "players.js", "gear.js", "world.js", "persist.js:2", "shipped.js"]))
with ThreadPoolExecutor(max(1, min(3, (os.cpu_count() or 2) - 1))) as ex:
    sys.exit(any(list(ex.map(suite, jobs))))
