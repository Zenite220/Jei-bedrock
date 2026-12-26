"""Java model -> Bedrock geometry conversion, plus a port of the mod's procedural pipe mesh.

Conventions (same as Blockbench's Java <-> Bedrock conversion):
  * Bedrock geometry is centred on the block and its X axis is mirrored: origin.x = 8 - java_to.x
  * face names do not change; up/down UV rectangles are stored flipped in both directions
"""
import math

FACES = ("north", "south", "east", "west", "up", "down")
NORMAL = {"down": (0, -1, 0), "up": (0, 1, 0), "north": (0, 0, -1), "south": (0, 0, 1), "west": (-1, 0, 0), "east": (1, 0, 0)}
DIRS = ("down", "up", "north", "south", "west", "east")  # Java ordinal / 3D data order


def n(x):
    x = round(x, 4)
    return int(x) if x == int(x) else x


def face(name, uv, material=None, rotation=0):
    """uv = Java [u0, v0, u1, v1] in 0..16 space."""
    u0, v0, u1, v1 = uv
    o = {"uv": [n(u0), n(v0)], "uv_size": [n(u1 - u0), n(v1 - v0)]}
    if name in ("up", "down"):
        o = {"uv": [n(u1), n(v1)], "uv_size": [n(u0 - u1), n(v0 - v1)]}
    if rotation:
        o["uv_rotation"] = rotation
    if material:
        o["material_instance"] = material
    return o


def cube(frm, to, faces):
    return {"origin": [n(8 - to[0]), n(frm[1]), n(frm[2] - 8)], "size": [n(to[i] - frm[i]) for i in range(3)], "uv": faces}


def default_uv(name, f, t):
    """FaceBakery default UVs of a Java element."""
    return {"down": [f[0], 16 - t[2], t[0], 16 - f[2]], "up": [f[0], f[2], t[0], t[2]],
            "north": [16 - t[0], 16 - t[1], 16 - f[0], 16 - f[1]], "south": [f[0], 16 - t[1], t[0], 16 - f[1]],
            "west": [f[2], 16 - t[1], t[2], 16 - f[1]], "east": [16 - t[2], 16 - t[1], 16 - f[2], 16 - f[1]]}[name]


def geometry(identifier, bones, bounds=(2, 2), tex=16):
    return {"description": {"identifier": identifier, "texture_width": tex, "texture_height": tex,
                            "visible_bounds_width": bounds[0], "visible_bounds_height": bounds[1], "visible_bounds_offset": [0, 0.5, 0]},
            "bones": bones}


def from_java_model(identifier, model):
    cubes = []
    for el in model["elements"]:
        if el.get("rotation", {}).get("angle"):
            raise ValueError("rotated element")
        cubes.append(cube(el["from"], el["to"], {
            k: face(k, f.get("uv") or default_uv(k, el["from"], el["to"]), rotation=f.get("rotation", 0))
            for k, f in el["faces"].items()}))
    return geometry(identifier, [{"name": "root", "pivot": [0, 0, 0], "cubes": cubes}])


# ------------------------------------------------------------------ machines
def plane(name, offset, material, rotation=0):
    """Full-face quad floating `offset` pixels outside the block, as MachineBakedModel does."""
    f, t = [0.0, 0.0, 0.0], [16.0, 16.0, 16.0]
    ax = 1 if name in ("up", "down") else 2 if name in ("north", "south") else 0
    pos = 16 + offset if name in ("up", "south", "east") else -offset
    f[ax] = t[ax] = pos
    return cube(f, t, {name: face(name, [0, 0, 16, 16], material, rotation)})


def machine_geometry():
    """Local frame: the machine faces north. left = west, right = east (index formula in getSprite)."""
    side = {"north": "front", "south": "back", "west": "left", "east": "right", "up": "top", "down": "bottom"}
    bones = [{"name": "casing", "pivot": [0, 0, 0], "cubes": [cube([0, 0, 0], [16, 16, 16], {
        k: face(k, [0, 0, 16, 16], {"up": "casing_top", "down": "casing_bottom"}.get(k, "casing_side")) for k in FACES})]}]
    for f, s in side.items():
        # uvRotation = facing 2D index = 2 for north -> 180 degrees on the vertical faces
        bones.append({"name": "overlay_" + s, "pivot": [0, 0, 0], "cubes": [plane(f, 0.03, s, 180 if f in ("up", "down") else 0)]})
    for kind, off in (("output", 0.06), ("item_auto", 0.09), ("fluid_auto", 0.12)):
        for f, s in side.items():
            bones.append({"name": f"{kind}_{s}", "pivot": [0, 0, 0], "cubes": [plane(f, off, kind)]})
    return geometry("geometry.mi.machine", bones)


# --------------------------------------------------------------------- pipes
def add(a, b): return tuple(x + y for x, y in zip(a, b))
def sub(a, b): return tuple(x - y for x, y in zip(a, b))
def mul(a, k): return tuple(x * k for x in a)
def dot(a, b): return sum(x * y for x, y in zip(a, b))
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def nearest(v): return max(DIRS, key=lambda d: dot(v, NORMAL[d]))


# FaceInfo vertex order; FaceBakery gives them (u0,v0) (u0,v1) (u1,v1) (u1,v0), shifted by rotation
def corners(name, f, t):
    x, y, z = f
    X, Y, Z = t
    return {"up": [(x, Y, z), (x, Y, Z), (X, Y, Z), (X, Y, z)], "down": [(x, y, Z), (x, y, z), (X, y, z), (X, y, Z)],
            "north": [(X, Y, z), (X, y, z), (x, y, z), (x, Y, z)], "south": [(x, Y, Z), (x, y, Z), (X, y, Z), (X, Y, Z)],
            "west": [(x, Y, z), (x, y, z), (x, y, Z), (x, Y, Z)], "east": [(X, Y, Z), (X, y, Z), (X, y, z), (X, Y, z)]}[name]


BEND, CONFLICT, STRAIGHT = [0.0, 0.125, 0.0, 0.25], [0.0, 0.5, 0.0, 0.625], [0.75] * 4
CENTER_PATTERNS = [[1, 0, 1, 0], [0, 1, 1, 0], [0, 0, 0, 0], [1, 1, 1, 1], [1, 0, 1, 1], [0, 0, 0, 1]]
CENTER_UVS = [(0.0, 0.0), (0.125, 0.0), (0.375, 0.0), (0.375, 0.125), (0.375, 0.25), (0.375, 0.375)]


class PipeBuilder:
    """Port of PipePartBuilder + PipeMeshBuilder. Emits zero-thickness Bedrock cubes."""

    def __init__(self, slot_pos, direction, material):
        self.facing = NORMAL[direction]
        p = 0.3125 + slot_pos * 0.1875
        self.pos = (p, p, p)
        self.material = material
        self.cubes = []
        for d in DIRS:
            self.right = NORMAL[d]
            if self.inside(self.right) and self.inside(self.up()):
                break
        self.forward(0.0625)

    def up(self): return cross(self.right, self.facing)
    def forward(self, a): self.pos = add(self.pos, mul(self.facing, a))
    def cw(self): self.right = mul(self.up(), -1)
    def turn_up(self): self.facing = self.up()

    def dist(self, d):
        p = dot(d, self.pos)
        return 1 - p if p > 0 else -p

    def inside(self, d): return self.dist(d) > 0.499999

    def quad(self, normal, pts, uvs):
        name = nearest(normal)
        f = [min(p[i] for p in pts) * 16 for i in range(3)]
        t = [max(p[i] for p in pts) * 16 for i in range(3)]
        ax = [abs(c) for c in NORMAL[name]].index(1)
        want = {tuple(round(c * 16, 3) for c in p): (round(u * 16, 3), round(v * 16, 3)) for p, (u, v) in zip(pts, uvs)}
        got = [want[tuple(round(c, 3) for c in c_)] for c_ in corners(name, f, t)]
        us, vs = sorted({u for u, _ in got}), sorted({v for _, v in got})
        for rot in range(4):
            for u0, u1 in (us, us[::-1]):
                for v0, v1 in (vs, vs[::-1]):
                    base = [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]
                    if [base[(i + rot) % 4] for i in range(4)] == got:
                        assert abs(f[ax] - t[ax]) < 1e-6
                        self.cubes.append(cube(f, t, {name: face(name, [u0, v0, u1, v1], self.material, rot * 90)}))
                        return
        raise AssertionError("unmappable quad")

    def draw(self, length, cols, end=True):
        if length <= 1e-9:
            return
        for i in range(4):
            ln = length - (0.125 if cols is not STRAIGHT and i == 0 else 0)
            u, up = cols[i], self.up()
            base = add(self.pos, mul(up, 0.0625))
            r, fw = mul(self.right, 0.0625), mul(self.facing, ln)
            if ln > 1e-9:
                self.quad(up, [add(base, r), sub(base, r), add(add(base, r), fw), add(sub(base, r), fw)],
                          [(u + 0.125, ln), (u, ln), (u + 0.125, 0), (u, 0)])
            self.cw()
        if end:
            up, r = mul(self.up(), 0.0625), mul(self.right, 0.0625)
            base = add(self.pos, mul(self.facing, length))
            uv = [(0.5, 0), (0.375, 0), (0.5, 0.125), (0.375, 0.125)] if cols is STRAIGHT else [(0.125, 1), (0, 1), (0.125, 0.875), (0, 0.875)]
            self.quad(self.facing, [sub(sub(base, up), r), add(sub(base, up), r), sub(add(base, up), r), add(add(base, up), r)], uv)

    def _turn(self):
        self.turn_up()
        self.cw()
        self.forward(0.0625)

    def arm(self, render_type, end=True):
        """1 straight, 2 short bend, 3 far short bend, 4 long bend (PipePartBuilder.getRenderType)."""
        if render_type != 1:
            d = 0.375 if render_type == 2 else 0.1875
            seg = 0.375 if render_type == 4 else 0.1875
            adv = self.dist(self.facing) - d
            conflict = render_type == 2 and adv + 0.125 < 0
            self.draw(adv + 0.125, BEND)
            self.forward(adv + 0.0625)
            self._turn()
            self.draw(seg, CONFLICT if conflict else BEND, not conflict)
            self.forward(seg - 0.0625)
            self._turn()
            self.draw(seg, BEND)
            self.forward(seg - 0.0625)
            self.turn_up()
            self.forward(0.0625)
        self.draw(self.dist(self.facing), STRAIGHT, end)
        return self.cubes

    def center(self, mask):
        """Face of the central cube when nothing is connected on this side. mask = bit per DIRS index."""
        if mask >> DIRS.index(nearest(self.facing)) & 1:
            return self.cubes
        sides = []
        for _ in range(4):
            sides.append(mask >> DIRS.index(nearest(self.up())) & 1)
            self.cw()
        for pat, (u, v) in zip(CENTER_PATTERNS, CENTER_UVS):
            for j in range(4):
                if all(pat[k] == sides[(j + k) % 4] for k in range(4)):
                    r, up = mul(self.right, 0.0625), mul(self.up(), 0.0625)
                    a = [sub(add(self.pos, r), up), add(add(self.pos, r), up), sub(sub(self.pos, r), up), add(sub(self.pos, r), up)]
                    for _ in range(j):
                        a = [a[2], a[0], a[3], a[1]]
                    self.quad(self.facing, a, [(u, v + 0.125), (u, v), (u + 0.125, v + 0.125), (u + 0.125, v)])
                    return self.cubes
        raise AssertionError("no centre pattern")


SLOT_POS = (1, 0, 2)  # getSlotPos


def initial_direction(slot, d, rt):
    if rt == 2:
        m = {1: {"north": "up", "west": "south", "down": "east"}, 2: {"up": "north", "south": "west", "east": "down"}}
        return m.get(slot, {}).get(d, d)
    return d


def pipe_geometry(mask):
    """Single pipe in the block. Each arm is its own material so an endpoint can show in/out textures."""
    cubes = []
    for i, d in enumerate(DIRS):
        if mask >> i & 1:
            cubes += PipeBuilder(1, d, "arm_" + d).arm(1)
        cubes += PipeBuilder(1, d, "center").center(mask)
    return geometry(f"geometry.mi.pipe.m{mask}", [{"name": "pipe", "pivot": [0, 0, 0], "cubes": cubes}])


def pipe_item_geometry():
    """PipeBakedModel.ITEM_TRANSFORM: straight pipe along X with doubled thickness."""
    f = {k: face(k, [12, 0, 14, 16], None, 90) for k in ("north", "south", "up", "down")}
    f.update({k: face(k, [6, 0, 8, 2]) for k in ("east", "west")})
    return geometry("geometry.mi.pipe_item", [{"name": "pipe", "pivot": [0, 0, 0], "cubes": [cube([0, 6, 6], [16, 10, 10], f)]}])


def pipe_bundle_geometry():
    """Up to 3 pipes in one block. Bone names: s<slot>_<dir>_r<renderType>, s<slot>_c_<dir>."""
    bones = []
    for s in range(3):
        for i, d in enumerate(DIRS):
            types = {0: [1], 1: [1, 2], 2: [1, 4, 3 if d in ("down", "north", "west") else 2]}[s]
            for rt in types:
                b = PipeBuilder(SLOT_POS[s], initial_direction(s, d, rt), None)
                bones.append({"name": f"s{s}_{d}_r{rt}", "pivot": [0, 0, 0], "cubes": b.arm(rt)})
            bones.append({"name": f"s{s}_c_{d}", "pivot": [0, 0, 0], "cubes": PipeBuilder(SLOT_POS[s], d, None).center(0)})
    return geometry("geometry.mi.pipe_bundle", bones)


def fluid_geometry():
    """Tank contents (RenderHelper.drawFluidInTank): 0.0635..0.9365 of a block; scale the bone for the fill level."""
    a, b = 0.0635 * 16, 0.9365 * 16
    f = {k: face(k, default_uv(k, [a, a, a], [b, b, b])) for k in FACES}
    return geometry("geometry.mi.tank_fluid", [{"name": "fluid", "pivot": [0, n(a), 0], "cubes": [cube([a, a, a], [b, b, b], f)]}])


def liquid_geometry(i):
    """A block of poured liquid, i / 9 high. top_0 is still; top_1 to top_4 run south, west, north and east."""
    h = 16 * i / 9
    a, b = [0, 0, 0], [16, h, 16]
    f = {k: face(k, default_uv(k, a, b), "flow" if k != "down" else None) for k in FACES if k != "up"}
    top = lambda k: cube([0, h, 0], b, {"up": face("up", [0, 0, 16, 16], "flow" if k else None, 90 * max(k - 1, 0))})
    return geometry(f"geometry.mi.liquid_{i}", [{"name": "body", "pivot": [0, 0, 0], "cubes": [cube(a, b, f)]}, *({"name": f"top_{k}", "pivot": [0, 0, 0], "cubes": [top(k)]} for k in range(5))])


def large_fluid_geometry():
    """One block of fluid, scaled to the inside of a large tank; barely smaller than a block so it never touches the walls."""
    a, b = 0.02, 15.98
    f = {k: face(k, default_uv(k, [a, a, a], [b, b, b])) for k in FACES}
    g = geometry("geometry.mi.large_tank_fluid", [{"name": "fluid", "pivot": [0, 0, 0], "cubes": [cube([a, a, a], [b, b, b], f)]}])
    g["description"].update(visible_bounds_width=12, visible_bounds_height=12, visible_bounds_offset=[0, 3, 0])
    return g
