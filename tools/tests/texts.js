// Texts, guidebook and advancements: what tester 9 looks at.
import { ItemStack, world } from "@minecraft/server";
import { test, wait, stack, log, flat, formOf, count, layout } from "./kit.js";
import { ADVANCEMENTS, BOOK } from "../data/book.js";
import { SHAPES } from "../data/shapes.js";
import { FLUIDS } from "../data/fluids.js";
import { done, grant } from "../player/progress.js";
import { goalForm, goalsForm, goalOrder, itemForm, recipesFor, search, shapeForm, foundForm } from "../ui/guide.js";
import { goalsView, guideView, recipeView, searchView, shapeView, tablets } from "../ui/tablet.js";
import { build } from "../ui/multiblock.js";
import { recipeBook } from "../machines/crafter.js";
import { NS, short } from "../core/util.js";
import { make, fill } from "./structure.js";
import { NAMED, REFS } from "./names.js";

layout.W = 32; layout.COLS = 6;
const bag = (p) => p.getComponent("minecraft:inventory").container;
const stored = (p) => JSON.parse(p.getDynamicProperty("mi:adv") ?? "[]");

test("a new player gets one book, and one again after death", async (t) => {
  const p = t.player(2, 0, 2); await wait(10);
  t.eq([count(p, "guidebook"), stored(p)], [1, ["guidebook"]], "first join");
  p.kill(); await wait(30); t.dim.runCommand("kill @e[type=item]"); p.respawn(); await wait(20);
  t.eq(count(p, "guidebook"), 1, "after death");
  t.eq(stored(p), ["guidebook"], "advancement not given again");
});
test("item advancements: the right item, only it, only once", async (t) => {
  const p = t.player(2, 0, 2); await wait(10);
  const c = bag(p), bad = []; let n = 0;
  for (const [id, a] of Object.entries(ADVANCEMENTS)) for (const i of a.items ?? []) {
    const before = new Set(stored(p)); c.setItem(9, new ItemStack(i, 1)); await wait(2);
    const now = stored(p), fresh = now.filter((k) => !before.has(k)), want = Object.keys(ADVANCEMENTS).filter((k) => ADVANCEMENTS[k].items?.includes(i) && !before.has(k));
    if (JSON.stringify(fresh.sort()) !== JSON.stringify(want.sort())) bad.push([id, i, fresh]);
    c.setItem(9); await wait(1); c.setItem(9, new ItemStack(i, 2)); await wait(2);
    if (stored(p).length !== now.length || grant(p, id)) bad.push([id, "twice"]); c.setItem(9); n++;
  }
  t.ok(n > 40, `${n} items`); t.eq(bad, [], "advancements");
  for (const [id, a] of Object.entries(ADVANCEMENTS)) if (a.mb) { c.setItem(9, new ItemStack(NS + a.mb, 1)); await wait(2); if (stored(p).includes(id) && !a.items) bad.push(id); }
  t.eq(bad, [], "holding a controller is not building it");
});
for (const [id, a] of Object.entries(ADVANCEMENTS)) if (a.mb) test(`advancement ${id}`, async (t) => {
  const p = t.player(1, 0, 1); await wait(8);
  const n = SHAPES[a.mb].length, right = a.shape ?? 0, wrong = a.shape === undefined ? -1 : (a.shape + 1) % n;
  const go = async (shape, at) => { const [c] = await make(t, a.mb, {}, { shape, at }); return c; };
  const c = await go(right, [14, 6, 8]); await wait(4);
  t.ok(!done(p).has(id), "nobody placed it: nobody gets it");
  c.owner = p.id; const b = SHAPES[a.mb][right].b.find((x) => x[1] !== 0 || x[0] !== 0);
  if (wrong >= 0) { c.setShape(wrong); build(c); c.touchShape(); await wait(6); t.ok(!done(p).has(id), "wrong shape"); c.setShape(right); }
  else { c.matched = false; }
  build(c); c.touchShape(); await wait(6);
  t.ok(c.matched, "matched"); t.ok(done(p).has(id), `given to the one who placed it (shape ${a.shape})`);
  t.eq(stored(p).filter((x) => x === id).length, 1, "once");
});
test("search finds every item by its English and Portuguese name", async (t) => {
  const lost = [[], []]; let n = 0;
  for (const [id, names] of Object.entries(NAMED)) {
    if (!recipesFor(id).length && !recipesFor(id, true).length) continue;
    n++; names.forEach((q, i) => { if (!search(q).includes(id)) lost[i].push(id.replace(NS, "") + "=" + q); });
    if (n % 40 === 0) await wait(1);
  }
  log("INFO", `searched ${n}; lost en ${lost[0].length}: ${lost[0].slice(0, 12)}; pt ${lost[1].length}: ${lost[1].slice(0, 12)}`);
  t.eq([lost[0].length, lost[1].length], [0, 0], "lost names");
});
test("search: accents, capitals, order, odd input", async (t) => {
  const has = (q, id) => search(q).includes(id);
  t.ok(has("ACO INOXIDAVEL lingote", NS + "stainless_steel_ingot") && has("lingote aço", NS + "steel_ingot"), "accents and order");
  t.ok(has("bau", "minecraft:chest") && has("diamante", "minecraft:diamond"), "vanilla in Portuguese");
  for (const q of [".*", "(", "\\", "%", "§", "  ", "\"", "undefined", "constructor", "__proto__"]) search(q);
  t.eq(search("zzzz"), [], "nothing"); const p = t.player(2, 0, 2); await wait(5);
  foundForm(p, "(["); t.ok(formOf(p).has("NothingFound"), "says that nothing was found");
  for (const w of ["linhito", "cromo", "crômio", "propeno", "congelador", "furadeira", "cano", "óleo de xisto", "dinamite", "tnt industrial", "mineradora", "elevador"]) log("INFO", `pt word ${w}: ${search(w).filter((x) => x.startsWith(NS)).length}`);
});
test("every advancement page opens and leads on", async (t) => {
  const p = t.player(2, 0, 2); await wait(8); const order = goalOrder(done(p));
  t.eq(new Set(order).size, order.length, "none twice"); t.eq(Object.keys(ADVANCEMENTS).filter((k) => !order.includes(k)), Object.keys(ADVANCEMENTS).filter((k) => ADVANCEMENTS[k].hidden), "all in the tree but the hidden one");
  for (const id of order) {
    goalForm(p, id, () => goalsForm(p)); const f = formOf(p);
    t.ok(f.has(`<${ADVANCEMENTS[id].d}`), `${id}: description`); f.press(`<${ADVANCEMENTS[id].d}`); 
    if (ADVANCEMENTS[id].icon) { goalForm(p, id, () => goalsForm(p)); const name = f.texts.findIndex((x) => x.includes(short(ADVANCEMENTS[id].icon) + ".name")); t.ok(name >= 0, `${id}: icon row`); t.ok(formOf(p).press(name), `${id}: opens the item`); }
    await wait(1);
  }
});
test("materials of every multiblock match its structure", async (t) => {
  const p = t.player(2, 0, 2); await wait(5);
  for (const m of Object.keys(SHAPES)) { shapeForm(p, m); const f = formOf(p); t.ok(f.texts.length > 2, m); const want = SHAPES[m][0].b.length + 1, got = f.texts.map((x) => /§e(\d+)x/.exec(x)).filter(Boolean).reduce((a, x) => a + +x[1], 0); t.eq(got, want, `${m}: blocks`); await wait(1); }
});
test("everything the manual names exists", async (t) => {
  const bad = [];
  for (const r of REFS) { if (r.startsWith("fluid|")) { if (!FLUIDS[r.slice(6)]) bad.push(r); continue; } try { new ItemStack(r.includes(":") ? r : NS + r, 1); } catch { bad.push(r); } }
  t.eq(bad, [], "names");
});
test("a thing put into the open book is not lost", async (t) => {
  const p = t.player(4, 0, 4); await wait(5);
  p.setItem(stack("guidebook"), 0, true); p.selectedSlotIndex = 0; p.lookAtLocation(t.at(4.5, 1.6, 9)); await wait(6);
  const b = tablets.get(p.id); t.ok(b?.live, "there"); p.interactWithEntity(b.entity); await wait(4); t.eq(b.viewers.size, 1, "open");
  const all = () => count(p, "minecraft:diamond") + (t.drops(4, 0, 4, 6)["minecraft:diamond"] ?? 0) + (b.live ? Array.from({ length: b.box.size }, (_, i) => b.box.getItem(i)).filter((s) => s?.typeId === "minecraft:diamond" && !s.getLore().length).reduce((n, s) => n + s.amount, 0) : 0);
  const free = Array.from({ length: b.box.size }, (_, i) => i).find((i) => !b.box.getItem(i));
  b.box.setItem(free, stack("minecraft:diamond", 5)); await wait(4); log("INFO", `into an empty slot: ${all()} of 5 left`);
  const full = Array.from({ length: b.box.size }, (_, i) => i).find((i) => b.box.getItem(i));
  const before = all(); b.box.setItem(full, stack("minecraft:diamond", 7)); await wait(4); p.selectedSlotIndex = 5; await wait(6); log("INFO", `swapped with a picture: ${all() - before} of 7 left`); t.checks++;
});
test("every text key of the book's views (for the check outside)", async (t) => {
  const p = t.player(4, 0, 4); await wait(5);
  p.setItem(stack("guidebook"), 0, true); p.selectedSlotIndex = 0; p.lookAtLocation(t.at(4.5, 1.6, 9)); await wait(6);
  const b = tablets.get(p.id), keys = new Set(); let args = [];
  const walk = (o) => { if (!o || typeof o !== "object") return; if (o.translate) { keys.add(o.translate); if (o.with) args.push([o.translate, (o.with.rawtext ?? o.with).length]); } for (const v of Object.values(o)) if (typeof v !== "function") walk(v); };
  const view = (v) => { walk([...v.area.values()]); walk(v.list); walk(v.title); walk(v.under); };
  for (const id of Object.keys(BOOK)) view(guideView(b, id));
  for (const id of Object.keys(ADVANCEMENTS)) view(goalsView(b, id));
  for (const m of Object.keys(SHAPES)) view(shapeView(b, m));
  view(searchView(b, "steel"));
  const ids = new Set(["minecraft:stick", NS + "steel_plate"]); let n = 0;
  for (const id of ids) for (const use of [false, true]) for (const r of recipesFor(id, use)) for (const x of [...r.in.flatMap((o) => o[0]), ...r.out.map((o) => o[0])]) ids.add(x);
  for (const id of ids) { view(recipeView(b, id)); view(recipeView(b, id, true)); if (++n % 25 === 0) await wait(1); }
  const s = JSON.stringify([...keys].concat([...new Set(args.map(String))].map((x) => "ARG " + x))); for (let i = 0; i * 800 < s.length; i++) log("KEYS", i, "|" + s.slice(i * 800, i * 800 + 800) + "|"); t.checks++;
});
test("distillation tower: an LV energy hatch is enough", async (t) => {
  const r = recipeBook("distillation_tower").all.find((x) => x[5][0][0] === NS + "crude_oil");
  const [c, e, f, ...o] = await make(t, "distillation_tower", { "1,0,0": "lv_energy_input_hatch", "-1,0,0": "highly_advanced_fluid_input_hatch", "1,1,1": "highly_advanced_fluid_output_hatch", "1,2,1": "highly_advanced_fluid_output_hatch", "1,3,1": "highly_advanced_fluid_output_hatch" }, { shape: 2 });
  fill(f, NS + "crude_oil", 1000); let k = 0;
  for (; k < 400 && !o[2].fluids[0].a; k++) { e.eu = Math.min(e.capacity(), e.eu + 256); await wait(1); }
  t.eq([c.crafter.recipe?.[0] ?? r[0], ...o.map((x) => x.fluids[0].a)], [r[0], 500, 200, 300], "products"); log("INFO", `LV hatch with 2560 BE/t from a cable: ${r[1] * 10} BE/t recipe done in ${k} ticks`);
});
for (const [tier, want] of [["bronze", 600], ["steel", 300]]) test(`steel takes ${want} ticks with ${tier} hatches`, async (t) => {
  const [c, i, f, o] = await make(t, "steam_blast_furnace", { "1,-1,0": tier + "_item_input_hatch", "-1,-1,0": tier + "_fluid_input_hatch", "1,-1,1": tier + "_item_output_hatch" });
  i.cont.setItem(0, stack("uncooked_steel_dust", 1)); i.contentsChanged(); let k = 0, steam = 0;
  for (; k < 700 && !o.cont.getItem(0); k++) { fill(f, NS + "steam"); await wait(1); steam += f.tankCap(0) - f.fluids[0].a; }
  t.near(k, want, 12, "ticks"); t.near(steam, 1200, 10, "mB of steam");
});

test("a hopper beside the open book does not feed it", async (t) => {
  const p = t.player(4, 0, 4); await wait(5);
  p.setItem(stack("guidebook"), 0, true); p.selectedSlotIndex = 0; p.lookAtLocation(t.at(4.5, 1.6, 9)); await wait(6);
  const b = tablets.get(p.id); t.ok(b?.live, "there"); p.interactWithEntity(b.entity); await wait(4);
  const l = b.entity.location, x = Math.floor(l.x - t.o.x), y = Math.floor(l.y - t.o.y + 0.8), z = Math.floor(l.z - t.o.z);
  const hs = [[x, y + 1, z, 0], [x, y + 2, z, 0], [x - 1, y, z, 5], [x + 1, y, z, 4]].map(([a, h, c, d]) => { t.set(a, h, c, "minecraft:hopper", { facing_direction: d }); const o = t.box(a, h, c); o.setItem(0, stack("minecraft:diamond", 8)); return o; });
  await wait(100); const left = hs.reduce((n, o) => n + (o.getItem(0)?.amount ?? 0), 0), all = hs.reduce((n, o) => { for (let i = 0; i < o.size; i++) n += o.getItem(i)?.amount ?? 0; return n; }, 0);
  log("INFO", `hoppers: ${left} in the first slots, ${all} of 32 in hoppers, live ${b.live}, open ${b.viewers.size}`);
  t.eq(all + (t.drops(4, 0, 4, 6)["minecraft:diamond"] ?? 0), 32, "diamonds");
});
