// Item access shared by machines, pipes and hoppers. A "handler" describes one side of an inventory:
//   { c: Container, ins(id): slot[] , ext(): slot[], cap(slot, max): number, done(), as(stack)?: what it becomes there,
//     takes(stack)?: whether it takes this very stack }
// Barrels have no container and provide put(stack, amount), get(slot), has(slot): amount and take(slot, n) instead of `c`.
import { FUELS } from "../data/misc.js";

const all = new Map();
function range(n) {
  let a = all.get(n);
  if (!a) all.set(n, (a = Array.from({ length: n }, (_, i) => i)));
  return a;
}
const noop = () => {};
const full = (_slot, max) => max;
const FURNACES = new Set(["minecraft:furnace", "minecraft:lit_furnace", "minecraft:blast_furnace", "minecraft:lit_blast_furnace", "minecraft:smoker", "minecraft:lit_smoker"]);

/** Vanilla containers with the same side rules hoppers follow. `side` is the face being accessed. */
export function vanillaHandler(typeId, container, side) {
  const n = container.size;
  if (FURNACES.has(typeId)) {
    const ins = side === 1 ? [0] : side === 0 ? [] : [1];
    return {
      c: container, cap: full, done: noop,
      ins: (id) => (ins[0] === 1 && !FUELS[id] ? [] : ins),
      ext: () => (side === 0 ? (container.getSlot(1).hasItem() && container.getSlot(1).typeId === "minecraft:bucket" ? [2, 1] : [2]) : []),
    };
  }
  if (typeId === "minecraft:brewing_stand") {
    return { c: container, cap: (s, m) => (s >= 1 && s <= 3 ? 1 : m), done: noop, ins: (id) => (side === 1 ? [0] : id === "minecraft:blaze_powder" ? [4] : id.includes("potion") || id === "minecraft:glass_bottle" ? [1, 2, 3] : []), ext: () => (side === 1 ? [] : [1, 2, 3]) };
  }
  const slots = range(n);
  const box = typeId.includes("shulker_box");
  return { c: container, cap: full, done: noop, ins: (id) => (box && id.includes("shulker_box") ? [] : slots), ext: () => slots };
}

/** Puts up to `amount` of the stack into the handler, filling matching stacks first. Returns the number moved. */
export function insert(h, stack, amount) {
  if (h.sink) return amount;
  if (h.put) return h.put(stack, amount);
  if (h.takes && !h.takes(stack)) return 0;
  if (h.as) stack = h.as(stack);
  const slots = h.ins(stack.typeId), max = stack.maxAmount, c = h.c;
  let left = amount;
  if (!slots.length || left <= 0) return 0;
  const empty = [];
  for (const i of slots) {
    const s = c.getSlot(i);
    if (!s.hasItem()) { empty.push(i); continue; }
    if (max === 1 || s.typeId !== stack.typeId) continue;
    const have = s.amount, room = h.cap(i, max) - have;
    if (room <= 0 || !s.isStackableWith(stack)) continue;
    const k = Math.min(room, left);
    s.amount = have + k;
    left -= k;
    if (!left) break;
  }
  for (let j = 0; left && j < empty.length; j++) {
    const k = Math.min(h.cap(empty[j], max), left);
    if (k <= 0) continue;
    const copy = stack.clone();
    copy.amount = k;
    c.setItem(empty[j], copy);
    left -= k;
  }
  if (left !== amount) h.done();
  return amount - left;
}

export function take(h, slot, amount) {
  if (h.take) { h.take(slot, amount); return; }
  const s = h.c.getSlot(slot), have = s.amount;
  if (have <= amount) h.c.setItem(slot, undefined);
  else s.amount = have - amount;
  h.done();
}

/** Moves items from one handler to another. `accept(stack)` filters. Returns the number moved. */
export function moveItems(src, dst, limit, accept) {
  let moved = 0;
  for (const i of src.ext()) {
    if (moved >= limit) break;
    const stack = src.get ? src.get(i) : src.c.getItem(i);
    if (!stack || (accept && !accept(stack))) continue;
    const n = insert(dst, stack, Math.min(src.has?.(i) ?? stack.amount, limit - moved));
    if (n > 0) { take(src, i, n); moved += n; }
  }
  return moved;
}
