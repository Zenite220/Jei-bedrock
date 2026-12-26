// The recipe viewer beside the machine screens, as JEI in Java: a list of what the machine makes, recipes, search and the "+" button.
// tools/jei_layout.py says where everything is. While it is open it borrows the slots that draw the machine's gauges and buttons.
import { ItemTypes, system } from "@minecraft/server";
import { SCREENS } from "../data/screens.js";
import { O, S, KEYS, FOUND, MARK, KINDS, CATS, LAYS } from "../data/jei.js";
import { FLUIDS } from "../data/fluids.js";
import { RECIPES } from "../data/recipes.js";
import { SHAPES } from "../data/shapes.js";
import { NAMES } from "../data/book.js";
import { NUCLEAR, NUCLEAR_ITEMS, NUCLEAR_FLUIDS } from "../data/nuclear.js";
import { NS, short, tr, join, give, energy, fluidName, itemName, inventoryOf, isShown, maxStack, BE } from "../core/util.js";
import { fillList, P_IN, P_OUT } from "../machines/machine.js";
import { containerOf } from "../player/containers.js";
import { recipesFor, search, materials } from "./guide.js";

const PAIR = 64;                                            // two buttons on one slot: one takes one item, the other all of them
const TABS = 5, STATIONS = 4, CELLS = O.text - O.cells, MAX_SETS = 64;
const percent = (c) => `${+(c * 100).toFixed(1)} %`;
const exists = new Map();
const real = (id) => { if (!exists.has(id)) { let ok = !!FLUIDS[id]; try { ok ||= !!ItemTypes.get(id); } catch { /* not an id */ } exists.set(id, ok); } return exists.get(id); };
const firstOf = (o) => (Array.isArray(o[0]) ? o[0][0] : o[0]);

// ------------------------------------------------------------------ categories and their recipes, in the order of JEI
const kinds = CATS.map(([id, type, lo, hi, machines, icon, name, lay, power, multi], i) => ({ i, id, type, lo, hi, machines, icon, name, lay, power, multi }));
const byName = Object.fromEntries(kinds.map((c) => [c.id, c]));
/** Recipes that are no recipes of a machine: {id, cat, in, out, lay, text}. */
let special, specialUses, specialMakes, sorted;
function build() {
  if (special) return;
  special = {};
  specialUses = new Map();
  specialMakes = new Map();
  sorted = new Map();
  const put = (map, id, r) => { if (!map.has(id)) map.set(id, []); map.get(id).push(r); };
  const add = (cat, r) => {
    (special[cat] ??= []).push(r);
    r.cat = byName[cat];
    for (const o of r.in) for (const i of o[0]) put(specialUses, i, r);
    for (const o of r.out) put(specialMakes, o[0], r);
  };
  for (const [f, d] of Object.entries(FLUIDS)) if (d.eu) add("fluid_fuels", { id: f, in: [[[f], 0]], out: [], text: (say) => [[say("EuInDieselGenerator", energy(d.eu))]] });
  for (const m of Object.keys(SHAPES)) {
    const l = materials(m);
    l.delete(NS + m);
    add("multiblock", { id: NS + m, in: [...l].map(([b, n]) => [[b], n]), out: [[NS + m, 1]], text: () => [[" "]] });
  }
  const parts = [...Object.entries(NUCLEAR_ITEMS), ...Object.entries(NUCLEAR_FLUIDS)];
  for (const [id, d] of parts) {
    const it = [[id], FLUIDS[id] ? 0 : 1], one = (v) => `${v.toFixed(1)} %`;
    if (d.pt || d.pf) {
      add("neutron_interaction", { id: `${id}/fast`, lay: KINDS.neutron_fast, in: [it], out: [], free: [["mix_" + (d.slow === 0 ? 0 : d.slow === 1 ? 10 : 1 + Math.floor(d.slow * 9))]],
        text: (say) => [[say("FastNeutron")], [one(100 * d.pf * (1 - d.af)), "ScatteringProbability"], [one(100 * d.pf * d.af), "AbsorptionProbability"], [one(100 * (1 - d.slow)), "FastNeutronFraction"], [one(100 * d.slow), "ThermalNeutronFraction"]] });
      add("neutron_interaction", { id: `${id}/thermal`, lay: KINDS.neutron_thermal, in: [it], out: [], text: (say) => [[say("ThermalNeutron")], [one(100 * d.pt * (1 - d.at)), "ScatteringProbability"], [one(100 * d.pt * d.at), "AbsorptionProbability"]] });
    }
    if (d.fuel) add("neutron_interaction", { id: `${id}/fission`, lay: KINDS.neutron_fission, in: [it], out: [], text: (say) => [[say("SingleNeutronCapture")], [say("NeutronsMultiplication", d.fuel.mult.toFixed(1)), "NeutronTemperatureVariation"], [`${NUCLEAR.fastEu * BE} BE`, "FastNeutronEnergy"], [`${d.fuel.direct * BE} BE`, "DirectEnergy"], [`${(d.fuel.direct / NUCLEAR.euPerDegree).toFixed(2)} °C`, "DirectHeatByDesintegration"]] });
    const made = d.fuel ? [d.fuel.product, d.fuel.size] : d.product && [d.product, d.amount, d.prob], n = d.fuel ? d.max : 1;
    if (made) add("neutron_interaction", { id: `${id}/product`, lay: KINDS.neutron_product, in: [[[id], 1, FLUIDS[id] ? made[2] : undefined]], out: [made], text: (say) => [[say("NeutronAbsorption")], [say(n > 1 ? "Neutrons" : "Neutron", n)]] });
    add("thermal_interaction", heat(id, d.heat, d.tmax));
    if (d.fuel) add("thermal_interaction", { id: `${id}/efficiency`, lay: KINDS.thermal_graph, in: [it], out: [], text: (say) => [[say("NeutronProductionTemperatureEffect")], ["0°C"], [`${d.fuel.lo}°C`], [`${d.fuel.hi}°C`], [d.fuel.mult.toFixed(1)], ["0"]] });
  }
  for (const k of ["item", "fluid"]) add("thermal_interaction", heat(`${NS}nuclear_${k}_hatch`, 0.01, NUCLEAR.maxTemp));
}
const heat = (id, conduction, max) => ({ id: `${id}/thermal`, lay: KINDS.thermal_heat, in: [[[id], FLUIDS[id] ? 0 : 1]], out: [], text: (say) => [[say("ThermalInteraction")], [say("HeatConduction", Math.trunc(1000 * conduction + 1e-9))], ...(max ? [[say("MaxTemp", max)]] : [])] });
const catOf = (r) => (r.cat ??= kinds.find((c) => c.type === r.type && (r.eu === undefined || (r.eu >= c.lo && r.eu <= c.hi))));
/** All recipes of a category, sorted by their id. */
export function recipesOf(c) {
  build();
  if (!c.type) return special[c.id];
  if (!sorted.has(c.type)) {
    const l = new Set();
    for (const r of allOf(c.type)) l.add(r);
    sorted.set(c.type, [...l].sort((a, b) => (a.id < b.id ? -1 : 1)));
  }
  return sorted.get(c.type).filter((r) => catOf(r) === c);
}
/** guide.js knows recipes by what they make; every recipe makes something. */
function* allOf(type) {
  if (RECIPES[type]) for (const r of RECIPES[type]) { for (const o of [...r[4], ...r[6]].slice(0, 1)) for (const x of recipesFor(o[0])) if (x.type === type && x.id === r[0]) yield x; }
  else for (const id of itemsMade()) for (const x of recipesFor(id)) if (x.type === type) yield x;
}
let made;
const itemsMade = () => (made ??= search(""));
/** What a view of recipes shows: [{cat, list}] for everything that makes (or uses) an item. */
export function lookUp(id, use) {
  build();
  const l = [...recipesFor(id, use), ...((use ? specialUses : specialMakes).get(id) ?? [])], groups = new Map();
  for (const r of l) { const c = catOf(r); if (c) { if (!groups.has(c)) groups.set(c, new Set()); groups.get(c).add(r); } }
  if (use) for (const c of kinds) if (c.machines.includes(id)) groups.set(c, new Set(recipesOf(c)));       // a machine is used for all its recipes
  return grouped(groups);
}
const grouped = (groups) => [...groups].filter(([, l]) => l.size).sort((a, b) => a[0].i - b[0].i).map(([cat, l]) => ({ cat, list: [...l] }));
/** The categories of a machine. */
export const categoriesOf = (id) => kinds.filter((c) => c.type && c.machines.includes(id));

/** What stands beside the screen of a machine: what it makes. Other blocks show everything of this mod that has a recipe. */
const lists = new Map();
function listOf(id) {
  if (!lists.has(id)) {
    const out = new Set(), cats = categoriesOf(id);
    for (const c of cats) for (const r of recipesOf(c)) for (const o of r.out) out.add(o[0]);
    if (!cats.length) {
      const known = new Set(itemsMade().filter((i) => i.startsWith(NS)));
      for (const i of Object.keys(NAMES)) if (known.has(i)) out.add(i);
      for (const i of known) out.add(i);
    }
    lists.set(id, [...out].filter(real));
  }
  return lists.get(id);
}

// ------------------------------------------------------------------ what a recipe says besides its items
/** The texts of a recipe: [[text, key of its tooltip]], or for a machine {n, name, lore}. They are names of items, so the script translates them. */
function textsOf(r, c, say) {
  if (r.text) return r.text(say);
  if (c.type === "smelting" || c.type === "blasting") return [[`${c.type === "blasting" ? 5 : 10} s`]];
  if (c.type === "forge_hammer") return [[r.wear ? say("DurabilityCost", r.wear) : say("NoToolRequired")]];
  if (r.eu === undefined) return [[" "]];
  const steam = c.power === 1 || c.power === 2, hatch = c.multi && steam && r.eu > 2, max = c.multi ? 128 : 32, up = r.eu > max && c.type !== "fusion_reactor" ? r.eu - max : 0;
  return {
    n: 1 + c.power + 4 * (hatch ? 1 : up ? 2 : 0),
    name: say("EuT", energy(r.eu), ""),
    lore: [say("BaseDurationSeconds", String(+(r.time / 20).toFixed(2))), "", tr("BaseEuTotal", `${energy(r.eu * r.time)} BE`),
      ...(c.power === 1 ? [tr("AcceptsSteamToo")] : c.power === 2 ? [tr("AcceptsSteam")] : []), ...(hatch ? [tr("RequiresSteelHatch0"), tr("RequiresSteelHatch1")] : []), ...(up ? [tr("RequiresUpgrades", up)] : []), `§8${r.id}`],
  };
}
/** Its slots in the order of the layout: [[ids, amount, chance, output?]] or undefined for an empty one. */
export function cellsOf(r, lay) {
  const fluid = (o) => !!FLUIDS[firstOf(o)], split = (l) => [l.filter((o) => !fluid(o)), l.filter(fluid)], most = LAYS[lay].most;
  let [items, fluids] = split(r.in);
  if (r.type === "crafting") {
    items = [];
    if (r.grid) r.grid.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== " ") items[y * 3 + x] = [r.in[ch.charCodeAt(0) - 65][0], 1]; }));
    else items = r.in.flatMap((o) => Array.from({ length: o[1] }, () => [o[0], 1]));
  } else if (r.cat && !r.type) { items = r.in; fluids = []; }                    // one slot, whatever stands in it
  const outs = r.out.map(([id, a, c]) => [[id], a, c, true]), [oi, of] = r.type ? split(outs) : [outs, []];
  if (r.cat?.id === "fluid_fuels") [items, fluids] = [[], r.in];
  const out = [];
  [items, fluids, oi, of].forEach((l, k) => { for (let i = 0; i < most[k]; i++) out.push(l[i]); });
  for (const f of r.free ?? []) out.push([f, 0]);
  return out;
}

// ------------------------------------------------------------------ the "+" button
/** The machine's slots that take ingredients: [[hatch or machine, slot]], and its tanks. */
const inputsOf = (m) => (m.view ? (m.matched ? m.view.items.slice(0, m.view.ni) : []) : m.slots.slice(0, m.n).map((_, i) => [m, i]).filter(([, i]) => m.flagsOf(i) & P_IN));
const outputsOf = (m) => (m.view ? (m.matched ? m.view.items.slice(m.view.ni) : []) : m.slots.slice(0, m.n).map((_, i) => [m, i]).filter(([, i]) => m.flagsOf(i) & P_OUT && !(m.flagsOf(i) & P_IN)));
const tanksOf = (m) => (m.view ? (m.matched ? m.view.tanksIn : []) : m.tanksWith(P_IN).map((i) => m.fluids[i]));
const tanksOut = (m) => (m.view ? (m.matched ? m.view.tanksOut : []) : m.fluids.filter((t) => m.fluidFlags(t.i) & P_OUT && !(m.fluidFlags(t.i) & P_IN)));
const free = (stack) => !isShown(stack) && (stack.lockMode ?? "none") === "none";
/**
 * What has to move so that the machine holds `sets` times the recipe: {moves: [[pocket, slot, n]], pours: [[fluid, mB]], missing: [ingredient], dry: [fluid], room}.
 * player: whose items may be used; without one this only tells whether the machine has everything.
 */
export function plan(m, r, sets, player) {
  const slots = inputsOf(m).map(([h, i]) => ({ h, i, id: h.counts[i] ? h.types[i] : "", n: h.counts[i], used: 0, had: h.counts[i], stack: undefined }));
  const bag = [], box = player && inventoryOf(player);
  for (let i = 0; box && i < box.size; i++) { const s = box.getItem(i); if (s && free(s)) bag.push({ i, s, id: s.typeId, n: s.amount }); }
  const out = { moves: [], pours: [], missing: [], dry: [], room: true };
  const items = r.in.filter((o) => !FLUIDS[o[0][0]]).sort((a, b) => a[0].length - b[0].length);           // the choosy ones first
  for (const o of items) {
    const [ids, a, chance] = o;
    let need = chance === 0 ? a : a * sets;
    for (const s of slots) if (need && s.n > s.used && ids.includes(s.id)) { const k = Math.min(need, s.n - s.used); s.used += k; need -= k; }
    for (const fresh of [false, true]) {
      for (const p of bag) {
        if (!need || !p.n || !ids.includes(p.id)) continue;
        for (const s of slots) {
          if (!need || !p.n || (fresh ? s.n : s.id !== p.id || !s.n) || !s.h.allows(s.i, p.id) || !s.h.acceptsItem(s.i, p.id)) continue;
          if (s.n && !(s.stack ? s.stack.isStackableWith(p.s) : s.h.slots[s.i].isStackableWith(p.s))) continue;
          const k = Math.min(need, p.n, s.h.capOf(s.i, p.s.maxAmount) - s.n);
          if (k <= 0) continue;
          s.id = p.id; s.n += k; s.used += k; s.stack ??= p.s; p.n -= k; need -= k;
          out.moves.push([p, s, k]);
        }
      }
    }
    if (need) { out.missing.push(o); if (bag.some((p) => p.n && ids.includes(p.id))) out.room = false; }
  }
  const tanks = tanksOf(m), taken = new Map();
  for (const o of r.in) {
    if (!FLUIDS[o[0][0]]) continue;
    const need = o[2] === 0 ? o[1] : o[1] * sets, f = o[0].find((x) => tanks.some((t) => t.a && t.f === x)) ?? o[0].find((x) => bag.some((p) => containerOf(p.s)?.fluid === x)) ?? o[0][0];
    let have = -(taken.get(f) ?? 0);
    for (const t of tanks) if (t.f === f) have += t.a;
    taken.set(f, (taken.get(f) ?? 0) + need);
    if (have >= need) continue;
    let left = need - have;
    for (const p of bag) { const b = left > 0 && containerOf(p.s); if (b && b.fluid === f && b.amount) left -= b.amount * p.n; }
    if (left < need - have) out.pours.push([f, need - have]);
    if (left > 0) out.dry.push(o);
  }
  return out;
}
/** Empties containers the player carries into the machine's tanks. Returns how much went in. */
function pour(m, player, fluid, want) {
  const box = inventoryOf(player), tanks = tanksOf(m);
  let got = 0;
  for (let i = 0; i < box.size && got < want; i++) {
    for (let guard = 0; guard < 64 && got < want; guard++) {
      const s = box.getItem(i), b = s && free(s) && containerOf(s);
      if (!b || b.fluid !== fluid || !b.amount) break;
      const room = fillList(tanks, fluid, 1e9, true), least = Math.min(room, want - got);
      let [n, rest] = b.drain(least);
      if (!n && room >= 1000 && least < 1000) [n, rest] = b.drain(1000);        // a bucket gives everything or nothing
      if (!n) break;
      fillList(tanks, fluid, n, false);
      got += n;
      if (s.amount === 1) box.setItem(i, rest);
      else { s.amount--; box.setItem(i, s); if (rest) give(player, rest); }
    }
  }
  return got;
}
/** Moves one more set of the ingredients, or as many as there are. Nothing moves while an item is missing, as in JEI. -> "moved", "done" or the plan with what is missing */
export function transfer(m, r, player, many) {
  let sets = 1;
  while (sets < MAX_SETS && !plan(m, r, sets).missing.length && !plan(m, r, sets).dry.length) sets++;        // what it already holds
  let p = plan(m, r, sets, player);
  if (p.missing.length) return p;
  if (many) for (let lo = sets, hi = MAX_SETS; lo < hi;) { const mid = (lo + hi + 1) >> 1, q = plan(m, r, mid, player); if (q.missing.length || (q.dry.length && !p.dry.length)) hi = mid - 1; else { lo = mid; p = q; } }
  if (!p.moves.length && !p.pours.length) return p.dry.length ? p : "done";
  const box = inventoryOf(player);
  for (const [from, to, n] of p.moves) {
    const { h, i } = to, s = box.getItem(from.i), have = h.counts[i];
    if (!s || s.typeId !== from.id || s.amount < n) continue;
    if (have) h.slots[i].amount = have + n;
    else { const part = s.clone(); part.amount = n; h.cont.setItem(i, part); if (h.screen?.ghosts) delete h.screen.ghosts[i]; }
    h.types[i] = from.id; h.counts[i] = have + n; h.changes++;
    if (s.amount === n) box.setItem(from.i, undefined); else { s.amount -= n; box.setItem(from.i, s); }
  }
  for (const [f, n] of p.pours) pour(m, player, f, n);
  return "moved";
}
/** CrafterComponent.lockRecipe: every slot the recipe needs is locked to its item, all others to nothing. */
export function lockRecipe(m, r, player) {
  const bag = [], box = inventoryOf(player);
  for (let i = 0; i < box.size; i++) { const s = box.getItem(i); if (s && free(s)) bag.push(s); }
  const own = (l) => l.find((i) => i.startsWith(NS) || i.startsWith("minecraft:")) ?? l[0];
  const handle = (slots, ids, need, target, o) => {
    for (const s of slots) { const l = o.lock(s); if (l && ids.includes(l)) { need -= o.cap(s, l); if (need <= 0) return; } }
    for (const empty of [false, true]) for (const s of slots) {
      if (o.lock(s) || !(o.held(s) === target || (!o.held(s) && empty))) continue;
      const cap = o.cap(s, target);
      if (cap > 0 && o.set(s, target) !== false) { need -= cap; if (need <= 0) return; }
    }
  };
  const item = { lock: ([h, i]) => h.locks[i], held: ([h, i]) => (h.counts[i] ? h.types[i] : ""), cap: ([h, i], id) => h.capOf(i, maxStack(id)), set: ([h, i], id) => h.lockItem(i, id) };
  const tank = { lock: (t) => t.h.fluidLocks[t.i], held: (t) => (t.a ? t.f : ""), cap: (t) => t.h.tankCap(t.i), set: (t, f) => t.h.lockFluid(t.i, f) };
  const ins = inputsOf(m), outs = outputsOf(m), tin = tanksOf(m), tout = tanksOut(m);
  for (const [ids, a] of r.in) {
    if (FLUIDS[ids[0]]) handle(tin, ids, a, bag.map((s) => containerOf(s)?.fluid).find((f) => f && ids.includes(f)) ?? own(ids), tank);
    else handle(ins, ids, a, bag.find((s) => ids.includes(s.typeId))?.typeId ?? own(ids), item);
  }
  for (const [id, a] of r.out) if (FLUIDS[id]) handle(tout, [id], a, id, tank); else handle(outs, [id], a, id, item);
  for (const s of [...ins, ...outs]) if (item.lock(s) === undefined) item.set(s, item.held(s));
  for (const t of [...tin, ...tout]) if (tank.lock(t) === undefined) tank.set(t, tank.held(t));
}

// ------------------------------------------------------------------ the viewer of one screen
const text = (name, lore = [], n = PAIR) => ({ id: "text", n, name, lore, plain: true });
/** An item or fluid in a list or a recipe. The first line below its name stands small on the slot. */
function shown(id, amount = 1, small = "", more = [], mark = "") {
  const lore = small || more.length ? [small && small + MARK.small, ...more] : [];
  if (FLUIDS[id]) return { id: "fluid_" + id.split(":")[1], lore: [...lore, ...(mark ? [mark] : [])] };
  const max = maxStack(id);
  if (amount > max && !small) lore[0] = `x${amount}${MARK.small}`;
  return { real: id, n: Math.min(amount, max), lore: [...lore, ...(mark ? [mark] : [])] };
}

export class Viewer {
  constructor(screen) {
    this.s = screen;
    this.size = SCREENS[short(screen.m.id)].jei[0];         // cells of the list beside the machine
    this.page = 0;                                           // of that list
    this.query = "";
    this.found = undefined;                                  // ids the query finds
    this.fpage = 0;
    this.open = undefined;                                   // "recipes" or "search"
    this.view = undefined;                                   // {id, use, groups, tab, page}
    this.past = [];
    this.red = undefined;                                    // {r, ids}: what was missing when "+" was pressed
    this.stale = true;
    this.over = [];
    this.side = [];
  }
  get m() { return this.s.src ?? this.s.m; }
  get list() { return this.query ? this.found : listOf(this.m.id); }
  get pages() { return Math.max(1, Math.ceil(this.list.length / this.size)); }

  /** Makes what the slots show, if something has changed. Alternatives take turns every second. */
  refresh() {
    const now = Math.floor(system.currentTick / 20);
    if (!this.stale && (this.beat === now || !this.open)) return;
    if (this.stale) this.side = this.makeSide();
    this.beat = now;
    this.stale = false;
    this.over = !this.open ? [] : this.open === "search" ? this.makeSearch() : this.makeRecipes(now);
  }
  flag() {
    const s = this.s, base = s.say("be.JeiRecipes");
    if (!this.open) return { id: "text", n: PAIR, name: base };
    const lay = this.open === "recipes" ? LAYS[this.lay()].mark : "";
    return { id: "text", n: PAIR, name: base + MARK.open + MARK[this.open] + lay };
  }
  makeSide() {
    const l = this.list, last = this.pages - 1;
    this.page = Math.min(this.page, last);
    return [text(`${this.page + 1}/${last + 1}`), ...Array.from({ length: this.size }, (_, k) => { const id = l[this.page * this.size + k]; return id && shown(id); })];
  }
  makeSearch() {
    const o = [], l = this.found ?? [], last = Math.max(0, Math.ceil(l.length / FOUND) - 1);
    this.fpage = Math.min(this.fpage, last);
    o[S.query] = text(this.query + "_");
    o[S.page] = text(`${this.fpage + 1}/${last + 1}`);
    o[S.back] = text(" ");
    for (let k = 0; k < KEYS.length / 2; k++) o[S.keys + k] = text(" ");
    for (let k = 0; k < FOUND; k++) { const id = l[this.fpage * FOUND + k]; if (id) o[S.found + k] = shown(id); }
    return o;
  }
  get group() { return this.view.groups[this.view.tab]; }
  lay() { const g = this.group, r = g.list[this.view.page * LAYS[g.cat.lay].per]; return r?.lay ?? g.cat.lay; }
  makeRecipes(now) {
    const o = [], v = this.view, g = this.group, lay = this.lay(), { per, n } = LAYS[lay], last = Math.ceil(g.list.length / per) - 1, name = (c) => ({ translate: c.name });
    o[O.cat] = text(" ", [name(g.cat)]);
    o[O.page] = text(`${v.page + 1}/${last + 1}`);
    o[O.back] = text(" ");
    if (v.id) o[O.ways] = text(this.s.say(v.use ? "be.JeiUses" : "be.JeiRecipes") + (v.use ? MARK.lit : ""), [], 1);
    const from = v.tab - (v.tab % TABS);
    for (let k = 0; k < TABS; k++) { const c = v.groups[from + k]?.cat; if (c) o[O.tabs + k] = { real: c.icon, lore: [name(c), ...(from + k === v.tab ? [MARK.lit] : [])] }; }
    const st = g.cat.machines.filter(real), turn = STATIONS * (Math.floor(now / 2) % Math.max(1, Math.ceil(st.length / STATIONS)));
    this.stations = Array.from({ length: STATIONS }, (_, k) => st[turn + k]);
    this.stations.forEach((id, k) => { if (id) o[O.stations + k] = shown(id); });
    this.cells = [];
    this.rows = g.list.slice(v.page * per, (v.page + 1) * per);
    this.rows.forEach((r, k) => {
      const said = textsOf(r, g.cat, (...a) => this.s.say(...a));
      if (Array.isArray(said)) said.forEach(([name, key], i) => { o[O.text + (per > 1 ? k : i)] = text(name, key ? [tr(key)] : [], 1); });
      else o[O.text + k] = { id: "text", plain: true, ...said };
      cellsOf(r, lay).forEach((c, i) => {
        if (!c) return;
        const at = k * n + i;
        if (typeof c[0] === "string") { o[O.cells + at] = { id: c[0] }; return; }
        const ids = c[0].filter(real), id = ids[now % ids.length], [, a, chance, out] = c;
        if (!id) return;
        const small = FLUIDS[id] ? (a ? `${a}mB` : "") : chance !== undefined && chance !== 1 ? percent(chance) : "", red = this.red?.r === r && this.red.list.some((x) => x[0] === c[0] || (r.grid && x[0].join() === c[0].join()));
        const more = [...(chance === undefined || chance === 1 ? [] : [chance === 0 ? tr("NotConsumed") : tr(out ? "ChanceProduction" : "ChanceConsumption", +(chance * 100).toFixed(1))])];
        this.cells[at] = id;
        o[O.cells + at] = shown(id, FLUIDS[id] ? 1 : a || 1, small, more, red ? MARK.miss : "");
      });
      if (r.eu !== undefined && g.cat.machines.includes(this.m.id)) o[O.plus + k] = this.plus(r);
    });
    return o;
  }
  plus(r) {
    const { m, s } = this, p = s.viewers[0];
    if (s.lock) return text(s.say("be.JeiLock"), [], 1);
    if (!p || (m.view && !m.matched)) return text(s.say("be.JeiMove") + MARK.off, [join("§c", tr("MultiblockShapeInvalid"))], 1);
    let sets = 1;
    while (sets < MAX_SETS) { const q = plan(m, r, sets); if (q.missing.length || q.dry.length) break; sets++; }
    const q = plan(m, r, sets, p), line = ([ids, a]) => join("§7- ", FLUIDS[ids[0]] ? `${a} mB ` : `${a}x `, FLUIDS[ids[0]] ? fluidName(ids[0]) : itemLine(ids));
    const lore = [...(!q.room ? [join("§c", tr("be.JeiNoRoom"))] : q.missing.length ? [join("§c", tr("be.JeiMissing")), ...q.missing.map(line)] : [join("§7", tr("be.JeiShift"))]), ...(q.dry.length ? [join("§e", tr("be.JeiNoFluid")), ...q.dry.map(line)] : [])];
    return text(s.say("be.JeiMove") + (q.missing.length || (!q.moves.length && !q.pours.length) ? MARK.off : ""), lore, 1);
  }

  // ---------------------------------------------------------------- what the buttons do
  touch() { this.stale = true; return true; }
  close() { this.open = undefined; this.past = []; this.view = undefined; this.red = undefined; return this.touch(); }
  go(view) { if (this.open) this.past.push([this.open, this.view]); if (this.past.length > 30) this.past.shift(); this.view = view; this.open = "recipes"; this.red = undefined; return this.touch(); }
  /** Shows how something is made, or what it is used for; if there is nothing of the kind the other way, as nothing happens in JEI. */
  look(id, use) {
    const groups = lookUp(id, use);
    if (!groups.length) return false;
    const mine = this.m.id, tab = this.open ? 0 : Math.max(0, groups.findIndex((g) => g.cat.machines.includes(mine)));       // from the machine's own list: its own category first
    return this.go({ id, use, groups, tab, page: 0 });
  }
  /** All recipes of this machine: a click on its arrow, or on the book. */
  all() {
    const groups = grouped(new Map(categoriesOf(this.m.id).map((c) => [c, new Set(recipesOf(c))])));
    if (groups.length) return this.go({ groups, tab: 0, page: 0 });
    return this.look(this.m.id, true) || this.look(this.m.id, false);
  }
  find() { if (this.open) this.past.push([this.open, this.view]); this.open = "search"; return this.touch(); }
  back() { const was = this.past.pop(); if (!was) return this.close(); [this.open, this.view] = was; this.red = undefined; return this.touch(); }
  type(ch) {
    this.query = ch === "<" ? this.query.slice(0, -1) : (this.query + ch).slice(0, 20);
    this.found = this.query ? search(this.query).filter(real) : undefined;
    if (this.query && !this.query.replaceAll("_", "")) this.found = [];
    this.fpage = this.page = 0;
    return this.touch();
  }
  pressFlag(one) { return this.open ? this.close() : one ? this.find() : this.all(); }
  turn(by) { const n = this.pages; this.page = (this.page + by + n) % n; return this.touch(); }
  pressSide(k, shift) { const id = this.list[this.page * this.size + k]; return id ? this.look(id, shift) : false; }
  press(k, c) {
    const by = c.one ? -1 : 1, cycle = (v, n) => (v + by + n) % n;
    if (this.open === "search") {
      const last = Math.max(1, Math.ceil((this.found?.length ?? 0) / FOUND));
      if (k === S.page) { this.fpage = cycle(this.fpage, last); return this.touch(); }
      if (k === S.back) return c.one ? this.back() : false;
      if (k >= S.keys && k < S.found) return this.type(KEYS[2 * (k - S.keys) + (c.one ? 1 : 0)]);
      const id = k >= S.found && this.found?.[this.fpage * FOUND + k - S.found];
      return id ? this.look(id, c.shift) : false;
    }
    const v = this.view, g = this.group, { per } = LAYS[g.cat.lay];
    const tab = (t) => { v.tab = t; v.page = 0; this.red = undefined; return this.touch(); };
    if (k === O.cat) return v.groups.length > 1 && tab(cycle(v.tab, v.groups.length));
    if (k === O.page) { const n = Math.ceil(g.list.length / per); v.page = cycle(v.page, n); this.red = undefined; return n > 1 && this.touch(); }
    if (k === O.back) return c.one ? this.back() : this.find();
    if (k === O.ways) return v.id ? this.look(v.id, !v.use) : false;
    if (k >= O.tabs && k < O.stations) { const t = v.tab - (v.tab % TABS) + k - O.tabs; return !!v.groups[t] && tab(t); }
    if (k >= O.stations && k < O.cells) { const id = this.stations?.[k - O.stations]; return id ? this.look(id, c.shift) : false; }
    if (k >= O.cells && k < O.cells + CELLS) { const id = this.cells?.[k - O.cells]; return id ? this.look(id, c.shift) : false; }
    if (k >= O.plus && k < O.plus + 3) return this.pressPlus(this.rows?.[k - O.plus], c);
    return false;
  }
  pressPlus(r, c) {
    const { m, s } = this;
    if (!r || r.eu === undefined || !this.group.cat.machines.includes(m.id) || (m.view && !m.matched)) return false;
    if (s.lock) { lockRecipe(m, r, c.player); return this.close(); }
    const got = transfer(m, r, c.player, c.shift);
    if (typeof got === "object") { this.red = { r, list: [...got.missing, ...got.dry] }; this.touch(); return false; }
    return this.close();
  }
}
const itemLine = (ids) => (ids.length > 1 ? join(itemName(ids[0]), tr("be.OrOthers", ids.length - 1)) : itemName(ids[0]));
