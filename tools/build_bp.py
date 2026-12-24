#!/usr/bin/env python3
"""Write the generated part of the behaviour pack: manifest, blocks, items, loot table and scripts/generated.js.

Usage: python3 -I tools/build_bp.py <repo>
The hand-written part is BP/scripts/*.js. Run convert_assets.py and build_ui.py first; this reads their output.
"""
import itertools
import json
import shutil
import sys
from pathlib import Path

NS = "modularrouters"
FORMAT = "1.26.70"
VERSION = [0, 2, 0]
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
            "energy_gauge": "energy_none", "energy_warning_none": "energy_warning", "energy_warning_low": "energy_warning"}
GAUGE_STEPS = 1000


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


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
        "minecraft:destructible_by_mining": {"base_time_to_destroy": 1.5},
        "minecraft:tags": ["minecraft:is_pickaxe_item_destructible"],
        "minecraft:destructible_by_explosion": {"explosion_resistance": 30.0},  # Java 6.0; Bedrock counts five times that
        "minecraft:movable": {"movement_type": "immovable"},
        "minecraft:map_color": "#5A6E64",
        "minecraft:light_dampening": 15,
        "minecraft:loot": f"loot_tables/{NS}/modular_router.json",
        "minecraft:tick": {"interval_range": [1, 1], "looping": True},
        "minecraft:block_entity": {"container": {"slot_count": UI["slot_count"], "title": UI["title"]},
                                   "dynamic_properties": True},
        f"{NS}:router": {}}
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
                producer = {"power": power, "connected_faces": faces}
                if strong:
                    producer["strongly_powered_face"] = strong
                permutations.append({
                    "condition": f"q.block_state('{NS}:emit_a') == {i // 16} && q.block_state('{NS}:emit_b') == {i % 16}",
                    "components": {"minecraft:redstone_producer": producer}})
    return {"format_version": FORMAT, "minecraft:block": {"description": description, "components": components,
                                                          "permutations": permutations}}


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
    for d in ("blocks", "items", "loot_tables"):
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
                         {"module_name": "@minecraft/server", "version": "2.12.0"}],
        "metadata": {"authors": ["Daniel (Bedrock port)", "Des Herriott (original Java mod)"], "license": "MIT",
                     "url": "https://github.com/desht/ModularRouters"}})
    shutil.copy(rp / "pack_icon.png", bp / "pack_icon.png")

    rows = emissions()
    write(bp / "blocks/modular_router.json", block(ROUTER, art))
    write(bp / "blocks/modular_router_emitter.json", block(EMITTER, art, rows))
    # Java's block has no "requires correct tool": a pickaxe is faster, but any tool or a bare hand gets the router.
    write(bp / f"loot_tables/{NS}/modular_router.json", {"pools": [{
        "rolls": 1, "entries": [{"type": "item", "name": ROUTER}]}]})

    for name, (limit, data) in UPGRADES.items():
        write(bp / f"items/{name}_upgrade.json", item(
            f"{name}_upgrade", f"{name}_upgrade", f"item.{NS}:{name}_upgrade", stack=1 if data else 64,
            category="items", tags=[f"{NS}:upgrade"]))
    write(bp / "items/override_card.json", item("override_card", "override_card", f"item.{NS}:override_card", stack=1,
                                                category="items"))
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
          f"export const GAUGE_STEPS = {GAUGE_STEPS};", f"export const EMISSIONS = {json.dumps(lookup, separators=(',', ':'))};"]
    (bp / "scripts/generated.js").write_text("\n".join(js) + "\n", encoding="utf-8")
    print(f"BP: {len(list((bp / 'items').rglob('*.json')))} items, 2 blocks, {len(rows)} redstone outputs")


if __name__ == "__main__":
    main()
