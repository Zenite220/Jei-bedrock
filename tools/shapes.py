"""The shapes of blocks that camouflage can copy, as boxes, for build_looks.py (models) and build_bp.py (collision).

A box is (x0, y0, z0, x1, y1, z1) in sixteenths of a block. x grows to the east, z to the south. Taken from Java's models.
"""
SIDES = "nesw"
CORNERS = ("nw", "ne", "se", "sw")
QUARTER = {"nw": (0, 0, 8, 8), "ne": (8, 0, 16, 8), "se": (8, 8, 16, 16), "sw": (0, 8, 8, 16)}
JOINS = ["".join(s for i, s in enumerate(SIDES) if n >> i & 1) for n in range(16)]


def arm(side, half, y0, y1, start):
    """A piece from `start` sixteenths off the middle to the edge of the block."""
    a, b, c, d = 8 - half, 8 + half, 8 - start, 8 + start
    x0, z0, x1, z1 = {"n": (a, 0, b, c), "s": (a, d, b, 16), "w": (0, a, c, b), "e": (d, a, 16, b)}[side]
    return (x0, y0, z0, x1, y1, z1)


def boxes(shape):
    """shape: "fence_ne", "pane_ne", "wall_ns_flat_tall", "outer_nw_top" and so on"""
    kind, _, rest = shape.partition("_")
    parts = rest.split("_")
    if kind == "fence":
        return [(6, 0, 6, 10, 16, 10)] + [arm(s, 1, y, y + 3, 2) for s in parts[0] for y in (6, 12)]
    if kind == "pane":
        return [(7, 0, 7, 9, 16, 9)] + [arm(s, 1, 0, 16, 1) for s in parts[0]]
    if kind == "wall":
        high, flat = 16 if "tall" in parts else 14, "flat" in parts
        return ([] if flat else [(4, 0, 4, 12, 16, 12)]) + [arm(s, 3, 0, high, 0 if flat else 4) for s in parts[0]]
    full, half = ((8, 16), (0, 8)) if "top" in parts else ((0, 8), (8, 16))
    corners = [parts[0]] if kind == "outer" else [c for c in CORNERS if c != {"nw": "se", "ne": "sw", "se": "nw", "sw": "ne"}[parts[0]]]
    return [(0, full[0], 0, 16, full[1], 16)] + [(q[0], half[0], q[1], q[2], half[1], q[3]) for q in (QUARTER[c] for c in corners)]


def collision(shape):
    """What a player bumps into: one box per arm, and fences and walls are a block and a half high."""
    kind, _, rest = shape.partition("_")
    parts = rest.split("_")
    if kind == "fence":
        return [(6, 0, 6, 10, 24, 10)] + [arm(s, 2, 0, 24, 2) for s in parts[0]]
    if kind == "wall":
        return [(*b[:4], 24, b[5]) for b in boxes(shape)]
    return boxes(shape)


STAIR_CORNERS = [f"{k}_{c}{t}" for k in ("inner", "outer") for c in CORNERS for t in ("", "_top")]
FENCES = [f"fence_{j}" for j in JOINS]
PANES = [f"pane_{j}" for j in JOINS]
WALLS = [f"wall_{j}{t}" for j in JOINS for t in ("", "_tall") if j or not t] + [f"wall_{j}_flat{t}" for j in ("ns", "ew") for t in ("", "_tall")]
ALL = STAIR_CORNERS + FENCES + PANES + WALLS
