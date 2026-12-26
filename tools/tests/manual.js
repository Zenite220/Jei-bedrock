// Not a check: puts every machine into a telling state and logs what its screen holds. tools/manual_screens.py makes data/manual_screens.json of it, for the pictures of the manual.
import { test, wait, stack, log, layout } from "./kit.js";
import { make, fill } from "./structure.js";
import { SHAPES } from "../data/shapes.js";
import { MACHINES } from "../data/machines.js";
import { SCREENS } from "../data/screens.js";
import { FUELS } from "../data/misc.js";
import { maxStack } from "../core/util.js";
import { recipeBook } from "../machines/crafter.js";
import { openScreen } from "../ui/screen.js";

const NS = "modern_industrialization:", W = "minecraft:water", ST = NS + "steam";
layout.W = 32; layout.COLS = 4;
// which recipe a machine shows, by a part of its name; the first one that fits else
const SHOW = { macerator: "iron/macerator/raw_metal", compressor: "iron/compressor/main", cutting_machine: "iron/cutting_machine/main", mixer: "alloy/mixer/bronze/dust", packer: "iron/packer/double_ingot", unpacker: "bronze/unpacker/item_input_hatch",
  wiremill: "copper/wiremill/wire", polarizer: "steel/polarizer/rod_magnetic", assembler: "electronic_circuit", centrifuge: "chromium_crushed_dust", electrolyzer: "bauxite", chemical_reactor: "polyethylene", distillery: "crude_oil", furnace: "raw_iron" };
async function shot(p, m, name) {
  m.viewers.set(p.id, p);
  openScreen(m);
  await wait(4);
  const c = m.screen.box, l = [];
  for (let i = 0; i < c.size; i++) { const s = c.getItem(i); l.push(s ? [s.typeId, s.amount] : 0); }
  const text = JSON.stringify([m.id.slice(NS.length), l]);
  for (let i = 0; i * 700 < text.length; i++) log("SHOT", name, i, "|" + text.slice(i * 700, i * 700 + 700) + "|");
}
function load(m, d) {
  const steam = d.k === "steam", ni = d.ni ?? 0, nf = d.nf ?? 0, off = steam ? 1 : 0;
  if (steam) m.fluids[1] && Object.assign(m.fluids[1], { f: "", a: 0 });
  const all = recipeBook(d.type).all.filter((r) => r[3].length <= ni && r[4].length <= m.n - ni && r[6].length <= m.fluids.length - nf && r[1] <= (steam ? 2 : 32));
  const r = all.find((x) => x[0].includes(SHOW[d.type] ?? "") && x[1] * x[2] > 200) ?? all.find((x) => x[0].includes(SHOW[d.type] ?? "")) ?? all[0];
  if (steam) Object.assign(m.fluids[0], { f: ST, a: 6000 });
  r[3].forEach(([ids, n], k) => { const id = typeof ids === "string" ? ids : ids[0]; m.cont.setItem(k, stack(id, Math.min(maxStack(id), Math.max(n * 3, 8)))); });
  r[5].forEach(([f, a], k) => { Object.assign(m.fluids[k + off], { f, a: Math.max(a * 6, 1000) }); });
  r[4].forEach(([id, n], k) => m.cont.setItem(ni + k, stack(id, Math.min(maxStack(id), n * 4))));
  r[6].forEach(([f, a], k) => { Object.assign(m.fluids[nf + k], { f, a: a * 5 }); });
  m.scan();
  return r;
}
const list = Object.keys(SCREENS).filter((id) => MACHINES[id] && !["nuclear_reactor", "large_tank", "large_tank_hatch"].includes(id));
for (let g = 0; g < list.length; g += 14) test(`screens ${g}`, async (t) => {
  const p = t.player(5, 0, 14), some = list.slice(g, g + 14);
  await Promise.all(some.map(async (id, i) => {
    const d = MACHINES[id], x = 1 + (i % 7) * 3, z = 1 + Math.floor(i / 7) * 3, m = t.put(x, 0, z, id);
    let ticks = 12;
    if (m.capacity?.()) m.eu = Math.floor(m.capacity() * 0.7);
    if (d.type && (d.k === "steam" || d.k === "electric")) {
      const r = load(m, d);
      for (let k = 0; k < 200; k++) { m.eu = m.eu !== undefined && m.capacity?.() ? Math.floor(m.capacity() * 0.7) : m.eu; await wait(1); const c = m.crafter; if (c?.recipe) { c.eff = Math.floor(c.maxEff / 3) || c.eff; if (c.used > r[1] * r[2] * 0.45) break; } }
      ticks = 0;
    } else if (id.endsWith("_boiler") && m.heater && m.fluids.length) { m.cont.setItem(0, stack("minecraft:coal", 32)); Object.assign(m.fluids[0], { f: W, a: 6000 }); Object.assign(m.fluids[1], { f: ST, a: 5000 }); m.heater.temp = 900; }
    else if (id.endsWith("diesel_generator") && m.fluids.length) Object.assign(m.fluids[0], { f: NS + "diesel", a: 9000 });
    else if (id.endsWith("steam_turbine") && m.fluids.length) Object.assign(m.fluids[0], { f: ST, a: 9000 });
    else if (id.endsWith("water_pump")) m.fluids.forEach((h, k) => Object.assign(h, k || m.fluids.length < 2 ? { f: W, a: 5000 } : { f: ST, a: 6000 }));
    else if (id === "replicator") { m.cont.setItem(0, stack("minecraft:diamond", 1)); m.cont.setItem(1, stack("minecraft:diamond", 6)); Object.assign(m.fluids[0], { f: NS + "uu_matter", a: 90000 }); }
    else if (id === "configurable_chest") ["iron_ingot", "gold_ingot", "copper_ingot", "coal", "redstone", "diamond"].forEach((k, j) => { m.cont.setItem(j * 2, stack("minecraft:" + k, 64)); m.lockItem(j * 2, "minecraft:" + k); });
    else if (id === "configurable_tank") [W, ST, NS + "crude_oil", NS + "diesel", NS + "hydrogen"].forEach((f, j) => Object.assign(m.fluids[j], { f, a: 12000 }));
    else if (/item_(in|out)put_hatch/.test(id)) for (let k = 0; k < m.n; k += 2) m.cont.setItem(k, stack(k % 4 ? "minecraft:coal" : "minecraft:raw_iron", 32));
    else if (/fluid_(in|out)put_hatch/.test(id) && m.fluids[0]) Object.assign(m.fluids[0], { f: id.includes("out") ? NS + "creosote" : ST, a: Math.floor(m.tankCap(0) * 0.6) });
    else if (id === "nuclear_item_hatch") m.cont.setItem(0, stack("uranium_fuel_rod", 1));
    else if (id === "nuclear_fluid_hatch" && m.fluids[0]) Object.assign(m.fluids[0], { f: W, a: 40000 });
    if (ticks) { m.scan?.(); await wait(ticks); if (m.capacity?.()) m.eu = Math.floor(m.capacity() * 0.7); }
    await shot(p, m, id);
  }));
  t.ok(true, "");
});
test("large tank", async (t) => {
  const p = t.player(1, 0, 14), [m] = await make(t, "large_tank", { }, { at: [10, 3, 4] });
  Object.assign(m.fluids[0], { f: ST, a: Math.floor(m.tankCap(0) * 0.7) }); m.fluidChanged?.();
  await wait(5); await shot(p, m, "large_tank");
});
test("reactor", async (t) => {
  const p = t.player(1, 0, 14);
  const s = SHAPES.nuclear_reactor[1], top = s.b.filter((c) => c[4] >= 0), map = Object.fromEntries(top.map((c, i) => [c.slice(0, 3).join(), i % 5 === 3 ? "nuclear_fluid_hatch" : "nuclear_item_hatch"]));
  const [m] = await make(t, "nuclear_reactor", map, { shape: 1, at: [10, 6, 4] });
  m.grid.forEach((h, i) => { if (h?.n) h.cont.setItem(0, stack(i % 3 === 0 ? "uranium_fuel_rod" : i % 3 === 1 ? "small_heat_exchanger" : "invar_large_plate")); else if (h && !h.n) Object.assign(h.fluids[0], { f: W, a: 5000 }); h?.scan(); });
  await shot(p, m, "nuclear_reactor");
});
