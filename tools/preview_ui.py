#!/usr/bin/env python3
"""Draws machine screens without the game: walks the JSON UI of RP/ui with the slot contents logged by tests/preview.js.

    BDS=... tools/tests/run_bds.py preview.js; tools/preview_ui.py [FONT.png] -> build/preview/*.png

It knows only the few control types these files use, so it shows positions, layers and pictures, not how the game's
engine treats them. FONT is the 128x128 ascii.png of the Java game (not part of this repository)."""
import functools
import re
import sys
import unicodedata

from PIL import Image

from common import *

BP = os.path.join(ROOT, "BP")

NSP = "mi_machine"
UIF = load(f"{RP}/ui/mi/machine_screens.json")
DEFS = {k.split("@")[0]: (k.partition("@")[2], v) for k, v in UIF.items() if k != "namespace"}
ICON = {k: v["textures"] for k, v in load(f"{RP}/textures/item_texture.json")["texture_data"].items()}
LANG = dict(l.split("=", 1) for l in open(f"{RP}/texts/en_US.lang", encoding="utf-8").read().splitlines() if "=" in l)
VANILLA = {"container.inventory": "Inventory", "tile.water.name": "Water"}
SAMPLES = os.environ.get("SAMPLES", "/home/user/mojang/bedrock-samples") + "/resource_pack"          # only for the pictures of vanilla items
VANILLA_ICON = {f"minecraft:{k}": "textures/" + v for k, v in {"cobblestone": "blocks/cobblestone", "gravel": "blocks/gravel", "dirt": "blocks/dirt", "stone": "blocks/stone", "coal": "items/coal", "raw_iron": "items/raw_iron", "diamond": "items/diamond"}.items()}
FONT = Image.open(sys.argv[1]).convert("RGBA") if len(sys.argv) > 1 else None
CODES = {"c": (255, 85, 85), "7": (170, 170, 170), "e": (255, 255, 85), "f": (255, 255, 255), "j": (64, 64, 64)}
tex = lambda p: Image.open(f"{RP}/{p}.png").convert("RGBA")


def raw(o):
    if isinstance(o, str):
        return o
    if "rawtext" in o:
        return "".join(map(raw, o["rawtext"]))
    if "translate" in o:
        w = o.get("with", [])
        w = list(map(raw, w["rawtext"] if isinstance(w, dict) else w))
        n = iter(w)
        return re.sub(r"%%|%s|%(\d)", lambda m: "%" if m[0] == "%%" else next(n, "") if m[0] == "%s" else w[int(m[1]) - 1], LANG.get(o["translate"], VANILLA.get(o["translate"], o["translate"])))
    return o.get("text", "")


ACCENTS = {"\u0301": ((3, 0), (2, 1)), "\u0300": ((1, 0), (2, 1)), "\u0302": ((2, 0), (1, 1), (3, 1)), "\u0303": ((1, 0), (2, 0), (3, 1), (0, 1)), "\u0308": ((1, 0), (3, 0)), "\u0327": ((2, 7),)}
PLAIN = {"•": "*", "·": "-", "–": "-", "—": "-", "×": "x", "™": "T", "’": "'", "“": '"', "”": '"', "…": ".", "²": "2"}


@functools.lru_cache(None)
def glyph(c):
    """Picture and width of a character. The font has only ASCII, so accents are drawn on the letter; Asian letters count as 9 wide."""
    if not FONT:
        return None, 6
    base, *marks = unicodedata.normalize("NFD", PLAIN.get(c, c))
    if ord(base) > 0x2e7f:
        return FONT.crop((120, 24, 128, 32)), 9
    i = ord(base) if ord(base) < 128 else 63
    im = FONT.crop((i % 16 * 8, i // 16 * 8, i % 16 * 8 + 8, i // 16 * 8 + 8))
    wide = 4 if c == " " else (im.getbbox() or (0, 0, 5))[2] + 1
    for m in marks:
        if base == "i":
            im.putpixel((0, 0), (0, 0, 0, 0))
        for x, y in ACCENTS.get(m, ()):
            im.putpixel((max(0, x - 1) if base in "iI" else x, y), (255, 255, 255, 255))
    return im, max(wide, 4) if marks else wide


def text(out, s, x, y, w, color, align, shadow, pad):
    for line in s.split("\n"):
        run, now = [], color
        parts = re.split("(§.)", line)
        for p in parts:
            if p.startswith("§"):
                now = color if p[1] == "r" else CODES.get(p[1], now)
            else:
                run += [(c, now) for c in p]
        total = sum(glyph(c)[1] for c, _ in run)
        cx = x + {"left": 0, "right": w - total, "center": (w - total) // 2}[align]
        for c, col in run:
            im, a = glyph(c)
            if im:
                for d, q in (((1, 1), tuple(v // 4 for v in col)),) * bool(shadow) + (((0, 0), col),):
                    out.append((Image.new("RGBA", im.size, q + (255,)), im.getchannel("A"), cx + d[0], y + d[1]))
            cx += a
        y += 9 + pad


def draw(machine, slots, shapes=False, back=(60, 60, 60, 255), art=None):
    """art: a function that gives the picture of an item, where the built-in list is not enough; then without any text."""
    W = resolve(f"{machine}@{NSP}.window")
    size, jobs = W["$size"], []

    def item(i, s, x, y, layer):
        if i < len(slots) and slots[i]:
            t = slots[i][0]
            if art and not t.startswith(MI + ":ui_"):
                im = art(t, s)
                jobs.append((layer, len(jobs), [(im, im.getchannel("A"), x, y)]))
                return
            key = "mi.ui." + t[len(MI) + 4:] if t.startswith(MI + ":ui_") else None
            f = ICON.get(key) or VANILLA_ICON.get(t) or f"textures/mi/item/{short(t)}"
            im = Image.open(f"{SAMPLES}/{f}.png").convert("RGBA") if t in VANILLA_ICON and os.path.exists(f"{SAMPLES}/{f}.png") else tex(f) if os.path.exists(f"{RP}/{f}.png") else Image.new("RGBA", (16, 16), (120, 120, 120, 255))
            im = im.crop((0, 0, im.width, min(im.width, im.height))).resize((s, s), 0)
            jobs.append((layer, len(jobs), [(im, im.getchannel("A"), x, y)]))

    def name(i):
        s = slots[i]
        if not s:
            return ""
        first = s[2] or raw({"translate": load(f"{BP}/items/{s[0][len(MI) + 1:]}.json")["minecraft:item"]["components"]["minecraft:display_name"]["value"]}) if s[0].startswith(MI + ":ui_") else s[0]
        return "\n".join([first, *map(raw, s[3])])

    def walk(ctrls, x, y, layer):
        for c in ctrls:
            (k, o), = c.items()
            k, _, base = k.partition("@")
            px, py = (o.get("offset") or [0, 0])
            px, py, l, base = px + x, py + y, layer + o.get("layer", 0), base.split(".")[-1]
            i = o.get("$i", 0)
            if base in ("slot", "slot_ghost", "slot_hint"):
                item(i, 16, px + 1, py + 1, l + 1)
                if slots[i] and slots[i][1] > 1:
                    t = []
                    text(t, str(slots[i][1]), px, py + 10, 18, (255, 255, 255), "right", True, 0)
                    if art:
                        im = art(slots[i][1], 18)
                        t = [(im, im.getchannel("A"), px, py)]
                    jobs.append((l + 2, len(jobs), t))
            elif base == "pic":
                item(i, o["$s"][0], px, py, l)
            elif base == "label":
                if art:
                    continue
                t = []
                text(t, name(i), px, py, o["$s"][0], tuple(int(v * 255) for v in o["$color"]), o["$align"], o["$shadow"], o["$pad"])
                jobs.append((l, len(jobs), t))
            elif base == "zeros":
                im = tex(f"textures/ui/mi/zeros/z{slots[i][1] if slots[i] and slots[i][1] > 1 else ''}")
                jobs.append((l, len(jobs), [(im, im.getchannel("A"), px, py)]))
            elif base == "heat":
                im = tex(f"textures/ui/mi/heat/h{slots[i][1] if slots[i] and slots[i][1] > 1 else ''}")
                jobs.append((l, len(jobs), [(im, im.getchannel("A"), px, py)]))
            elif base in ("shape_open", "shape_closed"):
                if (base == "shape_open") == shapes:
                    walk(o["controls"], px, py, l)
            elif base == "shape_toggle":
                im = tex("textures/ui/mi/button/shape")
                jobs.append((l + 20, len(jobs), [(im, im.getchannel("A"), px - 24, py + 17)]))
            elif o.get("type") == "image":
                im = tex(o["texture"])
                assert list(im.size) == o["size"] or "button" in o["texture"], (o["texture"], im.size, o["size"])
                jobs.append((l, len(jobs), [(im, im.getchannel("A"), px, py)]))
            elif base.startswith("trio_"):
                n = slots[i][1] if i < len(slots) and slots[i] else 1
                im = tex(f"textures/ui/mi/trio/{base[5:]}{n if n > 1 else ''}")
                jobs.append((l + 1, len(jobs), [(im, im.getchannel("A"), px, py)]))
            elif base not in ("hint", "press", "press_one", "press_all", "tank", "locker"):
                raise KeyError(k + base)
    im = tex(W["$background"])
    jobs.append((0, 0, [(im, im.getchannel("A"), 0, 0)]))
    t = []
    if art:
        W = {**W, "$title": "", "$label_at": (0, 0)}
        LANG[""] = ""
    text(t, LANG[W["$title"]], 8, 6, 200, (64, 64, 64), "left", False, 0)
    text(t, "" if art else "Inventory", *W["$label_at"], 200, (64, 64, 64), "left", False, 0)
    jobs.append((1, 1, t))
    walk(DEFS[W["$content"].split(".")[1]][1]["controls"], 0, 0, 1)
    canvas = Image.new("RGBA", (size[0] + 200, size[1] + 10), back)
    for _, _, l in sorted(jobs, key=lambda j: j[:2]):
        for im, a, x, y in l:
            part = Image.new("RGBA", canvas.size)
            part.paste(im, (x + 140, y + 5), a)
            canvas.alpha_composite(part)
    return canvas


def resolve(ref):
    return DEFS[ref.partition("@")[0]][1]


if __name__ == "__main__":
    shots = {}
    for l in open(f"{ROOT}/build/bds/preview/run0.txt", encoding="utf-8"):
        m = re.search(r"PROBE SHOT (\S+) (\d+) \|(.*)\|$", l.rstrip("\n"))
        if m:
            shots.setdefault(m[1], {})[int(m[2])] = m[3]
    os.makedirs(f"{ROOT}/build/preview", exist_ok=True)
    for n, parts in shots.items():
        machine, slots = json.loads("".join(parts[i] for i in sorted(parts)))
        im = draw(machine, slots, "shape" in str(SHAPES := [k for c in DEFS[machine + "_content"][1]["controls"] for k in c]) and "reactor" not in n)
        im.resize((im.width * 2, im.height * 2), 0).save(f"{ROOT}/build/preview/{n}.png")
    print(len(shots), "screens in build/preview")
