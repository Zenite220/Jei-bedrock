// Together with the PneumaticCraft add-on: energy, items, liquids, recipes. Needs PNEUMATIC=/path/to/unpacked/addon (BP and RP).
import { ItemStack, ItemTypes, BlockTypes, world } from "@minecraft/server";
import { test, wait, stack, click, layout } from "./kit.js";
import { TWINS, INPUTS, HAMMER, EXTRA, BUCKETS, SLOTS, POWER } from "../data/pneumatic.js";
import { HAMMER_RECIPES } from "../data/gear.js";
import { recipeBook } from "../machines/crafter.js";
import { fluidInBucket } from "../ui/forms.js";
import { machineAt } from "../core/neighbours.js";
import { read, make } from "../player/gear.js";
import { NS } from "../core/util.js";

layout.W = 20; layout.COLS = 4;
const PNC = "pneumaticcraft:", VAULT = PNC + "machine_inventory";
const score = (e, n) => world.scoreboard.getObjective(n)?.getScore(e.scoreboardIdentity) ?? 0;
const port = (t, x, y, z) => t.dim.getEntitiesAtBlockLocation(t.at(x, y, z)).find((e) => e.typeId === PNC + "energy_port");
const vaults = (t, x, y, z) => t.dim.getEntities({ type: VAULT, location: t.at(x + 0.5, y + 0.25, z + 0.5), maxDistance: 0.3 });
const items = (t, x, y, z) => { const n = {}; for (const e of vaults(t, x, y, z)) { const c = e.getComponent("minecraft:inventory").container; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s) n[s.typeId] = (n[s.typeId] ?? 0) + s.amount; } } return n; };
const chest = (t, x, y, z) => { const c = t.box(x, y, z), n = {}; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s) n[s.typeId] = (n[s.typeId] ?? 0) + s.amount; } return n; };
async function until(f, max = 200) { for (let i = 0; i < max; i += 5) { if (f()) return true; await wait(5); } return !!f(); }
const node = (t, x, z) => t.inst(x, 0, z).nodes[0];
const faceOut = (a, d) => { a.setState("mi:output", [0, 1, 2, 3, 4, 5].find((v) => { a.setState("mi:output", v); a.readStates(); return a.out === d; })); a.readStates(); };
const machine = (t, x, y, z, id) => { t.set(x, y, z, PNC + id); };

test("every id this port knows exists", async (t) => {
  await wait(1);
  const ids = [...Object.keys(TWINS), ...Object.values(TWINS), ...Object.keys(BUCKETS), ...Object.values(EXTRA).flat().flatMap((r) => [...r[3], ...r[4]].flatMap((x) => x[0])), ...Object.values(SLOTS).flatMap((s) => s.in.flatMap((x) => x[1] ?? []))];
  t.eq([...new Set(ids)].filter((i) => !i.startsWith("minecraft:") && !ItemTypes.get(i)), [], "items");
  t.eq([...Object.keys(SLOTS), ...POWER].filter((i) => !BlockTypes.get(i)), [], "blocks");
});

test("recipes: copper nuggets, compressed iron, plastic", async (t) => {
  await wait(1);
  for (const [type, rows] of Object.entries(INPUTS)) for (const [id, i] of rows) t.ok([recipeBook(type).all.find((r) => r[0] === id)[3][i][0]].flat().includes(PNC + "copper_nugget"), id);
  for (const [id] of HAMMER) t.ok(HAMMER_RECIPES.find((r) => r[0] === id)[1].includes(PNC + "copper_nugget"), id);
  for (const [type, rows] of Object.entries(EXTRA)) for (const r of rows) t.eq(recipeBook(type).all.filter((x) => x[0] === r[0]).length, 1, r[0]);
  const m = t.put(1, 0, 1, "assembler"); m.eu = m.capacity();
  t.box(1, 0, 1).setItem(0, stack(PNC + "ingot_iron_compressed", 4)); t.box(1, 0, 1).setItem(1, stack("minecraft:iron_ingot", 1));
  t.ok(await until(() => { m.eu = m.capacity(); return chest(t, 1, 0, 1)[PNC + "compressed_iron_gear"] === 1; }, 260), JSON.stringify(chest(t, 1, 0, 1)));
});

test("energy both ways", async (t) => {
  const a = t.put(0, 0, 1, "lv_storage_unit"); t.set(1, 0, 1, "copper_cable"); machine(t, 2, 0, 1, "flux_compressor");
  const b = t.put(5, 0, 1, "lv_storage_unit"); machine(t, 6, 0, 1, "pneumatic_dynamo");
  t.ok(await until(() => port(t, 2, 0, 1) && port(t, 6, 0, 1)), "ports");
  await wait(20);
  const n = node(t, 1, 1); n.connect(4); n.connect(5);
  t.eq(Object.keys(n.conns).sort(), ["4", "5"], "the cable connects");
  faceOut(a, 5); n.net.ends = null; a.eu = 3000;
  t.ok(await until(() => score(port(t, 2, 0, 1), "be") >= 25000, 300), `compressor has ${score(port(t, 2, 0, 1), "be")}`);
  const p = port(t, 6, 0, 1);
  // the generator has no air here, so the test holds its scores where they are while it runs; the add-on itself puts them back down
  faceOut(b, 3);
  const before = b.eu;
  for (let i = 0; i < 24; i++) { for (const o of ["be", "energy"]) world.scoreboard.getObjective(o).setScore(p, 20000); await wait(1); }
  t.ok(b.eu - before >= 2000, `storage unit got ${b.eu - before}`);
  t.eq((b.eu - before) % 2000, 0, "all it had, each time");
  await wait(12);
  const got = b.eu;
  await wait(20);
  t.eq(b.eu, got, "nothing out of nothing");
});

test("item pipes put into and take from its machines", async (t) => {
  t.set(1, 0, 1, "minecraft:chest"); t.set(2, 0, 1, "item_pipe"); machine(t, 3, 0, 1, "reinforced_chest"); t.set(4, 0, 1, "item_pipe"); t.set(5, 0, 1, "minecraft:chest");
  t.set(2, 0, 3, "minecraft:chest"); t.set(3, 0, 3, "item_pipe"); machine(t, 4, 0, 3, "thermopneumatic_processing_plant"); machine(t, 3, 0, 4, "air_compressor");
  await wait(25);
  t.box(1, 0, 1).setItem(0, stack("steel_ingot", 40)); t.box(1, 0, 1).setItem(1, stack(PNC + "reinforced_chest", 2));
  t.box(2, 0, 3).setItem(0, stack("minecraft:coal", 5)); t.box(2, 0, 3).setItem(1, stack("steel_ingot", 5));
  Object.assign(node(t, 2, 1).connect(4), { m: 2, w: false }); Object.assign(node(t, 2, 1).connect(5), { m: 0, w: false });
  Object.assign(node(t, 3, 3).connect(4), { m: 2, w: false }); Object.assign(node(t, 3, 3).connect(5), { m: 0, w: false }); Object.assign(node(t, 3, 3).connect(3), { m: 0, w: false });
  t.ok(await until(() => items(t, 3, 0, 1)[NS + "steel_ingot"] === 40), JSON.stringify(items(t, 3, 0, 1)));
  t.eq(chest(t, 1, 0, 1), { [PNC + "reinforced_chest"]: 2 }, "a chest does not go into a chest");
  t.ok(await until(() => !chest(t, 2, 0, 3)["minecraft:coal"]), "coal leaves");
  t.eq(chest(t, 2, 0, 3), { [NS + "steel_ingot"]: 5 }, "steel is no use to them");
  Object.assign(node(t, 4, 1).connect(4), { m: 2, w: false }); Object.assign(node(t, 4, 1).connect(5), { m: 0, w: false });
  t.ok(await until(() => chest(t, 5, 0, 1)[NS + "steel_ingot"] === 40), JSON.stringify(chest(t, 5, 0, 1)));
  t.eq(vaults(t, 3, 0, 1).length, 1, "one entity: the add-on took over ours");
  await wait(20);
  const got = vaults(t, 3, 0, 4)[0]?.getComponent("minecraft:inventory").container.getItem(0), all = (items(t, 4, 0, 3)["minecraft:coal"] ?? 0) + (got?.amount ?? 0);
  t.ok(all >= 3 && all <= 5, `coal arrived: ${all}`);
  if (got) t.ok(await until(() => { t.eq(1, 1); return t.dim.getBlock(t.at(3, 0, 4)).permutation.getState(PNC + "on"); }, 40), "the compressor burns it");
});

const total = (n) => n.net.amount;
test("liquid pipes fill its tanks and empty them again, and nothing is lost", async (t) => {
  const a = t.put(0, 0, 1, "steel_tank"); t.set(1, 0, 1, "fluid_pipe"); machine(t, 2, 0, 1, "small_tank"); t.set(3, 0, 1, "fluid_pipe"); const b = t.put(4, 0, 1, "steel_tank");
  await wait(25);
  a.put(NS + "crude_oil", 6500, false);
  Object.assign((node(t, 1, 1).connect(4), node(t, 1, 1).conns[4]), { m: 2 }); Object.assign((node(t, 1, 1).connect(5), node(t, 1, 1).conns[5]), { m: 0 });
  node(t, 1, 1).net.ends = null;
  t.ok(await until(() => a.amount === 0, 200), `${a.amount} left`);
  await wait(60);
  const line = t.inst(1, 0, 1).nodes[0].net.amount;
  Object.assign((node(t, 3, 1).connect(4), node(t, 3, 1).conns[4]), { m: 2 }); Object.assign((node(t, 3, 1).connect(5), node(t, 3, 1).conns[5]), { m: 0 });
  node(t, 3, 1).net.ends = null;
  t.ok(await until(() => b.amount >= 6000, 300), `${b.amount} of ${b.res} came out, ${line} in the pipe`);
  await wait(60);
  t.eq([b.res, b.amount], [NS + "crude_oil", 6000], "whole buckets");
  t.eq(Object.keys(items(t, 2, 0, 1)).filter((i) => i !== "minecraft:bucket"), [], "no bucket is left over");
  t.eq(items(t, 2, 0, 1)["minecraft:bucket"], 1, "only the one that waits");
  a.put(NS + "crude_oil", 500, false);
  t.ok(await until(() => b.amount === 7000, 200), `the rest follows: ${b.amount}, ${total(node(t, 1, 1))}`);
  const p = t.player(2, 0, 3); await wait(5);
  const c = vaults(t, 2, 0, 1)[0].getComponent("minecraft:inventory").container, s = c.getItem(0);
  c.setItem(0, undefined); p.getComponent("minecraft:inventory").container.addItem(s);
  p.getComponent("minecraft:inventory").container.addItem(new ItemStack("minecraft:bucket", 2));
  await wait(3);
  const inv = p.getComponent("minecraft:inventory").container; let n = 0;
  for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === "minecraft:bucket") n += inv.getItem(i).amount;
  t.eq(n, 2, "the pipe's bucket cannot be kept, others can");
});

test("hatches push into its tanks and pull from them, also when less than a bucket fits", async (t) => {
  const a = t.put(1, 0, 1, "bronze_fluid_output_hatch"), b = t.put(3, 0, 1, "bronze_fluid_input_hatch"), oil = NS + "crude_oil";
  machine(t, 2, 0, 1, "medium_tank");
  await wait(25);
  faceOut(a, 5); faceOut(b, 4);
  const cap = b.fillTanks(oil, 1e9, true, [0]), n = a.fillTanks(oil, 1e9, true, [0]);
  t.ok(cap >= 2000 && n >= 2000 && n % 1000 === 0, `${cap} ${n}`);
  b.fillTanks(oil, cap - 700, false, [0]); a.fillTanks(oil, n, false, [0]);
  a.autoFluids = b.autoFluids = true;
  t.ok(await until(() => !a.fluids[0].a && b.fluids[0].a === cap, 300), `${a.fluids[0].a} left, ${b.fluids[0].a} of ${cap}`);
  await wait(40);
  const got = [];
  for (let i = 0; i < 12; i++) { b.fluids[0].a = 0; await wait(20); if (b.fluids[0].a) got.push(b.fluids[0].a); }
  t.eq(got.reduce((x, y) => x + y, 700), n, `nothing lost, nothing made: ${got}`);
  t.ok(JSON.parse(vaults(t, 2, 0, 1)[0].getDynamicProperty("mi:pipe")), "what is under way is saved");
});

test("half a bucket waits with the tank, also when nobody asks for a long time", async (t) => {
  t.set(1, 0, 1, PNC + "small_tank");
  await wait(25);
  const oil = NS + "crude_oil", tank = () => machineAt(t.dim.getBlock(t.at(1, 0, 1)), undefined, 5).fluids;
  t.eq([tank().fill(oil, 600, true), tank().fill(oil, 600, false), tank().fill(NS + "steam", 600, false), tank().drain(oil, 1000, false)], [600, 600, 0, 0], "it takes 600");
  await wait(260);
  t.eq(tank().fill(oil, 1000, false), 400, "only 400 more fit into the bucket");
  await wait(10);
  let n = 0;
  for (let i = 0; i < 20 && n < 1000; i++) { n += tank().drain(oil, 300, false); await wait(4); }
  t.eq(n, 1000, "one bucket comes out in parts");
  await wait(40);
  t.eq([tank().drain(oil, 1000, false), tank().peek()], [0, ""], "and no more");
});

test("its compressor and lamp take fuel, and only fuel", async (t) => {
  const a = t.put(0, 0, 1, "steel_tank"); t.set(1, 0, 1, "fluid_pipe"); machine(t, 2, 0, 1, "liquid_compressor"); t.set(1, 0, 2, PNC + "kerosene_lamp"); t.set(1, 0, 0, PNC + "liquid_compressor");
  await wait(25);
  a.put(NS + "diesel", 8000, false);
  Object.assign((node(t, 1, 1).connect(4), node(t, 1, 1).conns[4]), { m: 2 }); for (const d of [2, 3, 5]) Object.assign((node(t, 1, 1).connect(d), node(t, 1, 1).conns[d]), { m: 0 });
  node(t, 1, 1).net.ends = null;
  t.ok(await until(() => a.amount <= 2000, 300), `${a.amount} left`);
  t.ok(await until(() => t.dim.getBlock(t.at(1, 0, 2)).permutation.getState(PNC + "light") === 15, 200), "the lamp shines on diesel");
  await wait(20);
  t.eq(items(t, 2, 0, 1)[PNC + "diesel_bucket"] ?? 0, 0, "buckets are emptied");
  const l = t.put(6, 0, 1, "steel_tank"); t.set(7, 0, 1, "fluid_pipe"); machine(t, 8, 0, 1, "liquid_compressor");
  await wait(25);
  l.put(NS + "lubricant", 4000, false);
  Object.assign((node(t, 7, 1).connect(4), node(t, 7, 1).conns[4]), { m: 2 }); Object.assign((node(t, 7, 1).connect(5), node(t, 7, 1).conns[5]), { m: 0 });
  await wait(60);
  t.eq(l.amount + total(node(t, 7, 1)), 4000, "all there");
});

test("its buckets work on the tanks of this mod", async (t) => {
  await wait(1);
  for (const [b, f] of Object.entries(BUCKETS)) t.eq(fluidInBucket(b), f, b);
  const a = t.put(1, 0, 1, "steel_tank"), p = t.player(1, 0, 3);
  await wait(5);
  const inv = p.getComponent("minecraft:inventory").container;
  inv.setItem(0, stack(PNC + "oil_bucket")); p.selectedSlotIndex = 0;
  await click(p, t, [1, 0, 1], "South");
  await wait(5);
  t.eq([a.res, a.amount], [NS + "crude_oil", 1000], "oil");
  t.eq(inv.getItem(0)?.typeId, "minecraft:bucket", "the bucket comes back");
});

test("a smart chest, an etching tank and a pressure chamber interface", async (t) => {
  t.set(0, 0, 1, "minecraft:chest"); t.set(1, 0, 1, "item_pipe"); machine(t, 2, 0, 1, "smart_chest"); machine(t, 1, 0, 2, "etching_tank"); machine(t, 1, 0, 0, "pressure_chamber_interface");
  await wait(25);
  const lit = stack(PNC + "empty_pcb", 1); lit.setLore([{ translate: "pneumaticcraft.gui.tooltip.item.uvLightBox.successChance", with: ["100"] }]);
  t.box(0, 0, 1).setItem(0, lit); t.box(0, 0, 1).setItem(1, stack("copper_nugget", 3));
  const n = node(t, 1, 1);
  Object.assign(n.connect(4), { m: 2, w: false }); Object.assign(n.connect(3), { m: 0, w: false }); Object.assign(n.connect(2), { m: 0, w: false });
  t.ok(await until(() => !Object.keys(chest(t, 0, 0, 1)).length), JSON.stringify(chest(t, 0, 0, 1)));
  t.eq(items(t, 1, 0, 2), { [PNC + "empty_pcb"]: 1 }, "etching tank");
  t.eq(items(t, 1, 0, 0), { [PNC + "copper_nugget"]: 3 }, "as its own nugget");
  t.box(0, 0, 1).setItem(0, stack(PNC + "empty_pcb", 1));
  await wait(40);
  t.eq(chest(t, 0, 0, 1), { [PNC + "empty_pcb"]: 1 }, "a blank board does not go into acid");
  Object.assign(n.connect(5), { m: 0, w: false });
  t.ok(await until(() => items(t, 2, 0, 1)[PNC + "empty_pcb"] === 1), "but into the chest");
});

test("its aerial interface charges this mod's gear", async (t) => {
  await wait(1);
  const g = make(NS + "gravichestplate", { e: 1000 });
  t.eq(read(g).e, 1000, "as it is");
  const l = g.getLore(), i = l.findIndex((x) => / BE \/ /.test(x));
  t.ok(i >= 0, l.join("|"));
  l[i] = l[i].replace(/§7[\d.]+[kMG]? BE/, "§72.50M BE"); g.setLore(l);
  t.eq(read(g).e, 250000, "the higher number counts");
  for (const e of [12, 1004, 99999, 1249600, 123456]) t.eq(read(make(NS + "gravichestplate", { e })).e, e, "rounding gives nothing");
});

test("its liquids and this mod's stand side by side", async (t) => {
  for (let x = 0; x < 9; x++) for (const z of [2, 4]) t.set(x, 0, z, "minecraft:stone");
  t.set(0, 0, 3, "minecraft:stone"); t.set(8, 0, 3, "minecraft:stone");
  t.set(1, 0, 3, PNC + "diesel"); t.set(7, 0, 3, NS + "diesel");
  await wait(80);
  const row = () => [1, 2, 3, 4, 5, 6, 7].map((x) => t.block(x, 0, 3).typeId.slice(0, 1)).join("");
  t.eq(row(), "ppppmmm", "they meet and stop");
  const a = row(); await wait(60);
  t.eq(row(), a, "and stay");
  t.set(4, 0, 7, "fluid_pipe"); t.set(3, 0, 7, PNC + "diesel");
  await wait(60);
  t.eq(t.block(4, 0, 7).typeId, NS + "fluid_pipe", "its liquids do not wash pipes away");
});
