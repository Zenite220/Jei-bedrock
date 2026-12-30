// Router logic, checked on a real server without players.
import { system, world, BlockPermutation } from "@minecraft/server";
import { MR, Y, at, clearItems, dump, inv, items, log, router, runTests, stack, wait } from "./lib.js";
import * as lib from "./lib.js";
import { effectiveRange, registerModule } from "../modules.js";
import { readInput } from "../redstone.js";
import { config } from "../config.js";
import { FACES, OFFSETS } from "../common.js";
import { routers } from "../registry.js";

const ROUTER = `${MR}modular_router`;
const EMITTER = `${MR}modular_router_emitter`;
// What the test modules do: behaviour.get(router key)[slot]
const behaviour = new Map();
for (const n of "abcdefghij") {
  registerModule(`${MR}test_module_${n}`, (item, r, slot) => ({ execute: () => false, ...behaviour.get(r.key)?.[slot] }));
}
const set = (x, z, id, states, y = Y) => { const b = at(x, z, y); b.setPermutation(BlockPermutation.resolve(id, states)); return b; };
async function place(x, z, slots = {}, modules = undefined, state = {}) {
  const b = set(x, z, ROUTER);
  behaviour.set(`minecraft:overworld:${x},${Y},${z}`, modules);
  for (const s in slots) inv(b).setItem(Number(s), slots[s]);
  await wait(2);
  const r = router(b);
  Object.assign(r, state);
  r.invalidate();
  while (r.recompile) await wait(1);
  return { b, r };
}
const counting = (extra = {}) => { const runs = []; return { runs, execute: () => { runs.push(system.currentTick); return true; }, ...extra }; };
const gaps = (runs) => [...new Set(runs.slice(1).map((t, i) => t - runs[i]))];
const mod = (n = "a") => stack(`${MR}test_module_${n}`);
const up = (n, amount = 1) => stack(`${MR}${n}_upgrade`, amount);

runTests([
  { name: "tick rate", parallel: true, run: async (t) => {
    const cases = [[{}, 20], [{ 10: up("speed", 1) }, 18], [{ 10: up("speed", 5) }, 10], [{ 10: up("speed", 9) }, 2]];
    const made = [];
    for (const [i, [slots, rate]] of cases.entries()) {
      const m = counting();
      await place(2 + i * 2, 2, { 1: mod(), ...slots }, { 0: m });
      made.push([m, rate]);
    }
    await wait(90);
    for (const [m, rate] of made) t.eq(`interval ${rate}`, gaps(m.runs), [rate]);
  } },
  { name: "eco mode", parallel: true, run: async (t) => {
    const m = counting({ execute: undefined });
    m.execute = () => { m.runs.push(system.currentTick); return m.busy === true; };
    const { r } = await place(14, 2, { 1: mod() }, { 0: m });
    r.setEcoMode(true);
    await wait(330);
    const g = m.runs.slice(1).map((x, i) => x - m.runs[i]);
    t.eq("slows down to 100 after 100 idle ticks", g.at(-1), 100);
    t.ok("ran every 20 ticks before that", g[0] === 20 && g[1] === 20);
    m.busy = true; m.runs.length = 0;
    await wait(170);
    t.eq("full speed once something happens", m.runs.at(-1) - m.runs.at(-2), 20);
    t.eq("active look", r.block.permutation.getState(`${MR}active`), true);
    m.busy = false;
    await wait(21);
    t.eq("idle look", r.block.permutation.getState(`${MR}active`), false);
  } },
  { name: "redstone modes", parallel: true, run: async (t) => {
    const all = {};
    for (const [i, mode] of ["always", "low", "high", "never", "pulse"].entries()) {
      const m = counting();
      const { r } = await place(18 + i * 3, 2, { 1: mod(), 10: up("speed", 9) }, { 0: m });
      r.setRedstoneMode(mode);
      all[mode] = { m, x: 18 + i * 3 };
    }
    const ran = async (ticks) => {
      for (const k in all) all[k].m.runs.length = 0;
      await wait(ticks);
      return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.m.runs.length > 0]));
    };
    await wait(4);
    t.eq("unpowered", await ran(10), { always: true, low: true, high: false, never: false, pulse: false });
    for (const k in all) set(all[k].x, 3, "minecraft:redstone_block");
    await wait(4);
    t.eq("one run per pulse", all.pulse.m.runs.length, 1);
    t.eq("powered", await ran(10), { always: true, low: false, high: true, never: false, pulse: false });
    for (const k in all) set(all[k].x, 3, "minecraft:air");
    await wait(6);
    all.pulse.m.runs.length = 0;
    for (let i = 0; i < 3; i++) {
      set(all.pulse.x, 3, "minecraft:redstone_block"); await wait(5);
      set(all.pulse.x, 3, "minecraft:air"); await wait(5);
    }
    t.eq("three pulses, three runs", all.pulse.m.runs.length, 3);
  } },
  { name: "pulse limits", parallel: true, run: async (t) => {
    const m = counting();
    const { b, r } = await place(36, 2, { 1: mod() }, { 0: m });
    r.setRedstoneMode("pulse");
    await wait(25);
    m.runs.length = 0;
    set(36, 3, "minecraft:redstone_block"); await wait(4);
    t.eq("active after a pulse", b.permutation.getState(`${MR}active`), true);
    set(36, 3, "minecraft:air"); await wait(4);
    set(36, 3, "minecraft:redstone_block"); await wait(4);
    t.eq("a second pulse within one router tick is ignored", m.runs.length, 1);
    await wait(16);
    t.eq("inactive after one router tick", b.permutation.getState(`${MR}active`), false);
    // The mode is "always", one module only reacts to pulses (Redstone Augment).
    const p = counting({ redstone: "pulse" }), n = counting({ redstone: "high" });
    const o = await place(39, 2, { 1: mod(), 2: mod("b") }, { 0: p, 1: n });
    await wait(45);
    t.eq("no pulse yet", [p.runs.length, n.runs.length], [0, 0]);
    set(39, 3, "minecraft:redstone_block"); await wait(45);
    t.eq("module pulse ran once", p.runs.length, 1);
    t.ok("module high ran more often", n.runs.length >= 3 && o.r.redstonePower === 15);
  } },
  { name: "module order and termination", parallel: true, run: async (t) => {
    const order = [];
    const m = (name, result, termination) => ({ termination, execute: () => { order.push(name); return result; } });
    const run = async (x, a, b, c) => {
      const { r } = await place(x, 2, { 1: mod(), 3: mod("b"), 9: mod("c") }, { 0: a, 2: b, 8: c });
      r.counter = -1000; order.length = 0;
      r.runModules(false);
      return { order: order.join(""), active: r.active };
    };
    t.eq("slot order", await run(43, m("a", false), m("b", true), m("c", false)), { order: "abc", active: true });
    t.eq("stop when it ran", await run(45, m("a", true, "ran"), m("b", true), m("c", true)), { order: "a", active: true });
    t.eq("go on when it did not run", await run(47, m("a", false, "ran"), m("b", false), m("c", false)), { order: "abc", active: false });
    t.eq("stop when it did not run", await run(49, m("a", true, "not_ran"), m("b", false, "not_ran"), m("c", true)), { order: "ab", active: true });
    const bad = { execute: () => { order.push("x"); throw new Error("expected by the test"); } };
    t.eq("one failing module does not stop the rest", await run(51, bad, m("b", true), m("c", true)), { order: "xbc", active: true });
  } },
  { name: "energy", parallel: true, run: async (t) => {
    const m = counting({ energyCost: 300 });
    const { b, r } = await place(54, 2, { 1: mod(), 10: up("energy", 2) }, { 0: m });
    t.eq("capacity and rate", [r.energyCapacity, r.energyRate], [100000, 2000]);
    t.eq("insert is limited by the rate", [r.receiveEnergy(9999), r.energy], [2000, 2000]);
    await wait(1);
    m.runs.length = 0;
    const e0 = r.energy;
    r.runModules(false);
    t.eq("a run costs energy", [m.runs.length, e0 - r.energy], [1, 300]);
    r.energy = 299;
    r.runModules(false);
    t.eq("no run without enough", [m.runs.length, r.energy], [1, 299]);
    r.energy = 90000;
    inv(b).setItem(10, up("energy", 1)); r.invalidate(); await wait(2);
    const spent = 90000 - r.energy - r.excess;
    t.eq("fewer upgrades set the excess aside", [r.energyCapacity, r.energy + r.excess + spent, r.excess >= 39000], [50000, 90000, true]);
    inv(b).setItem(10, up("energy", 2)); r.invalidate(); await wait(2);
    t.eq("and more upgrades bring it back", [r.excess, r.energy > 88000], [0, true]);
    r.setRedstoneMode("never");
    t.eq("no transfer when redstone forbids it", [r.receiveEnergy(100), r.extractEnergy(100)], [0, 0]);
  } },
  { name: "energy item in the buffer", parallel: true, run: async (t) => {
    const { b, r } = await place(57, 2, { 10: up("energy", 1) });
    const battery = stack(`${MR}test_battery`);
    battery.getComponent("minecraft:durability").damage = 500;
    inv(b).setItem(0, battery);
    r.energy = 12345;
    const charge = () => { const i = inv(b).getItem(0); const d = i.getComponent("minecraft:durability"); return 500 - d.damage + 0 * i.amount; };
    await wait(1);
    const c1 = charge();
    await wait(1);
    t.eq("1000 FE per tick", charge() - c1, 10);
    await wait(20);
    t.eq("energy is conserved", [r.energy, charge()], [45, 123]);
    r.energyDirection = "to_router";
    await wait(20);
    t.eq("and back", [r.energy, charge()], [12345, 0]);
    r.energyDirection = "none"; r.energy = 5000;
    await wait(5);
    t.eq("no transfer", [r.energy, charge()], [5000, 0]);
  } },
  { name: "energy script events", parallel: true, run: async (t) => {
    const { r } = await place(60, 2, { 10: up("energy", 1) });
    const got = [];
    const sub = system.afterEvents.scriptEventReceive.subscribe((e) => { if (e.id === "othermod:reply") got.push(JSON.parse(e.message)); });
    const ask = (o) => system.sendScriptEvent(`${MR}energy`, JSON.stringify({ x: 60, y: Y, z: 2, reply: "othermod:reply", ...o }));
    ask({ op: "insert", amount: 700, id: 1 }); ask({ op: "extract", amount: 200, id: 2 }); ask({ op: "query", id: 3 });
    ask({ op: "insert", amount: 400, simulate: true, id: 4 }); ask({ op: "query", x: 61, id: 5 }); ask({ op: "insert", amount: -50, id: 6 });
    await wait(3);
    system.afterEvents.scriptEventReceive.unsubscribe(sub);
    const e = { capacity: 50000 };
    t.eq("answers", got.map((g) => [g.id, g.ok, g.moved, g.energy]), [[1, true, 700, 700], [2, true, 200, 500], [3, true, 0, 500],
      [4, true, 400, 500], [5, false, 0, 0], [6, true, 0, 500]]);
    t.eq("capacity", got[0]?.capacity, e.capacity);
    t.eq("router", r.energy, 500);
  } },
  { name: "fluid allowance and stack size", parallel: true, run: async (t) => {
    const { r } = await place(63, 2, { 10: up("fluid", 35), 11: up("stack", 5), 12: up("speed", 9) });
    t.eq("rate, items", [r.fluidRate, r.itemsPerTick], [400, 32]);
    r.fluidIn = r.fluidOut = 0; r.allocateFluid(3);
    t.eq("3 ticks", [r.fluidAllowance("in"), r.fluidAllowance("out")], [1200, 1200]);
    r.usedFluid(1000, "in");
    t.eq("directions are separate", [r.fluidAllowance("in"), r.fluidAllowance("out")], [200, 1200]);
    r.allocateFluid(100);
    t.eq("at most one second", [r.fluidAllowance("in"), r.fluidAllowance("out")], [8000, 8000]);
    const o = await place(65, 2, { 10: up("fluid", 1), 11: up("stack", 6) });
    t.eq("one upgrade", [o.r.fluidRate, o.r.itemsPerTick], [60, 64]);
  } },
  { name: "sync upgrade", parallel: true, run: async (t) => {
    const list = [];
    for (let i = 0; i < 4; i++) {
      const sync = up("sync"); sync.setDynamicProperty(`${MR}tuning`, i === 3 ? 12 : 5);
      const m = counting();
      await place(68 + i * 2, 2, { 1: mod(), 10: sync }, { 0: m });
      await wait(3 + i);
      list.push(m);
    }
    await wait(65);
    const phase = list.map((m) => m.runs.at(-1) % 20);
    t.ok("same tuning, same tick", phase[0] === phase[1] && phase[1] === phase[2]);
    t.eq("other tuning, 7 ticks later", (phase[3] - phase[0] + 20) % 20, 7);
  } },
  { name: "range", parallel: true, run: async (t) => {
    t.eq("base", effectiveRange(8, 16), 8);
    t.eq("up and down", [effectiveRange(8, 16, 3, 1), effectiveRange(8, 16, 64), effectiveRange(8, 16, 0, 64)], [10, 16, 1]);
  } },
  { name: "mufflers", parallel: true, run: async (t) => {
    const m = counting();
    const { b } = await place(76, 2, { 1: mod(), 10: up("muffler", 3), 11: up("speed", 9) }, { 0: m });
    await wait(8);
    t.eq("three mufflers hide the active look", [m.runs.length > 1, b.permutation.getState(`${MR}active`)], [true, false]);
  } },
  { name: "hoppers", parallel: true, run: async (t) => {
    const { b } = await place(80, 2, { 1: mod(), 10: up("speed") });
    set(80, 2, "minecraft:hopper", { facing_direction: 0 }, Y + 1);
    set(81, 2, "minecraft:hopper", { facing_direction: 4 });
    set(79, 2, "minecraft:hopper", { facing_direction: 2 }); // points elsewhere
    inv(at(80, 2, Y + 1)).setItem(0, stack("dirt", 3)); inv(at(80, 2, Y + 1)).setItem(2, stack("stone", 5));
    inv(at(81, 2)).setItem(4, stack("dirt", 2)); inv(at(79, 2)).setItem(0, stack("dirt", 4));
    await wait(9);
    t.ok("one item at a time", inv(b).getItem(0)?.amount <= 4 && inv(b).getItem(0)?.amount >= 1);
    await wait(40);
    t.eq("only the buffer, only what stacks", dump(inv(b)), { 0: "dirtx5", 1: "test_module_ax1", 10: "speed_upgradex1" });
    t.eq("sources", [dump(inv(at(80, 2, Y + 1))), dump(inv(at(81, 2))), dump(inv(at(79, 2)))], [{ 2: "stonex5" }, {}, { 0: "dirtx4" }]);
    set(80, 2, "minecraft:air", undefined, Y + 1); set(81, 2, "minecraft:air");
    set(80, 2, "minecraft:hopper", { facing_direction: 0 }, Y - 1);
    await wait(50);
    t.eq("emptied from below, nothing else touched", [dump(inv(b)), dump(inv(at(80, 2, Y - 1)))], [{ 1: "test_module_ax1", 10: "speed_upgradex1" }, { 0: "dirtx5" }]);
    // a hopper locked by redstone
    const o = await place(84, 2);
    set(84, 2, "minecraft:hopper", { facing_direction: 0 }, Y + 1);
    set(84, 3, "minecraft:redstone_block", undefined, Y + 1);
    await wait(4);
    inv(at(84, 2, Y + 1)).setItem(0, stack("dirt", 3));
    await wait(20);
    t.eq("locked hopper", dump(inv(o.b)), {});
  } },
  { name: "comparator", parallel: true, run: async (t) => {
    const { b, r } = await place(4, 8, { 1: mod(), 10: up("energy") }, undefined);
    r.energy = 777; r.setRedstoneMode("high");
    set(5, 8, "minecraft:unpowered_comparator", { "minecraft:cardinal_direction": "west" });
    set(6, 8, "minecraft:redstone_wire");
    await wait(10);
    t.eq("variant", b.typeId, EMITTER);
    const read = [];
    for (const n of [0, 1, 5, 32, 63, 64]) {
      inv(b).setItem(0, n ? stack("dirt", n) : undefined);
      await wait(12);
      read.push(at(6, 8).permutation.getState("redstone_signal"));
    }
    t.eq("levels as in Java", read, [0, 1, 2, 8, 14, 15]);
    inv(b).setItem(0, stack("diamond_pickaxe"));
    await wait(12);
    t.eq("an unstackable item is a full slot", at(6, 8).permutation.getState("redstone_signal"), 15);
    set(5, 8, "minecraft:air");
    await wait(10);
    t.eq("back to normal with everything kept", [b.typeId, dump(inv(b)), r.energy, r.redstoneMode, router(b) === r],
      [ROUTER, { 0: "diamond_pickaxex1", 1: "test_module_ax1", 10: "energy_upgradex1" }, 777, "high", true]);
    t.eq("stored in the block", JSON.parse(b.getComponent("minecraft:dynamic_properties").get(`${MR}state`)).energy, 777);
  } },
  { name: "redstone output", parallel: true, run: async (t) => {
    const X = 14, Z = 10;
    let want;
    const m = { onCompiled: (r) => r.allowEmission(), execute: (r) => { want(r); return true; } };
    want = () => {};
    const wires = { north: [X, Z - 1], south: [X, Z + 1], west: [X - 1, Z], east: [X + 1, Z] };
    for (const f in wires) { set(...wires[f], "minecraft:redstone_wire"); }
    const { b, r } = await place(X, Z, { 1: mod(), 10: up("speed", 9), 0: stack("dirt", 7) }, { 0: m });
    const read = async () => { await wait(12); return Object.values(wires).map((w) => at(...w).permutation.getState("redstone_signal")); };
    const first = await read();
    t.eq("nothing at first", [b.typeId, first], [EMITTER, [0, 0, 0, 0]]);
    t.eq("facing", r.facing, "south");
    want = (q) => q.emitRedstone("front", 9);
    t.eq("front", await read(), [0, 9, 0, 0]);
    want = (q) => q.emitRedstone("back", 15);
    t.eq("back", await read(), [15, 0, 0, 0]);
    want = (q) => q.emitRedstone("left", 6);
    t.eq("left of a router facing south is west", await read(), [0, 0, 6, 0]);
    want = (q) => q.emitRedstone("right", 4);
    t.eq("right", await read(), [0, 0, 0, 4]);
    want = (q) => q.emitRedstone(undefined, 11);
    t.eq("all sides", await read(), [11, 11, 11, 11]);
    want = (q) => { q.emitRedstone("front", 15); q.emitRedstone("left", 15); };
    t.eq("two sides", await read(), [0, 15, 15, 0]);
    // strong power goes through a block, weak power does not reach dust behind it
    set(X, Z + 1, "minecraft:stone"); set(X, Z + 2, "minecraft:redstone_wire");
    const behind = async () => { await wait(12); return at(X, Z + 2).permutation.getState("redstone_signal"); };
    want = (q) => q.emitRedstone("front", 13);
    t.eq("weak", await behind(), 0);
    want = (q) => q.emitRedstone("front", 13, true);
    t.eq("strong", await behind(), 13);
    want = () => {};
    t.eq("off again", await behind(), 0);
    inv(b).setItem(1, undefined); r.invalidate();
    await wait(6);
    t.eq("normal block without the module, buffer kept", [b.typeId, dump(inv(b))], [ROUTER, { 0: "dirtx7", 10: "speed_upgradex9" }]);
  } },
  { name: "reading power in both variants", parallel: true, run: async (t) => {
    // Two routers with the same neighbour: the engine answers for one, the script for the other.
    const S = "minecraft:";
    const face = (f) => FACES[f];
    const cases = [];
    const add = (name, f, id, states, before) => cases.push({ name: `${name} ${face(f)}`, f, id: S + id, states, before });
    for (let f = 0; f < 6; f++) {
      add("redstone block", f, "redstone_block");
      add("stone", f, "stone");
      add("observer", f, "observer", { "minecraft:facing_direction": face(f), powered_bit: true });
      add("observer backwards", f, "observer", { "minecraft:facing_direction": face(f ^ 1), powered_bit: true });
      add("target", f, "target");
      if (f === 1) { add("torch", f, "redstone_torch", { torch_facing_direction: "top" }); add("wire above", f, "redstone_wire", {}, "source-east"); }
      if (f >= 2) {
        add("torch behind", f, "redstone_torch", { torch_facing_direction: face(f) }); add("torch on the router", f, "redstone_torch", { torch_facing_direction: face(f ^ 1) });
        add("torch on the floor", f, "redstone_torch", { torch_facing_direction: "top" });
        for (const d of ["north", "south", "east", "west"]) {
          add(`repeater ${d}`, f, "unpowered_repeater", { "minecraft:cardinal_direction": d }, "input");
          add(`comparator ${d}`, f, "unpowered_comparator", { "minecraft:cardinal_direction": d }, "input");
        }
        add("wire into it", f, "redstone_wire", {}, "source-behind");
        add("wire past it", f, "redstone_wire", {}, "source-side");
        add("wire dot", f, "redstone_wire", {}, "source-above");
        add("lever", f, "lever", { lever_direction: "up_north_south", open_bit: true });
        add("button", f, "stone_button", { facing_direction: 1, button_pressed_bit: true });
        add("plate", f, "stone_pressure_plate", { redstone_signal: 15 });
      }
      add("powered stone", f, "stone", undefined, "strong");
      add("dust-powered stone", f, "stone", undefined, "dust");
    }
    // Laid out 7 blocks apart, up in the air so that nothing touches; both variants in the same run.
    const spots = [];
    cases.forEach((c, i) => {
      for (const v of [ROUTER, EMITTER]) spots.push({ c, v, x: 4 + (spots.length % 13) * 7, z: 24 + Math.floor(spots.length / 13) % 10 * 7, y: Y + 3 + Math.floor(spots.length / 130) * 8 });
    });
    for (const [i, s] of spots.entries()) {
      if (i % 40 === 39) await wait(1);
      const { c, x, z, y } = s;
      const o = OFFSETS[c.f], n = { x: x + o.x, y: y + o.y, z: z + o.z };
      const put = (dx, dy, dz, id, states) => D().getBlock({ x: n.x + dx, y: n.y + dy, z: n.z + dz }).setPermutation(BlockPermutation.resolve(S + id, states));
      D().getBlock({ x, y, z }).setPermutation(BlockPermutation.resolve(s.v));
      if (c.f >= 2) put(0, -1, 0, "stone");
      const side = c.f >= 4 ? [0, 0, 1] : [1, 0, 0];
      const under = (a, id) => { if (a[1] === 0) put(a[0], -1, a[2], "stone"); put(...a, id); };
      if (c.before === "source-behind") under([o.x, 0, o.z], "redstone_block");
      if (c.before === "source-side") { under(side, "redstone_block"); under([-side[0], 0, -side[2]], "redstone_wire"); }
      if (c.before === "source-above") put(0, 1, 0, "redstone_block");
      if (c.before === "source-east") put(1, 0, 0, "redstone_block");
      D().getBlock(n).setPermutation(BlockPermutation.resolve(c.id, c.states));
      if (c.before === "input") { const d = OFFSETS[FACES.indexOf(c.states["minecraft:cardinal_direction"])]; const at = [d.x, d.y, d.z]; if (n.x + d.x !== x || n.z + d.z !== z) put(...at, "redstone_block"); }
      if (c.before === "strong") { const p = c.f === 1 ? [0, 1, 0] : c.f === 0 ? [1, 0, 0] : [o.x, 0, o.z];
        if (c.f === 1) { /* a torch under a block powers it strongly; here the router is there, so use a repeater */ }
        const q = c.f < 2 ? [1, 0, 0] : p; put(q[0], -1, q[2], "stone"); put(...q, "unpowered_repeater", { "minecraft:cardinal_direction": q[0] ? (q[0] > 0 ? "east" : "west") : (q[2] > 0 ? "south" : "north") });
        put(q[0] * 2, 0, q[2] * 2, "redstone_block"); }
      if (c.before === "dust") { put(0, 1, 0, c.f === 1 ? "redstone_wire" : "redstone_wire"); put(1, 1, 0, "redstone_block"); }
    }
    // The emitter variant only stays while something needs it, so read right after the signals settle.
    const describe = (s) => `${s.x} ${s.y} ${s.z} ${D().getBlock(s).typeId.slice(29)}: ` + OFFSETS.map((o) => {
      const n = D().getBlock({ x: s.x + o.x, y: s.y + o.y, z: s.z + o.z });
      return n.isAir ? "-" : `${n.typeId.slice(10)}=${n.getRedstonePower()} ${JSON.stringify(n.permutation.getAllStates())}`;
    }).join(" / ");
    let got, wrong;
    for (const ticks of [24]) { // both have to settle first
      await wait(ticks);
      got = {};
      for (const s of spots) {
        const b = D().getBlock({ x: s.x, y: s.y, z: s.z });
        (got[s.c.name] ??= {})[s.v === EMITTER ? "script" : "engine"] = s.v === EMITTER ? readInput(fake(b)) : b.getRedstonePower();
      }
      wrong = Object.entries(got).filter(([, v]) => v.script !== v.engine).map(([k, v]) => `${k}: engine ${v.engine}, script ${v.script}`);
      if (wrong.length) for (const s of spots) if (wrong.some((w) => w.startsWith(s.c.name + ":"))) log("INFO", ticks, wrong.find((w) => w.startsWith(s.c.name + ":")), describe(s));
    }
    t.eq(`${cases.length} neighbours`, wrong, []);
    t.ok("some are powered", Object.values(got).filter((v) => v.engine > 0).length > 40);
  } },
  { name: "contents survive a change of variant", run: async (t) => {
    clearItems();
    const { b, r } = await place(30, 14);
    const full = stack("purple_shulker_box");
    set(33, 14, "minecraft:purple_shulker_box"); inv(at(33, 14)).setItem(5, stack("diamond", 13));
    D().runCommand("setblock 33 100 14 air destroy"); await wait(2);
    const box = items().map((e) => e.getComponent("minecraft:item").itemStack).find((i) => i.typeId === full.typeId);
    t.ok("got a filled shulker box", box);
    clearItems();
    inv(b).setItem(0, box);
    for (let i = 1; i <= 9; i++) { const m = mod("abcdefghi"[i - 1]); m.setDynamicProperty("n", i); m.nameTag = `module ${i}`; inv(b).setItem(i, m); }
    ["energy", "fluid", "speed", "stack", "blast"].forEach((n, i) => inv(b).setItem(10 + i, up(n, i === 4 ? 1 : 5)));
    r.owner = { id: "x", name: "Somebody" }; r.energy = 4321; r.invalidate(); await wait(2);
    const before = dump(inv(b));
    for (let i = 0; i < 20; i++) {
      set(31, 14, i % 2 ? "minecraft:air" : "minecraft:unpowered_comparator", i % 2 ? undefined : { "minecraft:cardinal_direction": "west" });
      await wait(5);
      if (b.typeId !== (i % 2 ? ROUTER : EMITTER)) t.eq(`variant after change ${i}`, b.typeId, i % 2 ? ROUTER : EMITTER);
    }
    t.eq("same items", dump(inv(b)), before);
    t.eq("nothing dropped", items().map((e) => [e.getComponent("minecraft:item").itemStack.typeId, e.location]), []);
    t.eq("item data", [inv(b).getItem(7).getDynamicProperty("n"), inv(b).getItem(7).nameTag], [7, "module 7"]);
    t.eq("router data", [r.energy, r.owner.name, router(b) === r], [4321, "Somebody", true]);
    inv(at(33, 14))?.clearAll();
    const s = inv(b).getItem(0); inv(b).setItem(0, undefined);
    set(33, 14, "minecraft:chest"); inv(at(33, 14)).setItem(0, s);
    const inside = s.getComponent("minecraft:inventory")?.container;
    t.eq("the shulker box is still full", inside ? dump(inside) : "no inventory component", { 5: "diamondx13" });
  } },
  { name: "broken by a command", run: async (t) => {
    clearItems();
    const { b, r } = await place(36, 14, { 0: stack("dirt", 9), 1: mod(), 10: up("speed", 4) });
    r.setRedstoneMode("low");
    D().runCommand("setblock 36 100 14 air destroy"); await wait(3);
    t.eq("one configured router and the buffer, each once", items().map((e) => e.getComponent("minecraft:item").itemStack).map((i) => `${i.typeId.split(":")[1]}x${i.amount}`).sort(),
      ["dirtx9", "modular_router_configuredx1"]);
    t.eq("forgotten", router(b), undefined);
    clearItems();
    await place(36, 14);
    t.eq("a new router there starts fresh", [router(at(36, 14)).redstoneMode, dump(inv(at(36, 14)))], ["always", {}]);
  } },
  { name: "explosions", run: async (t) => {
    clearItems();
    await place(60, 60, { 10: up("blast"), 0: stack("dirt", 3) });
    await place(60, 64, { 0: stack("dirt", 5) });
    D().createExplosion({ x: 60.5, y: Y + 0.5, z: 62.5 }, 5, { breaksBlocks: true });
    await wait(4);
    t.eq("Blast Upgrade", [at(60, 60).typeId, dump(inv(at(60, 60)))], [ROUTER, { 0: "dirtx3", 10: "blast_upgradex1" }]);
    t.eq("without it", at(60, 64).typeId, "minecraft:air");
    clearItems();
  } },
  { name: "config command", run: async (t) => {
    const m = counting();
    await place(40, 14, { 1: mod(), 10: up("energy") }, { 0: m });
    D().runCommand("modularrouters:config baseTickRate 7");
    D().runCommand("modularrouters:config fePerEnergyUpgrade 1234"); await wait(3);
    m.runs.length = 0; await wait(30);
    t.eq("used at once", [gaps(m.runs), router(at(40, 14)).energyCapacity], [[7], 1234]);
    t.eq("stored in the world", JSON.parse(world.getDynamicProperty(`${MR}config`)), { baseTickRate: 7, fePerEnergyUpgrade: 1234 });
    let bad; try { bad = D().runCommand("modularrouters:config baseTickRate 0").successCount; } catch { bad = 0; }
    D().runCommand("modularrouters:config_text blockBreakXPDrops false"); D().runCommand('modularrouters:config_text dimensionBlacklist "nether,the_end"'); await wait(2);
    t.eq("switches and lists", [config.blockBreakXPDrops, config.dimensionBlacklist], [false, ["minecraft:nether", "minecraft:the_end"]]);
    D().runCommand("modularrouters:config_text blockBreakXPDrops true"); D().runCommand("modularrouters:config_text dimensionBlacklist none"); await wait(2);
    t.eq("0 is refused", [bad, config.baseTickRate], [0, 7]);
    D().runCommand("modularrouters:config baseTickRate 20"); D().runCommand("modularrouters:config fePerEnergyUpgrade 50000"); await wait(2);
    t.eq("defaults are not stored", world.getDynamicProperty(`${MR}config`), "{}");
  } },
  { name: "many routers", run: async (t) => {
    const before = routers.size;
    for (let i = 0; i < 200; i++) await (i % 20 === 19 ? wait(1) : 0, set(2 + i % 20 * 2, 60 + Math.floor(i / 20) * 3, ROUTER, undefined, Y + 7));
    await wait(5);
    let spent = 0, n = 0;
    const sample = [...routers.values()].slice(-200);
    for (let k = 0; k < 10; k++) { const s = Date.now(); for (const r of sample) { r.tick(r.block); n++; } spent += Date.now() - s; await wait(1); }
    t.ok("all of them tick", routers.size >= before + 200);
    log("INFO", `${(spent / n * 1000).toFixed(0)} microseconds per idle router and tick (${n} samples)`);
    t.ok("cheap enough", spent / n < 0.15);
  } },
]);
function D() { return lib.D; }
/** Lets the script read the neighbours of a block that the router has already changed back. */
const fake = (b) => ({ typeId: EMITTER, dimension: b.dimension, location: b.location });
