// The engine does not let hoppers use an add-on's container, so the script moves the items. Like in Java, only the
// buffer takes part: modules, upgrades and the buttons of the screen are never reachable.
import { system, world } from "@minecraft/server";
import { FACES, OFFSETS, add, blockAt, inventoryOf, isRouter, mergeInto, withAmount } from "./common.js";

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
  if (!item || hopper.addItem(withAmount(item, 1))) return false;
  container.setItem(0, item.amount === 1 ? undefined : withAmount(item, item.amount - 1));
  return true;
}

// ------------------------------------------------------------------ hopper minecarts
const CART_TICKS = 4;

/** A minecart with hopper under a router takes from the buffer, one item every tick as in Java. */
function tickCarts() {
  for (const name of ["overworld", "nether", "the_end"]) {
    for (const cart of world.getDimension(name).getEntities({ type: "minecraft:hopper_minecart" })) {
      const at = { x: Math.floor(cart.location.x), y: Math.floor(cart.location.y + 0.1), z: Math.floor(cart.location.z) };
      const router = blockAt(cart.dimension, add(at, OFFSETS[1]));
      if (!router || !isRouter(router.typeId)) continue;
      const rail = blockAt(cart.dimension, at);
      if (rail?.typeId === "minecraft:activator_rail" && rail.permutation.getState("rail_data_bit")) continue; // switched off
      const inside = cart.getComponent("minecraft:inventory")?.container;
      const buffer = inventoryOf(router);
      for (let i = 0; inside && i < CART_TICKS && pull(buffer, inside); i++);
    }
  }
}

// ------------------------------------------------------------------ droppers and crafters
/**
 * Java's droppers and crafters put their item into the container ahead. Bedrock's throw it out, because they do not see an
 * add-on's container, so the script catches it. What does not fit goes back into a dropper; a crafter lets it fall, as in Java.
 */
function catchDropped({ entity }) {
  if (!entity.isValid || entity.typeId !== "minecraft:item") return;
  const l = entity.location;
  const here = { x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z) };
  for (const step of [{ x: 0, y: 0, z: 0 }, ...OFFSETS]) {
    const block = blockAt(entity.dimension, add(here, step));
    if (block?.typeId !== "minecraft:dropper" && block?.typeId !== "minecraft:crafter") continue;
    const p = block.permutation;
    const face = p.getState("facing_direction") ?? FACES.indexOf(p.getState("orientation").split("_")[0]);
    const mouth = OFFSETS[face];
    const c = { x: l.x - block.location.x - 0.5, y: l.y - block.location.y - 0.5, z: l.z - block.location.z - 0.5 };
    // It comes out in front of the mouth, not beside or behind the block.
    if (!p.getState("triggered_bit") || c.x * mouth.x + c.y * mouth.y + c.z * mouth.z < 0.2) continue;
    const router = blockAt(entity.dimension, add(block.location, mouth));
    if (!router || !isRouter(router.typeId)) continue;
    const item = entity.getComponent("minecraft:item").itemStack;
    const dropper = block.typeId === "minecraft:dropper";
    if (dropper && item.amount !== 1) continue;
    const left = mergeInto(inventoryOf(router), 0, item);
    if (!left) return entity.remove();
    if (dropper) {
      if (!inventoryOf(block)?.addItem(left)) entity.remove();
      return undefined;
    }
    entity.remove();
    entity.dimension.spawnItem(left, l);
    return undefined;
  }
  return undefined;
}

export function registerHoppers() {
  system.runInterval(tickCarts, CART_TICKS);
  world.afterEvents.entitySpawn.subscribe(catchDropped);
}
