#!/usr/bin/env python3
"""Converts the jar's assets into RP/ and writes the render/UI/sound/guide mappings to data/."""
import collections
import glob
import os
import re
import shutil

from PIL import Image, ImageChops

import geometry as geo
from common import *

TEX = os.path.join(ASSETS, "textures")
OUT = os.path.join(RP, "textures", "mi")
PREFIX = "textures/mi/"
terrain, item_tex, flipbook = {}, {}, []
report = collections.Counter()
items, blocks, fluids, machines, pipes = (load(f"{DATA}/{n}.json") for n in ("items", "blocks", "fluids", "machines", "pipes"))
pipes = pipes["pipes"]


def save(img, rel):
    p = os.path.join(RP, "textures", rel + ".png")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    img.save(p, optimize=True)


def rgba(path):
    return Image.open(path).convert("RGBA")


def key(loc):
    """Texture location -> atlas key; vanilla textures point at the vanilla Bedrock pack."""
    ns, p = loc.split(":")
    if ns == "minecraft":
        v = {"block/tnt_top": "textures/blocks/tnt_top", "block/tnt_bottom": "textures/blocks/tnt_bottom", "block/bricks": "textures/blocks/brick"}[p]
        k = "mi.vanilla." + p.split("/")[1]
        terrain[k] = {"textures": v}
        return k
    k = "mi." + p.replace("/", ".")
    assert k in terrain, loc
    return k


def reset(*paths):
    for p in paths:
        shutil.rmtree(os.path.join(RP, p), ignore_errors=True)


reset("textures", "models", "block_culling", "attachables", "texts", "sounds")

# ------------------------------------------------------------ block textures
skip = re.compile(r"fluid/template/|block/pipes/|block/locked|block/hatch_placement_overlay")
for f in sorted(glob.glob(TEX + "/block/**/*.png", recursive=True) + glob.glob(TEX + "/fluid/*_still.png")):
    rel = os.path.relpath(f, TEX)[:-4]
    if skip.search(rel):
        continue
    img = rgba(f)
    save(img, "mi/" + rel)
    k = "mi." + rel.replace("/", ".")
    terrain[k] = {"textures": PREFIX + rel}
    report["block/fluid textures"] += 1
    meta = f + ".mcmeta"
    if os.path.exists(meta):
        a = load(meta)["animation"]
        cnt = img.height // img.width
        fr = [x if isinstance(x, int) else x["index"] for x in a.get("frames", range(cnt))]
        flipbook.append({"flipbook_texture": PREFIX + rel, "atlas_tile": k, "ticks_per_frame": a.get("frametime", 1),
                         "frames": fr, "blend_frames": bool(a.get("interpolate", False))})
    else:
        assert img.height == img.width, f

# running liquid: the still picture sliding down, one pixel per frame
LIQUIDS = [f for f, v in fluids.items() if ":" not in f and not v["isGas"]]
for f in LIQUIDS:
    still = rgba(f"{TEX}/fluid/{f}_still.png")
    cnt = still.height // 16
    im = Image.new("RGBA", (16, 512))
    for i in range(32):
        fr = still.crop((0, 16 * (i if cnt == 32 else 0), 16, 16 * (i if cnt == 32 else 0) + 16))
        im.paste(ImageChops.offset(fr, 0, i % 16), (0, 16 * i))
    save(im, f"mi/fluid/{f}_flow")
    terrain[f"mi.fluid.{f}_flow"] = {"textures": f"{PREFIX}fluid/{f}_flow"}
    flipbook.append({"flipbook_texture": f"{PREFIX}fluid/{f}_flow", "atlas_tile": f"mi.fluid.{f}_flow", "ticks_per_frame": 1, "frames": list(range(32)), "blend_frames": False})
    report["liquid flow textures"] += 1

# overlay drawn over the inactive one: bake it when the active sprite does not cover it
models = {os.path.basename(p)[:-5]: load(p) for p in glob.glob(ASSETS + "/models/block/*.json")}


def active_composite(base, act):
    """MachineBlockEntityRenderer draws the active sprite above the inactive one."""
    if base is None or base == act:
        return act
    bi, ai = (rgba(os.path.join(TEX, x.split(":")[1] + ".png")) for x in (base, act))
    w = ai.width
    if bi.height != bi.width:
        return act
    out = ai.copy()
    hidden = True
    for y in range(0, ai.height, w):
        fr = Image.alpha_composite(bi, ai.crop((0, y, w, y + w)))
        if fr.tobytes() != ai.crop((0, y, w, y + w)).tobytes():
            hidden = False
        out.paste(fr, (0, y))
    if hidden:
        return act
    rel = act.split(":")[1] + "_over_" + base.split("/")[-1]
    k = "mi." + rel.replace("/", ".")
    if k not in terrain:
        save(out, "mi/" + rel)
        terrain[k] = {"textures": PREFIX + rel}
        report["composited active overlays"] += 1
        src = next((x for x in flipbook if x["flipbook_texture"] == PREFIX + act.split(":")[1]), None)
        if src:
            flipbook.append({**src, "flipbook_texture": PREFIX + rel, "atlas_tile": k})
    return MI + ":" + rel


# --------------------------------------------------------- pipes (pre-tinted)
def tint(img, color):
    c = tuple(int(color[i:i + 2], 16) for i in (1, 3, 5))
    r, g, b, a = img.split()
    return Image.merge("RGBA", [ch.point(lambda v, k=k: v * k // 255) for ch, k in zip((r, g, b), c)] + [a])


ENDPOINTS = {"item": {"pipe": "item", "block": "item_item", "in": "item_in", "in_out": "item_in_out", "out": "item_out"},
             "fluid": {"pipe": "fluid", "block": "fluid_item", "in": "fluid_in", "in_out": "fluid_in_out", "out": "fluid_out"},
             "electricity": {"pipe": "electricity", "block": "electricity_blocks"}}
render_pipes = {}
for p, v in pipes.items():
    render_pipes[p] = {}
    for e, t in ENDPOINTS[v["kind"]].items():
        rel = f"block/pipes/{p}/{e}"
        save(tint(rgba(f"{TEX}/block/pipes/{t}.png"), v["color"]), "mi/" + rel)
        k = "mi." + rel.replace("/", ".")
        terrain[k] = {"textures": PREFIX + rel}
        render_pipes[p][e] = k
        report["pre-tinted pipe textures"] += 1
# the ME wires, which only do something together with the port of Applied Energistics 2
wires = {}
for w in load(f"{DATA}/ae2.json")["wires"]:
    rel, k = f"block/pipes/{w}/pipe", f"mi.block.pipes.{w}.pipe"
    save(tint(rgba(f"{TEX}/block/pipes/me.png"), pipes[w.replace("me_wire", "item_pipe")]["color"]), "mi/" + rel)
    terrain[k] = {"textures": PREFIX + rel}
    wires[w] = k
    report["pre-tinted pipe textures"] += 1

# ------------------------------------------------------------- item textures
icons, no_icon = {}, []
for s in items:
    m = load(f"{ASSETS}/models/item/{s}.json")
    t = m.get("textures", {})
    layers = [t[k] for k in sorted(t) if k.startswith("layer")]
    if not layers:
        no_icon.append(s)  # drawn from the block model, a pipe, a tank or a barrel
        continue
    imgs = []
    for loc in layers:
        ns, p = loc.split(":")
        assert ns == MI, loc
        im = rgba(f"{TEX}/{p}.png")
        if im.height != im.width:
            im = im.crop((0, 0, im.width, im.width))  # item icons cannot be animated: first frame
            report["animated item icons reduced to frame 0"] += 1
        imgs.append(im)
    im = imgs[0]
    for o in imgs[1:]:
        im = Image.alpha_composite(im, o)
    save(im, "mi/item/" + s)
    item_tex["mi." + s] = {"textures": PREFIX + "item/" + s}
    icons[s] = "mi." + s
    report["item icons"] += 1
save(rgba(TEX + "/item/redstone_control_module_low.png"), "mi/item/redstone_control_module_low")
item_tex["mi.redstone_control_module_low"] = {"textures": PREFIX + "item/redstone_control_module_low"}

# marker for missing multiblock parts: the outline of a block, tinted by the particle
guide = Image.new("RGBA", (16, 16))
for i in range(16):
    for x, y in ((i, 0), (i, 15), (0, i), (15, i)):
        guide.putpixel((x, y), (255, 255, 255, 230))
for i in range(6, 10):
    for j in range(6, 10):
        guide.putpixel((i, j), (255, 255, 255, 200))
save(guide, "mi/particle/guide")
# marks on pipes: an arrow head whose wings stick out beside the arm, a frame around a pipe filled with fluid
arrow, ring = Image.new("RGBA", (16, 16)), Image.new("RGBA", (16, 16))
for x in range(16):
    tip = 2 + abs(2 * x - 15) // 2
    for y in range(tip, min(16, tip + 6)):
        arrow.putpixel((x, y), (255, 255, 255, 255) if tip < y < tip + 5 else (40, 40, 40, 255))
    for y in range(16):
        if min(x, y, 15 - x, 15 - y) < 3:
            ring.putpixel((x, y), (255, 255, 255, 200))
save(arrow, "mi/particle/arrow")
save(ring, "mi/particle/ring")

# ------------------------------------------------------------------ geometry
java = {n: load(f"{ASSETS}/models/{p}.json") for n, p in (("tank", "base/tank"), ("forge_hammer", "block/forge_hammer"))}
GEO = {"machine": [geo.machine_geometry()], "tank": [geo.from_java_model("geometry.mi.tank", java["tank"])],
       "forge_hammer": [geo.from_java_model("geometry.mi.forge_hammer", java["forge_hammer"])],
       "pipe": [geo.pipe_geometry(m) for m in range(64)], "pipe_item": [geo.pipe_item_geometry()], "liquid": [geo.liquid_geometry(i) for i in range(1, 10)]}
ENTITY_GEO = {"pipe_bundle": [geo.pipe_bundle_geometry()], "tank_fluid": [geo.fluid_geometry()], "large_tank_fluid": [geo.large_fluid_geometry()]}
for folder, group in (("blocks", GEO), ("entity", ENTITY_GEO)):
    for n, gs in group.items():
        write(f"{RP}/models/{folder}/{n}.geo.json", json.dumps({"format_version": "1.21.0", "minecraft:geometry": gs}, separators=(",", ":")) + "\n")
        report["geometries"] += len(gs)

# between two blocks of the same liquid no face is drawn: sideways only where both are equally deep and run the same way
part = lambda bone, d: {"direction": d, "geometry_part": {"bone": bone, "cube": 0, "face": d}}
write(f"{RP}/block_culling/liquid.json", json.dumps({"format_version": "1.21.80", "minecraft:block_culling_rules": {"description": {"identifier": f"{MI}:culling.liquid"}, "rules": [
    {**part("body", "down"), "condition": "same_block", "cull_against_full_and_opaque": True},
    *({**part("body", d), "condition": "same_block_permutation", "cull_against_full_and_opaque": False} for d in ("north", "south", "east", "west")),
    *({**part(f"top_{k}", "up"), "condition": "same_block", "cull_against_full_and_opaque": False} for k in range(5))]}}, indent=1) + "\n")

# ------------------------------------------- block -> geometry + materials map
FULL = "minecraft:geometry.full_block"


def cube_materials(m):
    t = {k: key(v) for k, v in m["textures"].items()}
    return {"minecraft:block/cube_all": lambda: {"*": t["all"]},
            "minecraft:block/cube_column": lambda: {"*": t["side"], "up": t["end"], "down": t["end"]},
            "minecraft:block/cube_bottom_top": lambda: {"*": t["side"], "up": t["top"], "down": t["bottom"]}}[m["parent"]]()


casings = {}
for p in sorted(glob.glob(ASSETS + "/models/machine_casing/*.json")):
    m = load(p)
    if m.get("loader"):
        b = m["block"]
        mats = {"*": key(b.replace(":", ":block/"))} if b.startswith("minecraft") else cube_materials(models[short(b)])
    else:
        mats = cube_materials(m)
    casings[os.path.basename(p)[:-5]] = {"side": mats["*"], "top": mats.get("up", mats["*"]), "bottom": mats.get("down", mats["*"])}


def overlays(o):
    g = lambda *ks: next((o[k] for k in ks if k in o), None)
    pick = {"front": (("front", "side"), ("front_active", "front", "side_active", "side")),
            "left": (("left", "side"), ("left_active", "left", "side_active", "side")),
            "back": (("back", "side"), ("back_active", "back", "side_active", "side")),
            "right": (("right", "side"), ("right_active", "right", "side_active", "side")),
            "top": (("top",), ("top_active", "top")), "bottom": (("bottom",), ("bottom_active", "bottom"))}
    idle, active = {}, {}
    for f, (i, a) in pick.items():
        bi, ac = g(*i), g(*a)
        if bi:
            idle[f] = key(bi)
        if ac:
            active[f] = key(active_composite(bi, ac))
    return {"idle": idle, "active": active, **{k: key(o[k]) for k in ("output", "item_auto", "fluid_auto") if k in o}}


render = {}
for s in blocks:
    cls = blocks[s]["class"]
    if cls == "MIFluidBlock":
        continue
    m = models[s]
    if cls == "PipeBlock":
        render[s] = {"kind": "pipe", "geometry": "geometry.mi.pipe.m<mask>"}
    elif m.get("loader") == MI + ":machine":
        # features the loader supports but no shipped model uses; fail loudly if that ever changes
        assert "tiered_overlays" not in m and not any(re.match(r"(top|bottom)_[nsew]", k) for k in m["default_overlays"]), s
        r = {"kind": "machine", "geometry": "geometry.mi.machine", "casing": m["casing"], "overlays": overlays(m["default_overlays"])}
        if m.get("no_overlay_on_output_side"):
            r["noOverlayOnOutputSide"] = True
        render[s] = r
    elif m.get("parent") == MI + ":base/tank":
        render[s] = {"kind": "tank", "geometry": "geometry.mi.tank", "materials": {"*": key(m["textures"]["0"])}}
    elif "elements" in m:
        render[s] = {"kind": "model", "geometry": "geometry.mi." + s, "materials": {"*": key(m["textures"][s])}}
    else:
        render[s] = {"kind": "cube", "geometry": FULL, "materials": cube_materials(m)}
dump_lines(DATA + "/render.json", {"casings": casings, "pipes": render_pipes, "wires": wires, "icons": icons, **{"block:" + k: v for k, v in render.items()}})

# --------------------------------------------------------------------- atlas
write(RP + "/textures/terrain_texture.json", json.dumps({"resource_pack_name": "mi", "texture_name": "atlas.terrain", "padding": 8, "num_mip_levels": 4,
      "texture_data": dict(sorted(terrain.items()))}, indent=1) + "\n")
write(RP + "/textures/item_texture.json", json.dumps({"resource_pack_name": "mi", "texture_name": "atlas.items", "texture_data": dict(sorted(item_tex.items()))}, indent=1) + "\n")
dump_lines(RP + "/textures/flipbook_textures.json", flipbook)
SOUND = {"stone": "stone", "deepslate": "deepslate", "grass": "grass", "anvil": "anvil"}
write(RP + "/blocks.json", json.dumps({"format_version": "1.21.40", **{f"{MI}:{s}": {"sound": SOUND[v["sound"]]} for s, v in blocks.items() if v["class"] != "MIFluidBlock"}}, indent=1) + "\n")

# -------------------------------------------------------------------- armor
ARMOR = {"helmet": ("helmet", "variable.helmet_layer_visible = 0.0;", 1), "chestplate": ("chestplate", "variable.chest_layer_visible = 0.0;", 1),
         "leggings": ("leggings", "variable.leg_layer_visible = 0.0;", 2), "boots": ("boots", "variable.boot_layer_visible = 0.0;", 1)}
WORN = {"rubber_helmet": ("rubber", "helmet"), "rubber_boots": ("rubber", "boots"), "diesel_jetpack": ("diesel_jetpack", "chestplate"),
        "gravichestplate": ("gravichestplate", "chestplate"), **{f"quantum_{p}": ("quantum", p) for p in ARMOR}}
for i, (mat, part) in WORN.items():
    assert i in items, i
    g, setup, layer = ARMOR[part]
    rel = f"mi/models/armor/{mat}_{layer}"
    save(rgba(f"{TEX}/models/armor/{mat}_layer_{layer}.png"), rel)
    dump_pretty(f"{RP}/attachables/{i}.json", {"format_version": "1.10.0", "minecraft:attachable": {"description": {
        "identifier": f"{MI}:{i}", "materials": {"default": "armor", "enchanted": "armor_enchanted"},
        "textures": {"default": "textures/" + rel, "enchanted": "textures/misc/enchanted_item_glint"},
        "geometry": {"default": "geometry.humanoid.armor." + g}, "scripts": {"parent_setup": setup}, "render_controllers": ["controller.render.armor"]}}})
    report["armor attachables"] += 1
for e in ("villager", "zombie_villager"):
    save(rgba(f"{TEX}/entity/{e}/profession/industrialist.png"), f"mi/entity/{e}/industrialist")
save(rgba(TEX + "/block/locked.png"), "mi/entity/locked")
save(rgba(TEX + "/block/hatch_placement_overlay.png"), "mi/entity/hatch_placement_overlay")

# ----------------------------------------------------------------------- GUI
UI = "ui/mi/"
atlas = rgba(TEX + "/gui/container/slot_atlas.png")
SPRITES = {  # name: (u, v, w, h) - coordinates from the client screen classes
    "slot/item": (0, 0, 18, 18), "slot/fluid": (18, 0, 18, 18), "slot/nuclear_empty": (36, 0, 18, 18),
    "slot/item_player_locked": (72, 0, 18, 18), "slot/fluid_player_locked": (90, 0, 18, 18),
    "slot/item_machine_locked": (108, 0, 18, 18), "slot/fluid_machine_locked": (126, 0, 18, 18),
    "slot/upgrades": (0, 80, 18, 18), "slot/casings": (18, 80, 18, 18), "slot/redstone_module": (36, 80, 18, 18), "slot/overdrive_module": (0, 98, 18, 18),
    "icon/temperature": (144, 0, 20, 20), "icon/neutron_absorption": (164, 0, 20, 20), "icon/neutron_flux": (184, 0, 20, 20), "icon/neutron_generation": (204, 0, 20, 20),
    "icon/gunpowder_overclock": (0, 58, 20, 20), "icon/problem": (22, 58, 16, 16),
    "energy/empty": (230, 0, 13, 18), "energy/full": (243, 0, 13, 18),
    "button/fluid_auto_off": (0, 18, 20, 20), "button/item_auto_off": (20, 18, 20, 20), "button/lock_off": (40, 18, 20, 20),
    "button/fluid_auto_on": (0, 38, 20, 20), "button/item_auto_on": (20, 38, 20, 20), "button/lock_on": (40, 38, 20, 20),
    "button/hover": (60, 18, 20, 20), "button/hover_small": (138, 58, 12, 12), "button/shape": (138, 38, 20, 20),
    "button/minus": (150, 58, 12, 12), "button/plus": (162, 58, 12, 12), "button/previous": (174, 58, 12, 12), "button/next": (186, 58, 12, 12),
    "button/minus_disabled": (150, 70, 12, 12), "button/plus_disabled": (162, 70, 12, 12), "button/previous_disabled": (174, 70, 12, 12), "button/next_disabled": (186, 70, 12, 12),
    "tank/scale": (60, 38, 32, 48), "tank/frame": (92, 38, 46, 62)}
for s, (u, v, w, h) in SPRITES.items():
    save(atlas.crop((u, v, u + w, v + h)), UI + s)
    report["ui sprites"] += 1
PB = rgba(TEX + "/gui/pipe/buttons.png")
for s, (u, v, w, h) in {"priority_on": (0, 0, 20, 20), "priority_off": (20, 0, 20, 20), "priority_on_hover": (0, 20, 20, 20), "priority_off_hover": (20, 20, 20, 20),
                        "small": (0, 40, 12, 12), "wide": (12, 40, 20, 12), "small_hover": (0, 52, 12, 12), "wide_hover": (12, 52, 20, 12)}.items():
    save(PB.crop((u, v, u + w, v + h)), UI + "pipe/" + s)
    report["ui sprites"] += 1
bg = rgba(TEX + "/gui/container/background.png")
for a, b in (("container/multiblock_info", "multiblock_info"), ("container/slot_problem", "slot/problem"), ("efficiency_bar", "bar/efficiency_atlas"), ("megane_bar", "bar/megane"),
             ("colorbar", "bar/nuclear_colorbar"), ("container/forge_hammer", "screen/forge_hammer"), ("pipe/fluid", "screen/fluid_pipe"), ("pipe/item", "screen/item_pipe")):
    im = rgba(f"{TEX}/gui/{a}.png")
    if b.startswith("screen/"):
        im = im.crop((0, 0, 176, im.getbbox()[3] if a != "container/forge_hammer" else 166))
    save(im, UI + b)
    report["ui sprites"] += 1
# nine-slice panel: 4 px border taken from the corners of the original background
panel = Image.new("RGBA", (12, 12))
bb = bg.crop((0, 0, 176, 256))
for dx, sx in ((0, 0), (4, 20), (8, 172)):
    for dy, sy in ((0, 0), (4, 6), (8, 252)):
        panel.paste(bb.crop((sx, sy, sx + 4, sy + 4)), (dx, dy))
save(panel, UI + "panel")
dump_pretty(RP + "/textures/ui/mi/panel.json", {"nineslice_size": 4, "base_size": [12, 12]})

# progress bars: pre-rendered frames 0..20, usable as a swapped image in any UI system
PROGRESS_STEPS = 20
progress = {}
for f in sorted(glob.glob(TEX + "/gui/progress_bar/*.png")):
    n_ = os.path.basename(f)[:-4]
    im = rgba(f)
    w, h = im.width, im.height // 2
    vertical = n_ == "furnace"
    progress[n_] = {"width": w, "height": h, "vertical": vertical, "frames": PROGRESS_STEPS + 1}
    for i in range(PROGRESS_STEPS + 1):
        fr = im.crop((0, 0, w, h))
        if vertical:
            px = h * i // PROGRESS_STEPS
            if px:
                fr.paste(im.crop((0, 2 * h - px, w, 2 * h)), (0, h - px))
        else:
            px = w * i // PROGRESS_STEPS
            if px:
                fr.paste(im.crop((0, h, px, 2 * h)), (0, 0))
        save(fr, f"{UI}progress/{n_}_{i:02d}")
        report["progress/energy frames"] += 1
em, fu = atlas.crop((230, 0, 243, 18)), atlas.crop((243, 0, 256, 18))
for i in range(19):
    fr = em.copy()
    if i:
        fr.paste(fu.crop((0, 18 - i, 13, 18)), (0, 18 - i), fu.crop((0, 18 - i, 13, 18)))
    save(fr, f"{UI}energy/bar_{i:02d}")
    report["progress/energy frames"] += 1
ef = rgba(TEX + "/gui/efficiency_bar.png")
for i in range(PROGRESS_STEPS + 1):
    fr = ef.crop((0, 2, 102, 6))
    if i:
        fr.paste(ef.crop((0, 0, 5 * i, 2)), (1, 1))
    save(fr, f"{UI}bar/efficiency_{i:02d}")
    report["progress/energy frames"] += 1

# fluid icons (first animation frame, already coloured by the mod's datagen)
for f in fluids:
    if f.startswith("minecraft:"):
        continue
    save(rgba(f"{TEX}/fluid/{f}_still.png").crop((0, 0, 16, 16)), f"{UI}fluid/{f}")
    report["fluid icons"] += 1
# water and lava are vanilla fluids, so the mod has no texture for them; draw them from its own templates
for f, (template, color) in {"water": ("water_like", (0x3F, 0x76, 0xE4, 230)), "lava": ("lava_like", (0xE8, 0x6A, 0x14, 255))}.items():
    im = rgba(f"{TEX}/fluid/template/{template}.png").crop((0, 0, 16, 16))
    save(Image.merge("RGBA", [b.point(lambda v, c=c: min(255, v * c // 200)) for b, c in zip(im.split()[:3], color)] + [Image.new("L", im.size, color[3])]), f"{UI}fluid/{f}")
    report["fluid icons"] += 1

# complete machine backgrounds, composed like MachineScreen.renderBg
slot_img = {k: atlas.crop((u, v, u + w, v + h)) for k, (u, v, w, h) in SPRITES.items()}
gui_map = {}
for m, v in machines.items():
    g = v["gui"]
    w, h = g["width"], g["height"]
    im = Image.new("RGBA", (w, h))
    im.paste(bg.crop((0, 256 - h + 4, w, 256)), (0, 4))
    im.paste(bg.crop((0, 0, w, 4)), (0, 0))
    ui = v["ui"]
    if "crafting_multiblock_gui" in ui or "generator_multiblock_gui" in ui:
        im.alpha_composite(rgba(TEX + "/gui/container/multiblock_info.png"), (5, 16))
    for kind in ("items", "fluids"):
        for s in v.get(kind, []):
            nme = ("item" if kind == "items" else "fluid") + ("_player_locked" if "locked" in s else "")
            im.alpha_composite(slot_img["slot/" + nme], (s["x"] - 1, s["y"] - 1))
    if "progress_bar" in ui:
        p = ui["progress_bar"]
        b = rgba(f"{TEX}/gui/progress_bar/{p['progressBarType']}.png").crop((0, 0, p["width"], p["height"]))
        im.alpha_composite(b, (p["renderX"], p["renderY"]))
    if "energy_bar" in ui:
        im.alpha_composite(em, (ui["energy_bar"]["renderX"], ui["energy_bar"]["renderY"]))
    for b in ("recipe_efficiency_bar", "temperature_bar"):
        if b in ui:
            im.alpha_composite(ef.crop((0, 2, 102, 6)), (ui[b]["renderX"] - 1, ui[b]["renderY"] - 1))
            if b == "temperature_bar":
                im.alpha_composite(slot_img["icon/temperature"], (ui[b]["renderX"] - 22, ui[b]["renderY"] - 9))
    if "large_tank_fluid_display" in ui:
        im.alpha_composite(slot_img["tank/frame"], (70, 12))
        im.alpha_composite(slot_img["tank/scale"], (77, 19))
    save(im, f"{UI}machine/{m}")
    gui_map[m] = f"textures/{UI}machine/{m}"
    report["machine screens"] += 1
dump_pretty(DATA + "/ui.json", {"root": "textures/" + UI, "progress": progress, "energyFrames": 19, "efficiencyFrames": PROGRESS_STEPS + 1,
                                "sprites": {k: list(v[2:]) for k, v in SPRITES.items()}})

# -------------------------------------------------------------------- sounds
dump_pretty(DATA + "/sounds.json", {
    "_note": "The jar ships no .ogg files; the mod only plays vanilla sound events. verified = event name found in the 1.26.71 server binary",
    "events": {j: {"bedrock": b, "verified": v, "use": u} for j, b, v, u in (
        ("item.armor.equip_generic", "armor.equip_generic", True, "equip jetpack, gravichestplate, quantum and rubber armor"),
        ("item.axe.strip", "use.wood", False, "diesel chainsaw strips a log"),
        ("item.shovel.flatten", "use.grass", False, "diesel mining drill makes a path"),
        ("item.bucket.fill", "bucket.fill_water", False, "steam mining drill filled with water"),
        ("block.fire.ambient", "fire.fire", False, "steam mining drill starts burning fuel"),
        ("entity.item.break", "random.break", False, "forge hammer tool breaks"),
        ("block.smithing_table.use", "smithing_table.use", True, "forge hammer crafting"),
        ("ui.stonecutter.select_recipe", "block.stonecutter.use", True, "forge hammer recipe selection"),
        ("entity.villager.work_toolsmith", "block.smithing_table.use", True, "industrialist works at its station"),
        ("block.anvil.*", "anvil (block sound group in RP/blocks.json)", True, "forge hammer place/break/step"))}})

# ------------------------------------------------------------- localisation
LOCALES = {"cs_cz": "cs_CZ", "de_de": "de_DE", "en_gb": "en_GB", "en_us": "en_US", "fr_fr": "fr_FR", "ja_jp": "ja_JP", "ko_kr": "ko_KR", "pt_br": "pt_BR",
           "ru_ru": "ru_RU", "tr_tr": "tr_TR", "uk_ua": "uk_UA", "zh_cn": "zh_CN", "zh_tw": "zh_TW"}
DROP = ("tag.", "config.", "ftbquests.", MI + ".configuration", MI + ".")


def bedrock_key(k):
    for a, b in (("block.", "tile."), ("item.", "item.")):
        if k.startswith(a + MI + ".") and k.count(".") == 2:
            return f"{b}{MI}:{k.split('.')[2]}.name"
    return k


def bedrock_text(v):
    v = re.sub(r"%(\d+\$)?[dfs]", lambda m: "%" + (m.group(1) or "") + "s", v)
    return v.replace("\n", "\\n").replace("\t", " ")


EXTRA = {"entity.modern_industrialization:industrialist.name": "Industrialist", "pack.name": "Modern Industrialization Complete", "pack.description": "Unofficial Bedrock port by Daniel. Original mod by Azercoco & Technici4n (MIT)."}
# strings the Java screens show as icons or tooltips; translations in data/texts, else English
EXTRA.update({"text.modern_industrialization.be." + k: v for k, v in {
    "Working": "Working",
    "LockHint": "Lock editing: click to lock or unlock this slot",
    "Idle": "Idle",
    "Making": "Making: %s",
    "Fuel": "Fuel: %s %%",
    "UseBucket": "Use held container",
    "EmptyTank": "Empty this tank (deletes the fluid)",
    "LockContents": "Lock to contents",
    "LockHeld": "Lock to held item",
    "LockHeldFluid": "Lock to held fluid",
    "KeepEmpty": "Keep empty",
    "Unlock": "Remove lock",
    "Slots": "Item slots",
    "SlotIn": "Input slot %s",
    "SlotOut": "Output slot %s",
    "SlotAny": "Slot %s",
    "LockedTo": "Locked: %s",
    "Capacity": "Capacity",
    "OutputSide": "Output side",
    "InputSide": "Input side",
    "Side0": "Front",
    "Side1": "Back",
    "Side2": "Left",
    "Side3": "Right",
    "Side4": "Top",
    "Side5": "Bottom",
    "Dir0": "Down",
    "Dir1": "Up",
    "Dir2": "North",
    "Dir3": "South",
    "Dir4": "West",
    "Dir5": "East",
    "TakeOut": "Take out: %s",
    "Modules": "Upgrades and modules",
    "Back": "Back",
    "Forward": "Forward",
    "Goals": "Advancements",
    "WaterSources": "Water source blocks: %s",
    "ClearFluid": "Clear the network fluid",
    "LocksItems": "Click a slot to lock it or to change its capacity.",
    "PartOf": "Part of: %s",
    "NotLinked": "Not part of a complete multiblock",
    "ItemAutoBoth": "Move items to and from the block above",
    "FluidAutoBoth": "Move fluids to and from the block above",
    "Hatch_item_input": "Item input hatch",
    "Hatch_item_output": "Item output hatch",
    "Hatch_fluid_input": "Fluid input hatch",
    "Hatch_fluid_output": "Fluid output hatch",
    "Hatch_energy_input": "Energy input hatch",
    "Hatch_energy_output": "Energy output hatch",
    "Hatch_large_tank": "Large tank hatch",
    "Hatch_nuclear_item": "Nuclear item hatch",
    "Hatch_nuclear_fluid": "Nuclear fluid hatch",
    "MissingCount": "Blocks missing or wrong: %s",
    "BuildList": "Materials and hatches",
    "ShowMissing": "Show missing blocks for 30 s",
    "BuildCreative": "Creative: place the missing casings",
    "PutHere": "Here: %s",
    "Buckets": "buckets",
    "DrillEmpty": "The drill needs water and fuel. Use it to open its screen.",
    "TakeOutStack": "Take out a stack",
    "PutIn": "Put in: %s (%s)",
    "NoFuelCarried": "You carry no furnace fuel.",
    "NoBatteriesCarried": "You carry no batteries.",
    "NoHammer": "No hammer carried: only the basic recipes work.",
    "NothingToHammer": "You carry nothing that can be hammered.",
    "HammerWear": "tool -%s",
    "OrOthers": " (or %s others)",
    "MadeBy": "Recipes: %s",
    "UsedFor": "Uses: %s",
    "PageNext": "Next page (%s / %s)",
    "RecipeSearch": "Recipe search",
    "JeiMove": "Move the items in",
    "JeiSearch": "Search with letters on the screen",
    "JeiMine": "Show only what this machine makes",
    "JeiNone": "No recipe", "JeiChoose": "Tap an item in the list to see its recipes",
    "JeiSave": "Save",
    "JeiRemove": "Remove",
    "JeiSaved": "Saved",
    "JeiMakes": "Used to make:",
    "JeiAll": "Show all items",
    "OpenHint": "Look at the machine and press the button \"Open\".",
    "JeiLock": "Lock the slots for this recipe",
    "JeiRecipes": "Recipes",
    "JeiUses": "Uses",
    "JeiMissing": "Missing:",
    "JeiNoFluid": "Fluid you do not carry:",
    "JeiNoRoom": "No room in the machine",
    "JeiShift": "Shift-click: as many as possible",
    "TunnelSaved": "Way in %s: use the card on the ways out",
    "TunnelOut": "Way out of tunnel %s",
    "TunnelIn": "Way in of tunnel %s, ways out: %s",
    "TunnelEmpty": "The card is empty: sneak and use it on the way in first.",
    "WireHoldsParts": "First take off what is attached to the wire.",
    "SearchFor": "Name or id",
    "HeldItem": "Held item: %s",
    "NothingFound": "Nothing found.",
    "Advancements": "Advancements (%s / %s)",
    "BookHint": "Press the button \"Open\" to read the guidebook.",
    "LockAll": "Lock all to their contents",
    "UnlockAll": "Unlock all",
    "GoalDone": "Done",
    "GoalOpen": "Not done yet",
    "GoalsAbove": "Show those above (%s)",
    "GoalBefore": "Comes after:",
    "GoalAfter": "Leads to:",
    "ChooseMaterial": "Press one of your items to hammer it.",
    "BuildInWorld": "Place the controller and use its screen for the materials.",
    "LayerLegend": "§e■§r controller  §7■§r block  §b■§r block or hatch; seen from above, back row first",
    "Layer": "Layer %s",
    "Craft_crafting": "Crafting table",
    "Craft_smelting": "Furnace",
    "Craft_blasting": "Blast furnace (vanilla)",
    "Craft_smithing": "Smithing table",
    "Craft_forge_hammer": "Forge hammer",
}.items()})
base = {bedrock_key(k): port_text(bedrock_text(v), "en_US") for k, v in lang().items() if not k.startswith(DROP)}
coverage = {}
# words that are too long for their place: the button of a pipe's connection and the line under it
SHORT = {"ru_RU": {"PipeConnectionIO": "Вв/Выв", "NetworkMovedItems": "Перемещено сетью"}, "uk_UA": {"NetworkMovedItems": "Переміщено мережею"}, "fr_FR": {"NetworkMovedItems": "Déplacés par le réseau"}}
for j, b in LOCALES.items():
    d = {bedrock_key(k): port_text(bedrock_text(v), b) for k, v in lang(j).items() if not k.startswith(DROP)}
    for k, v in d.items():
        assert k in base, k
    coverage[b] = [len(d), len(base)]
    own = load(f"{DATA}/texts/{b}.json") if os.path.exists(f"{DATA}/texts/{b}.json") else {}
    for k, v in own.items():
        k = {"entity": "entity.modern_industrialization:industrialist.name"}.get(k, k if k.startswith(("pack.", "_")) else "text.modern_industrialization.be." + k)
        if k != "_note":
            assert k in EXTRA and v.count("%s") == EXTRA[k].count("%s"), k
            d[k] = v
    mod = load(f"{DATA}/texts/mod/{b}.json") if os.path.exists(f"{DATA}/texts/mod/{b}.json") else {}       # what the mod itself left untranslated
    for k, v in mod.items():
        assert k in base and v.count("%s") == base[k].count("%s"), k
        d[k] = v
    d.update({"text.modern_industrialization." + k: v for k, v in SHORT.get(b, {}).items()})
    for n in [*load(f"{DATA}/render.json")["pipes"], *wires, "energy_p2p_tunnel"]:          # items in Java, but the game names a block that is an item after the block
        if f"item.{MI}:{n}.name" in base:
            d[f"tile.{MI}:{n}.name"] = {**base, **d}[f"item.{MI}:{n}.name"]
    for c in [b] + [c for c, like in ALIASES.items() if like == b]:
        write(f"{RP}/texts/{c}.lang", "".join(f"{k}={v}\n" for k, v in {**EXTRA, **base, **d}.items()))
dump_pretty(RP + "/texts/languages.json", sorted([*LOCALES.values(), *ALIASES]))
report["languages"] = len(LOCALES)

# ----------------------------------------------------------------- guidebook
def attrs(s):
    return {k: v for k, v in re.findall(r'(\w+)="([^"]*)"', s)}


def parse_md(text):
    m = re.match(r"---\n(.*?)\n---\n?(.*)", text, re.S)
    head, body = (m.group(1), m.group(2)) if m else ("", text)
    nav = {k: v.strip().strip("\"'") for k, v in re.findall(r"^\s+(title|icon|parent|position):\s*(.+?)\s*$", head, re.M)}
    ids = re.findall(r"^\s+-\s*([a-z0-9_:]+)", head, re.M)
    out, para = [], []

    def flush():
        if para:
            out.append({"p": " ".join(para)})
            para.clear()
    lines = body.split("\n")
    i = 0
    while i < len(lines):
        ln = lines[i].strip()
        t = re.match(r"<(\w+)([^>]*?)/?>$", ln)
        if not ln:
            flush()
        elif ln.startswith("#"):
            flush()
            out.append({"h": len(ln) - len(ln.lstrip("#")), "t": ln.lstrip("# ")})
        elif ln.startswith(("- ", "* ")):
            flush()
            out.append({"li": ln[2:]})
        elif re.match(r"!\[.*\]\((.*)\)", ln):
            flush()
            out.append({"img": os.path.basename(re.match(r"!\[.*\]\((.*)\)", ln).group(1))})
        elif t and t.group(1) == "GameScene":
            flush()
            sc = {"scene": []}
            i += 1
            while i < len(lines) and "</GameScene" not in lines[i]:
                tt = re.match(r"\s*<(\w+)(.*?)/?>", lines[i])
                if tt:
                    sc["scene"].append({"tag": tt.group(1), **attrs(tt.group(2))})
                i += 1
            out.append(sc)
        elif t:
            flush()
            out.append({"tag": t.group(1), **attrs(t.group(2))})
        else:
            para.append(ln)
        i += 1
    flush()
    return {**nav, **({"items": ids} if ids else {}), "body": out}


GB = os.path.join(ASSETS, "mi_guidebook")
imgs = set()
known = {r["id"] for f in glob.glob(DATA + "/recipes/**/*.json", recursive=True) for r in load(f)}
for old in glob.glob(DATA + "/guidebook/*.json"):
    os.remove(old)
for loc in ["en_us"] + sorted(d[1:] for d in os.listdir(GB) if d.startswith("_")):
    root = GB if loc == "en_us" else os.path.join(GB, "_" + loc)
    pages = {}
    for f in sorted(glob.glob(root + "/**/*.md", recursive=True)):
        rel = os.path.relpath(f, root)[:-3]
        if not rel.startswith("_"):
            pg = pages[rel] = parse_md(open(f, encoding="utf-8").read())
            ok = [b for b in pg["body"] if b.get("tag") != "Recipe" or short(b["id"]) in known]
            report["outdated recipe links dropped from guide translations"] += len(pg["body"]) - len(ok)
            assert loc != "en_us" or len(ok) == len(pg["body"]), rel
            pg["body"] = ok
    dump_lines(f"{DATA}/guidebook/{LOCALES[loc]}.json", pages)
    report["guidebook pages"] += len(pages)
for f in glob.glob(GB + "/**/*.png", recursive=True):
    n_ = os.path.basename(f)[:-4]
    if n_ not in imgs:
        imgs.add(n_)
        save(rgba(f), UI + "guidebook/" + n_)

# ------------------------------------------------------------------ manifest
shutil.copy(ASSETS + "/milogo.png", RP + "/pack_icon.png")
dump_pretty(RP + "/manifest.json", {"format_version": 2, "header": {
    "name": "pack.name", "description": "pack.description", "uuid": "3c0c5c0e-6d0f-4d0b-9a55-7a2b1e5f7c11", "version": [0, 1, 0], "min_engine_version": [1, 26, 70]},
    "modules": [{"type": "resources", "uuid": "a3f1f7f2-0f0b-4b0e-8b6e-52c9d6a1c3d4", "version": [0, 1, 0]}],
    "metadata": {"authors": ["Daniel (unofficial Bedrock port)", "Azercoco & Technici4n (original mod)"], "license": "MIT",
                 "url": "https://github.com/AztechMC/Modern-Industrialization"}})
report["terrain keys"], report["flipbooks"] = len(terrain), len(flipbook)
dump_pretty(DATA + "/asset_report.json", {"counts": dict(report), "itemsDrawnFromBlockOrModel": len(no_icon), "localeCoverage": coverage})
print(json.dumps(load(DATA + "/asset_report.json"), indent=1))
