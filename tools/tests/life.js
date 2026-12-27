// Tester 8. Run as life.js:2. The first run builds and stops in the middle of everything, the second one compares with what was true in the
// very last tick before the stop (written into the world every tick, so what a script-side save lags behind shows up as a number).
import { ItemStack, system, world } from "@minecraft/server";
import { test as plainTest, wait, stack, layout, log, view, shut, formOf, count, Plot } from "./kit.js";
import { DIRS, make, fill } from "./structure.js";
import { NS, full } from "../core/util.js";
import { instAt, lookup, flush, clock } from "../core/world.js";
import { MACHINES, STORAGE } from "../data/machines.js";
import { FLUIDS } from "../data/fluids.js";
import { SHAPES } from "../data/shapes.js";
import { UPGRADES } from "../data/misc.js";
import { recipeBook } from "../machines/crafter.js";
import { shapeCount } from "../machines/multiblock.js";
import { entryOf } from "../core/itemstore.js";
import { read, make as gear } from "../player/gear.js";
import { machineForm, pipeForm } from "../ui/forms.js";
import { readRemaining } from "../core/itemdata.js";
import { grant, done } from "../player/progress.js";

layout.W = 32; layout.COLS = 4;
const WATER = "minecraft:water", COB = "minecraft:cobblestone";
let round, busy = 0;
/** The tests that need something in the middle of its work at the very end begin with late(). */
const test = (name, fn) => { busy++; plainTest(name, async (t) => { try { await fn(t); } finally { busy--; } }); };
const lateTest = plainTest, late = async () => { while (busy > 0 && !again()) await wait(1); };
const again = () => (round ??= world.getDynamicProperty("t:second") === true);
const put = (k, v) => world.setDynamicProperty("t:" + k, JSON.stringify(v)), get = (k) => JSON.parse(world.getDynamicProperty("t:" + k) ?? "null");
/** From now on fn() is noted at the end of every tick; get(k) after the restart is its last value. */
const track = (k, fn) => system.runInterval(() => { try { put(k, fn()); } catch (e) { put(k, "" + e); } }, 1);
const sumOf = (c, id) => { let n = 0; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s && (!id || s.typeId === full(id))) n += s.amount; } return n; };
const plain = (r) => r[3].length && r[3].every((x) => typeof x[0] === "string" && x[2] === undefined) && r[4].every((x) => x[2] === undefined) && r[5].every((x) => x[2] === undefined) && r[6].every((x) => x[2] === undefined);

// ------------------------------------------------------------------ 1
const KINDS = [...Object.entries(MACHINES), ...Object.entries(STORAGE)];
const spot = (i) => [(i % 14) * 2, 0, Math.floor(i / 14) * 2];
/** Fills everything a machine can remember. */
function stuff(m, id, d) {
  if (STORAGE[id]) { m.res = d.k === "tank" ? NS + "crude_oil" : "minecraft:stick"; m.amount = d.cr ? 0 : m.capacity(m.res) - 3; m.locked = !d.cr; m.changed(); return; }
  if (d.cas) m.setCasing(2);
  if (d.face) m.setFacing(4);
  if (d.out) m.setOutput(1);
  if (d.xi) m.setAuto(true, true);
  if (d.xf) m.setAuto(false, true);
  if (d.rs) m.redstone = 2;
  if (d.od) m.overdrive = 1;
  if (d.up) m.upgrade = [NS + "turbo_upgrade", 17];
  m.owner = "-4294967295";
  if (m.capacity()) m.eu = Math.min(12347, m.capacity() - 1);
  const items = ["minecraft:light_blue_glazed_terracotta", "minecraft:polished_blackstone_brick_wall", NS + "stainless_steel_rotor"].filter((x) => { try { return new ItemStack(x); } catch { return false; } });
  for (let i = 0; i < m.n; i++) {
    const it = d.it[i][2] ?? items[i % items.length];
    m.cont.setItem(i, stack(it, 1 + (i % 5)));
    m.types[i] = it; m.counts[i] = 1 + (i % 5);
    if (m.flagsOf(i) & 4) m.lockItem(i, it);
    m.setCap(i, 33);
  }
  for (let i = 0; i < m.fluids.length; i++) {
    const f = d.fl?.[i]?.[2] ?? (i % 2 ? NS + "crude_oil" : WATER);
    m.fluids[i].f = f; m.fluids[i].a = (d.fl?.[i]?.[1] ?? 5000) - 1 - i;
    if (d.fl?.[i] && m.fluidFlags(i) & 4) m.lockFluid(i, f);
  }
  if (m.setShape) m.setShape(shapeCount(id) - 1);
  if (m.crafter) { const r = m.crafter.book.all[0]; if (r) Object.assign(m.crafter, { recipe: r, used: 7, paid: true, total: r[1] * r[2], maxEu: 9, eff: 3, maxEff: 11 }); }
  if (m.heater) m.heater.temp = 321;
  if ("boost" in m) m.boost = 77;
  if ("buffer" in m) m.buffer = 55;
  if ("volume" in m) m.volume = 999999;
  if ("left" in m) m.left = 4321;
  if ("heat" in m && !m.heater) m.heat = 432;
  m.dirty = true;
}
test("1 every machine, hatch, controller, tank and barrel with all it can remember", async (t) => {
  if (!again()) {
    const long = [];
    KINDS.forEach(([id, d], i) => {
      const [x, y, z] = spot(i), m = t.put(x, y, z, id);
      stuff(m, id, d);
      m.tick = () => {};                                   // stands still from here on
      flush(m);
      if (m.overflow) long.push(id);
      const c = t.block(x, y, z).getComponent("minecraft:inventory")?.container;
      put("1:" + id, [m.serialize(), t.block(x, y, z).permutation.getAllStates(), m.n ? Array.from({ length: m.n }, (_, k) => [c.getItem(k)?.typeId, c.getItem(k)?.amount]) : 0]);
    });
    log("INFO 1:", KINDS.length, "kinds;", long.length, "too long for the block:", long.slice(0, 5).join(" "));
    t.eq(KINDS.length, 125, "kinds");
    return;
  }
  const bad = [];
  KINDS.forEach(([id], i) => {
    const [x, y, z] = spot(i), raw = early.get(t.at(x, y, z).x + "," + t.at(x, y, z).z), [want, states, items] = get("1:" + id);
    if (!raw) { bad.push(id + " not seen"); return; }
    t.checks += 2;
    const fresh = new (Object.getPrototypeOf(t.inst(x, y, z)).constructor)(t.block(x, y, z));
    fresh.deserialize(JSON.parse(raw.s ?? "{}"));
    if (JSON.stringify(JSON.parse(raw.s ?? "{}")) !== JSON.stringify(want)) bad.push(`${id} saved ${raw.s} wanted ${JSON.stringify(want)}`);
    const o = JSON.parse(JSON.stringify(fresh.serialize()));
    if (JSON.stringify(o) !== JSON.stringify(want)) bad.push(`${id} read ${JSON.stringify(o)} wanted ${JSON.stringify(want)}`);
    if (JSON.stringify(raw.st) !== JSON.stringify(states)) bad.push(`${id} states ${JSON.stringify(raw.st)} wanted ${JSON.stringify(states)}`);
    if (items && JSON.stringify(raw.it.slice(0, items.length)) !== JSON.stringify(items)) bad.push(`${id} items ${JSON.stringify(raw.it)} wanted ${JSON.stringify(items)}`);
  });
  for (const b of bad.slice(0, 8)) log("INFO 1 DIFF", b.slice(0, 800));
  t.eq(bad.length, 0, "different after the restart");
});
/** What the blocks of test 1 hold in the first tick they are there. */
const early = new Map();
world.afterEvents.worldLoad.subscribe(() => {
  if (!again()) return;
  const dim = world.getDimension("overworld");
  const h = system.runInterval(() => {
    for (let i = 0; i < KINDS.length; i++) {
      const [x, , z] = spot(i), at = { x: x + 2, y: 100, z: z + 2 }, k = at.x + "," + at.z;
      if (early.has(k)) continue;
      let b; try { b = dim.getBlock(at); } catch { b = undefined; }
      if (!b || b.isAir) continue;
      const c = b.getComponent("minecraft:inventory")?.container;
      let s = b.getComponent("minecraft:dynamic_properties")?.get("s");
      if (s === "@") s = world.getDynamicProperty(`mi:o:minecraft:overworld:${at.x},100,${at.z}`) ?? world.getDynamicProperty(`mi:o:overworld:${at.x},100,${at.z}`);
      early.set(k, { s, st: b.permutation.getAllStates(), it: c ? Array.from({ length: c.size }, (_, j) => [c.getItem(j)?.typeId, c.getItem(j)?.amount]) : [] });
    }
    if (early.size === KINDS.length) system.clearRun(h);
  }, 1);
});

// ------------------------------------------------------------------ 2
const RUNS = ["electric_macerator", "electric_compressor", "electric_cutting_machine", "electric_wiremill", "assembler", "chemical_reactor", "electric_mixer", "polarizer", "bronze_macerator", "steel_compressor"].filter((x) => MACHINES[x]);
/** Machines work N times with exactly the energy that needs. all() = [work done and stored, inputs left + running + made], both constant. */
const pick = (type, lo, hi, limit) => recipeBook(type).all.filter((r) => plain(r) && r[1] <= limit && r[1] * r[2] >= lo && r[1] * r[2] <= hi && r[3].every((x) => x[1] <= 32) && r[4].length === 1).sort((a, b) => b[1] * b[2] - a[1] * a[2])[0];
lateTest("2 single machines in the middle of a recipe: nothing twice, nothing lost, energy exact", async (t) => {
  await late();
  const N = 2, st = {};
  RUNS.forEach((id, i) => {
    const d = MACHINES[id], steam = d.k === "steam", r = steam ? pick(d.type, 200, 400, 2) : pick(d.type, 700, 1600, 8);
    if (!r) { log("INFO 2: no recipe for", id); return; }
    const x = i * 2, m = again() ? t.inst(x, 0, 0) : t.put(x, 0, 0, id), total = r[1] * r[2];
    st[id] = { m, r, total, steam };
    if (!again()) {
      r[3].forEach((q, k) => m.cont.setItem(k, stack(q[0], q[1] * N)));
      r[5].forEach((q, k) => { const j = k + (steam ? 1 : 0); m.fluids[j].f = q[0]; m.fluids[j].a = q[1] * N; });
      if (steam) { m.fluids[0].f = NS + "steam"; m.fluids[0].a = total * N; } else m.eu = total * N;
      m.contentsChanged();
    }
  });
  const look = () => Object.fromEntries(Object.entries(st).map(([id, { m, r, total, steam }]) => {
    const made = sumOf(m.cont, r[4][0][0]) / r[4][0][1], left = sumOf(m.cont, r[3][0][0]) / r[3][0][1], on = m.crafter.recipe && m.crafter.used > 0 ? 1 : 0;
    return [id, { work: (steam ? m.fluids[0].a : m.eu) + m.crafter.used + made * total, n: made + left + on, made, used: m.crafter.used }];
  }));
  if (!again()) {
    await wait(70);
    const l = look();
    for (const id in l) t.ok(l[id].used > 0 || l[id].made > 0, `${id} works ${JSON.stringify(l[id])}`);
    track("2", look);
    await wait(30);
    return;
  }
  const was = get("2"), now = look();
  for (const id in st) if (now[id].n !== N) log("INFO 2 DIFF", id, JSON.stringify(was[id]), "->", JSON.stringify(now[id]), "saved recipe", JSON.stringify(st[id].m.crafter.save()));
  for (const id in st) {
    const { total } = st[id]; if (now[id].n !== N) continue;
    t.eq([was[id].work, was[id].n], [total * N, N], id + " before the stop");
    t.eq([now[id].work, now[id].n], [total * N, N], id + " after the restart");
  }
  log("INFO 2:", Object.keys(st).map((id) => `${id} ${was[id].made}+${was[id].used}`).join(", "));
  for (let k = 0; k < 500 && Object.values(st).some(({ m, r }) => sumOf(m.cont, r[4][0][0]) < r[4][0][1] * N); k++) await wait(1);
  const end = look();
  t.eq(Object.keys(st).filter((id) => now[id].n !== N), [], "machines that lost the inputs of the running recipe");
  for (const id in st) t.eq([end[id].made, end[id].work, st[id].m.crafter.recipe ? end[id].used : 0], [N, st[id].total * N, 0], id + " finished");
});

// ------------------------------------------------------------------ 2b
lateTest("2b forty machines that began their only recipe 0 to 200 ticks before the stop all finish it", async (t) => {
  const r = pick("macerator", 1500, 3000, 4), ms = Array.from({ length: 40 }, (_, i) => [(i % 10) * 2, 0, Math.floor(i / 10) * 2]);
  await late();
  if (!again()) {
    const list = ms.map((p) => { const m = t.put(...p, "electric_macerator"); m.eu = 3200; m.dirty = true; return m; });
    const box = {}; track("2b", () => list.map((m, i) => [box[i] ?? -1, m.crafter.used, m.counts[0], m.counts.slice(1).reduce((a, b) => a + b, 0), clock.t - (box[i] ?? clock.t)]));
    for (const [i, m] of list.entries()) { m.cont.setItem(0, stack(r[3][0][0], r[3][0][1])); m.contentsChanged(); box[i] = clock.t; await wait(5); }
    await wait(3); return;
  }
  const was = get("2b"), l = ms.map((p) => t.inst(...p));
  for (let k = 0; k < 500; k++) { for (const m of l) m.eu = 3200; await wait(1); }
  const lost = l.flatMap((m, i) => (sumOf(m.cont) === 0 ? [i] : []));
  log("INFO 2b recipe", JSON.stringify(r[0]), r[1] + "x" + r[2], "lost by machines that began", lost.map((i) => was[i][4]).join(","), "ticks before the stop; the others began", l.flatMap((_, i) => (lost.includes(i) ? [] : [was[i][4]])).join(","));
  t.eq(lost.length, 0, "machines without a product and without the input");
});

// ------------------------------------------------------------------ 3
lateTest("3 a multiblock in the middle of a recipe, with modules, locks and energy in the hatch", async (t) => {
  const r = recipeBook("vacuum_freezer").all.filter((x) => plain(x) && x[3].length === 1 && !x[5].length && x[1] <= 128 && x[1] * x[2] >= 8000).sort((a, b) => a[1] * a[2] - b[1] * b[2])[0], total = r[1] * r[2], N = 2;
  const at = { "1,-1,0": "advanced_item_input_hatch", "-1,-1,0": "hv_energy_input_hatch", "1,-1,1": "advanced_item_output_hatch" };
  let c, i, e, o;
  await late();
  const look = () => ({ n: sumOf(i.cont, r[3][0][0]) / r[3][0][1] + sumOf(o.cont, r[4][0][0]) / r[4][0][1] + (c.crafter.used > 0 ? 1 : 0), work: e.eu + c.crafter.used + (sumOf(o.cont, r[4][0][0]) / r[4][0][1]) * total, used: c.crafter.used, eff: c.crafter.eff, up: [c.upgrade, c.redstone, c.overdrive, c.owner], locks: [i.locks, i.caps, o.locks] });
  if (!again()) {
    [c, i, e, o] = await make(t, "vacuum_freezer", at);
    c.install("upgrade", NS + "turbo_upgrade", 3); c.redstone = 2; c.overdrive = 1; c.owner = "-77"; c.dirty = true;
    i.lockItem(0, r[3][0][0]); i.setCap(0, 21); o.lockItem(1, r[4][0][0]);
    i.cont.setItem(0, stack(r[3][0][0], r[3][0][1] * N)); i.contentsChanged(); e.eu = total * N; e.dirty = true;
    t.ok(e.eu <= e.capacity(), `room for the energy ${e.eu} ${e.capacity()}`);
    await wait(20);
    t.ok(c.crafter.used > 0, "works"); track("3", look); await wait(20);
    put("3p", [c, i, e, o].map((m) => [m.x, m.y, m.z]));
    return;
  }
  [c, i, e, o] = get("3p").map((p) => instAt(t.dim.getBlock({ x: p[0], y: p[1], z: p[2] })));
  const was = get("3");
  for (let k = 0; k < 100 && !c.matched; k++) await wait(1);
  t.ok(c.matched, "matched again");
  const now = look();
  t.eq([was.n, was.work], [N, total * N], "before");
  log("INFO 3: progress before", was.used, "after", now.used, "work before/after", was.work, now.work);
  t.eq([now.n, now.up, now.locks], [N, was.up, was.locks], "after");
  t.near(now.work, total * N, 60 * 160, "energy in hatch and recipe together after the restart");
  for (let k = 0; k < 600 && sumOf(o.cont, r[4][0][0]) < r[4][0][1] * N; k++) { if (e.eu < 500) e.eu += 5000; await wait(1); }
  await wait(20);
  t.eq([sumOf(o.cont, r[4][0][0]), sumOf(i.cont, r[3][0][0])], [r[4][0][1] * N, 0], "exactly the products");
});

// ------------------------------------------------------------------ 4
test("4 a nuclear reactor in full operation", async (t) => {
  let l;
  const look = () => l.map((h) => (h.d.k === "mb_reactor" ? [h.matched, h.efficiency.avg.map(Math.round)] : [h.left ?? h.fluids.map((f) => f.a), Math.round(h.temp), h.history.avg.slice(0, 2).map(Math.round), h.types[0] ?? ""]));
  if (!again()) {
    const spots = SHAPES.nuclear_reactor[0].b.filter((c) => c[4] >= 0).map((c) => c.slice(0, 3)), s = (x, z) => spots.find((q) => q[0] === x && q[2] === z);
    l = await make(t, "nuclear_reactor", { [s(0, 2)]: "nuclear_item_hatch", [s(1, 2)]: "nuclear_item_hatch", [s(0, 1)]: "nuclear_fluid_hatch", [s(0, 3)]: "nuclear_fluid_hatch" });
    for (const h of [l[1], l[2]]) { h.cont.setItem(0, stack("le_uranium_fuel_rod_quad")); h.contentsChanged(); }
    for (const h of [l[3], l[4]]) fill(h, WATER);
    await wait(150);
    t.ok(l[1].left < 40960000 && l[1].temp > 0, "runs");
    put("4p", l.map((m) => [m.x, m.y, m.z])); track("4", look);
    await wait(20);
    return;
  }
  const was = get("4");
  l = get("4p").map((p) => instAt(t.dim.getBlock({ x: p[0], y: p[1], z: p[2] })));
  const now = look();
  log("INFO 4 before", JSON.stringify(was)); log("INFO 4 after ", JSON.stringify(now));
  for (const k of [1, 2]) { t.ok(now[k][0] - was[k][0] >= -2000 && now[k][0] - was[k][0] <= 20 * (was[k][2][0] + was[k][2][1] + 5) * 3, `fuel left ${was[k][0]} -> ${now[k][0]}`); t.near(now[k][1], was[k][1], Math.max(30, was[k][1] * 0.1), "heat"); t.eq(now[k][3], was[k][3], "rod"); }
  for (let k = 0; k < 100 && !l[0].matched; k++) await wait(1);
  const left = l[1].left; await wait(20);
  t.ok(l[0].matched && l[1].left < left, "goes on");
});

// ------------------------------------------------------------------ 5: loops that never stand still
const link = (t, x, y, z, from, to, extra = {}) => { const h = t.inst(x, y, z), n = h.nodes[0]; n.connect(from); n.connect(to); n.conns[from].m = 2; n.conns[to].m = 0; for (const c of [n.conns[from], n.conns[to]]) if ("w" in c) c.w = false; Object.assign(n.conns[from], extra); n.net.ends = null; h.connectionsChanged(); };
const LOOP = { items: (t) => sumOf(t.box(0, 0, 0), COB) + t.inst(2, 0, 0).amount + sumOf(t.box(4, 0, 0), COB) + t.inst(6, 0, 0).amount, fluid: (t) => [0, 2, 4].reduce((n, x) => n + t.inst(x, 0, 6).amount, 0) + [1, 3].reduce((n, x) => n + t.inst(x, 0, 6).nodes[0].net.amount, 0) + t.inst(2, 0, 7).nodes[0].net.amount,
  eu: (t) => t.inst(0, 0, 12).eu + t.inst(4, 0, 12).eu + t.inst(1, 0, 12).nodes[0].net.amount };
lateTest("5 pipes, barrels, tanks and cables stopped while they work: contents before and after", async (t) => {
  await late();
  if (!again()) {
    // chest -> barrel -> chest -> barrel, a player-sized stream (large motors)
    t.set(0, 0, 0, "minecraft:chest"); t.put(2, 0, 0, "steel_barrel"); t.set(4, 0, 0, "minecraft:chest"); t.put(6, 0, 0, "steel_barrel");
    for (const x of [1, 3, 5]) t.set(x, 0, 0, "item_pipe");
    await wait(2);
    for (let i = 0; i < 27; i++) t.box(0, 0, 0).setItem(i, stack(COB, 64));
    for (const x of [1, 3, 5]) link(t, x, 0, 0, 4, 5, { u: [NS + "motor", 4] });
    // tank -> tank -> tank -> back
    for (const x of [0, 2, 4]) t.put(x, 0, 6, "steel_tank");
    t.inst(0, 0, 6).put(WATER, 15000);
    for (const x of [1, 3]) t.set(x, 0, 6, "fluid_pipe");
    t.set(2, 0, 7, "iron_barrel"); t.set(2, 0, 7, "fluid_pipe");
    await wait(2);
    for (const x of [1, 3]) link(t, x, 0, 6, 4, 5);
    t.put(0, 0, 12, "lv_storage_unit", { }).eu = 200000; t.put(4, 0, 12, "lv_storage_unit");
    for (const x of [1, 2, 3]) t.set(x, 0, 12, "copper_cable");
    t.inst(0, 0, 12).setOutput?.(5); t.inst(4, 0, 12).setOutput?.(1);
    await wait(2);
    t.inst(1, 0, 12).nodes[0].connect(4); t.inst(3, 0, 12).nodes[0].connect(5); t.inst(1, 0, 12).connectionsChanged(); t.inst(3, 0, 12).connectionsChanged();
    await wait(20);
    const all = () => Object.fromEntries(Object.entries(LOOP).map(([k, f]) => [k, f(t)]));
    t.eq(all(), { items: 27 * 64, fluid: 15000, eu: 200000 }, "all there");
    track("5", () => ({ ...all(), last: t.inst(6, 0, 0).amount, b: t.inst(2, 0, 0).amount, c: [sumOf(t.box(0, 0, 0), COB), sumOf(t.box(4, 0, 0), COB)], e: t.inst(4, 0, 12).eu }));
    await wait(60);
    t.ok(t.inst(6, 0, 0).amount > 0 && t.inst(4, 0, 12).eu > 0, "moves");
    return;
  }
  await wait(25); const was = get("5"), now = Object.fromEntries(Object.entries(LOOP).map(([k, f]) => [k, f(t)]));
  log("INFO 5 before", JSON.stringify(was), "after", JSON.stringify(now));
  t.eq([was.items, was.fluid, was.eu], [27 * 64, 15000, 200000], "before");
  t.near(now.eu, 200000, 60 * 256, "energy, as LIMITATIONS allows"); t.eq([now.items, now.fluid], [27 * 64, 15000], "after the restart");
});

// ------------------------------------------------------------------ 5b
lateTest("5b six pipes from a chest into a barrel and six back, stopped while they work", async (t) => {
  const lanes = Array.from({ length: 12 }, (_, i) => i * 2), all = () => lanes.map((z) => sumOf(t.box(0, 0, z), COB) + t.inst(2, 0, z).amount), am = () => lanes.map((z) => t.inst(2, 0, z).amount);
  const from = (z) => z >= 12;                             // half of them out of the barrel into the chest
  await late();
  if (!again()) {
    for (const z of lanes) { t.set(0, 0, z, "minecraft:chest"); t.put(2, 0, z, "steel_barrel"); t.set(1, 0, z, "item_pipe"); for (let i = 0; i < 27; i++) t.box(0, 0, z).setItem(i, stack(COB, 64)); await wait(5); link(t, 1, 0, z, from(z) ? 5 : 4, from(z) ? 4 : 5, { u: [NS + "large_motor", 4] }); if (from(z)) { t.box(0, 0, z).clearAll(); t.inst(2, 0, z).put(COB, 1728); } }
    await wait(5); track("5b", () => [all(), am()]); await wait(20); return;
  }
  const [was, amounts] = get("5b"), now = all();
  log("INFO 5b wrong by", now.map((n, i) => n - was[i]).join(" "), "barrels", amounts.join(" "));
  t.eq(now, was, "chest and barrel together, before and after");
});

// ------------------------------------------------------------------ 6
lateTest("6 a player fills a barrel, empties another, uses a bucket; the server stops at once", async (t) => {
  // one every tick, as fast as a player who holds the button; what counts is the last second
  const D = "minecraft:cobbled_deepslate", all = () => ({ d: sumOf(t.box(0, 0, 0), D) + t.inst(2, 0, 0).amount + t.inst(4, 0, 0).amount, a: t.inst(2, 0, 0).amount });
  await late();
  if (!again()) {
    t.set(0, 0, 0, "minecraft:chest"); const a = t.put(2, 0, 0, "bronze_barrel"), b = t.put(4, 0, 0, "bronze_barrel");
    for (let i = 0; i < 10; i++) t.box(0, 0, 0).setItem(i, stack(D, 64));
    b.put(D, 1000);
    track("6", all);
    system.runInterval(() => { const c = t.box(0, 0, 0); for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (!s) continue; const n = a.putStack(s, 1); if (s.amount > n) { s.amount -= n; c.setItem(i, s); } else c.setItem(i, undefined); break; } }, 1);
    await wait(40);
    t.eq(all().d, 1640, "all there");
    return;
  }
  const was = get("6"), now = all();
  log("INFO 6 before", JSON.stringify(was), "after", JSON.stringify(now));
  t.eq([was.d, now.d], [1640, 1640], "items in chest and barrels before and after");
});

// ------------------------------------------------------------------ 7
test("7 pipes at rest: filters with data, priorities, motors, fluid, energy, bundle, disguise", async (t) => {
  const look = () => [[2, 0, 0], [2, 0, 4], [2, 0, 8], [2, 0, 12]].map(([x, y, z]) => t.inst(x, y, z).serialize());
  const nets = () => [t.inst(2, 0, 4).nodes[0].net.amount, t.inst(2, 0, 8).nodes[0].net.amount];
  if (!again()) {
    for (const z of [0, 4, 8, 12]) for (const x of [1, 2, 3]) t.set(x, 0, z, z === 0 || z === 12 ? "item_pipe" : z === 4 ? "fluid_pipe" : "copper_cable");
    for (const [x, z] of [[2, 1], [2, 5], [2, 13]]) t.set(x, 0, z, z === 5 ? NS + "steel_tank" : "minecraft:chest");
    await wait(3);
    const h = t.inst(2, 0, 0), s = stack("minecraft:diamond_pickaxe"); s.nameTag = "Mine"; s.setLore(["one", "two"]);
    h.nodes[0].connect(3); Object.assign(h.nodes[0].conns[3], { m: 1, w: false, ip: 100, ep: -100, u: [NS + "large_motor", 3], f: [entryOf(s, h), "minecraft:stick", "", NS + "steel_ingot"].filter(Boolean) }); h.add("gold_cable" in {} ? "gold_cable" : "tin_cable"); h.add("red_fluid_pipe"); h.connectionsChanged();
    const f = t.inst(2, 0, 4); f.nodes[0].net.setFluid(NS + "crude_oil"); f.nodes[0].net.amount = 2500; f.nodes[0].connect(3); Object.assign(f.nodes[0].conns[3], { m: 0, p: -7 }); f.connectionsChanged();
    t.inst(2, 0, 8).nodes[0].net.amount = 111;
    t.inst(2, 0, 12).nodes[0].connect(3); t.inst(2, 0, 12).dress({ n: "minecraft:glass", s: {} }); t.inst(2, 0, 12).connectionsChanged();
    await wait(100);
    track("7", () => [look(), nets()]);
    await wait(5);
    t.eq(t.inst(2, 0, 0).nodes.length, 3, "bundle");
    return;
  }
  await wait(25); const [l, n] = get("7");
  look().forEach((o, i) => t.eq(o, l[i], "pipe " + i));
  t.eq(nets(), n, "contents of the networks");
  const h = t.inst(2, 0, 0), s = stack("minecraft:diamond_pickaxe"); s.nameTag = "Mine"; s.setLore(["one", "two"]);
  t.box(2, 0, 1).setItem(0, stack("minecraft:stick")); await wait(1);
  t.eq([h.nodes.length, t.block(2, 0, 12).typeId, t.inst(2, 0, 12).nodes[0].net.nodes.size], [3, "minecraft:glass", 3], "bundle and disguise");
});

// ------------------------------------------------------------------ 8
test("8 the same place in three dimensions, with long and short data and a disguised pipe", async (t) => {
  const p = t.at(4, 0, 4), q = t.at(6, 0, 4), k = t.at(8, 0, 4), dims = ["overworld", "nether", "the_end"].map((d) => world.getDimension(d));
  for (const d of dims) try { await world.tickingAreaManager.createTickingArea("d" + d.id, { dimension: d, from: p, to: k }); } catch { /* still there */ }
  const look = () => dims.map((d) => [instAt(d.getBlock(p)).serialize(), instAt(d.getBlock(q)).amount, instAt(d.getBlock(k)).cover?.n, instAt(d.getBlock(k)).nodes?.[0]?.type]);
  if (!again()) {
    for (const [i, d] of dims.entries()) {
      d.getBlock(p).setType(NS + "assembler"); const m = instAt(d.getBlock(p));
      for (let j = 0; j < (i === 1 ? 2 : 12); j++) { m.lockItem(j, i ? "minecraft:light_blue_glazed_terracotta" : "minecraft:polished_blackstone_brick_wall"); m.setCap(j, 10 + i); }
      for (let j = 0; j < (i === 1 ? 0 : 12); j++) m.reserve(j, "minecraft:polished_blackstone_brick_stairs_of_dimension_number_" + i + "_and_some_more_text"), m.crafter.recipe = null;
      m.tick = () => {}; m.eu = 100 + i; m.dirty = true; flush(m);
      d.getBlock(q).setType(NS + "steel_barrel"); instAt(d.getBlock(q)).put(["minecraft:dirt", "minecraft:sand", "minecraft:gravel"][i], 500 + i);
      d.getBlock(k).setType(NS + ["item_pipe", "fluid_pipe", "copper_cable"][i]); instAt(d.getBlock(k)).dress({ n: ["minecraft:stone", "minecraft:netherrack", "minecraft:end_stone"][i], s: {} });
    }
    await wait(50);
    log("INFO 8 long data:", dims.map((d) => instAt(d.getBlock(p)).overflow).join(" "));
    put("8", look());
    return;
  }
  const was = get("8"), now = look();
  dims.forEach((d, i) => { delete was[i][0].rl; delete now[i][0].rl; delete now[i][0].R; t.eq(now[i], was[i], d.id); });
});

// ------------------------------------------------------------------ 9
test("9 charge, fuel, filled tanks and used rods lie in a chest", async (t) => {
  const things = () => { const c = t.box(2, 0, 2); return Array.from({ length: 6 }, (_, i) => { const s = c.getItem(i); return s ? [s.typeId, read(s), s.getComponent("minecraft:block_dynamic_properties")?.get("s"), s.getRawLore(), s.getComponent("minecraft:durability")?.damage] : null; }); };
  if (!again()) {
    t.set(2, 0, 2, "minecraft:chest"); const c = t.box(2, 0, 2);
    c.setItem(0, gear(NS + "gravichestplate", { e: 123456, on: 1 })); c.setItem(1, gear(NS + "diesel_jetpack", { f: NS + "diesel", a: 777, on: 1 }));
    const k = t.put(5, 0, 2, "steel_tank"); k.put(NS + "crude_oil", 4444); k.locked = true; c.setItem(2, k.toStack());
    const b = t.put(7, 0, 2, "gold_barrel" in STORAGE ? "gold_barrel" : "iron_barrel"); b.put("minecraft:stick", 321); c.setItem(3, b.toStack());
    c.setItem(4, gear(NS + "steam_mining_drill", { w: 500, b: 90, r: "minecraft:coal" }));
    await wait(5); put("9", things()); t.ok(things()[0] && things()[2], JSON.stringify(things()).slice(0, 500)); return;
  }
  t.eq(things(), get("9"), "items");
  t.set(9, 0, 2, "steel_tank"); const p = t.player(5, 0, 6); await wait(5); p.setItem(t.box(2, 0, 2).getItem(2), 0, true); t.set(12, -1, 6, "minecraft:stone"); await wait(3);
  p.useItemInSlotOnBlock(0, t.at(12, -1, 6), "Up"); await wait(4);
  const k = t.inst(12, 0, 6); t.eq([k?.res, k?.amount, k?.locked], [NS + "crude_oil", 4444, true], "the tank placed after the restart");
});

// ------------------------------------------------------------------ 10
test("10 a chunk unloads in the second after a change and the server stops before it comes back", async (t) => {
  const mgr = world.tickingAreaManager, X = 3000, dim = t.dim, at = (x) => ({ x: X + x, y: 100, z: 5 }), area = () => mgr.createTickingArea("ten", { dimension: dim, from: { x: X, y: 0, z: 0 }, to: { x: X + 15, y: 0, z: 15 } });
  if (!again()) {
    await area();
    dim.getBlock(at(2)).setType(NS + "steel_barrel"); dim.getBlock(at(4)).setType(NS + "steel_tank"); dim.getBlock(at(6)).setType(NS + "electric_macerator"); dim.getBlock(at(8)).setType("minecraft:chest");
    await wait(60);
    const b = instAt(dim.getBlock(at(2))), k = instAt(dim.getBlock(at(4))), m = instAt(dim.getBlock(at(6)));
    b.put(COB, 100); k.put(WATER, 1000); await wait(45);
    while ((clock.t + b.phase) % 20 !== 1) await wait(1);            // just after it was saved
    b.put(COB, 640); k.put(WATER, 9000); m.setCap(0, 5); m.eu = 1234; m.dirty = true;
    await mgr.removeTickingArea("ten");
    let n = 0; while (lookup(dim.id, X + 2, 100, 5).live && n++ < 200) await wait(1);
    log("INFO 10: parked after", n, "ticks, still to save:", b.dirty, k.dirty, m.dirty);
    t.eq([b.live, b.amount], [false, 740], "parked with its contents");
    await wait(5);
    return;
  }
  try { await area(); } catch { /* there */ }
  await wait(30);
  const b = instAt(dim.getBlock(at(2))), k = instAt(dim.getBlock(at(4))), m = instAt(dim.getBlock(at(6)));
  t.eq([b.amount, k.amount, m.caps[0], m.eu], [740, 10000, 5, 1234], "after the restart");
  await mgr.removeTickingArea("ten");
});

// ------------------------------------------------------------------ 11
test("11 chunks go and come five times while a line of machines runs across the border", async (t) => {
  if (again()) return;
  const mgr = world.tickingAreaManager, X = 5008, dim = t.dim, area = (n, x) => mgr.createTickingArea(n, { dimension: dim, from: { x, y: 0, z: 0 }, to: { x: x + 15, y: 0, z: 15 } }), T = Object.assign(Object.create(Plot.prototype), { dim, o: { x: X, y: 100, z: 4 }, players: [], checks: 0 });
  await area("e0", 4992); await area("e1", 5008); await area("e2", 5024);
  // chest | pipe over the border | machine -> pipe -> barrel;    x -3 .. 4, the border lies at 0
  T.set(-4, 0, 0, "minecraft:chest"); for (const x of [-3, -2, -1, 0]) T.set(x, 0, 0, "item_pipe"); const m = T.put(1, 0, 0, "electric_macerator"); for (const x of [2, 3]) T.set(x, 0, 0, "item_pipe"); const bar = T.put(4, 0, 0, "steel_barrel");
  T.set(1, 1, 0, "copper_cable"); T.set(0, 1, 0, "copper_cable"); T.set(-1, 1, 0, "copper_cable"); T.put(-2, 1, 0, "creative_storage_unit");
  await wait(3);
  for (const x of [-1, 1]) T.inst(x, 1, 0).nodes[0].connect(x < 0 ? 4 : 0);
  const r = recipeBook("macerator").all.filter((q) => plain(q) && q[3].length === 1 && q[4].length === 1 && q[3][0][1] === 1 && q[1] <= 8).sort((a, b) => a[1] * a[2] - b[1] * b[2])[0], IN = r[3][0][0], OUT = r[4][0][0], per = r[4][0][1];
  const join = (x, d, mode) => { const n = T.inst(x, 0, 0).nodes[0]; n.connect(d); n.conns[d].m = mode; n.conns[d].w = false; n.net.ends = null; T.inst(x, 0, 0).connectionsChanged(); };
  join(-3, 4, 2); join(0, 5, 0); join(2, 4, 2); join(3, 5, 0);
  for (let i = 0; i < 5; i++) T.box(-4, 0, 0).setItem(i, stack(IN, 64));
  const all = () => (sumOf(T.box(-4, 0, 0), IN) + sumOf(m.cont, IN)) * per + (m.crafter.used > 0 ? per : 0) + sumOf(m.cont, OUT) + bar.amount;
  // a freezer with one half in each chunk
  const { build } = await import("../ui/multiblock.js"), { toWorld } = await import("../machines/multiblock.js");
  const c = T.put(0, 2, 6, "vacuum_freezer", { "minecraft:cardinal_direction": DIRS[2] }); build(c);
  const hat = (k, id) => { const w = toWorld(2, ...k); return T.put(w[0], 2 + w[1], 6 + w[2], id); };
  const hi = hat([1, -1, 0], "advanced_item_input_hatch"), he = hat([-1, -1, 0], "hv_energy_input_hatch"), ho = hat([1, -1, 1], "advanced_item_output_hatch"); c.touchShape(); await wait(3);
  const f = recipeBook("vacuum_freezer").all.filter((x) => plain(x) && x[3].length === 1 && !x[5].length && x[1] <= 128).sort((a, b) => a[1] * a[2] - b[1] * b[2])[0];
  hi.cont.setItem(0, stack(f[3][0][0], f[3][0][1] * 8)); hi.contentsChanged(); he.eu = he.capacity(); 
  const cold = () => sumOf(hi.cont, f[3][0][0]) / f[3][0][1] + sumOf(ho.cont, f[4][0][0]) / f[4][0][1] + (c.crafter.used > 0 ? 1 : 0);
  await wait(40);
  t.eq([all(), c.matched, cold()], [320 * per, true, 8], "start");
  const made = [], west = T.inst(-3, 0, 0);
  for (let k = 0; k < 5; k++) {
    const which = k % 2 ? ["e1", 5008, m] : ["e0", 4992, west];
    await mgr.removeTickingArea(which[0]);
    let n = 0; while (which[2].live && n++ < 200) await wait(1);
    await wait(10 + k * 7);
    await area(which[0], which[1]);
    for (let j = 0; j < 80 && !c.matched; j++) await wait(1);
    await wait(70);
    he.eu = he.capacity(); 
    t.eq([all(), c.matched, cold()], [320 * per, true, 8], `round ${k}, away after ${n}`);
    made.push(bar.amount);
  }
  log("INFO 11 made", made.join(" "), "frozen", sumOf(ho.cont, f[4][0][0]), c.crafter.used, "of", c.crafter.total);
  t.ok(made[4] > made[0], "the line works on");
  for (const n of ["e0", "e1", "e2"]) await mgr.removeTickingArea(n);
});

// ------------------------------------------------------------------ 12
test("12 four players at one assembler and one pipe: screens, modules, filter, one breaks it, one leaves", async (t) => {
  if (again()) return;
  const m = t.put(4, 0, 4, "assembler"), ps = [0, 2, 4, 6].map((x) => t.player(x, 0, 7)); await wait(8);
  const U = "turbo_upgrade", D = "minecraft:deepslate", inv = (p) => p.getComponent("minecraft:inventory").container;
  for (const p of ps) { inv(p).setItem(0, stack(U, 8)); inv(p).setItem(1, stack(D, 64)); }
  const items = () => { const n = [0, 0, 0]; for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(4, 0, 4), maxDistance: 12 })) { const s = e.getComponent("minecraft:item").itemStack; if (s.typeId === NS + U) n[0] += s.amount; if (s.typeId === D) n[1] += s.amount; if (s.typeId === NS + "assembler") n[2] += s.amount; } return n; };
  const all = () => { const g = items(); return [g[0] + ps.reduce((n, p) => n + (p.isValid ? count(p, U) : 0), 0) + (m.gone ? 0 : m.upgrade?.[1] ?? 0), g[1] + ps.reduce((n, p) => n + (p.isValid ? count(p, D) : 0), 0) + (m.gone ? 0 : sumOf(m.cont, D))]; };
  t.eq(all(), [32, 256], "start");
  for (const p of ps) await view(p, m);
  t.eq(m.viewers.size, 4, "four look");
  const R = (n) => Math.floor(Math.random() * n);
  for (let k = 0; k < 150; k++) {
    for (const p of ps) {
      const c = inv(p), a = R(4);
      if (a === 0) { const i = R(9), s = c.getItem(1); if (s && !m.cont.getItem(i)) { m.cont.setItem(i, s); c.setItem(1, undefined); } }
      else if (a === 1) { const i = R(9), s = m.cont.getItem(i); if (s?.typeId === D && !c.getItem(1)) { c.setItem(1, s); m.cont.setItem(i, undefined); } }
      else if (a === 2) { machineForm(p, m); const f = formOf(p), i = f.texts.findIndex((x) => x.includes(U)); if (i >= 0) try { f.press(i); } catch { /* label */ } }
    }
    await wait(1);
    if (k % 10 === 0) t.eq(all(), [32, 256], "tick " + k);
  }
  ps[3].disconnect(); await wait(6);
  const lost = 256 - all()[1], ups = 32 - all()[0];                       // what the player took along
  t.eq(m.viewers.size, 3, "one has left");
  const E = ps[0]; E.setItem(stack("minecraft:netherite_pickaxe"), 3, true); await wait(2); t.dim.getBlock(m.block.location); E.lookAtBlock(m.block.location); E.breakBlock(m.block.location);
  for (let k = 0; k < 200 && !m.gone; k++) { await wait(1); if (k % 40 === 39) E.breakBlock(m.block.location); }
  await wait(6);
  const blocks = () => items()[2] + ps.reduce((n, p) => n + (p.isValid ? count(p, "assembler") : 0), 0);
  t.eq([all(), blocks(), m.gone], [[32 - ups, 256 - lost], 1, true], "the machine and everything in it fell out once " + JSON.stringify(t.drops(4, 0, 4, 12)));
  t.eq(t.dim.getEntities({ type: NS + "machine_gui", location: t.at(4, 0, 4), maxDistance: 9 }).length, 0, "no screen left");
  // a pipe: all have its form open, press the same things, and it goes away under them
  for (const p of ps.slice(0, 3)) { inv(p).clearAll(); }
  t.set(4, 0, 4, "item_pipe"); t.set(4, 0, 3, "minecraft:chest"); await wait(3);
  const h = t.inst(4, 0, 4), n = h.nodes[0]; n.connect(2); n.conns[2].m = 2; h.connectionsChanged();
  for (const p of ps.slice(0, 3)) inv(p).setItem(9, stack("motor", 3));
  const press = ps.slice(0, 3).map((p) => { pipeForm(p, h, n, 2); const f = formOf(p); return f.texts.findIndex((x) => x.includes("motor")); });
  ps.slice(0, 3).forEach((p, i) => { pipeForm(p, h, n, 2); formOf(p).press(press[i]); });
  await wait(2);
  const motors = () => ps.slice(0, 3).reduce((q, p) => q + count(p, "motor"), 0) + (n.host.gone ? 0 : n.conns[2]?.u?.[1] ?? 0) + (t.drops(4, 0, 4, 9).motor ?? 0);
  t.eq(motors(), 9, `motors ${n.conns[2].u}`);
  t.dim.runCommand(`setblock ${h.x} ${h.y} ${h.z} air destroy`); await wait(4);
  t.eq(motors(), 9, "motors after the pipe broke");
});

// ------------------------------------------------------------------ 13
test("13 blocks taken away in every way leave no entity and no stored data", async (t) => {
  if (again()) return;
  const ways = ["setblock air", "setblock destroy", "fill", "explosion", "other block", "script"], ids = () => world.getDynamicPropertyIds().filter((k) => k.startsWith("mi:") && /\d,\d+,\d/.test(k));
  const mine = () => ids().filter((k) => { const [x, y, z] = k.split(/[:|]/).pop().split(",").map(Number); return x >= t.o.x - 1 && x < t.o.x + 28 && z >= t.o.z - 1 && z < t.o.z + 28 && y < 130; });
  const ents = () => ["pipe_bundle", "tank_fluid", "machine_gui", "large_tank_fluid"].flatMap((type) => t.dim.getEntities({ type: NS + type, location: t.at(14, 0, 14), maxDistance: 40 }).filter((e) => e.location.x >= t.o.x - 1 && e.location.x < t.o.x + 28 && e.location.z >= t.o.z - 1 && e.location.z < t.o.z + 28)).map((e) => e.typeId.slice(24) + "@" + (e.location.x - t.o.x).toFixed(1) + "," + (e.location.y - t.o.y).toFixed(1) + "," + (e.location.z - t.o.z).toFixed(1));
  for (const [i, way] of ways.entries()) {
    const z = i * 4;
    const h = t.put(0, 0, z, "item_pipe"); h.add("red_item_pipe"); h.add("copper_cable"); t.set(1, 0, z, "minecraft:chest"); await wait(2);
    for (const n of h.nodes) if (n.kind === "item") { n.connect(5); n.conns[5].f = Array.from({ length: 21 }, (_, j) => "minecraft:" + ["weathered_cut_copper_stairs", "polished_blackstone_brick_wall", "light_blue_glazed_terracotta"][j % 3]); }
    h.connectionsChanged();
    const k = t.put(4, 0, z, "steel_tank"); k.put(WATER, 9000);
    const d = t.put(6, 0, z, "fluid_pipe"); d.add("item_pipe"); d.dress({ n: "minecraft:glass", s: {} });
    const g = t.put(8, 0, z, "item_pipe"); g.dress({ n: "minecraft:stone", s: {} });
    const m = t.put(10, 0, z, "assembler"); for (let j = 0; j < 12; j++) { m.lockItem(j, "minecraft:polished_blackstone_brick_wall"); m.setCap(j, 30); m.fluidLocks[j % 2] = NS + "crude_oil"; } m.install("upgrade", NS + "turbo_upgrade", 5); for (let j = 0; j < 12; j++) m.recipeLocks[j] = "minecraft:weathered_cut_copper_stairs"; m.dirty = true; flush(m);
  }
  await wait(45);
  t.ok(mine().length >= 18 && ents().length >= 18, `there is something to clean: ${mine().length} ${ents().length}`);
  for (const [i, way] of ways.entries()) for (const x of [0, 4, 6, 8, 10]) {
    const z = i * 4, p = t.at(x, 0, z), at = `${p.x} ${p.y} ${p.z}`;
    if (way === "setblock air") t.dim.runCommand(`setblock ${at} air`); else if (way === "setblock destroy") t.dim.runCommand(`setblock ${at} air destroy`);
    else if (way === "fill") t.dim.runCommand(`fill ${at} ${at} air`); else if (way === "explosion") t.dim.createExplosion({ x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 }, 4, { breaksBlocks: true });
    else if (way === "other block") t.dim.runCommand(`setblock ${at} oak_fence`); else t.dim.getBlock(p).setType("minecraft:torch");
    if (x === 10) await wait(40);
  }
  await wait(70);
  for (const [i] of ways.entries()) for (const x of [0, 4, 6, 8, 10]) if (t.block(x, 0, i * 4).typeId.startsWith(NS)) t.set(x, 0, i * 4, "minecraft:air");      // a pipe whose disguise was taken shows itself again, as intended
  await wait(70);
  const left = [...mine().map((k) => { const [x, , z] = k.split(/[:|]/).pop().split(",").map(Number); return `data@${x - t.o.x},${z - t.o.z}`; }), ...ents()];
  t.eq(left, [], "left behind (row = way * 4: " + ways.join(", ") + ")");
});

// ------------------------------------------------------------------ 14
test("14 a player's progress and saved recipes after leaving and after the restart", async (t) => {
  const p = t.player(2, 0, 2); await wait(10);
  const id = Object.keys((await import("../data/book.js")).ADVANCEMENTS)[5];
  if (again()) { log("INFO 14: same name after the restart:", JSON.stringify(get("14")), "id now", p.id, "adv", p.getDynamicProperty("mi:adv")); return; }
  grant(p, id); t.ok(JSON.parse(p.getDynamicProperty("mi:adv")).includes(id), "written at once"); t.ok(done(p).has(id), "known");
  put("14", [p.name, p.id]);
});

// ------------------------------------------------------------------ 17
test("17 an explosion near tanks, bundles and an open screen that breaks nothing pushes no picture away", async (t) => {
  if (again()) return;
    t.put(4, 0, 4, "steel_tank").put(WATER, 9000); const h = t.put(6, 0, 4, "item_pipe"); h.add("fluid_pipe"); const m = t.put(5, 0, 6, "electric_macerator"), p = t.player(5, 1, 9, "Creative");
  await wait(20); m.cont.setItem(0, stack(COB, 9)); await view(p, m);
  const ents = () => ["tank_fluid", "pipe_bundle", "machine_gui"].map((k) => t.dim.getEntities({ type: NS + k, location: t.at(5.5, 0, 5.5), maxDistance: 14 }).map((e) => [e.location.x - t.o.x, e.location.y - t.o.y, e.location.z - t.o.z].map((v) => Math.round(v * 10) / 10)));
  const a = ents(); t.eq(a.map((l) => l.length), [1, 1, 1], "one each");
  for (let k = 0; k < 3; k++) { t.dim.createExplosion(t.at(5.5, 0.5, 5), 4, { breaksBlocks: false }); await wait(3); }
  const b = ents(); await wait(130); const c = ents();
  log("INFO 17:", JSON.stringify(a), "->", JSON.stringify(b), "->", JSON.stringify(c), "items", sumOf(m.cont, COB));
  t.eq(sumOf(m.cont, COB), 9, "items");
  t.eq(c.slice(0, 2), a.slice(0, 2), "pictures stay in place, one each");
});

// ------------------------------------------------------------------ is there a last moment to save in?
try { system.beforeEvents.shutdown.subscribe(() => { let s = "called"; try { world.setDynamicProperty("t:down", "world"); s += " world"; } catch (e) { s += " " + e; } try { const b = world.getDimension("overworld").getBlock({ x: 2, y: 100, z: 2 }); s += " " + b?.typeId; b.getComponent("minecraft:dynamic_properties").set("down", "block"); s += " block"; } catch (e) { s += " " + e; } console.warn("PROBE INFO shutdown " + s); }); } catch (e) { log("INFO no shutdown event", e); }
test("15 mark the round", async (t) => {
  if (again()) { log("INFO shutdown: world property", world.getDynamicProperty("t:down"), "block property", t.dim.getBlock({ x: 2, y: 100, z: 2 }).getComponent("minecraft:dynamic_properties").get("down")); return; }
  await wait(30); world.setDynamicProperty("t:second", true);
});
