// Not a check: puts machines into telling states and logs what their screens hold, for tools/preview_ui.py.
import { test, wait, stack, log, layout } from "./kit.js";
import { make } from "./structure.js";
import { SHAPES } from "../data/shapes.js";
import { openScreen } from "../ui/screen.js";

const NS = "modern_industrialization:", W = "minecraft:water";
layout.W = 24; layout.COLS = 4;
async function shot(p, m, name = m.id.slice(NS.length)) {
  m.viewers.set(p.id, p);
  openScreen(m);
  await wait(4);
  const c = m.screen.box, l = [];
  for (let i = 0; i < c.size; i++) { const s = c.getItem(i); l.push(s ? [s.typeId, s.amount, s.nameTag ?? "", s.getRawLore()] : 0); }
  const text = JSON.stringify([m.id.slice(NS.length), l]);
  for (let i = 0; i * 700 < text.length; i++) log("SHOT", name, i, "|" + text.slice(i * 700, i * 700 + 700) + "|");
}
test("small machines", async (t) => {
  const p = t.player(5, 0, 7);
  const m = t.put(1, 0, 1, "electric_macerator"); m.eu = 2200; t.box(1, 0, 1).setItem(0, stack("minecraft:cobblestone", 32)); m.install("upgrade", NS + "basic_upgrade", 4); m.lockItem(2, "minecraft:gravel"); m.lockItem(3, ""); m.setAuto(true, true); m.eu = 3200;
  await wait(60); await shot(p, m);
  const b = t.put(3, 0, 1, "steel_boiler"); Object.assign(b.fluids[0], { f: W, a: 9000 }); Object.assign(b.fluids[1], { f: NS + "steam", a: 7000 }); b.heater.temp = 640; t.box(3, 0, 1).setItem(0, stack("minecraft:coal", 12));
  await wait(10); await shot(p, b);
  const a = t.put(5, 0, 1, "assembler"); a.eu = 1500; await shot(p, a);
  await shot(p, t.put(7, 0, 1, "chemical_reactor"));
  const f = t.put(9, 0, 1, "bronze_furnace"); Object.assign(f.fluids[0], { f: NS + "steam", a: 3000 }); t.box(9, 0, 1).setItem(0, stack("minecraft:raw_iron", 5)); await wait(50); await shot(p, f);
  const h = t.put(11, 0, 1, "configurable_chest"); h.lockItem(0, "minecraft:dirt"); h.lockItem(1, ""); h.lockItem(13, ""); for (let i = 18; i < 27; i++) h.lockItem(i, "minecraft:cobblestone"); t.box(11, 0, 1).setItem(4, stack("minecraft:diamond", 3)); await shot(p, h);
  await shot(p, t.put(13, 0, 1, "lv_storage_unit"));
  await shot(p, t.put(15, 0, 1, "highly_advanced_item_input_hatch"));
  const l = t.put(1, 0, 5, "large_tank"); l.setShape(37); await shot(p, l);
  await shot(p, t.put(3, 0, 5, "electric_blast_furnace"));
  await shot(p, t.put(5, 0, 5, "distillation_tower"));
});
for (const shape of [1, 3]) test("reactor " + shape, async (t) => {
  const p = t.player(1, 0, 14);
  const s = SHAPES.nuclear_reactor[shape], top = s.b.filter((c) => c[4] >= 0), map = Object.fromEntries(top.map((c, i) => [c.slice(0, 3).join(), i % 5 === 3 ? "nuclear_fluid_hatch" : "nuclear_item_hatch"]));
  const [m] = await make(t, "nuclear_reactor", map, { shape, at: [10, 6, 4] });
  m.grid.forEach((h, i) => { if (h?.n && i % 3) h.cont.setItem(0, stack(i % 2 ? "uranium_fuel_rod" : "small_heat_exchanger")); else if (h && !h.n) Object.assign(h.fluids[0], { f: W, a: 5000 }); h?.scan(); h?.setTemp?.((i * 131) % 3000); });
  await shot(p, m, "reactor" + shape);
  if (shape === 3) { m.screen.low = true; await shot(p, m, "reactor_low" + shape); m.screen.low = false; }
  m.screen.mode = 1; await shot(p, m, "reactor_temp" + shape);
});
