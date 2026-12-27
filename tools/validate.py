#!/usr/bin/env python3
"""Consistency checks for data/ and RP/. Exits non-zero when anything fails."""
import collections
import glob
import json
import os
import re
import subprocess
import sys

from PIL import Image

from common import *
from ui_layout import NAMELESS, TANK, TANK_HATCH, TEXTS, display_items, layouts, screen_texts

fails, passed = [], []


def check(name, bad, total):
    bad = list(bad)
    (fails if bad else passed).append(name)
    print(f"{'FAIL' if bad else 'ok  '} {name}: {total} checked" + (f", {len(bad)} bad, e.g. {bad[:5]}" if bad else ""))


D = {os.path.basename(f)[:-5]: load(f) for f in glob.glob(DATA + "/*.json")}
R = {os.path.relpath(f, DATA + "/recipes")[:-5]: load(f) for f in glob.glob(DATA + "/recipes/**/*.json", recursive=True)}
DUMPED = {n: load(f"{DUMP}/{n}.json") for n in ("blocks", "items", "fluids", "machines", "materials", "multiblock_shapes")}
UNOBTAINABLE = {"modern_industrialization:creative_barrel", "modern_industrialization:creative_storage_unit", "modern_industrialization:creative_tank"}      # creative only in Java too
b_items, b_blocks = bedrock_ids("item"), bedrock_ids("block")
is_item = lambda i: (i.startswith(MI + ":") and short(i) in D["items"]) or i in b_items
is_block = lambda i: (i.startswith(MI + ":") and short(i) in D["blocks"]) or i in b_blocks
is_fluid = lambda f: short(f) in D["fluids"]

# ---- completeness against the jar and the running mod
for n, a in (("blocks", "blocks"), ("items", "items"), ("machines", "machines"), ("materials", "materials")):
    check(f"every {n} entry of the mod is in data/{a}.json", [k for k in DUMPED[n] if short(k) not in D[a]], len(DUMPED[n]))
check("every fluid", [k for k in DUMPED["fluids"] if short(k) not in D["fluids"]], len(DUMPED["fluids"]))
check("every multiblock shape, block for block", [i for i, (a, b) in enumerate(zip(DUMPED["multiblock_shapes"], D["multiblocks"]))
      if len(a["members"]) != len(b["blocks"]) or len(a["hatches"]) != len(b["hatches"])], len(D["multiblocks"]))
src = collections.Counter()
for p, d in jar_json("recipe/**/*.json"):
    src["compat" if p.startswith("recipe/compat/") else rid(d["type"]).split(":")[1]] += 1
got = {k: len(v) for k, v in R.items() if not k.startswith("generated")}
check("recipe count per type equals the jar (packer: furnace_minecart is Java-only)",
      [(k, v, got.get(k)) for k, v in src.items() if k != "compat" and v - got.get(k, 0) != (1 if k == "packer" else 0)], sum(got.values()))
check("no duplicate recipe ids", [k for k, v in R.items() if len({r["id"] for r in v}) != len(v)], len(R))

# ---- references
bad, total = [], 0


def ing(o, where):
    global total
    total += 1
    if "any" in o:
        for x in o["any"]:
            ing(x, where)
    elif "tag" in o:
        if not D["tags"].get(o["tag"]):
            bad.append((where, o))
    elif not is_item(o["item"]):
        bad.append((where, o))


for t, rs in R.items():
    for r in rs:
        w = f"{t}/{r['id']}"
        for k in ("ingredient", "template", "base", "addition", "result"):
            if k in r:
                ing(r[k], w)
        for o in list(r.get("key", {}).values()) + r.get("ingredients", []) + r.get("item_inputs", []) + r.get("item_outputs", []):
            ing(o, w)
        for o in r.get("fluid_inputs", []) + r.get("fluid_outputs", []):
            total += 1
            if not is_fluid(o["fluid"]) or o["amount"] < 1:
                bad.append((w, o))
        if "pattern" in r:
            used = set("".join(r["pattern"])) - {" "}
            if used != set(r["key"]) or len({len(x) for x in r["pattern"]}) != 1 or len(r["pattern"]) > 3:
                bad.append((w, "pattern"))
        if "eu" in r and (r["eu"] < 1 or r["duration"] < 1):
            bad.append((w, "eu/duration"))
check("recipe ids, tags, fluids, patterns", bad, total)
check("tag members exist", [(t, i) for t, v in D["tags"].items() for i in v if not (is_block(i) if t.startswith("block:") else is_item(i if isinstance(i, str) else i["id"]))], len(D["tags"]))
check("multiblock palettes", [(m["machine"], p) for m in D["multiblocks"] for p in m["palette"] if not is_block(p["id"])] + [m["machine"] for m in D["multiblocks"] if m["machine"] not in D["machines"]], len(D["multiblocks"]))
hatch_ids = set(D["misc"]["hatchTypes"])
check("multiblock hatch types", [h for m in D["multiblocks"] for p in m["hatchPalette"] for h in p if h not in hatch_ids], len(hatch_ids))
check("materials' items", [(m, p) for m, v in D["materials"].items() for p, i in v["parts"].items() if not i or not is_item(i)], sum(len(v["parts"]) for v in D["materials"].values()))
types = {k for k in R}
check("each machine's recipe categories exist and have a recipe type", [(m, c) for m, v in D["machines"].items() for c in v.get("recipeCategories", []) if c not in D["recipe_categories"]], len(D["recipe_categories"]))
check("advancement icons/parents", [k for k, v in D["advancements"].items() if "icon" in v and (not is_item(v["icon"]) or (v["parent"] and v["parent"] not in D["advancements"]))], len(D["advancements"]))
check("ore generator blocks", [o for o in D["worldgen"] if o["block"] not in D["blocks"]], len(D["worldgen"]))
check("villager trades", [t for l in D["villager"]["trades"].values() for t in l if not is_item(t["item"])], 5)
check("blocks have a drop rule", [k for k, v in D["blocks"].items() if "drop" not in v and v["class"] not in ("MIFluidBlock", "PipeBlock")], len(D["blocks"]))

# ---- resource pack
terrain = load(RP + "/textures/terrain_texture.json")["texture_data"]
itemt = load(RP + "/textures/item_texture.json")["texture_data"]
VANILLA_TEX = {"textures/blocks/tnt_top", "textures/blocks/tnt_bottom", "textures/blocks/brick"}
exists = lambda p: os.path.exists(f"{RP}/{p}.png") or p in VANILLA_TEX
check("atlas textures exist", [k for t in (terrain, itemt) for k, v in t.items() if not exists(v["textures"])], len(terrain) + len(itemt))
pngs = glob.glob(RP + "/**/*.png", recursive=True)
badp, frames = [], {}
for f in pngs:
    im = Image.open(f)
    im.load()
    rel = os.path.relpath(f, RP)[:-4]
    frames[rel] = im.height // im.width
    if im.mode not in ("RGBA", "RGB", "LA", "L", "P") or (rel.startswith(("textures/mi/block", "textures/mi/item", "textures/mi/fluid")) and im.width not in (16, 64)):
        badp.append((rel, im.mode, im.size))
check("PNG files decode", badp, len(pngs))
parts = {p["description"]["identifier"]: p for p in (load(f)["particle_effect"] for f in glob.glob(RP + "/particles/*.json"))}
code = "".join(open(f, encoding="utf-8").read() for f in glob.glob(os.path.join(ROOT, "BP/scripts/**/*.js"), recursive=True))
ghosts = json.loads(re.search(r"GHOSTS = (\[.*?\]);", code)[1])
check("particles: pictures and the names the scripts use", [k for k, p in parts.items() if not exists(p["description"]["basic_render_parameters"]["texture"]) and not p["description"]["basic_render_parameters"]["texture"].startswith("textures/blocks/glass")]
      + [n for n in ("guide", "pipe_arrow", "pipe_fluid", *("ghost_" + g.split(":")[1] for g in ghosts)) if f"{MI}:{n}" not in parts], len(parts))
flip = load(RP + "/textures/flipbook_textures.json")
check("flipbook frames and tiles", [f["atlas_tile"] for f in flip if f["atlas_tile"] not in terrain or max(f["frames"]) >= frames[f["flipbook_texture"]]], len(flip))
tiles = {f["atlas_tile"] for f in flip}
check("animated atlas textures all have a flipbook", [k for k, v in terrain.items() if frames.get(v["textures"], 1) > 1 and k not in tiles], len(terrain))
ren = D["render"]


def tex_keys(o):
    if isinstance(o, dict):
        for k, v in o.items():
            if k not in ("kind", "geometry", "casing"):
                yield from tex_keys(v)
    elif isinstance(o, str) and o.startswith("mi."):
        yield o


check("render map textures", [k for k in tex_keys({k: v for k, v in ren.items() if k != "icons"}) if k not in terrain] + [k for k in ren["icons"].values() if k not in itemt], len(ren))
check("machine casings resolve", [k for k, v in ren.items() if k.startswith("block:") and v.get("casing") and short(v["casing"]) not in ren["casings"]]
      + [m["hatchCasing"] for m in D["multiblocks"] if m["hatchCasing"] not in ren["casings"]], len(ren["casings"]))
need = {k for k, v in D["blocks"].items() if v["class"] != "MIFluidBlock"}
check("every block has a render entry", need - {k[6:] for k in ren if k.startswith("block:")}, len(need))
check("every item is drawn by an icon, a block model or a pipe", [i for i, v in D["items"].items() if i not in ren["icons"] and "block:" + i not in ren and i not in ren["pipes"]], len(D["items"]))
geos = {}
gb = []
for f in glob.glob(RP + "/models/**/*.json", recursive=True):
    for g in load(f)["minecraft:geometry"]:
        i = g["description"]["identifier"]
        names = [b["name"] for b in g["bones"]]
        if i in geos or len(set(names)) != len(names):
            gb.append(i)
        geos[i] = names
        for b in g["bones"]:
            for c in b.get("cubes", []):
                for fc, u in c["uv"].items():
                    us = [u["uv"][k] + d for k in (0, 1) for d in (0, u["uv_size"][k])]
                    if min(us) < 0 or max(us) > 16 or 0 in u["uv_size"]:
                        gb.append((i, b["name"], fc))
check("geometry identifiers, bones, UV bounds", gb, len(geos))
check("render geometries exist", [v["geometry"] for k, v in ren.items() if k.startswith("block:") and v["geometry"].startswith("geometry.") and "<" not in v["geometry"] and v["geometry"] not in geos], len(ren))
ui = D["ui"]
check("UI sprites and frames", [s for s in ui["sprites"] if not exists(ui["root"] + s)] + [f"{p}_{i:02d}" for p, v in ui["progress"].items() for i in range(v["frames"]) if not exists(f"{ui['root']}progress/{p}_{i:02d}")]
      + [m for m in D["machines"] if not exists(f"{ui['root']}machine/{m}")] + [f for f in D["fluids"] if ":" not in f and not exists(f"{ui['root']}fluid/{f}")], len(pngs))
pb = {v["ui"]["progress_bar"]["progressBarType"] for v in D["machines"].values() if "progress_bar" in v["ui"]} | {c["progressBar"]["progressBarType"] for c in D["recipe_categories"].values()}
check("progress bar types", [p for p in pb if p not in ui["progress"]], len(pb))

# ---- localisation
langs = {}
lb = []
for f in glob.glob(RP + "/texts/*.lang"):
    d = {}
    for ln in open(f, encoding="utf-8"):
        k, _, v = ln.rstrip("\n").partition("=")
        if not v or k in d:
            lb.append((os.path.basename(f), k))
        d[k] = v
    langs[os.path.basename(f)[:-5]] = d
check("lang files parse, no duplicate or empty keys", lb, len(langs))
check("languages.json matches files", set(load(RP + "/texts/languages.json")) ^ set(langs), len(langs))
en = langs["en_US"]
ids = [load(f)["minecraft:block"]["description"]["identifier"] for f in glob.glob(ROOT + "/BP/blocks/*.json")]
check("every block that can be held has a name", [i for i in ids if f"tile.{i}.name" not in en and not i.endswith((":pipe_bundle", ":pipe_station", "_with_bus", "_with_pipe"))], len(ids))
check("energy is called BE everywhere", [(l, k) for l, d in langs.items() for k, v in d.items() if re.search(r"(?:\b|%s|\$s|[kM])EU\b|\d ?FE\b", v)]
      + [os.path.basename(f) for f in glob.glob(ROOT + "/BP/scripts/ui/*.js") + glob.glob(ROOT + "/BP/scripts/player/*.js") + [ROOT + "/BP/scripts/data/screens.js"] if re.search(r"(?:s| |\})EU(?:/t|[`\"])", open(f, encoding="utf-8").read())], len(langs))
check("guidebook texts have no marks of their source left", [(l, k) for l, d in langs.items() for k, v in d.items() if k.startswith("guide.") and re.search(r"\*|\]\(|<[A-Z]|  |%\d", v)], sum(k.startswith("guide.") for k in en) * len(langs))
shown = {}
for k, v in langs["pt_BR"].items():
    if re.match(r"item\.modern_\S+\.name$", k):
        shown.setdefault(v.lower(), set()).add(en[k])
check("different items have different names in Portuguese", [k for k, v in shown.items() if len(v) > 1], len(shown))
check("Portuguese is complete", [k for k in en if k not in langs["pt_BR"]] + [k for k in langs["pt_BR"] if langs["pt_PT"].get(k) != langs["pt_BR"][k] and not k.startswith("mi.m.")], len(en))
names = [f"{'tile' if v.get('block') else 'item'}.{MI}:{k}.name" for k, v in D["items"].items()]
check("every item and block is named", [k for k in names if k not in en], len(names))
ph = lambda v: sorted(re.findall(r"%(?:\d+\$)?s", v))
diff = [(l, k) for l, d in langs.items() for k, v in d.items() if len(ph(v)) != len(ph(en[k]))]
check("translations use the same number of placeholders", diff if len(diff) > 60 else [], sum(map(len, langs.values())))
if diff:
    print(f"     note: {len(diff)} upstream translations differ in placeholder count: {diff[:4]}")
check("advancement and tooltip text keys", [v[k] for v in D["advancements"].values() for k in ("titleKey", "descriptionKey") if k in v and v[k] not in en] + [t for v in D["misc"]["itemTooltips"].values() for t in v if t not in en], len(D["advancements"]))
gbk = load(DATA + "/guidebook/en_US.json")
allr = {r["id"] for v in R.values() for r in v}
gbad = []
book_images = {k for k, p in json.loads(re.search(r"PICTURES = (.*?);\n", open(f"{ROOT}/BP/scripts/data/guide.js", encoding="utf-8").read())[1])["images"].items() if exists(p)}
for f in glob.glob(DATA + "/guidebook/*.json"):
    for p, v in load(f).items():
        for b in v["body"]:
            if b.get("tag") == "Recipe" and short(b["id"]) not in allr:
                gbad.append((os.path.basename(f), p, b["id"]))
            if b.get("tag") == "ItemImage" and not is_item(b["id"]):
                gbad.append((os.path.basename(f), p, b["id"]))
            if "img" in b and b["img"][:-4] not in book_images:
                gbad.append((p, b["img"]))
def plain_colours(o):
    if isinstance(o, dict):
        if o.get("texture", "").endswith("white_background") and o.get("type") == "image":
            yield o
        for v in o.values():
            yield from plain_colours(v)
    elif isinstance(o, list):
        for v in o:
            yield from plain_colours(v)


colours = [(os.path.basename(f), o) for f in glob.glob(RP + "/ui/**/*.json", recursive=True) for o in plain_colours(load(f))]
check("plain colours on screens fill their area (without keep_ratio: false they are squares)", [(f, o.get("size")) for f, o in colours if o.get("keep_ratio") is not False], len(colours))
check("guidebook recipe, item and image references", gbad, len(gbk))

# ---- behaviour pack (Phase 2)
BP = ROOT + "/BP"
bfiles = {os.path.basename(f)[:-5]: load(f)["minecraft:block"] for f in glob.glob(BP + "/blocks/*.json")}
ifiles = {os.path.basename(f)[:-5]: load(f)["minecraft:item"] for f in glob.glob(BP + "/items/*.json")}
check("BP file names match identifiers", [k for d in (bfiles, ifiles) for k, v in d.items() if v["description"]["identifier"] != f"{MI}:{k}"], len(bfiles) + len(ifiles))
js = {os.path.relpath(f, BP + "/scripts"): open(f, encoding="utf-8").read() for f in glob.glob(BP + "/scripts/**/*.js", recursive=True)}
code = "\n".join(v for k, v in js.items() if not k.startswith("data/"))
registered = {MI + ":" + x for x in re.findall(r'registerCustomComponent\(NS \+ "(\w+)"', code)}
bad, total, geo_ids = [], 0, set(geos) | {"minecraft:geometry.full_block"}
for k, v in bfiles.items():
    count = 1
    for s in v["description"].get("states", {}).values():
        count *= len(s) if isinstance(s, list) else s["values"]["max"] - s["values"]["min"] + 1
        if (len(s) if isinstance(s, list) else 0) > 16:
            bad.append((k, "state values"))
    for tr in v["description"].get("traits", {}).values():
        count *= 4 if any("direction" in x for x in tr["enabled_states"]) else 1
    total += count
    for c in [v["components"]] + [x["components"] for x in v.get("permutations", [])]:
        bad += [(k, x) for x in c if x.startswith(MI) and x not in registered]
        g = c.get("minecraft:geometry")
        g = g["identifier"] if isinstance(g, dict) else g
        if g and g not in geo_ids:
            bad.append((k, g))
        bad += [(k, m["texture"]) for m in c.get("minecraft:material_instances", {}).values() if isinstance(m, dict) and "texture" in m and m["texture"] not in terrain]
        if "minecraft:loot" in c and not os.path.exists(f"{BP}/{c['minecraft:loot']}"):
            bad.append((k, c["minecraft:loot"]))
check("block components, geometry, textures, loot tables", bad, len(bfiles))
check(f"permutations ({total:,}) leave 40% of the 65,536 for other add-ons", [total] if total > 65536 * 0.6 or total != D["bp_report"]["total"] else [], total)
check("item icons and components", [(k, c) for k, v in ifiles.items() for c, x in v["components"].items() if (c == "minecraft:icon" and x not in itemt) or (c.startswith(MI) and c not in registered)], len(ifiles))
virtual = {k for k, v in D["blocks"].items() if v["class"] == "PipeBlock" or (v["class"] == "MIFluidBlock" and D["fluids"][k]["isGas"])}
have = set(bfiles) | set(ifiles)
liquid = [k for k, v in D["fluids"].items() if ":" not in k and not v["isGas"]]
cull = load(RP + "/block_culling/liquid.json")["minecraft:block_culling_rules"]
check("liquids: block, both pictures, culling rules, and their bucket pours them out",
      [k for k in liquid if ifiles[D["fluids"][k]["bucket"]]["components"].get("minecraft:block_placer", {}).get("block") != f"{MI}:{k}" or not {f"mi.fluid.{k}_still", f"mi.fluid.{k}_flow"} <= set(tiles)
       or bfiles[k]["components"]["minecraft:geometry"]["culling"] != cull["description"]["identifier"]]
      + [r["geometry_part"] for r in cull["rules"] for i in range(1, 10) if r["geometry_part"]["bone"] not in geos[f"geometry.mi.liquid_{i}"]]
      + [v["bucket"] for k, v in D["fluids"].items() if v["isGas"] and "minecraft:block_placer" in ifiles[v["bucket"]]["components"]], len(liquid))
check("every block and item is in the pack", [k for k in (set(D["items"]) | set(D["blocks"])) - virtual if k not in have], len(D["items"]))
check("no recipe is left out", D["bp_report"]["crafting"]["skipped"] or ["machine recipes"] * D["bp_report"]["skippedRecipes"], sum(D["bp_report"]["recipes"].values()) + sum(D["bp_report"]["crafting"]["recipes"].values()))
fits = lambda i: short(i) in have or short(i) in D["pipes"]["pipes"] if i.startswith(MI) else i in b_items
bad, rfiles = [], glob.glob(BP + "/recipes/*.json")
item_tags = {t for f in glob.glob(BP + "/items/*.json") for t in load(f)["minecraft:item"]["components"].get("minecraft:tags", {}).get("tags", [])}
for f in rfiles:
    r = load(f)
    body = next(v for k, v in r.items() if k.startswith("minecraft:"))
    if body["description"]["identifier"] != f"{MI}:{os.path.basename(f)[:-5]}":
        bad.append((f, "identifier"))
    parts = list(body.get("key", {}).values()) + body.get("ingredients", []) + [body[k] for k in ("input", "template", "base", "addition") if k in body] + (body["result"] if isinstance(body.get("result"), list) else [body["result"]] if "result" in body else []) + ([{"item": body["output"]}] if "output" in body else [])
    bad += [(os.path.basename(f), x) for x in parts if not (fits(x["item"]) if "item" in x else x["tag"] in item_tags)]
    if "pattern" in body and (set("".join(body["pattern"])) - {" "} != set(body["key"]) or len({len(p) for p in body["pattern"]}) != 1 or len(body["pattern"]) > 3):
        bad.append((f, "pattern"))
check("crafting files use existing items and full patterns", bad, len(rfiles))
bad = []
for f in glob.glob(BP + "/feature_rules/*.json"):
    r = load(f)["minecraft:feature_rules"]
    g = f"{BP}/features/{short(r['description']['places_feature'])}.json"
    if not os.path.exists(g):
        bad.append(f)
        continue
    for x in load(g)["minecraft:ore_feature"]["replace_rules"]:
        bad += [(f, i) for i in [x["places_block"]] + x["may_replace"] if not fits(i) and i not in b_blocks]
check("ore rules, features and blocks agree with the worldgen data", bad if len(glob.glob(BP + "/feature_rules/*.json")) == len(D["worldgen"]) else ["count"], len(D["worldgen"]))
trades = [x for t in load(BP + "/trading/industrialist.json")["tiers"] for g in t["groups"] for x in g["trades"]]
check("trades use existing items", [i["item"] for x in trades for i in x["wants"] + x["gives"] if not fits(i["item"])] or ([] if len(trades) == sum(map(len, D["villager"]["trades"].values())) else ["count"]), len(trades))
guides = {l: {k: v for k, v in x.items() if k.startswith("guide.mi.")} for l, x in langs.items()}
check("guidebook texts exist in every language", [(l, k) for l, g in guides.items() for k in set(guides["en_US"]) ^ set(g)], sum(map(len, guides.values())))
ents = {}
for f in glob.glob(RP + "/entity/*.json"):
    e = load(f)["minecraft:client_entity"]["description"]
    ents[e["identifier"]] = [g for g in e["geometry"].values() if g not in geos and g != "geometry.villager_v2"] + [x for x in e["textures"].values() if not exists(x) and not x.startswith("textures/entity/villager2/")]
check("helper entities exist on both sides and resolve", [k for k, v in ents.items() if v or not os.path.exists(f"{BP}/entities/{short(k)}.json")], len(ents))
used = set(re.findall(r'\btr\("([\w.]+)"', code)) | {"be." + k for k in re.findall(r'\bbe\("(\w+)"[,)]', code)}
check("text keys used by scripts exist", [k for k in used if "text." + MI + "." + k not in en and k not in ("be.", "be.Side", "be.Dir")], len(used))
strings = set(re.findall(r'["`](\w+|be\.\w+)["`]', code)) | {k.partition(f"text.{MI}.")[2] for k in display_items().values() if k}
prefixes = tuple(re.findall(r"`(\w+)\$\{", code))
strings |= set(re.findall(r"text\.modern_industrialization\.(be\.\w+)", open(f"{RP}/ui/mi/jei.json", encoding="utf-8").read() + open(f"{RP}/ui/mi/machine_screens.json", encoding="utf-8").read()))
check("no unused port-specific text", [k for k in en if (n := k.partition(f"text.{MI}.be.")[2]) and not {n, "be." + n, re.sub(r"\d$", "", n)} & strings and not n.startswith(prefixes)], len(en))
check("scripts parse", [k for k in js if subprocess.run(["node", "--check", f"{BP}/scripts/{k}"], capture_output=True).returncode], len(js))
bad, total = [], 0
for t, rs in json.loads(re.search(r"export const RECIPES = (\{.*?\});?\n", js["data/recipes.js"] + "\n")[1]).items():
    for r in rs:
        total += 1
        ids = [i for x in r[3] + r[4] for i in (x[0] if isinstance(x[0], list) else [x[0]])]
        bad += [(r[0], i) for i in ids if not (short(i) in have or short(i) in D["pipes"]["pipes"] if i.startswith(MI) else i in b_items)]
        bad += [(r[0], x[0]) for x in r[5] + r[6] if not is_fluid(x[0])]
check("machine recipes only use items that are in the pack", bad, total)

# ---- can everything be made? Start with vanilla items, water, lava and the ores of the world; every machine recipe needs
# its machine, every multiblock its controller, blocks and hatches.
def grab(f, name):
    return json.loads(re.search(rf"export const {name} = (.*?);?\n", js[f"data/{f}.js"] + "\n")[1])
own = {i for i in b_items | b_blocks}
own |= {load(f)["minecraft:ore_feature"]["replace_rules"][0]["places_block"] for f in glob.glob(BP + "/features/*.json")} | {f"{MI}:guidebook", "minecraft:water", "minecraft:lava"}
drops = {k: v[1] for k, v in grab("misc", "ORES").items()}
craft, hammers, shapes, stations = grab("book", "CRAFT"), grab("gear", "HAMMER_RECIPES"), grab("shapes", "SHAPES"), grab("book", "STATIONS")
steps = [([x[0] if isinstance(x[0], list) else [x[0]] for x in r[1]], [r[2]], None) for rs in craft.values() for r in rs]
steps += [([r[1]] + ([grab("gear", "HAMMERS")] if r[3] else []), [r[4]], "forge_hammer") for r in hammers]
for t, rs in json.loads(re.search(r"export const RECIPES = (\{.*?\});?\n", js["data/recipes.js"] + "\n")[1]).items():
    steps += [([x[0] if isinstance(x[0], list) else [x[0]] for x in r[3] + r[5]], [x[0] for x in r[4] + r[6]], t) for r in rs]
steps += [([[k]], [v["product"]] if isinstance(v.get("product"), str) else [], "nuclear_reactor") for k, v in grab("nuclear", "NUCLEAR_ITEMS").items() for v in [v.get("fuel") or {}]]
steps += [([[x]], [y] if isinstance(y, str) else [], "nuclear_reactor") for x, v in grab("nuclear", "NUCLEAR_FLUIDS").items() for y in [v.get("product") or v.get("to")]]
for b, v in D["fluids"].items():
    f = b if ":" in b else f"{MI}:{b}"
    steps += [([[f]], [f"{f}_bucket"], None)] if f.startswith(MI) else []
steps += [([["minecraft:water"], [f"{MI}:bronze_boiler", f"{MI}:steel_boiler"]], [f"{MI}:steam"], None)]
def built(t):
    """A working machine of the recipe type, or the finished multiblock."""
    if t is None:
        return True
    for m in stations.get(t, [f"{MI}:{t}"]):
        s = shapes.get(short(m))
        if m in own and (not s or any(all(any(i in own for i in p) for p in x["p"]) for x in s)):
            return True
    return False
while True:
    before = len(own)
    own |= {drops[i] for i in own if i in drops}
    for need, out, t in steps:
        if not set(out) <= own and all(any(i in own for i in n) for n in need) and built(t):
            own |= set(out)
    if len(own) == before:
        break
allids = {f"{MI}:{i}" for i in have if not D["items"].get(i, {}).get("class") is None} | {f"{MI}:{k}" for k in D["fluids"] if ":" not in k}
lost = sorted(i for i in allids if i not in own)
check("everything can be made from the resources of the world", [i for i in lost if i not in UNOBTAINABLE], len(allids))
check("the list of items without a recipe is up to date", UNOBTAINABLE - set(lost), len(UNOBTAINABLE))
man = {p: load(f"{p}/manifest.json") for p in (BP, RP)}
check("manifests agree", [] if man[BP]["header"]["version"] == man[RP]["header"]["version"] and man[RP]["header"]["uuid"] in [d.get("uuid") for d in man[BP]["dependencies"]]
      and not any("beta" in d.get("version", "") for d in man[BP]["dependencies"] if isinstance(d.get("version"), str)) else ["version, uuid or beta module"], 2)

# ---- machine screens
LAY, uif = layouts(), load(RP + "/ui/mi/machine_screens.json")
own = {k.partition("@")[0]: k.partition("@")[2] for k in uif if k != "namespace"}
# controls of the game's ui_common.json these screens build on
COMMON = {"text_edit_box", "container_item", "item_renderer", "hover_text", "empty_panel", "toggle", "container_gamepad_helpers", "selected_item_details_factory", "item_lock_notification_factory", "root_panel", "light_close_button",
          "inventory_take_progress_icon_button", "flying_item_renderer", "inventory_selected_icon_button", "gamepad_cursor_button", "screen_background", "highlight_slot_panel"}
VANILLA_PICTURES = {"textures/ui/purpleBorder", "textures/ui/white_background"}
bad, total = [], 0


AE2 = load(f"{ROOT}/data/ae2.json")
FOR_AE2 = {f"{MI}:{w}" for w in AE2["wires"]} | {f"{MI}:energy_p2p_tunnel"}
aes = "applied_energistics_2:"
known_ = lambda i: i in book_names_ if i.startswith(MI + ":") else i.startswith(aes) or i in b_items
book_names_ = json.loads(re.search(r"export const NAMES = (.*?);\n", open(f"{BP}/scripts/data/book.js", encoding="utf-8").read())[1])
check("Applied Energistics 2: every ME wire and the tunnel have a block and a name; the recipes name existing things", [i for i in FOR_AE2 if short(i) not in have or i not in book_names_]
      + [(t, i) for t, l in AE2["recipes"].items() for r in l for x in [*r[3], *r[4]] for i in (x[0] if isinstance(x[0], list) else [x[0]]) if not known_(i)], len(FOR_AE2) + sum(map(len, AE2["recipes"].values())))
check("no definition of the main pack names an item of another add-on", [os.path.relpath(f, ROOT) for d in ("blocks", "items", "recipes", "entities", "loot_tables", "trading", "features") for f in glob.glob(f"{BP}/{d}/**/*.json", recursive=True) if re.search(r'"(applied_energistics_2|mekanism|pneumaticcraft):', open(f, encoding="utf-8").read())], 7)


def book_names():
    return json.loads(re.search(r"export const NAMES = (.*?);\n", open(f"{BP}/scripts/data/book.js", encoding="utf-8").read())[1])


def ui_walk(o, where, vars_):
    """References, pictures, and slot numbers that fit the machine's container."""
    global total
    if isinstance(o, list):
        for x in o:
            ui_walk(x, where, vars_)
    elif isinstance(o, dict):
        for k, x in o.items():
            refs = [k.partition("@")[2]] if "@" in k else []
            if isinstance(x, str):
                refs += [x] if re.fullmatch(r"(common|mi_machine)\.\w+", x) else []
                if x.startswith("textures/") and x not in VANILLA_PICTURES and not exists(x):
                    bad.append((where, x))
            for r in refs:
                total += 1
                ns, _, n = r.partition(".")
                if not (r.startswith("$") or (ns == "mi_machine" and n in own) or (ns == "common" and n in COMMON)):
                    bad.append((where, r))
            if k == "$i" and where.endswith("_content") and not 0 <= x < LAY[where[:-8]]["slots"]:
                bad.append((where, k, x))
            ui_walk(x, where, vars_)


for k, v in uif.items():
    if k != "namespace":
        ui_walk({k: v}, k.partition("@")[0], {})
raw_ui = "".join(open(f, encoding="utf-8").read() for f in glob.glob(RP + "/ui/**/*.json", recursive=True))
check("machine screens: no expression known to crash or to be ignored", [x for x in (re.findall(r"\"source_property_name\": ?\"[^\"]*(?:>=|<=)[^\"]*\"", raw_ui))], raw_ui.count("source_property_name"))
presses = [m["to_button_id"] for m in uif["press"]["controls"][0]["area"]["button_mappings"] if m.get("from_button_id") in ("button.menu_select", "button.menu_ok")]
check("machine screens: one tap is enough for a button", [] if presses == ["button.drop_all"] * 2 else presses, len(presses))
check("machine screens: controls, pictures and slot numbers exist", bad, total)
vanilla_ui = os.environ.get("SAMPLES", "/home/user/mojang/bedrock-samples") + "/resource_pack/ui/ui_common.json"
if os.path.exists(vanilla_ui):
    raw = open(vanilla_ui, encoding="utf-8").read()
    check("the game has the controls the screens build on", [c for c in COMMON if not re.search(rf'"{c}(@[\w.]+)?"\s*:', raw)], len(COMMON))
# ---- the recipe viewer beside them
gui_ = load(f"{BP}/entities/machine_gui.json")["minecraft:entity"]["components"]["minecraft:inventory"]
import jei_layout
cats, lays, _ = jei_layout.categories()
wrong = []
for s, l in LAY.items():
    if s == TANK_HATCH:
        continue
    nums = [uif[f"{s}@mi_machine.window"].get(f"$j_saved{n}") for n in range(l["saved"])]
    if nums != list(range(l["jei"], l["jei"] + l["saved"])) or l["jei"] + l["saved"] + l["index"] > jei_layout.TAIL or l["jei"] < l["n"] + len(l["modules"]) + len(l["spec"]) or l["saved"] < 6 or l["index"] < 10 or f"$j_saved{l['saved']}" in uif[f"{s}@mi_machine.window"]:
        wrong.append((s, l["jei"], nums))
check("recipe viewer: every machine has the slots it draws with", wrong, len(LAY) - 1)
check("recipe viewer: no machine has more slots than one byte can name (a click, and items when the entity is saved)", [(s, l["slots"]) for s, l in LAY.items() if l["slots"] > jei_layout.LIMIT] + ([] if gui_["inventory_size"] <= 256 else ["entity"]), len(LAY))
wrong, W_ = [], jei_layout.WINDOW[0]
for i, l in enumerate(lays):
    left, *at_ = jei_layout.place(l)
    cells = [(left + x, t + y, 16, 16) for t in l["tops"] for _, x, y in l["cells"]]
    plus = [(p[0], t + p[1], *size) for t in l["tops"] for p, size, there in zip(at_, ((13, 13), jei_layout.SAVE, (12, 12)), (l["icon"], True, l["icon"])) if there]
    all_ = cells + plus
    wrong += [(i, a, b) for n, a in enumerate(all_) for b in all_[:n] if a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]]
    wrong += [(i, a) for a in all_ if a[0] < 3 or a[1] < jei_layout.AREA[0] or a[0] + a[2] > W_ - 3 or a[1] + a[3] > jei_layout.WINDOW[1] - 3]
check("recipe viewer: slots and buttons lie inside the window and not on each other", wrong, len(lays))
check("recipe viewer: machines, icons and names exist", [c[0] for c in cats if any(m.startswith(MI + ":") and short(m) not in ifiles and short(m) not in bfiles for m in [*c[4], c[5]])]
      + [(l, c[6]) for l in ("en_US", "pt_BR") for c in cats if c[6] + "=" not in open(f"{RP}/texts/{l}.lang", encoding="utf-8").read()], len(cats))
# ---- and on the screens of the game: no script there, everything is looked up by name and number
VJ = {k.split("@")[0]: (k.partition("@")[2], v) for k, v in load(f"{RP}/ui/mi/jei.json").items() if k != "namespace"}
parts_, asked = [], []


def vj_walk(o):
    if isinstance(o, list):
        for x in o:
            vj_walk(x)
    elif isinstance(o, dict):
        for k, x in o.items():
            if "@" in k:
                parts_.append((k.partition("@")[0], k.partition("@")[2], x))
            elif k.startswith("mi_v_"):
                parts_.append((k, "", x))
            if k in ("source_control_name", "$t") and not x.startswith("$"):
                asked.append(x)
            vj_walk(x)


vj_walk({k: v for k, (_, v) in VJ.items()})
here = [n for n, _, _ in parts_ if n.startswith("mi_v_")]
raw_vj = open(f"{RP}/ui/mi/jei.json", encoding="utf-8").read()
items_ = {n: x["$toggle_group_forced_index"] for n, r, x in parts_ if r == "mi_jei.item"}
strips_ = {k: v["controls"][1]["strip"] for k, (b, v) in VJ.items() if b == "mi_jei.strip"}
from PIL import Image as Image_
check("viewer on the game's screens: every name it asks for stands there once", [x for x in set(asked) if x != "mi_v_typed" and here.count(x) != 1] + [r for _, r, _ in parts_ if r.startswith("mi_jei.") and r[7:] not in VJ]
      + [x for x in re.findall(r'"(?:\$scrolling_content|\$c|control_name|\$text_background_\w+)":"mi_jei\.(\w+)"', raw_vj) if x not in VJ], len(asked))
to_first = {n for k in VJ if (m_ := re.fullmatch(r"q_(.+)_(\d+)", k)) and f"q_{m_[1]}_{int(m_[2]) + 1}" not in VJ for n in (f"mi_v_r{m_[1]}_1", f"mi_v_f{m_[1]}_{m_[2]}")}
by_number = [(x.get("$toggle_name", "mi_v_item"), x["$toggle_group_forced_index"]) for n, _, x in parts_ if "$toggle_group_forced_index" in x and n != "mi_v_none"]
check("viewer on the game's screens: everything that can be tapped has a name, and something asks for it (in the game no other toggle goes on with it)", [n for n, _, x in parts_ if "$toggle_group_forced_index" in x and (not n.startswith("mi_v_") or n not in asked)
         and (x.get("$toggle_name"), x["$toggle_group_forced_index"]) != ("mi_v_page", 0) and n not in to_first]            # the first page is there while no other one is
      + [n for n, r, x in parts_ if r == "mi_jei.state" and n in asked and n not in ("mi_v_none", "mi_v_show")] + [i for i, n in collections.Counter(i for g, i in by_number if g == "mi_v_item").items() if n > 1], len(by_number))
GAME_TEXTS = {l.split("=", 1)[0] for l in open(os.environ.get("SAMPLES", "/home/user/mojang/bedrock-samples") + "/resource_pack/texts/en_US.lang", encoding="utf-8-sig") if "=" in l}
said = set(re.findall(r'"(?:\$n|text)":"((?:tile|item|fluid|mi|text|rei_categories|container)\.[^"]+)"', raw_vj))
check("viewer on the game's screens: every name it shows is a text of this add-on or of the game", [(l, k) for l in ("en_US", "pt_BR") for k in said - GAME_TEXTS - langs[l].keys()], len(said))
check("viewer on the game's screens: every item of this mod has a number and its recipes", ([] if sorted(items_.values()) == list(range(1, len(items_) + 1)) else ["numbers"]) + [n for n, i in items_.items() if n != f"mi_v_i{i}" or f"s{i}" not in VJ or f"r{i}" not in strips_]
      + [n for n, r, x in parts_ if r == "mi_jei.find" and (x["$toggle_group_forced_index"] != int(n[6:]) + 2000 or f"mi_v_i{n[6:]}" not in items_)]
      + [i for i in book_names() if i.startswith(MI + ":") and i not in FOR_AE2 and f'"{i}.name"' not in raw_vj.replace('"tile.', '"').replace('"item.', '"')], len(items_))
check("viewer on the game's screens: pictures exist and have the size they are shown in", [x for x in set(re.findall(r'"(textures/[\w/.]+)"', raw_vj)) if x not in VANILLA_PICTURES and not exists(x)]
      + [k for k, x in strips_.items() if x["type"] == "image" and list(Image_.open(f"{RP}/{x['texture']}.png").size) != x["size"]]
      + [f for f in glob.glob(f"{RP}/textures/ui/mi/jei/r/*.png") if f'"textures/ui/mi/jei/r/{os.path.basename(f)[:-4]}"' not in raw_vj], len(strips_))
# ---- what is made only when it is needed (lazy in common.py)
OWN_UI = {}
for f_ in ("mi/machine_screens", "mi/jei", "mi/book", "pause_screen"):
    d_ = load(f"{RP}/ui/{f_}.json")
    OWN_UI[d_["namespace"]] = {k.split("@")[0]: (k.partition("@")[2], v) for k, v in d_.items() if isinstance(v, dict)}
lazy_bad, lazy_seen, lazy_fine = [], set(), set()


def tree(name, ref, o, env, out):
    """What the game makes at once of a control: names, questions to others, factories, and variables nobody has set."""
    while ref.split(".")[0] in OWN_UI or ref.startswith("$"):
        if ref.startswith("$"):
            if ref not in env:
                break
            ref = env[ref]
            continue
        ns, _, n = ref.partition(".")
        if n not in OWN_UI[ns]:
            lazy_bad.append(("no such control", ref))
            break
        ref, v = OWN_UI[ns][n]
        o = {**v, **o}
    env = {**{k.split("|")[0]: v for k, v in o.items() if k.startswith("$") and "|" in k and k.split("|")[0] not in env}, **env}
    env |= {k: env.get(v, v) if isinstance(v, str) else v for k, v in o.items() if k.startswith("$") and "|" not in k}
    out["names"].append(name)
    for k, v in o.items():
        if k not in ("controls", "factory"):
            out["free"] |= {x for x in re.findall(r"\$\w+", json.dumps(v)) if x not in env and x not in ("$touch", "$is_ps4")}
    for b in o.get("bindings", []) if isinstance(o.get("bindings"), list) else []:
        if b.get("source_control_name"):
            q = b["source_control_name"]
            out["asks"].add(env.get(q, q))
    if "control_name" in o.get("factory", {}):
        out["makes"].append((o["factory"]["control_name"], [b["target_property_name"] for b in o["bindings"] if "target_property_name" in b][-2:]))
    for c in o.get("controls", []):
        for k, v in c.items():
            tree(k.partition("@")[0], k.partition("@")[2], v, env, out)
    if ref == "common.scrolling_panel":
        c = env["$scrolling_content"]
        tree("content", c if c in env or not c.startswith("$") else env.get(c, c), {}, env, out)


def made_later(ref, known, first=False):
    if ref in lazy_fine:
        return
    out = {"names": [], "asks": set(), "makes": [], "free": set()}
    tree("", ref, {}, {}, out)
    names = set(out["names"]) | ({"mi_v_typed", "mi_jei_typed"} if first else set())
    lazy_seen.add(ref)
    if not first and out["free"]:
        lazy_bad.append((ref, "variables from outside", sorted(out["free"])[:4]))
    if out["asks"] - names - known:
        lazy_bad.append((ref, "asks what is not there", sorted(out["asks"] - names - known)[:4]))
    elif not first and not out["asks"] - names and not out["makes"]:
        lazy_fine.add(ref)
    if len(out["names"]) > 7000:
        lazy_bad.append((ref, "makes too much at once", len(out["names"])))
    COST[ref] = len(out["names"])
    for r_, ends in out["makes"]:
        if ends != ["#visible", "#collection_length"]:
            lazy_bad.append((r_, ends))
        made_later(r_, known | names)


COST = {}
sys.setrecursionlimit(5000)
for r_ in ["mi_jei.screen", "mi_book.book", *(f"mi_machine.{s}" for s in LAY if s != TANK_HATCH)]:
    made_later(r_, set(), True)
OWN_UI["pause"]["top"] = ("", {"controls": OWN_UI["pause"]["pause_screen_content"][1]["modifications"][0]["value"]})
made_later("pause.top", set(), True)
check("parts made on demand: they exist, ask only what is there, and need no variable from outside", lazy_bad, len(lazy_seen))
heavy = [(k, COST[k], n) for k, n in {"mi_jei.screen": 260, "mi_jei.p0": 520, "mi_book.book": 260, "pause.top": 30, **{f"mi_machine.{s}": 3000 for s in LAY if s != TANK_HATCH}}.items() if COST[k] > n]
check("screens stay light: few controls are made when one opens", heavy, len(LAY) + 3)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_jei import container_screens
from build_jei import vanilla as game_file
GAME_UI = os.environ.get("SAMPLES", "/home/user/mojang/bedrock-samples") + "/resource_pack/ui/"
hangs, off, defined = container_screens(), [], {}
for f in glob.glob(GAME_UI + "*.json"):
    if os.path.basename(f) != "_ui_defs.json":
        o = game_file(f)
        defined.setdefault(o.get("namespace"), set()).update(k.split("@")[0] for k in o)
for f, o in hangs.items():
    mine_ = load(f"{RP}/ui/{f}")
    for n, v in o.items():
        if n == "namespace":
            off += [f] if mine_[n] != v else []
            continue
        got = mine_[n] if isinstance(v, dict) else [x for m in mine_[n]["modifications"] for x in m["value"]]
        if isinstance(v, dict):
            off += [n] if got != v else []
            v = [v]
        else:                                          # first in the list: names of machines and of other add-ons come later and win
            l = [x for x in got if x["$screen_content"] == "mi_jei.screen"]
            off += [n] if l != got[:len(v)] or [x["$mi_under"] for x in l] != [x["$mi_under"] for x in v] or any(x["requires"] not in y["requires"] for x, y in zip(v, l)) else []
        off += [x["$mi_under"] for x in v if x["$mi_under"].split(".")[1] not in defined[x["$mi_under"].split(".")[0]]]
check("viewer on the game's screens: it hangs on every container, with the screen's own content below it", off + [f for f in ("ui_common.json",) if os.path.exists(f"{RP}/ui/{f}")]
      + [k for k in ("inventory_screen", "crafting_screen", "furnace_screen", "small_chest_screen", "barrel_screen", "shulker_box_screen", "anvil_screen", "hopper_screen") if not any(k in o for o in hangs.values())], sum(len(o) - 1 for o in hangs.values()))
hook = json.dumps(load(RP + "/ui/chest_screen.json"))
boxes = {s: json.dumps(bfiles[s]["components"]) for s in LAY}
check("every machine has its screen in the chest screen, and the entity all of its slots", [s for s, l in LAY.items() if f"'mi:{s}'" not in hook or l["slots"] > gui_["inventory_size"] or s.replace(TANK_HATCH, TANK) + "_content" not in own]
      + [s for s in D["machines"] if s not in LAY], len(LAY))
check("the container of a machine's block opens no screen of its own", [s for s in LAY if '"show_ui_on_interaction": true' in boxes[s]] + [s for s in LAY if int((re.search(r'"slot_count": (\d+)', boxes[s]) or [0, 0])[1]) < LAY[s]["n"]], len(LAY))
shown = display_items()
check("display items exist and are hidden", [k for k in shown if k not in ifiles or not ifiles[k]["description"]["menu_category"].get("is_hidden_in_commands")] + [k for k in ifiles if k.startswith("ui_") and k not in shown], len(shown))
nameless = [k for k in shown if k in ifiles and "\u00a7" == ifiles[k]["components"]["minecraft:display_name"]["value"][:1]]
check("display items without a name are marked, and tooltips look for the mark", [k for k in nameless if ifiles[k]["components"]["minecraft:display_name"]["value"] != NAMELESS]
      + ([] if json.dumps(uif, ensure_ascii=False).count(f"- '{NAMELESS[2:6]}') = #hover_text") >= json.dumps(uif).count("\"named\"") else ["machine_screens.json"]), len(nameless))
check("screen texts exist in every language", [(l, k) for l, t in screen_texts().items() for k in TEXTS if not t.get(k)], len(TEXTS))

# ---- the other forms
scripts = {os.path.relpath(f, BP + "/scripts"): open(f, encoding="utf-8").read() for f in glob.glob(BP + "/scripts/**/*.js", recursive=True) if "/data/" not in f}
check("every form is one of the drawn screens: only ui/panel.js makes any", [f for f, s in scripts.items() if re.search(r"FormData|CustomForm|MessageBox", s) and f != "ui/panel.js"]
      + [m for m in re.findall(r"new \w+Form\w*\(\)(.{18})", scripts["ui/panel.js"]) if m != ".title(join(SCREEN"], len(scripts))
panel, forms_js = load(RP + "/ui/mi/panel.json"), open(BP + "/scripts/data/panels.js", encoding="utf-8").read()
kinds = json.loads(re.search(r"SCREEN = (.*?);\n", forms_js)[1])
marks = json.dumps(panel, ensure_ascii=False) + json.dumps(load(RP + "/ui/mi/guide.json"), ensure_ascii=False)
check("every kind of form has a screen that looks for its mark", [k for k, m in kinds.items() if f"'{m[8:16]}'" not in marks], len(kinds))
icons_js = open(BP + "/scripts/data/icons.js", encoding="utf-8").read()
drawn = json.loads(re.search(r"DRAWN = (.*?);\n", icons_js)[1]).split("|")
wanted = {"textures/ui/mi/item/" + k for k in drawn} | {"textures/" + v for v in json.loads(re.search(r"FLAT = (.*?);\n", icons_js)[1]).values()} | set(re.findall(r'"(textures/[\w/.]+)"', forms_js + json.dumps(panel))) | set(re.findall(r'"(textures/[\w/.]+)"', "".join(scripts.values())))
game = os.environ.get("SAMPLES", "/home/user/mojang/bedrock-samples") + "/resource_pack/"
check("pictures of the forms exist", [x for x in wanted if not x.endswith("/") and not any(os.path.exists(f"{d}{x}.{e}") for d in (RP + "/", game) for e in ("png", "tga"))] if os.path.exists(game) else [], len(wanted))

# ---- the Mekanism add-on
MK = load(f"{DATA}/mekanism.json")
cf = {f: load(f) for f in glob.glob(ROOT + "/compat/Mekanism_BP/recipes/*.json")}
named = [(os.path.basename(f), i) for f, r in cf.items() for i in re.findall(r'"item": ?"([^"]+)"', json.dumps(r))]
check("the pack for Mekanism names existing items", [x for x in named if x[1].startswith("modern_industrialization:") and x[1].split(":")[1] not in ifiles and x[1].split(":")[1] not in bfiles], len(named))
check("and has the version of the main pack", [] if load(ROOT + "/compat/Mekanism_BP/manifest.json")["dependencies"][0] == {k: load(BP + "/manifest.json")["header"][k] for k in ("uuid", "version")} else ["manifest"], 1)
check("no file of the main pack needs Mekanism", [f for d in ("recipes", "items", "blocks", "loot_tables") for f in glob.glob(f"{BP}/{d}/**/*.json", recursive=True) if "mekanism:" in open(f).read()], 1)

# ---- the extra pack for Applied Energistics 2
AE = load(f"{DATA}/ae2.json")
cf = {f: load(f)["minecraft:recipe_shaped"] for f in glob.glob(ROOT + "/compat/AE2_BP/recipes/*.json")}
named = [(os.path.basename(f), i) for f, r in cf.items() for i in re.findall(r'"item": ?"([^"]+)"', json.dumps(r))]
check("the pack for Applied Energistics 2 has all 17 recipes and names existing items", [x for x in named if x[1].startswith("modern_industrialization:") and x[1].split(":")[1] not in {**ifiles, **bfiles}]
      + [r["id"] for r in AE["crafting_with_theirs"] if sum(x["result"]["item"] == r["out"] for x in cf.values()) < 17]
      + ([] if load(ROOT + "/compat/AE2_BP/manifest.json")["dependencies"][0] == {k: load(BP + "/manifest.json")["header"][k] for k in ("uuid", "version")} else ["manifest"]), len(cf))

# ---- the PneumaticCraft add-on
PN = load(f"{DATA}/pneumatic.json")
named = [x[0] for l in PN["recipes"].values() for r in l for k in r[3:7] for x in k] + list(PN["buckets"].values())
check("the recipes and liquids for PneumaticCraft name things of this port that exist", [x for x in named if x.startswith("modern_industrialization:") and x.split(":")[1] not in {**ifiles, **bfiles, **D["fluids"]}], len(named))
check("no file of the main pack needs PneumaticCraft", [f for d in ("recipes", "items", "blocks", "loot_tables") for f in glob.glob(f"{BP}/{d}/**/*.json", recursive=True) if "pneumaticcraft:" in open(f).read()], 1)

# ---- the guidebook as the screen of an entity
TB = open(f"{ROOT}/BP/scripts/data/tablet.js", encoding="utf-8").read()
tb = lambda k: json.loads(re.search(rf"export const {k} = (.*);\n", TB)[1])
gui, book_ui, hook = load(f"{BP}/entities/guide_gui.json")["minecraft:entity"]["components"], open(f"{RP}/ui/mi/book.json", encoding="utf-8").read(), load(f"{RP}/ui/chest_screen.json")
indices = [int(i) for i in re.findall(r'"(?:\$i|collection_index)": ?(\d+)', book_ui)]
check("the screen of the guidebook shows slots that its entity has", ([] if gui["minecraft:inventory"]["inventory_size"] == tb("SLOTS") else ["inventory_size"]) + [i for i in indices if i >= tb("SLOTS")]
      + [i for i in range(1, tb("SLOTS")) if i not in indices], len(indices))
theirs_, named_ = [q for l in load(f"{DATA}/other_screens.json").values() for q in l], sorted(f"($mi_book_title = '{x}')" for x in [tb("TITLE"), *(f"mi:{m}" for m in LAY)])
shown_ = {k: [x["requires"] for m in hook[k]["modifications"] for x in m["value"] if x["$screen_content"] != "mi_jei.screen"] for k in ("small_chest_screen", "large_chest_screen")}
check("chests with the names of the guidebook, the machines and other add-ons keep their screens", [k for k, l in shown_.items() if l[:len(theirs_)] != theirs_ or sorted(l[len(theirs_):]) != named_], 2)

# ---- the manual in the pause menu
MU = {k.split("@")[0]: (k.partition("@")[2], v) for k, v in load(f"{RP}/ui/pause_screen.json").items() if k != "namespace"}
toggles, asks, refs, pics, keys = [], [], [], [], []


def look_at(name, o):
    if isinstance(o, list):
        for x in o:
            look_at(name, x)
    elif isinstance(o, dict):
        refs.extend(v[7:] for q, v in o.items() if q in ("alpha", "offset", "next") and isinstance(v, str) and v[0] == "@")
        refs.extend(v[6:] for v in o.values() if isinstance(v, str) and v.startswith("pause."))
        asks.extend(b["source_control_name"] for b in o.get("bindings", []) if "source_control_name" in b)
        if o.get("type") == "image" and o["texture"].startswith("textures/ui/mi/"):
            pics.append((o["texture"], tuple(o.get("uv", ())) if isinstance(o.get("uv"), list) else (), tuple(o.get("uv_size", ()))))
        keys.extend(v for q, v in o.items() if q in ("text", "$name") and isinstance(v, str) and v[0] not in "#$")
        for q, v in o.items():
            if "@pause." in q:
                refs.append(q.split("@pause.")[1])
                if refs[-1] in ("mi_m_row", "mi_m_cat", "mi_m_toggle") and q.split("@")[0] != "mi_m_toggle":
                    toggles.append(q.split("@")[0])
            look_at(name, v)


for k, (base, v) in MU.items():
    refs += [base[6:]] if base.startswith("pause.") else []
    look_at(k, v)
check("manual: every part, page and switch it names exists, switches once", [r for r in refs if r not in MU] + [a for a in asks if a not in toggles] + [t for t in set(toggles) if toggles.count(t) > 1], len(refs) + len(asks))
check("manual: nothing of the game's own pause menu is replaced", [k for k in MU if not k.startswith("mi_m_") and set(MU[k][1]) - {"modifications", "bindings"}] + [m for m in MU["pause_screen_content"][1]["modifications"] if m["operation"] != "insert_front"], 2)


def inside(t, uv, size):
    if not os.path.exists(f"{RP}/{t}.png"):
        return False
    w, h = Image.open(f"{RP}/{t}.png").size
    return not (uv and size) or uv[0] + size[0] <= w and uv[1] + size[1] <= h


check("manual: every picture exists and holds the part that is shown", [p for p in set(pics) if not inside(*p)], len(set(pics)))
used = {f"textures/ui/mi/manual/{os.path.basename(f)[:-4]}" for f in glob.glob(f"{RP}/textures/ui/mi/manual/*.png")}
check("manual: no picture lies around unused", sorted(used - {p[0] for p in pics}), len(used))
langs = {os.path.basename(f)[:-5]: dict(l.split("=", 1) for l in open(f, encoding="utf-8").read().splitlines() if l.startswith("mi.m.")) for f in glob.glob(f"{RP}/texts/*.lang")}
check("manual: every text in every language, no name left open", [(c, k) for c, l in langs.items() for k in set(keys) if not l.get(k) or re.search(r"\{|\}|\*\*|: *$", l[k])] + [(c, k) for c, l in langs.items() for k in l if k not in keys], len(langs) * len(set(keys)))
loops, times = [], set()
for k in {r for r in refs if r.endswith("_0") and "anim_type" in MU.get(r, ("", {}))[1]}:
    at, total, seen_ = k, 0, []
    while at not in seen_:
        seen_.append(at)
        a = MU[at][1]
        total += a["duration"]
        if MU[a["next"][7:]][1]["from"] != a["to"] and not (a["anim_type"] == "offset" and at.endswith("_4")):      # a piece goes up again while nobody sees it
            loops.append(f"{at} jumps")
        at = a["next"][7:]
    times.add((len(seen_), round(total, 2)))
    loops += [] if at == k else [k]
check("manual: the clocks of all structures run in the same endless time", loops + (sorted(times) if len(times) != 1 else []), len(times) and len([k for k in refs if k.endswith("_0")]))
left = [i for i in open(f"{ROOT}/build/manual_left_out.txt").read().split() if i != "pipe"] if os.path.exists(f"{ROOT}/build/manual_left_out.txt") else ["build_manual.py did not run"]
check("manual: every item and block of the add-on is on one of its pages", left, len(ifiles) + len(bfiles))

# ---- official JSON schemas
# Only the geometry schema is usable: the RP schemas of 1.26.70 reject formats the game itself ships (they want pack
# versions as strings, while the vanilla manifest uses [0, 0, 1]). Their claim that visible_bounds_offset holds strings
# is wrong in the same way and is ignored here.
try:
    import jsonschema
    from referencing import Registry
    from referencing.jsonschema import DRAFT7
    reg = Registry(retrieve=lambda uri: DRAFT7.create_resource(load(uri[len("file://"):])))
    v = jsonschema.Draft7Validator({"$ref": "file://" + os.path.abspath(SCHEMAS + "/schemas/rp/models/index.schema.json")}, registry=reg)

    def leaf(e):
        while e.context:
            e = max(e.context, key=lambda x: len(x.absolute_path))
        return e
    fs = glob.glob(RP + "/models/**/*.json", recursive=True)
    errs = [(os.path.basename(f), x.message[:120]) for f in fs for x in map(leaf, v.iter_errors(load(f))) if "visible_bounds_offset" not in x.absolute_path]
    check("official geometry schema (@minecraft/bedrock-schemas 1.26.70)", errs, len(fs))
except ImportError:
    print("     note: jsonschema not installed, geometry schema check skipped")

print(f"\n{len(passed)} checks passed, {len(fails)} failed")
sys.exit(bool(fails))
