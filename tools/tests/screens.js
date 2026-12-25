// The machine screens: what the display slots hold, clicks, modules, lock editing, and that nothing of them gets out.
// A simulated player has no pointer: a click is a display item that is gone (or replaced), a shift click one that lies in the inventory.
import { test, wait, stack, count, layout } from "./kit.js";
import { MACHINES } from "../data/machines.js";
import { SCREENS } from "../data/screens.js";
import { make } from "./structure.js";
import { SHAPES } from "../data/shapes.js";
import { screens, isShown } from "../ui/screen.js";
import { discard } from "../core/world.js";

const NS = "modern_industrialization:";
layout.W = 24; layout.COLS = 4;

async function open(t, p, x, y, z) {
  p.lookAtBlock(t.at(x, y, z));
  await wait(2);
  p.interactWithBlock(t.at(x, y, z), "South");
  await wait(3);
  p.stopInteracting();
}
const where = (m, kind, ...args) => { const d = SCREENS[m.id.slice(NS.length)], j = d.spec.findIndex((s) => s[0] === kind && args.every((a, i) => s[i + 1] === a)); if (j < 0) throw new Error(`${m.id} has no ${kind}`); return d.n + d.mod.length + j; };
const seen = (t, m, kind, ...args) => m.screen.box.getItem(where(m, kind, ...args))?.typeId.replace(NS + "ui_", "");
const tip = (m, kind, ...args) => { const s = m.screen.box.getItem(where(m, kind, ...args)); return `${s.nameTag ?? ""}|${JSON.stringify(s.getRawLore())}`; };
/** Clicks a display item; `put` lies on the pointer, `shift` moves the item into the inventory. */
async function press(m, kind, args = [], { put, shift } = {}) {
  const i = where(m, kind, ...args), box = m.screen.box;
  if (shift) [...m.viewers.values()][0].getComponent("minecraft:inventory").container.addItem(box.getItem(i));
  box.setItem(i, put);
  await wait(3);
}
const leftovers = (t, p) => { const c = p.getComponent("minecraft:inventory").container; let n = 0; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s && isShown(s)) n++; } return n + t.dim.getEntities({ type: "minecraft:item", location: t.at(8, 0, 5), maxDistance: 9 }).filter((e) => isShown(e.getComponent("minecraft:item").itemStack)).length; };
const display = (m) => { const d = SCREENS[m.id.slice(NS.length)], c = m.block.getComponent("minecraft:inventory").container; let n = 0; for (let i = d.n; i < c.size; i++) if (c.getItem(i)) n++; return n; };

const all = Object.keys(SCREENS);
for (let part = 0; part < 4; part++) test(`every machine opens its screen, part ${part + 1}`, async (t) => {
  for (const id of all.filter((_, i) => i % 4 === part)) {
    const p = t.player(5, 0, 7);                    // a simulated player opens only one container in its life
    const m = t.put(5, 0, 5, id), d = SCREENS[id];
    await wait(1);
    await open(t, p, 5, 0, 5);
    t.eq([m.viewers.size, !!m.screen], [1, true], `${id} opened`);
    const c = m.screen.box;
    t.eq(c.size, d.n + d.mod.length + d.spec.length, `${id} slots`);
    for (let i = d.n + d.mod.length; i < c.size; i++) t.ok(c.getItem(i), `${id}: slot ${i} (${d.spec[i - d.n - d.mod.length]}) shows nothing`);
    t.set(5, 0, 5, "minecraft:air");
    await wait(2);
    t.eq([leftovers(t, p), t.drops(5, 0, 5)], [0, {}], `${id} left nothing behind`);
    p.disconnect(); t.players.length = 0;
  }
  t.eq([...screens].filter((s) => s.m.gone).length, 0, "no dead screens");
});

test("gauges follow the machine, closing empties the slots", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 7);
  await wait(1);
  m.eu = m.capacity() / 2;
  t.box(5, 0, 5).setItem(0, stack("minecraft:cobblestone", 20));
  await open(t, p, 5, 0, 5);
  t.eq(seen(t, m, "energy"), "energy_9", "half full");
  t.ok(/^§r\d+ \/ 3200 EU/.test(tip(m, "energy")), "energy tooltip " + tip(m, "energy"));
  m.eu = m.capacity();
  await wait(30);
  t.ok(/^macerate_[1-9]/.test(seen(t, m, "progress", "macerate", 0)), "progress " + seen(t, m, "progress", "macerate", 0));
  t.ok(tip(m, "efficiency", 0).includes("EfficiencyEu"), "overclock tooltip");
  t.eq(seen(t, m, "efficiency", 0), `bar_${Math.min(25, Math.floor((m.crafter.eff / m.crafter.maxEff) * 100))}`, "overclock bar");
  t.eq([seen(t, m, "problem"), seen(t, m, "lock"), seen(t, m, "item_auto")], ["none", "lock_off", "item_auto_off"], "buttons");
  // the machine keeps its real slots while the screen is open
  m.setSlot(1, "minecraft:gravel", 3);
  await wait(4);
  t.eq([m.counts[1], display(m)], [3, SCREENS.electric_macerator.spec.length], "output stays");
  const s = m.screen;
  m.viewers.clear();
  await wait(3);
  t.eq([display(m), m.screen, screens.has(s), m.counts[1]], [0, undefined, false, 3], "closed");
});

test("buttons: automatic output, shapes; a click never leaves an item", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 7);
  await open(t, p, 5, 0, 5);
  await press(m, "item_auto");
  t.eq([m.autoItems, seen(t, m, "item_auto"), m.block.permutation.getState("mi:item_auto")], [true, "item_auto_on", true], "on");
  await press(m, "item_auto", [], { put: stack("minecraft:dirt", 7) });
  t.eq([m.autoItems, count(p, "minecraft:dirt")], [false, 7], "off, and the item on the pointer comes back");
  await press(m, "item_auto", [], { shift: true });
  t.eq([m.autoItems, leftovers(t, p)], [true, 0], "a shift click works as well");
  await press(m, "energy", [], { put: stack("minecraft:dirt", 1) });
  t.eq([count(p, "minecraft:dirt"), seen(t, m, "energy")], [8, "energy_1"], "a gauge is no slot");
  p.getComponent("minecraft:inventory").container.setItem(20, m.screen.box.getItem(where(m, "energy")));
  m.viewers.clear();
  await wait(3);
  t.eq(leftovers(t, p), 0, "nothing in the inventory after closing");

  const l = t.put(12, 0, 5, "large_tank"), q = t.player(12, 0, 7);
  await open(t, q, 12, 0, 5);
  t.eq([l.shape, seen(t, l, "shape", 0, -1), seen(t, l, "shape", 0, 1)], [0, "minus_off", "plus_on"], "smallest tank");
  await press(l, "shape", [0, -1]);
  t.eq(l.shape, 0, "not below the first");
  await press(l, "shape", [0, 1]); await press(l, "shape", [1, 1]); await press(l, "shape", [2, 1]); await press(l, "shape", [2, 1]);
  t.eq(l.shape, 25 + 5 + 2, "width 5, height 4, depth 5");
  t.ok(tip(l, "shapename", 1).includes("4") && tip(l, "volume").includes("6400.0 B"), "texts " + tip(l, "shapename", 1) + tip(l, "volume"));
});

test("tanks: buckets, trash can, tooltips", async (t) => {
  const m = t.put(5, 0, 5, "bronze_boiler"), p = t.player(5, 0, 7);
  await open(t, p, 5, 0, 5);
  t.eq([seen(t, m, "fluid", 0), seen(t, m, "fluid", 1)], ["fluid_water", "fluid_steam"], "the tanks show what they are for");
  await press(m, "fluid", [0], { put: stack("minecraft:water_bucket") });
  t.eq([m.fluids[0].a, count(p, "minecraft:bucket")], [1000, 1], "emptied into the tank");
  t.ok(tip(m, "fluid", 0).includes("1000 / 8000 mB") && tip(m, "fluid", 0).includes("FluidSlotIO"), tip(m, "fluid", 0));
  await press(m, "fluid", [0], { put: stack("minecraft:lava_bucket") });
  t.eq([m.fluids[0].a, count(p, "minecraft:lava_bucket")], [1000, 1], "wrong fluid comes back");
  await press(m, "fluid", [0], { put: stack("minecraft:bucket", 5) });
  t.eq([m.fluids[0].a, count(p, "minecraft:bucket"), count(p, "minecraft:water_bucket")], [0, 5, 1], "one bucket filled");
  await press(m, "fluid", [0]);
  t.eq(m.fluids[0].a, 0, "an empty pointer does nothing");
  m.fluids[1].f = NS + "steam"; m.fluids[1].a = 2000;
  await press(m, "fluid", [1], { put: stack("trash_can") });
  t.eq([m.fluids[1].a, count(p, "trash_can")], [0, 1], "trash can empties the tank");
  m.heater.temp = 750;
  await wait(4);
  t.eq([seen(t, m, "temperature", 0), seen(t, m, "temperature", 1), seen(t, m, "temperature", 2)].map((x) => x.replace(/bar_2[45]/, "full")).join(), "full,full,bar_0", "temperature bar");
});

test("side panel: modules go in and out, no copies when the block breaks", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 7), at = (k) => SCREENS.electric_macerator.n + SCREENS.electric_macerator.mod.indexOf(k);
  m.install("upgrade", NS + "basic_upgrade", 3);
  await open(t, p, 5, 0, 5);
  const c = m.screen.box;
  t.eq([c.getItem(at("upgrade")).typeId, c.getItem(at("upgrade")).amount], [NS + "basic_upgrade", 3], "installed upgrades lie there");
  c.setItem(at("upgrade"), stack("turbo_upgrade", 10));
  await wait(2);
  t.eq(m.upgrade, [NS + "turbo_upgrade", 10], "swapped");
  c.setItem(at("upgrade"), undefined);
  await wait(2);
  t.eq(m.upgrade, null, "taken out");
  c.setItem(at("redstone"), stack("redstone_control_module", 5)); c.setItem(at("casing"), stack("advanced_machine_hull")); c.setItem(at("overdrive"), stack("minecraft:dirt", 3));
  await wait(3);
  t.eq([m.redstone, m.casing, m.overdrive, m.block.permutation.getState("mi:casing")], [1, 1, 0, 1], "module and hull, but no dirt");
  t.eq([c.getItem(at("redstone")).amount, count(p, "redstone_control_module"), count(p, "minecraft:dirt"), c.getItem(at("overdrive"))], [1, 4, 3, undefined], "only one fits, the rest comes back");
  m.install("overdrive", NS + "overdrive_module", 1);
  await wait(2);
  t.eq(c.getItem(at("overdrive"))?.typeId, NS + "overdrive_module", "installed by hand while open");
  c.setItem(at("upgrade"), stack("turbo_upgrade", 7));
  await wait(2);
  p.disconnect(); t.players.length = 0;
  await wait(3);
  t.eq([m.screen, display(m), m.upgrade[1], m.redstone, m.casing, m.overdrive], [undefined, 0, 7, 1, 1, 1], "a player who leaves closes it, the modules stay in the machine");
  const q = t.player(5, 0, 7);
  const want = { turbo_upgrade: 7, redstone_control_module: 1, advanced_machine_hull: 1, overdrive_module: 1 }, sorted = (o) => Object.fromEntries(Object.entries(o).sort());
  await open(t, q, 5, 0, 5);
  t.ok(m.screen, "open again");
  t.dim.runCommand(`setblock ${t.at(5, 0, 5).x} 100 ${t.at(5, 0, 5).z} air destroy`);
  await wait(5);
  const got = t.drops(5, 0, 5); delete got.electric_macerator;
  for (const k of Object.keys(want)) got[k] = (got[k] ?? 0) + count(q, k);
  t.eq(sorted(got), sorted(want), "every module once");
  t.eq(leftovers(t, q), 0, "no display items");
});

test("explosion while the screen is open", async (t) => {
  const m = t.put(5, 0, 5, "electric_mixer"), p = t.player(5, 0, 7, "Creative");
  m.install("upgrade", NS + "basic_upgrade", 4);
  t.box(5, 0, 5).setItem(0, stack("minecraft:diamond", 9));
  await open(t, p, 5, 0, 5);
  t.ok(m.screen, "open");
  t.dim.createExplosion(t.at(5.5, 1.2, 5.5), 6, { breaksBlocks: true });
  await wait(6);
  t.ok(m.gone, "destroyed");
  t.eq([leftovers(t, p), [...screens].includes(m.screen)], [0, false], "nothing left");
  const got = t.drops(5, 0, 5, 12);
  t.ok((got.basic_upgrade ?? 0) <= 4 && (got["minecraft:diamond"] ?? 0) <= 9, "no copies " + JSON.stringify(got));
});

test("lock editing", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 7), c = t.box(5, 0, 5);
  t.set(5, 1, 5, "minecraft:hopper", { facing_direction: 0 });
  c.setItem(0, stack("minecraft:cobblestone", 20));
  await open(t, p, 5, 0, 5);
  await press(m, "lock");
  t.eq([m.screen.lock, seen(t, m, "lock"), c.getItem(1)?.typeId], [true, "lock_on", NS + "ui_slot"], "edit mode");
  // empty slot, empty pointer: kept empty; again: free
  c.setItem(1, undefined); await wait(2);
  t.eq([m.locks[1], seen(t, m, "frame", 1)], ["", "item_player"], "locked to nothing");
  c.setItem(1, undefined); await wait(2);
  t.eq(m.locks[1], undefined, "free again");
  // empty slot, item on the pointer
  c.setItem(1, stack("minecraft:gravel", 6)); await wait(3);
  t.eq([m.locks[1], count(p, "minecraft:gravel"), m.counts[1], seen(t, m, "ghost", 1), tip(m, "frame", 1).startsWith("§r0")], ["minecraft:gravel", 6, 0, "minecraft:gravel", true], "locked to the item, which comes back");
  // filled slot: the items were lifted (nobody holds them here, so they count as taken)
  c.setItem(0, undefined); await wait(3);
  t.eq([m.locks[0], m.counts[0]], ["minecraft:cobblestone", 0], "locked to its content");
  t.box(5, 1, 5).setItem(0, stack("minecraft:cobblestone", 3));
  await wait(20);
  t.eq(m.counts[0], 0, "hoppers wait");
  await press(m, "lock");
  await wait(20);
  t.eq([m.screen.lock, c.getItem(1), m.counts[0]], [false, undefined, 3], "edit mode off");
  await press(m, "lock", [], { shift: true });
  t.eq([Object.keys(m.locks).length, m.screen.lock], [5, false], "shift click locks all");
  await press(m, "lock", [], { shift: true });
  t.eq([Object.keys(m.locks).length, leftovers(t, p)], [0, 0], "and unlocks all");
  await press(m, "lock");
  m.viewers.clear(); await wait(3);
  t.eq([c.getItem(1), display(m)], [undefined, 0], "closing ends the edit mode");
  void discard;

  const h = t.put(12, 0, 5, "configurable_chest"), q = t.player(12, 0, 7);
  await open(t, q, 12, 0, 5);
  h.lockItem(4, "minecraft:dirt"); h.lockItem(5, "");
  await wait(3);
  t.eq([seen(t, h, "frames", 3), seen(t, h, "frames", 0)], ["frames_6", "none"], "locked slots of the chest");
  await press(h, "lock");
  t.eq([t.box(12, 0, 5).getItem(4)?.typeId, h.counts[4]], ["minecraft:dirt", 0], "edit mode shows what a slot is locked to");
  t.set(12, 0, 5, "minecraft:air"); await wait(3);
  t.eq([t.drops(12, 0, 5), leftovers(t, q)], [{}, 0], "shown items are not dropped");
});

test("two viewers, one screen", async (t) => {
  const m = t.put(5, 0, 5, "centrifuge"), a = t.player(5, 0, 7), b = t.player(6, 0, 7);
  await open(t, a, 5, 0, 5); await open(t, b, 5, 0, 5);
  t.eq(m.viewers.size, 2, "both");
  await press(m, "fluid_auto", [], { shift: true });
  t.eq([m.autoFluids, leftovers(t, a) + leftovers(t, b)], [true, 0], "a click of one of them");
  a.disconnect(); await wait(3);
  t.eq([m.viewers.size, !!m.screen, display(m) > 0], [1, true, true], "stays open for the other");
});

test("nuclear reactor: map, views, scrolling", async (t) => {
  const s = SHAPES.nuclear_reactor[3], top = s.b.filter((c) => c[4] >= 0), map = Object.fromEntries(top.map((c, i) => [c.slice(0, 3).join(), i % 7 === 3 && c[0] !== 0 ? "nuclear_fluid_hatch" : "nuclear_item_hatch"]));
  const [m] = await make(t, "nuclear_reactor", map, { shape: 3, at: [10, 6, 4] });
  t.ok(m.matched, "formed");
  const { x, y, z } = m, at = { x: x - t.o.x, y: y - t.o.y, z: z - t.o.z };
  const inside = (dx, dy, dz) => m.cells.some((c) => c.x === x + dx && c.y === y + dy && c.z === z + dz);
  const [dx, dz] = [[0, -2], [0, 2], [-2, 0], [2, 0]].find(([a, b]) => !inside(a, -1, b) && !inside(a / 2, 0, b / 2) && !inside(a, 0, b) && !inside(a, 1, b));
  t.set(at.x + dx, at.y - 1, at.z + dz, "minecraft:stone");
  const p = t.player(at.x + dx, at.y, at.z + dz);
  await wait(2);
  p.interactWithBlock(m.block.location, dz < 0 ? "North" : dz > 0 ? "South" : dx < 0 ? "West" : "East"); await wait(3);
  t.ok(m.screen, "open");
  const cells = SCREENS.nuclear_reactor.spec.filter((c) => c[0] === "cell"), show = () => cells.map(([, c, r]) => seen(t, m, "cell", c, r)).filter((v) => v !== "none");
  t.eq(show().length, 36, "four rows of nine");
  await press(m, "reactortext"); t.eq([m.screen.row, show().length], [5, 30], "last rows");
  await press(m, "reactortext"); t.eq([m.screen.row, show().length], [0, 30], "first rows");
  const h = m.grid[(m.size - 1 - 5) * m.size + (m.size - 1 - 1)];
  t.ok(h, "hatch in the middle of the first row");
  h.cont.setItem(0, stack("uranium_fuel_rod_quad")); h.scan(); await wait(3);
  t.eq(seen(t, m, "cell", 5, 3), "cell_uranium_fuel_rod_quad", "fuel rod on the map");
  await press(m, "mode");
  t.eq([m.screen.mode, seen(t, m, "mode"), seen(t, m, "neutrons")], [1, "mode_1", "none"], "temperature view");
  h.setTemp(1625); await wait(2);
  const n = m.screen.box.getItem(where(m, "cell", 5, 3)).amount;
  t.ok(n > 5 && n < 18, "colour " + n);
  t.ok(tip(m, "cell", 5, 3).includes("Temperature") && tip(m, "cell", 5, 3).includes("MaxTemp"), tip(m, "cell", 5, 3));
  await press(m, "mode", [], { shift: true }); await press(m, "mode", [], { shift: true });
  t.eq(m.screen.mode, 5, "shift click goes back");
  for (let i = 0; i < 3; i++) await press(m, "mode");
  t.eq([m.screen.mode, seen(t, m, "neutrons")], [2, "neutrons_2"], "neutrons");
  await press(m, "neutrons");
  t.eq(m.screen.kind, 0, "fast ones");
  await press(m, "shape", [0, -1]);
  t.eq([m.shape, m.matched], [2, false], "another shape");
  await wait(3);
  t.ok(tip(m, "reactortext").includes("Shape Invalid"), "not formed");
  await press(m, "mode"); await press(m, "reactortext");
  t.eq(m.screen.mode, 2, "no views without a reactor");
});

test("controller: status lines", async (t) => {
  const m = t.put(5, 0, 5, "coke_oven"), p = t.player(5, 0, 7);
  await open(t, p, 5, 0, 5);
  t.ok(tip(m, "info").startsWith("§r§cShape Invalid"), tip(m, "info"));
  t.eq(Object.values(MACHINES).filter((d) => d.k.startsWith("mb_")).length, all.filter((k) => MACHINES[k].k.startsWith("mb_")).length, "every controller has a screen");
});
