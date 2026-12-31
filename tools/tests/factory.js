// A whole production line from cold coal to plates in a chest: nothing is filled or charged by the test after the start.
import { test, wait, stack } from "./kit.js";

const NS = "modern_industrialization:", W = "minecraft:water";

test("coal, water and raw iron become iron plates through boiler, turbine, cable, pipes and three machines", async (t) => {
  const boiler = t.put(0, 0, 1, "steel_boiler"), tank = t.put(0, 1, 1, "steel_tank"), turbine = t.put(2, 0, 1, "lv_steam_turbine");
  tank.put(W, 16000);
  t.set(1, 0, 1, "fluid_pipe"); t.set(1, 1, 1, "fluid_pipe"); t.set(1, 1, 0, "fluid_pipe"); t.set(0, 1, 0, "fluid_pipe"); t.set(0, 0, 0, "fluid_pipe");
  await wait(2);
  const steam = t.inst(1, 0, 1).nodes[0], water = t.inst(0, 1, 0).nodes[0];
  if (steam.net === water.net) { t.block(1, 1, 1).setType("minecraft:air"); t.block(1, 1, 0).setType("minecraft:air"); await wait(2); }
  steam.connect(4); steam.conns[4].m = 2; steam.connect(5); steam.conns[5].m = 0;
  water.connect(3); water.conns[3].m = 2; t.inst(0, 0, 0).nodes[0].connect(3);
  t.box(0, 0, 1).setItem(0, stack("minecraft:coal", 64));
  for (let x = 3; x < 6; x++) t.set(x, 0, 1, "copper_cable");
  const chain = ["electric_macerator", "electric_furnace", "electric_compressor"].map((id, i) => t.put(3 + i, 0, 2, id));
  t.set(3, 2, 2, "minecraft:chest"); t.set(3, 1, 2, "item_pipe"); t.set(6, 0, 2, "item_pipe"); t.set(7, 0, 2, "minecraft:chest");
  await wait(2);
  turbine.setOutput(5); t.inst(3, 0, 1).nodes[0].connect(4);
  for (let i = 0; i < 3; i++) { t.inst(3 + i, 0, 1).nodes[0].connect(3); if (i < 2) { chain[i].setOutput(5); chain[i].setAuto(true, true); } }
  const feed = t.inst(3, 1, 2).nodes[0], out = t.inst(6, 0, 2).nodes[0];
  for (const [n, from, to] of [[feed, 1, 0], [out, 4, 5]]) { Object.assign(n.connect(from), { m: 2, w: false }); n.connect(to).w = false; }   // a new connection is an empty whitelist, as in Java
  t.box(3, 2, 2).setItem(0, stack("minecraft:raw_iron", 5));
  const amount = (b, id) => { let n = 0; for (let i = 0; i < b.size; i++) { const s = b.getItem(i); if (s && (!id || s.typeId === id)) n += s.amount; } return n; };
  const plates = () => amount(t.box(7, 0, 2), NS + "iron_plate"), busy = () => amount(t.box(3, 2, 2)) + chain.reduce((n, m) => n + amount(m.cont) + m.crafter.used, 0);
  let ticks = 0;
  for (; ticks < 1500 && (busy() || !plates()); ticks += 5) await wait(5);
  const state = () => JSON.stringify({ ticks, temp: boiler.heater.temp | 0, water: boiler.fluids[0].a, tank: tank.amount, steam: boiler.fluids[1].a, turbine: [turbine.fluids[0].a, turbine.eu], eu: chain.map((m) => m.eu), items: chain.map((m) => amount(m.cont)), left: amount(t.box(3, 2, 2)), plates: plates() });
  t.eq(busy(), 0, "everything is worked up " + state());
  t.ok(plates() >= 5 && plates() <= 10, "5 raw iron give 5 to 10 plates " + state());
  t.eq(amount(t.box(7, 0, 2)), plates(), "nothing else arrives");
  t.ok(tank.amount < 16000 && boiler.heater.temp > 100, "boiler ran on the tank's water");
});
