// Together with the Pipez add-on. Needs PIPEZ=/path/to/unpacked/addon.
import { isShown } from "../core/util.js";
import { ItemTypes, system, world } from "@minecraft/server";
import { test, wait, stack, layout, view, shut } from "./kit.js";
import { CRATE } from "../compat/pipez.js";
import { here } from "../compat/join.js";
import { upgradeToSteel } from "../player/upgrade.js";

layout.W = 14; layout.COLS = 4;
const NS = "modern_industrialization:", PZ = "pipez:", RAW = "minecraft:raw_iron", DUST = NS + "iron_dust";
const until = async (fn, ticks) => { for (let i = 0; i < ticks; i += 2) { if (fn()) return true; await wait(2); } return !!fn(); };
const inBox = (c, id) => { let n = 0; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s?.typeId === id && !isShown(s)) n += s.amount; } return n; };
const pipe = (t, x, y, z, kind = "item_pipe") => t.set(x, y, z, PZ + kind);
const arm = (t, x, y, z, side, v) => { const b = t.block(x, y, z); if (v !== undefined) b.setPermutation(b.permutation.withState(PZ + side, v)); return b.permutation.getState(PZ + side); };
/** Its own command for finding pipes, as a player gives it. */
const scan = (p) => p.runCommand("scriptevent pipez:scan");
const crates = (t, x, y, z) => t.dim.getEntities({ type: CRATE, location: t.at(x + 0.5, y, z + 0.5), maxDistance: 0.6 });
const all = (t, id) => { let n = 0; for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(5, 1, 5), maxDistance: 12 })) { const s = e.getComponent("minecraft:item").itemStack; if (s.typeId === id) n += s.amount; } return n; };

/** chest - pipe - macerator - pipe - chest; `tiers`: upgrade level of both pipes */
async function line(t, p, id = "electric_macerator") {
  t.set(0, 0, 1, "minecraft:chest"); pipe(t, 1, 0, 1); const m = t.put(2, 0, 1, id); pipe(t, 3, 0, 1); t.set(4, 0, 1, "minecraft:chest"); await wait(2); scan(p); await wait(4);
  t.eq([arm(t, 1, 0, 1, "w"), arm(t, 1, 0, 1, "e"), arm(t, 3, 0, 1, "w"), arm(t, 3, 0, 1, "e")], [1, 1, 1, 1], "joined");
  if (m.d.pz) t.ok(await until(() => m.boxed, 40), "with a crate");
  arm(t, 1, 0, 1, "w", 2); arm(t, 3, 0, 1, "w", 2); scan(p);
  return m;
}
test("it is there", async (t) => { await wait(1); t.ok(here.pipez && ItemTypes.get(PZ + "wrench"), "known"); });

test("raw iron in, dust out, nothing else, also when both pipes work in the same tick", async (t) => {
  const p = t.player(2, 0, 4), m = await line(t, p), from = t.box(0, 0, 1), to = t.box(4, 0, 1); from.setItem(0, stack(RAW, 64)); from.setItem(1, stack(RAW, 64));
  t.ok(await until(() => m.boxed, 40), "with a crate"); t.eq([m.block.typeId, m.id, crates(t, 2, 0, 1).length], [NS + "electric_macerator_with_pipe", NS + "electric_macerator", 1], "block");
  t.ok(await until(() => { m.eu = m.capacity(); return inBox(to, DUST) >= 6; }, 1200), `dust ${inBox(to, DUST)}, raw left ${inBox(from, RAW)}, in ${m.types} ${m.counts}`);
  t.eq(inBox(to, RAW), 0, "no raw iron came out");
});

test("a full machine makes the pipe wait", async (t) => {
  const p = t.player(2, 0, 4), m = await line(t, p), from = t.box(0, 0, 1), to = t.box(4, 0, 1); for (let i = 0; i < 9; i++) from.setItem(i, stack(RAW, 64));
  t.ok(await until(() => m.boxed, 40), "crate"); p.getComponent("minecraft:inventory").container.setItem(0, stack(PZ + "ultimate_upgrade", 2)); p.selectedSlotIndex = 0;
  for (const x of [1, 3]) { p.teleport(t.at(x + 0.5, 0, 3.5)); await wait(8); p.lookAtBlock(t.at(x, 0, 1)); await wait(2); p.useItemInSlotOnBlock(0, t.at(x, 0, 1), "West", { x: 0, y: 0.5, z: 0.5 }); await wait(3); }
  await wait(60); const total = () => inBox(from, RAW) + inBox(m.cont, RAW) + inBox(to, RAW); t.eq([total(), inBox(to, RAW)], [576, 0], "all there, none passed through"); console.warn("PROBE INFO upgrades left " + inBox(p.getComponent("minecraft:inventory").container, PZ + "ultimate_upgrade") + " raw in chest " + inBox(from, RAW) + " in machine " + inBox(m.cont, RAW));
  t.ok(inBox(from, RAW) >= 576 - 64 * 3, `the rest stays in the chest: ${inBox(from, RAW)}`); m.scan(); t.eq(m.counts[0], 64, "one stack in the slot");
});

test("the screen, while pipes work", async (t) => {
  const p = t.player(2, 0, 4), m = await line(t, p), from = t.box(0, 0, 1), to = t.box(4, 0, 1); from.setItem(0, stack(RAW, 40)); t.ok(await until(() => { m.scan(); return m.boxed && m.counts[0] > 0; }, 200), "crate");
  await view(p, m); await wait(4); t.ok(m.home, "open"); await wait(60); const sum = () => inBox(from, RAW) + inBox(m.cont, RAW) + (m.home ? inBox(m.home, RAW) : 0) + inBox(to, RAW) + inBox(p.getComponent("minecraft:inventory").container, RAW);
  t.eq(sum(), 40, "none lost while open"); t.eq([inBox(to, RAW), to.emptySlotsCount], [0, 27], "nothing of the screen goes into the pipes"); await shut(m); await wait(10); t.eq([!!m.home, sum(), m.boxed], [false, 40, true], "closed");
  t.eq(inBox(p.getComponent("minecraft:inventory").container, RAW), 0, "what waits for the machine is not handed out");
});

test("taking the pipes away, breaking the machine, killing the crate", async (t) => {
  const p = t.player(2, 0, 4), m = await line(t, p); m.cont.setItem(0, stack(RAW, 20)); t.ok(await until(() => m.boxed, 40), "crate"); m.scan(); t.eq(m.counts[0], 20, "contents came along");
  m.upgrade = [NS + "basic_upgrade", 3]; m.dirty = true; arm(t, 3, 0, 1, "w", 3);
  const [e] = crates(t, 2, 0, 1); e.runCommand("kill @s"); await wait(170); m.scan(); t.eq([crates(t, 2, 0, 1).length, m.counts[0], all(t, RAW) + inBox(p.getComponent("minecraft:inventory").container, RAW)], [1, 0, 20], "killed: the items fall out, and there is a new one"); t.dim.runCommand("kill @e[type=item]"); m.cont.setItem(0, stack(RAW, 20)); await wait(1);
  for (const x of [1, 3]) t.set(x, 0, 1, "minecraft:air"); t.ok(await until(() => !m.boxed, 120), "gone"); m.scan();
  t.eq([m.block.typeId, crates(t, 2, 0, 1).length, t.box(2, 0, 1).getItem(0)?.amount, m.counts[0], m.eu, m.upgrade[1]], [NS + "electric_macerator", 0, 20, 20, 0, 3], "the plain machine with everything");
  pipe(t, 1, 0, 1); scan(p); t.ok(await until(() => m.boxed, 60), "again"); t.eq(world.getLootTableManager().generateLootFromBlock(t.block(2, 0, 1), stack("minecraft:iron_pickaxe")).map((x) => x.typeId), [NS + "electric_macerator"], "loot"); m.scan(); const n = m.counts[0]; t.dim.runCommand(`setblock ${Object.values(t.at(2, 0, 1)).join(" ")} air destroy`); await wait(4);
  t.eq([all(t, RAW), m.gone ? 1 : 0, all(t, NS + "electric_macerator_with_pipe"), all(t, NS + "basic_upgrade"), crates(t, 2, 0, 1).length], [n, 1, 0, 3, 0], "broken: everything falls out once");
});

test("facing, casing and output stay; the steel upgrade works", async (t) => {
  const p = t.player(2, 0, 4), m = t.put(2, 0, 1, "bronze_macerator", { "minecraft:cardinal_direction": "west" }); m.cont.setItem(0, stack(RAW, 9)); pipe(t, 1, 0, 1); await wait(2); scan(p); t.ok(await until(() => m.boxed, 60), "crate");
  t.eq(m.block.permutation.getState("minecraft:cardinal_direction"), "west", "facing"); p.getComponent("minecraft:inventory").container.setItem(0, stack(NS + "steel_upgrade")); p.selectedSlotIndex = 0; t.ok(upgradeToSteel(p, m), "upgraded"); await wait(40);
  const s = t.inst(2, 0, 1); s.scan(); t.eq([s.id, s.counts[0], s.boxed, s.block.permutation.getState("minecraft:cardinal_direction"), all(t, RAW)], [NS + "steel_macerator", 9, true, "west", 0], "steel, with its items");
});

test("boiler fuel and input hatches are not drained", async (t) => {
  const p = t.player(2, 0, 4), b = t.put(2, 0, 1, "bronze_boiler"); b.cont.setItem(0, stack("minecraft:coal", 12)); pipe(t, 3, 0, 1); t.set(4, 0, 1, "minecraft:chest"); await wait(2); scan(p); await wait(4); arm(t, 3, 0, 1, "w", 2); b.nextSide = 0; await wait(3); scan(p);
  await wait(80); b.scan(); t.ok(!inBox(t.box(4, 0, 1), "minecraft:coal") && b.counts[0] >= 11, `coal stays: ${b.counts[0]}`);
});

test("barrels and this mod's pipes", async (t) => {
  const p = t.player(2, 0, 4), b = t.put(0, 0, 1, "bronze_barrel"); b.putStack(stack("minecraft:cobblestone"), 300, true); pipe(t, 1, 0, 1); const h = t.set(2, 0, 1, NS + "item_pipe") && t.inst(2, 0, 1); t.set(3, 0, 1, "minecraft:chest"); await wait(3);
  const n = h.nodes[0]; n.connect(4).m = 2; n.connect(5); for (const c of Object.values(n.conns)) c.w = false; h.connectionsChanged(); t.ok(await until(() => b.open && h.open, 60), "both have a container"); scan(p); await wait(3);
  t.eq([arm(t, 1, 0, 1, "w"), arm(t, 1, 0, 1, "e")], [1, 1], "joined"); arm(t, 1, 0, 1, "w", 2); scan(p); const c = t.box(3, 0, 1);
  t.ok(await until(() => inBox(c, "minecraft:cobblestone") >= 12, 400), `arrived ${inBox(c, "minecraft:cobblestone")}`); await wait(6); arm(t, 1, 0, 1, "w", 3); await wait(60); b.count(); t.eq(b.amount + inBox(c, "minecraft:cobblestone") + inBox(h.box, "minecraft:cobblestone") + all(t, "minecraft:cobblestone"), 300, "none lost");
  t.set(1, 0, 1, "minecraft:air"); t.ok(await until(() => !b.open && !h.open, 100), "plain again"); t.eq(b.id, NS + "bronze_barrel", "barrel");
});

test("energy through its pipes", async (t) => {
  const p = t.player(2, 0, 4), s = t.put(0, 0, 1, "lv_storage_unit"), m = t.put(3, 0, 1, "electric_macerator"); pipe(t, 1, 0, 1, "energy_pipe"); pipe(t, 2, 0, 1, "energy_pipe"); s.eu = s.capacity(); s.setFacing?.(5); s.setOutput?.(5); await wait(50); scan(p); await wait(60); scan(p); await wait(4);
  console.warn(`PROBE INFO arms ${arm(t, 1, 0, 1, "w")} ${arm(t, 2, 0, 1, "e")} out ${s.out} facing ${s.facing}`); arm(t, 1, 0, 1, "w", 2); scan(p); const full = s.eu;
  t.ok(await until(() => m.eu > 100, 300), `macerator has ${m.eu}, unit ${s.eu} of ${full}`);
});

test("a cauldron joins its liquids and those of this mod", async (t) => {
  const p = t.player(2, 0, 4); t.set(0, 0, 1, "minecraft:water"); for (const [x, z] of [[0, 0], [0, 2], [-1, 1]]) t.set(x, 0, z, "minecraft:glass"); pipe(t, 1, 0, 1, "fluid_pipe"); t.set(2, 0, 1, "minecraft:cauldron"); t.set(3, 0, 1, NS + "fluid_pipe"); const k = t.put(4, 0, 1, "bronze_tank"); await wait(3); arm(t, 1, 0, 1, "w", 2); arm(t, 1, 0, 1, "e", 1); scan(p);
  const n = t.inst(3, 0, 1).nodes[0]; const c = (n.connect(4), n.conns[4]); t.ok(c, "the pipe joins the cauldron"); c.m = 2; n.connect(5); t.inst(3, 0, 1).connectionsChanged();
  t.ok(await until(() => k.amount === 1000, 200), `tank ${k.amount} ${k.res}`); t.eq(k.res, "minecraft:water", "water");
  // and back: lava
  const l = t.put(0, 0, 6, "bronze_tank"); l.put("minecraft:lava", 3000, false); t.set(1, 0, 6, NS + "fluid_pipe"); t.set(2, 0, 6, "minecraft:cauldron"); await wait(2); const q = t.inst(1, 0, 6).nodes[0]; q.connect(4).m = 2; q.connect(5); t.inst(1, 0, 6).connectionsChanged();
  t.ok(await until(() => l.amount + t.inst(1, 0, 6).nodes[0].amount === 2000, 60), `one bucket ${l.amount}`); t.ok(t.block(2, 0, 6).typeId.includes("cauldron"), "cauldron"); await wait(20); t.ok(l.amount + q.amount === 2000 || l.amount + (q.net?.amount ?? 0) === 2000, "only one");
});
void system;

test("blown up beside a pipe", async (t) => {
  const p = t.player(2, 0, 8), m = t.put(2, 0, 1, "electric_macerator"); m.cont.setItem(0, stack(RAW, 20)); pipe(t, 1, 0, 1); await wait(2); scan(p); t.ok(await until(() => m.boxed, 60), "crate");
  t.dim.createExplosion(t.at(2.5, 1.2, 1.5), 4, { breaksBlocks: true }); await wait(6);
  t.eq([t.block(2, 0, 1).isAir, all(t, NS + "electric_macerator"), all(t, RAW) + inBox(p.getComponent("minecraft:inventory").container, RAW), crates(t, 2, 0, 1).length], [true, 1, 20, 0], "machine and contents, once");
});
