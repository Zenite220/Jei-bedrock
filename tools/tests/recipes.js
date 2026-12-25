import { test, wait, stack } from "./kit.js";
import { maxStack, NS } from "../core/util.js";
import { recipeBook, Crafter } from "../machines/crafter.js";
import { RECIPES } from "../data/recipes.js";

const MACHINE = { assembler: "assembler", centrifuge: "centrifuge", chemical_reactor: "chemical_reactor", compressor: "electric_compressor", cutting_machine: "electric_cutting_machine", distillery: "distillery",
  electrolyzer: "electrolyzer", furnace: "electric_furnace", macerator: "electric_macerator", mixer: "electric_mixer", packer: "electric_packer", polarizer: "polarizer", unpacker: "electric_unpacker", wiremill: "electric_wiremill" };
const PER_TYPE = 11;
const key = (o) => JSON.stringify(Object.entries(o).filter(([, n]) => n).sort());
const sum = (list) => { const o = {}; for (const [id, n] of list) o[id] = (o[id] ?? 0) + n; return o; };

/** Runs one recipe in machine m; returns what went wrong. `free`: a multiblock recipe on a stand-in machine without limits. */
async function once(t, m, r, free) {
  const { ni, nf } = m.d, box = m.cont;                                // the distillery has tanks only
  if (r[3].length > ni || r[5].length > nf || r[4].length > m.n - ni || r[6].length > m.fluids.length - nf) return "does not fit";
  // several recipes share inputs; players pick one by locking the outputs, so the test does too
  for (let k = ni; k < m.n; k++) m.lockItem(k, r[4][k - ni]?.[0] ?? "");
  for (let k = nf; k < m.fluids.length; k++) m.lockFluid(k, r[6][k - nf]?.[0] ?? "");
  let s = 0;
  for (const [ids, n] of r[3]) { const item = typeof ids === "string" ? ids : ids[0], max = maxStack(item); for (let left = n; left > 0; left -= max) box.setItem(s++, stack(item, Math.min(max, left))); }
  if (s > ni) return "does not fit";
  r[5].forEach(([f, a], k) => { Object.assign(m.fluids[k], { f, a }); });
  m.scan();
  const c = m.crafter;
  for (let k = 0; k < 400 && !c.finished; k++) {
    if (!free) m.eu = m.capacity();
    if (c.recipe) { if (c.recipe !== r) return `ran ${c.recipe[0]}`; c.eff = c.maxEff; }
    await wait(1);
  }
  if (!c.finished) return `not finished, ${c.used} of ${r[1] * r[2]} EU`;
  m.scan();
  const items = [], tanks = [], left = [];
  for (let k = 0; k < m.n; k++) if (m.counts[k]) (k < ni ? left : items).push([m.types[k], m.counts[k]]);
  for (let k = 0; k < m.fluids.length; k++) if (m.fluids[k].a) (k < nf ? left : tanks).push([m.fluids[k].f, m.fluids[k].a]);
  const got = sum(items.concat(tanks)), out = r[4].concat(r[6]), sure = sum(out.filter((o) => (o[2] ?? 1) >= 1)), most = sum(out);
  for (const id of new Set(Object.keys(got).concat(Object.keys(most)))) if ((got[id] ?? 0) < (sure[id] ?? 0) || (got[id] ?? 0) > (most[id] ?? 0)) return `${JSON.stringify(got)} instead of ${JSON.stringify(sure)}..${JSON.stringify(most)}`;
  const used = r[3].concat(r[5]).filter((i) => i[2] === undefined);
  if (used.length === r[3].length + r[5].length && left.length) return `inputs left: ${key(sum(left))}`;
  return "";
}
/** Same recipe on a machine made of plain lists: 60 item slots and 20 tanks. */
function wide(r) {
  const ni = 30, n = 60, nf = 10, types = Array(n).fill(""), counts = Array(n).fill(0), h = { fluidChanged() {} }, fluids = Array.from({ length: 20 }, () => ({ f: "", a: 0, h }));
  const v = { d: { type: "none" }, ni, n, nf, types, counts, fluids, changes: 1, phase: 0, baseEu: () => 2 ** 40, maxRecipeEu: () => 2 ** 40, running: () => true, consume: (x) => x, scan: () => false, save() {}, clearReserved() {}, reserve() {}, reserveTank() {},
    allows: () => true, capOf: (i, max) => max, tankCap: () => 2 ** 40, flagsOf: () => 0, fluidFlags: () => 0, playerLock() {}, playerFluidLock() {}, recipeLock() {}, fluidLockOf() {}, setSlot(i, id, k) { types[i] = k ? id : ""; counts[i] = k; }, setSlotWithData(i, id, k) { this.setSlot(i, id, k); } };
  let s = 0;
  for (const [ids, k] of r[3]) { const id = typeof ids === "string" ? ids : ids[0], max = maxStack(id); for (let left = k; left > 0; left -= max) v.setSlot(s++, id, Math.min(max, left)); }
  r[5].forEach(([f, a], k) => Object.assign(fluids[k], { f, a }));
  const c = new Crafter(v); c.book = { byItem: new Map(), fluidOnly: [r], byId: new Map(), all: [r] };
  for (let k = 0; k < 2000 && !c.finished; k++) c.tick();
  if (!c.finished) return `not finished, ${c.used}`;
  const list = (from, to) => types.map((id, i) => [id, counts[i]]).slice(from, to).filter((x) => x[1]), tank = (from, to) => fluids.slice(from, to).filter((x) => x.a).map((x) => [x.f, x.a]);
  const got = sum(list(ni).concat(tank(nf))), out = r[4].concat(r[6]), most = sum(out), sure = sum(out.filter((o) => (o[2] ?? 1) >= 1));
  for (const id of new Set(Object.keys(got).concat(Object.keys(most)))) if ((got[id] ?? 0) < (sure[id] ?? 0) || (got[id] ?? 0) > most[id]) return `${JSON.stringify(got)} instead of ${JSON.stringify(sure)}..${JSON.stringify(most)}`;
  const sureIn = r[3].concat(r[5]).every((x) => x[2] === undefined), left = list(0, ni).concat(tank(0, nf));
  return sureIn && left.length ? `inputs left: ${key(sum(left))}` : "";
}
function clear(m) {
  for (let k = 0; k < m.n; k++) { m.cont?.setItem(k); m.lockItem(k, undefined); }
  for (let k = 0; k < m.fluids.length; k++) { m.lockFluid(k, undefined); m.fluids[k].f = ""; m.fluids[k].a = 0; }
  m.clearReserved(); m.scan();
  Object.assign(m.crafter, { recipe: null, used: 0, eff: 0, finished: false, seen: -1, wait: 0 });
}
const run = (what, jobs, make, n, free) => test(what, async (t) => {
  const bad = [];
  let next = 0;
  await Promise.all(Array.from({ length: n }, async (_, i) => {
    let m, type;
    for (;;) {
      const j = jobs.length && next < jobs.length ? jobs[next++] : null;
      if (!j) return;
      if (type !== j[0]) { m = make(t, i, j[0]); type = j[0]; await wait(1); }
      clear(m);
      let e;
      try { e = await once(t, m, j[1], free); } catch (x) { e = `${x} ${x.stack}`; }
      if (e === "does not fit" && free) { e = wide(j[1]); }
      if (e) bad.push(`${j[0]}/${j[1][0]}: ${e}`); else t.checks++;
    }
  }));
  t.eq([bad.length, bad.slice(0, 12)], [0, []], "wrong results");
});
const up = (m) => { m.upgrade = [NS + "quantum_upgrade", 1]; if (m.d.cas) m.casing = 4; return m; };
for (const [type, id] of Object.entries(MACHINE)) run(`every ${type} recipe`, recipeBook(type).all.map((r) => [type, r]), (t, i) => up(t.put(i % 12, 0, Math.floor(i / 12), id)), PER_TYPE * Math.max(1, Math.ceil(recipeBook(type).all.length / 90)), false);
// multiblock recipes run through the same crafter on a stand-in block without limits; the few with more slots run on plain lists instead of a container
run("every multiblock recipe", Object.keys(RECIPES).filter((k) => !MACHINE[k]).flatMap((k) => RECIPES[k].map((r) => [k, r])), (t, i, type) => {
  const m = t.put(i % 12, 0, Math.floor(i / 12), "chemical_reactor");
  Object.assign(m, { consume: (n) => n, maxRecipeEu: () => 2 ** 40, tankCap: () => 2 ** 40 });
  m.crafter.book = recipeBook(type);
  return m;
}, 24, true);
