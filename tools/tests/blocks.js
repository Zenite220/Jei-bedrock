// Tester 7: world and blocks, against the Java data.
import { ItemStack, EnchantmentTypes, BlockVolume, system } from "@minecraft/server";
import { test, wait, stack, click, count, layout, log } from "./kit.js";
import { NS } from "../core/util.js";
import { ORES, FUELS } from "../data/misc.js";
import { MACHINES } from "../data/machines.js";
import { oreDrops } from "../player/ores.js";
import { TRADER } from "../player/industrialist.js";
import { COOK } from "./furnace_data.js";

layout.W = 32; layout.COLS = 4;
const W = "minecraft:water", DIR = ["down", "up", "north", "south", "west", "east"];
const info = (...a) => console.warn("PROBE INFO " + a.join(" "));
const none = (t, bad, what) => { if (bad.length) info(what, bad.length, bad.slice(0, 25).join(" ; ").slice(0, 1800)); t.eq(bad.length, 0, `${what}: ${bad.slice(0, 6).join(" ; ")}`); };
const tool = (id, ench = {}) => { const s = new ItemStack(id, 1), e = s.getComponent("minecraft:enchantable"); for (const [k, level] of Object.entries(ench)) e.addEnchantment({ type: EnchantmentTypes.get(k), level }); return s; };
const inv = (p) => p.getComponent("minecraft:inventory").container;
const sum = (o, id) => o[id.replace(NS, "")] ?? 0;
const clearItems = (t, x, y, z, r) => { for (const type of ["minecraft:item", "minecraft:xp_orb"]) for (const e of t.dim.getEntities({ type, location: t.at(x + 0.5, y + 0.5, z + 0.5), maxDistance: r })) e.remove(); };
/** What lies around and in the pockets after digging; the tool itself left out. */
function haul(t, p, x, y, z, r = 2.5) {
  const d = t.drops(x, y, z, r), c = inv(p);
  for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s && !/_(pickaxe|axe)$/.test(s.typeId) && s.typeId !== NS + "guidebook") { const k = s.typeId.replace(NS, ""); d[k] = (d[k] ?? 0) + s.amount; c.setItem(i); } }
  return d;
}
async function dig(t, p, x, y, z, limit = 400) {
  const from = system.currentTick;
  p.breakBlock(t.at(x, y, z), "South");
  let n = 0;
  while (n < limit && !t.block(x, y, z).isAir) { await wait(1); n++; }
  p.stopBreakingBlock();
  return t.block(x, y, z).isAir ? system.currentTick - from : -1;
}

test("every ore with six tools gives what the Java loot table says, once", async (t) => {
  const ids = Object.keys(ORES), bad = [];
  const tools = [["minecraft:iron_pickaxe", {}, 1], ["minecraft:diamond_pickaxe", { silk_touch: 1 }, 2], [undefined, {}, 0], ["minecraft:wooden_pickaxe", {}, 0], ["minecraft:golden_pickaxe", {}, 0], ["minecraft:stone_pickaxe", {}, 1], ["minecraft:iron_axe", {}, 0]];
  await Promise.all(tools.map(async ([id, ench, want], k) => {
    const x = k * 4 + 1, p = t.player(x, 0, 4);
    await wait(5); inv(p).clearAll();
    p.addEffect("haste", 20000, { amplifier: 60, showParticles: false });
    if (id) inv(p).setItem(0, tool(id, ench));
    p.selectedSlotIndex = 0;
    for (const ore of ids) {
      t.set(x, 0, 2, ore); await wait(3);
      const n = await dig(t, p, x, 0, 2); await wait(3);
      const orbs = t.dim.getEntities({ type: "minecraft:xp_orb", location: t.at(x + 0.5, 0.5, 2.5), maxDistance: 2.5 }).length, xp = ORES[ore][2];
      const d = haul(t, p, x, 0, 2, 1.8), one = want === 1 ? { [ORES[ore][1].replace(NS, "")]: 1 } : want === 2 ? { [ore.replace(NS, "")]: 1 } : {};
      if (n < 0) bad.push(`${id} ${ore} not mined`);
      else if (JSON.stringify(d) !== JSON.stringify(one)) bad.push(`${id} ${ore}: ${JSON.stringify(d)}`); else t.checks++;
      if (want !== 1 && orbs) bad.push(`${id} ${ore}: ${orbs} orbs`);
      clearItems(t, x, 0, 2, 2); t.set(x, 0, 2, "minecraft:air");
    }
  }));
  none(t, bad, "ore drops");
});

test("fortune: the spread of ore_drops, and more than one item in the world", async (t) => {
  const pick = tool("minecraft:iron_pickaxe", { fortune: 3, efficiency: 5 }), n = {};
  for (let i = 0; i < 6000; i++) { const k = oreDrops(NS + "tin_ore", pick).items[0].amount; n[k] = (n[k] ?? 0) + 1; }
  for (const [k, want] of [[1, 0.4], [2, 0.2], [3, 0.2], [4, 0.2]]) t.near((n[k] ?? 0) / 6000, want, 0.03, `share of ${k}`);
  const p = t.player(2, 0, 4); await wait(5); inv(p).clearAll(); inv(p).setItem(0, pick); p.addEffect("haste", 20000, { amplifier: 60 });
  let all = 0, xp = 0;
  for (let i = 0; i < 40; i++) {
    t.set(2, 0, 2, "lignite_coal_ore"); await wait(2); await dig(t, p, 2, 0, 2); await wait(2);
    all += sum(haul(t, p, 2, 0, 2), "lignite_coal"); xp += t.dim.getEntities({ type: "minecraft:xp_orb", location: t.at(2, 0, 2), maxDistance: 4 }).length;
    clearItems(t, 2, 0, 2, 4);
  }
  info(`fortune III: ${all} coal and ${xp} orbs from 40 ores`);
  t.ok(all > 60 && all < 120, `40 ores gave ${all}`); t.ok(xp > 5, `orbs ${xp}`);
});

test("mining times follow the hardness of the Java block", async (t) => {
  const at = [["minecraft:iron_ore", "minecraft:iron_pickaxe", 15], ["tin_ore", "minecraft:iron_pickaxe", 15], ["deepslate_tin_ore", "minecraft:iron_pickaxe", 23], ["assembler", "minecraft:stone_pickaxe", 30], ["steel_block", "minecraft:diamond_pickaxe", 19], ["item_pipe", undefined, undefined], ["forge_hammer", "minecraft:iron_pickaxe", 30]], bad = [];
  await Promise.all(at.map(async ([id, pick, want], k) => {
    const x = k * 4 + 1, p = t.player(x, 0, 4); await wait(5); inv(p).clearAll(); if (pick) inv(p).setItem(0, tool(pick));
    t.set(x, 0, 2, id); await wait(12);
    const n = await dig(t, p, x, 0, 2); await wait(2);
    info(`${id} with ${pick}: ${n} ticks, Java ${want}`, JSON.stringify(haul(t, p, x, 0, 2)));
    if (want && Math.abs(n - want) > 6) bad.push(`${id}: ${n}, Java ${want}`); else t.checks++;
  }));
  none(t, bad, "mining times");
});

test("machines, casings and storage broken with the wrong, right and silk tool: contents out once, block only with the right one", async (t) => {
  const bad = [], tools = [[undefined, {}, 0], ["minecraft:wooden_pickaxe", {}, 0], ["minecraft:stone_pickaxe", {}, 1], ["minecraft:netherite_pickaxe", { silk_touch: 1 }, 1]];
  await Promise.all(tools.map(async ([id, ench, want], k) => {
    const x = k * 6 + 2, p = t.player(x, 0, 4); await wait(5); inv(p).clearAll(); if (id) inv(p).setItem(0, tool(id, ench));
    p.addEffect("haste", 20000, { amplifier: 60, showParticles: false });
    for (const b of ["assembler", "configurable_chest", "steel_machine_casing", "forge_hammer", "trash_can", "steel_item_input_hatch"]) {
      t.set(x, 0, 2, b); await wait(12); const m = t.inst(x, 0, 2), items = !!m?.n;
      if (items) { m.cont.setItem(0, stack("minecraft:iron_ingot", 33)); m.cont.setItem(1, stack("minecraft:dirt", 7)); if (m.d.up) m.install("upgrade", NS + "basic_upgrade", 3); }
      await wait(6); await dig(t, p, x, 0, 2); await wait(5);
      const d = haul(t, p, x, 0, 2), w = { ...(items ? { "minecraft:iron_ingot": 33, "minecraft:dirt": 7 } : {}), ...(items && m.d.up ? { basic_upgrade: 3 } : {}), ...(want ? { [b]: 1 } : {}) }, key = (o) => JSON.stringify(Object.entries(o).sort());
      if (key(d) !== key(w)) bad.push(`${b} with ${id}: ${JSON.stringify(d)}`); else t.checks++;
      clearItems(t, x, 0, 2, 4); t.set(x, 0, 2, "minecraft:air");
    }
    for (const b of ["steel_tank", "steel_barrel"]) {
      const m = t.put(x, 0, 2, b); m.put(b.endsWith("tank") ? W : "minecraft:dirt", 5000); await wait(12);
      p.lookAtBlock(t.at(x, 0, 2));
      t.dim.runCommand("testforblock 0 0 0 air"); // nothing: keeps the order of ticks
      const n = await dig(t, p, x, 0, 2, 120); await wait(4);
      info(`${b} with ${id}: ${n} ticks, drops ${JSON.stringify(haul(t, p, x, 0, 2))}`);
      clearItems(t, x, 0, 2, 4); t.set(x, 0, 2, "minecraft:air"); await wait(3); clearItems(t, x, 0, 2, 4);
    }
  }));
  none(t, bad, "breaking");
});

test("a tank and a barrel mined with silk touch or plain keep their contents and give them back when placed", async (t) => {
  const p = t.player(4, 0, 6); await wait(5); inv(p).clearAll();
  p.addEffect("haste", 20000, { amplifier: 60, showParticles: false });
  for (const ench of [{}, { silk_touch: 1 }]) for (const [b, what, n] of [["steel_tank", W, 5123], ["steel_barrel", "minecraft:dirt", 4321]]) {
    const m = t.put(4, 1, 4, b); m.put(what, n); await wait(12);
    inv(p).setItem(0, tool("minecraft:iron_pickaxe", ench));
    p.teleport(t.at(4.5, 3, 4.5)); await wait(3);                       // from above: the side of a barrel gives items
    p.lookAtLocation(t.at(4.5, 2, 4.5)); await wait(3);
    p.breakBlock(t.at(4, 1, 4), "Up"); for (let i = 0; i < 80 && !t.block(4, 1, 4).isAir; i++) await wait(1);
    p.stopBreakingBlock(); await wait(25);
    let s; const c = inv(p); for (let i = 1; i < c.size; i++) if (c.getItem(i)?.typeId === NS + b) { t.ok(!s && c.getItem(i).amount === 1, "one only"); s = c.getItem(i); c.setItem(i); }
    for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(4, 1, 4), maxDistance: 5 })) { const q = e.getComponent("minecraft:item").itemStack; if (q.typeId === NS + b) { t.ok(!s, "one only"); s = q; } e.remove(); }
    t.ok(s, `${b} ${JSON.stringify(ench)} dropped`);
    p.teleport(t.at(4.5, 0, 7.5)); inv(p).setItem(0, s);
    await click(p, t, [4, -1, 4], "Up", { x: 0.5, y: 1, z: 0.5 }); await wait(5);
    const q = t.inst(4, 0, 4); t.eq([q?.res, q?.amount], [what, n], `${b} placed again`);
    t.set(4, 0, 4, "minecraft:air"); await wait(3); clearItems(t, 4, 0, 4, 5); inv(p).clearAll();
  }
});

test("TNT takes filled machines, tanks, barrels, pipes and ores apart without losing or doubling anything", async (t) => {
  const m = t.put(6, 0, 6, "assembler"), c = t.put(7, 0, 6, "configurable_chest"), k = t.put(6, 0, 7, "steel_tank"), b = t.put(7, 0, 7, "steel_barrel"), h = t.put(5, 0, 6, "item_pipe"), u = t.put(5, 0, 7, "lv_storage_unit");
  t.set(6, 1, 6, "uranium_ore"); t.set(7, 1, 6, "forge_hammer"); t.set(6, 1, 7, "steel_block");
  h.add("copper_cable"); h.add("fluid_pipe");
  m.cont.setItem(0, stack("minecraft:gold_ingot", 40)); m.cont.setItem(10, stack("minecraft:diamond", 9)); m.install("upgrade", NS + "turbo_upgrade", 5); m.install("casing", NS + "advanced_machine_hull", 1); m.install("redstone", NS + "redstone_control_module", 1);
  for (let i = 0; i < 27; i++) c.cont.setItem(i, stack("minecraft:emerald", i + 1));
  k.put(W, 7777); b.put("minecraft:dirt", 5000); u.eu = 1000; await wait(25);
  for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(6, 0, 6), maxDistance: 14 })) e.remove();
  t.set(8, 0, 6, "minecraft:chest"); t.box(8, 0, 6).setItem(0, stack("minecraft:apple", 30)); await wait(2);
  t.dim.createExplosion(t.at(7, 1.5, 7.2), 6, { breaksBlocks: true }); await wait(15);
  const d = t.drops(6, 0, 6, 14); info("after TNT", JSON.stringify(d));
  const left = (id, x, y, z) => (t.block(x, y, z).typeId === NS + id ? 1 : 0);
  t.eq([left("assembler", 6, 0, 6), left("configurable_chest", 7, 0, 6), left("steel_tank", 6, 0, 7), left("steel_barrel", 7, 0, 7)], [0, 0, 0, 0], "all blown up");
  t.eq(d["minecraft:apple"], 30, "the control, a chest");
  t.eq([d["minecraft:gold_ingot"], d["minecraft:diamond"], d.turbo_upgrade, d.advanced_machine_hull, d.redstone_control_module, d["minecraft:emerald"]], [40, 9, 5, 1, 1, 378], "contents");
  t.eq([d.assembler, d.configurable_chest, d.steel_tank, d.steel_barrel, d.lv_storage_unit, d.item_pipe, d.copper_cable, d.fluid_pipe], [1, 1, 1, 1, 1, 1, 1, 1], "blocks");
  t.eq([d["minecraft:dirt"] ?? 0, (d.uranium_ore ?? 0)], [0, 0], "nothing from the barrel, no ore block");
  const data = {}; for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(6, 0, 6), maxDistance: 14 })) { const s = e.getComponent("minecraft:item").itemStack, q = s.getComponent("minecraft:block_dynamic_properties")?.get("s"); if (q) data[s.typeId.replace(NS, "")] = JSON.parse(q); }
  t.eq([data.steel_tank?.a, data.steel_barrel?.a], [7777, 5000], "contents of the storage items " + JSON.stringify(data));
});

test("pistons push plain blocks and leave machines, storage and pipes in place", async (t) => {
  const list = [["assembler", 0], ["steel_tank", 0], ["steel_barrel", 0], ["item_pipe", 0], ["copper_cable", 0], ["lv_storage_unit", 0], ["steel_item_input_hatch", 0], ["configurable_chest", 0], ["electric_blast_furnace", 0], ["steel_block", 1], ["tin_ore", 1], ["steel_machine_casing", 1], ["trash_can", 1], ["forge_hammer", 1], ["minecraft:stone", 1], ["nuke", 1]], bad = [];
  for (const [i, [id]] of list.entries()) {
    const x = (i % 7) * 4, z = Math.floor(i / 7) * 5, m = (t.set(x, 1, z, id), t.inst(x, 1, z));
    if (m?.put) m.put(id.endsWith("tank") ? W : "minecraft:dirt", 1000);
    if (m?.n) m.cont.setItem(0, stack("minecraft:iron_ingot", 12));
    t.set(x, 0, z, i % 2 ? "minecraft:sticky_piston" : "minecraft:piston", { facing_direction: 1 });
  }
  await wait(12);
  list.forEach((_, i) => t.set((i % 7) * 4 + 1, 0, Math.floor(i / 7) * 5, "minecraft:redstone_block"));
  await wait(20);
  for (const [i, [id, moves]] of list.entries()) {
    const x = (i % 7) * 4, z = Math.floor(i / 7) * 5, name = id.includes(":") ? id : NS + id, up = t.block(x, 2, z).typeId === name, here = t.block(x, 1, z).typeId === name;
    if (up !== !!moves || here !== !moves) bad.push(`${id}: at ${here ? "1" : ""}${up ? "2" : ""} ${t.block(x, 1, z).typeId}`); else t.checks++;
    const m = !moves && t.inst(x, 1, z);
    if (m && m.amount !== undefined && m.amount !== 1000) bad.push(`${id} holds ${m.amount}`);
    if (m && m.n && m.cont.getItem(0)?.amount !== 12) bad.push(`${id} lost its items`);
  }
  none(t, bad, "pistons");
});

test("redstone reaches a machine wherever it would reach a lamp", async (t) => {
  const setups = {
    lever: (s, on) => s(1, 0, 0, "minecraft:lever", { lever_direction: "east", open_bit: on }),
    "lever behind a stone": (s, on) => { s(1, 0, 0, "minecraft:stone"); s(2, 0, 0, "minecraft:lever", { lever_direction: "east", open_bit: on }); },
    "block of redstone above": (s, on) => s(0, 1, 0, on ? "minecraft:redstone_block" : "minecraft:air"),
    "block of redstone below": (s, on) => s(0, -1, 0, on ? "minecraft:redstone_block" : "minecraft:stone"),
    "torch beside": (s, on) => s(1, 0, 0, on ? "minecraft:redstone_torch" : "minecraft:air", on ? { torch_facing_direction: "top" } : undefined),
    "dust that leads to it": (s, on) => { s(1, 0, 0, "minecraft:redstone_wire"); s(2, 0, 0, on ? "minecraft:redstone_block" : "minecraft:air"); },
    "dust on a stone beside": (s, on) => { s(1, 0, 0, "minecraft:stone"); s(1, 1, 0, "minecraft:redstone_wire"); s(2, 1, 0, on ? "minecraft:redstone_block" : "minecraft:air"); },
    repeater: (s, on) => { s(1, 0, 0, on ? "minecraft:powered_repeater" : "minecraft:unpowered_repeater", { "minecraft:cardinal_direction": "east" }); s(2, 0, 0, on ? "minecraft:redstone_block" : "minecraft:air"); },
    "torch below a stone": (s, on) => { s(1, 0, 0, "minecraft:stone"); s(1, -1, 0, on ? "minecraft:redstone_torch" : "minecraft:stone", on ? { torch_facing_direction: "top" } : undefined); },
  }, bad = [], kinds = ["electric_macerator", "lv_storage_unit"];
  const names = Object.keys(setups), ms = [];
  for (const [i, n] of names.entries()) for (const [k, id] of ["minecraft:redstone_lamp", ...kinds].entries()) {
    const x = (i % 5) * 6, y = 1 + k * 4, z = Math.floor(i / 5) * 6;
    for (let a = -1; a < 4; a++) for (let c = -1; c < 2; c++) for (const f of [-1, -2]) t.set(x + a, y + f, z + c, "minecraft:stone");
    t.set(x, y, z, id); ms.push([n, k, x, y, z]);
    if (k) t.inst(x, y, z).install("redstone", NS + "redstone_control_module", 1);
  }
  for (const on of [true, false, true, false]) {
    for (const [n, , x, y, z] of ms) setups[n]((a, b, c, id, st) => t.block(x + a, y + b, z + c).typeId !== id || st ? t.set(x + a, y + b, z + c, id, st) : 0, on);
    await wait(14);
    const lamp = {};
    for (const [n, k, x, y, z] of ms) {
      if (!k) { lamp[n] = t.block(x, y, z).typeId === "minecraft:lit_redstone_lamp"; if (lamp[n] !== on) info(`lamp with ${n}: ${lamp[n]} when ${on}`); continue; }
      const m = t.inst(x, y, z);
      if (m.power > 0 !== lamp[n]) bad.push(`${kinds[k - 1]}, ${n}, ${on ? "on" : "off"}: power ${m.power}, lamp ${lamp[n]}`); else t.checks++;
      if (m.running() !== m.power > 0) bad.push(`${n} running ${m.running()}`);
    }
  }
  none(t, bad, "redstone");
});

test("hoppers beside machines: in, out, stopped by redstone, nothing lost", async (t) => {
  const m = t.put(2, 1, 2, "configurable_chest"); t.set(2, 2, 2, "minecraft:hopper", { facing_direction: 0 }); t.set(2, 3, 2, "minecraft:chest"); t.set(2, 0, 2, "minecraft:hopper", { facing_direction: 5 }); t.set(3, 0, 2, "minecraft:chest");
  t.box(2, 3, 2).setItem(0, stack("minecraft:dirt", 20));
  await wait(300); t.eq([t.box(2, 3, 2).getItem(0)?.amount ?? 0, t.box(3, 0, 2).getItem(0)?.amount], [0, 20], "20 went through chest, hopper, machine, hopper, chest");
  const s = t.put(8, 0, 2, "configurable_chest"); t.set(9, 0, 2, "minecraft:hopper", { facing_direction: 4 }); t.set(9, 0, 3, "minecraft:redstone_block"); await wait(5); t.box(9, 0, 2).setItem(0, stack("minecraft:dirt", 5));
  await wait(40); t.eq(s.counts[0], 0, "stopped by redstone"); t.set(9, 0, 3, "minecraft:air"); await wait(60); t.eq([s.counts[0], t.box(9, 0, 2).getItem(0)?.amount ?? 0], [5, 0], "sideways when free");
  const e = t.put(14, 1, 2, "electric_macerator"); e.cont.setItem(0, stack("minecraft:cobblestone", 10)); t.set(14, 0, 2, "minecraft:hopper", { facing_direction: 0 }); await wait(40);
  t.eq([e.cont.getItem(0)?.amount, t.box(14, 0, 2).emptySlotsCount], [10, 5], "a hopper below leaves the input alone");
});

test("hoppers and barrels, hoppers and the trash can (Java: both have an item capability)", async (t) => {
  const b = t.put(2, 1, 2, "steel_barrel"); b.put("minecraft:dirt", 50); t.set(2, 0, 2, "minecraft:hopper", { facing_direction: 0 });
  const q = t.put(6, 0, 2, "steel_barrel"); t.set(6, 1, 2, "minecraft:hopper", { facing_direction: 0 }); t.box(6, 1, 2).setItem(0, stack("minecraft:dirt", 6));
  t.set(10, 0, 2, "trash_can"); t.set(10, 1, 2, "minecraft:hopper", { facing_direction: 0 }); t.box(10, 1, 2).setItem(0, stack("minecraft:dirt", 6));
  await wait(120);
  const got = [t.box(2, 0, 2).getItem(0)?.amount ?? 0, q.amount, t.box(10, 1, 2).getItem(0)?.amount ?? 0];
  info("hopper out of a barrel / into a barrel / left above the trash can", JSON.stringify(got));
  t.ok(got[0] > 5 && got[1] === 6 && got[2] === 0, "got " + JSON.stringify(got));
});


test("a book on an ore becomes the guidebook (OreBlock.useItemOn)", async (t) => {
  const p = t.player(2, 0, 4); await wait(10); inv(p).clearAll();
  t.set(2, 0, 2, "tin_ore"); inv(p).setItem(0, stack("minecraft:book", 2)); await click(p, t, [2, 0, 2], "South"); await wait(4);
  t.eq([count(p, "minecraft:book"), count(p, "guidebook")], [1, 1], "book and guidebook");
});

test("water, lava and the mod's liquids flow around machines, pipes and blocks without breaking them", async (t) => {
  const ids = ["assembler", "steel_tank", "steel_barrel", "item_pipe", "copper_cable", "forge_hammer", "trash_can", "lv_storage_unit", "steel_item_input_hatch", "tin_ore", "steel_block", "bronze_boiler", "nuclear_reactor"], bad = [];
  for (const [r, liquid] of [W, "minecraft:lava", NS + "crude_oil"].entries()) {
    for (let x = -1; x < 28; x++) for (let z = r * 6; z < r * 6 + 5; z++) if (x === -1 || x === 27 || z === r * 6 || z === r * 6 + 4) for (let y = 0; y < 3; y++) t.set(x, y, z, "minecraft:stone");
    ids.forEach((id, i) => t.set(i * 2 + 1, 0, r * 6 + 2, id));
  }
  await wait(12);
  for (const [r, liquid] of [W, "minecraft:lava", NS + "crude_oil"].entries()) for (let x = 0; x < 27; x += 4) { t.set(x, 1, r * 6 + 1, liquid); t.set(x, 0, r * 6 + 3, liquid); }
  await wait(160);
  for (const r of [0, 1, 2]) ids.forEach((id, i) => { const b = t.block(i * 2 + 1, 0, r * 6 + 2); if (b.typeId !== NS + id) bad.push(`${id} in ${r}: ${b.typeId}`); else t.checks++; });
  none(t, bad, "washed away");
  for (const r of [0, 1, 2]) { const d = {}; for (let x = 2; x < 28; x += 5) Object.assign(d, t.drops(x, 0, r * 6 + 2, 3.5)); t.eq(d, {}, "nothing on the floor"); }
});

test("placing every machine from four sides and from above: front to the player, output away", async (t) => {
  const ids = Object.keys(MACHINES), bad = [], N = 8, looks = [["north", 0, 2], ["south", 0, -2], ["west", 2, 0], ["east", -2, 0]], opp = { north: "south", south: "north", west: "east", east: "west" };
  await Promise.all(Array.from({ length: N }, async (_, k) => {
    const X = (k % 4) * 7 + 2, Z = Math.floor(k / 4) * 9 + 3, p = t.player(X, 0, Z + 2); await wait(5);
    for (let i = k; i < ids.length; i += N) for (const [dir, dx, dz] of looks) {
      const id = ids[i], d = MACHINES[id];
      p.teleport(t.at(X + dx + 0.5, 0, Z + dz + 0.5), { facingLocation: t.at(X + 0.5, 0, Z + 0.5) }); inv(p).clearAll(); inv(p).setItem(0, stack(id)); await wait(2);
      await click(p, t, [X, -1, Z], "Up", { x: 0.5, y: 1, z: 0.5 });
      const b = t.block(X, 0, Z); if (b.typeId !== NS + id) { bad.push(`${id} not placed ${b.typeId}`); continue; }
      const m = t.inst(X, 0, Z); m.readStates();
      if (d.face && DIR[m.facing] !== opp[dir]) bad.push(`${id} looking ${dir}: front ${DIR[m.facing]}`); else t.checks++;
      if (d.out && DIR[m.out] !== dir) bad.push(`${id} looking ${dir}: output ${DIR[m.out]}`); else t.checks++;
      if (inv(p).getItem(0)) bad.push(`${id} still in the hand`);
      b.setType("minecraft:air"); await wait(1); clearItems(t, X, 0, Z, 3);
    }
  }));
  const p = t.player(3, 0, 25); await wait(5); inv(p).setItem(0, stack("lv_storage_unit")); await wait(2);
  inv(p).clearAll(); inv(p).setItem(0, stack("lv_storage_unit")); p.selectedSlotIndex = 0; p.teleport(t.at(3.5, 0, 25.4)); await wait(3); p.lookAtLocation(t.at(3.5, 0, 24.9)); await wait(5); info("view", JSON.stringify(p.getViewDirection()), JSON.stringify(p.location)); await click(p, t, [3, -1, 24], "Up", { x: 0.5, y: 1, z: 0.9 }); info("there", t.block(3, 0, 24).typeId, inv(p).getItem(0)?.typeId); const q = t.inst(3, 0, 24); q?.readStates();
  t.eq(DIR[q?.out], "down", "looking down: the output points down");
  none(t, bad, "placing"); info(`${ids.length} machines`);
});

test("all 108 furnace recipes of the Java mod work in the furnace and the blast furnace", async (t) => {
  const jobs = [];
  for (const [k, box] of [["smelting", "minecraft:furnace"], ["blasting", "minecraft:blast_furnace"]]) for (const [id, inputs, out] of COOK[k]) for (const i of inputs) if (i.startsWith("minecraft:") || i.startsWith(NS)) jobs.push([k, box, id, i, out]);
  const bad = []; let at = 0;
  const spot = (i) => [i % 28, Math.floor(i / 28 / 28), Math.floor(i / 28) % 28];
  jobs.forEach(([, box, , i], n) => { const p = spot(n); t.set(...p, box); const c = t.box(...p); try { c.setItem(1, stack("minecraft:coal", 2)); c.setItem(0, stack(i)); } catch (e) { bad.push(`${i} ${e}`); } });
  await wait(230);
  jobs.forEach(([k, , id, i, out], n) => { const s = t.box(...spot(n)).getItem(2); if (s?.typeId !== out || s.amount !== 1) bad.push(`${k} ${i} -> ${s?.typeId}, Java ${out}`); else { at++; t.checks++; } });
  info(`${at} of ${jobs.length} furnaces done`); none(t, bad, "furnaces");
});

test("fuels of the mod burn as long as in Java", async (t) => {
  const java = { coal_dust: 1600, carbon_dust: 6400, carbon_tiny_dust: 640, coal_crushed_dust: 1600, coal_tiny_dust: 160, coke: 6400, coke_block: 57600, coke_dust: 6400, guidebook: 300, lignite_coal: 1600, lignite_coal_block: 16000, lignite_coal_crushed_dust: 1600, lignite_coal_dust: 1600, lignite_coal_tiny_dust: 160 }, ids = Object.keys(java), bad = [];
  t.eq(ids.filter((i) => FUELS[NS + i] !== java[i]), [], "the table for boilers and pipes");
  ids.forEach((id, i) => { t.set(i * 2, 0, 0, "minecraft:furnace"); const c = t.box(i * 2, 0, 0); c.setItem(0, stack("minecraft:cobblestone", 20)); c.setItem(1, stack(id, 1)); });
  const lit = (i) => t.block(i * 2, 0, 0).typeId === "minecraft:lit_furnace";
  await wait(10); ids.forEach((id, i) => { if (!lit(i)) bad.push(id + " does not light"); });
  const out = ids.map(() => 0), from = system.currentTick;
  for (let k = 10; k <= 700; k++) { await wait(1); ids.forEach((id, i) => { if (!out[i] && !lit(i)) out[i] = k; }); }
  info("burnt out after", JSON.stringify(Object.fromEntries(ids.map((id, i) => [id, out[i]]))));
  ids.forEach((id, i) => { const w = java[id]; if (w <= 700 ? Math.abs(out[i] - w) > 8 : out[i]) bad.push(`${id}: ${out[i]}, Java ${w}`); });
  none(t, bad, "fuel");
});

test("industrialist: only a jobless adult, a new one after the old one is gone, one per hammer", async (t) => {
  t.set(4, 0, 4, "forge_hammer");
  for (let y = 0; y < 3; y++) for (let x = 0; x < 10; x++) for (let z = 1; z < 10; z++) if (!x || x === 9 || z === 1 || z === 9) t.set(x, y, z, "minecraft:stone");
  const baby = t.dim.spawnEntity("minecraft:villager_v2", t.at(6, 0, 6), { spawnEvent: "minecraft:entity_born" }), adult = async (x, z) => { for (;;) { const v = t.dim.spawnEntity("minecraft:villager_v2", t.at(x + 0.5, 0, z + 0.5), { spawnEvent: "minecraft:spawn_from_village" }); await wait(2); if (v.getComponent("minecraft:variant")?.value === 0 && !v.getComponent("minecraft:is_baby")) return v; v.remove(); } }, unused = (x, z) => { for (let i = 0; i < 400; i++) { const v = t.dim.spawnEntity("minecraft:villager_v2", t.at(x, 0, z), { spawnEvent: "minecraft:spawn_from_village" }); if (true) return v; } throw new Error("no jobless villager"); }, grown = await adult(7, 6);
  const near = (type) => t.dim.getEntities({ type, location: t.at(4, 0, 4), maxDistance: 20 });
  const job = grown.getComponent("minecraft:variant")?.value; info("villager variant", job, "baby", !!baby.getComponent("minecraft:is_baby"));
  grown.nameTag = "Bob"; for (let i = 0; i < 14 && grown.isValid; i++) { await wait(10); if (i % 4 === 0) info("villager", grown.isValid && JSON.stringify([grown.location, !!grown.getComponent("minecraft:is_baby")]), t.block(4, 0, 4).typeId); } await wait(3); info("traders", near(TRADER).length);
  t.eq(near(TRADER).length, 1, "hired by itself"); t.eq(near(TRADER)[0].nameTag, "Bob", "name kept"); t.ok(near("minecraft:villager_v2").some((v) => v.id === baby.id), "the baby stays");
  const second = await adult(2, 6); await wait(110); t.ok(second.isValid && near(TRADER).length === 1, "one per hammer");
  near(TRADER)[0].remove(); await wait(120); t.eq([near(TRADER).length, second.isValid], [1, false], "the next one takes over");
});

test("vein sizes: the mod's features against Java's OreFeature", async (t) => {
  const java = (size) => { let sum = 0; for (let n = 0; n < 300; n++) {
    const a = Math.random() * Math.PI, f = size / 8, x0 = Math.sin(a) * f, z0 = Math.cos(a) * f, y0 = Math.floor(Math.random() * 3) - 2, y1 = Math.floor(Math.random() * 3) - 2, set = new Set(), s = [];
    for (let k = 0; k < size; k++) { const p = k / size, d = Math.random() * size / 16; s.push([x0 - 2 * x0 * p, y0 + (y1 - y0) * p, z0 - 2 * z0 * p, ((Math.sin(Math.PI * p) + 1) * d + 1) / 2]); }
    for (const [x, y, z, r] of s) for (let i = Math.floor(x - r); i <= x + r; i++) for (let j = Math.floor(y - r); j <= y + r; j++) for (let k = Math.floor(z - r); k <= z + r; k++) if ((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2 + (k + 0.5 - z) ** 2 < r * r) set.add(`${i},${j},${k}`);
    sum += set.size; } return sum / 300; };
  const S = { antimony: 5, bauxite: 7, lead: 8, lignite_coal: 17, monazite: 3, nickel: 6, salt: 6, tin: 9, tungsten: 5, uranium: 5 }, got = {}, bad = [];
  for (const [o, size] of Object.entries(S)) for (const deep of ["", "deepslate_"]) {
    const id = `${NS}${deep}${o}_ore`, v = new BlockVolume(t.at(0, 0, 0), t.at(26, 19, 26)); let n = 0;
    t.dim.fillBlocks(v, deep ? "minecraft:deepslate" : "minecraft:stone");
    for (let k = 0; k < 40; k++) { try { t.dim.placeFeature(`${id}_feature`, t.at(8 + (k % 3), 8 + (k % 4), 8 + (k % 5)), true); } catch { /* nothing placed */ }
      const c = [...t.dim.getBlocks(v, { includeTypes: [id] }, true).getBlockLocationIterator()]; n += c.length; for (const p of c) t.dim.getBlock(p).setType(deep ? "minecraft:deepslate" : "minecraft:stone"); if (k % 8 === 7) await wait(1); }
    const w = java(size); got[deep + o] = [+(n / 40).toFixed(1), +w.toFixed(1)]; if (Math.abs(n / 40 - w) > Math.max(1.2, w * 0.35)) bad.push(`${deep}${o}: ${n / 40}, Java ${w.toFixed(1)}`); else t.checks++;
  }
  t.dim.fillBlocks(new BlockVolume(t.at(0, 0, 0), t.at(26, 19, 26)), "minecraft:air");
  info("blocks per vein [here, Java]", JSON.stringify(got)); none(t, bad, "vein size");
});
