// The entity in front of the machines: when it is there, and that no item is lost or doubled however its screen ends.
import { system, world } from "@minecraft/server";
import { test, wait, stack, count, layout, openMachine, view, shut } from "./kit.js";
import { hostAt, hostFor, GUI } from "../ui/host.js";
import { instAt } from "../core/world.js";
import { mayOpen } from "../player/interact.js";
import { SCREENS } from "../data/screens.js";
import { isShown } from "../core/util.js";

const NS = "modern_industrialization:", C = "minecraft:cobblestone", G = "minecraft:gravel";
layout.W = 24; layout.COLS = 4;
const guis = (t) => t.dim.getEntities({ type: GUI, location: t.at(8, 0, 6), maxDistance: 11 });
const inside = (box, id) => { let n = 0; for (let i = 0; i < box.size; i++) { const s = box.getItem(i); if (s && !isShown(s) && s.typeId === id) n += s.amount; } return n; };
const lying = (t, id) => t.dim.getEntities({ type: "minecraft:item", location: t.at(8, 0, 6), maxDistance: 14 }).map((e) => e.getComponent("minecraft:item").itemStack).filter((s) => s.typeId === id).reduce((a, s) => a + s.amount, 0);
const pictures = (t) => t.dim.getEntities({ type: "minecraft:item", location: t.at(8, 0, 6), maxDistance: 14 }).filter((e) => isShown(e.getComponent("minecraft:item").itemStack)).length;
const hold = (p, id, n = 1) => { p.getComponent("minecraft:inventory").container.setItem(p.selectedSlotIndex, id && stack(id, n)); };

test("the entity is only over the machine somebody looks at", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), n = t.put(9, 0, 5, "bronze_boiler"), p = t.player(5, 0, 8);
  await wait(5); hold(p);
  p.lookAtBlock(m.block.location); await wait(6);
  t.ok(hostAt(m) && !hostAt(n), "over the one looked at");
  t.eq(hostAt(m).entity.nameTag, "mi:electric_macerator", "its name chooses the screen");
  t.eq(guis(t).length, 1, "only one");
  p.lookAtBlock(n.block.location); await wait(14);
  { const v = p.getBlockFromViewDirection({ maxDistance: 12 })?.block; t.ok(!hostAt(m) && hostAt(n), "follows the eyes " + [!!hostAt(m), !!hostAt(n), v?.typeId, v?.x - t.o.x, v?.z - t.o.z]); }
  p.isSneaking = true; await wait(6);
  t.eq(guis(t).length, 0, "not while sneaking");
  p.isSneaking = false; await wait(6);
  t.ok(hostAt(n), "there again");
  hold(p, "wrench"); await wait(6);
  t.eq(guis(t).length, 0, "not with a wrench");
  hold(p, "minecraft:iron_pickaxe"); await wait(6);
  t.ok(hostAt(n), "with a pickaxe it is there");
  p.attackEntity(hostAt(n).entity); await wait(4);
  t.eq(guis(t).length, 0, "until it is hit");
  await wait(50);
  t.ok(hostAt(n), "and comes back");
  p.lookAtLocation(t.at(5, 6, 20)); await wait(14);
  t.eq(guis(t).length, 0, "nothing stays behind");
});
test("mining a machine with a pickaxe", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 7);
  await wait(5); hold(p, "minecraft:netherite_pickaxe");
  p.lookAtBlock(m.block.location); await wait(6);
  t.ok(hostAt(m), "there");
  p.attackEntity(hostAt(m).entity); await wait(2);
  p.breakBlock(m.block.location);
  for (let i = 0; i < 300 && !m.gone; i++) { if (i > 4) t.ok(!hostAt(m), "out of the way while mining"); await wait(1); }
  t.ok(m.gone, "mined");
});
test("an item used on the entity works as on the block", async (t) => {
  const m = t.put(5, 0, 5, "bronze_boiler"), p = t.player(5, 0, 7);
  await wait(5); hold(p, "minecraft:water_bucket");
  p.lookAtBlock(m.block.location); await wait(6);
  t.eq(mayOpen(p, hostAt(m), stack("minecraft:water_bucket")), false, "no screen"); await wait(4);             // simulated players send no event before they use an entity
  t.eq(m.fluids[0].a, 1000, "the bucket is emptied");
  const e = t.put(9, 0, 5, "electric_macerator"), q = t.player(9, 0, 7);
  await wait(5); hold(q, "basic_upgrade", 5);
  q.lookAtBlock(e.block.location); await wait(6);
  t.eq(mayOpen(q, hostAt(e), stack("basic_upgrade", 5)), false, "no screen"); await wait(4);
  t.eq(e.upgrade, [NS + "basic_upgrade", 5], "an upgrade goes in");
  hold(q, "minecraft:stone", 5); await wait(8);
  t.eq(mayOpen(q, hostAt(e), stack("minecraft:stone", 5)), true, "a block opens the screen");
});
test("a click that meets the block brings the entity in front of the player", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 7);
  await wait(5); hold(p, "minecraft:stone", 5);
  p.lookAtBlock(m.block.location); await wait(8);
  p.useItemInSlotOnBlock(p.selectedSlotIndex, m.block.location, "South"); await wait(3);
  t.eq(count(p, "minecraft:stone"), 5, "no block is placed");
  const h = hostAt(m), d = h.entity.location, e = p.getHeadLocation();
  t.ok(Math.hypot(d.x - e.x, d.y + 0.53 - e.y, d.z - e.z) < 1.5, "in front of the eyes");
  p.interactWithEntity(h.entity); await wait(3); p.stopInteracting();
  t.eq([m.viewers.size, m.home !== undefined], [1, true], "opens");
});

const ends = {
  "closed by the player": async (t, m) => { await shut(m); },
  "entity killed": async (t, m) => { hostAt(m).entity.kill(); },
  "entity removed": async (t, m) => { hostAt(m).entity.remove(); },
  "kill command": async (t) => { t.dim.runCommand(`execute positioned ${t.at(5, 0, 5).x} 100 ${t.at(5, 0, 5).z} run kill @e[type=${GUI},r=4]`); },
  "player leaves": async (t, m, p) => { p.disconnect(); t.players.length = 0; },
  "player far away": async (t, m, p) => { p.teleport(t.at(10, 60, 5)); },
  "hit with a tool": async (t, m, p) => { hold(p, "minecraft:iron_pickaxe"); await wait(1); p.lookAtEntity(hostAt(m).entity); await wait(1); p.attackEntity(hostAt(m).entity); },
};
for (const [name, end] of Object.entries(ends)) test(`the items go home: ${name}`, async (t) => {
  const m = t.put(5, 0, 5, "assembler"), p = t.player(5, 0, 7), c = t.box(5, 0, 5);
  m.install("upgrade", NS + "basic_upgrade", 3);
  c.setItem(0, stack(C, 30)); c.setItem(2, stack(G, 7)); await wait(2);
  if (name === "player far away" || name === "hit with a tool") await openMachine(p, m); else await view(p, m);
  t.eq([c.emptySlotsCount, inside(m.cont, C), inside(m.cont, G)], [c.size, 30, 7], "while it is open the items lie in the entity only");
  if (name === "player far away") { hostAt(m).entity.setDynamicProperty("mi:t", 1); }
  await end(t, m, p); await wait(name === "player far away" ? 40 : 6);
  if (name === "player far away" && m.home) { t.ok(m.viewers.size, "the engine leaves it open"); await shut(m); }
  t.eq([m.home, m.screen, m.cont.size], [undefined, undefined, c.size], "it works on the block again");
  const died = /kill/.test(name);                      // the engine drops what a dying entity holds
  t.eq([inside(c, C), inside(c, G), lying(t, C), lying(t, G), pictures(t), m.upgrade, lying(t, NS + "basic_upgrade")], died ? [0, 0, 30, 7, 0, null, 3] : [30, 7, 0, 0, 0, [NS + "basic_upgrade", 3], 0], "everything once");
  t.eq([m.counts[0], m.counts[2]], died ? [0, 0] : [30, 7], "the data agree");
});
for (const how of ["setblock", "setType", "piston-like swap"]) test(`the machine goes while the screen is open: ${how}`, async (t) => {
  const m = t.put(5, 0, 5, "assembler"), p = t.player(5, 0, 9), c = t.box(5, 0, 5), { x, y, z } = m.block.location;
  m.install("upgrade", NS + "basic_upgrade", 3);
  c.setItem(0, stack(C, 30)); c.setItem(2, stack(G, 7)); await wait(2);
  await view(p, m);
  if (how === "setblock") t.dim.runCommand(`setblock ${x} ${y} ${z} air destroy`); else m.block.setType(how === "setType" ? "minecraft:air" : "minecraft:stone");
  await wait(8);
  t.eq([m.gone, guis(t).length], [true, 0], "both are gone");
  t.eq([C, G, NS + "basic_upgrade"].map((i) => lying(t, i) + count(p, i)), [30, 7, 3], "everything lies there once");
  t.eq(pictures(t), 0, "and no picture");
});
test("hoppers and other add-ons go on while the screen is open", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 8), c = t.box(5, 0, 5);
  t.set(5, 1, 5, "minecraft:hopper", { facing_direction: 0 }); t.set(5, -1, 5, "minecraft:hopper", { facing_direction: 0 });
  await view(p, m);
  t.box(5, 1, 5).setItem(0, stack(C, 5)); await wait(60);
  t.eq([m.counts[0], inside(m.cont, C)], [5, 5], "in from above");
  m.eu = 0; m.setSlot(1, G, 4); await wait(60);
  t.eq([m.counts[1], inside(t.box(5, -1, 5), G)], [0, 4], "out below");
  // somebody else's pipe finds an empty container in the block
  c.setItem(0, stack(C, 20)); c.setItem(1, stack("minecraft:dirt", 6)); await wait(12);
  t.eq([m.counts[0], c.getItem(0), inside(c, "minecraft:dirt")], [25, undefined, 6], "what fits goes in, the rest waits");
  await shut(m);
  t.eq([m.counts[0], m.counts[1], inside(c, C), inside(c, "minecraft:dirt") + count(p, "minecraft:dirt") + lying(t, "minecraft:dirt")], [25, 0, 25, 6], "and lies behind the own slots afterwards");
});
test("a machine works on while somebody watches", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 8);
  t.box(5, 0, 5).setItem(0, stack(C, 8)); await view(p, m);
  for (let i = 0; i < 400 && m.counts[0]; i++) { m.eu = m.capacity(); await wait(1); }
  for (let i = 0; i < 400 && m.crafter.recipe; i++) { m.eu = m.capacity(); await wait(1); }
  const n = m.counts[1]; t.ok(m.counts[0] === 0 && n >= 8, "all used: " + n);
  await shut(m);
  t.eq([inside(t.box(5, 0, 5), m.types[1]), t.box(5, 0, 5).getItem(0)], [n, undefined], "the products are in the block");
});
test("opened, closed, killed, filled and emptied at random: the sum stays", async (t) => {
  const m = t.put(5, 0, 5, "assembler"), ps = [t.player(5, 0, 8), t.player(7, 0, 8)], c = t.box(5, 0, 5), R = (n) => Math.floor(Math.random() * n), D = "minecraft:dirt";
  for (let i = 0; i < m.n; i++) m.lockItem(i, undefined);
  await wait(5);
  ps.forEach((p) => { const v = p.getComponent("minecraft:inventory").container; v.clearAll(); for (let i = 0; i < 3; i++) v.setItem(i, stack(D, 64)); });
  const all = () => lying(t, D) + inside(c, D) + (m.home ? inside(m.cont, D) : 0) + ps.reduce((a, p) => a + count(p, D), 0);
  t.eq(all(), 384, "start");
  let n = 0; const done = [];
  for (let k = 0; k < 260; k++) {
    let gone = "", put = ""; const p = ps[R(2)], v = p.getComponent("minecraft:inventory").container, a = R(9);
    if (a < 2) hostFor(m, p).opened(p);
    else if (a === 2) hostAt(m)?.closed(p.id);
    else if (a === 3 && R(2) && m.home) { const { entity } = hostAt(m); if (R(2)) { entity.kill(); gone = "kill"; } else { entity.remove(); gone = "remove"; } }
    else if (a < 7) { const i = R(36), j = R(m.screen ? m.cont.size : m.n), s = v.getItem(i); if (s && !m.cont.getItem(j)) { m.cont.setItem(j, s); v.setItem(i, undefined); put = "put" + j; } }
    else { const j = R(m.n), s = m.cont.getItem(j); if (s && !isShown(s)) { m.cont.setItem(j, undefined); const rest = v.addItem(s); if (rest) t.dim.spawnItem(rest, p.location); } }
    n++; done.push(`${system.currentTick}:${a}${a === 3 && gone ? gone : ""}${put}`);
    await wait(1 + R(2));
    if (k % 10 === 0) { await wait(4); t.eq(all(), 384, `after ${k} ${done.slice(-14).join(" ")}`); }
  }
  hostAt(m) && await shut(m); await wait(5);
  t.eq([all(), pictures(t), n], [384, 0, 260], "end");
});
test("a chunk that unloads while the screen is open", async (t) => {
  const mgr = world.tickingAreaManager, X = 6000, { dim } = t, area = () => mgr.createTickingArea("away", { dimension: dim, from: { x: X, y: 0, z: 0 }, to: { x: X + 15, y: 0, z: 15 } }), at = { x: X + 5, y: 100, z: 5 };
  await area(); dim.getBlock(at).setType(NS + "assembler"); await wait(3);
  const p = t.player(5, 0, 5), m = instAt(dim.getBlock(at)); m.cont.setItem(0, stack(C, 30)); await wait(3);
  await view(p, m);
  await mgr.removeTickingArea("away"); for (let i = 0; i < 200 && m.live; i++) await wait(1);
  t.eq(m.live, false, "unloaded"); await wait(5);
  await area(); await wait(30);
  const n = instAt(dim.getBlock(at)), c = dim.getBlock(at).getComponent("minecraft:inventory").container;
  t.eq([inside(c, C) + (n.home ? inside(n.cont, C) : 0), n.counts[0], dim.getEntities({ type: GUI, location: at, maxDistance: 5 }).length, dim.getEntities({ type: "minecraft:item", location: at, maxDistance: 9 }).length], [30, 30, n.home ? 1 : 0, 0], "everything once");
  await mgr.removeTickingArea("away");
});
test("time: looking at a machine, opening, reading along", async (t) => {
  const m = t.put(5, 0, 5, "assembler"), p = t.player(5, 0, 8);
  await wait(5);
  const time = (fn, n = 1) => { const a = Date.now(); for (let i = 0; i < n; i++) fn(); return (Date.now() - a) / n; };
  let h; const made = time(() => { h = hostFor(m, p); }), drawn = time(() => h.warm(p)), opened = time(() => h.opened(p));
  await wait(40);
  const idle = time(() => m.screen.poll(), 200), closed = time(() => h.end());
  console.warn(`PROBE TIME entity ${made} ms, drawn ${drawn} ms, opened ${opened} ms, each tick ${idle} ms, closed ${closed} ms`);
  t.ok(drawn < 60 && opened < 25 && idle < 1, "quick enough");
  void system; void SCREENS;
});
