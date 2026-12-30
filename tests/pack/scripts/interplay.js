// Player Modules, thrown and flying items, the routers' contents through breaking. Simulated players: run with --experiments.
import { BlockPermutation, EquipmentSlot, GameMode } from "@minecraft/server";
import { spawnSimulatedPlayer } from "@minecraft/server-gametest";
import { MR, Y, at, contents, D, dump, fillUp, inv, router, runTests, stack, wait } from "./lib.js";
import { describe } from "../filters.js";
import { readSettings, writeSettings } from "../settings.js";

let n = 0;
const join = async (x, z) => { const p = spawnSimulatedPlayer({ dimension: D, x: x + 0.5, y: Y, z: z + 0.5 }, `Sim${++n}`, GameMode.Survival); await wait(10); return p; };
const pockets = (p) => p.getComponent("minecraft:inventory").container;
const mod = (kind, s = {}) => {
  const item = stack(`${MR}${kind}`);
  const now = readSettings(item);
  return writeSettings(item, { ...now, ...s, filter: Object.fromEntries((s.filter ?? []).map((f, i) => [i, describe(stack(f))])), augments: Object.entries(s.augments ?? {}) });
};
async function place(x, z, buffer, modules, upgrades = []) {
  at(x, z).setPermutation(BlockPermutation.resolve(`${MR}modular_router`, { "minecraft:cardinal_direction": "north" }));
  await wait(2);
  const r = router(at(x, z));
  r.counter = 0;
  if (buffer) inv(at(x, z)).setItem(0, buffer);
  modules.forEach((m, i) => inv(at(x, z)).setItem(1 + i, m));
  upgrades.forEach((m, i) => inv(at(x, z)).setItem(10 + i, m));
  r.invalidate();
  for (let i = 0; i < 40 && r.counter < 1; i++) await wait(1);
  return { r, get buffer() { return dump(inv(at(x, z)))[0]; } };
}
const loose = (x, z, r) => D.getEntities({ type: "minecraft:item", location: { x: x + 0.5, y: Y, z: z + 0.5 }, maxDistance: r });
const RUN = 22;
let col = 0;
const spot = () => [6 + (col % 6) * 15, 10 + 20 * Math.floor(col++ / 6)];
const test = (name, run) => { const at_ = spot(); return { name, parallel: true, run: (t) => run(t, ...at_) }; };

runTests([
  test("player module", async (t, x, z) => {
    const [p, other] = [await join(x, z + 3), await join(x + 2, z + 3)];
    const owner = { id: p.id, name: p.name };
    const c = pockets(p);
    c.setItem(2, stack("dirt", 5)); c.setItem(12, stack("stone", 5)); pockets(other).setItem(0, stack("diamond", 3));
    const take = async (s, up, buffer) => { const r = await place(x, z, buffer, [mod("player_module", { owner, ...s })], up); await wait(RUN); const got = r.buffer; at(x, z).setType("minecraft:air"); await wait(1); loose(x, z, 2).forEach((e) => e.remove()); return got; };
    t.eq("takes from the owner", [await take({}), dump(c)], ["dirtx1", { 2: "dirtx4", 12: "stonex5" }]);
    t.eq("whole stacks", await take({}, [stack(`${MR}stack_upgrade`, 6)]), "dirtx4");
    c.setItem(2, stack("dirt", 5));
    t.eq("not from the hotbar", await take({ section: "main_no_hotbar" }), "stonex1");
    t.eq("gives", [await take({ transfer: "from_router" }, [], stack("gold_ingot", 4)), dump(c)[0]], ["gold_ingotx3", "gold_ingotx1"]);
    t.eq("up to the regulated amount", [await take({ transfer: "from_router", regulator: 3, augments: { regulator: 1 } }, [stack(`${MR}stack_upgrade`, 6)], stack("gold_ingot", 9)), dump(c)[0]], ["gold_ingotx7", "gold_ingotx3"]);
    const worn = (slot) => p.getComponent("minecraft:equippable").getEquipment(slot)?.typeId;
    t.eq("armour goes on", [await take({ transfer: "from_router", section: "armor" }, [], stack("iron_helmet")), worn(EquipmentSlot.Head)], [undefined, "minecraft:iron_helmet"]);
    t.eq("not twice", await take({ transfer: "from_router", section: "armor" }, [], stack("diamond_helmet")), "diamond_helmetx1");
    t.eq("a sword is no armour", await take({ transfer: "from_router", section: "armor" }, [], stack("iron_sword")), "iron_swordx1");
    t.eq("and off again", [await take({ section: "armor" }), worn(EquipmentSlot.Head)], ["iron_helmetx1", undefined]);
    t.eq("off hand", [await take({ transfer: "from_router", section: "offhand" }, [], stack("shield")), worn(EquipmentSlot.Offhand)], [undefined, "minecraft:shield"]);
    t.eq("ender chest", [await take({ transfer: "from_router", section: "ender" }, [], stack("emerald", 2)), dump(p.getComponent("minecraft:ender_inventory").container)], ["emeraldx1", { 0: "emeraldx1" }]);
    t.eq("filter", await take({ filter: ["stone"], whitelist: true }), "stonex1");
    p.disconnect(); await wait(5);
    t.eq("nothing while the owner is away; the other player keeps theirs", [await take({}), dump(pockets(other))], [undefined, { 0: "diamondx3" }]);
    other.disconnect();
  }),
  test("flinger", async (t, x, z) => {
    // Java: an item thrown at speed 1 straight ahead moves about 9 blocks before friction stops it on the ground.
    const r = await place(x, z, stack("dirt", 8), [mod("flinger_module", { facing: "front", speed: 1, pitch: 30, yaw: 0 })]);
    await wait(20);
    const start = loose(x, z, 12)[0];
    const v = start?.getVelocity();
    t.eq("one item out", r.buffer, "dirtx7");
    t.ok(`flies north and up ${JSON.stringify(v)} ${JSON.stringify(start?.location)}`, v && v.z < -0.5 && Math.abs(v.x) < 0.1);
    await wait(40);
    const end = start?.isValid ? start.location : undefined;
    t.ok(`lands ahead ${JSON.stringify(end)}`, end && end.z < z - 6 && Math.abs(end.x - x - 0.5) < 1);
  }),
  test("fast and slow pickup", async (t, x, z) => {
    const p = await join(x, z - 3);
    await place(x, z, stack("dirt", 1), [mod("dropper_module", { facing: "front", augments: { pickup_delay: 3 } })]);
    await wait(RUN);
    const e = loose(x, z - 1, 2)[0];
    p.teleport({ x: x + 0.5, y: Y, z: z - 0.5 });
    await wait(12);
    t.eq("still there after half a second", [e?.isValid, dump(pockets(p))], [true, {}]);
    await wait(50);
    t.eq("picked up afterwards", dump(pockets(p)), { 0: "dirtx1" });
    p.disconnect();
  }),
  test("contents through breaking", async (t, x, z) => {
    const p = await join(x, z + 3);
    const s = { facing: "left", whitelist: true, filter: ["dirt", "stone"], augments: { stack: 3, regulator: 1 }, regulator: 9 };
    const r = await place(x, z, stack("sand", 9), [mod("sender_module_1", s), mod("flinger_module", { speed: 3 })], [stack(`${MR}speed_upgrade`, 4)]);
    const before = readSettings(inv(at(x, z)).getItem(1));
    p.setItem(stack("diamond_pickaxe"), 0, true); await wait(2);
    p.teleport({ x: x + 0.5, y: Y, z: z + 2.5 }); p.lookAtBlock({ x, y: Y, z }); await wait(3);
    p.breakBlock({ x, y: Y, z }); for (let i = 0; i < 60 && !at(x, z).isAir; i++) await wait(1);
    p.stopBreakingBlock(); await wait(4);
    const drops = [...loose(x, z, 4).map((e) => e.getComponent("minecraft:item").itemStack), ...Array.from({ length: 36 }, (_, i) => pockets(p).getItem(i)).filter(Boolean)];
    const box = drops.find((i) => i.typeId.endsWith("configured"));
    t.ok("router item", box);
    p.setItem(box, 1, true); await wait(14);
    p.setRotation({ x: 40, y: 180 }); await wait(2);
    p.useItemInSlotOnBlock(1, { x, y: Y - 1, z }, "Up"); await wait(5);
    t.eq("same modules", [dump(inv(at(x, z)) ?? { size: 0 }), inv(at(x, z)) && readSettings(inv(at(x, z)).getItem(1))], [{ 1: "sender_module_1x1", 2: "flinger_modulex1", 10: "speed_upgradex4" }, before]);
    p.disconnect();
  }),
  test("a router full of configured modules", async (t, x, z) => {
    const p = await join(x, z + 3);
    await place(x, z, undefined, []);
    await fillUp(inv(at(x, z)));
    router(at(x, z)).invalidate(); await wait(3);
    const before = JSON.stringify(contents(inv(at(x, z))));
    p.setItem(stack("diamond_pickaxe"), 0, true); await wait(2);
    p.teleport({ x: x + 0.5, y: Y, z: z + 2.5 }); p.lookAtBlock({ x, y: Y, z }); await wait(3);
    p.breakBlock({ x, y: Y, z }); for (let i = 0; i < 60 && !at(x, z).isAir; i++) await wait(1);
    p.stopBreakingBlock(); await wait(4);
    const drops = [...loose(x, z, 4).map((e) => e.getComponent("minecraft:item").itemStack), ...Array.from({ length: 36 }, (_, i) => pockets(p).getItem(i)).filter(Boolean)];
    t.eq("one item only", drops.map((i) => i.typeId).filter((i) => !/pickaxe/.test(i)), [`${MR}modular_router_configured`]);
    p.setItem(drops.find((i) => i.typeId.endsWith("configured")), 1, true); await wait(14);
    p.setRotation({ x: 40, y: 180 }); await wait(2);
    p.useItemInSlotOnBlock(1, { x, y: Y - 1, z }, "Up"); await wait(5);
    t.ok(`all ${before.length} characters are back`, at(x, z).typeId.startsWith(MR) && JSON.stringify(contents(inv(at(x, z)))) === before);
    p.disconnect();
  }),
]);
