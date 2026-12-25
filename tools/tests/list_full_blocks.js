// Not a test: prints every vanilla block that fills its whole cube and has no inventory. Run by hand after a game update,
// then `python3 tools/tests/save_full_blocks.py` stores the list in data/full_blocks.json, which build_bp.py reads.
import { test, wait } from "./kit.js";
import { BlockTypes } from "@minecraft/server";
test("list full blocks", async (t) => {
  const o = t.at(6, 4, 6), K = ["x", "y", "z"], SIDES = [0, 1], UV = [0.02, 0.98], found = [];
  const fills = (id) => {
    for (let a = 0; a < 3; a++) for (const side of SIDES) for (const u of UV) for (const w of UV) {
      const p = {}, d = { x: 0, y: 0, z: 0 };
      p[K[a]] = o[K[a]] + (side ? 1.5 : -0.5);
      d[K[a]] = side ? -1 : 1;
      p[K[(a + 1) % 3]] = o[K[(a + 1) % 3]] + u;
      p[K[(a + 2) % 3]] = o[K[(a + 2) % 3]] + w;
      const h = t.dim.getBlockFromRay(p, d, { maxDistance: 1.4, includePassableBlocks: true });
      if (h?.block.typeId !== id) return false;
      const at = h.faceLocation[K[a]] % 1;
      if (Math.min(at, 1 - at) > 0.002) return false;
    }
    return true;
  };
  let n = 0;
  for (const { id } of BlockTypes.getAll()) {
    if (!id.startsWith("minecraft:") || /water|lava|air$|portal|fire$|command_block|structure|jigsaw|moving_block|shulker|piston/.test(id)) continue;
    if (++n % 25 === 0) await wait(1);
    const b = t.dim.getBlock(o);
    b.setType(id);
    if (b.typeId === id && !b.getComponent("minecraft:inventory") && b.getItemStack(1) && fills(id)) found.push(id.slice(10));
  }
  t.dim.getBlock(o).setType("minecraft:air");
  for (let i = 0; i < found.length; i += 30) console.warn(`FULL ${found.slice(i, i + 30).join(" ")};`);
  t.ok(found.length > 500, `only ${found.length} of ${n} blocks`);
});
