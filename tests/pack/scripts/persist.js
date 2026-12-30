// Run twice in the same world: the first run (without --keep) builds, the second (with --keep) checks.
import { BlockPermutation, world } from "@minecraft/server";
import { MR, at, contents, dump, fillUp, inv, log, router, runTests, stack, wait } from "./lib.js";
import { registerModule } from "../modules.js";

for (const n of "abcdefghij") registerModule(`${MR}test_module_${n}`, () => ({ execute: () => false }));
const state = (b) => { const r = router(b); return { box: dump(inv(b)), type: b.typeId, facing: b.permutation.getState("minecraft:cardinal_direction"),
  redstone: r.redstoneMode, eco: r.ecoMode, direction: r.energyDirection, energy: r.energy, capacity: r.energyCapacity, owner: r.owner, extra: r.extra, rate: r.tickRate, module: inv(b).getItem(3)?.getDynamicProperty("k") }; };
runTests([{ name: "restart", run: async (t) => {
  const b = at(20, 20);
  if (!world.getDynamicProperty("built")) {
    b.setPermutation(BlockPermutation.resolve(`${MR}modular_router`, { "minecraft:cardinal_direction": "west" }));
    at(22, 20).setPermutation(BlockPermutation.resolve(`${MR}modular_router`));
    at(26, 20).setPermutation(BlockPermutation.resolve(`${MR}modular_router`));
    await wait(3);
    await fillUp(inv(at(26, 20)));
    const camo = stack(`${MR}camouflage_upgrade`);
    camo.setDynamicProperty(`${MR}camouflage`, '{"block":"gold_block","state":""}');
    inv(at(26, 20)).setItem(10, camo);
    router(at(26, 20)).invalidate();
    const c = inv(b), r = router(b), m = stack(`${MR}test_module_a`);
    m.setDynamicProperty("k", "kept");
    c.setItem(0, stack("diamond", 33)); c.setItem(3, m); c.setItem(10, stack(`${MR}energy_upgrade`, 7)); c.setItem(12, stack(`${MR}speed_upgrade`, 4));
    r.setRedstoneMode("pulse"); r.setEcoMode(true); r.energyDirection = "to_router"; r.owner = { id: "-5", name: "Ana" }; r.setExtra?.("round", 2);
    r.invalidate(); await wait(25);
    r.energy = 123456;
    // as if the server had stopped while someone was looking
    inv(at(22, 20)).setItem(15, stack(`${MR}gui_redstone_always`)); inv(at(22, 20)).setItem(0, stack("dirt", 3));
    await wait(25);
    world.setDynamicProperty("built", JSON.stringify(state(b)));
    log("INFO stored", world.getDynamicProperty("built"));
    const full = JSON.stringify(contents(inv(at(26, 20))));
    world.setDynamicProperty("full", full.slice(0, 30000)); world.setDynamicProperty("full2", full.slice(30000));
    world.setDynamicProperty("look", JSON.stringify([at(26, 20).typeId, at(26, 20).permutation.getAllStates()]));
    t.ok(`nine full modules: ${full.length} characters, ${at(26, 20).typeId}`, full.length > 20000 && /camo/.test(at(26, 20).typeId));
    t.eq("filled", state(b).energy, 123456);
    return;
  }
  await wait(25);
  t.eq("everything is back", JSON.stringify(state(b)), world.getDynamicProperty("built"));
  t.ok("nine full modules are back", JSON.stringify(contents(inv(at(26, 20)))) === world.getDynamicProperty("full") + world.getDynamicProperty("full2"));
  t.eq("still camouflaged", JSON.stringify([at(26, 20).typeId, at(26, 20).permutation.getAllStates()]), world.getDynamicProperty("look"));
  t.eq("a button left behind by a crash is not an item", dump(inv(at(22, 20)))[0], "dirtx3");
  log("INFO leftover", dump(inv(at(22, 20))));
} }]);
