#!/usr/bin/env python3
"""Draws the recipe viewer beside the machine screens without the game, from what tests/jei.js logged.

    BDS=... tools/tests/run_bds.py jei.js; tools/preview_jei.py FONT.png [WIDTHxHEIGHT] [LANGUAGE] [NAME] [TYPED] -> build/preview/jei_*.png

TYPED: what stands in the text field."""
import re
import sys

ARGS = sys.argv[2:]
sys.argv = [sys.argv[0], sys.argv[1], ARGS[0] if ARGS else "600x270", *ARGS[1:2]]
import jei_layout
import preview_guide as G
from preview_ui import *

W, H = G.W, G.H
if len(ARGS) > 1:
    G.speak(ARGS[1])
CLIP = (-1e9, -1e9, 1e9, 1e9)
SHOWN = "§m§i§r"
TYPED = ARGS[3] if len(ARGS) > 3 else ""


def true(e, text):
    """Is the expression of a binding true for the slot with this text? As the game works it out: strings are taken from each other, compared and joined."""
    for a, b in (("(not (", "NOT(("),):
        e = e.replace(a, b)
    toks, at = re.findall(r"'[^']*'|#\w+|NOT|and|or|[()=\-]", e), 0

    def value():
        nonlocal at
        t = toks[at]; at += 1
        if t in ("(", "NOT"):
            if t == "NOT":
                assert toks[at] == "("
                at += 1
                v = not value()
            else:
                v = value()
            while toks[at] != ")":
                op = toks[at]; at += 1
                w = value()
                v = v.replace(w, "", 1) if op == "-" and w else v if op == "-" else v == w if op == "=" else (v and w) if op == "and" else (v or w)
            at += 1
            return v
        return t[1:-1] if t[0] == "'" else TYPED if t == "#typed" else text
    return value()


def seen(o, row, title):
    return o.get("ignored") is not True and all(true(b["source_property_name"], row[0]) for b in o.get("bindings", []) if isinstance(b, dict) and b.get("target_property_name") == "#visible" and b.get("source_control_name") != "mi_jei_state")


G.seen = seen


def full(key, o, env):
    """The control with everything it is based on, and the variables of those around it filled in."""
    name, _, ref = key.partition("@")
    while ref.startswith(NSP + "."):
        b, v = DEFS[ref.split(".")[1]]
        o, ref = {**v, **o}, b
    if o.get("factory", {}).get("control_name", "").startswith(NSP + "."):       # made on demand (lazy in common.py): drawn when its test is true
        o = {**{k: v for k, v in o.items() if k != "factory"}, "type": "panel", "controls": [{f"made@{o['factory']['control_name']}": {}}]}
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
    l = resolve(f"{machine}@{NSP}.window")
    size, rows = l["$size"], rows_of(slots)
    base = draw(machine, slots, back=(0, 0, 0, 0))
    canvas = Image.new("RGBA", (W * 2, H * 2), (70, 80, 70, 255))
    x, y = (W - size[0]) // 2 + l["$shift"][0], (H - size[1]) // 2 + l["$shift"][1]
    if "§5§0" not in rows[jei_layout.fixed("flag")][0]:
        part = Image.new("RGBA", canvas.size)
        part.paste(base.resize((base.width * 2, base.height * 2), 0), ((x - 140) * 2, (y - 5) * 2))
        canvas.alpha_composite(part)
    out, env = [], {k: v for k, v in l.items() if k.startswith("$")}
    for p, *at in ((f"{NSP}.j_window", x, y, *size), (f"{NSP}.j_side", 0, 0, W, H), (l["$saved"], 0, 0, W, H)):
        (k, o), = full(f"x@{p}", {}, env).items()
        G.paint(k, o, *at, rows[0], rows, "", 50 if "window" in p else 90, CLIP, out)
    side = resolve("j_side@x")
    field = next(v for c in side["controls"] for k, v in c.items() if k.startswith("field@"))
    fx, fy, (fw, fh) = W - 1 - side["size"][0], (H - side["size"][1]) / 2 + field["offset"][1], field["size"]
    out += [(95, len(out), Image.new("RGBA", (fw * 2, fh * 2), (160, 160, 160, 255)), fx * 2, fy * 2, CLIP), (96, len(out) + 1, Image.new("RGBA", (fw * 2 - 4, fh * 2 - 4), (0, 0, 0, 255)), fx * 2 + 2, fy * 2 + 2, CLIP)]
    if TYPED:
        BOX = [W - 1 - side["size"][0], (H - side["size"][1]) / 2 + side["size"][1] - 13]
        for c in TYPED:
            im, a = glyph(c)
            out.append((200, len(out), im.resize((16, 16), 0), (BOX[0] + 3) * 2, BOX[1] * 2, CLIP))
            BOX[0] += a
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
