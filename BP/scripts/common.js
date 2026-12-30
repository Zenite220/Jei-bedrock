// Names, directions and item helpers shared by every other file.
import { ItemStack } from "@minecraft/server";

export const NS = "modularrouters";
export const ROUTER = `${NS}:modular_router`;
/** Same block with a redstone output. Bedrock blocks cannot both read and emit redstone, so the script swaps them. */
export const EMITTER = `${NS}:modular_router_emitter`;
/** The item a router drops as when it has modules, upgrades or a redstone mode to keep. */
export const CONFIGURED = `${NS}:modular_router_configured`;
export const TAG_MODULE = `${NS}:module`;
export const TAG_UPGRADE = `${NS}:upgrade`;
export const TAG_GUI = `${NS}:gui`;

/** Every form of the router block: plain, with redstone output, and both of them camouflaged. */
export const isRouter = (typeId) => typeId?.startsWith(ROUTER) ?? false;
export const isEmitter = (typeId) => typeId.startsWith(ROUTER) && typeId.includes("_emitter");
export const FRAME = `${NS}:template_frame`;
export const isModule = (item) => item?.hasTag(TAG_MODULE) ?? false;
export const isUpgrade = (item) => item?.hasTag(TAG_UPGRADE) ?? false;
export const isControl = (item) => item?.typeId.startsWith(`${NS}:gui_`) ?? false;

/** Java's Direction order. `opposite` of index i is i ^ 1. */
export const FACES = ["down", "up", "north", "south", "west", "east"];
export const OFFSETS = [
  { x: 0, y: -1, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 },
  { x: 0, y: 0, z: 1 }, { x: -1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 },
];
export const faceIndex = (name) => FACES.indexOf(name);

// Seen from the router: LEFT is clockwise of its front, as in Java's RelativeDirection.
const CLOCKWISE = { north: "east", east: "south", south: "west", west: "north" };
const OPPOSITE = { north: "south", south: "north", east: "west", west: "east" };
/** @returns the world face for "front", "back", "left", "right", "up" or "down" */
export function absoluteFace(relative, facing) {
  switch (relative) {
    case "up": case "down": return relative;
    case "back": return OPPOSITE[facing];
    case "left": return CLOCKWISE[facing];
    case "right": return OPPOSITE[CLOCKWISE[facing]];
    default: return facing;
  }
}

export const keyOf = (dimension, p) => `${dimension.id}:${p.x},${p.y},${p.z}`;
export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const center = (p) => ({ x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 });

/** The block at a location, or undefined when it is outside the world or not loaded. */
export function blockAt(dimension, location) {
  try {
    return dimension.getBlock(location);
  } catch {
    return undefined;
  }
}

export const inventoryOf = (block) => block?.getComponent("minecraft:inventory")?.container;

export function withAmount(item, amount) {
  const copy = item.clone();
  copy.amount = amount;
  return copy;
}

/** Everything that tells two stacks of modules or upgrades apart, for noticing changes. */
export function signature(item) {
  if (!item) return "";
  let s = `${item.typeId}|${item.amount}|${item.nameTag ?? ""}`;
  if (item.maxAmount === 1) for (const id of item.getDynamicPropertyIds().sort()) s += `|${id}=${JSON.stringify(item.getDynamicProperty(id))}`;
  return s;
}

/** Can this item be written to JSON without losing anything? Only our own items: other packs' data is unreadable. */
export const canSerialize = (item) => item.typeId.startsWith(`${NS}:`);

export function itemToJson(item) {
  const out = { t: item.typeId };
  if (item.amount !== 1) out.n = item.amount;
  if (item.nameTag) out.c = item.nameTag;
  const lore = item.getRawLore();
  if (lore.length) out.l = lore;
  if (item.maxAmount === 1) {
    for (const id of item.getDynamicPropertyIds()) (out.p ??= {})[id] = item.getDynamicProperty(id);
  }
  return out;
}

export function itemFromJson(json) {
  const item = new ItemStack(json.t, json.n ?? 1);
  if (json.c) item.nameTag = json.c;
  if (json.l) item.setLore(json.l);
  for (const id in json.p ?? {}) item.setDynamicProperty(id, json.p[id]);
  return item;
}

/** Put as much of `item` as fits into one container slot. @returns what is left, or undefined */
export function mergeInto(container, slot, item, limit = item.maxAmount) {
  const max = Math.min(limit, item.maxAmount);
  const there = container.getItem(slot);
  if (there && !there.isStackableWith(item)) return item;
  const moved = Math.min(item.amount, max - (there?.amount ?? 0));
  if (moved <= 0) return item;
  if (there) {
    there.amount += moved;
    container.setItem(slot, there);
  } else {
    container.setItem(slot, moved === item.amount ? item : withAmount(item, moved));
  }
  return moved === item.amount ? undefined : withAmount(item, item.amount - moved);
}

export const commify = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** Logs an error once per message, so that a fault in a ticking block cannot flood the log. */
const reported = new Set();
export function report(where, error) {
  const text = `[Modular Routers] ${where}: ${error}`;
  if (reported.has(text)) return;
  reported.add(text);
  console.error(text, error?.stack ?? "");
}
