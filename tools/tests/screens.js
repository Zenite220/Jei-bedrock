// The machine screens: what the display slots hold, clicks, modules, lock editing, and that nothing of them gets out.
// A click drops a display item, a shift or right click takes it to the pointer. A simulated player has no pointer, so the tests lend it one.
import { test, wait, stack, count, layout } from "./kit.js";
import { MACHINES } from "../data/machines.js";
import { SCREENS } from "../data/screens.js";
import { make } from "./structure.js";
import { SHAPES } from "../data/shapes.js";
import { screens, openScreen, closeScreen } from "../ui/screen.js";
import { isShown } from "../core/util.js";
import { containerOf } from "../player/containers.js";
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
/** A viewer with a pointer that holds `item`, and optionally an input mode. */
function lend(m, item, mode) {
  const [id, p] = [...m.viewers][0], pointer = { item, clear() { pointer.item = undefined; } };
  m.viewers.set(id, new Proxy(p, { get(o, k) {
    if (k === "getComponent") return (n) => (n === "minecraft:cursor_inventory" ? pointer : o.getComponent(n));
    if (k === "inputInfo" && mode) return { lastInputModeUsed: mode };
    const v = o[k];
    return typeof v === "function" ? v.bind(o) : v;
  } }));
  return () => { if (m.viewers.has(id)) m.viewers.set(id, p); return pointer; };
}
/** Clicks a display item; `put` lies on the pointer, `shift` takes the item with the pointer. */
async function press(m, kind, args = [], { put, shift, one: single } = {}) {
  const i = where(m, kind, ...args), box = m.screen.box;
  const done = shift ? lend(m, box.getItem(i)) : undefined;
  const p = [...m.viewers.values()][0], one = box.getItem(i);
  if (single) { const rest = one.clone(); rest.amount--; box.setItem(i, rest); one.amount = 1; } else box.setItem(i, put);
  if (!shift && !put) p.dimension.spawnItem(one, p.getHeadLocation());
  await wait(3);
  if (done?.().item) throw new Error("the button's item stays on the pointer");
}
/** From now on for some ticks the item counts as coming from the pointer, not from a shift click. */
const pointer = (m, id) => m.screen.held.set(id.includes(":") ? id : NS + id, 1e12);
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
    for (let i = d.n + d.mod.length; i < c.size; i++) if (d.spec[i - d.n - d.mod.length][0] !== "inbox") t.ok(c.getItem(i), `${id}: slot ${i} (${d.spec[i - d.n - d.mod.length]}) shows nothing`);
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
  t.ok(/^§r\d+ \/ 32000 BE/.test(tip(m, "energy")), "energy tooltip " + tip(m, "energy"));
  m.eu = m.capacity();
  await wait(30);
  t.ok(/^macerate_[1-9]/.test(seen(t, m, "progress", "macerate", 0)), "progress " + seen(t, m, "progress", "macerate", 0));
  t.ok(tip(m, "efficiency").includes("EfficiencyEu"), "overclock tooltip");
  t.eq(seen(t, m, "efficiency"), `bar_${Math.min(100, Math.floor((m.crafter.eff / m.crafter.maxEff) * 100))}`, "overclock bar");
  t.eq([seen(t, m, "problem"), seen(t, m, "lock"), seen(t, m, "item_auto")], ["none", "lock_off", "item_autox_off"], "buttons");
  // the machine keeps its real slots while the screen is open
  m.setSlot(1, "minecraft:gravel", 3);
  await wait(4);
  t.eq([m.counts[1], display(m)], [3, SCREENS.electric_macerator.spec.length - 1], "output stays");
  const s = m.screen;
  m.viewers.clear();
  await wait(3);
  t.eq([display(m), m.screen, screens.has(s), m.counts[1]], [0, undefined, false, 3], "closed");
});

test("buttons: automatic output, shapes; a click never leaves an item", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 7);
  await open(t, p, 5, 0, 5);
  await press(m, "item_auto");
  t.eq([m.autoItems, seen(t, m, "item_auto"), m.block.permutation.getState("mi:item_auto")], [true, "item_autox_on", true], "on");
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
  t.eq([0, 1, 2].map((k) => seen(t, l, "shapename", k)), ["text_large_tank_0_1", "text_large_tank_1_1", "text_large_tank_2_2"], "names in the player's language");
  t.ok(tip(l, "volume").includes("6400.0 B"), "texts " + tip(l, "volume"));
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
  t.eq(/^bar_(49|50)$/.test(seen(t, m, "temperature")), true, "temperature bar");
});

test("lock mode on tanks", async (t) => {
  const m = t.put(5, 0, 5, "chemical_reactor"), p = t.player(5, 0, 7);
  await open(t, p, 5, 0, 5);
  m.fluids[0].f = "minecraft:water"; m.fluids[0].a = 500; m.fluidChanged();
  await press(m, "lock"); await press(m, "fluidframe", [0]);
  t.eq([m.fluidLocks[0], seen(t, m, "fluidframe", 0)], ["minecraft:water", "fluid_player"], "locked with one tap");
  await press(m, "fluidframe", [0]);
  t.eq(m.fluidLocks[0], undefined, "unlocked");
});

test("side panel: modules go in and out, no copies when the block breaks", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 7), at = (k) => SCREENS.electric_macerator.n + SCREENS.electric_macerator.mod.indexOf(k);
  m.install("upgrade", NS + "basic_upgrade", 3);
  await open(t, p, 5, 0, 5);
  const c = m.screen.box;
  t.eq([c.getItem(at("upgrade")).typeId, c.getItem(at("upgrade")).amount], [NS + "basic_upgrade", 3], "installed upgrades lie there");
  pointer(m, "turbo_upgrade"); pointer(m, "minecraft:dirt");
  c.setItem(at("upgrade"), stack("turbo_upgrade", 10));
  await wait(2);
  t.eq(m.upgrade, [NS + "turbo_upgrade", 10], "swapped");
  c.setItem(at("upgrade"), undefined);
  await wait(2);
  t.eq(m.upgrade, null, "taken out");
  pointer(m, "redstone_control_module"); pointer(m, "advanced_machine_hull"); pointer(m, "turbo_upgrade");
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
  c.setItem(1, undefined); await wait(2);
  c.setItem(1, stack("minecraft:dirt", 6)); await wait(3);
  t.eq([m.locks[1], count(p, "minecraft:dirt")], ["minecraft:dirt", 6], "from locked to nothing to locked to an item");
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
  t.ok(m.counts[0] > 0 && m.screen.lock, "hoppers go on meanwhile");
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

  // touch: two taps on a filled slot send its items to the inventory; they come back and the slot is locked
  const n = t.put(5, 0, 1, "electric_macerator"), r = t.player(5, 0, 3), nc = t.box(5, 0, 1), rc = r.getComponent("minecraft:inventory").container;
  nc.setItem(0, stack("minecraft:andesite", 20));
  await open(t, r, 5, 0, 1);
  t.eq(n.counts[0] > 10, true, "filled");
  await press(n, "lock");
  let done = lend(n, undefined, "Touch"), had = n.counts[0];
  nc.setItem(0, undefined); rc.addItem(stack("minecraft:andesite", had)); await wait(3); done();
  t.eq([n.locks[0], n.counts[0], count(r, "minecraft:andesite")], ["minecraft:andesite", had, 0], "touch: locked, nothing moved");
  done = lend(n, undefined, "KeyboardAndMouse");
  nc.setItem(0, undefined); rc.addItem(stack("minecraft:andesite", had)); await wait(3); done();
  t.eq([n.locks[0], n.counts[0], count(r, "minecraft:andesite")], ["", 0, had], "shift click: moved out, slot kept empty");
  for (let i = 0; i < rc.size; i++) if (!rc.getItem(i)) rc.setItem(i, stack("minecraft:dirt"));
  // one tap on what lies over the slots in edit mode
  n.lockItem(0, undefined); nc.setItem(0, stack("minecraft:andesite", 9)); await wait(3);
  await wait(30);
  const marked = (...a) => (n.screen.box.getItem(where(n, ...a)).nameTag ?? "").includes("§8§8");
  t.eq([marked("frame", 0), marked("frame", 2)], [n.counts[0] > 0 || n.locks[0] !== undefined, false], "buttons only over slots with something to toggle");
  n.lockItem(2, ""); await wait(3);
  t.ok(marked("frame", 2), "a locked one has it");
  await press(n, "frame", [2]);
  t.eq([n.locks[2], marked("frame", 2)], [undefined, false], "one tap unlocks, also with a full inventory");
  n.setSlot(3, "minecraft:gravel", 4); await wait(3);
  await press(n, "frame", [3]);
  t.eq([n.locks[3], n.counts[3]], ["minecraft:gravel", 4], "one tap locks to the content");
  await press(n, "lock"); await wait(2);
  t.ok(!marked("frame", 3), "gone with the edit mode");
  await press(n, "frame", [3]);
  t.eq(n.locks[3], "minecraft:gravel", "and does nothing then");

  const h = t.put(12, 0, 5, "configurable_chest"), q = t.player(12, 0, 7);
  await open(t, q, 12, 0, 5);
  h.lockItem(4, "minecraft:dirt"); h.lockItem(5, "");
  await wait(3);
  t.eq([seen(t, h, "frames", 3), seen(t, h, "frames", 0)], ["frames_6", "none"], "locked slots of the chest");
  await press(h, "lock");
  t.eq([t.box(12, 0, 5).getItem(4)?.typeId, h.counts[4]], ["minecraft:dirt", 0], "edit mode shows what a slot is locked to");
  await press(h, "lock");
  t.eq([t.box(12, 0, 5).getItem(4)?.typeId, h.counts[4]], ["minecraft:dirt", 0], "and so does the normal mode");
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

test("nuclear reactor: map, views, halves of the largest one", async (t) => {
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
  const hatches = () => show().filter((v) => !v.startsWith("page")).length;
  t.eq([hatches(), seen(t, m, "cell", 5, 8), seen(t, m, "cell", 5, 2)], [30, "page_down", "none"], "upper half: rows of 5, 7, 9 and 9");
  await press(m, "cell", [5, 8]); t.eq([m.screen.low, hatches(), seen(t, m, "cell", 5, 2), seen(t, m, "cell", 5, 8)], [true, 39, "page_up", "cell_item"], "lower half: rows of 9, 9, 9, 7 and 5");
  await press(m, "cell", [5, 5]); t.ok(m.screen.low, "a hatch is no button");
  await press(m, "cell", [5, 2]); t.eq([m.screen.low, hatches()], [false, 30], "back");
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
  await press(m, "shapes", [0], { one: true });
  t.eq([m.shape, m.matched], [2, false], "another shape");
  await wait(3);
  t.eq(seen(t, m, "reactortext"), "text_broken", "not formed");
  await press(m, "mode"); await press(m, "reactortext");
  t.eq(m.screen.mode, 2, "no views without a reactor");
});

test("controller: status lines", async (t) => {
  const m = t.put(5, 0, 5, "coke_oven"), p = t.player(5, 0, 7);
  await open(t, p, 5, 0, 5);
  t.eq(seen(t, m, "info"), "text_invalid", "red text, in the player's language");
  t.eq(Object.values(MACHINES).filter((d) => d.k.startsWith("mb_")).length, all.filter((k) => MACHINES[k].k.startsWith("mb_")).length, "every controller has a screen");
});

test("tanks take and fill every item that holds fluid", async (t) => {
  const m = t.put(5, 0, 5, "bronze_boiler"), p = t.player(5, 0, 7);
  await open(t, p, 5, 0, 5);
  const bag = p.getComponent("minecraft:inventory").container, find = (id) => { for (let i = 0; i < bag.size; i++) if (bag.getItem(i)?.typeId === NS + id) return bag.getItem(i); return undefined; };
  const [n, filled] = containerOf(stack("bronze_tank")).fill("minecraft:water", 3500);
  t.eq([n, containerOf(filled).fluid, containerOf(filled).amount], [3500, "minecraft:water", 3500], "a filled tank as an item");
  await press(m, "fluid", [0], { put: filled });
  t.eq([m.fluids[0].a, containerOf(find("bronze_tank")).amount, count(p, "bronze_tank")], [3500, 0, 1], "emptied completely");
  await press(m, "fluid", [0], { put: stack("bronze_tank", 3) });
  t.eq([m.fluids[0].a, count(p, "bronze_tank")], [0, 4], "one of three filled, none lost");
  t.ok(bag.getItem(0) && [...Array(bag.size).keys()].some((i) => { const s = bag.getItem(i); return s?.typeId === NS + "bronze_tank" && containerOf(s).amount === 3500; }), "with everything that was in the machine");
  const d = t.put(12, 0, 5, "lv_diesel_generator"), q = t.player(12, 0, 7);
  await open(t, q, 12, 0, 5);
  d.fluids[0].f = NS + "diesel"; d.fluids[0].a = 5000;
  await press(d, "fluid", [0], { put: stack("diesel_mining_drill") });
  const tool = [...Array(36).keys()].map((i) => q.getComponent("minecraft:inventory").container.getItem(i)).find((s) => s?.typeId.startsWith(NS + "diesel_mining_drill"));
  t.eq([containerOf(tool).fluid, containerOf(tool).amount], [NS + "diesel", 4000], "tool filled");
  t.ok(d.fluids[0].a <= 1000, "from the tank " + d.fluids[0].a);
  await press(d, "fluid", [0], { put: stack("creative_tank") });
  t.eq(count(q, "creative_tank"), 1, "an empty creative tank changes nothing");
});

test("shift clicks are sorted in as in Java", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 7), c = t.box(5, 0, 5), mod = SCREENS.electric_macerator, at = (k) => mod.n + mod.mod.indexOf(k);
  await open(t, p, 5, 0, 5);
  c.setItem(1, stack("minecraft:cobblestone", 10)); await wait(4);                 // the engine takes the first free slot, here an output
  t.eq([m.types[0], m.counts[0], m.counts[1]], ["minecraft:cobblestone", 10, 0], "into the input");
  c.setItem(where(m, "inbox"), stack("minecraft:cobblestone", 60)); await wait(4);
  t.eq([m.counts[0], count(p, "minecraft:cobblestone"), c.getItem(where(m, "inbox"))], [64, 6, undefined], "merged, the rest comes back");
  c.setItem(at("redstone"), stack("turbo_upgrade", 9)); await wait(4);
  t.eq([m.redstone, m.upgrade], [0, [NS + "turbo_upgrade", 9]], "modules find their slot once the input is full");
  c.setItem(where(m, "inbox"), stack("turbo_upgrade", 60)); await wait(4);
  t.eq([m.upgrade[1], count(p, "turbo_upgrade")], [64, 5], "up to the limit");
  pointer(m, "minecraft:gravel");
  c.setItem(1, stack("minecraft:gravel", 2)); await wait(4);
  t.eq([m.counts[1], count(p, "minecraft:gravel")], [0, 2], "an output takes nothing from the pointer");
  t.eq(leftovers(t, p), 0, "nothing shown got out");

  const b = t.put(12, 0, 5, "bronze_boiler"), q = t.player(12, 0, 7);
  await open(t, q, 12, 0, 5);
  t.box(12, 0, 5).setItem(0, stack("minecraft:water_bucket")); await wait(4);
  t.eq([b.fluids[0].a, count(q, "minecraft:bucket"), b.counts[0]], [1000, 1, 0], "a filled bucket goes into the tank");
  t.box(12, 0, 5).setItem(0, stack("minecraft:bucket")); await wait(4);
  t.eq([b.fluids[0].a, b.counts[0] + count(q, "minecraft:bucket")], [1000, 2], "an empty one does not fill up");
});

test("configurable chest: locked items stay visible, pipes and players use the slots", async (t) => {
  const m = t.put(5, 0, 5, "configurable_chest"), p = t.player(5, 0, 7), c = t.box(5, 0, 5);
  for (let i = 0; i < 27; i++) m.lockItem(i, i < 9 ? "minecraft:dirt" : "minecraft:stone");
  await open(t, p, 5, 0, 5);
  await wait(3);
  t.eq([c.getItem(0)?.typeId, c.getItem(26)?.typeId, m.counts.reduce((a, b) => a + b, 0)], ["minecraft:dirt", "minecraft:stone", 0], "pictures, not contents");
  t.ok(isShown(c.getItem(0)), "marked");
  t.eq([m.screen.box.getItem(where(m, "frames", 0)).amount, m.screen.box.getItem(where(m, "frames", 0)).typeId], [8, NS + "ui_frames_7"], "three zeros, three frames");
  t.eq([m.itemHandler().ext().map((i) => m.itemHandler().c.getItem(i)).filter(Boolean).length], [0], "pipes see empty slots");
  c.setItem(3, undefined); await wait(3);
  t.ok(isShown(c.getItem(3)), "a taken picture comes back");
  c.setItem(where(m, "inbox"), stack("minecraft:dirt", 64)); await wait(3);
  t.eq([m.types[0], m.counts[0], isShown(c.getItem(0))], ["minecraft:dirt", 64, false], "shift click into a locked slot");
  pointer(m, "minecraft:dirt");
  c.setItem(1, stack("minecraft:dirt", 5)); await wait(4);
  t.eq([m.counts[1], c.getItem(1).amount], [5, 5], "put onto a picture");
  c.setItem(10, stack("minecraft:dirt", 5)); await wait(4);
  t.eq([m.counts[10], count(p, "minecraft:dirt"), isShown(c.getItem(10))], [0, 5, true], "the wrong item comes back");
  t.set(5, 1, 5, "minecraft:hopper", { facing_direction: 0 });
  t.box(5, 1, 5).setItem(0, stack("minecraft:stone", 3));
  await wait(40);
  t.eq([m.types[9], m.counts[9], isShown(c.getItem(9))], ["minecraft:stone", 3, false], "a hopper fills a locked slot while the screen is open");
  t.set(5, 1, 5, "minecraft:air");
  c.setItem(0, undefined); await wait(4);
  t.eq([m.counts[0], isShown(c.getItem(0))], [0, true], "an emptied slot shows its lock again");
  m.lockItem(26, undefined); await wait(3);
  t.eq(c.getItem(26), undefined, "unlocked");
  await press(m, "lock"); await press(m, "lock");
  t.eq([m.counts[1], m.counts[9], isShown(c.getItem(2)), c.getItem(26)], [5, 3, true, undefined], "edit mode on and off");
  m.viewers.clear(); await wait(3);
  let left = 0; for (let i = 0; i < c.size; i++) if (c.getItem(i)) left++;
  t.eq([left, leftovers(t, p)], [2, 0], "only real items remain");
  // what a server stop left behind
  c.setItem(20, (() => { const s = stack("minecraft:stone"); s.setLore(["§m§i§r"]); return s; })());
  m.cont = undefined; m.rebind(); m.scan();
  t.eq([c.getItem(20), m.counts[20], m.counts[1]], [undefined, 0, 5], "cleaned up when loaded");
});

test("large tank hatch opens the screen of its tank", async (t) => {
  const alone = t.put(20, 0, 5, "large_tank_hatch"), q = t.player(20, 0, 7);
  q.setItem(stack("minecraft:stick"), 0, true);
  await wait(1); q.useItemInSlotOnBlock(0, t.at(20, 0, 5), "South"); await wait(3);       // interactWithBlock skips the event the game sends
  t.eq([alone.viewers.size, !!alone.screen], [0, false], "without a tank it stays closed");
  alone.viewers.set(q.id, q); openScreen(alone); await wait(2);
  t.eq([seen(t, alone, "volume"), seen(t, alone, "shape", 0, 1)], ["text_alone", "none"], "and if the engine opens it all the same, it says why it is empty");
  await press(alone, "shape", [0, 1]);
  alone.viewers.clear(); await wait(2);
  const [m, inst] = await make(t, "large_tank", { "1,-1,0": "large_tank_hatch" }, { at: [8, 1, 5] });
  t.ok(m.matched, "formed");
  t.ok(inst.ctrl === m, "linked");
  inst.viewers.set(q.id, q); openScreen(inst); await wait(2);
  t.ok(inst.screen, "screen");
  t.ok(seen(t, inst, "shapename", 0) === "text_large_tank_0_0" && tip(inst, "volume").includes(" B"), seen(t, inst, "shapename", 0) + tip(inst, "volume"));
  await press(inst, "shape", [0, 1]);
  t.eq([m.shape, seen(t, inst, "shapename", 0)], [25, "text_large_tank_0_1"], "its buttons work on the tank");
  discard(m); await wait(3);
  t.eq(seen(t, inst, "shapename", 0), "none", "tank gone");
  inst.viewers.clear(); closeScreen(inst); await wait(3);
  t.eq(display(inst), 0, "closed");
});
