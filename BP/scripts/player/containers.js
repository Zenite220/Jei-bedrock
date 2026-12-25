// Items that hold fluid, as Java's IFluidHandlerItem: buckets, tanks, diesel tools and the jetpack, and the trash can.
import { ItemStack } from "@minecraft/server";
import { STORAGE } from "../data/machines.js";
import { GEAR } from "../data/gear.js";
import { FLUID_EU } from "../machines/heat.js";
import { NS, short } from "../core/util.js";
import { Tank } from "../storage/storage.js";
import { baseOf, make, read } from "./gear.js";
import { fluidInBucket, bucketOf } from "../ui/forms.js";

const BUCKET = "minecraft:bucket";
const lone = (stack) => { if (stack.amount === 1) return stack; const s = stack.clone(); s.amount = 1; return s; };
/**
 * One item of the stack as a fluid container, or undefined:
 * { fluid, amount, drain(max) -> [mB, item left], fill(fluid, max) -> [mB, item left] }. Nothing changes until the caller uses the item.
 */
export function containerOf(stack) {
  const id = stack.typeId, held = fluidInBucket(id);
  if (id === NS + "trash_can") return { fluid: "", amount: 0, drain: () => [0], fill: (_f, max) => [max, lone(stack)] };
  if (held || id === BUCKET) {
    return {
      fluid: held ?? "", amount: held ? 1000 : 0,
      drain: (max) => (held && max >= 1000 ? [1000, new ItemStack(BUCKET, 1)] : [0]),
      fill: (f, max) => { const b = held ? undefined : bucketOf(f); return b && max >= 1000 ? [1000, new ItemStack(b, 1)] : [0]; },
    };
  }
  if (id.startsWith(NS) && STORAGE[short(id)]?.k === "tank") {
    const t = new Tank({ typeId: id, dimension: undefined, x: 0, y: 0, z: 0 }), raw = stack.getComponent("minecraft:block_dynamic_properties")?.get("s");
    if (typeof raw === "string") t.deserialize(JSON.parse(raw));
    return {
      fluid: t.isEmpty() ? "" : t.res, amount: t.d.cr ? Infinity : t.amount,
      drain: (max) => { const n = t.pull(t.res, max, false); return [n, t.toStack()]; },
      fill: (f, max) => { const n = t.put(f, max, false); return [n, t.toStack()]; },
    };
  }
  const base = baseOf(id), d = GEAR[base];
  if (!d?.mb) return undefined;
  const o = read(stack);
  return {
    fluid: o.a ? o.f : "", amount: o.a ?? 0,
    drain: (max) => { const n = Math.min(max, o.a ?? 0); if (n) { o.a -= n; if (!o.a) { delete o.a; delete o.f; } } return [n, make(base, o, stack)]; },
    fill: (f, max) => { const n = FLUID_EU[f] && (!o.a || o.f === f) ? Math.min(max, d.mb - (o.a ?? 0)) : 0; if (n) { o.f = f; o.a = (o.a ?? 0) + n; } return [n, make(base, o, stack)]; },
  };
}
