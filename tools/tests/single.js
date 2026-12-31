// Single-block machines against an independent copy of the Java arithmetic (CrafterComponent, SteamHeaterComponent, FuelBurningComponent).
import { test, wait, stack, click, count, held, view, shut, live } from "./kit.js";
import { recipeBook } from "../machines/crafter.js";
import { ItemStack } from "@minecraft/server";

const NS = "modern_industrialization:", ST = NS + "steam", W = "minecraft:water", INGOT = "minecraft:iron_ingot", DUST = NS + "iron_dust";
const DX = [0, 0, 0, 0, -1, 1], DY = [-1, 1, 0, 0, 0, 0], DZ = [0, 0, -1, 1, 0, 0];
const row = (type, id) => recipeBook(type).all.find((r) => r[0] === id);
const MAC = "materials/iron/macerator/ingot";
const sumBox = (c, id) => { let n = 0; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s && (!id || s.typeId === id)) n += s.amount; } return n; };

/** CrafterComponent.tickRecipe with endless input and energy. -> [used, eff] after each tick */
function javaCrafter(eu, duration, base, max, runs, ticks) {
  const total = eu * duration, maxEu = (e) => Math.min(total, Math.max(base, eu) + Math.floor((e * total) / 600), max), out = [];
  let top = 0; while (maxEu(top) !== Math.min(max, total)) top++;
  let used = 0, eff = 0, active = false;
  for (let i = 0; i < ticks; i++) {
    let done = false, got = 0;
    if (used === 0 && runs > 0) { runs--; active = true; } else if (used === 0) active = false;
    const m = maxEu(eff);
    if (active) { got = Math.min(m, total - used); used += got; if (used === total) { used = 0; done = true; } }
    if (done) { if (eff < top) eff++; } else if (got < m && eff > 0) eff--;
    out.push([used, eff, got]);
  }
  return out;
}

for (const [id, base, max, prep] of [["bronze_macerator", 2, 2], ["steel_macerator", 4, 4], ["electric_macerator", 8, 32], ["electric_macerator", 8, 32 + 10 * 16, (m) => m.install("upgrade", NS + "advanced_upgrade", 10)], ["steel_macerator", 8, 8, (m) => m.addGunpowder()]])
  test(`${id} ${prep ? "boosted " : ""}goes tick by tick as in Java`, async (t) => {
    const m = t.put(2, 0, 2, id), r = row("macerator", MAC), N = 450;
    prep?.(m);
    const fill = () => { if (m.d.k === "steam") Object.assign(m.fluids[0], { f: ST, a: 2000 }); else m.eu = m.capacity(); };
    t.box(2, 0, 2).setItem(0, stack(INGOT, 20)); fill();
    const want = javaCrafter(r[1], r[2], base, max, 20, N), got = [];
    for (let k = 0; k < 10 && !m.crafter.used; k++) await wait(1);
    for (let k = 0; k < N; k++) { const have = m.d.k === "steam" ? m.fluids[0].a : m.eu, full = m.d.k === "steam" ? 2000 : m.capacity(); got.push([m.crafter.used, m.crafter.eff, full - have]); fill(); await wait(1); }
    const at = got.findIndex((g, i) => g.join() !== want[i].join());
    t.eq(at < 0 ? [] : [at, got.slice(at - 2, at + 3)], at < 0 ? [] : [at, want.slice(at - 2, at + 3)], "first difference (tick, [used, efficiency, EU])");
    const done = want.filter((x, i) => x[0] === 0 && x[2]).length;
    t.eq([20 - m.counts[0] - (m.crafter.used ? 1 : 0), m.counts[1]], [done, done], "crafts");
    console.warn(`PROBE INFO ${id} ${max} EU/t: ${done} crafts in ${N} ticks, efficiency ${m.crafter.eff} of ${m.crafter.maxEff}`);
  });

test("recipes above the machine's limit need upgrades; taking them out does not lose the running recipe", async (t) => {
  const p = t.player(2, 0, 5), m = t.put(2, 0, 2, "centrifuge"), r = recipeBook("centrifuge").all.find((x) => x[1] === 64);
  r[3].forEach(([ids, n], i) => t.box(2, 0, 2).setItem(i, stack(typeof ids === "string" ? ids : ids[0], n)));
  r[5].forEach(([f, a], i) => Object.assign(m.fluids[i], { f, a }));
  m.eu = 3200;
  await wait(30);
  t.eq([m.active, m.crafter.used, m.eu], [false, 0, 3200], "64 EU/t is too much for 32");
  const use = async (id, n) => { p.setItem(stack(id, n), 0, true); await click(p, t, [2, 0, 2], "South"); };
  await use("basic_upgrade", 15);
  await wait(110);
  t.eq([m.upgrade?.[1], count(p, "basic_upgrade"), m.active], [15, 0, false], "15 basic upgrades give 62");
  await use("advanced_upgrade", 3);
  t.eq([m.upgrade, count(p, "advanced_upgrade")], [[NS + "basic_upgrade", 15], 3], "another kind is refused and stays with the player");
  await use("basic_upgrade", 60);
  t.eq([m.upgrade[1], count(p, "basic_upgrade")], [64, 11], "64 at most, the rest stays");
  m.upgrade[1] = 16;
  for (let k = 0; k < 130 && !m.crafter.used; k++) { m.eu = 3200; await wait(1); }
  t.eq(m.crafter.recipe?.[0], r[0], "runs with 64");
  m.uninstall("upgrade");
  let last = m.crafter.used; const steps = new Set();
  for (let k = 0; k < 20; k++) { m.eu = 3200; await wait(1); steps.add(m.crafter.used - last); last = m.crafter.used; }
  t.eq([...steps], [32], "goes on at the plain limit");
});

test("energy or steam runs out halfway: nothing lost, exact cost, one product", async (t) => {
  const ms = [t.put(1, 0, 1, "electric_macerator"), t.put(4, 0, 1, "steel_macerator")];
  const put = (m, a) => { if (m.d.k === "steam") Object.assign(m.fluids[0], { f: a ? ST : "", a }); else m.eu = a; }, have = (m) => (m.d.k === "steam" ? m.fluids[0].a : m.eu);
  ms.forEach((m, i) => { t.box(1 + 3 * i, 0, 1).setItem(0, stack(INGOT, 1)); put(m, 150); });
  await wait(80);
  for (const m of ms) t.eq([m.crafter.used, have(m), m.active, m.counts[1]], [150, 0, false, 0], m.id + " stands still");
  // odd: the player puts more in, the machine is turned and gets another hull meanwhile
  t.box(1, 0, 1).setItem(0, stack("minecraft:raw_iron", 5));
  ms[0].install("casing", NS + "advanced_machine_hull", 1); ms[0].setFacing(5);
  put(ms[0], 249); put(ms[1], 249);
  await wait(80);
  for (const m of ms) t.eq([m.crafter.used, m.counts[1]], [399, 0], m.id + " one EU short");
  put(ms[0], 1); put(ms[1], 1);
  await wait(20);
  for (const m of ms) t.eq([m.crafter.used, m.types[1], m.counts[1], have(m)], [0, DUST, 1, 0], m.id + " finished");
  t.eq([ms[0].types[0], ms[0].counts[0]], ["minecraft:raw_iron", 5], "the new input waits for energy");
});

test("breaking a machine in the middle of a recipe gives back everything in it", async (t) => {
  const p = t.player(2, 0, 5), m = t.put(2, 0, 2, "electric_macerator");
  t.box(2, 0, 2).setItem(0, stack(INGOT, 10)); t.box(2, 0, 2).setItem(2, stack(DUST, 3)); m.eu = 3200;
  const low = stack("redstone_control_module", 1); p.setItem(low, 0, true);
  const { toggleModule } = await import("../player/modules.js"); toggleModule(p);
  const lore = JSON.stringify(held(p).getRawLore());
  await click(p, t, [2, 0, 2], "South");
  t.eq(m.redstone, 2, "low signal module installed");
  for (const [id, n] of [["highly_advanced_machine_hull", 1], ["turbo_upgrade", 7], ["overdrive_module", 1]]) { p.setItem(stack(id, n), 0, true); await click(p, t, [2, 0, 2], "South"); }
  t.eq([m.casing > 0, m.upgrade, m.overdrive], [true, [NS + "turbo_upgrade", 7], 1], "modules in");
  await wait(20);
  t.ok(m.crafter.used > 0, "running");
  const left = m.counts[0], dust = [...Array(m.cont.size).keys()].reduce((n, i) => n + (i && m.cont.getItem(i)?.amount || 0), 0);
  t.block(2, 0, 2).setType("minecraft:air");
  t.dim.runCommand("gamerule domobloot true");
  await wait(3);
  const d = t.drops(2, 0, 2, 4);
  const sorted = (o) => Object.entries(o).sort();
  t.eq(sorted(d), sorted({ [INGOT.slice(0)]: left, iron_dust: dust, highly_advanced_machine_hull: 1, turbo_upgrade: 7, redstone_control_module: 1, overdrive_module: 1, ...(d.electric_macerator ? { electric_macerator: 1 } : {}) }), "drops");
  const s = t.dim.getEntities({ type: "minecraft:item", location: t.at(2.5, 0.5, 2.5), maxDistance: 4 }).map((e) => e.getComponent("minecraft:item").itemStack).find((x) => x.typeId === low.typeId);
  t.eq(JSON.stringify(s.getRawLore()), lore, "the dropped module still wants a low signal");
});

test("chances of outputs over many crafts", async (t) => {
  const r = recipeBook("macerator").all.find((x) => x[0] === "materials/iron/macerator/raw_metal"), ms = [];
  for (let i = 0; i < 12; i++) { const m = t.put(i, 0, 1, "electric_macerator"); m.upgrade = [NS + "quantum_upgrade", 1]; ms.push(m); }
  let crafts = 0, dust = 0;
  for (let k = 0; k < 250; k++) {
    for (const [i, m] of ms.entries()) {
      m.eu = 3200; m.crafter.eff = m.crafter.maxEff;
      if (m.counts[0] < 5) { crafts += 60; const c = t.box(i, 0, 1); m.scan(); c.setItem(0, stack("minecraft:raw_iron", m.counts[0] + 60)); m.scan(); }
      for (let q = 1; q < 5; q++) if (m.counts[q] > 20) { dust += m.counts[q]; m.setSlot(q, "", 0); }
    }
    await wait(1);
  }
  for (const m of ms) { crafts -= m.counts[0] + (m.crafter.used ? 1 : 0); dust += m.counts.slice(1).reduce((a, b) => a + b); }
  const extra = dust - crafts;
  console.warn(`PROBE INFO ${crafts} crafts, ${extra} extra dusts, chance ${r[4][1][2]}`);
  t.ok(crafts > 1000, "enough crafts " + crafts);
  t.near(extra / crafts, r[4][1][2], 4.5 * Math.sqrt(0.25 / crafts), "share of the second output");
});

test("redstone module pauses in the middle; low signal is the opposite; overdrive keeps the efficiency", async (t) => {
  const mk = (x, mode, od) => { const m = t.put(x, 0, 1, "electric_macerator"); t.box(x, 0, 1).setItem(0, stack(INGOT, 64)); m.redstone = mode; m.overdrive = od; return m; };
  const hi = mk(1, 1, 0), lo = mk(4, 2, 0), od = mk(7, 1, 1), all = [hi, lo, od];
  const run = async (n) => { for (let k = 0; k < n; k++) { for (const m of all) m.eu = 3200; await wait(1); } };
  await run(15);
  t.eq(all.map((m) => m.crafter.used > 0), [false, true, false], "no signal");
  for (const x of [1, 4, 7]) t.set(x, 1, 1, "minecraft:redstone_block");
  await run(8);
  t.eq(all.map((m) => m.power > 0), [true, true, true], "signal seen");
  await run(20);
  const stuck = lo.crafter.used;
  t.ok(stuck > 0 && hi.crafter.used > 0 && od.crafter.used > 0, "running: " + all.map((m) => m.crafter.used));
  await run(150);
  t.eq(lo.crafter.used, stuck, "low module paused, progress kept");
  for (const m of [hi, od]) m.crafter.eff = 20;
  await run(2);
  for (const x of [1, 4, 7]) t.set(x, 1, 1, "minecraft:air");
  await run(8);
  const before = [hi, od].map((m) => [m.crafter.used, m.crafter.eff]);
  od.eu = hi.eu = 3200; await wait(1);
  t.eq(hi.eu, 3200, "paused machine takes nothing"); t.ok(od.eu < 3200, "overdrive goes on using energy");
  await run(4);
  t.eq([hi.crafter.used, hi.crafter.eff], [before[0][0], before[0][1] - 5], "efficiency falls by one per tick");
  t.eq([od.crafter.used, od.crafter.eff], before[1], "overdrive: efficiency stays, no progress");
  await run(30);
  t.ok(lo.crafter.used !== stuck || lo.counts[1] > 0, "low module goes on without signal");
});

test("automatic output to each of the six sides, items and fluids", async (t) => {
  const kinds = [["electric_mixer", "minecraft:chest"], ["steel_mixer", "minecraft:chest"]];
  for (const [i, [id, chest]] of kinds.entries()) for (const facing of [2, 5]) {
    const x = 2 + i * 6, z = facing === 2 ? 2 : 8, m = t.put(x, 1, z, id);
    m.setFacing(facing);
    for (let d = 0; d < 6; d++) {
      for (let e = 0; e < 6; e++) t.set(x + DX[e], 1 + DY[e], z + DZ[e], chest);
      m.setAuto(true, false); m.setOutput(d); m.setAuto(true, true); m.setAuto(false, false);
      m.setSlot(m.d.ni, DUST, 40); m.setSlot(m.d.ni + 1, DUST, 40); m.setSlot(0, "minecraft:dirt", 5);
      let took = 0; for (; took < 60 && m.counts[m.d.ni]; took++) await wait(1);
      if (took > 5) console.warn(`PROBE INFO slow: side ${d} facing ${facing} ${id}: ${took} ticks, neighbour ${JSON.stringify(Object.keys(m.nb[d] ?? {}))} until ${m.nbT[d]}`);
      const got = Array.from({ length: 6 }, (_, e) => sumBox(t.box(x + DX[e], 1 + DY[e], z + DZ[e])));
      t.eq([got, m.counts[0], m.counts[m.d.ni]], [Array.from({ length: 6 }, (_, e) => (e === d ? 80 : 0)), 5, 0], `${id} facing ${facing}, items to side ${d}`);
      for (let e = 0; e < 6; e++) t.set(x + DX[e], 1 + DY[e], z + DZ[e], "bronze_tank");
      m.setAuto(true, false); m.setAuto(false, true);
      const nf = m.d.nf; Object.assign(m.fluids[nf], { f: W, a: 3000 }); Object.assign(m.fluids[nf - 1], { f: NS + "lubricant", a: 700 });
      await wait(8);
      const tanks = Array.from({ length: 6 }, (_, e) => t.inst(x + DX[e], 1 + DY[e], z + DZ[e]).amount);
      t.eq([tanks, m.fluids[nf].a, m.fluids[nf - 1].a], [Array.from({ length: 6 }, (_, e) => (e === d ? 3000 : 0)), 0, 700], `${id} facing ${facing}, fluid to side ${d}`);
      for (let e = 0; e < 6; e++) t.set(x + DX[e], 1 + DY[e], z + DZ[e], "minecraft:air");
      await wait(1);
    }
  }
});

test("automatic output into a nearly full chest and a nearly full tank keeps the rest", async (t) => {
  const m = t.put(2, 0, 2, "electric_mixer"); t.set(3, 0, 2, "minecraft:chest"); m.setOutput(5); m.setAuto(true, true); m.setAuto(false, true);
  const c = t.box(3, 0, 2); for (let i = 0; i < 27; i++) c.setItem(i, stack("minecraft:stone", 64)); c.setItem(7, stack(DUST, 60));
  m.setSlot(m.d.ni, DUST, 40);
  await wait(10);
  t.eq([c.getItem(7).amount, m.counts[m.d.ni]], [64, 36], "4 fit, 36 stay");
  t.set(3, 0, 2, "bronze_tank"); await wait(1); const k = t.inst(3, 0, 2); k.put(W, 3500);
  Object.assign(m.fluids[2], { f: W, a: 2000 }); Object.assign(m.fluids[3], { f: NS + "lubricant", a: 100 });
  await wait(10);
  t.eq([k.amount, m.fluids[2].a, m.fluids[3].a], [4000, 1500, 100], "500 mB fit; another fluid stays");
});

test("hoppers on every side respect input, output and locked slots", async (t) => {
  const fill = (x, y, z, dir) => { t.set(x, y, z, "minecraft:hopper", { facing_direction: dir }); const c = t.box(x, y, z); c.setItem(0, stack("minecraft:dirt", 5)); c.setItem(1, stack(INGOT, 5)); };
  const sides = [[1, 0], [2, 3], [3, 2], [4, 5], [5, 4]];
  for (const [i, [d, dir]] of sides.entries()) {
    const x = 1 + (i % 3) * 4, z = 2 + (i > 2 ? 5 : 0), m = t.put(x, 0, z, "electric_macerator");
    m.lockItem(0, INGOT); fill(x + DX[d], DY[d], z + DZ[d], dir);
  }
  const f = t.put(9, 0, 7, "electric_macerator"); f.setSlot(0, "minecraft:dirt", 9); f.setSlot(3, DUST, 6); t.set(9, -1, 7, "minecraft:hopper", { facing_direction: 0 });
  const g = t.put(12, 0, 7, "steel_boiler"); g.setSlot(0, "minecraft:dirt", 9); t.set(12, -1, 7, "minecraft:hopper", { facing_direction: 0 });
  await wait(70);
  for (const [i, [d]] of sides.entries()) {
    const x = 1 + (i % 3) * 4, z = 2 + (i > 2 ? 5 : 0), m = t.inst(x, 0, z), c = t.box(x + DX[d], DY[d], z + DZ[d]);
    t.eq([m.types[0], m.counts[0], sumBox(c, "minecraft:dirt"), sumBox(c, INGOT), m.counts.slice(1).every((n) => !n)], [INGOT, 5, 5, 0, true], "hopper at side " + d);
  }
  t.eq([f.counts[0], f.counts[3], sumBox(t.box(9, -1, 7), DUST), sumBox(t.box(9, -1, 7))], [9, 0, 6, 6], "hopper below takes the products only");
  t.eq([g.counts[0], sumBox(t.box(12, -1, 7))], [9, 0], "and nothing out of a boiler");
});

test("pipes: products and output tanks only, inputs stay; steam goes into the steam tank only", async (t) => {
  const m = t.put(2, 0, 2, "steel_mixer");
  t.set(3, 0, 2, "item_pipe"); t.set(4, 0, 2, "minecraft:chest"); t.set(1, 0, 2, "fluid_pipe"); t.set(0, 0, 2, "steel_tank");
  t.set(2, 0, 3, "fluid_pipe"); const src = t.put(2, 0, 4, "steel_tank"); src.put(ST, 9000);
  await wait(2);
  const n = t.inst(3, 0, 2).nodes[0], q = t.inst(1, 0, 2).nodes[0], s = t.inst(2, 0, 3).nodes[0];
  Object.assign((n.connect(4), n.conns[4]), { m: 2, w: false }); (n.connect(5), n.conns[5]).w = false; (q.connect(5), q.conns[5]).m = 2; q.connect(4); (s.connect(3), s.conns[3]).m = 2; s.connect(2);
  m.setSlot(0, "minecraft:dirt", 7); m.setSlot(4, DUST, 7); m.setSlot(5, "minecraft:gold_ingot", 2);
  Object.assign(m.fluids[1], { f: NS + "lubricant", a: 800 }); Object.assign(m.fluids[3], { f: W, a: 900 });
  await wait(130);
  t.eq([m.counts[0], sumBox(t.box(4, 0, 2), DUST), sumBox(t.box(4, 0, 2), "minecraft:gold_ingot"), sumBox(t.box(4, 0, 2))], [7, 7, 2, 9], "item pipe");
  const k = t.inst(0, 0, 2); t.eq([k.res, m.fluids[1].a, m.fluids[3].a, k.amount + (q.net.amount ?? 0)], [W, 800, 0, 900], "fluid pipe out");
  t.eq([m.fluids[0].a, m.fluids[1].f, m.fluids[2].a], [4000, NS + "lubricant", 0], "steam in its own tank only");
  t.eq(src.amount + s.net.amount + m.fluids[0].a, 9000, "no steam lost");
});

/** BoilerMachineBlockEntity.tick for water -> steam. */
function javaBoiler(s, h) {
  if (s.temp > 100) {
    const want = Math.floor(((s.temp - 100) / (1500 - 100)) * h.max), room = Math.min(want, h.cap - s.steam);
    if (room > 0) {
      const use = Math.trunc((room - s.buf + 15) / 16), got = Math.min(Math.max(use, 0), s.water);
      s.water -= got; s.buf += got * 16;
      const made = Math.min(want, s.buf, h.cap - s.steam); s.steam += made; s.buf -= made; s.temp = Math.max(0, s.temp - made / 8);
    }
  }
  const burn = Math.min(s.fuel, h.max, Math.ceil(8 * (1500 - s.temp)));
  if (burn > 0) { s.fuel -= burn; s.temp = Math.min(1500, s.temp + burn / 8); } else if (s.fuel === 0) s.temp = Math.max(0, s.temp - 1);
  if (s.fuel < h.max && s.items > 0) { s.items--; s.fuel += s.per * 20; }
}
for (const [id, max, cap] of [["bronze_boiler", 8, 8000], ["steel_boiler", 16, 16000]]) for (const [name, temp, water, steam, items, n] of [["from cold until the fuel is gone", 0, 8000, 0, 2, 620], ["at full heat, water runs out", 1497, 20, 0, 3, 300], ["at full heat, steam tank nearly full", 1490, 4000, cap - 500, 4, 300]])
  test(`${id} ${name}: every tick as in Java`, async (t) => {
    const b = t.put(2, 0, 2, id);
    b.heater.temp = temp; Object.assign(b.fluids[0], { f: W, a: water }); if (steam) Object.assign(b.fluids[1], { f: ST, a: steam });
    t.box(2, 0, 2).setItem(0, stack("minecraft:stick", items));
    for (let k = 0; k < 10 && !b.burner.eu; k++) await wait(1);
    const s = { temp: b.heater.temp, water: b.fluids[0].a, steam: b.fluids[1].a, buf: b.heater.buffer[ST] ?? 0, fuel: b.burner.eu, items: b.counts[0], per: 100 };
    const now = () => [Math.round(b.heater.temp * 1e6) / 1e6, b.fluids[0].a, b.fluids[1].a, b.heater.buffer[ST] ?? 0, b.burner.eu, b.counts[0]], ref = () => [Math.round(s.temp * 1e6) / 1e6, s.water, s.steam, s.buf, s.fuel, s.items];
    for (let k = 0; k < n; k++) { await wait(1); javaBoiler(s, { max, cap }); if (now().join() !== ref().join()) t.eq(now(), ref(), "tick " + k); }
    t.eq(now(), ref(), "end"); console.warn(`PROBE INFO ${id} ${name}: ${now()}`);
    // cold water into a hot dry boiler: it goes on, nothing explodes
    if (!b.fluids[0].a) { b.fluids[0].f = W; b.fluids[0].a = 1000; const had = b.fluids[1].a; await wait(20); t.ok(t.block(2, 0, 2).typeId === NS + id && b.fluids[1].a > had, "goes on after a refill"); }
  });

test("fuels: burn times as in Java, things that do not burn stay, a stack of lava buckets is refused", async (t) => {
  const list = [["minecraft:coal", 1600], ["minecraft:charcoal", 1600], ["minecraft:coal_block", 16000], ["minecraft:stick", 100], ["minecraft:oak_planks", 300], ["minecraft:blaze_rod", 2400], ["minecraft:dried_kelp_block", 4001], ["minecraft:lava_bucket", 20000], ["minecraft:bamboo", 50], ["minecraft:oak_sapling", 100], ["minecraft:wooden_pickaxe", 200], ["minecraft:bow", 300], ["minecraft:white_wool", 100], ["minecraft:white_carpet", 67], ["minecraft:crafting_table", 300], ["minecraft:oak_slab", 150], ["minecraft:ladder", 300],
    ["coke", 6400], ["lignite_coal", 1600], ["coke_block", 57600], ["coal_dust", 1600], ["minecraft:iron_ingot", 0], ["minecraft:water_bucket", 0], ["minecraft:warped_stem", 0], ["minecraft:crimson_planks", 0]];
  const bad = [];
  await Promise.all(list.map(async ([id, ticks], i) => {
    const b = t.put(i % 12, 0, 1 + 2 * Math.floor(i / 12), "bronze_boiler"); t.box(i % 12, 0, 1 + 2 * Math.floor(i / 12)).setItem(0, stack(id, 1));
    await wait(6);
    if (b.burner.total !== ticks * 20) bad.push([id, b.burner.total / 20, ticks]);
  }));
  t.eq(bad, [], "[item, burn time here, in Java]");
});

test("generators: exact energy per fuel, full store stops them, last drops are not lost, redstone", async (t) => {
  const fuels = { biodiesel: 250, boosted_diesel: 800, creosote: 160, crude_oil: 16, diesel: 400, heavy_fuel: 240, hydrogen: 2, light_fuel: 160, naphtha: 80, raw_biodiesel: 50, synthetic_oil: 16 };
  const gs = Object.entries(fuels).map(([f, eu], i) => { const g = t.put(i, 0, 1, "lv_diesel_generator"); Object.assign(g.fluids[0], { f: NS + f, a: 3 }); return [f, eu, g]; });
  const turbine = t.put(1, 0, 4, "mv_steam_turbine"); Object.assign(turbine.fluids[0], { f: ST, a: 300 });
  const full = t.put(4, 0, 4, "hv_diesel_generator"); full.eu = 59500; Object.assign(full.fluids[0], { f: NS + "diesel", a: 1000 });
  const red = t.put(7, 0, 4, "lv_steam_turbine"); red.install("redstone", NS + "redstone_control_module", 1); Object.assign(red.fluids[0], { f: ST, a: 300 });
  await wait(110);
  for (const [f, eu, g] of gs) t.eq([g.eu, g.buffer, g.fluids[0].a, g.active], [Math.min(4000, 3 * eu * 2), Math.max(0, 6 * eu - 4000), 0, false], "3 mB of " + f);
  t.eq([turbine.eu, turbine.fluids[0].a, turbine.active], [300, 0, false], "turbine");
  t.eq([full.eu, full.buffer, full.fluids[0].a, full.active], [60000, 300, 999, false], "full: 1 mB = 800 EU, 500 fit, 300 wait");
  t.eq([red.eu, red.fluids[0].a], [0, 300], "off without a signal");
  full.eu -= 100; await wait(2); t.eq([full.eu, full.buffer, full.fluids[0].a], [60000, 200, 999], "the rest is used first");
  t.eq(turbine.fillTanks(W, 1000, true, turbine.tanksWith(8)), 0, "water does not go into a turbine");
});

test("hulls by hand: old one comes back, energy is cut to the new store, only cables of the tier feed", async (t) => {
  const p = t.player(2, 0, 5), m = t.put(2, 0, 2, "electric_macerator");
  const use = async (id) => { p.setItem(stack(id, 2), 0, true); await click(p, t, [2, 0, 2], "South"); };
  const want = [["advanced_machine_hull", 1, 12800], ["turbo_machine_hull", 2, 102400], ["highly_advanced_machine_hull", 3, 819200], ["quantum_machine_hull", 4]];
  m.eu = 3200; let old;
  for (const [id, tier, cap] of want) {
    await use(id);
    t.eq([m.casing, cap ? m.capacity() : cap, count(p, id)], [tier, cap, 1], id);
    await wait(2); const d = t.drops(2, 0, 2, 3); p.getComponent("minecraft:inventory").container.clearAll();
    t.eq(old ? (d[old] ?? 0) : 0, old ? 1 : 0, "old hull " + JSON.stringify(d));
    for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(2.5, 0, 2.5), maxDistance: 4 })) e.remove();
    old = id;
  }
  t.eq(m.maxRecipeEu(), 32, "a hull alone makes nothing faster");
  m.eu = 5000; t.eq(m.uninstall("casing"), [NS + "quantum_machine_hull", 1], "hull taken out"); t.eq([m.eu, m.capacity()], [3200, 3200], "store of LV");
});

test("product slot: limit set in mid-recipe, player's things in the way, two products", async (t) => {
  const a = t.put(1, 0, 1, "electric_macerator"), r = recipeBook("macerator").all.find((x) => x[4].length >= 2 && x[4][0][0] !== x[4][1][0] && x[4].every((o) => o[2] === undefined)) ?? recipeBook("unpacker").all.find((x) => x[4].length === 2);
  t.box(1, 0, 1).setItem(0, stack(INGOT, 3)); a.eu = 3200; a.setSlot(1, DUST, 63); for (const i of [2, 3, 4]) a.lockItem(i, "");
  await wait(12);
  t.ok(a.crafter.used > 0, "63 + 1 fits");
  a.setCap(1, 10);                                       // too late for this one
  await wait(70);
  t.eq([a.counts[0], a.counts[1], a.crafter.used], [2, 64, 0], "this product still comes, the next waits");
  // unpacker with two different products, one place taken
  const u = t.put(5, 0, 1, "electric_unpacker"), q = recipeBook("unpacker").all.find((x) => x[4].length === 2 && x[4][0][0] !== x[4][1][0]); void r;
  const id = typeof q[3][0][0] === "string" ? q[3][0][0] : q[3][0][0][0];
  t.box(5, 0, 1).setItem(0, stack(id, q[3][0][1])); u.setSlot(1, "minecraft:dirt", 1); u.eu = 3200;
  await wait(20);
  t.eq([u.crafter.used, u.counts[0]], [0, q[3][0][1]], `${q[0]} does not start with one free slot for two products`);
  t.box(5, 0, 1).setItem(1, undefined);
  for (let k = 0; k < 250 && !u.counts[2]; k++) { u.eu = 3200; await wait(1); }
  t.eq([u.types[1], u.counts[1], u.types[2], u.counts[2], u.counts[0]], [q[4][0][0], q[4][0][1], q[4][1][0], q[4][1][1], 0], "then gives both");
});

test("steam machines refuse recipes above their tier; other fluids do not drive them", async (t) => {
  const r = row("compressor", "vanilla_recipes/compressor/diamond_from_coal"), ms = ["bronze_compressor", "steel_compressor"].map((id, i) => { const m = t.put(1 + 3 * i, 0, 1, id); t.box(1 + 3 * i, 0, 1).setItem(0, stack("minecraft:coal_block", 16)); Object.assign(m.fluids[0], { f: ST, a: 2000 }); return m; });
  await wait(20);
  t.eq(ms.map((m) => [m.active, m.counts[0]]), [[false, 16], [true, 0]], "4 EU/t: steel only"); void r;
  ms[0].addGunpowder(); await wait(110);
  t.eq([ms[0].active, ms[0].counts[0]], [true, 0], "gunpowder lifts bronze to 4 EU/t");
  t.eq(["minecraft:lava", W, NS + "high_pressure_steam"].map((f) => ms[0].fillTanks(f, 100, true, [0])), [0, 0, 0], "steam tank takes steam only");
});

test("gunpowder and lubricant by hand", async (t) => {
  const p = t.player(2, 0, 5), s = t.put(2, 0, 2, "bronze_macerator");
  p.setItem(stack("minecraft:gunpowder", 5), 0, true); await click(p, t, [2, 0, 2], "South");
  t.eq(count(p, "minecraft:gunpowder"), 4, "one used"); t.near(s.boost, 2400, 6, "2400 ticks");
  await click(p, t, [2, 0, 2], "South"); t.near(s.boost, 4790, 12, "adds up"); s.boost = 3; await wait(8); t.eq([s.boost, s.baseEu()], [0, 2], "ends");
  t.set(2, 0, 2, "electric_macerator"); await wait(2); const m = t.inst(2, 0, 2);
  p.setItem(stack("lubricant_bucket", 1), 0, true); await click(p, t, [2, 0, 2], "South");
  t.eq([held(p)?.typeId, m.crafter.eff], [NS + "lubricant_bucket", 0], "no recipe, no lubricant used");
  t.box(2, 0, 2).setItem(0, stack(INGOT, 64)); m.install("upgrade", NS + "turbo_upgrade", 2); m.eu = 3200;
  for (let k = 0; k < 8; k++) { m.eu = 3200; await wait(1); }
  const e = m.crafter.eff, max = m.crafter.maxEff;
  await click(p, t, [2, 0, 2], "South");
  t.eq(held(p)?.typeId, "minecraft:bucket", `bucket emptied (efficiency ${e} of ${max})`); t.near(m.crafter.eff, e + 40, 14, "40 ticks of efficiency");
});

test("ingredients spread over several half-full slots", async (t) => {
  const r = recipeBook("mixer").all.find((x) => x[3].length >= 2 && x[3].length <= 3 && x[3][0][1] >= 2 && x[3].every((i) => typeof i[0] === "string" && i[2] === undefined) && !x[5].length && x[4].length === 1);
  const m = t.put(2, 0, 2, "electric_mixer"), c = t.box(2, 0, 2), slots = [];
  const [a, ...rest] = r[3];
  slots.push([a[0], 1], ...rest.map((x) => [x[0], x[1]]), [a[0], a[1] - 1 + 1]);
  if (slots.length > 4) slots.splice(4);
  slots.forEach(([id, n], i) => c.setItem(i, stack(id, n)));
  for (let k = 0; k < 400 && !m.counts[4]; k++) { m.eu = 3200; await wait(1); }
  t.eq([m.types[4], m.counts[4]], [r[4][0][0], r[4][0][1]], r[0]);
  t.eq(m.counts.slice(0, 4).reduce((x, y) => x + y), 1, "exactly one item left over " + m.counts);
});

test("nothing lost or doubled while everything is changed at random", async (t) => {
  const p = t.player(2, 0, 6), m = t.put(2, 0, 2, "electric_macerator"), IN = 200;
  t.set(2, 2, 2, "minecraft:chest"); t.set(2, 1, 2, "minecraft:hopper", { facing_direction: 0 }); t.set(3, 0, 2, "minecraft:chest"); t.set(1, 0, 2, "minecraft:chest"); t.set(2, -1, 2, "minecraft:hopper", { facing_direction: 0 });
  for (let k = IN; k > 0; k -= 50) t.box(2, 2, 2).setItem(k / 50, stack(INGOT, 50));
  m.setOutput(5); m.setAuto(true, true); m.upgrade = [NS + "highly_advanced_upgrade", 1];
  let seed = 7, open = false, stash = 0; const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const where = [[2, 2, 2], [2, 1, 2], [3, 0, 2], [1, 0, 2], [2, -1, 2]];
  const tally = () => { if (!open) m.scan(); const c = m.cont; let n = stash + (m.crafter.used ? 1 : 0); for (let i = 0; i < m.n; i++) n += c.getItem(i)?.amount ?? 0; for (const w of where) n += sumBox(t.box(...w)); const d = t.drops(2, 0, 2, 5); return n + (d[INGOT] ?? 0) + (d.iron_dust ?? 0) + count(p, INGOT) + count(p, DUST); };
  const log = [];
  for (let k = 0; k < 260; k++) {
    const a = rnd(12); log.push(a); if (log.length > 6) log.shift();
    if (a < 3) m.eu = m.capacity(); else if (a === 3) m.eu = 0; else if (a === 4) m.redstone = m.redstone ? 0 : 1; else if (a === 5) m.setOutput([4, 5][rnd(2)]);
    else if (a === 6) { if (open) await shut(m); else await view(p, m); open = !open; }
    else if (a === 7) { const s = m.cont.getItem(0); if (s) { const n = 1 + rnd(s.amount); stash += n; if (n === s.amount) m.cont.setItem(0, undefined); else { s.amount -= n; m.cont.setItem(0, s); } } }
    else if (a === 8 && stash) { const s = m.cont.getItem(0); if (!s) { const n = Math.min(64, stash); m.cont.setItem(0, stack(INGOT, n)); stash -= n; } else if (s.typeId === INGOT && s.amount < 64) { s.amount++; m.cont.setItem(0, s); stash--; } }
    else if (a === 9) { m.crafter.eff = m.crafter.maxEff; if (m.redstone && rnd(2)) m.power = 15; }
    else if (a === 10 && open) { for (let q = 1; q < 5; q++) if (stash && !m.cont.getItem(q)) { m.cont.setItem(q, stack(INGOT, 1)); stash--; break; } }
    else if (a === 11) m.setCap(0, [64, 10][rnd(2)]);
    await wait(1 + rnd(4));
    const n = tally(); if (n !== IN) t.eq(n, IN, `items after step ${k}, last actions ${log}, open ${open}`);
  }
  if (open) await shut(m);
  await wait(3);
  t.eq(tally(), IN, "in the end"); console.warn(`PROBE INFO dust made: ${sumBox(t.box(3, 0, 2), DUST) + sumBox(t.box(1, 0, 2), DUST) + sumBox(t.box(2, -1, 2), DUST)}`);
});

for (const every of [7, 9, 13, 20, 40]) test(`a trickle of energy every ${every} ticks is used at once, as in Java`, async (t) => {
  // Java uses each EU in the tick it comes; the block state goes on and off all the time
  const m = t.put(2, 0, 2, "electric_macerator"), s = t.put(5, 0, 2, "steel_macerator"), c = t.put(8, 0, 2, "electric_macerator");
  for (const x of [2, 5, 8]) t.box(x, 0, 2).setItem(0, stack(INGOT, 10));
  c.eu = 1000;                                              // steady one to compare with
  await wait(12);
  const gone = [0, 0, 0]; let given = 0, late = 0, worst = 0, last = [0, 0];
  for (let k = 0; k < 400; k++) {
    if (k % every === 0) { m.eu += 5; Object.assign(s.fluids[0], { f: ST, a: s.fluids[0].a + 4 }); given++; last = [k, 1]; if (k % 50 === 0) c.eu = 3200; }
    await wait(1);
    [m, s, c].forEach((x, i) => { if (!x.live) gone[i]++; });
    if (m.eu) { late++; worst = Math.max(worst, k - last[0]); }
  }
  console.warn(`PROBE INFO every ${every}: parked ticks of 400: electric ${gone[0]}, steam ${gone[1]}, steady ${gone[2]}; ticks with unused EU ${late}; made ${m.counts[1]}, ${s.counts[1]}`);
  t.ok(gone[0] < 5 && gone[1] < 5, `machine asleep for ${gone[0]} and ${gone[1]} of 400 ticks`);
});

test("a hopper feeds a fast machine, a comparator reads a store in use: neither block falls asleep", async (t) => {
  const m = t.put(2, 0, 2, "electric_macerator"), slow = t.put(6, 0, 2, "electric_macerator"), u = t.put(9, 0, 2, "lv_storage_unit"), seen = { m: 0, slow: 0, u: 0 };
  for (const x of [2, 6]) { t.set(x, 1, 2, "minecraft:hopper", { facing_direction: 0 }); t.box(x, 1, 2).setItem(0, stack(INGOT, 64)); }
  m.install("upgrade", NS + "quantum_upgrade", 1);
  t.set(9, 0, 3, "minecraft:unpowered_comparator", { "minecraft:cardinal_direction": "north" }); t.set(8, 0, 2, "minecraft:unpowered_comparator", { "minecraft:cardinal_direction": "east" });
  await wait(10);
  const from = m.counts[0] + m.counts[1];
  for (let k = 0; k < 400; k++) { m.eu = slow.eu = 3200; m.crafter.eff = m.crafter.maxEff; u.eu = Math.floor(u.capacity() * ((k % 28) / 28)); await wait(1); for (const [n, x] of Object.entries({ m, slow, u })) if (!x.live) seen[n]++; }
  console.warn(`PROBE INFO hopper: ${m.counts[1]} made in 400 ticks (fast), ${slow.counts[0] + slow.counts[1]} arrived in the slow one, before ${from}; asleep ${JSON.stringify(seen)}; comparator state ${u.readers}`);
  t.ok(seen.m < 5 && seen.u < 5, "asleep " + JSON.stringify(seen));
});
void ItemStack; void live;
