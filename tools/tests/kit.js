// Small test kit: every test gets its own plot and all tests run at the same time.
import { ItemStack, system, world } from "@minecraft/server";
import { spawnSimulatedPlayer } from "@minecraft/server-gametest";
import { instAt, clock } from "../core/world.js";
import { NS } from "../core/util.js";

let open, hosts;                                       // not there in the older releases that upgrade_bds.py starts with
system.run(() => { import("../ui/panel.js").then((m) => { open = m.open; }, () => {}); import("../ui/host.js").then((m) => { hosts = m; }, () => {}); });

const tests = [];
/** Plot size and plots per row; suites with large structures change them. */
export const layout = { W: 16, COLS: 8 };
export const test = (name, fn) => tests.push([name, fn]);
export const wait = (n) => system.waitTicks(n);
export const log = (...a) => console.warn("PROBE " + a.join(" "));
export const full = (id) => (id.includes(":") ? id : NS + id);
let names = 0;

export class Plot {
  constructor(dim, x, z) { this.dim = dim; this.o = { x, y: 100, z }; this.players = []; this.checks = 0; }
  at(x, y, z) { return { x: this.o.x + x, y: this.o.y + y, z: this.o.z + z }; }
  block(x, y, z) { return this.dim.getBlock(this.at(x, y, z)); }
  set(x, y, z, id, states) {
    const b = this.block(x, y, z);
    b.setType(full(id));
    if (states) { let p = b.permutation; for (const [k, v] of Object.entries(states)) p = p.withState(k, v); b.setPermutation(p); }
    return b;
  }
  inst(x, y, z) { return instAt(this.block(x, y, z)); }
  /** Places a block and returns its instance. */
  put(x, y, z, id, states) { this.set(x, y, z, id, states); const i = this.inst(x, y, z); i.readStates?.(); return i; }
  box(x, y, z) { return this.block(x, y, z).getComponent("minecraft:inventory").container; }
  player(x, y, z, mode = "Survival") {
    const p = spawnSimulatedPlayer({ dimension: this.dim, ...this.at(x + 0.5, y, z + 0.5) }, "T" + names++, mode);
    this.players.push(p);
    return p;
  }
  drops(x, y, z, r = 3) {
    const n = {};
    const c = this.at(x + 0.5, y + 0.5, z + 0.5);
    for (const e of this.dim.getEntities({ type: "minecraft:item", location: c, maxDistance: r })) { const s = e.getComponent("minecraft:item").itemStack; const k = s.typeId.replace(NS, ""); n[k] = (n[k] ?? 0) + s.amount; }
    return n;
  }
  ok(v, what) { this.checks++; if (!v) throw new Error(what); }
  eq(got, want, what) { this.checks++; if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`); }
  near(got, want, tol, what) { this.checks++; if (Math.abs(got - want) > tol) throw new Error(`${what}: got ${got}, wanted ${want} ± ${tol}`); }
}
export const stack = (id, n = 1) => new ItemStack(full(id), n);
export const held = (p) => p.getComponent("minecraft:inventory").container.getItem(p.selectedSlotIndex);
export const count = (p, id) => { const c = p.getComponent("minecraft:inventory").container; let n = 0; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s?.typeId === full(id)) n += s.amount; } return n; };
/** A message as text, translations as <key>. */
export const flat = (o) => (o === undefined ? "" : typeof o === "string" ? o : o.rawtext ? o.rawtext.map(flat).join("") : o.text ?? `<${o.translate}${o.with ? ":" + (o.with.rawtext ?? o.with).map(flat).join(",") : ""}>`);
/**
 * The form a player looks at. A simulated player has no client, so the engine withdraws a form after two ticks; the script side is
 * driven by hand here. press() needs the form just shown and gives the one that follows.
 */
export function formOf(p) {
  const s = open.get(p.id);
  if (!s) throw new Error("no form is open");
  const find = (text) => (typeof text === "number" ? text : s.rows.findIndex((r) => flat(r[0]).includes(text)));
  return { s, kind: s.kind, title: flat(s.title), texts: s.rows.map((r) => flat(r[0])), icons: s.rows.map((r) => r[1]), has: (text) => find(text) >= 0,
    press(text) { const i = find(text); if (!s.rows[i]?.[2] || s.rows[i][0] === "") throw new Error(`no row ${text} in ${s.kind}: ${s.rows.map((r) => flat(r[0])).join(" | ").slice(0, 600)}`); s.press(i); return open.get(p.id) ? formOf(p) : undefined; } };
}
/** Right click on a block face; `at` is the clicked point inside the block. */
export async function click(p, plot, pos, face, at = { x: 0.5, y: 0.5, z: 0.5 }) {
  await wait(7);
  p.lookAtLocation({ x: plot.o.x + pos[0] + at.x, y: plot.o.y + pos[1] + at.y, z: plot.o.z + pos[2] + at.z });
  await wait(2);
  const r = held(p) ? p.useItemInSlotOnBlock(p.selectedSlotIndex, plot.at(...pos), face, at) : p.interactWithBlock(plot.at(...pos), face);
  p.stopInteracting();
  await wait(2);
  return r;
}

/** Opens the screen of a machine as a player does: look at it, and use the entity that appears over it. */
export async function openMachine(p, m) {
  if (!hosts) { p.lookAtBlock(m.block.location); await wait(2); p.interactWithBlock(m.block.location, "South"); await wait(4); p.stopInteracting(); return; }
  p.lookAtBlock(m.block.location);
  for (let i = 0; i < 20 && !hosts.hostAt(m); i++) await wait(1);
  const h = hosts.hostAt(m);
  if (!h) throw new Error("no entity over " + m.id);
  await wait(3);
  p.interactWithEntity(h.entity);
  await wait(3);
  p.stopInteracting();
}
/** The same without the engine, so that one player can do it more than once. */
export const view = async (p, m) => { hosts.hostFor(m, p).opened(p); await wait(2); };
export const shut = async (m) => { hosts.closeScreen(m); await wait(2); };
/** The container the items of a machine lie in just now. */
export const live = (m) => new Proxy({}, { get: (_, k) => { const v = m.cont[k]; return typeof v === "function" ? v.bind(m.cont) : v; } });

export async function run(filter) {
  const dim = world.getDimension("overworld");
  const { W, COLS } = layout;
  const list = tests.filter(([n]) => !filter || n.match(filter));
  await world.tickingAreaManager.createTickingArea("t", { dimension: dim, from: { x: 0, y: 0, z: 0 }, to: { x: COLS * W - 1, y: 0, z: Math.max(3, Math.ceil(list.length / COLS)) * W - 1 } });
  world.gameRules.doMobSpawning = false;
  world.gameRules.doDayLightCycle = false;
  let bad = 0, checks = 0;
  await Promise.all(list.map(async ([name, fn], i) => {
    const plot = new Plot(dim, (i % COLS) * W + 2, Math.floor(i / COLS) * W + 2);
    try {
      for (let x = -1; x < W - 3; x++) for (let z = -1; z < W - 3; z++) plot.set(x, -1, z, "minecraft:stone");
      await fn(plot);
      log("ok  ", name, `(${plot.checks} checks)`);
    } catch (e) { bad++; log("FAIL", name, "-", e, (e?.stack ?? "").split("\n").slice(0, 3).join(" < ")); }
    checks += plot.checks;
    for (const p of plot.players) if (p.isValid) p.disconnect();
  }));
  log(`RESULT ${list.length - bad} of ${list.length} tests passed, ${checks} checks, ${clock.t} ticks`);
  return bad;
}
export function start() { world.afterEvents.worldLoad.subscribe(async () => { await run(); log("END"); }); }
