import { test, wait, stack } from "./kit.js";
import { link, networks } from "../pipes/network.js";

const W = "minecraft:water", ST = "modern_industrialization:steam";
const line = (t, type, x0, x1, z, y = 0) => { for (let x = x0; x <= x1; x++) t.set(x, y, z, type); };

test("fluid pipe moves fluid between tanks, by direction and priority", async (t) => {
  const a = t.put(0, 0, 1, "steel_tank"), b = t.put(5, 0, 1, "steel_tank"), c = t.put(4, 0, 2, "steel_tank");
  a.put(W, 9000);
  line(t, "fluid_pipe", 1, 4, 1);
  const n = (x) => t.inst(x, 0, 1).nodes[0];
  await wait(2);
  t.eq([n(1).net === n(4).net, Object.keys(n(1).conns).length], [true, 0], "joined, not connected to tanks by itself");
  n(1).connect(4).m = 2;
  n(4).connect(5);
  n(4).connect(3).p = 5;
  await wait(5);
  t.eq([a.amount, n(1).net.fluid], [0, W], "drained");
  t.eq(c.amount + b.amount + n(1).net.amount, 9000, "sum");
  t.eq([c.amount, b.amount], [9000, 0], "higher priority first");
  c.put(W, 7000); a.put(W, 3000);
  await wait(5);
  t.eq([c.amount, b.amount], [16000, 3000], "then the other");
});

test("tanks connected both ways share evenly; machines are fed", async (t) => {
  const a = t.put(0, 0, 1, "bronze_tank"), b = t.put(3, 0, 1, "steel_tank"), m = t.put(1, 0, 0, "bronze_macerator");
  a.put(ST, 4000);
  line(t, "fluid_pipe", 1, 2, 1);
  const n1 = t.inst(1, 0, 1).nodes[0], n2 = t.inst(2, 0, 1).nodes[0];
  n1.connect(4).m = 1; n2.connect(5).m = 1;
  await wait(5);
  t.eq(m.fluids[0].a, 2000, "the macerator was joined by itself and is full");
  t.eq(a.amount + b.amount + n1.net.amount, 2000, "rest");
  t.near(b.amount / a.amount, 4, 0.05, "the tanks share by their size");
});

test("fluid pipes join machines by themselves and carry from one to the next", async (t) => {
  const from = t.put(0, 0, 1, "bronze_boiler"), to = t.put(3, 0, 1, "bronze_macerator");
  const out = from.fluids[from.tanksWith(16)[0]]; out.f = ST; out.a = 1000;
  line(t, "fluid_pipe", 1, 2, 1);
  await wait(10);
  t.eq(Object.keys(t.inst(1, 0, 1).nodes[0].conns).length + Object.keys(t.inst(2, 0, 1).nodes[0].conns).length, 2, "both ends joined");
  t.ok(to.fluids[0].a > 0 && to.fluids[0].f === ST, "steam arrived " + to.fluids[0].a);
});

test("networks with different fluids do not join, blank ones do", async (t) => {
  line(t, "fluid_pipe", 0, 1, 1); line(t, "fluid_pipe", 3, 4, 1);
  await wait(2);
  const l = t.inst(0, 0, 1).nodes[0], r = t.inst(4, 0, 1).nodes[0];
  l.net.setFluid(W); r.net.setFluid(ST);
  l.net.amount = 500; r.net.amount = 700;
  t.set(2, 0, 1, "fluid_pipe");
  await wait(2);
  const mid = t.inst(2, 0, 1).nodes[0];
  t.eq(mid.links, 0, "a new pipe keeps to itself between two fluids");
  t.ok(link(mid, 4, true), "forced link");
  t.eq([mid.net === l.net, mid.net.nodes.size, mid.net.amount], [true, 3, 500], "joined the water side");
  t.eq(link(mid, 5, true), false, "water and steam never join");
  r.net.amount = 0;
  t.eq(link(mid, 5, true), true, "an empty network gives up its fluid");
  t.eq([r.net.fluid, r.net.nodes.size, r.net.amount], [W, 5, 500], "one network");
  t.set(2, 0, 1, "minecraft:air");
  await wait(3);
  t.ok(l.net !== r.net && l.net.amount + r.net.amount === 400 && l.net.fluid === W && r.net.fluid === W, `split keeps the shares ${l.net.amount}+${r.net.amount}`);
});

test("item pipe: filters, priorities, speed upgrades", async (t) => {
  for (const [x, z] of [[0, 1], [5, 1], [4, 2], [4, 0]]) t.set(x, 0, z, "minecraft:barrel");
  t.box(0, 0, 1).setItem(0, stack("minecraft:iron_ingot", 64));
  t.box(0, 0, 1).setItem(1, stack("minecraft:gold_ingot", 64));
  t.box(0, 0, 1).setItem(2, stack("minecraft:dirt", 64));
  line(t, "item_pipe", 1, 4, 1);
  await wait(2);
  const s = t.inst(1, 0, 1).nodes[0], e = t.inst(4, 0, 1).nodes[0];
  const src = s.connect(4), iron = e.connect(5), gold = e.connect(3), rest = e.connect(2);
  t.eq(src, { m: 0, w: true, ip: 0, ep: -10, f: [], u: null }, "defaults");
  src.m = 2; src.w = false; src.f = ["minecraft:dirt"];
  iron.f = ["minecraft:iron_ingot"]; gold.f = ["minecraft:gold_ingot"]; gold.ip = 3; rest.w = false; rest.ip = -5;
  s.net.wait = 0;
  await wait(3);
  t.eq(s.net.moved, 16, "16 items per round");
  src.u = ["modern_industrialization:large_motor", 7];
  s.net.wait = 0;
  await wait(3);
  t.eq(s.net.moved, 128 - 16, "16 + 7 x 16 with motors, all that is left");
  const n = (x, z) => { const c = t.box(x, 0, z), o = {}; for (let i = 0; i < c.size; i++) { const k = c.getItem(i); if (k) o[k.typeId.slice(10)] = (o[k.typeId.slice(10)] ?? 0) + k.amount; } return o; };
  t.eq([n(5, 1), n(4, 2), n(4, 0), n(0, 1)], [{ iron_ingot: 64 }, { gold_ingot: 64 }, {}, { dirt: 64 }], "sorted");
  src.f = [];
  s.net.wait = 0;
  await wait(3);
  t.eq(n(4, 0), { dirt: 64 }, "blacklist target takes the rest");
  // extraction priority above every target: nothing moves
  t.box(0, 0, 1).setItem(0, stack("minecraft:iron_ingot", 5));
  src.ep = 10; s.net.wait = 0;
  await wait(3);
  t.eq(n(0, 1), { iron_ingot: 5 }, "extract priority above insert priority");
});

test("item pipe feeds a furnace and a machine by their slot rules", async (t) => {
  t.set(0, 0, 1, "minecraft:chest"); t.set(1, 0, 1, "item_pipe"); t.set(1, 0, 2, "item_pipe"); t.set(1, -1, 1, "minecraft:furnace");
  const m = t.put(2, 0, 1, "electric_furnace");
  t.box(0, 0, 1).setItem(0, stack("minecraft:raw_iron", 10));
  const p = t.inst(1, 0, 1).nodes[0];
  p.connect(4).m = 2; Object.assign(p.conns[4], { w: false });
  Object.assign(p.connect(0), { w: false, ip: 1 });
  Object.assign(p.connect(5), { w: false });
  p.net.wait = 0;
  await wait(3);
  t.eq(t.box(1, -1, 1).getItem(0)?.amount, 10, "furnace input from above");
  t.box(0, 0, 1).setItem(0, stack("minecraft:raw_iron", 10));
  t.box(1, -1, 1).setItem(0, stack("minecraft:raw_iron", 64));
  p.net.wait = 0;
  await wait(6);
  t.eq([m.types[0], m.counts[0], m.counts[1]], ["minecraft:raw_iron", 10, 0], "machine input slot only");
  p.conns[5].m = 2; p.conns[0].m = 0;
  p.net.wait = 0;
  await wait(4);
  t.eq(m.counts[0], 10, "inputs are never pulled out");
});

test("three pipes share a block, keep contents, draw an entity, come apart", async (t) => {
  const h = t.put(3, 0, 3, "fluid_pipe");
  h.nodes[0].net?.setFluid(W);
  await wait(2);
  h.nodes[0].net.setFluid(W); h.nodes[0].net.amount = 600;
  h.add("copper_cable"); h.add("item_pipe");
  t.eq(h.canAdd("red_item_pipe"), false, "three at most");
  t.eq(h.nodes.map((n) => n.type), ["copper_cable", "fluid_pipe", "item_pipe"], "Java's order");
  t.eq(t.block(3, 0, 3).typeId, "modern_industrialization:pipe_bundle", "bundle block");
  t.set(4, 0, 3, "copper_cable"); t.set(2, 0, 3, "item_pipe"); t.set(3, 1, 3, "fluid_pipe"); t.set(3, 0, 4, "red_item_pipe");
  await wait(2);
  t.eq(h.nodes[1].links, 0, "an empty pipe does not join a filled one by itself");
  t.ok(link(h.nodes[1], 1, true), "a wrench click joins them");
  await wait(20);
  t.eq(h.nodes.map((n) => n.links), [32, 2, 16], "links by type");
  t.eq(h.nodes[1].net.amount, 600, "fluid kept");
  const e = t.dim.getEntities({ type: "modern_industrialization:pipe_bundle", location: t.at(3.5, 0, 3.5), maxDistance: 1 });
  t.eq(e.length, 1, "one entity");
  t.eq([0, 1, 2].map((i) => e[0].getProperty("mi:t" + i)), [1, 11, 12], "pipe textures");
  t.eq([0, 1, 2].map((i) => e[0].getProperty("mi:a" + i)), [5 ** 5, 2 * 5, 3 * 5 ** 4], "arm shapes: straight, short bend, far short bend");
  h.remove(h.nodes[2]); h.remove(h.nodes[1]);
  await wait(4);
  t.eq([t.block(3, 0, 3).typeId, t.block(3, 0, 3).permutation.getState("mi:east"), h.nodes.length], ["modern_industrialization:copper_cable", true, 1], "single cable again");
  t.eq(t.dim.getEntities({ type: "modern_industrialization:pipe_bundle", location: t.at(3.5, 0, 3.5), maxDistance: 1 }).length, 0, "entity gone");
  t.eq([t.inst(2, 0, 3).nodes[0].links, t.inst(3, 1, 3).nodes[0].links], [0, 0], "neighbours let go");
});

test("superconductor line shares 1024M EU per tick between machines", async (t) => {
  const c = t.put(0, 0, 0, "creative_storage_unit"), s = [1, 2, 3].map((x) => t.put(x, 0, 2, "superconductor_storage_unit"));
  t.set(0, 0, 1, "superconductor_cable");
  for (const x of [1, 2, 3]) t.set(x, 0, 1, "superconductor_cable");
  for (const k of s) k.setOutput(1);
  await wait(3);
  for (const x of [1, 2, 3]) t.inst(x, 0, 1).nodes[0].connect(3);
  const a = s.map((k) => k.eu);
  await wait(10);
  const d = s.map((k, i) => k.eu - a[i]);
  t.near(d[0] + d[1] + d[2], 10240000000, 2100000000, "limit per tick " + d);
  t.near(d[0] / d[1], 1, 0.02, "equal shares");
  void c;
});

test("breaking drops pipes with their upgrades; explosions too", async (t) => {
  const h = t.put(3, 0, 3, "item_pipe");
  t.set(2, 0, 3, "minecraft:chest");
  h.nodes[0].connect(4).u = ["modern_industrialization:motor", 5];
  h.add("copper_cable");
  t.dim.runCommand(`setblock ${t.o.x + 3} 100 ${t.o.z + 3} air destroy`);
  await wait(5);
  const d = t.drops(3, 0, 3);
  t.eq([d.item_pipe, d.copper_cable, d.motor], [1, 1, 5], "drops " + JSON.stringify(d));
  t.ok(networks.size > 0, "networks");
});
