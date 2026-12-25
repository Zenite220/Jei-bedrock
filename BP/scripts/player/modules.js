// The redstone control module remembers whether it wants a high or a low signal. Bedrock allows no custom data on
// stackable items, so the setting is a lore line that is read back.
import { ItemStack } from "@minecraft/server";
import { NS, tr, join, maxStack, heldItem, inventoryOf } from "../core/util.js";

export const REDSTONE_MODULE = NS + "redstone_control_module";
const lore = (low) => [join("§r§7", tr("RedstoneControlModuleMachineRequires", tr(low ? "SignalLow" : "SignalHigh")))];
export const wantsLow = (stack) => stack.getRawLore().some((l) => JSON.stringify(l).includes("SignalLow"));

export function moduleStack(id, n, low = false) {
  const l = [];
  for (const max = maxStack(id); n > 0; n -= max) {
    const s = new ItemStack(id, Math.min(max, n));
    if (low) s.setLore(lore(true));
    l.push(s);
  }
  return l;
}
/** RedstoneControlModuleItem.use: the whole stack in hand switches. */
export function toggleModule(player) {
  const s = heldItem(player);
  if (s?.typeId !== REDSTONE_MODULE) return;
  const low = !wantsLow(s);
  s.setLore(low ? lore(true) : []);
  inventoryOf(player).setItem(player.selectedSlotIndex, s);
  player.onScreenDisplay.setActionBar(tr("RedstoneControlModuleMachineRequires", tr(low ? "SignalLow" : "SignalHigh")));
}
