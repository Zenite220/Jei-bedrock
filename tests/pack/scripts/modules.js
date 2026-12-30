// What the modules do in the world, compared with what Java's compiled modules do. No players.
import { BlockPermutation, EnchantmentTypes, ItemStack, system, world } from "@minecraft/server";
import { MR, Y, at, dump, inv, router, runTests, stack, wait, D } from "./lib.js";
import { mod } from "./modkit.js";
import { describe, writeFilter } from "../filters.js";
import { config } from "../config.js";
import { extractFrom, handlerAt } from "../handlers.js";

const set = (x, z, id, states, y = Y) => { const b = at(x, z, y); b.setPermutation(BlockPermutation.resolve(id.includes(":") ? id : `minecraft:${id}`, states)); return b; };
const up = (n, amount = 1) => stack(`${MR}${n}_upgrade`, amount);
const target = (x, z, f = "up", y = Y) => ({ d: "minecraft:overworld", x, y, z, f });
const smart = (kind, items, more) => writeFilter(stack(MR + kind), { items, ...more });
async function place(x, z, buffer, modules = [], upgrades = [], y = Y) {
  if (at(x, z, y).typeId !== "minecraft:air") { at(x, z, y).setType("minecraft:air"); await wait(1); loose(x, z, 0, y).forEach((e) => e.remove()); }
  const b = set(x, z, `${MR}modular_router`, { "minecraft:cardinal_direction": "north" }, y);
  await wait(2);
  const r = router(b);
  r.counter = 0; // the first run is 20 ticks from now
  if (buffer) inv(b).setItem(0, typeof buffer === "string" ? stack(buffer) : buffer);
  modules.forEach((m, i) => inv(b).setItem(1 + i, m));
  upgrades.forEach((u, i) => inv(b).setItem(10 + i, u));
  r.invalidate();
  // The engine sometimes starts ticking a new block a few ticks late, in the first seconds of a server's life above all.
  for (let i = 0; i < 40 && r.counter < 1; i++) await wait(1);
  return { b, r, get buffer() { return dump({ size: 1, getItem: () => inv(b).getItem(0) })[0]; } };
}
const chest = (x, z, items = {}, y = Y) => { const b = set(x, z, "chest", undefined, y); for (const i in items) inv(b).setItem(Number(i), items[i]); return b; };
/** Loose items close to a block */
const loose = (x, z, r = 2, y = Y) => D.getEntities({ type: "minecraft:item", location: { x: x - r, y: y - r, z: z - r }, volume: { x: 2 * r + 1, y: 2 * r + 1, z: 2 * r + 1 } });
const sum = (entities) => { const o = {}; const sorted = (x) => Object.fromEntries(Object.entries(x).sort()); for (const e of entities) { const s = e.getComponent("minecraft:item").itemStack; const k = s.typeId.split(":")[1]; o[k] = (o[k] ?? 0) + s.amount; } return sorted(o); };
/** Water or lava with walls around it, open to the south where the router stands */
const pool = (x, z, id = "water") => { for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1]]) if (at(x + dx, z + dz).isAir) set(x + dx, z + dz, "glass"); if (id) set(x, z, id); };
const RUN = 22; // one run of a router without Speed Upgrades, and a little
let col = 0;
/** A free place 13 blocks wide and 15 deep */
const spot = () => { const n = col++; return [4 + (n % 7) * 13, 8 + Math.floor(n / 7) * 15]; };
const test = (name, run, parallel = true) => ({ name, parallel, run: (t) => run(t, ...spot()) });

runTests([
  // ---------------------------------------------------------------- senders
  test("sender 1", async (t, x, z) => {
    const c = chest(x, z - 5);
    const near = await place(x, z, stack("dirt", 5), [mod("sender_module_1", { facing: "front" })]);
    const far = await place(x + 2, z, stack("dirt", 5), [mod("sender_module_1", { facing: "front", augments: { range_down: 4 } })]);
    chest(x + 2, z - 5);
    const wall = await place(x + 4, z, stack("dirt", 5), [mod("sender_module_1", { facing: "front" })]);
    set(x + 4, z - 2, "stone"); chest(x + 4, z - 5);
    await wait(RUN);
    t.eq("sends one item 5 blocks away", [dump(inv(c)), near.buffer], [{ 0: "dirtx1" }, "dirtx4"]);
    t.eq("range 4 is not enough", far.buffer, "dirtx5");
    t.eq("stops at a solid block", wall.buffer, "dirtx5");
    set(x + 4, z - 2, "glass");
    await wait(RUN);
    t.eq("passes glass", wall.buffer, "dirtx4");
  }),
  test("sender 2 and 3", async (t, x, z) => {
    const c = chest(x + 3, z);
    const s2 = await place(x, z, stack("cobblestone", 64), [mod("sender_module_2", { targets: [target(x + 3, z)] })], [up("stack", 3)]);
    const s3 = await place(x, z + 3, stack("dirt", 64), [mod("sender_module_3", { targets: [target(x + 3, z)], augments: { stack: 4 } })], [up("stack", 1)]);
    await wait(RUN);
    t.eq("Stack Upgrade 2^3, Stack Augment 2^4 instead of 2^1", [s2.buffer, s3.buffer], ["cobblestonex56", "dirtx48"]);
    t.eq("arrived", Object.values(dump(inv(c))).sort(), ["cobblestonex8", "dirtx16"]);
  }),
  test("sender regulator and full chest", async (t, x, z) => {
    const c = chest(x + 3, z, { 0: stack("dirt", 10) });
    const r = await place(x, z, stack("dirt", 64), [mod("sender_module_2", { targets: [target(x + 3, z)], regulator: 12, augments: { regulator: 1, stack: 2 } })]);
    const full = chest(x + 3, z + 3);
    for (let i = 0; i < 27; i++) inv(full).setItem(i, stack("stone", i === 26 ? 62 : 64));
    const f = await place(x, z + 3, stack("stone", 10), [mod("sender_module_2", { targets: [target(x + 3, z + 3)], augments: { stack: 6 } })]);
    await wait(2 * RUN);
    t.eq("fills up to 12", [dump(inv(c)), r.buffer], [{ 0: "dirtx12" }, "dirtx62"]);
    t.eq("only what fits leaves the router", [f.buffer, inv(full).getItem(26).amount], ["stonex8", 64]);
  }),
  test("filters", async (t, x, z) => {
    const c = chest(x + 3, z);
    const to = [target(x + 3, z)];
    const cases = [
      ["empty whitelist sends nothing", "dirt", { whitelist: true }, false],
      ["whitelist", "dirt", { filter: ["dirt"] }, true],
      ["whitelist, other item", "stone", { filter: ["dirt"] }, false],
      ["blacklist", "dirt", { filter: ["dirt"], whitelist: false }, false],
      ["blacklist, other item", "stone", { filter: ["dirt"], whitelist: false }, true],
      ["tags", "oak_planks", { filter: ["birch_planks"], matchItemTags: true }, true],
      ["no tags", "oak_planks", { filter: ["birch_planks"] }, false],
      ["bulk filter", "stone", { filter: [smart("bulk_item_filter", [describe(stack("dirt")), describe(stack("stone"))])] }, true],
      ["mod filter", "stone", { filter: [smart("mod_filter", ["minecraft"])] }, true],
      ["mod filter, other mod", `${MR}augment_core`, { filter: [smart("mod_filter", ["minecraft"])] }, false],
      ["regex filter", "iron_ingot", { filter: [smart("regex_filter", ["^IRON.*"])] }, true],
      ["regex filter, no match", "gold_ingot", { filter: [smart("regex_filter", ["^iron"])] }, false],
      ["tag filter", "oak_planks", { filter: [smart("tag_filter", ["minecraft:planks"])] }, true],
      ["inspection: food > 4", "bread", { filter: [smart("inspection_filter", [["food", "GT", 4]])] }, true],
      ["inspection: food > 4, apple", "apple", { filter: [smart("inspection_filter", [["food", "GT", 4]])] }, false],
      ["match all", "stone", { filter: ["stone", smart("mod_filter", ["minecraft"])], matchAll: true }, true],
      ["match all, one fails", "stone", { filter: ["stone", "dirt"], matchAll: true }, false],
    ];
    const worn = (n) => { const s = stack("iron_sword"); s.getComponent("minecraft:durability").damage = n; return s; };
    cases.push(["damage matters", worn(5), { filter: ["iron_sword"] }, false], ["damage ignored", worn(5), { filter: ["iron_sword"], matchDamage: false }, true],
      ["same damage", worn(5), { filter: [worn(5)] }, true]);
    cases.push(["inspection: durability", worn(125), { filter: [smart("inspection_filter", [["durability", "LE", 50]])] }, true]);
    const ench = (id, level) => { const s = stack("iron_sword"); s.getComponent("minecraft:enchantable").addEnchantment({ type: EnchantmentTypes.get(id), level }); return s; };
    const named = (n) => { const s = stack("stone"); s.nameTag = n; return s; };
    const look = (...rule) => ({ filter: [smart("inspection_filter", [rule])] });
    cases.push(["components matter: name", named("a"), { filter: [named("b")], matchComponents: true }, false], ["same name", named("a"), { filter: [named("a")], matchComponents: true }, true],
      ["components ignored", named("a"), { filter: [named("b")] }, true], ["components matter: enchantment", ench("sharpness", 2), { filter: ["iron_sword"], matchComponents: true }, false],
      ["same enchantment", ench("sharpness", 2), { filter: [ench("sharpness", 2)], matchComponents: true }, true],
      ["inspection: enchantment 3", ench("sharpness", 3), look("enchant", "GE", 3), true], ["inspection: enchantment 2", ench("sharpness", 2), look("enchant", "GE", 3), false],
      ["inspection: not enchanted counts as -1, as in Java", "iron_sword", look("enchant", "LT", 9), true], ["inspection: full bucket", "water_bucket", look("fluid", "EQ", 100), true],
      ["inspection: empty bucket", "bucket", look("fluid", "GT", 0), false], ["inspection: battery", `${MR}test_battery`, look("energy", "GT", 50), true], ["inspection: no battery", "stone", look("energy", "GE", 0), false]);
    const r = await place(x, z);
    const got = [];
    for (const [name, item, s] of cases) {
      inv(c).clearAll();
      inv(r.b).setItem(0, typeof item === "string" ? stack(item) : item);
      inv(r.b).setItem(1, mod("sender_module_2", { targets: to, ...s }));
      r.r.counter = 0;
      r.r.compile(r.r.container);
      const [m] = r.r.modules;
      got.push([name, m.execute(r.r)]);
    }
    t.eq("all", got, cases.map(([name, , , ok]) => [name, ok]));
  }),
  test("filter round robin", async (t, x, z) => {
    const c = chest(x + 3, z, { 0: stack("dirt", 3), 1: stack("stone", 3), 2: stack("sand", 3) });
    const out = chest(x - 2, z);
    await place(x, z, undefined, [mod("puller_module_2", { targets: [target(x + 3, z)], filter: ["dirt", "stone", "sand"], augments: { filter_round_robin: 1 } }),
      mod("sender_module_2", { targets: [target(x - 2, z)] })]);
    await wait(3 * RUN);
    t.eq("one of each", [dump(inv(c)), dump(inv(out))], [{ 0: "dirtx2", 1: "stonex2", 2: "sandx2" }, { 0: "dirtx1", 1: "stonex1", 2: "sandx1" }]);
  }),
  test("seven directions", async (t, x, z) => {
    // the router looks north, so its left is east
    const all = { front: [0, 0, -1], back: [0, 0, 1], left: [1, 0, 0], right: [-1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
    for (const [facing, [dx, dy, dz]] of Object.entries(all)) {
      const c = at(x + dx, z + dz, Y + dy);
      const before = c.permutation;
      c.setType("minecraft:chest"); await wait(2);
      const r = await place(x, z, stack("dirt", 3), [mod("sender_module_1", { facing })]);
      await wait(RUN);
      t.eq(facing, [r.buffer, dump(inv(c))], ["dirtx2", { 0: "dirtx1" }]);
      inv(c).clearAll(); c.setPermutation(before); at(x, z).setType("minecraft:air"); await wait(2);
      loose(x, z).forEach((e) => e.remove());
    }
    const none = await place(x, z, stack("dirt", 3), [mod("sender_module_1")]);
    await wait(RUN);
    t.eq("none", none.buffer, "dirtx3");
  }),
  // ---------------------------------------------------------------- pullers
  test("pullers", async (t, x, z) => {
    const c = chest(x, z - 1, { 3: stack("dirt", 10), 5: stack("stone", 10), 7: stack("dirt", 3) });
    const p = await place(x, z, undefined, [mod("puller_module_1", { facing: "front", augments: { stack: 3 } })]);
    await wait(RUN);
    t.eq("first item, 8 at once", [p.buffer, dump(inv(c))], ["dirtx8", { 3: "dirtx2", 5: "stonex10", 7: "dirtx3" }]);
    await wait(4 * RUN);
    t.eq("then the same item from the other slots", [p.buffer, dump(inv(c))], ["dirtx13", { 5: "stonex10" }]);
    const c2 = chest(x + 3, z, { 0: stack("sand", 6) });
    const q = await place(x + 3, z + 3, undefined, [mod("puller_module_2", { targets: [target(x + 3, z)], regulator: 4, augments: { regulator: 1 } })]);
    await wait(4 * RUN);
    t.eq("regulator leaves 4", [q.buffer, dump(inv(c2))], ["sandx2", { 0: "sandx4" }]);
  }),
  test("furnace, brewing stand and composter sides", async (t, x, z) => {
    const f = set(x, z, "furnace");
    const send = async (face, item) => { const r = await place(x + 2, z, stack(item, 1), [mod("sender_module_2", { targets: [target(x, z, face)] })]); await wait(RUN); return r.buffer; };
    t.eq("ore from above, coal from the side", [await send("up", "raw_iron"), await send("north", "coal"), dump(inv(f))[0] ?? "", dump(inv(f))[1] ?? ""].slice(0, 2), [undefined, undefined]);
    t.eq("dirt is no fuel", await send("east", "dirt"), "dirtx1");
    await wait(205);
    const r = await place(x + 2, z, undefined, [mod("puller_module_2", { targets: [target(x, z, "down")] })]);
    await wait(RUN);
    t.eq("ingot from below", r.buffer, "iron_ingotx1");
    set(x, z + 4, "composter");
    const c = await place(x + 2, z + 4, stack("pumpkin_pie", 10), [mod("sender_module_2", { targets: [target(x, z + 4, "up")] })]);
    await wait(8 * RUN + 25);
    const d = await place(x - 2, z + 4, undefined, [mod("puller_module_2", { targets: [target(x, z + 4, "down")] })]);
    await wait(RUN);
    t.eq("composter: 7 pies, one bone meal", [c.buffer, d.buffer], ["pumpkin_piex3", "bone_mealx1"]);
  }),
  // ---------------------------------------------------------------- distributor
  test("distributor strategies", async (t, x, z) => {
    const run = async (dz, strategy, times, full) => {
      const c = [2, 4, 6].map((dx) => chest(x + dx, z + dz));
      if (full !== undefined) for (let i = 0; i < 27; i++) inv(c[full]).setItem(i, stack("stone", 64));
      await place(x, z + dz, stack("dirt", 64), [mod("distributor_module", { strategy, targets: [6, 2, 4].map((dx) => target(x + dx, z + dz)) })]);
      await wait(times * RUN);
      return c.map((b) => { let n = 0; for (let i = 0; i < 27; i++) if (inv(b).getItem(i)?.typeId === "minecraft:dirt") n += inv(b).getItem(i).amount; return n; });
    };
    const [rr, near, far, nearFull, random] = await Promise.all([run(0, "round_robin", 6), run(2, "nearest_first", 3), run(4, "furthest_first", 3), run(6, "nearest_first", 3, 0), run(8, "random", 9)]);
    t.eq("round robin", rr, [2, 2, 2]);
    t.eq("nearest first", near, [3, 0, 0]);
    t.eq("furthest first", far, [0, 0, 3]);
    t.eq("nearest that has room", nearFull, [0, 3, 0]);
    t.eq("random sends every time", random.reduce((a, b) => a + b), 9);
  }),
  test("distributor pulling", async (t, x, z) => {
    const c = [2, 4].map((dx) => chest(x + dx, z, { 0: stack("dirt", 5) }));
    const r = await place(x, z, undefined, [mod("distributor_module", { transfer: "to_router", targets: [2, 4].map((dx) => target(x + dx, z)) })]);
    t.eq("other look while pulling", inv(r.b).getItem(1).typeId, `${MR}distributor_module_pull`);
    await wait(4 * RUN);
    t.eq("takes turns", [r.buffer, ...c.map((b) => dump(inv(b))[0])], ["dirtx4", "dirtx3", "dirtx3"]);
  }),
  // ---------------------------------------------------------------- dropping
  test("dropper, void, creative", async (t, x, z) => {
    const d = await place(x, z, stack("dirt", 64), [mod("dropper_module", { facing: "front", regulator: 60, augments: { stack: 3, regulator: 1, pickup_delay: 2 } })]);
    const v = await place(x + 3, z, stack("dirt", 64), [mod("void_module", { augments: { stack: 2, regulator: 1 }, regulator: 58 })]);
    const c = await place(x + 5, z, undefined, [mod("creative_module", { filter: ["diamond"] })], [up("stack", 4)]);
    await wait(2 * RUN);
    t.eq("dropper keeps 60", [d.buffer, sum(loose(x, z - 1))], ["dirtx60", { dirt: 4 }]);
    t.eq("void keeps 58", v.buffer, "dirtx58");
    t.eq("creative makes 16 a run", c.buffer, "diamondx32");
  }),
  test("flinger", async (t, x, z) => {
    const f = await place(x, z, stack("dirt", 1), [mod("flinger_module", { facing: "back", speed: 0.8, pitch: 30 })]);
    await wait(RUN + 25);
    const [e] = loose(x, z + 7, 6);
    t.eq("empty", f.buffer, undefined);
    t.ok(`flies south: ${JSON.stringify(e?.location)}`, e && e.location.z > z + 4 && Math.abs(e.location.x - x - 0.5) < 0.6);
  }),
  // ---------------------------------------------------------------- vacuum
  test("vacuum", async (t, x, z) => {
    const v = await place(x, z, undefined, [mod("vacuum_module", { augments: { stack: 3 } })]);
    D.spawnItem(stack("dirt", 20), { x: x + 3.5, y: Y + 0.2, z: z + 0.5 });
    await wait(12);
    await wait(RUN);
    t.eq("8 of 20", [v.buffer, sum(loose(x + 3, z, 3))], ["dirtx8", { dirt: 12 }]);
    await wait(2 * RUN);
    t.eq("all", [v.buffer, sum(loose(x + 3, z, 3))], ["dirtx20", {}]);
    const out = await place(x, z + 9, undefined, [mod("vacuum_module", { facing: "right", augments: { range_down: 4, stack: 6 } })]);
    D.spawnItem(stack("sand", 5), { x: x + 5.5, y: Y + 0.2, z: z + 9.5 }); // facing north, right is west
    D.spawnItem(stack("sand", 7), { x: x - 1.5, y: Y + 0.2, z: z + 9.5 });
    await wait(12 + RUN);
    t.eq("range 2 to the west only", out.buffer, "sandx7");
  }),
  test("xp vacuum", async (t, x, z) => {
    const v = await place(x, z, undefined, [mod("vacuum_module", { augments: { xp_vacuum: 1 } })]);
    for (let i = 0; i < 12; i++) D.spawnXp({ x: x + 1.5 + (i % 4), y: Y + 0.5, z: z + 1.5 }, 1);
    await wait(RUN);
    t.ok(`bottles: ${v.buffer}`, /^experience_bottlex\d$/.test(v.buffer ?? ""));
  }),
  // ---------------------------------------------------------------- blocks
  test("breaker", async (t, x, z) => {
    const b = async (dx, id, s, form) => { set(x + dx, z - 1, id); const r = await place(x + dx, z, undefined, [mod("breaker_module", { facing: "front", ...s }, form)]); await wait(RUN); return [r.buffer, at(x + dx, z - 1).typeId.slice(10), sum(loose(x + dx, z - 1, 0))]; };
    const got = await Promise.all([
      b(0, "stone", {}), b(1, "stone", { enchants: [["silk_touch", 1]] }), b(2, "stone", { filter: ["stone"] }), b(3, "stone", { filter: ["stone"], matchType: "block" }),
      b(4, "diamond_ore", {}), b(5, "diamond_ore", {}, "breaker_module_iron"), b(6, "bedrock", {}), b(7, "glass", {}),
    ]);
    t.eq("stone gives cobblestone", got[0], ["cobblestonex1", "air", {}]);
    t.eq("silk touch", got[1], ["stonex1", "air", {}]);
    t.eq("filter by drop: stone does not match", got[2], [undefined, "stone", {}]);
    t.eq("filter by block", got[3], ["cobblestonex1", "air", {}]);
    t.eq("stone pickaxe leaves diamond ore alone", got[4], [undefined, "diamond_ore", {}]);
    t.eq("iron pickaxe", got[5], ["diamondx1", "air", {}]);
    t.eq("bedrock stays", got[6], [undefined, "bedrock", {}]);
    t.eq("glass: broken, nothing dropped", got[7], [undefined, "air", {}]);
    set(x, z + 3, "chest");
    inv(at(x, z + 3)).setItem(0, stack("diamond", 5));
    const full = await place(x, z + 4, stack("dirt", 1), [mod("breaker_module", { facing: "front" })]);
    await wait(RUN);
    t.eq("a chest: contents and chest fall to the ground when the buffer has something else", [full.buffer, sum(loose(x, z + 3, 2))], ["dirtx1", { chest: 1, diamond: 5 }]);
  }),
  test("placer", async (t, x, z) => {
    const p = async (dx, item, before, facing = "front") => { if (before === "waterlogged") pool(x + dx, z - 1); else if (before) set(x + dx, z - 1, before); const r = await place(x + dx, z, stack(item, 3), [mod("placer_module", { facing })]); await wait(RUN); return [r.buffer, at(x + dx, z - 1).typeId.slice(10)]; };
    const got = await Promise.all([p(0, "stone"), p(1, "stone", "dirt"), p(9, "stone", "waterlogged"), p(3, "stick"), p(4, "torch"), p(5, "oak_stairs"), p(6, "short_grass"), p(7, "redstone")]);
    t.eq("stone", got[0], ["stonex2", "stone"]);
    t.eq("not into dirt", got[1], ["stonex3", "dirt"]);
    t.eq("into water", got[2], ["stonex2", "stone"]);
    t.eq("a stick is no block", got[3], ["stickx3", "air"]);
    t.eq("torch", got[4], ["torchx2", "torch"]);
    t.eq("stairs", got[5], ["oak_stairsx2", "oak_stairs"]);
    t.eq("grass needs soil", got[6], ["short_grassx3", "air"]);
    t.eq("redstone dust", got[7], ["redstonex2", "redstone_wire"]);
    // What a player gets who stands at the router and looks the same way. See LIMITATIONS.md for how this was compared.
    const want = { wooden_door: ["minecraft:cardinal_direction", "east"], ladder: ["facing_direction", 2], chest: ["minecraft:cardinal_direction", "south"],
      observer: ["minecraft:facing_direction", "north"], oak_log: ["pillar_axis", "z"], wheat_seeds: ["growth", 0], piston: ["facing_direction", 2],
      hopper: ["facing_direction", 3], stone_button: ["facing_direction", 1], trapdoor: ["direction", 2] };
    const made = await Promise.all(Object.keys(want).map(async (id, i) => {
      const [bx, bz] = [x + (i % 5) * 2 - 1, z + 5 + 3 * Math.floor(i / 5)];
      if (id === "wheat_seeds") set(bx, bz - 1, "farmland", undefined, Y - 1);
      await place(bx, bz, stack(id, 2), [mod("placer_module", { facing: "front" })]);
      await wait(RUN);
      return [id, at(bx, bz - 1).permutation.getState(want[id][0])];
    }));
    t.eq("directions", made, Object.entries(want).map(([id, [, v]]) => [id, v]));
  }),
  test("extruder 1", async (t, x, z) => {
    set(x + 1, z, "redstone_block");
    const e = await place(x, z, stack("stone", 5), [mod("extruder_module_1", { facing: "front", redstone: "always", augments: { range_down: 13 } })], [up("speed", 9)]);
    await wait(30);
    t.eq("three blocks out", [e.buffer, [1, 2, 3, 4].map((n) => at(x, z - n).typeId.slice(10))], ["stonex2", ["stone", "stone", "stone", "air"]]);
    at(x + 1, z).setType("minecraft:air");
    await wait(30);
    t.eq("and back, as cobblestone", [e.buffer, [1, 2, 3].map((n) => at(x, z - n).typeId.slice(10)), sum(loose(x, z - 2, 2))], ["stonex2", ["air", "air", "air"], { cobblestone: 3 }]);
  }),
  test("extruder 2", async (t, x, z) => {
    set(x + 1, z, "redstone_block");
    const e = await place(x, z, undefined, [mod("extruder_module_2", { facing: "front", template: [["stone", 2], ["stick", 1], ["oak_log", 1]] })], [up("speed", 9)]);
    await wait(30);
    const row = () => [1, 2, 3, 4, 5].map((n) => { const p = at(x, z - n).permutation; return p.type.id === "minecraft:air" ? "" : [p.type.id.slice(MR.length), p.getState(`${MR}look_b`) * 16 + p.getState(`${MR}look_a`), p.getState(`${MR}mimic`)].join(" "); });
    const { LOOKS } = await import("../data_looks.js");
    const want = (l) => `template_frame_${Math.floor(l / 128)} ${l % 128} false`;
    t.eq("template: two stone, a gap, a log on its side", row(), [want(LOOKS.stone[""]), want(LOOKS.stone[""]), "", want(LOOKS.oak_log.z), ""]);
    at(x + 1, z).setType("minecraft:air");
    await wait(30);
    t.eq("gone again, nothing dropped", [row().join(""), loose(x, z - 3, 3).length, e.r.extra], ["", 0, {}]);
  }),
  // ---------------------------------------------------------------- detector
  test("detector", async (t, x, z) => {
    set(x, z - 1, "redstone_wire"); set(x, z + 1, "redstone_wire");
    const d = await place(x, z, stack("dirt", 1), [mod("detector_module", { facing: "front", filter: ["dirt"], signalLevel: 9 })]);
    await wait(RUN + 6);
    const power = (dz) => at(x, z + dz).permutation.getState("redstone_signal");
    t.eq("9 to the front only", [power(-1), power(1)], [9, 0]);
    inv(d.b.dimension.getBlock(d.b.location)).setItem(0, stack("stone"));
    await wait(RUN + 6);
    t.eq("off for stone", power(-1), 0);
  }),
  // ---------------------------------------------------------------- fluids
  test("fluid module", async (t, x, z) => {
    const f = async (dx, item, before, s) => { pool(x + dx, z - 1, null); const b = set(x + dx, z - 1, before); const r = await place(x + dx, z, stack(item, 1), [mod("fluid_module", { facing: "front", ...s })], [up("fluid", 35)]); await wait(RUN); return [r.buffer, at(x + dx, z - 1).typeId.slice(10), b.getComponent("minecraft:fluid_container")?.fillLevel]; };
    const out = { transfer: "from_router" };
    const got = await Promise.all([f(0, "bucket", "water", {}), f(2, "water_bucket", "air", out), f(4, "bucket", "cauldron", {}), f(6, "lava_bucket", "cauldron", out),
      f(8, "bucket", "stone", {}), f(10, "water_bucket", "redstone_wire", out), f(12, "water_bucket", "redstone_wire", { ...out, forceEmpty: true })]);
    t.eq("picks up a source", got[0], ["water_bucketx1", "air", undefined]);
    t.eq("pours", got[1].slice(0, 1), ["bucketx1"]);
    t.ok(`water there: ${got[1][1]}`, /water/.test(got[1][1]));
    t.eq("empty cauldron", got[2], ["bucketx1", "cauldron", 0]);
    t.eq("fills a cauldron", got[3], ["bucketx1", "cauldron", 6]);
    t.eq("nothing in stone", got[4], ["bucketx1", "stone", undefined]);
    t.eq("not into redstone", got[5].slice(0, 2), ["water_bucketx1", "redstone_wire"]);
    t.eq("over redstone when forced", got[6][0], "bucketx1");
    const r = await place(x + 6, z, stack("bucket", 1), [mod("fluid_module", { facing: "front" })], [up("fluid", 35)]);
    await wait(RUN);
    t.eq("takes the lava back", [r.buffer, at(x + 6, z - 1).getComponent("minecraft:fluid_container").fillLevel], ["lava_bucketx1", 0]);
    const slow = await place(x, z + 5, stack("water_bucket", 1), [mod("fluid_module_2", { ...out, targets: [target(x + 2, z + 5)] })]);
    await wait(RUN);
    t.ok(`rate without upgrades (${slow.r.fluidRate} mB/t) allows a bucket a second: ${slow.buffer}`, slow.buffer === (slow.r.fluidRate * 20 >= 1000 ? "bucketx1" : "water_bucketx1"));
  }),
  // ---------------------------------------------------------------- energy
  test("energy modules", async (t, x, z) => {
    const a = await place(x, z, undefined, [mod("energy_output_module", { facing: "front" })], [up("energy", 1)]);
    const b = await place(x, z - 1, undefined, [], [up("energy", 1)]);
    const c = await place(x + 3, z, undefined, [mod("energy_distributor_module", { targets: [target(x + 3, z - 3), target(x + 5, z)] })], [up("energy", 4)]);
    const d = await place(x + 3, z - 3, undefined, [], [up("energy", 4)]);
    const e = await place(x + 5, z, undefined, [], [up("energy", 4)]);
    await wait(2);
    a.r.energy = 20000; b.r.energy = 0; c.r.energy = 9000; d.r.energy = 0; e.r.energy = 0;
    const rate = a.r.energyRate;
    await wait(RUN);
    t.eq("output moves the transfer rate", [a.r.energy, b.r.energy], [20000 - rate, rate]);
    t.ok(`distributor shares evenly ${[c.r.energy, d.r.energy, e.r.energy]}`, d.r.energy === e.r.energy && d.r.energy > 0 && c.r.energy + d.r.energy + e.r.energy === 9000);
  }),
  // ---------------------------------------------------------------- order, termination, two routers
  test("module order and termination", async (t, x, z) => {
    const run = async (dz, termination, item) => {
      const c = [2, 4].map((dx) => chest(x + dx, z + dz));
      const r = await place(x, z + dz, stack(item, 10), [mod("sender_module_2", { targets: [target(x + 2, z + dz)], filter: ["dirt"], termination }), mod("sender_module_2", { targets: [target(x + 4, z + dz)] })]);
      await wait(RUN);
      return [r.buffer, ...c.map((b) => dump(inv(b))[0] ?? "")];
    };
    const got = await Promise.all([run(0, "none", "dirt"), run(2, "ran", "dirt"), run(4, "not_ran", "stone"), run(6, "ran", "stone")]);
    t.eq("all", got, [["dirtx8", "dirtx1", "dirtx1"], ["dirtx9", "dirtx1", ""], ["stonex10", "", ""], ["stonex9", "", "stonex1"]]);
  }),
  test("chain of routers loses and makes nothing", async (t, x, z) => {
    const c = chest(x, z - 3, Object.fromEntries(Array.from({ length: 27 }, (_, i) => [i, stack(["dirt", "stone", "sand"][i % 3], 64)])));
    const out = chest(x + 4, z);
    const fast = () => [up("speed", 9), up("stack", 6)];
    const b2 = await place(x + 3, z, undefined, [mod("sender_module_1", { facing: "left" })], fast());
    const b1 = await place(x, z, undefined, [mod("puller_module_2", { targets: [target(x, z - 3)] }), mod("sender_module_2", { targets: [target(x + 3, z)] })], fast());
    await wait(100);
    const total = {};
    for (const box of [c, out, b1.b, b2.b]) for (let i = 0; i < Math.min(27, inv(box).size); i++) { const s = inv(box).getItem(i); if (s && !s.typeId.startsWith(MR)) total[s.typeId.slice(10)] = (total[s.typeId.slice(10)] ?? 0) + s.amount; }
    t.eq("total", Object.fromEntries(Object.entries(total).sort()), { dirt: 576, sand: 576, stone: 576 });
    t.ok(`moved ${JSON.stringify(dump(inv(out)))}`, Object.keys(dump(inv(out))).length >= 20);
  }),
  test("camouflage", async (t, x, z) => {
    const { camouflageFrom, CAMOUFLAGE, lookOf } = await import("../camo.js");
    const { LOOKS } = await import("../data_looks.js");
    const camo = (id, states) => { const i = up("camouflage"); i.setDynamicProperty(CAMOUFLAGE, JSON.stringify(camouflageFrom(BlockPermutation.resolve(`minecraft:${id}`, states)))); return i; };
    const r = await place(x, z, stack("dirt", 7), [mod("detector_module", { facing: "front" }), mod("void_module")], [camo("oak_log", { pillar_axis: "x" })]);
    r.r.facing;
    await wait(RUN + 5);
    const b = at(x, z);
    t.eq("looks like the log, keeps the contents", [lookOf(b.permutation), b.typeId.includes("emitter"), Object.values(dump(inv(b))).length, router(b).facing], [LOOKS.oak_log.x, true, 4, "north"]);
    inv(b).setItem(10, undefined);
    router(b).invalidate();
    await wait(RUN);
    t.eq("back to normal", [at(x, z).typeId, router(at(x, z)).facing], [`${MR}modular_router_emitter`, "north"]);
    t.eq("chests and doors are refused", ["chest", "wooden_door", "dirt", "oak_slab", "oak_stairs"].map((id) => Boolean(camouflageFrom(BlockPermutation.resolve(`minecraft:${id}`)))), [false, false, true, true, true]);
  }),
  test("camouflage shapes", async (t, x, z) => {
    const { camouflageFrom, lookStates } = await import("../camo.js");
    const { LOOKS } = await import("../data_looks.js");
    const cases = [["oak_slab", { "minecraft:vertical_half": "bottom" }], ["oak_slab", { "minecraft:vertical_half": "top" }], ...[0, 1, 2, 3].map((w) => ["oak_stairs", { weirdo_direction: w }]), ["cut_copper_stairs", { weirdo_direction: 2, upside_down_bit: true }]];
    // where a stick comes to rest on the game's block and on ours
    const measure = () => Promise.all(cases.map(async ([id, states], n) => Promise.all([0, 1].map(async (mine) => {
      let p = BlockPermutation.resolve(`minecraft:${id}`, states);
      if (mine) { const c = camouflageFrom(p); const l = lookStates(LOOKS[c.block][c.state]); p = BlockPermutation.resolve(`${MR}template_frame_${l.part}`, l.states); }
      const [bx, bz] = [x - 3 + (n % 4) * 3, z - 3 + Math.floor(n / 4) * 6 + mine * 3];
      at(bx, bz).setPermutation(p);
      const heights = [];
      for (const [dx, dz] of [[0.2, 0.5], [0.8, 0.5], [0.5, 0.2], [0.5, 0.8]]) {
        const e = D.spawnItem(stack("stick"), { x: bx + dx, y: Y + 1.4, z: bz + dz });
        e.clearVelocity();
        await wait(22);
        heights.push(Math.round((e.location.y - Y) * 10));
        e.remove();
      }
      return heights.join(" ");
    }))));
    const first = await measure();
    const again = first.every(([v, m]) => v === m) ? first : await measure(); // the game pushes some sticks away at random
    const got = first.map((pair, i) => (pair[0] === pair[1] ? pair : again[i]));
    t.eq("same collision as the game's blocks", got.map(([, m]) => m), got.map(([v]) => v));
  }),
  test("camouflage joined", async (t, x0, z0) => {
    const [x, z] = [Math.max(x0, 14), Math.max(z0, 14)];
    const { camouflageFrom, lookStates, simpleLook } = await import("../camo.js");
    const { LOOKS } = await import("../data_looks.js");
    const side = (w) => ["east", "west", "south", "north"][w];
    const c = (...d) => Object.fromEntries(d.map((k) => [`minecraft:connection_${k}`, true]));
    const cases = [...["inner_left", "inner_right", "outer_left", "outer_right"].flatMap((k, i) => [0, 1, 2, 3].map((w) => ["oak_stairs", { weirdo_direction: w, "minecraft:corner": k, upside_down_bit: (i + w) % 4 === 3 }])),
      ["oak_fence", {}], ["oak_fence", c("east")], ["nether_brick_fence", c("north", "south", "west")], ["glass_pane", c("east", "west")], ["iron_bars", c("south")],
      ["cobblestone_wall", { wall_post_bit: true, wall_connection_type_west: "short" }], ["cobblestone_wall", { wall_connection_type_north: "short", wall_connection_type_south: "short" }]];
    // Where a chicken lands at eight places, on the game's block and on ours. The game pushes loose items off an add-on's stairs.
    const heights = async (p, bx, bz, low) => Promise.all([[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8], [0.5, 0.15], [0.5, 0.85], [0.15, 0.5], [0.85, 0.5]].map(async ([dx, dz], i) => {
      await wait(i * 14); // one at a time: they push each other
      const e = D.spawnEntity("minecraft:chicken", { x: bx + dx, y: Y + (/stairs/.test(p.type.id) || p.type.id.startsWith(MR) && low ? 1.1 : 1.7), z: bz + dz });
      let y;
      for (let k = 0; k < 12; k++) { await wait(1); if (k > 4 && e.isOnGround) { y = e.location.y; break; } }
      e.remove();
      return y === undefined ? "none" : Math.round((y - Y) * 10);
    }));
    const wrong = [];
    for (let from = 0; from < cases.length; from += 8) {
      await Promise.all(cases.slice(from, from + 8).map(async ([id, states], n) => {
       for (let attempt = 0; attempt < 2; attempt++) { // chickens hop now and then: only what differs twice counts
        const [bx, bz] = [x - 6 + (n % 4) * 4, z - 6 + Math.floor(n / 4) * 8];
        const p = BlockPermutation.resolve(`minecraft:${id}`, states);
        const l = lookStates(LOOKS[id][camouflageFrom(p).state]);
        const mine = BlockPermutation.resolve(`${MR}modular_router_camo_${l.part}`, l.states);
        const got = [];
        for (const [i, q] of [p, mine].entries()) {
          const b = at(bx, bz + i * 4);
          if (i) { // a real router with the upgrade
            b.setType(`${MR}modular_router`);
            await wait(2);
            const upgrade = stack(`${MR}camouflage_upgrade`);
            upgrade.setDynamicProperty(`${MR}camouflage`, JSON.stringify(camouflageFrom(p)));
            inv(b).setItem(10, upgrade);
            router(b).invalidate();
            await wait(6);
            if (b.permutation !== q) got.push(`not the wanted look: ${b.typeId}`);
          } else {
            b.setPermutation(q);
            b.setPermutation(q); // the game joins blocks when they are placed
          }
          const real = at(bx, bz + i * 4).permutation;
          if (Object.entries(states).some(([k, v]) => i === 0 && real.getState(k) !== v)) got.push("changed by the game");
          got.push(await heights(q, bx, bz + i * 4, /stairs/.test(id)));
          at(bx, bz + i * 4).setType("minecraft:air");
        }
        const [theirs, ours] = got.slice(-2); // "none": it had not landed in time, or slid off
        const both = theirs.map((v, i) => [v, ours[i]]).filter((v) => !v.includes("none"));
        if (got.length === 2 && both.length >= 4 && both.every(([a, b]) => a === b)) return;
        if (attempt) wrong.push([id, side(states.weirdo_direction), states["minecraft:corner"], camouflageFrom(p).state, ...got]);
       }
      }));
    }
    t.eq("same surface as the game's blocks", wrong, []);
    const joined = LOOKS.oak_fence.ns;
    t.eq("alone", [simpleLook(joined), simpleLook(LOOKS.oak_stairs.inner_nw_top)], [LOOKS.oak_fence[""], LOOKS.oak_stairs.north_top]);
    t.eq("walls", [{ wall_connection_type_north: "tall", wall_connection_type_east: "short", wall_post_bit: true }, { wall_connection_type_east: "tall", wall_connection_type_west: "tall" }]
      .map((s) => camouflageFrom(BlockPermutation.resolve("minecraft:brick_wall", s)).state), ["ne_tall", "ew_flat_tall"]);
  }),
  test("placer2", async (t, x0, z) => {
    const x = x0 + 3;
    const dyed = (id, data, i) => { const c = set(x + 8, z + 8, "chest"); D.runCommand(`replaceitem block ${x + 8} ${Y} ${z + 8} slot.container ${i} ${id} 2 ${data}`); return inv(c).getItem(i) ?? inv(c).getItem(i); };
    set(x + 8, z + 8, "chest"); await wait(2);
    const put = async (dx, dz, item, before, facing = "front", states) => {
      const target = facing === "up" ? [x + dx, z + dz, Y + 1] : [x + dx, z + dz - 1, Y];
      if (before) set(target[0], target[1], before, states, target[2]);
      const r = await place(x + dx, z + dz, typeof item === "string" ? stack(item, 1) : item, [mod("placer_module", { facing })]);
      await wait(RUN);
      const b = at(...target);
      return [r.buffer ?? null, b.typeId.slice(10), b.permutation, b.getItemStack(1, true)?.localizationKey];
    };
    const bed = await put(-3, 0, dyed("bed", 14, 0));
    t.eq("red bed, head away from the router", [bed[1], bed[3], bed[2].getState("direction"), bed[2].getState("head_piece_bit"), at(x - 3, z - 2).permutation.getState("head_piece_bit"), at(x - 3, z - 2).getItemStack(1, true)?.localizationKey],
      ["bed", "item.bed.red.name", 2, false, true, "item.bed.red.name"]);
    set(x, z - 2, "stone");
    t.eq("no room for a bed", (await put(0, 0, dyed("bed", 3, 1))).slice(0, 2), ["bedx1", "air"]);
    const flag = await put(3, 0, dyed("banner", 10, 2));
    t.eq("lime banner on the floor", [flag[1], flag[3], flag[2].getState("ground_sign_direction")], ["standing_banner", "item.banner.lime.name", 0]);
    set(x + 6, z - 2, "stone");
    const wall = await put(6, 0, dyed("banner", 1, 3));
    t.eq("red banner on the wall", [wall[1], wall[3], wall[2].getState("facing_direction")], ["wall_banner", "item.banner.red.name", 3]);
    set(x - 3, z + 4, "stone");
    const sign = await put(-3, 6, "oak_sign");
    t.eq("sign on the wall", [sign[1], sign[2].getState("facing_direction")], ["wall_sign", 3]);
    t.eq("hanging sign", (await put(0, 6, "oak_hanging_sign")).slice(0, 2), [null, "oak_hanging_sign"]);
    t.eq("pot", (await put(3, 6, "decorated_pot")).slice(0, 2), [null, "decorated_pot"]);
    t.eq("frames are no blocks, as in Java", (await put(6, 6, "frame")).slice(0, 2), ["framex1", "air"]);
    const more = [];
    for (const [item, before, facing, states] of [["oak_slab", "oak_slab", "up"], ["oak_slab", "oak_slab", "front"], ["oak_slab", "oak_slab", "front", { "minecraft:vertical_half": "top" }], ["cut_copper_slab", "cut_copper_slab", "up"], ["candle", "candle", "front"], ["snow_layer", "snow_layer", "up"], ["turtle_egg", "turtle_egg", "front"], ["sea_pickle", "sea_pickle", "front", { cluster_count: 3 }]]) {
      const r = await put(more.length % 4 * 3 - 3, 11, item, before, facing, states);
      const s = r[2];
      more.push([r[0], r[1], s.getState("candles") ?? s.getState("height") ?? s.getState("cluster_count") ?? s.getState("turtle_egg_count") ?? ""].join(" "));
      for (const [a, b] of [[Y, 0], [Y, -1], [Y + 1, 0]]) at(x + (more.length - 1) % 4 * 3 - 3, z + 11 + b, a).setType("minecraft:air");
    }
    t.eq("one more of the same", more, [" oak_double_slab ", "oak_slabx1 oak_slab ", " oak_double_slab ", " double_cut_copper_slab ", " candle 1", " snow_layer 1", " turtle_egg two_egg", "sea_picklex1 sea_pickle 3"]);
  }),
]);
