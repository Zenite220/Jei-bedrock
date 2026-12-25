// Ore generation in a normally generated world.
import { BlockVolume, world } from "@minecraft/server";
import { test, wait, log } from "./kit.js";
import { NS } from "../core/util.js";

const SIZE = 144, AT = 1008, HIGH = 160;
test("fresh chunks hold every ore, in stone and deepslate, at the heights of the Java mod", async (t) => {
  const dim = world.getDimension("overworld"), n = {}, top = {}, low = {};
  const names = ["antimony", "bauxite", "lead", "lignite_coal", "monazite", "nickel", "salt", "tin", "tungsten", "uranium"], ids = names.flatMap((o) => [`${NS}${o}_ore`, `${NS}deepslate_${o}_ore`]);
  await world.tickingAreaManager.createTickingArea("far", { dimension: dim, from: { x: AT, y: 0, z: AT }, to: { x: AT + SIZE - 1, y: 0, z: AT + SIZE - 1 } });
  await wait(60);
  for (let x = AT; x < AT + SIZE; x += 16) for (let z = AT; z < AT + SIZE; z += 16) {
    for (let y = -64; y < HIGH; y += 32) {
      for (const p of dim.getBlocks(new BlockVolume({ x, y, z }, { x: x + 15, y: y + 31, z: z + 15 }), { includeTypes: ids }, true).getBlockLocationIterator()) {
        const id = dim.getBlock(p).typeId;
        n[id] = (n[id] ?? 0) + 1; top[id] = Math.max(top[id] ?? -64, p.y); low[id] = Math.min(low[id] ?? 999, p.y);
      }
    }
    await wait(1);
  }
  const chunks = (SIZE / 16) ** 2;
  log("ok ores per chunk", JSON.stringify(Object.fromEntries(ids.map((k) => [k.replace(NS, ""), [+((n[k] ?? 0) / chunks).toFixed(2), low[k], top[k]]]))));
  for (const id of ids) t.ok(n[id] > 0, `no ${id}`);
  for (const [o, max] of [["bauxite", 32], ["monazite", 24], ["tungsten", 20], ["uranium", 16], ["lead", 64], ["tin", 64]]) for (const d of ["", "deepslate_"]) t.ok(top[`${NS}${d}${o}_ore`] <= max + 6, `${d}${o} at ${top[`${NS}${d}${o}_ore`]}`);
});
