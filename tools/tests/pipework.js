// Tester 3: pipes and cables, long networks, exact counts, odd ends.
import { world, EnchantmentTypes, ItemStack } from "@minecraft/server";
import { test, wait, stack, click, layout, log } from "./kit.js";
import { link, unlink, networks } from "../pipes/network.js";
import { entryOf } from "../core/itemstore.js";
import { lookup } from "../core/world.js";
import { TIERS } from "../data/pipes.js";
layout.W = 32; layout.COLS = 4;
const NS = "modern_industrialization:", W = "minecraft:water", ST = NS + "steam", LAVA = "minecraft:lava";
const line = (t, type, x0, x1, z, y = 0) => { for (let x = x0; x <= x1; x++) t.set(x, y, z, type); };
const items = (c, o = {}) => { for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s) { const k = s.typeId.replace("minecraft:", "").replace(NS, ""); o[k] = (o[k] ?? 0) + s.amount; } } return o; };
const N = (t, x, y, z, type) => { const h = t.inst(x, y, z); return type ? h.nodeOf(type) : h.nodes[0]; };
const go = (n) => { n.net.wait = 0; };
const sum = (nets) => { let s = 0; for (const n of new Set(nets)) s += n.amount; return s; };

test("01 long snake of item pipes, loop, cut once, cut twice", async (t) => {
  // rows z=0,2,..10 of 28 pipes joined at alternating ends, then closed into a loop
  const cells = [];
  for (let r = 0; r < 6; r++) {
    for (let i = 0; i < 28; i++) cells.push([r % 2 ? 27 - i : i, r * 2]);
    if (r < 5) cells.push([r % 2 ? 0 : 27, r * 2 + 1]);
  }
  for (const [i, [x, z]] of cells.entries()) { t.set(x, 0, z, "item_pipe"); if (i % 20 === 19) await wait(1); }
  t.set(0, 1, 0, "minecraft:chest"); t.set(0, 1, 10, "minecraft:chest");
  await wait(3);
  const a = N(t, 0, 0, 0), b = N(t, 0, 0, 10);
  t.eq([a.net === b.net, a.net.nodes.size], [true, 173], "one network");
  const s = a.connect(1), d = b.connect(1); Object.assign(s, { m: 2, w: false, u: [NS + "large_advanced_motor", 3] }); d.w = false;
  const A = t.box(0, 1, 0), B = t.box(0, 1, 10);
  for (let i = 0; i < 27; i++) A.setItem(i, stack(["minecraft:dirt", "minecraft:egg", "minecraft:iron_sword"][i % 3], [64, 16, 1][i % 3]));
  const want = items(A);
  go(a); await wait(3);
  t.eq([items(A), items(B)], [{}, want], "all arrived");
  // back again, over a loop that is cut in one place
  for (let z = 0; z <= 10; z++) t.set(29, 0, z, "item_pipe");
  t.set(28, 0, 0, "item_pipe"); t.set(28, 0, 10, "item_pipe");         // 28,10 touches the last row (r=5 odd: starts at x=27)
  await wait(3);
  s.m = 0; d.m = 2; d.u = [NS + "large_advanced_motor", 3];
  t.set(14, 0, 4, "minecraft:air"); await wait(3);
  t.eq(a.net === b.net, true, "still one after one cut");
  go(a); await wait(3);
  t.eq([items(A), items(B)], [want, {}], "came back the other way round");
  t.set(29, 0, 5, "minecraft:air"); await wait(3);
  t.ok(a.net !== b.net, "two after two cuts");
  s.m = 2; d.m = 0; go(a); go(b); await wait(3);
  t.eq([items(A), items(B)], [want, {}], "nothing passes");
  t.set(14, 0, 4, "item_pipe"); await wait(3);
  go(a); await wait(3);
  t.eq([a.net === b.net, items(A), items(B)], [true, {}, want], "repaired");
});

test("02 fluid ring: cut, split in three, rejoin ten times, no drop lost", async (t) => {
  const ring = [];
  for (let i = 0; i < 6; i++) ring.push([i, 0]); for (let i = 1; i < 6; i++) ring.push([5, i]); for (let i = 4; i >= 0; i--) ring.push([i, 5]); for (let i = 4; i > 0; i--) ring.push([0, i]);
  for (const [x, z] of ring) t.set(x, 0, z, "fluid_pipe");
  await wait(3);
  const ns = () => ring.map(([x, z]) => t.inst(x, 0, z)?.nodes[0]).filter(Boolean), n = N(t, 0, 0, 0);
  t.eq([n.net.nodes.size, n.net.capacity()], [20, 20000], "ring");
  n.net.setFluid(W); n.net.amount = 12347;
  unlink(N(t, 2, 0, 0), 5); await wait(2);
  t.eq([new Set(ns().map((k) => k.net)).size, sum(ns().map((k) => k.net))], [1, 12347], "opened");
  unlink(N(t, 5, 0, 2), 3); unlink(N(t, 2, 0, 5), 4); await wait(2);
  t.eq([new Set(ns().map((k) => k.net)).size, sum(ns().map((k) => k.net))], [3, 12347], "three parts");
  for (let i = 0; i < 10; i++) {
    link(N(t, 2, 0, 0), 5, true); link(N(t, 5, 0, 2), 3, true); if (i % 2) await wait(1); link(N(t, 2, 0, 5), 4, true); await wait(1);
    unlink(N(t, 2, 0, 0), 5); unlink(N(t, 5, 0, 2), 3); if (i % 3) await wait(1); unlink(N(t, 2, 0, 5), 4); await wait(1);
  }
  t.eq(sum(ns().map((k) => k.net)), 12347, "after ten rounds");
  t.ok(ns().every((k) => k.net.fluid === W), "fluid stays");
  const before = N(t, 1, 0, 0).net; before.share(); const share = N(t, 1, 0, 0).amount;
  t.set(1, 0, 0, "minecraft:air"); await wait(3);
  t.eq(sum(ns().map((k) => k.net)), 12347 - share, "a broken pipe takes its own share only");
});

test("03 cables: split and join keep the energy", async (t) => {
  line(t, "copper_cable", 0, 9, 0); await wait(3);
  const n = N(t, 0, 0, 0); n.net.amount = 2001;
  t.set(5, 0, 1, "copper_cable"); await wait(3);
  t.eq([n.net.nodes.size, n.net.amount, n.net.capacity()], [11, 2001, 11 * 256], "joined");
  unlink(N(t, 4, 0, 0), 5); await wait(2);
  const m = N(t, 9, 0, 0);
  t.eq([n.net !== m.net, n.net.amount + m.net.amount], [true, 2001], "split");
  link(N(t, 4, 0, 0), 5, true); await wait(2);
  t.eq([n.net === m.net, n.net.amount], [true, 2001], "again one");
});

test("04 three pipes in one block all work at once, two colours stay apart", async (t) => {
  // line of three bundles: item + red item + fluid; another with cable + fluid + item
  for (const z of [0, 5]) for (const x of [1, 2, 3]) t.set(x, 0, z, "item_pipe");
  await wait(2);
  for (const x of [1, 2, 3]) { t.inst(x, 0, 0).add("red_item_pipe"); t.inst(x, 0, 0).add("fluid_pipe"); }
  t.set(0, 0, 0, "minecraft:chest"); t.set(1, 0, 1, "minecraft:chest"); t.set(4, 0, 0, "minecraft:chest"); t.set(3, 0, 1, "minecraft:chest");
  t.box(0, 0, 0).setItem(0, stack("minecraft:dirt", 40)); t.box(1, 0, 1).setItem(0, stack("minecraft:stone", 40));
  const ta = t.put(1, 1, 0, "steel_tank"), tb = t.put(3, 1, 0, "steel_tank"); ta.put(W, 5000);
  const e1 = t.put(0, 0, 5, "creative_storage_unit"), e2 = t.put(4, 0, 5, "lv_storage_unit");
  for (const x of [1, 2, 3]) { t.inst(x, 0, 5).add("copper_cable"); t.inst(x, 0, 5).add("fluid_pipe"); }
  await wait(3);
  const p = (x, k) => N(t, x, 0, 0, k);
  t.ok(p(1, "item_pipe").net !== p(1, "red_item_pipe").net && p(1, "item_pipe").net === p(3, "item_pipe").net && p(1, "red_item_pipe").net === p(3, "red_item_pipe").net, "networks by colour");
  Object.assign(p(1, "item_pipe").connect(4), { m: 2, w: false, u: [NS + "large_motor", 4] }); p(3, "item_pipe").connect(5).w = false;
  Object.assign(p(1, "red_item_pipe").connect(3), { m: 2, w: false, u: [NS + "large_motor", 4] }); p(3, "red_item_pipe").connect(3).w = false;
  p(1, "fluid_pipe").connect(1).m = 2; p(3, "fluid_pipe").connect(1);
  go(p(1, "item_pipe")); go(p(1, "red_item_pipe"));
  const eu = e2.eu; await wait(12);
  t.eq([items(t.box(4, 0, 0)), items(t.box(3, 0, 1)), items(t.box(0, 0, 0)), items(t.box(1, 0, 1))], [{ dirt: 40 }, { stone: 40 }, {}, {}], "each to its own chest");
  t.eq([ta.amount, tb.amount + p(1, "fluid_pipe").net.amount], [0, 5000], "fluid beside them");
  t.ok(e2.eu > eu, "cable in a bundle works");
  // taking the middle red pipe out cuts red only
  t.inst(2, 0, 0).remove(p(2, "red_item_pipe")); await wait(3);
  t.eq([p(1, "red_item_pipe").net === p(3, "red_item_pipe").net, p(1, "item_pipe").net === p(3, "item_pipe").net, p(1, "fluid_pipe").net === p(3, "fluid_pipe").net], [false, true, true], "only red is cut");
  void e1;
});

test("05 every colour beside every other: no links, not even forced", async (t) => {
  const c = ["", "white_", "red_", "blue_", "lime_", "pink_"];
  for (const k of ["fluid_pipe", "item_pipe"]) c.forEach((n, i) => t.set(i, k === "item_pipe" ? 1 : 0, 0, n + k));
  await wait(3);
  for (const y of [0, 1]) for (let i = 0; i < 6; i++) { const n = N(t, i, y, 0); for (let d = 0; d < 6; d++) link(n, d, true); t.eq([n.links, n.net.nodes.size], [0, 1], n.type); }
});

test("06 items with data arrive as they were; filters tell them apart", async (t) => {
  t.set(0, 0, 0, "minecraft:chest"); line(t, "item_pipe", 1, 4, 0); t.set(5, 0, 0, "minecraft:chest"); t.set(4, 0, 1, "minecraft:chest"); t.set(4, 1, 0, "minecraft:chest");
  await wait(2);
  const A = t.box(0, 0, 0);
  const ench = stack("minecraft:diamond_sword"); ench.getComponent("minecraft:enchantable").addEnchantment({ type: EnchantmentTypes.get("sharpness"), level: 5 });
  const named = stack("minecraft:diamond_sword"); named.nameTag = "Excalibur";
  const worn = stack("minecraft:diamond_sword"); worn.getComponent("minecraft:durability").damage = 77;
  const plain = stack("minecraft:diamond_sword");
  const lore = stack("minecraft:dirt", 33); lore.setLore(["hello"]);
  // a full shulker box, as an item
  const sb = t.set(8, 0, 8, "minecraft:red_shulker_box"); t.box(8, 0, 8).setItem(3, stack("minecraft:diamond", 17)); const full = sb.getItemStack(1, true);
  sb.setType("minecraft:air");
  [ench, named, worn, plain, lore, stack("minecraft:dirt", 20), full].forEach((s, i) => A.setItem(i, s));
  const src = N(t, 1, 0, 0).connect(4), e = N(t, 4, 0, 0), host = t.inst(4, 0, 0);
  Object.assign(src, { m: 2, w: false, u: [NS + "large_motor", 60] });
  const f1 = e.connect(5), f2 = e.connect(3), f3 = e.connect(1);
  f1.f = [entryOf(plain, host), entryOf(stack("minecraft:dirt"), host)]; f1.ip = 5;                 // plain ones
  f2.f = [entryOf(ench, host), entryOf(worn, host)]; f2.ip = 5; f3.w = false; f3.f = [entryOf(lore, host)];
  go(e); await wait(3);
  const at = (c) => { const l = []; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s) l.push([s.typeId.slice(10), s.amount, s.nameTag ?? "", s.getComponent("minecraft:durability")?.damage ?? 0, s.getComponent("minecraft:enchantable")?.getEnchantments().map((x) => x.type.id + x.level).join() ?? "", s.getLore().join()]); } return l.map((x) => x.join("|")).sort(); };
  t.eq(at(t.box(5, 0, 0)), ["diamond_sword|1||0||", "dirt|20||0||"], "plain");
  t.eq(at(t.box(4, 0, 1)), ["diamond_sword|1||0|sharpness5|", "diamond_sword|1||77||"], "enchanted and worn");
  t.eq(at(t.box(4, 1, 0)), ["diamond_sword|1|Excalibur|0||", "red_shulker_box|1||0||(+DATA)"], "rest, without the dirt that is blacklisted");
  t.eq(at(A), ["dirt|33||0||hello"], "stays");
  let k; for (let i = 0; i < 27; i++) { const s = t.box(4, 1, 0).getItem(i); if (s?.typeId.includes("shulker")) k = s; }
  t.ok(k.isStackableWith(full) || JSON.stringify(k.getRawLore?.()) === JSON.stringify(full.getRawLore?.()), "box");
  const b = t.block(8, 0, 8); t.box(0, 0, 0).setItem(9, k);
  const pl = t.player(8, 0, 6, "Creative"); pl.getComponent("minecraft:inventory").container.setItem(0, k); await wait(5); pl.useItemInSlotOnBlock(0, t.at(8, -1, 8), "Up"); await wait(4);
  t.eq(items(b.getComponent("minecraft:inventory").container), { diamond: 17 }, "contents of the shulker box");
});

test("07 priorities: insertion order, extraction order, extraction above insertion", async (t) => {
  for (const x of [0, 2, 4, 6]) t.set(x, 0, 2, "minecraft:chest");
  t.set(0, 0, 0, "minecraft:chest"); t.set(4, 0, 0, "minecraft:chest");
  line(t, "item_pipe", 0, 6, 1); await wait(2);
  const c = (x, d) => N(t, x, 0, 1).connect(d), S1 = c(0, 2), S2 = c(4, 2), T = [0, 2, 4, 6].map((x) => c(x, 3));
  for (const s of [S1, S2]) Object.assign(s, { m: 2, w: false }); for (const x of T) x.w = false;
  [3, 9, -2, 9].forEach((p, i) => { T[i].ip = p; });
  // first target (2) has room for 10 only, (6) none
  const fill = (x, last) => { const b = t.box(x, 0, 2); for (let i = 0; i < 27; i++) b.setItem(i, stack("minecraft:stone", 64)); if (last) b.setItem(5, stack("minecraft:dirt", 64 - last)); };
  fill(2, 10); fill(6, 0);
  t.box(0, 0, 0).setItem(0, stack("minecraft:dirt", 12)); t.box(4, 0, 0).setItem(0, stack("minecraft:dirt", 16));
  S1.ep = -10; S2.ep = 4;                       // S2 may only reach targets with priority >= 4
  go(N(t, 0, 0, 1)); await wait(3);
  t.eq([t.box(2, 0, 2).getItem(5).amount, items(t.box(0, 0, 2)), items(t.box(4, 0, 2)), items(t.box(4, 0, 0)), items(t.box(0, 0, 0))], [64, { dirt: 2 }, {}, { dirt: 16 }, {}], "10 to priority 9, 2 to priority 3, S2 blocked");
  S2.ep = 3; go(N(t, 0, 0, 1)); await wait(3);
  t.eq([items(t.box(0, 0, 2)), items(t.box(4, 0, 0))], [{ dirt: 18 }, {}], "equal priority is allowed");
  // lower extraction priority is served first when there is room for one only
  const b = t.box(0, 0, 2); for (let i = 1; i < 27; i++) b.setItem(i, stack("minecraft:stone", 64)); b.setItem(0, stack("minecraft:dirt", 56)); T[2].m = 2; T[2].f = []; T[2].w = true;
  t.box(0, 0, 0).setItem(0, stack("minecraft:dirt", 8)); t.box(4, 0, 0).setItem(0, stack("minecraft:dirt", 8)); S1.ep = 2; S2.ep = -5;
  go(N(t, 0, 0, 1)); await wait(3);
  t.eq([items(t.box(0, 0, 0)), items(t.box(4, 0, 0))], [{ dirt: 8 }, {}], "lowest extraction priority first");
});

test("08 speed: every motor, from a chest, every 60 ticks", async (t) => {
  const M = { motor: 2, large_motor: 16, advanced_motor: 64, large_advanced_motor: 512 };
  let z = 0; const l = [];
  for (const [id, k] of Object.entries(M)) for (const n of [1, 3]) {
    const q = (z += 2) - 2;
    t.set(0, 0, q, "minecraft:chest"); line(t, "item_pipe", 1, 2, q); t.set(3, 0, q, "minecraft:chest");
    for (let i = 0; i < 27; i++) t.box(0, 0, q).setItem(i, stack("minecraft:dirt", 64));
    l.push([q, id, n, Math.min(1728, 16 + k * n)]);
  }
  await wait(3);
  for (const [q, id, n] of l) { Object.assign(N(t, 1, 0, q).connect(4), { m: 2, w: false, u: [NS + id, n] }); N(t, 2, 0, q).connect(5).w = false; go(N(t, 1, 0, q)); }
  await wait(3);
  t.eq(l.map(([q]) => items(t.box(3, 0, q)).dirt), l.map((x) => x[3]), "one round");
  await wait(54); t.eq(items(t.box(3, 0, 0)).dirt, l[0][3], "not before 60 ticks"); await wait(8);
  t.eq(items(t.box(3, 0, 0)).dirt, 2 * l[0][3], "second round");
});

test("09 speed out of a barrel (Java: the same as out of a chest)", async (t) => {
  const b = t.put(0, 0, 0, "bronze_barrel"); b.put("minecraft:dirt", 2000); line(t, "item_pipe", 1, 2, 0); t.set(3, 0, 0, "minecraft:chest"); await wait(3);
  Object.assign(N(t, 1, 0, 0).connect(4), { m: 2, w: false, u: [NS + "large_advanced_motor", 2] }); N(t, 2, 0, 0).connect(5).w = false; go(N(t, 1, 0, 0)); await wait(3);
  t.eq([b.amount, items(t.box(3, 0, 0)).dirt], [2000 - 1040, 1040], "one round");
});

test("10 cables of every tier carry what Java says, and only their own tier connects", async (t) => {
  const cab = ["tin_cable", "electrum_cable", "kanthal_cable", "platinum_cable", "superconductor_cable"], un = ["lv", "mv", "hv", "ev", "superconductor"].map((x) => x + "_storage_unit"), max = [256, 1024, 8192, 65536, 1024000000], U = [];
  for (let i = 0; i < 5; i++) { t.put(0, 0, i * 2, "creative_storage_unit"); U.push(t.put(6, 0, i * 2, un[i])); line(t, cab[i], 1, 5, i * 2); }
  // wrong: cable i beside unit i+1
  for (let i = 0; i < 5; i++) { t.put(10, 0, i * 2, un[(i + 1) % 5]); t.set(9, 0, i * 2, cab[i]); }
  await wait(8);
  const a = U.map((u) => u.eu), t0 = lookup(t.dim.id, 0, 0, 0); void t0; await wait(20); const d = U.map((u, i) => (u.eu - a[i]) / 20);
  t.eq(d, max, "EU per tick"); t.eq(TIERS.map((x) => x.max), max, "table");
  for (let i = 0; i < 5; i++) { const n = N(t, 9, 0, i * 2); t.eq([n.connect(5), Object.keys(n.conns).length], [undefined, 0], "wrong tier " + i); }
  line(t, "copper_cable", 15, 15, 0); line(t, "electrum_cable", 16, 16, 0); line(t, "tin_cable", 15, 15, 1); await wait(2);
  t.eq([15, 16].map((x) => N(t, x, 0, 0).links), [0, 0], "different cables do not join, not even of one tier");
});

test("11 all eight transformers", async (t) => {
  const T = ["lv", "mv", "hv", "ev", "superconductor"], cab = ["tin_cable", "electrum_cable", "kanthal_cable", "platinum_cable", "superconductor_cable"], max = [256, 1024, 8192, 65536, 1024000000], l = [];
  let z = 0;
  for (let i = 0; i < 4; i++) for (const up of [true, false]) {
    const [f, g] = up ? [i, i + 1] : [i + 1, i], q = z; z += 2;
    // one side is the top (the output side of the block), the other the west
    const lo = up ? f : g, hi = up ? g : f; void lo; void hi;
    const tr = t.put(3, 0, q, `${T[f]}_${T[g]}_transformer`); tr.setOutput(1);
    t.set(2, 0, q, cab[up ? f : g]); t.set(3, 1, q, cab[up ? g : f]);
    const src = up ? [1, 0] : [4, 1], dst = up ? [4, 1] : [1, 0];
    t.put(src[0], src[1], q, "creative_storage_unit"); const u = t.put(dst[0], dst[1], q, T[g] + "_storage_unit");
    l.push({ tr, u, q, src, dst, up, name: T[f] + ">" + T[g], want: Math.min(max[f], max[g]) });
  }
  await wait(2);
  for (const x of l) { const w = N(t, 2, 0, x.q), u = N(t, 3, 1, x.q); for (let d = 0; d < 6; d++) { w.connect(d); u.connect(d); } }
  await wait(12); const a = l.map((x) => x.u.eu); await wait(20);
  t.eq(l.map((x, i) => x.name + (x.u.eu - a[i]) / 20), l.map((x) => x.name + x.want), "EU per tick");
});

test("12 several fluids: a blank network takes one, the other tank stays untouched", async (t) => {
  const a = t.put(0, 0, 0, "steel_tank"), b = t.put(2, 0, 1, "steel_tank"), c = t.put(4, 0, 0, "steel_tank"); a.put(W, 3000); b.put(LAVA, 3000);
  line(t, "fluid_pipe", 1, 3, 0); await wait(3);
  N(t, 1, 0, 0).connect(4).m = 2; N(t, 2, 0, 0).connect(3).m = 1; N(t, 3, 0, 0).connect(5); await wait(6);
  const net = N(t, 1, 0, 0).net, tot = { [W]: 0, [LAVA]: 0 };
  for (const x of [a, b, c]) if (x.res) tot[x.res] += x.amount; tot[net.fluid] += net.amount;
  t.eq(tot, { [W]: 3000, [LAVA]: 3000 }, "nothing lost");
  t.ok(c.res === net.fluid && c.amount === 3000, "target holds one fluid: " + c.res);
  // clearing the fluid throws the contents away and lets the pipe take the other one
  t.eq(net.setFluid(""), true, "cleared"); await wait(5);
  const tot2 = {}; for (const x of [a, b, c]) if (x.res) tot2[x.res] = (tot2[x.res] ?? 0) + x.amount; tot2[net.fluid] = (tot2[net.fluid] ?? 0) + net.amount;
  t.eq([tot2[W], tot2[LAVA]], [3000, 3000], "still all there");
});

test("13 one tank joined twice, by one network and by two", async (t) => {
  // U of pipes round the tank: in-and-out at one side, out at the next, in at the third
  const a = t.put(1, 0, 1, "steel_tank"), b = t.put(4, 0, 0, "steel_tank"); a.put(W, 10001);
  for (const [x, z] of [[0, 1], [0, 0], [1, 0], [2, 0], [2, 1], [3, 0]]) t.set(x, 0, z, "fluid_pipe");
  await wait(3);
  N(t, 0, 0, 1).connect(5).m = 1; N(t, 1, 0, 0).connect(3).m = 2; N(t, 2, 0, 1).connect(4).m = 0; N(t, 3, 0, 0).connect(5).m = 1;
  const net = N(t, 0, 0, 0).net; for (let i = 0; i < 12; i++) { await wait(1); t.eq(a.amount + b.amount + net.amount, 10001, "one network, tick " + i); }
  // second network of another colour on the same tanks, both ways as well
  t.set(1, 1, 1, "red_fluid_pipe"); for (const [x, y, z] of [[2, 1, 1], [3, 1, 1], [4, 1, 1], [4, 1, 0]]) t.set(x, y, z, "red_fluid_pipe"); await wait(3);
  N(t, 1, 1, 1).connect(0).m = 1; N(t, 4, 1, 0).connect(0).m = 1; const r = N(t, 1, 1, 1).net;
  for (let i = 0; i < 12; i++) { await wait(1); t.eq(a.amount + b.amount + net.amount + r.amount, 10001, "two networks, tick " + i); }
  // breaking a tank in the middle of it all takes away its contents only
  const gone = a.amount; t.ok(gone > 0, "has some"); t.set(1, 0, 1, "minecraft:air"); await wait(3);
  t.eq(b.amount + net.amount + r.amount, 10001 - gone, "after the tank is gone");
});

test("14 disguised pipes: work, are cut with the pick, drop everything", async (t) => {
  t.set(0, 0, 3, "minecraft:chest"); line(t, "item_pipe", 1, 3, 3); t.set(4, 0, 3, "minecraft:chest"); await wait(3);
  t.inst(2, 0, 3).add("fluid_pipe"); await wait(2);
  Object.assign(N(t, 1, 0, 3).connect(4), { m: 2, w: false, u: [NS + "motor", 5] }); N(t, 3, 0, 3).connect(5).w = false;
  const p = t.player(2, 0, 1), inv = p.getComponent("minecraft:inventory").container, tool = (s) => inv.setItem(p.selectedSlotIndex, s);
  const card = stack("config_card"); card.setDynamicProperty("mi:config", JSON.stringify({ k: "camo", n: "minecraft:stone", s: {} }));
  inv.setItem(5, stack("minecraft:stone", 1)); tool(card);
  await click(p, t, [2, 0, 3], "North", { x: 0.5, y: 0.5, z: 0.4 });
  t.eq([t.block(2, 0, 3).typeId, items(inv).stone], ["minecraft:stone", undefined], "disguised, stone taken");
  t.box(0, 0, 3).setItem(0, stack("minecraft:dirt", 26)); go(N(t, 1, 0, 3)); await wait(3);
  t.eq(items(t.box(4, 0, 3)), { dirt: 26 }, "goes on working");
  await click(p, t, [2, 0, 3], "North", { x: 0.5, y: 0.5, z: 0 }); t.eq(items(inv).stone, undefined, "same card again takes nothing");
  tool(stack("minecraft:diamond_pickaxe")); p.lookAtBlock(t.at(2, 0, 3)); await wait(2); p.breakBlock(t.at(2, 0, 3), "North");
  for (let i = 0; i < 60 && !t.block(2, 0, 3).isAir; i++) await wait(1); p.stopBreakingBlock(); await wait(3);
  const got = items(inv, t.drops(2, 0, 3)); delete got.diamond_pickaxe; delete got.guidebook; if (got["minecraft:stone"]) { got.stone = got["minecraft:stone"]; delete got["minecraft:stone"]; } const srt = (o) => Object.entries(o).sort();
  t.eq([t.block(2, 0, 3).typeId, srt(got)], ["minecraft:air", srt({ stone: 1, item_pipe: 1, fluid_pipe: 1 })], "drops");
  t.ok(N(t, 1, 0, 3).net !== N(t, 3, 0, 3).net, "cut");
});

test("15 wrench on each arm; sneaking takes the pipe with upgrades", async (t) => {
  const at = [6, 1, 6], S = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];
  t.set(...at, "item_pipe"); for (const s of S) t.set(at[0] + s[0], at[1] + s[1], at[2] + s[2], "minecraft:chest"); await wait(3);
  const h = t.inst(...at), n = h.nodes[0], p = t.player(6, 0, 3), inv = p.getComponent("minecraft:inventory").container; inv.setItem(p.selectedSlotIndex, stack("wrench"));
  const F = ["Down", "Up", "North", "South", "West", "East"], stand = [[6, 0, 3], [6, 0, 3], [6, 0, 3], [6, 0, 9], [3, 0, 6], [9, 0, 6]];
  const centre = [[8, 6, 8], [8, 10, 8], [8, 8, 6], [8, 8, 10], [6, 8, 8], [10, 8, 8]], res = [];
  for (let d = 0; d < 6; d++) {
    const q = t.at(...stand[d]); p.teleport({ x: q.x + 0.5, y: q.y, z: q.z + 0.5 }); await wait(2);
    const c = centre[d].map((k) => k / 16); await click(p, t, at, F[d], { x: c[0], y: c[1], z: c[2] });
    res.push([d, Object.keys(n.conns).join()].join(":"));
  }
  t.eq(res, ["0:0", "1:0,1", "2:0,1,2", "3:0,1,2,3", "4:0,1,2,3,4", "5:0,1,2,3,4,5"], "centre: each face connects its side");
  n.conns[5].u = [NS + "large_motor", 9]; n.conns[4].u = [NS + "motor", 3];
  const arm = [[8, 2, 6], [8, 14, 6], [8, 8, 0], [8, 8, 16], [2, 8, 6], [14, 8, 6]];
  for (let d = 0; d < 6; d++) {
    const f = d === 3 ? 3 : 2, q = t.at(...(f === 3 ? [6, 0, 9] : [6, 0, 3])); p.teleport({ x: q.x + 0.5, y: q.y, z: q.z + 0.5 }); await wait(2);
    const c = arm[d].map((k) => k / 16), m = [];
    for (let i = 0; i < 3; i++) { await click(p, t, at, F[f], { x: c[0], y: c[1], z: c[2] }); m.push(n.conns[d]?.m ?? "-"); }
    t.eq([d, m, Object.keys(n.conns).length], [d, [1, 2, "-"], 5 - d], "arm in, in-out, out, gone");
  }
  await wait(5); const g = items(inv, t.drops(...at, 6)); t.eq([g.large_motor, g.motor], [9, 3], "motors of removed arms: " + JSON.stringify(g));
});

test("16 player breaks a bundle by hand: three pipes, upgrades, contents of the rest", async (t) => {
  line(t, "fluid_pipe", 1, 3, 3); t.set(2, 1, 3, "minecraft:chest"); await wait(3);
  N(t, 1, 0, 3).net.setFluid(W); N(t, 1, 0, 3).net.amount = 1500; const h = t.inst(2, 0, 3); h.add("item_pipe"); h.add("copper_cable"); await wait(2);
  h.nodeOf("item_pipe").connect(1).u = [NS + "advanced_motor", 7]; await wait(22);
  const p = t.player(2, 0, 1), inv = p.getComponent("minecraft:inventory").container; inv.setItem(p.selectedSlotIndex, stack("minecraft:diamond_pickaxe"));
  p.lookAtBlock(t.at(2, 0, 3)); await wait(2); p.breakBlock(t.at(2, 0, 3), "North"); for (let i = 0; i < 80 && !t.block(2, 0, 3).isAir; i++) await wait(1); p.stopBreakingBlock(); await wait(4);
  const g = items(inv, t.drops(2, 0, 3)); delete g.diamond_pickaxe; delete g.guidebook; t.eq(Object.entries(g).sort(), Object.entries({ fluid_pipe: 1, item_pipe: 1, copper_cable: 1, advanced_motor: 7 }).sort(), "drops");
  const a = N(t, 1, 0, 3), b = N(t, 3, 0, 3); t.eq([a.net !== b.net, a.net.amount, b.net.amount], [true, 500, 500], "neighbours keep their shares");
});

test("17 double chests, hopper, blast furnace", async (t) => {
  // double chest of 54 as source and target; the far half is broken while pipes run
  t.dim.runCommand(`setblock ${t.o.x} 100 ${t.o.z} chest ["minecraft:cardinal_direction"="south"]`); t.dim.runCommand(`setblock ${t.o.x + 1} 100 ${t.o.z} chest ["minecraft:cardinal_direction"="south"]`);
  t.set(1, 0, 4, "minecraft:chest"); line(t, "item_pipe", 1, 1, 1); t.set(1, 0, 2, "item_pipe"); t.set(1, 0, 3, "item_pipe"); await wait(3);
  const D = t.box(1, 0, 0), e = t.box(1, 0, 4); log("INFO double chest size", D.size);
  const c = N(t, 1, 0, 1).connect(2), s = N(t, 1, 0, 3).connect(3); c.w = false; Object.assign(s, { m: 2, w: false, u: [NS + "large_advanced_motor", 9] });
  for (let r = 0; r < 2; r++) { for (let i = 0; i < 27; i++) e.setItem(i, stack("minecraft:dirt", 64)); go(N(t, 1, 0, 1)); await wait(3); }
  t.eq([items(t.box(1, 0, 0)).dirt + (D.size === 27 ? items(t.box(0, 0, 0)).dirt ?? 0 : 0) + (items(e).dirt ?? 0), items(t.box(1, 0, 0)).dirt], [3456, 27 * 64 * (D.size / 27)], "double chest filled");
  // half empty again, then break the other half in the very tick the pipe runs
  const E = t.box(1, 0, 0); E.clearAll(); e.clearAll(); E.setItem(0, stack("minecraft:dirt", 30)); if (E.size > 27) E.setItem(27, stack("minecraft:dirt", 30)); e.setItem(0, stack("minecraft:dirt", 64)); e.setItem(1, stack("minecraft:stone", 64)); await wait(1);
  t.block(0, 0, 0).setType("minecraft:air"); go(N(t, 1, 0, 1)); await wait(6);
  const tot = items(t.box(1, 0, 0), items(e)); const dr = t.drops(0, 0, 0, 3); t.eq([(tot.dirt ?? 0) + (dr.dirt ?? 0), (tot.stone ?? 0) + (dr.stone ?? 0)], [E.size > 27 ? 124 : 94, 64], "half broken: nothing lost or doubled " + JSON.stringify([tot, dr]));
  // chest -> pipe -> hopper -> barrel
  t.set(6, 0, 0, "minecraft:barrel"); t.set(6, 1, 0, "minecraft:hopper", { facing_direction: 0 }); t.set(6, 2, 0, "item_pipe"); t.set(6, 3, 0, "minecraft:chest"); await wait(2);
  t.box(6, 3, 0).setItem(0, stack("minecraft:gravel", 45)); const hp = N(t, 6, 2, 0); Object.assign(hp.connect(1), { m: 2, w: false }); hp.connect(0).w = false; go(hp);
  // blast furnace: iron from above, coal from the side, ingots from below, one network
  t.set(12, 2, 0, "minecraft:chest"); line(t, "item_pipe", 11, 11, 0, 2); t.set(11, 1, 0, "item_pipe"); t.set(11, 0, 0, "item_pipe"); t.set(12, 1, 0, "minecraft:blast_furnace"); t.set(12, 0, 0, "item_pipe"); t.set(11, 3, 0, "item_pipe"); t.set(12, 3, 0, "item_pipe"); t.set(13, 0, 0, "minecraft:chest"); t.set(10, 2, 0, "minecraft:chest"); await wait(3);
  t.set(12, 2, 0, "item_pipe"); await wait(2);
  t.box(10, 2, 0).setItem(0, stack("minecraft:raw_iron", 4)); t.box(10, 2, 0).setItem(1, stack("minecraft:coal", 2));
  Object.assign(N(t, 11, 2, 0).connect(4), { m: 2, w: false }); N(t, 12, 2, 0).connect(0).f = ["minecraft:raw_iron"]; N(t, 11, 1, 0).connect(5).w = false; Object.assign(N(t, 12, 0, 0).connect(1), { m: 2, w: false }); N(t, 12, 0, 0).connect(5).f = ["minecraft:iron_ingot"];
  go(N(t, 11, 1, 0)); await wait(4);
  const bf = t.box(12, 1, 0); t.eq([bf.getItem(0)?.amount, bf.getItem(1)?.typeId], [4, "minecraft:coal"], "furnace loaded, burning: " + t.block(12, 1, 0).typeId);
  await wait(470);
  t.eq([items(t.box(13, 0, 0)), t.box(10, 2, 0).getItem(1)], [{ iron_ingot: 4 }, undefined], "ingots arrive");
  t.eq(items(t.box(6, 0, 0), items(t.box(6, 1, 0), items(t.box(6, 3, 0)))), { gravel: 45 }, "hopper line");
  t.eq(items(t.box(6, 0, 0)), { gravel: 45 }, "all through the hopper");
});

test("18 source and target are the same chest; ring of three chests", async (t) => {
  t.set(1, 0, 1, "minecraft:chest"); for (const [x, z] of [[0, 1], [0, 0], [1, 0], [2, 0], [2, 1]]) t.set(x, 0, z, "item_pipe"); await wait(2);
  Object.assign(N(t, 0, 0, 1).connect(5), { m: 1, w: false, u: [NS + "large_advanced_motor", 9] }); Object.assign(N(t, 2, 0, 1).connect(4), { m: 1, w: false, u: [NS + "large_motor", 9] });
  const c = t.box(1, 0, 1); [40, 64, 3, 64, 17].forEach((n, i) => c.setItem(i * 3, stack("minecraft:dirt", n))); c.setItem(1, stack("minecraft:egg", 13)); c.setItem(2, stack("minecraft:iron_axe"));
  for (let i = 0; i < 25; i++) { go(N(t, 0, 0, 1)); await wait(1); t.eq(Object.entries(items(c)).sort(), [["dirt", 188], ["egg", 13], ["iron_axe", 1]], "round " + i); }
  for (let i = 0; i < 27; i++) if (!c.getItem(i)) c.setItem(i, stack("minecraft:dirt", 64)); const w = items(c);          // full
  for (let i = 0; i < 10; i++) { go(N(t, 0, 0, 1)); await wait(1); } t.eq(Object.entries(items(c)).sort(), Object.entries(w).sort(), "full chest");
});

for (const [name, seed0, gap] of [["19a random building, one action a tick", 12345, true], ["19b the same, other seed", 777, true], ["19c several actions in one tick (scripts of other add-ons)", 12345, false]]) test(name, async (t) => {
  let seed = seed0; const R = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const G = 7, ends = [[-1, 0, 2, 5], [G, 0, 3, 4], [2, 0, G, 2], [4, 0, -1, 3]];            // x,y,z, direction from chest to grid
  for (const [x, y, z] of ends) t.set(x, y, z, "minecraft:chest");
  t.box(...ends[0]).setItem(0, stack("minecraft:dirt", 64)); t.box(...ends[1]).setItem(4, stack("minecraft:egg", 16)); for (let i = 0; i < 5; i++) t.box(...ends[2]).setItem(i, stack("minecraft:stone", 64));
  const ty = ["item_pipe", "blue_item_pipe", "copper_cable", "fluid_pipe"], count = () => { const o = {}; for (const e of ends) items(t.box(...e.slice(0, 3)), o); return [o.dirt, o.egg, o.stone]; };
  let moves = 0;
  for (let s = 0; s < (gap ? 300 : 260); s++) {
    const x = R(G), z = R(G), b = t.block(x, 0, z), k = R(10);
    if (b.isAir) t.set(x, 0, z, ty[R(3) ? 0 : R(4)]);
    else { const h = t.inst(x, 0, z); if (!h?.nodes) throw new Error("no host at " + b.typeId); if (k < 2) t.set(x, 0, z, "minecraft:air"); else if (k < 5) { const q = ty[R(4)]; if (h.canAdd(q)) h.add(q); } else if (k < 6 && h.nodes.length > 1) h.remove(h.nodes[R(h.nodes.length)]); else for (const n of h.nodes) for (let d = 0; d < 6; d++) { const c = n.connect(d) ?? n.conns[d]; if (c && n.kind === "item") Object.assign(c, { m: R(3), w: false, ip: R(5), ep: R(5) - 3, u: [NS + "large_motor", R(9) + 1] }); if (R(2)) link(n, d, true); h.connectionsChanged(); } }
    if (gap || R(3)) { await wait(1); for (const n of networks) if (n.kind === "item" && [...n.nodes][0]?.host.x >= t.o.x - 1 && [...n.nodes][0].host.x < t.o.x + 20 && [...n.nodes][0].host.z >= t.o.z && [...n.nodes][0].host.z < t.o.z + 20) { moves += n.moved; n.wait = 0; } }
    if (s % 20 === 19) { await wait(2); t.eq(count(), [64, 16, 320], "step " + s); }
  }
  t.ok(moves > 50, "moved " + moves);
  await wait(70);
  // links agree on both sides, networks agree with links, states agree with masks
  for (let x = 0; x < G; x++) for (let z = 0; z < G; z++) { const h = t.block(x, 0, z).isAir ? undefined : t.inst(x, 0, z); if (!h) continue;
    for (const n of h.nodes) { t.ok(n.net && n.net.nodes.has(n), "has a network"); for (const [d, dx, dz] of [[2, 0, -1], [3, 0, 1], [4, -1, 0], [5, 1, 0]]) { if (!(n.links & (1 << d))) continue; const o = t.inst(x + dx, 0, z + dz)?.nodeOf?.(n.type); t.ok(o && o.links & (1 << (d ^ 1)) && o.net === n.net, `link ${x},${z} ${n.type} ${d}`); } } 
    if (h.nodes.length === 1) { const st = ["down", "up", "north", "south", "west", "east"].map((k) => t.block(x, 0, z).permutation.getState("mi:" + k)); t.eq(st, [0, 1, 2, 3, 4, 5].map((d) => !!(h.mask(h.nodes[0]) & (1 << d))), "drawn arms"); } }
});

test("20 across the edge of loaded chunks: items, fluid, energy", async (t) => {
  const mgr = world.tickingAreaManager, X = 8000, { dim } = t, area = (n, x) => mgr.createTickingArea(n, { dimension: dim, from: { x, y: 0, z: 0 }, to: { x: x + 15, y: 0, z: 15 } });
  await area("z0", X); await area("z1", X + 16);
  const at = (x, z) => dim.getBlock({ x: X + x, y: 100, z }), I = (x, z) => lookup(dim.id, X + x, 100, z);
  for (let x = 10; x < 22; x++) { at(x, 2).setType(NS + "item_pipe"); at(x, 5).setType(NS + "fluid_pipe"); at(x, 8).setType(NS + "tin_cable"); }
  at(9, 2).setType("minecraft:chest"); at(22, 2).setType("minecraft:chest"); at(9, 5).setType(NS + "steel_tank"); at(22, 5).setType(NS + "steel_tank"); at(22, 8).setType(NS + "lv_storage_unit");
  await wait(4);
  const inv = (x) => at(x, 2).getComponent("minecraft:inventory").container; for (let i = 0; i < 10; i++) inv(9).setItem(i, stack("minecraft:dirt", 64));
  Object.assign(I(10, 2).nodes[0].connect(4), { m: 2, w: false, u: [NS + "large_motor", 1] }); I(21, 2).nodes[0].connect(5).w = false;
  I(9, 5).put(W, 16000); I(10, 5).nodes[0].connect(4).m = 1; I(21, 5).nodes[0].connect(5).m = 1; I(21, 8).nodes[0].connect(5);
  const cab = I(21, 8).nodes[0]; cab.net.amount = 0; go(I(10, 2).nodes[0]); await wait(4);
  const fl = () => I(9, 5).amount + I(22, 5).amount + [...new Set([I(10, 5).nodes[0].net, I(21, 5).nodes[0].net])].reduce((s, n) => s + (n?.amount ?? 0), 0);
  t.eq([items(inv(9)).dirt + items(inv(22)).dirt, items(inv(22)).dirt > 0, fl()], [640, true, 16000], "loaded");
  for (let r = 0; r < 3; r++) {
    const far = r % 2 ? "z0" : "z1", probe = r % 2 ? 10 : 21; await mgr.removeTickingArea(far); let k = 0; while (I(probe, 2).live && k++ < 200) { go(I(10, 2).nodes[0].net ? I(10, 2).nodes[0] : I(21, 2).nodes[0]); await wait(1); }
    t.ok(!I(probe, 2).live, "unloaded after " + k); await wait(20); await area(far, X + (r % 2 ? 0 : 16)); for (k = 0; k < 100 && !(I(probe, 2)?.live && I(probe, 5)?.live && I(r % 2 ? 9 : 22, 5)?.live); k++) await wait(1); await wait(25);
    t.eq([items(inv(9)).dirt + items(inv(22)).dirt, fl(), I(10, 2).nodes[0].net === I(21, 2).nodes[0].net, I(10, 5).nodes[0].net.nodes.size], [640, 16000, true, 12], "round " + r);
  }
  await mgr.removeTickingArea("z0"); await mgr.removeTickingArea("z1");
});

const pipesRow = async (t, z, n) => { line(t, "item_pipe", 0, n - 1, z); t.set(0, 0, z - 1, "minecraft:obsidian"); await wait(3); };
const near = (t, x, z, r = 9) => { const o = t.drops(x, 0, z, r); return o; };
test("21 neighbouring pipes that go in the same tick all drop (script or command)", async (t) => {
  await pipesRow(t, 3, 6);
  t.dim.runCommand(`fill ${t.o.x} 100 ${t.o.z + 3} ${t.o.x + 5} 100 ${t.o.z + 3} air destroy`); await wait(8);
  t.eq(near(t, 3, 3), { item_pipe: 6 }, "drops of six pipes");
});
test("22 an explosion takes pipes with upgrades and bundles: every one drops", async (t) => {
  for (const x of [0, 1, 2, 3, 4]) t.set(x, 0, 3, "item_pipe"); t.set(2, 0, 4, "minecraft:obsidian"); t.set(5, 0, 3, "minecraft:barrel"); await wait(3);
  t.inst(2, 0, 3).add("copper_cable"); Object.assign(N(t, 4, 0, 3).connect(5), { u: [NS + "motor", 5] }); await wait(3);
  t.dim.createExplosion(t.at(2.5, 1.2, 3.5), 4, { breaksBlocks: true }); await wait(12);
  const left = [0, 1, 2, 3, 4].filter((x) => !t.block(x, 0, 3).isAir).length, d = near(t, 2, 3, 14); log("INFO explosion left", left, JSON.stringify(d));
  t.eq([left, d.item_pipe, d.copper_cable, d.motor], [0, 5, 1, 5], "pipes left, dropped pipes, cable, motors");
});
test("23 control: one pipe at a time, explosion", async (t) => {
  for (const x of [0, 2, 4]) t.set(x, 0, 3, "item_pipe"); await wait(3);
  t.dim.createExplosion(t.at(2.5, 1.2, 3.5), 4, { breaksBlocks: true }); await wait(12);
  t.eq(near(t, 2, 3, 14).item_pipe, 3, "three single pipes");
});
test("24 configuration card: motors come out of the pocket, never from nowhere", async (t) => {
  t.set(2, 0, 3, "minecraft:chest"); t.set(3, 0, 3, "item_pipe"); await wait(2); const c = N(t, 3, 0, 3).connect(4);
  const p = t.player(3, 0, 1), inv = p.getComponent("minecraft:inventory").container, card = stack("config_card");
  card.setDynamicProperty("mi:config", JSON.stringify({ k: "item", m: 2, w: false, ip: 1, ep: 2, f: [], u: [NS + "motor", 5] })); inv.setItem(p.selectedSlotIndex, card); inv.setItem(7, stack("motor", 3));
  const arm = { x: 2 / 16, y: 0.5, z: 6 / 16 }; await click(p, t, [3, 0, 3], "North", arm);
  t.eq([c.m, c.u, items(inv).motor], [2, [NS + "motor", 3], undefined], "three were there"); inv.setItem(7, stack("motor", 10)); await click(p, t, [3, 0, 3], "North", arm);
  t.eq([c.u, items(inv).motor], [[NS + "motor", 5], 8], "two more"); c.u = [NS + "large_motor", 4]; await click(p, t, [3, 0, 3], "North", arm);
  t.eq([c.u, items(inv).motor, items(inv).large_motor], [[NS + "motor", 5], 3, 4], "other motors come back");
});
test("25 silk touch takes a pipe once, survival; creative takes nothing", async (t) => {
  t.set(1, 0, 3, "item_pipe"); t.set(4, 0, 3, "fluid_pipe"); const pick = stack("minecraft:diamond_pickaxe"); pick.getComponent("minecraft:enchantable").addEnchantment({ type: EnchantmentTypes.get("silk_touch"), level: 1 });
  for (const [x, mode, want] of [[1, "Survival", 1], [4, "Creative", 0]]) { const p = t.player(x, 0, 1, mode); const inv = p.getComponent("minecraft:inventory").container; inv.setItem(p.selectedSlotIndex, pick); p.lookAtBlock(t.at(x, 0, 3)); await wait(2); p.breakBlock(t.at(x, 0, 3), "North"); for (let i = 0; i < 60 && !t.block(x, 0, 3).isAir; i++) await wait(1); p.stopBreakingBlock(); await wait(25);
    const g = items(inv, t.drops(x, 0, 3, 1.9)); t.eq((g.item_pipe ?? 0) + (g.fluid_pipe ?? 0), want, mode); }
});
test("26 a script takes two linked pipes away in one tick", async (t) => {
  for (const z of [2, 6]) { line(t, "item_pipe", 0, 3, z); await wait(3); }
  N(t, 1, 0, 2).conns = {}; for (const x of [1, 2]) t.block(x, 0, 2).setType("minecraft:air"); await wait(5);
  log("INFO script removal", JSON.stringify(near(t, 1, 2, 2.5)), "links", N(t, 0, 0, 2).links, N(t, 3, 0, 2).links, "drawn", t.block(0, 0, 2).permutation.getState("mi:east"), t.block(3, 0, 2).permutation.getState("mi:west"));
  t.eq([near(t, 1, 2, 2.5), N(t, 0, 0, 2).links, N(t, 3, 0, 2).links], [{ item_pipe: 2 }, 0, 0], "drops and neighbours");
});
void ItemStack; void ST;
