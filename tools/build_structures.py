#!/usr/bin/env python3
"""Write the small structures with which the Placer and the Activator make what a script cannot make otherwise.

The colour of a bed or banner and the plant in a flower pot are block data, and the game does not let scripts spawn paintings,
pearls and lingering potions. Structures can carry all of them. Usage: python3 -I tools/build_structures.py <repo>
"""
import struct
import sys
from pathlib import Path

COLORS = ["white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray", "silver", "cyan", "purple", "blue", "brown", "green", "red", "black"]
VERSION = 18163713


class Byte(int):
    pass


class Short(int):
    pass


class Float(float):
    pass


# Java's PotionItem kinds in the order of Bedrock's data values
POTIONS = 49
# Every plant that fits a flower pot: item -> block in the pot
PLANTS = """dandelion poppy blue_orchid allium azure_bluet red_tulip orange_tulip white_tulip pink_tulip oxeye_daisy cornflower lily_of_the_valley
  wither_rose torchflower open_eyeblossom closed_eyeblossom oak_sapling spruce_sapling birch_sapling jungle_sapling acacia_sapling dark_oak_sapling
  cherry_sapling pale_oak_sapling mangrove_propagule azalea flowering_azalea red_mushroom brown_mushroom crimson_fungus warped_fungus crimson_roots
  warped_roots fern deadbush cactus bamboo""".split()
# Bedrock's name: (width, height). The same list is in BP/scripts/activator.js.
PAINTINGS = {**dict.fromkeys("Kebab Aztec Alban Aztec2 Bomb Plant Wasteland".split(), (1, 1)), **dict.fromkeys("Wanderer Graham".split(), (1, 2)),
             **dict.fromkeys("Pool Courbet Sunset Sea Creebet".split(), (2, 1)), **dict.fromkeys("Match Bust Stage Void SkullAndRoses Wither".split(), (2, 2)),
             "Fighters": (4, 2), "Skeleton": (4, 3), "DonkeyKong": (4, 3), "Pointer": (4, 4), "Pigscene": (4, 4), "BurningSkull": (4, 4)}


def tag(value):
    """@returns (type, bytes) of a little-endian NBT value"""
    if isinstance(value, Byte):
        return 1, struct.pack("<b", value)
    if isinstance(value, Short):
        return 2, struct.pack("<h", value)
    if isinstance(value, Float):
        return 5, struct.pack("<f", value)
    if isinstance(value, int):
        return 3, struct.pack("<i", value)
    if isinstance(value, str):
        b = value.encode()
        return 8, struct.pack("<H", len(b)) + b
    if isinstance(value, list):
        items = [tag(v) for v in value]
        return 9, struct.pack("<bi", items[0][0] if items else 0, len(items)) + b"".join(b for _, b in items)
    out = b""
    for k, v in value.items():
        t, b = tag(v)
        out += struct.pack("<bH", t, len(k)) + k.encode() + b
    return 10, out + b"\0"


def structure(size, blocks):
    """blocks: (name, states, block entity) for every place, z fastest"""
    n = len(blocks)
    palette = [{"name": f"minecraft:{name}", "states": states, "version": VERSION} for name, states, _ in blocks]
    data = {str(i): {"block_entity_data": {**entity, "isMovable": Byte(1), "x": 0, "y": 0, "z": i}} for i, (_, _, entity) in enumerate(blocks)}
    root = {"format_version": 1, "size": size, "structure": {
        "block_indices": [list(range(n)), [-1] * n], "entities": [], "palette": {"default": {"block_palette": palette, "block_position_data": data}}},
        "structure_world_origin": [0, 0, 0]}
    return b"\x0a\0\0" + tag(root)[1]


def entity(name, at=(.5, .5, .5), **more):
    """A structure of one empty place with an entity"""
    data = {"identifier": f"minecraft:{name}", "definitions": [f"+minecraft:{name}"], "Pos": [Float(v) for v in at],
            "Rotation": [Float(0), Float(0)], "Motion": [Float(0)] * 3, "UniqueID": 1, **more}
    return b"\x0a\0\0" + tag({"format_version": 1, "size": [1, 1, 1], "structure": {"block_indices": [[-1], [-1]], "entities": [data],
        "palette": {"default": {"block_palette": [], "block_position_data": {}}}}, "structure_world_origin": [0, 0, 0]})[1]


def main():
    bp = Path(sys.argv[1]) / "BP"
    out = bp / "structures/modularrouters"
    out.mkdir(parents=True, exist_ok=True)
    for i, color in enumerate(COLORS):
        bed = {"id": "Bed", "color": Byte(i)}
        half = lambda head: {"direction": 0, "head_piece_bit": Byte(head), "occupied_bit": Byte(0)}
        (out / f"bed_{color}.mcstructure").write_bytes(structure([1, 1, 2], [("bed", half(0), bed), ("bed", half(1), bed)]))
        banner = {"id": "Banner", "Base": 15 - i, "Type": 0}
        (out / f"standing_banner_{color}.mcstructure").write_bytes(structure([1, 1, 1], [("standing_banner", {"ground_sign_direction": 0}, banner)]))
        (out / f"wall_banner_{color}.mcstructure").write_bytes(structure([1, 1, 1], [("wall_banner", {"facing_direction": 3}, banner)]))
        # Plain banners to compare with: patterns cannot be read, and must not be lost. The game tells apart banners with and
        # without data, though both are plain.
        plain = lambda slot, **more: {"Name": "minecraft:banner", "Damage": Short(15 - i), "Count": Byte(1), "Slot": Byte(slot), "WasPickedUp": Byte(0), **more}
        items = [plain(0), plain(1, tag={"Type": 0})]
        (out / f"plain_banner_{color}.mcstructure").write_bytes(structure([1, 1, 1], [
            ("barrel", {"facing_direction": 1, "open_bit": Byte(0)}, {"id": "Barrel", "Items": items})]))
    for plant in PLANTS:
        (out / f"pot_{plant}.mcstructure").write_bytes(structure([1, 1, 1], [("flower_pot", {"update_bit": Byte(1)}, {
            "id": "FlowerPot", "PlantBlock": {"name": f"minecraft:{plant}", "states": {}, "version": VERSION}})]))
    (out / "ender_pearl.mcstructure").write_bytes(entity("ender_pearl"))
    for i in range(POTIONS):
        for name in ("splash_potion", "lingering_potion"):
            (out / f"{name}_{i}.mcstructure").write_bytes(entity(name, PotionId=Short(i)))
    # A painting's place is the middle of its back, on the wall. Java: the lower and the clockwise half are the smaller ones.
    for name, (w, h) in PAINTINGS.items():
        side, up, off = .5 - w % 2 / 2, .5 + (.5 - h % 2 / 2), 1 / 32
        for i, at in enumerate(((.5 + side, up, off), (1 - off, up, .5 + side), (.5 - side, up, 1 - off), (off, up, .5 - side))):
            (out / f"painting_{name.lower()}_{i}.mcstructure").write_bytes(entity("painting", at, Motif=name, Direction=Byte(i), Dir=Byte(i)))


if __name__ == "__main__":
    main()
