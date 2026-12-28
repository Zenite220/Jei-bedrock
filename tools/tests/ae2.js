// Together with Project Energistics, the port of Applied Energistics 2: ME wires, energy, liquids, items, recipes, EU tunnels.
// Needs AE2=/path/to/unpacked/addon (ABK_BP and ABK_RP).
import { system, ItemTypes, BlockTypes, BlockPermutation, world } from "@minecraft/server";
import { test, wait, stack, layout, click, formOf, count, held, openMachine, view, shut } from "./kit.js";
import { CABLES, DEVICES, TAKERS, EXTRA, CRAFTS, TUNNEL } from "../data/ae2.js";
import { recipeBook } from "../machines/crafter.js";
import { covers, coverKey } from "../core/world.js";
import { useMemoryCard, isWire, expectBus } from "../compat/ae2.js";
import { NS, isShown } from "../core/util.js";
import { open } from "../ui/panel.js";

layout.W = 20; layout.COLS = 4;
const AE = "applied_energistics_2:";
async function until(f, max = 200) { for (let i = 0; i < max; i += 5) { if (f()) return true; await wait(5); } return !!f(); }
const typeAt = (t, x, y, z) => t.dim.getBlock(t.at(x, y, z)).typeId;
const state = (t, x, y, z, s) => t.dim.getBlock(t.at(x, y, z)).permutation.getState(AE + s);
const drops = (t, x, y, z) => { const n = {}; for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(x + 0.5, y + 0.5, z + 0.5), maxDistance: 15 })) { const s = e.getComponent("minecraft:item").itemStack; n[s.typeId] = (n[s.typeId] ?? 0) + s.amount; } return n; };

test("every id this port knows exists", async (t) => {
  await wait(1);
  const ids = [...Object.values(CABLES), ...Object.keys(CABLES).map((w) => NS + w), TUNNEL, ...Object.values(EXTRA).flat().flatMap((r) => [...r[3], ...r[4]].flatMap((x) => x[0]))];
  t.eq([...new Set(ids)].filter((i) => !ItemTypes.get(i)), [], "items");
  // in version 1.0.388 the game itself refuses the blocks of the crafting CPUs (too many entries in bone_visibility)
  t.eq([...DEVICES, ...TAKERS, ...Object.values(CABLES)].filter((i) => !BlockTypes.get(i) && !/:(crafting_(unit|accelerator|monitor)|\d+k_crafting_storage)$/.test(i)), [], "blocks");
  t.eq(Object.values(EXTRA).flat().length + CRAFTS.crafting.length, 184 + 1, "recipes");
  for (const [type, rows] of Object.entries(EXTRA)) for (const r of rows) t.eq(recipeBook(type).all.filter((x) => x[0] === r[0]).length, 1, r[0]);
});

test("an ME wire becomes a cable of the network", async (t) => {
  t.set(1, 0, 1, NS + "me_wire"); t.set(2, 0, 1, NS + "blue_me_wire"); t.set(3, 0, 1, NS + "red_me_wire"); t.set(1, 0, 2, AE + "controller");
  t.ok(await until(() => typeAt(t, 1, 0, 1) === AE + "fluix_glass_cable" && typeAt(t, 2, 0, 1) === AE + "blue_glass_cable"), typeAt(t, 1, 0, 1));
  t.ok(await until(() => state(t, 1, 0, 1, "cs") === 1 && state(t, 1, 0, 1, "ce") === 1), "joins the controller and the blue one");
  t.eq(state(t, 2, 0, 1, "ce"), 0, "blue and red stay apart");
  t.ok(covers.has(coverKey(t.dim.id, ...Object.values(t.at(1, 0, 1)))), "remembered");
  t.eq(t.inst(1, 0, 1).nodes.map((n) => n.type), ["me_wire"], "nodes");
});

test("pipes beside an ME wire", async (t) => {
  t.set(1, 0, 1, NS + "me_wire"); await wait(10);
  const h = t.inst(1, 0, 1);
  t.eq([h.canAdd("blue_me_wire"), h.canAdd("item_pipe")], [false, true], "one wire in a block");
  h.add("item_pipe"); h.add("tin_cable");
  t.eq(h.canAdd("fluid_pipe"), false, "three at most");
  t.set(2, 0, 1, "minecraft:chest"); t.set(0, 0, 1, NS + "item_pipe"); await wait(30);
  t.eq(typeAt(t, 1, 0, 1), AE + "fluix_glass_cable", "the cable stays");
  t.ok(h.nodeOf("item_pipe").links & 16, "the item pipes are joined");
  const e = t.dim.getEntities({ type: NS + "pipe_bundle", location: t.at(1.5, 0, 1.5), maxDistance: 0.5 })[0];
  t.ok(e, "the pipes are drawn"); t.eq(e?.getProperty("mi:t0"), 0, "the wire is not"); t.ok(e?.getProperty("mi:t1") > 0, "the item pipe is");
  h.remove(h.wire); await wait(5);
  t.eq(typeAt(t, 1, 0, 1), NS + "pipe_bundle", "without the wire a bundle is left");
  t.ok(!covers.has(coverKey(t.dim.id, ...Object.values(t.at(1, 0, 1)))), "forgotten");
  h.add("lime_me_wire"); await wait(10);
  t.eq(typeAt(t, 1, 0, 1), AE + "lime_glass_cable", "and added again");
  h.remove(h.nodeOf("item_pipe")); h.remove(h.nodeOf("tin_cable")); await wait(5);
  t.eq([typeAt(t, 1, 0, 1), h.id], [AE + "lime_glass_cable", NS + "lime_me_wire"], "only the wire");
});

test("breaking an ME wire gives the ME wire, never a cable", async (t) => {
  for (const [x, how] of [[1, "destroy"], [1, "air"], [1, "explosion"]]) {
    t.set(x, 0, 1, NS + "purple_me_wire"); await wait(10);
    t.inst(x, 0, 1).add("item_pipe"); await wait(5);
    const p = t.at(x, 0, 1);
    if (how === "destroy") t.dim.runCommand(`setblock ${p.x} ${p.y} ${p.z} air destroy`);
    else if (how === "air") t.dim.getBlock(p).setType("minecraft:air");
    else t.dim.createExplosion(t.at(x + 0.5, 1.2, 1.5), 3, { breaksBlocks: true });
    await wait(how === "explosion" ? 12 : 45);
    const d = drops(t, x, 0, 1);
    t.eq([d[NS + "purple_me_wire"], d[AE + "purple_glass_cable"], d[NS + "item_pipe"]], [1, undefined, 1], how);
    for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(x, 0, 1), maxDistance: 15 })) e.remove();
    if (how === "explosion") t.ok(!isWire(typeAt(t, x, 0, 1)), "blown up");
  }
});

test("a wire painted with a colour applicator keeps being one", async (t) => {
  t.set(1, 0, 1, NS + "me_wire"); await wait(10);
  t.dim.getBlock(t.at(1, 0, 1)).setPermutation(BlockPermutation.resolve(AE + "green_glass_cable"));
  t.ok(await until(() => t.inst(1, 0, 1)?.nodes?.[0].type === "green_me_wire"), "type");
});

test("energy for its network", async (t) => {
  const a = t.put(0, 0, 1, "lv_storage_unit"); t.set(1, 0, 1, "tin_cable"); t.set(2, 0, 1, AE + "energy_acceptor"); t.set(3, 0, 1, AE + "energy_cell");
  await wait(20);
  a.eu = 30000; const start = a.eu;
  a.setState?.("mi:output", 5);
  for (let d = 0; d < 6; d++) { a.setState("mi:output", d); a.readStates(); if (a.out === 5) break; }
  t.ok(await until(() => start - a.eu > 5000, 400), `left ${a.eu}`);
  t.ok(await until(() => state(t, 3, 0, 1, "fullness") > 0 || state(t, 3, 0, 1, "charge") > 0 || state(t, 3, 0, 1, "power") > 0, 400), JSON.stringify(t.dim.getBlock(t.at(3, 0, 1)).permutation.getAllStates()));
});

test("the liquid of a tank on the shared scoreboards", async (t) => {
  t.set(1, 0, 1, NS + "bronze_tank"); await wait(5);
  const k = t.inst(1, 0, 1); k.put(NS + "crude_oil", 3000, false); await wait(20);
  const e = () => t.dim.getEntitiesAtBlockLocation(t.at(1, 0, 1))[0], ob = (n) => world.scoreboard.getObjective(n), score = (n) => ob(n)?.getScore(e());
  t.ok(!k.link, "nothing beside it asks");
  t.set(2, 0, 1, AE + "fluix_glass_cable"); await wait(30);
  t.eq([score("fluid_0"), score("fluidCap_0"), e().getTags().filter((x) => x.startsWith("fluid0Type"))], [3000, k.capacity(), ["fluid0Type:crude_oil"]], "shown");
  ob("fluid_0").setScore(e(), 2000); await wait(2); t.eq(k.amount, 2000, "taken");
  ob("fluid_0").setScore(e(), 3500); t.eq(k.pull(NS + "crude_oil", 500, false), 500, "counted before anything else"); t.eq([k.amount, score("fluid_0")], [3000, 3000], "brought");
  ob("fluid_0").setScore(e(), 0); await wait(2); t.eq([k.amount, k.res], [0, ""], "empty"); await wait(10);
  t.ok(e(), "still there"); for (const x of e().getTags()) e().removeTag(x); e().addTag("fluid0Type:water"); ob("fluid_0").setScore(e(), 750); await wait(2);
  t.eq([k.amount, k.res], [750, "minecraft:water"], "water");
  k.pull("minecraft:water", 750, false); await wait(6);
  for (const x of e().getTags()) e().removeTag(x); e().addTag("fluid0Type:xp"); ob("fluid_0").setScore(e(), 100); await wait(6);
  t.eq([k.amount, k.put("minecraft:water", 10, false), score("fluid_0")], [0, 0, 100], "a liquid it does not know waits");
  ob("fluid_0").setScore(e(), 0); await wait(6); t.eq(k.put("minecraft:water", 10, false), 10, "and can be taken back");
  t.set(2, 0, 1, "minecraft:air"); await wait(30); t.ok(!k.link, "let go"); t.eq(k.amount, 10, "kept");
});

test("EU tunnels find each other along the cables", async (t) => {
  const a = t.put(0, 0, 1, "superconductor_storage_unit"); t.set(1, 0, 1, "superconductor_cable"); t.set(2, 0, 1, TUNNEL); t.set(3, 0, 1, AE + "controller");
  for (let x = 4; x < 8; x++) t.set(x, 0, 1, x % 2 ? NS + "me_wire" : NS + "blue_me_wire");
  t.set(8, 0, 1, TUNNEL); t.set(9, 0, 1, "superconductor_cable"); const b = t.put(10, 0, 1, "superconductor_storage_unit"); t.set(6, 0, 3, TUNNEL);
  await wait(20);
  for (let d = 0; d < 6; d++) { a.setState("mi:output", d); a.readStates(); if (a.out === 5) break; }
  for (let d = 0; d < 6; d++) { b.setState("mi:output", d); b.readStates(); if (b.out === 5) break; }
  const i = t.inst(2, 0, 1), o = t.inst(8, 0, 1), far = t.inst(6, 0, 3);
  i.f = 77; o.f = 77; o.end = true; far.f = 77; far.end = true; for (const x of [i, o, far]) { x.dirty = true; x.look = 0; x.calm = false; }
  a.eu = 5e6; const sum = () => a.eu + b.eu + o.held + t.inst(1, 0, 1).nodes[0].net.amount + t.inst(9, 0, 1).nodes[0].net.amount;
  t.ok(await until(() => b.eu > 1e6, 300), `arrived: ${b.eu}, ways out: ${i.ends().length}`);
  t.eq([i.ends().length, sum()], [1, 5e6], "the one without a cable is not found and nothing is lost");
  t.dim.runCommand(`setblock ${Object.values(t.at(8, 0, 1)).join(" ")} air destroy`); await wait(5);
  t.eq(drops(t, 8, 0, 1)[TUNNEL], 1, "drops itself");
  t.eq(i.energyHandler(4).receive(1000, false), 0, "nowhere to go");
});

test("machine recipes with its items", async (t) => {
  const m = t.put(1, 0, 1, "assembler"); m.eu = m.capacity();
  t.box(1, 0, 1).setItem(0, stack(AE + "quartz_fiber", 4)); t.box(1, 0, 1).setItem(1, stack(NS + "bronze_curved_plate", 2)); t.box(1, 0, 1).setItem(2, stack(AE + "red_glass_cable", 2));
  t.ok(await until(() => { m.eu = m.capacity(); const c = t.box(1, 0, 1); for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === NS + "me_wire" && c.getItem(i).amount === 16) return true; return false; }, 300), "16 ME wires");
});

const part = (t, x, y, z, face, name, cfg = {}) => { expectBus(AE + name, t.dim.getBlock(t.at(x, y, z))); system.sendScriptEvent("mitest:part", JSON.stringify([t.dim.id, ...Object.values(t.at(x, y, z)), face, name, cfg])); };
const inBox = (c, id) => { let n = 0; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s?.typeId === id && !isShown(s)) n += s.amount; } return n; };

test("its buses on ME wires, with machines", async (t) => {
  // chest (storage bus) - wire - wire - export bus -> macerator above, import bus <- the macerator's plates
  t.set(0, 0, 1, "minecraft:chest"); t.set(1, 0, 1, NS + "me_wire"); t.set(2, 0, 1, NS + "red_me_wire"); t.set(3, 0, 1, NS + "red_me_wire"); t.set(1, 0, 2, AE + "creative_energy_cell");
  const m = t.put(2, 1, 1, "electric_macerator"); t.set(3, 1, 1, NS + "me_wire"); await wait(20);
  part(t, 1, 0, 1, "west", "storage_bus"); part(t, 2, 0, 1, "up", "export_bus", { f: ["minecraft:raw_iron"] }); part(t, 3, 1, 1, "west", "import_bus", { f: [NS + "iron_dust"] });
  const chest = t.box(0, 0, 1); chest.setItem(0, stack("minecraft:raw_iron", 10));
  const dust = () => inBox(chest, NS + "iron_dust");
  t.ok(await until(() => { m.eu = m.capacity(); return dust() >= 3; }, 900), `raw iron left ${inBox(chest, "minecraft:raw_iron")}, dust ${dust()}, parts ${state(t, 2, 0, 1, "cu")}`);
  t.eq(typeAt(t, 2, 0, 1), AE + "red_glass_cable", "still a wire with a part"); t.eq(state(t, 2, 0, 1, "cu"), 2, "the part is known as one");
});

test("its buses on ME wires, with tanks", async (t) => {
  // tank A <- storage bus - wire - import bus <- tank B; export bus -> tank C (water only)
  t.set(0, 0, 1, NS + "steel_tank"); t.set(1, 0, 1, NS + "me_wire"); t.set(2, 0, 1, NS + "me_wire"); t.set(3, 0, 1, NS + "bronze_tank"); t.set(1, 0, 2, AE + "creative_energy_cell"); t.set(2, 1, 1, NS + "bronze_tank");
  await wait(5);
  const a = t.inst(0, 0, 1), b = t.inst(3, 0, 1), c = t.inst(2, 1, 1), sum = () => a.amount + b.amount + c.amount;
  b.put(NS + "diesel", 4000, false); await wait(40);
  part(t, 1, 0, 1, "west", "storage_bus"); part(t, 2, 0, 1, "east", "import_bus");
  t.ok(await until(() => a.amount === 4000 && b.amount === 0, 400), `diesel ${a.amount} ${b.amount}`);
  t.eq([a.res, sum()], [NS + "diesel", 4000], "all of it, once");
  part(t, 2, 0, 1, "up", "export_bus", { f: ["fluid:diesel"] });
  t.ok(await until(() => c.amount >= 1000, 300), `exported ${c.amount}`);
  await wait(3); t.eq([c.res, sum()], [NS + "diesel", 4000], "none lost");
});

test("a player and ME wires", async (t) => {
  const p = t.player(2, 0, 4), hand = (id, n = 1) => { p.getComponent("minecraft:inventory").container.setItem(p.selectedSlotIndex, id && stack(id, n)); };
  t.set(2, 0, 0, "minecraft:stone"); t.set(1, 0, 1, "minecraft:chest"); t.set(2, 0, 1, NS + "me_wire"); await wait(12);
  const h = () => t.inst(2, 0, 1), mid = { x: 0.5, y: 0.5, z: 0.62 };
  hand(NS + "red_me_wire", 2); await click(p, t, [2, 0, 1], "South", mid); await wait(3);
  t.eq([h().nodes.length, typeAt(t, 2, 0, 2)], [1, AE + "red_glass_cable"], "a second wire does not go in: it stands in front"); t.dim.getBlock(t.at(2, 0, 2)).setType("minecraft:air"); await wait(8);
  hand(NS + "item_pipe", 1); await click(p, t, [2, 0, 1], "South", mid);
  t.eq(h().nodes.map((n) => n.type), ["me_wire", "item_pipe"], "an item pipe does"); t.eq(held(p), undefined, "and is used up");
  h().nodeOf("item_pipe").connect(4); h().connectionsChanged(); await wait(2);
  hand(NS + "iron_dust"); await click(p, t, [2, 0, 1], "South", mid); t.ok(formOf(p), "a click opens the pipe");      // a simulated player with an empty hand causes no event on a block without a use of its own
  hand(AE + "fluix_crystal"); open.delete(p.id); await click(p, t, [2, 0, 1], "South", mid); t.ok(!open.get(p.id), "items of the other add-on are left to it");
  hand(NS + "wrench"); p.isSneaking = true; await wait(2);
  await click(p, t, [2, 0, 1], "South", mid); t.eq(h().nodes.map((n) => n.type), ["me_wire"], "the wrench takes the pipe first");
  part(t, 2, 0, 1, "up", "import_bus"); t.ok(await until(() => state(t, 2, 0, 1, "cu") === 2), "a part");
  await click(p, t, [2, 0, 1], "South", mid); t.eq(typeAt(t, 2, 0, 1), AE + "fluix_glass_cable", "stays while something is attached");
  t.set(4, 0, 1, NS + "me_wire"); await wait(12); await click(p, t, [4, 0, 1], "South", mid); await wait(3);
  t.eq(typeAt(t, 4, 0, 1), "minecraft:air", "taken down"); await wait(30);
  t.eq((drops(t, 3, 0, 1)[NS + "me_wire"] ?? 0) + count(p, NS + "me_wire"), 1, "as an ME wire"); p.isSneaking = false;
  for (const mode of ["Survival", "Creative"]) {
    const q = t.player(7, 0, 3, mode); t.set(7, 0, 1, NS + "cyan_me_wire"); await wait(12);
    q.lookAtBlock(t.at(7, 0, 1)); await wait(2); q.breakBlock(t.at(7, 0, 1), 4); t.ok(await until(() => typeAt(t, 7, 0, 1) === "minecraft:air", 200), "broken"); await wait(40);
    const d = drops(t, 7, 0, 1), all = (id) => (d[id] ?? 0) + count(q, id) + count(p, id);
    t.eq([all(NS + "cyan_me_wire"), all(AE + "cyan_glass_cable")], [mode === "Creative" ? 0 : 1, 0], mode);
    for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(7, 0, 1), maxDistance: 5 })) e.remove();
    q.getComponent("minecraft:inventory").container.clearAll(); p.getComponent("minecraft:inventory").container.clearAll();
  }
});

test("a player links tunnels with the memory card", async (t) => {
  const p = t.player(2, 0, 4), c = p.getComponent("minecraft:inventory").container;
  t.set(1, 0, 1, TUNNEL); t.set(3, 0, 1, TUNNEL); await wait(3); c.setItem(p.selectedSlotIndex, stack(AE + "memory_card"));
  const a = t.inst(1, 0, 1), b = t.inst(3, 0, 1);
  await click(p, t, [3, 0, 1], "South"); t.eq(b.f, 0, "an empty card does nothing");
  p.isSneaking = true; await wait(2); await click(p, t, [1, 0, 1], "South"); p.isSneaking = false; await wait(2);
  t.ok(a.f > 0 && !a.end, "the way in"); await click(p, t, [3, 0, 1], "South"); t.eq([b.f, b.end], [a.f, true], "the way out");
});

test("a bus without a filter takes products, never ingredients", async (t) => {
  t.set(0, 0, 1, "minecraft:chest"); t.set(1, 0, 1, NS + "me_wire"); t.set(1, 0, 2, AE + "creative_energy_cell"); t.set(2, 0, 1, NS + "me_wire");
  const m = t.put(3, 0, 1, "electric_macerator"); t.box(3, 0, 1).setItem(0, stack("minecraft:raw_iron", 10)); await wait(15);
  part(t, 1, 0, 1, "west", "storage_bus"); part(t, 2, 0, 1, "east", "import_bus"); part(t, 1, 0, 1, "up", "export_bus");
  t.ok(await until(() => m.vault, 100), "guarded");
  t.eq([t.box(3, 0, 1).getItem(0), m.cont.getItem(0)?.amount], [undefined, 10], "out of reach, but there");
  t.box(3, 0, 1).setItem(5, stack("minecraft:raw_iron", 4)); t.box(3, 0, 1).setItem(0, stack("minecraft:raw_iron", 3)); m.scan(); await wait(10); m.scan(); await wait(10); m.scan();
  t.eq([m.counts[0], t.box(3, 0, 1).emptySlotsCount], [17, 54], "what comes in from outside joins it");
  const chest = t.box(0, 0, 1), dust = () => inBox(chest, NS + "iron_dust");
  t.ok(await until(() => { m.eu = m.capacity(); return dust() >= 3; }, 900), `dust ${dust()}`);
  t.eq(inBox(chest, "minecraft:raw_iron"), 0, "no raw iron in the network");
  const left = m.counts[0], saved = m.serialize().v; t.eq(saved, [[0, "minecraft:raw_iron", left]].map(([i, id, n]) => [i, saved[0][1], n]), "saved"); t.ok(left > 0 && left < 17, "used");
  t.dim.getBlock(t.at(2, 0, 1)).setType("minecraft:air"); t.ok(await until(() => !m.vault, 60), "let go"); t.eq(t.box(3, 0, 1).getItem(0)?.amount, m.counts[0], "back in the container");
  t.set(2, 0, 1, NS + "me_wire"); await wait(15); part(t, 2, 0, 1, "east", "import_bus"); t.ok(await until(() => m.vault, 100), "again");
  m.eu = 0; await wait(10); m.scan(); const n = m.counts[0]; t.dim.runCommand(`setblock ${Object.values(t.at(3, 0, 1)).join(" ")} air destroy`); await wait(5);
  t.eq(drops(t, 3, 0, 1)["minecraft:raw_iron"] ?? 0, n, "falls out");
});

test("barrels and its buses", async (t) => {
  // barrel A <- storage bus - wire - import bus <- barrel B
  const ore = "minecraft:cobblestone", a0 = t.put(0, 0, 1, "steel_barrel"), b0 = t.put(3, 0, 1, "bronze_barrel"); b0.putStack(stack(ore), 1500, true); a0.putStack(stack(ore), 100, true);
  t.set(1, 0, 1, NS + "me_wire"); t.set(2, 0, 1, NS + "me_wire"); t.set(1, 0, 2, AE + "creative_energy_cell"); await wait(15);
  const a = t.inst(0, 0, 1), b = t.inst(3, 0, 1), all = () => { a.count(); b.count(); return a.amount + b.amount; };
  part(t, 1, 0, 1, "west", "storage_bus"); t.ok(await until(() => a.open, 60), "open"); t.eq([typeAt(t, 0, 0, 1), a.amount, a.shown], [NS + "steel_barrel_with_bus", 100, 100], "with a container");
  part(t, 2, 0, 1, "east", "import_bus"); t.ok(await until(() => b.open, 60), "open too");
  t.ok(await until(() => a.amount >= 116, 200), `moved ${a.amount}`); t.eq(all(), 1600, "none lost");
  const pipe = a.pull(ore, 90, false); t.eq([pipe, all()], [90, 1510], "a pipe takes from it as before"); a.put(ore, 90, false, true); t.eq(all(), 1600, "and brings");
  a.put(ore, 6000, false, true); await wait(6); t.ok(a.shown <= 27 * 64 && a.shown > 500, `shown ${a.shown}`); const before = a.amount; const box = t.box(0, 0, 1); box.setItem(3, undefined); box.setItem(4, undefined); const was = a.had[3] + a.had[4]; a.count(); t.eq(a.amount, before - was, "taken from outside");
  a.put(ore, 1e6, false, true); t.eq(a.amount, a.capacity(), "full"); await wait(6); t.eq(box.emptySlotsCount, 0, "a full one offers no room"); t.eq(box.addItem(stack(ore, 64))?.amount, 64, "really"); a.pull(ore, 5, false); await wait(6);
  const had = all(), left = box.addItem(stack(ore, 64))?.amount ?? 0; t.eq([all(), a.amount], [had + 64 - left, a.capacity()], `room for five, here or for the network: ${left}`);
  const total = all(); part(t, 1, 0, 1, "up", "export_bus"); t.dim.runCommand(`setblock ${Object.values(t.at(0, 0, 1)).join(" ")} air destroy`); await wait(8);
  let n = 0; for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(0, 0, 1), maxDistance: 4 })) { const s = e.getComponent("minecraft:item").itemStack; if (s.typeId === ore) n += s.amount; else if (s.typeId === NS + "steel_barrel") n += JSON.parse(s.getComponent("minecraft:block_dynamic_properties").get("s") ?? "{}").a ?? 0; else if (s.typeId.includes("with_bus")) n = NaN; }
  t.eq(n + b.amount, total, "blown away: contents on the ground and in the barrel");
  t.dim.getBlock(t.at(2, 0, 1)).setType("minecraft:air"); t.ok(await until(() => !b.open, 60), "closed"); t.eq([typeAt(t, 3, 0, 1), t.inst(3, 0, 1).amount], [NS + "bronze_barrel", b.amount], "as before");
});

test("a barrel of one stack, and items that do not stack", async (t) => {
  const i = t.put(0, 0, 1, "iron_barrel"), s = t.put(3, 0, 1, "bronze_barrel"); i.putStack(stack("minecraft:dirt"), 40, true); for (let k = 0; k < 5; k++) s.putStack(stack("minecraft:iron_sword"), 1, true);
  for (const x of [1, 2]) t.set(x, 0, 1, NS + "me_wire"); await wait(15); part(t, 1, 0, 1, "west", "storage_bus"); part(t, 2, 0, 1, "east", "storage_bus"); t.ok(await until(() => i.open && s.open, 80), "open"); await wait(5);
  t.eq([t.box(0, 0, 1).size, i.amount, inBox(t.box(3, 0, 1), "minecraft:iron_sword")], [1, 40, 5], "contents"); t.box(0, 0, 1).addItem(stack("minecraft:dirt", 64)); await wait(6); t.eq(i.amount, 64, "one stack");
});

test("pipes against its buses", async (t) => {
  // chest -> item pipe -> import bus - wire - storage bus -> chest; export bus -> pipe -> chest
  t.set(0, 0, 1, "minecraft:chest"); t.set(1, 0, 1, NS + "item_pipe"); t.set(2, 0, 1, NS + "me_wire"); t.set(3, 0, 1, NS + "me_wire"); t.set(4, 0, 1, "minecraft:chest"); t.set(3, 0, 2, AE + "creative_energy_cell");
  t.set(2, 1, 1, NS + "red_item_pipe"); t.set(2, 2, 1, "minecraft:chest"); await wait(15);
  part(t, 2, 0, 1, "west", "import_bus"); part(t, 3, 0, 1, "east", "storage_bus"); t.ok(await until(() => state(t, 2, 0, 1, "cw") === 2, 60), "the bus is there"); await wait(45);
  const p = t.inst(1, 0, 1), n = p.nodes[0]; n.connect(4).m = 2; t.ok(n.connect(5), "joins the bus"); p.connectionsChanged();
  for (const c of Object.values(n.conns)) c.w = false; t.box(0, 0, 1).setItem(0, stack("minecraft:gold_ingot", 40));
  t.ok(await until(() => typeAt(t, 1, 0, 1) === NS + "pipe_station", 60), "with a container");
  t.ok(await until(() => inBox(t.box(4, 0, 1), "minecraft:gold_ingot") === 40, 500), `arrived ${inBox(t.box(4, 0, 1), "minecraft:gold_ingot")}`);
  part(t, 2, 0, 1, "up", "export_bus", { f: ["minecraft:gold_ingot"] }); t.ok(await until(() => state(t, 2, 0, 1, "cu") === 2, 60), "export bus"); await wait(45);
  const q = t.inst(2, 1, 1), k = q.nodes[0]; k.connect(0).m = 2; k.connect(1); for (const c of Object.values(k.conns)) c.w = false; q.connectionsChanged();
  t.ok(await until(() => inBox(t.box(2, 2, 1), "minecraft:gold_ingot") >= 16, 500), `out ${inBox(t.box(2, 2, 1), "minecraft:gold_ingot")}`);
  const gold = () => inBox(t.box(4, 0, 1), "minecraft:gold_ingot") + inBox(t.box(2, 2, 1), "minecraft:gold_ingot") + (q.box ? inBox(q.box, "minecraft:gold_ingot") : 0); t.eq(gold(), 40, "none lost");
  p.add("tin_cable"); await wait(5); t.eq([p.nodes.length, typeAt(t, 1, 0, 1)], [2, NS + "pipe_station"], "another pipe in the block");
  t.dim.getBlock(t.at(2, 0, 1)).setType("minecraft:air"); p.box.setItem(2, stack("minecraft:stick", 3)); t.ok(await until(() => typeAt(t, 1, 0, 1) === NS + "pipe_bundle", 80), "closed"); await wait(2); const fell = drops(t, 1, 0, 1)["minecraft:stick"] ?? 0, went = inBox(t.box(4, 0, 1), "minecraft:stick"); t.eq(fell + went, 3, `what waited falls out ${fell}, or its network had it just before: ${went}`);
  p.remove(p.nodeOf("tin_cable")); await wait(3); t.eq(typeAt(t, 1, 0, 1), NS + "item_pipe", "a plain pipe");
});


test("a machine with its screen open beside a bus, and taking the bus away meanwhile", async (t) => {
  t.set(0, 0, 1, "minecraft:chest"); t.set(1, 0, 1, NS + "me_wire"); t.set(1, 0, 2, AE + "creative_energy_cell"); t.set(2, 0, 1, NS + "me_wire"); const m = t.put(3, 0, 1, "electric_macerator"); const p = t.player(4, 0, 2); await wait(15);
  t.box(3, 0, 1).setItem(0, stack("minecraft:raw_iron", 20)); part(t, 1, 0, 1, "west", "storage_bus"); part(t, 2, 0, 1, "east", "import_bus"); t.ok(await until(() => m.vault, 60), "guarded"); await wait(30);
  await openMachine(p, m); await wait(4); t.eq([!!m.home, m.cont.getItem(0)?.amount, m.counts[0], Object.keys(m.vault.held).length], [true, 20, 20, 0], "the items lie in the screen");
  m.cont.setItem(0, stack("minecraft:raw_iron", 15)); t.box(3, 0, 1).setItem(7, stack("minecraft:raw_iron", 2)); await wait(20); const all = () => inBox(m.cont, "minecraft:raw_iron") + (m.home ? inBox(t.box(3, 0, 1), "minecraft:raw_iron") : 0);
  t.eq([all() + inBox(t.box(0, 0, 1), "minecraft:raw_iron")], [17], "none lost");
  await shut(m); await until(() => !m.home, 100); m.scan(); t.eq([!!m.home, all() + inBox(t.box(0, 0, 1), "minecraft:raw_iron"), t.box(3, 0, 1).emptySlotsCount], [false, 17, 54], "closed: out of reach again");
  await view(p, m); await wait(4); t.ok(m.home, "open again"); t.dim.getBlock(t.at(2, 0, 1)).setType("minecraft:air"); await wait(45); t.eq([!!m.vault, m.cont.getItem(0) ? m.cont.getItem(0).amount : 0], [false, m.counts[0]], "without the bus, still open");
});

test("a barrel with a container and other things: hammer, pipes, player, save", async (t) => {
  t.set(1, 0, 1, NS + "me_wire"); const b = t.put(2, 0, 1, "bronze_barrel"); await wait(10); part(t, 1, 0, 1, "east", "storage_bus"); t.ok(await until(() => b.open, 60), "open");
  t.box(2, 0, 1).addItem(stack("minecraft:oak_log", 30)); await wait(6); t.eq([b.res, b.amount], ["minecraft:oak_log", 30], "an empty one takes the first item"); 
  t.box(2, 0, 1).setItem(26, stack("minecraft:stone", 5)); await wait(6); t.eq([b.amount, b.serialize().a, b.serialize().w], [30, 30, b.shown], "something else is not counted");
  t.eq(b.toStack().typeId, NS + "bronze_barrel", "the item is the ordinary one"); const p = t.player(2, 0, 3); await wait(5);
  t.set(2, 0, 0, NS + "item_pipe"); t.set(1, 0, 0, "minecraft:chest"); await wait(5); const n = t.inst(2, 0, 0).nodes[0]; n.connect(3).m = 2; n.connect(4); for (const c of Object.values(n.conns)) c.w = false; t.inst(2, 0, 0).connectionsChanged();
  t.ok(await until(() => inBox(t.box(1, 0, 0), "minecraft:oak_log") === 30, 300), "a pipe empties it"); await wait(6); t.eq([b.amount, b.res, inBox(t.box(2, 0, 1), "minecraft:oak_log")], [5, "minecraft:stone", 0], "empty of logs: now it takes what was waiting");
  t.box(2, 0, 1).setItem(3, undefined); await wait(6); const own = b.amount; const free = [...Array(27).keys()].find((i) => !t.box(2, 0, 1).getItem(i)); t.box(2, 0, 1).setItem(free, stack("minecraft:dirt", 7)); await wait(6); b.setOpen(false); await wait(2); t.eq([drops(t, 2, 0, 1)["minecraft:dirt"], b.amount, typeAt(t, 2, 0, 1)], [7, own, NS + "bronze_barrel"], "what does not belong falls out"); p.remove?.();
});
