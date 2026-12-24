// Who may use a router with a Security Upgrade. Filling the upgrade's player list is part of Phase 3.
import { EquipmentSlot } from "@minecraft/server";
import { NS } from "./common.js";

/** On a Security Upgrade: JSON { "owner": {"id", "name"}, "trusted": [{"id", "name"}] } */
export const SECURITY = `${NS}:security`;

/** @returns {Set<string>|undefined} player IDs, or undefined when everyone may use the router */
export function permittedPlayers(upgrades) {
  const ids = new Set();
  for (const item of upgrades) {
    if (item.typeId !== `${NS}:security_upgrade`) continue;
    const { owner, trusted = [] } = JSON.parse(item.getDynamicProperty(SECURITY) ?? "{}");
    for (const p of owner ? [owner, ...trusted] : trusted) ids.add(p.id);
  }
  return ids.size ? ids : undefined;
}

export function mayUse(router, player) {
  if (!router.permitted || router.permitted.has(player.id)) return true;
  const equipment = player.getComponent("minecraft:equippable");
  return [EquipmentSlot.Mainhand, EquipmentSlot.Offhand].some((slot) => equipment?.getEquipment(slot)?.typeId === `${NS}:override_card`);
}
