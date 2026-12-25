"""Stores the Portuguese names of the items list_names.js printed. SAMPLES=/path/to/bedrock-samples"""
import json, os, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parents[2]
log = (ROOT / "build/bds/list_names/run0.txt").read_text(errors="replace")
lang = pathlib.Path(os.environ.get("SAMPLES", "/home/user/mojang/bedrock-samples")) / "resource_pack/texts/pt_BR.lang"
names = dict(l.split("\t#")[0].rstrip().split("=", 1) for l in lang.read_text(encoding="utf-8-sig").splitlines() if "=" in l and not l.startswith("#"))
keys = dict(p.split("=", 1) for l in re.findall(r"NAMES ([^;]*);", log) for p in l.split())
out = {"minecraft:" + i: names[k] for i, k in sorted(keys.items()) if k in names}
(ROOT / "data/texts/vanilla_pt_BR.json").write_text(json.dumps(out, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
print(len(out), "of", len(keys))
