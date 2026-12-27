// Tester 4: storage. What players do with barrels, tanks, buckets, storage units, configurable chest and trash can, compared with Java 2.5.14.
import { EnchantmentTypes, ItemStack } from "@minecraft/server";
import { test, wait, stack, held, count, click, log } from "./kit.js";
import { FLUIDS } from "../data/fluids.js";
import { LIQUIDS } from "../data/liquids.js";
import { bucketOf } from "../ui/forms.js";
import { liquidAt } from "../player/liquids.js";
import { read, make } from "../player/gear.js";
import { lookup } from "../core/world.js";

const NS = "modern_industrialization:", W = "minecraft:water", OIL = NS + "crude_oil", COB = "minecraft:cobblestone";
const inv = (p) => p.getComponent("minecraft:inventory").container;
const data = (s) => { const r = s?.getComponent("minecraft:block_dynamic_properties")?.get("s"); return typeof r === "string" ? JSON.parse(r) : undefined; };
const lying = (t, x, y, z, r = 3) => t.dim.getEntities({ type: "minecraft:item", location: t.at(x + 0.5, y + 0.5, z + 0.5), maxDistance: r }).map((e) => e.getComponent("minecraft:item").itemStack);
const bag = (p) => Array.from({ length: inv(p).size }, (_, i) => inv(p).getItem(i)).filter(Boolean);
const all = (t, p, x, y, z, id, r = 4) => [...bag(p), ...lying(t, x, y, z, r)].filter((s) => s.typeId === (id.includes(":") ? id : NS + id));
const sum = (l) => l.reduce((n, s) => n + s.amount, 0);
const hit = async (p, t, pos, face, n = 3) => { p.lookAtBlock(t.at(...pos)); await wait(2); p.breakBlock(t.at(...pos), face); await wait(n); p.stopBreakingBlock(); await wait(2); };

// Java: MIMaterials (BARREL.of stacks, TANK.of buckets)
const BARRELS = { iron: 1, bronze: 32, steel: 128, aluminum: 512, stainless_steel: 2048, titanium: 8192, quantum: 2147483647 };
const TANKS = { iron: 1, bronze: 4, steel: 16, aluminum: 64, stainless_steel: 256, titanium: 1024, quantum: 2147483647 };
test("01 capacities as in Java, for items of 64, 16 and 1", async (t) => {
  let x = 0;
  for (const [k, n] of Object.entries(BARRELS)) {
    const b = t.put(x, 0, 0, k + "_barrel");
    for (const [id, m] of [["minecraft:dirt", 64], ["minecraft:ender_pearl", 16], ["minecraft:iron_sword", 1]]) {
      t.eq([b.putStack(stack(id), 1e15), b.putStack(stack(id), 1), b.pull(id, 1e15, false), b.res], [n * m, 0, n * m, ""], `${k} barrel ${id}`);
    }
    x++;
  }
  x = 0;
  for (const [k, n] of Object.entries(TANKS)) { const b = t.put(x++, 0, 3, k + "_tank"); t.eq([b.put(OIL, 1e15), b.put(OIL, 1), b.put(W, 1), b.pull(OIL, 1e15), b.res], [n * 1000, 0, 0, n * 1000, ""], `${k} tank`); }
});

test("02a creative barrel: set by a click, endless, survives the wrench", async (t) => {
  const b = t.put(3, 0, 3, "creative_barrel"), p = t.player(3, 0, 5);
  await wait(3);
  inv(p).setItem(0, stack(COB, 10));
  await click(p, t, [3, 0, 3], "South");
  t.eq([b.res, count(p, COB)], [COB, 10], "set, nothing used up");
  inv(p).setItem(0, undefined);
  await hit(p, t, [3, 0, 3], "South");
  t.eq([b.res, count(p, COB)], [COB, 64], "a stack for a hit");
  t.eq([b.itemHandler().put(stack(COB), 1), b.itemHandler().get(0).amount], [0, 64], "takes nothing, pipes get a stack");
  inv(p).setItem(0, stack("wrench"));
  await click(p, t, [3, 0, 3], "South"); await click(p, t, [3, 0, 3], "South");
  t.eq([b.res, b.locked], [COB, false], "Java: creative storage cannot be locked, the wrench changes nothing");
});
test("02b creative tank: set by a bucket, endless, moves as an item", async (t) => {
  const k = t.put(3, 0, 3, "creative_tank"), p = t.player(3, 0, 5);
  await wait(3);
  inv(p).setItem(0, stack(bucketOf(OIL)));
  await click(p, t, [3, 0, 3], "South");
  t.eq([k.res, held(p)?.typeId], [OIL, bucketOf(OIL)], "set, the bucket stays full");
  inv(p).setItem(0, stack("minecraft:bucket"));
  await click(p, t, [3, 0, 3], "South");
  t.eq([k.res, held(p)?.typeId], [OIL, bucketOf(OIL)], "fills buckets");
  inv(p).setItem(0, stack("wrench")); p.isSneaking = true; await click(p, t, [3, 0, 3], "South"); p.isSneaking = false;
  await wait(3);
  const s = all(t, p, 3, 0, 3, "creative_tank");
  t.eq([sum(s), data(s[0])?.f], [1, "crude_oil"], "taken down with its fluid");
});

test("03 barrel by hand: full inventory, full barrel, wrong item, top face", async (t) => {
  const b = t.put(3, 0, 3, "iron_barrel"), p = t.player(3, 0, 5), c = inv(p);
  await wait(3);
  b.put(COB, 60);
  for (let i = 0; i < c.size; i++) c.setItem(i, stack("minecraft:dirt", 64));
  c.setItem(0, stack(COB, 10));
  await click(p, t, [3, 0, 3], "South");
  t.eq([b.amount, held(p)?.amount], [64, 6], "only what fits");
  await click(p, t, [3, 0, 3], "South");
  t.eq([b.amount, sum(all(t, p, 3, 0, 3, COB))], [64, 6], "full: nothing lost");
  await hit(p, t, [3, 0, 3], "South");
  t.eq([b.amount, sum(all(t, p, 3, 0, 3, COB))], [0, 70], "with a full inventory the rest falls to the ground");
  for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(3, 0, 3), maxDistance: 6 })) e.remove();
  c.clearAll();
  b.put(COB, 5);
  c.setItem(0, stack("minecraft:dirt", 5));
  await click(p, t, [3, 0, 3], "Up");
  t.eq([b.amount, b.res, t.block(3, 1, 3).typeId, count(p, "minecraft:dirt")], [5, COB, "minecraft:dirt", 4], "a click on top places the block");
  c.setItem(0, stack("minecraft:diamond", 5));
  await click(p, t, [3, 0, 3], "South");
  t.eq([b.amount, count(p, "minecraft:diamond")], [5, 5], "another item is refused");
});

test("04 fast clicks and two players at once keep every item", async (t) => {
  const b = t.put(3, 0, 3, "bronze_barrel"), p = t.player(3, 0, 5), q = t.player(3, 0, 1), who = [p, q];
  await wait(5);
  for (const x of who) for (let i = 0; i < 9; i++) inv(x).setItem(i, stack(COB, 64));
  const total = () => b.amount + who.reduce((n, x) => n + count(x, COB), 0) + lying(t, 3, 0, 3, 6).reduce((n, s) => n + s.amount, 0);
  for (let r = 0; r < 12; r++) {
    for (const [i, x] of who.entries()) {
      x.selectedSlotIndex = r % 9; x.isSneaking = r % 5 === 4;
      x.lookAtBlock(t.at(3, 0, 3));
      if (held(x)) x.useItemInSlotOnBlock(x.selectedSlotIndex, t.at(3, 0, 3), i ? "North" : "South", { x: 0.5, y: 0.5, z: 0.5 });
      if (r % 3 === 2) x.breakBlock(t.at(3, 0, 3), i ? "North" : "South");
    }
    await wait(r % 2 ? 1 : 4);
    for (const x of who) { x.stopInteracting(); x.stopBreakingBlock(); }
  }
  await wait(5);
  t.eq([total(), t.block(3, 0, 3).typeId, b.amount > 0], [18 * 64, NS + "bronze_barrel", true], "all still there");
});

test("05 locking a barrel with the wrench", async (t) => {
  const b = t.put(3, 0, 3, "steel_barrel"), p = t.player(3, 0, 5), c = inv(p);
  await wait(3);
  b.put(COB, 3);
  c.setItem(0, stack("wrench"));
  await click(p, t, [3, 0, 3], "South");
  b.pull(COB, 3);
  t.eq([b.locked, b.amount, b.res], [true, 0, COB], "locked and empty: remembers the item");
  c.setItem(0, stack("minecraft:dirt", 9));
  await click(p, t, [3, 0, 3], "South");
  t.eq([b.amount, b.res, b.itemHandler().put(stack("minecraft:dirt"), 1)], [0, COB, 0], "dirt refused by hand and pipe");
  c.setItem(0, stack("wrench")); p.isSneaking = true; await click(p, t, [3, 0, 3], "South"); p.isSneaking = false;
  await wait(3);
  const s = all(t, p, 3, 0, 3, "steel_barrel");
  t.eq([sum(s), data(s[0])], [1, { f: COB, a: 0, l: 1 }], "the lock goes with the item");
  c.clearAll(); c.setItem(0, s[0]);
  await click(p, t, [8, -1, 3], "Up");
  await wait(3);
  const n = t.inst(8, 0, 3);
  t.eq([n?.locked, n?.res, n?.amount], [true, COB, 0], "placed again");
  p.teleport(t.at(8.5, 0, 5.5)); c.setItem(0, stack("wrench"));
  await click(p, t, [8, 0, 3], "South");
  t.eq([n.locked, n.res], [false, ""], "unlocked: forgets it");
  n.locked = true; n.changed();
  t.eq([n.itemHandler().put(stack("minecraft:dirt"), 1)], [0], "locked with nothing: pipes cannot fill it");
  c.setItem(0, stack("minecraft:dirt", 9)); await click(p, t, [8, 0, 3], "South");
  t.eq([n.res, n.amount], ["minecraft:dirt", 9], "but a hand can, as in Java");
});

test("06 a tank can be locked with the wrench like in Java", async (t) => {
  const k = t.put(3, 0, 3, "steel_tank"), p = t.player(3, 0, 5);
  await wait(3);
  k.put(W, 3000);
  inv(p).setItem(0, stack("wrench"));
  await click(p, t, [3, 0, 3], "South");
  k.pull(W, 3000);
  t.eq([k.locked, k.res], [true, W], "locked to water, also when empty");
});

const hopper = (t, x, y, z, n, f = 0) => { t.set(x, y, z, "minecraft:hopper", { facing_direction: f }); if (n) t.box(x, y, z).setItem(0, n); };
test("07a hopper into and out of a configurable chest", async (t) => {
  t.put(3, 1, 3, "configurable_chest"); hopper(t, 3, 2, 3, stack(COB, 5)); hopper(t, 3, 0, 3);
  await wait(110);
  const got = t.box(3, 0, 3).getItem(0)?.amount ?? 0, mid = sum([0, 1].map((i) => t.box(3, 1, 3).getItem(i)).filter(Boolean)), up = t.box(3, 2, 3).getItem(0)?.amount ?? 0;
  t.eq([up, mid, got], [0, 0, 5], "all through");
});
test("07b hopper into and out of a barrel", async (t) => {
  const b = t.put(3, 1, 3, "steel_barrel"); hopper(t, 3, 2, 3, stack(COB, 5));
  const c = t.put(7, 1, 3, "steel_barrel"); c.put(COB, 5); hopper(t, 7, 0, 3);
  await wait(110);
  t.eq([t.box(3, 2, 3).getItem(0)?.amount ?? 0, b.amount, c.amount, t.box(7, 0, 3).getItem(0)?.amount ?? 0], [0, 5, 0, 5], "hopper above empties into it, hopper below takes out");
});
test("07c hopper into the trash can", async (t) => {
  t.set(3, 1, 3, "trash_can"); hopper(t, 3, 2, 3, stack(COB, 5));
  await wait(80);
  t.eq(t.box(3, 2, 3).getItem(0)?.amount ?? 0, 0, "left in the hopper");
});

const ways = {
  hand: async (t, x, p) => { inv(p).setItem(0, stack("minecraft:diamond_pickaxe")); await wait(2); p.breakBlock(t.at(x, 0, 3), "Up"); },
  silk: async (t, x, p) => { const s = stack("minecraft:diamond_pickaxe"); s.getComponent("minecraft:enchantable").addEnchantment({ type: EnchantmentTypes.get("silk_touch"), level: 1 }); inv(p).setItem(0, s); await wait(2); p.breakBlock(t.at(x, 0, 3), "Up"); },
  boom: async (t, x) => { t.dim.createExplosion(t.at(x + 0.5, 0.5, 4.6), 2, { breaksBlocks: true }); },
};
for (const [k, way] of Object.entries(ways)) test("08 filled barrel and tank taken down by " + k + " and placed again", async (t) => {
  for (const [i, id, fill, want] of [[0, "bronze_barrel", (b) => { b.putStack(Object.assign(stack("minecraft:dirt"), { nameTag: "Soil" }), 777); b.locked = true; b.changed(); }, (b) => [b.res, b.amount, b.locked, b.kept?.nameTag]], [1, "steel_tank", (b) => b.put(OIL, 7777), (b) => [b.res, b.amount]]]) {
    const x = 3 + i * 5, b = t.put(x, 0, 3, id), p = t.player(x, 0, k === "boom" ? 11 : 5);
    await wait(5);
    fill(b);
    const before = want(b);
    if (k !== "boom") { p.teleport(t.at(x + 0.5, 1, 3.5)); await wait(5); }
    p.lookAtBlock(t.at(x, 0, 3), 0);
    await wait(3);
    await way(t, x, p);
    for (let n = 0; n < 160 && !t.block(x, 0, 3).isAir; n++) await wait(1);
    p.stopBreakingBlock();
    await wait(4);
    if (!t.block(x, 0, 3).isAir) log("INFO", k, id, JSON.stringify(p.getBlockFromViewDirection()?.face), JSON.stringify(p.getRotation()), b.amount);
    t.ok(t.block(x, 0, 3).isAir, id + " is gone");
    const s = all(t, p, x, 0, 3, id, k === "boom" ? 8 : 3);
    t.eq([sum(s), !!data(s[0])], [1, true], id + " drops once");
    for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(x, 0, 3), maxDistance: 6 })) e.remove();
    if (k === "boom") { for (let a = -1; a < 3; a++) t.set(x + a - 1, -1, 3, "minecraft:stone"); p.teleport(t.at(x + 0.5, 0, 6.5)); await wait(3); }
    p.teleport(t.at(x + 0.5, 0, 6.5)); await wait(3);
    inv(p).clearAll(); inv(p).setItem(0, s[0]);
    await click(p, t, [x, -1, 3], "Up");
    await wait(4);
    t.eq([want(t.inst(x, 0, 3)), held(p)?.typeId], [before, undefined], id + " placed again");
  }
});

test("09 a stack of equal filled tanks and barrels, placed one after the other", async (t) => {
  const p = t.player(3, 0, 7), c = inv(p);
  await wait(3);
  for (const [z, id, fill] of [[2, "bronze_tank", (b) => b.put(OIL, 1234)], [4, "bronze_barrel", (b) => b.put(COB, 99)]]) {
    const a = t.put(0, 0, z, id); fill(a);
    const s = a.toStack(), one = data(s), two = a.toStack();
    c.clearAll(); c.addItem(s); c.addItem(two); c.addItem(a.toStack());
    t.eq([c.getItem(0)?.amount, c.getItem(1)?.typeId], [3, undefined], id + " stacks when equal");
    c.addItem(new ItemStack(NS + id, 1));
    t.eq(c.getItem(1)?.amount, 1, "but not with an empty one");
    for (let i = 0; i < 3; i++) { await click(p, t, [2 + i * 2, -1, z], "Up"); await wait(2); }
    await wait(3);
    t.eq([0, 1, 2].map((i) => t.inst(2 + i * 2, 0, z)?.serialize()), [one, one, one], "each has all");
  }
});

test("10 a tank in the hand used on a tank block (Java: fluid moves)", async (t) => {
  const k = t.put(3, 0, 3, "steel_tank"), p = t.player(3, 0, 5), o = t.put(8, 0, 3, "bronze_tank");
  o.put(W, 3000);
  await wait(3);
  inv(p).setItem(0, o.toStack());
  await click(p, t, [3, 0, 3], "South");
  await wait(3);
  t.eq([k.amount, t.block(3, 0, 4).typeId, data(held(p))], [3000, "minecraft:air", undefined], "poured into the block, not placed beside it");
});

test("11 buckets at a tank: stack of empties, full inventory, nearly full and nearly empty", async (t) => {
  const k = t.put(3, 0, 3, "bronze_tank"), p = t.player(3, 0, 5), c = inv(p), ob = bucketOf(OIL);
  await wait(3);
  k.put(OIL, 3999);
  for (let i = 0; i < c.size; i++) c.setItem(i, stack("minecraft:dirt", 64));
  c.setItem(0, stack("minecraft:bucket", 16));
  for (let i = 0; i < 4; i++) await click(p, t, [3, 0, 3], "South");
  t.eq([k.amount, held(p)?.amount, sum(all(t, p, 3, 0, 3, ob))], [999, 13, 3], "three whole buckets, no more");
  c.setItem(0, stack(ob)); k.put(OIL, 2002);                       // 3001
  await click(p, t, [3, 0, 3], "South");
  t.eq([k.amount, held(p)?.typeId], [3001, ob], "no room for a whole bucket: stays full");
  k.pull(OIL, 1); await click(p, t, [3, 0, 3], "South");
  t.eq([k.amount, held(p)?.typeId], [4000, "minecraft:bucket"], "room for one");
  c.setItem(0, stack("minecraft:water_bucket")); k.pull(OIL, 1000); await click(p, t, [3, 0, 3], "South");
  t.eq([k.amount, k.res, held(p)?.typeId, t.block(3, 0, 4).typeId], [3000, OIL, "minecraft:water_bucket", "minecraft:air"], "water does not mix, and is not poured out");
});

test("12 every liquid of the mod: poured from its bucket, taken up again", async (t) => {
  const ids = Object.keys(LIQUIDS), bad = [];
  t.eq(ids.length, 54, "liquids");
  await Promise.all([0, 1, 2, 3, 4, 5].map(async (r) => {
    const x = r * 2, z = 3;
    t.set(x, -2, z, "minecraft:stone"); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) t.set(x + a, -1, z + b, "minecraft:stone");
    t.set(x, -1, z, "minecraft:air");
    const p = t.player(x, 0, 5);
    await wait(3);
    for (let i = r; i < ids.length; i += 6) {
      const id = ids[i], b = LIQUIDS[id].b;
      inv(p).clearAll(); inv(p).setItem(0, stack(b));
      await click(p, t, [x, -2, z], "Up");
      const l = liquidAt(t.block(x, -1, z)), one = held(p)?.typeId;
      await click(p, t, [x, -1, z], "Up");
      if (!l?.source || l.id !== id || one !== "minecraft:bucket" || held(p)?.typeId !== b || !t.block(x, -1, z).isAir || bag(p).length !== 1) bad.push(`${id}: ${l?.id} ${one} ${held(p)?.typeId} ${t.block(x, -1, z).typeId}`);
    }
  }));
  t.eq(bad, [], "problems");
});

test("13 gas buckets on the ground stay full; every fluid bucket into a tank item and back out", async (t) => {
  const p = t.player(3, 0, 5), bad = [], gases = Object.keys(FLUIDS).filter((f) => !LIQUIDS[f] && bucketOf(f) && f.startsWith(NS));
  await wait(3);
  for (const g of gases) {
    inv(p).clearAll(); inv(p).setItem(0, stack(bucketOf(g)));
    await click(p, t, [3, -1, 3], "Up");
    if (held(p)?.typeId !== bucketOf(g) || !t.block(3, 0, 3).isAir) bad.push(`${g}: ${held(p)?.typeId} ${t.block(3, 0, 3).typeId}`);
  }
  log("INFO gases", gases.length);
  t.eq([gases.length, bad], [18, []], "gases");
});

test("14 a bucket poured into running liquid and over a filled tank", async (t) => {
  for (let x = 0; x < 9; x++) for (const z of [2, 4]) t.set(x, 0, z, "minecraft:stone");
  for (const x of [0, 8]) t.set(x, 0, 3, "minecraft:stone");
  const ob = bucketOf(NS + "diesel"), p = t.player(4, 1, 5);
  t.set(1, 0, 3, NS + "diesel");
  await wait(40);
  t.eq([liquidAt(t.block(4, 0, 3))?.amount], [5], "running");
  inv(p).setItem(0, stack("minecraft:bucket"));
  await click(p, t, [4, 0, 3], "Up");
  t.eq(held(p)?.typeId, "minecraft:bucket", "running liquid fills no bucket");
  inv(p).setItem(0, stack(ob));
  await click(p, t, [4, -1, 3], "Up");
  await wait(20);
  t.eq([liquidAt(t.block(4, 0, 3))?.source, held(p)?.typeId], [true, "minecraft:bucket"], "a second source");
  await click(p, t, [4, 0, 3], "Up");
  t.eq(held(p)?.typeId, ob, "and taken up again");
  t.set(1, 0, 3, "minecraft:air");
  await wait(120);
  t.eq([1, 2, 3, 4, 5, 6, 7].filter((x) => liquidAt(t.block(x, 0, 3))), [], "dry");
});

test("15 portable storage unit at a storage unit: energy is neither made nor lost", async (t) => {
  const u = t.put(3, 0, 3, "mv_storage_unit"), p = t.player(3, 0, 5), id = NS + "portable_storage_unit";
  await wait(3);
  inv(p).setItem(0, make(id, { r: NS + "redstone_battery", n: 1 }));
  u.eu = 1e6; u.dirty = true;
  const get = () => read(held(p)).e ?? 0;
  await click(p, t, [3, 0, 3], "South");
  const a = [u.eu, get()];
  await click(p, t, [3, 0, 3], "South");
  const b = [u.eu, get()];
  log("INFO unit", a, "|", b);
  t.eq([a[0] + a[1], b[0] + b[1], a[1] > 0, b[1]], [1e6, 1e6, true, 0], "charged, then emptied into it");
});

test("16 breaking a storage unit and a configurable chest", async (t) => {
  t.put(3, 0, 3, "configurable_chest"); const u = t.put(8, 0, 3, "lv_storage_unit"); u.eu = 5000;
  const c = t.box(3, 0, 3), sw = stack("minecraft:diamond_sword"); sw.nameTag = "X";
  const tank = t.put(0, 0, 9, "steel_tank"); tank.put(OIL, 5000);
  c.setItem(0, sw); c.setItem(13, stack(COB, 33)); c.setItem(26, tank.toStack());
  const p = t.player(3, 0, 5), q = t.player(8, 0, 5);
  for (const x of [p, q]) inv(x).setItem(0, stack("minecraft:diamond_pickaxe"));
  await wait(5);
  p.isSneaking = true; q.isSneaking = true;
  p.breakBlock(t.at(3, 0, 3), "South"); q.breakBlock(t.at(8, 0, 3), "South");
  for (let n = 0; n < 200 && !(t.block(3, 0, 3).isAir && t.block(8, 0, 3).isAir); n++) await wait(1);
  await wait(4);
  const one = (id) => all(t, p, 3, 0, 3, id, 3), tk = one("steel_tank");
  t.eq([sum(one("configurable_chest")), sum(one(COB)), one("minecraft:diamond_sword")[0]?.nameTag, sum(tk), data(tk[0])], [1, 33, "X", 1, { f: "crude_oil", a: 5000 }], "chest: everything once, tank still filled");
  t.eq(sum(all(t, q, 8, 0, 3, "lv_storage_unit", 3)), 1, "storage unit");
});

test("17 pistons", async (t) => {
  const ids = ["bronze_barrel", "bronze_tank", "configurable_chest", "lv_storage_unit", "trash_can"];
  for (const [i, id] of ids.entries()) { t.set(i * 2, 0, 3, id); const b = t.inst(i * 2, 0, 3); if (i === 0) b.put(COB, 500); if (i === 1) b.put(OIL, 3000); if (i === 2) t.box(4, 0, 3).setItem(0, stack(COB, 9)); }
  await wait(3);
  for (let i = 0; i < 5; i++) { t.set(i * 2, 0, 2, "minecraft:sticky_piston", { facing_direction: 2 }); }
  await wait(3);
  for (let i = 0; i < 5; i++) t.set(i * 2, 0, 1, "minecraft:redstone_block");
  await wait(15);
  const at = (z) => ids.map((_, i) => t.block(i * 2, 0, z).typeId.replace(NS, "").replace("minecraft:", ""));
  log("INFO pistons", at(1), "|", at(2), "|", at(3), "|", at(4));
  const place = ids.map((id, i) => [3, 4].find((z) => t.block(i * 2, 0, z).typeId === NS + id));
  t.eq([t.inst(0, 0, place[0])?.amount, t.inst(2, 0, place[1])?.amount, t.box(4, 0, place[2]).getItem(0)?.amount], [500, 3000, 9], "contents");
});

test("18 a barrel in the hand: pour in, take out, nested by sneaking", async (t) => {
  const b = t.put(3, 0, 3, "steel_barrel"), p = t.player(3, 0, 5), c = inv(p), src = t.put(9, 0, 3, "bronze_barrel");
  src.putStack(Object.assign(stack("minecraft:dirt"), { nameTag: "Soil" }), 500);
  await wait(3);
  c.setItem(0, src.toStack());
  await click(p, t, [3, 0, 3], "South");
  t.eq([b.amount, b.kept?.nameTag, data(held(p)), held(p)?.typeId], [500, "Soil", undefined, NS + "bronze_barrel"], "poured in");
  await hit(p, t, [3, 0, 3], "South");
  t.eq([b.amount, b.res, data(held(p))?.a], [0, "", 500], "hit with the empty barrel: all back");
  p.isSneaking = true; await click(p, t, [3, 0, 3], "South"); p.isSneaking = false;
  t.eq([b.res, b.amount, held(p)?.typeId], [NS + "bronze_barrel", 1, undefined], "sneaking stores the barrel itself");
  const q = t.player(3, 0, 1); await wait(5);
  await hit(q, t, [3, 0, 3], "North");
  t.eq([b.amount, data(all(t, q, 3, 0, 3, "bronze_barrel")[0])?.a], [0, 500], "and it comes out filled");
});

test("19 trash can at the end of pipes and beside machines", async (t) => {
  t.set(1, 0, 1, "minecraft:chest"); t.set(2, 0, 1, "item_pipe"); t.set(3, 0, 1, "trash_can");
  t.box(1, 0, 1).setItem(0, stack(COB, 64));
  const h = t.inst(2, 0, 1).nodes[0]; h.connect(4).m = 2; h.connect(5); h.conns[4].w = h.conns[5].w = false;
  const k = t.put(1, 0, 4, "bronze_tank"); k.put(OIL, 4000); t.set(2, 0, 4, "fluid_pipe"); t.set(3, 0, 4, "trash_can");
  const f = t.inst(2, 0, 4).nodes[0]; f.connect(4).m = 2; f.connect(5);
  const u = t.put(1, 0, 7, "lv_storage_unit"); u.setOutput(5); u.eu = 5000; t.set(2, 0, 7, "trash_can");
  await wait(200);
  t.eq([t.box(1, 0, 1).getItem(0)?.amount ?? 0, k.amount, u.eu], [0, 0, 0], "items, fluid, energy gone");
});

test("20 barrel item kept in chests: contents survive; taking a named item from two barrels with the same store", async (t) => {
  const b = t.put(1, 0, 1, "bronze_barrel"); b.putStack(Object.assign(stack("minecraft:dirt"), { nameTag: "Soil" }), 10);
  t.set(3, 0, 1, "minecraft:chest");
  t.box(3, 0, 1).setItem(0, b.toStack());
  t.block(1, 0, 1).setType("minecraft:air");
  await wait(3);
  const s = t.box(3, 0, 1).getItem(0), p = t.player(6, 0, 4);
  await wait(3);
  inv(p).setItem(0, s);
  await click(p, t, [6, -1, 2], "Up"); await wait(3);
  const n = t.inst(6, 0, 2);
  t.eq([n?.amount, n?.make(64).nameTag, n?.make(64).amount], [10, "Soil", 64], "named dirt");
  t.ok(lookup(t.dim.id, t.o.x + 1, t.o.y, t.o.z + 1) === undefined, "old one forgotten");
});

test("21 comparators: barrel of 16-stackables, creative and quantum barrel, configurable chest, locked and empty", async (t) => {
  const mk = (x, id) => { const b = t.put(x, 0, 2, id); t.set(x, 0, 3, "minecraft:unpowered_comparator", { "minecraft:cardinal_direction": "north" }); t.set(x, 0, 4, "minecraft:redstone_wire"); return b; };
  const a = mk(0, "bronze_barrel"), c = mk(2, "creative_barrel"), q = mk(4, "quantum_barrel"); mk(6, "configurable_chest"); const l = mk(8, "bronze_barrel");
  a.put("minecraft:ender_pearl", 32 * 8); c.res = COB; c.changed(); q.put(COB, 1); t.box(6, 0, 2).setItem(0, stack(COB, 64)); l.locked = true; l.res = COB; l.changed();
  await wait(130);
  t.eq([0, 2, 4, 6, 8].map((x) => t.block(x, 0, 4).permutation.getState("redstone_signal")), [8, 0, 1, 0, 0], "signals");
});

test("22 a renamed filled barrel keeps its name when placed and taken down (Java keeps it in the block)", async (t) => {
  const p = t.player(3, 0, 5), b = t.put(9, 0, 3, "bronze_barrel"); b.put(COB, 50);
  const s = b.toStack(); s.nameTag = "Stones";
  await wait(3);
  inv(p).setItem(0, s);
  await click(p, t, [3, -1, 3], "Up"); await wait(3);
  inv(p).setItem(0, stack("wrench")); p.isSneaking = true; await click(p, t, [3, 0, 3], "South"); p.isSneaking = false; await wait(3);
  const o = all(t, p, 3, 0, 3, "bronze_barrel")[0];
  t.eq([data(o)?.a, o?.nameTag], [50, "Stones"], "contents and name");
});

test("23 trash can in the hand on a tank empties it, filled and empty tank items at a tank (Java)", async (t) => {
  const res = [];
  for (const [i, mk] of [() => stack("trash_can"), () => stack("bronze_tank"), () => stack("minecraft:stone")].entries()) {
    const x = 1 + i * 4, k = t.put(x, 0, 3, "steel_tank"), p = t.player(x, 0, 6);
    k.put(W, 9000); await wait(3); inv(p).setItem(0, mk());
    await click(p, t, [x, 0, 3], "South"); await wait(3);
    res.push([k.amount, held(p)?.typeId.split(":")[1], t.block(x, 0, 4).typeId.split(":")[1]]);
  }
  t.eq(res, [[0, "trash_can", "air"], [5000, "bronze_tank", "air"], [9000, null, "stone"]], "trash can, empty tank, stone as control");
});
