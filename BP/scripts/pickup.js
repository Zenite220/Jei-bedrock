// Java's pickup delay of dropped items. Bedrock keeps its own delay to itself, so the script keeps this one.
import { system, world } from "@minecraft/server";

const PROPERTY = "modularrouters:no_pickup_until";
/** Item entity ID -> first tick it may be picked up */
const until = new Map();
/** Items with a delay of our own making. The engine looks after the others. */
const forced = new Set();

/** @param {number} ticks 0: at once */
export function delayPickup(entity, ticks) {
  until.set(entity.id, system.currentTick + ticks);
  if (ticks > 0) forced.add(entity.id);
  if (ticks > 40) entity.setDynamicProperty(PROPERTY, ticks); // long enough to notice after a restart
}

/** Java gives items thrown by a player 40 ticks and everything else 10. */
export const pickupDelayed = (entity) => system.currentTick < (until.get(entity.id) ?? 0);

export function registerPickup() {
  world.afterEvents.entitySpawn.subscribe(({ entity }) => {
    if (entity.isValid && entity.typeId === "minecraft:item" && !until.has(entity.id)) until.set(entity.id, system.currentTick + 10);
  });
  world.afterEvents.entityLoad.subscribe(({ entity }) => {
    const left = entity.isValid && entity.typeId === "minecraft:item" && !until.has(entity.id) ? entity.getDynamicProperty(PROPERTY) : undefined;
    if (left) delayPickup(entity, left);
  });
  world.afterEvents.entityItemDrop.subscribe(({ entity, items }) => {
    if (!Array.isArray(items)) return; // now and then the engine's list is unusable
    if (entity.typeId === "minecraft:player") for (const item of items) if (item?.isValid) until.set(item.id, system.currentTick + 40);
  });
  world.beforeEvents.entityItemPickup.subscribe((event) => {
    if (forced.has(event.item.id) && pickupDelayed(event.item)) event.cancel = true;
  });
  system.runInterval(() => {
    for (const [id, tick] of until) if (tick < system.currentTick - 20) { until.delete(id); forced.delete(id); }
  }, 100);
}
