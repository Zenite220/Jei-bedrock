// Port of CrafterComponent: recipe search, energy use, efficiency (overclock), locks and outputs.
import { RECIPES } from "../data/recipes.js";
import { NS, maxStack } from "../core/util.js";
import { clock } from "../core/world.js";
import { joinRecipes } from "../compat/join.js";

// recipe rows: [id, eu, duration, item inputs, item outputs, fluid inputs, fluid outputs]
export const ID = 0, EU = 1, TIME = 2, II = 3, IO = 4, FI = 5, FO = 6;
export const totalEu = (r) => r[EU] * r[TIME];
const STEAM = NS + "steam";
const books = new Map();

export function recipeBook(type) {
  let b = books.get(type);
  if (b) return b;
  joinRecipes();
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
const overlaps = [];
/** fn(machine) runs when a machine cannot decide between several recipes. */
export const onOverlap = (fn) => overlaps.push(fn);
const accepts = (ing, id) => (typeof ing === "string" ? ing === id : ing.includes(id));

export class Crafter {
  /** `machine` runs the recipes (energy, limits, redstone); `view` holds the slots: the machine itself or the hatches of a multiblock. */
  constructor(machine, view = machine) {
    this.m = machine;
    this.v = view;
    this.book = recipeBook(machine.d.type);
    this.recipe = null;
    this.used = 0;
    this.paid = false;                            // the ingredients are taken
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
    return { ...(this.recipe ? { i: this.recipe[ID], u: this.used, ...(this.paid ? { p: 1 } : {}), t: this.total, m: this.maxEu } : {}), ...(this.eff ? { e: this.eff } : {}), ...(this.maxEff ? { x: this.maxEff } : {}), ...(this.finished ? { f: 1 } : {}) };
  }
  load(o) {
    this.recipe = (o.i && this.book.byId.get(o.i)) || null;
    if (!this.recipe) return;                     // recipe no longer exists: start over, as Java does
    this.used = o.u ?? 0;
    this.paid = !!o.p || this.used > 0;
    this.total = o.t ?? 0;
    this.maxEu = o.m ?? 0;
    this.eff = o.e ?? 0;
    this.maxEff = o.x ?? 0;
    this.finished = !!o.f;
  }
  progress() { return this.finished ? 1 : this.total ? this.used / this.total : 0; }

  tick() {
    const m = this.m;
    if (this.finished) { this.finished = false; this.v.clearReserved(); }
    const enabled = m.running();
    let started = false;
    if (this.used === 0 && enabled && m.consume(1, true) === 1) started = this.paid || this.search();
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
          this.v.scan();
          this.putItems(r, false, false);
          this.putFluids(r, false, false);
          this.used = 0;
          this.paid = false;
          this.finished = true;
          m.dirty = true;
          this.commit();                          // inputs are gone and outputs exist: never replay this after a crash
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
    else if (eu < this.maxEu && this.eff > 0) { this.eff--; m.stale = true; }
    if (!this.finished && this.eff === 0 && this.used === 0 && !this.paid) this.recipe = null;
    if (active) m.stale = true;
    return active;
  }

  /** Writes machine and slots together. */
  commit() { this.m.save(); if (this.v !== this.m) this.v.save(); }
  /** CrafterComponent.tryContinueRecipe: a rebuilt multiblock goes on once the outputs still fit. */
  resume() {
    const r = this.recipe, v = this.v;
    if (!r) return true;
    v.scan();
    if (!this.putItems(r, true, false) || !this.putFluids(r, true, false)) return false;
    v.clearReserved();
    this.putItems(r, true, true);
    this.putFluids(r, true, true);
    return true;
  }
  /** CrafterComponent.decreaseEfficiencyTicks: the multiblock is broken. */
  idle() {
    if (this.finished) { this.finished = false; this.v.clearReserved(); }
    if (this.eff > 0) { this.eff--; this.m.stale = true; }
    if (this.eff === 0 && this.used === 0 && !this.paid) this.recipe = null;
    this.lastEu = 0;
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
    const m = this.m, v = this.v;
    // Java looks when the inventory changed, else every 100 ticks. Reading the container costs more here, so idle machines look every 4 ticks.
    if (v.n && (this.eff > 0 || ((clock.t + m.phase) & 3) === 0)) v.scan();
    if (v.changes === this.seen) {
      if (this.wait > 0) { this.wait--; return false; }
      this.wait = 100;
    }
    const list = this.eff > 0 && this.recipe ? [this.recipe] : this.candidates();
    this.seen = v.changes;
    if (!list.length) { this.multiple = false; return false; }
    const locked = this.outputsLocked(), limit = m.maxRecipeEu();
    let found = null;
    for (const r of list) {
      if (r[EU] > limit || m.bans?.(r) || !this.canStart(r)) continue;
      if (found) { if (this.overlaps(found, r)) { if (!this.multiple) for (const fn of overlaps) fn(m); this.multiple = true; return false; } }
      else { found = r; if (locked) break; }
    }
    this.multiple = false;
    if (!found) return false;
    if (v.scan() && !this.canStart(found)) return false;      // a player took something out this very tick
    this.takeItems(found, false);
    this.takeFluids(found, false);
    this.putItems(found, true, true);
    this.putFluids(found, true, true);
    if (this.recipe !== found || this.eff === 0) this.maxEff = this.maxEfficiency(found);
    this.recipe = found;
    this.used = 0;
    this.paid = true;
    this.total = totalEu(found);
    this.maxEu = this.recipeMaxEu(found[EU], this.total, this.eff);
    m.dirty = true;
    this.commit();                                // the inputs were just taken
    return true;
  }
  candidates() {
    const v = this.v, set = new Set();
    if (v.nf) for (const r of this.book.fluidOnly) set.add(r);
    for (let i = 0; i < v.ni; i++) {
      const l = v.counts[i] && this.book.byItem.get(v.types[i]);
      if (l) for (const r of l) set.add(r);
    }
    return [...set];
  }
  canStart(r) { return this.takeItems(r, true) && this.takeFluids(r, true) && this.putItems(r, true, false) && this.putFluids(r, true, false); }
  overlaps(a, b) {
    const v = this.v;
    for (let i = 0; i < v.nf; i++) { const f = v.fluids[i].f; if (f && a[FI].some((x) => x[0] === f) && b[FI].some((x) => x[0] === f)) return true; }
    for (let i = 0; i < v.ni; i++) { const t = v.types[i]; if (t && a[II].some((x) => accepts(x[0], t)) && b[II].some((x) => accepts(x[0], t))) return true; }
    return false;
  }
  outputsLocked() {
    const v = this.v;
    for (let i = v.ni; i < v.n; i++) { if (!(v.flagsOf(i) & 4)) break; if (v.playerLock(i) === undefined) return false; }
    for (let i = v.nf; i < v.fluids.length; i++) { if (!(v.fluidFlags(i) & 4)) break; if (v.playerFluidLock(i) === undefined) return false; }
    return true;
  }

  takeItems(r, simulate) {
    const v = this.v, used = simulate ? new Array(v.ni).fill(0) : null;
    for (const x of r[II]) {
      if (!simulate && x[2] !== undefined && Math.random() >= x[2]) continue;
      let need = x[1];
      for (let i = 0; i < v.ni && need; i++) {
        const have = v.counts[i] - (simulate ? used[i] : 0);
        if (have <= 0 || !accepts(x[0], v.types[i])) continue;
        const k = Math.min(have, need);
        if (simulate) used[i] += k;
        else v.setSlot(i, v.types[i], v.counts[i] - k);
        need -= k;
      }
      if (need) return false;
    }
    return true;
  }
  takeFluids(r, simulate) {
    const v = this.v, used = simulate ? new Array(v.nf).fill(0) : null, once = this.m.d.once ? new Set() : null;
    for (const x of r[FI]) {
      if (!simulate && x[2] !== undefined && Math.random() >= x[2]) continue;
      let need = x[1];
      for (let i = 0; i < v.nf && need; i++) {
        if (once?.has(i)) continue;                 // the fusion reactor wants every input in its own tank
        const t = v.fluids[i], have = t.a - (simulate ? used[i] : 0);
        if (have <= 0 || t.f !== x[0]) continue;
        const k = Math.min(have, need);
        once?.add(i);
        if (simulate) used[i] += k;
        else { t.a -= k; if (!t.a) t.f = ""; t.h.fluidChanged(); }
        need -= k;
      }
      if (need) return false;
    }
    return true;
  }
  putItems(r, simulate, lock) {
    const v = this.v, first = v.ni;
    if (!r[IO].length) return true;
    const types = simulate ? v.types.slice() : v.types, counts = simulate ? v.counts.slice() : v.counts;
    let ok = true;
    for (const [id, amount, chance = 1, data] of r[IO]) {
      if (!simulate && chance < 1 && Math.random() > chance) continue;
      let left = amount;
      const max = maxStack(id);
      for (let run = 0; run < 2 && left; run++) {
        for (let i = first; i < v.n && left; i++) {
          if (!v.allows(i, id) || (counts[i] && types[i] !== id)) continue;
          const k = Math.min(left, (!simulate && chance === 1 && run ? max : v.capOf(i, max)) - counts[i]);
          if (k <= 0) continue;
          if (!counts[i] && run === 0 && v.recipeLock(i) === undefined && v.playerLock(i) === undefined) continue;
          if (simulate) { types[i] = id; counts[i] += k; }
          else if (data === undefined) v.setSlot(i, id, counts[i] + k);
          else v.setSlotWithData(i, id, counts[i] + k, data);
          left -= k;
          if (lock) v.reserve(i, id);
        }
      }
      if (left) ok = false;
    }
    return ok;
  }
  putFluids(r, simulate, lock) {
    const v = this.v;
    if (!r[FO].length) return true;
    const t = simulate ? v.fluids.map((x) => ({ f: x.f, a: x.a })) : v.fluids, most = Math.min(r[FO].length, this.m.maxFluidOutputs?.() ?? 99);
    let ok = true;
    next: for (let n = 0; n < most; n++) {
      const [f, amount, chance = 1] = r[FO][n];
      if (chance < 1 && (simulate || Math.random() > chance)) continue;
      for (let tries = 0; tries < 2; tries++) {
        for (let i = v.nf; i < t.length; i++) {
          const l = v.fluidLockOf(i);
          if (l !== undefined && l !== f) continue;
          if (!(t[i].a ? t[i].f === f : tries === 1)) continue;
          const k = Math.min(amount, v.tankCap(i) - t[i].a);
          if (k > 0) { t[i].f = f; t[i].a += k; if (lock) v.reserveTank(i, f); if (!simulate) t[i].h.fluidChanged(); }
          if (k < amount) ok = false;
          continue next;
        }
      }
      ok = false;
    }
    return ok;
  }
}

/** SteamHelper.consumeSteamEu: 1 mB of steam is 1 EU, from any tank in the list. */
export function consumeSteam(tanks, max, simulate) {
  let left = max;
  for (const t of tanks) {
    if (t.f !== STEAM || !t.a) continue;
    const k = Math.min(left, t.a);
    if (!simulate) { t.a -= k; if (!t.a) t.f = ""; t.h.stale = true; }
    left -= k;
    if (!left) break;
  }
  return max - left;
}
