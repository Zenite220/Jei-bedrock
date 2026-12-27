#!/usr/bin/env python3
"""Runs test suites on a Bedrock Dedicated Server, each suite on its own server instance, all at the same time.

    BDS=/path/to/bedrock-server tools/tests/run_bds.py [suite.js[:N] ...]

terrain.js runs in a normally generated world, all others in a flat one. shipped.js is no suite: it loads the packs exactly as they ship, in a world without experiments, and expects a clean log.
suite.js:2 runs the suite twice on the same world (a real server stop and start in between). The server folder is
only read; instances live in build/bds/. MEKANISM=/path/to/unpacked/addon (Mekanism_BP and Mekanism_RP) adds that add-on
to the world of mekanism*.js, which needs it; that add-on's own log errors do not count.
PNEUMATIC=/path/to/unpacked/addon (BP and RP) does the same for pneumatic.js and the PneumaticCraft add-on. AE2=/path/to/unpacked/addon (ABK_BP and
ABK_RP) does it for ae2*.js and Project Energistics, PIPEZ=/path/to/unpacked/addon (Pipez_BP and Pipez_RP) for pipez*.js. PORT=20000 and SLOTS=/folder let several callers
share a computer: other ports, and three servers at most between them. Exits non-zero when a test fails, a suite does not finish, or the content
log or the scripts report an error."""
import fcntl
import glob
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
PACKS = os.path.abspath(os.environ.get("PACKS", ROOT))                 # where BP and RP are: here, or as tools/package.py packs them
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
    shutil.copytree(PACKS + "/BP", bp)
    if suite != "shipped.js":
        shutil.copytree(HERE, bp + "/scripts/tests", ignore=shutil.ignore_patterns("*.py", "__pycache__"))
        open(bp + "/scripts/main.js", "a").write(f'import "./tests/{suite}";\nimport {{ start }} from "./tests/kit.js";\nstart();\n')
        m = json.load(open(bp + "/manifest.json"))
        m["dependencies"].append({"module_name": "@minecraft/server-gametest", "version": "1.0.0-beta"})
        json.dump(m, open(bp + "/manifest.json", "w"))
    shutil.copytree(PACKS + "/RP", rp)
    more = {"behavior": [], "resource": []}
    if suite.startswith("pneumatic"):
        for n, x in (("behavior", "BP"), ("resource", "RP")):
            shutil.copytree(f"{os.environ['PNEUMATIC']}/{x}", f"{w}/{n}_packs/m")
            more[n].append(f"{w}/{n}_packs/m")
    if suite.startswith("pipez"):
        for n, x in (("behavior", "BP"), ("resource", "RP")):
            shutil.copytree(f"{os.environ['PIPEZ']}/Pipez_{x}", f"{w}/{n}_packs/m")
            more[n].append(f"{w}/{n}_packs/m")
    if suite.startswith("ae2"):
        for n, x in (("behavior", "BP"), ("resource", "RP")):
            shutil.copytree(f"{os.environ['AE2']}/ABK_{x}", f"{w}/{n}_packs/m")
            more[n].append(f"{w}/{n}_packs/m")
        shutil.copy(HERE + "/ae2_probe.js", w + "/behavior_packs/m/scripts/")          # the copy for the test only
        open(w + "/behavior_packs/m/scripts/main.js", "a").write('\nimport "./ae2_probe.js";\n')
    if suite.startswith("mekanism"):
        for n, x in (("behavior", "BP"), ("resource", "RP")):
            shutil.copytree(f"{os.environ['MEKANISM']}/Mekanism_{x}", f"{w}/{n}_packs/m")
            more[n].append(f"{w}/{n}_packs/m")
        if os.path.isdir(PACKS + "/compat/Mekanism_RP"):
            shutil.copytree(PACKS + "/compat/Mekanism_RP", w + "/resource_packs/c")
            more["resource"].append(w + "/resource_packs/c")
    if os.path.isdir(bp + "/scripts/tests"):
        rs = [v for x in ("mekanism", "ae2") if suite.startswith(x) or suite == "absent.js" for f in sorted(glob.glob(f"{bp}/recipes/with_{x}/*.json")) for k, v in json.load(open(f)).items() if k != "format_version"]
        open(bp + "/scripts/tests/compat_recipes.js", "w").write(f"export const COMPAT = {json.dumps(rs)};\n")
    for n, p in (("behavior", bp), ("resource", rp)):
        hs = [json.load(open(q + "/manifest.json"))["header"] for q in [p, *more[n]]]
        json.dump([{"pack_id": h["uuid"], "version": h["version"]} for h in hs], open(f"{w}/world_{n}_packs.json", "w"))
    return d


def slot():
    """With SLOTS=/folder, at most three servers of all callers run at a time: whoever comes later waits here. -> the open lock, or None"""
    if not os.environ.get("SLOTS"):
        return None
    os.makedirs(os.environ["SLOTS"], exist_ok=True)
    while True:
        for i in range(3):
            f = open(f"{os.environ['SLOTS']}/{i}", "w")
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                return f
            except OSError:
                f.close()
        time.sleep(0.5)


def start(d, n, until="PROBE END", more=0.0):
    held = slot()
    try:
        return run(d, n, until, more)
    finally:
        if held:
            held.close()


def run(d, n, until, more):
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


def expected(name, line):
    """The game leaves out recipes that name items of an add-on that is not in the world, and says so."""
    m = re.search(r"\[Recipes\] recipes/with_(mekanism|ae2)/.*(missing or invalid, can't make the recipe|Recipe result malformed|is missing \(unknown\) ingredient)", line)
    return bool(m) and not name.startswith(m[1])


def suite(job):
    i, spec = job
    name, _, times = spec.partition(":")
    d, out, bad, t = prepare(name, int(os.environ.get("PORT", 20000)) + 10 * i), [], False, time.time()
    clean = lambda x: "\n".join(line for line in x.splitlines() if not expected(name, line))
    if name == "shipped.js":
        x = clean(start(d, 0, "Server started.", 5))
        out = [re.sub(r"^\[\S+ \S+ ", "", line)[:900] for line in x.splitlines() if re.search(r" (WARN|ERROR)\]", line)]
        bad = bool(out) or "Server started." not in x
        times = 0
    for n in range(int(times if times != "" else 1)):
        x = clean(start(d, n))
        if name.startswith(("mekanism", "ae2", "pipez")):
            x = "\n".join(line for line in x.splitlines() if "PROBE" in line or "modern_industrialization" in line or "[MI]" in line or "Scripting" in line)
        out += [re.sub(r"^\[\S+ \S+ ", "", line)[:900] for line in x.splitlines() if re.search(SHOW, line)]
        r = re.search(r"PROBE RESULT (\d+) of (\d+)", x)
        bad |= "PROBE END" not in x or not r or r[1] != r[2] or bool(re.search(r" ERROR\]|\[MI\]", x))
    print(f"--- {'FAIL' if bad else 'ok'} {spec} ({time.time() - t:.0f} s)\n" + "\n".join(out), flush=True)
    return bad


names = [n if ".js" in n else n + ".js" for n in sys.argv[1:]]                        # the name decides the world, so "terrain" has to mean terrain.js
jobs = list(enumerate(names or ["screens.js", "extras.js", "multiblocks.js", "factory.js", "coverage.js", "controllers.js", "crafting.js", "multiplayer.js", "terrain.js", "machines.js", "recipes.js", "pipes.js", "players.js", "gear.js", "world.js", "persist.js:2", "tablet.js", "guide.js", "viewer.js", "energy.js", "liquids.js", "absent.js", "single.js", "single_persist.js:2", "multi.js", "reactor.js", "multi_persist.js:2", "pipework.js", "pipefill.js", "life.js:2", "filter_persist.js:2", "storage.js", "clicks.js", "modules.js", "tools.js", "blocks.js", "blocks_more.js", "texts.js", "progression.js", "shipped.js"]))
with ThreadPoolExecutor(max(1, min(3, (os.cpu_count() or 2) - 1))) as ex:
    sys.exit(any(list(ex.map(suite, jobs))))
