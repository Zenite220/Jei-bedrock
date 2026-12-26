#!/usr/bin/env python3
"""A picture for every item, for the forms that show items: RP/textures/ui/mi/item/*.png and BP/scripts/data/icons.js. Runs after build_bp.py.

A form can only show a picture by its path. Flat items have one already; blocks are drawn here as the inventory shows them, those of the
base game with Mojang's bedrock-samples."""
from guide_art import *
import guide_art as art

OUT, PX = f"{RP}/textures/ui/mi/item", 32
VAN = os.path.dirname(os.path.dirname(os.path.dirname(SAMPLES)))


def lenient(path):
    s = open(path, encoding="utf-8-sig").read()
    s = re.sub(r'("(?:\\.|[^"\\])*")|//[^\n]*|/\*.*?\*/', lambda m: m[1] or "", s, flags=re.S)
    return json.loads(re.sub(r",(\s*[}\]])", r"\1", s))


BLOCKS = lenient(f"{VAN}/resource_pack/blocks.json")
TILES = lenient(f"{SAMPLES}terrain_texture.json")["texture_data"]
names = lambda f: [x["name"].split(":")[1] for x in load(f"{VAN}/metadata/vanilladata_modules/mojang-{f}.json")["data_items"]]
FILES = {}
for folder, _, files in os.walk(SAMPLES + "items"):
    for f in files:
        if f.endswith((".png", ".tga")) and not re.search(r"_mers?\.", f):
            FILES.setdefault(f[:-4], os.path.relpath(f"{folder}/{f[:-4]}", SAMPLES))

COLORS = "white orange magenta light_blue yellow lime pink gray light_gray cyan purple blue brown green red black".split()
WOODS = "oak spruce birch jungle acacia dark_oak mangrove cherry pale_oak crimson warped bamboo".split()
# id -> name of the picture, where they differ
ITEM = {"baked_potato": "potato_baked", "beef": "beef_raw", "cooked_beef": "beef_cooked", "chicken": "chicken_raw", "cooked_chicken": "chicken_cooked", "cod": "fish_raw", "cooked_cod": "fish_cooked",
        "salmon": "fish_salmon_raw", "cooked_salmon": "fish_salmon_cooked", "mutton": "mutton_raw", "cooked_mutton": "mutton_cooked", "porkchop": "porkchop_raw", "cooked_porkchop": "porkchop_cooked",
        "rabbit": "rabbit_raw", "cooked_rabbit": "rabbit_cooked", "tropical_fish": "fish_clownfish_raw", "pufferfish": "fish_pufferfish_raw", "beetroot_seeds": "seeds_beetroot", "melon_seeds": "seeds_melon",
        "pumpkin_seeds": "seeds_pumpkin", "wheat_seeds": "seeds_wheat", "bone_meal": "dye_powder_white", "cocoa_beans": "dye_powder_brown", "ink_sac": "dye_powder_black", "lapis_lazuli": "dye_powder_blue",
        "glow_ink_sac": "dye_powder_glow", "book": "book_normal", "enchanted_book": "book_enchanted", "writable_book": "book_writable", "written_book": "book_written", "bow": "bow_standby", "crossbow": "crossbow_standby",
        "bucket": "bucket_empty", "tropical_fish_bucket": "bucket_tropical", "minecart": "minecart_normal", "clock": "clock_item", "compass": "compass_item", "recovery_compass": "recovery_compass_item",
        "lodestone_compass": "lodestonecompass_item", "dragon_breath": "dragons_breath", "empty_map": "map_empty", "filled_map": "map_filled", "enchanted_golden_apple": "apple_golden", "golden_apple": "apple_golden",
        "golden_carrot": "carrot_golden", "fermented_spider_eye": "spider_eye_fermented", "fire_charge": "fireball", "firework_rocket": "fireworks", "firework_star": "fireworks_charge", "fishing_rod": "fishing_rod_uncast",
        "glass_bottle": "potion_bottle_empty", "potion": "potion_bottle_drinkable", "splash_potion": "potion_bottle_splash", "lingering_potion": "potion_bottle_lingering", "glistering_melon_slice": "melon_speckled",
        "melon_slice": "melon", "heart_of_the_sea": "heartofthesea_closed", "nautilus_shell": "nautilus", "poisonous_potato": "potato_poisonous", "popped_chorus_fruit": "chorus_fruit_popped", "redstone": "redstone_dust",
        "slime_ball": "slimeball", "sugar_cane": "reeds", "totem_of_undying": "totem", "turtle_scute": "turtle_shell_piece", "oak_sign": "sign", "dark_oak_sign": "sign_darkoak", "dark_oak_boat": "boat_darkoak",
        "sulfur_cube_bucket": "bucket_sulfur_cube", "sulfur_cube_spawn_egg": "spawn_egg_sulfur_cube", "iron_door": "door_iron", "wooden_door": "door_wood", "redstone_torch": None, "iron_chain": "chain", "bed": "bed_pink",
        **{f"{c}_dye": f"dye_powder_{'silver' if c == 'light_gray' else c}" for c in COLORS}, **{f"{w}_door": f"door_{w.replace('_', '')}" for w in ("spruce", "birch", "jungle", "acacia", "dark_oak")},
        "comparator": "comparator", "unpowered_comparator": "comparator", "repeater": "repeater", "unpowered_repeater": "repeater", "frame": "item_frame", "glow_frame": "glow_item_frame", "campfire": "campfire", "skull": None, "zombie_pigman_spawn_egg": "egg_pigzombie", "tropical_fish_spawn_egg": "egg_clownfish", "banner": "banner_pattern", "shield": "empty_armor_slot_shield"}
ART = {"chest": "chest_front"}
FLAT = re.compile(r"(sapling|torch|rail|_bars|glass_pane|ladder|vines?|_roots|sprouts|_fungus|mushroom|tulip|orchid|allium|bluet|daisy|dandelion|poppy|cornflower|lily_of_the_valley|wither_rose|web|deadbush|bush|"
                  r"short_grass|tall_grass|fern|seagrass|waterlily|lilac|peony|sunflower|rose_bush|pitcher_plant|torchflower|pointed_dripstone|glow_lichen|sculk_vein|tripwire_hook|spore_blossom|propagule|"
                  r"small_dripleaf_block|big_dripleaf|eyeblossom|closed_eyeblossom|firefly_bush|frogspawn|(tube|brain|bubble|fire|horn)_coral(_fan)?|amethyst_cluster|(small|medium|large)_amethyst_bud|iron_bars|chain|"
                  r"double_plant|lever|end_rod|petals|wildflowers|leaf_litter|resin_clump|pale_hanging_moss|cactus_flower|_flower|hanging_roots|dry_grass)$")
NOT_FLAT = re.compile(r"(brown|red)_mushroom_block|mushroom_stem|mangrove_roots|muddy_mangrove_roots")
b = lambda *l: {"bones": [{"name": "cube", "cubes": [box(f, t)["bones"][0]["cubes"][0] | {"uv": side_uv(f, t)} for f, t in l]}]}


def side_uv(f, t):
    """The part of a block's picture that a smaller box shows, as the game does it."""
    x, y, z = zip(f, t)
    w = lambda u, v: {"uv": [u[0], v[0]], "uv_size": [u[1] - u[0], v[1] - v[0]]}
    down = (16 - y[1], 16 - y[0])
    return {n: {**w(*a), "material_instance": n} for n, a in {"north": ((16 - x[1], 16 - x[0]), down), "south": (x, down), "east": ((16 - z[1], 16 - z[0]), down), "west": (z, down), "up": (x, z), "down": (x, z)}.items()}


SHAPE = [(r"double_.*slab|_double_slab", None), (r"slab\d?$", b(((0, 0, 0), (16, 8, 16)))), (r"stairs$", b(((0, 0, 0), (16, 8, 16)), ((8, 8, 0), (16, 16, 16)))), (r"_wall$", b(((4, 0, 4), (12, 16, 12)), ((5, 0, 0), (11, 13, 4)), ((5, 0, 12), (11, 13, 16)))),
         (r"fence_gate$", b(((7, 5, 0), (9, 16, 2)), ((7, 5, 14), (9, 16, 16)), ((7, 6, 2), (9, 9, 14)), ((7, 12, 2), (9, 15, 14)), ((7, 9, 6), (9, 12, 10)))),
         (r"fence$", b(((6, 0, 0), (10, 16, 4)), ((6, 0, 12), (10, 16, 16)), ((7, 5, 4), (9, 8, 12)), ((7, 12, 4), (9, 15, 12)))), (r"trapdoor$", b(((0, 0, 0), (16, 3, 16)))), (r"carpet$", b(((0, 0, 0), (16, 1, 16)))),
         (r"pressure_plate$", b(((1, 0, 1), (15, 1, 15)))), (r"button$", b(((5, 6, 6), (11, 10, 10)))), (r"snow_layer$", b(((0, 0, 0), (16, 2, 16)))), (r"daylight_detector$", b(((0, 0, 0), (16, 6, 16)))),
         (r"cactus$", b(((1, 0, 1), (15, 16, 15)))), (r"^(trapped_|ender_|(waxed_)?(exposed_|weathered_|oxidized_)?copper_)?chest$", b(((1, 0, 1), (15, 14, 15)))), (r"enchanting_table$", b(((0, 0, 0), (16, 12, 16)))), (r"stonecutter_block$", b(((0, 0, 0), (16, 9, 16)))),
         (r"^(chipped_|damaged_)?anvil$", b(((2, 0, 2), (14, 4, 14)), ((6, 4, 4), (10, 10, 12)), ((3, 10, 0), (13, 16, 16)))), (r"^conduit$", b(((5, 5, 5), (11, 11, 11)))), (r"lightning_rod$", b(((7, 0, 7), (9, 12, 9)), ((6, 12, 6), (10, 16, 10)))),
         (r"dirt_with_roots$|^grass_path$|^farmland$", None)]
TINT = {"spruce_leaves": (97, 153, 97), "birch_leaves": (128, 167, 85), "acacia_leaves": (119, 171, 47), "dark_oak_leaves": (89, 174, 48), "jungle_leaves": (48, 187, 11), "oak_leaves": (119, 171, 47), "mangrove_leaves": (141, 177, 39)}
GREEN = (124, 189, 107)
EXTRA_FACES = {"grass_block": {"up": "grass_top", "down": "dirt", "*": "grass_side_carried"}, "sea_lantern": {"*": "sea_lantern"}}


def tile(key):
    v = TILES[key]["textures"]
    v = v[0] if isinstance(v, list) else v
    v, tint = (v["path"], v.get("overlay_color") or v.get("tint_color")) if isinstance(v, dict) else (v, None)
    return v[len("textures/"):], tint


def read(rel, tint=None):
    for e in (".png", ".tga"):
        if os.path.exists(SAMPLES + rel + e):
            im = Image.open(SAMPLES + rel + e).convert("RGBA")
            im = im.crop((0, 0, im.width, min(im.width, im.height)))
            a = np.array(im)
            if rel.endswith("grass_side_carried") or not tint:
                return a
            a[..., :3] = (a[..., :3] * (np.array(tint) / 255)).astype(np.uint8)
            return a
    return None


def faces(i):
    d = BLOCKS.get(i, {})
    t = EXTRA_FACES.get(i)
    if not t:
        t = d.get("carried_textures") or d.get("textures")
        if t is None:
            return None
        t = {"*": t} if isinstance(t, str) else {**t, "*": t.get("side") or t.get("north") or next(iter(t.values()))}
        if "south" in t:                                 # the front of furnaces and the like faces the reader
            t["north"], t["south"] = t["south"], t["north"]
    out = {}
    for k, v in t.items():
        p, tint = (f"blocks/{v}", GREEN if v == "grass_top" else None) if i in EXTRA_FACES else tile(v)
        if i in TINT:
            tint = TINT[i]
        a = read(p, tint and (tint if not isinstance(tint, str) else tuple(int(tint.lstrip("#")[n:n + 2], 16) for n in (0, 2, 4))))
        if a is None:
            return None
        out[k] = a
    return out


def vanilla(i):
    """-> a path the game has, a picture to save, or None"""
    n = ITEM.get(i, i)
    for c in (n, *(f"{p}_{i[:-len(s) - 1]}" for s, p in (("sign", "sign"), ("boat", "boat"), ("bucket", "bucket"), ("bundle", "bundle"), ("spawn_egg", "egg"), ("minecart", "minecart"), ("door", "door")) if i.endswith("_" + s)),
              i.replace("music_disc", "record"), i.replace("golden_", "gold_"), i.replace("wooden_", "wood_"), i.replace("_spawn_egg", "").replace("_", "").join(("egg_", "")), f"spawn_egg_{i[:-10]}",
              i.replace("waxed_", ""), f"harness_{i[:-8]}" if i.endswith("_harness") else ""):
        if c and c in FILES and not (i in BLOCKS and i not in ITEM and re.search(r"(shulker_box|bed)$", i)):
            return "textures/" + FILES[c]
    if i in BLOCKS and "textures" in BLOCKS[i] and FLAT.search(i) and not NOT_FLAT.search(i):
        t = BLOCKS[i].get("carried_textures") or BLOCKS[i]["textures"]
        p, tint = tile(t if isinstance(t, str) else t.get("side") or t.get("up") or t.get("north"))
        if i in ("fern", "short_grass", "tall_grass", "large_fern", "vine", "waterlily"):
            a = read(p, GREEN)
            return None if a is None else Image.fromarray(a).resize((PX, PX), 0)
        return "textures/" + p
    f = faces(i)
    if not f:
        return None
    geo = next((g_ for r, g_ in SHAPE if re.search(r, i)), None) or CUBE
    art.look = lambda _: (geo, lambda mi, n_: f.get(n_, f["*"]), lambda _b: True)
    im = draw([((0, 0, 0), "minecraft:x")], (PX, PX))
    art.look = LOOK
    if geo is CUBE and (np.array(im)[..., 3] > 0).sum() < 0.4 * PX * PX or not im.getbbox():       # no cube after all
        t = BLOCKS[i].get("carried_textures") or BLOCKS[i]["textures"]
        return "textures/" + tile(t if isinstance(t, str) else t.get("side") or t.get("up"))[0]
    return im


LOOK = art.look
os.makedirs(OUT, exist_ok=True)
for f in glob.glob(OUT + "/*.png"):
    os.remove(f)
paths, missing = {}, []


def keep(im, name):
    im.quantize(64, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(f"{OUT}/{name}.png", optimize=True)
    return f"textures/ui/mi/item/{name}"


for i in sorted({*names("items"), *(k for k, v in BLOCKS.items() if isinstance(v, dict) and "textures" in v and k in set(names("blocks")))}):
    p = vanilla(i)
    if p is None:
        missing.append(i)
        continue
    paths["minecraft:" + i] = p if isinstance(p, str) else keep(p, "v_" + i)
own = sorted({f"{MI}:{k}" for k in load(f"{DATA}/items.json")} | {f"{MI}:{k}" for k in load(f"{DATA}/blocks.json")})
for i in own:
    try:
        paths[i] = keep(draw([((0, 0, 0), i)], (PX, PX)), short(i)) if look(i) else flat_path(i)
    except KeyError:
        missing.append(i)
# a square with a question mark, for the items of other add-ons
im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
for y, row in enumerate(("..####..", ".##..##.", ".....##.", "....##..", "...##...", "...##...", "........", "...##...", "...##...")):
    for x, c in enumerate(row):
        if c == "#":
            im.putpixel((x + 5, y + 5), (62, 62, 62, 255))
            im.putpixel((x + 4, y + 4), (255, 255, 255, 255))
paths["?"] = keep(im, "unknown")
drawn = [k for k, v in paths.items() if v.startswith("textures/ui/mi/item/")]
flat = {k: v[len("textures/"):] for k, v in paths.items() if k not in drawn and v != "textures/items/" + k.split(":")[1]}
c = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
key = lambda k: k.replace("minecraft:", "v_").replace(MI + ":", "")
write(f"{ROOT}/BP/scripts/data/icons.js", "// Generated by tools/build_icons.py. Do not edit.\n"
      "// drawn: names under textures/ui/mi/item; flat: other pictures under textures; plain: pictures of the game named like the item\n"
      f"export const DRAWN = {c('|'.join(key(k) for k in drawn if k != '?'))};\nexport const FLAT = {c({key(k): v for k, v in flat.items()})};\n"
      f"export const PLAIN = {c('|'.join(k.split(':')[1] for k, v in paths.items() if k not in flat and k not in drawn))};\n")
if __name__ == "__main__":
    print(f"icons: {len(drawn)} drawn, {len(flat)} other flat, {len(paths) - len(drawn) - len(flat)} plain; {sum(os.path.getsize(f) for f in glob.glob(OUT + '/*.png')) // 1024} KB; none for {len(missing)}: {' '.join(missing)[:1500]}")
