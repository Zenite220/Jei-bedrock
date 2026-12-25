// Ore drops: with silk touch the engine itself drops the block, whatever its loot table says; everything else happens here.
import { system, world } from "@minecraft/server";
import { ORES } from "../data/misc.js";
import { drop, isCreative } from "../core/util.js";

const TIERS = ["minecraft:stone_tier", "minecraft:copper_tier", "minecraft:iron_tier", "minecraft:diamond_tier", "minecraft:netherite_tier"];
export function registerOres() {
  world.afterEvents.playerBreakBlock.subscribe((e) => {
    const ore = ORES[e.brokenBlockPermutation.type.id];
    if (!ore || isCreative(e.player)) return;
    const [, raw, xp, need] = ore, tool = e.itemStackBeforeBreak;
    if (need && !(tool?.hasTag("minecraft:is_pickaxe") && (need === 1 || TIERS.some((t) => tool.hasTag(t))))) return;
    const pos = { x: e.block.x + 0.5, y: e.block.y + 0.5, z: e.block.z + 0.5 };
    const ench = tool?.getComponent("minecraft:enchantable");
    if (ench?.getEnchantment("silk_touch")) return;
    const level = ench?.getEnchantment("fortune")?.level ?? 0;
    drop(e.dimension, raw, level ? Math.max(0, Math.floor(Math.random() * (level + 2)) - 1) + 1 : 1, pos);
    for (let n = xp[0] + Math.floor(Math.random() * (xp[1] - xp[0] + 1)); n > 0; n--) e.dimension.spawnEntity("minecraft:xp_orb", pos);
  });
  world.afterEvents.blockExplode.subscribe((e) => {
    const ore = ORES[e.explodedBlockPermutation.type.id];
    if (ore) system.run(() => drop(e.dimension, ore[1], 1, { x: e.block.x + 0.5, y: e.block.y + 0.5, z: e.block.z + 0.5 }));
  });
}
