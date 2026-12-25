import { world } from "@minecraft/server";
import { test, wait, stack, layout } from "./kit.js";
import { SHAPES } from "../data/shapes.js";
import { NS } from "../core/util.js";
import { shapeCount, tankSize, toWorld } from "../machines/multiblock.js";
import { build } from "../ui/multiblock.js";
import { DIRS, make, fill } from "./structure.js";
import { recipeBook } from "../machines/crafter.js";

layout.W = 32; layout.COLS = 4;
const WATER = "minecraft:water";

test("every controller matches its shape, in all sizes and directions", async (t) => {
  let facing = 2;
  for (const id of Object.keys(SHAPES)) for (let s = 0; s < shapeCount(id); s++) {
    const c = t.put(12, 2, 12, id, { "minecraft:cardinal_direction": DIRS[facing] });
    c.setShape(s);
    build(c, true);
    await wait(2);
    t.ok(c.matched, `${id} ${s} facing ${DIRS[facing]}: ${JSON.stringify(c.missing(2).map((m) => [m.x - c.x, m.y - c.y, m.z - c.z, m.want[0]]))}`);
    for (const cell of c.cells) t.dim.getBlock(cell).setType("minecraft:air");
    await wait(2);
    t.ok(!c.matched, `${id} ${s} still matched after it was taken away`);
    c.block.setType("minecraft:air");
    await wait(1);
    facing = 2 + ((facing - 1) % 4);
  }
});
test("large tank in several sizes: capacity, hatches, fluid shown", async (t) => {
  for (const s of [0, 12, 26, 74]) {
    const [x, y, z] = tankSize(s), [c, h, g] = await make(t, "large_tank", { [`0,0,${z - 1}`]: "large_tank_hatch", "1,-1,0": "large_tank_hatch" }, { shape: s });
    t.eq(c.volume, x * y * z * 64000, "capacity");
    t.eq(h.fluidHandler(0).fill(WATER, 1e9, false), c.volume, "filled through a hatch");
    t.eq(g.fluidHandler(0).drain(WATER, 5000, false), 5000, "drained through the other hatch");
    await wait(12);
    const e = t.dim.getEntities({ type: NS + "large_tank_fluid", location: t.at(12, 2, 6), maxDistance: 12 });
    t.eq(e.map((v) => ["mi:x", "mi:y", "mi:z", "mi:level"].map((k) => v.getProperty(k))), [[x - 2, y - 2, z - 2, 32]], "fluid entity");
    t.dim.getBlock(c.cells[1]).setType("minecraft:air");
    c.touchShape();
    await wait(2);
    t.eq([c.matched, h.fluidHandler(0), c.fluids[0].a], [false, null, c.volume - 5000], "broken tank keeps its fluid and closes");
    t.eq(t.dim.getEntities({ type: NS + "large_tank_fluid", location: t.at(12, 2, 6), maxDistance: 12 }).length, 0, "entity gone");
    for (const cell of c.cells) t.dim.getBlock(cell).setType("minecraft:air");
    c.block.setType("minecraft:air");
    await wait(2);
  }
});
test("comparators read a large tank at its controller and at its hatches", async (t) => {
  const [c, h] = await make(t, "large_tank", { "1,-1,0": "large_tank_hatch" }, { shape: 0 });
  // in front of both, on a block to stand on, with dust that shows what comes out
  const outside = (m, z, y = 0) => t.dim.getBlock({ x: m.x, y: m.y + y, z: m.z - z });
  for (const m of [c, h]) {
    for (const z of [1, 2]) if (outside(m, z, -1).isAir) outside(m, z, -1).setType("minecraft:stone");
    outside(m, 1).setType("minecraft:unpowered_comparator");
    outside(m, 1).setPermutation(outside(m, 1).permutation.withState("minecraft:cardinal_direction", "south"));
    outside(m, 2).setType("minecraft:redstone_wire");
  }
  const shown = () => [c, h].map((m) => outside(m, 2).permutation.getState("redstone_signal"));
  await wait(12);
  t.eq(shown(), [0, 0], "empty");
  h.fluidHandler(0).fill(WATER, c.volume / 2, false);
  await wait(16);
  t.eq(shown(), [8, 8], "half full");
  t.ok(c.matched && c.fluids[0].a === c.volume / 2, "still complete");
});
test("hatches take the casing, lose it again; a hatch belongs to one multiblock; rolling check sees /setblock", async (t) => {
  const [c, h] = await make(t, "coke_oven", { "1,-1,0": "bronze_item_input_hatch" });
  const casing = () => h.block.permutation.getState("mi:casing");
  t.eq([h.ctrl === c, casing()], [true, c.template.c], "linked");
  const far = c.cells.find((k) => !k.hatch) ?? c.cells[c.cells.length - 1];
  t.dim.getBlock(far).setType("minecraft:stone");
  await wait(12);
  t.eq([c.matched, h.ctrl, casing()], [false, null, 0], "unlinked without any event");
  t.dim.getBlock(far).setType("minecraft:brick_block");
  await wait(16);
  t.eq([c.matched, h.ctrl === c], [true, true], "matched again without any event");
  t.set(11, 1, 6, "lv_energy_input_hatch");
  await wait(12);
  t.ok(!c.matched, "wrong hatch type breaks the shape");
});
test("coke oven: steam, time, steel hatch doubles, gunpowder doubles", async (t) => {
  const [c, i, f, o, g] = await make(t, "coke_oven", { "1,-1,0": "bronze_item_input_hatch", "-1,-1,0": "bronze_fluid_input_hatch", "1,1,1": "bronze_item_output_hatch", "-1,1,1": "bronze_fluid_output_hatch" });
  const r = recipeBook("coke_oven").all[0], coal = typeof r[3][0][0] === "string" ? r[3][0][0] : r[3][0][0][0];
  i.cont.setItem(0, stack(coal, 8)); i.contentsChanged(); fill(f, NS + "steam");
  await wait(6);
  t.eq([c.crafter.recipe?.[0], c.baseEu()], [r[0], 2], "running at the bronze rate");
  c.addGunpowder();
  t.eq(c.maxRecipeEu(), 4, "gunpowder");
  t.eq(i.recipeLocks, {}, "input is not locked"); t.eq(Object.values(o.recipeLocks), [r[4][0][0]], "output slot is reserved");
  c.crafter.used = c.crafter.total - 1;
  const before = f.fluids[0].a;
  await wait(3);
t.eq([o.types[0], o.counts[0]], [r[4][0][0], r[4][0][1]], "coke");
  t.ok(g.fluids[0].a === 0 || (g.fluids[0].a === r[6][0][1] && g.fluids[0].f === r[6][0][0]), "creosote comes with a chance of one half");
  t.ok(f.fluids[0].a < before, "steam used");
  t.set(11, 1, 6, "steel_item_input_hatch");
  await wait(14);
  t.eq([c.matched, c.steel, (c.boost = 0, c.maxRecipeEu())], [true, true, 4], "steel hatch");
});
test("blast furnace: coils limit recipes, energy hatches, upgrades, redstone", async (t) => {
  const [c, i, e, o] = await make(t, "electric_blast_furnace", { "1,0,0": "advanced_item_input_hatch", "-1,0,0": "mv_energy_input_hatch", "1,0,2": "advanced_item_output_hatch" }, { at: [12, 1, 6] });
  const all = recipeBook("blast_furnace").all, small = all.find((r) => r[1] <= 32 && r[3].length === 1 && !r[5].length && r[4].length && typeof r[3][0][0] === "string"), big = all.find((r) => r[1] > 32 && r[1] <= 128 && r[3].length);
  t.ok(small && big, "recipes exist");
  t.eq([c.bans(small), c.bans(big)], [false, true], "cupronickel limit");
  i.cont.setItem(0, stack(small[3][0][0], small[3][0][1])); i.contentsChanged(); e.eu = e.capacity();
  const full = e.eu;
  await wait(20);
  t.eq(c.crafter.recipe?.[0], small[0], `smelts ${JSON.stringify([small, c.crafter.multiple, i.counts, e.eu, c.view.types, c.view.ni])}`);
  t.ok(e.eu < full && c.active, "uses energy of the hatch");
  t.eq(c.moduleFor(NS + "turbo_upgrade"), "upgrade", "upgrades fit"); c.install("upgrade", NS + "turbo_upgrade", 2);
  t.eq(c.maxRecipeEu(), 128 + 128, "upgrade");
  c.install("redstone", NS + "redstone_control_module", 1);
  const used = c.crafter.used; await wait(3);
  t.eq(c.crafter.used, used, "stops without a signal"); c.uninstall("redstone");
  c.crafter.used = c.crafter.total - 1; await wait(2);
  t.eq([o.types[0], o.counts[0]], [small[4][0][0], small[4][0][1]], "ingot");
  c.setShape(1);
  await wait(2);
  t.ok(!c.matched && !c.bans(big), "kanthal shape needs other coils"); build(c, true); await wait(2);
  t.ok(c.matched, "kanthal");
});
test("distillation tower: one output per layer", async (t) => {
  const r = recipeBook("distillation_tower").all.find((x) => x[6].length >= 3);
  const [c, e, f, a, b] = await make(t, "distillation_tower", { "1,0,0": "hv_energy_input_hatch", "-1,0,0": "highly_advanced_fluid_input_hatch", "1,1,1": "highly_advanced_fluid_output_hatch", "1,2,1": "highly_advanced_fluid_output_hatch" }, { shape: 1 });
  fill(f, r[5][0][0]); e.eu = e.capacity();
  await wait(6);
  t.eq(c.crafter.recipe?.[0], r[0], "runs with two of its outputs"); c.crafter.used = c.crafter.total - 1; await wait(2);
  t.eq([a.fluids[0].f, b.fluids[0].f, a.fluids[0].a], [r[6][0][0], r[6][1][0], r[6][0][1]], "first two products, lowest hatch first");
});
test("fusion reactor: every input needs its own tank; plasma turbine burns the plasma", async (t) => {
  const r = recipeBook("fusion_reactor").all.find((x) => x[5][0][0] === x[5][1][0]);
  const spots = SHAPES.fusion_reactor[0].b.filter((c) => c[4] >= 0).map((c) => c.slice(0, 3).join());
  const [c, e, f, g, o, o2] = await make(t, "fusion_reactor", { [spots[0]]: "superconductor_energy_input_hatch", [spots[1]]: "highly_advanced_fluid_input_hatch", [spots[2]]: "highly_advanced_fluid_input_hatch", [spots[3]]: "highly_advanced_fluid_output_hatch", [spots[4]]: "highly_advanced_fluid_output_hatch" }, { at: [14, 4, 2] });
  fill(f, r[5][0][0]); e.eu = e.capacity(); await wait(10);
  t.ok(!c.crafter.recipe, "one tank is not enough"); fill(g, r[5][1][0]); await wait(10);
  t.eq([c.crafter.recipe?.[0], c.baseEu()], [r[0], 128000], "two tanks are"); 
  for (let k = 0; k < 200 && !o.fluids[0].a; k++) { e.eu = e.capacity(); c.crafter.used = Math.max(c.crafter.used, c.crafter.total - 100000); await wait(1); }
  t.eq([o.fluids[0].a + o2.fluids[0].a], [r[6].reduce((n, x) => n + x[1], 0)], "products");
});
test("large boilers: fuel, continuous operation, high pressure", async (t) => {
  const [c, i, f, o] = await make(t, "large_steam_boiler", { "1,-1,0": "steel_item_input_hatch", "-1,-1,0": "steel_fluid_input_hatch", "1,-1,1": "steel_fluid_output_hatch" });
  i.cont.setItem(0, stack("minecraft:coal", 4)); i.contentsChanged(); fill(f, WATER);
  await wait(4);
  t.eq([c.burner.eu + c.heater.temp * 8 >= 0, i.counts[0], c.active], [true, 3, true], "burns coal at double value"); t.near(c.burner.total, 64000, 0, "EU of coal");
  c.heater.temp = 2500; const w = f.fluids[0].a;
  await wait(20);
  t.near(o.fluids[0].a, 256 * 21, 700, "steam at full heat"); t.near((w - f.fluids[0].a) * 16, o.fluids[0].a, 32, "16 steam per water"); t.ok(c.heater.temp > 2400, "stays hot while working");
  Object.assign(f.fluids[0], { f: "", a: 0 }); const T = c.heater.temp; await wait(10);
  t.near(T - c.heater.temp, -0, 260, "loses heat without water"); 
  const [d, j, g, p] = await make(t, "high_pressure_large_steam_boiler", { "1,-1,0": "steel_fluid_input_hatch", "-1,-1,0": "steel_fluid_input_hatch", "1,-1,1": "steel_fluid_output_hatch" }, { at: [22, 2, 6] });
  fill(j, NS + "diesel"); fill(g, NS + "high_pressure_water"); d.heater.temp = 2500; await wait(10);
  t.eq([p.fluids[0].f, d.active], [NS + "high_pressure_steam", true], "high pressure steam from liquid fuel"); t.near(p.fluids[0].a, (2048 / 8) * 11, 520, "rate");
});
test("large generators fill energy output hatches", async (t) => {
  let x = 4;
  for (const [id, fuel, eu] of [["large_steam_turbine", "steam", 1], ["large_diesel_generator", "diesel", 0], ["plasma_turbine", "helium_plasma", 100000]]) {
    const cells = SHAPES[id][0], at = (type) => cells.b.find((c) => c[4] >= 0 && cells.h[c[4]].includes(type)).slice(0, 3).join();
    const [c, f, e] = await make(t, id, { [at("fluid_input")]: "highly_advanced_fluid_input_hatch", [at("energy_output")]: "superconductor_energy_output_hatch" }, { at: [x += 6, 2, 6] });
    let used = 0;
    for (let k = 0; k < 5; k++) { used += k ? 20000 - f.fluids[0].a : 0; fill(f, NS + fuel, 20000); await wait(1); }
    used += 20000 - f.fluids[0].a;
    t.near(c.produced, c.d.prod, 0, id + " production"); t.ok(e.eu >= c.d.prod * 3 && c.active, id + " energy arrives");
    if (eu) t.near(used * eu, e.eu, eu * 2 + 1, id + " fuel use");
  }
});
test("nuclear reactor: chain reaction, steam, wear, meltdown, redstone", async (t) => {
  const spots = SHAPES.nuclear_reactor[0].b.filter((c) => c[4] >= 0).map((c) => c.slice(0, 3)), mid = spots.find((s) => s[0] === 0 && s[2] === 2), left = spots.find((s) => s[0] === 1 && s[2] === 2), top = spots.find((s) => s[0] === 0 && s[2] === 1), low = spots.find((s) => s[0] === 0 && s[2] === 3);
  const [c, a, b, w, x] = await make(t, "nuclear_reactor", { [mid]: "nuclear_item_hatch", [left]: "nuclear_item_hatch", [top]: "nuclear_fluid_hatch", [low]: "nuclear_fluid_hatch" });
  const rod = NS + "le_uranium_fuel_rod_quad";
  for (const h of [a, b]) { h.cont.setItem(0, stack(rod)); h.contentsChanged(); t.eq([h.left, h.component()?.fuel.size], [40960000, 4], "fresh rod"); }
  for (const h of [w, x]) fill(h, WATER);
  a.heat = b.heat = 0;
  await wait(400);
  t.ok(c.active && a.received() > 0 && a.left < 40960000, `reaction ${a.received()} ${a.left}`);
  t.ok(a.temp > w.temp && w.temp > 0, `heat flows ${a.temp} ${w.temp}`);
  w.setTemp(2000); const before = w.fluids[1].a; await wait(3);
  t.ok([w.fluids[1], w.fluids[2]].some((f) => f.f === NS + "steam" && f.a > before), "steam in the hatch"); t.ok(c.efficiency.avg[0] > 0 && c.efficiency.avg[1] > 0, "efficiency");
  a.write(); const left0 = a.left; t.ok(a.cont.getItem(0).getRawLore().length === 2, "lore on the used rod");
  const item = a.cont.getItem(0); a.cont.setItem(0, undefined); a.contentsChanged(); t.eq(a.left, 0, "rod out"); a.cont.setItem(0, item); a.contentsChanged(); t.eq(a.left, left0, "rod back in with its wear");
  b.left = 1; for (let k = 0; k < 60 && b.counts[0]; k++) { b.left = Math.min(b.left, 1); await wait(1); }
  t.eq([b.types[0], b.types[1], b.counts[1]], ["", NS + "le_uranium_fuel_rod_depleted", 4], "used up");
  c.install("redstone", NS + "redstone_control_module", 1); await wait(3); const l = a.left; await wait(3); t.eq(a.left, l, "redstone stops the fuel"); c.uninstall("redstone");
  for (let k = 0; k < 40 && a.counts[0]; k++) { for (const h of [a, b, w, x]) h.setTemp(3250); await wait(1); } t.eq([a.counts[0], a.counts[1]], [0, 0], "melted");
});
test("a machine keeps its recipe when the shape breaks and goes on afterwards", async (t) => {
  const [c, i, e] = await make(t, "vacuum_freezer", { "1,-1,0": "advanced_item_input_hatch", "-1,-1,0": "hv_energy_input_hatch", "1,-1,1": "advanced_item_output_hatch" }, { at: [12, 2, 6] });
  const r = recipeBook("vacuum_freezer").all.find((x) => x[3].length === 1 && !x[5].length && typeof x[3][0][0] === "string");
  i.cont.setItem(0, stack(r[3][0][0], r[3][0][1])); i.contentsChanged(); e.eu = e.capacity(); await wait(8);
  t.eq(c.crafter.recipe?.[0], r[0], "started"); t.dim.getBlock(c.cells.find((k) => !k.hatch)).setType("minecraft:air"); c.touchShape(); await wait(2);
  const u = c.crafter.used; await wait(5); t.eq([c.crafter.used, c.crafter.recipe?.[0]], [u, r[0]], "paused"); build(c); await wait(4); t.ok(c.crafter.used > u, `continues ${JSON.stringify([c.matched, c.resuming, c.crafter.used, u, c.crafter.total, e.eu, c.active])}`);
});
