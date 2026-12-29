// Helper entities that draw what a block model cannot: tank contents and bundled pipes.
import { NS } from "./util.js";

const at = (inst) => ({ x: inst.x + 0.5, y: inst.y, z: inst.z + 0.5 });
const find = (inst, type) => inst.dim.getEntities({ type: NS + type, location: at(inst), maxDistance: 0.4 });

/** Makes sure exactly one entity with these properties stands in the block. */
export function showEntity(inst, type, properties) {
  const l = find(inst, type);
  for (let i = 1; i < l.length; i++) l[i].remove();
  const e = l[0] ?? inst.dim.spawnEntity(NS + type, at(inst));
  for (const [k, v] of Object.entries(properties)) { const now = e.getProperty(k); if (now !== undefined && now !== v) e.setProperty(k, v); }      // undefined: on its way out with its chunk
  return e;
}
export function hideEntity(inst, type) {
  try { for (const e of find(inst, type)) e.remove(); } catch { /* the chunk is unloading */ }
}
