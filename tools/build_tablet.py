#!/usr/bin/env python3
"""The guidebook as a container screen: RP/ui/mi/book.json, RP/ui/chest_screen.json, BP/scripts/data/tablet.js. Runs after build_guide.py.

A form has to be closed and built again for every page. This screen belongs to an invisible entity in front of a player who holds the book
(BP/scripts/ui/tablet.js) and stays open: pages, recipes, search and advancements only change what lies in its slots."""
from guide_art import *
from form_ui import *
from ui_layout import TANK, TANK_HATCH

N, C, OLD = "mi_book", "container_items", load(f"{RP}/ui/mi/machine_screens.json")
TITLE = "mi:guide"                                      # name of the entity
# ---- the slots
LEFT_N, BODY_N, COLS, ROWS, TABS = 73, 24, 9, 9, 9      # rows of the list, rows of a page, the recipe grid, machines above it
AT, at = {}, 0
for k, n in (("mode", 1), ("title", 1), ("tools", 5), ("left", LEFT_N), ("area", 0), ("cells", COLS * ROWS), ("side", ROWS), ("info", 1), ("ways", 2), ("turn", 3), ("tabs", TABS)):
    AT[k] = at
    at += n
SLOTS = at
AT["body"] = AT["keys"] = AT["area"]                    # these three never show together
KEYS = "abcdefghijklmnopqrstuvwxyz_<"
AT["query"] = AT["keys"] + len(KEYS)
# ---- marks in the names of the items
M = {k: f"§3§{c}" for k, c in {"page": "a", "recipes": "b", "keys": "c", "lit": "1", "text": "4", "pic0": "5", "pic1": "6", "link": "7", "bar": "8"}.items()}

details = {"binding_type": "collection_details", "binding_collection_name": C}
bound = lambda name: {"binding_type": "collection", "binding_name": name, "binding_collection_name": C}
shown = lambda test: [details, bound("#hover_text"), view(test, "#visible")]
FILLED = "(not (#hover_text = ''))"
marked = lambda k: shown(f"(not ((#hover_text - '{M[k]}') = #hover_text))")
without = lambda k: shown(f"((not (#hover_text = '')) and ((#hover_text - '{M[k]}') = #hover_text))")


def cell(size, bindings, controls, **k):
    """What stands on slot $i, placed as in the machine screens: the parent names the collection."""
    return {"type": "stack_panel", "$i|default": 0, "$s|default": size, "size": "$s", **TOP, "collection_name": C, "$item_collection_name": C, **k,
            "controls": [{"in": {"type": "panel", "size": ["100%", "100%"], "collection_index": "$i", "bindings": bindings, "controls": controls}}]}


# Every item has a name that nobody sees, so the text is what follows below: the first line of a label is empty and stands above its place.
words = lambda **k: {"type": "label", "text": "#hover_text", "localize": False, "shadow": False, "color": [0.86, 0.87, 0.9], "layer": 3, **{**TOP, **k}, "bindings": [details, bound("#hover_text")]}
icon = lambda px, **k: {f"icon@common.item_renderer": {"size": [px, px], "layer": 3, **k}}
hit = lambda size=("100%", "100%"), **k: {"at": {"type": "stack_panel", "size": list(size), "collection_name": C, "layer": 8, **TOP, **k, "controls": [{f"hit@{N}.press": {}}]}}
# the button of the machine screens, for any size: a click drops the item below it, which tells the script
area = json.loads(json.dumps(OLD["press"]["controls"][0]["area"]))
area = {k: v for k, v in area.items() if not k.startswith("$")} | {"$tip|default": False, "size": ["100%", "100%"]}
area["controls"][1]["hover"] = color(255, 255, 255, 0.16, size=["100%", "100%"], layer=3, controls=area["controls"][1]["hover"]["controls"])
assert "$hover" not in json.dumps(area)


def name(h, x, right=4, **k):
    """A name of one or two lines. It stands between two empty ones, so it is in the middle whatever its length."""
    return {"clip": {"type": "panel", "clips_children": True, "size": [f"100% - {x + right}px", h], **LEFT, "offset": [x, 0], "layer": 3, "controls": [{"t": words(size=["100%", "default"], **LEFT, **k)}]}}


row = lambda controls: {"type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%c"], **TOP, "collection_name": C, "$item_collection_name": C, "controls": controls}
part = lambda i, h, controls: {"type": "panel", "size": ["100%", h], "collection_index": i, "controls": controls}
made = {}                                               # what the game makes only when a slot asks for it


def when(n, i, bindings, what):
    """Something on slot i that is made when the bindings say so; what: the control, which names its collection again."""
    made[n] = {"$i": i, **what}                             # the button on it asks for $i
    return lazy(f"{N}.{n}", bindings[:-1], bindings[-1]["source_property_name"], size=["100%", "100%c"], collection_index=i)

NAV_W, BAR = 140, 22
WHITE, DARK = [1.0, 1.0, 1.0], [0.25, 0.25, 0.25]
on_mode = lambda bindings, controls: {"type": "stack_panel", "size": ["100%", "100%"], **TOP, "collection_name": C, "controls": [
    {"in": {"type": "panel", "size": ["100%", "100%"], "collection_index": AT["mode"], "bindings": bindings, "controls": controls}}]}


def mode(k, controls):
    made["mode_" + k] = {"type": "panel", "size": ["100%", "100%"], "controls": controls}
    m = marked(k)
    return on_mode([], [{"made": lazy(f"{N}.mode_{k}", m[:-1], m[-1]["source_property_name"])}])

put = lambda x, y, i, what, **k: {f"s{i}@{N}.{what}": {"offset": [x, y], "$i": i, **k}}
picture = lambda i, letter: row([{"p": part(i, "100%c", [{"in": stack([
    {"image": {"type": "image", "texture": "#texture", "size": ["100%", PIC_H], "layer": 3, "bindings": [details, bound("#inventory_stack_count"), view(f"('textures/ui/mi/guidebook/{letter}' + #inventory_stack_count)", "#texture")],
               "controls": [hit([PIC_W, PIC_H], anchor_from="center", anchor_to="center")]}},
    {"name": {"type": "panel", "size": ["100%", "100%c - 10px"], "controls": [{"t": words(size=["100%", "default"], offset=[0, -10], text_alignment="center", color=[0.68, 0.71, 0.78])}]}}, gap(4)])}])}])
PIC_W, PIC_H = 160, 100
frame = [x for x in OLD["window"]["controls"] if not list(x)[0].startswith("jei_")]
assert [list(x)[0].split("@")[0] for x in frame] == ["container_gamepad_helpers", "selected_item_details_factory", "item_lock_notification_factory", "root_panel"]
inner = frame[3]["root_panel@common.root_panel"]["controls"]
keep = {k.split("@")[0]: {k: v} for x in [*inner, *inner[2]["container_panel"]["controls"]] for k, v in x.items()}
light = color(198, 198, 198, size=["100%", f"100% - {BAR + 2}px"], layer=1, **TOP, offset=[0, BAR + 1])
ui = {
    "namespace": N,
    "press": area,
    # ---- the list on the left
    "left_rows": {**row([{f"r{k}": when(f"left_{k}", i, shown(FILLED), row([{"in": part(i, 22, [
        {"lit": {**color(70, 110, 170, 0.55, size=["100%", "100%"], layer=1), "bindings": marked("lit")}}, icon(16, **LEFT, offset=[2, 0]), name(22, 21, font_scale_factor=0.85), hit()])}]))}
        for k, i in ((k, AT["left"] + k) for k in range(LEFT_N))])},
    # ---- a page: words, pictures and lines that lead on
    "body_rows": {**row([{f"{n}{k}": x} for k, i in ((k, AT["body"] + k) for k in range(BODY_N)) for n, x in (
        ("text", {**part(i, "100%c - 2px", [{"t": words(size=["100%", "default"], offset=[0, -8], line_padding=1)}]), "bindings": marked("text")}),
        ("pic0", when(f"pic0_{k}", i, marked("pic0"), picture(i, "a"))), ("pic1", when(f"pic1_{k}", i, marked("pic1"), picture(i, "b"))),
        ("link", when(f"link_{k}", i, marked("link"), row([{"in": part(i, 22, [
            {"back": color(255, 255, 255, 0.06, size=["100%", 20], layer=1)}, icon(16, **LEFT, offset=[2, 0]), name(20, 22, font_scale_factor=0.85, color=[0.55, 0.8, 1.0]), hit(["100%", 20])])}]))))]), "size": ["100% - 8px", "100%c"], "offset": [4, 4]},
    "body_content": stack([{f"rows@{N}.body_rows": {}}, gap(12)]),
    # ---- recipes
    "cell": cell([18, 18], shown(FILLED), [
        {"slot": {"type": "image", "texture": "textures/ui/mi/panel/slot", "size": [18, 18], "layer": 1, "bindings": without("bar")}}, {"item": {"type": "panel", "size": ["100%", "100%"], "bindings": without("bar"), "controls": [icon(16, anchor_from="center", anchor_to="center")]}},
        {"bar": {"type": "panel", "size": ["100%", "100%"], "bindings": marked("bar"), "controls": [icon(28, **TOP, offset=[0, 0])]}},     # an arrow of 20 in a picture of 32, made to fit a slot
        {"count": {"type": "label", "text": "#inventory_stack_count", "localize": False, "shadow": True, "color": WHITE, "layer": 6, "text_alignment": "right", "anchor_from": "bottom_right", "anchor_to": "bottom_right", "offset": [0, 0],
                   "bindings": [details, bound("#inventory_stack_count")]}}, {"at": {**hit()["at"], "controls": [{f"hit@{N}.press": {"$tip": True}}]}}]),
    "side": cell(["100% - 182px", 10], shown(FILLED), [{"t": words(size=["100%", "default"], offset=[0, -8], font_scale_factor=0.85, color=DARK)}]),
    "info": cell(["100% - 20px", 10], shown(FILLED), [{"t": words(size=["100%", "default"], offset=[0, -10], color=DARK)}]),
    "tool": cell([18, 18], shown(FILLED), [
        {"back": {"type": "image", "texture": "textures/ui/mi/panel/button", "size": ["100%", "100%"], "layer": 1}}, {"lit": {**color(255, 230, 120, 0.45, size=["100% - 2px", "100% - 2px"], layer=2), "bindings": marked("lit")}},
        {"image": {"type": "image", "texture": "$t", "size": [14, 14], "layer": 3}}, hit()], **{"$t|default": "textures/ui/mi/button/none"}),
    "tab": cell([18, 18], shown(FILLED), [
        {"back": {"type": "image", "texture": "textures/ui/mi/panel/button", "size": ["100%", "100%"], "layer": 1}}, {"lit": {**color(255, 230, 120, 0.45, size=["100% - 2px", "100% - 2px"], layer=2), "bindings": marked("lit")}},
        icon(14, anchor_from="center", anchor_to="center"), {"at": {**hit()["at"], "controls": [{f"hit@{N}.press": {"$tip": True}}]}}]),
    "recipes": {"type": "panel", "size": ["100%", "100%"], "controls": [
        *(put(8 + 18 * (k % COLS), 44 + 18 * (k // COLS), AT["cells"] + k, "cell") for k in range(COLS * ROWS)),
        *(put(178, 45 + 18 * k, AT["side"] + k, "side", layer=4) for k in range(ROWS)), put(10, 46, AT["info"], "info", layer=4),
        *(put(8 + 19 * k, 25, AT["ways"] + k, "tool", **{"$t": "textures/ui/mi/panel/tool_" + t}) for k, t in enumerate(("makes", "uses"))),
        *(put(52 + 19 * k, 25, AT["tabs"] + k, "tab") for k in range(TABS)),
        put(232, 25, AT["turn"], "tool", **{"$t": "textures/ui/mi/panel/tool_previous"}), put(252, 29, AT["turn"] + 1, "sheet", layer=4), put(286, 25, AT["turn"] + 2, "tool", **{"$t": "textures/ui/mi/panel/tool_next"})]},
    "sheet": cell([32, 10], shown(FILLED), [{"t": words(size=["100%", "default"], offset=[0, -10], color=DARK, text_alignment="center")}]),
    # ---- search: letters to press
    "key": cell([20, 20], shown(FILLED), [{"back": {"type": "image", "texture": "textures/ui/mi/panel/button", "size": ["100%", "100%"], "layer": 1}},
                                          {"t": {"type": "label", "text": "$t", "localize": False, "shadow": True, "color": WHITE, "layer": 3}}, hit()], **{"$t|default": ""}),
    "query": cell([146, 20], shown(FILLED), [{"back": {"type": "image", "texture": "textures/ui/mi/panel/inset", "size": ["100%", "100%"], "layer": 1}},
                                             {"clip": {"type": "panel", "clips_children": True, "size": ["100% - 8px", 12], "layer": 3, "controls": [{"t": words(size=["100%", "default"], offset=[0, -8], color=WHITE)}]}}]),
    "keys": {"type": "panel", "size": [148, 124], "anchor_from": "top_middle", "anchor_to": "top_middle", "offset": [0, 8], "controls": [
        put(1, 0, AT["query"], "query"), *(put(1 + 21 * (k % 7), 26 + 21 * (k // 7), AT["keys"] + k, "key", **{"$t": {"_": "_", "<": "<-"}.get(c, c.upper())}) for k, c in enumerate(KEYS))]},
    # ---- the window
    "name": cell([f"100% - {5 * 19 + 30}px", BAR], shown(FILLED), [name(BAR, 6, color=WHITE)]),
    "right": {"type": "panel", "size": [f"100% - {NAV_W + 3}px", f"100% - {BAR + 2}px"], "layer": 2, **TOP, "offset": [NAV_W + 2, BAR + 1]},
    "nav": {**color(38, 40, 49, size=[NAV_W, f"100% - {BAR + 2}px"], layer=2, **TOP, offset=[1, BAR + 1]), "controls": [scroll(N, "left_rows")]},
    "content": {"type": "panel", "size": ["100%", "100%"], **TOP, "controls": [
        {"edge": color(10, 11, 14, size=["100%", "100%"], layer=0)}, {"paper": color(46, 49, 59, size=["100% - 2px", "100% - 2px"], layer=1)},
        {"bar": color(60, 64, 77, size=["100% - 2px", BAR], layer=2, anchor_from="top_middle", anchor_to="top_middle", offset=[0, 1])},
        {f"name@{N}.name": {"$i": AT["title"], "offset": [0, 1], "layer": 4}},
        {"tools": {"type": "panel", "size": [5 * 19, 18], "anchor_from": "top_right", "anchor_to": "top_right", "offset": [-22, 3], "layer": 4, "controls": [
            put(19 * k, 0, AT["tools"] + k, "tool", **{"$t": "textures/ui/mi/guidebook/tool_" + t}) for k, t in enumerate(("home", "back", "next", "search", "goals"))]}},
        {"list": {**on_mode(shown(f"((not ((#hover_text - '{M['page']}') = #hover_text)) or (not ((#hover_text - '{M['keys']}') = #hover_text)))"), [{f"nav@{N}.nav": {}}]), "layer": 2}},
        {"page": {**mode("page", [{f"right@{N}.right": {"controls": [scroll(N, "body_content")]}}]), "layer": 2}},
        {"search": {**mode("keys", [{f"right@{N}.right": {"controls": [{f"keys@{N}.keys": {}}]}}]), "layer": 2}},
        {"recipes": {**mode("recipes", [{"paper": light}, {f"recipes@{N}.recipes": {"layer": 3}}]), "layer": 2}}]},
    "book": {"type": "panel", "controls": [*frame[:3], {"root_panel@common.root_panel": {"size": ["100% - 8px", "100% - 4px"], "max_size": [460, 320], "layer": 1, "controls": [
        {f"content@{N}.content": {}}, {"close@common.light_close_button": {"$close_button_offset": [1, -1], "layer": 30}},
        {"container_panel": {"type": "panel", "layer": 5, "controls": [keep["inventory_take_progress_icon_button"], keep["flying_item_renderer"]]}},
        *(x for x in inner if list(x)[0].split("@")[0] in ("inventory_selected_icon_button", "gamepad_cursor"))]}}]},
}
ui |= made
write(f"{RP}/ui/mi/book.json", json.dumps(ui, ensure_ascii=False, separators=(",", ":")) + "\n")
hook = {"$mi_book_title|default": "$container_title", "modifications": [{"array_name": "variables", "operation": "insert_back", "value": [
    # screens of other add-ons keep what they show there, also when this pack stands above theirs (build_jei.py puts the list on chests)
    *({"requires": q, "$screen_content": c} for l in load(f"{DATA}/other_screens.json").values() for q, c in l.items()),
    {"requires": f"($mi_book_title = '{TITLE}')", "$screen_content": N + ".book", "$screen_bg_content": "common.screen_background", "$screen_background_alpha": 0.4},
    # the machines: build_ui.py; the hatch of a large tank opens the screen of its tank
    *({"requires": f"($mi_book_title = 'mi:{s}')", "$screen_content": f"mi_machine.{TANK if s == TANK_HATCH else s}", "$screen_bg_content": "common.screen_background", "$screen_background_alpha": 0.4} for s in load(f"{DATA}/machines.json"))]}]}
dump_pretty(f"{RP}/ui/chest_screen.json", {"namespace": "chest", "small_chest_screen": hook, "large_chest_screen": hook})
defs = load(f"{RP}/ui/_ui_defs.json")
if "ui/mi/book.json" not in defs["ui_defs"]:
    defs["ui_defs"].append("ui/mi/book.json")
    dump_pretty(f"{RP}/ui/_ui_defs.json", defs)

# ---- pictures get a number the screen can read from the size of a stack, 2 to 64
f = f"{ROOT}/BP/scripts/data/guide.js"
s = open(f, encoding="utf-8").read()
pics = json.loads(re.search(r"PICTURES = (.*?);\n", s)[1])
art = f"{RP}/textures/ui/mi/guidebook/"
number = {}
for g in ("recipes", "multiblocks", "images"):
    for p in pics[g].values():
        if p not in number:
            n = len(number)
            number[p] = f"textures/ui/mi/guidebook/{'ab'[n // 63]}{n % 63 + 2}"
            os.replace(f"{RP}/{p}.png", f"{RP}/{number[p]}.png")
s = s.replace(re.search(r"PICTURES = (.*?);\n", s)[1], json.dumps({g: {k: number.get(p, p) for k, p in v.items()} for g, v in pics.items()}, ensure_ascii=False, separators=(",", ":")))
write(f, s)

c = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
write(f"{ROOT}/BP/scripts/data/tablet.js", "// Generated by tools/build_tablet.py. Do not edit.\n" + "".join(f"export const {k} = {c(v)};\n" for k, v in (
    ("TITLE", TITLE), ("SLOTS", SLOTS), ("SLOT", AT), ("MARK", M), ("KEYS", KEYS), ("LEFT_N", LEFT_N), ("BODY_N", BODY_N), ("COLS", COLS), ("ROWS", ROWS))))
print(f"tablet: {SLOTS} slots, {len(number)} pictures, {len(json.dumps(ui)) // 1024} KB")
