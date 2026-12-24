#!/usr/bin/env python3
"""Run a test pack on a Bedrock Dedicated Server and print its report.

Usage: python3 -I tests/run_server.py <server folder> <work folder> <pack folder> [options]
  --client FILE      also run a Node.js script against the server; it gets the port and the log file as arguments
  --experiments      turn on "Beta APIs" (needed only for simulated players)
  --keep             keep the world of the last run, for tests across a restart
  --max SECONDS      give up after this long (default 80)
The server comes from https://www.minecraft.net/en-us/download/server/bedrock and is covered by Mojang's EULA.
"""
import argparse
import json
import os
import random
import shutil
import signal
import struct
import subprocess
import sys
import time
from pathlib import Path

a = argparse.ArgumentParser()
a.add_argument("server", type=Path)
a.add_argument("work", type=Path)
a.add_argument("pack", type=Path)
a.add_argument("--client")
a.add_argument("--experiments", action="store_true")
a.add_argument("--keep", action="store_true")
a.add_argument("--max", type=float, default=80)
o = a.parse_args()
OWN = {"worlds", "server.properties", "development_behavior_packs", "valid_known_packs.json"}
SETTINGS = {"online-mode": "false", "allow-list": "false", "allow-cheats": "true", "gamemode": "survival", "level-name": "test",
            "difficulty": "peaceful", "content-log-console-output-enabled": "true", "default-player-permission-level": "operator",
            "enable-lan-visibility": "false", "view-distance": "6", "max-threads": "2"}


def boot(folder, port):
    lines = []
    for line in (o.server / "server.properties").read_text().splitlines():
        key = line.split("=")[0].lstrip("# ")
        if key not in SETTINGS and key not in ("server-port", "server-portv6"):
            lines.append(line)
    lines += [f"{k}={v}" for k, v in {**SETTINGS, "server-port": port}.items()]
    (folder / "server.properties").write_text("\n".join(lines) + "\n")
    log = folder / "out.log"
    log.unlink(missing_ok=True)
    return log, subprocess.Popen(["./bedrock_server"], cwd=folder, stdin=subprocess.PIPE, stdout=log.open("w"),
                                 stderr=subprocess.STDOUT, env={**os.environ, "LD_LIBRARY_PATH": "."})


def stop(p):
    try:
        p.stdin.write(b"stop\n")
        p.stdin.flush()
        p.wait(10)
    except (BrokenPipeError, subprocess.TimeoutExpired):
        p.kill()


def until(test, seconds):
    end = time.time() + seconds
    while time.time() < end:
        if test():
            return True
        time.sleep(0.1)
    return False


def with_beta_apis(level):
    data = level.read_bytes()
    version, _ = struct.unpack("<II", data[:8])
    data = data[8:]
    for key in (b"experiments_ever_used", b"saved_with_toggled_experiments"):
        tag = b"\x01" + struct.pack("<H", len(key)) + key
        i = data.index(tag) + len(tag)
        data = data[:i] + b"\x01" + data[i + 1:]
    tag = b"\x0a\x0b\x00experiments"
    i = data.index(tag) + len(tag)
    data = data[:i] + b"\x01\x08\x00gametest\x01" + data[i:]
    return struct.pack("<II", version, len(data)) + data


o.work.mkdir(parents=True, exist_ok=True)
for f in o.server.iterdir():
    if f.name not in OWN and not f.name.startswith("ContentLog") and not (o.work / f.name).exists():
        (o.work / f.name).symlink_to(f.resolve())
world = o.work / "worlds/test"
header = json.loads((o.pack / "manifest.json").read_text())["header"]
shutil.rmtree(o.work / "development_behavior_packs", ignore_errors=True)
shutil.copytree(o.pack, o.work / "development_behavior_packs/pack")
if not o.keep:
    shutil.rmtree(world, ignore_errors=True)
    world.mkdir(parents=True)
    if o.experiments:
        base = o.server / "level.dat.beta"
        if not base.exists():  # let the server make a world once, then switch the experiment on
            log, p = boot(o.work, random.randint(20000, 29000))
            until(lambda: "Server started" in log.read_text(errors="replace"), 30)
            stop(p)
            base.write_bytes(with_beta_apis(world / "level.dat"))
            shutil.rmtree(world)
            world.mkdir()
        shutil.copy(base, world / "level.dat")
    (world / "world_behavior_packs.json").write_text(json.dumps([{"pack_id": header["uuid"], "version": header["version"]}]))

port = random.randint(20000, 29000)
started = time.time()
log, p = boot(o.work, port)
read = lambda: log.read_text(errors="replace")
client = None
try:
    if o.client:
        until(lambda: "@@ READY" in read() or p.poll() is not None, 25)
        client = subprocess.Popen(["node", o.client, str(port), str(log)])
    done = until(lambda: ("@@ DONE" in read() and (not client or client.poll() is not None)) or p.poll() is not None
                 or "was not found and was ignored" in read() or (client and client.poll()), o.max - (time.time() - started))
    if client and client.poll() is None:
        client.send_signal(signal.SIGTERM)
finally:
    stop(p)
text = read()
bad = 0
for line in text.splitlines():
    if any(s in line for s in ("Content logging", "NO LOG FILE", "Profiler config")) or not line.strip():
        continue
    if "@@" in line:
        line = line[line.index("@@") + 3:]
        if line not in ("READY", "DONE") and not line.startswith("REPLY"):
            print(line)
        bad += line.startswith("FAIL")
    elif "ERROR" in line or "WARN" in line or "was not found" in line:
        if "expected by the test" not in line:
            bad += "ERROR" in line or "was not found" in line
            print("LOG", line[line.index("]") + 2:][:700])
if not done:
    print("The test did not finish.")
print(f"{time.time() - started:.0f} s")
sys.exit(1 if bad or not done or (client and client.returncode) else 0)
