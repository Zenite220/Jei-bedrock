// What other blocks and mobs do with a router: droppers, crafters, hopper minecarts, comparators behind a block, Withers. No players.
import { BlockPermutation } from "@minecraft/server";
import { MR, Y, at, D, dump, inv, router, runTests, stack, wait } from "./lib.js";
import { camouflageFrom, lookOf, simpleLook } from "../camo.js";
import { LOOKS } from "../data_looks.js";

const set = (x, z, id, states, y = Y) => { const b = at(x, z, y); b.setPermutation(BlockPermutation.resolve(`minecraft:${id}`, states)); return b; };
async function place(x, z, slots = {}, y = Y) {
  const b = at(x, z, y);
  b.setType(`${MR}modular_router`);
  await wait(2);
  for (const slot in slots) inv(b).setItem(Number(slot), typeof slots[slot] === "string" ? stack(slots[slot]) : slots[slot]);
  router(b).invalidate();
  return b;
}
const fire = async (x, z, y = Y) => { set(x, z, "redstone_block", undefined, y); await wait(12); set(x, z, "air", undefined, y); await wait(6); };
const loose = (x, z) => D.getEntities({ type: "minecraft:item", location: { x: x + 0.5, y: Y, z: z + 0.5 }, maxDistance: 5 }).map((e) => { const i = e.getComponent("minecraft:item").itemStack; return `${i.typeId.slice(10)}x${i.amount}`; });

runTests([
  ...[["down", 0], ["up", 1], ["north", 2], ["south", 3], ["west", 4], ["east", 5]].map(([name, face], n) => ({ name: `dropper ${name}`, parallel: true, run: async (t) => {
    const [x, z] = [8 + n * 10, 10];
    const step = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]][face];
    const y = Y + 2;
    const d = set(x, z, "dropper", { facing_direction: face }, y);
    inv(d).setItem(0, stack("oak_log", 3));
    const b = await place(x + step[0], z + step[2], {}, y + step[1]);
    const [px, pz] = face < 4 ? [x + 1, z] : [x, z + 1];
    await fire(px, pz, y);
    t.eq("one item goes in", [inv(b).getItem(0)?.amount, inv(d).getItem(0)?.amount, loose(x, z)], [1, 2, []]);
    if (face !== 5) return;
    inv(b).setItem(0, stack("dirt", 5));
    await fire(px, pz, y);
    t.eq("no room: it stays in the dropper", [inv(b).getItem(0)?.typeId, inv(d).getItem(0)?.amount, loose(x, z)], ["minecraft:dirt", 2, []]);
  } })),
  { name: "dropper elsewhere", parallel: true, run: async (t) => {
    const d = set(8, 24, "dropper", { facing_direction: 5 });
    inv(d).setItem(0, stack("oak_log", 3));
    const b = await place(8, 25);
    await fire(8, 23);
    t.eq("a router beside the mouth gets nothing", [inv(b).getItem(0), loose(9, 24)], [undefined, ["oak_logx1"]]);
  } },
  { name: "crafter", parallel: true, run: async (t) => {
    set(24, 24, "crafter", { orientation: "east_up" });
    const b = await place(25, 24);
    D.runCommand(`replaceitem block 24 ${Y} 24 slot.container 0 oak_log 2`);
    await fire(24, 25);
    t.eq("the planks go in", [inv(b).getItem(0)?.typeId, inv(b).getItem(0)?.amount, loose(24, 24)], ["minecraft:oak_planks", 4, []]);
  } },
  { name: "hopper minecart", parallel: true, run: async (t) => {
    const b = await place(40, 24, { 0: stack("dirt", 40), 1: `${MR}void_module` }, Y + 1);
    inv(b).setItem(1, undefined);
    set(40, 24, "rail");
    const cart = D.spawnEntity("minecraft:hopper_minecart", { x: 40.5, y: Y + 0.1, z: 24.5 });
    await wait(9);
    const c = () => { let n = 0; const box = cart.getComponent("minecraft:inventory").container; for (let i = 0; i < box.size; i++) n += box.getItem(i)?.amount ?? 0; return n; };
    const some = c();
    t.ok(`about one item each tick: ${some}`, some >= 4 && some <= 12);
    await wait(45);
    t.eq("all of them, none twice", [c(), inv(b).getItem(0)], [40, undefined]);
    cart.remove();
  } },
  { name: "comparator behind a block", parallel: true, run: async (t) => {
    const b = await place(56, 24, { 0: stack("dirt", 32) });
    set(57, 24, "stone");
    set(58, 24, "unpowered_comparator", { "minecraft:cardinal_direction": "west" });
    set(59, 24, "redstone_wire");
    const read = [];
    for (const n of [32, 64, 1, 0]) {
      inv(b).setItem(0, n ? stack("dirt", n) : undefined);
      await wait(16);
      read.push(at(59, 24).permutation.getState("redstone_signal"));
    }
    t.eq("levels", read, [8, 15, 1, 0]);
    t.eq("the router does not hear itself", router(b).redstonePower, 0);
  } },
  { name: "joined camouflage with output", parallel: true, run: async (t) => {
    const look = (id, states) => { const u = stack(`${MR}camouflage_upgrade`); u.setDynamicProperty(`${MR}camouflage`, JSON.stringify(camouflageFrom(BlockPermutation.resolve(`minecraft:${id}`, states)))); return u; };
    const b = await place(72, 24, { 10: look("oak_fence", { "minecraft:connection_north": true }) });
    await wait(6);
    t.eq("look", lookOf(b.permutation), LOOKS.oak_fence.n);
    set(73, 24, "unpowered_comparator", { "minecraft:cardinal_direction": "west" });
    set(74, 24, "redstone_wire");
    inv(b).setItem(0, stack("dirt", 64));
    await wait(16);
    t.eq("one side: the simple shape", [lookOf(b.permutation), at(74, 24).permutation.getState("redstone_signal"), inv(b).getItem(0)?.amount], [simpleLook(LOOKS.oak_fence.n), 15, 64]);
  } },
  { name: "wither", run: async (t) => {
    D.runCommand("difficulty normal");
    D.runCommand(`fill 58 ${Y} 58 70 ${Y + 8} 70 obsidian`);
    D.runCommand(`fill 61 ${Y + 1} 61 67 ${Y + 6} 67 air`);
    const at2 = [];
    for (let x = 62; x < 67; x++) for (let y = 1; y < 6; y++) at2.push([x, Y + y]);
    const blast = await Promise.all(at2.map(([x, y]) => place(x, 61, { 0: stack("dirt", 12), 1: `${MR}void_module`, 10: `${MR}blast_upgrade`, 11: stack(`${MR}speed_upgrade`, 3) }, y)));
    const plain = await Promise.all(at2.map(([x, y]) => place(x, 67, { 0: stack("dirt", 12) }, y)));
    for (const b of blast) { router(b).setRedstoneMode("never"); }
    for (const b of plain) router(b).setRedstoneMode("never");
    await wait(6);
    for (const b of blast) router(b).energy = 0;
    const before = blast.map((b) => dump(inv(b)));
    let broken = 0;
    const w = D.spawnEntity("minecraft:wither", { x: 64.5, y: Y + 1, z: 64.5 });
    for (let i = 0; i < 60; i++) {
      await wait(10);
      if (!w.isValid) break;
      if (i > 24) w.applyDamage(2);
      if (i % 4 === 0) w.teleport({ x: 62.5 + (i / 4) % 4, y: Y + 2, z: i % 8 ? 62.3 : 65.7 });
      broken = plain.filter((b) => !b.typeId.startsWith(MR)).length;
      if (broken > 12 && i > 45) break;
    }
    if (w.isValid) w.remove();
    await wait(3);
    t.ok(`it breaks routers without the upgrade: ${broken}`, broken > 5);
    const after = blast.map((b) => (b.typeId.startsWith(MR) ? dump(inv(b)) : b.typeId));
    t.eq("those with it stand, with everything inside", after.map((x, i) => [i, before[i], x]).filter(([, x, y]) => JSON.stringify(x) !== JSON.stringify(y)), []);
    const loose = D.getEntities({ type: "minecraft:item" }).map((e) => e.getComponent("minecraft:item").itemStack.typeId).filter((id) => /void_module|_upgrade/.test(id));
    t.eq("and nothing twice", loose, []);
    t.eq("mode kept", [...new Set(blast.map((b) => router(b).redstoneMode))], ["never"]);
  } },
]);
