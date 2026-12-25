// Several players at once: the same block in the same tick, random actions with every item counted, leaving, dimensions.
import { world } from "@minecraft/server";
import { CustomForm } from "@minecraft/server-ui";
import { test, wait, stack, count, full } from "./kit.js";
import { NS } from "../core/util.js";
import { instAt } from "../core/world.js";
import { open, machineForm, pipeForm } from "../ui/forms.js";
import { multiblockForm } from "../ui/multiblock.js";
import { hammer, hammerRecipes } from "../ui/gear.js";
import { done } from "../player/progress.js";
import { pilotOf, make } from "../player/gear.js";

const inv = (p) => p.getComponent("minecraft:inventory").container;
const buttons = [];
{ const { button } = CustomForm.prototype; CustomForm.prototype.button = function (l, act, o) { buttons.push([JSON.stringify(l?.getData ? l.getData() : l), act]); return button.call(this, l, act, o); }; }
/** Opens a screen and returns the button whose text contains the key. */
function button(openIt, key) { buttons.length = 0; openIt(); const b = buttons.find((x) => x[0].includes(key)); if (!b) throw new Error(`no button ${key}`); return b[1]; }
/** All players click the same spot in one tick. */
async function together(t, players, pos, face, at = { x: 0.5, y: 0.5, z: 0.5 }) {
  await wait(8);
  for (const p of players) p.lookAtLocation({ x: t.o.x + pos[0] + at.x, y: t.o.y + pos[1] + at.y, z: t.o.z + pos[2] + at.z });
  await wait(2);
  for (const p of players) p.useItemInSlotOnBlock(p.selectedSlotIndex, t.at(...pos), face, at);
  for (const p of players) p.stopInteracting();
  await wait(4);
}
/** An item in the plot, on the ground or carried. */
const total = (t, players, id, r = 6) => (Object.entries(t.drops(3, 0, 3, r)).find(([k]) => full(k) === full(id))?.[1] ?? 0) + players.reduce((n, p) => n + count(p, id), 0);
const crew = async (t, n, item, sneak = false) => {
  const l = [];
  for (let i = 0; i < n; i++) { const p = t.player(1 + 2 * i, 0, 5); l.push(p); }
  await wait(5);
  for (const p of l) { if (item) p.setItem(stack(item), 0, true); p.isSneaking = sneak; }
  return l;
};

test("two wrenches on one tank, barrel, pipe and shared pipe block give each thing once", async (t) => {
  const ps = await crew(t, 2, "wrench", true);
  const k = t.put(3, 0, 3, "bronze_tank"); k.put("minecraft:water", 3000);
  await together(t, ps, [3, 0, 3], "South");
  t.eq([t.block(3, 0, 3).isAir, total(t, ps, "bronze_tank")], [true, 1], "one tank");
  const b = t.put(3, 0, 3, "bronze_barrel"); b.put("minecraft:dirt", 500);
  await together(t, ps, [3, 0, 3], "South");
  t.eq(total(t, ps, "bronze_barrel"), 1, "one barrel");
  t.put(3, 0, 3, "item_pipe");
  await together(t, ps, [3, 0, 3], "South");
  t.eq([t.block(3, 0, 3).isAir, total(t, ps, "item_pipe")], [true, 1], "one pipe");
  const h = t.put(3, 0, 3, "copper_cable"); h.add("fluid_pipe");
  await wait(2);
  await together(t, ps, [3, 0, 3], "South", { x: 5 / 16, y: 5 / 16, z: 6 / 16 });
  t.eq([total(t, ps, "copper_cable"), total(t, ps, "fluid_pipe"), t.block(3, 0, 3).isAir], [1, 1, true], "two clicks take two pipes, each once");
});

test("barrel emptied and taken down in the same tick", async (t) => {
  const [a, b] = await crew(t, 2, "wrench", true), k = t.put(3, 0, 3, "bronze_barrel");
  k.put("minecraft:dirt", 500); b.isSneaking = false; b.setItem(stack("minecraft:dirt", 10), 0, true);
  await together(t, [a, b], [3, 0, 3], "South");
  const inside = () => { let n = 0; const look = (s) => { if (s?.typeId === NS + "bronze_barrel") n += JSON.parse(s.getComponent("minecraft:block_dynamic_properties").get("s") ?? "{}").a ?? 0; }; for (const p of [a, b]) for (let i = 0; i < 36; i++) look(inv(p).getItem(i)); for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(3, 0, 3), maxDistance: 6 })) look(e.getComponent("minecraft:item").itemStack); return n; };
  t.eq([total(t, [a, b], "bronze_barrel"), inside() + total(t, [a, b], "minecraft:dirt")], [1, 510], "wrench first");
  for (const p of [a, b]) for (let i = 0; i < 36; i++) inv(p).setItem(i, undefined);
  for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(3, 0, 3), maxDistance: 6 })) e.remove();
  const k2 = t.put(3, 0, 3, "bronze_barrel"); k2.put("minecraft:dirt", 500); a.setItem(stack("wrench"), 0, true);
  await together(t, [b, a], [3, 0, 3], "South");
  t.eq([total(t, [a, b], "bronze_barrel"), inside() + total(t, [a, b], "minecraft:dirt")], [1, 500], "hand first");
});

test("two players press the same screen button", async (t) => {
  const [a, b] = await crew(t, 2), m = t.put(3, 0, 3, "electric_macerator");
  m.install("upgrade", NS + "turbo_upgrade", 4);
  const x = [a, b].map((p) => button(() => machineForm(p, m), "turbo_upgrade"));
  x[0](); x[1](); await wait(3);
  t.eq([total(t, [a, b], "turbo_upgrade"), m.upgrade], [4, null], "upgrades once");
  const h = t.put(3, 0, 2, "item_pipe"); await wait(2); const n = h.nodes[0]; n.connect(3); h.connectionsChanged(); n.conns[3].u = [NS + "motor", 5];
  const y = [a, b].map((p) => button(() => pipeForm(p, h, n, 3), `${NS}motor`));
  y[0](); y[1](); await wait(3);
  t.eq([total(t, [a, b], "motor"), n.conns[3].u], [5, null], "motors once");
});

test("upgrading, filling and hammering at the same time use up exactly what they give", async (t) => {
  const ps = await crew(t, 3, "steel_upgrade"), m = t.put(3, 0, 3, "bronze_compressor");
  await together(t, ps, [3, 0, 3], "South");
  t.eq([t.inst(3, 0, 3).id, total(t, ps, "steel_upgrade")], [NS + "steel_compressor", 2], "one upgrade used");
  const k = t.put(3, 0, 3, "bronze_tank"); k.put("minecraft:water", 2000);
  for (const p of ps) p.setItem(stack("minecraft:bucket"), 0, true);
  await together(t, ps, [3, 0, 3], "South");
  t.eq([total(t, ps, "minecraft:water_bucket"), total(t, ps, "minecraft:bucket"), k.amount], [2, 1, 0], "two buckets of water for three players");
  for (const p of ps) inv(p).addItem(stack("bronze_double_ingot", 1));
  const id = NS + "bronze_double_ingot", r = hammerRecipes(id, false).find((q) => q[4] === NS + "bronze_bolt");
  t.eq(ps.map((p) => hammer(p, id, r, 5)), [1, 1, 1], "each uses their own material");
  void m;
});

test("six players move items through machines, barrels, chests and pipes: nothing is lost or doubled", async (t) => {
  const D = "minecraft:cobbled_deepslate", ps = await crew(t, 6), box = t.put(3, 0, 1, "configurable_chest"), barrel = t.put(5, 0, 1, "iron_barrel");
  t.set(4, 0, 1, "item_pipe"); t.set(7, 0, 1, "minecraft:chest"); t.set(6, 0, 1, "item_pipe"); t.set(3, 1, 1, "minecraft:hopper");
  await wait(3);
  const link = (x, from, to) => { const h = t.inst(x, 0, 1), n = h.nodes[0]; n.connect(from); n.connect(to); n.conns[from].m = 2; n.conns[from].u = [NS + "large_motor", 4]; n.conns[from].w = n.conns[to].w = false; n.net.ends = null; h.connectionsChanged(); };
  link(4, 4, 5); link(6, 4, 5);
  for (const p of ps) inv(p).setItem(0, stack(D, 64));
  const chest = t.box(7, 0, 1), cont = t.box(3, 0, 1), hop = t.box(3, 1, 1), R = (n) => Math.floor(Math.random() * n);
  const all = () => { let n = barrel.amount + total(t, ps, D, 12); for (const c of [chest, cont, hop]) for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s?.typeId === D) n += s.amount; } return n; };
  t.eq(all(), 384, "start");
  const move = (from, to, i) => { const s = from.getItem(i); if (!s) return; const rest = to.addItem(s); from.setItem(i, rest); };
  let ops = 0;
  for (let k = 0; k < 300; k++) {
    for (const p of ps) {
      const c = inv(p), pick = () => { for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === D) return i; return -1; };
      const act = R(7), i = pick();
      if (act < 2 && i >= 0) move(c, cont, i);
      else if (act === 2) move(cont, c, R(cont.size));
      else if (act === 3) move(chest, c, R(chest.size));
      else if (act === 4 && i >= 0) move(c, hop, i);
      else if (act === 5 && i >= 0) { p.selectedSlotIndex = Math.min(i, 8); p.useItemInSlotOnBlock(Math.min(i, 8), t.at(5, 0, 1), "South", { x: 0.5, y: 0.5, z: 1 }); p.stopInteracting(); }
      else continue;
      ops++;
    }
    await wait(1);
    if (k % 20 === 0) t.eq(all(), 384, `tick ${k}`);
  }
  await wait(10);
  t.eq(all(), 384, "end"); t.ok(ops > 300, `${ops} actions`);
  for (const p of ps) for (let i = 0; i < 9; i++) if (inv(p).getItem(i)?.typeId === D) move(inv(p), cont, i);
  const far = () => { let n = barrel.amount * 1000; for (let i = 0; i < chest.size; i++) n += chest.getItem(i)?.amount ?? 0; return n; }, had = far(); let moved = false;
  for (let k = 0; k < 200 && !moved; k++) { await wait(1); moved = far() !== had; }
  t.ok(moved, "the pipes still work"); t.eq(all(), 384, "still all there");
  void box;
});

test("players that leave: container and screens let go, the others go on", async (t) => {
  const [a, b] = await crew(t, 2, "minecraft:stick"), m = t.put(3, 0, 3, "electric_macerator");
  await together(t, [a, b], [3, 0, 3], "South");
  t.eq(m.viewers.size, 2, "both have the container open");
  machineForm(b, m); const id = b.id;
  b.disconnect(); await wait(10);
  t.eq([m.viewers.size, open.has(id)], [1, false], "gone from machine and screens");
  t.box(3, 0, 3).setItem(0, stack("minecraft:gravel", 4)); m.eu = 3000;
  for (let k = 0; k < 300 && !m.counts[1]; k++) { m.eu = 3000; await wait(1); }
  t.ok(m.counts[1] > 0, "the machine works on for the other player");
  const c = await t.player(8, 0, 5); await wait(5); t.set(6, 0, 3, "minecraft:stone"); void c;
});

test("advancements belong to the player who placed the controller; flight states are separate", async (t) => {
  const [a, b] = await crew(t, 2), c = t.put(6, 1, 6, "vacuum_freezer"); c.owner = a.id; await wait(3);
  const before = done(b).size, had = done(a).size;
  multiblockForm(a, c); multiblockForm(b, c); buttons.length = 0;
  for (const x of c.missing(Infinity)) t.dim.getBlock(x).setType(x.want[0]); c.touchShape();
  for (let k = 0; k < 60 && !c.matched; k++) await wait(1);
  await wait(3); t.eq([c.matched, done(a).size - had, done(b).size - before], [true, 1, 0], "only the owner");
  a.getComponent("minecraft:equippable").setEquipment("Chest", make(NS + "gravichestplate", { e: 1e6, on: 1 })); await wait(12);
  t.eq([pilotOf(a)?.k, pilotOf(b)], ["gravi", undefined], "flight");
});

test("the same coordinates in the Nether are another place", async (t) => {
  const nether = world.getDimension("nether"), at = t.at(3, 0, 3);
  await world.tickingAreaManager.createTickingArea("n", { dimension: nether, from: at, to: at });
  const m = t.put(3, 0, 3, "bronze_tank"); m.put("minecraft:water", 1000);
  nether.getBlock(at).setType(NS + "bronze_tank"); const n = instAt(nether.getBlock(at)); n.put("minecraft:lava", 2000);
  await wait(30);
  t.eq([m.res, m.amount, n.res, n.amount, m === n], ["minecraft:water", 1000, "minecraft:lava", 2000, false], "separate contents");
  nether.getBlock(at).setType("minecraft:air"); await wait(3); t.eq([instAt(t.block(3, 0, 3)) === m, m.gone, m.amount], [true, false, 1000], "one goes, the other stays");
  const p = t.player(3, 0, 5); await wait(5); machineForm(p, t.put(6, 0, 3, "electric_macerator")); const s = open.get(p.id);
  p.teleport(at, { dimension: nether }); await wait(2); t.eq(s.update(), false, "the screen closes when the player changes dimension");
});
