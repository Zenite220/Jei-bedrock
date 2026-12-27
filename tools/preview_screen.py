#!/usr/bin/env python3
"""Draws the recipe viewer on the screens of the game (RP/ui/mi/jei.json) without the game, and checks it.

    tools/preview_screen.py FONT.png SCREEN WIDTHxHEIGHT [page=N] [item=NAME] [machine=NAME[:PAGE]] [typed=TEXT] [hover=NAME] [look=NAME] [touch] [hidden] -> build/preview/screen_<...>.png
    tools/preview_screen.py FONT.png check          every item on every page, every recipe and the search, by the rules of the bindings

Of all toggles of a group only the one that was tapped is on, as in the game: none goes on because another with its number does.

SCREEN: chest or inventory, drawn as plain boxes of the right size. It follows sizes, stacks, bindings and layers as they are documented;
how the game's engine treats them it cannot show."""
import sys

ARGS = sys.argv[2:]
sys.argv = sys.argv[:2]
from preview_ui import *

UI = {k.split("@")[0]: (k.partition("@")[2], v) for k, v in load(f"{RP}/ui/mi/jei.json").items() if k != "namespace"}
TOP = {"controls": [{"mi_jei_screen@mi_jei.screen": {}}]}
PT = dict(l.split("=", 1) for l in open(f"{RP}/texts/pt_BR.lang", encoding="utf-8").read().splitlines() if "=" in l)
STATE = {"turn": "", "tap": "mi_v_none", "typed": "", "hover": 0, "look": "", "touch": False, "shown": True, "beside": False}
GAME = dict(l.split("=", 1) for l in open(os.environ.get("SAMPLES", "/home/user/mojang/bedrock-samples") + "/resource_pack/texts/pt_BR.lang", encoding="utf-8-sig").read().splitlines() if "=" in l)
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
    return STATE["shown"] if name == "mi_v_show" else name in (STATE["turn"], STATE["tap"])


def visible(o):
    env = {"$pocket_screen": STATE["touch"], "$mi_jei_beside": STATE["beside"]}
    ig = o.get("ignored")
    if isinstance(ig, str) and value(ig, env) or ig is True or o.get("visible") is False:
        return False
    return bag_of(o).get("#visible", True)


IDLE = {}


def bag_of(o):
    """What the bindings of a control come to. Most ask toggles that are all off: that answer is kept."""
    bs = o.get("bindings", [])
    asks = [b["source_control_name"] for b in bs if "source_control_name" in b]
    if asks and "mi_v_typed" not in asks and not any(map(toggle, asks)):
        k = json.dumps(bs)
        if k not in IDLE:
            IDLE[k] = work(o, bs)
        return IDLE[k]
    return work(o, bs)


def work(o, bs):
    bag = dict(o.get("property_bag", {}))
    for b in bs:
        if b["binding_type"] != "view":
            continue
        s = b.get("source_control_name")
        if s == "mi_v_typed":
            v = STATE["typed"]
        elif s:
            v = toggle(s) if b["source_property_name"] == "#toggle_state" else value(b["source_property_name"], {"#toggle_state": toggle(s)})
        else:
            v = value(b["source_property_name"], bag)
        bag[b["target_property_name"]] = v
    return bag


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
    if o.get("type") == "button":
        return o["controls"] if STATE["look"] and env.get("$n", "").split(":")[-1].split(".")[0 if ":" in env.get("$n", "") else 1] == STATE["look"] else []
    return o.get("controls", [])


def length(v, whole, content):
    if isinstance(v, (int, float)):
        return v
    if v == "default":
        return content()
    m = re.fullmatch(r"([\d.]+)%(c?)(?: ([+-]) ([\d.]+)px)?", v)
    return float(m[1]) / 100 * (content() if m[2] else whole) + (0 if not m[4] else float(m[4]) * (1 if m[3] == "+" else -1))


def say(t):
    return PT.get(t, GAME.get(t, t)).split("\t")[0]


def lines_of(t, wide):
    """A label as wide as its text, broken where it gets wider than allowed."""
    out = [""]
    for w in t.split(" "):
        if out[-1] and sum(glyph(c)[1] for c in out[-1] + " " + w) > wide:
            out.append(w)
        else:
            out[-1] = (out[-1] + " " + w).strip()
    return out


def size(k0, o0, w, h, env0):
    k, ref, o, env = full(k0, o0, env0)
    t = o.get("type")
    s = o.get("size", ["default", "default"] if t == "label" else ["100%", "100%"])
    if t == "label":
        l = lines_of(say(o["text"]), o.get("max_size", [1e9])[0])
        return length(s[0], w, lambda: max(sum(glyph(c)[1] for c in q) for q in l)), length(s[1], h, lambda: 10 * len(l) - 1)

    def inner(axis):
        got = [size(q, v, w, h, env)[axis] for c in kids(k, o, ref, env) for q, v in c.items() if visible(full(q, v, env)[2])]
        return (sum if t == "stack_panel" and (axis == 1) == (o.get("orientation") == "vertical") else max)(got or [0])
    return length(s[0], w, lambda: inner(0)), length(s[1], h, lambda: inner(1))


def paint(k0, o0, x, y, w, h, env0, layer, clip, out):
    k, ref, o, env = full(k0, o0, env0)
    if ref == "common.text_edit_box":
        o = {**o, "controls": [{f"b@{env['$text_background_default']}": {}}, {"t": {"type": "label", "text": STATE["typed"], "color": [1, 1, 1], "shadow": True, "layer": 1, "size": ["100% - 6px", "default"], "text_alignment": "left"}}]}
    if ref == "$mi_under":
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
        parts, small = [], o.get("font_scale_factor", 1)
        for n, q in enumerate(lines_of(say(o["text"]), o.get("max_size", [1e9])[0])):
            text(parts, q, 0, 10 * n, round(sw / small), tuple(round(c * 255) for c in o["color"]), o.get("text_alignment", "center"), o.get("shadow"), 0)
        im = Image.new("RGBA", (round(sw / small) + 2, round(sh) + 2))
        for g, a, px, py in parts:
            im.paste(g, (px, py), a)
        out.append((layer, len(out), "label", im.resize((round(im.width * 2 * small), round(im.height * 2 * small)), 0 if small == 1 else 1), x, y, sw, sh, clip))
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
    say_ = lambda *x: bad.append(x)
    if sorted(ITEM) != list(range(1, n + 1)):
        say_("numbers")
    on_ = lambda o: visible(full("x", o, {})[2])
    strips = {k: v for c in UI["strips"][1]["controls"] for k, v in c.items() if k != "room"}
    heads = {k: v for c in UI["window"][1]["controls"][0]["window"]["controls"] if "heads" in c for d in c["heads"]["controls"] for k, v in d.items()}
    pages = -(-n // 60)
    want = [Image.open(f"{RP}/{ITEM[i][0]}.png").convert("RGBA").resize((32, 32), 0).tobytes() for i in range(1, n + 1)]
    icons = lambda: [j for j in scene(480, 270) if j[2] == "i" and j[6] == 16]
    for way, order in (("next", [("", 0)] + [(f"mi_v_n{p}", (p + 1) % pages) for p in range(pages)]), ("back", [(f"mi_v_b{p}", (p - 1) % pages) for p in range(pages)])):
        for name, page in order:                       # by tapping the arrows, all the way round
            STATE.update(turn=name, tap="mi_v_none", typed="")
            l = icons()
            got = [j for j in l if j[8][1] - 1 <= j[5] and j[5] + 16 <= j[8][3] + 1 and 370 <= j[4] <= 464]
            if len(got) != len(l) or [j[3].tobytes() for j in sorted(got, key=lambda j: (j[5], j[4]))] != want[page * 60:page * 60 + 60]:
                say_(way, name, page, len(l), len(got))
            if sum(j[2] == "label" and j[7] == 9 and j[5] < 60 for j in scene(480, 270)) != 1 or not any(j[2] == "content" for j in scene(480, 270)):
                say_(way, name, "number or content")
    STATE.update(turn="")

    def opened():
        return [k for k, v in strips.items() if on_(v)], [k for k, v in heads.items() if on_(v)], on_(UI["under"][1]), on_(UI["window"][1])
    for tap in ("mi_v_none", "mi_v_close"):
        STATE.update(tap=tap)
        if opened() != ([], [], True, False):
            say_(tap, opened())
    leads, found = [], {}                              # every machine in every recipe, and all arrows of its pages
    for i in range(1, n + 1):
        STATE.update(tap=f"mi_v_i{i}")
        if opened() != ([f"s{i}"], [], False, True):
            say_(i, opened())
        for c in strips[f"s{i}"].get("controls", []):
            for k, v in c.items():
                if k.startswith("mi_v_c"):
                    leads.append((k.split("@")[0], re.match(r"mi_v_c\d+_(.*)@", k)[1]))
    count = {}
    for k in heads:
        m = re.fullmatch(r"h(.*)_(\d+)", k)
        count[m[1]] = max(count.get(m[1], 0), int(m[2]) + 1)
    taps = [(k, c, 0) for k, c in leads] + [(f"mi_v_f{c}_{p}", c, (p + 1) % m) for c, m in count.items() if m > 1 for p in range(m)] + [(f"mi_v_r{c}_{p}", c, (p - 1) % m) for c, m in count.items() if m > 1 for p in range(m)]
    sheets = {k: v for k, v in strips.items() if k[0] == "c"}
    for tap, c, p in taps:
        STATE.update(tap=tap)
        if [k for k, v in sheets.items() if on_(v)] != [f"c{c}_{p}"] or [k for k, v in heads.items() if on_(v)] != [f"h{c}_{p}"] or on_(UI["under"][1]) or not on_(UI["window"][1]) or on_(strips["s1"]):
            say_(tap, c, p)
    STATE.update(tap="mi_v_none")
    for t in ("bronze", "Engrenagem", "engrenagem", "oleo", "ação", "zzzz"):
        STATE.update(typed=t)
        l = icons()
        if (not l) != (t in ("zzzz",)) and t != "ação" or len({(j[4], j[5]) for j in l}) != len(l):
            say_(t, len(l))
        print(t, len(l), end="; ")
    STATE.update(typed="")
    print("\n" + (f"wrong, {len(bad)}: " + str(bad[:6]) if bad else f"right: {n} items, {len(leads)} machines in recipes, {len(taps) - len(leads)} arrows"))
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
            STATE["turn"] = f"mi_v_n{int(v) - 2}" if v != "1" else ""
        elif k == "item":
            STATE["tap"] = f"mi_v_i{FIND[v]}"
        elif k == "machine":
            c, _, p = v.partition(":")
            STATE["tap"] = f"mi_v_f{c}_{int(p) - 2}" if int(p or 1) > 1 else f"mi_v_c0_{c}"
        elif k == "look":
            STATE["look"] = v
        elif k == "hover":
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
