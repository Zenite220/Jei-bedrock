#!/usr/bin/env python3
"""Write the small structures with which the Placer places beds and banners.

Their colour is block data, which a script cannot set. A structure can carry it. Usage: python3 -I tools/build_structures.py <repo>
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


def tag(value):
    """@returns (type, bytes) of a little-endian NBT value"""
    if isinstance(value, Byte):
        return 1, struct.pack("<b", value)
    if isinstance(value, Short):
        return 2, struct.pack("<h", value)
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

if __name__ == "__main__":
    main()
