"""Draws the pictures of the guidebook: blocks and multiblocks as the Java guide shows them, and recipes on their crafting grid.

Vanilla items on these pictures come from Mojang's bedrock-samples (SAMPLES), as they would on a screenshot."""
import numpy as np
from PIL import Image

import geometry as g
from common import *

SAMPLES = os.environ.get("SAMPLES", "/home/user/mojang/bedrock-samples") + "/resource_pack/textures/"
RN = load(f"{DATA}/render.json")
TERRAIN = load(f"{RP}/textures/terrain_texture.json")["texture_data"]
ITEMS = load(f"{RP}/textures/item_texture.json")["texture_data"]
GEO = {x["description"]["identifier"]: x for f in glob.glob(RP + "/models/**/*.json", recursive=True) for x in load(f)["minecraft:geometry"]}
MACHINES = load(f"{DATA}/machines.json")
CUBE = {"bones": [{"name": "cube", "cubes": [{"origin": [-8, 0, -8], "size": [16, 16, 16], "uv": {f: {"uv": [0, 0], "uv_size": [16, 16], "material_instance": f} for f in g.NORMAL}}]}]}
box = lambda frm, to, wide=16: {"bones": [{"name": "cube", "cubes": [{"origin": [8 - to[0], frm[1], frm[2] - 8], "size": [to[i] - frm[i] for i in range(3)],
                       "uv": {f: {"uv": [0, 0], "uv_size": [wide, 16], "material_instance": f} for f in g.NORMAL}}]}]}
# id -> flat picture, or the faces of a block
VANILLA_ART = {"diamond": "items/diamond", "clay_ball": "items/clay_ball", "lava_bucket": "items/bucket_lava", "water_bucket": "items/bucket_water", "bucket": "items/bucket_empty", "iron_ingot": "items/iron_ingot",
               "hopper": "items/hopper", "stick": "items/stick", "glass_pane": "blocks/glass",
               "barrel": {"*": "barrel_side", "up": "barrel_top"}, "glass": {"*": "glass"}, "brick_block": {"*": "brick"}, "heavy_weighted_pressure_plate": {"*": "iron_block", "box": ((1, 0, 1), (15, 1, 15))},
               "furnace": {"*": "furnace_side", "up": "furnace_top", "north": "furnace_front_off"}, "blast_furnace": {"*": "blast_furnace_side", "up": "blast_furnace_top", "north": "blast_furnace_front_off"},
               "iron_chain": {"*": "chain1", "box": ((6.5, 0, 6.5), (9.5, 16, 9.5), 3)}}
cache = {}


def picture(path):
    if path not in cache:
        im = Image.open(path + ".png").convert("RGBA")
        cache[path] = im.crop((0, 0, im.width, min(im.width, im.height)))
    return cache[path]


def material(k):
    p = TERRAIN[k]["textures"]
    p = p if isinstance(p, str) else p["path"] if isinstance(p, dict) else p[0]
    return np.array(picture((SAMPLES + p[len("textures/"):]) if p.startswith("textures/blocks") else f"{RP}/{p}"))


def look(i):
    """-> (geometry, material of an instance and face, bone filter) of a block, or None for flat items."""
    n = short(i)
    if i.startswith("minecraft:"):
        v = VANILLA_ART[i.split(":")[1]]
        if isinstance(v, str):
            return None
        tex = {k: np.array(picture(f"{SAMPLES}blocks/{t}")) for k, t in v.items() if k != "box"}
        return (box(*v["box"]) if "box" in v else CUBE), lambda mi, f: tex.get(f, tex["*"]), lambda b: True
    if n in RN["pipes"]:
        return GEO["geometry.mi.pipe_item"], lambda mi, f: material(RN["pipes"][n]["pipe"]), lambda b: True
    r = RN.get("block:" + n)
    if not r:
        return None
    if r["kind"] == "machine":
        c, o = RN["casings"][r["casing"].split(":")[-1]], r["overlays"]
        ov = o["idle"]
        return GEO[r["geometry"]], lambda mi, f: material(c[mi[7:]]) if mi.startswith("casing_") else material(ov[mi]) if mi in ov else None, lambda b: b == "casing" or b.startswith("overlay_")
    m = r["materials"]
    return CUBE if r["geometry"] == "minecraft:geometry.full_block" else GEO[r["geometry"]], lambda mi, f: material(m.get(f if r["geometry"] == "minecraft:geometry.full_block" else mi, m["*"])), lambda b: True


def faces_of(blocks):
    cam = np.array([1.0, 0.8165, -1.0])
    cam /= np.linalg.norm(cam)
    rt = np.cross([0, 1, 0], cam)
    rt /= np.linalg.norm(rt)
    up = np.cross(cam, rt)
    solid = {p for p, i in blocks if (look(i)[0] is CUBE and not i.endswith(":glass")) or RN.get("block:" + short(i), {}).get("kind") == "machine"}
    faces = []
    for p, i in blocks:
        geo, mat, bones = look(i)
        for b in geo["bones"]:
            if not bones(b["name"]):
                continue
            for c in b["cubes"]:
                o, s = c["origin"], c["size"]
                f, t = (8 - o[0] - s[0], o[1], o[2] + 8), (8 - o[0], o[1] + s[1], o[2] + s[2] + 8)
                for name, u in c["uv"].items():
                    n = g.NORMAL[name]
                    if np.dot(n, cam) <= 1e-6 or (p in solid and tuple(int(p[k] + n[k]) for k in range(3)) in solid):
                        continue
                    tx = mat(u.get("material_instance"), name)
                    if tx is None:
                        continue
                    uv, us = u["uv"], u["uv_size"]
                    q = [uv[0], uv[1], uv[0] + us[0], uv[1] + us[1]]
                    if name in ("up", "down"):
                        q = [q[2], q[3], q[0], q[1]]
                    base, r = [(q[0], q[1]), (q[0], q[3]), (q[2], q[3]), (q[2], q[1])], u.get("uv_rotation", 0) // 90
                    P = np.array(g.corners(name, f, t), float) + np.array(p) * 16
                    faces.append((np.stack([P @ rt, -(P @ up)], 1), P @ cam, [base[(k + r) % 4] for k in range(4)], tx, {"up": 1, "north": .82, "south": .82}.get(name, .62)))
    return faces


def draw(blocks, size, over=3, margin=1, frame=None):
    """blocks: [(position, id)] in Java coordinates, seen from the north-east above like GuideME and the inventory do; north is the right side.
    With `frame`, a list of blocks too, they are drawn where they would be on the picture of that list."""
    faces = faces_of(blocks)
    pts = np.concatenate([f[0] for f in (faces_of(frame) if frame else faces)])
    lo, hi = pts.min(0), pts.max(0)
    W, H = size[0] * over, size[1] * over
    S = min((W - 2 * margin * over) / (hi[0] - lo[0]), (H - 2 * margin * over) / (hi[1] - lo[1]))
    off = np.array([W, H]) / 2 - (lo + hi) / 2 * S
    img, zb = np.zeros((H, W, 4), np.uint8), np.full((H, W), -1e9)
    for P, Z, cuv, tx, shade in faces:
        P = P * S + off
        e1, e2 = P[1] - P[0], P[3] - P[0]
        det = e1[0] * e2[1] - e1[1] * e2[0]
        if abs(det) < 1e-6:
            continue
        (x0, y0), (x1, y1) = np.floor(P.min(0)).astype(int), np.ceil(P.max(0)).astype(int)
        ys, xs = np.mgrid[max(0, y0):min(H, y1 + 1), max(0, x0):min(W, x1 + 1)]
        dx, dy = xs + .5 - P[0][0], ys + .5 - P[0][1]
        A, B = (dx * e2[1] - dy * e2[0]) / det, (-dx * e1[1] + dy * e1[0]) / det
        ok = (A >= -1e-9) & (A <= 1) & (B >= -1e-9) & (B <= 1)
        U = cuv[0][0] + A * (cuv[1][0] - cuv[0][0]) + B * (cuv[3][0] - cuv[0][0])
        V = cuv[0][1] + A * (cuv[1][1] - cuv[0][1]) + B * (cuv[3][1] - cuv[0][1])
        z, n = Z[0] + A * (Z[1] - Z[0]) + B * (Z[3] - Z[0]), tx.shape[0]
        col = tx[np.clip((V / 16 * n).astype(int), 0, n - 1), np.clip((U / 16 * n).astype(int), 0, n - 1)].copy()
        ok &= (col[..., 3] > 127) & (z > zb[ys, xs])
        col[..., :3] = (col[..., :3] * shade).astype(np.uint8)
        col[..., 3] = 255
        img[ys[ok], xs[ok]] = col[ok]
        zb[ys[ok], xs[ok]] = z[ok]
    a = img.astype(np.float32)                          # shrink with weighted colours, or the edges turn dark
    a = a.reshape(H // over, over, W // over, over, 4)
    w = a[..., 3:].sum((1, 3))
    rgb = (a[..., :3] * a[..., 3:]).sum((1, 3)) / np.maximum(w, 1)
    return Image.fromarray(np.concatenate([rgb, w / over ** 2], -1).astype(np.uint8), "RGBA")


def flat_path(i):
    """The picture file of a flat item, as a pack or the game knows it."""
    if i.startswith("minecraft:"):
        return "textures/" + VANILLA_ART[i.split(":")[1]]
    p = ITEMS[RN["icons"].get(short(i)) or f"mi.{short(i)}"]["textures"]
    return p if isinstance(p, str) else p[0]


def icon(i, px):
    """An item as in a slot, px wide."""
    if look(i):
        return draw([((0, 0, 0), i)], (px, px))
    im = picture(SAMPLES + flat_path(i)[len("textures/"):] if i.startswith("minecraft:") else f"{RP}/{flat_path(i)}")
    return im.resize((px, px), 0)


DIGITS = {"0": "01110100011000110001100011000101110", "1": "00100011000010000100001000010001110", "2": "01110100010000100010001000100011111", "3": "11111000100010000010000011000101110", "4": "00010001100101010010111110001000010",
          "5": "11111100001111000001000011000101110", "6": "00110010001000011110100011000101110", "7": "11111000010001000100010000100001000", "8": "01110100011000101110100011000101110", "9": "01110100011000101111000010001001100"}


def stack(im, i, n, x, y, k):
    """Item i in the slot whose inside starts at (x, y), in screen pixels; k picture pixels each."""
    ic = icon(i, 16 * k)
    im.alpha_composite(ic, (x * k, y * k))
    if n > 1:
        s = str(n)
        for shade, c in ((1, (62, 62, 62, 255)), (0, (255, 255, 255, 255))):
            for j, d in enumerate(s):
                for q, bit in enumerate(DIGITS[d]):
                    if bit == "1":
                        X, Y = x + 17 - 6 * (len(s) - j) + q % 5 + shade, y + 9 + q // 5 + shade
                        im.paste(c, (X * k, Y * k, (X + 1) * k, (Y + 1) * k))


def recipe(kind, inputs, grid, out, count, k=3):
    """The crafting grid (or the furnace) of the game, 126 x 66 screen pixels."""
    W, H = 126, 66
    im = Image.new("RGBA", (W * k, H * k), (0, 0, 0, 0))
    rect = lambda c, x0, y0, x1, y1: im.paste(c, (x0 * k, y0 * k, x1 * k, y1 * k))
    rect((0, 0, 0, 255), 1, 0, W - 1, H)
    rect((0, 0, 0, 255), 0, 1, W, H - 1)
    rect((255, 255, 255, 255), 1, 1, W - 1, H - 1)
    rect((85, 85, 85, 255), 2, 2, W - 1, H - 1)
    rect((198, 198, 198, 255), 2, 2, W - 2, H - 2)

    def slot(x, y, s=18):
        rect((55, 55, 55, 255), x, y, x + s - 1, y + s - 1)
        rect((255, 255, 255, 255), x + 1, y + 1, x + s, y + s)
        rect((139, 139, 139, 255), x + 1, y + 1, x + s - 1, y + s - 1)
    cells = [None] * 9
    if kind == "smelting":
        slot(36, 7)
        slot(36, 41)
        stack(im, inputs[0][0], 1, 37, 8, k)
        for y, row in enumerate(("0010000", "0011010", "0111110", "1111110", "1101111", "1100111", "0111110")):       # a flame
            for x, b in enumerate(row):
                if b == "1":
                    rect((255, 150 + 12 * y, 30, 255), 38 + 2 * x, 26 + 2 * y, 40 + 2 * x, 28 + 2 * y)
    else:
        if grid:
            pad = 1 if max(map(len, grid)) == 1 else 0
            for y, row in enumerate(grid):
                for x, c in enumerate(row):
                    if c != " ":
                        cells[y * 3 + x + pad] = inputs[ord(c) - 65][0]
        else:
            flat = [i for i, n in inputs for _ in range(n)]
            cells = flat + [None] * (9 - len(flat))
        for j, i in enumerate(cells):
            slot(6 + j % 3 * 18, 6 + j // 3 * 18)
            if i:
                stack(im, i, 1, 7 + j % 3 * 18, 7 + j // 3 * 18, k)
    for y in range(15):                                                                                               # the arrow
        reach = 22 - abs(y - 7) if abs(y - 7) < 8 else 0
        x0 = 66 if abs(y - 7) <= 1 else 66 + 14
        if reach > x0 - 66:
            rect((139, 139, 139, 255), x0, 25 + y, 66 + reach, 26 + y)
    slot(92, 20, 26)
    stack(im, out, count, 97, 25, k)
    return im
