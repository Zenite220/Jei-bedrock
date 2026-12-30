// Placing and breaking. A broken router keeps its redstone mode, modules and upgrades in the dropped item, as in Java.
import { BlockPermutation, ItemStack, system } from "@minecraft/server";
import { CONFIGURED, NS, ROUTER, canSerialize, center, isControl, isModule, isRouter, isUpgrade, itemFromJson, itemToJson,
  keyOf, signature } from "./common.js";
import { SLOTS } from "./generated.js";
import { routerAt, routers } from "./registry.js";

const SAVED = `${NS}:saved_router`;
const MODULES = SLOTS.module_0;
const UPGRADES = SLOTS.upgrade_0;
const LAST = UPGRADES + 4;
const inSlots = (slot) => slot >= MODULES && slot <= LAST;

/** Placements seen by beforeOnPlayerPlace that onPlace, later in the same tick, still has to finish. */
const pending = new Map();

export function beforePlayerPlace({ player, block }) {
  if (!player) return;
  const held = player.getComponent("minecraft:inventory").container.getItem(player.selectedSlotIndex);
  pending.set(keyOf(block.dimension, block.location), {
    tick: system.currentTick,
    owner: { id: player.id, name: player.name },
    saved: held?.typeId === CONFIGURED ? readSaved(held) : undefined,
  });
}

export function onPlace({ block, dimension, previousBlock }) {
  if (!isRouter(block.typeId)) return; // already replaced again
  const key = keyOf(dimension, block.location);
  if (isRouter(previousBlock.type.id) && routers.has(key) && block.getComponent("minecraft:dynamic_properties").get(`${NS}:state`)) {
    return; // the script changed the block's variant
  }
  routers.delete(key);
  const placed = pending.get(key);
  pending.delete(key);
  const container = block.getComponent("minecraft:inventory").container;
  for (let i = 0; i < container.size; i++) if (isControl(container.getItem(i))) container.setItem(i, undefined); // from a structure saved while open
  const router = routerAt(block);
  if (placed?.tick === system.currentTick) {
    router.owner = placed.owner;
    if (placed.saved) restore(router, container, placed.saved);
  }
  router.save();
}

function restore(router, container, text) {
  const saved = JSON.parse(text);
  if (saved.redstone) router.setRedstoneMode(saved.redstone);
  for (const slot in saved.slots) container.setItem(Number(slot), itemFromJson(saved.slots[slot]));
}

/** A router placed by another router's Placer or Extruder. @returns the permutation that was placed */
export function placeRouter(block, item, facing, owner) {
  const key = keyOf(block.dimension, block.location);
  const front = { north: "south", south: "north", west: "east", east: "west" }[facing] ?? "north";
  routers.delete(key);
  block.setPermutation(BlockPermutation.resolve(ROUTER, { "minecraft:cardinal_direction": front }));
  const router = routerAt(block);
  router.owner = owner;
  const saved = item.typeId === CONFIGURED ? readSaved(item) : undefined;
  if (saved) restore(router, block.getComponent("minecraft:inventory").container, saved);
  router.save();
  return block.permutation;
}

/** An item property holds 32767 characters, and nine full Bulk Item Filters are more than that. */
const CHUNK = 30000;
function readSaved(item) {
  let text = item.getDynamicProperty(SAVED);
  for (let i = 1; text && item.getDynamicProperty(`${SAVED}_${i}`); i++) text += item.getDynamicProperty(`${SAVED}_${i}`);
  return text;
}
function writeSaved(item, text) {
  for (let i = 0; i * CHUNK < text.length; i++) item.setDynamicProperty(i ? `${SAVED}_${i}` : SAVED, text.slice(i * CHUNK, (i + 1) * CHUNK));
}

/** The block is gone. Its items and a router item already lie where it was. */
export function onBreak({ block, dimension, brokenBlockPermutation, entitySource }) {
  if (isRouter(block.typeId)) return; // the script changed the block's variant
  const key = keyOf(dimension, block.location);
  const router = routers.get(key);
  routers.delete(key);
  const { x, y, z } = block.location;
  const drops = dimension.getEntities({ type: "minecraft:item", location: { x, y, z }, volume: { x: 1, y: 1, z: 1 } })
    .map((entity) => ({ entity, item: entity.getComponent("minecraft:item")?.itemStack })).filter((d) => d.item);
  for (const d of drops) if (isControl(d.item)) d.entity.remove();
  if (!router) return;
  if (/^minecraft:(wither|ender_dragon)$/.test(entitySource?.typeId) && router.upgradeCount("blast") && router.kept) {
    routers.set(key, router);
    router.putBack(block, brokenBlockPermutation);
    return;
  }

  const box = drops.find((d) => d.item.typeId === ROUTER);
  if (!box) return; // no router dropped (creative mode, some explosions): the contents stay as loose items
  const parts = drops.filter((d) => (isModule(d.item) || isUpgrade(d.item)) && canSerialize(d.item) && d.item.typeId !== ROUTER);
  const slots = {};
  // The order of modules matters, so find each item's old slot by what the router knew about it. Anything it did
  // not know, such as a module lying in the buffer, stays a loose item.
  router.compiledSlots.forEach((sig, slot) => {
    const part = sig && parts.find((p) => !p.used && signature(p.item) === sig);
    if (!part) return;
    slots[slot] = part.item;
    part.used = true;
  });
  if (router.redstoneMode === "always" && Object.keys(slots).length === 0) return; // nothing to remember: a plain, stackable router
  const configured = configuredRouter(router.redstoneMode, slots);
  for (const part of parts) if (part.used) part.entity.remove();
  box.entity.remove();
  dimension.spawnItem(configured, center(block.location));
}

/** @param {Record<number, ItemStack>} slots modules and upgrades by container slot */
export function configuredRouter(redstone, slots) {
  const item = new ItemStack(CONFIGURED);
  const saved = { slots: {} };
  if (redstone !== "always") saved.redstone = redstone;
  const lines = { module: [], upgrade: [] };
  for (const slot of Object.keys(slots).map(Number).filter(inSlots).sort((a, b) => a - b)) {
    const part = slots[slot];
    saved.slots[slot] = itemToJson(part);
    const name = part.nameTag ? { text: part.nameTag } : { translate: part.localizationKey };
    if (isModule(part)) lines.module.push({ rawtext: [{ text: "§r§b• " }, name] });
    else lines.upgrade.push({ rawtext: [{ text: `§r§b• ${part.amount} x ` }, name] });
  }
  writeSaved(item, JSON.stringify(saved));
  const heading = (color, ...parts) => ({ rawtext: [{ text: `§r${color}` }, ...parts] });
  const lore = [heading("§7§o", { translate: `${NS}.itemText.misc.routerConfigured` })];
  if (lines.module.length) lore.push(heading("§e", { translate: `${NS}.guiText.label.modules` }), ...lines.module);
  if (lines.upgrade.length) lore.push(heading("§e", { translate: `${NS}.itemText.misc.upgrades` }), ...lines.upgrade);
  if (saved.redstone) {
    lore.push(heading("§e", { translate: `${NS}.guiText.tooltip.redstone.label` }, { text: ": §c" },
      { translate: `${NS}.guiText.tooltip.redstone.${redstone}` }));
  }
  item.setLore(lore);
  return item;
}
