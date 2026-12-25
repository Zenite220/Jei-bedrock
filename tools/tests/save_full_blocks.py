"""Stores what list_full_blocks.js printed."""
import json, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parents[2]
log = (ROOT / "build/bds/list_full_blocks/run0.txt").read_text(errors="replace")
ids = sorted({i for line in re.findall(r"FULL ([^;]*);", log) for i in line.split()})
(ROOT / "data/full_blocks.json").write_text(json.dumps(ids, indent=0) + "\n")
print(len(ids), "blocks")
