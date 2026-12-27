// Tester 2, run twice: running multiblocks over a server restart, and over an unload of half of them.
import { world } from "@minecraft/server";
import { test, wait, stack, layout, Plot } from "./kit.js";
import { NS } from "../core/util.js";
import { lookup } from "../core/world.js";
import { SHAPES } from "../data/shapes.js";
import { build } from "../ui/multiblock.js";
import { make, fill } from "./structure.js";
layout.W = 32; layout.COLS = 4;
let round; const second = () => (round ??= world.getDynamicProperty("z2") === true);
const AL = NS + "aluminum_dust", ING = NS + "aluminum_ingot", R = NS + "le_uranium_fuel_rod_quad";
const put = (h, i, id, n) => { h.cont.setItem(i, stack(id, n)); h.contentsChanged(); };
const total = (h, id) => { h.scan(); return h.types.reduce((n, x, i) => n + (x === id ? h.counts[i] : 0), 0); };
const save = (k, v) => world.setDynamicProperty("z2:" + k, JSON.stringify(v)), want = (k) => JSON.parse(world.getDynamicProperty("z2:" + k));
const until = async (f, n = 400) => { for (let k = 0; k < n; k++) { if (f()) return k; await wait(1); } return -1; };

test("blast furnace in the middle of a job", async (t) => {
  if (!second()) {
    const [c, i, o, e] = await make(t, "electric_blast_furnace", { "1,0,0": "advanced_item_input_hatch", "1,0,2": "advanced_item_output_hatch", "-1,0,0": "lv_energy_input_hatch" });
    e.eu = 19200; put(i, 0, AL, 9); await until(() => c.crafter.used > 1500, 200); e.eu = 0; e.dirty = true; await wait(70);
    t.ok(c.crafter.used > 1500, "running"); save("ebf", [c.crafter.used, i.counts[0], o.counts[0]]); await wait(70);
  } else {
    await wait(60); const c = t.inst(12, 2, 6), i = t.inst(11, 2, 6), o = t.inst(11, 2, 8), e = t.inst(13, 2, 6);
    t.eq([c.matched, c.crafter.used, i.counts[0], o.counts[0]], [true, ...want("ebf")], "as it was"); t.eq(Object.values(o.recipeLocks), [ING], "slot still kept free");
    e.eu = 19200; t.ok(await until(() => total(o, ING) === 3, 600) >= 0, "goes on"); t.eq(total(i, AL) + total(o, ING) + (c.crafter.used ? 1 : 0), 9, "nine");
  }
});
test("reactor: wear, heat, products; a fresh rod afterwards", async (t) => {
  const s = SHAPES.nuclear_reactor[0].b.filter((c) => c[4] >= 0)[0][1], A = [12, 2 + s, 8], B = [11, 2 + s, 8], W = [12, 2 + s, 7];
  if (!second()) {
    const [c, a, b, w] = await make(t, "nuclear_reactor", { [`0,${s},2`]: "nuclear_item_hatch", [`1,${s},2`]: "nuclear_item_hatch", [`0,${s},1`]: "nuclear_fluid_hatch" });
    put(a, 0, R, 1); put(b, 0, R, 1); fill(w, "minecraft:water"); a.left = 777777; a.dirty = true; c.install("redstone", NS + "redstone_control_module", 1); await wait(5); const k = c.cells.find((v) => !v.hatch); t.dim.getBlock(k).setType("minecraft:dirt"); c.touchShape(); await wait(3); a.heat = 2500; w.setTemp(700); a.dirty = w.dirty = true; await wait(60);
    save("nuc", [a.left, b.left, Math.round(a.temp)]); await wait(30);
  } else {
    await wait(40); const [l, m, T] = want("nuc"), c = t.inst(12, 2, 6), a = t.inst(...A), b = t.inst(...B), w = t.inst(...W);
    t.eq([c.matched, a.left, b.left, c.redstone, a.temp, w.temp, w.fluids[0].a], [false, l, m, 1, T, 700, 64000], "wear and heat are exact"); build(c, true); t.ok(await until(() => c.matched, 60) >= 0, "whole");
    const old = a.cont.getItem(0); a.cont.setItem(0, undefined); a.contentsChanged(); await wait(3); a.cont.setItem(0, stack(R)); a.contentsChanged(); await wait(3); t.eq(a.left, 40960000, "a fresh rod is fresh");
    a.cont.setItem(0, undefined); a.contentsChanged(); a.cont.setItem(0, old); a.contentsChanged(); t.near(a.left, l, 0, "the worn one worn");
    // and a hatch that was empty at the restart: b out, broken, placed again
    c.uninstall("redstone"); await wait(400); t.ok(c.active && b.left < m, "reacts again");
  }
});
test("large tank and tower keep shape and contents", async (t) => {
  if (!second()) {
    const [c, h] = await make(t, "large_tank", { "1,0,1": "large_tank_hatch" }, { shape: 1 }); h.fluidHandler(0).fill(NS + "crude_oil", 1234567, false);
    const [d] = await make(t, "distillation_tower", { "1,1,1": "steel_fluid_output_hatch" }, { shape: 4, at: [20, 2, 6] }); d.dirty = true; await wait(40); void c;
  } else {
    await until(() => t.inst(12, 2, 6)?.matched && t.inst(20, 2, 6)?.matched, 80); const c = t.inst(12, 2, 6), d = t.inst(20, 2, 6);
    t.eq([c.matched, c.shape, c.volume, c.fluids[0].f, c.fluids[0].a, t.inst(11, 2, 7).ctrl === c], [true, 1, 36 * 64000, NS + "crude_oil", 1234567, true], "tank"); t.eq([d.matched, d.shape], [true, 4], "tower");
  }
});
test("machine across a chunk border, half of it unloaded while it works", async (t) => {
  if (second()) return;
  const mgr = world.tickingAreaManager, X = 6000, area = (n, x) => mgr.createTickingArea(n, { dimension: t.dim, from: { x, y: 0, z: 0 }, to: { x: x + 15, y: 0, z: 15 } });
  await area("za", X - 16); await area("zb", X); await wait(5);
  const q = new Plot(t.dim, X, 0);          // controller at X, its hatches at X - 1 (input, output) and X + 1 (energy)
  const [c, i, o, e] = await make(q, "electric_blast_furnace", { "1,0,0": "advanced_item_input_hatch", "1,0,2": "advanced_item_output_hatch", "-1,0,0": "lv_energy_input_hatch" }, { at: [0, 0, 5] });
  e.eu = 19200; put(i, 0, AL, 3); await until(() => c.crafter.used > 1500, 200);
  await mgr.removeTickingArea("za"); t.ok(await until(() => !i.live, 300) >= 0, "hatches gone"); await wait(10);
  const u = c.crafter.used, eu = e.eu; await wait(30); t.eq([c.live, c.matched, c.crafter.used - u, e.eu - eu], [true, false, 0, 0], "stands still");
  await area("za", X - 16); t.ok(await until(() => c.matched, 200) >= 0, "back"); e.eu = 19200; const g = (x, z) => lookup(t.dim.id, x, 100, z);
  t.ok(await until(() => total(g(X - 1, 7), ING) === 3, 900) >= 0, `finishes ${total(g(X - 1, 7), ING)} ${c.crafter.used}`); await wait(20); t.eq([total(g(X - 1, 5), AL), total(g(X - 1, 7), ING), c.crafter.used], [0, 3, 0], "three");
  await mgr.removeTickingArea("zb"); t.ok(await until(() => !c.live, 300) >= 0, "controller gone"); await wait(110); const h = g(X - 1, 5);
  t.eq([h.live, h.block.permutation.getState("mi:casing")], [true, 0], "hatches without a controller take their own look"); await area("zb", X); t.ok(await until(() => c.live && c.matched, 200) >= 0, "and work again");
  t.eq(h.block.permutation.getState("mi:casing"), c.template.c, "casing"); await mgr.removeTickingArea("za"); await mgr.removeTickingArea("zb");
});
test("zz end of the first run", async () => { if (!second()) { await wait(400); world.setDynamicProperty("z2", true); await wait(20); } });
