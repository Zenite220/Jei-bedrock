// Helpers for suites that build multiblocks.
import { wait } from "./kit.js";
import { toWorld } from "../machines/multiblock.js";
import { build } from "../ui/multiblock.js";

export const DIRS = ["", "", "north", "south", "west", "east"];
/** Controller at (12, 2, 6) of the plot, its shape and hatches: {"x,y,z": hatch id} in shape coordinates. */
export async function make(t, id, hatches = {}, { shape = 0, facing = 2, at = [12, 2, 6] } = {}) {
  const c = t.put(...at, id, { "minecraft:cardinal_direction": DIRS[facing] });
  if (shape) c.setShape(shape);
  build(c);
  const h = {};
  for (const [k, kind] of Object.entries(hatches)) {
    const w = toWorld(facing, ...k.split(",").map(Number));
    h[k] = t.put(at[0] + w[0], at[1] + w[1], at[2] + w[2], kind);
  }
  c.touchShape();
  await wait(2);
  t.ok(c.matched, `${id} shape ${shape} did not match: ${JSON.stringify(c.missing(3).map((m) => [m.x - c.x, m.y - c.y, m.z - c.z, m.want[0]]))}`);
  return [c, ...Object.keys(hatches).map((k) => h[k])];
}
export const fill = (h, f, a = h.tankCap(0)) => { Object.assign(h.fluids[0], { f, a }); h.fluidChanged(); };
