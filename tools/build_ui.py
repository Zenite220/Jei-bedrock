#!/usr/bin/env python3
"""Writes the machine screens: RP/ui (JSON UI), their pictures and the icons of the display items. Runs after convert_assets.py."""
import shutil

from PIL import Image, ImageDraw

from common import *
import jei_ui
from ui_layout import BAR, NAMELESS, TANK, TANK_HATCH, lang_lines, shape_names, layouts, display_items, fluid_items, nuclear_items, NUCLEAR_FLUIDS

UI, NSP = "textures/ui/mi/", "mi_machine"
TEX = f"{ASSETS}/textures/gui"
rgba = lambda p: Image.open(p).convert("RGBA")
art = lambda n: rgba(f"{RP}/{UI}{n}.png")
item_art = lambda n: rgba(f"{RP}/textures/mi/item/{n}.png")


def save(im, path):
    os.makedirs(os.path.dirname(f"{RP}/{path}"), exist_ok=True)
    im.save(f"{RP}/{path}.png", optimize=True)


shutil.rmtree(f"{RP}/ui", ignore_errors=True)
shutil.rmtree(f"{RP}/{UI}display", ignore_errors=True)
shutil.rmtree(f"{RP}/{UI}heat", ignore_errors=True)
shutil.rmtree(f"{RP}/{UI}zeros", ignore_errors=True)
shutil.rmtree(f"{RP}/{UI}jei", ignore_errors=True)
L = layouts()

# ------------------------------------------------------------------ static pictures
bg = rgba(f"{TEX}/container/background.png")
for e in {(e["w"], e["h"], e["tex"]) for l in L.values() for e in l["els"] if e.get("tex", "").startswith("panel_right")}:      # SlotPanelClient
    im = Image.new("RGBA", e[:2])
    im.paste(bg.crop((176 - 31, 0, 176, e[1] - 4)), (0, 0))
    im.paste(bg.crop((176 - 31, 252, 176, 256)), (0, e[1] - 4))
    save(im, UI + e[2])
for w, h in {(31, 34)} | {(e["w"], e["h"]) for l in L.values() for e in l["els"] if e["t"] == "shapes"}:                          # ShapeSelectionClient
    im = Image.new("RGBA", (w, h))
    im.paste(bg.crop((0, 0, w, h - 4)), (0, 0))
    im.paste(bg.crop((0, 252, w, 256)), (0, h - 4))
    save(im, f"{UI}panel_left_{w}x{h}")

save(Image.new("RGBA", (16, 16), (255, 255, 255, 128)), UI + "button/slot")         # Java's highlight of the slot under the pointer
save(Image.new("RGBA", (16, 16)), UI + "button/none")

# The colour over a reactor cell: the stack size of the cell's item picks the picture. 2-32 temperature and EU, 33-63 neutrons, 64 too hot.
bar = art("bar/nuclear_colorbar")
clear = Image.new("RGBA", (18, 18))
save(clear, UI + "heat/h")
save(clear, UI + "heat/h1")
for k in range(31):
    for first, v in ((2, 30), (33, 0)):
        save(Image.new("RGBA", (18, 18), bar.getpixel((299 * k // 30, v))[:3] + (160,)), f"{UI}heat/h{first + k}")
# The "0" on locked empty slots of the chest: the stack size tells which of three neighbouring slots have one.
ZERO = ["01110", "10001", "10011", "10101", "11001", "10001", "01110"]
save(Image.new("RGBA", (54, 18)), UI + "zeros/z")
for k in range(8):
    im = Image.new("RGBA", (54, 18))
    for b in range(3):
        for d, colour in ((1, (63, 63, 63, 255)), (0, (255, 255, 255, 255))):
            for y, row in enumerate(ZERO):
                for x, bit in enumerate(row):
                    if k >> b & 1 and bit == "1":
                        im.putpixel((18 * b + 12 + x + d, 10 + y + d), colour)
    save(im, f"{UI}zeros/z{k + 1}")
# The same for all frames of three neighbouring slots, two bits each: nothing, locked by the player, locked and empty (with a "0"), locked by the recipe.
shutil.rmtree(f"{RP}/{UI}trio", ignore_errors=True)
for v, k in ((v, k) for v in (0, 1) for k in range(64)):
    im = Image.new("RGBA", (18, 54) if v else (54, 18))
    for b in range(3):
        state = k >> 2 * b & 3
        if state:
            im.alpha_composite(art("slot/item_machine_locked" if state == 3 else "slot/item_player_locked").crop((0, 0, 18, 18)), (0, 18 * b) if v else (18 * b, 0))
        if state == 2:
            im.alpha_composite(rgba(f"{RP}/{UI}zeros/z2.png").crop((0, 0, 18, 18)), (0, 18 * b) if v else (18 * b, 0))
    for end in ([k + 1] if k else [1, ""]):
        save(im, f"{UI}trio/{'hv'[v]}{end}")
for k in range(4):                                                            # the arrows of the reactor's shapes: which of the two can be pressed
    for side in ("previous", "next"):
        for end in [61 + k] + ["", 1] * (not k):                               # many in the stack: the two buttons differ in how many they take
            save(art(f"button/{side}{'_disabled' if k & (1 if side == 'previous' else 2) else ''}"), f"{UI}trio/{side}{end}")
hot = Image.new("RGBA", (18, 18), bar.getpixel((299, 30))[:3] + (160,))
hot.alpha_composite(art("icon/problem"), (1, 1))
save(hot, UI + "heat/h64")

# ------------------------------------------------------------------ icons of the display items
# 32x32 (or 16, 64) with the picture in the top left corner, so that one texture pixel is one screen pixel


def canvas(im, size=32, at=(0, 0)):
    c = Image.new("RGBA", (size, size))
    c.alpha_composite(im, at)
    return c


empty = Image.new("RGBA", (16, 16))
icons = {k: empty for k in ("none", "slot", "empty", "text", "text_valid", "text_invalid", "text_broken", "text_alone", "bar_none", "fluid_none", *shape_names())}
problem = art("slot/problem")
ImageDraw.Draw(problem).rectangle((1, 1, 18, 18), fill=(0, 0, 0, 0))
icons["problem"] = canvas(problem)
icons["gunpowder"] = canvas(art("icon/gunpowder_overclock"))
for k in ("item", "fluid"):
    for who in ("player", "machine"):
        icons[f"{k}_{who}"] = canvas(art(f"slot/{k}_{who}_locked"))
for k in range(1, 8):
    c = Image.new("RGBA", (64, 64))
    for b in range(3):
        if k >> b & 1:
            c.alpha_composite(art("slot/item_player_locked"), (18 * b, 0))
    icons[f"frames_{k}"] = c
for k in range(19):
    icons[f"energy_{k}"] = canvas(art(f"energy/bar_{k:02d}"))
for f in sorted(glob.glob(TEX + "/progress_bar/*.png")):                      # ProgressBarClient.renderProgress, one frame per pixel
    p, im = os.path.basename(f)[:-4], rgba(f)
    w, h = im.width, im.height // 2
    for part in range(0, w, 20):
        for k in range((h if p == "furnace" else 20) + 1):
            c = im.crop((part, 0, min(part + 20, w), h))
            if k and p == "furnace":
                c.paste(im.crop((0, 2 * h - k, w, 2 * h)), (0, h - k))
            elif k:
                c.paste(im.crop((part, h, part + k, 2 * h)), (0, 0))
            icons[f"{p}{part // 20 or ''}_{k}"] = canvas(c)
fill = art("bar/efficiency_atlas")
for k in range(BAR + 1):
    icons[f"bar_{k}"] = canvas(fill.crop((0, 0, k, 2)), 128) if k else canvas(empty, 128)
for b in ("lock", "item_auto", "fluid_auto"):
    for a in ("on", "off"):
        icons[f"{b}_{a}"] = canvas(art(f"button/{b}_{a}"))
        if b != "lock":
            icons[f"{b}x_{a}"] = icons[f"{b}_{a}"]
for b, turn in (("page_up", Image.Transpose.ROTATE_90), ("page_down", Image.Transpose.ROTATE_270)):      # between the halves of the Extreme reactor
    icons[b] = canvas(art("button/next").transpose(turn), at=(3, 3))
for b in ("previous", "next", "minus", "plus"):
    icons[f"{b}_on"], icons[f"{b}_off"] = canvas(art(f"button/{b}")), canvas(art(f"button/{b}_disabled"))
for f in fluid_items():
    icons["fluid_" + f] = art(f"fluid/{f}").crop((0, 0, 16, 16))
for k in range(1, 17):                                                        # the empty upper part of the large tank, 32 px wide
    icons[f"empty_{k}"] = canvas(Image.new("RGBA", (32, k), (139, 139, 139, 255)))
for kind, names, pic in (("item", [short(k) for k in nuclear_items()], item_art), ("fluid", NUCLEAR_FLUIDS, lambda f: art(f"fluid/{f}"))):
    icons[f"cell_{kind}"] = canvas(art(f"slot/{kind}"))
    for n in names:
        icons[f"cell_{n}"] = canvas(art(f"slot/{kind}"))
        icons[f"cell_{n}"].alpha_composite(pic(n).crop((0, 0, 16, 16)), (1, 1))


def vanilla_button():
    """The mod draws these two with the button of the game itself; this one is drawn here to look alike."""
    im = Image.new("RGBA", (20, 20), (0, 0, 0, 255))
    d = ImageDraw.Draw(im)
    d.rectangle((1, 1, 18, 18), fill=(111, 111, 111, 255))
    d.line((1, 1, 18, 1), fill=(170, 170, 170, 255))
    d.line((1, 1, 1, 17), fill=(170, 170, 170, 255))
    d.rectangle((1, 17, 18, 18), fill=(86, 86, 86, 255))
    return im


atlas = rgba(f"{TEX}/container/slot_atlas.png")
for k in range(6):                                                            # NuclearReactorGuiClient.addButtons
    im = vanilla_button()
    if k == 0:
        im.alpha_composite(item_art("uranium_fuel_rod").crop((0, 0, 16, 16)), (1, 1))
    elif k == 5:
        im.alpha_composite(atlas.crop((243, 1, 256, 18)), (4, 2))
    else:
        im.alpha_composite(atlas.crop((124 + 20 * k, 0, 144 + 20 * k, 20)))
    icons[f"mode_{k}"] = canvas(im)
rei = rgba(next(f for f in glob.glob(f"{ASSETS}/textures/gui/**/*.png", recursive=True) if os.path.basename(f) == "texture_atlas.png"))
for k, u in enumerate((0, 160, 80)):                                          # fast, thermal, both
    im = vanilla_button()
    im.alpha_composite(rei.crop((u, 240, u + 16, 256)), (2, 2))
    icons[f"neutrons_{k}"] = canvas(im)

for k in range(11):                                                           # NeutronInteractionCategory: how many neutrons are slowed down
    icons[f"mix_{k}"] = rei.crop((16 * k, 240, 16 * k + 16, 256))
assert {"ui_" + k for k in icons} == set(display_items()), {"ui_" + k for k in icons} ^ set(display_items())
f = f"{RP}/textures/item_texture.json"
tex = load(f)
tex["texture_data"] = {k: v for k, v in tex["texture_data"].items() if not k.startswith("mi.ui.")}
seen = {}
for k, im in icons.items():
    name = seen.setdefault((im.size, im.tobytes()), k)
    if name == k:
        save(im, f"{UI}display/{k}")
    tex["texture_data"]["mi.ui." + k] = {"textures": f"{UI}display/{name}"}
write(f, json.dumps(tex, indent=1) + "\n")

# ------------------------------------------------------------------ JSON UI
COLLECTION = "container_items"
TL = {"anchor_from": "top_left", "anchor_to": "top_left"}
details = {"binding_type": "collection_details", "binding_collection_name": COLLECTION}
bound = lambda name: {"binding_type": "collection", "binding_name": name, "binding_collection_name": COLLECTION}
to = lambda a, b, kind="pressed", **k: {"from_button_id": "button." + a, "to_button_id": "button." + b, "mapping_type": kind, **k}
HOVERED = {"to_button_id": "button.container_slot_hovered", "mapping_type": "pressed"}
TAKE, DROPPED, NOTHING = "container_take_all_place_all", "drop_all", "container_slot_hovered"
DROP = [to(k, NOTHING) for k in ("menu_inventory_drop", "menu_inventory_drop_all")]
TWICE = [to(k, NOTHING, "double_pressed") for k in ("menu_select", "menu_ok")]


def mappings(click, other, tail=()):
    """click: mouse button, tap, A on a controller. other: right mouse button, shift click, X, Y."""
    return ([to(k, click) for k in ("menu_select", "menu_ok")] + [to("controller_back", click, ignored="(not $is_ps4)")] + [to(k, other) for k in ("controller_select", "menu_secondary_select", "controller_secondary_select")]
            # the game sends menu_auto_place for a shift click, and also for the second of two quick taps on a touch screen
            + [to("menu_auto_place", other, **({} if click == other else {"ignored": "$touch"}))] + DROP + list(tail) + [HOVERED])


# what is shown only while slot $i is empty, or only while the name of the item in it contains MARK
MARK = "\u00a78\u00a78"
when = lambda test: [details, bound("#hover_text"), {"binding_type": "view", "source_property_name": test, "target_property_name": "#visible"}]
if_named, if_empty, if_marked = when(f"((not (#hover_text = '')) and ((#hover_text - '{NAMELESS[2:6]}') = #hover_text))"), when("(#hover_text = '')"), when(f"(not ((#hover_text - '{MARK}') = #hover_text))")

# the name of the item in whatever collection the slot belongs to
any_text = {"binding_type": "collection", "binding_name": "#hover_text", "binding_name_override": "#hover_text", "binding_collection_name": "$item_collection_name"}


def at_slot(child, **extra):
    """A control for slot $i. Its parent names the collection, the way the game's own screens place single slots."""
    return {"type": "stack_panel", "$i|default": 0, "$s|default": [18, 18], "size": "$s", **TL, "collection_name": COLLECTION, "$item_collection_name": COLLECTION, **extra, "controls": [child]}


def button(maps):
    return {"type": "button", "$hover|default": "none", "$tip|default": True, "size": "$s", "collection_index": "$i", "focus_enabled": True, "focus_magnet_enabled": True, "focus_wrap_enabled": False,
            "default_focus_precedence": 1, "default_control": "default", "hover_control": "hover", "pressed_control": "hover", "button_mappings": maps, "bindings": [details],
            "controls": [{"default": {"type": "panel"}},
                         {"hover": {"type": "panel", "controls": [
                             {"light": {"type": "image", "texture": f"('{UI}button/' + $hover)", "size": ["100%", "100%"], "layer": 3}},
                             {"named": {"type": "panel", "ignored": "(not $tip)", "bindings": if_named, "controls": [{"tip@common.hover_text": {"layer": 29, "bindings": [{**bound("#hover_text"), "binding_name_override": "#hover_text"}]}}]}}]}}]}


controls = {
    "namespace": NSP,
    # an item slot; the background is part of the screen's picture
    "slot": at_slot({"item@common.container_item": {"$background_images": "common.empty_panel", "$highlight_control": NSP + ".hover_item", "collection_index": "$i"}}),
    # the same with a tooltip while it is empty: the name in display slot $ghost ("Empty" or what the slot is locked to), or a fixed text
    "slot_ghost": at_slot({"item@common.container_item": {"$background_images": "common.empty_panel", "$highlight_control": NSP + ".hover_ghost", "collection_index": "$i"}}),
    "slot_hint": at_slot({"item@common.container_item": {"$background_images": "common.empty_panel", "$highlight_control": NSP + ".hover_hint", "collection_index": "$i"}}),
    # What the game shows over an item. On a touch screen that has no name in it, so there the name is added.
    "hover_item": {"type": "panel", "controls": [{"usual@common.highlight_slot_panel": {"layer": 2}}, {"touched": {
        "type": "panel", "ignored": "(not $touch)", "bindings": [any_text, {"binding_type": "view", "source_property_name": "(not (#hover_text = ''))", "target_property_name": "#visible"}],
        "controls": [{"tip@common.hover_text": {"layer": 28, "bindings": [any_text]}}]}}]},
    # The script names the ghost only while the slot is empty. A tooltip without text would be drawn as a small empty box, so it is hidden.
    "hover_ghost": {"type": "panel", "controls": [{f"usual@{NSP}.hover_item": {}}, {
        "at": {"type": "stack_panel", "size": ["100%", "100%"], "collection_name": COLLECTION, "controls": [{"cell": {"type": "panel", "size": ["100%", "100%"], "collection_index": "$ghost", "controls": [
            {"named": {"type": "panel", "bindings": if_named, "controls": [{"tip@common.hover_text": {"layer": 28, "bindings": [{**bound("#hover_text"), "binding_name_override": "#hover_text"}]}}]}}]}}]}}]},
    "hover_hint": {"type": "panel", "controls": [{f"usual@{NSP}.hover_item": {}}, {"if_empty": {"type": "panel", "layer": 1, "bindings": if_empty, "controls": [{
        "box": {"type": "image", "texture": "textures/ui/purpleBorder", "size": ["100%c + 10px", "100%c + 10px"], "anchor_from": "top_left", "anchor_to": "top_right", "offset": [-4, 0], "layer": 28,
                "controls": [{"text": {"type": "label", "text": "$hint", "localize": True, "size": [150, "default"], "color": [0.66, 0.66, 0.66], "layer": 1}}]}}]}}]},
    # the "0" on locked empty slots of the chest, three slots at a time
    "zeros": at_slot({"cell": {"type": "panel", "size": "$s", "collection_index": "$i", "controls": [{"digits": {
        "type": "image", "texture": "#texture", "size": "$s", "layer": 1, "bindings": [details, bound("#inventory_stack_count"),
                                                                                        {"binding_type": "view", "source_property_name": f"('{UI}zeros/z' + #inventory_stack_count)", "target_property_name": "#texture"}]}}]}}),
    # a display item without anything to click
    "pic": at_slot({"item": {"type": "panel", "size": "$s", "collection_index": "$i", "controls": [{"picture@common.item_renderer": {"size": "$s", "layer": 1}}]}}),
    # its name and lore as text on the screen
    "label": at_slot({"text": {"type": "label", "collection_index": "$i", "size": ["100%", "default"], "$color|default": [1, 1, 1], "$align|default": "left", "$pad|default": 0, "$shadow|default": False,
                               "color": "$color", "text_alignment": "$align", "line_padding": "$pad", "shadow": "$shadow", "localize": False, "text": "#hover_text", "bindings": [details, bound("#hover_text")]}}),
    # the area that shows the tooltip of a display item
    "hint": at_slot({"area": button(mappings(NOTHING, NOTHING, TWICE))}),
    # Buttons. A container screen has no way to tell the server about a click except by moving an item, so every button lies on one.
    # A click drops it (on touch, taking it would only select it and need a second tap); the script removes the dropped item,
    # puts a new one on the button and acts. The other mouse button or a shift click puts it on the pointer, which means "backwards" or "all".
    "press": at_slot({"area": button(mappings(DROPPED, TAKE))}),
    # the same over a slot or tank while its locks are edited and there is something to toggle; the script marks the frame item then
    "locker": at_slot({"cell": {"type": "panel", "size": "$s", "collection_index": "$i", "bindings": if_marked, "controls": [
        {"at": {"type": "stack_panel", "size": ["100%", "100%"], "collection_name": COLLECTION, "controls": [{"area": button(mappings(DROPPED, DROPPED))}]}}]}}),
    # tanks: here the item on the pointer counts, so they behave like slots
    "tank": at_slot({"area": button(mappings(TAKE, TAKE, TWICE))}),
    # the frames of three slots, and the arrows of a pair of buttons
    **{"trio_" + k: at_slot({"cell": {"type": "panel", "size": "$s", "collection_index": "$i", "controls": [{"frames": {
        "type": "image", "texture": "#texture", "size": "$s", "layer": 1, "bindings": [details, bound("#inventory_stack_count"),
                                                                                        {"binding_type": "view", "source_property_name": f"('{UI}trio/{k}' + #inventory_stack_count)", "target_property_name": "#texture"}]}}]}}) for k in ("h", "v", "previous", "next")},
    # colour of a reactor cell
    "heat": at_slot({"cell": {"type": "panel", "size": "$s", "collection_index": "$i", "controls": [{"colour": {
        "type": "image", "texture": "#texture", "size": "$s", "layer": 1, "bindings": [details, bound("#inventory_stack_count"),
                                                                                        {"binding_type": "view", "source_property_name": f"('{UI}heat/h' + #inventory_stack_count)", "target_property_name": "#texture"}]}}]}}),
    "player_item@common.container_item": {"$background_images": "common.empty_panel", "$highlight_control": NSP + ".hover_item"},
    "text": {"type": "label", **TL, "color": [0.251, 0.251, 0.251], "localize": True},
    # the panel with the shapes of a multiblock; closed until its button is clicked
    "shape_icon": {"type": "panel", "$light|default": False, "controls": [{"icon": {"type": "image", "texture": UI + "button/shape", "size": [20, 20], "layer": 1}},
                                                                          {"light": {"type": "image", "texture": UI + "button/hover", "size": [20, 20], "layer": 2, "visible": "$light"}}]},
    "shape_toggle@common.toggle": {"size": [20, 20], **TL, "offset": [-24, 17], "layer": 20, "$toggle_name": "mi_shapes", "$toggle_binding_type": "none",
                                   **{f"${a}{b}{c}_control": f"{NSP}.shape_icon" for a in ("checked", "unchecked") for b in ("", "_locked") for c in ("", "_hover")}},
    "shape_open": {"type": "panel", **TL, "bindings": [{"binding_type": "view", "source_control_name": "mi_shapes", "source_property_name": "#toggle_state", "target_property_name": "#visible"}]},
    "shape_closed": {"type": "panel", **TL, "bindings": [{"binding_type": "view", "source_control_name": "mi_shapes", "source_property_name": "(not #toggle_state)", "target_property_name": "#visible"}]},
    "window": {
        "type": "panel",
        "controls": [
            {"container_gamepad_helpers@common.container_gamepad_helpers": {}},
            {"selected_item_details_factory@common.selected_item_details_factory": {}},
            {"item_lock_notification_factory@common.item_lock_notification_factory": {}},
            {"root_panel@common.root_panel": {"size": "$size", "layer": 1, "controls": [
                {"background": {"type": "image", "texture": "$background", "size": "$size", "layer": 1}},
                # Java has no such button; without a keyboard there must be one
                {"close@common.light_close_button": {"ignored": "(not $touch)", "anchor_from": "top_right", "anchor_to": "bottom_right", "$close_button_offset": [0, 0], "layer": 10}},
                {"container_panel": {"type": "panel", "layer": 5, "controls": [
                    {f"title@{NSP}.text": {"text": "$title", "offset": [8, 6], "max_size": "$title_size", "layer": 2}},
                    {f"inventory_label@{NSP}.text": {"text": "container.inventory", "offset": "$label_at", "layer": 2}},
                    {"machine@$content": {}},
                    {"inventory_grid": {"type": "grid", "size": [162, 54], **TL, "offset": "$inventory_at", "grid_dimensions": [9, 3], "grid_item_template": f"{NSP}.player_item",
                                        "collection_name": "inventory_items", "$item_collection_name": "inventory_items"}},
                    {"hotbar_grid": {"type": "grid", "size": [162, 18], **TL, "offset": "$hotbar_at", "grid_dimensions": [9, 1], "grid_item_template": f"{NSP}.player_item",
                                     "collection_name": "hotbar_items", "$item_collection_name": "hotbar_items"}},
{"inventory_take_progress_icon_button@common.inventory_take_progress_icon_button": {}},
                    {"flying_item_renderer@common.flying_item_renderer": {"layer": 15}}]}},
                {"inventory_selected_icon_button@common.inventory_selected_icon_button": {}},
                {"gamepad_cursor@common.gamepad_cursor_button": {}}]}}]},
}
# hovering decides which of the four pictures of a toggle is shown
controls["shape_icon_hover@" + NSP + ".shape_icon"] = {"$light": True}
for k in list(controls["shape_toggle@common.toggle"]):
    if k.endswith("_hover_control"):
        controls["shape_toggle@common.toggle"][k] = f"{NSP}.shape_icon_hover"
COLOR = {"white": [1, 1, 1], "dark": [0.251, 0.251, 0.251]}


def element(e):
    t, name = e["t"], f"{e['t']}_{e.get('i', '')}_{e['x']}_{e['y']}".replace("-", "m") if "x" in e else e["t"]
    o = {"offset": [e["x"], e["y"]]} if "x" in e else {}
    if t == "slot":
        kind = {"hint": e["hint"]} if "hint" in e else {"ghost": e["ghost"]} if e.get("ghost") is not None else {}
        return [{f"{name}@{NSP}.slot{''.join('_' + k for k in kind)}": {**o, "$i": e["i"], **{"$" + k: v for k, v in kind.items()}, "layer": 10}}]
    if t == "pic":
        return [{f"{name}@{NSP}.pic": {**o, "$i": e["i"], "$s": [e["s"], e["s"]], "layer": e["l"]}}]
    if t == "label":
        return [{f"{name}@{NSP}.label": {**o, "$i": e["i"], "$s": [e["w"], 10], "$color": COLOR[e["color"]], "$align": e["align"], "$pad": e["pad"], "$shadow": e["shadow"], "layer": e["l"]}}]
    if t == "image":
        return [{f"{name}": {"type": "image", **TL, **o, "size": [e["w"], e["h"]], "texture": UI + e["tex"], "layer": e["l"]}}]
    if t == "hint":
        return [{f"{name}@{NSP}.hint": {**o, "$i": e["i"], "$s": [e["w"], e["h"]], "layer": 12}}]
    if t == "trio":
        return [{f"{name}@{NSP}.trio_{'hv'[e['v']]}": {**o, "$i": e["i"], "$s": [18, 54] if e["v"] else [54, 18], "layer": 4}}]
    if t == "arrows":
        return [{f"{name}_{k}@{NSP}.trio_{k}": {"offset": [x, e["y"]], "$i": e["i"], "$s": [12, 12], "layer": 6}} for k, x in (("previous", e["x"]), ("next", e["x2"]))]
    if t in ("press", "tank", "locker", "press_one", "press_all"):
        return [{f"{name}@{NSP}.{t}": {**o, "$i": e["i"], "$s": [e["w"], e.get("h", e["w"])], "$hover": e["name"], "$tip": e["tip"], "layer": 14 if t == "locker" else 12}}]
    if t == "zeros":
        return [{f"{name}@{NSP}.zeros": {**o, "$i": e["i"], "$s": [54, 18], "layer": 22}}]
    if t == "heat":
        return [{f"{name}@{NSP}.heat": {**o, "$i": e["i"], "layer": 8}}]
    if t == "shapes":
        inner = [c for x in e["els"] for c in element(x)]
        return [{f"shapes_closed@{NSP}.shape_closed": {"offset": [-31, 10], "size": [31, 34], "layer": 1, "controls": [{"back": {"type": "image", "texture": UI + "panel_left_31x34", "size": [31, 34]}}]}},
                {f"shapes_open@{NSP}.shape_open": {"size": ["100%", "100%"], "layer": 1, "controls": [
                    {"back": {"type": "image", **TL, "offset": [-e["w"], 10], "texture": f"{UI}panel_left_{e['w']}x{e['h']}", "size": [e["w"], e["h"]], "layer": 0}}, *inner]}},
                {f"mi_shapes@{NSP}.shape_toggle": {}}]
    raise KeyError(t)


java = lambda n: rgba(f"{TEX}/{n}.png") if os.path.exists(f"{TEX}/{n}.png") else rgba(f"{ASSETS}/textures/{n}.png")
beside, closed = jei_ui.add(controls, at_slot, button, mappings, save, (art, java, bg), NSP)
# The window with the recipe viewer: what belongs to the machine lies in a panel that hides while a recipe is open.
with_jei = json.loads(json.dumps(controls["window"]))
inside = with_jei["controls"][3]["root_panel@common.root_panel"]["controls"]
own = inside[2]["container_panel"]["controls"]
mine = [c for c in own if not next(iter(c)).startswith(("inventory_take", "flying"))]
assert len(mine) == 5
inside[2]["container_panel"]["controls"] = [{f"jei_state@{NSP}.j_state": {}}, {"of_machine": {"type": "panel", "size": ["100%", "100%"], **TL, "bindings": closed, "controls": [*mine, {"beside@$beside": {}}]}},
                                            {"stays@$stays": {}}, {f"jei@{NSP}.j_window": {"layer": 40}}] + [c for c in own if c not in mine]
controls["window_jei"] = with_jei
for s, l in L.items():
    if s == TANK_HATCH:
        continue
    inv = l["invY"]
    more = {}
    if l["jei"]:
        hides, stays, more = beside(l)
        controls[s + "_beside"] = {"type": "panel", "size": ["100%", "100%"], **TL, "controls": hides}
        controls[s + "_stays"] = {"type": "panel", "size": ["100%", "100%"], **TL, "layer": 45, "controls": stays}
        more |= {"$beside": f"{NSP}.{s}_beside", "$stays": f"{NSP}.{s}_stays"}
    controls[s + "_content"] = {"type": "panel", "size": [l["width"], l["height"]], **TL, "controls": [c for e in l["els"] for c in element(e)]}
    controls[f"{s}@{NSP}.window{'_jei' if l['jei'] else ''}"] = {**more, "$size": [l["width"], l["height"]], "$background": f"{UI}machine/{s}", "$title": f"tile.{MI}:{s}.name", "$title_size": [l["titleWidth"], 10], "$content": f"{NSP}.{s}_content",
                                     "$label_at": [8, l["height"] - 94], "$inventory_at": [7, inv - 1], "$hotbar_at": [7, inv + 57]}
dump_lines(f"{RP}/ui/mi/machine_screens.json", controls)
for f in glob.glob(f"{RP}/texts/*.lang"):
    old = [l for l in open(f, encoding="utf-8").read().splitlines() if not l.startswith("mi.ui.")]
    extra = lang_lines(dict(l.split("=", 1) for l in old if "=" in l and not l.startswith("#")))
    write(f, "\n".join(old + [f"{k}={v}" for k, v in extra.items()]) + "\n")
dump_pretty(f"{RP}/ui/_ui_defs.json", {"ui_defs": ["ui/mi/machine_screens.json", "ui/mi/guide.json", "ui/mi/panel.json"]})
# The game's own file for block containers, extended: only containers of this add-on (told by their title) get another screen.
dump_lines(f"{RP}/ui/data_driven_container_screen.json", {
    "namespace": "data_driven_container",
    "screen": {"$mi_title|default": "$container_title", "modifications": [{"array_name": "variables", "operation": "insert_back", "value": [
        {"requires": f"($mi_title = 'mi:{s}')", "$screen_content": f"{NSP}.{TANK if s == TANK_HATCH else s}", "$screen_bg_content": "common.screen_background", "$screen_background_alpha": 0.4} for s in L]}]}})
print(f"{len(L)} machine screens, {len(display_items())} display items in {len(seen)} pictures, most slots: {max((l['slots'], s) for s, l in L.items())}")
