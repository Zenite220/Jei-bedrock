// Multiblocks: shapes, matching, hatches and the controllers that work through them.
import { SHAPES, GLASS } from "../data/shapes.js";
import { UPGRADES, LUBRICANT_MB } from "../data/misc.js";
import { NS, short, DX } from "../core/util.js";
import { clock, flush, instAt, isManaged, managedAt, lookup } from "../core/world.js";
import { showEntity, hideEntity } from "../core/visual.js";
import { updateComparator, fillSignal } from "../core/comparator.js";
import { FLUID_INDEX } from "../data/fluids.js";
import { Machine, fillList, drainList } from "./machine.js";
import { Crafter, EU, consumeSteam } from "./crafter.js";
import { SteamHeater, FuelBurner, FLUID_EU } from "./heat.js";
import { burnFluids, GUNPOWDER_TICKS } from "./kinds.js";

// ---------------------------------------------------------------- shapes
/** LargeTankMultiblockBlockEntity.buildShape; the 75 sizes are not stored. */
export const TANK_SIZES = [[3, 5, 7], [3, 4, 5, 6, 7], [3, 4, 5, 6, 7]];
export const tankSize = (i) => [TANK_SIZES[0][Math.floor(i / 25)], TANK_SIZES[1][Math.floor((i % 25) / 5)], TANK_SIZES[2][i % 5]];
function tankShape(index) {
  const [sx, sy, sz] = tankSize(index), hx = (sx - 1) / 2, b = [];
  for (let x = -hx; x <= hx; x++) for (let y = -1; y < sy - 1; y++) for (let z = 0; z < sz; z++) {
    const edges = (Math.abs(x) === hx) + (y === -1 || y === sy - 2) + (z === 0 || z === sz - 1);
    if (edges && (x || y || z)) b.push([x, y, z, edges === 1 ? 1 : 0, 0]);
  }
  return { c: 0, p: [[NS + "steel_machine_casing"], GLASS], h: [["large_tank"]], b };
}
const tankShapes = new Map();
export const shapeCount = (id) => (id === "large_tank" ? 75 : SHAPES[id].length);
export function shapeOf(id, index) {
  if (id !== "large_tank") return SHAPES[id][index];
  if (!tankShapes.has(index)) tankShapes.set(index, tankShape(index));
  return tankShapes.get(index);
}
/** ShapeMatcher.toWorldPos: +z leads away from the front of the controller, seen from it +x is on the left for north. */
export function toWorld(facing, x, y, z) {
  switch (facing) {
    case 2: return [-x, y, z];
    case 3: return [x, y, -z];
    case 5: return [-z, y, -x];
    default: return [z, y, x];
  }
}

// ---------------------------------------------------------------- the slots of all hatches as one inventory
export class HatchView {
  constructor() { this.base = 0; this.clear(); }
  clear() {
    this.hatches = [];
    this.itemHatches = [];
    this.items = [];                               // [hatch, slot]: inputs first, then outputs
    this.fluids = [];                              // tank objects of the hatches: inputs first, then outputs
    this.ni = this.nf = this.n = 0;
    this.types = [];
    this.counts = [];
    this.tanksIn = [];
    this.tanksOut = [];
  }
  /** MultiblockInventoryComponent.rebuild: lowest hatches first. */
  rebuild(hatches) {
    this.clear();
    this.hatches = [...hatches].sort((a, b) => a.y - b.y);
    const items = [[], []], fluids = [[], []];
    for (const h of this.hatches) {
      if (h.d.in === undefined) continue;
      const side = h.d.in ? 0 : 1;
      if (h.n) this.itemHatches.push(h);
      for (let i = 0; i < h.n; i++) items[side].push([h, i]);
      fluids[side].push(...h.fluids);
    }
    this.ni = items[0].length;
    this.nf = fluids[0].length;
    this.items = items.flat();
    this.fluids = fluids.flat();
    this.n = this.items.length;
    [this.tanksIn, this.tanksOut] = fluids;
    this.base++;
    this.scan();
  }
  /** Grows whenever the contents of a hatch change. */
  get changes() { let n = this.base * 1e6; for (const h of this.hatches) n += h.changes; return n; }
  scan() {
    let changed = false;
    for (const h of this.itemHatches) if (h.scan()) changed = true;
    for (let i = 0; i < this.n; i++) {
      const [h, s] = this.items[i];
      if (this.types[i] !== h.types[s] || this.counts[i] !== h.counts[s]) { this.types[i] = h.types[s]; this.counts[i] = h.counts[s]; changed = true; }
    }
    if (changed) this.base++;                      // the copy above is what recipes are searched with
    return changed;
  }
  setSlot(i, id, n) { const [h, s] = this.items[i]; h.setSlot(s, id, n); this.types[i] = h.types[s]; this.counts[i] = h.counts[s]; }
  setSlotWithData(i, id, n, data) { const [h, s] = this.items[i]; h.setSlotWithData(s, id, n, data); this.types[i] = h.types[s]; this.counts[i] = h.counts[s]; }
  flagsOf(i) { const [h, s] = this.items[i]; return h.flagsOf(s); }
  allows(i, id) { const [h, s] = this.items[i]; return h.allows(s, id); }
  capOf(i, max) { const [h, s] = this.items[i]; return h.capOf(s, max); }
  playerLock(i) { const [h, s] = this.items[i]; return h.locks[s]; }
  recipeLock(i) { const [h, s] = this.items[i]; return h.recipeLocks[s]; }
  reserve(i, id) { const [h, s] = this.items[i]; h.reserve(s, id); }
  fluidFlags(i) { const t = this.fluids[i]; return t.h.fluidFlags(t.i); }
  fluidLockOf(i) { const t = this.fluids[i]; return t.h.fluidLockOf(t.i); }
  tankCap(i) { const t = this.fluids[i]; return t.h.tankCap(t.i); }
  playerFluidLock(i) { const t = this.fluids[i]; return t.h.fluidLocks[t.i]; }
  reserveTank(i, f) { const t = this.fluids[i]; t.h.reserveTank(t.i, f); }
  clearReserved() { for (const h of this.hatches) h.clearReserved(); }
  save() { for (const h of this.hatches) flush(h); }
}

// ---------------------------------------------------------------- hatches
const ORPHAN = 100;
/** Adds the link to a controller to a hatch class. The casing shown is the one of the multiblock. */
export const linked = (Base) => class extends Base {
  constructor(block) { super(block); this.ctrl = null; this.alone = 0; }
  link(ctrl, casing) { this.ctrl = ctrl; this.alone = 0; this.show(casing); }
  unlink() { this.ctrl = null; this.clearReserved(); this.show(0); }
  show(casing) {
    if (!this.d.hc || this.casing === casing) return;
    this.casing = casing;
    this.dirty = true;
    if (!this.gone) try { this.setState("mi:casing", casing); } catch { /* unloaded: readStates puts it right */ }
  }
  parked() { super.parked(); const c = this.ctrl; this.ctrl = null; c?.touchShape(); }
  tick(t) {
    super.tick(t);
    // the controller disappeared while this chunk was not loaded
    if (!this.ctrl && this.casing && ++this.alone > ORPHAN) this.unlink();
  }
};

export class LargeTankHatch extends linked(Machine) {
  fluidHandler() { return this.ctrl?.fluidHandler() ?? null; }
  activated() { super.activated(); this.readers = this.shownReaders = undefined; }
  neighbourChanged() { this.forgetNeighbours(); this.readers = undefined; }
  tick(t) { super.tick(t); updateComparator(this, t, this.signal ??= () => this.ctrl?.comparatorLevel?.() ?? 0); }
}

// ---------------------------------------------------------------- controllers
const controllers = new Set();
/** A player, an explosion or a piston changed this block. */
export function blockChanged(dimId, x, y, z) {
  for (const c of controllers) if (c.dim.id === dimId && c.covers(x, y, z)) c.touchShape();
}
export const liveControllers = () => controllers;

export class Multiblock extends Machine {
  constructor(block) {
    super(block);
    this.kind = short(block.typeId);
    this.shape = 0;
    this.matched = false;
    this.view = new HatchView();
    this.cursor = 0;
    this.recheck = true;
    this.cells = [];
  }
  serialize() { const o = super.serialize(); if (this.shape) o.h = this.shape; return o; }
  deserialize(o) { super.deserialize(o); this.shape = Math.min(o.h ?? 0, shapeCount(this.kind) - 1); }
  activated() { super.activated(); this.layOut(); controllers.add(this); }
  parked() { super.parked(); controllers.delete(this); this.release(); }
  removed(player) { super.removed(player); this.release(); }
  setFacing(dir) { const ok = super.setFacing(dir); if (ok) { this.release(); this.layOut(); } return ok; }
  get template() { return shapeOf(this.kind, this.shape); }

  /** World positions of the active shape. */
  layOut() {
    const s = this.template, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    this.cells = s.b.map(([x, y, z, p, h]) => {
      const w = toWorld(this.facing, x, y, z), c = { x: this.x + w[0], y: this.y + w[1], z: this.z + w[2], want: s.p[p], state: s.s?.[p], hatch: h < 0 ? null : s.h[h] };
      [c.x, c.y, c.z].forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); });
      return c;
    });
    this.lo = lo;
    this.hi = hi;
    this.cursor = 0;
    this.recheck = true;
  }
  covers(x, y, z) { return x >= this.lo[0] && x <= this.hi[0] && y >= this.lo[1] && y <= this.hi[1] && z >= this.lo[2] && z <= this.hi[2]; }
  touchShape() { this.recheck = true; }
  setShape(i) {
    i = Math.max(0, Math.min(shapeCount(this.kind) - 1, i));
    if (i === this.shape) return;
    this.release();
    this.shape = i;
    this.dirty = true;
    this.layOut();
  }

  /** -> a hatch, true for the right block, false for a wrong one, undefined when not loaded */
  look(c) {
    let b;
    try { b = this.dim.getBlock(c); } catch { b = undefined; }
    if (!b) return undefined;
    const id = b.typeId;
    if (c.hatch && isManaged(id)) {
      const h = lookup(this.dim.id, c.x, c.y, c.z) ?? instAt(b);
      if (h?.live && h.d?.ht && c.hatch.includes(h.d.ht) && (!h.ctrl || h.ctrl === this)) return h;
    }
    if (!c.want.includes(id) || (!isManaged(id) && managedAt(b))) return false;      // a pipe dressed as this block does not count
    if (c.state) for (const [k, v] of Object.entries(c.state)) if (b.permutation.getState(k) !== v) return false;
    return true;
  }
  /** Checks a few blocks per tick, so any change is noticed within a second or two; blockChanged makes the common ones immediate. */
  watch(t) {
    if (this.recheck) { this.recheck = false; this.match(); return; }
    const n = this.cells.length;
    if (this.matched) {
      // the hatches live as long as the controller does and their chunk is loaded: a device that falls behind with the ticks of the blocks must not break up the structure
      if ((t + this.phase) % 10 === 0) for (const h of this.view.hatches) try { if (h.live && h.block.isValid) h.beat = clock.t; } catch { /* unloaded */ }
      for (let k = 0; k < 6; k++) {
        const c = this.cells[this.cursor = (this.cursor + 1) % n], r = this.look(c);
        if (!r || (r !== true && r.ctrl !== this)) { this.match(); return; }
      }
    } else if ((t + this.phase) % 4 === 0) {
      for (let k = 0; k < 24; k++) {
        if (!this.look(this.cells[this.cursor])) return;
        if (++this.cursor >= n) { this.cursor = 0; this.match(); return; }
      }
    }
  }
  match() {
    const hatches = new Set();
    for (let i = 0; i < this.cells.length; i++) {
      const r = this.look(this.cells[i]);
      if (!r) { this.cursor = i; if (this.matched) this.release(); return; }
      if (r !== true) hatches.add(r);
    }
    const before = this.view.hatches;
    if (this.matched && before.length === hatches.size && before.every((h) => hatches.has(h) && h.ctrl === this)) return;
    for (const h of before) if (!hatches.has(h) && h.ctrl === this) h.unlink();
    for (const h of hatches) h.link(this, this.template.c);
    this.view.rebuild(hatches);
    this.matched = true;
    this.cursor = 0;
    this.onMatch();
    formed(this);
  }
  release() {
    if (!this.matched) return;
    this.matched = false;
    for (const h of this.view.hatches) if (h.ctrl === this) h.unlink();
    this.view.clear();
    this.onRelease();
  }
  onMatch() {}
  onRelease() {}
  work(t) { this.watch(t); this.run(t); }
  run() {}

  /** Positions that do not fit yet: [{x, y, z, want, hatch, empty}] */
  missing(limit = 400) {
    const l = [];
    for (const c of this.cells) {
      if (this.look(c)) continue;
      let empty = true;
      try { empty = this.dim.getBlock(c)?.isAir ?? true; } catch { /* not loaded */ }
      l.push({ ...c, empty });
      if (l.length >= limit) break;
    }
    return l;
  }
  /** Item id -> count for the plain version of the shape, without hatches. */
  materials() {
    const n = new Map();
    for (const c of this.cells) n.set(c.want[0], (n.get(c.want[0]) ?? 0) + 1);
    return n;
  }
}
const listeners = [];
/** Runs when a multiblock was completed: fn(controller). */
export const onFormed = (fn) => listeners.push(fn);
const formed = (c) => { for (const fn of listeners) fn(c); };

// AbstractCraftingMultiblockBlockEntity
class CraftingMultiblock extends Multiblock {
  constructor(block) {
    super(block);
    this.crafter = new Crafter(this, this.view);
    this.resuming = false;
  }
  serialize() {
    const o = super.serialize(), c = this.crafter.save();
    if (Object.keys(c).length) o.R = c;
    return o;
  }
  deserialize(o) { super.deserialize(o); if (o.R) this.crafter.load(o.R); }
  onMatch() { this.resuming = true; }
  run() {
    if (this.matched && this.resuming && this.crafter.resume()) this.resuming = false;
    let active = false;
    if (this.matched && !this.resuming) active = this.crafter.tick();
    else this.crafter.idle();
    this.setActive(active);
  }
  progress() { return this.crafter.progress(); }
}

export class SteamMultiblock extends CraftingMultiblock {
  constructor(block) { super(block); this.boost = 0; this.steel = false; }
  serialize() { const o = super.serialize(); if (this.boost) o.b = this.boost; return o; }
  deserialize(o) { super.deserialize(o); this.boost = o.b ?? 0; }
  onMatch() { super.onMatch(); this.steel = this.view.hatches.some((h) => h.d.st); }
  consume(max, simulate) { return consumeSteam(this.view.tanksIn, max, simulate); }
  baseEu() { return (this.steel ? 4 : 2) * (this.boost > 0 ? 2 : 1); }
  maxRecipeEu() { return this.baseEu(); }
  run(t) {
    super.run(t);
    if (this.boost > 0) {
      this.boost--;
      this.stale = true;
      if (t % 10 === 0) this.dim.spawnParticle("minecraft:basic_smoke_particle", { x: this.x + 0.2 + Math.random() * 0.6, y: this.y + 1.05, z: this.z + 0.2 + Math.random() * 0.6 });
    }
  }
  addGunpowder() { this.boost += GUNPOWDER_TICKS; this.dirty = true; }
}

export class ElectricMultiblock extends CraftingMultiblock {
  consume(max, simulate) {
    let got = 0;
    for (const h of this.view.hatches) {
      if (h.d.k !== "energy_hatch") continue;
      got += h.useEu(max - got, simulate);
      if (got >= max) break;
    }
    return got;
  }
  baseEu() { return this.d.base; }
  maxRecipeEu() { return this.d.max + (this.upgrade ? UPGRADES[this.upgrade[0]] * this.upgrade[1] : 0); }
  overdriving() { return this.overdrive > 0; }
  bans(r) { return this.d.coils ? r[EU] > this.d.coils[this.shape] : false; }
  maxFluidOutputs() { return this.d.tower ? this.shape + 1 : 99; }
  lubricantRoom() { const c = this.crafter; return c.recipe ? Math.max(0, c.maxEff - c.eff) * LUBRICANT_MB : 0; }
  lubricate(mb) { this.crafter.eff = Math.min(this.crafter.maxEff, this.crafter.eff + Math.floor(mb / LUBRICANT_MB)); this.dirty = true; }
  storedEu() { let e = 0, c = 0; for (const h of this.view.hatches) if (h.d.k === "energy_hatch") { e += h.eu; c += h.capacity(); } return [e, c]; }
}

export class LargeBoiler extends Multiblock {
  constructor(block) {
    super(block);
    this.heater = new SteamHeater(this.d.heat);
    this.burner = new FuelBurner(this.heater, this.d.heat.mul);
  }
  serialize() { const o = super.serialize(); this.heater.save(o); this.burner.save(o); return o; }
  deserialize(o) { super.deserialize(o); this.heater.load(o); this.burner.load(o); }
  get temp() { return this.heater.temp; }
  progress() { return this.burner.progress(); }
  run(t) {
    const on = this.matched && this.running(), v = this.view;
    if (on) this.heater.tick(v.tanksIn, v.tanksOut);
    else this.heater.tickDisabled();
    if (!this.matched) this.burner.clear();
    else {
      if (on && (this.burner.eu < this.d.heat.max || t % 4 === 0)) v.scan();
      this.burner.tick(v, v.tanksIn, on);
    }
    this.setActive(on && this.burner.eu > 0);
    if (this.temp || this.burner.eu) this.stale = true;
    if (this.burner.lit) flush(this);
  }
}

export class LargeGenerator extends Multiblock {
  constructor(block) { super(block); this.buffer = 0; this.produced = 0; }
  serialize() { const o = super.serialize(); if (this.buffer) o.B = this.buffer; return o; }
  deserialize(o) { super.deserialize(o); this.buffer = o.B ?? 0; }
  fuelValue(f) { return this.d.fuel ? this.d.fuel[f] ?? 0 : (FLUID_EU[f] ?? 0) * this.d.fmul; }
  storedEu() { return ElectricMultiblock.prototype.storedEu.call(this); }
  run() {
    this.produced = 0;
    if (this.matched && this.running()) {
      let room = 0;
      const out = this.view.hatches.filter((h) => h.d.k === "energy_hatch");
      for (const h of out) room += h.addEu(Number.MAX_SAFE_INTEGER, true);
      let left = (this.produced = burnFluids(this, this.view.tanksIn, Math.min(room, this.d.prod)));
      for (const h of out) left -= h.addEu(left, false);
      if (this.produced) this.stale = true;
    }
    this.setActive(this.produced > 0);
  }
}

export const MB_PER_BLOCK = 64000;
const LEVELS = 32;
export class LargeTank extends Multiblock {
  constructor(block) { super(block); this.fluids = [{ f: "", a: 0, h: this, i: 0 }]; this.volume = 0; this.shown = undefined; }
  serialize() { const o = super.serialize(); if (this.volume) o.V = this.volume; return o; }
  deserialize(o) { super.deserialize(o); this.volume = o.V ?? 0; }
  fluidFlags() { return 24; }
  tankCap() { return this.volume; }
  fluidLockOf() { return undefined; }
  onMatch() {
    const [x, y, z] = tankSize(this.shape);
    this.volume = x * y * z * MB_PER_BLOCK;
    const t = this.fluids[0];
    t.a = Math.min(t.a, this.volume);
    this.dirty = true;
    this.shown = undefined;
  }
  onRelease() { this.hide(); }
  activated() { super.activated(); this.readers = this.shownReaders = undefined; }
  neighbourChanged() { this.forgetNeighbours(); this.readers = undefined; }
  comparatorLevel() { return this.matched ? fillSignal(this.fluids[0].a, this.volume) : 0; }
  removed(player) { super.removed(player); this.hide(); }
  hide() { if (this.shown !== undefined) { hideEntity(this.anchor(), "large_tank_fluid"); this.shown = undefined; } }
  fluidHandler() {
    if (!this.matched) return null;
    const t = this.fluids;
    return (this.side ??= { fill: (f, max, sim) => fillList(t, f, max, sim), drain: (f, max, sim) => drainList(t, f, max, sim), peek: () => t[0].f });
  }
  /** The fluid entity stands in the middle of the lowest inner layer. */
  anchor() {
    const [, , z] = tankSize(this.shape), w = toWorld(this.facing, 0, 0, (z - 1) / 2);
    return { dim: this.dim, x: this.x + w[0], y: this.y, z: this.z + w[2] };
  }
  run(t) {
    updateComparator(this, t, this.signal ??= () => this.comparatorLevel());
    if (!this.matched || (t + this.phase) % 10) return;
    const { f, a } = this.fluids[0], level = a ? Math.max(1, Math.round((a / this.volume) * LEVELS)) : 0, s = f + level;
    if (s === this.shown) return;
    const [x, y, z] = tankSize(this.shape), across = DX[this.facing] !== 0;
    if (!level) hideEntity(this.anchor(), "large_tank_fluid");
    else showEntity(this.anchor(), "large_tank_fluid", { "mi:fluid": FLUID_INDEX[f], "mi:level": level, "mi:x": (across ? z : x) - 2, "mi:y": y - 2, "mi:z": (across ? x : z) - 2 });
    this.shown = s;
  }
}
