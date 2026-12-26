// The recipe viewer, the search, the multiblock pages and the advancements. Logs one form of every kind for tools/preview_guide.py.
import { test, wait, stack, log, flat, formOf } from "./kit.js";
import { ADVANCEMENTS } from "../data/book.js";
import { AT, COLS, ROWS } from "../data/panels.js";
import { SHAPES } from "../data/shapes.js";
import { FLUIDS } from "../data/fluids.js";
import { foundForm, goalForm, goalOrder, goalsForm, itemForm, layout, recipesFor, search, searchForm, shapeForm } from "../ui/guide.js";
import { machineForm, pipeForm, slotsForm } from "../ui/forms.js";
import { gearForm, hammerForm } from "../ui/gear.js";
import { iconOf, open } from "../ui/panel.js";
import { done, grant } from "../player/progress.js";
import { NS } from "../core/util.js";

const at = (n, i = 0) => AT["recipes." + n] + i;
test("every recipe has its place, its slots and its text", async (t) => {
  await wait(2);
  const ids = new Set(["minecraft:stick"]), all = new Set();
  for (const id of ids) for (const use of [false, true]) for (const r of recipesFor(id, use)) { all.add(r); for (const x of [...r.in.flatMap((o) => o[0]), ...r.out.map((o) => o[0])]) ids.add(x); }
  t.ok(all.size > 3000 && ids.size > 1400, `${all.size} recipes, ${ids.size} items`);
  let n = 0;
  for (const r of all) {
    const l = layout(r), taken = new Set();
    for (const [x, y] of [...l.cells, l.bar]) { t.ok(x >= 0 && x < COLS && y >= 0 && y < l.rows && !taken.has(x + 9 * y), `${r.id}: slot ${x} ${y} of ${l.rows}`); taken.add(x + 9 * y); }
    t.ok(l.cells.filter((c) => c[2]).length >= r.in.length + r.out.length - (r.type === "crafting" ? r.in.length : 0) && l.rows <= ROWS && flat(l.text).includes("> "), `${r.id}: complete`);
    log("TEXT", `|${JSON.stringify([r.id, l.rows, l.text])}|`);
    if (++n % 400 === 0) await wait(1);
  }
  t.eq([...ids].filter((id) => iconOf(id).endsWith("/unknown")), [], "every item and fluid has a picture");
});
test("pages of items: tabs, uses, turning pages, slots, back", async (t) => {
  const p = t.player(2, 0, 2); await wait(5);
  let n = 0;
  for (const id of ["steel_plate", "steam", "tin_ingot", "forge_hammer", "iron_dust", "lubricant", "electric_blast_furnace", "guidebook", "diesel"].map((x) => NS + x).concat("minecraft:diamond", "minecraft:iron_ingot", "minecraft:bedrock")) for (const use of [false, true]) {
    itemForm(p, id, use); let f = formOf(p); t.eq(f.kind, "recipes", id);
    for (let tab = 0; f.texts[at("tabs", tab)] && tab < 9; tab++) {
      itemForm(p, id, use, tab); f = formOf(p);
      for (let k = 0; ; k++) { n++; if (!f.texts[at("next")]) break; f = f.press(at("next")); t.ok(k < 200, "ends"); }
      if (n % 20 === 0) await wait(1);
    }
  }
  t.ok(n > 60, `${n} pages`);
  itemForm(p, NS + "steel_plate"); let f = formOf(p); t.ok(f.title.includes("steel_plate") && f.has("MadeBy") && f.has("UsedFor") && f.texts.slice(0, 81).some((x) => x.includes("steel_ingot")), "steel plate");
  f = f.press("steel_ingot"); t.ok(f.title.includes("steel_ingot"), "a slot leads on"); f = f.press(at("tools", 0)); t.ok(f.title.includes("steel_plate"), "back");
  f = f.press("UsedFor"); t.ok(f.icons[at("tabs", 0)] && f.texts.slice(0, 81).some((x) => x.includes("steel_plate")), "uses");
  const last = f.texts.slice(at("tabs"), at("tabs", 9)).filter(Boolean).length - 1; if (last > 0) { const g = f.press(at("tabs", last)); t.ok(g.title !== f.title, "another machine"); }
  itemForm(p, NS + "electric_blast_furnace"); f = formOf(p).press("BuildList"); t.ok(f.kind === "list" && f.has("cupronickel_coil") && f.icons.some((x) => x?.includes("multiblock_")), "blocks of the multiblock");
  f = f.press("cupronickel_coil"); t.eq(f.kind, "recipes", "and how to make them");
});
test("search and multiblocks", async (t) => {
  const p = t.player(2, 0, 2); await wait(5);
  let left = 0; searchForm(p, () => { left++; }); t.eq(open.get(p.id).kind, "ask", "a line to type"); open.get(p.id).answer("  "); t.eq(left, 1, "nothing typed: back");
  searchForm(p); open.get(p.id).answer("steel"); let f = formOf(p); t.ok(f.kind === "list" && f.title.includes("(1/") && f.texts.filter((x) => x.includes("steel")).length >= 40, "list");
  f = f.press("PageNext"); t.ok(f.title.includes("(2/"), "more"); f = f.press(f.texts.findIndex((x) => x.includes("<item") || x.includes("<tile"))); t.eq(f.kind, "recipes", "recipes of a hit");
  foundForm(p, "zzqq"); t.ok(formOf(p).has("NothingFound"), "nothing");
  for (const m of Object.keys(SHAPES)) { shapeForm(p, m, () => {}); t.ok(formOf(p).texts.length > 5, m); }
  t.ok(search("steel plate").includes(NS + "steel_plate"), "found");
});
test("advancements: the list, and what each one asks for", async (t) => {
  const p = t.player(2, 0, 2); await wait(5);
  const all = Object.keys(ADVANCEMENTS), hidden = all.filter((k) => ADVANCEMENTS[k].hidden);
  t.eq(goalOrder(done(p)).length, all.length - hidden.length, "all but the secret one"); for (const k of hidden) grant(p, k); t.eq(goalOrder(done(p)).length, all.length, "until it is done");
  goalsForm(p, () => {}); let f = formOf(p); t.eq([f.kind, f.texts.length], ["goals", all.length + 1], "one row each and the way back"); 
  t.ok(f.icons.slice(1).every((x) => /goal_\w+_[01]$/.test(x)) && f.texts.filter((x) => x.includes("GoalDone")).length === done(p).size, "pictures and state");
  for (const [i, k] of goalOrder(done(p)).entries()) {
    goalsForm(p, () => {}); f = formOf(p).press(i + 1); t.ok(f.texts.some((x) => x.includes(ADVANCEMENTS[k].d)), `${k}: what to do`);
    f = f.press(0); t.eq([f.texts.length, f.has(ADVANCEMENTS[k].t)], [all.length - i + 1 + (i ? 1 : 0), true], `${k}: back where the list was`);
    if (i % 10 === 0) await wait(1);
  }
  goalForm(p, "steel_plate" in ADVANCEMENTS ? "steel_plate" : all[5], () => {}); f = formOf(p).press("GoalBefore") ?? formOf(p); f = f.press(f.texts.findIndex((x) => x.includes("GoalBefore")) + 1); t.eq(f.kind, "goals", "the one before");
});
test("forms for the preview", async (t) => {
  const p = t.player(2, 0, 2); await wait(5);
  const inv = p.getComponent("minecraft:inventory").container, page = (name) => { const s = JSON.stringify([open.get(p.id).kind, open.get(p.id).title, open.get(p.id).rows.map(([a, b]) => [a, b ?? ""])]); for (let i = 0; i * 700 < s.length; i++) log("FORM", name, i, "|" + s.slice(i * 700, i * 700 + 700) + "|"); };
  const show = async (name, openIt) => { openIt(); page(name); t.checks++; await wait(1); };
  for (const [name, id, use, tab, sheet] of [["plate", NS + "steel_plate"], ["plate_uses", NS + "steel_plate", true, 1], ["crafting", NS + "electric_macerator"], ["circuit", NS + "digital_circuit"], ["quarry", "minecraft:iron_ore", false, 0], ["diesel", NS + "diesel", true], ["info", NS + "steam_mining_drill", false, 1], ["processor", NS + "processing_unit"], ["oil", NS + "crude_oil", true], ["chem", NS + "sulfuric_acid", true, 0, 1], ["hammer_recipe", NS + "steel_bolt"], ["lubricant", NS + "lubricant", true]]) await show("recipes_" + name, () => itemForm(p, id, use, tab, sheet));
  await show("search", () => foundForm(p, "steel")); await show("blocks", () => shapeForm(p, "electric_blast_furnace", () => {})); await show("ask", () => searchForm(p));
  for (const k of ["steel_plate", "forge_hammer", "bronze_furnace"]) if (ADVANCEMENTS[k]) grant(p, k);
  await show("goals", () => goalsForm(p, () => {})); await show("goals_middle", () => goalsForm(p, () => {}, 20)); await show("goal", () => goalForm(p, Object.keys(ADVANCEMENTS).find((k) => ADVANCEMENTS[k].p && Object.values(ADVANCEMENTS).filter((a) => a.p === k).length > 2), () => {}));
  const give = [["minecraft:cobblestone", 64], ["minecraft:apple", 5], ["steel_ingot", 33], ["iron_hammer"], ["motor", 12], ["minecraft:oak_log", 64], ["diesel_bucket"], ["electric_macerator", 3], ["minecraft:chest", 7], ["steel_wrench"], ["bronze_double_ingot", 40], ["minecraft:diamond_pickaxe"], ["minecraft:torch", 64]];
  give.forEach(([id, n], i) => { try { inv.setItem(i * 2 % 36, stack(id, n)); } catch { /* another name */ } });
  const h = t.put(5, 0, 5, "item_pipe"); t.set(5, 0, 6, "minecraft:chest"); await wait(2); const c = h.nodes[0].connect(3); await show("item_pipe_empty", () => pipeForm(p, h, h.nodes[0], 3)); c.f = ["minecraft:apple", NS + "steel_ingot", "minecraft:oak_log"]; c.m = 1; c.u = [NS + "motor", 12]; c.ip = -1234567; await show("item_pipe", () => pipeForm(p, h, h.nodes[0], 3));
  const f = t.put(5, 0, 2, "fluid_pipe"); t.set(5, 0, 3, "bronze_tank"); await wait(2); f.nodes[0].connect(3); f.nodes[0].net.setFluid(NS + "diesel"); await show("fluid_pipe", () => pipeForm(p, f, f.nodes[0], 3));
  const place = { ...t.at(2, 0, 2), dim: t.dim.id }; await show("hammer", () => hammerForm(p, place, NS + "bronze_double_ingot", [NS + "bronze_bolt", 8])); await show("hammer_none", () => hammerForm(p, place, ""));
  const m = t.put(2, 0, 5, "electric_macerator"); m.install("upgrade", NS + "turbo_upgrade", 3); m.install("redstone", NS + "redstone_control_module", 1); t.box(2, 0, 5).setItem(0, stack("minecraft:gravel", 5)); await wait(2); m.lockItem(0, "minecraft:gravel"); m.setCap(0, 20);
  await show("machine", () => machineForm(p, m)); await show("slots", () => slotsForm(p, m)); const b = t.put(2, 0, 3, "electric_blast_furnace"); await wait(1); await show("controller", () => machineForm(p, b));
  inv.setItem(p.selectedSlotIndex, stack("steam_mining_drill")); await show("drill", () => gearForm(p, NS + "steam_mining_drill"));
  t.ok(FLUIDS, "fluids");
});
