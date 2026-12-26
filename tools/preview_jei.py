#!/usr/bin/env python3
"""Draws the recipe viewer beside the machine screens without the game, from what tests/jei.js logged.

    BDS=... tools/tests/run_bds.py jei.js; tools/preview_jei.py FONT.png [WIDTHxHEIGHT] [LANGUAGE] [NAME] -> build/preview/jei_*.png"""
import re
import sys

ARGS = sys.argv[2:]
sys.argv = [sys.argv[0], sys.argv[1], ARGS[0] if ARGS else "600x270", *ARGS[1:2]]
import preview_guide as G
from preview_ui import *

W, H = G.W, G.H
if len(ARGS) > 1:
    G.speak(ARGS[1])
CLIP = (-1e9, -1e9, 1e9, 1e9)
SHOWN = "§m§i§r"


def full(key, o, env):
    """The control with everything it is based on, and the variables of those around it filled in."""
    name, _, ref = key.partition("@")
    while ref.startswith(NSP + "."):
        b, v = DEFS[ref.split(".")[1]]
        o, ref = {**v, **o}, b
    val = lambda v: env.get(v, v) if isinstance(v, str) else [val(x) for x in v] if isinstance(v, list) and not any(isinstance(x, dict) for x in v) else v
    own = {k.split("|")[0]: val(v) for k, v in sorted(o.items(), key=lambda j: "|" not in j[0]) if k.startswith("$") and not ("|" in k and k.split("|")[0] in env)}
    env = {**env, **own}
    out = {k: val(v) for k, v in o.items() if not k.startswith("$") and k != "controls"} | {k: v for k, v in own.items() if ref.startswith("common.")}
    if "controls" in o:
        out["controls"] = [full(k, v, env) for c in o["controls"] for k, v in c.items()]
    return {f"{name}@{ref}" if ref else name: out}


def rows_of(slots):
    """(text of the tooltip, picture, amount, item)"""
    out = []
    for i, s in enumerate(slots):
        if not s:
            out.append(("", "", 0, "air"))
            continue
        name = s[2] or raw({"translate": load(f"{BP}/items/{s[0][len(MI) + 1:]}.json")["minecraft:item"]["components"]["minecraft:display_name"]["value"]} if s[0].startswith(MI + ":ui_") else {"text": s[0]})
        out.append(("\n".join([name, *map(raw, s[3])]), "", s[1], s[0].replace(MI + ":", "")))
    return out


def picture(machine, slots):
    l = resolve(f"{machine}@{NSP}.window_jei")
    size, rows = l["$size"], rows_of(slots)
    base = draw(machine, slots, back=(0, 0, 0, 0))
    canvas = Image.new("RGBA", (max(W, 280 + size[0]) * 2, H * 2), (70, 80, 70, 255))
    x, y = (W - size[0]) // 2, (H - size[1]) // 2
    flag = l["$flag"]
    if "§5§0" not in rows[flag][0]:
        canvas.alpha_composite(base.resize((base.width * 2, base.height * 2), 0), (max(0, x - 140) * 2, max(0, (y - 5) * 2)))
    out = []
    env = {k: v for k, v in l.items() if k.startswith("$")}
    parts = [f"{NSP}.{machine}_stays", f"{NSP}.j_window"] + ([] if "§5§0" in rows[flag][0] else [f"{NSP}.{machine}_beside"])
    for p in parts:
        (k, o), = full(f"x@{p}", {}, env).items()
        G.paint(k, o, x, y, *size, rows[0], rows, "", 50, CLIP, out)
    for layer, n, im, px, py, clip in sorted(out, key=lambda j: j[:2]):
        part = Image.new("RGBA", canvas.size)
        part.paste(im, (round(px), round(py)))
        a, b, c, d = (max(0, min(m, round(v * 2))) for v, m in zip(clip[:4], (canvas.width, canvas.height) * 2))
        box = Image.new("RGBA", canvas.size)
        box.paste(part.crop((a, b, c, d)), (a, b))
        canvas.alpha_composite(box)
    return canvas


if __name__ == "__main__":
    shots = {}
    for line in open(f"{ROOT}/build/bds/jei/run0.txt", encoding="utf-8"):
        m = re.search(r"PROBE SHOT (\S+) (\d+) \|(.*)\|$", line.rstrip("\n"))
        if m:
            shots.setdefault(m[1], {})[int(m[2])] = m[3]
    for n, p in shots.items():
        if len(ARGS) > 2 and not re.search(ARGS[2], n):
            continue
        picture(*json.loads("".join(p[i] for i in sorted(p)))).save(f"{ROOT}/build/preview/jei_{n}.png")
        print(n, end=" ")
