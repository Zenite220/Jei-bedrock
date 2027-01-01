// The Activator Module on blocks, items and entities, and the Breaker's and Vacuum's rarer cases. No players.
import { BlockPermutation, EnchantmentTypes, world } from "@minecraft/server";
import { MR, Y, at, D, dump, inv, router, runTests, stack, wait } from "./lib.js";
import { describe } from "../filters.js";
import { readSettings, writeSettings } from "../settings.js";

const set = (x, z, id, states, y = Y) => { const b = at(x, z, y); b.setPermutation(BlockPermutation.resolve(`minecraft:${id}`, states)); return b; };
let n = 0;
/** A router facing north at a free place with one Activator, run once. @returns what is left in it and what lies in front */
async function use(item, settings, prepare, dy = 0) {
  const [x, z] = [5 + (n % 9) * 10, 8 + Math.floor(n / 9) * 11];
  n++;
  prepare?.(x, z);
  const b = set(x, z, "stone");
  b.setPermutation(BlockPermutation.resolve(`${MR}modular_router`, { "minecraft:cardinal_direction": "north" }));
  await wait(2);
  const r = router(b);
  r.counter = 0;
  const m = stack(`${MR}activator_module`);
  const s = { ...readSettings(m), facing: "front", ...settings };
  if (settings?.whitelist) s.filter = { 0: describe(stack(settings.whitelist)) };
  s.whitelist = Boolean(settings?.whitelist);
  inv(b).setItem(0, typeof item === "string" ? stack(item) : item);
  inv(b).setItem(1, writeSettings(m, s));
  inv(b).setItem(10, stack(`${MR}energy_upgrade`, 5));
  r.invalidate();
  await wait(2);
  r.energy = 1000;
  // Just after the server starts, it sometimes does not tick a chunk's blocks for a second. Count the router's own ticks.
  const from = r.pulseCounter;
  await wait(25);
  for (let i = 0; i < 100 && r.pulseCounter - from < 25; i++) await wait(1);
  const box = { location: { x: x - 2, y: Y - 1, z: z - 4 }, volume: { x: 5, y: 4, z: 4 } };
  const items = {};
  for (const e of D.getEntities({ type: "minecraft:item", ...box })) { const i = e.getComponent("minecraft:item").itemStack; items[i.typeId.slice(10)] = (items[i.typeId.slice(10)] ?? 0) + i.amount; }
  const held = inv(b).getItem(0);
  const front = at(x, z - 1 + 0, Y + dy);
  return { held: held && `${held.typeId.slice(10)}x${held.amount}`, item: held, block: front.typeId.slice(10), state: (k) => front.permutation.getState(k), items, r, x, z, box, spent: 1000 - r.energy };
}
const ahead = (id, states) => (x, z) => set(x, z - 1, id, states);
// Animals that walk off before the router's turn would make a test fail for no fault of the router.
const still = (e) => { e.addEffect("slowness", 2000, { amplifier: 255, showParticles: false }); return e; };
const mob = (type, more) => (x, z) => { const e = still(D.spawnEntity(`minecraft:${type}`, { x: x + 0.5, y: Y, z: z - 1.5 })); more?.(e); };
const entity = { action: "use_item_on_entity" };
const near = (r, type) => D.getEntities({ type: `minecraft:${type}`, ...r.box });
const enchanted = (id, e, level) => { const s = stack(id); s.getComponent("minecraft:enchantable").addEnchantment({ type: EnchantmentTypes.get(e), level }); return s; };
const test = (name, run) => ({ name, parallel: true, run });

runTests([
  test("blocks react", async (t) => {
    const lever = await use(undefined, {}, (x, z) => { set(x, z - 2, "stone"); set(x, z - 1, "lever", { lever_direction: "north" }); });
    t.eq("lever with an empty hand", [lever.state("open_bit"), lever.spent], [true, 0]);
    const door = await use(undefined, {}, (x, z) => { set(x, z - 1, "wooden_door"); set(x, z - 1, "wooden_door", { upper_block_bit: true }, Y + 1); });
    t.eq("door opens", door.state("open_bit"), true);
    t.eq("iron door does not", (await use(undefined, {}, (x, z) => { set(x, z - 1, "iron_door"); set(x, z - 1, "iron_door", { upper_block_bit: true }, Y + 1); })).state("open_bit"), false);
    t.eq("composter takes one", [(await use(stack("pumpkin_pie", 3), {}, ahead("composter"))).held], ["pumpkin_piex2"]);
    const cauldron = await use(stack("bucket", 3), {}, ahead("cauldron", { fill_level: 6, cauldron_liquid: "water" }));
    t.eq("bucket from a cauldron: the rest stays, the full one falls out", [cauldron.held, cauldron.items], ["bucketx2", { water_bucket: 1 }]);
    const tnt = await use("flint_and_steel", {}, ahead("tnt"));
    t.eq("TNT", [tnt.block, near(tnt, "tnt").length, tnt.item.getComponent("minecraft:durability").damage], ["air", 1, 1]);
    near(tnt, "tnt").forEach((e) => e.remove());
    const hive = await use("shears", {}, ahead("beehive", { honey_level: 5 }));
    t.eq("shears on a full hive", [hive.items, hive.state("honey_level")], [{ honeycomb: 3 }, 0]);
  }),
  test("tools on blocks", async (t) => {
    const got = await Promise.all([use("iron_hoe", {}, ahead("dirt")), use("iron_axe", {}, ahead("oak_log", { pillar_axis: "x" })), use("iron_shovel", { look: "below" }, (x, z) => set(x, z - 1, "grass_block", undefined, Y - 1), -1),
      use(stack("bone_meal", 2), {}, (x, z) => { set(x, z - 1, "farmland", undefined, Y - 1); set(x, z - 1, "wheat"); }), use(stack("stone", 2), {}, (x, z) => set(x, z - 3, "stone")), use("iron_pickaxe", {}, ahead("dirt"))]);
    t.eq("hoe", [got[0].block, got[0].item?.getComponent("minecraft:durability").damage], ["farmland", 1]);
    t.eq("axe", [got[1].block, got[1].state("pillar_axis")], ["stripped_oak_log", "x"]);
    t.eq("shovel, looking down", got[2].block, "grass_path");
    t.eq("bone meal", [got[3].held, got[3].state("growth") > 1], ["bone_mealx1", true]);
    t.eq("a block goes on the face of the block ahead", [got[4].held, at(got[4].x, got[4].z - 2).typeId], ["stonex1", "minecraft:stone"]);
    t.eq("nothing to do: no energy used", [got[5].block, got[5].spent], ["dirt", 0]);
  }),
  test("filter on the hand", async (t) => {
    t.eq("blocked", (await use("iron_hoe", { whitelist: "iron_axe" }, ahead("dirt"))).block, "dirt");
    t.eq("allowed", (await use("iron_hoe", { whitelist: "iron_hoe" }, ahead("dirt"))).block, "farmland");
  }),
  test("thrown and poured", async (t) => {
    const s = await use(stack("snowball", 4), {});
    t.eq("snowball", s.held, "snowballx3");
    const boat = await use("water_bucket", { look: "below" }, (x, z) => { set(x, z - 1, "glass", undefined, Y - 1); for (const [dx, dz] of [[1, 0], [-1, 0], [0, -1]]) set(x + dx, z - 1 + dz, "glass"); });
    t.eq("water bucket", [boat.held, /water/.test(boat.block)], ["bucketx1", true]);
  }),
  test("entities", async (t) => {
    const cow = await use("bucket", entity, mob("cow", (e) => e.triggerEvent("minecraft:ageable_grow_up")));
    t.eq("milk", cow.held, "milk_bucketx1");
    const sheep = await use("shears", entity, mob("sheep", (e) => e.triggerEvent("minecraft:ageable_grow_up")));
    t.ok(`wool ${JSON.stringify(sheep.items)}`, Object.keys(sheep.items).some((k) => /_wool$/.test(k)));
    t.eq("and it is bare", near(sheep, "sheep")[0]?.hasComponent("minecraft:is_dyeable") && !near(sheep, "sheep")[0].hasComponent("minecraft:is_sheared"), false);
    const dyed = await use(stack("red_dye", 2), entity, mob("sheep"));
    t.eq("dye", [dyed.held, near(dyed, "sheep")[0].getComponent("minecraft:color").value], ["red_dyex1", 14]);
    const tag = stack("name_tag"); tag.nameTag = "Bob";
    const named = await use(tag, entity, mob("pig"));
    t.eq("name tag", [named.held, near(named, "pig")[0].nameTag], [undefined, "Bob"]);
    const pigs = await use(stack("carrot", 5), { ...entity, entityMode: "round_robin" }, (x, z) => { for (let i = 0; i < 2; i++) still(D.spawnEntity("minecraft:pig", { x: x + 0.5, y: Y, z: z - 1.5 })).triggerEvent("minecraft:ageable_grow_up"); });
    await wait(21);
    t.eq("two pigs breed", [pigs.r.buffer.amount, near(pigs, "pig").filter((e) => e.hasComponent("minecraft:is_baby")).length], [3, 1]);
    const villager = await use(stack("bread", 5), entity, mob("villager_v2"));
    t.eq("villagers are left alone", villager.held, "breadx5");
  }),
  test("attack", async (t) => {
    const hit = { action: "attack_entity" };
    const z = await use("iron_sword", hit, mob("zombie"));
    const [e] = near(z, "zombie");
    t.eq("iron sword: 6 less armour, one wear, 150 FE", [Math.round(20 - (e?.getComponent("minecraft:health").currentValue ?? 0)) >= 5, z.item.getComponent("minecraft:durability").damage, z.spent], [true, 1, 150]);
    // some zombies spawn with armour
    const bare = (e) => { for (const part of ["head", "chest", "legs", "feet"]) e.runCommand(`replaceitem entity @s slot.armor.${part} 0 air`); };
    const strong = await use(enchanted("diamond_sword", "smite", 5), hit, mob("zombie", bare));
    const left = near(strong, "zombie").map((x) => x.getComponent("minecraft:health").currentValue);
    t.eq(`Smite V: 19.5 less armour, left ${left}`, near(strong, "zombie").filter((x) => x.getComponent("minecraft:health").currentValue > 1).length, 0);
    const hand = await use(undefined, hit, mob("cow"));
    t.eq("bare hand: 1", near(hand, "cow")[0]?.getComponent("minecraft:health").currentValue, 9);
  }),
  test("additions", async (t) => {
    const egg = await use(undefined, {}, ahead("dragon_egg"));
    t.eq("the dragon egg teleports", egg.block, "air");
    t.eq("candle put out", (await use(undefined, {}, ahead("candle", { lit: true }))).state("lit"), false);
    const frame = await use("frame", {}, (x, z) => set(x, z - 2, "stone"));
    t.eq("frame on the block ahead", [frame.held, frame.block, frame.state("facing_direction")], [undefined, "frame", 3]);
    t.eq("slab becomes double", (await use("oak_slab", {}, ahead("oak_slab", { "minecraft:vertical_half": "top" }))).block, "oak_double_slab");
    t.eq("bone meal on moss", (await use(stack("bone_meal", 2), {}, ahead("moss_block"))).held, "bone_mealx1");
    t.eq("lilac drops itself", (await use(stack("bone_meal", 2), {}, ahead("lilac"))).items, { lilac: 1 });
    // sixteen meals: a one in 14000 chance that none works
    const tree = await use(stack("bone_meal", 16), {}, (x, z) => { set(x, z - 1, "dirt", undefined, Y - 1); set(x, z - 1, "oak_sapling"); });
    for (let i = 0; i < 16 && at(tree.x, tree.z - 1).typeId === "minecraft:oak_sapling"; i++) await wait(20);
    t.eq("a tree grows", at(tree.x, tree.z - 1).typeId, "minecraft:oak_log");
  }),
  test("pots and paintings", async (t) => {
    const [filled, full, taken, bamboo] = await Promise.all([use(stack("poppy", 2), {}, ahead("flower_pot")), use("dandelion", {}, (x, z) => D.runCommand(`structure load modularrouters:pot_fern ${x} ${Y} ${z - 1}`)),
      use(undefined, {}, (x, z) => D.runCommand(`structure load modularrouters:pot_fern ${x} ${Y} ${z - 1}`)), use("bamboo", {}, ahead("flower_pot"))]);
    t.eq("a flower goes into the pot", [filled.held, filled.state("update_bit")], ["poppyx1", true]);
    t.eq("a full pot takes no more", [full.held, full.items], ["dandelionx1", {}]);
    t.eq("an empty hand takes the plant out", [taken.block, taken.state("update_bit"), taken.items], ["flower_pot", false, { fern: 1 }]);
    t.eq("bamboo too", bamboo.held, undefined);
    const wall = (w, h) => (x, z) => { for (let i = 0; i < w; i++) for (let y = 0; y < h; y++) set(x - ((w - 1) >> 1) + i, z - 2, "stone", undefined, Y + y - ((h - 1) >> 1)); };
    const sizes = [];
    for (const [w, h] of [[1, 1], [2, 1]]) {
      const r = await use("painting", {}, wall(w, h));
      await wait(110); // the game takes down paintings without a wall
      const found = D.getEntities({ type: "minecraft:painting", ...r.box });
      sizes.push([r.held, ...found.map((e) => e.getAABB().extent).map((e) => [Math.round(e.x * 2), Math.round(e.y * 2)])]);
      found.forEach((e) => e.remove());
    }
    t.eq("paintings as large as the wall", sizes, [[undefined, [1, 1]], [undefined, [2, 1]]]);
    t.eq("no wall, no painting", (await use("painting", {}, (x, z) => set(x, z - 2, "torch"))).held, "paintingx1");
  }),
  test("thrown by structure", async (t) => {
    const { Potions } = await import("@minecraft/server");
    const cow = (x, z) => still(D.spawnEntity("minecraft:cow", { x: x + 0.5, y: Y, z: z - 2.5 }));
    const seen = [];
    const watch = world.afterEvents.projectileHitBlock.subscribe(({ projectile }) => projectile.isValid && seen.push(projectile.typeId));
    const [splash, lingering, pearl] = await Promise.all([use(Potions.resolve("minecraft:strong_poison", "ThrownSplash"), {}, cow), use(Potions.resolve("minecraft:swiftness", "ThrownLingering"), {}), use(stack("ender_pearl", 3), {}, (x, z) => set(x, z - 4, "stone"))]);
    await wait(25);
    const effects = near(splash, "cow")[0]?.getEffect("poison");
    t.ok(`the cow is there: ${near(splash, "cow").length}`, near(splash, "cow").length === 1);
    t.eq("splash potion", [splash.held, effects?.amplifier], [undefined, 1]);
    t.eq("lingering potion", [lingering.held, D.getEntities({ type: "minecraft:area_effect_cloud", location: { x: lingering.x, y: Y, z: lingering.z - 4 }, maxDistance: 5 }).length], [undefined, 1]);
    t.eq("ender pearl", [pearl.held, near(pearl, "ender_pearl").length], ["ender_pearlx2", 0]);
    world.afterEvents.projectileHitBlock.unsubscribe(watch);
  }),
  test("breeding", async (t) => {
    const pair = async (type, food) => {
      const r = await use(stack(food, 5), { ...entity, entityMode: "round_robin" }, (x, z) => { for (const dx of [0.3, 0.7]) { const e = D.spawnEntity(`minecraft:${type}`, { x: x + dx, y: Y, z: z - 1.5 }, type === "sniffer" ? { spawnEvent: "minecraft:spawn_adult" } : {}); if (e.hasComponent("minecraft:is_baby")) e.triggerEvent("minecraft:ageable_grow_up"); e.addEffect("slowness", 400, { amplifier: 10 }); } });
      await wait(45);
      const out = [inv(at(r.x, r.z)).getItem(0)?.amount, D.getEntities({ type: "minecraft:item", ...r.box }).map((e) => e.getComponent("minecraft:item").itemStack.typeId.slice(10))];
      near(r, type).forEach((e) => e.remove());
      return out;
    };
    const [turtle, sniffer] = await Promise.all([pair("turtle", "seagrass"), pair("sniffer", "torchflower_seeds")]);
    t.eq("two turtles take one each", turtle[0], 3);
    t.eq("two sniffers, one egg", sniffer, [3, ["sniffer_egg"]]);
  }),
  { name: "mushrooms", run: async (t) => { // on its own: it clears a large area
    const { growFungus, growMushroom } = await import("../mushrooms.js");
    const count = (x, z, re) => { let n = 0; for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) for (let y = 0; y < 30; y++) if (re.test(at(x + a, z + b, Y + y).typeId)) n++; return n; };
    const clear = (x, z) => { for (let y = 0; y < 30; y += 10) D.runCommand(`fill ${x - 4} ${Y + y} ${z - 4} ${x + 4} ${Y + y + 9} ${z + 4} air`); };
    const [x, z] = [84, 84];
    clear(x, z);
    for (const kind of ["brown", "red"]) {
      set(x, z, `${kind}_mushroom`);
      t.ok(`${kind} grows`, growMushroom(at(x, z)));
      t.eq(`${kind} cap`, count(x, z, /mushroom_block$/), kind === "brown" ? 45 : 45);
      const stem = count(x, z, /mushroom_stem$/);
      t.ok(`${kind} stem ${stem}`, stem >= 4 && stem <= 12);
      clear(x, z);
    }
    set(x, z, "brown_mushroom"); set(x + 1, z, "stone", undefined, Y + 1); for (let y = 4; y < 14; y++) set(x + 3, z, "stone", undefined, Y + y);
    t.eq("no room", [growMushroom(at(x, z)), at(x, z).typeId], [false, "minecraft:brown_mushroom"]);
    clear(x, z);
    set(x, z, "warped_fungus"); t.ok("fungus", growFungus(at(x, z), "warped")); const wart = count(x, z, /warped_wart_block$/); t.ok(`wart blocks ${wart}`, wart > 20); clear(x, z);
  } },
], () => { D.runCommand("difficulty normal"); D.runCommand("gamerule domobloot false"); });
