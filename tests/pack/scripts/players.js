// Placing and breaking routers by simulated players. Needs --experiments.
import { Direction, GameMode, system } from "@minecraft/server";
import { spawnSimulatedPlayer } from "@minecraft/server-gametest";
import * as lib from "./lib.js";
import { MR, Y, at, clearItems, dump, inv, items, log, router, runTests, stack, wait } from "./lib.js";
import { registerModule } from "../modules.js";

for (const n of "abcdefghij") registerModule(`${MR}test_module_${n}`, () => ({ execute: () => false }));
const ROUTER = `${MR}modular_router`;
const short = (s) => `${s.typeId.replace(/^\w+:/, "")}x${s.amount}`;
const loose = () => items().map((e) => e.getComponent("minecraft:item").itemStack).filter((s) => s.typeId !== "minecraft:sugar_cane"); // from the landscape
let n = 0;
const join = async (x, z, mode = GameMode.Survival) => {
  const p = spawnSimulatedPlayer({ dimension: lib.D, x: x + 0.5, y: Y, z: z + 0.5 }, `Sim${++n}`, mode);
  await wait(10);
  return p;
};
const pockets = (p) => p.getComponent("minecraft:inventory").container;
const flat = (m) => typeof m === "string" ? m : m?.text ?? m?.translate ?? (m?.rawtext ?? []).map(flat).join("");
async function mine(p, x, z) {
  p.lookAtBlock({ x, y: Y, z }); await wait(3);
  const start = system.currentTick;
  p.breakBlock({ x, y: Y, z }, Direction.Up);
  while (!at(x, z).isAir && system.currentTick - start < 160) await wait(1);
  p.stopBreakingBlock();
  const ticks = system.currentTick - start;
  await wait(2);
  return ticks;
}
runTests([
  { name: "placing", run: async (t) => {
    const p = await join(10, 10);
    for (const [yaw, dx, dz, front] of [[180, 0, -2, "south"], [0, 0, 2, "north"], [90, -2, 0, "east"], [-90, 2, 0, "west"]]) {
      p.setItem(stack(ROUTER, 3), 0, true);
      p.setRotation({ x: 40, y: yaw }); p.setBodyRotation(yaw); await wait(12); // a player can only place every few ticks
      p.useItemInSlotOnBlock(0, { x: 10 + dx, y: Y - 1, z: 10 + dz }, Direction.Up); await wait(3);
      const b = at(10 + dx, 10 + dz);
      t.eq(`looking ${yaw}: the front faces the player`, [b.typeId, b.typeId === ROUTER && b.permutation.getState("minecraft:cardinal_direction")], [ROUTER, front]);
      t.eq("the player is the owner", router(b)?.owner, { id: p.id, name: p.name });
      t.eq("one was used up", pockets(p).getItem(0)?.amount, 2);
    }
    p.disconnect();
  } },
  { name: "round trip", run: async (t) => {
    clearItems();
    const p = await join(30, 10);
    p.setItem(stack(ROUTER), 0, true); await wait(2);
    p.setRotation({ x: 40, y: 180 }); await wait(2);
    p.useItemInSlotOnBlock(0, { x: 30, y: Y - 1, z: 7 }, Direction.Up); await wait(3);
    const r = router(at(30, 7)), c = inv(at(30, 7));
    const a = stack(`${MR}test_module_a`); a.nameTag = "First"; a.setDynamicProperty("modularrouters:x", 5);
    c.setItem(0, stack("dirt", 9)); c.setItem(2, stack(`${MR}test_module_b`)); c.setItem(7, a);
    c.setItem(10, stack(`${MR}energy_upgrade`, 3)); c.setItem(13, stack(`${MR}stack_upgrade`, 5));
    r.setRedstoneMode("high"); r.setEcoMode(true); r.invalidate(); await wait(25); r.energy = 5000; await wait(2);
    p.setItem(stack("iron_pickaxe"), 1, true); await wait(2);
    p.teleport({ x: 30.5, y: Y, z: 10.5 });
    const fast = await mine(p, 30, 7);
    t.eq("dropped", loose().map(short).sort(), ["dirtx9", "modular_router_configuredx1"]);
    const box = loose().find((i) => i.typeId.endsWith("configured"));
    t.ok("mining with an iron pickaxe takes about 8 ticks as in Java", fast >= 6 && fast <= 12);
    log("INFO iron pickaxe", fast, "ticks");
    t.eq("description", box?.getRawLore().map(flat), ["§r§7§omodularrouters.itemText.misc.routerConfigured", "§r§emodularrouters.guiText.label.modules", "§r§b• item.modularrouters:test_module_b", "§r§b• First",
      "§r§emodularrouters.itemText.misc.upgrades", "§r§b• 3 x item.modularrouters:energy_upgrade", "§r§b• 5 x item.modularrouters:stack_upgrade", "§r§emodularrouters.guiText.tooltip.redstone.label: §cmodularrouters.guiText.tooltip.redstone.high"]);
    clearItems();
    pockets(p).clearAll();
    p.setItem(box, 2, true); await wait(3);
    p.setRotation({ x: 40, y: 180 }); await wait(2);
    p.useItemInSlotOnBlock(2, { x: 30, y: Y - 1, z: 7 }, Direction.Up); await wait(25);
    const again = router(at(30, 7));
    t.eq("placed again", [dump(inv(at(30, 7))), again?.redstoneMode, again?.ecoMode, again?.energy, again?.energyCapacity], [{ 2: "test_module_bx1", 7: "test_module_ax1", 10: "energy_upgradex3", 13: "stack_upgradex5" }, "high", false, 0, 150000]);
    t.eq("with the module's own data", [inv(at(30, 7)).getItem(7)?.nameTag, inv(at(30, 7)).getItem(7)?.getDynamicProperty("modularrouters:x")], ["First", 5]);
    t.eq("the item is used up", dump(pockets(p)), {});
    p.disconnect();
  } },
  { name: "by hand", run: async (t) => {
    clearItems();
    const p = await join(50, 10);
    at(50, 8).setType(ROUTER); await wait(3);
    const slow = await mine(p, 50, 8);
    log("INFO bare hand", slow, "ticks");
    t.eq("an empty router stays a plain item, by hand too", loose().map(short), ["modular_routerx1"]);
    t.ok("about 45 ticks as in Java", slow >= 40 && slow <= 52);
    clearItems();
    at(52, 9).setType(`${MR}modular_router_emitter`); await wait(1);
    p.teleport({ x: 52.5, y: Y, z: 11.5 }); await wait(3);
    p.setItem(stack("diamond_pickaxe"), 1, true); await wait(1);
    await mine(p, 52, 9);
    t.eq("the emitting variant drops the same item", loose().map(short), ["modular_routerx1"]);
    p.disconnect();
  } },
  { name: "creative", run: async (t) => {
    clearItems();
    const p = await join(70, 10, GameMode.Creative);
    at(70, 8).setType(ROUTER); await wait(2);
    inv(at(70, 8)).setItem(0, stack("dirt", 4)); inv(at(70, 8)).setItem(1, stack(`${MR}test_module_a`)); router(at(70, 8)).invalidate(); await wait(25);
    await mine(p, 70, 8);
    t.eq("contents only", loose().map(short).sort(), ["dirtx4", "test_module_ax1"]);
    p.disconnect(); clearItems();
  } },
]);
