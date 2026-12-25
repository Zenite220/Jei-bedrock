// Every multiblock controller works in its real structure with real hatches, and every generator, pump and reactor part does its job.
import { test, wait, stack, layout } from "./kit.js";
import { NS, maxStack } from "../core/util.js";
import { SHAPES } from "../data/shapes.js";
import { MACHINES } from "../data/machines.js";
import { NUCLEAR_ITEMS } from "../data/nuclear.js";
import { recipeBook } from "../machines/crafter.js";
import { make, fill } from "./structure.js";

layout.W = 32; layout.COLS = 4;
const W = "minecraft:water", ST = NS + "steam";
const HATCH = { energy_input: "superconductor_energy_input_hatch", energy_output: "superconductor_energy_output_hatch", fluid_input: "highly_advanced_fluid_input_hatch", fluid_output: "highly_advanced_fluid_output_hatch", item_input: "highly_advanced_item_input_hatch", item_output: "highly_advanced_item_output_hatch", nuclear_item: "nuclear_item_hatch" };
/** Picks a free place for each wanted hatch kind, places with the fewest choices first. */
function places(id, kinds, shape = 0) {
  const { h, b } = SHAPES[id][shape], spots = b.filter((c) => c[4] >= 0), out = [];
  for (const [i, k] of [...kinds.entries()].sort((x, y) => spots.filter((c) => h[c[4]].includes(x[1])).length - spots.filter((c) => h[c[4]].includes(y[1])).length)) {
    const n = spots.filter((c) => h[c[4]].includes(k)).sort((p, q) => h[p[4]].length - h[q[4]].length)[0];
    if (!n) return null;
    spots.splice(spots.indexOf(n), 1);
    out[i] = n.slice(0, 3).join();
  }
  return out;
}
/** Builds a controller with the hatches in `kinds`; returns [controller, ...hatches] in that order. */
async function construct(t, id, kinds, shape = 0) {
  const at = places(id, kinds, shape);
  t.ok(at, `${id}: no place for ${kinds}`);
  const map = {}; at.forEach((p, i) => { map[p] = HATCH[kinds[i]]; });
  const r = await make(t, id, map, { shape, at: [14, 6, 6] }), order = Object.keys(map);
  return [r[0], ...at.map((p) => r[1 + order.indexOf(p)])];
}
const sum = (hatches, pick) => { const o = {}; for (const h of hatches) for (const [id, n] of pick(h)) if (n) o[id] = (o[id] ?? 0) + n; return o; };

for (const [id, d] of Object.entries(MACHINES)) if (d.k === "mb_steam" || d.k === "mb_electric") test(`${id} works in its structure`, async (t) => {
  const steam = d.k === "mb_steam", shape = SHAPES[id].length - 1, all = recipeBook(d.type).all.filter((r) => !steam || r[1] <= 4), done = [];
  // as many hatches as the biggest recipe needs
  const most = (f) => Math.max(...all.map(f)), rep = (k, n) => Array(n).fill(k);
  const items = most((r) => r[3].length), itemsOut = most((r) => r[4].length), fluids = most((r) => r[5].length) + (steam ? 1 : 0), fluidsOut = id === "distillation_tower" ? 8 : most((r) => r[6].length);
  const kinds = [...rep("energy_input", steam ? 0 : 1), ...rep("fluid_input", fluids), ...rep("item_input", items ? 1 : 0), ...rep("item_output", itemsOut ? 1 : 0), ...rep("fluid_output", fluidsOut)];
  const [c, ...h] = await construct(t, id, kinds, id === "distillation_tower" ? 7 : shape), of = (k) => h.filter((_, i) => kinds[i] === k);
  const E = of("energy_input"), FI = of("fluid_input"), II = of("item_input")[0], IO = of("item_output"), FO = of("fluid_output");
  if (!steam) c.upgrade = [NS + "quantum_upgrade", 1];
  for (const r of new Set([all[0], all[all.length >> 1], all[all.length - 1]])) {
    if (r[6].length > FO.length) continue;
    const empty = (q, i) => { q.cont.setItem(i); };
    for (const q of [II, ...IO]) if (q) { for (let i = 0; i < q.n; i++) empty(q, i); q.contentsChanged(); }
    for (const q of [...FI, ...FO]) { Object.assign(q.fluids[0], { f: "", a: 0 }); q.fluidChanged(); }
    let s = 0;
    for (const [ids, n] of r[3]) { const item = typeof ids === "string" ? ids : ids[0], max = maxStack(item); for (let left = n; left > 0; left -= max) II.cont.setItem(s++, stack(item, Math.min(max, left))); }
    II?.contentsChanged();
    r[5].forEach(([f, a], i) => fill(FI[i], f, a));
    await wait(2);                                       // frees the outputs it had reserved
    Object.assign(c.crafter, { recipe: null, used: 0, eff: 0, finished: false });   // else it holds on to its recipe until the efficiency is gone, as in Java
    let ran = null, spent = 0;
    for (let k = 0; k < 900 && !(ran && c.crafter.finished); k++) {
      for (const e of E) e.eu = e.capacity();
      if (steam) { const q = FI[FI.length - 1]; if (q.fluids[0].f) spent += q.tankCap(0) - q.fluids[0].a; fill(q, ST); }
      if (c.crafter.recipe) { ran = c.crafter.recipe[0]; c.crafter.eff = c.crafter.maxEff; }
      await wait(1);
    }
    t.eq([ran, c.crafter.finished], [r[0], true], `${id} finishes ${r[0]} (${c.crafter.used} of ${r[1] * r[2]} EU)`);
    if (steam) t.ok(spent > 0, "steam used");
    for (const q of [II, ...IO]) q?.scan();
    const got = { ...sum(IO, (q) => q.types.map((x, i) => [x, q.counts[i]])), ...sum(FO, (q) => q.fluids.map((x) => [x.f, x.a])) }, want = r[4].concat(r[6]);
    for (const [x, n, chance = 1] of want) t.ok(chance < 1 ? (got[x] ?? 0) <= want.filter((o) => o[0] === x).reduce((a, o) => a + o[1], 0) : (got[x] ?? 0) >= n, `${id}/${r[0]}: ${JSON.stringify(got)} for ${x}`);
    t.ok(Object.keys(got).every((x) => want.some((o) => o[0] === x)), `${id}/${r[0]}: unexpected ${JSON.stringify(got)}`);
    done.push(r[0]);
  }
  t.ok(done.length, "a recipe ran"); console.warn(`PROBE INFO ${id}: ${done.join(", ")}`);
});

for (const [id, d] of Object.entries(MACHINES)) if (d.k === "mb_boiler") test(`${id} makes steam`, async (t) => {
  const high = id.startsWith("high_pressure"), [c, fuel, water, out] = await construct(t, id, ["item_input", "fluid_input", "fluid_output"]);
  fuel.cont.setItem(0, stack("minecraft:coal_block", 16)); fuel.contentsChanged(); fill(water, high ? NS + "high_pressure_water" : W);
  c.heater.temp = 2500;
  await wait(15);
  t.ok(c.active && fuel.counts[0] < 16, "burns");
  t.eq(out.fluids[0].f, high ? NS + "high_pressure_steam" : ST, "kind of steam");
  t.near(out.fluids[0].a, (d.heat.max / (high ? 8 : 1)) * 14, (d.heat.max / (high ? 8 : 1)) * 3, "amount");
});

test("every generator burns its fuel and gives the energy it should", async (t) => {
  let x = 0;
  for (const [id, d] of Object.entries(MACHINES)) if (d.k === "generator") {
    const g = t.put(x, 0, 2, id), f = d.fuel ? Object.keys(d.fuel)[0] : NS + "diesel"; x += 2;
    Object.assign(g.fluids[0], { f, a: g.tankCap(0) });
    await wait(10);
    const per = g.fuelValue(f), used = g.tankCap(0) - g.fluids[0].a;
    t.ok(g.active && g.eu > 0 && g.eu <= d.prod * 13, `${id} ${g.eu} EU of ${d.prod} per tick`);
    t.eq(g.eu + g.buffer, used * per, `${id}: energy of ${used} mB`);
  }
});

test("all pumps pump", async (t) => {
  for (const [i, id] of ["bronze_water_pump", "steel_water_pump", "electric_water_pump"].entries()) {
    const x = 3 + i * 8, p = t.put(x, 0, 3, id);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (Math.max(Math.abs(a), Math.abs(b)) === 2) t.set(x + a, 0, 3 + b, "minecraft:stone"); else if (a || b) t.set(x + a, 0, 3 + b, "minecraft:water");
    const steam = p.fluids.find((q, k) => p.fluidLockOf(k) === ST);
    if (steam) Object.assign(steam, { f: ST, a: 8000 }); else p.eu = 3200;
  }
  await wait(110);
  for (const [i, mul] of [1, 2, 16].entries()) { const p = t.inst(3 + i * 8, 0, 3), w = p.fluids[p.fluids.length - 1]; t.eq([w.f, w.a], [W, 8 * 125 * mul], p.id); }
});

test("every fuel rod reacts, every absorber wears, heat exchangers carry heat", async (t) => {
  const parts = Object.keys(NUCLEAR_ITEMS), shape = SHAPES.nuclear_reactor.findIndex((s) => s.b.filter((c) => c[4] >= 0).length >= parts.length + 1);
  const [c, ...h] = await construct(t, "nuclear_reactor", Array(parts.length).fill("nuclear_item"), shape);
  parts.forEach((id, i) => { h[i].cont.setItem(0, stack(id)); h[i].contentsChanged(); });
  t.eq(h.map((q) => q.left), parts.map((id) => NUCLEAR_ITEMS[id].max), "all fresh");
  let hot = h.map(() => false);
  const least = parts.map((id) => NUCLEAR_ITEMS[id].max);
  // neutrons are random and some plates absorb less than 1 % of them, so give those more time
  const idle = () => parts.filter((id, i) => (NUCLEAR_ITEMS[id].max ? least[i] >= NUCLEAR_ITEMS[id].max : !hot[i]));
  for (let k = 0; k < 60 || (k < 200 && idle().length); k++) { await wait(5); h.forEach((q, i) => { if (q.counts[0]) least[i] = Math.min(least[i], q.left); hot[i] ||= q.temp > 0; if (q.temp > 1500) q.setTemp(1000); }); }
  t.ok(c.active, "active");
  t.eq(idle(), [], "parts without effect");
});
