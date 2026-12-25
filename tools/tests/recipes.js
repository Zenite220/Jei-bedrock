import { test, wait, stack } from "./kit.js";
import { maxStack } from "../core/util.js";
import { recipeBook } from "../machines/crafter.js";

test("every recipe type starts in its machine and gives the right items", async (t) => {
  const MACHINE = { assembler: "assembler", centrifuge: "centrifuge", chemical_reactor: "chemical_reactor", compressor: "electric_compressor", cutting_machine: "electric_cutting_machine", distillery: "distillery",
    electrolyzer: "electrolyzer", furnace: "electric_furnace", mixer: "electric_mixer", packer: "electric_packer", polarizer: "polarizer", unpacker: "electric_unpacker", wiremill: "electric_wiremill" };
  const bad = [];
  const jobs = Object.entries(MACHINE).flatMap(([type, id]) => {
    const all = recipeBook(type).all.filter((r) => r[4].concat(r[6], r[3], r[5]).every((o) => o[2] === undefined) && r[4].every((o) => o[3] === undefined));
    const some = [...new Set(Array.from({ length: 13 }, (_, i) => all[Math.round((i * (all.length - 1)) / 12)]))];
    return some.map((r) => [type, id, r]);
  });
  await Promise.all(jobs.map(async ([type, id, r], i) => {
    const x = i % 13, z = Math.floor(i / 13), m = t.put(x, 0, z, id), box = m.cont;   // the distillery has tanks only
    m.upgrade = ["modern_industrialization:quantum_upgrade", 1];
    try {
      // several recipes share inputs; players pick one by locking the outputs, so the test does too
      for (let k = m.d.ni; k < m.n; k++) m.lockItem(k, r[4][k - m.d.ni]?.[0] ?? "");
      for (let k = m.d.nf; k < m.fluids.length; k++) m.lockFluid(k, r[6][k - m.d.nf]?.[0] ?? "");
      let s = 0;
      for (const [ids, n] of r[3]) { const item = typeof ids === "string" ? ids : ids[0], max = maxStack(item); for (let left = n; left > 0; left -= max) box.setItem(s++, stack(item, Math.min(max, left))); }
      r[5].forEach(([f, a], k) => { Object.assign(m.fluids[k], { f, a }); });
      m.scan();
      const need = r[1] * r[2];
      for (let k = 0; k < 150 && !m.crafter.finished; k++) { m.eu = m.capacity(); if (m.crafter.recipe) m.crafter.eff = m.crafter.maxEff; await wait(1); }
      const got = {}, want = {};
      for (let k = m.d.ni; k < m.n; k++) if (m.counts[k]) got[m.types[k]] = (got[m.types[k]] ?? 0) + m.counts[k];
      for (let k = m.d.nf; k < m.fluids.length; k++) if (m.fluids[k].a) got[m.fluids[k].f] = m.fluids[k].a;
      for (const [o, n] of r[4].concat(r[6])) want[o] = (want[o] ?? 0) + n;
      const key = (o) => JSON.stringify(Object.entries(o).sort());
      if (key(got) !== key(want)) bad.push(`${type}/${r[0]}: ${JSON.stringify(got)} instead of ${JSON.stringify(want)} (${m.crafter.used}/${need})`);
      else t.checks++;
    } catch (e) { bad.push(`${type}/${r[0]}: ${e}`); }
  }));
  t.eq(bad, [], "wrong results");
});

