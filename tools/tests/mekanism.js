// Together with the Mekanism add-on: shared items, recipes, energy, pipes both ways. Needs MEKANISM=/path/to/unpacked/addon.
import { ItemTypes, world } from "@minecraft/server";
import { test, wait, stack, click, count, layout } from "./kit.js";
import { ALIKE, TWINS, INPUTS, HAMMER, CRAFT_INPUTS, EXTRA, SLOTS } from "../data/mekanism.js";
import { HAMMER_RECIPES } from "../data/gear.js";
import { CRAFT } from "../data/book.js";
import { recipeBook } from "../machines/crafter.js";
import { hammer, hammerRecipes } from "../ui/gear.js";
import { machineAt } from "../core/neighbours.js";
import { storeOf } from "../compat/energy.js";
import { NS, isShown } from "../core/util.js";

layout.W = 20; layout.COLS = 4;
const MEK = "mekanism:";
const entityAt = (t, x, y, z) => t.dim.getEntitiesAtBlockLocation(t.at(x, y, z)).find((e) => e.scoreboardIdentity && Math.floor(e.location.x) === t.o.x + x && Math.floor(e.location.z) === t.o.z + z);
const score = (e, n) => world.scoreboard.getObjective(n).getScore(e.scoreboardIdentity) ?? 0;
const de = (e) => score(e, "energy") * 10 ** score(e, "energyExp");
const all = (c) => { const n = {}; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s && !isShown(s) && !s.typeId.startsWith(MEK + "ui_")) n[s.typeId.replace(NS, "")] = (n[s.typeId.replace(NS, "")] ?? 0) + s.amount; } return n; };
async function until(f, max = 200) { for (let i = 0; i < max; i += 5) { if (f()) return true; await wait(5); } return !!f(); }
const line = (t, type, x0, x1, z) => { for (let x = x0; x <= x1; x++) t.set(x, 0, z, type); };
const node = (t, x, z) => t.inst(x, 0, z).nodes[0];

test("every Mekanism id this port knows exists", async (t) => {
  await wait(1);
  const ids = [...ALIKE.flat(), ...Object.keys(TWINS), ...Object.values(TWINS), ...Object.values(EXTRA).flat().flatMap((r) => [...r[3], ...r[4]].flatMap((x) => x[0])), ...Object.values(SLOTS).flatMap((s) => s[0].flatMap((x) => (typeof x[1] === "string" ? [] : x[1])))];
  const bad = [...new Set(ids)].filter((i) => !i.startsWith("minecraft:") && !ItemTypes.get(i));      // a few vanilla ids in its own lists do not exist
  t.eq(bad.filter((i) => ALIKE.flat().includes(i)), [], "tags");
  t.eq(bad, [], "all");
  t.checks += new Set(ids).size;
});

test("recipes take Mekanism's items wherever the tag is shared", async (t) => {
  await wait(1);
  for (const [type, rows] of Object.entries(INPUTS)) {
    const by = new Map(recipeBook(type).all.map((r) => [r[0], r]));
    for (const [id, i, tag] of rows) for (const x of ALIKE[tag]) t.ok([by.get(id)[3][i][0]].flat().includes(x), `${type} ${id} ${x}`);
  }
  for (const [type, rows] of Object.entries(EXTRA)) for (const r of rows) t.eq(recipeBook(type).all.filter((x) => x[0] === r[0]).length, 1, r[0]);
  const ham = new Map(HAMMER_RECIPES.map((r) => [r[0], r])), craft = new Map(CRAFT.crafting.map((r) => [r[0], r]));
  for (const [id, tag] of HAMMER) for (const x of ALIKE[tag]) t.ok(ham.get(id)[1].includes(x) && hammerRecipes(x, true).length, `hammer ${id} ${x}`);
  for (const [id, i, tag] of CRAFT_INPUTS.crafting) for (const x of ALIKE[tag]) t.ok([craft.get(id)[1][i][0]].flat().includes(x), `crafting ${id} ${x}`);
  const total = Object.values(ALIKE).flat().length;
  t.ok(total > 40, "tags");
});

test("a macerator crushes osmium and Mekanism's tin", async (t) => {
  const jobs = [["osmium_ore", MEK + "raw_osmium", 3], ["deepslate_osmium_ore", MEK + "raw_osmium", 3], ["osmium_ingot", MEK + "osmium_dust", 1], ["raw_osmium", MEK + "osmium_dust", 1], ["tin_ingot", NS + "tin_dust", 1]];
  const ms = jobs.map(([id], k) => { const m = t.put(k * 2, 0, 1, "electric_macerator"); m.eu = m.capacity(); t.box(k * 2, 0, 1).setItem(0, stack(MEK + id)); return m; });
  await wait(20);
  await until(() => { for (const m of ms) m.eu = m.capacity(); return ms.every((m) => !m.counts[0] && !m.active); }, 260);
  jobs.forEach(([id, out, n], k) => {
    const got = all(t.box(k * 2, 0, 1))[out.replace(NS, "")] ?? 0;
    t.ok(got === n || (id === "raw_osmium" && got === 2), `${id}: ${JSON.stringify(all(t.box(k * 2, 0, 1)))}`);
  });
});

test("the forge hammer takes Mekanism's ingots", async (t) => {
  const p = t.player(1, 0, 1);
  await wait(5);
  t.set(3, 0, 3, "forge_hammer");
  const [id, tag] = HAMMER.find(([, k]) => ALIKE[k][0] === MEK + "steel_ingot") ?? HAMMER[0], r = HAMMER_RECIPES.find((x) => x[0] === id), from = ALIKE[tag][0];
  p.getComponent("minecraft:inventory").container.addItem(stack(from, r[2]));
  if (r[3]) p.getComponent("minecraft:inventory").container.addItem(stack("iron_hammer"));
  t.eq(hammer(p, from, r, 1), 1, id);
  t.eq([count(p, r[4]), count(p, from)], [r[5], 0], "result");
});

test("cables feed machines and cubes, and nothing comes back", async (t) => {
  const a = t.put(0, 0, 1, "lv_storage_unit");
  line(t, "copper_cable", 1, 3, 1);
  t.set(4, 0, 1, MEK + "crusher"); t.set(3, 0, 2, MEK + "basic_energy_cube"); t.set(3, 0, 0, "mekanismgenerators:heat_generator");
  t.ok(await until(() => entityAt(t, 4, 0, 1) && entityAt(t, 3, 0, 2)), "entities");
  await wait(20);
  const src = node(t, 1, 1), end = node(t, 3, 1);
  src.connect(4);
  await wait(12);
  for (const d of [2, 3, 5]) end.connect(d);
  t.eq(Object.keys(end.conns), ["2", "3", "5"], "crusher, cube and generator connect");
  end.disconnect ? end.disconnect(2) : delete end.conns[2]; end.net.ends = null;
  const m = entityAt(t, 4, 0, 1), c = entityAt(t, 3, 0, 2), e0 = de(m) + de(c);
  a.setState("mi:output", [0, 1, 2, 3, 4, 5].find((v) => { a.setState("mi:output", v); a.readStates(); return a.out === 5; })); a.readStates();
  src.net.ends = null; a.eu = 5000;
  await wait(120);
  t.ok(a.eu < 5000, "energy left the storage unit");
  const inCables = src.net.amount;
  t.eq(de(m) + de(c) - e0, (5000 - a.eu - inCables) * 10, "10 energy per EU, none lost");
  a.eu = 0;
  const before = de(c);
  await wait(40);
  t.ok(de(c) >= before && a.eu === 0, "cubes do not push into this mod");
});

const cableRig = async (t) => {
  t.set(3, 0, 2, MEK + "basic_universal_cable"); t.set(4, 0, 2, MEK + "basic_universal_cable"); t.set(5, 0, 2, MEK + "crusher"); t.set(5, 0, 3, MEK + "basic_energy_cube");
  t.ok(await until(() => entityAt(t, 5, 0, 2)), "crusher");
};
const links = (t, x, y, z) => t.dim.getEntities({ type: NS + "energy_link", location: t.at(x + 0.5, y, z + 0.5), maxDistance: 0.6 });

test("Mekanism's cables take energy straight from a cable of this mod", async (t) => {
  await cableRig(t);
  const a = t.put(1, 0, 2, "lv_storage_unit"); t.set(2, 0, 2, "copper_cable");
  await wait(5);
  const n = node(t, 2, 2), m = entityAt(t, 5, 0, 2);
  t.ok(n.conns[5], "the new cable connects to it by itself");
  a.setState("mi:output", [0, 1, 2, 3, 4, 5].find((v) => { a.setState("mi:output", v); a.readStates(); return a.out === 5; })); a.readStates();
  n.net.ends = null; a.eu = 6000;
  t.ok(await until(() => de(m) >= 20000, 500), `energy arrives: ${de(m)}, ${a.eu} left, ${n.net.amount} in the cable`);
  t.inst(2, 0, 2).feeder = undefined; a.eu = 6000;        // as after loading the world
  await wait(20);
  t.eq(links(t, 2, 0, 2).length, 1, "one helper");
  t.eq(await (async () => { for (let i = 0; i < 60; i++) { if (de(m) >= score(m, "energyCap")) return true; await wait(5); } return de(m); })(), true, "the crusher fills up");
  t.set(3, 0, 2, "minecraft:air");
  await wait(90);
  t.eq(links(t, 2, 0, 2).length, 0, "the helper goes with the cable");
});

test("a storage unit pushes into Mekanism's cable without any cable of this mod", async (t) => {
  await cableRig(t);
  const a = t.put(2, 0, 2, "lv_storage_unit"), m = entityAt(t, 5, 0, 2);
  a.setState("mi:output", [0, 1, 2, 3, 4, 5].find((v) => { a.setState("mi:output", v); a.readStates(); return a.out === 5; })); a.readStates();
  a.eu = 3000;
  t.ok(await until(() => de(m) >= 20000, 500), `energy arrives: ${de(m)}, ${a.eu} left`);
  a.eu = 1000;
  await wait(60);
  t.set(2, 0, 2, "minecraft:air");
  await wait(60);
  t.eq(links(t, 2, 0, 2).length, 0, "nothing stays behind");
});

test("Mekanism's machines take this mod's ingots and dusts, from pipes and by hand", async (t) => {
  t.set(1, 0, 1, "minecraft:chest"); t.set(2, 0, 1, "item_pipe"); t.set(3, 0, 1, MEK + "metallurgic_infuser"); t.set(6, 0, 1, MEK + "crusher");
  t.ok(await until(() => entityAt(t, 3, 0, 1) && entityAt(t, 6, 0, 1)), "machines");
  await wait(15);
  t.box(1, 0, 1).setItem(0, stack("tin_dust", 9)); t.box(1, 0, 1).setItem(1, stack("bronze_plate", 9));
  Object.assign(node(t, 2, 1).connect(4), { m: 2, w: false }); Object.assign(node(t, 2, 1).connect(5), { w: false });
  t.ok(await until(() => (all(t.box(1, 0, 1)).tin_dust ?? 0) === 0, 200), "the pipe delivers");
  t.eq(all(t.box(1, 0, 1)), { bronze_plate: 9 }, "only what it can use");
  const c = entityAt(t, 3, 0, 1).getComponent("minecraft:inventory").container, h = entityAt(t, 6, 0, 1).getComponent("minecraft:inventory").container;
  await wait(20);
  t.ok(!c.getItem(4) || c.getItem(4).typeId === MEK + "tin_dust", "as its own item");
  t.player(5, 0, 3);
  await wait(5);
  h.setItem(3, stack("steel_ingot", 7));
  await wait(15);
  t.eq([h.getItem(3)?.typeId, h.getItem(3)?.amount], [MEK + "steel_ingot", 7], "put in by hand");
  h.setItem(3, stack("bronze_plate", 7));
  await wait(15);
  t.eq(h.getItem(3)?.typeId, NS + "bronze_plate", "others stay what they are");
});

test("a store that counts in millions gets every bit", async (t) => {
  t.set(2, 0, 2, MEK + "ultimate_energy_cube");
  t.ok(await until(() => machineAt(t.block(2, 0, 2), undefined, 0)?.entity), "cube");
  await wait(10);
  const e = machineAt(t.block(2, 0, 2), undefined, 0).entity, id = e.scoreboardIdentity, set = (n, v) => world.scoreboard.getObjective(n).setScore(id, v);
  set("energyCap", 4000000); set("energyCapExp", 6); set("energy", 1234); set("energyExp", 6);
  let sent = 0;
  for (let i = 0; i < 2500; i++) sent += machineAt(t.block(2, 0, 2), undefined, 0).energy.receive(77, false);
  t.eq([sent, de(e)], [2500 * 77, 1234e6 + 1e6], "little by little");
  sent = machineAt(t.block(2, 0, 2), undefined, 0).energy.receive(7500, false);
  t.eq([sent, de(e)], [7500, 1234e6 + 2e6], "the rest is remembered");
  set("energy", 999999999); set("energyExp", 0);
  machineAt(t.block(2, 0, 2), undefined, 0).energy.receive(1000, false);
  t.eq([score(e, "energyExp"), de(e)], [3, 1000009000], "changes its unit");
  set("energy", 3999999); set("energyExp", 6);
  const k = machineAt(t.block(2, 0, 2), undefined, 0).energy.receive(1e9, false);
  t.ok(k > 0 && k <= 1e5, "stops when full");
  t.eq(machineAt(t.block(2, 0, 2), undefined, 0).energy.receive(1000, false), 0, "full");
});

test("item pipes serve a crusher: into the input, out of the output", async (t) => {
  t.set(0, 0, 1, "minecraft:chest"); t.set(6, 0, 1, "minecraft:chest");
  t.set(1, 0, 1, "item_pipe"); t.set(3, 0, 1, MEK + "crusher"); t.set(2, 0, 1, "item_pipe"); t.set(4, 0, 1, "item_pipe"); t.set(5, 0, 1, "item_pipe");
  t.ok(await until(() => entityAt(t, 3, 0, 1)), "crusher");
  await wait(15);
  t.box(0, 0, 1).setItem(0, stack(MEK + "osmium_ingot", 8)); t.box(0, 0, 1).setItem(1, stack("minecraft:stick", 8));
  Object.assign(node(t, 1, 1).connect(4), { m: 2, w: false }); Object.assign(node(t, 4, 1).connect(4), { m: 2, w: false });
  Object.assign(node(t, 2, 1).connect(5), { w: false }); Object.assign(node(t, 5, 1).connect(5), { w: false });
  const e = entityAt(t, 3, 0, 1), run = async () => { world.scoreboard.getObjective("energy").setScore(e.scoreboardIdentity, score(e, "energyCap")); };
  await until(() => { run(); return (all(t.box(6, 0, 1))[MEK + "osmium_dust"] ?? 0) >= 2; }, 900);
  t.ok((all(t.box(6, 0, 1))[MEK + "osmium_dust"] ?? 0) >= 2, `dust arrived: ${JSON.stringify([all(t.box(6, 0, 1)), all(e.getComponent("minecraft:inventory").container)])}`);
  t.eq(all(t.box(0, 0, 1))["minecraft:stick"], 8, "sticks stay");
});

test("a machine hands its products on to a crusher", async (t) => {
  const m = t.put(2, 0, 2, "electric_macerator");
  m.setState("mi:item_auto", true); m.readStates();
  const d = m.out, x = 2 + [0, 0, 0, 0, -1, 1][d], y = [-1, 1, 0, 0, 0, 0][d], z = 2 + [0, 0, -1, 1, 0, 0][d];
  t.set(x, y, z, MEK + "crusher");
  t.ok(await until(() => entityAt(t, x, y, z)), "crusher");
  await wait(20);
  const c = m.d.it.findIndex((s) => s[0] & 2 && !(s[0] & 1)), out = c < 0 ? 1 : c;
  m.setSlot(out, MEK + "osmium_ingot", 5);
  await wait(60);
  const e = entityAt(t, x, y, z);
  t.eq([m.counts[out], e.getComponent("minecraft:inventory").container.getItem(3)?.typeId], [0, MEK + "osmium_ingot"], "moved into the input slot");
});

test("a transporter that fills a machine like a chest loses nothing", async (t) => {
  const p = t.player(2, 0, 4, "Creative");
  t.set(0, 0, 1, "minecraft:chest"); t.set(1, 0, 1, MEK + "ultimate_logistical_transporter"); t.set(2, 0, 1, MEK + "ultimate_logistical_transporter");
  const m = t.put(3, 0, 1, "electric_macerator"), box = t.box(3, 0, 1);
  const put = { [MEK + "tin_ingot"]: 128, "minecraft:stick": 40, "minecraft:cobblestone": 30 };
  t.box(0, 0, 1).setItem(0, stack(MEK + "tin_ingot", 64)); t.box(0, 0, 1).setItem(1, stack(MEK + "tin_ingot", 64)); t.box(0, 0, 1).setItem(2, stack("minecraft:stick", 40)); t.box(0, 0, 1).setItem(3, stack("minecraft:cobblestone", 30));
  await wait(20);
  p.getComponent("minecraft:inventory").container.setItem(0, stack(MEK + "configurator"));
  p.selectedSlotIndex = 0;
  await click(p, t, [1, 0, 1], "South", { x: 0.2, y: 0.5, z: 0.9 });
  t.ok(await until(() => !Object.keys(all(t.box(0, 0, 1))).length, 400), `chest empties: ${JSON.stringify(all(t.box(0, 0, 1)))}`);
  m.eu = 1;                                          // an idle machine without energy does not look at its slots
  m.redstone = 1;
  await wait(20);
  m.contentsChanged();
  t.eq(all(box), put, "everything is in the machine");
  t.eq([m.types[0], m.counts.slice(1).every((c) => !c)], [MEK + "tin_ingot", true], "the input is filled, the outputs stay free");
  m.cont = undefined; m.rebind();
  t.eq(all(box), put, "kept when the machine is loaded again");
  const before = m.counts[0];
  m.redstone = 0;
  m.eu = m.capacity();
  await until(() => { m.eu = m.capacity(); return (all(box).tin_dust ?? 0) >= 2; }, 400);
  t.ok((all(box).tin_dust ?? 0) >= 2, "it works");
  t.ok(m.counts[0] >= before - 1, "waiting items move up");
  const q = t.player(3, 0, 3);
  await wait(3);
  const want = Object.values(all(box)).reduce((a, b) => a + b, 0);
  q.lookAtBlock(t.at(3, 0, 1)); await wait(2); q.interactWithBlock(t.at(3, 0, 1), "South"); await wait(5); q.stopInteracting();
  t.ok(m.screen, "screen open");
  t.ok(count(q, "minecraft:stick") === 40 && count(q, "minecraft:cobblestone") === 30, "the player gets what does not fit");
  const have = Object.values(all(q.getComponent("minecraft:inventory").container)).reduce((a, b) => a + b, 0) + m.counts.reduce((a, b) => a + b, 0);
  t.ok(Math.abs(have - want) <= 2, `nothing lost: ${have} of ${want}`);
  m.cont = undefined; m.rebind();
  t.eq(m.panel, true, "the panel is known");
});

test("a transporter takes a crusher's output into a machine", async (t) => {
  const m = t.put(3, 0, 1, "electric_macerator");
  t.set(2, 0, 1, MEK + "ultimate_logistical_transporter"); t.set(1, 0, 1, MEK + "crusher");
  t.ok(await until(() => entityAt(t, 1, 0, 1)), "crusher");
  await wait(20);
  const e = entityAt(t, 1, 0, 1), c = e.getComponent("minecraft:inventory").container;
  c.setItem(7, stack(MEK + "osmium_dust", 5));
  await wait(80);
  const got = (all(m.cont)[MEK + "osmium_dust"] ?? 0) + (c.getItem(7)?.amount ?? 0);
  t.eq(got, 5, "nothing lost");
});


const give = (e, n) => { world.scoreboard.getObjective("be").setScore(e.scoreboardIdentity, n); };
test("a generator of Mekanism feeds a cable and a machine of this mod, 10 BE for 1 EU", async (t) => {
  t.set(1, 0, 1, "mekanismgenerators:heat_generator"); t.set(2, 0, 1, "copper_cable"); const far = t.put(3, 0, 1, "lv_storage_unit");
  const near = t.put(1, 0, 2, "lv_storage_unit");
  near.setState("mi:output", [0, 1, 2, 3, 4, 5].find((v) => { near.setState("mi:output", v); near.readStates(); return near.out === 3; })); near.readStates();
  t.ok(await until(() => entityAt(t, 1, 0, 1)), "generator");
  await wait(15);
  const g = entityAt(t, 1, 0, 1), n = node(t, 2, 1);
  n.connect(4); n.connect(5); n.net.ends = null;
  t.eq([storeOf(g, t.block(1, 0, 1), 5)].map((x) => [x.ext, x.ins]), [[true, false]], "it gives, it does not take");
  far.eu = near.eu = 0;
  let sent = 0;
  // a little every tick, as a generator does: a cable takes a single gush before the block beside it looks, which is every 10 ticks
  for (let i = 0; i < 90; i++) { const was = score(g, "be"); give(g, Math.min(score(g, "beCap"), was + 350)); sent += score(g, "be") - was; await wait(1); }
  await wait(20);
  const got = (far.eu + near.eu + n.net.amount) * 10;
  t.ok(near.eu > 0, `straight into the block beside it: ${near.eu}`);
  t.ok(far.eu > 0, `through the cable: ${far.eu}`);
  t.ok(got <= sent && got >= sent - score(g, "beCap") - 20, `nothing appears or disappears: ${got} of ${sent}, ${score(g, "be")} left`);
});

test("a side of an energy cube set to output gives, the others take", async (t) => {
  t.set(2, 0, 2, MEK + "basic_energy_cube");
  const a = t.put(3, 0, 2, "lv_storage_unit"); a.eu = 0;
  t.ok(await until(() => entityAt(t, 2, 0, 2)), "cube");
  await wait(15);
  const e = entityAt(t, 2, 0, 2);
  world.scoreboard.getObjective("energy").setScore(e.scoreboardIdentity, 50000);
  await wait(30);
  t.eq(a.eu, 0, "no output on this side");
  t.block(2, 0, 2).setPermutation(t.block(2, 0, 2).permutation.withState("mekanism:pe", "out"));
  t.ok(await until(() => a.eu > 0, 60), `energy arrives: ${a.eu}`);
  await wait(20);
  t.eq(de(entityAt(t, 2, 0, 2)) + a.eu * 10, 50000, "same amount");
});

test("Mekanism's cable brings energy into a machine of this mod", async (t) => {
  t.set(1, 0, 2, MEK + "basic_energy_cube"); t.set(2, 0, 2, MEK + "basic_universal_cable"); t.set(3, 0, 2, MEK + "basic_universal_cable");
  const m = t.put(4, 0, 2, "electric_macerator"); m.eu = 0;
  t.ok(await until(() => entityAt(t, 1, 0, 2)), "cube");
  await wait(15);
  t.block(1, 0, 2).setPermutation(t.block(1, 0, 2).permutation.withState("mekanism:pe", "out"));
  await wait(5);
  const e = entityAt(t, 1, 0, 2), start = score(e, "energyCap") * 10 ** score(e, "energyCapExp") >= 100000 ? 100000 : 20000;
  world.scoreboard.getObjective("energy").setScore(e.scoreboardIdentity, start);
  t.ok(await until(() => m.eu > 100, 400), `arrives: ${m.eu}, cube ${de(e)}`);
  t.ok(m.eu * 10 <= start - de(e) + 20, `none is made up: ${m.eu * 10} of ${start - de(e)}`);
  t.eq(links(t, 4, 0, 2).length, 1, "one helper");
  await until(() => m.eu >= m.capacity() - 1, 400);
  const at = de(e); await wait(60);
  t.ok(m.eu <= m.capacity() && at - de(e) <= 40000, "stops when full");
});
