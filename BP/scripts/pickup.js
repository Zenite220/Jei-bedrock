// Java's pickup delay of dropped items. Bedrock keeps its own delay to itself, so the script keeps this one.
import { system, world } from "@minecraft/server";

const PROPERTY = "modularrouters:no_pickup_until";
/** Item entity ID -> first tick it may be picked up */
const until = new Map();
/** Items with a delay of our own making. The engine looks after the others. */
const forced = new Set();

/** @param {number} ticks 0: at once */
export function delayPickup(entity, ticks) {
  ready.delete(entity.id);
  until.set(entity.id, system.currentTick + ticks);
  if (ticks > 0) forced.add(entity.id);
  if (ticks > 40) entity.setDynamicProperty(PROPERTY, ticks); // long enough to notice after a restart
}

/** Items whose delay is over */
const ready = new Set();

/** Java gives items thrown by a player 40 ticks and everything else 10. */
export function pickupDelayed(entity) {
  const { id } = entity;
  if (ready.has(id)) return false;
  if (!until.has(id)) until.set(id, system.currentTick + 10); // made in this very tick: its event comes later
  return system.currentTick < until.get(id);
}

/** The items of an entityItemDrop event. The engine's list is no real array when one of them is gone already. */
export const droppedItems = (items) => Array.from({ length: items?.length ?? 0 }, (_, i) => items[i]).filter((item) => item?.isValid);

export function registerPickup() {
  world.afterEvents.entitySpawn.subscribe(({ entity }) => {
    if (entity.isValid && entity.typeId === "minecraft:item" && !until.has(entity.id)) until.set(entity.id, system.currentTick + 10);
  });
  world.afterEvents.entityLoad.subscribe(({ entity }) => {
    if (!entity.isValid || entity.typeId !== "minecraft:item" || until.has(entity.id)) return;
    const left = entity.getDynamicProperty(PROPERTY);
    if (left) delayPickup(entity, left);
    else ready.add(entity.id);
  });
  world.afterEvents.entityItemDrop.subscribe(({ entity, items }) => {
    if (entity.typeId !== "minecraft:player") return;
    for (const item of droppedItems(items)) until.set(item.id, system.currentTick + 40);
  });
  world.beforeEvents.entityItemPickup.subscribe((event) => {
    if (forced.has(event.item.id) && pickupDelayed(event.item)) event.cancel = true;
  });
  system.runInterval(() => {
    for (const [id, tick] of until) if (tick < system.currentTick - 20) { until.delete(id); forced.delete(id); ready.add(id); }
  }, 100);
  world.afterEvents.entityRemove.subscribe(({ removedEntityId: id }) => { for (const list of [until, forced, ready]) list.delete(id); });
}
