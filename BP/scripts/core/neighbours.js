// What a block sees on each side, cached until the neighbour changes (or 40 ticks at most).
import { NS, DX, DY, DZ, OPP } from "./util.js";
import { clock, instAt, managedAt } from "./world.js";
import { vanillaHandler } from "./items.js";
import { machineAt } from "../compat/mekanism.js";

/** The trash can accepts everything. */
export const TRASH = {
  items: { sink: true },
  energy: { can: () => true, ins: true, ext: false, receive: (max) => max, extract: () => 0 },
  fluids: { fill: (_f, max) => max, drain: () => 0, peek: () => "" },
};

/** -> null (nothing or not loaded) | {inst} | {trash} | {machine, block} (another add-on) | {container, typeId, block} */
export function neighbour(inst, d) {
  if (clock.t < inst.nbT[d]) {
    const n = inst.nb[d];
    if (!n || (n.inst ? n.inst.live && !n.inst.gone : n.block.isValid && !(n.machine && !n.machine.entity.isValid))) return n;
  }
  let b;
  try { b = inst.dim.getBlock({ x: inst.x + DX[d], y: inst.y + DY[d], z: inst.z + DZ[d] }); } catch { b = undefined; }
  let n = null, again = 40;
  if (b) {
    const id = b.typeId;
    if (id === NS + "trash_can") n = { trash: true, block: b };
    else if (managedAt(b)) {
      const other = instAt(b);
      if (other?.live) n = { inst: other, block: b };
    }
    else if (!b.isAir) {
      const container = b.getComponent("minecraft:inventory")?.container, machine = container ? undefined : machineAt(b);
      if (container) n = { container, typeId: id, block: b };
      else if (machine) n = { machine, block: b };
      else if (machine === null) again = 10;
    }
  }
  inst.nb[d] = n;
  inst.nbT[d] = clock.t + again;
  return n;
}

export function itemHandler(inst, d) {
  const n = neighbour(inst, d);
  if (!n) return null;
  if (n.inst) return n.inst.itemHandler?.(OPP[d]) ?? null;
  if (n.trash) return TRASH.items;
  if (n.machine) return n.machine.items?.c.isValid ? n.machine.items : null;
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
  return n.inst ? n.inst.energyHandler?.(OPP[d]) ?? null : n.trash ? TRASH.energy : n.machine?.energy ?? null;
}
