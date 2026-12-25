// Load test: 200 running machines on cables, 600 cables and pipes. Times are for the main loop, per tick.
import { test, wait, stack, log } from "./kit.js";
import { liveCount, stats } from "../core/world.js";
import { recipeBook } from "../machines/crafter.js";

test("200 running machines and 600 pipes stay within a tick", async (t) => {
  for (let x = 0; x < 100; x += 16) for (let z = 0; z < 40; z += 16) void t.dim.getBlock(t.at(x, 0, z));
  const r = recipeBook("macerator").all.find((q) => q[1] === 2 && q[4].length === 1 && typeof q[3][0][0] === "string");
  const ms = [];
  for (let row = 0; row < 10; row++) {
    const z = row * 4;
    for (let x = 0; x < 20; x++) {
      const m = t.put(x, 0, z, "electric_macerator");
      t.box(x, 0, z).setItem(0, stack(r[3][0][0], 64));
      m.eu = 3200;
      ms.push(m);
      t.set(x, 0, z + 1, "copper_cable"); t.set(x, 0, z + 2, "item_pipe"); t.set(x, 1, z + 2, "fluid_pipe");
      t.inst(x, 0, z + 1).nodes[0].connect(2);
      if (x % 5 === 0) t.set(x, 1, z, "minecraft:chest");
    }
    t.put(20, 0, z + 1, "creative_storage_unit"); t.inst(19, 0, z + 1).nodes[0].connect(5);
    t.put(20, 1, z + 2, "creative_tank"); t.put(-1, 1, z + 2, "steel_tank");
    await wait(1);
  }
  await wait(60);
  const a = { ...stats };
  stats.worst = 0;
  await wait(200);
  const avg = (stats.ms - a.ms) / (stats.ticks - a.ticks);
  log("INFO", `${liveCount()} live blocks, ${ms.filter((m) => m.active).length} machines running, ${avg.toFixed(2)} ms per tick, worst ${stats.worst} ms`);
  t.eq(ms.filter((m) => m.active).length, 200, "all machines run");
  t.ok(avg < 15, "average " + avg);
});
