// Tester 5: the modules of a machine that is broken while its screen is open, many times and at different ticks.
import { test, wait, stack, count, layout, openMachine } from "./kit.js";
import { hostAt, hostFor } from "../ui/host.js";
import { isShown } from "../core/util.js";
const NS = "modern_industrialization:";
layout.W = 24; layout.COLS = 4;
const modes = { "one player": {}, "two players": { two: 1 }, "two players, one leaves": { two: 1, leave: 1 }, "two players, the first leaves": { two: 1, first: 1 }, "one player, who leaves": { first: 1 }, "two players, setblock destroy, one leaves": { two: 1, leave: 1, cmd: 1 } };
for (const [name, o] of Object.entries(modes)) for (const real of [true, false]) test(`${name}, ${real ? "opened by a click" : "opened by the script"}`, async (t) => {
  const bad = [];
  for (let k = 0; k < 4; k++) {
    const m = t.put(5, 0, 5, "assembler"), p = t.player(5, 0, 7), q = o.two && t.player(7, 0, 7);
    await wait(2); m.install("upgrade", NS + "basic_upgrade", 3); m.install("casing", NS + "advanced_machine_hull", 1); m.setSlot(0, "minecraft:diamond", 30); await wait(3);
    if (real) await openMachine(p, m); else hostFor(m, p).opened(p);
    await wait(1); if (q) hostFor(m, q).opened(q); m.screen.jei.all(); await wait(2 + (k % 8));
    const removed = m.removed, seen = []; m.removed = function (...a) { seen.push(`removed: home ${!!m.home} valid ${m.cont?.isValid} screen ${!!m.screen} viewers ${m.viewers.size} upgrade ${m.upgrade} slot ${m.cont?.isValid && m.home && m.cont.getItem(13)?.typeId}`); return removed.apply(m, a); };
    if (o.leave) q.disconnect(); if (o.first) p.disconnect();
    if (o.cmd) t.dim.runCommand(`setblock ${t.at(5, 0, 5).x} 100 ${t.at(5, 0, 5).z} air destroy`); else m.block.setType("minecraft:air");
    await wait(8); const n = {};
    for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(5, 0, 5), maxDistance: 10 })) { const s = e.getComponent("minecraft:item").itemStack; n[s.typeId] = (n[s.typeId] ?? 0) + s.amount; if (isShown(s)) n.pic = 1; e.remove(); }
    for (const i of ["minecraft:diamond", NS + "basic_upgrade", NS + "advanced_machine_hull"]) for (const x of [p, q]) if (x?.isValid) n[i] = (n[i] ?? 0) + count(x, i);
    const got = [n["minecraft:diamond"], n[NS + "basic_upgrade"], n[NS + "advanced_machine_hull"], n.pic].join(); if (got !== "30,3,1,") bad.push(`${k}: ${got} ${seen}`);
    for (const x of [p, q]) if (x?.isValid) x.disconnect(); t.players.length = 0; await wait(2);
  }
  t.eq(bad, [], `${bad.length} of 16`);
});
test("the only player leaves with a recipe open, at every moment of a second", async (t) => {
  const bad = [], errors = []; const m = t.put(5, 0, 5, "assembler"); m.setSlot(0, "minecraft:diamond", 30); m.install("upgrade", NS + "basic_upgrade", 3);
  for (let k = 0; k < 60; k++) {
    const p = t.player(5, 0, 7); await wait(1); hostFor(m, p).opened(p); m.screen.jei.all(); await wait(2 + (k % 21));
    const s = m.screen, poll = s.poll; s.poll = function () { try { poll.call(s); } catch (e) { errors.push(`${k}: ${e} ${e.stack}`); throw e; } };
    p.disconnect(); t.players.length = 0; await wait(6);
    if (m.counts[0] !== 30 || m.home || m.upgrade?.[1] !== 3) bad.push(k);
  }
  console.warn("PROBE INFO errors " + errors.length + " " + (errors[0] ?? "").replaceAll("\n", " < ")); t.eq(bad, [], "items");
});
void stack; void hostAt;
