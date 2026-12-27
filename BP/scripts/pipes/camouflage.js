// Pipes disguised as another block (CamouflageHelper, ConfigCardItem). The real block stands in the world, so it looks, sounds
// and lights exactly as it should; the pipe goes on working behind it, see `covers` in core/world.js.
import { BlockPermutation, system, world } from "@minecraft/server";
import { FULL_BLOCKS, SEE_THROUGH } from "../data/camouflage.js";
import { NS, tr, join, itemName, spawn, isCreative, heldItem, inventoryOf, actionBar } from "../core/util.js";
import { covers, coverKey, setCover, instAt, heartbeat, discard, isManaged, managedAt } from "../core/world.js";
import { fetchItems } from "../ui/forms.js";
import { isWire, followWire } from "../compat/ae2.js";

const FULL = new Set(FULL_BLOCKS), CLEAR = new Set(SEE_THROUGH);
const plain = (id) => (id.startsWith("minecraft:") ? id.slice(10) : id);
/** The cable of another add-on that stands for an ME wire leaves the pipes beside it visible, see compat/ae2.js. */
export const seeThrough = (cover) => CLEAR.has(plain(cover.n)) || isWire(cover.n);
export const coverable = (block) => FULL.has(plain(block.typeId)) && !managedAt(block);
/** What a block looks like. Leaves are kept from decaying, as a disguised pipe never does. */
export function coverOf(block) {
  const s = block.permutation.getAllStates();
  if ("persistent_bit" in s) s.persistent_bit = true;
  return { n: block.typeId, s };
}
const stackOf = (cover) => BlockPermutation.resolve(cover.n, cover.s).getItemStack(1);
const nameOf = (cover) => itemName(stackOf(cover)?.typeId ?? cover.n);
const equal = (a, b) => a.n === b.n && JSON.stringify(a.s) === JSON.stringify(b.s);
const sound = (host, id) => { try { host.dim.playSound(id, host.pos); } catch { /* no listener */ } };

/** Remembers a block on the configuration card in the hand. */
export function pickCover(player, cover) {
  const slot = player.selectedSlotIndex, card = heldItem(player);
  if (card?.typeId !== NS + "config_card" || !stackOf(cover)) return;
  card.setDynamicProperty("mi:config", JSON.stringify({ k: "camo", ...cover }));
  card.setLore([join("§r§7", tr("ConfigCardConfiguredCamouflage", nameOf(cover)))]);
  inventoryOf(player).setItem(slot, card);
  actionBar(player, tr("ConfigCardSetCamouflage", nameOf(cover)));
}
/** PipeBlockEntity.tryApplyCamouflage: takes one of the block from the player. */
export function applyCover(player, host, cover) {
  if (host.gone || host.wire || (host.cover && equal(host.cover, cover))) return;
  const other = host.cover?.n !== cover.n, item = stackOf(cover);
  if (!item) return;
  if (other && !isCreative(player) && !fetchItems(player, item.typeId, 1)) { actionBar(player, join("§c", tr("ConfigCardNoCamouflageInInventory", nameOf(cover)))); return; }
  if (other && host.cover) spawn(host.dim, stackOf(host.cover), host.pos);
  host.dress(cover);
  sound(host, "use.stone");
}
export function stripCover(host) {
  if (!host.cover) return;
  spawn(host.dim, stackOf(host.cover), host.pos);
  host.dress(undefined);
  sound(host, "dig.stone");
}
/** A player takes the whole block down: the pipes and the block in front of them drop. */
export function breakCovered(player, block) {
  const host = instAt(block);
  if (!host?.cover) return;
  if (!isCreative(player)) spawn(host.dim, stackOf(host.cover), host.pos);
  discard(host, player);
  block.setType("minecraft:air");
  sound(host, "dig.stone");
}

/** The covering block changed without a player's hand: grass died, copper turned green, an enderman or a piston took it. */
function follow(host, block) {
  if (host.wire) { followWire(host, block); return; }
  if (block.typeId === "minecraft:moving_block") return;
  if (FULL.has(plain(block.typeId))) setCover(host, coverOf(block));
  else if (block.isAir || block.isLiquid) host.dress(undefined);
  else discard(host, undefined, true);
}
let round = covers.keys();
/** Visits every hidden pipe about once a second, in place of the block tick it does not have. */
export function startCamouflage() {
  system.runInterval(() => {
    for (let n = Math.ceil(covers.size / 20); n > 0; n--) {
      let next = round.next();
      if (next.done) { round = covers.keys(); next = round.next(); if (next.done) return; }
      const [dimId, at] = next.value.split("|"), [x, y, z] = at.split(",").map(Number);
      try {
        const block = world.getDimension(dimId).getBlock({ x, y, z });
        if (!block) continue;
        heartbeat(block);
        const host = instAt(block);
        if (!host?.cover) continue;
        host.neighbourChanged();
        if (host.cover.n !== block.typeId) follow(host, block);
      } catch (e) { if (!/unloaded|LocationInUnloadedChunk|OutOfWorld/i.test(`${e?.name} ${e}`)) console.error(`[MI] camouflage at ${next.value}: ${e}\n${e?.stack ?? ""}`); }
    }
  }, 1);
  world.afterEvents.blockExplode.subscribe(({ block, dimension }) => {
    if (covers.has(coverKey(dimension.id, block.x, block.y, block.z)) && !isManaged(block.typeId)) { const h = instAt(block); if (h.wire) followWire(h, block); else discard(h, undefined, true); }
  });
}
