// One sweep over everything the pack registers: each item, block, machine tier, pipe, hatch, fluid and advancement does its job at least once.
import { BlockTypes, ItemTypes, ItemStack } from "@minecraft/server";
import { test, wait, stack, click, layout } from "./kit.js";
import { NS } from "../core/util.js";
import { MACHINES, STORAGE } from "../data/machines.js";
import { PIPES, TIERS } from "../data/pipes.js";
import { FLUIDS } from "../data/fluids.js";
import { ADVANCEMENTS } from "../data/book.js";
import { ORES } from "../data/misc.js";
import { SHAPES } from "../data/shapes.js";
import { recipeBook } from "../machines/crafter.js";
import { shapeCount } from "../machines/multiblock.js";
import { build } from "../ui/multiblock.js";
import { done } from "../player/progress.js";
import { itemHandler, fluidHandler } from "../core/neighbours.js";

layout.W = 32; layout.COLS = 4;
const W = "minecraft:water", ST = NS + "steam", DIRS = ["", "", "north", "south", "west", "east"];
const mine = (types) => types.getAll().map((x) => x.id).filter((x) => x.startsWith(NS));
const kinds = (...k) => Object.entries(MACHINES).filter(([, d]) => k.includes(d.k)).map(([id]) => id);
const none = (t, bad, what) => t.eq([bad.length, bad.slice(0, 15)], [0, []], what);

test("every item of the pack can exist", async (t) => {
  const ids = mine(ItemTypes), bad = [];
  for (const id of ids) try { const s = new ItemStack(id, 1); if (s.typeId !== id) bad.push(id); t.checks++; } catch (e) { bad.push(`${id} ${e}`); }
  none(t, bad, "items"); console.warn(`PROBE INFO ${ids.length} items`);
});

test("every block places, and an explosion drops the right item once", async (t) => {
  const ids = mine(BlockTypes), bad = [], odd = {};
  console.warn(`PROBE INFO ${ids.length} blocks`);
  let hard = 0;
  for (let from = 0; from < ids.length; from += 25) {
    const part = ids.slice(from, from + 25), at = (i) => [(i % 5) * 6 + 1, 0, Math.floor(i / 5) * 6 + 1];
    part.forEach((id, i) => { t.set(...at(i), id); });
    await wait(2);
    part.forEach((id, i) => { if (![id, id.replace(/_with_(bus|pipe)$/, "")].includes(t.block(...at(i)).typeId)) bad.push(id + " did not stay"); const c = t.at(...at(i)); t.dim.createExplosion({ x: c.x + 0.5, y: c.y + 1.1, z: c.z + 0.5 }, 3, { breaksBlocks: true }); });
    await wait(6);
    part.forEach((id, i) => {
      const b = t.block(...at(i)), name = id.replace(NS, "").replace(/_with_(bus|pipe)$/, "");              // without the other add-ons those turn back into the barrel and the machine
      if (!b.isAir) { hard++; b.setType("minecraft:air"); } else {
        const all = t.drops(...at(i), 3); delete all["minecraft:cobblestone"]; const got = JSON.stringify(all);
        if (got === JSON.stringify({ [name]: 1 }) || (ORES[id] && got === JSON.stringify({ [ORES[id][1].replace(NS, "")]: 1 }))) t.checks++; else odd[name] = got;
      }
      const c = t.at(...at(i));
      for (let x = -3; x < 3; x++) for (let z = -3; z < 3; z++) t.dim.getBlock({ x: c.x + x, y: c.y - 1, z: c.z + z })?.setType("minecraft:bedrock");
    });
    for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(14, 0, 14), maxDistance: 28 })) e.remove();
  }
  console.warn(`PROBE INFO ${hard} blocks survive an explosion`);
  delete odd.pipe_station; delete odd.pipe_bundle;                                                // only a shell, tested in pipes.js
  for (const id of ["nuke", "industrial_tnt"]) if (odd[id] === "{}") delete odd[id];   // no tool needed: the engine drops them by chance, like planks
  none(t, bad, "blocks"); none(t, Object.entries(odd).map((x) => x.join(" ")), "drops");
});

test("steam machines run recipes of their type", async (t) => {
  const bad = [];
  await Promise.all(kinds("steam").map(async (id, i) => {
    const m = t.put((i % 7) * 2, 0, Math.floor(i / 7) * 2, id), d = m.d;
    const all = recipeBook(d.type).all.filter((r) => r[1] <= d.max && r[1] * r[2] <= 800 && r[4].length <= m.n - d.ni && r[6].length <= m.fluids.length - d.nf && r[5].length < d.nf && r[3].every((x) => x[1] <= 64));
    if (!all.length) { bad.push(id + ": no recipe"); return; }
    for (const r of [all[0], all[all.length >> 1]]) {
      for (let k = 0; k < m.n; k++) m.cont.setItem(k);
      m.scan();
      for (let k = 0; k < m.n; k++) { m.lockItem(k, k >= d.ni ? r[4][k - d.ni]?.[0] ?? "" : undefined); }
      r[3].forEach((x, k) => m.cont.setItem(k, stack(typeof x[0] === "string" ? x[0] : x[0][0], x[1])));
      m.scan();
      const steam = m.fluids.find((_, k) => m.fluidLockOf(k) === ST), other = m.fluids.slice(0, d.nf).filter((x) => x !== steam);
      other.forEach((x, k) => Object.assign(x, { f: r[5][k]?.[0] ?? "", a: r[5][k]?.[1] ?? 0 }));
      let used = 0;
      for (let k = 0; k < 500 && !(m.counts.slice(d.ni).some(Boolean) && !m.crafter.used); k++) { used += 2000 - (steam.f ? steam.a : 2000); steam.f = ST; steam.a = 2000; await wait(1); }
      const got = m.types.slice(d.ni).filter((x, k) => m.counts[d.ni + k]);
      if (!got.length || got.some((x) => !r[4].some((o) => o[0] === x))) bad.push(`${id}/${r[0]}: ${got} after ${m.crafter.used} EU`); else if (!used) bad.push(`${id}: no steam used`); else t.checks++;
    }
  }));
  none(t, bad, "steam machines");
});

test("every storage unit and transformer passes energy on", async (t) => {
  const up = [0, 1, 2, 3, 4], id = (k) => TIERS[k].id, rows = [up, [...up].reverse()], bad = [];
  rows.forEach((row, z) => {
    let x = 0; const line = [];
    row.forEach((k, i) => { line.push(id(k) + "_storage_unit"); if (i < 4) line.push(`${id(k)}_${id(row[i + 1])}_transformer`); });
    for (const b of line) { const m = t.put(x++, 0, z * 3, b); m.setOutput(m.d.rev ? 4 : 5); }     // a step-down transformer takes energy at the marked side
    t.inst(0, 0, z * 3).eu = 100000;
  });
  await wait(200);
  rows.forEach((_, z) => { const eu = Array.from({ length: 9 }, (_, x) => t.inst(x, 0, z * 3).eu); if (!(eu[8] > 0)) bad.push(JSON.stringify(eu)); t.eq(eu.reduce((a, b) => a + b), 100000, "no energy lost or made"); });
  none(t, bad, "end of the chain");
});

test("every hatch takes in or gives out, and only that", async (t) => {
  const list = kinds("item_hatch", "fluid_hatch", "energy_hatch");
  for (const [i, id] of list.entries()) {
    const x = (i % 6) * 3 + 1, z = Math.floor(i / 6) * 3, m = t.put(x, 0, z, id), p = t.put(x - 1, 0, z, "item_pipe"), into = id.includes("_input_"), side = 5;
    if (m.d.k === "item_hatch") { const h = itemHandler(p, side); t.eq([h.ins("minecraft:dirt").length, h.ext().length], into ? [m.n, h.ext().length] : [0, m.n], id); }
    else if (m.d.k === "fluid_hatch") {
      const h = fluidHandler(p, side), cap = m.tankCap(0);
      if (into) t.eq(h.fill(W, cap + 5, false), cap, id); else { t.eq(h.fill(W, 5, false), 0, id + " takes nothing"); Object.assign(m.fluids[0], { f: W, a: cap }); t.eq(h.drain(W, cap, false), cap, id); }
    } else {
      const tier = TIERS.findIndex((q) => id.startsWith(q.id + "_")), h = m.energyHandler(4) ?? m.input;
      if (into) t.ok(h.ins && h.can(tier) && !h.can((tier + 1) % 5) && h.receive(100, false) === 100, id);
      else { m.eu = 100; const o = [0, 1, 2, 3, 4, 5].map((d) => m.energyHandler(d)).find((q) => q?.ext); t.ok(o && o.can(tier) && !o.can((tier + 1) % 5) && o.extract(100, false) === 100, id); }
    }
  }
  console.warn(`PROBE INFO ${list.length} hatches`);
});

test("without Applied Energistics 2 an ME wire is a block that does nothing", async (t) => {
  t.set(1, 0, 1, "me_wire"); t.set(2, 0, 1, "red_me_wire"); t.set(3, 0, 1, "item_pipe"); t.set(5, 0, 1, "energy_p2p_tunnel"); await wait(30);
  t.eq([1, 2, 5].map((x) => t.block(x, 0, 1).typeId), ["me_wire", "red_me_wire", "energy_p2p_tunnel"].map((i) => NS + i), "they stay");
  const h = t.inst(2, 0, 1); h.add("item_pipe"); await wait(3);
  t.eq([t.block(2, 0, 1).typeId, h.nodeOf("item_pipe").links], [NS + "pipe_bundle", 32], "shares the block, the item pipe is joined");
  h.remove(h.nodeOf("item_pipe")); await wait(2); t.eq(t.block(2, 0, 1).typeId, NS + "red_me_wire", "alone again");
  for (const x of [1, 2, 5]) t.dim.runCommand(`setblock ${Object.values(t.at(x, 0, 1)).join(" ")} air destroy`);
  await wait(3); const d = t.drops(3, 0, 1, 6); t.eq([d.me_wire, d.red_me_wire, d.energy_p2p_tunnel], [1, 1, 1], "drops");
});

test("every pipe and cable carries something", async (t) => {
  const ids = Object.keys(PIPES).filter((i) => PIPES[i].k !== "me"), spot = (i) => [(i % 4) * 7, Math.floor(i / 48) * 3, (Math.floor(i / 4) % 12) * 2], bad = [], ends = [];
  ids.forEach((id, i) => {
    const [x, y, z] = spot(i), { k, tier } = PIPES[id], at = (d) => [x + d, y, z];
    if (k === "electricity") { t.put(...at(0), TIERS[tier].id + "_storage_unit").setOutput(5); t.inst(...at(0)).eu = 5000; t.put(...at(4), TIERS[tier].id + "_storage_unit"); }
    else if (k === "fluid") { t.put(...at(0), "steel_tank").put(W, 5000); t.put(...at(4), "steel_tank"); }
    else { t.set(...at(0), "minecraft:chest"); t.set(...at(4), "minecraft:chest"); t.box(...at(0)).setItem(0, stack("minecraft:dirt", 10)); }
    for (const d of [1, 2, 3]) t.set(...at(d), id);
  });
  await wait(3);
  ids.forEach((id, i) => {
    const [x, y, z] = spot(i), a = t.inst(x + 1, y, z).nodes[0], b = t.inst(x + 3, y, z).nodes[0], from = a.connect(4), to = b.connect(5);
    if (a.net !== b.net) bad.push(id + " not joined");
    if (PIPES[id].k !== "electricity") { from.m = 2; from.w = to.w = false; }
  });
  await wait(100);
  ids.forEach((id, i) => {
    const [x, y, z] = spot(i), k = PIPES[id].k, n = k === "electricity" ? t.inst(x + 4, y, z).eu : k === "fluid" ? t.inst(x + 4, y, z).amount : t.box(x + 4, y, z).getItem(0)?.amount;
    if (!n) bad.push(`${id} moved nothing`); else t.checks++;
  });
  none(t, bad, "pipes"); console.warn(`PROBE INFO ${ids.length} pipes`);
});

test("every fluid goes from its bucket into a tank and back; gases have no bucket use beyond that", async (t) => {
  const list = Object.entries(FLUIDS).filter(([, v]) => v.b), bad = [], N = 8;
  await Promise.all(Array.from({ length: N }, async (_, i) => {
    const x = i * 3, k = t.put(x, 0, 0, "steel_tank"), p = t.player(x, 0, 2);
    for (let j = i; j < list.length; j += N) {
      const [f, v] = list[j];
      p.setItem(new ItemStack(v.b, 1), 0, true);
      await click(p, t, [x, 0, 0], "South");
      const c = p.getComponent("minecraft:inventory").container;
      const one = [k.res, k.amount, c.getItem(0)?.typeId];
      await click(p, t, [x, 0, 0], "South");
      const two = [k.amount, c.getItem(0)?.typeId];
      if (JSON.stringify([one, two]) !== JSON.stringify([[f, 1000, "minecraft:bucket"], [0, v.b]])) bad.push(`${f}: ${JSON.stringify([one, two])}`); else t.checks++;
      c.clearAll?.();
    }
  }));
  none(t, bad, "fluids"); console.warn(`PROBE INFO ${list.length} of ${Object.keys(FLUIDS).length} fluids have a bucket`);
});

test("every tank and barrel holds what it should", async (t) => {
  let x = 0;
  for (const id of Object.keys(STORAGE)) {
    const m = t.put(x++, 0, id.endsWith("barrel") ? 3 : 0, id);
    if (id.startsWith("creative")) continue;
    const cap = id.endsWith("tank") ? m.capacity(W) : m.capacity("minecraft:dirt"), n = m.put(id.endsWith("tank") ? W : "minecraft:dirt", cap + 7);
    t.eq([n, m.amount, cap > 0], [cap, cap, true], id);
  }
});

test("every advancement can be earned", async (t) => {
  const p = t.player(1, 0, 1), c = p.getComponent("minecraft:inventory").container;
  await wait(5);
  for (const a of Object.values(ADVANCEMENTS)) if (a.items) { c.setItem(5, new ItemStack(a.items[0], 1)); await wait(1); }
  await wait(3);
  for (const id of Object.keys(SHAPES)) if (Object.values(ADVANCEMENTS).some((a) => a.mb === id)) for (let s = 0; s < shapeCount(id); s++) {
    const m = t.put(14, 2, 14, id, { "minecraft:cardinal_direction": DIRS[2] });
    m.owner = p.id; m.setShape(s); build(m, true);
    await wait(2);
    for (const cell of m.cells) t.dim.getBlock(cell).setType("minecraft:air");
    m.block.setType("minecraft:air");
    await wait(1);
  }
  // two that need an action: the steel upgrade on a bronze machine, and inputs that fit several recipes
  t.set(1, 0, 3, "bronze_macerator"); p.setItem(stack("steel_upgrade"), 0, true); p.isSneaking = true; await click(p, t, [1, 0, 3], "North"); p.isSneaking = false;
  const all = recipeBook("assembler").all.filter((r) => r[1] <= 32 && !r[5].length), kind = (x) => (typeof x === "string" ? x : x[0]), q = t.put(5, 0, 3, "assembler");
  const need = (r) => Object.fromEntries(r[3].map((x) => [kind(x[0]), x[1]]));
  search: for (const a of all) for (const b of all) if (a !== b && a[3].some((x) => b[3].some((y) => kind(x[0]) === kind(y[0])))) {
    const n = need(a); for (const [k, v] of Object.entries(need(b))) n[k] = Math.max(n[k] ?? 0, v);
    if (Object.keys(n).length > q.d.ni || Object.values(n).some((v) => v > 16)) continue;
    Object.entries(n).forEach(([k, v], i) => q.cont.setItem(i, new ItemStack(k, v)));
    break search;
  }
  q.owner = p.id; q.eu = 3200;
  await wait(20);
  const have = done(p), left = Object.keys(ADVANCEMENTS).filter((id) => !have.has(id));
  console.warn(`PROBE INFO ${have.size} of ${Object.keys(ADVANCEMENTS).length} advancements`);
  t.eq(left, [], "left over");
});
