// Vanilla hoppers beside the blocks of this mod.
import { DX, DY, DZ, OPP } from "./util.js";
import { neighbour, itemHandler } from "./neighbours.js";
import { moveItems } from "./items.js";

const moveOne = (src, dst) => { if (src && dst && !dst.sink) moveItems(src, dst, 1); };

/** The game does not let hoppers work with custom blocks, so this does it: they push in from the sides and the top and pull out below. */
export function hoppersAt(inst, only) {
  for (let d = 1; d < 6; d++) {
    if (only !== undefined && d !== only) continue;
    const n = neighbour(inst, d);
    if (n?.typeId !== "minecraft:hopper" || !n.container.isValid) continue;
    const p = n.block.permutation;
    if (p.getState("facing_direction") !== OPP[d] || p.getState("toggle_bit")) continue;
    moveOne({ c: n.container, ext: () => [0, 1, 2, 3, 4], done() {} }, inst.itemHandler(d));
  }
  if (only !== undefined) return;
  const n = neighbour(inst, 0);
  if (n?.typeId === "minecraft:hopper" && n.container.isValid && !n.block.permutation.getState("toggle_bit")) moveOne(inst.itemHandler(0), itemHandler(inst, 0) ?? undefined);
}

/** The same for the trash can, which has no instance. */
export function hoppersAtTrash({ block }) {
  for (let d = 1; d < 6; d++) {
    const b = block.dimension.getBlock({ x: block.x + DX[d], y: block.y + DY[d], z: block.z + DZ[d] });
    if (b?.typeId !== "minecraft:hopper" || b.permutation.getState("facing_direction") !== OPP[d] || b.permutation.getState("toggle_bit")) continue;
    const c = b.getComponent("minecraft:inventory")?.container, i = c ? c.firstItem() : undefined;
    if (i === undefined) continue;
    const s = c.getSlot(i);
    if (s.amount > 1) s.amount--; else c.setItem(i, undefined);
  }
}
