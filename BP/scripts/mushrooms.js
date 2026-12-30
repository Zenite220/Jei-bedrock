// Huge mushrooms and huge fungi. The game has no feature with which a script could place them, so Java's shapes are built here.
import { BlockPermutation } from "@minecraft/server";
import { blockAt } from "./common.js";
import { isReplaceable, short } from "./vanilla.js";

const roll = (n) => Math.floor(Math.random() * n);
const chance = (p) => Math.random() < p;
/** huge_mushroom_bits: which sides show the skin, by where the block is in the cap. Row: north to south. */
const SKIN = [[1, 2, 3], [4, 5, 6], [7, 8, 9]];
const STEM = 10;

/** Set every block at once, or none if something is in the way. @param {[number, number, number, BlockPermutation][]} parts */
function build(origin, parts, passable) {
  const { x, y, z } = origin.location;
  const blocks = parts.map(([dx, dy, dz]) => blockAt(origin.dimension, { x: x + dx, y: y + dy, z: z + dz }));
  if (blocks.some((b) => !b || !passable(b))) return false;
  origin.setType("minecraft:air");
  blocks.forEach((b, i) => b.setPermutation(parts[i][3]));
  return true;
}

/** Java: AbstractHugeMushroomFeature with HugeRedMushroomFeature and HugeBrownMushroomFeature */
export function growMushroom(block) {
  const red = short(block.typeId) === "red_mushroom";
  let height = roll(3) + 4;
  if (roll(12) === 0) height *= 2;
  const cap = (bits) => BlockPermutation.resolve(`minecraft:${red ? "red" : "brown"}_mushroom_block`, { huge_mushroom_bits: bits });
  const stem = BlockPermutation.resolve("minecraft:mushroom_stem", { huge_mushroom_bits: STEM });
  const parts = new Map();
  const put = (x, y, z, p) => parts.set(`${x},${y},${z}`, [x, y, z, p]);
  const third = (v, r) => (v <= -r ? 0 : v >= r ? 2 : 1);
  for (let y = red ? height - 3 : height; y <= height; y++) {
    const r = red ? (y < height ? 2 : 1) : 3;
    for (let x = -r; x <= r; x++) {
      for (let z = -r; z <= r; z++) {
        const onX = Math.abs(x) === r;
        const onZ = Math.abs(z) === r;
        if (red ? y < height && onX === onZ : onX && onZ) continue; // red: the four walls below the top; brown: no corners
        // Next to a missing corner two sides are open, as at the corner of a square one smaller.
        put(x, y, z, cap(SKIN[third(z, red && y === height ? r : r - 1)][third(x, red && y === height ? r : r - 1)]));
      }
    }
  }
  for (let y = 0; y < height; y++) put(0, y, 0, stem);
  return build(block, [...parts.values()], (b) => b.isAir || b.location.y === block.location.y || /leaves/.test(b.typeId));
}

/** Java: HugeFungusFeature, planted. Hanging vines are left out. */
export function growFungus(block, kind) {
  let height = roll(10) + 4;
  if (roll(12) === 0) height *= 2;
  const stem = BlockPermutation.resolve(`minecraft:${kind}_stem`);
  const hat = BlockPermutation.resolve(kind === "crimson" ? "minecraft:nether_wart_block" : "minecraft:warped_wart_block");
  const light = BlockPermutation.resolve("minecraft:shroomlight");
  const parts = new Map();
  const put = (x, y, z, p) => parts.set(`${x},${y},${z}`, [x, y, z, p]);
  const depth = Math.min(roll(1 + Math.floor(height / 3)) + 5, height);
  const start = height - depth;
  for (let y = start; y <= height; y++) {
    let r = y < height - roll(3) ? 2 : 1;
    if (depth > 8 && y < start + 4) r = 3;
    const low = y < start + 3;
    for (let x = -r; x <= r; x++) {
      for (let z = -r; z <= r; z++) {
        const onX = Math.abs(x) === r;
        const onZ = Math.abs(z) === r;
        const inside = !onX && !onZ && y !== height;
        if (low) {
          if (!inside && (parts.get(`${x},${y - 1},${z}`)?.[3] === hat || chance(0.15))) put(x, y, z, hat);
        } else {
          const [glow, wart] = inside ? [0.1, 0.2] : onX && onZ ? [0.01, 0.7] : [5e-4, 0.98];
          if (chance(glow)) put(x, y, z, light);
          else if (chance(wart)) put(x, y, z, hat);
        }
      }
    }
  }
  for (let y = 0; y < height; y++) put(0, y, 0, stem);
  // A planted fungus grows around what is in the way.
  const { x, y, z } = block.location;
  const free = [...parts.values()].filter(([dx, dy, dz]) => {
    const b = blockAt(block.dimension, { x: x + dx, y: y + dy, z: z + dz });
    return b && (b.isAir || (!dx && !dy && !dz) || isReplaceable(b));
  });
  return build(block, free, () => true);
}
