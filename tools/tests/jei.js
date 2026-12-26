// The recipe viewer beside the machine screens: every recipe has its place, the way through the pages, search, and the "+" button.
import { system } from "@minecraft/server";
import { test, wait, stack, log, layout, count } from "./kit.js";
import { make, fill } from "./structure.js";
import { SCREENS } from "../data/screens.js";
import { O, S, KEYS, FOUND, CATS, LAYS, MARK } from "../data/jei.js";
import { RECIPES } from "../data/recipes.js";
import { FLUIDS } from "../data/fluids.js";
import { MACHINES } from "../data/machines.js";
import { SHAPES } from "../data/shapes.js";
import { isShown, SHOWN } from "../core/util.js";
import { recipesOf, cellsOf, plan, categoriesOf, lookUp } from "../ui/jei.js";
import { recipesFor } from "../ui/guide.js";
import { openScreen } from "../ui/screen.js";

const NS = "modern_industrialization:";
layout.W = 24; layout.COLS = 4;
const kinds = CATS.map((c, i) => ({ i, id: c[0], type: c[1], lo: c[2], hi: c[3], machines: c[4], icon: c[5], name: c[6], lay: c[7], power: c[8], multi: c[9] }));
const cat = (id) => { const c = kinds.find((k) => k.id === id); return categoriesOf(c.machines[0]).find((k) => k.id === id) ?? c; };

// ------------------------------------------------------------------ clicks as the game does them
const at = (m, k) => (k === "flag" ? where(m, "jflag") : k === "page" ? where(m, "jpage") : typeof k === "string" ? where(m, "jitem", +k) : SCREENS[m.id.slice(NS.length)].jei[1][k]);
const where = (m, kind, ...args) => { const d = SCREENS[m.id.slice(NS.length)], j = d.spec.findIndex((s) => s[0] === kind && args.every((a, i) => s[i + 1] === a)); if (j < 0) throw new Error(`${m.id} has no ${kind}`); return d.n + d.mod.length + j; };
async function press(m, k, { one, shift } = {}) {
  const i = at(m, k), box = m.screen.box, had = box.getItem(i), [id, p] = [...m.viewers][0];
  if (!had) throw new Error("nothing in slot " + i);
  if (shift) {
    const pointer = { item: had, clear() { pointer.item = undefined; } };
    m.viewers.set(id, new Proxy(p, { get(o, q) { if (q === "getComponent") return (n) => (n === "minecraft:cursor_inventory" ? pointer : o.getComponent(n)); const v = o[q]; return typeof v === "function" ? v.bind(o) : v; } }));
    box.setItem(i, undefined);
    await wait(3);
    if (m.viewers.has(id)) m.viewers.set(id, p);
    return;
  }
  const drop = had.clone();
  if (one) { drop.amount = 1; const rest = had.clone(); rest.amount--; box.setItem(i, rest); } else box.setItem(i, undefined);
  p.dimension.spawnItem(drop, p.getHeadLocation());
  await wait(3);
}
const item = (m, k) => m.screen.box.getItem(at(m, k));
const id = (m, k) => item(m, k)?.typeId;
const lore = (m, k) => JSON.stringify(item(m, k)?.getRawLore() ?? []);
const watch = async (m, p) => { m.viewers.set(p.id, p); openScreen(m); await wait(2); };
const show = (m, name) => { const c = m.screen.box, l = []; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); l.push(s ? [s.typeId, s.amount, s.nameTag ?? "", s.getRawLore()] : 0); } const text = JSON.stringify([m.id.slice(NS.length), l]); for (let i = 0; i * 700 < text.length; i++) log("SHOT", name, i, "|" + text.slice(i * 700, i * 700 + 700) + "|"); };
const give = (p, ...items) => { const c = p.getComponent("minecraft:inventory").container; for (const s of items) c.addItem(s); };
const total = (p) => { const c = p.getComponent("minecraft:inventory").container; let n = 0; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s && s.typeId !== NS + "guidebook") n += s.amount; } return n; };
/** Everything but the guidebook every player starts with. */
const empty = (p) => p.getComponent("minecraft:inventory").container.clearAll();

test("every recipe is in one category and has a slot for everything", async (t) => {
  let n = 0;
  const all = {};
  for (const c of kinds) {
    const real = categoriesOf(c.machines[0]).find((k) => k.id === c.id), list = real ? recipesOf(real) : [];
    if (c.type && !/^(crafting|electric_(furnace|macerator|unpacker|wiremill)|steel_(cutting_machine|furnace|macerator))$/.test(c.id)) t.ok(list.length, c.id + " has recipes");
    for (const r of list) {
      n++;
      (all[c.type] ??= new Set()).add(r);
      const cells = cellsOf(r, c.lay), lay = LAYS[c.lay];
      if (cells.length !== lay.n) t.eq(cells.length, lay.n, r.id);
      const want = r.type === "crafting" ? (r.grid ? r.grid.join("").replaceAll(" ", "").length : r.in.reduce((a, o) => a + o[1], 0)) + 1 : r.in.length + r.out.length, got = cells.filter(Boolean).length;
      if (got !== want) t.eq(got, want, `${r.id}: slots`);
    }
  }
  for (const [type, l] of Object.entries(RECIPES)) t.eq(all[type]?.size, l.length, `${type}: all recipes are shown`);
  t.ok(n > 2000, n + " recipes");
});
test("fuels, multiblocks and the reactor have their pages", async (t) => {
  t.eq(lookUp(NS + "diesel", true).some((g) => g.cat.id === "fluid_fuels"), true, "diesel is a fuel");
  for (const m of Object.keys(SHAPES)) { const g = lookUp(NS + m, false).find((x) => x.cat.id === "multiblock"); t.ok(g && g.list[0].in.length <= 11 && g.list[0].in.length > 0, `${m}: ${g?.list[0].in.length} materials`); }
  const u = lookUp(NS + "uranium_fuel_rod", true), nu = u.find((g) => g.cat.id === "neutron_interaction"), th = u.find((g) => g.cat.id === "thermal_interaction");
  t.eq([nu?.list.length, th?.list.length], [4, 2], "a fuel rod has four pages of neutrons and two of heat");
  t.ok(lookUp(NS + "electric_macerator", true).some((g) => g.cat.id === "bronze_macerator" && g.list.length > 50), "the uses of a machine are its recipes");
});
const ids = Object.keys(SCREENS).filter((i) => SCREENS[i].jei && i !== "large_tank_hatch");
for (let part = 0; part < 4; part++) test(`the viewer on every machine, part ${part + 1}`, async (t) => {
  const p = t.player(5, 0, 7);
  for (const name of ids.filter((_, i) => i % 4 === part)) {
    const m = t.put(5, 0, 5, name);
    empty(p); await watch(m, p);
    const before = m.screen.box, look = () => { const l = []; for (let i = SCREENS[name].n; i < before.size; i++) l.push(before.getItem(i)?.typeId ?? ""); return l; }, was = look();
    const size = SCREENS[name].jei[0], cats = categoriesOf(m.id);
    if (size) t.ok(id(m, "0") && isShown(item(m, "0")), name + ": first item of the list");
    await press(m, "flag");
    t.eq(m.screen.jei.open, "recipes", name + ": opens");
    t.ok(item(m, "flag").nameTag.includes(MARK.open + MARK.recipes), name + ": the flag says so");
    if (cats.length) t.eq(m.screen.jei.view.groups.length, cats.filter((c) => recipesOf(c).length).length, name + ": its categories");
    t.ok(id(m, O.cells) || id(m, O.cells + 9), name + ": ingredients");
    await press(m, O.back, {});
    t.eq(m.screen.jei.open, "search", name + ": search");
    await press(m, O.back, { one: true });
    t.eq(m.screen.jei.open, "recipes", name + ": back");
    await press(m, "flag");
    t.eq(m.screen.jei.open, undefined, name + ": closes");
    const now = look();
    t.eq(now.map((x, i) => (x === was[i] ? "" : `${i}:${was[i]}>${x}`)).filter(Boolean).filter((x) => !/progress|arrow|_\d+$/.test(x)).join(), "", name + ": everything as before");
    m.viewers.clear();
    await wait(3);
    let left = 0; for (let i = 0; i < before.size; i++) if (before.getItem(i)) left++;
    t.eq(left, 0, name + ": empty after closing");
    t.dim.getBlock(t.at(5, 0, 5)).setType("minecraft:air");
    await wait(1);
  }
});
test("list, pages, tabs, uses", async (t) => {
  const p = t.player(5, 0, 7), m = t.put(5, 0, 5, "electric_compressor");
  empty(p); await watch(m, p);
  const j = m.screen.jei;
  t.ok(j.list.length > 40 && j.pages > 1, `${j.list.length} products`);
  t.ok(item(m, "page").nameTag.includes(`1/${j.pages}`), "page number");
  const first = id(m, "0");
  await press(m, "page"); t.eq(j.page, 1, "next page"); t.ok(id(m, "0") !== first, "other items");
  await press(m, "page", { one: true }); await press(m, "page", { one: true }); t.eq(j.page, j.pages - 1, "from the first back to the last");
  await press(m, "page"); t.eq(id(m, "0"), first, "and forward again");
  await press(m, "0");
  t.eq([j.open, j.view.id, j.view.use], ["recipes", first, false], "a click shows how it is made");
  t.ok(j.group.cat.machines.includes(m.id), "in this machine first");
  t.ok(j.group.list.every((r) => r.out.some((o) => o[0] === first)), "only recipes that make it");
  await press(m, O.ways); t.eq(j.view.use, true, "its uses");
  await press(m, O.back, { one: true }); t.eq(j.view.use, false, "back");
  await press(m, "flag");
  await press(m, "0", { shift: true }); t.eq([j.open, j.view.use], ["recipes", true], "the other mouse button shows the uses");
  await press(m, "flag");
  await press(m, "flag");
  const g = j.group.list.length, per = LAYS[j.group.cat.lay].per;
  t.ok(item(m, O.page).nameTag.includes(`1/${Math.ceil(g / per)}`), "pages of the category");
  await press(m, O.page); t.eq(j.view.page, 1, "next"); await press(m, O.page, { one: true }); await press(m, O.page, { one: true }); t.eq(j.view.page, Math.ceil(g / per) - 1, "round");
  await press(m, O.cat); t.eq([j.view.tab, j.view.page], [1, 0], "next category");
  await press(m, O.tabs + 2); t.eq(j.view.tab, 2, "a tab");
  t.ok(lore(m, O.tabs + 2).includes(MARK.lit) && !lore(m, O.tabs).includes(MARK.lit), "it is lit");
  t.ok(/^§r[\d.k]+ BE\/t$/.test(item(m, O.text).nameTag) && /\d sec"/.test(lore(m, O.text)), "energy and time " + item(m, O.text).nameTag + lore(m, O.text));
  const made = id(m, O.cells);
  await press(m, O.cells); t.eq(j.view.id, made, "an ingredient leads to its recipes");
  await press(m, "flag");
  // the arrow of the machine
  await press2(m, "progress"); t.eq([j.open, j.view.id], ["recipes", undefined], "a click on the arrow shows all recipes");
  show(m, "jei_compressor");
});
async function press2(m, kind) { const i = where(m, kind), box = m.screen.box, p = [...m.viewers.values()][0], s = box.getItem(i); box.setItem(i, undefined); p.dimension.spawnItem(s, p.getHeadLocation()); await wait(3); }
test("search", async (t) => {
  const p = t.player(5, 0, 7), m = t.put(5, 0, 5, "electric_macerator");
  empty(p); await watch(m, p);
  const j = m.screen.jei, key = async (c) => { const k = KEYS.indexOf(c); await press(m, S.keys + (k >> 1), { one: k % 2 === 1 }); };
  await press(m, "flag", { one: true }); t.eq(j.open, "search", "opens");
  for (const c of "titanium") await key(c);
  t.eq(j.query, "titanium", "typed"); t.ok(item(m, S.query).nameTag.includes("titanium_"), "shown");
  t.ok(j.found.length > 10 && id(m, S.found).includes("titanium"), `${j.found.length} found: ${id(m, S.found)}`);
  show(m, "jei_search");
  await key("<"); t.eq(j.query, "titaniu", "one letter back");
  await press(m, S.page); t.eq(j.fpage, 1, "next page");
  const hit = id(m, S.found + 1);
  await press(m, S.found + 1); t.eq([j.open, j.view.id], ["recipes", hit], "a find leads to its recipes");
  await press(m, O.back, { one: true }); t.eq(j.open, "search", "back to the search");
  await press(m, "flag");
  t.ok(id(m, "0").includes("titaniu"), "the list beside the machine follows the search");
  await press(m, "flag", { one: true });
  for (let i = 0; i < 8; i++) await key("<");
  t.eq([j.query, j.found], ["", undefined], "nothing typed");
  await press(m, "flag"); t.ok(!id(m, "0").includes("titaniu"), "all again");
  for (const c of "qxqx") j.type(c);
  await wait(2); t.eq(j.list.length, 0, "nothing found"); show(m, "jei_empty");
});

// ------------------------------------------------------------------ the "+" button
/** Opens the recipe on the machine and says which "+" belongs to it. */
async function goTo(m, r) {
  const j = m.screen.jei;
  if (j.open) { j.close(); await wait(2); }
  j.all();
  const tab = j.view.groups.findIndex((g) => g.list.includes(r));
  j.view.tab = tab;
  const at_ = j.group.list.indexOf(r), per = LAYS[j.group.cat.lay].per;
  j.view.page = Math.floor(at_ / per);
  j.touch();
  await wait(2);
  return O.plus + (at_ % per);
}
const one = (type, test_) => recipesOf(kinds.length && categoriesOf(NS + type).at(-1)).find(test_);
test("+ in a machine", async (t) => {
  const p = t.player(5, 0, 7), m = t.put(5, 0, 5, "assembler");
  empty(p); await watch(m, p);
  const j = m.screen.jei, list = j.m && recipesOf(categoriesOf(m.id)[0]);
  const r = list.find((x) => x.in.length >= 4 && x.in.every((o) => !FLUIDS[o[0][0]] && o[0].length === 1 && o[1] <= 16 && o[2] === undefined));
  let k = await goTo(m, r);
  show(m, "jei_assembler");
  t.ok(item(m, k).nameTag.includes(MARK.off) && lore(m, k).includes("JeiMissing"), "gray without items " + lore(m, k));
  await press(m, k);
  t.eq(j.open, "recipes", "stays open");
  t.ok(lore(m, O.cells).includes(MARK.miss), "what is missing is red");
  show(m, "jei_missing");
  r.in.forEach(([[i], n]) => give(p, stack(i, n)));
  give(p, stack("minecraft:dirt", 7));
  k = await goTo(m, r);
  t.ok(!item(m, k).nameTag.includes(MARK.off), "white with items");
  await press(m, k);
  t.eq(j.open, undefined, "closes");
  t.eq(total(p), 7, "only the ingredients have left the inventory");
  for (const [[i], n] of r.in) { let have = 0; m.types.forEach((x, q) => { if (x === i) have += m.counts[q]; }); t.eq(have, n, i); }
  for (let i = 0; i < m.n; i++) { const s = m.cont.getItem(i); t.eq([s?.typeId ?? "", s?.amount ?? 0], [m.types[i] || "", m.counts[i]], `slot ${i} and the machine's data agree`); }
  // as many as possible
  r.in.forEach(([[i], n]) => give(p, stack(i, n), stack(i, n), stack(i, n)));
  give(p, stack(r.in[0][0][0], 1));
  k = await goTo(m, r);
  await press(m, k, { shift: true });
  t.eq(total(p), 8, "shift: three more sets, the odd one stays");
  t.eq(m.counts.reduce((a, b) => a + b, 0), 4 * r.in.reduce((a, o) => a + o[1], 0), "four sets inside");
  m.eu = m.capacity();
  for (let i = 0; i < 40 && !m.crafter.recipe; i++) await wait(1);
  t.eq(m.crafter.recipe?.[0], r.id, "the machine makes it");
});
test("+ with fluids, kept ingredients, occupied slots and locks", async (t) => {
  const p = t.player(5, 0, 7), m = t.put(5, 0, 5, "chemical_reactor");
  empty(p); await watch(m, p);
  const r = recipesOf(categoriesOf(m.id)[0]).find((x) => x.in.some((o) => FLUIDS[o[0][0]] && FLUIDS[o[0][0]].b && o[1] <= 1000) && x.in.some((o) => !FLUIDS[o[0][0]]) && x.in.filter((o) => FLUIDS[o[0][0]]).length === 1);
  const f = r.in.find((o) => FLUIDS[o[0][0]]), solid = r.in.filter((o) => !FLUIDS[o[0][0]]);
  solid.forEach(([l, n]) => give(p, stack(l[0], n)));
  let k = await goTo(m, r);
  t.ok(lore(m, k).includes("JeiNoFluid"), "the fluid is not carried");
  await press(m, k);
  t.eq(m.counts.reduce((a, b) => a + b, 0), solid.reduce((a, o) => a + o[1], 0), "the items go in all the same");
  give(p, stack(FLUIDS[f[0][0]].b));
  k = await goTo(m, r);
  await press(m, k);
  t.eq([m.fluids.reduce((a, x) => a + (x.f === f[0][0] ? x.a : 0), 0), count(p, "minecraft:bucket")], [1000, 1], "the bucket is emptied into the tank");
  // a slot locked to something else is not used
  const q = t.put(1, 0, 1, "electric_macerator"), w = t.player(1, 0, 3);
  empty(w); await watch(q, w);
  const cob = recipesOf(categoriesOf(q.id)[0]).find((x) => x.in[0][0].includes("minecraft:cobblestone")) ?? recipesOf(categoriesOf(q.id)[0])[0], raw = cob.in[0][0][0];
  give(w, stack(raw, 64));
  q.lockItem(0, "minecraft:dirt");
  k = await goTo(q, cob);
  t.ok(lore(q, k).includes("JeiNoRoom"), "no room " + lore(q, k));
  await press(q, k); t.eq([q.counts[0], count(w, raw)], [0, 64], "nothing moves");
  q.lockItem(0, undefined);
  k = await goTo(q, cob); await press(q, k, { shift: true });
  t.eq([q.counts[0] + count(w, raw), q.counts[0] % cob.in[0][1]], [64, 0], "whole sets, nothing lost");
  // an ingredient that is not used up goes in once
  const kept = Object.keys(RECIPES).flatMap((ty) => RECIPES[ty].map((x) => [ty, x])).find(([ty, x]) => x[3].some((o) => o[2] === 0) && MACHINES[ty]);
  if (kept) {
    const o = t.put(9, 0, 1, kept[0]), v = t.player(9, 0, 3); await watch(o, v);
    const x = recipesOf(categoriesOf(o.id)[0]).find((y) => y.id === kept[1][0]);
    x.in.forEach(([l, n]) => { if (!FLUIDS[l[0]]) give(v, stack(l[0], n), stack(l[0], n)); });
    k = await goTo(o, x); await press(o, k, { shift: true });
    x.in.forEach(([l, n, c]) => { if (!FLUIDS[l[0]] && c === 0) t.eq(count(v, l[0]), n, "the second one stays in the inventory"); });
  }
});
test("+ while slots are being locked", async (t) => {
  const p = t.player(5, 0, 7), m = t.put(5, 0, 5, "assembler");
  empty(p); await watch(m, p);
  const r = recipesOf(categoriesOf(m.id)[0]).find((x) => x.in.length >= 3 && x.in.every((o) => !FLUIDS[o[0][0]]));
  m.screen.lock = true;
  const k = await goTo(m, r);
  t.ok(!lore(m, k).includes("JeiMissing"), "needs no items");
  await press(m, k);
  for (const [l] of r.in) t.ok(l.some((i) => m.locks.includes ? m.locks.includes(i) : Object.values(m.locks).includes(i)), "locked: " + l[0]);
  t.ok(Object.values(m.locks).includes(r.out[0][0]), "the output too");
  t.eq(Array.from({ length: m.n }, (_, i) => m.locks[i] === undefined).filter(Boolean).length, 0, "every other slot is locked to nothing");
  t.eq(m.counts.reduce((a, b) => a + b, 0), 0, "no items");
});
test("+ in a multiblock fills the hatches", async (t) => {
  const p = t.player(1, 0, 14), [m, hs] = await make(t, "electric_blast_furnace", { "1,0,0": "advanced_item_input_hatch", "-1,0,0": "mv_energy_input_hatch", "1,0,2": "advanced_item_output_hatch" }, { at: [10, 1, 4] });
  empty(p); await watch(m, p);
  const k0 = m.matched;
  t.eq(k0, true, "formed");
  const c = categoriesOf(m.id).at(-1), r = categoriesOf(m.id).flatMap((x) => recipesOf(x)).find((x) => x.in.length === 1 && x.in[0][1] <= 2 && !FLUIDS[x.in[0][0][0]]);
  give(p, stack(r.in[0][0][0], 5));
  const k = await goTo(m, r);
  show(m, "jei_ebf");
  const before = m.view.counts.slice(0, m.view.ni).reduce((a, b) => a + b, 0);
  await press(m, k);
  await wait(2); m.view.scan();
  t.eq([m.view.counts.slice(0, m.view.ni).reduce((a, b) => a + b, 0) - before, total(p)], [r.in[0][1], 5 - r.in[0][1]], "in a hatch " + c.id);
});
test("breaking the machine while recipes are open drops only what is real", async (t) => {
  const p = t.player(5, 0, 7), m = t.put(5, 0, 5, "assembler");
  t.box(5, 0, 5).setItem(0, stack("minecraft:gold_ingot", 5));
  empty(p); await watch(m, p);
  await press(m, "flag");
  t.block ? t.dim.runCommand(`setblock ${Object.values(t.at(5, 0, 5)).map(Math.floor).join(" ")} air destroy`) : 0;
  await wait(6);
  const drops = t.dim.getEntities({ type: "minecraft:item", location: t.at(5, 0, 5), maxDistance: 5 }).map((e) => e.getComponent("minecraft:item").itemStack);
  t.eq(drops.filter((s) => isShown(s)).length, 0, "no picture lies about");
  t.eq(drops.filter((s) => s.typeId === "minecraft:gold_ingot").reduce((a, s) => a + s.amount, 0), 5, "the gold is there");
});
test("other pages for the pictures", async (t) => {
  const shots = [["assembler", "electric_quarry", false], ["distillation_tower", "crude_oil", true], ["nuclear_reactor", "uranium_fuel_rod", true], ["bronze_furnace", "bronze_ingot", false], ["steel_mixer", "bronze_dust", false], ["electric_macerator", "diesel", true], ["electric_macerator", "iron_plate", false]];
  const p = t.player(5, 0, 7);
  for (const [n, [name, i, use]] of shots.entries()) {
    const m = t.put(5, 0, 5, name);
    empty(p); await watch(m, p);
    show(m, `closed${n}`);
    const j = m.screen.jei;
    t.ok(j.look(NS + i, use), i);
    for (let tab = 0; tab < j.view.groups.length && tab < 12; tab++) { j.view.tab = tab; j.view.page = 0; j.touch(); await wait(1); show(m, `open${n}_${j.group.cat.id}`); if (/interaction/.test(j.group.cat.id)) for (let q = 1; q < j.group.list.length; q++) { j.view.page = q; j.touch(); await wait(1); show(m, `open${n}_${j.group.cat.id}${q}`); } }
    m.viewers.clear(); await wait(3);
    t.dim.getBlock(t.at(5, 0, 5)).setType("minecraft:air"); await wait(1);
  }
});
test("time for one tick", async (t) => {
  const p = t.player(5, 0, 7), m = t.put(5, 0, 5, "electric_macerator");
  const a = Date.now(); lookUp("minecraft:iron_ingot", true); recipesOf(categoriesOf(m.id)[0]); const b = Date.now();
  empty(p); await watch(m, p);
  let c = Date.now(); for (let i = 0; i < 200; i++) m.screen.poll(); const idle = (Date.now() - c) / 200;
  m.screen.jei.all(); await wait(1);
  c = Date.now(); for (let i = 0; i < 200; i++) m.screen.poll(); const busy = (Date.now() - c) / 200;
  c = Date.now(); for (let i = 0; i < 20; i++) { m.screen.jei.touch(); m.screen.draw(); } const fresh = (Date.now() - c) / 20;
  log("TIME", `first ${b - a} ms, closed ${idle} ms, open ${busy} ms, a new page ${fresh} ms`);
  t.ok(idle < 1 && busy < 1 && fresh < 12, "quick enough");
});
