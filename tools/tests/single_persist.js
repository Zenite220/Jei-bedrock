// Run twice (single_persist.js:2): single-block machines are stopped in the middle of their work by a server restart.
import { world } from "@minecraft/server";
import { test, wait, stack } from "./kit.js";
const NS = "modern_industrialization:", ST = NS + "steam", W = "minecraft:water", INGOT = "minecraft:iron_ingot", DUST = NS + "iron_dust", KEY = "z1:want";
const second = world.getDynamicProperty === undefined ? false : undefined;
let round; const later = () => (round ??= world.getDynamicProperty(KEY) !== undefined); void second;
test("work goes on after a restart: recipe, efficiency, locks, gunpowder, fuel, buffers", async (t) => {
  const at = { e: [1, 0, 1], s: [4, 0, 1], b: [7, 0, 1], g: [1, 0, 4], r: [4, 0, 4], u: [7, 0, 4] };
  const get = () => Object.fromEntries(Object.entries(at).map(([k, p]) => [k, t.inst(...p)]));
  if (!later()) {
    const e = t.put(...at.e, "electric_macerator"), s = t.put(...at.s, "steel_macerator"), b = t.put(...at.b, "steel_boiler"), g = t.put(...at.g, "lv_diesel_generator"), r = t.put(...at.r, "replicator"), u = t.put(...at.u, "electric_mixer");
    t.box(...at.e).setItem(0, stack(INGOT, 12)); t.box(...at.s).setItem(0, stack(INGOT, 12)); t.box(...at.b).setItem(0, stack("minecraft:coal", 4)); t.box(...at.r).setItem(0, stack("minecraft:diamond", 1));
    e.install("upgrade", NS + "advanced_upgrade", 2); e.eu = 3200; Object.assign(s.fluids[0], { f: ST, a: 1000 }); s.addGunpowder(); Object.assign(b.fluids[0], { f: W, a: 8000 }); b.heater.temp = 700;
    Object.assign(g.fluids[0], { f: NS + "boosted_diesel", a: 7 }); Object.assign(r.fluids[0], { f: NS + "uu_matter", a: 2000 }); u.install("redstone", NS + "redstone_control_module", 1); u.redstone = 2; u.lockItem(0, INGOT); u.lockFluid(0, W); u.dirty = true;
    await wait(150);
    world.setDynamicProperty(KEY, 1);
    await wait(30);
    return;
  }
  const a = get();
  t.eq(a.e.crafter.recipe?.[0], "materials/iron/macerator/ingot", "recipe known again");
  t.ok(a.e.crafter.eff > 0 && a.e.crafter.maxEff > 0, `efficiency ${a.e.crafter.eff}`);
  const cost = (m) => (12 - m.counts[0] - (m.crafter.paid ? 1 : 0)) * 400 + m.crafter.used;
  t.eq([a.e.eu + cost(a.e), a.e.counts[1] + a.e.counts[0] + (a.e.crafter.paid ? 1 : 0)], [3200, 12], "electric: every EU and item");
  t.eq([a.s.fluids[0].a + cost(a.s), a.s.counts[1] + a.s.counts[0] + (a.s.crafter.paid ? 1 : 0)], [1000, 12], "steam: every mB and item");
  t.ok(a.s.boost > 1500 && a.s.boost < 2300, "gunpowder " + a.s.boost);
  t.ok(a.b.burner.eu > 0 && a.b.burner.eu < 32000 && a.b.counts[0] === 3 && a.b.temp > 400, `boiler ${a.b.temp} ${a.b.burner.eu} ${a.b.counts}`);
  t.eq(a.b.fluids[0].a * 16 + a.b.fluids[1].a + (a.b.heater.buffer[ST] ?? 0), 8000 * 16, "water and steam");
  t.eq(a.g.eu + a.g.buffer + a.g.fluids[0].a * 1600, 11200, "generator with a started drop");
  t.eq([a.u.redstone, a.u.locks[0], a.u.fluidLocks[0]], [2, INGOT, W], "module and locks");
  const had = a.e.counts[1];
  a.e.eu = 3200; await wait(60); t.ok(a.e.counts[1] > had, "goes on");
  t.eq((2000 - a.r.fluids[0].a) / 100, a.r.counts[1], "replicator: 100 mB for each copy");
});

test("sixty running machines through a restart: no ingredient and no EU disappears", async (t) => {
  const ids = ["electric_macerator", "steel_macerator", "electric_compressor", "bronze_furnace"], N = 60, item = (id) => (id.includes("furnace") ? "minecraft:raw_iron" : INGOT), all = [];
  if (!world.getDynamicProperty("z1:fleet")) {
    for (let i = 0; i < N; i++) {
      const id = ids[i % 4], m = t.put(i % 12, 0, 2 * Math.floor(i / 12), id); all.push(m);
      if (m.d.cas) { m.install("casing", NS + "advanced_machine_hull", 1); m.eu = 12000; } else Object.assign(m.fluids[0], { f: ST, a: 2000 });
      t.box(i % 12, 0, 2 * Math.floor(i / 12)).setItem(0, stack(item(id), 20)); await wait(1);
    }
    const q = t.put(0, 0, 11, "electric_macerator"); t.box(0, 0, 11).setItem(0, stack(INGOT, 3)); q.eu = 3200;
    for (let k = 0; k < 20 && !q.crafter.used; k++) await wait(1);
    await wait(3); const kept = JSON.parse(q.saved); console.warn(`PROBE INFO what is saved after 4 ticks of work (used ${q.crafter.used}, ${q.counts[0]} left, eu ${q.eu}): ${q.saved}`);
    q.deserialize(kept); await wait(1); q.scan(); console.warn(`PROBE INFO loaded again: used ${q.crafter.used}, ${q.counts[0]} left, eu ${q.eu}`);
    await wait(60);
    world.setDynamicProperty("z1:fleet", true);
    await wait(59);
    t.ok(all.every((m) => m.crafter.used > 0 || m.crafter.finished), "all at work");
    return;
  }
  const lost = [], text = [];
  for (let i = 0; i < N; i++) {
    const m = t.inst(i % 12, 0, 2 * Math.floor(i / 12)), sum = m.counts[0] + m.counts[1] + (m.crafter.paid ? 1 : 0), had = m.d.cas ? 12000 : 2000, cost = m.crafter.total || 400;
    if (sum !== 20) { lost.push(m.id.replace(NS, "")); if (text.length < 2) text.push(m.saved?.slice(0, 160)); }
    if (i % 4 < 3 && sum === 20) t.eq((m.d.cas ? m.eu : m.fluids[0].a) + m.counts[1] * 400 + m.crafter.used, had, m.id + " energy"); void cost;
  }
  t.eq(lost, [], `machines that lost the item they were working on (of ${N}): ${lost.length}`);
});
