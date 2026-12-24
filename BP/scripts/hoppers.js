// The engine does not let hoppers use an add-on's container, so the script moves the items. Like in Java, only the
// buffer takes part: modules, upgrades and the buttons of the screen are never reachable.
import { system } from "@minecraft/server";
import { OFFSETS, add, blockAt, inventoryOf, mergeInto, withAmount } from "./common.js";

const COOLDOWN = 8; // vanilla: one item every 8 ticks

export function tickHoppers(router, container) {
  const { x, y, z } = router.location;
  if ((system.currentTick + x + y + z) % COOLDOWN !== 0) return;
  for (let face = 0; face < 6; face++) {
    const block = blockAt(router.dimension, add(router.location, OFFSETS[face]));
    if (block?.typeId !== "minecraft:hopper" || block.permutation.getState("toggle_bit")) continue; // toggle_bit: locked by redstone
    const hopper = inventoryOf(block);
    if (!hopper) continue;
    if (face === 0) pull(container, hopper);
    else if (block.permutation.getState("facing_direction") === (face ^ 1)) push(hopper, container);
  }
}

function push(hopper, container) {
  for (let i = 0; i < hopper.size; i++) {
    const item = hopper.getItem(i);
    if (!item) continue;
    if (mergeInto(container, 0, withAmount(item, 1))) continue;
    hopper.setItem(i, item.amount === 1 ? undefined : withAmount(item, item.amount - 1));
    return;
  }
}

function pull(container, hopper) {
  const item = container.getItem(0);
  if (!item || hopper.addItem(withAmount(item, 1))) return;
  container.setItem(0, item.amount === 1 ? undefined : withAmount(item, item.amount - 1));
}
