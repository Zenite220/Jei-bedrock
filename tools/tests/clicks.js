// Tester 5: ends of a screen, items counted exactly, same-tick clicks, the "+" of every recipe, details form, bookmarks, stolen pictures.
import { system, world } from "@minecraft/server";
import { test, wait, stack, count, layout, openMachine, view, shut, live, log, formOf, flat } from "./kit.js";
import { hostAt, hostFor, GUI } from "../ui/host.js";
import { SCREENS } from "../data/screens.js";
import { MACHINES } from "../data/machines.js";
import { B, O, LAYS, ITEMS } from "../data/jei.js";
import { FLUIDS } from "../data/fluids.js";
import { RECIPES } from "../data/recipes.js";
import { isShown, inventoryOf, maxStack } from "../core/util.js";
import { categoriesOf, recipesOf, transfer, plan, savedOf, forget, keyOf, slotOf } from "../ui/jei.js";
import { machineForm } from "../ui/forms.js";
import { moduleStack } from "../player/modules.js";
import { P_IN, P_OUT } from "../machines/machine.js";

const NS = "modern_industrialization:", C = "minecraft:cobblestone", G = "minecraft:gravel", D = "minecraft:dirt";
layout.W = 24; layout.COLS = 4;
const bag = (p) => inventoryOf(p);
const empty = (p) => bag(p).clearAll();
const inside = (box, id) => { let n = 0; for (let i = 0; i < box.size; i++) { const s = box.getItem(i); if (s && !isShown(s) && (!id || s.typeId === id)) n += s.amount; } return n; };
const ents = (t, r = 14) => t.dim.getEntities({ type: "minecraft:item", location: t.at(8, 0, 6), maxDistance: r }).map((e) => e.getComponent("minecraft:item").itemStack);
const lying = (t, id) => ents(t).filter((s) => !isShown(s) && s.typeId === id).reduce((a, s) => a + s.amount, 0);
const pics = (t, ...ps) => ents(t).filter(isShown).length + ps.reduce((a, p) => { let n = 0; for (let i = 0; i < bag(p).size; i++) { const s = bag(p).getItem(i); if (s && isShown(s)) n++; } return a + n; }, 0);
const where = (m, kind) => { const d = SCREENS[m.id.slice(NS.length)]; return d.n + d.mod.length + d.spec.findIndex((s) => s[0] === kind); };
const at = (m, i) => slotOf(SCREENS[m.id.slice(NS.length)], i);
const modAt = (m, k) => { const d = SCREENS[m.id.slice(NS.length)]; return d.n + d.mod.indexOf(k); };
/** Everything of a kind: in the machine or its block, on the floor, with the players. */
const sum = (t, m, id, ...ps) => lying(t, id) + ps.reduce((a, p) => a + (p.isValid ? count(p, id) : 0), 0) + (m.gone ? 0 : (m.home?.isValid ? inside(m.home, id) : 0) + inside(m.cont, id));
const pointer = (m, id) => m.screen.held.set(id, 1e12);

// ---------------------------------------------------------------- every machine keeps what it has
const ids = Object.keys(SCREENS).filter((i) => i !== "large_tank_hatch" && MACHINES[i].it.length);
for (const how of ["closed", "broken"]) test(`every machine with full slots, ${how}`, async (t) => {
  const p = t.player(5, 0, 9); empty(p); const bad = [];
  for (const id of ids) {
    const m = t.put(5, 0, 5, id); await wait(1);
    for (let i = 0; i < m.n; i++) m.setSlot(i, C, 1 + (i % 9));
    if (m.d.up) m.install("upgrade", NS + "basic_upgrade", 5);
    if (m.d.cas) m.install("casing", NS + "advanced_machine_hull", 1);
    const all = m.counts.reduce((a, b) => a + b, 0), counts = m.counts.join();
    hostFor(m, p).opened(p); hostAt(m).screen.jei.all(); await wait(3);
    const mid = [inside(m.cont, C), inside(m.home, C)].join();
    if (mid !== `${all},0`) bad.push(`${id} open ${mid} of ${all}`);
    if (how === "closed") {
      hostAt(m).closed(p.id); await wait(1);
      const got = sum(t, m, C, p); if (got !== all) bad.push(`${id}: ${got} of ${all}`);
      if (m.counts.join() !== counts) bad.push(`${id}: ${counts} -> ${m.counts}`);
      t.block(5, 0, 5).setType("minecraft:air"); await wait(3);
    } else { t.block(5, 0, 5).setType("minecraft:air"); await wait(4); }
    const n = lying(t, C) + count(p, C), u = lying(t, NS + "basic_upgrade"), h = lying(t, NS + "advanced_machine_hull");
    if (n !== all || (m.d.up && u !== 5) || (m.d.cas && h !== 1) || pics(t, p)) bad.push(`${id} on the floor ${n} of ${all}, ${u} upgrades, ${h} hulls, ${pics(t, p)} pictures`);
    t.dim.getEntities({ type: "minecraft:item", location: t.at(5, 0, 5), maxDistance: 9 }).forEach((e) => e.remove()); empty(p);
  }
  t.eq(bad, [], `${ids.length} machines`); t.ok(ids.length > 40, "machines " + ids.length);
  t.checks += ids.length * 3;
});

// ---------------------------------------------------------------- ends
const start = async (t, real = true, x = 5, mode = "Survival") => {
  const m = t.put(x, 0, 5, "assembler"), p = t.player(x, 0, 7, mode);
  m.install("upgrade", NS + "basic_upgrade", 3); m.setSlot(0, C, 30); m.setSlot(2, G, 7); await wait(4); empty(p);
  if (real) await openMachine(p, m); else await view(p, m);
  t.eq([m.viewers.size, inside(m.cont, C)], [1, 30], "open");
  m.screen.jei.all(); await wait(2);
  return [m, p];
};
const exact = (t, m, what, ...ps) => t.eq([sum(t, m, C, ...ps), sum(t, m, G, ...ps), (m.gone ? 0 : m.upgrade?.[1] ?? 0) + lying(t, NS + "basic_upgrade") + ps.reduce((a, p) => a + (p.isValid ? count(p, NS + "basic_upgrade") : 0), 0), pics(t, ...ps.filter((p) => p.isValid))], [30, 7, 3, 0], what);
test("the player dies with the screen open", async (t) => {
  const [m, p] = await start(t); p.kill(); await wait(30);
  log("INFO dead: viewers", m.viewers.size, "home", !!m.home);
  exact(t, m, "after death", p);
  try { p.respawn(); } catch { /**/ } await wait(20); exact(t, m, "after respawn", p);
  if (hostAt(m)?.open) log("INFO the screen stays open for a dead player");
});
test("the player goes to the nether with the screen open", async (t) => {
  const [m, p] = await start(t); p.teleport({ x: 5, y: 100, z: 5 }, { dimension: world.getDimension("nether") }); await wait(40);
  t.eq([m.viewers.size, m.home, m.screen], [0, undefined, undefined], "closed"); exact(t, m, "once", p);
  t.eq([m.counts[0], m.counts[2]], [30, 7], "in the machine");
});
test("the player walks away", async (t) => {
  const [m, p] = await start(t); p.teleport(t.at(5, 0, 19)); await wait(60);
  log("INFO 14 blocks away: viewers", m.viewers.size, "home", !!m.home, "entity", !!hostAt(m)); exact(t, m, "once", p);
});
test("two players, one breaks the machine, the other leaves in the same tick", async (t) => {
  const [m, p] = await start(t), q = t.player(7, 0, 7); await wait(1); empty(q); hostFor(m, q).opened(q); await wait(2); t.eq(m.viewers.size, 2, "both");
  q.disconnect(); t.players.pop(); m.block.setType("minecraft:air"); await wait(8); t.ok(m.gone, "gone"); exact(t, m, "once", p);
});
for (const open of [true, false]) test(`a piston pushes the machine, screen ${open ? "open" : "closed"}`, async (t) => {
  const [m, p] = await start(t); if (!open) await shut(m);
  t.set(4, 0, 5, "minecraft:piston", { facing_direction: 4 }); t.set(3, 0, 5, "minecraft:redstone_block"); await wait(20);
  log("INFO piston", t.block(4, 0, 5).typeId, t.block(5, 0, 5).typeId, t.block(6, 0, 5).typeId);
  t.eq([t.block(5, 0, 5).typeId, m.gone], [NS + "assembler", false], "stays"); exact(t, m, "once", p);
});
for (const open of [true, false]) test(`an explosion, screen ${open ? "open" : "closed"}`, async (t) => {
  for (let x = -1; x < 21; x++) for (let z = -1; z < 21; z++) t.set(x, -1, z, "minecraft:bedrock");
  const [m, p] = await start(t, false, 5, "Creative"); if (!open) await shut(m);
  t.dim.createExplosion(t.at(5.5, 2, 5.5), 4, { breaksBlocks: true }); await wait(8);
  t.ok(m.gone, "destroyed"); exact(t, m, "everything once", p);
});

// ---------------------------------------------------------------- clicks that come in quickly
for (const gap of [0, 1, 2]) test(`one item placed, another shift-clicked ${gap} ticks later`, async (t) => {
  const lost = [];
  for (let k = 0; k < 6; k++) {
    const m = t.put(5, 0, 5, "assembler"), p = k ? t.players[0] : t.player(5, 0, 8); empty(p); await wait(k % 2 + 1); await view(p, m); await wait(k % 2);
    pointer(m, C); m.cont.setItem(0, stack(C, 10)); if (gap) await wait(gap);
    if (m.cont.getItem(1)) lost.push("slot 1 is busy"); m.cont.setItem(1, stack(G, 6)); await wait(6);
    const got = [sum(t, m, C, p), sum(t, m, G, p)]; if (got.join() !== "10,6") lost.push(`run ${k}: cobblestone ${got[0]} of 10, gravel ${got[1]} of 6`);
    await shut(m); t.block(5, 0, 5).setType("minecraft:air"); await wait(3);
    t.dim.getEntities({ type: "minecraft:item", location: t.at(5, 0, 5), maxDistance: 9 }).forEach((e) => e.remove());
  }
  t.eq(lost, [], "nothing lost");
});
test("two shift clicks in one tick, also of the same item", async (t) => {
  const [m, p] = await start(t, false); m.cont.setItem(1, stack(D, 40)); m.cont.setItem(3, stack(D, 40)); m.cont.setItem(4, stack("minecraft:sand", 9)); await wait(6);
  t.eq([sum(t, m, D, p), sum(t, m, "minecraft:sand", p)], [80, 9], "nothing lost"); exact(t, m, "the rest", p);
});
for (const gap of [0, 1, 2, 3, 4]) test(`+ pressed ${gap} ticks after an item was put in by hand`, async (t) => {
  const bad = [];
  for (let k = 0; k < 6; k++) {
    const m = t.put(5, 0, 5, "assembler"), p = k ? t.players[0] : t.player(5, 0, 8); empty(p); await wait(1 + (k & 1)); await view(p, m);
    const r = recipesOf(categoriesOf(m.id)[0]).find((x) => x.in.length >= 3 && x.in.every((o) => !FLUIDS[o[0][0]] && o[0].length === 1 && o[1] <= 16 && o[2] === undefined));
    for (const [[i], n] of r.in) bag(p).addItem(stack(i, n));
    const j = m.screen.jei; j.all(); j.view.page = Math.floor(j.group.list.indexOf(r) / LAYS[j.group.cat.lay].per); j.touch(); await wait(4 + (k & 1));
    const i = at(m, B.over + O.plus + j.group.list.indexOf(r) % LAYS[j.group.cat.lay].per), one = m.cont.getItem(i); if (!one) throw new Error("no +");
    pointer(m, C); m.cont.setItem(0, stack(C, 10)); if (gap) await wait(gap);
    m.cont.setItem(i, undefined); t.dim.spawnItem(one, p.getHeadLocation()); await wait(14);
    if (j.open) bad.push(`run ${k}: + did nothing: ${j.red ? JSON.stringify(j.red.list) : "not pressed"}`);
    const got = sum(t, m, C, p); if (got !== 10) bad.push(`run ${k}: ${got} of 10`);
    await shut(m); t.block(5, 0, 5).setType("minecraft:air"); await wait(3); t.dim.getEntities({ type: "minecraft:item", location: t.at(5, 0, 5), maxDistance: 9 }).forEach((e) => e.remove());
  }
  t.eq(bad, [], "nothing lost");
});
const late = {
  "in the slot for shift clicks, closed in the same tick": [(m) => where(m, "inbox"), 0],
  "on a picture of the list, closed in the same tick": [(m) => at(m, B.items + 7), 0],
  "on a picture of the list, closed 2 ticks later": [(m) => at(m, B.items + 7), 2],
  "on a picture of the list, closed 10 ticks later": [(m) => at(m, B.items + 7), 10],
  "on a gauge, closed in the same tick": [(m) => where(m, "energy"), 0],
  "in an output slot, closed in the same tick": [() => 10, 0],
  "in the module panel, closed in the same tick": [(m) => modAt(m, "overdrive"), 0],
};
for (const [name, [slot, ticks]] of Object.entries(late)) test(`an item ${name}`, async (t) => {
  const bad = [];
  for (let k = 0; k < 4; k++) {
    const m = t.put(5, 0, 5, "assembler"), p = k ? t.players[0] : t.player(5, 0, 8); empty(p); await wait(1 + k); await view(p, m); await wait(5 + k);
    m.cont.setItem(slot(m), stack(D, 12)); if (ticks) await wait(ticks);
    await shut(m); await wait(4); const got = sum(t, m, D, p); if (got !== 12) bad.push(`run ${k}: ${got} of 12`);
    t.block(5, 0, 5).setType("minecraft:air"); await wait(3); t.dim.getEntities({ type: "minecraft:item", location: t.at(5, 0, 5), maxDistance: 9 }).forEach((e) => e.remove());
  }
  t.eq(bad, [], "nothing lost");
});
test("a real item put onto its own picture in the list", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 8); await wait(2); empty(p); await view(p, m);
  const j = m.screen.jei, k = [...Array(ITEMS).keys()].find((i) => m.cont.getItem(at(m, B.items + i)) && !m.cont.getItem(at(m, B.items + i)).typeId.includes("ui_")), i = at(m, B.items + k), id = m.cont.getItem(i).typeId;
  m.cont.setItem(i, stack(id, 1)); await wait(12);
  const lies = m.cont.getItem(i), taken = !isShown(lies); log("INFO own picture", id, "still there as if it were the picture:", taken);
  await shut(m); await wait(4); t.eq(sum(t, m, id, p), 1, id + " is somewhere"); void j;
});
test("two players: what does not fit goes back to the one it came from", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), a = t.player(5, 0, 8), b = t.player(7, 0, 8); await wait(2); empty(a); empty(b); await view(a, m); await view(b, m);
  bag(b).setItem(0, stack(D, 40)); await wait(8);
  bag(b).setItem(0, undefined); m.cont.setItem(where(m, "inbox"), stack(D, 40)); m.setSlot(0, C, 64); await wait(6);
  log("INFO shift click of the second player: first has", count(a, D), "second has", count(b, D), "machine", inside(m.cont, D));
  const shift = [count(a, D), count(b, D)];
  empty(a); empty(b); bag(b).setItem(0, stack(G, 9)); await wait(8); bag(b).setItem(0, undefined); pointer(m, G); m.cont.setItem(1, stack(G, 9)); await wait(6);
  log("INFO put into an output by the second player: first has", count(a, G), "second has", count(b, G));
  t.eq([shift, [count(a, G), count(b, G)]], [[0, 40], [0, 9]], "[first, second] player: dirt, gravel");
});

// ---------------------------------------------------------------- pictures as items
test("all pictures stolen at once, dropped, or thrown singly", async (t) => {
  const m = t.put(5, 0, 5, "assembler"), p = t.player(5, 0, 8); await wait(2); empty(p); await view(p, m); await wait(10);
  const box = m.cont; let n = 0;
  for (let i = m.n; i < box.size && n < 36; i++) { const s = box.getItem(i); if (s && isShown(s)) { bag(p).setItem(n++, s); box.setItem(i, undefined); } }
  t.eq(n, 36, "taken"); await wait(6); t.eq(pics(t, p), 0, "none left");
  for (let i = 60; i < 256; i += 9) { const s = box.getItem(i); if (s) { box.setItem(i, undefined); t.dim.spawnItem(s, p.getHeadLocation()); } } await wait(6);
  t.eq(pics(t, p), 0, "none on the floor"); let holes = 0; for (const i of [70, 100, 150, 200, 240]) if (!box.getItem(i)) holes++; log("INFO holes", holes);
  const s = box.getItem(at(m, B.items + 3)); await shut(m); bag(p).setItem(4, s); await wait(4); t.eq(pics(t, p), 0, "nor after closing"); t.dim.spawnItem(s, p.location); await wait(3); t.eq(pics(t, p), 0, "nor thrown");
});
test("a picture put into an input slot in the same tick is no ingredient", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 8); await wait(2); empty(p); await view(p, m); m.eu = m.capacity(); const j = m.screen.jei;
  let i = -1; for (let q = 0; q < j.pages && i < 0; q++) { j.page = q; j.touch(); await wait(1); const k = j.list.slice(q * ITEMS, (q + 1) * ITEMS).indexOf("minecraft:gravel"); if (k >= 0) i = at(m, B.items + k); }
  const s = m.cont.getItem(i); t.eq([s.typeId, isShown(s)], ["minecraft:gravel", true], "the picture"); m.cont.setItem(i, undefined); m.cont.setItem(0, s); pointer(m, s.typeId);
  for (let k = 0; k < 300 && !m.counts[1]; k++) { m.eu = m.capacity(); await wait(1); }
  log("INFO picture of gravel in the input made", m.types[1], m.counts[1]); t.eq([m.types[1], m.counts[1]], ["", 0], "made out of a picture");
});
test("a picture of an upgrade put into the upgrade slot in the same tick is no upgrade", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 8); await wait(2); empty(p); await view(p, m);
  const pic = m.screen.stackOf({ real: NS + "quantum_upgrade", lore: [] }); t.ok(isShown(pic), "a picture");
  pointer(m, pic.typeId); m.cont.setItem(modAt(m, "upgrade"), pic); await wait(5); const got = m.upgrade;
  await shut(m); t.eq([got, m.uninstall("upgrade")], [null, undefined], "no upgrade");
});
test("redstone modules: one that wants a low signal swapped for a plain one", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 8); await wait(2); empty(p); m.install("redstone", NS + "redstone_control_module", 1); await view(p, m); const R = NS + "redstone_control_module";
  pointer(m, R); m.cont.setItem(modAt(m, "redstone"), moduleStack(R, 1, true)[0]); await wait(4);
  t.eq(m.redstone, 2, "the machine follows the module that lies there (high signal swapped for low)"); await shut(m); t.eq(m.redstone, 2, "after closing");
});
test("closing in the lock mode right after an item was put on a slot", async (t) => {
  for (const w of [0, 1, 3]) {
    const m = t.put(5, 0, 5, "assembler"), p = w ? t.players[0] : t.player(5, 0, 8); await wait(2); empty(p); m.setSlot(1, G, 7); await view(p, m); m.screen.lock = true; await wait(4);
    m.cont.setItem(0, stack(D, 12)); if (w) await wait(w); await shut(m); await wait(12);
    await wait(100); t.eq([sum(t, m, D, p), sum(t, m, G, p), pics(t, p)], [12, 7, 0], `after ${w}`); m.eu = m.capacity(); await wait(20); log("INFO lock mode, closed after", w, "slot", t.box(5, 0, 5).getItem(0)?.amount, "machine thinks", m.counts[0]); t.eq(m.counts[0], t.box(5, 0, 5).getItem(0)?.amount ?? 0, `the machine knows what it has, closed after ${w}`);
    t.block(5, 0, 5).setType("minecraft:air"); await wait(4); t.dim.getEntities({ type: "minecraft:item", location: t.at(5, 0, 5), maxDistance: 9 }).forEach((e) => e.remove());
  }
});

// ---------------------------------------------------------------- the "+" button
const single = Object.keys(SCREENS).filter((k) => MACHINES[k].it.length && categoriesOf(NS + k).length && !MACHINES[k].k.startsWith("mb_"));
for (let part = 0; part < 3; part++) test(`+ for every recipe of every machine, part ${part + 1}`, async (t) => {
  const p = t.player(5, 0, 8), bad = [], done = new Set(); let n = 0; await wait(2);
  for (const k of single.filter((_, i) => i % 3 === part)) for (const c of categoriesOf(NS + k)) {
    const m = t.put(5, 0, 5, k); await wait(1);
    for (const r of recipesOf(c)) {
      if (r.eu === undefined || done.has(k + r.id)) continue; done.add(k + r.id); n++; empty(p);
      for (let i = 0; i < m.n; i++) m.setSlot(i, "", 0);
      m.fluids.forEach((f) => { f.f = ""; f.a = 0; }); m.crafter.recipe = null;
      const items = r.in.filter((o) => !FLUIDS[o[0][0]]), fl = r.in.filter((o) => FLUIDS[o[0][0]]); let pour = true;
      for (const [[i], a] of items) for (let left = a; left > 0; left -= maxStack(i)) bag(p).addItem(stack(i, Math.min(left, maxStack(i))));
      for (const [l, a] of fl) pour &&= m.fillTanks(l[0], a, false, m.tanksWith(P_IN)) === a;
      const res = items.length ? transfer(m, r, p, false) : "moved", want = {}, have = {};
      for (const [[i], a] of items) want[i] = (want[i] ?? 0) + a;
      m.types.forEach((x, i) => { if (m.counts[i]) have[x] = (have[x] ?? 0) + m.counts[i]; });
      const S = (o) => JSON.stringify(Object.entries(o).sort());
      if (res !== "moved" || !pour || S(want) !== S(have) || inside(bag(p)) || inside(m.cont) !== items.reduce((a, o) => a + o[1], 0)) bad.push(`${k} ${r.id}: ${typeof res === "object" ? "missing " + JSON.stringify(res.missing) + " dry " + JSON.stringify(res.dry) + " room " + res.room : res} pour ${pour}`);
      if (n % 25 === 0) await wait(1);
    }
    for (let i = 0; i < m.n; i++) m.setSlot(i, "", 0);
    t.block(5, 0, 5).setType("minecraft:air"); await wait(2);
  }
  log("INFO", n, "recipes,", bad.length, "bad"); t.checks += n; t.eq(bad.slice(0, 6), [], `${bad.length} of ${n}`); t.ok(n > 100, "recipes " + n);
});
test("+ at random: items and fluids are never lost or doubled, limits and locks hold", async (t) => {
  const p = t.player(5, 0, 8), R = (n) => Math.floor(Math.random() * n), names = ["assembler", "chemical_reactor", "bronze_mixer", "electric_mixer", "electric_macerator", "electric_packer"]; let moved = 0, red = 0; await wait(2);
  for (const name of names) {
    const m = t.put(5, 0, 5, name), list = categoriesOf(m.id).flatMap((c) => recipesOf(c)).filter((r) => r.eu !== undefined); await wait(1);
    if (!list.length) { log("INFO no recipes in", name); continue; }
    for (let k = 0; k < 120; k++) {
      const r = list[R(list.length)], other = list[R(list.length)]; empty(p); m.locks = {}; m.caps = {}; m.crafter.recipe = null; m.recipeLocks = {}; m.fluidRecipeLocks = {};
      for (let i = 0; i < m.n; i++) m.setSlot(i, "", 0); m.fluids.forEach((f) => { f.f = ""; f.a = 0; });
      const ins = [...Array(m.n).keys()].filter((i) => m.flagsOf(i) & P_IN);
      for (const o of [...r.in, ...(R(2) ? other.in : [])]) { if (FLUIDS[o[0][0]]) { const b = FLUIDS[o[0][0]].b; if (b) for (let q = R(4); q > 0; q--) bag(p).addItem(stack(b)); continue; } for (let q = R(4); q > 0; q--) { const i = o[0][R(o[0].length)]; let ok; try { ok = maxStack(i); } catch { ok = 0; } if (ok) bag(p).addItem(stack(i, Math.min(ok, 1 + R(o[1] * 3)))); } }
      if (R(3) === 0) { const o = r.in[R(r.in.length)]; if (!FLUIDS[o[0][0]]) m.setSlot(ins[R(ins.length)], o[0][0], Math.min(maxStack(o[0][0]), 1 + R(8))); }
      if (R(3) === 0) m.setSlot(ins[R(ins.length)], D, 1 + R(8));
      if (R(3) === 0) m.caps[ins[R(ins.length)]] = R(20);
      if (R(3) === 0) { const i = ins[R(ins.length)]; if (!m.counts[i]) m.lockItem(i, [D, "", r.in[0][0][0]][R(3)]); }
      if (R(5) === 0) for (let i = 0; i < 36; i++) if (!bag(p).getItem(i)) bag(p).setItem(i, stack(G));
      const tally = () => { const o = {}, add = (c) => { for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s) o[s.typeId] = (o[s.typeId] ?? 0) + s.amount; } }; add(bag(p)); add(m.cont); const f = {}; m.fluids.forEach((x) => { if (x.a) f[x.f] = (f[x.f] ?? 0) + x.a; }); for (const [q, d] of Object.entries(FLUIDS)) if (d.b && o[d.b]) { f[q] = (f[q] ?? 0) + 1000 * o[d.b]; o["minecraft:bucket"] = (o["minecraft:bucket"] ?? 0) + o[d.b]; delete o[d.b]; } return JSON.stringify([Object.entries(o).sort(), Object.entries(f).sort()]); };
      const before = tally(), was = [...m.counts], res = transfer(m, r, p, !!R(2)), after = tally(), out = lying(t, "minecraft:bucket");
      if (before !== after && !out) t.ok(false, `${name} ${r.id}: ${before} -> ${after}`);
      if (out) t.dim.getEntities({ type: "minecraft:item", location: t.at(5, 0, 5), maxDistance: 9 }).forEach((e) => e.remove());
      typeof res === "object" ? red++ : moved++;
      if (typeof res === "object" && !res.missing.length === false) t.eq(m.counts, was, `${r.id}: nothing moves while an item is missing`);
      for (let i = 0; i < m.n; i++) { const s = m.cont.getItem(i); if ((s?.amount ?? 0) !== m.counts[i] || (s && s.typeId !== m.types[i])) t.ok(false, `${name} ${r.id} slot ${i} differs: ${s?.typeId} ${s?.amount}, data ${m.types[i]} ${m.counts[i]}, before ${was[i]}`); if (m.counts[i] > was[i]) t.ok(m.counts[i] <= (m.caps[i] ?? 64) && (m.locks[i] === undefined || m.locks[i] === m.types[i]) && m.flagsOf(i) & P_IN, `${name} slot ${i}: ${m.counts[i]} over the limit ${m.caps[i]} or lock ${m.locks[i]}`); }
      if (k % 10 === 0) await wait(1);
    }
    for (let i = 0; i < m.n; i++) m.setSlot(i, "", 0); t.block(5, 0, 5).setType("minecraft:air"); await wait(2);
  }
  log("INFO random +:", moved, "moved,", red, "red"); t.ok(moved > 60 && red > 60, `${moved} ${red}`);
});

// ---------------------------------------------------------------- the screen with details, bookmarks
test("the screen with details: limits, output side, modules, locks", async (t) => {
  const m = t.put(5, 0, 5, "electric_macerator"), p = t.player(5, 0, 7); await wait(2); empty(p); m.install("upgrade", NS + "basic_upgrade", 5); m.install("redstone", NS + "redstone_control_module", 1); m.install("casing", NS + "advanced_machine_hull", 1); m.setSlot(1, G, 3);
  const f = () => { machineForm(p, m); return formOf(p); };
  const side = f().s.rows.findIndex((r) => flat(r[0]).includes("OutputSide")), was = m.out, seen = new Set(); t.ok(side >= 0, "output side is there");
  for (let i = 0; i < 6; i++) { f().press(side); seen.add(m.out); t.eq(m.block.permutation.getState("mi:output") !== undefined, true, "state"); } t.eq([seen.size, m.out], [6, was], "all six sides, and round");
  let s = f().press("be.Slots"); t.ok(s, "slots"); const row = s.s.rows.findIndex((r) => flat(r[0]).includes("SlotIn")); s = s.press(row); log("INFO slot form", s.texts.slice(0, 9).join(" | "));
  const tool = (n) => { const q = formOf(p), i = n; return q.press(i); };        // 0 back, then -8 -1 +1 +8
  tool(4); t.eq(m.caps[0], undefined, "not over 64"); tool(1); t.eq(m.caps[0], 56, "-8"); tool(2); t.eq(m.caps[0], 55, "-1"); for (let i = 0; i < 9; i++) tool(1); t.eq(m.caps[0], 0, "not below 0"); tool(3); tool(4); t.eq(m.caps[0], 9, "+1 +8");
  await view(p, m); m.cont.setItem(where(m, "inbox"), stack(C, 30)); await wait(5); t.eq([m.counts[0], count(p, C)], [9, 21], "a shift click keeps the limit");
  pointer(m, C); m.cont.setItem(0, stack(C, 30)); await wait(5); t.eq([m.counts[0], sum(t, m, C, p)], [9, 51], "so does a click"); m.setCap(0, 4); await wait(5); t.eq(m.counts[0], 9, "a lower limit throws nothing out"); await shut(m); t.eq(sum(t, m, C, p), 51, "all there");
  empty(p); for (const k of ["upgrade", "redstone", "casing"]) { const g = f(), i = g.texts.findIndex((x) => x.includes("TakeOut") && x.includes({ upgrade: "basic_upgrade", redstone: "redstone_control", casing: "machine_hull" }[k])); t.ok(i >= 0, k); g.press(i); }
  t.eq([count(p, "basic_upgrade"), count(p, "redstone_control_module"), count(p, "advanced_machine_hull"), m.upgrade, m.redstone, m.casing], [5, 1, 1, null, 0, 0], "modules taken out once");
});
test("bookmarks: 240 at most, kept after leaving, none of them too long to save", async (t) => {
  const m = t.put(5, 0, 5, "assembler"), p = t.player(5, 0, 8); await wait(2); empty(p); await view(p, m); const j = m.screen.jei;
  const all = []; for (const k of Object.keys(SCREENS)) for (const c of categoriesOf(NS + k)) for (const r of recipesOf(c)) all.push([c, r]); all.sort((a, b) => keyOf(...b).length - keyOf(...a).length); const uniq = [...new Map(all.map((x) => [keyOf(...x), x])).values()];
  const save = ([c, r]) => { j.close(); j.showSaved([c, r]); j.makeRecipes(0); const at_ = j.rows.findIndex((x) => x.id === r.id); return j.press(B.over + O.save + at_, { player: p, shift: false }); };
  for (let i = 0; i < 240; i++) { t.ok(save(uniq[i]) !== false, "saved " + i); if (i % 20 === 0) await wait(1); }
  t.eq(save(uniq[240]), false, "the 241st is refused"); const want = savedOf(p).join(); log("INFO 240 longest keys take", JSON.stringify(savedOf(p)).length);
  await shut(m); forget(p.id); await wait(1); t.eq([savedOf(p).join() === want, savedOf(p).length], [true, 240], "read again from the player");
  await view(p, m); const places = SCREENS.assembler.saved, own = categoriesOf(m.id), pages = Math.ceil(uniq.slice(0, 240).filter((x) => own.includes(x[0])).length / places); t.eq([m.screen.jei.spages, pages > 1], [pages, true], "pages: only of this machine"); m.screen.jei.press(B.saved_prev, { player: p }); await wait(2); t.eq(m.screen.jei.spage, pages - 1, "back from the first to the last");
  save(uniq[239]); await wait(2); t.eq(savedOf(p).length, 239, "taken off"); t.eq(m.screen.jei.saved.every(Boolean), true, "no hole");
});
test("bookmarks and items of a player who leaves and comes back", async (t) => {
  const m = t.put(5, 0, 5, "assembler"), { spawnSimulatedPlayer } = await import("@minecraft/server-gametest"), join = () => spawnSimulatedPlayer({ dimension: t.dim, ...t.at(5.5, 0, 7.5) }, "Rejoin", "Survival");
  let p = join(); await wait(3); empty(p); m.setSlot(0, C, 30); m.setSlot(2, G, 7); m.install("upgrade", NS + "basic_upgrade", 3); await view(p, m); m.screen.jei.all(); m.screen.jei.makeRecipes(0); m.screen.jei.press(B.over + O.save, { player: p }); const want = savedOf(p).join(), id = p.id; p.disconnect(); await wait(10); exact(t, m, "left");
  p = join(); t.players.push(p); await wait(5); log("INFO same id after rejoin", p.id === id, "bookmarks", savedOf(p).length); if (p.id === id) t.eq(savedOf(p).join(), want, "bookmarks"); await view(p, m); t.eq([m.viewers.size, inside(m.cont, C)], [1, 30], "opens again"); exact(t, m, "back", p);
});
void system; void live; void P_OUT; void plan; void RECIPES; void LAYS; void GUI;
