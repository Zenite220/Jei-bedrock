// Modules that change blocks: Breaker, Placer, both Extruders.
import { ItemStack, world } from "@minecraft/server";
import { OFFSETS, add, blockAt, center, faceIndex, withAmount } from "./common.js";
import { CompiledModule, registerKind } from "./compiled.js";
import { config } from "./config.js";
import { blockCrumbs, blockSound } from "./effects.js";
import { framePermutation, isFrame } from "./camo.js";
import { placeRouter } from "./drops.js";
import { tierOf } from "./settings.js";
import { blockOf, blockXp, isLiquid, isReplaceable, isUnbreakable, placeItem, toolItem, tooHard } from "./vanilla.js";

const OTHER_TOOLS = ["shears", "iron_shovel", "iron_axe", "iron_sword", "iron_hoe"].map((n) => `minecraft:${n}`);

/** The half of a door or tall plant that holds the drops */
function mainHalf(block) {
  if (block.permutation.getState("upper_block_bit") !== true) return block;
  const below = blockAt(block.dimension, add(block.location, OFFSETS[0]));
  return below?.typeId === block.typeId ? below : block;
}

/**
 * Java: BlockUtil.tryBreakBlock. What drops goes to the router first and the rest to the ground.
 * @param {boolean} byBlock whether the filter looks at the block or at what it drops
 */
export function breakBlock(router, block, filter, pickaxe, tier, byBlock) {
  if (block.isAir || isUnbreakable(block) || isLiquid(block)) return false;
  if (byBlock) {
    const item = block.getItemStack(1, false);
    if (!item || !filter.test(item)) return false;
  }
  if (config.breakerHarvestLevelLimit && tooHard(block, tier)) return false;
  const loot = world.getLootTableManager();
  const source = mainHalf(block);
  let drops = isFrame(block.typeId) ? [] : loot.generateLootFromBlock(source, pickaxe);
  if (!byBlock) {
    // Java asks the filter about what the block would drop to the right tool, even if this one gets nothing.
    let would = drops;
    for (const id of would ? [] : OTHER_TOOLS) if ((would = loot.generateLootFromBlock(source, new ItemStack(id)))?.length) break;
    would ??= [];
    if (!would.length && !filter.isEmpty && filter.flags.whitelist) return false;
    if (would.length && !would.some((item) => filter.test(item))) return false;
  }
  drops ??= [];
  const { dimension, location, permutation } = block;
  const silk = pickaxe.getComponent("minecraft:enchantable")?.hasEnchantment("silk_touch");
  block.setType("minecraft:air");
  for (const item of drops) {
    const rest = router.insertBuffer(item);
    if (rest) dimension.spawnItem(rest, center(location));
  }
  const xp = config.blockBreakXPDrops && drops.length ? blockXp(permutation.type.id, silk) : 0;
  if (xp) dimension.spawnXp(center(location), xp);
  return true;
}

/** Java: BlockUtil.tryPlaceAsBlock, for one item of the buffer. @returns the permutation that was placed, or undefined */
export function placeFromBuffer(router, item, block, facing) {
  if (blockOf(item.typeId)?.startsWith("modularrouters:")) return isReplaceable(block) ? placeRouter(block, item, facing, router.owner) : undefined;
  return placeItem(withAmount(item, 1), block, facing);
}

class Breaker extends CompiledModule {
  constructor(item, router, slot) {
    super(item, router, slot);
    this.tier = tierOf(item.typeId);
    this.pickaxe = toolItem(this.tier, this.settings.enchants);
  }
  execute(router) {
    if (!this.regulationOK(router, true)) return false;
    const block = this.blockAt(this.target);
    if (!block) return false;
    const before = block.permutation;
    if (!breakBlock(router, block, this.filter, this.pickaxe, this.tier, this.settings.matchType === "block")) return false;
    if (config.breakerParticles && router.upgradeCount("muffler") === 0) blockCrumbs(router.dimension, block.location, before);
    return true;
  }
}

class Placer extends CompiledModule {
  execute(router) {
    if (!this.regulationOK(router, false)) return false;
    const item = router.buffer;
    if (!this.filter.test(item)) return false;
    const block = this.blockAt(this.target);
    const placed = block && placeFromBuffer(router, item, block, this.facing);
    if (!placed) return false;
    if (config.placerParticles && router.upgradeCount("muffler") === 0) blockCrumbs(router.dimension, block.location, placed);
    router.extractBuffer(1);
    return true;
  }
}

class Extruder1 extends CompiledModule {
  constructor(item, router, slot) {
    super(item, router, slot);
    // The router's redstone setting does not stop an Extruder: its own setting says when to extend.
    this.mode = this.redstone;
    this.redstone = "always";
    this.tier = tierOf(item.typeId);
    this.pickaxe = toolItem(this.tier, this.settings.enchants);
    this.key = `extruded_${this.facing}`;
    this.distance = 0;
  }
  /** Remember in the router how far the line of blocks reaches, for each side. */
  move(router, by) {
    this.distance += by;
    router.setExtra(this.key, this.distance || undefined);
  }
  extends(router) {
    const power = router.redstonePower;
    return { always: power > 0, high: power === 15, low: power === 0 }[this.mode] ?? false;
  }
  blockAtDistance(router, n) {
    const step = OFFSETS[faceIndex(this.facing)];
    const l = router.location;
    return blockAt(router.dimension, { x: l.x + step.x * n, y: l.y + step.y * n, z: l.z + step.z * n });
  }
  sound(router, block, id, action) {
    if (config.extruderSound && router.upgradeCount("muffler") === 0) {
      router.dimension.playSound(blockSound(id, action), center(block.location), { volume: 1, pitch: 0.5 + this.distance * 0.1 });
    }
  }
  /** Java: tryPushEntities */
  push(router, block) {
    if (!config.extruderPushEntities) return;
    const step = OFFSETS[faceIndex(this.facing)];
    const strength = 0.55 + this.augment("pushing") * 0.15;
    const { x, y, z } = block.location;
    for (const entity of router.dimension.getEntities({ location: { x, y, z }, volume: { x: 1, y: 1, z: 1 }, excludeFamilies: ["modularrouters_effect"] })) {
      const v = { x: step.x * strength, y: step.y * strength, z: step.z * strength };
      try {
        if (entity.typeId === "minecraft:player") entity.applyKnockback({ x: v.x * 2.5, z: v.z * 2.5 }, v.y);
        else {
          entity.clearVelocity();
          entity.applyImpulse(v);
        }
      } catch {
        // some entities cannot be pushed
      }
    }
  }

  execute(router) {
    this.distance = router.extra[this.key] ?? 0;
    const extend = this.extends(router);
    if (extend && this.distance < this.range && this.regulationOK(router, false)) {
      const item = router.buffer;
      const block = item && this.blockAtDistance(router, this.distance + 1);
      const placed = block && placeFromBuffer(router, item, block, this.facing);
      if (!placed) return false;
      router.extractBuffer(1);
      this.move(router, 1);
      this.sound(router, block, placed.type.id, "use");
      this.push(router, block);
      return true;
    }
    if (!extend && this.distance > 0 && this.regulationOK(router, true)) {
      const block = this.blockAtDistance(router, this.distance);
      if (!block) return false;
      if (block.isAir || isLiquid(block)) {
        this.move(router, -1);
        return false;
      }
      const id = block.typeId;
      if (!breakBlock(router, block, this.filter, this.pickaxe, this.tier, false)) return false;
      this.move(router, -1);
      this.sound(router, block, id, "dig");
      return true;
    }
    return false;
  }
}

class Extruder2 extends Extruder1 {
  constructor(item, router, slot) {
    super(item, router, slot);
    this.mimic = this.augment("mimic") > 0;
    this.blocks = [];
    for (let i = 0; i < 9; i++) {
      const d = this.settings.template[i];
      if (!d) break; // Java stops at the first empty slot
      for (let n = d.n ?? 1; n > 0 && this.blocks.length < this.range; n--) this.blocks.push(blockOf(d.t));
    }
  }
  execute(router) {
    this.distance = router.extra[this.key] ?? 0;
    const extend = this.extends(router);
    if (extend && this.distance < this.blocks.length) {
      const id = this.blocks[this.distance];
      if (!id) { // not a block: a gap
        this.move(router, 1);
        return false;
      }
      const block = this.blockAtDistance(router, this.distance + 1);
      if (!block || !isReplaceable(block)) return false;
      block.setPermutation(framePermutation(id, this.facing, router.facing, this.mimic));
      this.sound(router, block, "stone", "use");
      this.move(router, 1);
      this.push(router, block);
      return true;
    }
    if (!extend && this.distance > 0) {
      const block = this.blockAtDistance(router, this.distance);
      if (!block) return false; // not loaded: Java would forget the block and leave it standing
      this.move(router, -1);
      if (isFrame(block.typeId)) {
        block.setType("minecraft:air");
        this.sound(router, block, "stone", "use");
        return true;
      }
      return block.isAir || isLiquid(block);
    }
    return false;
  }
}

export function registerWorldModules() {
  registerKind("breaker_module", Breaker);
  registerKind("placer_module", Placer);
  registerKind("extruder_module_1", Extruder1);
  registerKind("extruder_module_2", Extruder2);
}
