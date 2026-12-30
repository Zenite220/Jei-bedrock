// Item inventories as Java's capability system shows them: which slots a side reaches, what goes in and what comes out.
import { ItemStack } from "@minecraft/server";
import { inventoryOf, isRouter, withAmount } from "./common.js";
import { describe } from "./filters.js";
import { compostChance, growCompost, isFuel } from "./vanilla.js";

/**
 * @typedef {object} Handler
 * @property {number} size
 * @property {(i: number) => ItemStack|undefined} get
 * @property {(i: number, item: ItemStack|undefined) => void} set
 * @property {(i: number, item: ItemStack) => boolean} accepts
 * @property {(i: number) => boolean} gives
 */

/** A handler over some slots of a container. */
export function containerHandler(container, slots, accepts = () => true, gives = () => true) {
  return {
    size: slots.length,
    get: (i) => container.getItem(slots[i]),
    set: (i, item) => container.setItem(slots[i], item),
    accepts: (i, item) => accepts(slots[i], item),
    gives: (i) => gives(slots[i], container.getItem(slots[i])),
  };
}
const all = (container) => Array.from({ length: container.size }, (_, i) => i);

const FURNACE = /^minecraft:(lit_)?(furnace|blast_furnace|smoker)$/;
const SHULKER = /shulker_box$/;

/**
 * @param {string} face the side of the block that is used
 * @returns {Handler|undefined} undefined when the block has no inventory
 */
export function handlerAt(block, face) {
  if (!block) return undefined;
  const id = block.typeId;
  if (id === "minecraft:composter") return composter(block, face);
  if (id === "minecraft:crafter") return crafter(block);
  if (id === "minecraft:lectern") return undefined; // Java's lectern has no item capability
  const container = inventoryOf(block);
  if (!container) return undefined;
  if (isRouter(id)) return containerHandler(container, [0]);
  if (FURNACE.test(id)) {
    if (face === "up") return containerHandler(container, [0]);
    if (face === "down") return containerHandler(container, [2, 1], (s) => s !== 2, (s, item) => s === 2 || /bucket$/.test(item?.typeId ?? ""));
    return containerHandler(container, [1], (s, item) => isFuel(item));
  }
  if (id === "minecraft:brewing_stand") { // Bedrock: 0 ingredient, 1-3 bottles, 4 fuel
    const bottle = (item) => /potion$|glass_bottle$/.test(item.typeId);
    if (face === "up") return containerHandler(container, [0], (s, item) => !bottle(item));
    const slots = face === "down" ? [1, 2, 3, 0] : [1, 2, 3, 4];
    return containerHandler(container, slots, (s, item) => (s === 4 ? item.typeId === "minecraft:blaze_powder" : s !== 0 && bottle(item) && !container.getItem(s)),
      (s, item) => s !== 0 || item?.typeId === "minecraft:glass_bottle");
  }
  if (id === "minecraft:jukebox") return containerHandler(container, [0], (s, item) => /music_disc/.test(item.typeId) && !container.getItem(0));
  if (SHULKER.test(id)) return containerHandler(container, all(container), (s, item) => !SHULKER.test(item.typeId));
  return containerHandler(container, all(container));
}

/** Java: compost goes in at the top, bone meal comes out at the bottom. */
function composter(block, face) {
  const level = () => block.permutation.getState("composter_fill_level");
  if (face === "up") {
    return { size: 1, get: () => undefined, gives: () => false, accepts: (i, item) => level() < 7 && compostChance(item) !== undefined,
      limit: 1, set: (i, item) => growCompost(block, item) };
  }
  if (face !== "down") return undefined;
  return { size: 1, get: () => (level() === 8 ? new ItemStack("minecraft:bone_meal") : undefined), gives: () => true, accepts: () => false,
    set: () => block.setPermutation(block.permutation.withState("composter_fill_level", 0)) };
}

/** Java's crafter takes items one slot at a time, the emptiest first, and gives nothing back. */
function crafter(block) {
  const grid = block.getComponent("minecraft:recipe_processing");
  if (!grid) return undefined;
  const lowest = () => Math.min(...Array.from({ length: 9 }, (_, i) => (grid.getInputSlotEnabled(i) ? grid.getInputItem(i)?.amount ?? 0 : 99)));
  return { size: 9, get: (i) => grid.getInputItem(i), set: (i, item) => grid.setInputItem(i, item), gives: () => true,
    accepts: (i) => grid.getInputSlotEnabled(i) && (grid.getInputItem(i)?.amount ?? 0) === lowest() };
}

/**
 * Java: ItemHandlerHelper.insertItem: from the first slot on, whatever fits.
 * @returns {number} how many went in, or would
 */
export function insertInto(handler, item, amount = item.amount, simulate = false) {
  let left = amount;
  for (let i = 0; i < handler.size && left > 0; i++) {
    if (!handler.accepts(i, item)) continue;
    const there = handler.get(i);
    if (there && !there.isStackableWith(item)) continue;
    const n = Math.min(left, (handler.limit ?? item.maxAmount) - (there?.amount ?? 0));
    if (n <= 0) continue;
    if (!simulate) handler.set(i, withAmount(item, (there?.amount ?? 0) + n));
    left -= n;
  }
  return amount - left;
}

/** @returns {ItemStack|undefined} up to `amount` items of one slot, which are taken out unless `simulate` */
export function extractFrom(handler, i, amount, simulate = false) {
  const there = handler.gives(i) ? handler.get(i) : undefined;
  if (!there || amount <= 0) return undefined;
  const n = Math.min(amount, there.amount);
  if (!simulate) handler.set(i, n === there.amount ? undefined : withAmount(there, there.amount - n));
  return withAmount(there, n);
}

/** Same type and data. The engine only compares items that stack. */
export const sameItem = (a, b) => a.isStackableWith(b)
  || (a.maxAmount === 1 && a.typeId === b.typeId && JSON.stringify(describe(a)) === JSON.stringify(describe(b)));

export const damageOf = (item) => item.getComponent("minecraft:durability")?.damage ?? 0;

/** Java: InventoryUtils.countItems, which stops counting at `max` */
export function countIn(handler, item, max, compareDamage) {
  let n = 0;
  for (let i = 0; i < handler.size && n < max; i++) {
    const there = handler.get(i);
    if (there?.typeId === item.typeId && (!compareDamage || damageOf(there) === damageOf(item))) n += there.amount;
  }
  return Math.min(n, max);
}
