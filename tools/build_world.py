"""Everything of the behaviour pack that is not a block or a machine: crafting files, ore generation, the industrialist
and the data of the tools, the guidebook and the advancements."""
import collections
import glob
import json
import os
import re
import unicodedata

from common import *

CONTEXT = {"context": "AlwaysUnlocked"}
COLORS = "white light_gray gray black brown red orange yellow lime green cyan light_blue blue purple magenta pink".split()
BP = os.path.join(ROOT, "BP")
BLOCKS = bedrock_ids("block")
STEPS = [0, 10, 70, 150, 250]                      # villager experience for the five levels


def tag_ids(tags, t):
    return [i["id"] if isinstance(i, dict) else i for i in tags[t]]


def crafting(known, tags):
    """Bedrock item tags cannot be added to vanilla items or to blocks, so a recipe with a tag becomes one file per item."""
    files, rows, skipped = 0, {k: [] for k in ("crafting", "smelting", "blasting", "smithing", "hammer")}, []
    ok = lambda i: i.startswith("minecraft:") or i in known
    ids = lambda x: [i for i in ([x["item"]] if "item" in x else tag_ids(tags, x["tag"])) if ok(i)]

    def put(name, kind, body, station):
        nonlocal files
        files += 1
        name = name.replace("/", "_")
        write(f"{BP}/recipes/{name}.json", json.dumps({"format_version": "1.21.0", f"minecraft:{kind}": {"description": {"identifier": f"{MI}:{name}"}, "tags": [station], **body}}, separators=(",", ":")) + "\n")

    def with_buckets(out, used):
        """On Bedrock the empty buckets are results like any other."""
        main, n = {"item": out["item"], "count": out["count"]}, sum(i.endswith("_bucket") for i in used)
        return [main, {"item": "minecraft:bucket", "count": n}] if n else main

    def variants(inputs):
        """One set per item of each tag; when a recipe has two such tags, only one of them differs from its plain item."""
        first, out = {k: v[0] for k, v in inputs.items()}, {}
        for k, v in inputs.items():
            for i in v:
                out.setdefault("" if i == v[0] else "_" + i.split(":")[1], {**first, k: i})
        return list(out.items())

    for r in load(f"{DATA}/recipes/crafting_shaped.json"):
        inputs, out = {k: ids(x) for k, x in r["key"].items()}, r["result"]
        if not all(inputs.values()) or not ok(out["item"]):
            skipped.append(r["id"])
            continue
        for extra, key in variants(inputs):
            if len(set(key.values())) == 1 and next(iter(key.values())) == out["item"] and out["count"] == sum(len(p.replace(" ", "")) for p in r["pattern"]):
                continue
            if "dyes/" in r["id"] and out["item"] in key.values():
                continue                                         # a pipe that already has the colour
            put(r["id"] + extra, "recipe_shaped", {"unlock": CONTEXT, "pattern": r["pattern"], "key": {k: {"item": v} for k, v in key.items()}, "result": with_buckets(out, [key[c] for c in "".join(r["pattern"]) if c in key])}, "crafting_table")
        order = sorted(inputs, key="".join(r["pattern"]).index)
        cells = "".join(r["pattern"])
        letters = {k: chr(65 + n) for n, k in enumerate(order)}
        rows["crafting"].append([r["id"], [[inputs[k] if len(inputs[k]) > 1 else inputs[k][0], cells.count(k)] for k in order], out["item"], out["count"], ["".join(letters.get(c, " ") for c in p) for p in r["pattern"]]])
    for r in load(f"{DATA}/recipes/crafting_shapeless.json"):
        inputs, out = [ids(x) for x in r["ingredients"]], r["result"]
        if not all(inputs) or not ok(out["item"]):
            skipped.append(r["id"])
            continue
        if r["id"].endswith("craft/nugget_from_ingot"):
            out = {**out, "item": VANILLA_TWINS.get(out["item"], out["item"])}
        for extra, key in variants(dict(enumerate(inputs))):
            count = collections.Counter(key.values())
            put(r["id"] + extra, "recipe_shapeless", {"unlock": CONTEXT, "ingredients": [{"item": i, "count": n} for i, n in count.items()], "result": with_buckets(out, key.values())}, "crafting_table")
        count = collections.Counter(tuple(i) for i in inputs)
        rows["crafting"].append([r["id"], [[list(i) if len(i) > 1 else i[0], n] for i, n in count.items()], out["item"], out["count"]])
    for kind, station in (("smelting", "furnace"), ("blasting", "blast_furnace")):
        for r in load(f"{DATA}/recipes/{kind}.json"):
            i, out = ids(r["ingredient"]), r["result"]
            assert out["count"] == 1
            if not i or not ok(out["item"]):
                skipped.append(r["id"])
                continue
            for n, x in enumerate(i):
                put(r["id"] + (f"_{n}" if n else ""), "recipe_furnace", {"unlock": CONTEXT, "input": {"item": x}, "output": out["item"]}, station)
            rows[kind].append([r["id"], [[i if len(i) > 1 else i[0], 1]], out["item"], 1])
    for r in load(f"{DATA}/recipes/smithing_transform.json"):
        put(r["id"], "recipe_smithing_transform", {k: {"item": r[k]["item"]} for k in ("template", "base", "addition")} | {"result": {"item": r["result"]["item"]}}, "smithing_table")
        rows["smithing"].append([r["id"], [[r[k]["item"], 1] for k in ("template", "base", "addition")], r["result"]["item"], 1])
    for r in load(f"{DATA}/recipes/forge_hammer.json"):
        i, out = ids(r["ingredient"]), r["result"]
        if not i or not ok(out["item"]):
            skipped.append(r["id"])
            continue
        rows["hammer"].append([r["id"], i, r["count"], r["damage"], out["item"], out["count"]])
    return files, rows, skipped


def ores():
    stone = {"minecraft:stone_ore_replaceables": ["stone", "granite", "diorite", "andesite"], "minecraft:deepslate_ore_replaceables": ["deepslate", "tuff"]}
    for w in load(f"{DATA}/worldgen.json"):
        assert w["distribution"] == "uniform" and w["biomes"] == "overworld" and w["min"] == {"above_bottom": 0}, w
        f = f"{MI}:{w['block']}_feature"
        name = f.split(":")[1]
        dump_pretty(f"{BP}/features/{name}.json", {"format_version": "1.21.40", "minecraft:ore_feature": {"description": {"identifier": f}, "count": w["size"], "discard_chance_on_air_exposure": w["discardOnAir"],
                    "replace_rules": [{"places_block": f"{MI}:{w['block']}", "may_replace": [f"minecraft:{b}" for b in stone[w["replaces"]]]}]}})
        dump_pretty(f"{BP}/feature_rules/{w['block']}_rule.json", {"format_version": "1.21.40", "minecraft:feature_rules": {
            "description": {"identifier": f"{MI}:{w['block']}_rule", "places_feature": f},
            "conditions": {"placement_pass": "underground_pass", "minecraft:biome_filter": [{"any_of": [{"test": "has_biome_tag", "operator": "==", "value": t} for t in ("overworld", "overworld_generation")]}]},
            "distribution": {"iterations": w["veinsPerChunk"], "coordinate_eval_order": "zyx", "x": {"distribution": "uniform", "extent": [0, 16]},
                             "y": {"distribution": "uniform", "extent": [-64, w["max"]["absolute"]]}, "z": {"distribution": "uniform", "extent": [0, 16]}}}})


def trader(known):
    V = load(f"{DATA}/villager.json")
    tiers = []
    for n, l in enumerate(V["trades"].values()):
        trades = []
        for t in l:
            sells = t["type"] == "ItemsForEmeralds"
            goods, money = {"item": t["item"], "quantity": t["count"]}, {"item": "minecraft:emerald", "quantity": t["emeralds"]}
            assert t["item"].startswith("minecraft:") or t["item"] in known, t
            a, b = (money, goods) if sells else (goods, money)
            trades.append({"wants": [{**a, "price_multiplier": t["priceMultiplier"]}], "gives": [b], "trader_exp": t["xp"], "max_uses": t["maxUses"], "reward_exp": True})
        tiers.append({"total_exp_required": STEPS[n], "groups": [{"num_to_select": min(2, len(trades)), "trades": trades}]})
    dump_pretty(f"{BP}/trading/industrialist.json", {"tiers": tiers})
    walk = lambda p, **k: {"priority": p, **k}
    dump_pretty(f"{BP}/entities/industrialist.json", {"format_version": "1.21.40", "minecraft:entity": {
        "description": {"identifier": f"{MI}:industrialist", "is_spawnable": False, "is_summonable": True},
        "components": {
            "minecraft:type_family": {"family": ["villager", "industrialist", "mob"]}, "minecraft:health": {"value": 20, "max": 20}, "minecraft:collision_box": {"width": 0.6, "height": 1.9},
            "minecraft:movement": {"value": 0.5}, "minecraft:movement.basic": {}, "minecraft:jump.static": {}, "minecraft:navigation.walk": {"can_path_over_water": True, "can_pass_doors": True, "can_open_doors": True, "avoid_water": True},
            "minecraft:annotation.open_door": {}, "minecraft:can_climb": {}, "minecraft:physics": {}, "minecraft:pushable": {"is_pushable": True, "is_pushable_by_piston": True}, "minecraft:persistent": {},
            "minecraft:nameable": {}, "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0}, "minecraft:hurt_on_condition": {"damage_conditions": [{"filters": {"test": "in_lava", "subject": "self"}, "cause": "lava", "damage_per_tick": 4}]},
            "minecraft:economy_trade_table": {"display_name": f"entity.{MI}:industrialist.name", "table": "trading/industrialist.json", "new_screen": True, "persist_trades": True, "cured_discount": [0, 0], "max_cured_discount": [0, 0], "nearby_cured_discount": 0, "max_nearby_cured_discount": 0},
            "minecraft:trade_resupply": {}, "minecraft:experience_reward": {"on_death": 0}, "minecraft:leashable": {}, "minecraft:conditional_bandwidth_optimization": {},
            "minecraft:home": {"restriction_radius": 24, "restriction_type": "all_movement"},
            "minecraft:behavior.float": walk(0), "minecraft:behavior.panic": walk(1, speed_multiplier=0.6), "minecraft:behavior.trade_with_player": walk(2, max_distance_from_player=8.0),
            "minecraft:behavior.avoid_mob_type": walk(3, entity_types=[{"filters": {"any_of": [{"test": "is_family", "subject": "other", "value": f} for f in ("zombie", "illager", "vex")]}, "max_dist": 8, "walk_speed_multiplier": 0.6, "sprint_speed_multiplier": 0.6}]),
            "minecraft:behavior.trade_interest": walk(5, within_radius=6.0, interest_time=45.0, remove_item_time=1.0, carried_item_switch_time=2.0, cooldown=2.0), "minecraft:behavior.look_at_trading_player": walk(5),
            "minecraft:behavior.open_door": walk(6, close_door_after=True), "minecraft:behavior.go_home": walk(7, interval=200, speed_multiplier=0.6, goal_radius=2.0), "minecraft:behavior.random_stroll": walk(9, speed_multiplier=0.6),
            "minecraft:behavior.look_at_player": walk(10, look_distance=8.0), "minecraft:behavior.random_look_around": walk(11)}}})
    dump_pretty(f"{RP}/entity/industrialist.entity.json", {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": f"{MI}:industrialist", "min_engine_version": "1.8.0", "materials": {"default": "villager_v2", "masked": "villager_v2_masked"},
        "textures": {"base": "textures/entity/villager2/villager", "biome": "textures/entity/villager2/biomes/biome-plains-villager", "job": "textures/mi/entity/villager/industrialist"},
        "geometry": {"default": "geometry.villager_v2"},
        "animations": {"general": "animation.villager.general", "look_at_target": "animation.common.look_at_target", "move": "animation.villager.move", "get_in_bed": "animation.villager.get_in_bed"},
        "scripts": {"animate": ["general", "look_at_target", "move"]},
        "render_controllers": [f"controller.render.mi.villager_{k}" for k in ("base", "biome", "job")]}}})
    dump_pretty(f"{RP}/render_controllers/mi_villager.render_controllers.json", {"format_version": "1.8.0", "render_controllers": {f"controller.render.mi.villager_{k}": {
        "geometry": "Geometry.default", "materials": [{"*": "Material." + ("default" if k == "base" else "masked")}], "textures": [f"Texture.{k}"]} for k in ("base", "biome", "job")}})


def guide(known, crafted):
    """Text goes to the language files, so every player reads their own language; the structure is that of the English pages.
    Translations have other paragraph counts: their text is joined between the same headings, recipes and pictures."""
    def clean(b):
        t = b.get("t") or b.get("p") or "• " + b["li"]
        t = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"§o\1§r", t)
        t = re.sub(" {2,}", " ", re.sub(r"\*\*(.+?)\*\*", r"§l\1§r", t).replace("\n", " "))
        return re.sub(r"\*([^*\s][^*]*)\*", r"§o\1§r", t)

    def anchor(b):
        t = b.get("tag")
        if t == "Recipe":
            return {"r": short(b["id"])}
        if t == "ItemImage":
            return {"i": rid(b["id"], MI)}
        if "img" in b:
            return {"img": b["img"][:-4]}
        if "scene" in b:
            return {"m": short(next(x["controller"] for x in b["scene"] if "controller" in x)), **({"big": 1} if sum("controller" in x for x in b["scene"]) > 1 else {})}
        return None                                       # SubPages: the list of pages below is always shown

    def parts(page):
        """-> anchors, and [heading level or 0, text] in turn; paragraphs without anything between them are one text"""
        out = []
        for b in page["body"]:
            if "h" in b:
                out.append([b["h"], clean(b)])
            elif "p" in b or "li" in b:
                if out and isinstance(out[-1], list) and not out[-1][0]:
                    out[-1][1] += "\\n\\n" + clean(b)
                else:
                    out.append([0, clean(b)])
            elif anchor(b):
                out.append(anchor(b))
        return out
    pages = {l: load(p) for p in sorted(glob.glob(f"{DATA}/guidebook/*.json")) for l in [os.path.basename(p)[:-5]]}
    en, key = pages["en_US"], lambda p: p.replace("/", ".")
    book, texts = {}, collections.defaultdict(dict)
    for p, page in en.items():
        body = []
        for x in parts(page):
            if isinstance(x, dict):
                assert "r" not in x or x["r"] in crafted, (p, x)
                body.append(x)
            else:
                texts["en_US"][f"{key(p)}.{len(body)}"] = x[1]
                body.append({"h": x[0]} if x[0] else 0)
        up = page.get("parent")
        up = key(short(up)[:-3]) if up else (key(os.path.dirname(p)) if os.path.dirname(p) in en else None)
        icon = page.get("icon")
        book[key(p)] = {"body": body, **({"icon": rid(icon, MI)} if icon else {}), **({"up": up} if up and up != key(p) and up in {key(k) for k in en} else {})}
        texts["en_US"][key(p)] = page["title"]
        level = lambda x: x["h"] if isinstance(x, dict) and "h" in x else 0 if x == 0 else None
        for l, d in pages.items():
            if l == "en_US" or p not in d:
                continue
            texts[l][key(p)] = d[p].get("title", page["title"])
            slots = [n for n, x in enumerate(body) if level(x) is not None]
            got, at = collections.defaultdict(list), 0
            for x in parts(d[p]):
                if isinstance(x, dict):
                    at = next((n + 1 for n in range(at, len(body)) if body[n] == x), at)
                    continue
                stop = next((n for n in range(at, len(body)) if n in slots and level(body[n]) is None), len(body))
                like = [n for n in slots if at <= n < stop and bool(level(body[n])) == bool(x[0])]
                if like:                                  # the next text of the same kind
                    got[like[0]].append(x[1])
                    at = like[0] + (1 if x[0] else 0)
                elif slots:                               # a heading without a counterpart becomes a line of the text
                    plain = [n for n in slots if not level(body[n])] or slots
                    got[next((n for n in plain if n >= at), plain[-1])].append(f"§l{x[1]}§r" if x[0] else x[1])
            for n in slots:
                texts[l][f"{key(p)}.{n}"] = "\\n\\n".join(got[n]) if n in got else " "
    langs = load(f"{RP}/texts/languages.json")
    for l in langs:
        f = f"{RP}/texts/{l}.lang"
        old = [x for x in open(f, encoding="utf-8") if not x.startswith("guide.mi.")]
        lang = ALIASES.get(l, l)
        new = {k: port_text(v, l) for k, v in {**texts["en_US"], **texts.get(lang, {})}.items()}
        own = f"{DATA}/texts/mod/guide_{lang}.json"
        for k, v in (load(own) if os.path.exists(own) else {}).items():      # a text that replaces the whole, or [wrong, right] parts of it
            for a, b in v if isinstance(v, list) else []:
                assert new[k].count(a) == 1, (own, k, a, new[k].count(a))
                new[k] = new[k].replace(a, b)
            if isinstance(v, str):
                new[k] = v
        # a page is shown in one language: the English text only stands in for pages without a translation
        write(f, "".join(old) + "".join(f"guide.mi.{k}={v}\n" for k, v in new.items()))
    order = sorted(book, key=lambda k: (float(en[next(p for p in en if key(p) == k)].get("position", 1000)), k))
    return {k: book[k] for k in order}


def build_world(module, known, tags, misc, fluids, gear, variants):
    files, rows, skipped = crafting(known, tags)
    ores()
    trader(known)
    names = {f"{MI}:{k}": v["name"] for k, v in load(f"{DATA}/items.json").items()} | {f"{MI}:{k}": v["name"] for k, v in fluids.items() if "name" in v and ":" not in k}
    ae2 = load(f"{DATA}/ae2.json")
    names |= {f"{MI}:{w}": v["name"] for w, v in ae2["wires"].items()} | {f"{MI}:energy_p2p_tunnel": ae2["tunnel"]}
    strip = {}
    for b in sorted(BLOCKS):
        n = b.split(":")[1]
        if re.search(r"_(log|wood|stem|hyphae)$", n) and not n.startswith("stripped") and f"minecraft:stripped_{n}" in BLOCKS:
            strip[b] = f"minecraft:stripped_{n}"
    strip["minecraft:bamboo_block"] = "minecraft:stripped_bamboo_block"
    paths = [f"minecraft:{b}" for b in ("grass_block", "dirt", "podzol", "mycelium", "coarse_dirt", "dirt_with_roots")]
    assert set(paths) | set(strip.values()) <= BLOCKS, set(paths) - BLOCKS
    module("gear", GEAR=gear, VARIANTS=variants, BATTERIES={f"{MI}:{k}": v for k, v in misc["batteries"].items()}, STRIP=strip, PATHS=paths,
           HAMMERS=sorted(tag_ids(tags, f"{MI}:forge_hammer_tools")) if f"{MI}:forge_hammer_tools" in tags else [f"{MI}:{m}_hammer" for m in ("iron", "steel", "diamond", "netherite")], HAMMER_RECIPES=rows["hammer"])
    adv = {}
    coils = {"cupronickel_coil": 0, "kanthal_coil": 1}
    for i, a in load(f"{DATA}/advancements.json").items():
        c = next(iter(a["criteria"].values()))
        e = adv[i] = {"t": a["titleKey"], "d": a["descriptionKey"], "f": a["frame"], "p": a["parent"], "icon": a["icon"]}
        if a.get("hidden"):
            e["hidden"] = 1
        if c["trigger"] == "minecraft:inventory_changed":
            e["items"] = c["items"]
            assert len(a["criteria"]) == 1 and all(x in known or x.startswith("minecraft:") for x in c["items"]), a
        elif c["trigger"].endswith("built_multiblock"):
            m = c["conditions"]["multiblock"]
            e["mb"] = short(m["id"])
            if "shape" in m:
                e["shape"] = coils[m["shape"]]
    machine_ids = {r["id"] for p in glob.glob(f"{DATA}/recipes/**/*.json", recursive=True) for r in load(p)}
    crafted = {r[0] for l in rows.values() for r in l} | machine_ids
    cats, M = load(f"{DATA}/recipe_categories.json"), load(f"{DATA}/machines.json")
    stations = {}
    for c in cats.values():
        stations.setdefault(c["recipeType"], [])
        stations[c["recipeType"]] += [f"{MI}:{w}" for w in c["workstations"] if f"{MI}:{w}" in known and f"{MI}:{w}" not in stations[c["recipeType"]]]
    # what the recipe search looks through: every name an item has in the languages of the mod, without accents (ui/guide.js folds the same way)
    fold = lambda s: unicodedata.normalize("NFC", re.sub("[\u0300-\u036f]", "", unicodedata.normalize("NFD", s.lower())))
    words, portuguese = collections.defaultdict(dict), {}
    for path in sorted(glob.glob(f"{RP}/texts/*.lang")):
        for line in open(path, encoding="utf-8"):
            m = re.match(rf"(?:item\.|tile\.)?({MI}:[a-z0-9_/]+)(?:\.name)?=(.*)", line.rstrip("\n"))
            if m:
                words[m[1]][fold(re.sub("\u00a7.", "", m[2]))] = 1
                if path.endswith("pt_BR.lang") and m[1] in names:
                    portuguese[m[1]] = re.sub("\u00a7.", "", m[2]).lower()
    vanilla = load(f"{DATA}/texts/vanilla_pt_BR.json") if os.path.exists(f"{DATA}/texts/vanilla_pt_BR.json") else {}
    module("names", WORDS={**{k: "|".join(v) for k, v in sorted(words.items()) if k in names}, **{k: fold(v) for k, v in vanilla.items()}},
           PT={**{k: v.lower() for k, v in vanilla.items()}, **portuguese})             # with accents, for the text field beside the machines
    module("book", BOOK=guide(known, crafted), ADVANCEMENTS=adv, CRAFT={k: v for k, v in rows.items() if k != "hammer"}, TOOLTIPS=misc["itemTooltips"], NAMES=names, STATIONS=stations)
    return {"files": files, "recipes": {k: len(v) for k, v in rows.items()}, "skipped": skipped}
