#!/usr/bin/env python3
"""Write the generated part of the behaviour pack: manifest, blocks, items, loot table and scripts/generated.js.

Usage: python3 -I tools/build_bp.py <repo>
The hand-written part is BP/scripts/*.js. Run convert_assets.py, build_ui.py and build_looks.py first; this reads their output.
"""
import itertools
import json
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import shapes as joined  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))  # -I leaves it out
from bp_recipes import PICKAXES, convert, variant  # noqa: E402

NS = "modularrouters"
FORMAT = "1.26.70"
VERSION = [1, 2, 1]
ENGINE = [1, 26, 70]
ROUTER, EMITTER, CONFIGURED = f"{NS}:modular_router", f"{NS}:modular_router_emitter", f"{NS}:modular_router_configured"
FACES = ["down", "up", "north", "south", "west", "east"]  # Java's Direction order, also Bedrock's

# Upgrade: how many fit in one slot (Java getInstalledStackLimit) and whether the item stores data.
# Bedrock only stores script data on items that do not stack.
UPGRADES = {"blast": (1, False), "camouflage": (1, True), "energy": (64, False), "fluid": (35, False),
            "muffler": (3, False), "security": (1, True), "speed": (9, False), "stack": (6, False), "sync": (1, True)}
CONTROLS = {**{f"redstone_{m}": f"redstone_{m}" for m in ("always", "low", "high", "never", "pulse")},
            "eco_off": "eco_off", "eco_on": "eco_on",
            **{f"energy_{d}": f"energy_{d}" for d in ("from_router", "to_router", "none")},
            "energy_gauge": "energy_none", "energy_warning_none": "energy_warning", "energy_warning_low": "energy_warning", "configure": "configure"}
GAUGE_STEPS = 1000
MODULES = ["activator_module", "breaker_module", "creative_module", "detector_module", "distributor_module", "dropper_module",
           "energy_distributor_module", "energy_output_module", "extruder_module_1", "extruder_module_2", "flinger_module",
           "fluid_module", "fluid_module_2", "placer_module", "player_module", "puller_module_1", "puller_module_2",
           "sender_module_1", "sender_module_2", "sender_module_3", "vacuum_module", "void_module"]
AUGMENTS = [f"{a}_augment" for a in ("fast_pickup", "filter_round_robin", "mimic", "pickup_delay", "pushing", "range_down",
                                     "range_up", "redstone", "regulator", "stack", "xp_vacuum")]
FILTERS = ["bulk_item_filter", "inspection_filter", "mod_filter", "regex_filter", "tag_filter"]
# Looks are spread over several blocks: 128 per block keeps every block's list of states small.
LOOKS_PER_BLOCK = 128
CAMO_EMISSIONS = [(0, [], None), (15, FACES, None), *((15, [f], None) for f in FACES), *((15, [f], f) for f in FACES)]


def write(path, data, indent=2):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=indent, separators=(",", ": " if indent else ":"), ensure_ascii=False) + "\n", encoding="utf-8")


def emissions():
    """Every output a router block can give. The list position is the block state (emit_a * 16 + emit_b).

    Bedrock's producer has one power level for all faces and at most one strongly powered face, and a state can
    have 256 values here, so: any single face at any level, weak or strong; all faces at any level; every other
    set of faces at full power.
    """
    rows = [(0, [], None)]
    rows += [(p, FACES, None) for p in range(1, 16)]
    rows += [(p, [f], None) for f in FACES for p in range(1, 16)]
    rows += [(p, [f], f) for f in FACES for p in range(1, 16)]
    rows += [(15, list(c), None) for n in range(2, 6) for c in itertools.combinations(FACES, n)]
    assert len(rows) <= 256 and len({(p, tuple(f), s) for p, f, s in rows}) == len(rows)
    return rows


def block(identifier, art, rows=None):
    states = {f"{NS}:active": [False, True]}
    components = {
        "minecraft:geometry": {"identifier": art["geometry"]},
        "minecraft:material_instances": materials(art, "active=false"),
        "minecraft:movable": {"movement_type": "immovable"},
        "minecraft:map_color": "#5A6E64",
        "minecraft:light_dampening": 15,
        **router_components()}
    permutations = [
        {"condition": f"q.block_state('minecraft:cardinal_direction') == '{d}'",
         "components": {"minecraft:transformation": {"rotation": [0, (360 - r) % 360, 0]}}}
        for d, r in art["java_rotation_y"].items() if r]
    permutations.append({"condition": f"q.block_state('{NS}:active')",
                         "components": {"minecraft:material_instances": materials(art, "active=true")}})
    description = {"identifier": identifier, "menu_category": {"category": "items"}, "states": states,
                   "traits": {"minecraft:placement_direction": {
                       "enabled_states": ["minecraft:cardinal_direction"], "y_rotation_offset": 180}}}
    if rows is None:
        components["minecraft:redstone_consumer"] = {"min_power": 0, "propagates_power": False}
    else:
        description["menu_category"] = {"category": "none", "is_hidden_in_commands": True}
        states[f"{NS}:emit_a"] = states[f"{NS}:emit_b"] = list(range(16))
        components["minecraft:redstone_producer"] = {"power": 0, "connected_faces": []}
        for i, (power, faces, strong) in enumerate(rows):
            if i:
                permutations.append({
                    "condition": f"q.block_state('{NS}:emit_a') == {i // 16} && q.block_state('{NS}:emit_b') == {i % 16}",
                    "components": {"minecraft:redstone_producer": producer(power, faces, strong)}})
    return {"format_version": FORMAT, "minecraft:block": {"description": description, "components": components,
                                                          "permutations": permutations}}


BOX = lambda y, h, d=16: {"min": [0, y, 0], "max": [16, y + h, d]}
CORNERS_OF = lambda b: {"min": list(b[:3]), "max": list(b[3:])}
COLLISION = {**{n: [CORNERS_OF(b) for b in joined.collision(n)] for n in joined.ALL}, "slab": [BOX(0, 8)], "slab_top": [BOX(8, 8)], "stairs": [BOX(0, 8), BOX(8, 8, 8)], "stairs_top": [BOX(8, 8), BOX(0, 8, 8)]}


def SELECTION(boxes):
    """One box around them all: a block's outline cannot have more. Here, unlike in collision boxes, x grows to the west."""
    low, high = ([f(b[i + k] for b in boxes) for i in range(3)] for f, k in ((min, 0), (max, 3)))
    return {"origin": [8 - high[0], low[1], low[2] - 8], "size": [h - l for l, h in zip(low, high)]}


def look_components(look):
    """What a block needs to look like another one."""
    faces, tint = look["faces"], look.get("tint", {})
    render = look.get("render", "opaque")
    instance = lambda f: {"texture": faces[f], "render_method": render,
                          **({"tint_method": tint.get(f) or tint["*"]} if f in tint or "*" in tint else {})}
    instances = {f: instance(f) for f in faces}
    out = {"minecraft:geometry": {"identifier": f"geometry.{NS}.look_{look['axis']}"} if look.get("axis") else "minecraft:geometry.full_block",
           "minecraft:material_instances": {"*": instances["north"], **{f: i for f, i in instances.items() if i != instances["north"]}},
           "minecraft:light_dampening": 0 if render != "opaque" or "shape" in look else 15}
    if "shape" in look:
        out["minecraft:geometry"] = {"identifier": f"geometry.{NS}.look_{look['shape']}"}
        out["minecraft:collision_box"] = COLLISION[look["shape"]]
        if look["shape"].startswith("slab"):
            out["minecraft:selection_box"] = {"origin": [-8, COLLISION[look["shape"]][0]["min"][1], -8], "size": [16, 8, 16]}
        elif re.match("fence|wall|pane", look["shape"]):
            out["minecraft:selection_box"] = SELECTION(joined.boxes(look["shape"]))
        if "turn" in look:
            out["minecraft:transformation"] = {"rotation": [0, look["turn"], 0]}
    return out


def look_block(kind, part, looks):
    """A block that can take one of up to 128 looks. kind: camo (router), camo_emitter (router with output) or frame."""
    name = {"camo": "modular_router_camo", "camo_emitter": "modular_router_camo_emitter", "frame": "template_frame"}[kind]
    states = {f"{NS}:look_a": list(range(16)), f"{NS}:look_b": list(range(8))}
    is_look = lambda i: f"q.block_state('{NS}:look_a') == {i % 16} && q.block_state('{NS}:look_b') == {i // 16}"
    permutations = [{"condition": is_look(i), "components": look_components(k)} for i, k in enumerate(looks)]
    if kind == "frame":
        states[f"{NS}:mimic"] = [False, True]
        # Java: no hardness, no drops, no item. With a Mimic Augment it copies the block's strength, light and power.
        components = {"minecraft:destructible_by_mining": {"base_time_to_destroy": 0},
                      "minecraft:destructible_by_explosion": {"explosion_resistance": 0},
                      "minecraft:redstone_producer": {"power": 0, "connected_faces": []},
                      "minecraft:loot": f"loot_tables/{NS}/empty.json"}
        for i, k in enumerate(looks):
            hardness, resistance = k["strength"]
            more = {"minecraft:destructible_by_mining": {"base_time_to_destroy": hardness} if hardness >= 0 else False,
                    "minecraft:destructible_by_explosion": {"explosion_resistance": resistance * 5} if resistance < 100000 else False}
            if "light" in k:
                more["minecraft:light_emission"] = k["light"]
            if "power" in k:
                more["minecraft:redstone_producer"] = {"power": k["power"], "connected_faces": FACES}
            permutations.append({"condition": f"q.block_state('{NS}:mimic') && {is_look(i)}", "components": more})
    else:
        components = router_components()
        if kind == "camo":
            components["minecraft:redstone_consumer"] = {"min_power": 0, "propagates_power": False}
        else:
            # A joined shape gives power to all sides or none. For one side, the router shows the simple shape instead.
            outputs = CAMO_EMISSIONS[:2] if all("extra" in k for k in looks) else CAMO_EMISSIONS
            states[f"{NS}:emit"] = list(range(len(outputs)))
            components["minecraft:redstone_producer"] = {"power": 0, "connected_faces": []}
            permutations += [{"condition": f"q.block_state('{NS}:emit') == {i}", "components": {"minecraft:redstone_producer": producer(*row)}}
                             for i, row in enumerate(outputs) if i]
    components = {"minecraft:display_name": f"tile.{NS}:{'template_frame' if kind == 'frame' else 'modular_router'}.name",
                  "minecraft:movable": {"movement_type": "immovable"}, "minecraft:map_color": "#5A6E64",
                  **look_components({k: v for k, v in looks[0].items() if k not in ("shape", "turn", "axis")}), **components}  # nothing that would leak into the other looks
    return f"{name}_{part}", {"format_version": FORMAT, "minecraft:block": {
        "description": {"identifier": f"{NS}:{name}_{part}", "states": states,
                        "menu_category": {"category": "none", "is_hidden_in_commands": True}},
        "components": components, "permutations": permutations}}


def producer(power, faces, strong):
    return {"power": power, "connected_faces": faces, **({"strongly_powered_face": strong} if strong else {})}


def router_components():
    """What every form of the router block has."""
    return {"minecraft:destructible_by_mining": {"base_time_to_destroy": 1.5},
            "minecraft:tags": ["minecraft:is_pickaxe_item_destructible"],
            "minecraft:destructible_by_explosion": {"explosion_resistance": 30.0},  # Java 6.0; Bedrock counts five times that
            "minecraft:loot": f"loot_tables/{NS}/modular_router.json",
            "minecraft:tick": {"interval_range": [1, 1], "looping": True},
            "minecraft:block_entity": {"container": {"slot_count": UI["slot_count"], "title": UI["title"]}, "dynamic_properties": True},
            f"{NS}:router": {}}


def materials(art, variant):
    return {k: {"texture": t, "render_method": "opaque"} for k, t in art["material_instances"][variant].items()}


def item(name, icon, key, stack=64, category=None, tags=(), **more):
    menu = {"category": category} if category else {"category": "none", "is_hidden_in_commands": True}
    components = {"minecraft:icon": f"{NS}:{icon}", "minecraft:display_name": {"value": key},
                  "minecraft:max_stack_size": stack, **more}
    if tags:
        components["minecraft:tags"] = {"tags": list(tags)}
    return {"format_version": FORMAT, "minecraft:item": {
        "description": {"identifier": f"{NS}:{name}", "menu_category": menu}, "components": components}}


def main():
    global UI
    repo = Path(sys.argv[1])
    bp, rp = repo / "BP", repo / "RP"
    art = json.loads((repo / "port_data/inventory.json").read_text())["blocks"]["modular_router"]
    UI = json.loads((repo / "port_data/ui_contract.json").read_text())["router_container"]
    rp_id = json.loads((rp / "manifest.json").read_text())["header"]
    for d in ("blocks", "items", "loot_tables", "recipes", "entities", "item_catalog"):
        shutil.rmtree(bp / d, ignore_errors=True)

    write(bp / "manifest.json", {
        "format_version": 2,
        "header": {"name": "Modular Routers Complete [BP]",
                   "description": "Unofficial Bedrock port of Modular Routers by Des Herriott (MIT). Port by Daniel.",
                   "uuid": "908f5163-d853-414b-a6e1-ef9c6f2eed05", "version": VERSION, "min_engine_version": ENGINE},
        "modules": [{"type": "data", "uuid": "a32e39aa-088b-4208-b146-3aa669e42831", "version": VERSION},
                    {"type": "script", "language": "javascript", "entry": "scripts/main.js",
                     "uuid": "3dfe8e3d-2f37-4989-b705-6b6989d8e9de", "version": VERSION}],
        "dependencies": [{"uuid": rp_id["uuid"], "version": rp_id["version"]},
                         {"module_name": "@minecraft/server", "version": "2.12.0"}, {"module_name": "@minecraft/server-ui", "version": "2.4.0"}],
        "metadata": {"authors": ["Daniel (Bedrock port)", "Des Herriott (original Java mod)"], "license": "MIT",
                     "url": "https://github.com/desht/ModularRouters"}})
    shutil.copy(rp / "pack_icon.png", bp / "pack_icon.png")

    rows = emissions()
    write(bp / "blocks/modular_router.json", block(ROUTER, art))
    write(bp / "blocks/modular_router_emitter.json", block(EMITTER, art, rows))
    # Java's block has no "requires correct tool": a pickaxe is faster, but any tool or a bare hand gets the router.
    write(bp / f"loot_tables/{NS}/modular_router.json", {"pools": [{
        "rolls": 1, "entries": [{"type": "item", "name": ROUTER}]}]})

    write(bp / f"loot_tables/{NS}/empty.json", {"pools": []})
    looks = json.loads((repo / "port_data/looks.json").read_text())
    parts = [looks[i:i + LOOKS_PER_BLOCK] for i in range(0, len(looks), LOOKS_PER_BLOCK)]
    for i, part in enumerate(parts):
        for kind in ("camo", "camo_emitter") if all("extra" in k for k in part) else ("camo", "camo_emitter", "frame"):
            name, data = look_block(kind, i, part)
            write(bp / f"blocks/looks/{name}.json", data, None)

    # "minecraft:interact_button" shows the use button on touch screens.
    usable = lambda kind: {f"{NS}:usable": {"kind": kind}, "minecraft:interact_button": True}
    shown = lambda name, stack=64, icon=None, tags=(), **more: write(bp / f"items/{name}.json", item(
        name, icon or name, f"item.{NS}:{name}", stack, category="items", tags=tags, **more))
    for name, (limit, data) in UPGRADES.items():
        shown(f"{name}_upgrade", 1 if data else 64, tags=[f"{NS}:upgrade"], **usable("upgrade"))
    shown("override_card", 1)
    for name in ("blank_module", "blank_upgrade", "augment_core"):
        shown(name)
    shown("manual", 1, **usable("manual"))
    for name in AUGMENTS:
        shown(name, tags=[f"{NS}:augment"], **usable("augment"))
    for name in FILTERS:
        shown(name, 1, tags=[f"{NS}:filter"], **usable("filter"))
    variants = {}  # item ID -> the module it is a form of
    for name in MODULES:
        shown(name, 1, tags=[f"{NS}:module"], **usable("module"))
        forms = {variant(name, t): name for t in PICKAXES if t != "stone"} if name in ("breaker_module", "extruder_module_1") \
            else {f"{name}_pull": f"{name}_pull"} if name in ("distributor_module", "energy_distributor_module") else {}
        for form, icon in forms.items():
            variants[form] = name
            write(bp / f"items/forms/{form}.json", item(form, icon, f"item.{NS}:{name}", 1, tags=[f"{NS}:module"], **usable("module")))

    unstackable = {*MODULES, *FILTERS, "manual", "override_card", *(f"{k}_upgrade" for k, v in UPGRADES.items() if v[1])}
    java = json.loads((repo / "port_data/java_data.json").read_text())["recipes"]
    recipes = convert(java, unstackable)
    for form in [*MODULES, *variants]:  # Java's module_reset: any module alone gives the same module as newly made
        ingredient = {"item": f"{NS}:{form}"}
        recipes[f"reset/{form}"] = {"format_version": "1.21.60", "minecraft:recipe_shapeless": {
            "description": {"identifier": f"{NS}:reset_{form}"}, "tags": ["crafting_table"], "group": f"{NS}:reset_module",
            "unlock": [ingredient], "ingredients": [ingredient], "result": {"item": f"{NS}:{variants.get(form, form) if form.endswith('_pull') else form}"}}}
    for name, data in recipes.items():
        write(bp / f"recipes/{name}.json", data)

    group = lambda name, icon, items: {"group_identifier": {"icon": f"{NS}:{icon}", "name": f"{NS}:itemGroup.name.{name}"},
                                       "items": [f"{NS}:{i}" for i in items]}
    write(bp / "item_catalog/crafting_item_catalog.json", {"format_version": "1.21.60", "minecraft:crafting_items_catalog": {
        "categories": [{"category_name": "items", "groups": [
            group("base", "modular_router", ["modular_router", "blank_module", "blank_upgrade", "augment_core", "override_card", "manual"]),
            group("modules", "blank_module", MODULES), group("upgrades", "blank_upgrade", [f"{u}_upgrade" for u in UPGRADES]),
            group("augments", "augment_core", AUGMENTS), group("filters", "bulk_item_filter", FILTERS)]}]}})
    write(bp / "entities/flying_item.json", {"format_version": "1.21.60", "minecraft:entity": {
        "description": {"identifier": f"{NS}:flying_item", "is_spawnable": False, "is_summonable": True, "properties": {
            f"{NS}:fade": {"type": "bool", "client_sync": True, "default": False},
            f"{NS}:duration": {"type": "float", "client_sync": True, "default": 1.0, "range": [0.0, 60.0]}}},
        "components": {"minecraft:collision_box": {"width": 0.01, "height": 0.01},
                       "minecraft:physics": {"has_gravity": False, "has_collision": False},
                       "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
                       "minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": "no"}]},
                       "minecraft:health": {"value": 1, "max": 1},
                       "minecraft:type_family": {"family": [f"{NS}_effect", "inanimate"]},
                       "minecraft:transient": {}}}})

    write(bp / "items/modular_router_configured.json", item(
        "modular_router_configured", "modular_router", f"item.{NS}:modular_router_configured", stack=1,
        **{"minecraft:block_placer": {"block": ROUTER}}))
    for name, icon in CONTROLS.items():
        more = {"minecraft:durability": {"max_durability": GAUGE_STEPS}} if name == "energy_gauge" else {}
        write(bp / f"items/gui/{name}.json", item(f"gui_{name}", f"gui_{icon}", f"item.{NS}:gui_{name}", stack=1,
                                                  tags=[f"{NS}:gui"], **more))

    # Scripts look outputs up by "power:mask:strong", mask being a bit per face in FACES order.
    lookup = {f"{p}:{sum(1 << FACES.index(f) for f in fs)}:{FACES.index(s) if s else -1}": i
              for i, (p, fs, s) in enumerate(rows)}
    js = ["// Generated by tools/build_bp.py. Do not edit.",
          f"export const SLOTS = {json.dumps(UI['slots'])};", f"export const SLOT_COUNT = {UI['slot_count']};",
          f"export const UPGRADE_LIMITS = {json.dumps({f'{NS}:{k}_upgrade': v[0] for k, v in UPGRADES.items()})};",
          f"export const LOOK_BLOCKS = {len(parts)};", f"export const LOOKS_PER_BLOCK = {LOOKS_PER_BLOCK};",
          f"export const FORMS = {json.dumps({f'{NS}:{k}': f'{NS}:{v}' for k, v in variants.items()})};",
          f"export const GAUGE_STEPS = {GAUGE_STEPS};", f"export const EMISSIONS = {json.dumps(lookup, separators=(',', ':'))};"]
    (bp / "scripts/generated.js").write_text("\n".join(js) + "\n", encoding="utf-8")
    index = {}
    for i, k in enumerate(looks):
        index.setdefault(k["block"], {})[k["state"]] = i
    extra = next(i for i, k in enumerate(looks) if "extra" in k)
    simple = [index[k["block"]][k["extra"]] for k in looks[extra:]]
    ui = json.loads((repo / "port_data/ui_contract.json").read_text())["forms"]["screens"]
    (bp / "scripts/data_looks.js").write_text("// Generated by tools/build_bp.py. Do not edit.\n// Block -> state -> number of the look.\n"
                                              f"export const LOOKS = {json.dumps(index, separators=(',', ':'))};\n"
                                              f"// Looks from this number on are shapes joined to their neighbours. SIMPLE: the look each stands for alone.\n"
                                              f"export const EXTRA = {extra};\nexport const SIMPLE = {json.dumps(simple, separators=(',', ':'))};\n", encoding="utf-8")
    (bp / "scripts/data_screens.js").write_text(
        "// Generated by tools/build_bp.py. Do not edit.\n// The elements of every form screen, in the order they must be sent.\nexport const SCREENS = "
        + json.dumps({n: [[k, e["kind"]] for k, e in sorted(v["elements"].items(), key=lambda x: x[1]["index"])] for n, v in ui.items()},
                     separators=(",", ":")) + ";\n", encoding="utf-8")
    # Pictures of items in forms: our own by texture, vanilla ones by the client's number for them (port_data/item_ids.json).
    atlas = json.loads((repo / "RP/textures/item_texture.json").read_text())["texture_data"]
    own = {}
    for path in sorted((bp / "items").rglob("*.json")):
        d = json.loads(path.read_text())["minecraft:item"]
        icon = d["components"].get("minecraft:icon")
        if icon and "gui_" not in path.stem and path.parent.name != "gui":
            own[d["description"]["identifier"]] = atlas[icon if isinstance(icon, str) else icon["textures"]["default"]]["textures"]
    own.setdefault(ROUTER, atlas[f"{NS}:modular_router"]["textures"])
    ids = json.loads((repo / "port_data/item_ids.json").read_text())
    head = "// Generated by tools/build_bp.py. Do not edit.\n"
    (bp / "scripts/data_icons.js").write_text(
        f"{head}export const TEXTURES = {json.dumps(own, separators=(',', ':'))};\nexport const ITEM_IDS = {json.dumps(ids, separators=(',', ':'))};\n", encoding="utf-8")

    # The manual: pages from the jar's book, and the crafting grids it shows.
    book = json.loads((repo / "port_data/book_index.json").read_text())
    grids = {}
    for category in book["categories"]:
        for entry in category["entries"]:
            for page in entry["pages"]:
                for name in filter(None, (page.get("recipe"), page.get("recipe2"))):
                    short = name.split(":")[1]
                    data = next(recipes[n] for n in (short, f"{short}_stone", *sorted(n for n in recipes if n.startswith(short))) if n in recipes)
                    r = data.get("minecraft:recipe_shaped") or data["minecraft:recipe_shapeless"]
                    cell = lambda i: i.get("item") or {"minecraft:wool": "minecraft:white_wool", "minecraft:stone_bricks": "minecraft:stone_bricks",
                                                       "minecraft:arrow": "minecraft:arrow"}[i["tag"]]
                    if "pattern" in r:
                        rows_ = [row.ljust(3) for row in r["pattern"]] + ["   "] * (3 - len(r["pattern"]))
                        cells = [cell(r["key"][c]) if c != " " else None for row in rows_ for c in row[:3]]
                    else:
                        cells = [cell(i) for i in r["ingredients"] for _ in range(i.get("count", 1))]
                    result = r["result"][0] if isinstance(r["result"], list) else r["result"]
                    amount = sum(x.get("count", 1) for x in r["result"]) if isinstance(r["result"], list) else r["result"].get("count", 1)
                    grids[name] = [cells + [None] * (9 - len(cells)), result["item"], amount]
    (bp / "scripts/data_book.js").write_text(
        f"{head}export const BOOK = {json.dumps(book, separators=(',', ':'))};\nexport const GRIDS = {json.dumps(grids, separators=(',', ':'))};\n", encoding="utf-8")
    print(f"BP: {len(list((bp / 'items').rglob('*.json')))} items, {len(list((bp / 'blocks').rglob('*.json')))} blocks, "
          f"{len(recipes)} recipes, {len(looks)} looks, {len(rows)} redstone outputs")


if __name__ == "__main__":
    main()
