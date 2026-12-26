// Liquids poured on the ground: they fall, spread seven blocks, look for the nearest hole and dry up without their source,
// like water in Java (FlowingFluid). Bedrock has no custom liquids, so each one is a block with a depth and a flow direction.
import { BlockPermutation, ItemStack, system, world } from "@minecraft/server";
import { LIQUIDS } from "../data/liquids.js";
import { give, inventoryOf, isCreative, takeHeld } from "../core/util.js";

const DEPTH = "mi:depth", FLOW = "mi:flow", BUCKET = "minecraft:bucket", AIR = "minecraft:air";
const COVERED = 9, FALLING = 8;                  // depth: 0 source, 1-7 thinner and thinner, 8 falling, 9 source with liquid above
const SIDES = [[0, 1], [-1, 0], [0, -1], [1, 0]];        // south, west, north, east: the order of mi:flow 1-4
const PER_TICK = 64, BUDGET_MS = 4, REACH = 4;  // most blocks and most time in a tick; how far a liquid looks for a hole
let air;
export const pending = new Map();                    // position -> { dim, x, y, z, at }

export const isLiquid = (id) => LIQUIDS[id] !== undefined;
/** { id, source, amount: 1-8, falling } or undefined */
export function liquidAt(block) {
  if (!block || !isLiquid(block.typeId)) return undefined;
  const d = block.permutation.getState(DEPTH), source = d === 0 || d === COVERED;
  return { id: block.typeId, source, falling: d === FALLING, amount: source || d === FALLING ? 8 : 8 - d };
}

/** Plants, torches, rails and the like, as in Java; blocks of other add-ons decide for themselves. */
const FIRM = /door|sign|ladder|reeds|portal|gateway|bubble_column|structure_void|light_block/;
const yields = new Map();                        // block type -> whether a liquid may take its place
function givesWay(b) {
  const id = b.typeId;
  if (id === AIR) return true;
  let v = yields.get(id);
  if (v === undefined) yields.set(id, (v = id.startsWith("minecraft:") ? !b.isLiquidBlocking("Water") && !FIRM.test(id) : b.canBeDestroyedByLiquidSpread("Water") || b.liquidSpreadCausesSpawn("Water")));
  return v && !b.isWaterlogged;
}

export function wake(block) {
  const delay = LIQUIDS[block.typeId]?.t;
  if (delay === undefined) return;
  const { x, y, z, dimension: dim } = block, k = `${dim.id},${x},${y},${z}`;
  if (!pending.has(k)) pending.set(k, { dim, x, y, z, at: system.currentTick + delay });
}

const seen = new Map();                          // what was read in this tick, for all steps
const spot = (x, y, z) => ((x & 4095) * 4096 + (z & 4095)) * 1024 + (y & 1023);

/** One step of one block of liquid; dx, dy, dz count from there. */
class Step {
  constructor({ dim, x, y, z }) { this.dim = dim; this.x = x; this.y = y; this.z = z; }
  cell(dx, dy, dz) {
    const x = this.x + dx, y = this.y + dy, z = this.z + dz, k = spot(x, y, z);
    let c = seen.get(k);
    if (!c || c.x !== x || c.z !== z || c.dim !== this.dim) {
      let block;
      try { block = this.dim.getBlock({ x, y, z }); } catch { /* above or below the world */ }
      const liquid = liquidAt(block), open = !!block && !liquid && givesWay(block), other = !!block && !liquid && !(open && block.isAir) && block.isLiquid;
      seen.set(k, (c = { x, z, dim: this.dim, block, liquid, fluid: !!liquid || other, open: open && !other }));
    }
    return c;
  }
  change(block, permutation) { block.setPermutation(permutation); seen.delete(spot(block.x, block.y, block.z)); }
  same(c) { return c.liquid?.id === this.id; }
  /** Something this liquid can move through: free, or its own running liquid. */
  passable(c) { return c.open || (this.same(c) && !c.liquid.source); }
  hole(dx, dz) { const c = this.cell(dx, -1, dz); return this.same(c) || c.open || c.fluid; }

  /** What belongs at a place according to its neighbours: the depth, or undefined for nothing. */
  depthAt(dx, dy, dz) {
    if (this.same(this.cell(dx, dy + 1, dz))) return FALLING;
    let most = 0;
    for (const [a, b] of SIDES) { const c = this.cell(dx + a, dy, dz + b); if (this.same(c)) most = Math.max(most, c.liquid.amount); }
    return most > 1 ? 9 - most : undefined;
  }
  /** The directions (as bits) of the nearest hole, or every way that is free. */
  ways() {
    const been = new Set([0]);
    let ring = [], all = 0;
    for (let i = 0; i < 4; i++) { const [x, z] = SIDES[i]; if (this.passable(this.cell(x, 0, z))) { ring.push([x, z, 1 << i]); all |= 1 << i; } }
    for (let n = 0; n <= REACH && ring.length; n++) {
      let found = 0;
      for (const [x, z, bits] of ring) if (this.hole(x, z)) found |= bits;
      if (found) return found;
      if (n === REACH) break;
      const next = new Map();
      for (const [x, z] of ring) been.add(x * 64 + z);
      for (const [x, z, bits] of ring) for (const [a, b] of SIDES) {
        const k = (x + a) * 64 + z + b, c = next.get(k);
        if (c) c[2] |= bits;
        else if (!been.has(k) && this.passable(this.cell(x + a, 0, z + b))) next.set(k, [x + a, z + b, bits]);
      }
      ring = [...next.values()];
    }
    return all;
  }
  /** Where the surface drops: 0 for still. */
  flow(amount) {
    let fx = 0, fz = 0;
    for (const [a, b] of SIDES) {
      const c = this.cell(a, 0, b), d = this.same(c) ? amount - c.liquid.amount : c.open && this.same(this.cell(a, -1, b)) ? amount : 0;
      fx += a * d;
      fz += b * d;
    }
    if (!fx && !fz) return 0;
    return Math.abs(fz) >= Math.abs(fx) ? (fz > 0 ? 1 : 3) : fx < 0 ? 2 : 4;
  }
  pour(dx, dy, dz, depth) {
    const { block, open } = this.cell(dx, dy, dz);
    if (open && !block.isAir && (block.liquidSpreadCausesSpawn("Water") || !block.canBeDestroyedByLiquidSpread("Water"))) this.dim.runCommand(`setblock ${block.x} ${block.y} ${block.z} air destroy`);
    this.change(block, LIQUIDS[this.id].p.withState(DEPTH, depth));
    wake(block);
  }
  spread(amount) {
    if (amount < 2) return;
    const to = SIDES.map(([dx, dz]) => (this.cell(dx, 0, dz).open ? this.depthAt(dx, 0, dz) : undefined));
    if (!to.some(Boolean)) return;                                     // nothing to do is the usual case: no search
    const ways = this.ways();
    for (let i = 0; i < 4; i++) if (to[i] && ways & (1 << i)) this.pour(SIDES[i][0], 0, SIDES[i][1], to[i]);
  }
  run() {
    const { block, liquid } = this.cell(0, 0, 0);
    if (!liquid) return;
    this.id = liquid.id;
    const depth = liquid.source ? (this.same(this.cell(0, 1, 0)) ? COVERED : 0) : this.depthAt(0, 0, 0);
    if (depth === undefined) { this.change(block, air); return; }
    const amount = liquid.source || depth === FALLING ? 8 : 8 - depth, flow = depth > 0 && depth < FALLING ? this.flow(amount) : 0, p = block.permutation;
    if (p.getState(DEPTH) !== depth || p.getState(FLOW) !== flow) this.change(block, p.withState(DEPTH, depth).withState(FLOW, flow));
    const below = this.cell(0, -1, 0);
    if (!this.same(below) && (below.open || below.fluid)) {                // it sinks through other liquids
      this.pour(0, -1, 0, FALLING);
      if (SIDES.filter(([a, b]) => { const c = this.cell(a, 0, b); return this.same(c) && c.liquid.source; }).length >= 3) this.spread(amount);
    } else if (liquid.source || !this.same(below)) this.spread(amount);
  }
}

function tick() {
  if (!pending.size) return;
  const now = system.currentTick;
  const start = Date.now();
  let n = 0;
  seen.clear();
  for (const [k, w] of pending) {
    if (w.at > now) continue;
    pending.delete(k);
    try { new Step(w).run(); } catch { /* not loaded any more; random ticks go on with it */ }
    if (++n >= PER_TICK || Date.now() - start >= BUDGET_MS) break;
  }
}

export const LIQUID = { onPlace: (e) => wake(e.block), onNeighborChanged: (e) => wake(e.block), onRandomTick: (e) => wake(e.block) };

/** An empty bucket on a source: what to do, or undefined. */
export function scoop(player, block) {
  const l = liquidAt(block), mode = player.getGameMode();
  if (!l?.source || mode === "Adventure" || mode === "Spectator") return undefined;
  return () => {
    if (!block.isValid || block.typeId !== l.id || !takeHeld(player, BUCKET)) return;
    block.setType(AIR);
    player.playSound("bucket.fill_water");
    const c = inventoryOf(player), full = new ItemStack(LIQUIDS[l.id].b, 1);
    if (!isCreative(player)) { if (c.getItem(player.selectedSlotIndex)) give(player, full); else c.setItem(player.selectedSlotIndex, full); }
    else if (!c.contains(full)) c.addItem(full);
  };
}

export function registerLiquids() {
  air = BlockPermutation.resolve(AIR);
  for (const id of Object.keys(LIQUIDS)) LIQUIDS[id].p = BlockPermutation.resolve(id);
  system.runInterval(tick, 1);
  world.afterEvents.playerPlaceBlock.subscribe(({ player, block }) => {      // the engine takes the bucket like any block item
    if (!isLiquid(block.typeId)) return;
    block.dimension.playSound("bucket.empty_water", block.center());
    if (isCreative(player)) return;
    const c = inventoryOf(player), empty = new ItemStack(BUCKET, 1);
    if (c.getItem(player.selectedSlotIndex)) give(player, empty); else c.setItem(player.selectedSlotIndex, empty);
  });
}
