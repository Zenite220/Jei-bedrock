// The recipe viewer beside the machine screens: every recipe has its place, the way through the pages, search, and the "+" button.
import { system } from "@minecraft/server";
import { test, wait, stack, log, layout, count, view, shut } from "./kit.js";
import { make, fill } from "./structure.js";
import { SCREENS } from "../data/screens.js";
import { B, TAIL, ITEMS, O, S, KEYS, FOUND, CATS, LAYS, MARK } from "../data/jei.js";
import { RECIPES } from "../data/recipes.js";
import { FLUIDS } from "../data/fluids.js";
import { MACHINES } from "../data/machines.js";
import { SHAPES } from "../data/shapes.js";
import { isShown, SHOWN } from "../core/util.js";
import { recipesOf, cellsOf, plan, categoriesOf, lookUp, savedOf, forget, keyOf, slotOf, ownOf } from "../ui/jei.js";
import { recipesFor } from "../ui/guide.js";

const NS = "modern_industrialization:";
layout.W = 24; layout.COLS = 4;
const kinds = CATS.map((c, i) => ({ i, id: c[0], type: c[1], lo: c[2], hi: c[3], machines: c[4], icon: c[5], name: c[6], lay: c[7], power: c[8], multi: c[9] }));
const cat = (id) => { const c = kinds.find((k) => k.id === id); return categoriesOf(c.machines[0]).find((k) => k.id === id) ?? c; };

// ------------------------------------------------------------------ clicks as the game does them
/** k: a name of the outer slots, a string with a number for a place in the list, or a number within the window. */
const at = (m, k) => slotOf(SCREENS[m.id.slice(NS.length)], typeof k === "number" ? B.over + k : B[k] ?? B.items + +k);
const where = (m, kind, ...args) => { const d = SCREENS[m.id.slice(NS.length)], j = d.spec.findIndex((s) => s[0] === kind && args.every((a, i) => s[i + 1] === a)); if (j < 0) throw new Error(`${m.id} has no ${kind}`); return d.n + d.mod.length + j; };
async function press(m, k, { shift } = {}) {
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
  box.setItem(i, undefined);
  p.dimension.spawnItem(drop, p.getHeadLocation());
  await wait(3);
}
const item = (m, k) => m.screen.box.getItem(at(m, k));
const id = (m, k) => item(m, k)?.typeId;
const lore = (m, k) => JSON.stringify(item(m, k)?.getRawLore() ?? []);
const watch = (m, p) => view(p, m);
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
const ids = Object.keys(SCREENS).filter((i) => i !== "large_tank_hatch");
for (let part = 0; part < 4; part++) test(`the viewer on every machine, part ${part + 1}`, async (t) => {
  const p = t.player(5, 0, 7); let seen = 0;
  for (const name of ids.filter((_, i) => i % 4 === part)) {
    const m = t.put(5, 0, 5, name);
    empty(p); await watch(m, p);
    const box = m.screen.box, d = SCREENS[name], look = () => { const l = []; for (let i = d.n - d.jei; i < B.items; i++) l.push(i === B.flag ? "" : box.getItem(i < 0 ? d.jei + i : slotOf(d, i))?.typeId ?? ""); return l; }, was = look(), cats = categoriesOf(m.id);
    t.ok(box.size <= 256 && box.size === TAIL + B.saved && d.jei + d.saved + d.index <= TAIL, name + ": room for everything");
    const own = ownOf(m.id), j = m.screen.jei;
    if (!own.length) {
      let n = 0; for (let k = 0; k < B.saved + d.saved + d.index; k++) if (box.getItem(slotOf(d, k))) n++;
      t.eq([n, j.all()], [0, false], name + ": no recipes, no viewer"); await shut(m); t.dim.getBlock(t.at(5, 0, 5)).setType("minecraft:air"); await wait(1); continue;
    }
    seen++;
    t.ok(j.list.length > 0 && id(m, "0") && isShown(item(m, "0")) && isShown(box.getItem(slotOf(d, B.names))), `${name}: the first place of the list`);
    for (const i of j.list) for (const g of [...j.waysOf(i, false), ...j.waysOf(i, true)]) if (!g.cat.machines.includes(m.id)) t.ok(false, `${name}: ${i} leads to ${g.cat.id}`);
    for (const i of j.list) if (!j.waysOf(i, false).length && !j.waysOf(i, true).length) t.ok(false, `${name}: ${i} leads nowhere`);
    await press(m, "book");
    t.eq(m.screen.jei.open, "recipes", name + ": opens");
    t.ok(item(m, "flag").nameTag.includes(MARK.open + MARK.recipes), name + ": the flag says so");
    t.eq(m.screen.jei.view.groups.length, own.filter((c) => recipesOf(c).length).length, name + ": its categories");
    t.ok(Array.from({ length: O.text - O.cells }, (_, i) => id(m, O.cells + i)).filter(Boolean).length > 0, name + ": ingredients");
    t.eq(id(m, "0") !== undefined, true, name + ": the list stays");
    await press(m, O.search);
    t.eq(m.screen.jei.open, "search", name + ": search");
    await press(m, S.back);
    t.eq(m.screen.jei.open, "recipes", name + ": back");
    await press(m, O.close);
    t.eq(m.screen.jei.open, undefined, name + ": closes");
    const now = look();
    t.eq(now.map((x, i) => (x === was[i] ? "" : `${i}:${was[i]}>${x}`)).filter(Boolean).filter((x) => !/progress|arrow|_\d+$/.test(x)).join(), "", name + ": everything as before");
    await shut(m);
    const c = t.box(5, 0, 5);
    t.eq([c.size - c.emptySlotsCount, m.home], [0, undefined], name + ": empty after closing");
    t.dim.getBlock(t.at(5, 0, 5)).setType("minecraft:air");
    await wait(1);
  }
});
test("list, pages, tabs, uses", async (t) => {
  const p = t.player(5, 0, 7), m = t.put(5, 0, 5, "assembler");
  empty(p); await watch(m, p);
  const j = m.screen.jei;
  t.ok(j.list.length > 200 && j.pages > 3 && j.list.every((i) => recipesOf(categoriesOf(m.id)[0]).some((r) => r.out.some((o) => o[0] === i))), `only what the machine makes: ${j.list.length}`);
  t.ok(item(m, "number").nameTag.includes(`1/${j.pages}`), "page number");
  const first = id(m, "0");
  await press(m, "next"); t.eq(j.page, 1, "next page"); t.ok(id(m, "0") !== first, "other items");
  await press(m, "prev"); await press(m, "prev"); t.eq(j.page, j.pages - 1, "from the first back to the last");
  await press(m, "next"); t.eq(id(m, "0"), first, "and forward again");
  await press(m, "0");
  t.eq([j.open, j.view.id, j.view.use], ["recipes", j.list[0], false], "a click shows how it is made");
  t.ok(j.group.list.every((r) => r.out.some((o) => o[0] === j.list[0])), "only recipes that make it");
  t.eq([id(m, O.stations) !== undefined, id(m, O.stations + 1)], [true, undefined], "no other machine stands beside it");
  const back = j.view.id, strange = [...Array(O.text - O.cells).keys()].find((k) => j.cells[k] && !j.waysOf(j.cells[k], false).length);
  if (strange !== undefined) { await press(m, O.cells + strange); t.eq(j.view.id, back, "an ingredient this machine does not make leads nowhere"); }
  await press(m, O.close);
  const both = j.list.findIndex((i) => j.waysOf(i, true).length), one = j.list.findIndex((i) => !j.waysOf(i, true).length);
  j.look(j.list[one], false); await wait(2); t.eq(!!item(m, O.ways), false, "no switch to uses that are not there"); await press(m, O.close);
  j.look(j.list[both], false); await wait(2); await press(m, O.ways); t.eq(j.view.use, true, "its uses, in this machine");
  t.ok(j.view.groups.every((g) => g.cat.machines.includes(m.id)), "nothing of others");
  await press(m, O.back); t.eq(j.view.use, false, "back"); await press(m, O.close);
  j.page = Math.floor(both / ITEMS); j.touch(); await wait(2);
  await press(m, String(both % ITEMS), { shift: true }); t.eq([j.open, j.view.use], ["recipes", true], "the other mouse button shows the uses");
  await press(m, O.close); await shut(m);
  // several categories
  const c = t.put(9, 0, 5, "electric_compressor"); await watch(c, p); const v = c.screen.jei;
  await press(c, "book");
  const g = v.group.list.length, per = LAYS[v.group.cat.lay].per;
  t.ok(item(c, O.page).nameTag.includes(`1/${Math.ceil(g / per)}`), "pages of the category");
  await press(c, O.page_next); t.eq(v.view.page, 1, "next"); await press(c, O.page_prev); await press(c, O.page_prev); t.eq(v.view.page, Math.ceil(g / per) - 1, "round");
  await press(c, O.cat_next); t.eq([v.view.tab, v.view.page], [1, 0], "next category");
  await press(c, O.tabs + 2); t.eq(v.view.tab, 2, "a tab");
  t.ok(lore(c, O.tabs + 2).includes(MARK.lit) && !lore(c, O.tabs).includes(MARK.lit), "it is lit");
  t.ok(/^§r[\d.k]+ BE\/t$/.test(item(c, O.text).nameTag) && /\d sec"/.test(lore(c, O.text)), "energy and time " + item(c, O.text).nameTag + lore(c, O.text));
  await press(c, O.close);
  await press2(c, "progress"); t.eq([v.open, v.view.id], ["recipes", undefined], "a click on the arrow shows all recipes");
  show(c, "jei_compressor"); await press(c, O.close);
  // the page belongs to the machine
  await press(c, "next"); await shut(c); await watch(c, p); t.eq(c.screen.jei.page, 1, "the page is remembered"); await shut(c);
  await watch(m, p); t.eq(m.screen.jei.page, 0, "another machine begins at its first");
  // what makes nothing shows what it burns
  await shut(m); const n = t.put(1, 0, 5, "mv_diesel_generator"); await watch(n, p);
  t.ok(n.screen.jei.list.includes(NS + "diesel") && n.screen.jei.list.every((i) => FLUIDS[i]), "fuels: " + n.screen.jei.list.length);
  await press(n, "0"); t.eq([n.screen.jei.open, n.screen.jei.group.cat.id], ["recipes", "fluid_fuels"], "a fuel");
});
async function press2(m, kind) { const i = where(m, kind), box = m.screen.box, p = [...m.viewers.values()][0], s = box.getItem(i); box.setItem(i, undefined); p.dimension.spawnItem(s, p.getHeadLocation()); await wait(3); }
test("the text field: every item can be found by its words, every page says what it holds", async (t) => {
  const p = t.player(5, 0, 7), m = t.put(5, 0, 5, "electric_macerator");
  empty(p); await watch(m, p); await wait(40);
  const j = m.screen.jei, d = SCREENS.electric_macerator, box = m.screen.box, words = (i) => { const s = box.getItem(slotOf(d, i)); return s ? `${s.nameTag}\n${s.getLore().join("\n")}` : undefined; };
  for (let k = 0; k < ITEMS; k++) { const w = words(B.names + k); t.ok(w && w.length < 400 && !/undefined/.test(w), `words of place ${k}`); }
  for (let q = 0; q < j.pages; q++) {
    const w = words(B.saved + d.saved + q);
    t.ok(w, "page " + q);
    t.eq([w.includes(MARK.ahead), w.includes(MARK.behind)], [q > j.page, q < j.page], `page ${q}: on which side`);
    for (const i of j.list.slice(q * ITEMS, (q + 1) * ITEMS)) t.ok(w.includes(i.split(":")[1].split("_").at(-1).slice(0, 3)) || w.length > 500, `${i} on page ${q}`);
  }
  t.ok(j.pages > 2, "pages"); t.eq(words(B.saved + d.saved + j.pages), undefined, "no page too many");
  const i = slotOf(d, B.saved + d.saved + 1), had = box.getItem(i); box.setItem(i, undefined); p.dimension.spawnItem(had, p.getHeadLocation()); await wait(4);
  t.eq(j.page, 1, "a page can be pressed"); await wait(30);
  t.eq([words(B.saved + d.saved).includes(MARK.behind), words(B.saved + d.saved + 2).includes(MARK.ahead)], [true, true], "the sides follow");
  show(m, "jei_page6");
});
test("search with letters", async (t) => {
  const p = t.player(5, 0, 7), m = t.put(5, 0, 5, "electric_compressor");
  empty(p); await watch(m, p);
  const j = m.screen.jei, key = (c) => press(m, S.keys + KEYS.indexOf(c));
  await press(m, "keys"); t.eq(j.open, "search", "opens");
  for (const c of "plate") await key(c);
  t.eq(j.query, "plate", "typed"); t.ok(item(m, S.query).nameTag.includes("plate_"), "shown");
  t.ok(j.found.length > 10 && id(m, S.found).includes("plate"), `${j.found.length} found: ${id(m, S.found)}`);
  show(m, "jei_search");
  await key("<"); t.eq(j.query, "plat", "one letter back");
  await press(m, S.page_next); t.eq(j.fpage, 1, "next page");
  const hit = id(m, S.found + 1);
  await press(m, S.found + 1); t.eq([j.open, j.view.id], ["recipes", hit], "a find leads to its recipes");
  await press(m, O.back); t.eq(j.open, "search", "back to the search");
  for (let i = 0; i < 6; i++) await key("<");
  t.eq([j.query, j.found], ["", undefined], "nothing typed");
  for (const c of "qxqx") j.type(c);
  await wait(2); t.eq(j.found.length, 0, "nothing found"); show(m, "jei_empty");
  await press(m, S.close); t.eq(j.open, undefined, "closed");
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
test("+ in creative mode needs nothing in the inventory", async (t) => {
  const p = t.player(5, 0, 7, "Creative"), m = t.put(5, 0, 5, "chemical_reactor"); empty(p); await watch(m, p);
  const r = recipesOf(categoriesOf(m.id)[0]).find((x) => x.in.some((o) => !FLUIDS[o[0][0]]) && x.in.some((o) => FLUIDS[o[0][0]] && o[1] % 1000));
  let k = await goTo(m, r); t.ok(!item(m, k).nameTag.includes(MARK.off), "white");
  await press(m, k); t.eq([m.screen.jei.open, total(p)], [undefined, 0], "closes, nothing left over in the inventory");
  for (const [l, n] of r.in) t.eq(FLUIDS[l[0]] ? m.fluids.filter((x) => l.includes(x.f)).reduce((a, x) => a + x.a, 0) : m.counts.reduce((a, c, i) => a + (l.includes(m.types[i]) ? c : 0), 0), n, l[0]);
  for (let i = 0; i < m.n; i++) { const q = m.cont.getItem(i); t.eq([q?.typeId ?? "", q?.amount ?? 0], [m.types[i] || "", m.counts[i]], `slot ${i}`); }
  m.eu = m.capacity(); for (let i = 0; i < 40 && !m.crafter.recipe; i++) await wait(1); t.eq(m.crafter.recipe?.[0], r.id, "the machine makes it");
  // as many as fit, and then there is no more room
  const n = t.put(1, 0, 1, "assembler"), q = t.player(1, 0, 3, "Creative"); empty(q); await watch(n, q);
  const a = recipesOf(categoriesOf(n.id)[0]).find((x) => x.in.length >= 3 && x.in.every((o) => !FLUIDS[o[0][0]] && o[1] <= 8 && o[2] === undefined)); k = await goTo(n, a); await press(n, k, { shift: true });
  t.ok(n.counts.reduce((x, y) => x + y, 0) > 3 * a.in.reduce((x, o) => x + o[1], 0), "shift: many sets " + n.counts); t.eq(total(q), 0, "nothing in the inventory");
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
  m.cont.setItem(0, stack("minecraft:gold_ingot", 5));
  empty(p); await watch(m, p);
  await press(m, "book");
  t.block ? t.dim.runCommand(`setblock ${Object.values(t.at(5, 0, 5)).map(Math.floor).join(" ")} air destroy`) : 0;
  await wait(6);
  const drops = t.dim.getEntities({ type: "minecraft:item", location: t.at(5, 0, 5), maxDistance: 5 }).map((e) => e.getComponent("minecraft:item").itemStack);
  t.eq(drops.filter((s) => isShown(s)).length, 0, "no picture lies about");
  t.eq(drops.filter((s) => s.typeId === "minecraft:gold_ingot").reduce((a, s) => a + s.amount, 0) + count(p, "minecraft:gold_ingot"), 5, "the gold is there");
});
test("saved recipes", async (t) => {
  const p = t.player(5, 0, 7), m = t.put(5, 0, 5, "assembler");
  empty(p); await watch(m, p);
  const PLACES = SCREENS.assembler.saved, j = m.screen.jei, list = recipesOf(categoriesOf(m.id)[0]), keys = () => savedOf(p);
  t.ok(!item(m, "saved_title") && !item(m, "saved"), "nothing shows at first");
  const r = list.find((x) => x.in.length >= 4 && x.in.every((o) => !FLUIDS[o[0][0]] && o[0].length === 1 && o[1] <= 16 && o[2] === undefined)), save = async (x) => { const k = (await goTo(m, x)) - O.plus + O.save; await press(m, k); return k; };
  const k = await save(r);
  t.eq(keys(), [keyOf(j.group.cat, r)], "saved");
  t.ok(item(m, k).nameTag.includes(MARK.lit), "the button takes it away now");
  t.eq(id(m, "saved"), id(m, B.saved - B.over), "stands in the list"); t.ok(item(m, "saved").typeId.includes(r.out[0][0].split(":")[1]) && isShown(item(m, "saved")), "with what it makes: " + id(m, "saved"));
  t.ok(item(m, "saved_title").nameTag, "with a title");
  show(m, "jei_saved");
  // a click there: the usual window, with the +
  await press(m, O.close); await press(m, "saved");
  t.ok(j.open === "recipes" && j.view.id === r.out[0][0] && j.rows.some((x) => x.id === r.id), "a click opens it");
  const at_ = j.rows.findIndex((x) => x.id === r.id);
  t.ok(item(m, O.plus + at_).nameTag.includes(MARK.off), "+ is there, gray");
  t.ok(item(m, O.save + at_).nameTag.includes(MARK.lit), "and Remove");
  r.in.forEach(([[i], n]) => give(p, stack(i, n)));
  await press(m, O.close); await press(m, "saved"); await press(m, O.plus + at_);
  t.eq([j.open, total(p)], [undefined, 0], "+ moves the items in");
  // kept with the player: another machine, and after they were away
  await shut(m); forget(p.id);
  const w = t.put(1, 0, 5, "electric_wiremill"); await watch(w, p); t.ok(!item(w, "saved") && !item(w, "saved_title"), "not in a machine that does not make it"); await shut(w);
  const n = t.put(9, 0, 5, "assembler"); await watch(n, p);
  t.ok(item(n, "saved"), "in every machine of the kind");
  await press(n, "saved");
  t.ok(n.screen.jei.open === "recipes" && item(n, O.plus + at_), "opens there too");
  await press(n, O.save + at_);
  t.eq([keys().length, !!item(n, "saved"), !!item(n, "saved_title")], [0, false, false], "removed");
  t.ok(!item(n, O.save + at_).nameTag.includes(MARK.lit), "can be saved again");
  await shut(n); await watch(m, p);
  // another player has a list of their own
  const q = t.player(5, 0, 8); await save(list[0]);
  t.eq([savedOf(p).length, savedOf(q).length], [1, 0], "each player has their own");
  // pages
  for (const x of list.slice(1, PLACES + 3)) await save(x);
  t.eq([savedOf(p).length, new Set(savedOf(p)).size], [PLACES + 3, PLACES + 3], "all saved");
  t.eq(m.screen.jei.spages, 2, "two pages"); t.ok(lore(m, "saved_title").includes("1/2"), "the number");
  const first = id(m, "saved");
  await press(m, "saved_next"); t.eq([m.screen.jei.spage, Array.from({ length: PLACES }, (_, i) => item(m, B.saved - B.over + i)).filter(Boolean).length], [1, 3], "the rest"); show(m, "jei_saved2");
  await press(m, "saved_next"); t.eq([m.screen.jei.spage, id(m, "saved")], [0, first], "round");
});
test("every recipe can be saved and found again", async (t) => {
  const p = t.player(5, 0, 7), m = t.put(5, 0, 5, "electric_macerator"); empty(p); await watch(m, p);
  const j = m.screen.jei; let n = 0;
  for (const c of kinds) {
    const cats = c.type ? [categoriesOf(c.machines[0]).find((k) => k.id === c.id)] : (lookUp(c.id === "fluid_fuels" ? NS + "diesel" : NS + (c.id === "multiblock" ? "coke_oven" : "uranium_fuel_rod"), c.id !== "multiblock")).map((g) => g.cat).filter((k) => k.id === c.id);
    const list = cats[0] ? recipesOf(cats[0]) : [];
    t.eq(new Set(list.map((r) => r.id)).size, list.length, c.id + ": ids differ");
    for (const r of list.filter((_, i) => i % 7 === 0)) { j.close(); j.showSaved([cats[0], r]); n++; if (!j.group.list.slice(j.view.page * LAYS[c.lay].per, (j.view.page + 1) * LAYS[c.lay].per).some((x) => x.id === r.id) || j.group.cat !== cats[0]) t.ok(false, c.id + " " + r.id); if (n % 40 === 0) await wait(1); }
  }
  t.ok(n > 400, n + " recipes");
  j.close();
});
test("other pages for the pictures", async (t) => {
  const shots = [["assembler", "electronic_circuit", false], ["distillation_tower", "crude_oil", true], ["nuclear_reactor", "uranium_fuel_rod", true], ["bronze_furnace", "bronze_ingot", false], ["steel_mixer", "bronze_dust", false], ["mv_diesel_generator", "diesel", true], ["electric_compressor", "iron_plate", false]];
  const p = t.player(5, 0, 7);
  for (const [n, [name, i, use]] of shots.entries()) {
    const m = t.put(5, 0, 5, name);
    empty(p); await watch(m, p);
    show(m, `closed${n}`);
    const j = m.screen.jei;
    t.ok(j.look(NS + i, use), i);
    for (let tab = 0; tab < j.view.groups.length && tab < 12; tab++) { j.view.tab = tab; j.view.page = 0; j.touch(); await wait(1); show(m, `open${n}_${j.group.cat.id}`); if (/interaction/.test(j.group.cat.id)) for (let q = 1; q < j.group.list.length; q++) { j.view.page = q; j.touch(); await wait(1); show(m, `open${n}_${j.group.cat.id}${q}`); } }
    await shut(m);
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
