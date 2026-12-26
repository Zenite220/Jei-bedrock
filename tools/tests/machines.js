import { test, wait, stack } from "./kit.js";
import { recipeBook } from "../machines/crafter.js";

const recipe = (type, id) => recipeBook(type).all.find((r) => r[0].includes(id));

test("steam macerator runs a recipe with steam", async (t) => {
  const m = t.put(2, 0, 2, "bronze_macerator");
  const r = recipeBook("macerator").all.find((x) => x[1] <= 2 && x[4].length === 1 && x[4][0].length === 2 && typeof x[3][0][0] === "string");
  t.box(2, 0, 2).setItem(0, stack(r[3][0][0], r[3][0][1] * 2));
  Object.assign(m.fluids[0], { f: "modern_industrialization:steam", a: 2000 });
  await wait(20);
  t.ok(m.active, "active");
  t.eq(t.block(2, 0, 2).permutation.getState("mi:active"), true, "active state");
  const ticks = Math.ceil((r[1] * r[2]) / 2);
  await wait(ticks * 2 + 20);
  t.eq([m.types[1], m.counts[1]], [r[4][0][0], r[4][0][1] * 2], "output of " + r[0]);
  t.eq(m.counts[0], 0, "input used");
  t.eq(m.fluids[0].a, 2000 - 2 * r[1] * r[2], "steam used");
  t.eq(m.active, false, "stops");
});

test("electric machine: energy, efficiency, exact cost", async (t) => {
  const m = t.put(2, 0, 2, "electric_macerator");
  const r = recipeBook("macerator").all.find((x) => x[1] === 2 && x[4].length === 1 && x[4][0].length === 2);
  const input = typeof r[3][0][0] === "string" ? r[3][0][0] : r[3][0][0][0];
  t.box(2, 0, 2).setItem(0, stack(input, 64));
  m.eu = m.capacity();
  t.eq(m.capacity(), 3200, "LV capacity");
  const n = Math.floor(3200 / (r[1] * r[2]));
  await wait(300);
  t.eq(m.crafter.maxEff > 0, true, "can overclock");
  const done = 64 / r[3][0][1] - m.counts[0] / r[3][0][1];
  t.eq(m.eu, 3200 - (done - (m.crafter.used ? 1 : 0)) * r[1] * r[2] - m.crafter.used, "every EU is accounted for");
  t.ok(done >= Math.min(4, n) && m.crafter.eff > 0, `overclocks (done ${done}, efficiency ${m.crafter.eff})`);
});

test("steam machine with gunpowder runs twice as fast", async (t) => {
  const ms = [t.put(1, 0, 1, "steel_macerator"), t.put(4, 0, 1, "steel_macerator")];
  const r = recipeBook("macerator").all.find((x) => x[1] === 2 && x[2] >= 100 && typeof x[3][0][0] === "string");
  for (const [i, m] of ms.entries()) { t.box(1 + 3 * i, 0, 1).setItem(0, stack(r[3][0][0], 64)); Object.assign(m.fluids[0], { f: "modern_industrialization:steam", a: 4000 }); }
  ms[1].addGunpowder();
  await wait(60);
  const used = ms.map((m) => 4000 - m.fluids[0].a);
  t.near(used[1] / used[0], 2, 0.1, "energy use ratio " + used);
});

test("coloured bed output keeps its colour", async (t) => {
  const m = t.put(2, 0, 2, "electric_mixer");
  const r = recipeBook("mixer").all.find((x) => x[0].includes("blue/mixer/bed") && !x[0].includes("light"));
  r[3].forEach(([ids, n], i) => t.box(2, 0, 2).setItem(i, stack(typeof ids === "string" ? ids : ids[0], n)));
  for (let k = 0; k < 200 && !m.crafter.finished; k++) { m.eu = m.capacity(); await wait(1); }
  const c = t.box(2, 0, 2);
  t.eq(m.types[m.d.ni], "minecraft:bed", "a bed came out");
  t.set(5, 0, 5, "minecraft:chest");
  t.dim.runCommand(`replaceitem block ${t.o.x + 5} 100 ${t.o.z + 5} slot.container 0 bed 1 11`);
  t.dim.runCommand(`replaceitem block ${t.o.x + 5} 100 ${t.o.z + 5} slot.container 1 bed 1 14`);
  t.eq([c.getSlot(m.d.ni).isStackable, c.getItem(m.d.ni).localizationKey], [t.box(5, 0, 5).getSlot(0).isStackable, t.box(5, 0, 5).getItem(0).localizationKey], "same item as bed 11, not " + t.box(5, 0, 5).getItem(1).localizationKey);
});

test("blocked output stops the machine, room restarts it; ambiguous inputs wait", async (t) => {
  const m = t.put(2, 0, 2, "electric_macerator");
  const r = recipeBook("macerator").all.find((x) => x[1] === 2 && x[4].length === 1 && typeof x[3][0][0] === "string" && x[3][0][1] === 1);
  t.box(2, 0, 2).setItem(0, stack(r[3][0][0], 4));
  for (let i = m.d.ni; i < m.n; i++) m.setSlot(i, "minecraft:stick", 64);
  m.eu = 3200;
  await wait(20);
  t.eq([m.counts[0], m.active, m.eu], [4, false, 3200], "blocked machine");
  t.box(2, 0, 2).setItem(m.d.ni, undefined);
  await wait(20);
  t.eq([m.counts[0], m.active], [3, true], "started again");
  // a locked output slot refuses other results
  const q = t.put(5, 0, 2, "electric_macerator");
  for (let i = q.d.ni; i < q.n; i++) q.lockItem(i, "minecraft:stick");
  t.box(5, 0, 2).setItem(0, stack(r[3][0][0], 4));
  q.eu = 3200;
  await wait(20);
  t.eq([q.counts[0], q.active], [4, false], "locked outputs");
});

test("boiler burns coal, heats up, makes steam; feeds a steam machine", async (t) => {
  const b = t.put(2, 0, 2, "steel_boiler");
  t.box(2, 0, 2).setItem(0, stack("minecraft:coal", 2));
  Object.assign(b.fluids[0], { f: "minecraft:water", a: 8000 });
  await wait(30);
  t.eq([b.counts[0], b.burner.total, b.active], [1, 1600 * 20, true], "one coal burning");
  t.near(b.temp, (30 * b.d.heat.max) / b.d.heat.deg, 6, "temperature");
  b.heater.temp = 1500;
  await wait(20);
  t.near(b.fluids[1].a, 20 * 16, 40, "16 mB steam per tick at full heat");
  t.near(b.fluids[0].a, 8000 - b.fluids[1].a / 16, 2, "water used 1:16");
  const l = t.put(5, 0, 2, "bronze_boiler");
  t.box(5, 0, 2).setItem(0, stack("minecraft:lava_bucket", 1));
  await wait(6);
  t.eq([l.types[0], l.counts[0]], ["minecraft:bucket", 1], "lava bucket leaves the bucket");
});

test("generator, output side, cable, machine", async (t) => {
  const g = t.put(1, 0, 1, "lv_steam_turbine");
  g.setOutput(5);
  Object.assign(g.fluids[0], { f: "modern_industrialization:steam", a: 16000 });
  for (let x = 2; x < 6; x++) t.set(x, 0, 1, "copper_cable");
  const m = t.put(6, 0, 1, "electric_macerator");
  t.inst(5, 0, 1).nodeOf("copper_cable").connect(5);          // the machine came later, a wrench click does this
  await wait(4);
  const cable = t.inst(2, 0, 1).nodeOf("copper_cable");
  t.eq(Object.keys(cable.conns), ["4"], "cable joined the generator when placed");
  t.eq(cable.net.nodes.size, 4, "one network");
  t.eq(t.block(3, 0, 1).permutation.getState("mi:east"), true, "arms are drawn");
  await wait(40);
  t.ok(m.eu > 900, "machine charges: " + m.eu);
  const all = () => g.eu + m.eu + cable.net.amount + g.fluids[0].a + g.buffer;
  const a = all();
  await wait(40);
  t.eq(all(), a, "no EU appears or vanishes");
  const mv = t.put(6, 0, 4, "electric_macerator"), w = t.set(5, 0, 4, "electrum_cable");
  await wait(3);
  t.eq(Object.keys(t.inst(5, 0, 4).nodes[0].conns), [], "MV cable refuses an LV machine");
  mv.install("casing", "modern_industrialization:advanced_machine_hull", 1);
  t.eq([mv.capacity(), t.block(6, 0, 4).permutation.getState("mi:casing")], [12800, 1], "MV hull");
  t.ok(t.inst(5, 0, 4).nodes[0].connect(5), "and connects then");
  void w;
});

test("diesel generator burns the right fuels only", async (t) => {
  const g = t.put(1, 0, 1, "lv_diesel_generator");
  Object.assign(g.fluids[0], { f: "modern_industrialization:diesel", a: 1000 });
  await wait(20);
  t.ok(g.eu > 0 && g.fluids[0].a < 1000, "runs on diesel");
  const eu = g.eu + g.buffer;
  t.eq(eu, (1000 - g.fluids[0].a) * 800, "800 EU per mB, twice the plain value");
  const w = t.put(4, 0, 1, "lv_diesel_generator");
  Object.assign(w.fluids[0], { f: "minecraft:water", a: 1000 });
  await wait(10);
  t.eq([w.eu, w.active], [0, false], "not on water");
});

test("pump counts sources and pumps", async (t) => {
  const p = t.put(3, 0, 3, "electric_water_pump");
  for (const [x, z] of [[1, 3], [5, 3], [2, 1], [3, 1], [4, 1], [2, 5], [3, 5], [4, 5], [1, 2], [1, 4], [5, 2], [5, 4]]) t.set(x, 0, z, "minecraft:stone");
  for (const [x, z] of [[2, 2], [3, 2], [4, 2], [4, 3], [4, 4], [3, 4], [2, 4], [2, 3]]) t.set(x, 0, z, "minecraft:water");
  await wait(5);
  t.eq(p.countSources(), 8, "sources");
  p.eu = 3200;
  await wait(105);
  t.eq([p.fluids[0].f, p.fluids[0].a], ["minecraft:water", 16000], "16 x 8 x 125 mB after 100 ticks");
  const b = t.put(9, 0, 3, "bronze_water_pump");
  t.set(9, 0, 2, "minecraft:water");
  t.set(8, 0, 2, "minecraft:stone"); t.set(10, 0, 2, "minecraft:stone"); t.set(9, 0, 1, "minecraft:stone");
  await wait(3);
  t.eq(b.countSources(), 1, "one source");
});

test("storage unit and transformers move energy by side and tier", async (t) => {
  const s = t.put(1, 0, 1, "lv_storage_unit"), up = t.put(2, 0, 1, "lv_mv_transformer"), mv = t.put(3, 0, 1, "mv_storage_unit"), down = t.put(4, 0, 1, "mv_lv_transformer"), lv = t.put(5, 0, 1, "lv_storage_unit");
  s.setOutput(5); up.setOutput(5); mv.setOutput(5); down.setOutput(4); lv.setOutput(1);
  s.eu = 100000;
  await wait(80);
  t.eq(s.eu + up.eu + mv.eu + down.eu + lv.eu, 100000, "nothing lost");
  t.ok(lv.eu > 50000, "arrived: " + [s.eu, up.eu, mv.eu, down.eu, lv.eu]);
  const c = t.put(1, 0, 5, "creative_storage_unit"), r = t.put(2, 0, 5, "lv_storage_unit");
  r.setOutput(5);
  await wait(4);
  t.eq(r.eu, r.capacity(), "creative storage unit fills it at once");
  void c;
  r.install("redstone", "modern_industrialization:redstone_control_module", 1);
  const q = t.put(3, 0, 5, "lv_storage_unit");
  q.setOutput(5);
  await wait(10);
  t.eq(q.eu, 0, "module without signal blocks the output");
  t.set(2, 1, 5, "minecraft:redstone_block");
  await wait(10);
  t.ok(q.eu > 0, "signal opens it");
});

test("replicator copies items for 100 mB UU matter", async (t) => {
  const m = t.put(2, 0, 2, "replicator");
  t.box(2, 0, 2).setItem(0, stack("minecraft:diamond", 1));
  Object.assign(m.fluids[0], { f: "modern_industrialization:uu_matter", a: 250 });
  await wait(60);
  t.eq([m.counts, m.fluids[0].a], [[1, 2], 50], "two copies");
  const b = t.put(5, 0, 2, "replicator");
  t.box(5, 0, 2).setItem(0, stack("iron_barrel", 1));
  Object.assign(b.fluids[0], { f: "modern_industrialization:uu_matter", a: 250 });
  await wait(30);
  t.eq(b.counts[1], 0, "barrels are refused");
});

test("redstone module, automatic output, hoppers, trash can, hatches", async (t) => {
  const m = t.put(1, 0, 1, "electric_macerator"), r = recipeBook("macerator").all.find((x) => x[1] === 2 && x[4].length === 1 && typeof x[3][0][0] === "string");
  m.setOutput(5);
  m.setAuto(true, true);
  t.set(2, 0, 1, "minecraft:chest");
  t.set(1, 1, 1, "minecraft:hopper", { facing_direction: 0 });
  t.box(1, 1, 1).setItem(0, stack(r[3][0][0], 8));
  m.eu = 3200;
  await wait(40);
  t.ok(m.counts[0] > 0, "hopper above fills the input");
  await wait(150);
  const c = t.box(2, 0, 1).getItem(0);
  t.eq(c?.typeId, r[4][0][0], "chest received the output");
  const f = t.put(5, 0, 1, "configurable_chest");
  t.box(5, 0, 1).setItem(3, stack("minecraft:dirt", 10));
  t.set(5, -1, 1, "minecraft:hopper", { facing_direction: 0 });
  await wait(30);
  t.ok(t.box(5, -1, 1).getItem(0)?.typeId === "minecraft:dirt", "hopper below empties a chest");
  const h = t.put(8, 0, 1, "steel_item_input_hatch");
  t.set(9, 0, 1, "minecraft:barrel");
  t.box(9, 0, 1).setItem(0, stack("minecraft:iron_ingot", 20));
  h.setOutput(5);
  h.setAuto(true, true);
  await wait(10);
  t.eq(h.counts.reduce((a, b) => a + b), 20, "input hatch pulls");
  const o = t.put(8, 0, 4, "bronze_item_output_hatch");
  t.box(8, 0, 4).setItem(0, stack("minecraft:iron_ingot", 20));
  t.set(9, 0, 4, "trash_can");
  o.setOutput(5);
  o.setAuto(true, true);
  await wait(10);
  t.eq(o.counts[0], 0, "trash can swallows items");
  const fl = t.put(8, 0, 7, "configurable_tank"), k = t.put(9, 0, 7, "bronze_tank");
  Object.assign(fl.fluids[2], { f: "minecraft:water", a: 5000 });
  fl.setOutput(5);
  fl.setAuto(false, true);
  await wait(12);
  t.eq([k.res, k.amount, fl.fluids[2].a], ["minecraft:water", 4000, 1000], "tank filled to its capacity");
});
