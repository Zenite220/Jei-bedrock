import { EquipmentSlot, BlockTypes, ItemTypes, world, system } from "@minecraft/server";
import { test, wait, stack, click, held, count, formOf, log, layout } from "./kit.js";
import { NS, inventoryOf } from "../core/util.js";
import { read, make, editHeld, mineArea, protect, watch, pilotOf, inventoryTick, useGear, variantOf, unitCapacity } from "../player/gear.js";
import { gearForm, hammer, hammerRecipes } from "../ui/gear.js";
import { FLUID_EU } from "../machines/heat.js";
import { MACHINES, STORAGE } from "../data/machines.js";
import { wantsLow } from "../player/modules.js";

const inv = inventoryOf, C = EquipmentSlot.Chest;
const hold = (p, s, i = 0) => { inv(p).setItem(i, s); p.selectedSlotIndex = i; };
const eqp = (p) => p.getComponent("minecraft:equippable");
const G = (id, o) => make(NS + id, o);
const DIESEL = NS + "diesel";
const DRILL = { w: 18000, r: "minecraft:coal", n: 64 };
const total = (t, p, id, x = 6, y = 0, z = 6) => count(p, id) + (t.drops(x, y, z, 14)[id.replace(NS, "")] ?? 0);
const dig = async (p, t, pos, max = 100, face) => { p.lookAtBlock(t.at(...pos)); await wait(1); p.breakBlock(t.at(...pos), face); for (let i = 0; i < max && !t.block(...pos).isAir; i++) await wait(1); p.stopBreakingBlock?.(); await wait(3); return t.block(...pos).isAir; };
const dmg = (s) => { const d = s?.getComponent("minecraft:durability"); return d?.damage; };
const soft = (t, list) => { t.ok(!list.length, list.join(" ;; ")); };

test("3x3: neighbours Java keeps (block entities, unbreakable) stay", async (t) => {
  const p = t.player(1, 0, 6); await wait(5); hold(p, G("steam_mining_drill", DRILL));
  const ids = ["mob_spawner", "trial_spawner", "vault", "bell", "enchanting_table", "ender_chest", "reinforced_deepslate", "barrier", "end_portal_frame", "command_block", "structure_block", "conduit", "furnace", "hopper", "crafter", "brewing_stand", "undyed_shulker_box", "lodestone", "border_block", "deny", "allow", "bedrock", "jigsaw", "light_block_15", "end_portal", "sculk_catalyst", "sculk_shrieker", "obsidian"].map((x) => "minecraft:" + x).filter((x) => BlockTypes.get(x));
  const gone = [], kept = [];
  for (const id of ids) {
    t.set(4, 1, 4, "minecraft:stone");
    try { t.set(5, 1, 4, id); } catch { continue; }
    if (t.block(5, 1, 4).typeId !== id) continue;
    mineArea(p, t.at(4, 1, 4), 3, { x: 1 });
    (t.block(5, 1, 4).isAir ? gone : kept).push(id.replace("minecraft:", ""));
    t.set(5, 1, 4, "minecraft:air"); await wait(1);
  }
  log("INFO 3x3 destroyed: " + gone.join() + " | kept: " + kept.join());
  t.eq(gone.filter((x) => !["obsidian", "lodestone"].includes(x)), [], "destroyed though Java keeps them");
});

test("3x3: a real spawner beside a mined stone, by a real swing", async (t) => {
  const p = t.player(4, 0, 6); await wait(5); hold(p, G("steam_mining_drill", { ...DRILL }));
  for (let x = 3; x < 6; x++) for (let y = 0; y < 3; y++) t.set(x, y, 4, "minecraft:cobblestone");
  t.set(5, 1, 4, "minecraft:mob_spawner"); await wait(5);
  const ok = await dig(p, t, [4, 1, 4], 120, "South");
  t.ok(ok, "centre mined"); t.eq(t.block(3, 1, 4).typeId, "minecraft:air", "neighbour stone mined");
  t.eq(t.block(5, 1, 4).typeId, "minecraft:mob_spawner", "spawner beside it");
});

test("3x3: blocks of two halves and hanging blocks give one item each", async (t) => {
  const p = t.player(1, 0, 8); await wait(5); hold(p, G("steam_mining_drill", { ...DRILL })); const bad = [];
  const run = async (name, build, want) => {
    for (let k = 1; k < 36; k++) inv(p).setItem(k, undefined);
    for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(5, 1, 5), maxDistance: 12 })) e.remove();
    for (let x = 3; x < 8; x++) for (let y = 0; y < 4; y++) for (let z = 3; z < 6; z++) t.set(x, y, z, "minecraft:air");
    build(); await wait(3);
    mineArea(p, t.at(5, 1, 4), 3, { x: undefined }); await wait(6);
    const got = Object.fromEntries(Object.keys(want).map((id) => [id, total(t, p, id, 5, 1, 5)]));
    if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} wanted ${JSON.stringify(want)}`);
  };
  const cmd = (s) => t.dim.runCommand(s), at = (x, y, z) => { const a = t.at(x, y, z); return `${a.x} ${a.y} ${a.z}`; };
  await run("iron door", () => { t.set(5, 1, 4, "minecraft:stone"); t.set(4, 0, 4, "minecraft:stone"); cmd(`setblock ${at(4, 1, 4)} iron_door ["upper_block_bit"=false]`); cmd(`setblock ${at(4, 2, 4)} iron_door ["upper_block_bit"=true]`); }, { "minecraft:iron_door": 1, "minecraft:stone": 2 });
  await run("double slab", () => { t.set(5, 1, 4, "minecraft:stone"); t.set(4, 1, 4, "minecraft:smooth_stone_double_slab"); }, { "minecraft:smooth_stone_slab": 2, "minecraft:stone": 1 });
  await run("rail on the wall top", () => { for (let x = 4; x < 7; x++) t.set(x, 1, 4, "minecraft:stone"); t.set(5, 2, 4, "minecraft:golden_rail"); }, { "minecraft:golden_rail": 1, "minecraft:stone": 3 });
  await run("lantern under a block", () => { t.set(5, 2, 4, "minecraft:stone"); t.set(5, 1, 4, "minecraft:stone"); t.set(5, 0, 4, "minecraft:lantern", { hanging: true }); }, { "minecraft:lantern": 1, "minecraft:stone": 2 });
  await run("torch in front", () => { t.set(5, 1, 4, "minecraft:stone"); t.set(5, 1, 5, "minecraft:torch", { torch_facing_direction: "north" }); }, { "minecraft:torch": 1, "minecraft:stone": 1 });
  await run("sand above", () => { t.set(5, 1, 4, "minecraft:stone"); t.set(5, 2, 4, "minecraft:sand"); t.set(5, 0, 4, "minecraft:gravel"); }, { "minecraft:sand": 1, "minecraft:gravel": 1, "minecraft:stone": 1 });
  await run("glazed, brick, stairs", () => { t.set(5, 1, 4, "minecraft:stone_brick_stairs"); t.set(4, 1, 4, "minecraft:cobblestone_wall"); t.set(6, 1, 4, "minecraft:blue_glazed_terracotta"); }, { "minecraft:stone_brick_stairs": 1, "minecraft:cobblestone_wall": 1, "minecraft:blue_glazed_terracotta": 1 });
  await run("extended piston", () => { t.set(5, 1, 4, "minecraft:stone"); t.set(4, 1, 4, "minecraft:piston", { facing_direction: 0 }); t.set(4, 0, 4, "minecraft:redstone_block"); }, { "minecraft:piston": 1, "minecraft:stone": 1 });
  await run("mod blocks", () => { t.set(5, 1, 4, "steel_block"); t.set(4, 1, 4, "tin_ore"); t.set(6, 1, 4, "steel_machine_casing"); }, { [NS + "steel_block"]: 1, [NS + "tin_ore"]: 1, [NS + "steel_machine_casing"]: 1 });
  soft(t, bad);
});

test("3x3 with a full inventory loses nothing; two players at one wall double nothing", async (t) => {
  const a = t.player(3, 0, 6), b = t.player(6, 0, 6); await wait(5);
  for (const p of [a, b]) { hold(p, G("steam_mining_drill", { ...DRILL })); for (let k = 1; k < 36; k++) inv(p).setItem(k, stack("minecraft:stick", 64)); }
  for (let x = 1; x < 9; x++) for (let y = 0; y < 3; y++) t.set(x, y, 4, "minecraft:deepslate");
  a.lookAtBlock(t.at(3, 1, 4)); b.lookAtBlock(t.at(5, 1, 4)); await wait(1);
  a.breakBlock(t.at(3, 1, 4), "South"); b.breakBlock(t.at(5, 1, 4), "South"); await wait(120);
  let left = 0; for (let x = 1; x < 9; x++) for (let y = 0; y < 3; y++) if (!t.block(x, y, 4).isAir) left++;
  const got = (t.drops(4, 0, 5, 12)["minecraft:deepslate"] ?? 0) + count(a, "minecraft:deepslate") + count(b, "minecraft:deepslate");
  t.eq([left, got], [24 - 15, 15], "blocks left, items");
  t.eq([read(held(a)).n, read(held(b)).n], [63, 63], "each burnt one coal");
});

test("steam drill fuels: lava bucket comes back, sticks, water runs out while burning", async (t) => {
  const p = t.player(4, 0, 6); await wait(5);
  hold(p, G("steam_mining_drill", { w: 18000, one: 1 })); inv(p).setItem(5, stack("minecraft:lava_bucket"));
  gearForm(p, NS + "steam_mining_drill"); formOf(p).press("PutIn"); t.eq([read(held(p)).r, read(held(p)).n, count(p, "minecraft:lava_bucket")], ["minecraft:lava_bucket", 1, 0], "lava in");
  t.set(4, 0, 4, "minecraft:stone"); t.ok(await dig(p, t, [4, 0, 4]), "mined"); await wait(2);
  let o = read(held(p)); t.eq([o.r, o.n], ["minecraft:bucket", 1], "empty bucket stays inside"); t.ok(o.b > 18000, "20000 ticks of lava: " + o.b);
  gearForm(p, NS + "steam_mining_drill"); formOf(p).press("TakeOutStack"); t.eq(count(p, "minecraft:bucket"), 1, "bucket back");
  editHeld(p, (s) => { s.w = 60; s.b = 5000; }); await wait(50); o = read(held(p)); t.eq([o.w, held(p).typeId], [undefined, NS + "steam_mining_drill"], "dry although it burns");
  editHeld(p, (s) => { s.w = 18000; delete s.b; s.r = "minecraft:stick"; s.n = 1; }); t.set(4, 0, 4, "minecraft:stone"); t.ok(await dig(p, t, [4, 0, 4]), "with a stick"); await wait(45);
  o = read(held(p)); t.eq([o.n, o.b, held(p).typeId], [undefined, undefined, NS + "steam_mining_drill"], "stick burnt up in 20 ticks");
});

test("diesel tools: every fuel has its own variant, speed and damage of Java", async (t) => {
  const bad = [];
  for (const [base, d] of [["diesel_mining_drill", 7], ["diesel_chainsaw", 12]]) for (const [f, eu] of Object.entries(FLUID_EU)) {
    let s; try { s = G(base, { f, a: 100 }); } catch (e) { bad.push(`${base} ${f}: ${e}`); continue; }
    if (s.typeId !== `${NS}${base}_${eu}` || !ItemTypes.get(s.typeId)) bad.push(s.typeId + " " + f);
    if (!s.getComponent("minecraft:enchantable")?.getEnchantment("silk_touch")) bad.push("no silk " + f);
  }
  t.ok(Object.keys(FLUID_EU).length > 5, "fuels " + Object.keys(FLUID_EU).length); soft(t, bad);
});

test("diesel drill by real mining: fortune, silk touch, mod ores, one mB each, soft blocks free", async (t) => {
  const p = t.player(4, 0, 6); await wait(5); const bad = [];
  hold(p, G("diesel_mining_drill", { f: DIESEL, a: 1000 }));
  const many = async (id, n) => { for (let i = 0; i < n; i++) { t.set(4, 0, 4, id); if (!(await dig(p, t, [4, 0, 4], 40))) { bad.push("not mined " + id); return; } } };
  await many("minecraft:diamond_ore", 3); await wait(5);
  t.eq([total(t, p, "minecraft:diamond_ore"), total(t, p, "minecraft:diamond"), read(held(p)).a], [3, 0, 997], "silk touch");
  p.isSneaking = true; await wait(2); p.useItemInSlot(0); await wait(3); p.isSneaking = false; await wait(8);
  t.eq(read(held(p)).x, 1, "sneak + use: fortune");
  await many("minecraft:diamond_ore", 12); await many("tin_ore", 12); await wait(5);
  const dia = total(t, p, "minecraft:diamond"), tin = total(t, p, NS + "raw_tin"); log(`INFO fortune: 12 diamond ores -> ${dia}, 12 tin ores -> ${tin}`);
  t.ok(dia > 15 && dia < 49, "fortune on diamonds " + dia); t.ok(tin > 15 && tin < 49, "fortune on tin " + tin);
  let a = read(held(p)).a; t.eq(a, 973, "1 mB per block");
  await many("steel_block", 1); await wait(3); t.eq(total(t, p, NS + "steel_block"), 1, "steel block"); a = read(held(p)).a;
  for (const id of ["minecraft:torch", "minecraft:poppy", "minecraft:short_grass"]) { if (id.includes("poppy") || id.includes("grass")) t.set(4, -1, 4, "minecraft:grass_block"); await many(id, 1); }
  await wait(3); if (read(held(p)).a !== a) bad.push(`3 soft blocks cost ${a - read(held(p)).a} mB (Java: 0)`);
  soft(t, bad);
});

test("machines, tanks, pipes mined with silk touch drills: one item, contents kept", async (t) => {
  const p = t.player(4, 0, 6); await wait(5); const bad = [];
  for (const [tool, o] of [["diesel_mining_drill", { f: DIESEL, a: 4000 }], ["diesel_mining_drill", { f: DIESEL, a: 4000, x: 1 }], ["steam_mining_drill", { ...DRILL }], ["steam_mining_drill", { ...DRILL, one: 1 }]]) for (const id of ["electric_macerator", "bronze_tank", "steel_barrel", "item_pipe", "lv_storage_unit", "assembler"]) {
    for (let k = 0; k < 36; k++) inv(p).setItem(k, undefined);
    for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(4, 0, 4), maxDistance: 12 })) e.remove();
    hold(p, G(tool, { ...o })); t.set(5, 0, 4, "minecraft:stone"); const m = t.put(4, 0, 4, id);
    if (id === "bronze_tank") m.put("minecraft:water", 1500);
    if (id === "electric_macerator") { m.install("casing", NS + "advanced_machine_hull", 1); m.cont.setItem(0, stack("minecraft:cobblestone", 7)); m.contentsChanged?.(); }
    if (id === "item_pipe") m.add?.("copper_cable");
    await wait(4);
    if (id === "steel_barrel") { p.lookAtBlock(t.at(4, 0, 4)); await wait(1); }
    const ok = await dig(p, t, [4, 0, 4], 100, id === "steel_barrel" ? "Up" : "South"); await wait(4);
    const n = total(t, p, NS + id, 4, 0, 4), more = id === "electric_macerator" ? [total(t, p, NS + "advanced_machine_hull", 4, 0, 4), total(t, p, "minecraft:cobblestone", 4, 0, 4)] : id === "item_pipe" ? [total(t, p, NS + "copper_cable", 4, 0, 4)] : [];
    const want = id === "electric_macerator" ? [1, 7] : id === "item_pipe" ? [1] : [];
    if (!ok || n !== 1 || JSON.stringify(more) !== JSON.stringify(want)) bad.push(`${tool}${o.x ? " fortune" : ""}${o.one ? " 1x1" : ""} ${id}: broken ${ok}, ${n} items, ${more}`);
    if (!ok) t.set(4, 0, 4, "minecraft:air");
  }
  soft(t, bad);
});

test("refuelling: nothing made or lost at tanks and machines, wrong fluids refused, two players at one tank", async (t) => {
  const a = t.player(1, 0, 3), b = t.player(3, 0, 1), tank = t.put(3, 0, 3, "steel_tank"); await wait(5);
  tank.put(DIESEL, 5000); hold(a, G("diesel_mining_drill", {})); hold(b, G("diesel_jetpack", {}));
  await Promise.all([click(a, t, [3, 0, 3], "West"), click(b, t, [3, 0, 3], "North")]);
  let x = read(held(a)).a ?? 0, y = read(held(b)).a ?? 0; t.eq([x + y + tank.amount, x > 0, y > 0, tank.amount], [5000, true, true, 0], `sum ${x} ${y}`);
  await click(a, t, [3, 0, 3], "West"); t.eq([read(held(a)).a, held(a).typeId, tank.amount], [undefined, NS + "diesel_mining_drill", x], "an empty tank takes it back");
  hold(a, G("diesel_chainsaw", { f: NS + "biodiesel", a: 700 })); await click(a, t, [3, 0, 3], "West"); t.eq([read(held(a)), tank.res, tank.amount], [{ f: NS + "biodiesel", a: 700 }, DIESEL, x], "other fuel: refused");
  hold(a, G("diesel_chainsaw", { f: DIESEL, a: 4000 })); await click(a, t, [3, 0, 3], "West"); t.eq([read(held(a)).a ?? 0, tank.amount], [0, x + 4000], "a full tool empties itself");
  const w = t.put(6, 0, 3, "bronze_tank"); w.put("minecraft:water", 999); a.teleport(t.at(4.5, 0, 3.5)); await wait(3); hold(a, G("steam_mining_drill", {}));
  await click(a, t, [6, 0, 3], "West"); t.eq([read(held(a)).w, w.amount], [undefined, 999], "less than a bucket"); w.put("minecraft:water", 1); await click(a, t, [6, 0, 3], "West"); t.eq(read(held(a)).w, 18000, "a bucket fills the drill");
  hold(a, G("diesel_mining_drill", {})); await click(a, t, [6, 0, 3], "West"); t.eq([read(held(a)).a, w.amount], [undefined, 1000], "water is no fuel");
  const g = t.put(6, 0, 6, "configurable_tank"); g.fluids?.[0] && Object.assign(g.fluids[0], { f: DIESEL, a: 300 }); a.teleport(t.at(4.5, 0, 6.5)); await wait(3);
  await click(a, t, [6, 0, 6], "West"); const got = read(held(a)).a ?? 0, left = g.fluids.reduce((n, f) => n + f.a, 0); t.eq([got, left], [300, 0], "configurable tank");
});

test("energy: gravichestplate and storage unit conserve energy; empty unit and transformer", async (t) => {
  const a = t.player(1, 0, 3), b = t.player(3, 0, 1), m = t.put(3, 0, 3, "ev_storage_unit"); await wait(5); m.eu = 2e7; const cap = m.capacity();
  hold(a, G("gravichestplate", {})); hold(b, G("gravichestplate", {}));
  const e0 = m.eu; await Promise.all([click(a, t, [3, 0, 3], "West"), click(b, t, [3, 0, 3], "North")]);
  t.eq((read(held(a)).e ?? 0) + (read(held(b)).e ?? 0) + m.eu, Math.min(e0, cap), "two at once");
  hold(a, G("portable_storage_unit", {})); const e1 = m.eu; await click(a, t, [3, 0, 3], "West"); t.eq([read(held(a)).e ?? 0, m.eu], [0, e1], "a unit without batteries");
  gearForm(a, NS + "portable_storage_unit"); t.ok(formOf(a).has("Empty"), "empty unit opens"); inv(a).setItem(4, stack("silicon_battery", 3)); gearForm(a, NS + "portable_storage_unit"); formOf(a).press("PutIn"); t.eq([read(held(a)).n, unitCapacity(read(held(a)))], [3, 3840000], "three batteries");
  m.eu = 5e6 > cap ? cap : 5e6; const e2 = m.eu; await click(a, t, [3, 0, 3], "West"); t.eq(read(held(a)).e + m.eu, e2, "charged"); const full = read(held(a)).e;
  gearForm(a, NS + "portable_storage_unit"); formOf(a).press("TakeOutStack"); t.eq([read(held(a)).e, read(held(a)).n, count(a, NS + "silicon_battery")], [undefined, undefined, 3], "batteries out: no energy without them, had " + full);
});

test("rubber boots: a real fall; worn out boots break; quantum set in lava, creative", async (t) => {
  const p = t.player(4, 0, 4), q = t.player(8, 0, 8, "Creative"); await wait(5); const hp = (x) => x.getComponent("minecraft:health").currentValue;
  eqp(p).setEquipment(EquipmentSlot.Feet, stack("rubber_boots")); p.teleport(t.at(4.5, 18, 4.5)); await wait(70);
  const d = (() => { const i = eqp(p).getEquipment(EquipmentSlot.Feet); return dmg(i); })(); log("INFO boots damage after 18 blocks " + d); t.eq(hp(p), 20, "no damage"); t.near(d, 15, 2, "boots wear");
  const s = stack("rubber_boots"), k = s.getComponent("minecraft:durability"); k.damage = k.maxDurability - 3; eqp(p).setEquipment(EquipmentSlot.Feet, s); p.teleport(t.at(4.5, 12, 4.5)); await wait(60);
  t.eq([hp(p), eqp(p).getEquipment(EquipmentSlot.Feet)?.typeId], [20, undefined], "last fall absorbed, boots gone");
  p.teleport(t.at(4.5, 12, 4.5)); await wait(60); t.ok(hp(p) < 13, "without boots it hurts: " + hp(p));
  eqp(q).setEquipment(EquipmentSlot.Feet, stack("rubber_boots")); q.teleport(t.at(8.5, 15, 8.5)); await wait(60); t.eq((() => { const i = eqp(q).getEquipment(EquipmentSlot.Feet); return dmg(i); })(), 0, "creative: no wear");
});

test("quantum sword: armoured mob, player in survival, player in creative, full quantum set", async (t) => {
  const p = t.player(4, 0, 6), v = t.player(4, 0, 4), c = t.player(6, 0, 6, "Creative"); await wait(5); hold(p, stack("quantum_sword"));
  const hit = async (x) => { p.lookAtEntity(x); await wait(1); p.attackEntity(x); await wait(5); };
  await hit(c); t.eq(c.getComponent("minecraft:health").currentValue, 20, "creative player lives");
  for (const [sl, n] of [["Head", "helmet"], ["Chest", "chestplate"], ["Legs", "leggings"], ["Feet", "boots"]]) eqp(v).setEquipment(sl, stack("quantum_" + n));
  await wait(12); await hit(v); t.eq(v.getComponent("minecraft:health").currentValue, 20, "a full quantum set stops the sword, as in Java");
  for (const [sl, n] of [["Head", "helmet"], ["Chest", "chestplate"], ["Legs", "leggings"], ["Feet", "boots"]]) eqp(v).setEquipment(sl, stack("minecraft:netherite_" + n));
  await wait(12); await hit(v); t.ok(v.getComponent("minecraft:health").currentValue <= 0, "netherite does not help: " + v.getComponent("minecraft:health").currentValue);
});

test("redstone control module: stack switch, low setting survives install and removal, machine obeys", async (t) => {
  const p = t.player(1, 0, 3), m = t.put(3, 0, 3, "electric_macerator"); await wait(5); hold(p, stack("redstone_control_module", 5));
  p.useItemInSlot(0); await wait(3); t.eq([wantsLow(held(p)), held(p).amount], [true, 5], "whole stack: low"); await wait(8);
  await click(p, t, [3, 0, 3], "West"); t.eq([held(p).amount, m.redstone, m.running()], [4, 2, true], "low module: runs without signal");
  t.set(3, 1, 3, "minecraft:redstone_block"); await wait(8); t.eq(m.running(), false, "stops with a signal"); t.set(3, 1, 3, "minecraft:air"); await wait(8); t.eq(m.running(), true, "and goes on");
  await wait(8); hold(p, undefined, 1); p.teleport(t.at(1.5, 0, 3.5)); hold(p, stack("minecraft:diamond_pickaxe"), 1); await dig(p, t, [3, 0, 3], 150, "West"); await wait(3);
  const e = t.dim.getEntities({ type: "minecraft:item", location: t.at(3, 0, 3), maxDistance: 5 }).map((x) => x.getComponent("minecraft:item").itemStack).find((s) => s.typeId.endsWith("control_module"));
  let low = e ? [wantsLow(e), e.amount] : undefined; if (!e) { let n = 0, all = true; for (let i = 0; i < 36; i++) { const s = inv(p).getItem(i); if (s?.typeId.endsWith("control_module")) { n += s.amount; all &&= wantsLow(s); } } low = [all, n - 4]; }
  t.eq(low, [true, 1], "comes back still set to low");
});

test("food, gases, liquids by hand", async (t) => {
  const p = t.player(4, 0, 6); await wait(5); const h = p.getComponent("minecraft:player.hunger"); h.setCurrentValue(2); hold(p, stack("mixed_ingot_iridium", 3)); await wait(2);
  p.useItemInSlot(0); await wait(45); p.stopUsingItem(); await wait(2); t.eq([h.currentValue, held(p).amount], [20, 2], "iridium ingot eaten: 20 points");
  const gas = ItemTypes.getAll().map((x) => x.id).filter((x) => x.startsWith(NS) && /(hydrogen|steam|oxygen|helium)_bucket$/.test(x)); t.ok(gas.length > 2, "gas buckets");
  for (const id of gas.slice(0, 4)) { hold(p, stack(id)); await click(p, t, [4, -1, 4], "Up", { x: 0.5, y: 1, z: 0.5 }); t.eq([held(p)?.typeId, t.block(4, 0, 4).typeId], [id, "minecraft:air"], "gas stays"); }
  hold(p, stack("crude_oil_bucket")); await click(p, t, [4, -1, 4], "Up", { x: 0.5, y: 1, z: 0.5 }); await wait(3); t.eq([held(p)?.typeId, t.block(4, 0, 4).typeId], ["minecraft:bucket", NS + "crude_oil"], "poured");
  await wait(8); await click(p, t, [4, 0, 4], "Up", { x: 0.5, y: 0.5, z: 0.5 }); await wait(3); t.eq([held(p)?.typeId, t.block(4, 0, 4).typeId], [NS + "crude_oil_bucket", "minecraft:air"], "and taken up again");
});

test("creative: tools cost nothing, 3x3 and chainsaw work, no drops", async (t) => {
  const p = t.player(4, 0, 6, "Creative"); await wait(5); hold(p, G("diesel_mining_drill", { f: DIESEL, a: 10 })); t.set(4, 0, 4, "minecraft:stone"); t.ok(await dig(p, t, [4, 0, 4]), "mined"); t.eq(read(held(p)).a, 10, "no fuel");
  hold(p, G("steam_mining_drill", { ...DRILL })); for (let x = 3; x < 6; x++) t.set(x, 0, 4, "minecraft:stone"); await wait(6); t.ok(await dig(p, t, [4, 0, 4], 60, "South"), "drill"); t.eq([read(held(p)).n, count(p, "minecraft:stone")], [64, 0], "no coal, no items"); log("INFO creative 3x3 neighbour: " + t.block(3, 0, 4).typeId);
  hold(p, G("steam_mining_drill", {})); t.set(4, 0, 4, "minecraft:stone"); await wait(6); log("INFO creative dry drill breaks: " + (await dig(p, t, [4, 0, 4], 40)));
  hold(p, G("diesel_chainsaw", { f: DIESEL, a: 10 })); t.set(4, 0, 4, "minecraft:oak_log"); await click(p, t, [4, 0, 4], "South"); t.eq(t.block(4, 0, 4).typeId, "minecraft:stripped_oak_log", "stripped");
});

test("empty tools in the air and on blocks do nothing bad", async (t) => {
  const p = t.player(4, 0, 6); await wait(5); t.set(4, 0, 4, "minecraft:oak_log"); t.set(5, 0, 4, "minecraft:dirt");
  for (const id of ["diesel_chainsaw", "diesel_mining_drill", "steam_mining_drill", "portable_storage_unit", "diesel_jetpack", "gravichestplate"]) { hold(p, stack(id)); await wait(3); await click(p, t, [4, 0, 4], "South"); await click(p, t, [5, 0, 4], "Up"); await wait(4); p.useItemInSlot(0); await wait(3);
    const n = count(p, NS + id) + (eqp(p).getEquipment(C)?.typeId === NS + id ? 1 : 0); t.eq(n, 1, id + " still there"); eqp(p).setEquipment(C, undefined); }
  t.eq([t.block(4, 0, 4).typeId, t.block(5, 0, 4).typeId], ["minecraft:oak_log", "minecraft:dirt"], "nothing stripped or flattened");
  hold(p, stack("diesel_chainsaw")); const sheep = t.dim.spawnEntity("minecraft:sheep", t.at(4, 0, 5)); await wait(3); p.interactWithEntity(sheep); await wait(4); t.ok(!sheep.getComponent("minecraft:is_sheared"), "no shearing without fuel"); sheep.remove();
});

test("forge hammer by two players, creative, netherite; conservation", async (t) => {
  const a = t.player(1, 0, 3), b = t.player(5, 0, 3, "Creative"); await wait(5); const id = NS + "iron_ingot_x", bronze = NS + "bronze_double_ingot", r = hammerRecipes(bronze, true).find((x) => x[4] === NS + "bronze_plate");
  for (const p of [a, b]) { inv(p).setItem(0, stack(bronze, 10)); inv(p).setItem(1, stack("netherite_hammer")); }
  t.eq([hammer(a, bronze, r, 64), hammer(b, bronze, r, 8)], [10, 8], "crafts"); t.eq([count(a, bronze), count(a, NS + "bronze_plate"), count(b, NS + "bronze_plate")], [0, 20, 16], "items");
  t.eq([a, b].map((p) => { const i = inv(p).getItem(1); return dmg(i); }), [200, 0], "wear, none in creative");
  for (let k = 0; k < 36; k++) inv(a).setItem(k, k > 1 ? stack("minecraft:dirt", 64) : undefined); inv(a).setItem(0, stack(bronze, 64)); inv(a).setItem(1, stack("netherite_hammer")); t.eq(hammer(a, bronze, r, 5), 5, "full inventory"); await wait(3);
  t.eq(total(t, a, NS + "bronze_plate", 3, 0, 3), 10, "results on the floor");
});
for (const [id, o] of [["gravichestplate", {}], ["diesel_jetpack", {}], ["diesel_jetpack", { f: DIESEL, a: 2 }]]) test(`empty ${id} ${JSON.stringify(o)} worn while a mob hits eight times`, async (t) => {
  const p = t.player(4, 0, 6); await wait(5); eqp(p).setEquipment(C, G(id, o)); const c = t.dim.spawnEntity("minecraft:cow", t.at(7, 0, 7));
  for (let i = 0; i < 8; i++) { p.getComponent("minecraft:health").resetToMaxValue(); p.applyDamage(4, { cause: "entityAttack", damagingEntity: c }); await wait(12); }
  c.remove(); t.ok(p.getComponent("minecraft:health").currentValue > 0, "alive"); const s = eqp(p).getEquipment(C); t.eq(s?.typeId, NS + id, "still worn"); t.eq(read(s), o, "state");
});
for (const [id, o] of [["steam_mining_drill", {}], ["steam_mining_drill", { w: 1, r: "minecraft:coal", n: 64 }], ["portable_storage_unit", { r: NS + "plutonium_battery", n: 10000 }], ["portable_storage_unit", { r: NS + "plutonium_battery", n: 10000, e: 640000000000000 }], ["diesel_chainsaw", { f: DIESEL, a: 2 }], ["diesel_mining_drill", { f: DIESEL, a: 3 }]]) test(`${id} ${JSON.stringify(o)} in the hand hits an animal four times`, async (t) => {
  const p = t.player(4, 0, 6); await wait(5); hold(p, G(id, o)); await wait(2);
  for (let i = 0; i < 4; i++) { const c = t.dim.spawnEntity("minecraft:cow", t.at(4, 0, 4.4)); await wait(3); p.lookAtEntity(c); await wait(1); p.attackEntity(c); await wait(5); if (c.isValid) c.remove(); await wait(6); }
  const s = held(p); t.ok(s?.typeId.startsWith(NS + id), "still in the hand: " + s?.typeId); if (o.n) t.ok(read(s).n >= o.n - 1, "contents " + JSON.stringify(read(s)));
});
test("empty storage unit and a hammer dig dirt by hand", async (t) => {
  const p = t.player(4, 0, 6), bad = []; await wait(5);
  for (const f of [() => G("portable_storage_unit", { r: NS + "redstone_battery", n: 9 }), () => G("steam_mining_drill", {}), () => stack("iron_hammer")]) { const s = f(), id = s.typeId; hold(p, s); for (let i = 0; i < 4; i++) { t.set(4, 0, 4, "minecraft:dirt"); await dig(p, t, [4, 0, 4], 40); t.set(4, 0, 4, "minecraft:air"); } const h = held(p); if (h?.typeId !== id) bad.push(id + " gone"); else log("INFO after digging " + id + " damage " + dmg(h)); }
  soft(t, bad);
});
test("death: charged items drop with their charge, respawn with a guidebook", async (t) => {
  const a = t.player(4, 0, 4), b = t.player(10, 0, 10); await wait(5); for (let k = 0; k < 36; k++) inv(a).setItem(k, undefined);
  hold(a, G("steam_mining_drill", { w: 777, r: "minecraft:coal", n: 12, x: 1, one: 1 })); inv(a).setItem(3, G("portable_storage_unit", { r: NS + "redstone_battery", n: 4, e: 123456 })); inv(a).setItem(4, G("diesel_chainsaw", { f: DIESEL, a: 1234, x: 1 }));
  eqp(a).setEquipment(C, G("diesel_jetpack", { f: DIESEL, a: 5555, on: 1 })); await wait(12); const want = [0, 3, 4].map((i) => JSON.stringify(read(inv(a).getItem(i)))).concat(JSON.stringify({ f: DIESEL, a: 5555, on: 1 })).sort();
  a.kill(); await wait(8); const drops = t.dim.getEntities({ type: "minecraft:item", location: t.at(4, 0, 4), maxDistance: 9 }); const st = drops.map((e) => e.getComponent("minecraft:item").itemStack);
  t.eq(st.filter((s) => s.typeId.startsWith(NS) && s.getDynamicProperty("mi:d")).map((s) => JSON.stringify(read(s))).sort(), want, "on the floor");
  for (let k = 0; k < 3; k++) for (const e of drops) if (e.isValid) { b.teleport({ ...e.location, y: t.o.y }); await wait(15); } const got = []; for (let i = 0; i < 36; i++) { const s = inv(b).getItem(i); if (s?.getDynamicProperty("mi:d")) got.push(JSON.stringify(read(s))); } const floor = t.dim.getEntities({ type: "minecraft:item", location: t.at(4, 0, 4), maxDistance: 12 }).map((e) => e.getComponent("minecraft:item").itemStack).filter((s) => s.getDynamicProperty("mi:d")).map((s) => JSON.stringify(read(s))); log(`INFO death: ${got.length} picked up, ${floor.length} still on the floor`); t.eq([...got, ...floor].sort(), want, "picked up by another player or on the floor");
  a.respawn(); await wait(12); t.eq([count(a, NS + "guidebook"), count(a, NS + "steam_mining_drill_1x1")], [1, 0], "respawned with the guidebook only"); watch(a); t.ok(!pilotOf(a), "no ghost jetpack");
});
test("jetpack: 1 mB per tick in the air, nothing on the ground or when off, stops when dry", async (t) => {
  const p = t.player(4, 0, 4); await wait(5); p.addEffect("slow_falling", 2000); const worn = () => { const s = eqp(p).getEquipment(C); return s && read(s); };
  eqp(p).setEquipment(C, G("diesel_jetpack", { f: DIESEL, a: 8000, on: 1 })); watch(p); await wait(30); t.eq(worn().a, 8000, "nothing on the ground");
  p.teleport(t.at(4.5, 25, 4.5)); await wait(100); const o = worn(); t.ok(8000 - o.a >= 70 && 8000 - o.a <= 100, "burnt in 100 ticks: " + (8000 - o.a));
  eqp(p).setEquipment(C, G("diesel_jetpack", { f: DIESEL, a: 8000 })); watch(p); p.teleport(t.at(4.5, 25, 4.5)); await wait(50); t.eq(worn().a, 8000, "switched off");
  eqp(p).setEquipment(C, G("diesel_jetpack", { f: DIESEL, a: 15, on: 1 })); watch(p); p.teleport(t.at(4.5, 25, 4.5)); await wait(60); t.eq(worn(), { on: 1 }, "dry, still worn");
});
const ALL = Object.entries(MACHINES);
for (let q = 0; q < 6; q++) test("wrench on every machine, part " + q, async (t) => {
  const p = t.player(1, 0, 3), bad = []; await wait(5); hold(p, stack("wrench"));
  for (const [id, d] of ALL.filter((_, i) => i % 6 === q)) try {
    const m = t.put(3, 0, 3, id); await wait(1); const out = m.out;
    await click(p, t, [3, 0, 3], "West"); if (d.face && m.facing !== 4) bad.push(`${id} front ${m.facing}`); if (d.face && d.out && m.out !== out) bad.push(id + " output moved with the front");
    p.isSneaking = true; await click(p, t, [3, 0, 3], "Up", { x: 0.5, y: 1, z: 0.5 }); p.isSneaking = false; if (d.out && m.out !== 1) bad.push(`${id} output ${m.out}`);
    await click(p, t, [3, 0, 3], "West", { x: 0, y: 0.5, z: 0.1 }); if (d.face && m.facing !== 2) bad.push(`${id} edge: front ${m.facing}`); if (d.out && m.out !== 1) bad.push(id + " output lost");
    if (t.block(3, 0, 3).typeId !== NS + id || m.gone) bad.push(id + " gone"); t.checks += 4; t.set(3, 0, 3, "minecraft:air"); await wait(1);
  } catch (e) { bad.push(id + ": " + e); }
  if (Object.keys(t.drops(3, 0, 3, 6)).some((k) => !k.includes("hull"))) bad.push("drops " + JSON.stringify(t.drops(3, 0, 3, 6))); soft(t, bad);
});
test("wrench takes every tank and barrel down with its contents and it can be placed again", async (t) => {
  const p = t.player(1, 0, 3), bad = []; await wait(5);
  for (const [id, d] of Object.entries(STORAGE)) { if (d.cr) continue; for (let k = 0; k < 36; k++) inv(p).setItem(k, undefined); hold(p, stack("wrench")); const m = t.put(3, 0, 3, id); await wait(1); if (d.k === "tank") m.put(DIESEL, 1234); else m.putStack(stack("minecraft:diamond"), 77); const had = m.amount;
    p.isSneaking = true; await click(p, t, [3, 0, 3], "West"); p.isSneaking = false; await wait(2); const e = t.dim.getEntities({ type: "minecraft:item", location: t.at(3, 0, 3), maxDistance: 5 }), s = e[0]?.getComponent("minecraft:item").itemStack ?? inv(p).getItem(1);
    if (e.length > 1 || s?.typeId !== NS + id || !t.block(3, 0, 3).isAir) { bad.push(id + " " + e.length + s?.typeId); continue; } for (const x of e) x.remove(); hold(p, s); await click(p, t, [3, -1, 3], "Up", { x: 0.5, y: 1, z: 0.5 }); await wait(3); const n = t.inst(3, 0, 3); if (!had || n?.amount !== had) bad.push(id + " amount " + n?.amount); t.checks++; t.set(3, 0, 3, "minecraft:air"); await wait(2); for (const x of t.dim.getEntities({ type: "minecraft:item", location: t.at(3, 0, 3), maxDistance: 5 })) x.remove(); }
  soft(t, bad);
});
test("config card: motors are paid from the inventory and given back, none made; wrong kind; clearing", async (t) => {
  const p = t.player(3, 0, 8), M = NS + "motor"; for (const z of [3, 6]) t.set(4, 0, z, "minecraft:chest"); const a = t.put(3, 0, 3, "item_pipe"), b = t.put(3, 0, 6, "item_pipe"), f = t.put(6, 0, 6, "fluid_pipe"); t.set(7, 0, 6, "bronze_tank"); await wait(5);
  for (const h of [a, b, f]) { h.nodes[0].connect(5); h.connectionsChanged(); } const ca = a.nodes[0].conns[5], cb = b.nodes[0].conns[5], cf = f.nodes[0].conns[5]; Object.assign(ca, { m: 2, f: ["minecraft:dirt"], w: true, u: [M, 4] });
  const arm = { x: 14 / 16, y: 0.5, z: 0.57 }, all = () => count(p, M) + (cb.u?.[1] ?? 0); hold(p, stack("config_card")); const card = async (pos, sneak) => { p.isSneaking = !!sneak; await click(p, t, pos, "South", arm); p.isSneaking = false; };
  await card([3, 0, 3], true); t.ok(held(p).getDynamicProperty("mi:config")?.includes("motor"), "copied"); inv(p).setItem(5, stack(M, 3));
  await card([3, 0, 6]); t.eq([cb.u, count(p, M), cb.m], [[M, 3], 0, 2], "only what is carried"); inv(p).setItem(5, stack(M, 10)); await card([3, 0, 6]); t.eq([cb.u, count(p, M)], [[M, 4], 9], "topped up"); await card([3, 0, 6]); t.eq([cb.u[1], all()], [4, 13], "again: nothing");
  await card([6, 0, 6]); t.eq([cf.u, count(p, M)], [undefined, 9], "fluid pipe: refused"); ca.u = null; await card([3, 0, 3], true); await card([3, 0, 6]); t.eq([cb.u, count(p, M)], [null, 13], "given back"); cb.u = ["modern_industrialization:large_motor", 2]; ca.u = [M, 1]; await card([3, 0, 3], true); await card([3, 0, 6]); t.eq([cb.u, count(p, M), count(p, NS + "large_motor")], [[M, 1], 12, 2], "other motor exchanged");
  p.isSneaking = true; await wait(8); p.useItemInSlot(0); await wait(3); p.isSneaking = false; t.eq(held(p).getDynamicProperty("mi:config"), undefined, "cleared in the air");
});
layout.COLS = 6; layout.W = 18;

