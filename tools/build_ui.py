#!/usr/bin/env python3
"""Generates the JSON UI screens from one layout table.

Usage: python3 -I tools/build_ui.py <repo root> [preview output dir]

Writes RP/ui/** and port_data/ui_contract.json (the element name -> index map the scripts of
Phases 2 and 3 must follow). With a preview directory, also draws each screen from the same table.

Coordinates are the pixel positions of the decompiled Java screens, relative to the GUI's top left.

Two hosts are used:
 * router: the real container of the router's block entity, so the buffer, module and upgrade slots are
   true engine-synchronised slots. The buttons and the energy gauge are items in extra slots.
 * every other screen: an ActionFormData whose title starts with "mr:<screen>;". Element n of a screen is
   the form's button n. Each button carries text (tooltip or label) and an icon (texture or item aux id).
"""
import json
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))  # -I leaves it out
import manual_text  # noqa: E402

NS = "modularrouters"
T = "textures/modularrouters/gui"
W = f"{T}/widgets"
DARK, BLUE, RED, GREY, BLACK = "#404040", "#404080", "#804040", "#808080", "#202020"
ROUTER_TITLE = "modularrouters:modular_router"  # container title set by the block; never shown


class Screen:
    def __init__(self, name, java, size, texture, start=0, parent=None, scroll=False):
        self.name, self.java, self.size, self.texture = name, java, size, texture
        self.start, self.parent, self.scroll, self.els = start, parent, scroll, []

    def add(self, kind, name, x, y, w=16, h=16, **o):
        self.els.append({"index": self.start + len(self.els), "name": name, "kind": kind,
                         "x": x, "y": y, "w": w, "h": h, **o})
        return self

    def slots(self, name, x, y, cols, rows):
        for r in range(rows):
            for c in range(cols):
                self.add("slot", f"{name}_{r * cols + c}", x + 18 * c, y + 18 * r)
        return self

    def player(self, x, y, hotbar_y):
        return self.slots("inv", x, y, 9, 3).slots("hotbar", x, hotbar_y, 9, 1)

    def rows(self, kind, name, x, y, step, n, **o):
        for i in range(n):
            self.add(kind, f"{name}_{i}", x, y + step * i, **o)
        return self


def screens():
    out = []

    # ---- module GUI (ModuleScreen). Element 0 is the tinted background of the module type.
    m = Screen("module", "ModuleScreen", (192, 198), None)
    m.add("image", "background", 0, 0, 192, 198)
    m.add("label", "title", 0, 5, 192, 9, align="center", color=DARK)
    m.add("icon", "back", 2, 1).add("icon", "help", 175, 1)
    m.slots("filter", 8, 17, 3, 3).slots("augment", 78, 75, 2, 2)
    for n, x, y in (("whitelist", 7, 75), ("match_damage", 7, 93), ("match_components", 25, 75),
                    ("match_item_tag", 25, 93), ("match_all", 45, 75), ("termination", 45, 93)):
        m.add("button", n, x, y)
    for n, x, y in (("none", 70, 18), ("up", 87, 18), ("left", 70, 35), ("front", 87, 35), ("right", 104, 35),
                    ("down", 87, 52), ("back", 104, 52)):
        m.add("button", f"direction_{n}", x, y)
    m.add("button", "redstone", 170, 93)
    m.add("icon", "regulator_icon", 150, 73).add("field", "regulator", 166, 75, 20, 12, boxed=True)
    for n, x1, y1, x2, y2 in (("filter", 7, 16, 60, 69), ("filter_control", 5, 73, 62, 110),
                              ("direction", 68, 16, 121, 69), ("augments", 77, 74, 112, 109)):
        m.add("help", f"help_{n}", x1, y1, x2 - x1, y2 - y1)
    m.player(16, 116, 174)
    out.append(m)
    x0 = len(m.els)

    def ext(name, java):
        s = Screen(f"module.{name}", java, (192, 198), None, x0, "module")
        out.append(s)
        return s

    out.append(Screen("module.basic", "ModuleScreen", (192, 198), None, x0, "module"))
    s = ext("activator", "ActivatorModuleScreen")
    s.add("button", "action", 167, 20).add("button", "sneak", 167, 40).add("button", "look_or_entity_mode", 167, 60)
    for n, y in (("action", 23), ("sneak", 43), ("look_or_entity_mode", 63)):
        s.add("label", f"label_{n}", 132, y, 35, 9, color=DARK)
    for n, y1, y2 in (("action", 18, 37), ("sneak", 39, 56), ("look_or_entity_mode", 59, 76)):
        s.add("help", f"help_{n}", 130, y1, 53, y2 - y1)
    ext("breaker", "BreakerModuleScreen").add("button", "match_type", 147, 20, 20, 20, flat=True)\
        .add("help", "help_match_type", 146, 19, 19, 19)
    ext("detector", "DetectorModuleScreen").add("icon", "signal_icon", 132, 15)\
        .add("field", "signal_level", 152, 19, 20, 12).add("text_button", "signal_type", 138, 33, 40, 20)\
        .add("help", "help_signal_level", 129, 14, 43, 17).add("help", "help_signal_type", 135, 31, 45, 23)
    ext("distributor", "DistributorModuleScreen").add("icon", "module_icon", 127, 23).add("button", "strategy", 147, 23)\
        .add("icon", "router_icon", 127, 43).add("button", "transfer_direction", 147, 43)\
        .add("help", "help_strategy", 125, 21, 40, 20).add("help", "help_transfer_direction", 125, 41, 40, 20)
    ext("energy_distributor", "EnergyDistributorModuleScreen").add("icon", "router_icon", 127, 43)\
        .add("button", "transfer_direction", 147, 43).add("help", "help_transfer_direction", 125, 41, 40, 20)
    ext("extruder_2", "ExtruderModule2Screen").slots("template", 129, 17, 3, 3).add("icon", "info", 173, 70)\
        .add("help", "help_template", 128, 16, 53, 53)
    s = ext("flinger", "FlingerModuleScreen")
    for i, n in enumerate(("speed", "pitch", "yaw")):
        s.add("icon", f"{n}_icon", 130, 15 + 18 * i).add("field", n, 152, 19 + 18 * i, 35, 12)
    for i, n in enumerate(("speed", "pitch", "yaw")):
        s.add("help", f"help_{n}", 128, 13 + 18 * i, 58, 19)
    ext("fluid", "FluidModuleScreen").add("icon", "transfer_icon", 130, 19).add("field", "max_transfer", 152, 23, 34, 12)\
        .add("icon", "router_icon", 128, 44).add("button", "transfer_direction", 148, 44).add("icon", "water_icon", 168, 44)\
        .add("button", "force_empty", 168, 69).add("label", "label_force_empty", 105, 73, 60, 9, align="right", color=BLACK)\
        .add("icon", "fluid_regulator_icon", 112, 88)\
        .add("field", "fluid_regulator", 128, 90, 40, 12, boxed=True)\
        .add("text_button", "regulation_type", 170, 89, 18, 14)\
        .add("help", "help_max_transfer", 128, 17, 55, 18).add("help", "help_transfer_direction", 126, 42, 59, 19)\
        .add("help", "help_force_empty", 128, 67, 57, 19)
    ext("player", "PlayerModuleScreen").add("icon", "router_icon", 128, 32).add("button", "transfer_direction", 148, 32)\
        .add("button", "section", 168, 32, flat=True).add("help", "help_player_control", 127, 29, 60, 21)
    ext("vacuum", "VacuumModuleScreen").add("button", "xp_type", 127, 30, 20, 20).add("button", "eject", 127, 64)\
        .add("label", "label_xp_type", 127, 18, 60, 9, color="#ffffff", shadow=True)\
        .add("label", "label_eject", 127, 52, 60, 9, color="#ffffff", shadow=True)\
        .add("help", "help_xp_type", 125, 16, 62, 36).add("help", "help_eject", 125, 52, 62, 36)

    # ---- smart filters
    s = Screen("bulk_item_filter", "BulkItemFilterScreen", (176, 233), "bulkitemfilter", scroll=True)
    s.add("label", "title", 0, 8, 176, 9, align="center", color=DARK).add("icon", "back", 2, 2)
    s.slots("filter", 8, 19, 9, 6).add("button", "clear", 8, 130).add("button", "merge", 28, 130)
    s.add("button", "load", 48, 130).player(8, 151, 209)
    out.append(s)

    s = Screen("inspection_filter", "InspectionFilterScreen", (176, 191), "inspectionfilter")
    s.add("label", "title", 0, 6, 176, 9, align="center", color=DARK).add("icon", "back", -12, 0)
    s.add("text_button", "subject", 8, 22, 90, 20).add("text_button", "operator", 95, 22, 20, 20)
    s.add("field", "value", 120, 28, 20, 14).add("button", "add", 152, 23)
    s.add("text_button", "match", 8, 167, 60, 20)
    s.rows("button", "delete", 8, 52, 19, 6).rows("label", "entry", 28, 55, 19, 6, w=136, h=9, color=BLUE)
    out.append(s)

    def inv_filter(name, java, size, texture, text_w):
        s = Screen(name, java, size, texture, scroll=True)
        s.add("label", "title", 0, 8, size[0], 9, align="center", color=DARK).add("icon", "back", -12, 0)
        s.add("slot", "sample", 7, 19)
        s.add("label", "candidate", 29, 23, text_w, 9, color=DARK)
        s.add("button", "add", size[0] - 22, 19)
        s.rows("button", "delete", 8, 44, 19, 6).rows("label", "entry", 28, 47, 19, 6, w=size[0] - 40, h=9, color=BLUE)
        s.player(8, 162, 220)
        out.append(s)
        return s

    inv_filter("mod_filter", "ModFilterScreen", (176, 252), "modfilter", 122)
    s = inv_filter("tag_filter", "TagFilterScreen", (256, 252), "tagfilter", 190)
    s.add("text_button", "select", 218, 20, 14, 14)
    s.rows("text_button", "option", 8, 44, 14, 8, w=239, h=14)

    s = Screen("regex_filter", "RegexFilterScreen", (176, 186), "regexfilter")
    s.add("label", "title", 0, 6, 176, 9, align="center", color=DARK).add("icon", "back", -12, 0)
    s.add("field", "regex", 10, 27, 144, 18).add("button", "add", 155, 23)
    s.rows("button", "delete", 8, 52, 19, 6).rows("label", "entry", 28, 55, 19, 6, w=136, h=9, color=BLUE)
    s.add("label", "error", 8, 170, 160, 9, color=RED)
    out.append(s)

    s = Screen("sync_upgrade", "SyncUpgradeScreen", (176, 48), "sync_upgrade")
    s.add("label", "title", 0, 6, 176, 9, align="center", color=DARK)
    s.add("icon", "tuning_icon", 55, 24).add("field", "tuning", 77, 27, 25, 16)
    out.append(s)

    # ---- no Java counterpart: stands in for middle-click / the configure key on an installed module
    s = Screen("select_module", None, (176, 104), "router_select")
    s.add("label", "title", 0, 5, 176, 9, align="center", color=DARK).add("label", "label_buffer", 8, 28, 70, 9, color=DARK)
    s.add("label", "label_upgrades", 80, 28, 90, 9, color=DARK).add("label", "label_modules", 8, 60, 160, 9, color=DARK)
    s.slots("buffer", 8, 40, 1, 1).slots("module", 8, 72, 9, 1).slots("upgrade", 80, 40, 5, 1)
    out.append(s)

    # ---- the manual: one form for all of it. The pages are part of the resource pack, so turning them needs no server.
    out.append(Screen("book", "Patchouli", (300, 206), "frame").add("label", "title", 0, 6, 300, 9, align="center", color="#222288"))
    return out


ROUTER_SLOTS = [("buffer", 8, 40, 1), ("module", 8, 72, 9), ("upgrade", 80, 40, 5)]
ROUTER_CONTROLS = [  # slot, x, y, w, h, kind
    ("redstone", 152, 10, 16, 16, "button"), ("eco", 132, 10, 16, 16, "button"),
    ("configure", 28, 10, 16, 16, "button"), ("energy_direction", -8, 40, 14, 14, "icon"),
    ("energy_gauge", -21, 15, 14, 64, "gauge"), ("energy_warning_no_upgrade", 4, 4, 16, 16, "warning"),
    ("energy_warning_low", -22, 4, 16, 16, "warning")]
ROUTER_LABELS = [("modularrouters.guiText.label.buffer", 8, 28), ("modularrouters.guiText.label.upgrades", 80, 28),
                 ("modularrouters.guiText.label.modules", 8, 60), ("modularrouters.port.inventory", 8, 94)]


# --------------------------------------------------------------------------- JSON UI
def rgb(c):
    return [round(int(c[i:i + 2], 16) / 255, 3) for i in (1, 3, 5)]


TL = {"anchor_from": "top_left", "anchor_to": "top_left"}
F = {"binding_type": "collection", "binding_collection_name": "form_buttons"}


def text(target="#form_button_text"):
    return {"binding_name": "#form_button_text", "binding_name_override": target, **F}


def view(expr, target="#visible"):
    return {"binding_type": "view", "source_property_name": expr, "target_property_name": target}


HAS_TEXT = "(not (#form_button_text = ''))"
# Slot text is "c:NN;tooltip", or "s:NN;tooltip" while the slot is selected; NN is a 2 character count.
PREFIX = "('%.5s' * #form_button_text)"
SLOT_COUNT = f"((({PREFIX} - 'c:') - 's:') - ';')"
SLOT_TIP = f"(#form_button_text - {PREFIX})"
IS_TEXTURE = "(not ((#texture - 'textures/') = #texture))"


def forms_library():
    """Reusable element templates. Each is a direct child of a collection_panel over form_buttons."""
    hover = lambda expr: {"type": "custom", "renderer": "hover_text_renderer", "layer": 30, "allow_clipping": False,
                          "bindings": [text(), view(expr, "#hover_text")]}
    icon = {"type": "image", "layer": 4, "size": "$mr_icon_size", "bindings": [
        {"binding_name": "#form_button_texture", "binding_name_override": "#texture", **F},
        {"binding_name": "#form_button_texture_file_system", "binding_name_override": "#texture_file_system", **F},
        view(IS_TEXTURE)]}
    # An item is drawn by its aux id when the script knows one; the icon field then holds the number.
    item = {"type": "custom", "renderer": "inventory_item_renderer", "layer": 4, "size": [16, 16], "bindings": [
        {"binding_type": "collection_details", "binding_collection_name": "form_buttons"},
        {"binding_name": "#form_button_texture", "binding_name_override": "#texture", **F},
        view("(#texture * 1)", "#item_id_aux"),
        view(f"((not (#texture = '')) and ((#texture - 'textures/') = #texture))")]}
    click = [{"from_button_id": f, "to_button_id": "button.form_button_click", "mapping_type": t}
             for f, t in (("button.menu_select", "pressed"), ("button.menu_ok", "focused"))]

    def button(default, over, mappings=click, sound=True):
        d = {"type": "button", **TL, "size": "$mr_size", "layer": 3, "$mr_icon_size|default": "$mr_size",
             "focus_enabled": True, "default_control": "default", "hover_control": "hover", "pressed_control": "pressed",
             "button_mappings": mappings, "controls": [
                 {"default": {"type": "panel", "controls": default}}, {"hover": {"type": "panel", "controls": over}},
                 {"pressed": {"type": "panel", "controls": over}}],
             "bindings": [{"binding_type": "collection_details", "binding_collection_name": "form_buttons"},
                          text(), view(HAS_TEXT)]}
        if sound:
            d.update(sound_name="random.click", sound_volume=1.0, sound_pitch=1.0)
        return d

    img = lambda tex, layer=1: {"type": "image", "texture": tex, "layer": layer}
    pic = [{"icon@modularrouters_forms.icon": {}}, {"item@modularrouters_forms.item": {}}]
    tip = {"tip": hover("#form_button_text")}
    cap = {"caption": {"type": "label", "layer": 5, "size": ["$mr_label_width", 9], "offset": "$mr_label_offset",
                       "text": "#form_button_text", "color": "$mr_color", "shadow": "$mr_shadow", "localize": False,
                       "text_alignment": "center", "bindings": [text()]}}
    entry_cap = {"caption": {**cap["caption"], "text_alignment": "left", "size": ["100% - 18px", 9], **{
        "anchor_from": "right_middle", "anchor_to": "right_middle"}}}
    entry_icon = {"icon@modularrouters_forms.icon": {"size": [12, 12], "offset": [1, 0], "anchor_from": "left_middle",
                                                     "anchor_to": "left_middle"}}
    text_btn = button([{"bg": img(f"{W}/button")}, cap], [{"bg": img(f"{W}/button_hover")}, cap])
    text_btn.update({"$mr_color|default": [1, 1, 1], "$mr_shadow|default": True, "$mr_label_width|default": "100% - 2px",
                     "$mr_label_offset|default": [0, 0]})
    entry_btn = button([entry_icon, entry_cap], [{"bg": img(f"{W}/button_hover")}, entry_icon, entry_cap])
    entry_btn.update({"$mr_color|default": rgb(DARK), "$mr_shadow|default": False, "$mr_label_offset|default": [0, 0]})
    count = {"count": {"type": "label", "layer": 6, "anchor_from": "bottom_right", "anchor_to": "bottom_right",
                       "offset": [0, 1], "shadow": True, "color": [1, 1, 1], "text": "#mr_count", "localize": False,
                       "bindings": [text(), view(SLOT_COUNT, "#mr_count")]}}
    selected = {"selected": {**img("textures/ui/pocket_ui_highlight_selected_slot", 5), "size": [20, 20], "bindings": [
        text(), view("(('%.2s' * #form_button_text) = 's:')")]}}
    glow = {"glow": {**img("textures/ui/highlight_slot", 3), "alpha": 0.8}}

    # Java draws field text from the field's top left corner, or 4,2 inside a bordered EditBox.
    field_glow = {"glow": {**img("textures/ui/highlight_slot", 3), "alpha": 0.4}}
    edit_box = {"bg": img(f"{T}/edit_box")}
    field_text = lambda x, y: {"caption": {"type": "label", **TL, "layer": 5, "size": [f"100% - {x}px", 9], "offset": [x, y],
                                           "text": "#form_button_text", "color": [1, 1, 1], "shadow": True,
                                           "localize": False, "bindings": [text()]}}

    def exact(name):  # screen shown when the title starts with its flag
        return [{"binding_name": "#title_text"}, view(f"(not ((#title_text - '{name}') = #title_text))")]

    lib = {
        "icon": icon, "item": item,
        "button": button([{"bg": img(f"{W}/button")}, *pic], [{"bg": img(f"{W}/button_hover")}, *pic, tip]),
        "flat_button": button(pic, [{"bg": {**img(f"{W}/button_hover"), "alpha": 0.6}}, *pic, tip]),
        "icon_button": button(pic, [*pic, tip]),
        "slot": button([*pic, count, selected], [*pic, count, selected, glow, {"tip": hover(SLOT_TIP)}]),
        "text_button": text_btn, "entry_button": entry_btn,
        "help": {**button([], [{"tint": {**img("textures/modularrouters/particle/solid"), "color": rgb("#404040"),
                                         "alpha": 0.4}}, tip], [], sound=False), "layer": 2, "focus_enabled": False},
        "image": {"type": "image", **TL, "size": "$mr_size", "layer": 1, "bindings": [
            *icon["bindings"][:2], text(), view(f"({IS_TEXTURE} and {HAS_TEXT})")]},
        "label": {"type": "label", **TL, "size": "$mr_size", "layer": 4, "text": "#form_button_text",
                  "color": "$mr_color", "shadow": "$mr_shadow", "$mr_shadow|default": False,
                  "text_alignment": "$mr_align", "$mr_align|default": "left", "localize": False,
                  "bindings": [text(), view(HAS_TEXT)]},
        "field": button([field_text(0, 0)], [field_glow, field_text(0, 0)]),
        "boxed_field": button([edit_box, field_text(4, 2)], [edit_box, field_glow, field_text(4, 2)]),
    }
    return lib, exact


TEMPLATE = {"icon": "icon_button", "slot": "slot", "text_button": "text_button", "label": "label", "image": "image",
            "help": "help"}


def element(e):
    x, y, w, h, kind = (e[k] for k in ("x", "y", "w", "h", "kind"))
    props = {"collection_index": e["index"], "offset": [x, y], "$mr_size": [w, h]}
    if kind == "slot":  # 18px cell so highlights cover the border the background already draws
        props.update({"offset": [x - 1, y - 1], "$mr_size": [18, 18], "$mr_icon_size": [16, 16]})
        tpl = "slot"
    elif kind == "button":
        tpl = "flat_button" if e.get("flat") else "button"
        props["$mr_icon_size"] = [16, 16]
    elif kind == "field":
        tpl = "boxed_field" if e.get("boxed") else "field"
    elif kind == "text_button" and e.get("icon"):
        tpl = "entry_button"
    else:
        tpl = TEMPLATE[kind]
    if kind == "label":
        props["$mr_color"] = rgb(e["color"])
        if e.get("align"):
            props["$mr_align"] = e["align"]
        if e.get("shadow"):
            props["$mr_shadow"] = True
    return {f"{e['name']}@modularrouters_forms.{tpl}": props}


# --------------------------------------------------------------------------- the manual and the "?" beside the screens
def radio(group, index, over="common.empty_panel", on="common.empty_panel", **more):
    """A toggle of a group in which one is always on. The client switches it by itself."""
    return {**TL, "size": "$mr_size", "$radio_toggle_group": True, "$toggle_name": group, "$toggle_group_forced_index": index,
            "$toggle_default_state": index == 0, "$unchecked_control": "common.empty_panel", "$unchecked_locked_control": "common.empty_panel",
            **{f"$unchecked{k}_control": over for k in ("_hover", "_locked_hover")},
            **{f"$checked{k}_control": on for k in ("", "_hover", "_locked", "_locked_hover")}, **more}


def while_on(toggle):
    return [{"binding_type": "view", "source_control_name": toggle, "source_property_name": "#toggle_state", "target_property_name": "#visible"}]


def words(key, scale=0.8, color=DARK, **more):
    return {"type": "label", "text": f"{NS}.{key}", "localize": True, "color": rgb(color), "shadow": False, "layer": 3,
            "size": ["100%", "default"], "font_scale_factor": scale, **more}


def gap(h):
    return {"type": "panel", "size": ["100%", h]}


def picture(item, icons, ids):
    """An item. Ours are pictures; a vanilla one is drawn by the game."""
    if item in icons:
        return {"type": "image", "texture": icons[item], "size": [16, 16], "layer": 4}
    return {"type": "custom", "renderer": "inventory_item_renderer", "size": [16, 16], "layer": 4,
            "property_bag": {"#item_id_aux": ids[item.split(":")[1]] * 65536}}


# In a container's screen Mojang's beacon reacts to the press itself, with these mappings.
PRESS = [{"from_button_id": f, "to_button_id": "button.menu_ok", "mapping_type": "pressed"} for f in ("button.menu_select", "button.menu_ok")]


def help_ui(screen, size, touch_top=22):
    """The "?" tab outside a screen, and what it opens: a panel over the screen that closes with a click anywhere on it."""
    lines = len(manual_text.HELP[screen][0])
    press = {"button_mappings": PRESS} if screen == "router" else {}
    body = []
    for i in range(lines):
        body += [{f"line_{i}": words(f"help.{screen}.{i}", color="#ffffff")}, {f"gap_{i}": gap(2)}]
    group = f"mr_help_{screen}"
    tab = {"tab": {"type": "panel", **TL, "size": [22, 22], "offset": [size[0] + 1, touch_top], "layer": 12, "controls": [
        {"back": {"type": "image", "texture": f"{T}/frame", "size": ["100%", "100%"], "layer": 0}},
        {"icon": {"type": "image", "texture": f"{W}/help_on", "size": [16, 16], "layer": 1}},
        {f"{group}_open@common.toggle": {**radio(group, 1, f"{NS}_manual.glow", f"{NS}_manual.glow"), "size": ["100%", "100%"], "layer": 2, **press}}]}}
    panel = {"help": {"type": "panel", **TL, "size": ["100%", max(size[1], 72)], "layer": 45, "bindings": while_on(f"{group}_open"), "controls": [
        {"back": {"type": "image", "texture": f"{T}/help_panel", "size": ["100%", "100%"], "layer": 0}},
        {"icon": {"type": "image", **TL, "texture": f"{W}/help_on", "size": [16, 16], "offset": [5, 4], "layer": 2}},
        {"title": words("help", 1.0, "#ffdd55", **TL, offset=[24, 8], size=["100% - 40px", 10])},
        {"close_mark": {"type": "image", "anchor_from": "top_right", "anchor_to": "top_right", "texture": f"{W}/delete", "size": [16, 16],
                        "offset": [-4, 4], "layer": 2}},
        {"body": {"type": "stack_panel", **TL, "orientation": "vertical", "size": ["100% - 14px", "100%c"], "offset": [7, 24], "layer": 1,
                  "controls": body}},
        {f"{group}_close@common.toggle": {**radio(group, 0), "size": ["100%", "100%"], "layer": 10, **press}}]}}
    return [tab, panel]


IMAGES = {"what": "modular_router", "modular_router": "router_gui", "screen": "module_gui", "bulk": "bulk_filter", "xp_vacuum": "augments"}


def grids(root, names):
    """The crafting grid of each recipe: nine cells, the result and its amount."""
    out = {}
    recipes = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in (root / "BP/recipes").glob("*.json")}
    for name in names:
        r = recipes.get(name) or recipes[f"{name}_stone"]
        r = r.get("minecraft:recipe_shaped") or r["minecraft:recipe_shapeless"]
        cell = lambda i: i.get("item") or {"minecraft:wool": "minecraft:white_wool"}.get(i["tag"], i["tag"])
        if "pattern" in r:
            rows = [row.ljust(3) for row in r["pattern"]] + ["   "] * (3 - len(r["pattern"]))
            cells = [cell(r["key"][c]) if c != " " else None for row in rows for c in row[:3]]
        else:
            cells = [cell(i) for i in r["ingredients"] for _ in range(i.get("count", 1))]
        results = r["result"] if isinstance(r["result"], list) else [r["result"]]
        out[name] = (cells + [None] * (9 - len(cells)), results[0]["item"], sum(x.get("count", 1) for x in results))
    return out


def manual_ui(root):
    ids = json.loads((root / "port_data/item_ids.json").read_text())
    icons = {f"{NS}:{p.stem}": f"textures/{NS}/items/{p.stem}" for p in (root / f"RP/textures/{NS}/items").glob("*.png")}
    recipe = grids(root, {r for _, e in manual_text.entries() for r in e[2]})
    ui = {"namespace": f"{NS}_manual", "glow": {"type": "image", "texture": "textures/ui/highlight_slot", "alpha": 0.5},
          "row_over": {"type": "image", "texture": f"{W}/button_hover"}, "row_on": {"type": "image", "texture": f"{W}/button"},
          "cell": {"type": "image", "texture": "textures/ui/cell_image_normal", "size": [18, 18], "layer": 1}}
    index, pages, group = [], [], "mr_manual"
    last = None
    for n, (category, (name, icon, crafts, names, paragraphs, _)) in enumerate(manual_text.entries()):
        if category != last:
            index += [{f"gap_{category}": gap(4 if last else 1)}, {f"name_{category}": words(f"guide.{category}", 0.9, "#222288", size=["100%", 11])}]
            last = category
        index.append({f"row_{name}": {"type": "panel", "size": ["100%", 15], "controls": [
            {f"mr_page_{name}@common.toggle": {**radio(group, n, f"{NS}_manual.row_over", f"{NS}_manual.row_on"), "size": ["100%", "100%"], "layer": 1}},
            {"icon": {"type": "image", "texture": icons[f"{NS}:{icon}"], "size": [12, 12], "layer": 4, "offset": [2, 0],
                      "anchor_from": "left_middle", "anchor_to": "left_middle"}},
            {"text": words(f"guide.{name}.name", 0.75, "#202020", size=["100% - 18px", 8], offset=[17, 0], layer=5,
                           anchor_from="left_middle", anchor_to="left_middle")}]}})
        body = [{"title": words(f"guide.{name}.name", 1.1, "#222288")}, {"gap": gap(4)}]
        for i in range(len(paragraphs)):
            body += [{f"text_{i}": words(f"guide.{name}.{i}")}, {f"gap_{i}": gap(4)}]
        if name in IMAGES:
            texture = f"textures/{NS}/book/{IMAGES[name]}"
            with Image.open(root / f"RP/{texture}.png") as im:
                x0, y0, x1, y1 = im.convert("RGBA").getbbox()  # the jar's pictures are empty below
            h = round(120 * (y1 - y0) / (x1 - x0))
            body += [{"image": {"type": "image", "texture": texture, "uv": [x0, y0], "uv_size": [x1 - x0, y1 - y0], "size": [120, h],
                                "layer": 2}}, {"image_gap": gap(4)}]
        for craft in crafts:
            cells, result, amount = recipe[craft]
            at = lambda x, y, inside: {"type": "panel", **TL, "size": [18, 18], "offset": [x, y], "layer": 1, "controls": [
                {"back@modularrouters_manual.cell": {}}, *([{"item": picture(inside, icons, ids)}] if inside else [])]}
            body.append({f"craft_{craft}": {"type": "panel", "size": ["100%", 60], "controls": [
                *({f"cell_{i}": at(18 * (i % 3), 2 + 18 * (i // 3), c)} for i, c in enumerate(cells)),
                {"arrow": {"type": "image", **TL, "texture": "textures/ui/arrow_right", "size": [14, 10], "offset": [60, 24], "layer": 2}},
                {"result": at(80, 20, result)},
                *([{"amount": {"type": "label", **TL, "offset": [102, 25], "text": f"x{amount}", "color": rgb(DARK), "layer": 2}}] if amount > 1 else [])]}})
        ui[f"page_{name}"] = {"type": "stack_panel", "orientation": "vertical", "size": ["100% - 8px", "100%c"], **TL, "offset": [2, 2], "controls": body}
        pages.append({f"page_{name}": {"type": "panel", **TL, "size": ["100%", "100%"], "bindings": while_on(f"mr_page_{name}"), "controls": [
            {"scroll@common.scrolling_panel": {"size": ["100%", "100%"], "$show_background": False,
             "$allow_scrolling_even_when_content_fits": False, "$scrolling_content": f"{NS}_manual.page_{name}"}}]}})
    ui["index"] = {"type": "stack_panel", "orientation": "vertical", "size": ["100% - 6px", "100%c"], **TL, "controls": index}
    ui["manual"] = {"type": "panel", "size": [300, 206], "layer": 5, "controls": [
        {"background": {"type": "image", "texture": f"{T}/frame", "layer": 0}},
        {"title": words("patchouli.book.name", 1.0, "#222288", **TL, size=[300, 10], offset=[0, 6], text_alignment="center")},
        {"index": {"type": "panel", **TL, "size": [112, 182], "offset": [6, 18], "layer": 2, "controls": [
            {"scroll@common.scrolling_panel": {"size": ["100%", "100%"], "$show_background": False,
             "$allow_scrolling_even_when_content_fits": False, "$scrolling_content": f"{NS}_manual.index"}}]}},
        {"pages": {"type": "panel", **TL, "size": [172, 182], "offset": [122, 18], "layer": 2, "controls": pages}},
        {"close@common.close_button": {"$close_button_offset": [16, 0], "$close_button_visible_binding_type": "none", "layer": 20}}]}
    return ui


def forms_ui(all_screens):
    lib, exact = forms_library()
    ui = {"namespace": "modularrouters_forms", **lib}
    children = []
    for s in all_screens:
        if s.name == "book":
            ui["manual"] = {"type": "panel", "size": ["100%", "100%"], "bindings": exact("mr:book;"), "controls": [
                {"book@modularrouters_manual.manual": {}}]}
            continue
        flag = f"mr:{s.name}." if s.name == "module" else f"mr:{s.name};"
        root = {"type": "panel", "size": list(s.size), "anchor_from": "center", "anchor_to": "center",
                "layer": 5 if s.parent else 1, "bindings": exact(flag), "controls": []}
        if s.texture:
            root["controls"].append({"background": {"type": "image", "texture": f"{T}/{s.texture}", "layer": 0}})
        if s.els:
            root["controls"].append({"elements": {"type": "collection_panel", "collection_name": "form_buttons",
                                                  "size": ["100%", "100%"], "layer": 1,
                                                  "controls": [element(e) for e in s.els]}})
        if not s.parent:
            root["controls"].append({"close@common.close_button": {
                "$close_button_offset": [16, 0], "$close_button_visible_binding_type": "none", "layer": 20}})
        if s.name in manual_text.HELP:
            root["controls"] += help_ui(s.name, s.size)
        key = s.name.replace(".", "_") + "_screen"
        if s.scroll:  # taller than a 1080p phone at GUI scale 3+, so let it scroll when it does not fit
            content = {**root, "anchor_from": "top_middle", "anchor_to": "top_middle"}
            content.pop("bindings")
            ui[f"{key}_content"] = {"type": "panel", "size": ["100%", s.size[1]], "controls": [{"gui": content}]}
            ui[key] = {"type": "panel", "size": [s.size[0] + 60, "100%"], "max_size": [s.size[0] + 60, s.size[1]],
                       "anchor_from": "center", "anchor_to": "center", "bindings": exact(flag), "controls": [
                           {"scroll@common.scrolling_panel": {
                               "size": ["100%", "100%"], "$show_background": False,
                               "$allow_scrolling_even_when_content_fits": False,
                               "$scrolling_content": f"modularrouters_forms.{key}_content"}}]}
        else:
            ui[key] = root
        children.append({f"{key}@modularrouters_forms.{key}": {}})
    ui["screens"] = {"type": "panel", "size": ["100%", "100%"], "controls": children}
    # The game makes one control per element of a form, by its type. The last element of our forms is not a button but a mark:
    # a header makes the module and filter screens, a divider the manual. So a form only builds what it shows.
    ui["nothing"] = {"type": "panel", "size": [0, 0]}
    ui["built"] = {"type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%"], "collection_name": "form_buttons", "factory": {
        "name": "buttons", "control_ids": {"button": "@modularrouters_forms.nothing", "label": "@modularrouters_forms.nothing",
                                           "header": "@modularrouters_forms.screens", "divider": "@modularrouters_forms.manual"}},
        "bindings": [{"binding_name": "#form_button_contents", "binding_name_override": "#collection_length",
                      "binding_condition": "always_when_visible"}]}
    # Vanilla layout for every other pack's forms, ours for flagged ones.
    ui["long_form"] = {"type": "panel", "size": ["100%", "100%"], "controls": [
        {"vanilla@server_form.long_form": {"bindings": [
            {"binding_name": "#title_text"}, view("((#title_text - 'mr:') = #title_text)")]}},
        {"modular_routers": {"type": "panel", "size": ["100%", "100%"], "bindings": [
            {"binding_name": "#title_text"}, view("(not ((#title_text - 'mr:') = #title_text))")],
            "controls": [{"built@modularrouters_forms.built": {}}]}}]}
    # Number and text entry (regulator, flinger, detector, regex, ...): a modal in the mod's frame.
    ui["entry_background"] = {"type": "image", "texture": f"{T}/frame"}
    ui["entry_title"] = {"type": "label", "layer": 4, "color": rgb(DARK), "text": "#mr_title", "localize": False,
                         "bindings": [{"binding_name": "#title_text"}, view("(#title_text - 'mr:entry;')", "#mr_title")]}
    ui["entry_form@common_dialogs.main_panel_no_buttons"] = {
        "$title_panel": "modularrouters_forms.entry_title", "$title_size": ["100% - 15px", 10],
        "$title_max_size": ["100% - 15px", 10], "size": [200, 130], "$text_name": "#title_text",
        "$title_text_binding_type": "none", "$custom_background": "modularrouters_forms.entry_background",
        "$child_control": "server_form.custom_form_panel", "layer": 2, "bindings": exact("mr:entry;")}
    ui["custom_form"] = {"type": "panel", "size": ["100%", "100%"], "controls": [
        {"vanilla@server_form.custom_form": {"bindings": [
            {"binding_name": "#title_text"}, view("((#title_text - 'mr:entry;') = #title_text)")]}},
        {"modular_routers@modularrouters_forms.entry_form": {}}]}
    return ui


def router_ui():
    C = "container_items"
    coll = lambda name, target: {"binding_name": name, "binding_name_override": target, "binding_type": "collection",
                                 "binding_collection_name": C}
    filled = [coll("#hover_text", "#mr_hover"), view("(not (#mr_hover = ''))")]
    ui = {"namespace": "modularrouters_router",
          "slot@common.container_item": {**TL, "$item_collection_name": C, "$background_images": "common.empty_panel"},
          "inventory_slot@common.container_item": {"$item_collection_name": "inventory_items",
                                                   "$background_images": "common.empty_panel"},
          "hotbar_slot@common.container_item": {"$item_collection_name": "hotbar_items",
                                                "$background_images": "common.empty_panel"},
          # A click picks the control's item up; the script sees the empty slot, applies the click, clears the
          # cursor and puts the control back. A tap cannot pick up, so on touch screens it moves the item instead.
          "control_click@common.container_slot_button_prototype": {"button_mappings": [
              *({"from_button_id": f, "to_button_id": f"button.container_{action}", "mapping_type": "pressed", "ignored": when}
                for action, when in (("take_all_place_all", "$touch"), ("auto_place", "(not $touch)"))
                for f in ("button.menu_select", "button.menu_ok", "button.menu_secondary_select",
                          "button.controller_select", "button.controller_secondary_select", "button.menu_auto_place")),
              {"to_button_id": "button.container_slot_hovered", "mapping_type": "pressed"}]},
          "hover_only@common.container_slot_button_prototype": {"button_mappings": [
              {"to_button_id": "button.container_slot_hovered", "mapping_type": "pressed"}]},
          "control_background": {"type": "image", "texture": f"{W}/button", "size": [16, 16]},
          "control_button@modularrouters_router.slot": {
              "$button_ref": "modularrouters_router.control_click", "$stack_count_required": False,
              "$durability_bar_required": False, "$storage_bar_required": False,
              "$background_images": "modularrouters_router.control_background"},
          "control_icon@modularrouters_router.control_button": {
              "$background_images": "common.empty_panel", "$item_renderer_size": [14, 14]},
          # Slot content is hidden here: the gauge is drawn from the item's durability, 1:1 with the energy level.
          "gauge": {"type": "panel", **TL, "size": [14, 64], "layer": 2, "$item_collection_name": C, "controls": [
              {"empty": {"type": "image", "texture": f"{T}/energy_empty", "layer": 1, "bindings": filled}},
              {"full": {"type": "image", "texture": f"{T}/energy_full", "layer": 2, "clip_direction": "down", "bindings": [
                  coll("#item_durability_current_amount", "#mr_now"), coll("#item_durability_total_amount", "#mr_max"),
                  coll("#hover_text", "#mr_hover"), view("(not (#mr_hover = ''))"),
                  view("(1.0 - ((#mr_now * 1.0) / #mr_max))", "#clip_ratio")]}},
              {"hover@modularrouters_router.hover_only": {"size": ["100%", "100%"], "layer": 5}}]},
          "blink_on": {"anim_type": "alpha", "from": 1, "to": 1, "duration": 1.75,
                       "next": "@modularrouters_router.blink_off"},
          "blink_off": {"anim_type": "alpha", "from": 0, "to": 0, "duration": 0.25,
                        "next": "@modularrouters_router.blink_on"},
          "warning": {"type": "panel", **TL, "size": [16, 16], "layer": 6, "$item_collection_name": C, "controls": [
              {"icon": {"type": "image", "texture": f"{W}/energy_warning", "layer": 1, "alpha": "@modularrouters_router.blink_on",
                        "bindings": filled}},
              {"hover@modularrouters_router.hover_only": {"size": ["100%", "100%"], "layer": 5}}]}}
    controls, slots, i = [], {}, 0
    for name, x, y, n in ROUTER_SLOTS:
        for k in range(n):
            key = name if n == 1 else f"{name}_{k}"
            slots[key] = i
            controls.append({f"{key}@modularrouters_router.slot": {"collection_index": i, "offset": [x - 1 + 18 * k, y - 1]}})
            i += 1
    for name, x, y, w, h, kind in ROUTER_CONTROLS:
        slots[name] = i
        o = {"collection_index": i, "offset": [x, y]}
        if kind in ("button", "icon"):
            o["offset"] = [x - (18 - w) // 2, y - (18 - h) // 2]
            kind = "control_" + kind
        controls.append({f"{name}@modularrouters_router.{kind}": o})
        i += 1
    ui["energy_panel"] = {"type": "panel", **TL, "size": [32, 100], "offset": [-27, 0], "layer": 0, "controls": [
        {"image": {"type": "image", "texture": f"{T}/router_energy_panel", "bindings": filled}}]}
    label = lambda key, x, y, **k: {"type": "label", **TL, "offset": [x, y], "layer": 3, "text": key, "localize": True,
                                    "color": rgb(DARK), **k}
    grid = lambda coll_name, tpl, rows, y: {
        "type": "grid", **TL, "offset": [7, y], "size": [162, 18 * rows], "grid_dimensions": [9, rows], "layer": 5,
        "collection_name": coll_name, "grid_item_template": f"modularrouters_router.{tpl}"}
    ui["gui"] = {"type": "panel", "size": [176, 186], "controls": [
        {"energy": {"type": "collection_panel", "collection_name": C, "size": ["100%", "100%"], "layer": 0, "controls": [
            {"panel@modularrouters_router.energy_panel": {"collection_index": slots["energy_gauge"]}}]}},
        {"background": {"type": "image", "texture": f"{T}/router", "layer": 1}},
        {"title": label(f"tile.{ROUTER_TITLE}.name", 0, 5, size=[176, 9], text_alignment="center")},
        *({f"label_{n}": label(k, x, y)} for n, (k, x, y) in enumerate(ROUTER_LABELS)),
        {"slots": {"type": "collection_panel", "collection_name": C, "size": ["100%", "100%"], "layer": 5,
                   "controls": controls}},
        {"inventory": grid("inventory_items", "inventory_slot", 3, 103)},
        {"hotbar": grid("hotbar_items", "hotbar_slot", 1, 161)},
        {"close@common.close_button": {"offset": [16, 0], "layer": 10}},
        *help_ui("router", (176, 186))]}
    # Same helpers around the panel as Mojang's data_driven_container.desktop_panel.
    ui["panel"] = {"type": "panel", "controls": [
        {"container_gamepad_helpers@common.container_gamepad_helpers": {}},
        {"selected_item_details_factory@common.selected_item_details_factory": {
            "control_name": "@common.selected_item_details"}},
        {"item_lock_notification_factory@common.item_lock_notification_factory": {
            "control_name": "@common.item_lock_notification"}},
        {"root_panel@common.root_panel": {"size": [176, 186], "layer": 1, "controls": [
            {"gui@modularrouters_router.gui": {"layer": 1}},
            {"take_progress@common.inventory_take_progress_icon_button": {}},
            {"flying_item_renderer@common.flying_item_renderer": {"layer": 25}},
            {"selected_icon@common.inventory_selected_icon_button": {}},
            {"gamepad_cursor@common.gamepad_cursor_button": {}}]}}]}
    return ui, slots


def overrides(slot_count):
    """The two vanilla files touched. Both keep Mojang's behaviour for anything that is not ours."""
    # The title alone was not enough: a player got the plain container screen. The game also tells the number of slots.
    ours = f"(($container_size = {slot_count}) or ($container_title = '{ROUTER_TITLE}'))"
    screen = {"namespace": "data_driven_container", "screen@common.inventory_screen_common": {
        "$close_on_player_hurt|default": True, "$use_custom_pocket_toast|default": False,
        "close_on_player_hurt": "$close_on_player_hurt", "use_custom_pocket_toast": "$use_custom_pocket_toast",
        "variables": [
        {"requires": f"($desktop_screen and (not {ours}))", "$screen_content": "data_driven_container.desktop_panel",
         "$screen_bg_content": "common.screen_background", "$screen_background_alpha": 0.4},
        {"requires": f"($pocket_screen and (not {ours}))", "$use_custom_pocket_toast": True,
         "$screen_content": "data_driven_container.pocket_panel"},
        {"requires": ours, "$screen_content": "modularrouters_router.panel",
         "$screen_bg_content": "common.screen_background", "$screen_background_alpha": 0.4}]}}
    form = {"namespace": "server_form", "main_screen_content": {"type": "panel", "controls": [{"server_form_factory": {
        "type": "factory", "control_ids": {"long_form": "@modularrouters_forms.long_form",
                                           "custom_form": "@modularrouters_forms.custom_form"}}}],
        "size": ["100%", "100%"]}}
    return screen, form


def contract(all_screens, slots):
    form = {}
    for s in all_screens:
        form[s.name] = {"java_screen": s.java, "size": list(s.size), "extends": s.parent,
                        "elements": {e["name"]: {"index": e["index"], "kind": e["kind"]} for e in s.els}}
    return {
        "router_container": {"title": ROUTER_TITLE, "slot_count": len(slots), "slots": slots,
                             "energy_gauge": "item with durability; keep damage >= 1 so the amounts are always reported"},
        "forms": {
            "title": "mr:<screen>; followed by nothing. Module screens use mr:module.<variant>; and also show 'module'.",
            "rules": ["send buttons in index order and never skip one",
                      "end with a header (module and filter screens) or a divider (book): it makes the client build the screens", "empty text hides an element",
                      "icon = texture path starting with textures/, or an item aux id as a decimal string",
                      "slot text is 'c:NN;tooltip' ('s:' when selected), NN is the count padded to 2 characters",
                      "an unlabelled but visible element needs a non-empty text such as a space",
                      "help_* elements are sent only while mouse-over help is on"],
            "entry": "ModalFormData titled mr:entry;<title> is drawn in the mod's frame",
            "screens": form}}


# --------------------------------------------------------------------------- previews
def preview(root, out, all_screens, slots):
    from PIL import ImageDraw, ImageFont
    tex = lambda p: Image.open(root / f"RP/{p}.png").convert("RGBA")
    font = ImageFont.load_default(9)
    item = lambda n: tex(f"textures/modularrouters/items/{n}")
    icons = {"back": "back", "help": "help_off", "whitelist": "whitelist_false", "match_damage": "match_damage_true",
             "match_components": "match_components_false", "match_item_tag": "match_item_tag_false",
             "match_all": "match_all_false", "termination": "terminate_none", "redstone": "redstone_always",
             "regulator_icon": "regulator", "fluid_regulator_icon": "regulator", "sneak": "delete", "eject": "checked",
             "look_or_entity_mode": "look_level", "strategy": "strategy_round_robin", "info": "info",
             "transfer_direction": "transfer_from_router", "speed_icon": "flinger_speed", "pitch_icon": "flinger_pitch",
             "yaw_icon": "flinger_yaw", "clear": "delete", "merge": "add", "load": "load", "add": "add",
             "eco": "eco_off", "force_empty": "checked", "configure": "info", "energy_direction": "energy_from_router"}
    out.mkdir(parents=True, exist_ok=True)
    pad = 32

    def nine(im, w, h, n):
        r = Image.new("RGBA", (w, h))
        W0, H0 = im.size
        for (x, cw, u, uw) in ((0, n, 0, n), (n, w - 2 * n, n, W0 - 2 * n), (w - n, n, W0 - n, n)):
            for (y, ch, v, vh) in ((0, n, 0, n), (n, h - 2 * n, n, H0 - 2 * n), (h - n, n, H0 - n, n)):
                r.paste(im.crop((u, v, u + uw, v + vh)).resize((cw, ch)), (x, y))
        return r

    def draw(canvas, e, ox, oy):
        d = ImageDraw.Draw(canvas)
        x, y, w, h, k, n = e["x"] + ox, e["y"] + oy, e["w"], e["h"], e["kind"], e["name"]
        if k in ("button", "text_button") and not e.get("flat") and not e.get("icon"):
            canvas.alpha_composite(nine(tex(f"{W}/button"), w, h, 2), (x, y))
        if e.get("boxed"):
            canvas.alpha_composite(nine(tex(f"{T}/edit_box"), w, h, 1), (x, y))
        base = n.rstrip("0123456789").rstrip("_")
        ic = "delete" if base == "delete" else (n if n.startswith("direction_") else icons.get(n))
        if ic and k in ("button", "icon"):
            i = tex(f"{W}/{ic}")
            canvas.alpha_composite(i, (x + (w - i.width) // 2, y + (h - i.height) // 2))
        elif k in ("button", "icon"):
            d.rectangle((x + 3, y + 3, x + w - 4, y + h - 4), outline="#aa00aa")
        if k in ("label", "field", "text_button"):
            t = {"field": "15"}.get(k, n.removeprefix("label_"))
            tw = d.textlength(t, font=font)
            a = e.get("align", "center" if k == "text_button" else "left")
            tx = {"left": x, "center": x + (w - tw) / 2, "right": x + w - tw}[a] + (14 if e.get("icon") else 0)
            if k == "field":
                tx, y = x + (4 if e.get("boxed") else 0), y + (0 if e.get("boxed") else -2) - (h - 11) // 2
            d.text((tx, y + (h - 11) // 2), t, font=font, fill=e.get("color", "#404040" if e.get("icon") else "#ffffff"))
        if k == "help":
            d.rectangle((x, y, x + w, y + h), outline="#00a0ff80")
        if k == "slot":
            d.rectangle((x - 1, y - 1, x + 16, y + 16), outline="#ff000060")

    def canvas_for(size):
        return Image.new("RGBA", (size[0] + 2 * pad, size[1] + 2 * 8), (60, 80, 60, 255))

    base = next(s for s in all_screens if s.name == "module")
    sample = {"module.basic": "sender_module_1", "module.activator": "activator_module", "module.breaker": "breaker_module",
              "module.detector": "detector_module", "module.distributor": "distributor_module",
              "module.energy_distributor": "energy_distributor_module", "module.extruder_2": "extruder_module_2",
              "module.flinger": "flinger_module", "module.fluid": "fluid_module", "module.player": "player_module",
              "module.vacuum": "vacuum_module"}
    for s in all_screens:
        if s.name in ("module", "book"):  # tools/draw_help.py draws the manual
            continue
        c = canvas_for(s.size)
        els = list(s.els)
        if s.parent:
            bg = tex(f"{T}/module/{sample[s.name]}")
            nodir = s.name in ("module.distributor", "module.energy_distributor", "module.player")
            els = [e for e in base.els if e["kind"] != "image" and not (nodir and e["name"].startswith("direction_"))
                   and not (s.name == "module.fluid" and "regulator" in e["name"])] + els
        elif s.texture == "frame":
            bg = nine(tex(f"{T}/frame"), *s.size, 4)
            pass
        else:
            bg = tex(f"{T}/{s.texture}")
            els = [e for e in els if not e["name"].startswith("option_")]
        c.alpha_composite(bg, (pad, 8))
        for e in els:
            draw(c, e, pad, 8)
        c.resize((c.width * 2, c.height * 2), Image.NEAREST).save(out / f"{s.name}.png")

    c = canvas_for((176, 186))
    c.alpha_composite(tex(f"{T}/router_energy_panel"), (pad - 27, 8))
    c.alpha_composite(tex(f"{T}/router"), (pad, 8))
    c.alpha_composite(tex(f"{T}/energy_empty"), (pad - 21, 23))
    c.alpha_composite(tex(f"{T}/energy_full").crop((0, 24, 14, 64)), (pad - 21, 47))
    d = ImageDraw.Draw(c)
    d.text((pad + 60, 10), "Modular Router", font=font, fill=DARK)
    for k, x, y in ROUTER_LABELS:
        d.text((pad + x, 6 + y), k.rsplit(".", 1)[-1], font=font, fill=DARK)
    for name, x, y, w, h, kind in ROUTER_CONTROLS[:4]:
        draw(c, {"kind": kind, "name": name, "x": x, "y": y, "w": w, "h": h}, pad, 8)
    for i, n in enumerate(("sender_module_1", "puller_module_2", "vacuum_module")):
        c.alpha_composite(item(n), (pad + 8 + 18 * i, 80))
    for i, n in enumerate(("speed_upgrade", "energy_upgrade")):
        c.alpha_composite(item(n), (pad + 80 + 18 * i, 48))
    c.resize((c.width * 2, c.height * 2), Image.NEAREST).save(out / "router.png")


def main():
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    root = Path(sys.argv[1]).resolve()
    s = screens()
    router, slots = router_ui()
    screen, form = overrides(len(slots))
    files = {"modularrouters/forms.json": forms_ui(s), "modularrouters/router.json": router,
             "modularrouters/manual.json": manual_ui(root),
             "data_driven_container_screen.json": screen, "server_form.json": form,
             "_ui_defs.json": {"ui_defs": ["ui/modularrouters/manual.json", "ui/modularrouters/forms.json", "ui/modularrouters/router.json"]}}
    for name, d in files.items():
        p = root / "RP/ui" / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(d, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    (root / "port_data/ui_contract.json").write_text(json.dumps(contract(s, slots), indent=1) + "\n", encoding="utf-8")
    print(f"{len(s) - 1} form screens + router container ({len(slots)} slots)")
    if len(sys.argv) == 3:
        preview(root, Path(sys.argv[2]), s, slots)


main()
