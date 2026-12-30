// Facts about vanilla blocks and items that Java asks the game for and a Bedrock script cannot.
import { BlockPermutation, BlockTypes, EnchantmentTypes, ItemStack, LiquidType, system, world } from "@minecraft/server";
import { CONFIGURED, NS, FACES, ROUTER, add, blockAt, faceIndex, inventoryOf, OFFSETS } from "./common.js";
import { LOOKS } from "./data_looks.js";

const words = (s) => new Set(s.trim().split(/\s+/));
export const short = (id) => (id.startsWith("minecraft:") ? id.slice(10) : id);

// ------------------------------------------------------------------ fuel and compost
const FUEL_TAGS = ["minecraft:coals", "minecraft:planks", "minecraft:logs", "minecraft:wooden_slabs", "minecraft:wool", "minecraft:boats", "minecraft:sign"];
const FUELS = words(`lava_bucket coal_block blaze_rod dried_kelp_block stick bamboo bowl crafting_table bookshelf chest trapped_chest barrel lectern
  composter loom cartography_table fletching_table smithing_table jukebox noteblock daylight_detector bow crossbow fishing_rod wooden_sword wooden_shovel
  wooden_pickaxe wooden_axe wooden_hoe ladder scaffolding azalea flowering_azalea deadbush mangrove_roots bee_nest beehive chiseled_bookshelf`);
export function isFuel(item) {
  const id = short(item.typeId);
  if (/^(crimson|warped)_/.test(id)) return false;
  return FUELS.has(id) || FUEL_TAGS.some((t) => item.hasTag(t)) || item.hasComponent("minecraft:fuel")
    || /_(planks|stairs|slab|fence|fence_gate|log|wood|sapling|banner|carpet|chest_boat|boat)$|^(wooden|oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|pale_oak|bamboo)_(door|trapdoor|button|pressure_plate)$|^trapdoor$/
      .test(id) && !/stone|brick|quartz|sandstone|prismarine|purpur|copper|blackstone|deepslate|tuff|resin|andesite|diorite|granite/.test(id);
}

const COMPOST = [
  [0.3, words(`beetroot_seeds dried_kelp short_grass grass_block hanging_roots kelp melon_seeds moss_carpet pale_moss_carpet pale_hanging_moss pumpkin_seeds
    seagrass sweet_berries glow_berries wheat_seeds torchflower_seeds pitcher_pod mangrove_roots small_dripleaf_block pink_petals leaf_litter wildflowers bush
    firefly_bush cactus_flower short_dry_grass tall_dry_grass`)],
  [0.5, words("cactus dried_kelp_block melon_slice nether_sprouts sugar_cane tall_grass twisting_vines vine weeping_vines flowering_azalea_leaves azalea_leaves_flowered glow_lichen")],
  [0.65, words(`apple azalea beetroot big_dripleaf brown_mushroom carrot cocoa_beans crimson_fungus crimson_roots fern large_fern melon_block mushroom_stem
    nether_wart potato pumpkin carved_pumpkin red_mushroom sea_pickle shroomlight spore_blossom warped_fungus warped_roots waterlily wheat moss_block pale_moss_block
    crimson_nylium warped_nylium`)],
  [0.85, words("baked_potato bread brown_mushroom_block cookie flowering_azalea hay_block nether_wart_block red_mushroom_block torchflower pitcher_plant warped_wart_block")],
  [1, words("cake pumpkin_pie")],
];
const FLOWERS = words(`dandelion poppy blue_orchid allium azure_bluet red_tulip orange_tulip white_tulip pink_tulip oxeye_daisy cornflower lily_of_the_valley
  wither_rose open_eyeblossom closed_eyeblossom golden_dandelion`);
/** @returns {number|undefined} chance to raise the compost level */
export function compostChance(item) {
  if (!item.typeId.startsWith("minecraft:")) return undefined;
  const id = short(item.typeId);
  if (/_sapling$|_leaves$|mangrove_propagule/.test(id)) return 0.3;
  if (FLOWERS.has(id)) return 0.65;
  return COMPOST.find(([, set]) => set.has(id))?.[0];
}
/** Java: ComposterBlock.tick. The engine only does this for composters that a player fills. */
function ripen(block) {
  const { dimension, location } = block;
  system.runTimeout(() => {
    const b = blockAt(dimension, location);
    if (b?.typeId !== "minecraft:composter" || b.permutation.getState("composter_fill_level") !== 7) return;
    b.setPermutation(b.permutation.withState("composter_fill_level", 8));
    dimension.playSound("block.composter.ready", b.center());
  }, 20);
}
export function growCompost(block, item) {
  const level = block.permutation.getState("composter_fill_level");
  if (level === 7) ripen(block); // one whose timer was lost with the server
  if (level >= 7) return false;
  const grew = level === 0 || Math.random() < compostChance(item);
  if (grew) block.setPermutation(block.permutation.withState("composter_fill_level", level + 1));
  if (grew && level === 6) ripen(block);
  block.dimension.playSound(grew ? "block.composter.fill_success" : "block.composter.fill", block.center());
  return true;
}

// ------------------------------------------------------------------ breaking
const UNBREAKABLE = words(`bedrock barrier border_block allow deny command_block chain_command_block repeating_command_block structure_block structure_void jigsaw
  end_portal end_portal_frame end_gateway portal light_block invisible_bedrock moving_block pistonarmcollision piston_arm_collision sticky_piston_arm_collision reinforced_deepslate
  test_block test_instance_block`);
const LIQUIDS = words("water flowing_water lava flowing_lava");
export const isLiquid = (block) => LIQUIDS.has(short(block.typeId));
export const isUnbreakable = (block) => UNBREAKABLE.has(short(block.typeId)) || short(block.typeId).startsWith("light_block");
/** Which tier tags each pickaxe may break. Java: Tier.getIncorrectBlocksForDrops */
const TIER = { wooden: 0, golden: 0, stone: 1, copper: 1, iron: 2, diamond: 3, netherite: 3 };
export function tooHard(block, tier) {
  const need = block.hasTag("minecraft:diamond_tier_destructible") ? 3 : block.hasTag("minecraft:iron_tier_destructible") ? 2
    : block.hasTag("minecraft:stone_tier_destructible") ? 1 : 0;
  return need > TIER[tier];
}
const ORE_XP = { coal: [0, 2], diamond: [3, 7], emerald: [3, 7], lapis: [2, 5], quartz: [2, 5], redstone: [1, 5], lit_redstone: [1, 5], lit_deepslate_redstone: [1, 5] };
/** Experience a broken block gives in Java, or 0 */
export function blockXp(id, silkTouch) {
  const name = short(id);
  if (silkTouch) return 0;
  const range = name === "mob_spawner" ? [15, 43] : name === "sculk" ? [1, 1] : name === "nether_gold_ore" ? [0, 1]
    : /^(sculk_sensor|calibrated_sculk_sensor|sculk_shrieker|sculk_catalyst)$/.test(name) ? [5, 5] : ORE_XP[/^(?:deepslate_)?(\w+?)_ore$/.exec(name)?.[1]];
  return range ? range[0] + Math.floor(Math.random() * (range[1] - range[0] + 1)) : 0;
}

// ------------------------------------------------------------------ placing
const REPLACEABLE = words(`air water flowing_water lava flowing_lava short_grass tallgrass fern tall_grass large_fern deadbush vine fire soul_fire seagrass
  nether_sprouts crimson_roots warped_roots hanging_roots glow_lichen structure_void light_block bush short_dry_grass tall_dry_grass leaf_litter`);
export function isReplaceable(block) {
  const id = short(block.typeId);
  if (id === "snow_layer") return block.permutation.getState("height") === 0;
  return REPLACEABLE.has(id) || id.startsWith("light_block");
}

/** Items whose block has another name. */
const BLOCK_OF = {
  redstone: "redstone_wire", wheat_seeds: "wheat", beetroot_seeds: "beetroot", melon_seeds: "melon_stem", pumpkin_seeds: "pumpkin_stem",
  torchflower_seeds: "torchflower_crop", pitcher_pod: "pitcher_crop", carrot: "carrots", potato: "potatoes", string: "trip_wire",
  sweet_berries: "sweet_berry_bush", glow_berries: "cave_vines", sugar_cane: "reeds", bamboo: "bamboo_sapling", repeater: "unpowered_repeater",
  comparator: "unpowered_comparator", oak_sign: "standing_sign", dark_oak_sign: "darkoak_standing_sign", nether_wart: "nether_wart", kelp: "kelp",
  cake: "cake", flower_pot: "flower_pot", brewing_stand: "brewing_stand", cauldron: "cauldron", hopper: "hopper", campfire: "campfire",
  soul_campfire: "soul_campfire", oak_door: "wooden_door", cocoa_beans: "cocoa", wheat: "", beetroot: "", copper_chain: "copper_chain",
};
/** No block items in Java, so its Placer refuses them too. The Activator can hang frames. */
const REFUSED = /^(frame|glow_frame|painting)$/;
const FARMLAND = words("wheat beetroot carrots potatoes melon_stem pumpkin_stem torchflower_crop pitcher_crop");
const NEEDS_FLOOR = /rail$|^redstone_wire$|_repeater$|_comparator$|pressure_plate$|_door$|^standing_sign$|_standing_sign$|^flower_pot$|^cake$|^trip_wire$/;
const SOIL = words(`dirt grass_block podzol mycelium coarse_dirt dirt_with_roots moss_block pale_moss_block mud muddy_mangrove_roots farmland`);
const PLANT = /_sapling$|^mangrove_propagule$|^(sweet_berry_bush|bamboo_sapling|pink_petals|wildflowers|bush|firefly_bush|tall_grass|large_fern|sunflower|lilac|rose_bush|peony|short_grass|fern|torchflower|pitcher_plant|azalea|flowering_azalea|open_eyeblossom|closed_eyeblossom)$/;
const DOUBLE = /_door$|^(tall_grass|large_fern|sunflower|lilac|rose_bush|peony|pitcher_plant)$/;
const OPPOSITE = { north: "south", south: "north", east: "west", west: "east", up: "down", down: "up" };
const TORCH = /torch$/;
const WALL_ORDER = ["north", "south", "west", "east"];

/** Is this side of the block a full face? Known for the blocks the camouflage list knows; other blocks count by their shape's name. */
export function solidSide(block, face) {
  if (!block || block.isAir || block.isLiquid) return false;
  const id = short(block.typeId);
  if (isFullCube(block.typeId)) return true;
  if (/slab$/.test(id) && !/double/.test(id)) return face === (block.permutation.getState("minecraft:vertical_half") === "top" ? "up" : "down");
  if (/stairs$/.test(id)) return face === (block.permutation.getState("upside_down_bit") ? "up" : "down");
  return id === "farmland" || (id === "hopper" && face === "up");
}
const isPartial = (id) => /(slab|stairs|_fence|_wall|glass_pane|_bars)$/.test(id) && !/double/.test(id);
export const isFullCube = (id) => (short(id) in LOOKS && !isPartial(id)) || id.startsWith(`${NS}:`) || /glass$|_log$|_wood$|leaves|shulker_box$|_ore$|concrete|terracotta|copper$|^minecraft:(chest|trapped_chest)$/.test(id) && !/chest|pane/.test(id);

function supported(id, block) {
  const below = blockAt(block.dimension, add(block.location, OFFSETS[0]));
  const under = below ? short(below.typeId) : "";
  if (FARMLAND.has(id)) return under === "farmland";
  if (id === "nether_wart") return under === "soul_sand";
  if (id === "reeds") {
    return under === "reeds" || ((SOIL.has(under) || /sand$/.test(under)) && [2, 3, 4, 5].some((i) => /water/.test(blockAt(block.dimension, add(below.location, OFFSETS[i]))?.typeId ?? "")));
  }
  if (id === "cactus") {
    return (/sand$/.test(under) || under === "cactus") && ![2, 3, 4, 5].some((i) => { const b = blockAt(block.dimension, add(block.location, OFFSETS[i])); return b && isFullCube(b.typeId); });
  }
  if (id === "deadbush" || id === "short_dry_grass" || id === "tall_dry_grass") return SOIL.has(under) || /sand$|terracotta$/.test(under);
  if (id === "waterlily") return /water/.test(under);
  if (id === "kelp") return /water/.test(block.typeId) && (solidSide(below, "up") || under === "kelp");
  if (id === "crimson_fungus" || id === "warped_fungus") return SOIL.has(under) || /nylium$|^soul_soil$/.test(under);
  if (id === "brown_mushroom" || id === "red_mushroom") return isFullCube(below?.typeId ?? "");
  if (id === "cave_vines") { const top = blockAt(block.dimension, add(block.location, OFFSETS[1])); return solidSide(top, "down") || /cave_vines/.test(top?.typeId ?? ""); }
  if (id === "cocoa") return WALL_ORDER.some((f) => /jungle_(log|wood)$/.test(blockAt(block.dimension, add(block.location, OFFSETS[faceIndex(f)]))?.typeId ?? ""));
  if (PLANT.test(id) || FLOWERS.has(id)) return SOIL.has(under) || (id === "wither_rose" && /netherrack|soul/.test(under));
  if (NEEDS_FLOOR.test(id)) return solidSide(below, "up");
  if (/carpet$/.test(id)) return below ? !below.isAir : false;
  if (id === "snow_layer") return solidSide(below, "up") && !/ice$/.test(under);
  return true;
}

/** The faces a wall-mounted block could hang on here, the one it was pushed towards first. */
function walls(block, facing) {
  return [facing, ...WALL_ORDER.filter((f) => f !== facing)].filter((f) => faceIndex(f) > 1 && solidSide(blockAt(block.dimension, add(block.location, OFFSETS[faceIndex(f)])), OPPOSITE[f]));
}

/** Java: BlockPlaceContext.getNearestLookingDirections: ahead, the floor, the sides, and last the router behind. @returns a face or undefined */
function mount(block, facing) {
  const look = faceIndex(facing) > 1 ? facing : "south";
  const sides = WALL_ORDER.filter((f) => f !== look && f !== OPPOSITE[look]);
  return [look, "down", ...sides, OPPOSITE[look]].find((f) => solidSide(blockAt(block.dimension, add(block.location, OFFSETS[faceIndex(f)])), OPPOSITE[f]));
}

const states = (permutation) => permutation.getAllStates();
const with_ = (p, values) => Object.entries(values).reduce((q, [k, v]) => (k in states(q) ? q.withState(k, v) : q), p);

/** @returns {string|undefined} the block an item places, or undefined when it is not a block item (or cannot be placed by a script) */
export function blockOf(typeId) {
  if (typeId === ROUTER || typeId === CONFIGURED) return ROUTER;
  if (!typeId.startsWith("minecraft:")) return BlockTypes.get(typeId) ? typeId : undefined;
  const id = short(typeId);
  const block = BLOCK_OF[id] ?? (id === "banner" ? "standing_banner" : /_sign$/.test(id) && !/hanging/.test(id) ? id.replace(/_sign$/, "_standing_sign") : id);
  if (!block || UNBREAKABLE.has(block) || REFUSED.test(id) || LIQUIDS.has(block)) return undefined;
  return BlockTypes.get(`minecraft:${block}`) ? `minecraft:${block}` : undefined;
}

/**
 * Java: BlockItem.useOn with a fake player that looks from the router towards the new block.
 * @param {string} facing world direction from the router @returns {BlockPermutation|undefined} what was placed
 */
export function placeItem(item, block, facing, clicked = true) {
  const typeId = blockOf(item.typeId);
  if (!typeId) return undefined;
  const more = addTo(item, block, facing, clicked);
  if (more) return more;
  if (!isReplaceable(block)) return undefined;
  const id = short(typeId);
  if (id === "bed" || id === "standing_banner") return placeColored(item, id, block, facing);
  if (id === "decorated_pot" && !item.isStackableWith(new ItemStack(item.typeId))) return undefined; // its sherds cannot be read, and must not be lost
  if (/hanging_sign$/.test(id)) return hangSign(typeId, block, facing);
  if (/standing_sign$/.test(id)) {
    const wall = mount(block, facing);
    if (!wall) return undefined;
    const other = `minecraft:${id === "standing_sign" ? "wall_sign" : id.replace("standing", "wall")}`;
    if (wall !== "down" && BlockTypes.get(other)) return put(block, BlockPermutation.resolve(other, { facing_direction: faceIndex(OPPOSITE[wall]) }));
  }
  if (!supported(id, block)) return undefined;
  const look = faceIndex(facing) > 1 ? facing : "south"; // Java's fake player looks south when pointed up or down
  let p = BlockPermutation.resolve(typeId);
  const has = states(p);
  if ("pillar_axis" in has) p = p.withState("pillar_axis", { down: "y", up: "y", north: "z", south: "z", west: "x", east: "x" }[facing]);
  if ("minecraft:cardinal_direction" in has) p = p.withState("minecraft:cardinal_direction", /_door$/.test(id) ? DOOR[look] : /anvil$/.test(id) ? ANVIL[look] : /campfire$/.test(id) ? look : OPPOSITE[look]);
  if ("minecraft:facing_direction" in has) p = p.withState("minecraft:facing_direction", id === "observer" ? look : OPPOSITE[look]);
  else if (/^(loom|bee_nest|beehive|grindstone|tripwire_hook)$/.test(id)) p = p.withState("direction", QUARTERS.indexOf(look));
  else if (/trapdoor$/.test(id)) p = p.withState("direction", TRAPDOOR.indexOf(look));
  if ("orientation" in has) p = p.withState("orientation", `${OPPOSITE[look]}_up`); // crafter
  if ("minecraft:block_face" in has) p = p.withState("minecraft:block_face", facing);
  if ("weirdo_direction" in has) p = with_(p, { weirdo_direction: ["east", "west", "south", "north"].indexOf(look), upside_down_bit: facing === "down" });
  if ("minecraft:vertical_half" in has && facing === "down") p = p.withState("minecraft:vertical_half", "top");
  if ("ground_sign_direction" in has) p = p.withState("ground_sign_direction", { south: 8, west: 12, north: 0, east: 4 }[look]);
  if (TORCH.test(id) && "torch_facing_direction" in has) {
    const at = mount(block, facing);
    if (!at) return undefined;
    p = p.withState("torch_facing_direction", at === "down" ? "top" : at);
  } else if (/_button$/.test(id) || id === "lever") {
    // Pushed against the block ahead, or standing on the floor.
    const at = [facing, "down", ...FACES].find((f) => solidSide(blockAt(block.dimension, add(block.location, OFFSETS[faceIndex(f)])), OPPOSITE[f]));
    if (!at) return undefined;
    p = id === "lever" ? p.withState("lever_direction", { down: "up_north_south", up: "down_north_south", north: "south", south: "north", west: "east", east: "west" }[at])
      : p.withState("facing_direction", faceIndex(OPPOSITE[at]));
  } else if (id === "ladder") {
    const wall = walls(block, facing)[0];
    if (!wall) return undefined;
    p = p.withState("facing_direction", faceIndex(OPPOSITE[wall]));
  } else if (id === "hopper") {
    p = p.withState("facing_direction", faceIndex(facing) > 1 ? faceIndex(OPPOSITE[facing]) : 0);
  } else if ("facing_direction" in has) {
    p = p.withState("facing_direction", /shulker_box$|rod$/.test(id) ? faceIndex(id === "end_rod" ? OPPOSITE[facing] ?? facing : facing) : faceIndex(/^(observer|piston|sticky_piston)$/.test(id) ? look : OPPOSITE[look])); // pistons and end rods count their sides the other way round
  }
  if (id === "cocoa") {
    const wall = WALL_ORDER.find((f) => /jungle_(log|wood)$/.test(blockAt(block.dimension, add(block.location, OFFSETS[faceIndex(f)]))?.typeId ?? ""));
    p = p.withState("direction", QUARTERS.indexOf(wall));
  }
  const upper = DOUBLE.test(id) ? blockAt(block.dimension, add(block.location, OFFSETS[1])) : undefined;
  if (DOUBLE.test(id) && !(upper && isReplaceable(upper))) return undefined;
  const wet = block.typeId === "minecraft:water" && block.permutation.getState("liquid_depth") === 0;
  try {
    if (!block.isAir && !block.isLiquid) block.setType("minecraft:air"); // grass and the like
    block.setPermutation(p);
    upper?.setPermutation(p.withState("upper_block_bit", true));
    if (wet && p.canContainLiquid(LiquidType.Water)) block.setWaterlogged(true);
  } catch {
    return undefined;
  }
  // Shulker boxes keep what is in them.
  const from = item.getComponent("minecraft:inventory")?.container;
  const to = from && inventoryOf(block);
  if (to) for (let i = 0; i < Math.min(from.size, to.size); i++) to.setItem(i, from.getItem(i));
  return p;
}
function put(block, permutation) {
  if (!block.isAir && !block.isLiquid) block.setType("minecraft:air");
  block.setPermutation(permutation);
  return permutation;
}

/** One more of the same in a block that holds several. Java: canBeReplaced of slabs, candles, snow and so on. */
function addTo(item, block, face, clicked) {
  const id = short(block.typeId);
  if (block.typeId !== item.typeId) return undefined;
  const p = block.permutation;
  const has = states(p);
  if (/slab$/.test(id) && !/double/.test(id)) {
    const top = has["minecraft:vertical_half"] === "top";
    if (clicked && !(top ? face !== "up" : face === "up")) return undefined;
    const double = [id.replace(/slab$/, "double_slab"), id.replace(/cut_copper_slab$/, "double_cut_copper_slab")].find((d) => /double/.test(d) && BlockTypes.get(`minecraft:${d}`));
    return double && put(block, BlockPermutation.resolve(`minecraft:${double}`));
  }
  const set = (next) => { block.setPermutation(next); return next; };
  if (/candle$/.test(id)) return has.candles < 3 ? set(p.withState("candles", has.candles + 1)) : undefined;
  if (id === "sea_pickle") return has.cluster_count < 3 ? set(p.withState("cluster_count", has.cluster_count + 1)) : undefined;
  if (id === "turtle_egg") {
    const next = EGGS[EGGS.indexOf(has.turtle_egg_count) + 1];
    return next && set(p.withState("turtle_egg_count", next));
  }
  if (id === "snow_layer") return has.height < 7 && (!clicked || face === "up") ? set(p.withState("height", has.height + 1)) : undefined;
  if (/^(pink_petals|wildflowers|leaf_litter)$/.test(id)) return has.growth < 3 ? set(p.withState("growth", has.growth + 1)) : undefined;
  return undefined;
}
const EGGS = ["one_egg", "two_egg", "three_egg", "four_egg"];

/** Beds and banners. Their colour is block data, so they come from structures made by tools/build_structures.py. */
function placeColored(item, id, block, facing) {
  const color = /^item\.(?:bed|banner)\.(\w+)\.name$/.exec(item.localizationKey)?.[1];
  if (!color) return undefined;
  const { dimension, location } = block;
  const look = faceIndex(facing) > 1 ? facing : "south";
  const place = (name, at, rotation) => world.structureManager.place(`${NS}:${name}`, dimension, at, { rotation });
  if (id === "bed") {
    const head = blockAt(dimension, add(location, OFFSETS[faceIndex(look)]));
    if (!head || !isReplaceable(head)) return undefined;
    const l = head.location;
    place(`bed_${color}`, { x: Math.min(l.x, location.x), y: l.y, z: Math.min(l.z, location.z) }, TURN[look]);
    return block.permutation;
  }
  if (!plainBanners(color, block).some((plain) => plain.isStackableWith(item))) return undefined; // its pattern cannot be read, and must not be lost
  const at = mount(block, facing);
  if (!at) return undefined;
  if (at === "down") place(`standing_banner_${color}`, location, TURN[OPPOSITE[look]]);
  else place(`wall_banner_${color}`, location, TURN[OPPOSITE[at]]);
  return block.permutation;
}
/** The structures look south. */
const TURN = { south: "None", west: "Rotate90", north: "Rotate180", east: "Rotate270" };
const banners = new Map();
/** Plain banners of a colour. The game does not stack ones from a chest, a recipe and a broken banner, so there are several. */
function plainBanners(color, block) {
  if (!banners.has(color)) {
    const before = block.permutation;
    const place = (name) => world.structureManager.place(`${NS}:${name}_${color}`, block.dimension, block.location);
    place("plain_banner"); // a barrel with two, there only until the next line but one
    const box = inventoryOf(block);
    const plain = [box.getItem(0), box.getItem(1)];
    box.clearAll();
    place("standing_banner");
    plain.push(block.getItemStack(1, false), block.getItemStack(1, true));
    block.setPermutation(before);
    banners.set(color, plain.filter(Boolean));
  }
  return banners.get(color);
}

/** Java: WallHangingSignBlock hangs from a side of the router or the block ahead, so its text faces a quarter turn away. */
function hangSign(typeId, block, facing) {
  const beside = (f) => solidSide(blockAt(block.dimension, add(block.location, OFFSETS[faceIndex(f)])), OPPOSITE[f]);
  const sides = faceIndex(facing) > 1 ? [QUARTERS[(QUARTERS.indexOf(facing) + 1) % 4]] : ["north", "west"];
  for (const f of sides) {
    const next = QUARTERS[(QUARTERS.indexOf(f) + 1) % 4];
    if (beside(next) || beside(OPPOSITE[next])) return put(block, BlockPermutation.resolve(typeId, { hanging: false, facing_direction: faceIndex(f) }));
  }
  if (!beside("up")) return undefined;
  const look = faceIndex(facing) > 1 ? facing : "south";
  return put(block, BlockPermutation.resolve(typeId, { hanging: true, attached_bit: false, ground_sign_direction: { south: 8, west: 12, north: 0, east: 4 }[look] }));
}

/** Bedrock doors store the direction their closed panel faces, a quarter turn from Java's. */
const DOOR = { north: "east", east: "south", south: "west", west: "north" };
const ANVIL = { north: "west", east: "north", south: "east", west: "south" };
const TRAPDOOR = ["west", "east", "north", "south"];
const QUARTERS = ["north", "east", "south", "west"];

export function toolItem(tier, enchants = []) {
  const item = new ItemStack(`minecraft:${tier}_pickaxe`);
  const e = item.getComponent("minecraft:enchantable");
  for (const [id, level] of enchants) e.addEnchantment({ type: EnchantmentTypes.get(id), level });
  return item;
}
