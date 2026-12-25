// What a block sees on each side, cached until the neighbour changes (or 40 ticks at most).
import { NS, DX, DY, DZ, OPP } from "./util.js";
import { clock, instAt, managedAt } from "./world.js";
import { vanillaHandler } from "./items.js";

/** The trash can accepts everything. */
export const TRASH = {
  items: { sink: true },
  energy: { can: () => true, ins: true, ext: false, receive: (max) => max, extract: () => 0 },
  fluids: { fill: (_f, max) => max, drain: () => 0, peek: () => "" },
};

/** -> null (nothing or not loaded) | {inst} | {trash} | {container, typeId, block} */
export function neighbour(inst, d) {
  if (clock.t < inst.nbT[d]) {
    const n = inst.nb[d];
    if (!n || (n.inst ? n.inst.live && !n.inst.gone : n.block.isValid)) return n;
  }
  let b;
  try { b = inst.dim.getBlock({ x: inst.x + DX[d], y: inst.y + DY[d], z: inst.z + DZ[d] }); } catch { b = undefined; }
  let n = null;
  if (b) {
    const id = b.typeId;
    if (id === NS + "trash_can") n = { trash: true, block: b };
    else if (managedAt(b)) {
      const other = instAt(b);
      if (other?.live) n = { inst: other, block: b };
    }
    else if (!b.isAir) {
      const container = b.getComponent("minecraft:inventory")?.container;
      if (container) n = { container, typeId: id, block: b };
    }
  }
  inst.nb[d] = n;
  inst.nbT[d] = clock.t + 40;
  return n;
}

export function itemHandler(inst, d) {
  const n = neighbour(inst, d);
  if (!n) return null;
  if (n.inst) return n.inst.itemHandler?.(OPP[d]) ?? null;
  if (n.trash) return TRASH.items;
  if (!n.container.isValid) { inst.nbT[d] = 0; return null; }
  return (n.h ??= vanillaHandler(n.typeId, n.container, OPP[d]));
}
export function fluidHandler(inst, d) {
  const n = neighbour(inst, d);
  if (!n) return null;
  return n.inst ? n.inst.fluidHandler?.(OPP[d]) ?? null : n.trash ? TRASH.fluids : null;
}
export function energyHandler(inst, d) {
  const n = neighbour(inst, d);
  if (!n) return null;
  return n.inst ? n.inst.energyHandler?.(OPP[d]) ?? null : n.trash ? TRASH.energy : null;
}
