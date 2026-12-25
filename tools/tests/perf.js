// Load test: 200 running machines on cables, 600 cables and pipes. Times are for the main loop, per tick.
import { test, wait, stack, log } from "./kit.js";
import { liveCount, stats } from "../core/world.js";
import { drawMarks } from "../player/marks.js";
import { recipeBook } from "../machines/crafter.js";

test("200 running machines and 600 pipes stay within a tick", async (t) => {
  for (let x = -16; x < 100; x += 16) for (let z = 0; z < 40; z += 16) void t.dim.getBlock(t.at(x, 0, z));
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
    t.put(20, 0, z + 1, "creative_storage_unit");
    t.put(20, 1, z + 2, "creative_tank"); t.put(-1, 1, z + 2, "steel_tank");
    await wait(1);
    t.ok(t.inst(19, 0, z + 1).nodes[0].connect(5), "row on power");
  }
  await wait(60);
  const a = { ...stats };
  stats.worst = 0;
  await wait(200);
  const avg = (stats.ms - a.ms) / (stats.ticks - a.ticks);
  log("INFO", `${liveCount()} live blocks, ${ms.filter((m) => m.active).length} machines running, ${avg.toFixed(2)} ms per tick, worst ${stats.worst} ms`);
  t.eq(ms.filter((m) => m.active).length, 200, "all machines run");
  t.ok(avg < 15, "average " + avg);

  // the same place with half of the pipes disguised, a comparator at every tank, and a player with a wrench in the middle
  for (let row = 0; row < 10; row++) {
    for (let x = 0; x < 20; x++) t.inst(x, 0, row * 4 + (x % 2 ? 1 : 2)).dress({ n: "minecraft:stone", s: {} });
    t.set(-2, 1, row * 4 + 2, "minecraft:unpowered_comparator", { "minecraft:cardinal_direction": "east" });
  }

  const p = t.player(10, 1, 19, "Creative");
  p.setItem(stack("modern_industrialization:wrench"), 0, true);
  await wait(60);

  const b = { ...stats };
  let marks = 0;
  for (let i = 0; i < 10; i++) { const s = Date.now(); drawMarks(); marks += Date.now() - s; await wait(20); }
  const more = (stats.ms - b.ms) / (stats.ticks - b.ticks);
  log("INFO", `200 disguised pipes, 10 comparators: ${more.toFixed(2)} ms per tick; pipe marks for a player with a wrench: ${(marks / 10).toFixed(1)} ms once per second`);
  t.eq(ms.filter((m) => m.active).length, 200, "all machines still run");
  t.ok(more < 15 && marks / 10 < 15, "still fast");
});
