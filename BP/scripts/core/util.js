import { ItemStack, world } from "@minecraft/server";

export const NS = "modern_industrialization:";
export const short = (id) => (id.startsWith(NS) ? id.slice(NS.length) : id);
export const full = (id) => (id && !id.includes(":") ? NS + id : id);

// Direction indices follow Java's Direction ordinal: down, up, north, south, west, east.
export const DX = [0, 0, 0, 0, -1, 1];
export const DY = [-1, 1, 0, 0, 0, 0];
export const DZ = [0, 0, -1, 1, 0, 0];
export const OPP = [1, 0, 3, 2, 5, 4];
export const DIR_NAME = ["down", "up", "north", "south", "west", "east"];
export const FACE = { Down: 0, Up: 1, North: 2, South: 3, West: 4, East: 5 };
const CCW = [0, 1, 4, 5, 3, 2]; // north -> west -> south -> east

/** mi:output counts front, back, left, right, top, bottom relative to the facing; blocks without facing use north. */
export function relToAbs(rel, facing) {
  switch (rel) {
    case 0: return facing;
    case 1: return OPP[facing];
    case 2: return CCW[facing];
    case 3: return OPP[CCW[facing]];
    case 4: return 1;
    default: return 0;
  }
}
export function absToRel(dir, facing) {
  for (let i = 0; i < 6; i++) if (relToAbs(i, facing) === dir) return i;
  return 0;
}

/** Player.getNearestViewDirection */
export function viewDirection(player) {
  const v = player.getViewDirection();
  const ax = Math.abs(v.x), ay = Math.abs(v.y), az = Math.abs(v.z);
  if (ay >= ax && ay >= az) return v.y < 0 ? 0 : 1;
  if (ax >= az) return v.x < 0 ? 4 : 5;
  return v.z < 0 ? 2 : 3;
}
export function horizontalDirection(player) {
  const v = player.getViewDirection();
  if (Math.abs(v.x) > Math.abs(v.z)) return v.x < 0 ? 4 : 5;
  if (v.x === 0 && v.z === 0) {
    const yaw = ((player.getRotation().y % 360) + 360) % 360;
    return [3, 4, 2, 5][Math.round(yaw / 90) % 4];
  }
  return v.z < 0 ? 2 : 3;
}

const maxStacks = new Map();
export function maxStack(id) {
  let n = maxStacks.get(id);
  if (n === undefined) {
    try { n = new ItemStack(id, 1).maxAmount; } catch { n = 0; }
    maxStacks.set(id, n);
  }
  return n;
}

export function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

export function spawn(dimension, stack, pos) {
  try { return dimension.spawnItem(stack, pos); } catch (e) { console.warn(`[MI] could not drop ${stack.typeId}: ${e}`); }
}
/** Drops any amount of an item in legal stacks. */
export function drop(dimension, id, amount, pos) {
  const max = maxStack(id);
  while (amount > 0 && max > 0) {
    const n = Math.min(max, amount);
    spawn(dimension, new ItemStack(id, n), pos);
    amount -= n;
  }
}

// ------------------------------------------------------------------ players
/** Everybody in the world. While somebody leaves, the list of the game has a gap in it. */
export const players = () => world.getAllPlayers().filter((p) => p?.isValid);
export const isCreative = (player) => player.getGameMode() === "Creative";
export const inventoryOf = (player) => player.getComponent("minecraft:inventory").container;
export const heldItem = (player) => inventoryOf(player).getItem(player.selectedSlotIndex);

export function give(player, stack) {
  const rest = inventoryOf(player).addItem(stack);
  if (rest) spawn(player.dimension, rest, player.location);
}
/** Takes n items from the selected slot if it still holds `id`; creative players keep theirs. */
export function takeHeld(player, id, n = 1) {
  const c = inventoryOf(player), i = player.selectedSlotIndex, s = c.getItem(i);
  if (!s || s.typeId !== id || s.amount < n) return false;
  if (isCreative(player)) return true;
  if (s.amount === n) c.setItem(i, undefined);
  else { s.amount -= n; c.setItem(i, s); }
  return true;
}
/** Swaps one held item (a bucket) for another. */
export function exchangeHeld(player, id, result) {
  const creative = isCreative(player);
  if (!takeHeld(player, id)) return false;
  if (!creative) {
    const c = inventoryOf(player), i = player.selectedSlotIndex;
    if (!c.getItem(i)) c.setItem(i, new ItemStack(result, 1));
    else give(player, new ItemStack(result, 1));
  }
  return true;
}

// ------------------------------------------------------------------ text
export const tr = (key, ...args) => ({ translate: "text.modern_industrialization." + key, ...(args.length ? { with: { rawtext: args.map((a) => (typeof a === "object" ? a : { text: String(a) })) } } : {}) });
export const text = (s) => ({ text: String(s) });
export const join = (...parts) => ({ rawtext: parts.map((p) => (typeof p === "object" ? p : { text: String(p) })) });
export const fluidName = (id) => (id === "minecraft:water" ? { translate: "tile.water.name" } : id === "minecraft:lava" ? { translate: "tile.lava.name" } : id ? { translate: `tile.${id}.name` } : tr("Empty"));
const names = new Map();
export function itemName(id) {
  if (!id) return tr("Empty");
  let k = names.get(id);
  if (!k) {
    try { k = new ItemStack(id, 1).localizationKey; } catch { k = id; }
    names.set(id, k);
  }
  return { translate: k };
}
const UNITS = ["", "k", "M", "G", "T", "P", "E"];
export function num(v) {
  if (v < 10000) return String(Math.floor(v));
  let u = 0;
  while (v >= 1000 && u < UNITS.length - 1) { v /= 1000; u++; }
  return (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + UNITS[u];
}
/** Inside, the mod counts in the units of the Java recipes (EU). Players and other add-ons see BE: Java gives 10 units of its shared energy for 1 EU. */
export const BE = 10;
export const energy = (eu) => num(eu * BE);
export function bar(value, max, width = 20) {
  const n = max > 0 ? Math.max(0, Math.min(width, Math.round((value / max) * width))) : 0;
  return "§a" + "|".repeat(n) + "§8" + "|".repeat(width - n) + "§r";
}
export const actionBar = (player, message) => { try { player.onScreenDisplay.setActionBar(message); } catch { /* player left */ } };

// Items that only draw the machine screens (ui/screen.js): hidden ones, and real ones with this last lore line.
export const UI = NS + "ui_", SHOWN = "§m§i§r";
export const isShown = (stack) => stack.typeId.startsWith(UI) || stack.getLore().includes(SHOWN);
