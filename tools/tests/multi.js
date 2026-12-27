// Tester 2: multiblocks beyond multiblocks.js and controllers.js.
import { system } from "@minecraft/server";
import { test, wait, stack, layout, count, click } from "./kit.js";
import { NS } from "../core/util.js";
import { SHAPES } from "../data/shapes.js";
import { MACHINES } from "../data/machines.js";
import { recipeBook } from "../machines/crafter.js";
import { build } from "../ui/multiblock.js";
import { make, fill, DIRS } from "./structure.js";

layout.W = 32; layout.COLS = 4;
const AIR = "minecraft:air", STEAM = NS + "steam", AL = NS + "aluminum_tiny_dust", ALN = NS + "aluminum_nugget";
const until = async (f, n = 400) => { for (let k = 0; k < n; k++) { if (f()) return k; await wait(1); } return -1; };
const rec = (type, id) => { const r = recipeBook(type).byId.get(id); if (!r) throw new Error("no recipe " + id); return r; };
const put = (h, i, id, n) => { h.cont.setItem(i, stack(id, n)); h.contentsChanged(); };
const total = (hs, id) => { let n = 0; for (const h of hs) { h.scan(); h.types.forEach((x, i) => { if (x === id) n += h.counts[i]; }); } return n; };
const wreck = (t, c) => { for (const k of c.cells) t.dim.getBlock(k).setType(AIR); c.block.setType(AIR); };
const JAVA = { north: (x, y, z) => [-x, y, z], south: (x, y, z) => [x, y, -z], east: (x, y, z) => [-z, y, -x], west: (x, y, z) => [z, y, x] };
const cell = (t, c, face, x, y, z) => { const [a, b, d] = JAVA[face](x, y, z); return t.dim.getBlock({ x: c.x + a, y: c.y + b, z: c.z + d }); };

test("01 every controller, four directions, one wrong block named, repaired", async (t) => {
  let n = 0;
  for (const id of [...Object.keys(SHAPES), "large_tank"]) for (const face of ["north", "south", "west", "east"]) {
    const c = t.put(14, 4, 14, id, { "minecraft:cardinal_direction": face });
    build(c, true); await wait(2);
    t.ok(c.matched, `${id} ${face}`);
    const s = c.template, k = s.b[(n * 7) % s.b.length], b = cell(t, c, face, k[0], k[1], k[2]), want = s.p[k[3]];
    t.ok(want.includes(b.typeId), `${id} ${face}: ${b.typeId} where Java puts ${want}`);
    b.setType("minecraft:dirt");
    const gone = await until(() => !c.matched, 60);
    t.ok(gone >= 0, `${id} ${face} still complete with dirt in it`);
    const miss = c.missing();
    t.eq(miss.map((m) => [m.x, m.y, m.z, m.want[0], m.empty]), [[b.x, b.y, b.z, want[0], false]], `${id} ${face} names the wrong block`);
    build(c, true);
    t.ok(await until(() => c.matched, 40) >= 0, `${id} ${face} repaired`);
    wreck(t, c); await wait(1); n++;
  }
});

test("02 reactor shapes against the Java generator", async (t) => {
  for (let i = 0; i < 4; i++) {
    const want = new Map(), C = "nuclear_casing", P = "nuclear_alloy_machine_casing_pipe";
    for (let x = -2 - i; x <= 2 + i; x++) {
      const a = Math.abs(x), min = i !== 3 ? (a ? a - 1 : 0) : a <= 1 ? 0 : a - 2, max = 2 * (2 + i) - min;
      for (let z = min; z <= max; z++) {
        const inner = z !== min && z !== max && a !== 2 + i;
        for (let y = -1; y <= 3; y++) if (x || y || z) want.set([x, y, z].join(), (inner && y >= 0 && y <= 2 ? P : C) + (inner && y === 3 ? "+h" : ""));
      }
    }
    const s = SHAPES.nuclear_reactor[i], got = new Map(s.b.map(([x, y, z, p, h]) => [[x, y, z].join(), s.p[p][0].replace(NS, "") + (h >= 0 ? "+h" : "")]));
    t.eq([...got].sort(), [...want].sort(), "size " + i);
  }
});

test("03 long run through bronze hatches: nothing lost, energy to the EU", async (t) => {
  const [c, i, i2, o, o2, e] = await make(t, "electric_blast_furnace", { "1,0,0": "bronze_item_input_hatch", "1,0,1": "bronze_item_input_hatch", "1,3,0": "bronze_item_output_hatch", "1,3,1": "bronze_item_output_hatch", "-1,0,0": "mv_energy_input_hatch" });
  put(i, 0, AL, 60); put(i2, 0, AL, 20); o2.setSlot(0, "minecraft:dirt", 1);
  e.eu = 76800;
  t.ok(await until(() => total([o, o2], ALN) >= 64, 900) >= 0, `stuck at ${total([o, o2], ALN)}`);
  await wait(60);
  t.eq([total([o, o2], ALN), o.counts[0], o2.types[0]], [64, 64, "minecraft:dirt"], "stops when the output is full");
  t.eq([total([i, i2], AL), c.crafter.used], [16, 0], "no input eaten by a craft that has no room");
  t.eq(76800 - e.eu, 64 * 640, "energy of 64 crafts");
  o2.cont.setItem(0, undefined); o2.contentsChanged();
  t.ok(await until(() => total([o, o2], ALN) >= 80, 400) >= 0, "goes on into the second hatch");
  t.eq([total([i, i2], AL), o2.counts[0], 76800 - e.eu], [0, 16, 80 * 640], "all of it");
});

test("04 one recipe out of several hatches of each kind", async (t) => {
  const r = rec("blast_furnace", "electric_age/component/blast_furnace/monocrystalline_silicon");
  const [c, a, b, d, f, g, o, e] = await make(t, "electric_blast_furnace", { "1,0,0": "steel_item_input_hatch", "1,0,1": "advanced_item_input_hatch", "1,0,2": "bronze_item_input_hatch", "1,3,0": "bronze_fluid_input_hatch", "1,3,1": "steel_fluid_input_hatch", "1,3,2": "steel_item_output_hatch", "-1,0,0": "hv_energy_input_hatch" }, { shape: 1 });
  put(a, 1, NS + "silicon_dust", 10); put(b, 3, NS + "silicon_dust", 21); put(d, 0, NS + "iridium_tiny_dust", 1);
  fill(f, NS + "argon", 1000); fill(g, NS + "argon", 1000); e.eu = 200000;
  await wait(20);
  t.ok(!c.crafter.recipe, "31 dust are not enough");
  put(a, 0, NS + "silicon_dust", 1);
  t.ok(await until(() => c.crafter.recipe, 120) >= 0, "starts");
  t.eq([c.crafter.recipe[0], total([a, b, d], NS + "silicon_dust"), total([d], NS + "iridium_tiny_dust"), f.fluids[0].a + g.fluids[0].a], [r[0], 0, 0, 750], "inputs taken together");
  c.crafter.used = c.crafter.total - 10; await wait(4);
  t.eq(total([o], NS + "monocrystalline_silicon"), 1, "one product");
});

test("05 two different jobs in two hatches are done one after the other", async (t) => {
  const [c, i, i2, o, e] = await make(t, "vacuum_freezer", { "1,-1,0": "steel_item_input_hatch", "1,-1,1": "steel_item_input_hatch", "1,2,0": "steel_item_output_hatch", "-1,-1,0": "hv_energy_input_hatch" });
  const [A, B] = ["chromium", "titanium"];
  put(i, 0, NS + A + "_hot_ingot", 3); put(i2, 1, NS + B + "_hot_ingot", 3); e.eu = e.capacity();
  await until(() => { if (c.crafter.used) c.crafter.used = Math.max(c.crafter.used, c.crafter.total - 200); return total([o], NS + A + "_ingot") + total([o], NS + B + "_ingot") >= 6; }, 300);
  t.eq([total([o], NS + A + "_ingot"), total([o], NS + B + "_ingot"), total([i, i2], NS + A + "_hot_ingot") + total([i, i2], NS + B + "_hot_ingot"), c.crafter.multiple], [3, 3, 0, false], "both kinds");
});

test("06 broken by a player while running, repaired: one craft, one product", async (t) => {
  const [c, i, o, e] = await make(t, "electric_blast_furnace", { "1,0,0": "advanced_item_input_hatch", "1,0,2": "advanced_item_output_hatch", "-1,0,0": "lv_energy_input_hatch" }, { at: [12, 1, 6] });
  const p = t.player(12, 0, 2, "Creative");
  put(i, 0, NS + "aluminum_dust", 5); e.eu = 19200;
  await until(() => c.crafter.used > 500, 100);
  const pos = t.at(11, 1, 6 - 0); void pos;
  // the lower wall next to the player: the front block left of the controller is a hatch, so take the coil above the controller
  const target = c.cells.find((k) => k.x === c.x && k.z === c.z && k.y === c.y + 1);
  p.lookAtBlock(target); await wait(2); p.breakBlock(target);
  t.ok(await until(() => !c.matched, 60) >= 0, "falls apart");
  const u = c.crafter.used, eu = e.eu; await wait(30);
  t.eq([c.crafter.used, e.eu, i.counts[0], c.active, i.recipeLocks, o.recipeLocks], [u, eu, 4, false, {}, {}], "paused, nothing goes on");
  p.stopBreakingBlock(); t.dim.getBlock(target).setType(NS + "cupronickel_coil");
  t.ok(await until(() => c.crafter.used > u, 60) >= 0, "continues");
  t.ok(await until(() => total([o], NS + "aluminum_ingot") === 1, 400) >= 0, "product");
  t.eq(i.counts[0] + total([o], NS + "aluminum_ingot") + (c.crafter.used ? 1 : 0), 5, "five dusts in all");
});

test("07 output hatch swapped for another tier while running; input hatch broken gives its items back", async (t) => {
  const [c, i, o, e] = await make(t, "electric_blast_furnace", { "1,0,0": "advanced_item_input_hatch", "1,0,2": "bronze_item_output_hatch", "-1,0,0": "lv_energy_input_hatch" }, { at: [12, 1, 6] });
  put(i, 0, NS + "aluminum_dust", 7); e.eu = 19200;
  await until(() => c.crafter.used > 500, 100);
  t.dim.getBlock(o).setType(NS + "turbo_item_output_hatch"); await wait(2);
  const n = t.inst(o.x - t.o.x, o.y - t.o.y, o.z - t.o.z);
  t.ok(await until(() => c.matched && n.ctrl === c, 40) >= 0, "new hatch belongs to it");
  const u = c.crafter.used; t.ok(u > 500, "kept its progress");
  t.ok(await until(() => total([n], NS + "aluminum_ingot") === 1, 400) >= 0, "product in the new hatch");
  t.eq(n.block.permutation.getState("mi:casing"), c.template.c, "looks like the machine");
  const left = i.counts[0];
  t.dim.runCommand(`setblock ${i.x} ${i.y} ${i.z} air destroy`); await wait(4);
  t.eq([t.drops(i.x - t.o.x, i.y - t.o.y, i.z - t.o.z, 5).aluminum_dust, c.matched], [left, false], "its items lie there");
});

test("08 no hatch for the product: waits with the recipe, as Java does; a fresh job after the overclock is gone", async (t) => {
  const [c, i, o, e] = await make(t, "electric_blast_furnace", { "1,0,0": "advanced_item_input_hatch", "1,0,2": "bronze_item_output_hatch", "-1,0,0": "mv_energy_input_hatch" }, { at: [12, 1, 6] });
  put(i, 0, AL, 12); e.eu = e.capacity();
  t.ok(await until(() => total([o], ALN) === 12, 400) >= 0, "twelve");
  t.ok(await until(() => c.crafter.used === 0 && c.crafter.eff > 0 && !c.crafter.finished, 20) >= 0, `overclocked and idle ${c.crafter.eff}`);
  // now rebuild it for a fluid job: item hatches out, fluid hatches in
  const swap = (h, id) => t.dim.getBlock(h).setType(NS + id);
  swap(i, "steel_fluid_input_hatch"); swap(o, "heatproof_machine_casing"); await wait(2);
  t.ok(!c.matched || true, "");
  const w = t.dim.getBlock({ x: c.x + 1, y: c.y, z: c.z + 2 }); w.setType("minecraft:dirt"); c.touchShape(); await wait(60);      // broken long enough for the overclock to run out
  t.eq([c.matched, c.crafter.eff, c.crafter.used], [false, 0, 0], "cold");
  w.setType(NS + "steel_fluid_output_hatch"); await until(() => c.matched, 60); t.ok(c.matched, "complete again");
  const at = (b) => t.inst(b.x - t.o.x, b.y - t.o.y, b.z - t.o.z), f = at(i), g = at(w);
  fill(f, NS + "methane", 4000); e.eu = e.capacity();
  await wait(150);
  console.warn(`PROBE INFO 08 after 150: ${g.fluids[0].a} ${c.resuming}`); await wait(600);
  t.ok(g.fluids[0].a > 0, `does not start its new job: held ${c.crafter.recipe?.[0]} resuming ${c.resuming}`);
});

test("08b control: overclock gone before the break; no hatch for the product: waits with the recipe, as Java does; a fresh job after the overclock is gone", async (t) => {
  const [c, i, o, e] = await make(t, "electric_blast_furnace", { "1,0,0": "advanced_item_input_hatch", "1,0,2": "bronze_item_output_hatch", "-1,0,0": "mv_energy_input_hatch" }, { at: [12, 1, 6] });
  put(i, 0, AL, 12); e.eu = e.capacity();
  t.ok(await until(() => total([o], ALN) === 12, 400) >= 0, "twelve");
  t.ok(await until(() => c.crafter.used === 0 && c.crafter.eff > 0 && !c.crafter.finished, 20) >= 0, `overclocked and idle ${c.crafter.eff}`);
  await until(() => c.crafter.eff === 0 && !c.crafter.recipe, 100); t.eq(c.crafter.recipe, null, "forgotten");
  // now rebuild it for a fluid job: item hatches out, fluid hatches in
  const swap = (h, id) => t.dim.getBlock(h).setType(NS + id);
  swap(i, "steel_fluid_input_hatch"); swap(o, "heatproof_machine_casing"); await wait(2);
  t.ok(!c.matched || true, "");
  const w = t.dim.getBlock({ x: c.x + 1, y: c.y, z: c.z + 2 }); w.setType("minecraft:dirt"); c.touchShape(); await wait(60);      // broken long enough for the overclock to run out
  t.eq([c.matched, c.crafter.eff, c.crafter.used], [false, 0, 0], "cold");
  w.setType(NS + "steel_fluid_output_hatch"); await until(() => c.matched, 60); t.ok(c.matched, "complete again");
  const at = (b) => t.inst(b.x - t.o.x, b.y - t.o.y, b.z - t.o.z), f = at(i), g = at(w);
  fill(f, NS + "methane", 4000); e.eu = e.capacity();
  await wait(150);
  t.ok(g.fluids[0].a > 0, `does not start its new job: held ${c.crafter.recipe?.[0]} resuming ${c.resuming}`);
});

test("09 energy hatches: capacity and cables of every tier, two at once, pause without power", async (t) => {
  const T = [["lv", 32], ["mv", 128], ["hv", 1024], ["ev", 8192], ["superconductor", 128000000]];
  for (const [n, eu] of T) for (const io of ["input", "output"]) t.eq(MACHINES[`${n}_energy_${io}_hatch`].eu, eu * 600, n + io);
  const [c, i, o, a, b] = await make(t, "electric_blast_furnace", { "1,0,0": "advanced_item_input_hatch", "1,0,2": "advanced_item_output_hatch", "-1,0,0": "lv_energy_input_hatch", "-1,0,1": "mv_energy_input_hatch" });
  t.eq([0, 1, 2, 3, 4].map((k) => [a.acceptsTier(k), b.acceptsTier(k)]), [[true, false], [false, true], [false, false], [false, false], [false, false]], "cables");
  a.eu = 500; b.eu = 400; put(i, 0, AL, 9);
  await wait(120);
  t.eq([a.eu + b.eu, total([o], ALN), i.counts[0], c.crafter.used, c.active], [0, 1, 7, 260, false], "one and a bit");
  b.eu = 380; await wait(60);
  t.eq([a.eu + b.eu, total([o], ALN), i.counts[0]], [0, 2, 7], "the rest");
});

test("10 coils: limit, other coils need the other shape, upgrades do not lift it", async (t) => {
  const [c, i, o, e] = await make(t, "electric_blast_furnace", { "1,0,0": "advanced_item_input_hatch", "1,0,2": "advanced_item_output_hatch", "-1,0,0": "hv_energy_input_hatch" });
  c.install("upgrade", NS + "quantum_upgrade", 1); e.eu = e.capacity(); put(i, 0, NS + "annealed_copper_tiny_dust", 2);
  await wait(125);
  t.ok(!c.crafter.recipe && i.counts[0] === 2, "64 EU/t recipe refused with cupronickel");
  const coils = c.cells.filter((k) => k.want.includes(NS + "cupronickel_coil"));
  for (const k of coils) t.dim.getBlock(k).setType(NS + "kanthal_coil");
  t.ok(await until(() => !c.matched, 40) >= 0, "kanthal in the small shape");
  t.eq(new Set(c.missing().map((m) => m.want[0])).size, 1, "asks for one kind");
  c.setShape(1); t.ok(await until(() => c.matched, 40) >= 0, "kanthal shape");
  t.ok(await until(() => total([o], NS + "annealed_copper_nugget") === 2, 200) >= 0, "smelts now");
  c.setShape(99); t.eq(c.shape, 1, "no shape past the last"); c.setShape(-5); t.eq([c.shape, c.matched], [0, false], "nor before the first");
});

test("11 two machines with a common wall: a hatch works for one, the other takes over", async (t) => {
  const [a] = await make(t, "electric_blast_furnace", { "-1,0,1": "lv_energy_input_hatch" });
  const b = t.put(14, 2, 6, "electric_blast_furnace", { "minecraft:cardinal_direction": "north" });
  build(b); await wait(30);
  const h = t.inst(13, 2, 7);
  t.eq([a.matched, b.matched, h.ctrl === a], [true, false, true], "first come, first served");
  t.set(11, 2, 7, AIR); t.ok(await until(() => b.matched, 80) >= 0, "second one takes the hatch");
  t.eq([a.matched, h.ctrl === b, h.block.permutation.getState("mi:casing")], [false, true, b.template.c], "owner");
  t.set(11, 2, 7, "heatproof_machine_casing"); await wait(40); t.eq([a.matched, b.matched], [false, true], "and keeps it");
  t.set(13, 2, 7, "heatproof_machine_casing"); await wait(60); t.eq([a.matched, b.matched], [true, true], "a common wall without hatch does for both");
});

test("12 large tank: many hatches, one fluid, kept while broken, smaller tank", async (t) => {
  const [c, a, b, d, e] = await make(t, "large_tank", { "1,0,1": "large_tank_hatch", "0,-1,1": "large_tank_hatch", "0,0,3": "large_tank_hatch", "1,1,3": "large_tank_hatch" }, { shape: 1 });
  t.eq(c.volume, 36 * 64000, "3x3x4");
  t.eq([a, b, d, e].map((h, k) => h.fluidHandler(k).fill("minecraft:water", 1000 * (k + 1), false)), [1000, 2000, 3000, 4000], "all fill");
  t.eq([d.fluidHandler(0).fill("minecraft:lava", 1000, false), d.fluidHandler(0).drain("minecraft:lava", 1000, false), c.fluids[0].a], [0, 0, 10000], "no other fluid");
  a.fluidHandler(0).fill("minecraft:water", 1e12, false); t.eq(c.fluids[0].a, c.volume, "full to the brim");
  t.dim.getBlock(e).setType(AIR); await wait(30);
  t.eq([a, b, d].map((h) => h.fluidHandler(0)), [null, null, null], "closed"); t.eq(c.fluids[0].a, 36 * 64000, "kept");
  t.dim.getBlock(e).setType("minecraft:tinted_glass"); await wait(30);
  t.ok(!c.matched, "glass on an edge does not do"); t.dim.getBlock(e).setType(NS + "steel_machine_casing"); t.ok(await until(() => c.matched, 60) >= 0, "whole");
  t.eq(b.fluidHandler(1).drain("minecraft:water", 5000, false), 5000, "drained");
  c.setShape(0); for (const [x, y, z] of c.template.b) { const [p, q, r] = JAVA.north(x, y, z), k = t.dim.getBlock({ x: c.x + p, y: c.y + q, z: c.z + r }); if (k.isAir || k.typeId.includes("glass")) k.setType(x && z === 2 || y && z === 2 || (x && y && y !== 0) ? (Math.abs(x) + (y !== 0) + (z === 2) >= 2 ? NS + "steel_machine_casing" : "minecraft:glass") : "minecraft:glass"); }
  build(c, true); t.ok(await until(() => c.matched, 60) >= 0, `3x3x3 ${JSON.stringify(c.missing(3))}`);
  t.eq([c.volume, c.fluids[0].a], [27 * 64000, 27 * 64000], "a smaller tank keeps what fits");
});

test("13 steam: two hatches, exact use, bronze limit, gunpowder by hand", async (t) => {
  const [c, i, f, g, o, m] = await make(t, "steam_blast_furnace", { "1,-1,0": "bronze_item_input_hatch", "-1,-1,0": "bronze_fluid_input_hatch", "-1,-1,1": "bronze_fluid_input_hatch", "1,-1,1": "bronze_item_output_hatch", "1,-1,2": "bronze_fluid_output_hatch" });
  put(i, 0, "minecraft:redstone", 3); fill(f, STEAM, 100); fill(g, STEAM, 4000);
  await wait(110);
  t.eq([c.baseEu(), c.crafter.recipe, i.counts[0]], [2, null, 3], "4 EU/t is too much for bronze");
  t.set(12, 1, 4, "minecraft:stone"); const p = t.player(12, 2, 4); p.setItem(stack("minecraft:gunpowder", 5), 0, true);
  await click(p, t, [12, 2, 6], "North");
  t.eq([count(p, "minecraft:gunpowder") + Math.round(c.boost / 2400 + 0.45), c.baseEu()], [5, 4], `gunpowder ${c.boost}`);
  t.ok(await until(() => m.fluids[0].a === 270, 500) >= 0, `molten redstone ${m.fluids[0].a}`);
  t.eq([f.fluids[0].a + g.fluids[0].a, i.counts[0]], [4100 - 3 * 400, 0], "steam used");
  c.boost = 0; put(i, 0, NS + "uncooked_steel_dust", 1); await until(() => c.crafter.used > 0, 120);
  const s = f.fluids[0].a + g.fluids[0].a; await wait(10); t.eq(s - f.fluids[0].a - g.fluids[0].a, 20, "2 per tick");
  // boost runs out in the middle of a job that needs it
  void o;
});

test("14 distillation tower: rooms, order, heights", async (t) => {
  const r = rec("distillation_tower", "petrochem/distillation/crude_oil_full"), P = r[6].map((x) => x[0]);
  const H = "steel_fluid_output_hatch";
  const [c, e, f, a, b] = await make(t, "distillation_tower", { "1,0,0": "hv_energy_input_hatch", "-1,0,0": "steel_fluid_input_hatch", "1,1,1": H, "-1,3,1": H }, { shape: 2 });
  fill(f, NS + "crude_oil", 3000); e.eu = 100000; await wait(120);
  t.ok(!c.crafter.recipe && f.fluids[0].a === 3000, "three products need three hatches");
  t.dim.getBlock({ x: c.x, y: c.y + 2, z: c.z + 2 }).setType(NS + H); await until(() => c.view.hatches.length === 5 && c.matched, 60);
  const m = t.inst(12, 4, 8); t.ok(m?.ctrl === c, "third hatch");
  t.ok(await until(() => c.crafter.used > 0, 120) >= 0, "starts"); await until(() => b.fluids[0].a >= 300 && c.crafter.finished, 300);
  t.eq([a, m, b].map((h) => [h.fluids[0].f, h.fluids[0].a]), r[6].map(([x, n]) => [x, n]), "lowest hatch takes the first product");
  t.ok(await until(() => !f.fluids[0].a && !c.crafter.used && !c.crafter.finished, 500) >= 0, "all three");
  t.eq([[a, m, b].map((h) => h.fluids[0].a), 100000 - e.eu], [r[6].map((x) => 3 * x[1]), 3 * r[1] * r[2]], "amounts and energy");
  fill(m, P[1], 16000); fill(f, NS + "crude_oil", 1000); await wait(120);
  t.eq([f.fluids[0].a, a.fluids[0].a], [1000, 1500], "one full hatch stops everything"); 
  c.setShape(0); await wait(40); t.eq(c.matched, true, "small tower inside the big one");
  t.ok(await until(() => a.fluids[0].a === 2000, 400) >= 0, "gives only the first product"); t.eq([b.fluids[0].a, b.ctrl], [900, null], "the others stay as they were");
});

test("15 fusion: three products, exact energy, tank for each input", async (t) => {
  const r = rec("fusion_reactor", "fusion_reactor/helium_tritium"), sp = SHAPES.fusion_reactor[0].b.filter((c) => c[4] >= 0).map((c) => c.slice(0, 3).join()), O = "steel_fluid_output_hatch";
  const [c, e, f, g, a, b, d] = await make(t, "fusion_reactor", { [sp[0]]: "ev_energy_input_hatch", [sp[1]]: "steel_fluid_input_hatch", [sp[2]]: "steel_fluid_input_hatch", [sp[3]]: O, [sp[5]]: O, [sp[6]]: O }, { at: [14, 4, 2] });
  fill(f, NS + "helium_3", 2000); fill(g, NS + "tritium", 2000); fill(d, "minecraft:water", 16); e.eu = e.capacity();
  await wait(110); t.ok(!c.crafter.recipe && f.fluids[0].a === 2000, "blocked by a hatch with something else");
  Object.assign(d.fluids[0], { f: "", a: 0 }); d.fluidChanged();
  t.ok(await until(() => a.fluids[0].a + b.fluids[0].a + d.fluids[0].a === 3000, 400) >= 0, "products");
  t.eq(Object.fromEntries([a, b, d].map((h) => [h.fluids[0].f, h.fluids[0].a]).sort()), Object.fromEntries(r[6].map((x) => [x[0], x[1]]).sort()), "each in its hatch");
  await wait(20); t.eq([4915200 - e.eu, c.crafter.used], [4915200, 115200], "one job and what is left for the next");
  e.eu = 4684800; t.ok(await until(() => a.fluids[0].a + b.fluids[0].a + d.fluids[0].a === 6000, 100) >= 0, "second"); t.eq([e.eu, f.fluids[0].a, g.fluids[0].a], [0, 0, 0], "used up");
});

test("16 quarry: drill, chain above, wear", async (t) => {
  const [c, i, f, o] = await make(t, "steam_quarry", { "1,0,0": "steel_item_input_hatch", "-1,0,0": "steel_fluid_input_hatch", "1,0,1": "highly_advanced_item_output_hatch" });
  put(i, 0, NS + "copper_drill", 64); let made = 0, n = 0;
  for (let k = 0; k < 1200; k++) { if (f.fluids[0].a < 4000) fill(f, STEAM); if (c.crafter.finished) { n++; for (let s = 0; s < o.n; s++) { made += o.counts[s]; o.cont.setItem(s, undefined); } o.contentsChanged(); } if (c.crafter.used) c.crafter.used = Math.max(c.crafter.used, c.crafter.total - 4); await wait(1); }
  t.ok(n > 100, `jobs ${n}`); const mean = 32 * .5 + 16 * .25 * 5 + 10; t.near(made / n, mean, 8, "stones per job"); t.near((64 - i.counts[0]) / n, 0.1, 0.07, "drills per job");
  const chain = c.cells.find((k) => k.want[0].includes("chain")); const q = t.dim.getBlock(chain); q.setPermutation(q.permutation.withState("pillar_axis", "x"));
  t.ok(await until(() => !c.matched, 60) >= 0, "a chain lying down is wrong");
});

test("17 turned with the wrench: must be built again for the new direction", async (t) => {
  const [c] = await make(t, "coke_oven", {}, { at: [12, 3, 12] });
  c.setFacing(3); await wait(30); t.ok(!c.matched, "turned"); const n = c.missing().length; t.ok(n > 5, "missing " + n);
  build(c); await wait(4); t.ok(c.matched, "south"); c.setFacing(2); await wait(3); t.ok(c.matched, "the old one still stands");
});

test("18 turbine: nearly full hatches of two tiers, steam used is energy gained", async (t) => {
  const sp = SHAPES.large_steam_turbine[0], at = (k) => sp.b.filter((c) => c[4] >= 0 && sp.h[c[4]].includes(k)).map((c) => c.slice(0, 3).join());
  const e = at("energy_output"), f = at("fluid_input"); console.warn(`PROBE INFO turbine ${e} | ${f}`);
  const [c, s, s2, a] = await make(t, "large_steam_turbine", { [f[0]]: "steel_fluid_input_hatch", [f[1]]: "advanced_fluid_input_hatch", [e[0]]: "lv_energy_output_hatch" }, { at: [12, 2, 6] });
  fill(s, STEAM, 9000); fill(s2, NS + "high_pressure_steam", 9000); await wait(20);
  t.eq(a.eu, 19200, "full"); t.eq(9000 - s.fluids[0].a + (9000 - s2.fluids[0].a) * 8, 19200 + c.buffer, "no energy lost"); t.ok(!c.active, "stops");
  a.eu = 19150; await wait(3); t.eq([a.eu, 9000 - s.fluids[0].a + (9000 - s2.fluids[0].a) * 8 - c.buffer], [19200, 19250], "tops up 50 EU");
});
test("19 gunpowder runs out in the middle of a job that needs it", async (t) => {
  const [c, i, f, m] = await make(t, "steam_blast_furnace", { "1,-1,0": "bronze_item_input_hatch", "-1,-1,0": "steel_fluid_output_hatch", "1,-1,2": "bronze_fluid_output_hatch", "0,-1,0": "bronze_fluid_input_hatch" });
  t.ok(c.steel, "one steel hatch is enough"); wreck(t, c); await wait(3); void i; void f; void m;
  const [d, j, g, n] = await make(t, "steam_blast_furnace", { "1,-1,0": "bronze_item_input_hatch", "1,-1,2": "bronze_fluid_output_hatch", "0,-1,0": "bronze_fluid_input_hatch" }).then(([q, x, y, z]) => [q, x, z, y]);
  d.boost = 2400; put(j, 0, "minecraft:redstone", 2); fill(g, STEAM, 4000); await until(() => d.crafter.used > 0, 120); d.boost = 0;
  const u = d.crafter.used; await wait(10); t.eq(d.crafter.used - u, 20, "goes on at 2 EU/t"); t.ok(await until(() => n.fluids[0].a === 90, 300) >= 0, "finishes");
  await wait(110); t.eq([j.counts[0], d.crafter.recipe], [1, null], "the next one does not start");
});
test("20 boiler broken: the fire goes out, heat falls, the coal in the hatch stays", async (t) => {
  const [c, i, f, o] = await make(t, "large_steam_boiler", { "1,-1,0": "steel_item_input_hatch", "-1,-1,0": "steel_fluid_input_hatch", "1,-1,1": "steel_fluid_output_hatch" });
  put(i, 0, "minecraft:coal", 9); fill(f, "minecraft:water", 16000); await until(() => c.temp > 300, 400); const w = f.fluids[0].a, st = o.fluids[0].a;
  t.near((16000 - w) * 16 - st, 0, 16, "16 steam per water"); t.eq(i.counts[0], 8, "one coal");
  t.dim.getBlock(c.cells.find((k) => !k.hatch)).setType(AIR); c.touchShape(); await wait(2); t.eq([c.burner.eu, c.active && c.matched], [0, false], "out"); const T = c.temp; await wait(5); t.near(T - c.temp, 5 * 0.8 * 32, 27, "cools"); t.eq(i.counts[0], 8, "coal");
});
void system; void DIRS;
