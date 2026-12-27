// Run twice on one world: the first run builds, the second run finds everything again after a server restart.
import { system, world } from "@minecraft/server";
import { test, wait, stack, view } from "./kit.js";
import { entryMatches, entryOf } from "../core/itemstore.js";
import { pending } from "../player/liquids.js";
import { flush, liveCount, lookup } from "../core/world.js";

const NS = "modern_industrialization:", W = "minecraft:water";
const second = () => world.getDynamicProperty("test:second") === true;
let round;
const isSecond = () => (round ??= second());

const look = (t) => ({
  m: (({ facing, out, casing, upgrade, redstone, eu, counts, types, itemLocks }) => ({ facing, out, casing, upgrade, redstone, eu, counts, types }))(t.inst(1, 0, 1)),
  data: Object.fromEntries([[1, 1], [3, 1], [5, 1], [1, 4], [2, 4], [3, 4], [1, 7], [2, 7], [3, 7]].map(([x, z]) => [x + "," + z, JSON.stringify(t.inst(x, 0, z).serialize())])),
  chest: [0, 1].map((i) => t.box(5, 0, 7).getItem(i)?.typeId),
});

test("state survives a server restart", async (t) => {
  if (!isSecond()) {
    const m = t.put(1, 0, 1, "electric_macerator");
    m.setFacing?.(4); m.setOutput(1); m.setAuto(true, false);
    m.install("casing", NS + "advanced_machine_hull", 1); m.install("redstone", NS + "redstone_control_module", 1); m.install("upgrade", NS + "turbo_upgrade", 5);
    m.eu = 777; m.lockItem(0, "minecraft:cobblestone"); m.setCap(0, 9);
    t.box(1, 0, 1).setItem(0, stack("minecraft:cobblestone", 7));
    t.put(3, 0, 1, "steel_tank").put(W, 4321);
    const b = t.put(5, 0, 1, "bronze_barrel"); b.put("minecraft:dirt", 999); b.locked = true; b.changed();
    const l = t.put(7, 0, 1, "steel_boiler"); Object.assign(l.fluids[0], { f: W, a: 1234 }); l.heater.temp = 321; l.touch();
    for (const x of [1, 2, 3]) t.set(x, 0, 4, "fluid_pipe");
    await wait(2);
    const f = t.inst(1, 0, 4).nodes[0]; f.net.setFluid(W); f.net.amount = 1500;
    // three item pipes with full filters: more than one block property holds, so this goes to the world's store
    for (const x of [1, 2, 3]) t.set(x, 0, 7, "item_pipe");
    const h = t.inst(2, 0, 7); h.add("red_item_pipe"); h.add("copper_cable");
    t.set(2, 0, 8, "minecraft:chest"); t.set(2, 1, 7, "minecraft:chest"); t.set(5, 0, 7, "configurable_chest");
    await wait(2);
    for (const n of h.nodes) if (n.kind === "item") for (const d of [1, 3]) Object.assign(n.connect(d), { m: 2, ip: 7, ep: -4, w: false, f: Array.from({ length: 21 }, (_, i) => "minecraft:" + ["weathered_cut_copper_stairs", "polished_blackstone_brick_wall", "light_blue_glazed_terracotta"][i % 3]) });
    h.connectionsChanged();
    t.box(5, 0, 7).setItem(0, stack("minecraft:diamond_sword")); t.box(5, 0, 7).setItem(1, stack("steel_tank"));
    // a disguised pipe between two others, and a barrel and a filter that keep an item with data
    for (const x of [9, 10, 11]) t.set(x, 0, 4, "item_pipe");
    await wait(2);
    t.inst(10, 0, 4).dress({ n: "minecraft:oak_log", s: { pillar_axis: "z" } });
    const s = stack("minecraft:diamond_sword"); s.nameTag = "Excalibur";
    t.put(9, 0, 1, "steel_barrel").putStack(s, 1);
    t.set(10, 0, 5, "minecraft:chest"); await wait(1);
    t.inst(10, 0, 4).nodes[0].connect(3).f = [entryOf(s, t.inst(10, 0, 4))];
    t.inst(10, 0, 4).connectionsChanged();
    m.scan();                                            // nothing but a script puts items there unseen
    await wait(45);
    t.ok(h.overflow, "large state uses the world store");
    world.setDynamicProperty("test:want", JSON.stringify(look(t)));
    const left = t.dim.spawnEntity(NS + "guide_gui", t.at(12.5, 0, 12.5)); left.getComponent("minecraft:inventory").container.setItem(3, stack("minecraft:diamond"));     // as if the game was closed with the book open
    world.setDynamicProperty("test:second", true);
    await wait(25);
  } else {
    await wait(25);
    const want = JSON.parse(world.getDynamicProperty("test:want")), got = look(t);
    t.eq(got.m, want.m, "macerator");
    t.eq(got.chest, want.chest, "chest items");
    for (const k of Object.keys(want.data)) t.eq(got.data[k], want.data[k], "data of " + k);
    const hid = t.inst(10, 0, 4), sw = t.inst(9, 0, 1).itemHandler().get(0);
    t.eq([t.block(10, 0, 4).typeId, t.block(10, 0, 4).permutation.getState("pillar_axis"), hid?.live, hid?.nodes[0].net?.nodes.size], ["minecraft:oak_log", "z", true, 3], "disguised pipe still works");
    t.eq([sw.typeId, sw.nameTag, entryMatches(hid.nodes[0].conns[3].f[0], sw, hid)], ["minecraft:diamond_sword", "Excalibur", true], "item with data");
    const l = t.inst(7, 0, 1);                           // was cooling down and boiling its last water meanwhile
    t.ok(l.temp < 321 && l.temp > 100 && l.fluids[0].f === W && l.fluids[0].a > 1150 && l.fluids[1].a > 0, `boiler ${l.temp} ${l.fluids.map((v) => v.a)}`);
    const f = t.inst(1, 0, 4).nodes[0].net;
    t.eq([f.nodes.size, f.fluid, f.amount], [3, W, 1500], "pipe network joined again");
    t.eq([t.block(1, 0, 1).permutation.getState("minecraft:cardinal_direction"), t.block(2, 0, 7).typeId], ["west", NS + "pipe_bundle"], "block states");
    t.eq(t.dim.getEntities({ type: NS + "pipe_bundle", location: t.at(2.5, 0, 7.5), maxDistance: 1 }).length, 1, "one bundle entity");
    t.eq(t.dim.getEntities({ type: NS + "tank_fluid", location: t.at(3.5, 0, 1.5), maxDistance: 1 }).length, 1, "one tank entity");
    t.eq([NS + "guide_gui", "minecraft:item"].map((type) => t.dim.getEntities({ type, location: t.at(12.5, 0, 12.5), maxDistance: 4 }).length), [0, 0], "a forgotten screen of the guidebook is gone, with what was in it");
  }
});

test("a screen that was open when the server stopped", async (t) => {
  const ids = ["minecraft:cobblestone", "minecraft:gravel"], sum = (c) => ids.map((id) => { let n = 0; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s?.typeId === id) n += s.amount; } return n; });
  const guis = () => t.dim.getEntities({ type: NS + "machine_gui", location: t.at(5, 0, 5), maxDistance: 9 }).length, items = () => t.dim.getEntities({ type: "minecraft:item", location: t.at(5, 0, 5), maxDistance: 9 }).length;
  if (!isSecond()) {
    const m = t.put(5, 0, 5, "assembler"), c = t.box(5, 0, 5), p = t.player(5, 0, 8);
    m.install("upgrade", NS + "turbo_upgrade", 4); c.setItem(0, stack(ids[0], 30)); c.setItem(1, stack(ids[1], 7)); await wait(2);
    await view(p, m); t.players.pop();                     // stays until the server stops
    m.screen.jei.all();                                    // with a recipe open, so that as many slots as possible are filled
    await wait(20);
    t.eq([sum(c), sum(m.cont)], [[0, 0], [30, 7]], "in the entity");
  } else {
    await wait(40);
    const m = t.inst(5, 0, 5);
    t.eq([sum(t.box(5, 0, 5)), m.counts[0], m.counts[1], m.upgrade, guis(), items()], [[30, 7], 30, 7, [NS + "turbo_upgrade", 4], 0, 0], "everything is back once");
  }
});

test("chunks that unload and come back: state, no work in between, networks split and join", async (t) => {
  if (isSecond()) return;
  const mgr = world.tickingAreaManager, X = 4000, dim = t.dim, area = (n, x) => mgr.createTickingArea(n, { dimension: dim, from: { x, y: 0, z: 0 }, to: { x: x + 15, y: 0, z: 15 } });
  const at = (x) => dim.getBlock({ x, y: 100, z: 5 });
  await area("far0", X); await area("far1", X + 16);
  for (let x = X + 10; x < X + 22; x++) at(x).setType(NS + "fluid_pipe");
  at(X + 2).setType(NS + "electric_macerator");
  at(X + 2).getComponent("minecraft:inventory").container.setItem(0, stack("minecraft:cobblestone", 20));
  await wait(3);
  const L = lookup(dim.id, X + 10, 100, 5), R = lookup(dim.id, X + 21, 100, 5), m = lookup(dim.id, X + 2, 100, 5);
  L.nodes[0].net.setFluid(W); L.nodes[0].net.amount = 6000;
  m.eu = 3200;
  await wait(20);
  const n = liveCount();
  await mgr.removeTickingArea("far0");
  let gone = 0;
  while (lookup(dim.id, X + 2, 100, 5).live && gone++ < 200) await wait(1);
  await wait(5);
  t.eq([m.live, L.live, R.live], [false, false, true], "parked with its chunk after " + gone);
  t.eq([R.nodes[0].net.nodes.size, R.nodes[0].net.amount], [6, 3000], "the loaded half goes on with its share");
  const eu = m.eu, c = m.counts[0], used = m.crafter.used;
  await wait(40);
  t.eq([m.eu, m.counts[0], m.crafter.used], [eu, c, used], "nothing happens while unloaded");
  await area("far0", X);
  await wait(30);
  const m2 = lookup(dim.id, X + 2, 100, 5);
  t.ok(m2.live && m2.eu < eu, "machine works again");
  t.eq([lookup(dim.id, X + 10, 100, 5).nodes[0].net.nodes.size, lookup(dim.id, X + 10, 100, 5).nodes[0].net.amount], [12, 6000], "one network with all of its fluid");
  await mgr.removeTickingArea("far0"); await mgr.removeTickingArea("far1");
  void n; void system; void flush;
});

test("a liquid that was still running when the server stopped goes on", async (t) => {
  const at = (x) => t.block(x, 0, 3);
  if (!isSecond()) {
    for (let x = 0; x < 7; x++) for (const z of [2, 4]) t.set(x, 0, z, "minecraft:stone");
    t.set(0, 0, 3, "minecraft:stone"); t.set(6, 0, 3, "minecraft:stone");
    at(1).setType(NS + "crude_oil");
    system.runInterval(() => pending.clear(), 1);          // the server stops before the oil moves
    await wait(30);
    t.eq(at(2).isAir, true, "not there yet");
  } else {
    t.eq([at(1).typeId, at(2).isAir], [NS + "crude_oil", true], "as it was");
    world.gameRules.randomTickSpeed = 600;
    let n = 0;
    while (at(4).isAir && n++ < 300) await wait(1);
    t.eq([2, 3, 4].map((x) => at(x).permutation.getState("mi:depth")), [1, 2, 3], "after " + n);
    world.gameRules.randomTickSpeed = 1;
  }
});
