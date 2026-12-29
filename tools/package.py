#!/usr/bin/env python3
"""Packs BP/ and RP/ with licence, attribution and guide into dist/Modern_Industrialization_Complete.mcaddon.

What the game never asks for stays out of the archives: pictures and texts of the Java mod that nothing here shows (they are kept in RP/,
because the checklist compares them with the jar), and the blanks in the JSON files. build/packed/ holds what was packed, for the tests
(PACKS=build/packed tools/tests/run_bds.py ...)."""
import glob
import json
import os
import re
import shutil
import zipfile

from common import ROOT, load

OUT = ROOT + "/build/packed"
# texts whose keys the scripts put together
MADE = re.compile(r"text\.modern_industrialization\.(be\.|ShapeText|ItemAuto|FluidAuto)")


def unused():
    """-> (paths in the packs nobody names, names in terrain_texture.json, names in item_texture.json, keys of texts)"""
    read = lambda f: open(f, encoding="utf-8").read()
    atlas = {k: f"{ROOT}/RP/textures/{k}_texture.json" for k in ("terrain", "item")}
    rp = {f: read(f) for f in glob.glob(f"{ROOT}/RP/**/*.json", recursive=True)}
    bp = {f: read(f) for f in glob.glob(f"{ROOT}/BP/**/*.js*", recursive=True) if "/recipes/" not in f}
    rest = "".join([*bp.values(), *(v for f, v in rp.items() if f not in atlas.values())])
    words = set(re.findall(r"[\w.:/\-]+", rest))
    names = {k: load(f)["texture_data"] for k, f in atlas.items()}
    idle = {k: {n for n in d if n not in words} for k, d in names.items()}
    shown = {p for k, d in names.items() for n, v in d.items() if n not in idle[k] for p in re.findall(r"textures/[\w/.\-]+", json.dumps(v))}
    shown |= set(re.findall(r"textures/[\w/.\-]+", rest))
    icons = read(f"{ROOT}/BP/scripts/data/icons.js")
    shown |= {f"textures/ui/mi/item/{k}" for k in re.search(r'DRAWN = "(.*?)"', icons)[1].split("|")}
    # names put together from two parts, 'textures/ui/mi/heat/h' + #count in the screens or `textures/ui/mi/x/${...}` in the scripts: everything that begins like that
    begun = tuple({f"RP/{p}" for p in re.findall(r"""(textures/[\w/.\-]*)(?:'\s*\+|"\s*\+|\$\{)""", rest) if p.count("/") > 2})
    files = [os.path.relpath(f, ROOT) for d in ("ui/mi", "mi") for f in glob.glob(f"{ROOT}/RP/textures/{d}/**/*.png", recursive=True)]
    # the pictures of fluids and goals are named by the scripts: textures/ui/mi/fluid/${...}, textures/ui/mi/panel/goal_${...}
    out = {f for f in files if f[3:-4] not in shown and not f.startswith(("RP/textures/ui/mi/fluid/", "RP/textures/ui/mi/panel/goal_", *begun))}
    keys = {l.split("=", 1)[0] for l in read(f"{ROOT}/RP/texts/en_US.lang").splitlines() if "=" in l}
    ours = {k for k in keys if k.startswith(("text.", "item_tooltip.", "key.")) and not MADE.match(k) and k not in words and k.split("modern_industrialization.")[-1] not in words}
    return out, idle["terrain"], idle["item"], ours


def slim(src, to, gone=((), (), (), ())):
    files, terrain, items, keys = gone
    for d, _, names in os.walk(f"{ROOT}/{src}"):
        for f in names:
            full = os.path.join(d, f)
            rel = os.path.relpath(full, ROOT)
            if rel in files:
                continue
            new = f"{to}/{os.path.relpath(full, f'{ROOT}/{src}')}"
            os.makedirs(os.path.dirname(new), exist_ok=True)
            if f.endswith(".json"):
                o = load(full)
                for name, less in (("terrain_texture.json", terrain), ("item_texture.json", items)):
                    if f == name:
                        o["texture_data"] = {k: v for k, v in o["texture_data"].items() if k not in less}
                with open(new, "w", encoding="utf-8") as g:
                    json.dump(o, g, ensure_ascii=False, separators=(",", ":"))
            elif f.endswith(".lang") and keys:
                with open(full, encoding="utf-8") as g, open(new, "w", encoding="utf-8", newline="\n") as h:
                    h.writelines(l for l in g if l.split("=", 1)[0] not in keys)
            else:
                shutil.copyfile(full, new)


shutil.rmtree(OUT, ignore_errors=True)
gone = unused()
print("left out because nothing uses it:", len(gone[0]), "pictures,", len(gone[1]) + len(gone[2]), "names of textures,", len(gone[3]), "texts")
slim("BP", OUT + "/BP")
slim("RP", OUT + "/RP", gone)
asked = "".join(open(f, encoding="utf-8").read() for f in glob.glob(OUT + "/?P/**/*.js*", recursive=True) if "/recipes/" not in f)
lost = [p for p in set(re.findall(r"textures/[\w/.\-]+", asked)) if os.path.exists(f"{ROOT}/RP/{p}.png") and not os.path.exists(f"{OUT}/RP/{p}.png")]
assert not lost, lost[:9]
# every picture the packed files name is in the pack or in the game; one that is missing shows as a purple and black square
GAME = os.environ.get("SAMPLES", "/home/user/mojang/bedrock-samples") + "/resource_pack"
begins = set(re.findall(r"""'(textures/[\w/.\-]+)'\s*\+""", asked))
names = {p.rstrip(".") for p in re.findall(r"textures/[\w/.\-]+", asked)} - begins
names |= {f"textures/ui/mi/button/{h}" for h in re.findall(r'"\$hover(?:\|default)?":"(\w+)"', asked)}
stands = lambda p: any(glob.glob(f"{r}/{glob.escape(p)}{e}") for r in (f"{OUT}/RP", GAME) for e in ("", ".png", ".tga", ".json", ".jpg"))
if os.path.isdir(GAME):
    lost = sorted(p for p in names if not p.endswith(("/", "_")) and not stands(p))
    assert not lost, ("not in the pack and not in the game", lost[:20])
for b in sorted(begins):
    n = [len(glob.glob(f"{r}/{glob.escape(b)}*.png")) for r in (f"{ROOT}/RP", f"{OUT}/RP")]
    assert n[0] == n[1] > 0, (b, n)
print(len(names), "names of pictures and", len(begins), "beginnings of names checked")
os.makedirs(ROOT + "/dist", exist_ok=True)
STAMP = (2026, 1, 1, 0, 0, 0)                          # fixed, so the same files always give the same archive


def add(z, path, name):
    info = zipfile.ZipInfo(name, STAMP)
    info.compress_type, info.external_attr = zipfile.ZIP_DEFLATED, 0o644 << 16
    with open(path, "rb") as f:
        z.writestr(info, f.read(), compresslevel=9)


def pack(name, folders, kind="mcaddon"):
    out = f"{ROOT}/dist/{name}.{kind}"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for src, to in folders.items():
            for d, dirs, files in os.walk(f"{OUT}/{src}"):
                dirs.sort()
                for f in sorted(files):
                    full = os.path.join(d, f)
                    add(z, full, to + os.path.relpath(full, f"{OUT}/{src}").replace(os.sep, "/"))
            for f in ("LICENSE", "NOTICE.md"):
                add(z, f"{ROOT}/{f}", to + f)
    print(out, os.path.getsize(out), "bytes, version", ".".join(map(str, load(f"{ROOT}/{next(iter(folders))}/manifest.json")["header"]["version"])))


pack("Modern_Industrialization_Complete", {"BP": "MI_BP/", "RP": "MI_RP/"})
