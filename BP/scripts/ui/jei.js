// The recipe viewer beside the machine screens, as JEI in Java, but only for the machine itself: what it makes, its recipes, search and the "+" button.
// tools/jei_layout.py says which slot is what; they lie behind those of the machine.
import { ItemStack, ItemTypes, system } from "@minecraft/server";
import { B, TAIL, OVER, ITEMS, PAGES, O, S, KEYS, FOUND, MARK, KINDS, CATS, LAYS } from "../data/jei.js";
import { FLUIDS } from "../data/fluids.js";
import { RECIPES } from "../data/recipes.js";
import { SHAPES } from "../data/shapes.js";
import { NAMES } from "../data/book.js";
import { PT, WORDS } from "../data/names.js";
import { NUCLEAR, NUCLEAR_ITEMS, NUCLEAR_FLUIDS } from "../data/nuclear.js";
import { NS, tr, join, give, energy, fluidName, itemName, inventoryOf, isCreative, isShown, maxStack, BE, UI } from "../core/util.js";
import { fillList, P_IN, P_OUT } from "../machines/machine.js";
import { containerOf } from "../player/containers.js";
import { fold, recipesFor, search, materials } from "./guide.js";

const TABS = 5, STATIONS = 4, CELLS = O.text - O.cells, ROWS = O.save - O.plus, MAX_SETS = 64;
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
/** And what else it can do: the fuels of a generator, what happens in the reactor. Nothing but these shows beside its screen. */
export const ownOf = (id) => kinds.filter((c) => c.machines.includes(id));

/** The list beside the screen: what the machine makes, or burns if it makes nothing. */
const lists = new Map();
function madeBy(id) {
  if (!lists.has(id)) {
    const out = new Set();
    for (const c of ownOf(id)) for (const r of recipesOf(c)) if (r.out.length) for (const o of r.out) out.add(o[0]); else out.add(faceOf(r));
    lists.set(id, [...out].filter(real).slice(0, ITEMS * PAGES));
  }
  return lists.get(id);
}
// ---- the words the text field compares with. The client does that alone, so they have to be there as text, in small letters
const english = (id) => NAMES[id] ?? id.split(":")[1].replaceAll("_", " "), big = (t) => t.charAt(0).toUpperCase() + t.slice(1);
function wordsOf(id, lang) {
  const en = english(id).toLowerCase();
  if (lang === "en") return [en];
  if (lang !== "pt") return [en, WORDS[id] ?? ""];
  const pt = PT[id] ?? "", plain = fold(pt);
  return [pt, plain === pt ? "" : plain, en].filter(Boolean);
}
const LINE = 200;
/** What does not change is only made once: the items of the list, their words, and the words of whole pages. */
const kept = new Map();
const keep = (key, f) => { let v = kept.get(key); if (v === undefined) kept.set(key, (v = f())); return v; };
const wordsBeside = (id, lang) => keep(`w|${lang}|${id}`, () => [...new Set(wordsOf(id, lang).flatMap((w) => [w, big(w)])), english(id)].join("|").slice(0, 240));
const languageOf = (lang) => (lang === "en" || lang === "pt" ? lang : "");       // all others share their words
const pageWords = (l, name, p, lang) => keep(`p|${lang}|${name}|${p}`, () => indexStack(l.slice(p * ITEMS, (p + 1) * ITEMS), lang, ""));
/** Works all that out little by little after the start, so that the first player who opens a machine does not wait for it. */
export function* warmUp() {
  build(); yield;
  for (const c of kinds) if (c.type) { recipesOf(c); yield; }
  for (const id of new Set(kinds.flatMap((c) => c.machines))) {
    if (!id.startsWith(NS)) continue;
    const l = madeBy(id); yield;
    for (const lang of ["en", "pt"]) for (let p = 0; p * ITEMS < l.length; p++) {
      for (const i of l.slice(p * ITEMS, (p + 1) * ITEMS)) wordsBeside(i, lang);
      yield;
      pageWords(l, id, p, lang); yield;
    }
  }
}
/** One item that holds the words of a whole page. */
function indexStack(ids, lang, mark) {
  const s = new ItemStack(UI + "text", 1), lines = [""];
  for (const w of ids.flatMap((id) => wordsOf(id, lang))) { if (lines[lines.length - 1].length + w.length > LINE) lines.push(""); lines[lines.length - 1] += w + "|"; }
  s.nameTag = "§r" + mark;
  s.setLore(lines.slice(0, 100));
  return s;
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
  const out = { moves: [], pours: [], missing: [], dry: [], room: true }, plenty = !!player && isCreative(player);
  // in creative mode whatever is not in the inventory comes out of nowhere, as everything does there
  if (plenty) for (const [l] of r.in) { const id = !FLUIDS[l[0]] && l.find((x) => bag.some((p) => p.id === x) || slots.some((s) => s.id === x) || real(x)); if (id && real(id)) bag.push({ i: -1, s: new ItemStack(id, 1), id, n: 1e6 }); }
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
    for (const p of bag) { const b = left > 0 && p.i >= 0 && containerOf(p.s); if (b && b.fluid === f && b.amount) left -= b.amount * p.n; }
    if (plenty && left > 0 && fillList(tanks, f, left, true) >= left) left = 0;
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
  (m.view ?? m).scan();                           // what somebody has put in within this tick
  let sets = 1;
  while (sets < MAX_SETS && !plan(m, r, sets).missing.length && !plan(m, r, sets).dry.length) sets++;        // what it already holds
  let p = plan(m, r, sets, player);
  if (p.missing.length) return p;
  if (many) for (let lo = sets, hi = MAX_SETS; lo < hi;) { const mid = (lo + hi + 1) >> 1, q = plan(m, r, mid, player); if (q.missing.length || (q.dry.length && !p.dry.length)) hi = mid - 1; else { lo = mid; p = q; } }
  if (!p.moves.length && !p.pours.length) return p.dry.length ? p : "done";
  const box = inventoryOf(player);
  for (const [from, to, n] of p.moves) {
    const { h, i } = to, gift = from.i < 0, s = gift ? from.s : box.getItem(from.i), have = h.counts[i];
    if (!gift && (!s || s.typeId !== from.id || s.amount < n)) continue;
    if (have) h.slots[i].amount = have + n;
    else { const part = s.clone(); part.amount = n; h.cont.setItem(i, part); if (h.screen?.ghosts) delete h.screen.ghosts[i]; }
    h.types[i] = from.id; h.counts[i] = have + n; h.changes++;
    if (gift) continue;
    if (s.amount === n) box.setItem(from.i, undefined); else { s.amount -= n; box.setItem(from.i, s); }
  }
  for (const [f, n] of p.pours) { const left = n - pour(m, player, f, n); if (left > 0 && isCreative(player)) fillList(tanksOf(m), f, left, false); }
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

const NAMELESS = "§8§9";                                  // on a slot that has something, but nothing to read (ui_layout.py)
// ------------------------------------------------------------------ saved recipes, as the bookmarks of JEI. They belong to the player
const PROP = "mi:jei_saved", MOST = 240, saves = new Map(), ids = new Map();
export const keyOf = (cat, r) => `${cat.id}|${r.id}`;
/** The keys of a player's saved recipes, in the order they were saved. */
export function savedOf(player) {
  let l = saves.get(player.id);
  if (!l) { try { l = JSON.parse(player.getDynamicProperty(PROP) ?? "[]"); } catch { l = []; } saves.set(player.id, l); }
  return l;
}
/** Saves a recipe, or takes it off the list. */
function toggleSaved(player, key) {
  const l = savedOf(player), i = l.indexOf(key);
  if (i < 0 && l.length >= MOST) return false;
  if (i < 0) l.push(key); else l.splice(i, 1);
  player.setDynamicProperty(PROP, JSON.stringify(l));
  return true;
}
/** key -> [category, recipe], or undefined if this version has no such recipe. */
function byKey(key) {
  const i = key.indexOf("|"), cat = byName[key.slice(0, i)];
  if (!cat) return undefined;
  if (!ids.has(cat)) ids.set(cat, new Map(recipesOf(cat).map((r) => [r.id, r])));
  const r = ids.get(cat).get(key.slice(i + 1));
  return r && [cat, r];
}
/** What stands for a recipe in the list: what it makes, else what goes in. */
const faceOf = (r) => r.out[0]?.[0] ?? r.in[0][0].find(real);

// ------------------------------------------------------------------ the viewer of one screen
const text = (name, lore = []) => ({ id: "text", name, lore, plain: true });
/** An item or fluid in a list or a recipe. The first line below its name stands small on the slot. */
function shown(id, amount = 1, small = "", more = [], mark = "") {
  const lore = small || more.length ? [small && small + MARK.small, ...more] : [];
  if (FLUIDS[id]) return { id: "fluid_" + id.split(":")[1], lore: [...lore, ...(mark ? [mark] : [])] };
  const max = maxStack(id);
  if (amount > max && !small) lore[0] = `x${amount}${MARK.small}`;
  return { real: id, n: Math.min(amount, max), lore: [...lore, ...(mark ? [mark] : [])] };
}

const last = new Map();                                     // player -> the page of the list they saw last, as JEI keeps it
export const forget = (id) => { last.delete(id); saves.delete(id); };
/** Where the slots of the viewer lie in the container of machine d: the first ones at its end, the same for all machines, before them the pages, counted down, and the saved recipes behind the machine's own. */
export const slotOf = (d, i) => (i < B.saved ? TAIL + i : i < B.saved + d.saved ? d.jei + i - B.saved : TAIL - 1 - (i - B.saved - d.saved));
export class Viewer {
  /** jei: the slot of the container behind the machine's own. saved, index: how many saved recipes a page has, and how many pages of the list say what they hold. */
  constructor(screen, d) {
    this.s = screen;
    const { jei: first, saved, index } = d;
    this.size = screen.box.size - first;                     // the entity has as many slots as the largest screen; an item can land in any of them
    this.at = Array.from({ length: this.size }, (_, i) => slotOf(d, i));
    this.places = saved;
    this.told = index;
    this.index = B.saved + saved;                            // the slot where the words of the pages begin
    const was = last.get(screen.by?.id);
    this.own = ownOf(this.m.id);                              // its categories; without any there is no viewer
    this.page = was?.machine === this.m.id ? was.page : 0;                              // of the list
    this.query = "";
    this.found = undefined;                                  // ids the query finds
    this.fpage = 0;
    this.open = undefined;                                   // "recipes" or "search"
    this.view = undefined;                                   // {id, use, groups, tab, page}
    this.spage = 0;                                          // of the saved recipes
    this.saved = [];                                         // those that show: [category, recipe]
    this.past = [];
    this.red = undefined;                                    // {r, ids}: what was missing when "+" was pressed
    this.stale = true;
    this.keys = [];                                          // what lies in the slots
    this.now = [];
    this.todo = 0;                                           // pages whose words are not there yet
  }
  get m() { return this.s.src ?? this.s.m; }
  get list() { return madeBy(this.m.id); }
  get pages() { return Math.max(1, Math.ceil(this.list.length / ITEMS)); }
  get lang() { return languageOf((this.s.locale ?? "en").slice(0, 2)); }

  /** Fills the slots if something has changed. Alternatives take turns every second. */
  draw() {
    if (!this.own.length) return;
    const now = Math.floor(system.currentTick / 20), owner = this.s.viewers[0];
    if (owner && this.owner !== owner.id) { this.owner = owner.id; this.stale = true; }        // several players at one machine see the list of the first
    if (this.stale || (this.open && this.beat !== now)) {
      if (this.stale) { this.drawList(); this.drawSaved(owner); }
      this.beat = now;
      this.stale = false;
      const over = !this.open ? [] : this.open === "search" ? this.makeSearch() : this.makeRecipes(now);
      this.put(B.flag, this.flag());
      for (let k = 0; k < OVER; k++) this.put(B.over + k, over[k]);
    }
    if (this.todo) this.drawWords();
  }
  /** same: the item never changes and may be used again. */
  put(i, d, same) {
    const key = d && `${d.real ?? d.id}|${d.n ?? 1}|${d.name ?? ""}|${d.lore?.length ? JSON.stringify(d.lore) : ""}`;
    if (key === this.keys[i]) return;
    this.set(i, d && (same ? keep("s|" + key, () => this.s.stackOf(d)) : this.s.stackOf(d)), key);
  }
  set(i, stack, key) {
    this.s.box.setItem(this.at[i], stack);
    this.keys[i] = key;
    this.now[i] = stack && [stack.typeId, stack.amount];
  }
  drawList() {
    const l = this.list, { s } = this;
    this.page = Math.min(this.page, this.pages - 1);
    for (const p of s.viewers) last.set(p.id, { page: this.page, machine: this.m.id });
    this.put(B.number, text(`${this.page + 1}/${this.pages}`));
    this.put(B.book, text(s.say("be.JeiRecipes")));
    this.put(B.keys, text(s.say("be.JeiSearch")));
    for (let k = 0; k < ITEMS; k++) {
      const id = l[this.page * ITEMS + k];
      this.put(B.items + k, id && shown(id), true);
      this.put(B.names + k, text(id ? wordsBeside(id, this.lang) : NAMELESS), true);     // never empty: buttons without a slot of their own stand on these
    }
    this.todo = Math.min(this.pages, this.told);
  }
  drawSaved(owner) {
    const l = owner ? savedOf(owner).map(byKey).filter((x) => x && this.own.includes(x[0])) : [], n = this.places, pages = Math.max(1, Math.ceil(l.length / n));
    this.spage = Math.min(this.spage, pages - 1);
    this.spages = pages;
    this.saved = l.slice(this.spage * n, (this.spage + 1) * n);
    this.put(B.saved_title, l.length ? text(this.s.say("be.JeiSaved"), pages > 1 ? [`${this.spage + 1}/${pages}`, MARK.ahead] : []) : undefined);
    for (let k = 0; k < n; k++) { const [cat, r] = this.saved[k] ?? []; this.put(B.saved + k, r && shown(faceOf(r), 1, "", [join("§7", { translate: cat.name })])); }
  }
  /** The words of two pages each tick: nobody types that early, and so the screen opens at once. */
  drawWords() {
    const l = this.list, { lang } = this;
    this.wordsFor = lang;
    for (let n = 0; n < 2 && this.todo;) {
      const p = Math.min(this.pages, this.told) - this.todo--, side = p === this.page ? "" : p < this.page ? MARK.behind : MARK.ahead, key = `${this.wordsFor}${p}${side}`;
      if (this.keys[this.index + p] === key) continue;
      const s = pageWords(l, this.m.id, p, lang);
      s.nameTag = "§r" + side;
      this.set(this.index + p, s, key);
      n++;
    }
  }
  /** Which buttons have lost their item, and what else has been put in. */
  hits(foreign, from = 0, step = 1, strict = false) {
    const out = [], { box } = this.s;
    for (let i = from; i < this.size; i += step) {
      const s = box.getItem(this.at[i]), want = this.now[i];
      if (want ? s && s.typeId === want[0] && s.amount === want[1] && !(strict && !isShown(s)) : !s) continue;
      if (s && !isShown(s)) { foreign.push(s); box.setItem(this.at[i], undefined); if (!want) continue; }
      this.set(i, undefined, undefined);
      this.stale = true;
      if (want) out.push(i);
    }
    return out;
  }
  flag() {
    const base = this.s.say("be.JeiRecipes");
    if (!this.open) return { id: "text", name: base };
    const lay = this.open === "recipes" ? LAYS[this.lay()].mark : "";
    return { id: "text", name: base + MARK.open + MARK[this.open] + lay };
  }
  makeSearch() {
    const o = [], l = this.found ?? [], last = Math.max(0, Math.ceil(l.length / FOUND) - 1);
    this.fpage = Math.min(this.fpage, last);
    o[S.query] = text(this.query + "_");
    o[S.page] = text(`${this.fpage + 1}/${last + 1}`);
    for (let k = 0; k < FOUND; k++) { const id = l[this.fpage * FOUND + k]; if (id) o[S.found + k] = shown(id); }
    return o;
  }
  get group() { return this.view.groups[this.view.tab]; }
  lay() { const g = this.group, r = g.list[this.view.page * LAYS[g.cat.lay].per]; return r?.lay ?? g.cat.lay; }
  makeRecipes(now) {
    const o = [], v = this.view, g = this.group, lay = this.lay(), { per, n } = LAYS[lay], last = Math.ceil(g.list.length / per) - 1, name = (c) => ({ translate: c.name });
    o[O.cat] = text(" ", [name(g.cat)]);
    o[O.page] = text(`${v.page + 1}/${last + 1}`);
    if (v.id && (v.both ??= this.waysOf(v.id, !v.use).length > 0)) o[O.ways] = text(this.s.say(v.use ? "be.JeiUses" : "be.JeiRecipes") + (v.use ? MARK.lit : ""));
    const from = v.tab - (v.tab % TABS);
    for (let k = 0; k < TABS; k++) { const c = v.groups[from + k]?.cat; if (c) o[O.tabs + k] = { real: c.icon, lore: [name(c), ...(from + k === v.tab ? [MARK.lit] : [])] }; }
    const st = [this.m.id], turn = STATIONS * (Math.floor(now / 2) % Math.max(1, Math.ceil(st.length / STATIONS)));
    this.stations = Array.from({ length: STATIONS }, (_, k) => st[turn + k]);
    this.stations.forEach((id, k) => { if (id) o[O.stations + k] = shown(id); });
    this.cells = [];
    this.rows = g.list.slice(v.page * per, (v.page + 1) * per);
    const kept_ = this.s.viewers[0] ? savedOf(this.s.viewers[0]) : [];
    this.rows.forEach((r, k) => {
      o[O.save + k] = text(" " + (kept_.includes(keyOf(g.cat, r)) ? MARK.lit : ""));
      const said = textsOf(r, g.cat, (...a) => this.s.say(...a));
      if (Array.isArray(said)) said.forEach(([name, key], i) => { o[O.text + (per > 1 ? k : i)] = text(name, key ? [tr(key)] : []); });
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
    if (s.lock) return text(s.say("be.JeiLock"));
    if (!p || (m.view && !m.matched)) return text(s.say("be.JeiMove") + MARK.off, [join("§c", tr("MultiblockShapeInvalid"))]);
    let sets = 1;
    while (sets < MAX_SETS) { const q = plan(m, r, sets); if (q.missing.length || q.dry.length) break; sets++; }
    const q = plan(m, r, sets, p), line = ([ids, a]) => join("§7- ", FLUIDS[ids[0]] ? `${a} mB ` : `${a}x `, FLUIDS[ids[0]] ? fluidName(ids[0]) : itemLine(ids));
    const lore = [...(!q.room ? [join("§c", tr("be.JeiNoRoom"))] : q.missing.length ? [join("§c", tr("be.JeiMissing")), ...q.missing.map(line)] : [join("§7", tr("be.JeiShift"))]), ...(q.dry.length ? [join("§e", tr("be.JeiNoFluid")), ...q.dry.map(line)] : [])];
    return text(s.say("be.JeiMove") + (q.missing.length || (!q.moves.length && !q.pours.length) ? MARK.off : ""), lore);
  }

  // ---------------------------------------------------------------- what the buttons do
  touch() { this.stale = true; return true; }
  close() { this.open = undefined; this.past = []; this.view = undefined; this.red = undefined; return this.touch(); }
  go(view) { if (this.open) this.past.push([this.open, this.view]); if (this.past.length > 30) this.past.shift(); this.view = view; this.open = "recipes"; this.red = undefined; return this.touch(); }
  /** lookUp for this machine alone. */
  waysOf(id, use) { return lookUp(id, use).filter((g) => this.own.includes(g.cat)); }
  /** Shows how something is made, or what it is used for; if there is nothing of the kind the other way, as nothing happens in JEI. */
  look(id, use) {
    const groups = this.waysOf(id, use);
    if (!groups.length) return false;
    return this.go({ id, use, groups, tab: 0, page: 0 });
  }
  /** All recipes of this machine: a click on its arrow, or on the book. */
  all() {
    const groups = grouped(new Map(this.own.map((c) => [c, new Set(recipesOf(c))])));
    return groups.length ? this.go({ groups, tab: 0, page: 0 }) : false;
  }
  /** A saved recipe opens the window a click on its item in the list opens, on the page where it stands. */
  showSaved([cat, r]) {
    const id = faceOf(r), use = !r.out.length, groups = this.waysOf(id, use), tab = groups.findIndex((g) => g.cat === cat), at = tab < 0 ? -1 : groups[tab].list.findIndex((x) => x.id === r.id);
    if (at < 0) return this.go({ groups: [{ cat, list: [r] }], tab: 0, page: 0 });
    return this.go({ id, use, groups, tab, page: Math.floor(at / LAYS[cat.lay].per) });
  }
  find() { if (this.open) this.past.push([this.open, this.view]); this.open = "search"; return this.touch(); }
  back() { const was = this.past.pop(); if (!was) return this.close(); [this.open, this.view] = was; this.red = undefined; return this.touch(); }
  type(ch) {
    this.query = ch === "<" ? this.query.slice(0, -1) : (this.query + ch).slice(0, 20);
    this.found = this.query ? this.list.filter(((l) => (i) => l.has(i))(new Set(search(this.query)))) : undefined;
    if (this.query && !this.query.replaceAll("_", "")) this.found = [];
    this.fpage = 0;
    return this.touch();
  }
  turn(by) { const n = this.pages; this.page = (this.page + by + n) % n; return this.touch(); }
  /** Slot i was pressed. */
  press(i, c) {
    if (i === B.prev || i === B.next) return this.turn(i === B.next ? 1 : -1);
    if (i === B.saved_prev || i === B.saved_next) { this.spage = (this.spage + (i === B.saved_next ? 1 : -1) + this.spages) % this.spages; return this.touch(); }
    if ((i >= B.over && i < B.over + OVER) || (i >= B.names && i < B.names + ITEMS)) return this.pressOver(i - B.over, c);
    if (i >= this.index) { this.page = i - this.index; return this.touch(); }
    if (i >= B.saved) { const s = this.saved[i - B.saved]; return s ? this.showSaved(s) : false; }
    if (i >= B.items && i < B.items + ITEMS) { const id = this.list[this.page * ITEMS + i - B.items]; return id ? this.look(id, c.shift) || this.look(id, !c.shift) : false; }
    if (i === B.book) return this.all();
    if (i === B.keys) return this.open === "search" ? this.close() : this.find();
    return false;
  }
  pressOver(k, c) {
    const cycle = (v, n, by) => (v + by + n) % n, ways = (o, name) => (k === o[name + "_prev"] ? -1 : k === o[name + "_next"] ? 1 : 0);
    if (!this.open) return false;
    if (this.open === "search") {
      const by = ways(S, "page");
      if (by) { this.fpage = cycle(this.fpage, Math.max(1, Math.ceil((this.found?.length ?? 0) / FOUND)), by); return this.touch(); }
      if (k === S.back) return this.back();
      if (k === S.close) return this.close();
      if (k >= S.keys && k < S.keys + KEYS.length) return this.type(KEYS[k - S.keys]);
      const id = k >= S.found && k < S.found + FOUND && this.found?.[this.fpage * FOUND + k - S.found];
      return id ? this.look(id, c.shift) || this.look(id, !c.shift) : false;
    }
    const v = this.view, g = this.group, { per } = LAYS[g.cat.lay];
    const tab = (t) => { v.tab = t; v.page = 0; this.red = undefined; return this.touch(); };
    const cat = ways(O, "cat"), page = ways(O, "page");
    if (cat) return tab(cycle(v.tab, v.groups.length, cat));
    if (page) { v.page = cycle(v.page, Math.ceil(g.list.length / per), page); this.red = undefined; return this.touch(); }
    if (k === O.back) return this.back();
    if (k === O.search) return this.find();
    if (k === O.close) return this.close();
    if (k === O.ways) return v.id ? this.look(v.id, !v.use) : false;
    if (k >= O.tabs && k < O.stations) { const t = v.tab - (v.tab % TABS) + k - O.tabs; return !!v.groups[t] && tab(t); }
    if (k >= O.stations && k < O.cells) { const id = this.stations?.[k - O.stations]; return id ? this.look(id, c.shift) : false; }
    if (k >= O.cells && k < O.cells + CELLS) { const id = this.cells?.[k - O.cells]; return id ? this.look(id, c.shift) : false; }
    if (k >= O.save && k < O.save + ROWS) { const r = this.rows?.[k - O.save]; return r && toggleSaved(c.player, keyOf(g.cat, r)) ? this.touch() : false; }
    if (k >= O.plus && k < O.plus + ROWS) return this.pressPlus(this.rows?.[k - O.plus], c);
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
