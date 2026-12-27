// Tester 3: many pipes that appear in one tick (/fill, /clone, structures, builders of other add-ons).
import { test, wait, log, layout } from "./kit.js";
layout.W = 125; layout.COLS = 1;
test("fill and clone", async (t) => {
  const { x, z } = t.o, P = "modern_industrialization:", run = (c) => t.dim.runCommand(c);
  for (let r = 0; r < 4; r++) { run(`fill ${x} 100 ${z + r} ${x + 49} 100 ${z + r} ${P}item_pipe`); await wait(2); }
  await wait(40); const a = t.inst(0, 0, 0).nodes[0]; log("INFO built slowly", a.net.nodes.size);
  run(`clone ${x} 100 ${z} ${x + 49} 100 ${z + 3} ${x} 110 ${z}`); await wait(45); const c = t.inst(0, 10, 0).nodes[0]; log("INFO cloned", c.net?.nodes.size, "other net", c.net !== a.net);
  run(`structure save z3 ${x} 100 ${z} ${x + 49} 100 ${z + 3} memory`); run(`structure load z3 ${x} 120 ${z}`); await wait(45); const s = t.inst(0, 20, 0).nodes[0]; log("INFO structure", s.net?.nodes.size);
  run(`fill ${x} 100 ${z} ${x + 49} 100 ${z + 3} air`); await wait(10); log("INFO 200 removed at once", t.block(5, 0, 1).typeId);
  for (const n of [70, 80, 90, 100, 110, 120]) { log("INFO before line of", n); run(`fill ${x} 130 ${z + n} ${x + n - 1} 130 ${z + n} ${P}item_pipe`); await wait(5); log("INFO ok", n, t.inst(0, 30, n).nodes[0].net.nodes.size); }
  t.ok(true, "");
});
