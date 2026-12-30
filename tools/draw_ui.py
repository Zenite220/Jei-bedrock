#!/usr/bin/env python3
"""Draws the manual and the "?" help from the real JSON UI files, and checks that each help text fits its screen.

Usage: python3 -I tools/draw_ui.py <repo root> <vanilla resource pack> <output dir> [language, default pt_BR]

It knows only the few control types these screens use, and Minecraft's letter widths. It is a drawing, not the game.
"""
import json
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT, VANILLA, OUT = (Path(p) for p in sys.argv[1:4])
LANG = sys.argv[4] if len(sys.argv) > 4 else "pt_BR"
Z = 3
TEXT = dict(line.split("=", 1) for line in (ROOT / f"RP/texts/{LANG}.lang").read_text(encoding="utf-8").split("\n") if "=" in line)
UI = {}
for name in ("router", "forms", "manual"):
    d = json.loads((ROOT / f"RP/ui/modularrouters/{name}.json").read_text(encoding="utf-8"))
    UI.update({f"{d['namespace']}.{k.split('@')[0]}": v for k, v in d.items() if k != "namespace"})
NARROW = {**dict.fromkeys("i!.,:;|'í", 2), **dict.fromkeys("l`", 3), **dict.fromkeys("tI []\"", 4), **dict.fromkeys("fk(){}<>*", 5), " ": 4}
COLOURS = {"1": (0, 0, 170), "4": (170, 0, 0), "9": (85, 85, 255), "2": (0, 170, 0)}
font = {}


def width(s):
    return sum(NARROW.get(c, 6 if ord(c) < 0x2000 else 9) for c in re.sub("§.", "", s))


def wrap(text, w):
    out = []
    for line in text.replace("\\n", "\n").split("\n"):
        cur = ""
        for word in line.split(" "):
            if cur and width(f"{cur} {word}") > w:
                out.append(cur)
                cur = word
            else:
                cur = f"{cur} {word}" if cur else word
        out.append(cur)
    return out


def tex(p):
    for r in (ROOT / "RP", VANILLA):
        if (r / f"{p}.png").exists():
            im = Image.open(r / f"{p}.png").convert("RGBA")
            j = r / f"{p}.json"
            n = json.loads(j.read_text())["nineslice_size"] if j.exists() else 0
            return im, max(n) if isinstance(n, list) else n
    raise SystemExit(f"no texture {p}")


def nine(im, n, w, h):
    if not n:
        return im.resize((max(1, w), max(1, h)), Image.NEAREST)
    r, (W, H) = Image.new("RGBA", (w, h)), im.size
    s = n * Z
    for x, cw, u, uw in ((0, s, 0, n), (s, w - 2 * s, n, W - 2 * n), (w - s, s, W - n, n)):
        for y, ch, v, vh in ((0, s, 0, n), (s, h - 2 * s, n, H - 2 * n), (h - s, s, H - n, n)):
            if min(cw, ch, uw, vh) > 0:
                r.paste(im.crop((u, v, u + uw, v + vh)).resize((cw, ch), Image.NEAREST), (x, y))
    return r


def resolve(key, d):
    if "@" in key and key.split("@")[1].startswith("modularrouters"):
        return {**UI[key.split("@")[1]], **d}
    return d


def kids(d):
    for c in d.get("controls", []):
        ((k, v),) = c.items()
        yield k, resolve(k, v)


def length(v, parent, content):
    if isinstance(v, (int, float)):
        return v
    total = 0
    for sign, n, unit in re.findall(r"([+-]?)\s*([\d.]+)(%c|%|px)?", v):
        n = float(n) * (-1 if sign == "-" else 1)
        total += content() * n / 100 if unit == "%c" else parent * n / 100 if unit == "%" else n
    return total


def size(d, pw, ph):
    s = d.get("size", ["100%", "100%"])
    if d.get("type") == "label":
        k = d.get("font_scale_factor", 1)
        text = TEXT.get(d["text"], d["text"])
        w = length(s[0], pw, lambda: 0) if s[0] != "default" else width(text) * k
        return w, len(wrap(text, w / k)) * 10 * k if s[1] == "default" else length(s[1], ph, lambda: 0)
    w = length(s[0], pw, lambda: max((size(c, pw, ph)[0] for _, c in kids(d)), default=0))
    add = sum if d.get("type") == "stack_panel" else lambda x: max(x, default=0)
    return w, length(s[1], ph, lambda: add([size(c, w, ph)[1] for _, c in kids(d)]))


def anchor(a):
    return (0 if "left" in a else 1 if "right" in a else .5), (0 if "top" in a else 1 if "bottom" in a else .5)


def draw(im, key, d, x, y, pw, ph, on):
    """on: the toggles that are switched on"""
    for b in d.get("bindings", []):
        if b.get("source_control_name") and b["source_control_name"] not in on:
            return
    w, h = size(d, pw, ph)
    (fx, fy), (tx, ty) = anchor(d.get("anchor_from", "center")), anchor(d.get("anchor_to", "center"))
    ox, oy = d.get("offset", [0, 0])
    x, y = x + pw * fx - w * tx + ox, y + ph * fy - h * ty + oy
    box = lambda: (round(x * Z), round(y * Z), max(1, round(w * Z)), max(1, round(h * Z)))
    t = d.get("type")
    if t == "image":
        X, Y, W, H = box()
        picture_, n = tex(d["texture"])
        if "uv" in d:
            (u, v), (uw, vh) = d["uv"], d["uv_size"]
            picture_ = picture_.crop((u, v, u + uw, v + vh))
        im.alpha_composite(nine(picture_, n, W, H), (X, Y))
    elif t == "custom":
        X, Y, W, H = box()
        ImageDraw.Draw(im).rectangle((X, Y, X + W, Y + H), fill="#7799aa")
    elif t == "label":
        k = d.get("font_scale_factor", 1)
        f = font.setdefault(k, ImageFont.truetype("LiberationSans-Regular.ttf", 8.6 * k * Z))
        base = tuple(round(c * 255) for c in d["color"])
        for i, line in enumerate(wrap(TEXT.get(d["text"], d["text"]), w / k)):
            cx, colour = x + ((w - width(line) * k) / 2 if d.get("text_alignment") == "center" else 0), base
            for part in re.split("(§.)", line):
                if part[:1] == "§":
                    colour = COLOURS.get(part[1], base)
                    continue
                for c in part:
                    ImageDraw.Draw(im).text((cx * Z, (y + i * 10 * k) * Z), c, font=f, fill=colour)
                    cx += width(c) * k
    elif key.endswith("@common.toggle"):
        state = "$checked_control" if key.split("@")[0] in on else "$unchecked_control"
        if d[state].startswith("modularrouters"):
            draw(im, "", UI[d[state]], x, y, w, h, on)
    elif key.endswith("@common.scrolling_panel"):
        X, Y, W, H = box()
        page = UI[d["$scrolling_content"]]
        full = Image.new("RGBA", im.size)
        draw(full, "", page, x, y, w, h, on)
        im.alpha_composite(full.crop((X, Y, X + W, Y + H)), (X, Y))
    elif key.endswith("@common.close_button"):
        ImageDraw.Draw(im).text(((x + w - 0) * Z, y * Z), "X", font=font.setdefault(1, ImageFont.truetype("LiberationSans-Regular.ttf", 8.6 * Z)), fill="white")
    cy = y
    order = list(kids(d)) if t == "stack_panel" else sorted(kids(d), key=lambda c: c[1].get("layer", 0))
    for k, c in order:
        if t == "stack_panel":
            c = {**c, "anchor_from": "top_left", "anchor_to": "top_left"}
            draw(im, k, c, x, cy, w, h, on)
            cy += size(c, w, h)[1]
        else:
            draw(im, k, c, x, y, w, h, on)


def picture(d, w, h, on, name, under=None):
    im = Image.new("RGBA", ((w + 60) * Z, (h + 12) * Z), (60, 80, 60, 255))
    if under:
        im.alpha_composite(tex(under)[0].resize((w * Z, h * Z), Image.NEAREST), (30 * Z, 6 * Z))
    draw(im, "", {**d, "anchor_from": "top_left", "anchor_to": "top_left"}, 30, 6, w, h, on)
    im.convert("RGB").save(OUT / f"{name}.png")


OUT.mkdir(parents=True, exist_ok=True)
bad = 0
manual = UI["modularrouters_manual.manual"]
for page in ("what", "first", "screen", "sender_2", "tag"):
    picture(manual, 300, 206, {f"mr_page_{page}"}, f"manual_{page}")
for key, d in UI.items():
    if not re.fullmatch(r"modularrouters_(router\.gui|forms\.\w+_screen(_content)?)", key):
        continue
    if key.endswith("_content"):
        d = d["controls"][0]["gui"]
    helps = {k: v for k, v in kids(d) if k in ("tab", "help")}
    if not helps:
        continue
    w, h = d["size"]
    screen = next(k for k, _ in kids(helps["tab"]) if "_open" in k).split("_open")[0].removeprefix("mr_help_")
    body = dict(kids(helps["help"]))["body"]
    used = body["offset"][1] + size(body, w, h)[1]
    print(f"{screen}: {used:.0f} of {helps['help']['size'][1]}")
    bad += used > helps["help"]["size"][1] - 8  # room for letters that turn out wider in the game
    under = {"router": "router", "bulk_item_filter": "bulkitemfilter", "module": "module/sender_module_1"}.get(screen, screen.replace("_", ""))
    if screen != "sync_upgrade":
        for on in ((), (f"mr_help_{screen}_open",)):
            only = {"type": "panel", "size": [w, h], "controls": [{k: v} for k, v in helps.items()]}
            picture(only, w, h, set(on), f"help_{screen}{'_open' if on else ''}", f"textures/modularrouters/gui/{under}")
print("too long" if bad else "every help text fits")
sys.exit(bool(bad))
