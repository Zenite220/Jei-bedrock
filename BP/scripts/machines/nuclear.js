// Nuclear reactor: NuclearHatch, NuclearGridHelper and the history components.
import { NUCLEAR_ITEMS, NUCLEAR_FLUIDS, NUCLEAR } from "../data/nuclear.js";
import { itemHandler, fluidHandler } from "../core/neighbours.js";
import { moveItems } from "../core/items.js";
import { maxStack } from "../core/util.js";
import { readRemaining, writeRemaining } from "../core/itemdata.js";
import { Machine, fillList, drainList, PIPE_OUT, PIPE_IN } from "./machine.js";
import { SteamHeater } from "./heat.js";
import { Multiblock, linked } from "./multiblock.js";

const UP = 1, FUEL_MIN = 0.1;
const randInt = (v) => Math.floor(v) + (Math.random() < v % 1 ? 1 : 0);

/** IntegerHistoryComponent: running averages over the last `size` ticks. */
export class History {
  constructor(keys, size) {
    this.k = keys;
    this.size = size;
    this.at = 0;
    this.now = new Array(keys).fill(0);
    this.avg = new Array(keys).fill(0);
    this.ring = this.now.map(() => new Float64Array(size));
  }
  add(key, n) { this.now[key] += Math.trunc(n); }
  tick() {
    const i = this.at;
    for (let k = 0; k < this.k; k++) {
      const r = this.ring[k], n = this.now[k];
      if (n || r[i]) { this.avg[k] += (n - r[i]) / this.size; r[i] = n; if (Math.abs(this.avg[k]) < 1e-9) this.avg[k] = 0; }
      this.now[k] = 0;
    }
    this.at = (i + 1) % this.size;
  }
  clear() { this.load(this.avg.map(() => 0)); }
  /** Only the averages are saved; a loaded reactor continues as if every tick had been average. */
  save() { return this.avg.some(Boolean) ? this.avg.map((v) => Math.round(v * 100) / 100) : undefined; }
  load(a) { for (let k = 0; k < this.k; k++) { this.avg[k] = a?.[k] ?? 0; this.ring[k].fill(this.avg[k]); this.now[k] = 0; } }
}
export const FAST_IN = 0, FAST_FLUX = 1, SLOW_IN = 2, SLOW_FLUX = 3, MADE = 4, HEAT = 5;

class NuclearHatchBase extends linked(Machine) {
  constructor(block) {
    super(block);
    this.out = UP;
    this.history = new History(6, 100);
    this.heat = 0;                                 // °C, item hatches only: fluid hatches use the heater
  }
  serialize() { const o = super.serialize(), h = this.history.save(); if (h) o.H = h; if (this.heat) o.T = Math.round(this.heat * 100) / 100; return o; }
  deserialize(o) { super.deserialize(o); this.history.load(o.H); this.heat = o.T ?? 0; }
  get temp() { return this.heat; }
  setTemp(t) { this.heat = Math.max(0, Math.min(NUCLEAR.maxTemp, t)); }
  putHeat(eu) { this.setTemp(this.temp + eu / NUCLEAR.euPerDegree); this.history.add(HEAT, eu); }
  received() { return this.history.avg[FAST_IN] + this.history.avg[SLOW_IN]; }
  transfer() { const c = this.component(); return Math.max(0.01 + (c ? c.heat : 0), 0); }
  itemHandler(side) { return side === UP ? super.itemHandler() : null; }
  fluidHandler(side) { return side === UP ? super.fluidHandler() : null; }
}

export class NuclearItemHatch extends NuclearHatchBase {
  constructor(block) { super(block); this.left = 0; this.written = undefined; this.sized = false; }
  serialize() { const o = super.serialize(); if (this.left) o.n = this.left; return o; }
  deserialize(o) { super.deserialize(o); this.left = o.n ?? 0; this.loaded = this.left > 0; }
  component() { return this.counts[0] ? NUCLEAR_ITEMS[this.types[0]] : undefined; }
  acceptsItem() { return true; }
  /** The exact count of remaining disintegrations is kept here; the item carries it as its lore line. */
  scan() {
    const id = this.types[0], n = this.counts[0], changed = super.scan();
    const c = this.component();
    if (!c?.max) { this.left = 0; this.written = undefined; return changed; }
    if (id !== this.types[0] || n !== this.counts[0] || this.viewers.size) {
      const v = readRemaining(this.cont.getItem(0)) ?? c.max;
      if (this.loaded) { this.loaded = false; this.written = v; return changed; }      // the saved number is newer than the lore
      if (v !== this.written || id !== this.types[0] || !n) { this.left = this.written = v; this.dirty = true; }
    }
    return changed;
  }
  write() {
    const c = this.component();
    if (!c?.max || this.written === this.left || !this.cont.getSlot(0).hasItem()) return;
    this.written = this.left;
    this.cont.setItem(0, writeRemaining(this.cont.getItem(0), this.left, c.max));
  }
  parked() { if (this.cont?.isValid) try { this.write(); } catch { /* unloading */ } super.parked(); }
  tick(t) {
    const open = this.viewers.size > 0;
    if (open ? !this.wasOpen || t % 10 === 0 : (t + this.phase) % 200 === 0) this.write();
    this.wasOpen = open;
    super.tick(t);
  }
  autoTransfer(t) {
    if (this.autoItems && (t + this.phase) % 4 === 0) {
      const mine = this.itemHandler(UP), other = itemHandler(this, UP);
      if (mine && other) {
        if (!other.sink && !this.counts[0]) moveItems(other, mine, 1);
        if (this.counts[1] || this.counts[2]) moveItems(mine, other, Infinity);
      }
    }
    if ((t + this.phase) % 8 === 0) this.hoppers(UP);
  }
  /** Room for all of the product in the output slots. */
  emit(id, n) {
    let left = n;
    const max = maxStack(id), plan = [];
    for (const empty of [false, true]) for (const i of [1, 2]) {
      if (!left || empty === this.counts[i] > 0 || (this.counts[i] && this.types[i] !== id) || !this.allows(i, id)) continue;
      const k = Math.min(left, this.capOf(i, max) - this.counts[i]);
      if (k > 0) { plan.push([i, k]); left -= k; }
    }
    if (left) return false;
    for (const [i, k] of plan) this.setSlot(i, id, this.counts[i] + k);
    return true;
  }
  /** Returns the neutrons made this tick (NuclearHatch.neutronGenerationTick). */
  generate(efficiency) {
    const c = this.component();
    let made = 0;
    if (c?.max && this.left > 0) {
      const mean = this.received() + (c.fuel ? FUEL_MIN : 0), used = Math.min(randInt(mean), this.left);
      if (used) {
        this.dirty = true;
        const { fuel } = c;
        if (fuel) {
          efficiency.add(1, used * fuel.total);
          made = randInt(efficiencyFactor(fuel, this.temp) * used * fuel.mult);
        }
        if (used < this.left) this.left -= used;
        else if (!fuel || this.emit(fuel.product, fuel.size)) { this.setSlot(0, "", 0); this.left = 0; this.written = undefined; }
      }
    }
    this.history.add(MADE, made);
    return made;
  }
  finish() {
    this.history.tick();
    const c = this.component();
    if (c && c.tmax < this.temp) { this.setSlot(0, "", 0); this.left = 0; this.written = undefined; }      // it melted
    this.dirty = true;
  }
}
export function efficiencyFactor(f, temp) { return temp > f.lo ? Math.max(0, 1 - (temp - f.lo) / (f.hi - f.lo)) : 1; }

export class NuclearFluidHatch extends NuclearHatchBase {
  constructor(block) { super(block); this.heater = new SteamHeater(this.d.heat); }
  serialize() { const o = super.serialize(); this.heater.save(o); return o; }
  deserialize(o) { super.deserialize(o); this.heater.load(o); this.heat = 0; }
  get temp() { return this.heater.temp; }
  setTemp(t) { this.heater.setTemp(t); }
  component() { return this.fluids[0].a ? NUCLEAR_FLUIDS[this.fluids[0].f] : undefined; }
  autoTransfer(t) {
    if (!this.autoFluids || (t + this.phase) % 4) return;
    const other = fluidHandler(this, UP);
    if (!other) return;
    const f = other.peek(), ins = this.tanksWith(PIPE_IN), outs = this.tanksWith(PIPE_OUT);
    if (f && NUCLEAR_FLUIDS[f]) { const n = this.fillTanks(f, other.drain(f, Number.MAX_SAFE_INTEGER, true), false, ins); if (n) other.drain(f, n, false); }
    for (const i of outs) { const { f: g, a } = this.fluids[i], n = a && other.fill(g, a, false); if (n) this.drainTanks(g, n, false, [i]); }
  }
  generate() { return 0; }
  finish(efficiency) {
    this.history.tick();
    const c = this.component(), [water, a, b] = this.fluids;
    if (c) {
      const n = randInt((randInt(this.received()) * c.prob) / 81), used = n && drainList([water], water.f, n, false);
      if (used) fillList([a, b], c.product, used * c.amount, false);
    }
    efficiency.add(0, this.heater.tick([water], [a, b]));
    this.dirty = true;
  }
}

const DXY = [1, 0, 0, 1, -1, 0, 0, -1];
export class NuclearReactor extends Multiblock {
  constructor(block) { super(block); this.grid = []; this.size = 0; this.efficiency = new History(2, 300); }
  serialize() { const o = super.serialize(), e = this.efficiency.save(); if (e) o.E = e; return o; }
  deserialize(o) { super.deserialize(o); this.efficiency.load(o.E); }
  onMatch() {
    const size = (this.size = 5 + 2 * this.shape), half = (size - 1) / 2;
    this.grid = new Array(size * size).fill(null);
    for (const h of this.view.hatches) {
      const dx = h.x - this.x, dz = h.z - this.z;
      const [x, y] = this.facing === 2 ? [half + dx, dz] : this.facing === 3 ? [half - dx, -dz] : this.facing === 5 ? [half + dz, -dx] : [half - dz, dx];
      this.grid[x * size + y] = h;
    }
    // neighbours of every tile, -1 outside
    this.next = new Int16Array(size * size * 4).fill(-1);
    this.grid.forEach((h, i) => {
      if (!h) return;
      const x = Math.floor(i / size), y = i % size;
      for (let d = 0; d < 4; d++) {
        const a = x + DXY[2 * d], b = y + DXY[2 * d + 1];
        if (a >= 0 && b >= 0 && a < size && b < size && this.grid[a * size + b]) this.next[i * 4 + d] = a * size + b;
      }
    });
    this.tiles = this.grid.flatMap((h, i) => (h ? [i] : []));
  }
  onRelease() { this.grid = []; }
  run() {
    if (!this.matched) { if (this.efficiency.avg.some(Boolean)) { this.efficiency.clear(); this.dirty = true; } this.setActive(false); return; }
    const on = this.running();
    this.setActive(simulate(this, this.efficiency, on) && on);
    this.efficiency.tick();
    this.dirty = true;
  }
}

/** NuclearGridHelper.simulate */
export function simulate(r, efficiency, useFuel) {
  const { grid, next, tiles } = r, n = grid.length;
  let burning = false;
  if (useFuel) for (const at of tiles) {
    const tile = grid[at], fuel = tile.component()?.fuel, made = tile.generate(efficiency);
    if (!made) continue;
    burning = true;
    tile.putHeat((made * fuel.direct) / fuel.mult);
    const split = Math.min(made, 30), each = Math.floor(made / split);
    for (let k = 0; k <= split; k++) {
      const count = k < split ? each : made % split;
      if (!count) continue;
      let fast = true, dir = Math.floor(Math.random() * 4), pos = at;
      while (pos >= 0) {
        const t = grid[pos], c = t.component();
        t.history.add(fast ? FAST_FLUX : SLOW_FLUX, count);
        if (c && Math.random() < (fast ? c.pf : c.pt)) {
          if (Math.random() <= (fast ? c.af : c.at)) {
            t.history.add(fast ? FAST_IN : SLOW_IN, count);
            if (fast) t.putHeat(count * NUCLEAR.fastEu);
            break;
          }
          dir = Math.floor(Math.random() * 4);
          if (fast && Math.random() < c.slow) { fast = false; t.putHeat(count * NUCLEAR.fastEu); }
        }
        pos = next[pos * 4 + dir];
      }
    }
  }
  // heat spreads in ten steps; a side without a hatch loses heat to the outside
  const temp = new Float64Array(n), coeff = new Float64Array(n), out = new Float64Array(n), delta = new Float64Array(n);
  for (const i of tiles) { temp[i] = grid[i].temp; coeff[i] = grid[i].transfer(); }
  for (let step = 0; step < 10; step++) {
    for (const i of tiles) {
      let o = 0;
      for (let d = 0; d < 4; d++) {
        const j = next[i * 4 + d];
        if (j < 0) o += temp[i] * 0.05 * coeff[i];
        else if (temp[i] > temp[j]) o += (temp[i] - temp[j]) * 0.05 * (coeff[i] + coeff[j]);
      }
      out[i] = o;
      delta[i] = 0;
    }
    for (const i of tiles) {
      delta[i] -= Math.min(temp[i], out[i]);
      if (!out[i]) continue;
      const frac = Math.min(1, temp[i] / out[i]);
      for (let d = 0; d < 4; d++) {
        const j = next[i * 4 + d];
        if (j >= 0 && temp[i] > temp[j]) delta[j] += frac * (temp[i] - temp[j]) * 0.05 * (coeff[i] + coeff[j]);
      }
    }
    for (const i of tiles) temp[i] = Math.max(0, Math.min(NUCLEAR.maxTemp, temp[i] + delta[i]));
  }
  for (const i of tiles) { grid[i].setTemp(temp[i]); grid[i].finish(efficiency); }
  return burning;
}
