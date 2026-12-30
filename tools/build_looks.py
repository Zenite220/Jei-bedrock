#!/usr/bin/env python3
"""Lists the looks a router (Camouflage Upgrade) or template frame (Extruder Mk2) can take from other blocks.

Usage: python3 -I tools/build_looks.py <bedrock-samples>/resource_pack <repo>
Reads port_data/full_cubes.txt, which a real server measured with rays, and Mojang's blocks.json. Writes
port_data/looks.json, and names in the RP for textures that Mojang only lists as variants. They point at the game's own
files; nothing is copied.
Run after convert_assets.py.
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import shapes as joined  # noqa: E402

FACES = ["down", "up", "north", "south", "west", "east"]
SKIP = re.compile(r"^element_|double_slab|double_cut|wall_sign|^hard_|constructor|creator|reducer|lab_table|^vine$|^web$"
                  r"|dripleaf|firefly|red_shrub|azalea$|dragon_egg|^camera|deprecated|chorus_flower|^stonecutter$"
                  r"|netherreactor|glowingobsidian|underwater|^infested_|^powder_snow$|^glow_lichen$|^kelp$|^chemical_heat$|^mob_spawner$|^trial_spawner$|^vault$")
RENAMED = {"grass_block": "grass", "sea_lantern": "seaLantern"}
# Texture of the front, for blocks that turn. The others show the same texture on every side.
FRONTS = {"furnace": "furnace_front_off", "lit_furnace": "furnace_front_on", "smoker": "smoker_front_off",
          "lit_smoker": "smoker_front_on", "blast_furnace": "blast_furnace_front_off",
          "lit_blast_furnace": "blast_furnace_front_on", "carved_pumpkin": "pumpkin_face", "lit_pumpkin": "pumpkin_face",
          "bee_nest": "bee_nest_front", "beehive": "beehive_front", "loom": "loom_front",
          "chiseled_bookshelf": "chiseled_bookshelf_front", "dispenser": "dispenser_front_horizontal",
          "dropper": "dropper_front_horizontal"}
GLASS = re.compile(r"glass$|^ice$|^frosted_ice$|^slime$|^honey_block$|^beacon$")
CUTOUT = re.compile(r"leaves|grate$|^mangrove_roots$|^copper_grate$")
TINT = {"birch_leaves": "birch_foliage", "spruce_leaves": "evergreen_foliage", "oak_leaves": "default_foliage",
        "jungle_leaves": "default_foliage", "acacia_leaves": "default_foliage", "dark_oak_leaves": "default_foliage",
        "mangrove_leaves": "default_foliage"}
LIGHT = {"glowstone": 15, "sea_lantern": 15, "shroomlight": 15, "lit_redstone_lamp": 15, "lit_pumpkin": 15, "beacon": 15,
         "ochre_froglight": 15, "pearlescent_froglight": 15, "verdant_froglight": 15, "crying_obsidian": 10,
         "lit_furnace": 13, "lit_smoker": 13, "lit_blast_furnace": 13, "lit_redstone_ore": 9,
         "lit_deepslate_redstone_ore": 9, "sculk_catalyst": 6, "magma": 3}
# Java hardness and blast resistance, first match wins. For the Mimic Augment.
STRENGTH = [(p, h, r) for p, h, r in (
    (r"^bedrock$", -1, 3600000), (r"^(crying_)?obsidian$|respawn_anchor|netherite_block", 50, 1200), (r"ancient_debris", 30, 1200),
    (r"leaves$", .2, .2), (r"glass$|glowstone|lantern$|lamp$|^beacon$|^redstone_lamp", .3, .3), (r"wool$", .8, .8),
    (r"concrete_powder|^dirt$|coarse|podzol|sand$|soul_soil|farmland|rooted|^mud$|^ice$|packed_ice$|frosted_ice|dirt_with_roots|magma|hay_block|dried_kelp", .5, .5),
    (r"concrete$", 1.8, 1.8), (r"glazed_terracotta", 1.4, 1.4), (r"terracotta$|hardened_clay", 1.25, 4.2), (r"grass_block|gravel|clay|mycelium|sponge|honeycomb_block|moss_block", .6, .6),
    (r"^deepslate_.*ore$", 4.5, 3), (r"_ore$|lapis_block|end_stone$|observer", 3, 3), (r"end_bricks", 3, 9),
    (r"^(iron|gold|diamond|emerald|coal|redstone|raw_\w+)_block$|copper_(block|bulb)|copper$|grate$", 5, 6),
    (r"resin", 1.5, 6), (r"sandstone$|quartz|^calcite$", .8, .8), (r"netherrack|nylium", .4, .4), (r"^slime$|honey_block|^tnt$", 0, 0),
    (r"_log$|_wood$|_stem$|hyphae|planks|mosaic|^bamboo_block|stripped_bamboo|smooth_stone|nether_brick|jukebox", 2, 3),
    (r"^cobblestone|mossy_cobblestone|deepslate_(bricks|tiles)|cobbled_deepslate|polished_deepslate|chiseled_deepslate|brick_block", 2, 6),
    (r"^deepslate$", 3, 6), (r"purpur|blackstone$|prismarine$", 1.5, 6), (r"furnace|smoker|dispenser|dropper|lodestone", 3.5, 3.5),
    (r"table$|loom|barrel", 2.5, 2.5), (r"pumpkin|melon|wart_block|shroomlight|froglight|basalt", 1, 1), (r"mushroom_block", .2, .2),
    (r"bookshelf|amethyst", 1.5, 1.5), (r"piston", 1.5, 1.5), (r"blue_ice", 2.8, 2.8), (r"bee_nest", .3, .3), (r"beehive|composter", .6, .6), (r"shulker_box", 2, 2))]


# Boxes of (origin, size), the same as COLLISION in build_bp.py. Stairs are high in the north.
SHAPES = {"slab": [((-8, 0, -8), (16, 8, 16))], "slab_top": [((-8, 8, -8), (16, 8, 16))],
          "stairs": [((-8, 0, -8), (16, 8, 16)), ((-8, 8, -8), (16, 8, 8))],
          "stairs_top": [((-8, 8, -8), (16, 8, 16)), ((-8, 0, -8), (16, 8, 8))]}


def load(path):
    return json.loads(re.sub(r"^\s*//.*$", "", path.read_text(encoding="utf-8"), flags=re.M))


def main():
    vanilla, repo = Path(sys.argv[1]), Path(sys.argv[2])
    blocks = load(vanilla / "blocks.json")
    terrain = load(vanilla / "textures/terrain_texture.json")["texture_data"]
    names, looks, problems = {}, [], []

    def texture(key):
        entry = terrain[key]["textures"]
        entry = entry[0] if isinstance(entry, list) else entry
        path = entry["path"] if isinstance(entry, dict) else entry
        if not any((vanilla / f"{path}{ext}").exists() for ext in (".png", ".tga")):
            problems.append(path)
        if isinstance(terrain[key]["textures"], str):
            return key  # the game's own name; only lists of variants need a name for the one we want
        name = f"modularrouters:look/{path.removeprefix('textures/blocks/')}"
        names[name] = {"textures": path}
        return name

    def add(block, state, faces, **more):
        looks.append({"block": block, "state": state, "faces": faces, **more})

    for line in (repo / "port_data/full_cubes.txt").read_text().splitlines():
        block, _, states = line.partition(" ")
        states = json.loads(states)
        source = RENAMED.get(block, block)
        if SKIP.search(block):
            continue
        t = blocks.get(source, {}).get("textures")
        if not t:
            problems.append(f"no textures: {block}")
            continue
        if isinstance(t, str):
            t = {"up": t, "down": t, "side": t}
        side = "pumpkin_side" if block == "pumpkin" else t.get("side") or t.get("west")
        keys = {f: t.get(f, side) for f in FACES}
        more = {}
        if GLASS.search(block):
            more["render"] = "blend"
        elif CUTOUT.search(block):
            more["render"] = "alpha_test"
        if block in TINT:
            more["tint"] = {"*": TINT[block]}
        for pattern, hardness, resistance in STRENGTH:
            if re.search(pattern, block):
                break
        else:
            hardness, resistance = 1.5, 6
        more["strength"] = [hardness, resistance]
        if block in LIGHT:
            more["light"] = LIGHT[block]
        if block == "redstone_block":
            more["power"] = 15
        if block == "grass_block":  # the game draws the green edge as an overlay; the item's texture has it painted in
            faces = {f: "modularrouters:look/grass_side_carried" for f in FACES}
            names["modularrouters:look/grass_side_carried"] = {"textures": "textures/blocks/grass_side_carried"}
            add(block, "", {**faces, "up": texture("grass_top"), "down": texture("grass_bottom")}, tint={"up": "grass"}, **more)
        elif "pillar_axis" in states and len(set(keys.values())) > 1:
            ends, middle = texture(keys["up"]), texture(side)
            for axis, pair in (("y", ("up", "down")), ("x", ("east", "west")), ("z", ("north", "south"))):
                add(block, axis, {f: ends if f in pair else middle for f in FACES}, **({"axis": axis} if axis != "y" else {}), **more)
        elif block in FRONTS:
            body = {f: texture(keys["up" if f == "up" else "down"] if f in ("up", "down") else t["west"]) for f in FACES}
            for facing in FACES[2:]:
                add(block, facing, {**body, facing: texture(FRONTS[block])}, **more)
        elif block == "barrel":
            for facing in FACES:
                opposite = FACES[FACES.index(facing) ^ 1]
                add(block, facing, {f: texture("barrel_top" if f == facing else "barrel_bottom" if f == opposite else "barrel_side")
                                    for f in FACES}, **more)
        else:
            add(block, "", {f: texture(keys[f]) for f in FACES}, **more)

    # Slabs and stairs. "north" is where a stair's high side is, as Java's "facing".
    for block in (repo / "port_data/partial_blocks.txt").read_text().split():
        t = blocks[block]["textures"]
        t = {"up": t, "down": t, "side": t} if isinstance(t, str) else t
        side = t.get("side") or t.get("west")
        faces = {f: texture(t.get(f, side)) for f in FACES}
        for pattern, hardness, resistance in STRENGTH:
            if re.search(pattern, re.sub(r"_(slab|stairs)$", "", block)):
                break
        else:
            hardness, resistance = (.8, .8) if "wool" in block else (1.8, 1.8) if "concrete" in block else (2, 3) if blocks[block].get("sound") in ("wood", "bamboo_wood", "cherry_wood", "nether_wood") else (1.5, 6)
        more = {"strength": [hardness, resistance]}
        if block.endswith("slab"):
            add(block, "bottom", faces, shape="slab", **more)
            add(block, "top", faces, shape="slab_top", **more)
        else:
            for facing, turn in (("north", 0), ("west", 90), ("south", 180), ("east", 270)):
                for end in ("", "_top"):
                    add(block, facing + end, faces, shape="stairs" + end, **({"turn": turn} if turn else {}), **more)

    # Shapes that depend on the neighbours: corners of stairs, fences, walls and panes. "extra": only routers take them, for
    # an Extruder's block does not join its neighbours; "simple" is the look that stands in for it there.
    def strength(name, otherwise):
        return next(([h, r] for p, h, r in STRENGTH if re.search(p, name)), otherwise)
    for look in [x for x in looks if x.get("shape") == "stairs" and x["state"] == "north"]:
        for shape in joined.STAIR_CORNERS:
            add(look["block"], shape, look["faces"], shape=shape, strength=look["strength"], extra="north_top" if shape.endswith("_top") else "north")
    for block in sorted(k for k in blocks if re.search(r"(_fence|_wall|glass_pane|_bars)$", k) and not k.startswith("hard_")):
        t = blocks[block]["textures"]
        t = {"up": t, "down": t, "side": t} if isinstance(t, str) else t
        t = {f: t.get(f, t.get("side", t.get("north"))) for f in FACES}
        if block == "bamboo_fence":  # the game's own texture is cut up for its own model
            t = dict.fromkeys(FACES, "bamboo_planks")
        faces = {f: texture(k) for f, k in t.items()}
        more, shapes = {}, joined.WALLS
        if block.endswith("_fence"):
            shapes, more["strength"] = joined.FENCES, [2, 6] if "nether" in block else [2, 3]
        elif block.endswith("_wall"):
            more["strength"] = strength(re.sub(r"brick_wall$", "bricks", block).removesuffix("_wall"), [1.5, 6])
        else:
            shapes, more["render"] = joined.PANES, "blend" if "stained" in block else "alpha_test"
            more["strength"] = [.3, .3] if "glass" in block else [5, 6]
            faces["edge"] = texture(t["east"])
            faces.update(dict.fromkeys(FACES, faces["north"]))
        for shape in shapes:
            state = shape.partition("_")[2]
            add(block, state, faces, shape=shape, **({"extra": ""} if state else {}), **more)

    # What a template block shows for an item without a look of its own. Java shows its empty frame there too.
    add("frame", "", {f: "modularrouters:template_frame" for f in FACES}, render="alpha_test", strength=[0, 0])
    looks.sort(key=lambda x: ("extra" in x, x["block"], x["state"]))
    (repo / "port_data/looks.json").write_text(json.dumps(looks, separators=(",", ":")).replace("},{\"block", "},\n{\"block") + "\n")
    atlas = repo / "RP/textures/terrain_texture.json"
    data = json.loads(atlas.read_text())
    data["texture_data"] = {k: v for k, v in data["texture_data"].items() if "look/" not in k} | dict(sorted(names.items()))
    atlas.write_text(json.dumps(data, indent=2) + "\n")
    # A log on its side: the grain runs along the axis, so some faces show the texture a quarter turn further.
    def geometry(axis, turned):
        uv = {f: {"uv": [0, 0], "uv_size": [16, 16], **({"uv_rotation": 90} if f in turned else {})} for f in FACES}
        return {"description": {"identifier": f"geometry.modularrouters.look_{axis}", "texture_width": 16, "texture_height": 16,
                                "visible_bounds_width": 2, "visible_bounds_height": 2.5, "visible_bounds_offset": [0, 0.75, 0]},
                "bones": [{"name": "block", "pivot": [0, 0, 0], "cubes": [{"origin": [-8, 0, -8], "size": [16, 16, 16], "uv": uv}]}]}
    def shape(name, boxes):
        cubes = []
        for (x, y, z), (w, h, d) in boxes:
            # Every face shows the part of the texture that lies there, as on the game's own blocks.
            v = 16 - y - h
            uv = {"north": ([8 - x - w, v], [w, h]), "south": ([x + 8, v], [w, h]), "west": ([z + 8, v], [d, h]), "east": ([8 - z - d, v], [d, h]),
                  "up": ([x + 8, z + 8], [w, d]), "down": ([x + 8, 8 - z - d], [w, d])}
            cubes.append({"origin": [x, y, z], "size": [w, h, d], "uv": {f: {"uv": a, "uv_size": b} for f, (a, b) in uv.items()}})
        g = geometry("x", ())
        g["description"]["identifier"] = f"geometry.modularrouters.look_{name}"
        g["bones"][0]["cubes"] = cubes
        return g
    def joined_shape(name):
        """In these files x grows to the west. Faces inside the block, where two pieces meet, are left out."""
        cubes, parts = [], joined.boxes(name)
        for x0, y0, z0, x1, y1, z1 in parts:
            planes = {"north": (2, z0, (x0, y0, x1, y1)), "south": (2, z1, (x0, y0, x1, y1)), "west": (0, x0, (z0, y0, z1, y1)),
                      "east": (0, x1, (z0, y0, z1, y1)), "up": (1, y1, (x0, z0, x1, z1)), "down": (1, y0, (x0, z0, x1, z1))}
            uv = {}
            for f, (axis, at, (a0, b0, a1, b1)) in planes.items():
                rest = [i for i in (0, 2, 1) if i != axis] if axis != 1 else [0, 2]
                hidden = any(o[axis + (0 if f in ("south", "east", "up") else 3)] == at and o[rest[0]] <= a0 and o[rest[0] + 3] >= a1
                             and o[rest[1]] <= b0 and o[rest[1] + 3] >= b1 for o in parts)
                if hidden:
                    continue
                u = 16 - a1 if f in ("north", "east") else a0
                v = b0 if axis == 1 else 16 - b1
                uv[f] = {"uv": [u, v], "uv_size": [a1 - a0, b1 - b0]}
                if name.startswith("pane") and (axis == 1 or a1 - a0 == 2):
                    uv[f] = {"uv": [7, v], "uv_size": [2, b1 - b0] if axis != 1 or b1 - b0 > 2 else [2, 2], "material_instance": "edge"}
            cubes.append({"origin": [8 - x1, y0, z0 - 8], "size": [x1 - x0, y1 - y0, z1 - z0], "uv": uv})
        g = geometry("x", ())
        g["description"]["identifier"] = f"geometry.modularrouters.look_{name}"
        g["bones"][0]["cubes"] = cubes
        return g
    shapes = [shape(n, b) for n, b in SHAPES.items()] + [joined_shape(n) for n in joined.ALL]
    (repo / "RP/models/blocks/modularrouters/looks.geo.json").write_text(json.dumps(
        {"format_version": "1.21.0", "minecraft:geometry": [geometry("x", ("north", "south", "up", "down")), geometry("z", ("east", "west")), *shapes]}, indent=2) + "\n")
    sounds = json.loads((repo / "RP/blocks.json").read_text())
    sounds = {k: v for k, v in sounds.items() if not re.search(r"_\d+$", k) and k != "modularrouters:template_frame"}
    for i in range((len(looks) + 127) // 128):  # 128: LOOKS_PER_BLOCK in build_bp.py
        for name, sound in (("modular_router_camo", "metal"), ("modular_router_camo_emitter", "metal"), ("template_frame", "stone")):
            sounds[f"modularrouters:{name}_{i}"] = {"sound": sound}
    (repo / "RP/blocks.json").write_text(json.dumps(sounds, indent=2) + "\n")
    print(f"{len(looks)} looks of {len({x['block'] for x in looks})} blocks, {len(names)} textures; problems: {problems}")


if __name__ == "__main__":
    main()
