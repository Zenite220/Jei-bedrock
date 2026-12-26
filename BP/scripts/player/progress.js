// Advancements, saved per player, and the guidebook given on the first spawn. Bedrock packs cannot add achievements,
// so the tree lives in the guidebook and a message announces progress as in Java.
import { ItemStack, world } from "@minecraft/server";
import { ADVANCEMENTS } from "../data/book.js";
import { NS, join, short, inventoryOf, give } from "../core/util.js";
import { MACHINES } from "../data/machines.js";
import { instAt } from "../core/world.js";
import { onOverlap } from "../machines/crafter.js";
import { onFormed } from "../machines/multiblock.js";

const PROP = "mi:adv", BOOK = "mi:book", GUIDE = NS + "guidebook";
export const advancementTitle = (id) => ({ translate: ADVANCEMENTS[id].t });
const byItem = new Map(), byMultiblock = new Map();
for (const [id, a] of Object.entries(ADVANCEMENTS)) {
  for (const i of a.items ?? []) byItem.set(i, [...(byItem.get(i) ?? []), id]);
  if (a.mb) byMultiblock.set(a.mb, [...(byMultiblock.get(a.mb) ?? []), id]);
}
const cache = new Map();
export function done(player) {
  let s = cache.get(player.id);
  if (!s) cache.set(player.id, (s = new Set(JSON.parse(player.getDynamicProperty(PROP) ?? "[]"))));
  return s;
}
export function grant(player, id) {
  if (!player.isValid) return false;                      // left in this very tick
  const s = done(player);
  if (s.has(id)) return false;
  s.add(id);
  player.setDynamicProperty(PROP, JSON.stringify([...s]));
  const a = ADVANCEMENTS[id];
  if (world.gameRules.announceAdvancements === false || !a.p) return true;
  world.sendMessage({ translate: "chat.type.achievement", with: { rawtext: [{ text: player.name }, join(a.f === "challenge" ? "§5" : "§a", "[", advancementTitle(id), "]§r")] } });
  player.playSound(a.f === "challenge" ? "random.toast" : "random.levelup", { volume: 0.5 });
  return true;
}
/** An item reached the player's inventory. */
export function award(player, itemId) { for (const id of byItem.get(itemId) ?? []) grant(player, id); }
/** Machines remember who placed them; that player gets the credit (PlacedByComponent). */
export function ownerOf(inst) { return inst.owner ? world.getAllPlayers().find((p) => p.id === inst.owner) : undefined; }
function welcome(player, initial) {
  if (!player.isValid) return;
  if (!initial) return;
  const first = !player.getDynamicProperty(BOOK);
  if (first) player.setDynamicProperty(BOOK, true);
  grant(player, "guidebook");
  if (first && !hasBook(player)) give(player, new ItemStack(GUIDE, 1));
}
const hasBook = (player) => { const c = inventoryOf(player); for (let i = 0; i < c.size; i++) { const s = c.getSlot(i); if (s.hasItem() && s.typeId === GUIDE) return true; } return false; };
export function registerProgress() {
  world.afterEvents.playerInventoryItemChange.subscribe(({ player, itemStack }) => { if (itemStack && byItem.has(itemStack.typeId)) award(player, itemStack.typeId); });
  world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
    if (initialSpawn) { welcome(player, true); return; }
    if (!world.gameRules.keepInventory && !hasBook(player)) give(player, new ItemStack(GUIDE, 1));      // respawnWithGuideBook
  });
  onFormed((c) => {
    const ids = byMultiblock.get(short(c.id));
    const player = ids && ownerOf(c);
    if (player) for (const id of ids) { const a = ADVANCEMENTS[id]; if (a.shape === undefined || a.shape === c.shape) grant(player, id); }
  });
  onOverlap((m) => { const player = ownerOf(m); if (player) grant(player, "matches_multiple_recipes"); });
  world.afterEvents.playerPlaceBlock.subscribe(({ player, block }) => {
    const d = MACHINES[short(block.typeId)];
    if (!d || !(d.type || d.act || d.k.startsWith("mb_"))) return;
    const inst = instAt(block);
    inst.owner = player.id;
    inst.dirty = true;
  });
  world.beforeEvents.playerLeave.subscribe(({ player }) => cache.delete(player.id));
}
