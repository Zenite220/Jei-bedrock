// What Java's special recipes do besides making the item: a Breaker or Extruder Mk1 takes over the pickaxe's enchantments, and
// resetting a module returns its augments. Bedrock's recipes cannot do that and there is no event for crafting, so the script
// remembers what just left a player's inventory for a crafting grid, and completes a module when it appears there new.
import { ItemStack, system, world } from "@minecraft/server";
import { NS, signature } from "./common.js";
import { droppedItems } from "./pickup.js";
import { giveTo } from "./screen.js";
import { SECURITY } from "./security.js";
import { infoOf, isFresh, kindOf, readSettings, writeSettings } from "./settings.js";
import { securityLore } from "./lore.js";

/** World property: IDs of modules whose augments were given back. A copy that turns up later has none left. */
const CONSUMED = `${NS}:consumed`;
const consumed = () => JSON.parse(world.getDynamicProperty(CONSUMED) ?? "[]");

const isModule = (item) => infoOf(item.typeId) !== undefined;

/** Player ID -> items that may lie in the crafting grid now, latest last */
const lost = new Map();
const containerOpen = new Set();
const touched = new Map(); // player ID -> tick of the last click on a block or entity, or of a block broken

const enchantsOf = (item) => {
  if (/^minecraft:\w+_pickaxe$/.test(item.typeId)) {
    return item.getComponent("minecraft:enchantable")?.getEnchantments().map((e) => [e.type.id, e.level]) ?? [];
  }
  return kindOf(item.typeId) === "breaker_module" ? readSettings(item).enchants ?? [] : [];
};
const matters = (item) => (/^minecraft:\w+_pickaxe$/.test(item.typeId) ? enchantsOf(item).length > 0
  : isModule(item) && !isFresh(item) && (enchantsOf(item).length > 0 || readSettings(item).augments.some(Boolean)));

/** The same thing before and after, only worn or with other settings: nothing left the inventory. */
const sameThing = (a, b) => {
  if (!b || a.typeId.replace(/_pull$/, "") !== b.typeId.replace(/_pull$/, "")) return false;
  const aid = isModule(a) ? readSettings(a).aid : undefined;
  return aid ? readSettings(b).aid === aid : JSON.stringify(enchantsOf(a)) === JSON.stringify(enchantsOf(b));
};

function onChange({ player, slot, itemStack, beforeItemStack }) {
  if (!player.isValid) return;
  let list = lost.get(player.id) ?? [];
  if (itemStack && list.length) { // came back
    const sig = signature(itemStack);
    const i = list.findIndex((x) => x.sig === sig);
    if (i >= 0) list.splice(i, 1);
  }
  const busy = containerOpen.has(player.id) || system.currentTick - (touched.get(player.id) ?? -9) <= 2;
  if (beforeItemStack && !busy && matters(beforeItemStack) && !sameThing(beforeItemStack, itemStack)) {
    list.push({ item: beforeItemStack, sig: signature(beforeItemStack) });
    list = list.slice(-10);
  }
  lost.set(player.id, list);

  if (!itemStack) return;
  const container = player.getComponent("minecraft:inventory").container;
  const put = (item) => { if (container.getItem(slot)?.typeId === itemStack.typeId) container.setItem(slot, item); };
  if (isModule(itemStack)) {
    if (isFresh(itemStack)) complete(player, itemStack, list, put);
    else stripConsumed(itemStack, put);
  } else if (itemStack.typeId === `${NS}:security_upgrade` && itemStack.getDynamicProperty(SECURITY) === undefined) {
    const data = { owner: { id: player.id, name: player.name } };
    itemStack.setDynamicProperty(SECURITY, JSON.stringify(data));
    itemStack.setLore(securityLore(data));
    put(itemStack);
  }
}

function complete(player, item, list, put) {
  const kind = kindOf(item.typeId);
  const s = readSettings(item);
  const take = (test) => {
    const i = list.findLastIndex(test);
    return i < 0 ? undefined : list.splice(i, 1)[0].item;
  };
  const old = take((x) => isModule(x.item) && kindOf(x.item.typeId) === kind);
  if (old) { // Java: ResetModuleRecipe
    const before = readSettings(old);
    if (before.aid) world.setDynamicProperty(CONSUMED, JSON.stringify([...consumed(), before.aid].slice(-500)));
    for (const [name, n] of before.augments.filter(Boolean)) giveTo(player, new ItemStack(`${NS}:${name}_augment`, n));
    if (before.enchants) s.enchants = before.enchants;
  } else if (kind === "breaker_module" || kind === "extruder_module_1") { // Java: PickaxeEnchantmentRecipe
    const from = kind === "breaker_module" ? (x) => x.item.typeId.endsWith("_pickaxe") : (x) => kindOf(x.item.typeId) === "breaker_module";
    const enchants = take(from);
    if (enchants) s.enchants = enchantsOf(enchants);
  } else if (kind === "player_module") s.owner = { id: player.id, name: player.name };
  put(writeSettings(item, s));
}

function stripConsumed(item, put) {
  const s = readSettings(item);
  if (!s.aid || !consumed().includes(s.aid)) return;
  delete s.aid;
  s.augments = [];
  put(writeSettings(item, s));
}

export function registerCrafting() {
  world.afterEvents.playerInventoryItemChange.subscribe(onChange);
  world.afterEvents.blockContainerOpened.subscribe(({ block, openSource }) => { if (openSource.entity && !/crafting_table$/.test(block.typeId)) containerOpen.add(openSource.entity.id); });
  world.afterEvents.blockContainerClosed.subscribe(({ closeSource }) => { if (closeSource.entity) containerOpen.delete(closeSource.entity.id); });
  // Whoever acts in the world has no crafting grid open: what is still missing by then was lost some other way, such as a broken pickaxe.
  const touch = ({ player }) => {
    touched.set(player.id, system.currentTick);
    lost.delete(player.id);
  };
  world.beforeEvents.playerInteractWithBlock.subscribe(touch);
  world.beforeEvents.playerInteractWithEntity.subscribe(touch);
  world.afterEvents.playerBreakBlock.subscribe(touch);
  world.afterEvents.playerSwingStart.subscribe(({ player, swingSource }) => { if (/^(Attack|Mine|Build|Interact)$/.test(swingSource)) touch({ player }); });
  world.afterEvents.entityItemDrop.subscribe(({ entity, items }) => {
    const list = lost.get(entity.id);
    if (!list?.length) return;
    for (const item of droppedItems(items)) {
      const sig = signature(item.getComponent("minecraft:item")?.itemStack);
      const i = list.findIndex((x) => x.sig === sig);
      if (i >= 0) list.splice(i, 1);
    }
  });
  world.afterEvents.playerLeave.subscribe(({ playerId }) => { for (const m of [lost, containerOpen, touched]) m.delete(playerId); });
}
