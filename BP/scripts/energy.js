// Bedrock has no Forge Energy. A router's energy is a number kept by the script, and this file is how it moves:
// to and from an energy item in the buffer, and to and from other add-ons through script events.
import { system, world } from "@minecraft/server";
import { NS, blockAt, isRouter } from "./common.js";
import { routerAt } from "./registry.js";

/** Other packs' items take part by having this tag and a durability component: one point holds 100 FE. */
export const TAG_ENERGY_ITEM = `${NS}:energy_item`;
const FE_PER_POINT = 100;

export function isEnergyItem(item) {
  return (item?.hasTag(TAG_ENERGY_ITEM) ?? false) && item.amount === 1 && item.hasComponent("minecraft:durability");
}

/** Java: maybeDoEnergyTransfer, for an item in the buffer. Runs once per tick. */
export function transferWithItem(router, container) {
  if (router.energyCapacity === 0 || router.energyDirection === "none" || !router.redstoneAllows()) return;
  const item = container.getItem(0);
  if (!isEnergyItem(item)) return;
  const durability = item.getComponent("minecraft:durability");
  // Whole points only: what does not fill a point waits in the router.
  const points = router.energyDirection === "from_router"
    ? Math.min(durability.damage, Math.floor(Math.min(router.energy, router.energyRate) / FE_PER_POINT))
    : -Math.min(durability.maxDurability - durability.damage, Math.floor(router.receiveEnergy(router.energyRate, true) / FE_PER_POINT));
  if (points === 0) return;
  durability.damage -= points;
  container.setItem(0, item);
  if (points > 0) router.extractEnergy(points * FE_PER_POINT);
  else router.receiveEnergy(-points * FE_PER_POINT);
}

/**
 * Energy interface for other add-ons.
 * Send the script event `modularrouters:energy` with JSON:
 *   { "op": "insert" | "extract" | "query", "dimension": "overworld", "x": 0, "y": 64, "z": 0,
 *     "amount": 100, "simulate": false, "reply": "myaddon:energy", "id": 1 }
 * The answer goes to the `reply` event: { "id": 1, "ok": true, "moved": 100, "energy": 5000, "capacity": 50000 }
 */
export function registerEnergyEvents() {
  system.afterEvents.scriptEventReceive.subscribe((event) => {
    if (event.id !== `${NS}:energy`) return;
    let request;
    let answer = { ok: false, moved: 0, energy: 0, capacity: 0 };
    try {
      request = JSON.parse(event.message);
      const block = blockAt(world.getDimension(request.dimension ?? "overworld"), request);
      const router = isRouter(block?.typeId) ? routerAt(block) : undefined;
      if (router) {
        const amount = Math.max(0, Math.floor(Number(request.amount) || 0));
        const moved = request.op === "insert" ? router.receiveEnergy(amount, request.simulate === true)
          : request.op === "extract" ? router.extractEnergy(amount, request.simulate === true) : 0;
        answer = { ok: true, moved, energy: router.energy, capacity: router.energyCapacity };
      }
    } catch (e) {
      console.warn(`[Modular Routers] bad ${NS}:energy event: ${e}`);
    }
    if (typeof request?.reply === "string") system.sendScriptEvent(request.reply, JSON.stringify({ id: request.id, ...answer }));
  }, { namespaces: [NS] });
}
