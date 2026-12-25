// Numbers kept on stackable items. Bedrock allows custom data only on items that do not stack, so the value is a
// lore line (the same line Java shows as a tooltip) and is read back from there.
import { tr, join } from "./util.js";

const grouped = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ",");
/** The number written by writeRemaining, or undefined for a fresh item. */
export function readRemaining(stack) {
  for (const l of stack.getRawLore()) {
    const s = JSON.stringify(l), m = s.includes("RemAbsorption") && /"text":"([\d,]+)"/.exec(s);      // the engine reorders the keys
    if (m) return Number(m[1].replaceAll(",", ""));
  }
  return undefined;
}
export function writeRemaining(stack, value, max) {
  stack.setLore(value >= max ? [] : [join("§r§7", tr("RemAbsorption", grouped(value), grouped(max))), `§r§7${((100 * value) / max).toFixed(1)} %`]);
  return stack;
}
