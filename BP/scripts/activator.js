// The Activator Module. Java uses a fake player that clicks; Bedrock scripts cannot click, so each vanilla use is written out here.
import { BlockPermutation, BlockTypes, EnchantmentTypes, EntityDamageCause, ItemStack, Potions, system, world } from "@minecraft/server";
import { NS, OFFSETS, add, blockAt, center, faceIndex, inventoryOf, withAmount } from "./common.js";
import { CompiledModule, opposite, registerKind } from "./compiled.js";
import { particles } from "./effects.js";
import { growFungus, growMushroom } from "./mushrooms.js";
import { compostChance, growCompost, isFullCube, isReplaceable, placeItem, short } from "./vanilla.js";

const HAND_BLACKLIST = new Set([`${NS}:modular_router`]);
const DIRT = new Set(["grass_block", "dirt", "podzol", "mycelium", "coarse_dirt", "dirt_with_roots", "grass_path"]);
const COLORS = ["white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray", "light_gray", "cyan", "purple", "blue", "brown",
  "green", "red", "black"];
const CROPS = { wheat: ["growth", 7], beetroot: ["growth", 7], carrots: ["growth", 7], potatoes: ["growth", 7], melon_stem: ["growth", 7],
  pumpkin_stem: ["growth", 7], sweet_berry_bush: ["growth", 3], cocoa: ["age", 2], torchflower_crop: ["growth", 7], pitcher_crop: ["growth", 7] };
const TREES = { oak: "oak", spruce: "spruce", birch: "birch", jungle: "jungle", acacia: "savanna", cherry: "cherry", mangrove_propagule: "mangrove", azalea: "azalea", flowering_azalea: "azalea" };
/** Four saplings in a square make a big tree; dark and pale oak grow only like this. */
const BIG_TREES = { spruce: "mega_spruce", jungle: "mega_jungle", dark_oak: "roofed", pale_oak: "pale_oak" };

/** One use. `stack` is what the fake player holds; what it holds afterwards goes back into the router. */
class Use {
  constructor(router, stack, sneaking, dropAt) {
    this.router = router;
    this.dimension = router.dimension;
    this.stack = stack;
    this.sneaking = sneaking;
    this.dropAt = dropAt;
  }
  get id() {
    return this.stack ? short(this.stack.typeId) : "";
  }
  shrink(n = 1) {
    this.stack = this.stack.amount > n ? withAmount(this.stack, this.stack.amount - n) : undefined;
    return true;
  }
  /** Java: ItemUtils.createFilledResult: one item of the stack turns into another. */
  turnInto(item) {
    if (this.stack.amount === 1) this.stack = item;
    else {
      this.shrink();
      this.drop(item);
    }
    return true;
  }
  drop(item, at = this.dropAt) {
    this.dimension.spawnItem(item, at);
  }
  /** Tools wear out, with Unbreaking as in Java. */
  wear(n = 1) {
    const d = this.stack?.getComponent("minecraft:durability");
    if (!d) return true;
    const level = enchantment(this.stack, "unbreaking");
    let damage = d.damage;
    for (let i = 0; i < n; i++) if (Math.random() < 1 / (level + 1)) damage++;
    if (damage >= d.maxDurability) {
      this.sound("random.break");
      this.stack = undefined;
    } else d.damage = damage;
    return true;
  }
  sound(id, at = this.dropAt) {
    if (this.router.upgradeCount("muffler") === 0) this.dimension.playSound(id, at);
  }
}
function enchantment(item, id) {
  return item?.getComponent("minecraft:enchantable")?.getEnchantment(EnchantmentTypes.get(id))?.level ?? 0;
}
const set = (block, states) => block.setPermutation(Object.entries(states).reduce((p, [k, v]) => p.withState(k, v), block.permutation));
/** Another block that keeps the direction and whatever else both have. */
function turnTo(block, typeId) {
  let p = BlockPermutation.resolve(typeId);
  const has = p.getAllStates();
  for (const [k, v] of Object.entries(block.permutation.getAllStates())) if (k in has) p = p.withState(k, v);
  block.setPermutation(p);
}
const state = (block, name) => block.permutation.getState(name);

// ------------------------------------------------------------------ the block's own reaction (Java: BlockState.use, useItemOn)
function useBlock(u, block) {
  const id = short(block.typeId);
  const at = center(block.location);
  if (id === "lever") {
    set(block, { open_bit: !state(block, "open_bit") });
    u.sound("random.click", at);
    return true;
  }
  if (/_button$/.test(id)) {
    if (state(block, "button_pressed_bit")) return true;
    set(block, { button_pressed_bit: true });
    u.sound("random.click", at);
    const { dimension, location, typeId } = block;
    system.runTimeout(() => { // the engine only releases buttons pressed by a player
      const b = blockAt(dimension, location);
      if (b?.typeId === typeId && state(b, "button_pressed_bit")) set(b, { button_pressed_bit: false });
    }, /stone/.test(id) ? 20 : 30);
    return true;
  }
  if (/(_door|trapdoor|fence_gate)$/.test(id) && !/^iron_/.test(id)) {
    const lower = state(block, "upper_block_bit") ? blockAt(block.dimension, add(block.location, OFFSETS[0])) : block;
    if (!lower) return false;
    const open = !state(lower, "open_bit");
    set(lower, { open_bit: open });
    u.sound(open ? "random.door_open" : "random.door_close", at);
    return true;
  }
  if (/powered_repeater$/.test(id)) {
    set(block, { repeater_delay: (state(block, "repeater_delay") + 1) % 4 });
    return true;
  }
  if (/powered_comparator$/.test(id)) {
    set(block, { output_subtract_bit: !state(block, "output_subtract_bit") });
    return true;
  }
  if (/^daylight_detector/.test(id)) {
    block.setType(id.endsWith("inverted") ? "minecraft:daylight_detector" : "minecraft:daylight_detector_inverted");
    return true;
  }
  if (id === "composter") {
    if (state(block, "composter_fill_level") === 8) {
      set(block, { composter_fill_level: 0 });
      u.drop(new ItemStack("minecraft:bone_meal"), { ...at, y: at.y + 0.6 });
      u.sound("block.composter.empty", at);
      return true;
    }
    return u.stack && compostChance(u.stack) !== undefined && growCompost(block, u.stack) ? u.shrink() : false;
  }
  if (id === "cauldron" || block.getComponent("minecraft:fluid_container")) return useCauldron(u, block);
  if (id === "jukebox") {
    const box = inventoryOf(block);
    const player = block.getComponent("minecraft:record_player");
    const disc = box?.getItem(0);
    if (disc) {
      player.ejectRecord();
      return true;
    }
    if (!/^music_disc/.test(u.id)) return false;
    player.setRecord(u.stack.typeId, true);
    return u.shrink();
  }
  if (id === "sweet_berry_bush" && state(block, "growth") > 1 && u.id !== "bone_meal") {
    u.drop(new ItemStack("minecraft:sweet_berries", (state(block, "growth") > 2 ? 2 : 1) + Math.floor(Math.random() * 2)), at);
    set(block, { growth: 1 });
    u.sound("block.sweet_berry_bush.pick", at);
    return true;
  }
  if (/^cave_vines.*with_berries$/.test(id)) {
    u.drop(new ItemStack("minecraft:glow_berries"), at);
    const age = state(block, "growing_plant_age");
    block.setPermutation(BlockPermutation.resolve("minecraft:cave_vines", { growing_plant_age: age }));
    return true;
  }
  if (/^(bee_nest|beehive)$/.test(id) && state(block, "honey_level") === 5) {
    if (u.id === "shears") {
      u.drop(new ItemStack("minecraft:honeycomb", 3), at);
      u.wear();
    } else if (u.id === "glass_bottle") u.turnInto(new ItemStack("minecraft:honey_bottle"));
    else return false;
    set(block, { honey_level: 0 });
    return true;
  }
  if (id === "respawn_anchor" && u.id === "glowstone" && state(block, "respawn_anchor_charge") < 4) {
    set(block, { respawn_anchor_charge: state(block, "respawn_anchor_charge") + 1 });
    u.sound("respawn_anchor.charge", at);
    return u.shrink();
  }
  if (id === "tnt" && /^(flint_and_steel|fire_charge)$/.test(u.id)) {
    block.setType("minecraft:air");
    block.dimension.spawnEntity("minecraft:tnt", { ...at, y: at.y - 0.5 });
    return u.id === "fire_charge" ? u.shrink() : u.wear();
  }
  if (id === "pumpkin" && u.id === "shears") {
    block.setPermutation(BlockPermutation.resolve("minecraft:carved_pumpkin", { "minecraft:cardinal_direction": u.router.facing }));
    u.drop(new ItemStack("minecraft:pumpkin_seeds", 4), at);
    u.sound("pumpkin.carve", at);
    return u.wear();
  }
  if (id === "end_portal_frame" && u.id === "ender_eye" && !state(block, "end_portal_eye_bit")) {
    set(block, { end_portal_eye_bit: true });
    u.sound("block.end_portal_frame.fill", at);
    return u.shrink();
  }
  if (id === "bell") {
    u.sound("block.bell.hit", at);
    return true;
  }
  if (id === "noteblock") {
    if (!above(block)?.isAir) return false;
    u.sound("note.harp", at);
    return true;
  }
  if (id === "flower_pot") return usePot(u, block);
  if (id === "dragon_egg") return teleportEgg(u, block);
  if (/candle(_cake)?$/.test(id) && !u.stack && state(block, "lit")) {
    set(block, { lit: false });
    return true;
  }
  if (/candle$/.test(id) && u.stack?.typeId === block.typeId && state(block, "candles") < 3) {
    set(block, { candles: state(block, "candles") + 1 });
    return u.shrink();
  }
  return false;
}

const PLANTS = new Set(`dandelion poppy blue_orchid allium azure_bluet red_tulip orange_tulip white_tulip pink_tulip oxeye_daisy cornflower
  lily_of_the_valley wither_rose torchflower open_eyeblossom closed_eyeblossom oak_sapling spruce_sapling birch_sapling jungle_sapling
  acacia_sapling dark_oak_sapling cherry_sapling pale_oak_sapling mangrove_propagule azalea flowering_azalea red_mushroom brown_mushroom
  crimson_fungus warped_fungus crimson_roots warped_roots fern deadbush cactus bamboo`.split(/\s+/));
/** Java: FlowerPotBlock. The plant is block data: a structure puts it in, and what falls out of an emptied pot tells what it was. */
function usePot(u, block) {
  const full = state(block, "update_bit");
  if (PLANTS.has(u.id)) {
    if (full) return true; // Java counts this as done
    world.structureManager.place(`${NS}:pot_${u.id}`, u.dimension, block.location);
    return u.shrink();
  }
  if (!full) return true;
  block.setType("minecraft:air"); // the plant drops
  block.setType("minecraft:flower_pot");
  return true;
}

/** Java: DragonEggBlock.teleport */
function teleportEgg(u, block) {
  const near = (n) => Math.floor(Math.random() * n) - Math.floor(Math.random() * n);
  for (let i = 0; i < 200; i++) {
    const to = blockAt(u.dimension, add(block.location, { x: near(16), y: near(8), z: near(16) }));
    if (!to?.isAir) continue;
    to.setPermutation(block.permutation);
    block.setType("minecraft:air");
    return true;
  }
  return false;
}

function useCauldron(u, block) {
  const c = block.getComponent("minecraft:fluid_container");
  if (!c) return false;
  const type = c.fillLevel > 0 ? c.getFluidType() : undefined;
  const at = center(block.location);
  if (u.id === "bucket" && c.fillLevel === 6 && /^(Water|Lava|PowderSnow)$/.test(type)) {
    c.fillLevel = 0;
    u.sound(type === "Lava" ? "bucket.fill_lava" : "bucket.fill_water", at);
    return u.turnInto(new ItemStack({ Water: "minecraft:water_bucket", Lava: "minecraft:lava_bucket", PowderSnow: "minecraft:powder_snow_bucket" }[type]));
  }
  const pour = { water_bucket: "Water", lava_bucket: "Lava", powder_snow_bucket: "PowderSnow" }[u.id];
  if (pour) {
    c.fillLevel = 6;
    c.setFluidType(pour);
    u.sound(pour === "Lava" ? "bucket.empty_lava" : "bucket.empty_water", at);
    return u.turnInto(new ItemStack("minecraft:bucket"));
  }
  if (u.id === "glass_bottle" && type === "Water" && c.fillLevel >= 2) {
    c.fillLevel -= 2;
    return u.turnInto(new ItemStack("minecraft:potion"));
  }
  return false;
}

// ------------------------------------------------------------------ the item's reaction to a block (Java: Item.useOn)
const above = (block) => blockAt(block.dimension, add(block.location, OFFSETS[1]));

function useItemOnBlock(u, block, face) {
  const id = u.id;
  const target = short(block.typeId);
  const at = center(block.location);
  if (/_hoe$/.test(id) && face !== "down" && DIRT.has(target) && target !== "podzol" && target !== "mycelium" && above(block)?.isAir) {
    if (target === "dirt_with_roots") u.drop(new ItemStack("minecraft:hanging_roots"), at);
    block.setType(/^(coarse_dirt|dirt_with_roots)$/.test(target) ? "minecraft:dirt" : "minecraft:farmland");
    u.sound("use.gravel", at);
    return u.wear();
  }
  if (/_shovel$/.test(id)) {
    if (/campfire$/.test(target) && !state(block, "extinguished")) {
      set(block, { extinguished: true });
      return u.wear();
    }
    if (face !== "down" && DIRT.has(target) && target !== "grass_path" && above(block)?.isAir) {
      block.setType("minecraft:grass_path");
      u.sound("use.grass", at);
      return u.wear();
    }
  }
  if (/_axe$/.test(id)) {
    const next = /_(log|wood|stem|hyphae)$|^bamboo_block$/.test(target) && !target.startsWith("stripped_") ? `stripped_${target}`
      : /^waxed_/.test(target) ? target.slice(6) : /^oxidized_/.test(target) ? target.replace("oxidized", "weathered")
        : /^weathered_/.test(target) ? target.replace("weathered", "exposed") : /^exposed_/.test(target) ? target.replace(/^exposed_/, "") : undefined;
    const to = next === "copper" ? "copper_block" : next;
    if (to && BlockTypes.get(`minecraft:${to}`)) {
      turnTo(block, `minecraft:${to}`);
      u.sound("use.wood", at);
      return u.wear();
    }
  }
  if (id === "honeycomb" && /copper/.test(target) && !target.startsWith("waxed_")) {
    const to = `minecraft:waxed_${target === "copper_block" ? "copper" : target}`;
    if (BlockTypes.get(to)) {
      turnTo(block, to);
      u.sound("copper.wax.on", at);
      return u.shrink();
    }
  }
  if (id === "flint_and_steel" || id === "fire_charge") {
    const used = () => { u.sound(id === "fire_charge" ? "mob.ghast.fireball" : "fire.ignite", at); return id === "fire_charge" ? u.shrink() : u.wear(); };
    if (state(block, "extinguished") === true) {
      set(block, { extinguished: false });
      return used();
    }
    if (/candle/.test(target) && state(block, "lit") === false) {
      set(block, { lit: true });
      return used();
    }
    const next = blockAt(block.dimension, add(block.location, OFFSETS[faceIndex(face)]));
    if (!next?.isAir) return false;
    next.setType(/^soul_(sand|soil)$/.test(short(blockAt(next.dimension, add(next.location, OFFSETS[0]))?.typeId ?? "")) ? "minecraft:soul_fire" : "minecraft:fire");
    return used();
  }
  if (id === "bone_meal") return boneMeal(u, block, target, at);
  const beside = isReplaceable(block) ? block : blockAt(block.dimension, add(block.location, OFFSETS[faceIndex(face)]));
  if (/_spawn_egg$/.test(id)) {
    if (!beside) return false;
    const p = beside.location;
    u.dimension.spawnEntity(`minecraft:${id.slice(0, -10)}`, { x: p.x + 0.5, y: p.y, z: p.z + 0.5 });
    return u.shrink();
  }
  if (/minecart$/.test(id) && /rail$/.test(target)) {
    u.dimension.spawnEntity(`minecraft:${{ minecart: "minecart", chest_minecart: "chest_minecart", hopper_minecart: "hopper_minecart", tnt_minecart: "tnt_minecart", command_block_minecart: "command_block_minecart" }[id]}`, at);
    return u.shrink();
  }
  if (id === "armor_stand" && beside?.isAir) {
    u.dimension.spawnEntity("minecraft:armor_stand", { ...center(beside.location), y: beside.location.y });
    return u.shrink();
  }
  if (/^(frame|glow_frame)$/.test(id) && beside?.isAir && isFullCube(block.typeId)) {
    beside.setPermutation(BlockPermutation.resolve(`minecraft:${id}`, { facing_direction: faceIndex(face) }));
    u.sound("block.itemframe.place", at);
    return u.shrink();
  }
  if (id === "painting") return hangPainting(u, beside, face);
  if (id === "end_crystal" && /^(obsidian|bedrock)$/.test(target) && above(block)?.isAir) {
    u.dimension.spawnEntity("minecraft:ender_crystal", { ...at, y: at.y + 0.5 });
    return u.shrink();
  }
  if (id === "firework_rocket" && beside) {
    u.dimension.spawnEntity("minecraft:fireworks_rocket", center(beside.location));
    return u.shrink();
  }
  // Blocks and seeds go on the clicked face.
  const place = (at, facing, clicked) => at && placeItem(withAmount(u.stack, 1), at, facing, clicked);
  // Java: a slab, candle and the like first takes one more of the same.
  if ((u.stack.typeId === block.typeId && place(block, face, true)) || place(beside, opposite[face], beside === block)) {
    u.sound("use.stone", at);
    return u.shrink();
  }
  return false;
}

/** The same list is in tools/build_structures.py. Java: the paintings of the placeable tag, without those newer than Bedrock's old names. */
const PAINTINGS = [["pointer pigscene burningskull", 4, 4], ["skeleton donkeykong", 4, 3], ["fighters", 4, 2], ["match bust stage void skullandroses wither", 2, 2],
  ["pool courbet sunset sea creebet", 2, 1], ["wanderer graham", 1, 2], ["kebab aztec alban aztec2 bomb plant wasteland", 1, 1]]
  .map(([names, w, h]) => ({ names: names.split(" "), w, h }));
const DIRECTIONS = ["south", "west", "north", "east"];
const LEFT = { south: "east", west: "south", north: "west", east: "north" }; // Java: Direction.getCounterClockWise

/** Java: Painting.create: a random one of the largest that fit */
function hangPainting(u, block, face) {
  const i = DIRECTIONS.indexOf(face);
  if (!block || i < 0) return false;
  const left = OFFSETS[faceIndex(LEFT[face])];
  const back = OFFSETS[faceIndex(opposite[face])];
  const others = u.dimension.getEntities({ type: "minecraft:painting", location: center(block.location), maxDistance: 8 }).map((e) => e.getAABB());
  const free = (n, y) => {
    const b = blockAt(block.dimension, { x: block.location.x + left.x * n, y: block.location.y + y, z: block.location.z + left.z * n });
    const wall = b && blockAt(block.dimension, add(b.location, back));
    if (!wall || !isFullCube(wall.typeId) || !(b.isAir || isReplaceable(b) || /torch|lever|button|sign|carpet/.test(b.typeId))) return false;
    const c = center(b.location);
    return others.every((o) => ["x", "y", "z"].some((k) => Math.abs(o.center[k] - c[k]) >= o.extent[k] + 0.49));
  };
  const fits = ({ w, h }) => {
    for (let n = -((w - 1) >> 1); n <= w >> 1; n++) for (let y = -((h - 1) >> 1); y <= h >> 1; y++) if (!free(n, y)) return false;
    return true;
  };
  const best = PAINTINGS.find(fits);
  if (!best) return false;
  const same = PAINTINGS.filter((p) => p.w * p.h === best.w * best.h && fits(p)).flatMap((p) => p.names);
  world.structureManager.place(`${NS}:painting_${same[Math.floor(Math.random() * same.length)]}_${i}`, u.dimension, block.location);
  u.sound("block.itemframe.place", center(block.location));
  return u.shrink();
}

function boneMeal(u, block, target, at) {
  const grown = () => {
    particles(u.dimension, "minecraft:crop_growth_emitter", at);
    u.sound("item.bone_meal.use", at);
    return u.shrink();
  };
  const crop = CROPS[target];
  if (crop) {
    const [name, max] = crop;
    const now = state(block, name);
    if (now >= max) return false;
    set(block, { [name]: Math.min(max, now + (max === 7 ? 2 + Math.floor(Math.random() * 4) : 1)) });
    return grown();
  }
  if (/_sapling$|^(mangrove_propagule|azalea|flowering_azalea)$/.test(target)) {
    const kind = target.replace(/_sapling$/, "");
    if (state(block, "hanging")) {
      if (state(block, "propagule_stage") >= 4) return false;
      set(block, { propagule_stage: state(block, "propagule_stage") + 1 });
      return grown();
    }
    if (Math.random() < 0.45) growTree(u, block, kind); // Java: a sapling grows at 45 % of the tries
    return grown();
  }
  if (/^(red|brown)_mushroom$/.test(target)) {
    if (Math.random() < 0.4) growMushroom(block); // Java: 40 %
    return grown();
  }
  if (/^(crimson|warped)_fungus$/.test(target)) {
    const kind = target.split("_")[0];
    if (blockAt(u.dimension, add(block.location, OFFSETS[0]))?.typeId !== `minecraft:${kind}_nylium`) return false;
    if (Math.random() < 0.4) growFungus(block, kind);
    return grown();
  }
  if (target === "moss_block" && above(block)?.isAir) {
    u.dimension.placeFeature("minecraft:moss_patch_bonemeal_feature", above(block).location, false);
    return grown();
  }
  if (target === "cave_vines") {
    block.setPermutation(BlockPermutation.resolve("minecraft:cave_vines_body_with_berries", { growing_plant_age: state(block, "growing_plant_age") }));
    return grown();
  }
  if (/^(sunflower|lilac|rose_bush|peony)$/.test(target)) {
    u.drop(new ItemStack(`minecraft:${target}`), at);
    return grown();
  }
  if (target === "pink_petals" || target === "wildflowers") {
    if (state(block, "growth") < 3) set(block, { growth: state(block, "growth") + 1 });
    else u.drop(new ItemStack(`minecraft:${target}`), at);
    return grown();
  }
  if (target === "sea_pickle" && !state(block, "dead_bit") && state(block, "cluster_count") < 3) {
    set(block, { cluster_count: 3 });
    return grown();
  }
  if (target === "kelp" || /^bamboo(_sapling)?$/.test(target)) {
    let top = block;
    while (above(top)?.typeId === block.typeId) top = above(top);
    const next = above(top);
    if (target === "kelp" ? next?.typeId !== "minecraft:water" : !next?.isAir) return false;
    next.setPermutation(target === "bamboo_sapling" ? BlockPermutation.resolve("minecraft:bamboo") : top.permutation);
    if (target === "bamboo_sapling") block.setType("minecraft:bamboo");
    return grown();
  }
  if (target === "grass_block" && above(block)?.isAir) {
    for (let i = 0; i < 24; i++) {
      const spread = () => Math.floor(Math.random() * 7) - 3;
      const b = blockAt(u.dimension, { x: block.location.x + spread(), y: block.location.y + 1, z: block.location.z + spread() });
      if (!b?.isAir || blockAt(u.dimension, add(b.location, OFFSETS[0]))?.typeId !== "minecraft:grass_block") continue;
      b.setType(Math.random() < 0.88 ? "minecraft:short_grass" : Math.random() < 0.6 ? "minecraft:dandelion" : "minecraft:poppy");
    }
    return grown();
  }
  if (/^(short_grass|fern)$/.test(target) && above(block)?.isAir) {
    const tall = BlockPermutation.resolve(target === "fern" ? "minecraft:large_fern" : "minecraft:tall_grass");
    block.setPermutation(tall);
    above(block).setPermutation(tall.withState("upper_block_bit", true));
    return grown();
  }
  return false;
}

/** Java: TreeGrower.growTree */
function growTree(u, block, kind) {
  const { x, y, z } = block.location;
  const put = (squares, feature) => {
    const before = squares.map((b) => b.permutation);
    squares.forEach((b) => b.setType("minecraft:air"));
    try {
      if (u.dimension.placeFeature(`minecraft:${feature}_tree_feature`, squares[0].location, false)) return true;
    } catch {
      // this version of the game has no such feature
    }
    squares.forEach((b, i) => b.setPermutation(before[i]));
    return false;
  };
  for (const [dx, dz] of BIG_TREES[kind] ? [[0, 0], [0, -1], [-1, 0], [-1, -1]] : []) {
    const four = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => blockAt(u.dimension, { x: x + dx + a, y, z: z + dz + b }));
    if (four.every((b) => b?.typeId === block.typeId)) return put(four, BIG_TREES[kind]);
  }
  return TREES[kind] ? put([block], TREES[kind]) : false;
}

// ------------------------------------------------------------------ the item by itself (Java: Item.use)
const THROWN = { snowball: ["snowball", 1.5], egg: ["egg", 1.5], blue_egg: ["egg", 1.5], brown_egg: ["egg", 1.5], experience_bottle: ["xp_bottle", 0.7],
  wind_charge: ["wind_charge_projectile", 1.5] };
const FISH = { cod_bucket: "cod", salmon_bucket: "salmon", pufferfish_bucket: "pufferfish", tropical_fish_bucket: "tropicalfish", axolotl_bucket: "axolotl", tadpole_bucket: "tadpole" };

/** Things the game does not let a script make directly. @returns the entity */
function fromStructure(u, name, eye) {
  const at = { x: Math.floor(eye.x), y: Math.floor(eye.y), z: Math.floor(eye.z) };
  const kind = `minecraft:${name.replace(/_\d+$/, "")}`;
  const box = { type: kind, location: at, volume: { x: 1, y: 1, z: 1 } };
  const before = new Set(u.dimension.getEntities(box).map((e) => e.id));
  world.structureManager.place(`${NS}:${name}`, u.dimension, at);
  const entity = u.dimension.getEntities(box).find((e) => !before.has(e.id));
  entity?.teleport(eye);
  return entity;
}

function useItem(u, eye, look) {
  const id = u.id;
  if (/^(ender_pearl|(splash|lingering)_potion)$/.test(id)) {
    const effect = u.stack.getComponent("minecraft:potion")?.potionEffectType.id;
    const kind = id === "ender_pearl" ? "" : `_${Potions.getAllEffectTypes().findIndex((t) => t.id === effect)}`;
    const entity = fromStructure(u, id + kind, eye);
    if (!entity) return false;
    // Java: a pearl flies at 1.5; a potion at 0.5, thrown 20 degrees higher than the eyes look
    const flat = Math.hypot(look.x, look.z);
    const up = kind ? Math.atan2(look.y, flat) + Math.PI / 9 : 0;
    const v = kind ? { x: flat ? look.x / flat * Math.cos(up) : 0, y: flat ? Math.sin(up) : look.y, z: flat ? look.z / flat * Math.cos(up) : 0 } : look;
    const speed = kind ? 0.5 : 1.5;
    entity.getComponent("minecraft:projectile").shoot({ x: v.x * speed, y: v.y * speed, z: v.z * speed });
    u.sound("random.bow", eye);
    return u.shrink();
  }
  const thrown = THROWN[id];
  if (thrown) {
    const entity = u.dimension.spawnEntity(`minecraft:${thrown[0]}`, eye);
    const v = { x: look.x * thrown[1], y: look.y * thrown[1] + (id === "experience_bottle" ? 0.3 : 0), z: look.z * thrown[1] };
    entity.getComponent("minecraft:projectile").shoot(v);
    u.sound("random.bow", eye);
    return u.shrink();
  }
  if (id === "bucket" || id === "glass_bottle") {
    const source = trace(u.dimension, eye, look, (b) => (b.isLiquid && state(b, "liquid_depth") === 0) || (!b.isLiquid && b.isWaterlogged));
    if (!source) return false;
    const { block } = source;
    const lava = /lava/.test(block.typeId);
    if (id === "glass_bottle") return !lava && u.turnInto(new ItemStack("minecraft:potion"));
    if (block.isLiquid) block.setType("minecraft:air");
    else block.setWaterlogged(false);
    u.sound(lava ? "bucket.fill_lava" : "bucket.fill_water", eye);
    return u.turnInto(new ItemStack(lava ? "minecraft:lava_bucket" : "minecraft:water_bucket"));
  }
  const fluid = id === "lava_bucket" ? "lava" : id === "water_bucket" || FISH[id] ? "water" : undefined;
  if (fluid || id === "powder_snow_bucket") {
    const hit = trace(u.dimension, eye, look, (b) => !b.isAir && !b.isLiquid);
    if (!hit) return false;
    const at = isReplaceable(hit.block) ? hit.block : hit.before;
    if (!at || !(at.isAir || isReplaceable(at))) return false;
    if (fluid === "water" && u.dimension.id === "minecraft:nether") u.sound("random.fizz", eye);
    else at.setType(fluid ? `minecraft:flowing_${fluid}` : "minecraft:powder_snow");
    if (FISH[id]) u.dimension.spawnEntity(`minecraft:${FISH[id]}`, center(at.location));
    u.sound(fluid === "lava" ? "bucket.empty_lava" : "bucket.empty_water", eye);
    return u.turnInto(new ItemStack("minecraft:bucket"));
  }
  if (/(^|_)(boat|raft)$/.test(id) || id === "waterlily") {
    const hit = trace(u.dimension, eye, look, (b) => b.isLiquid);
    if (!hit || /lava/.test(hit.block.typeId)) return false;
    const top = above(hit.block);
    if (id === "waterlily") {
      if (!top?.isAir) return false;
      top.setType("minecraft:waterlily");
    } else u.dimension.spawnEntity(/chest/.test(id) ? "minecraft:chest_boat" : "minecraft:boat", { ...center(hit.block.location), y: hit.block.location.y + 1 });
    return u.shrink();
  }
  return false;
}

/** Walk along a line, up to a player's reach. @returns the first block that matches, and the one before it */
function trace(dimension, eye, look, matches) {
  let before;
  let last = "";
  for (let n = 0; n <= 5; n += 0.1) {
    const p = { x: Math.floor(eye.x + look.x * n), y: Math.floor(eye.y + look.y * n), z: Math.floor(eye.z + look.z * n) };
    const key = `${p.x},${p.y},${p.z}`;
    if (key === last) continue;
    last = key;
    const block = blockAt(dimension, p);
    if (!block) return undefined;
    if (matches(block)) return { block, before };
    if (isFullCube(block.typeId)) return undefined;
    before = block;
  }
  return undefined;
}

// ------------------------------------------------------------------ entities (Java: Player.interactOn)
const NO_INTERACT = new Set(["villager_v2", "villager", "wandering_trader"]); // Java: tag activator_interact_blacklist
const BREED = { cow: ["wheat"], mooshroom: ["wheat"], sheep: ["wheat"], goat: ["wheat"], pig: ["carrot", "potato", "beetroot"],
  chicken: ["wheat_seeds", "beetroot_seeds", "melon_seeds", "pumpkin_seeds", "torchflower_seeds", "pitcher_pod"],
  rabbit: ["carrot", "golden_carrot", "dandelion"], horse: ["golden_apple", "golden_carrot", "enchanted_golden_apple"],
  donkey: ["golden_apple", "golden_carrot", "enchanted_golden_apple"], llama: ["hay_block"], hoglin: ["crimson_fungus"], strider: ["warped_fungus"],
  bee: ["poppy", "dandelion", "cornflower", "blue_orchid", "allium", "azure_bluet", "oxeye_daisy", "sunflower"], panda: ["bamboo"], fox: ["sweet_berries", "glow_berries"],
  wolf: ["beef", "chicken", "mutton", "porkchop", "rabbit", "cooked_beef", "cooked_chicken", "cooked_mutton", "cooked_porkchop", "cooked_rabbit", "rotten_flesh"],
  cat: ["cod", "salmon"], ocelot: ["cod", "salmon"], camel: ["cactus"], armadillo: ["spider_eye"],
  turtle: ["seagrass"], frog: ["slime_ball"], axolotl: ["tropical_fish_bucket"], sniffer: ["torchflower_seeds"] };
const loves = new Map(); // entity ID -> { until, cooldown }

function useOnEntity(u, entity, owner) {
  const kind = short(entity.typeId);
  const at = entity.location;
  const baby = entity.hasComponent("minecraft:is_baby");
  const id = u.id;
  if (id === "shears" && !entity.hasComponent("minecraft:is_sheared") && !baby) {
    const drops = { sheep: () => new ItemStack(`minecraft:${COLORS[entity.getComponent("minecraft:color")?.value ?? 0]}_wool`, 1 + Math.floor(Math.random() * 3)),
      snow_golem: () => new ItemStack("minecraft:carved_pumpkin"), bogged: () => new ItemStack(Math.random() < 0.5 ? "minecraft:red_mushroom" : "minecraft:brown_mushroom", 2) }[kind];
    if (drops && !(kind === "sheep" && !entity.hasComponent("minecraft:is_dyeable"))) {
      entity.triggerEvent(kind === "bogged" ? "be_sheared" : "minecraft:on_sheared");
      u.drop(drops(), { ...at, y: at.y + 1 });
      u.sound("mob.sheep.shear", at);
      return u.wear();
    }
    if (kind === "mooshroom") {
      const brown = entity.getComponent("minecraft:variant")?.value === 1;
      entity.remove();
      u.dimension.spawnEntity("minecraft:cow", at);
      u.drop(new ItemStack(`minecraft:${brown ? "brown" : "red"}_mushroom`, 5), { ...at, y: at.y + 1 });
      u.sound("mob.sheep.shear", at);
      return u.wear();
    }
  }
  if (id === "bucket" && !baby && /^(cow|mooshroom|goat)$/.test(kind)) {
    u.sound("mob.cow.milk", at);
    return u.turnInto(new ItemStack("minecraft:milk_bucket"));
  }
  if (id === "bowl" && kind === "mooshroom" && !baby) return u.turnInto(new ItemStack("minecraft:mushroom_stew"));
  if (id === "water_bucket" && /^(cod|salmon|pufferfish|tadpole)$/.test(kind)) {
    entity.remove();
    u.sound("bucket.fill_fish", at);
    return u.turnInto(new ItemStack(`minecraft:${kind}_bucket`));
  }
  const dye = /^(\w+)_dye$/.exec(id)?.[1];
  if (dye && (kind === "sheep" || (/^(wolf|cat)$/.test(kind) && entity.getComponent("minecraft:tameable")?.isTamed))) {
    const color = entity.getComponent("minecraft:color");
    const value = COLORS.indexOf(dye);
    if (value < 0 || !color || color.value === value) return false;
    color.value = value;
    return u.shrink();
  }
  if (id === "name_tag" && u.stack.nameTag && kind !== "player") {
    entity.nameTag = u.stack.nameTag;
    return u.shrink();
  }
  if (id === "flint_and_steel" && kind === "creeper") {
    entity.triggerEvent("minecraft:start_exploding_forced");
    u.sound("fire.ignite", at);
    return u.wear();
  }
  if (id === "saddle" && kind === "pig" && !baby && !entity.hasComponent("minecraft:is_saddled")) {
    entity.triggerEvent("minecraft:on_saddled");
    return u.shrink();
  }
  if (id === "iron_ingot" && kind === "iron_golem") {
    const health = entity.getComponent("minecraft:health");
    if (health.currentValue >= health.effectiveMax) return false;
    health.setCurrentValue(Math.min(health.effectiveMax, health.currentValue + 25));
    u.sound("mob.irongolem.repair", at);
    return u.shrink();
  }
  const tame = entity.getComponent("minecraft:tameable");
  if (tame && !tame.isTamed && owner && tame.getTameItems.some((i) => i.typeId === u.stack?.typeId)) {
    const done = Math.random() < (tame.probability || 1 / 3) && tame.tame(owner);
    particles(u.dimension, done ? "minecraft:heart_particle" : "minecraft:basic_smoke_particle", { ...at, y: at.y + 1 }, 5, 0.4);
    return u.shrink();
  }
  if (BREED[kind]?.includes(id)) return feed(u, entity, kind, baby);
  return false;
}

/** Growing and breeding. The engine has no script access to love mode, so the script pairs the animals. */
function feed(u, entity, kind, baby) {
  const at = entity.location;
  const eaten = () => (kind === "axolotl" ? u.turnInto(new ItemStack("minecraft:water_bucket")) : u.shrink());
  const now = system.currentTick;
  if (baby) {
    // Java: a tenth of the remaining time per item, and it grows up in the end.
    const fed = (loves.get(entity.id)?.fed ?? 0) + 1;
    loves.set(entity.id, { fed, until: now + 24000, cooldown: 0 });
    particles(u.dimension, "minecraft:villager_happy", { ...at, y: at.y + 0.5 }, 4, 0.3);
    if (fed >= 10) {
      try {
        entity.triggerEvent("minecraft:ageable_grow_up");
      } catch {
        // grows by itself
      }
    }
    return eaten();
  }
  const mine = loves.get(entity.id);
  if (mine && (mine.cooldown > now || (mine.until > now && !mine.fed))) return false;
  const mate = u.dimension.getEntities({ type: entity.typeId, location: at, maxDistance: 8 })
    .find((e) => e.id !== entity.id && (loves.get(e.id)?.until ?? 0) > now && !(loves.get(e.id).cooldown > now) && !loves.get(e.id).fed);
  loves.set(entity.id, { until: now + 600, cooldown: 0 });
  particles(u.dimension, "minecraft:heart_particle", { ...at, y: at.y + 1 }, 5, 0.4);
  if (mate) {
    try {
      if (kind === "turtle" || kind === "frog") entity.triggerEvent(kind === "frog" ? "become_pregnant" : "minecraft:become_pregnant");
      else if (kind === "sniffer") u.drop(new ItemStack("minecraft:sniffer_egg"), at);
      else {
        const child = u.dimension.spawnEntity(entity.typeId, at, { spawnEvent: "minecraft:entity_born" });
        const color = child.getComponent("minecraft:color");
        if (color && kind === "sheep") color.value = (Math.random() < 0.5 ? entity : mate).getComponent("minecraft:color").value;
      }
      u.dimension.spawnXp(at, 1 + Math.floor(Math.random() * 7));
    } catch {
      return eaten();
    }
    for (const e of [entity, mate]) loves.set(e.id, { until: 0, cooldown: now + 6000 });
  }
  return eaten();
}
system.runInterval(() => {
  for (const [id, l] of loves) if (l.until < system.currentTick && l.cooldown < system.currentTick) loves.delete(id);
}, 1200);

// ------------------------------------------------------------------ attack
const DAMAGE = {
  sword: { wooden: 4, golden: 4, stone: 5, copper: 5, iron: 6, diamond: 7, netherite: 8 },
  axe: { wooden: 7, golden: 7, stone: 9, copper: 9, iron: 9, diamond: 9, netherite: 10 },
  pickaxe: { wooden: 2, golden: 2, stone: 3, copper: 3, iron: 4, diamond: 5, netherite: 6 },
  shovel: { wooden: 2.5, golden: 2.5, stone: 3.5, copper: 3.5, iron: 4.5, diamond: 5.5, netherite: 6.5 },
};
const FAMILY = [["smite", "undead", 2.5], ["bane_of_arthropods", "arthropod", 2.5]];

function attack(u, entity, owner) {
  const m = /^(\w+)_(sword|axe|pickaxe|shovel|hoe)$/.exec(u.id);
  let damage = u.id === "trident" ? 9 : u.id === "mace" ? 6 : DAMAGE[m?.[2]]?.[m[1]] ?? 1;
  const sharpness = enchantment(u.stack, "sharpness");
  if (sharpness) damage += 0.5 * sharpness + 0.5;
  const family = entity.getComponent("minecraft:type_family");
  for (const [id, type, per] of FAMILY) if (family?.hasTypeFamily(type)) damage += per * enchantment(u.stack, id);
  if (/^(cod|salmon|pufferfish|tropicalfish|squid|glow_squid|dolphin|guardian|elder_guardian|turtle|axolotl)$/.test(short(entity.typeId))) damage += 2.5 * enchantment(u.stack, "impaling");
  // The owner counts as the attacker, as Java's fake player does: without a player, monsters give no experience and no rare drops.
  const by = owner && owner.id !== entity.id && owner.dimension.id === entity.dimension.id ? { damagingEntity: owner } : {};
  if (!entity.applyDamage(damage, { cause: EntityDamageCause.entityAttack, ...by })) return true; // Java counts a blocked blow as done
  if (entity.isValid) {
    const fire = enchantment(u.stack, "fire_aspect");
    if (fire) entity.setOnFire(4 * fire, true);
  }
  return m || u.id === "trident" || u.id === "mace" ? u.wear(m && m[2] !== "sword" ? (m[2] === "hoe" ? 1 : 2) : 1) : true;
}

// ------------------------------------------------------------------ the module
class Activator extends CompiledModule {
  constructor(item, router, slot) {
    super(item, router, slot);
    this.entityAt = 0;
  }

  execute(router) {
    const stack = router.buffer;
    if (stack && HAND_BLACKLIST.has(stack.typeId)) return false;
    if (stack ? !this.filter.test(stack) : !this.filter.isEmpty && this.settings.whitelist) return false;
    const u = new Use(router, stack, this.settings.sneaking, center(this.target));
    const done = this.settings.action === "item_or_block" ? this.clickBlock(router, u) : this.clickEntity(router, u);
    if (done) router.setBuffer(u.stack);
    return done;
  }

  clickBlock(router, u) {
    const step = OFFSETS[faceIndex(this.facing)];
    const middle = center(router.location);
    const eye = { x: middle.x + step.x * 0.501, y: middle.y + step.y * 0.501, z: middle.z + step.z * 0.501 };
    const hit = this.lookAt(router, eye, step);
    if (hit) {
      // Java: sneaking with something in hand skips the block's own reaction
      if (!(u.sneaking && u.stack) && useBlock(u, hit.block)) return true;
      if (u.stack && useItemOnBlock(u, hit.block, hit.face)) return true;
    }
    if (!u.stack) return false;
    const tilt = step.y ? 0 : { above: 1, below: -1 }[this.settings.look] ?? 0;
    const k = tilt ? Math.SQRT1_2 : 1;
    return useItem(u, eye, { x: step.x * k, y: step.y || tilt * k, z: step.z * k });
  }

  /** Java: doRayTrace. @returns the block looked at and the face that is hit */
  lookAt(router, eye, step) {
    const ahead = this.target;
    const { look } = this.settings;
    const first = blockAt(router.dimension, ahead);
    if (!first) return undefined;
    if (look !== "level" && isFullCube(first.typeId)) return { block: first, face: look === "above" ? "up" : "down" };
    const dy = look === "above" ? 1 : look === "below" ? -1 : 0;
    const at = { x: ahead.x, y: ahead.y + dy, z: ahead.z };
    const l = router.location;
    while ((at.x - l.x) ** 2 + (at.y - l.y) ** 2 + (at.z - l.z) ** 2 <= this.range ** 2) {
      const block = blockAt(router.dimension, at);
      if (!block) return undefined;
      if (!block.isAir && !block.isLiquid) {
        if (!dy) return { block, face: opposite[this.facing] };
        const to = center(at);
        const d = { x: to.x - eye.x, y: to.y - eye.y, z: to.z - eye.z };
        const ray = router.dimension.getBlockFromRay(eye, d, { maxDistance: Math.hypot(d.x, d.y, d.z) + 1, includePassableBlocks: true, includeLiquidBlocks: false });
        return ray ? { block: ray.block, face: ray.face.toLowerCase() } : { block, face: dy > 0 ? "down" : "up" };
      }
      at.x += step.x;
      at.y += step.y + (step.y ? 0 : dy);
      at.z += step.z;
    }
    return undefined;
  }

  clickEntity(router, u) {
    const attacking = this.settings.action === "attack_entity";
    const entity = this.findEntity(router, attacking);
    if (!entity) return false;
    const owner = router.owner && world.getAllPlayers().find((p) => p.id === router.owner.id);
    if (!attacking) return useOnEntity(u, entity, owner);
    if (entity.typeId === "minecraft:player" && router.permitted?.has(entity.id)) return false;
    return attack(u, entity, owner);
  }

  findEntity(router, attacking) {
    const step = OFFSETS[faceIndex(this.facing)];
    const c = center(router.location);
    const half = this.range / 2;
    const by = half + 0.5;
    const location = { x: c.x + step.x * by - half, y: c.y + step.y * by - half, z: c.z + step.z * by - half };
    const size = this.range;
    const found = router.dimension.getEntities({ location, volume: { x: size, y: size, z: size }, excludeFamilies: [`${NS}_effect`] })
      .filter((e) => e.isValid && e.hasComponent("minecraft:health") && (attacking ? e.getComponent("minecraft:health").currentValue > 0 : !NO_INTERACT.has(short(e.typeId))));
    if (!found.length) return undefined;
    const far = (e) => (e.location.x - c.x) ** 2 + (e.location.y - c.y) ** 2 + (e.location.z - c.z) ** 2;
    if (this.settings.entityMode === "random") return found[Math.floor(Math.random() * found.length)];
    found.sort((a, b) => far(a) - far(b));
    if (this.settings.entityMode === "nearest") return found[0];
    this.entityAt = (this.entityAt + 1) % found.length;
    return found[this.entityAt];
  }
}

export const registerActivator = () => registerKind("activator_module", Activator);
