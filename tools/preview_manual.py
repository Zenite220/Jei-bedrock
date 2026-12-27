#!/usr/bin/env python3
"""Draws the manual of the pause menu without the game: walks RP/ui/pause_screen.json with the toggles set to one page.

    tools/preview_manual.py FONT.png PAGES(regex) [WIDTHxHEIGHT] [LANGUAGE] [SECOND ...] -> build/preview/manual_<page>[_<second>].png
    tools/preview_manual.py FONT.png check [LANGUAGE ...]     does every name, title and caption fit where it is? On many screens.

SECOND is the time on the clock of the structures. Like preview_ui.py it shows positions and pictures, not how the game's engine treats them."""
import functools
import sys

ARGS = sys.argv[2:]
sys.argv = [*sys.argv[:2]]
from preview_guide import *

UI = load(f"{RP}/ui/pause_screen.json")
UI = {k.split("@")[0]: (k.partition("@")[2], v) for k, v in UI.items() if k != "namespace"}
PAGES = [k[5:-2] for k in LANG if re.fullmatch(r"mi\.m\..+\.t", k)]
CATS = {}                                              # page number -> chapter
for c in range(99):
    for row in UI.get(f"mi_m_list_{c}", ("", {}))[1].get("controls", []):
        for k in row:
            if m := re.fullmatch(r"r(\d+)", k):
                CATS[int(m[1])] = c
NAMES = {}
for i in CATS:
    text = next(c for c in UI[f"mi_m_text_{i}"][1]["controls"] if "title" in c)["title"]["text"]
    NAMES[i] = text[5:-2]


def res(k, o):
    """A control with everything of its templates, and the variables put in."""
    base, env = k.partition("@")[2], {q: x for q, x in o.items() if q.startswith("$")}
    while base.startswith("pause.") and base[6:] in UI:
        b, v = UI[base[6:]]
        env = {**{q: x for q, x in v.items() if q.startswith("$")}, **env}
        o = {**v, **o}
        base = b
    o = opened(o)
    return base, fill({q: x for q, x in o.items() if not q.startswith("$")}, env) if env else o, env


def measure(v, w, h, own, content):
    """A length: a number, or a sum of parts in %, %x, %y, %c and px."""
    if isinstance(v, (int, float)):
        return v
    if v == "default":
        return content()
    total = 0
    for sign, n, unit in re.findall(r"([+-]?) ?([\d.]+)(%[xyc]?|px)", v):
        n = float(n) * (-1 if sign == "-" else 1)
        total += n if unit == "px" else n / 100 * {"%": own, "%x": w[0], "%y": w[1], "%c": 0}.get(unit, 0) if unit != "%c" else n / 100 * content()
    return total


def anim(ref, t):
    """The value of an animation at second t."""
    name = ref[7:]
    first = name
    while True:
        a = UI[name][1]
        if t <= a["duration"]:
            q = t / a["duration"]
            q = 1 - (1 - q) ** 3 if a["easing"] == "out_cubic" else q
            mix = lambda u, v: u + (v - u) * q
            return mix(a["from"], a["to"]) if a["anim_type"] == "alpha" else [mix(u, v) for u, v in zip(a["from"], a["to"])]
        t -= a["duration"]
        name = a["next"][7:]
        assert name != first or t > 0


def on(o, state):
    for b in o.get("bindings", []):
        if "source_control_name" in b and (b["source_control_name"] in state) == b["source_property_name"].startswith("(not"):
            return False
    return True


def extent(o, w, h, state, axis_only=None):
    """Size of a control in a parent of w x h."""
    t, s = o.get("type"), o.get("size", ["default", "default"] if o.get("type") == "label" else ["100%", "100%"])
    # x may depend on y (%y) and the other way round
    k = o.get("font_scale_factor", 1)
    txt = LANG.get(o["text"], o["text"]) if t == "label" else ""

    def inner(axis, ww):
        got = [extent(q, ww, h, state)[axis] for c in o.get("controls", []) for ck, co in c.items() for _, q, _ in (res(ck, co),) if on(q, state)]
        return (sum if t == "stack_panel" and (axis == 1) == (o.get("orientation") != "horizontal") else max)(got or [0])
    dep = isinstance(s[0], str) and "%y" in s[0]
    m = o.get("max_size", [1e9, 1e9])
    lim = lambda v, i: 1e9 if v == 1e9 else measure(v, (w, h), h, (w, h)[i], None)
    if dep:                                            # width from the height
        hh = min(measure(s[1], (0, 0), h, h, lambda: 0), lim(m[1], 1))
        ww = min(measure(s[0], (0, hh), h, w, None), lim(m[0], 0))
        return ww, hh
    low = o.get("min_size", [0, 0])
    ww = min(max(low[0], measure(s[0], (0, 0), h, w, lambda: max(sum(glyph(c)[1] for c, _, b in l) for l in words(txt, 1e9, 1)) * k if t == "label" else inner(0, w))), lim(m[0], 0))
    hh = min(measure(s[1], (ww, 0), h, h, lambda: len(words(txt, ww, k)) * 9 * k if t == "label" else inner(1, ww)), lim(m[1], 1))
    return ww, hh


def show(k, o, x, y, w, h, state, t, alpha, layer, clip, out, given=None):
    base, o, env = res(k, o)
    if not on(o, state):
        return
    sw, sh = given or extent(o, w, h, state)
    name = k.split("@")[0]
    if base == "common.toggle":
        want = "checked" if name in state else "unchecked"
        o = {**o, "controls": [{q.replace("$look", env["$look"]): {**v, "$bg": env[v["$bg"]]}} for c in o["controls"] for q, v in c.items() if q.split("@")[0] == want]}
    af = o.get("anchor_from", "center")
    ax, ay = 0 if "left" in af else 1 if "right" in af else .5, 0 if "top" in af else 1 if "bottom" in af else .5
    off = o.get("offset", [0, 0])
    off = anim(off, t) if isinstance(off, str) else [measure(v, (sw, sh), h, q, None) if isinstance(v, str) and not v.startswith("-") else -measure(v[1:], (sw, sh), h, q, None) if isinstance(v, str) else v for v, q in zip(off, (w, h))]
    a = o.get("alpha", 1)
    alpha = alpha * (anim(a, t) if isinstance(a, str) else a) if o.get("type") in ("image", "label") else alpha
    x, y, layer = x + (w - sw) * ax + off[0], y + (h - sh) * ay + off[1], layer + o.get("layer", 0)
    kind = o.get("type")
    if base == "common.scrolling_panel":
        show(f"x@{env['$scrolling_content']}", {}, x, y, sw - 7, sh, state, t, alpha, layer, (x, y, x + sw - 7, y + sh), out)
        return
    if kind == "image" and alpha > .01:
        out.append((layer, len(out), "image", (o["texture"], tuple(o.get("uv", ())), tuple(o.get("uv_size", ())), tuple(o.get("color", (1, 1, 1))), o.get("keep_ratio", True)), x, y, sw, sh, alpha, clip))
    if kind == "label" and alpha > .01:
        out.append((layer, len(out), "label", (LANG.get(o["text"], o["text"]), tuple(o["color"]), o.get("font_scale_factor", 1), o.get("text_alignment", "left")), x, y, sw, sh, alpha, clip))
    at, l = 0, [(ck, co) for c in o.get("controls", []) for ck, co in c.items()]
    if kind == "stack_panel":
        flat = o.get("orientation") == "horizontal"
        q = [(ck, co, *res(ck, co)[1:2]) for ck, co in l]
        q = [j for j in q if on(j[2], state)]
        sizes = [None if flat and j[2].get("size", [0])[0] == "fill" else extent(j[2], sw, sh, state) for j in q]
        rest = sw - sum(s[0] for s in sizes if s)
        for (ck, co, r), s in zip(q, sizes):
            s = s or (rest, sh)
            show(ck, co, *((x + at, y, s[0], sh) if flat else (x, y + at, sw, s[1])), state, t, alpha, layer, clip, out, s)
            at += s[0 if flat else 1]
        return
    for ck, co in l:
        show(ck, co, x, y, sw, sh, state, t, alpha, layer, clip, out)


def page(i, w, h, t=0):
    out = []
    top = UI["pause_screen_content"][1]["modifications"][0]["value"]
    for c in top:
        for k, o in c.items():
            show(k, o, 0, 0, w, h, {"mi_m_open", f"mi_m_cat_{CATS[i]}", f"mi_m_ent_{i}"}, t, 1, 0, (0, 0, w, h), out)
    return sorted(out, key=lambda j: j[:2])


@functools.lru_cache(600)
def picture(f):
    return Image.open(next(p for d in (RP, SAMPLES) for e in (".png", ".tga") if os.path.exists(p := f"{d}/{f}{e}"))).convert("RGBA")


def render(out, w, h, z):
    img = Image.new("RGBA", (round(w * z), round(h * z)), (70, 110, 70, 255))
    for _, _, kind, o, x, y, sw, sh, alpha, clip in out:
        c = tuple(round(v * z) for v in clip)
        X0, Y0 = max(0, c[0], int(x * z) - 2), max(0, c[1], int(y * z) - 2)
        X1, Y1 = min(img.width, c[2], int((x + sw) * z) + 4), min(img.height, c[3], int((y + sh) * z) + 4)
        if X1 <= X0 or Y1 <= Y0:
            continue
        part = Image.new("RGBA", (X1 - X0, Y1 - Y0))
        if kind == "image":
            size_ = (max(1, round((x + sw) * z) - round(x * z)), max(1, round((y + sh) * z) - round(y * z)))
            if o[0].endswith("white_background"):
                im = Image.new("RGBA", size_, tuple(round(v * 255) for v in o[3]) + (255,))
            else:
                im = picture(o[0])
                if o[1]:
                    im = im.crop((*o[1], o[1][0] + o[2][0], o[1][1] + o[2][1]))
                im = im.resize(size_, Image.Resampling.BILINEAR)
            part.paste(im, (round(x * z) - X0, round(y * z) - Y0))
        else:
            text_, col, k, align = o
            for n, line in enumerate(words(text_, sw, k)):
                while line and line[-1][0] == " ":
                    line = line[:-1]
                total = sum((glyph(c_)[1] + b) * k for c_, _, b in line)
                cx, cy = x + {"center": (sw - total) / 2}.get(align, 0), y + n * 9 * k
                if (cy + 9) < clip[1] or cy > clip[3]:
                    continue
                for c_, co, b in line:
                    g, a = glyph(c_)
                    q = max(1, round(8 * k * z))
                    g = g.resize((q, q), 0 if k * z == int(k * z) else Image.Resampling.BILINEAR)
                    ink = Image.new("RGBA", g.size, tuple(co or [round(v * 255) for v in col]) + (255,))
                    for d in range(1 + b):
                        part.paste(ink, (round((cx + d * .6) * z) - X0, round(cy * z) - Y0), g.getchannel("A"))
                    cx += (a + b) * k
        if alpha < .995:
            part.putalpha(part.getchannel("A").point(lambda v: round(v * alpha)))
        img.alpha_composite(part, (X0, Y0))
    return img


if __name__ == "__main__":
    os.makedirs(f"{ROOT}/build/preview", exist_ok=True)
    if ARGS[:1] == ["check"]:
        from multiprocessing import Pool

        def look_over(job):
            code, (w, h) = job
            speak(code)
            words.cache_clear()
            bad, n = [], 0
            for i in CATS:
                for t in (5, 34) if f"mi.m.{NAMES[i]}.l0" in LANG else (0,):
                    n += 1
                    out = page(i, w, h, t)
                    for _, _, kind, o, x, y, sw, sh, _, clip in out:
                        if kind != "label" or clip != (0, 0, w, h):
                            continue
                        lines_ = words(o[0], sw, o[2])
                        if len(lines_) * 9 * o[2] > sh + .1 or x < -.1 or x + sw > w + .1 or y < -.1 or y + sh > h + .1:
                            bad.append(f"{code} {w}x{h} {NAMES[i]}: {o[0][:60]!r} {len(lines_)} lines in {sh:.0f}")
            # names in the lists
            for c in set(CATS.values()):
                i = next(q for q, z in CATS.items() if z == c)
                for _, _, kind, o, x, y, sw, sh, _, clip in page(i, w, h):
                    if kind == "label" and clip != (0, 0, w, h) and o[2] == .8 and len(words(o[0], sw, .8)) * 7.2 > sh + .1:
                        bad.append(f"{code} {w}x{h} list: {o[0]}")
            return bad, n
        codes = ARGS[1:] or sorted(os.path.basename(f)[:-5] for f in glob.glob(f"{RP}/texts/*.lang"))
        with Pool(4) as pool:
            found = pool.map(look_over, [(k, s) for k in codes for s in ((376, 212), (480, 270), (600, 270))], 1)
        bad = sorted({b for l, _ in found for b in l})
        print("\n".join(bad))
        print(f"{sum(n for _, n in found)} pages looked at, {len(bad)} texts do not fit")
        sys.exit(bool(bad))
    w, h = map(int, (ARGS[1] if len(ARGS) > 1 else "600x270").split("x"))
    speak(ARGS[2] if len(ARGS) > 2 else "en_US")
    n = 0
    for i, name in NAMES.items():
        if re.fullmatch(ARGS[0], name):
            for t in ARGS[3:] or ["34"]:
                render(page(i, w, h, float(t)), w, h, 2).convert("RGB").save(f"{ROOT}/build/preview/manual_{name}{'_' + t if len(ARGS) > 3 else ''}.png")
                n += 1
    print(n, "pictures in build/preview")
