#!/usr/bin/env python3
"""Draws the recipe viewer on the screens of the game (RP/ui/mi/jei.json) without the game, and checks it.

    tools/preview_screen.py FONT.png SCREEN WIDTHxHEIGHT [page=N] [item=NAME] [typed=TEXT] [hover=NAME] [touch] [hidden] -> build/preview/screen_<...>.png
    tools/preview_screen.py FONT.png check          every item on every page, every recipe and the search, by the rules of the bindings

SCREEN: chest or inventory, drawn as plain boxes of the right size. It follows sizes, stacks, bindings and layers as they are documented;
how the game's engine treats them it cannot show."""
import sys

ARGS = sys.argv[2:]
sys.argv = sys.argv[:2]
from preview_ui import *

UI = {k.split("@")[0]: (k.partition("@")[2], v) for k, v in load(f"{RP}/ui/mi/jei.json").items() if k != "namespace"}
TOP = load(f"{RP}/ui/ui_common.json")["screen_panel"]
PT = dict(l.split("=", 1) for l in open(f"{RP}/texts/pt_BR.lang", encoding="utf-8").read().splitlines() if "=" in l)
STATE = {"page": 0, "item": 0, "typed": "", "hover": 0, "touch": False, "shown": True, "beside": False}
CONTENT = [326, 166]


def value(e, bag):
    """The expression of a binding: strings are taken from each other, compared and joined; toggles are true or false."""
    toks, at = re.findall(r"'[^']*'|[#$]\w+|not|and|or|[()=\-]", e), 0

    def one():
        nonlocal at
        t = toks[at]
        at += 1
        if t == "(":
            v = one()
            while toks[at] != ")":
                op = toks[at]
                at += 1
                w = one()
                v = (v.replace(w, "") if w else v) if op == "-" else v == w if op == "=" else (v and w) if op == "and" else (v or w)
            at += 1
            return v
        if t == "not":
            return not one()
        return t[1:-1] if t[0] == "'" else bag[t]
    r = one()
    assert at == len(toks), e
    return r


def toggle(name):
    if name == "mi_v_none":
        return STATE["item"] == 0
    if name == "mi_v_show":
        return STATE["shown"]
    if m := re.fullmatch(r"mi_v_p(\d+)", name):
        return STATE["page"] == int(m[1])
    m = re.fullmatch(r"mi_v_i(\d+)", name)
    return STATE["item"] == int(m[1])


def visible(o):
    env = {"$pocket_screen": STATE["touch"], "$mi_jei_beside": STATE["beside"], "$mi_jei": True}
    ig = o.get("ignored")
    if isinstance(ig, str) and value(ig, env) or ig is True or o.get("visible") is False:
        return False
    bag = dict(o.get("property_bag", {}))
    for b in o.get("bindings", []):
        if b["binding_type"] != "view":
            continue
        s = b.get("source_control_name")
        if s == "mi_v_typed":
            v = STATE["typed"]
        elif s:
            v = value(b["source_property_name"], {"#toggle_state": toggle(s)})
        else:
            v = value(b["source_property_name"], bag)
        bag[b["target_property_name"]] = v
    return bag.get("#visible", True)


def full(k, o, env):
    name, _, ref = k.partition("@")
    while ref.startswith("mi_jei."):
        b, v = UI[ref[7:]]
        o, ref = {**v, **o}, b
    env = {**env, **{q.split("|")[0]: v for q, v in o.items() if q.startswith("$")}}
    put = lambda v: env.get(v, v) if isinstance(v, str) and v.startswith("$") else v
    o = {q: (put(v) if q not in ("controls", "bindings") else v) for q, v in o.items() if not q.startswith("$")}
    return name, ref, o, env


def kids(k, o, ref, env):
    if ref == "common.toggle":
        n = env["$toggle_group_forced_index"] if "$toggle_group_forced_index" in env else -1
        hot = STATE["hover"] and k == f"mi_v_i{STATE['hover']}"
        on = toggle(k) if k.startswith("mi_v_") else False
        want = o[("" if on else "un") + "checked" + ("_hover" if hot else "") + "_control"]
        return [c for c in o["controls"] if list(c)[0] == want]
    return o.get("controls", [])


def length(v, whole, content):
    if isinstance(v, (int, float)):
        return v
    if v == "default":
        return content()
    m = re.fullmatch(r"([\d.]+)%(c?)(?: ([+-]) ([\d.]+)px)?", v)
    return float(m[1]) / 100 * (content() if m[2] else whole) + (0 if not m[4] else float(m[4]) * (1 if m[3] == "+" else -1))


def say(t):
    return PT.get(t, t)


def size(k0, o0, w, h, env0):
    k, ref, o, env = full(k0, o0, env0)
    t = o.get("type")
    s = o.get("size", ["default", "default"] if t == "label" else ["100%", "100%"])
    if t == "label":
        wide = sum(glyph(c)[1] for c in say(o["text"]))
        return length(s[0], w, lambda: wide), 9

    def inner(axis):
        got = [size(q, v, w, h, env)[axis] for c in kids(k, o, ref, env) for q, v in c.items() if visible(full(q, v, env)[2])]
        return (sum if t == "stack_panel" and (axis == 1) == (o.get("orientation") == "vertical") else max)(got or [0])
    return length(s[0], w, lambda: inner(0)), length(s[1], h, lambda: inner(1))


def paint(k0, o0, x, y, w, h, env0, layer, clip, out):
    k, ref, o, env = full(k0, o0, env0)
    if ref == "common.text_edit_box":
        o = {**o, "controls": [{f"b@{env['$text_background_default']}": {}}, {"t": {"type": "label", "text": STATE["typed"], "color": [1, 1, 1], "shadow": True, "layer": 1, "size": ["100% - 6px", "default"], "text_alignment": "left"}}]}
    if ref == "$screen_content":
        cw, ch = CONTENT if not STATE["touch"] else (w - 40, h - 30)
        out.append((layer, len(out), "content", Image.new("RGBA", (round(cw * 2), round(ch * 2)), (198, 198, 198, 255)), x + (w - cw) / 2, y + (h - ch) / 2, cw, ch, clip))
        return
    if not visible(o):
        return
    sw, sh = size(k0, o0, w, h, env0)
    af = o.get("anchor_from", "center")
    assert {"anchor_from", "anchor_to"} & set(o) != {"anchor_from"}, k
    at = o.get("anchor_to", "center")
    fx, fy = (lambda a: (0 if "left" in a else 1 if "right" in a else .5, 0 if "top" in a else 1 if "bottom" in a else .5))(af)
    tx, ty = (lambda a: (0 if "left" in a else 1 if "right" in a else .5, 0 if "top" in a else 1 if "bottom" in a else .5))(at)
    ox, oy = (length(v, q, None) for v, q in zip(o.get("offset", [0, 0]), (w, h)))
    # as my own files use it: anchor_from is the point of the parent, anchor_to that of the control
    x, y, layer = x + w * fx - sw * tx + ox, y + h * fy - sh * ty + oy, layer + o.get("layer", 0)
    t = o.get("type")
    if ref == "common.scrolling_panel":
        paint(f"s@{env['$scrolling_content']}", {}, x, y, sw - 7, sh, env, layer, (x, y, x + sw, y + sh), out)
        return
    if t == "image":
        q = (max(1, round(sw * 2)), max(1, round(sh * 2)))
        if o["texture"].endswith("white_background"):
            im = Image.new("RGBA", q, tuple(round(c * 255) for c in o.get("color", [1, 1, 1])) + (round(o.get("alpha", 1) * 255),))
        else:
            im = Image.open(next(f"{RP}/{o['texture']}{e}" for e in (".png", ".tga") if os.path.exists(f"{RP}/{o['texture']}{e}"))).convert("RGBA")
            if n := o.get("nineslice_size"):
                big, (a, b) = Image.new("RGBA", q, im.getpixel((im.width // 2, im.height // 2))), im.size
                for i in range(n):
                    big.paste(im.getpixel((i, b // 2)), (i * 2, i * 2, q[0] - i * 2, q[1] - i * 2))
                big.paste(im.getpixel((a // 2, b // 2)), (n * 2, n * 2, q[0] - n * 2, q[1] - n * 2))
                im = big
            else:
                if "/r/" in o["texture"]:
                    assert list(im.size) == o["size"], o["texture"]
                im = im.resize(q, 0)
        out.append((layer, len(out), k, im, x, y, sw, sh, clip))
    if t == "label":
        parts = []
        text(parts, say(o["text"]), 0, 0, round(sw), tuple(round(c * 255) for c in o["color"]), o.get("text_alignment", "center"), o.get("shadow"), 0)
        im = Image.new("RGBA", (round(sw) + 2, 11))
        for g, a, px, py in parts:
            im.paste(g, (px, py), a)
        out.append((layer, len(out), "label", im.resize((im.width * 2, im.height * 2), 0), x, y, sw, sh, clip))
    if o.get("clips_children"):
        clip = (max(x, clip[0]), max(y, clip[1]), min(x + sw, clip[2]), min(y + sh, clip[3]))
    cx, cy = x, y
    list_ = [(q, v) for c in kids(k, o, ref, env) for q, v in c.items() if visible(full(q, v, env)[2])]
    across = t == "stack_panel" and o.get("orientation") != "vertical"
    fill = sw - sum(size(q, v, sw, sh, env)[0] for q, v in list_ if v.get("size", [0])[0] != "fill") if across else 0
    for q, v in list_:
        if t == "stack_panel":
            if v.get("size", [0])[0] == "fill":
                v = {**v, "size": [fill, v["size"][1]]}
            a, b = size(q, v, sw, sh, env)
            paint(q, v, cx, cy, a if across else sw, sh if across else b, env, layer, clip, out)
            cx, cy = cx + a * across, cy + b * (not across)
        else:
            paint(q, v, x, y, sw, sh, env, layer, clip, out)


def scene(w, h):
    out = []
    for c in TOP["controls"]:
        for k, v in c.items():
            if k.startswith("mi_jei_screen"):
                paint(k, v, 0, 0, w, h, {}, 1, (-1e9, -1e9, 1e9, 1e9), out)
    return out


ITEM = {}                                              # number -> (picture, key of the name)
for c in UI["list"][1]["controls"][1]["rows"]["controls"]:
    for col in c.values():
        for g in col["controls"]:
            for p in g.values():
                for i in p["controls"]:
                    for k, v in i.items():
                        ITEM[v["$toggle_group_forced_index"]] = (v["$p"], v["$n"])
FIND = {v[1].split(":")[1].split(".")[0]: k for k, v in ITEM.items()}


def check():
    bad, n = [], len(ITEM)
    if sorted(ITEM) != list(range(1, n + 1)):
        bad.append("numbers")
    seen_ = []
    for page in range(len(UI["screen"][1]["controls"][0]["states"]["controls"]) - 1):
        STATE.update(page=page, item=0, typed="")
        l = [j for j in scene(480, 270) if j[2] == "i" and j[6] == 16]
        got = [j for j in l if j[8][1] - 1 <= j[5] and j[5] + 16 <= j[8][3] + 1]
        if len(got) != len(l) or len(l) != min(60, n - page * 60):
            bad.append((page, len(l), len(got)))
        seen_ += [im for *_, im in [(j[3].tobytes(),) for j in sorted(got, key=lambda j: (j[5], j[4]))]]
        if any(j[4] < 480 - 110 or j[4] + 16 > 480 for j in got):
            bad.append((page, "outside"))
        if not any(j[2] == "content" for j in scene(480, 270)):
            bad.append((page, "content hidden"))
    want = [Image.open(f"{RP}/{ITEM[i][0]}.png").convert("RGBA").resize((32, 32), 0).tobytes() for i in range(1, n + 1)]
    if seen_ != want:
        bad.append("order of the list")
    strips = {list(c)[0]: list(c.values())[0] for c in UI["strips"][1]["controls"]}
    for i in range(0, n + 1):                          # exactly one picture for an item, and the screen below only without one
        STATE.update(page=0, item=i)
        on_ = [k for k, v in strips.items() if visible(v)]
        if on_ != ([f"s{i}"] if i else []) or visible(UI["under"][1]) != (i == 0) or visible(UI["window"][1]) != (i > 0):
            bad.append((i, on_))
    STATE.update(item=0)
    for t in ("bronze", "Engrenagem", "engrenagem", "oleo", "ação", "zzzz"):
        STATE.update(typed=t)
        l = [j for j in scene(480, 270) if j[2] == "i" and j[6] == 16]
        cells = {(j[4], j[5]) for j in l}
        if (not l) != (t in ("zzzz",)) and t != "ação" or len(cells) != len(l):
            bad.append((t, len(l)))
        print(t, len(l), end="; ")
    STATE.update(typed="")
    print("\n" + ("wrong: " + str(bad[:10]) if bad else f"right: {n} items"))
    return not bad


def main():
    screen, sizes, *rest = ARGS
    w, h = map(int, sizes.split("x"))
    global CONTENT
    CONTENT = [326, 166] if screen == "inventory" else [176, 166]
    STATE["beside"] = screen == "inventory"
    for r in rest:
        k, _, v = r.partition("=")
        if k == "page":
            STATE["page"] = int(v) - 1
        elif k in ("item", "hover"):
            STATE[k] = FIND[v]
        elif k == "typed":
            STATE[k] = v
        elif k == "touch":
            STATE["touch"] = True
        elif k == "hidden":
            STATE["shown"] = False
    out = scene(w, h)
    canvas = Image.new("RGBA", (w * 2, h * 2), (72, 84, 72, 255))
    canvas.alpha_composite(Image.new("RGBA", canvas.size, (0, 0, 0, 100)))
    for _, _, _, im, x, y, sw, sh, c in sorted(out, key=lambda j: j[:2]):
        part = Image.new("RGBA", canvas.size)
        part.paste(im, (round(x * 2), round(y * 2)))
        a = [max(0, min(m, round(v * 2))) for v, m in zip(c, (canvas.width, canvas.height) * 2)]
        box = Image.new("RGBA", canvas.size)
        box.paste(part.crop(a), a[:2])
        canvas.alpha_composite(box)
    name = "_".join([screen, sizes, *(re.sub(r"\W", "-", r) for r in rest)])
    os.makedirs(f"{ROOT}/build/preview", exist_ok=True)
    canvas.save(f"{ROOT}/build/preview/screen_{name}.png")
    print(name)


if __name__ == "__main__":
    if ARGS[0] == "check":
        sys.exit(not check())
    main()
