// Port of CrafterComponent: recipe search, energy use, efficiency (overclock), locks and outputs.
import { RECIPES } from "../data/recipes.js";
import { NS, maxStack } from "../core/util.js";
import { clock, flush } from "../core/world.js";

// recipe rows: [id, eu, duration, item inputs, item outputs, fluid inputs, fluid outputs]
export const ID = 0, EU = 1, TIME = 2, II = 3, IO = 4, FI = 5, FO = 6;
export const totalEu = (r) => r[EU] * r[TIME];
const STEAM = NS + "steam";
const books = new Map();

export function recipeBook(type) {
  let b = books.get(type);
  if (b) return b;
  b = { byItem: new Map(), fluidOnly: [], byId: new Map(), all: RECIPES[type] ?? [] };
  for (const r of b.all) {
    b.byId.set(r[ID], r);
    if (!r[II].length) b.fluidOnly.push(r);
    for (const x of r[II]) for (const id of typeof x[0] === "string" ? [x[0]] : x[0]) {
      const l = b.byItem.get(id);
      if (!l) b.byItem.set(id, [r]);
      else if (l[l.length - 1] !== r) l.push(r);
    }
  }
  books.set(type, b);
  return b;
}
const accepts = (ing, id) => (typeof ing === "string" ? ing === id : ing.includes(id));

export class Crafter {
  constructor(machine) {
    this.m = machine;
    const d = machine.d;
    this.ni = d.ni;
    this.nf = d.nf;
    this.book = recipeBook(d.type);
    this.recipe = null;
    this.used = 0;
    this.total = 0;
    this.maxEu = 0;
    this.eff = 0;
    this.maxEff = 0;
    this.finished = false;
    this.multiple = false;
    this.seen = -1;
    this.wait = 0;
    this.lastBase = -1;
    this.lastMax = -1;
    this.lastEu = 0;
  }
  save() {
    return { ...(this.recipe ? { i: this.recipe[ID], u: this.used, t: this.total, m: this.maxEu } : {}), ...(this.eff ? { e: this.eff } : {}), ...(this.maxEff ? { x: this.maxEff } : {}), ...(this.finished ? { f: 1 } : {}) };
  }
  load(o) {
    this.recipe = (o.i && this.book.byId.get(o.i)) || null;
    if (!this.recipe) return;                     // recipe no longer exists: start over, as Java does
    this.used = o.u ?? 0;
    this.total = o.t ?? 0;
    this.maxEu = o.m ?? 0;
    this.eff = o.e ?? 0;
    this.maxEff = o.x ?? 0;
    this.finished = !!o.f;
  }
  progress() { return this.finished ? 1 : this.total ? this.used / this.total : 0; }

  tick() {
    const m = this.m;
    if (this.finished) { this.finished = false; this.clearLocks(); }
    const enabled = m.running();
    let started = false;
    if (this.used === 0 && enabled && m.consume(1, true) === 1) started = this.search();
    if (this.recipe) this.wait = 0;
    let eu = 0, active = false;
    const r = this.recipe;
    if (r) {
      if ((this.used > 0 || started) && enabled) {
        this.maxEu = this.recipeMaxEu(r[EU], this.total, this.eff);
        eu = m.consume(Math.min(this.maxEu, this.total - this.used), false);
        active = eu > 0;
        this.used += eu;
        if (this.used === this.total) {
          this.putItems(r, false, false);
          this.putFluids(r, false, false);
          this.used = 0;
          this.finished = true;
          m.dirty = true;
          flush(m);                               // inputs are gone and outputs exist: never replay this after a crash
        }
      } else if (m.overdriving?.()) {
        eu = m.consume(this.maxEu, false);
        active = eu > 0;
      }
    }
    this.lastEu = eu;
    if (this.recipe) {
      const base = m.baseEu(), max = m.maxRecipeEu();
      if (base !== this.lastBase || max !== this.lastMax) {
        this.lastBase = base;
        this.lastMax = max;
        this.maxEff = this.maxEfficiency(this.recipe);
        this.eff = Math.min(this.eff, this.maxEff);
      }
    }
    if (this.finished) { if (this.eff < this.maxEff) this.eff++; }
    else if (eu < this.maxEu && this.eff > 0) { this.eff--; m.dirty = true; }
    if (!this.finished && this.eff === 0 && this.used === 0) this.recipe = null;
    if (active) m.dirty = true;
    return active;
  }

  recipeMaxEu(recipeEu, total, eff) {
    const base = Math.max(this.m.baseEu(), recipeEu);
    return Math.min(total, base + Math.floor((eff * total) / 600), this.m.maxRecipeEu());
  }
  maxEfficiency(r) {
    const total = totalEu(r), target = Math.min(this.m.maxRecipeEu(), total), base = Math.max(this.m.baseEu(), r[EU]);
    if (base >= target) return 0;
    let t = Math.ceil(((target - base) * 600) / total);
    while (t > 0 && this.recipeMaxEu(r[EU], total, t - 1) === target) t--;
    while (this.recipeMaxEu(r[EU], total, t) !== target) t++;
    return t;
  }

  search() {
    const m = this.m;
    // Java looks when the inventory changed, else every 100 ticks. Reading the container costs more here, so idle machines look every 4 ticks.
    if (m.n && (this.eff > 0 || ((clock.t + m.phase) & 3) === 0)) m.scan();
    if (m.changes === this.seen) {
      if (this.wait > 0) { this.wait--; return false; }
      this.wait = 100;
    }
    this.seen = m.changes;
    const list = this.eff > 0 && this.recipe ? [this.recipe] : this.candidates();
    if (!list.length) { this.multiple = false; return false; }
    const locked = this.outputsLocked(), limit = m.maxRecipeEu();
    let found = null;
    for (const r of list) {
      if (r[EU] > limit || !this.canStart(r)) continue;
      if (found) { if (this.overlaps(found, r)) { this.multiple = true; return false; } }
      else { found = r; if (locked) break; }
    }
    this.multiple = false;
    if (!found) return false;
    this.takeItems(found, false);
    this.takeFluids(found, false);
    this.putItems(found, true, true);
    this.putFluids(found, true, true);
    if (this.recipe !== found || this.eff === 0) this.maxEff = this.maxEfficiency(found);
    this.recipe = found;
    this.used = 0;
    this.total = totalEu(found);
    this.maxEu = this.recipeMaxEu(found[EU], this.total, this.eff);
    m.dirty = true;
    flush(m);                                     // the inputs were just taken
    return true;
  }
  candidates() {
    const m = this.m, set = new Set();
    if (this.nf) for (const r of this.book.fluidOnly) set.add(r);
    for (let i = 0; i < this.ni; i++) {
      const l = m.counts[i] && this.book.byItem.get(m.types[i]);
      if (l) for (const r of l) set.add(r);
    }
    return [...set];
  }
  canStart(r) { return this.takeItems(r, true) && this.takeFluids(r, true) && this.putItems(r, true, false) && this.putFluids(r, true, false); }
  overlaps(a, b) {
    const m = this.m;
    for (let i = 0; i < this.nf; i++) { const f = m.fluids[i].f; if (f && a[FI].some((x) => x[0] === f) && b[FI].some((x) => x[0] === f)) return true; }
    for (let i = 0; i < this.ni; i++) { const t = m.types[i]; if (t && a[II].some((x) => accepts(x[0], t)) && b[II].some((x) => accepts(x[0], t))) return true; }
    return false;
  }
  outputsLocked() {
    const m = this.m;
    for (let i = this.ni; i < m.n; i++) { if (!(m.flagsOf(i) & 4)) break; if (m.locks[i] === undefined) return false; }
    for (let i = this.nf; i < m.fluids.length; i++) { if (!(m.fluidFlags(i) & 4)) break; if (m.fluidLocks[i] === undefined) return false; }
    return true;
  }
  clearLocks() {
    this.m.recipeLocks = {};
    this.m.fluidRecipeLocks = {};
  }

  takeItems(r, simulate) {
    const m = this.m, used = simulate ? new Array(this.ni).fill(0) : null;
    for (const x of r[II]) {
      if (!simulate && x[2] !== undefined && Math.random() >= x[2]) continue;
      let need = x[1];
      for (let i = 0; i < this.ni && need; i++) {
        const have = m.counts[i] - (simulate ? used[i] : 0);
        if (have <= 0 || !accepts(x[0], m.types[i])) continue;
        const k = Math.min(have, need);
        if (simulate) used[i] += k;
        else m.setSlot(i, m.types[i], m.counts[i] - k);
        need -= k;
      }
      if (need) return false;
    }
    return true;
  }
  takeFluids(r, simulate) {
    const m = this.m, used = simulate ? new Array(this.nf).fill(0) : null;
    for (const x of r[FI]) {
      if (!simulate && x[2] !== undefined && Math.random() >= x[2]) continue;
      let need = x[1];
      for (let i = 0; i < this.nf && need; i++) {
        const t = m.fluids[i], have = t.a - (simulate ? used[i] : 0);
        if (have <= 0 || t.f !== x[0]) continue;
        const k = Math.min(have, need);
        if (simulate) used[i] += k;
        else { t.a -= k; if (!t.a) t.f = ""; m.changes++; }
        need -= k;
      }
      if (need) return false;
    }
    return true;
  }
  putItems(r, simulate, lock) {
    const m = this.m, first = this.ni;
    if (!r[IO].length) return true;
    const types = simulate ? m.types.slice() : m.types, counts = simulate ? m.counts.slice() : m.counts;
    let ok = true;
    for (const [id, amount, chance = 1, data] of r[IO]) {
      if (!simulate && chance < 1 && Math.random() > chance) continue;
      let left = amount;
      const max = maxStack(id);
      for (let run = 0; run < 2 && left; run++) {
        for (let i = first; i < m.n && left; i++) {
          if (!m.allows(i, id) || (counts[i] && types[i] !== id)) continue;
          const k = Math.min(left, (!simulate && chance === 1 && run ? max : m.capOf(i, max)) - counts[i]);
          if (k <= 0) continue;
          if (!counts[i] && run === 0 && m.recipeLocks[i] === undefined && m.locks[i] === undefined) continue;
          if (simulate) { types[i] = id; counts[i] += k; }
          else if (data === undefined) m.setSlot(i, id, counts[i] + k);
          else m.setSlotWithData(i, id, counts[i] + k, data);
          left -= k;
          if (lock) m.recipeLocks[i] = id;
        }
      }
      if (left) ok = false;
    }
    return ok;
  }
  putFluids(r, simulate, lock) {
    const m = this.m;
    if (!r[FO].length) return true;
    const t = simulate ? m.fluids.map((x) => ({ f: x.f, a: x.a })) : m.fluids;
    let ok = true;
    next: for (const [f, amount, chance = 1] of r[FO]) {
      if (chance < 1 && (simulate || Math.random() > chance)) continue;
      for (let tries = 0; tries < 2; tries++) {
        for (let i = this.nf; i < t.length; i++) {
          const l = m.fluidLockOf(i);
          if (l !== undefined && l !== f) continue;
          if (!(t[i].a ? t[i].f === f : tries === 1)) continue;
          const k = Math.min(amount, m.tankCap(i) - t[i].a);
          if (k > 0) { t[i].f = f; t[i].a += k; if (lock) m.fluidRecipeLocks[i] = f; if (!simulate) m.changes++; }
          if (k < amount) ok = false;
          continue next;
        }
      }
      ok = false;
    }
    return ok;
  }
}

/** SteamHelper.consumeSteamEu: 1 mB of steam is 1 EU, from any tank. */
export function consumeSteam(m, max, simulate) {
  let left = max;
  for (const t of m.fluids) {
    if (t.f !== STEAM || !t.a) continue;
    const k = Math.min(left, t.a);
    if (!simulate) { t.a -= k; if (!t.a) t.f = ""; m.dirty = true; }
    left -= k;
    if (!left) break;
  }
  return max - left;
}
