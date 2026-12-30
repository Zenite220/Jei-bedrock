"""Java's recipes written as Bedrock recipes. Used by build_bp.py."""
import itertools

NS = "modularrouters"
# Java's shared "c:" tags. Bedrock has no such tags, so each becomes the items it holds in NeoForge.
DYES = ["white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray", "light_gray", "cyan", "purple", "blue",
        "brown", "green", "red", "black"]
TAGS = {
    "c:gems/quartz": ["quartz"], "c:dusts/redstone": ["redstone"], "c:nuggets/gold": ["gold_nugget"],
    "c:gems/lapis": ["lapis_lazuli"], "c:gems/diamond": ["diamond"], "c:ingots/iron": ["iron_ingot"],
    "c:ingots/gold": ["gold_ingot"], "c:dyes/red": ["red_dye"], "c:dyes/green": ["green_dye"], "c:dyes/blue": ["blue_dye"],
    "c:dyes/black": ["black_dye"], "c:storage_blocks/redstone": ["redstone_block"], "c:obsidians": ["obsidian", "crying_obsidian"],
    "c:glass_blocks": ["glass", "tinted_glass", *(f"{d}_stained_glass" for d in DYES)],
    "c:chests/wooden": ["chest", "trapped_chest"], "c:dusts/glowstone": ["glowstone_dust"], "c:slimeballs": ["slime_ball"],
    "c:ender_pearls": ["ender_pearl"], "c:rods/wooden": ["stick"], "c:rods/blaze": ["blaze_rod"], "c:gunpowders": ["gunpowder"],
    "c:bricks": ["brick", "netherbrick", "resin_brick"], "c:stones": ["stone", "andesite", "diorite", "granite", "tuff", "deepslate"],
    "minecraft:stone_bricks": ["stone_bricks", "mossy_stone_bricks", "cracked_stone_bricks", "chiseled_stone_bricks"],
    "minecraft:wool": "minecraft:wool", "minecraft:arrows": "minecraft:arrow"}  # the last two are Bedrock tags
PICKAXES = ["wooden", "stone", "copper", "iron", "golden", "diamond", "netherite"]


def choices(ingredient):
    if "item" in ingredient:
        return [{"item": ingredient["item"]}]
    tag = TAGS[ingredient["tag"]]
    return [{"tag": tag}] if isinstance(tag, str) else [{"item": f"minecraft:{i}"} for i in tag]


def result(item, count, single):
    """Modules and filters do not stack here, so four of them are four results. Only shaped recipes can have that."""
    return [{"item": item}] * count if single and count > 1 else {"item": item, "count": count}


def recipe(kind, name, body, unlock, group=None):
    return {"format_version": "1.21.60", f"minecraft:recipe_{kind}": {
        "description": {"identifier": f"{NS}:{name}"}, "tags": ["crafting_table"], **({"group": group} if group else {}),
        "unlock": unlock, **body}}


def convert(java, unstackable):
    """@returns {file name: recipe}"""
    out = {}
    for name, r in java.items():
        kind = r["type"].split(":")[-1]
        if not kind.startswith("crafting_"):
            continue  # the mod's own recipe types, below
        shaped = kind == "crafting_shaped"
        if name.endswith("_x4"):  # four modules around one item
            first, last = r["ingredients"][0], r["ingredients"][-1]
            shaped, r = True, {**r, "pattern": ["M M", " I ", "M M"], "key": {"M": first, "I": last}}
        options = {k: choices(v) for k, v in r["key"].items()} if shaped else [choices(i) for i in r["ingredients"]]
        lists = list(options.values()) if shaped else options
        res = result(r["result"]["id"], r["result"].get("count", 1), r["result"]["id"].split(":")[1] in unstackable)
        # An ingredient with several items needs one recipe per item.
        for n, picks in enumerate(itertools.product(*lists)):
            if shaped:
                body = {"pattern": r["pattern"], "key": dict(zip(options, picks)), "result": res}
            else:
                body = {"ingredients": list(picks), "result": res}
            ours = [u for u in picks if u.get("item", "").startswith(NS)] or picks[:1]
            suffix = "".join(f"_{p['item'].split(':')[1]}" for p, c in zip(picks, lists) if len(c) > 1) if n else ""
            out[name + suffix] = recipe("shaped" if shaped else "shapeless", name + suffix, body, ours[:1],
                                        f"{NS}:{name}" if any(len(c) > 1 for c in lists) else None)

    shapeless = lambda name, ingredients, item, group=None: out.__setitem__(name, recipe(
        "shapeless", name, {"ingredients": ingredients, "result": {"item": item}}, ingredients[:1], group))
    blank = {"item": f"{NS}:blank_module"}
    for tier in PICKAXES:
        breaker = variant("breaker_module", tier)
        # data 0: Java takes only an undamaged pickaxe
        shapeless(f"breaker_module_{tier}", [blank, {"item": f"minecraft:{tier}_pickaxe", "data": 0}], f"{NS}:{breaker}", f"{NS}:breaker_module")
        shapeless(f"extruder_module_1_{tier}", [blank, {"item": f"{NS}:placer_module"}, {"item": f"{NS}:{breaker}"}],
                  f"{NS}:{variant('extruder_module_1', tier)}", f"{NS}:extruder_module_1")
    shapeless("guide_book", [{"item": "minecraft:book"}, blank], f"{NS}:manual")
    return out


def variant(module, tier):
    return module if tier == "stone" else f"{module}_{tier}"
