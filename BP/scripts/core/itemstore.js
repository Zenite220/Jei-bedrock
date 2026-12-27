// Items with data of their own: enchanted, damaged, renamed, dyed, potions, filled tanks and so on.
// Scripts cannot read all of that, but the game can compare two items exactly inside a container, and a saved structure can
// keep one. Both need a block for a moment: a vanilla barrel at the top of the world, gone again in the same tick.
import { ItemStack, StructureSaveMode, world } from "@minecraft/server";
import { itemName, join } from "./util.js";

/** Runs fn(container, block) with an empty container. `place` is anything with {dim, x, z} in a loaded column. */
function withBox(place, fn) {
  const { max } = place.dim.heightRange;
  for (let y = max - 1; y > max - 24; y--) {
    const b = place.dim.getBlock({ x: place.x, y, z: place.z });
    if (!b?.isAir) continue;
    b.setType("minecraft:barrel");
    try { return fn(b.getComponent("minecraft:inventory").container, b); } finally {
      b.getComponent("minecraft:inventory")?.container.clearAll();
      b.setType("minecraft:air");
    }
  }
  throw new Error("no free block at the top of the world");
}

const plainOf = new Map();
/** An item out of a saved world says that its damage is 0, a fresh one says nothing, and the game calls them different. A copy that says it. */
const told = (stack) => { const s = stack.clone(), d = s.getComponent("minecraft:durability"); if (d && !d.damage) { d.damage = 1; d.damage = 0; } return s; };
/** Same item, same data; the amounts do not matter. */
export function sameItem(a, b, place) {
  if (a.typeId !== b.typeId || (a.nameTag ?? "") !== (b.nameTag ?? "")) return false;
  if (a.maxAmount > 1) return a.isStackableWith(b);
  if (a.getComponent("minecraft:durability")?.damage !== b.getComponent("minecraft:durability")?.damage) return false;
  return withBox(place, (c) => { c.setItem(0, told(a)); return c.contains(told(b)); });
}
/** True when the id alone describes the item. */
export function isPlain(stack, place) {
  if (stack.nameTag || stack.getComponent("minecraft:durability")?.damage) return false;
  let p = plainOf.get(stack.typeId);
  if (!p) plainOf.set(stack.typeId, (p = new ItemStack(stack.typeId, 1)));
  return sameItem(p, stack, place);
}
/** A shulker box without contents: either never placed, or placed and picked up again. */
export function emptyBox(stack, place) {
  const fresh = new ItemStack(stack.typeId, 1), used = withBox(place, (_c, b) => { b.setType(stack.typeId); return b.getItemStack(1, true); });
  return [fresh, used].some((e) => { if (!e) return false; e.nameTag = stack.nameTag; return sameItem(e, stack, place); });
}

// ------------------------------------------------------------------ keeping one
const NEXT = "mi:items", FREE = "mi:items_free", KEEP = 256, idOf = (key) => `modern_industrialization:item_${key}`;
const known = new Map();
/** Stores a copy of the item with the world and returns its number. */
export function keepItem(stack, place) {
  const key = (world.getDynamicProperty(NEXT) ?? 0) + 1, one = stack.clone();
  one.amount = 1;
  withBox(place, (c, b) => {
    c.setItem(0, one);
    world.structureManager.delete(idOf(key));                    // left over from a world that was not saved completely
    world.structureManager.createFromWorld(idOf(key), place.dim, b.location, b.location, { includeEntities: false, saveMode: StructureSaveMode.World });
  });
  world.setDynamicProperty(NEXT, key);
  known.set(key, one);
  return key;
}
export function keptItem(key, place) {
  let s = known.get(key);
  if (s === undefined) {
    s = withBox(place, (_c, b) => {
      if (!world.structureManager.get(idOf(key))) return null;
      world.structureManager.place(idOf(key), place.dim, b.location, { includeEntities: false });
      return b.getComponent("minecraft:inventory")?.container.getItem(0) ?? null;
    });
    if (!s) console.warn(`[MI] stored item ${key} is missing`);
    known.set(key, s);
  }
  return s ?? undefined;
}
/** The item is no longer needed. It stays a while longer, because creative players can copy a filled barrel. */
export function dropItem(key) {
  const l = JSON.parse(world.getDynamicProperty(FREE) ?? "[]");
  l.push(key);
  while (l.length > KEEP) { const k = l.shift(); known.delete(k); world.structureManager.delete(idOf(k)); }
  world.setDynamicProperty(FREE, JSON.stringify(l));
}

/** "Name" for renamed items, else the item's name, marked when it carries data. */
export const nameWithData = (stack, id = stack?.typeId) => (stack?.nameTag ? `"${stack.nameTag}§r"` : join(itemName(id), stack ? " §d*§r" : ""));

// ------------------------------------------------------------------ filter entries: "id" for the plain item, "id#7" for one with data
export const entryId = (e) => e.split("#")[0];
const entryKey = (e) => +e.split("#")[1] || 0;
export const entryMatches = (e, stack, place) => {
  if (entryId(e) !== stack.typeId) return false;
  const key = entryKey(e), kept = key ? keptItem(key, place) : undefined;
  return key ? !!kept && sameItem(kept, stack, place) : isPlain(stack, place);
};
export const entryOf = (stack, place) => (isPlain(stack, place) ? stack.typeId : `${stack.typeId}#${keepItem(stack, place)}`);
export const entryName = (e, place) => nameWithData(entryKey(e) ? keptItem(entryKey(e), place) : undefined, entryId(e));
