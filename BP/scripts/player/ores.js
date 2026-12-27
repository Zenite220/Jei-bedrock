// Ore drops: with silk touch the engine itself drops the block, whatever its loot table says; everything else happens here.
import { baseId } from "../core/world.js";
import { ItemStack, system, world } from "@minecraft/server";
import { ORES, TOOL_LOOT } from "../data/misc.js";
import { NS, drop, isCreative } from "../core/util.js";

const TIERS = ["minecraft:stone_tier", "minecraft:copper_tier", "minecraft:iron_tier", "minecraft:diamond_tier", "minecraft:netherite_tier"];
/** What an ore of this mod gives to a tool that can mine it. */
export function oreDrops(id, tool) {
  const [silk, raw, xp] = ORES[id], ench = tool?.getComponent("minecraft:enchantable");
  if (ench?.getEnchantment("silk_touch")) return { items: [new ItemStack(silk, 1)], xp: 0 };
  const level = ench?.getEnchantment("fortune")?.level ?? 0;
  return { items: [new ItemStack(raw, level ? Math.max(0, Math.floor(Math.random() * (level + 2)) - 1) + 1 : 1)], xp: xp[0] + Math.floor(Math.random() * (xp[1] - xp[0] + 1)) };
}
const needsTool = new Set(TOOL_LOOT.map((id) => NS + id));
export function registerOres() {
  world.afterEvents.playerBreakBlock.subscribe((e) => {
    const ore = ORES[e.brokenBlockPermutation.type.id];
    if (!ore || isCreative(e.player)) return;
    const need = ore[3], tool = e.itemStackBeforeBreak;
    if (need && !(tool?.hasTag("minecraft:is_pickaxe") && (need === 1 || TIERS.some((t) => tool.hasTag(t))))) return;
    const pos = { x: e.block.x + 0.5, y: e.block.y + 0.5, z: e.block.z + 0.5 };
    if (tool?.getComponent("minecraft:enchantable")?.getEnchantment("silk_touch")) return;
    const r = oreDrops(e.brokenBlockPermutation.type.id, tool);
    for (const d of r.items) drop(e.dimension, d.typeId, d.amount, pos);
    for (let n = r.xp; n > 0; n--) e.dimension.spawnEntity("minecraft:xp_orb", pos);
  });
  world.afterEvents.blockExplode.subscribe((e) => {
    const id = baseId(e.explodedBlockPermutation.type.id), item = ORES[id]?.[1] ?? (needsTool.has(id) ? id : undefined);   // the loot table wants a pickaxe, an explosion has none
    if (item) system.run(() => drop(e.dimension, item, 1, { x: e.block.x + 0.5, y: e.block.y + 0.5, z: e.block.z + 0.5 }));
  });
}
