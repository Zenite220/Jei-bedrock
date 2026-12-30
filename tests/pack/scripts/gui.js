// Server side of tests/client/gui.js: does what the test players ask through "scriptevent test:ask".
import { BlockPermutation, EnchantmentTypes, system, world } from "@minecraft/server";
import * as lib from "./lib.js";
import { MR, Y, at, clearItems, dump, inv, items, log, router, runTests, stack, wait } from "./lib.js";
import { registerModule } from "../modules.js";
import { readSettings } from "../settings.js";
import { mod } from "./modkit.js";
import { readFilter } from "../filters.js";

const cost = {};
const pump = { on: false };
for (const n of "abcdefghij") {
  registerModule(`${MR}test_module_${n}`, (item, r, slot) => ({
    energyCost: cost[n] ?? 0,
    // module j moves the buffer to and from a hidden store, so that the script and the players change it together
    execute: () => n === "j" && pump.on ? (r.stash ? (r.stash = r.insertBuffer(r.stash)) === undefined : (r.stash = r.extractBuffer(3)) !== undefined) : n === "b",
  }));
}
const left = {}; // what players had when they left; this offline server does not save them
world.beforeEvents.playerLeave.subscribe(({ player: p }) => {
  const c = p.getComponent("minecraft:cursor_inventory").item;
  left[p.name] = { ...dump(pockets(p)), cursor: c && `${c.typeId.replace(/^\w+:/, "")}x${c.amount}` };
});
const make = ([id, n, data]) => { const s = stack(id, n); for (const k in data ?? {}) s.setDynamicProperty(k, data[k]); return s; };
const player = (name) => world.getAllPlayers().find((p) => p.name === name);
const pockets = (p) => p.getComponent("minecraft:inventory").container;
const state = (b) => {
  const r = router(b);
  return r && { redstone: r.redstoneMode, eco: r.ecoMode, direction: r.energyDirection, energy: r.energy, viewers: r.screen.viewers.size, type: b.typeId.slice(MR.length),
    active: b.permutation.getState(`${MR}active`), modules: r.modules.length, owner: r.owner?.name };
};
const actions = {
  place: ({ x, z, slots = {}, state = {}, type = "modular_router" }) => {
    const b = at(x, z);
    b.setPermutation(BlockPermutation.resolve(type.includes(":") ? type : MR + type, state));
    for (const s in slots) inv(b).setItem(Number(s), make(slots[s]));
  },
  set: ({ x, z, ...values }) => { Object.assign(router(at(x, z)), values); },
  module: ({ x, z, slot, kind, settings }) => { inv(at(x, z)).setItem(slot, mod(kind, settings)); router(at(x, z)).invalidate(); },
  markers: () => world.primitiveShapesManager.getShapes().map((s) => [s.location.x, s.location.y, s.location.z, s.visibleTo.length, s.depthTest]),
  hold: ({ name, kind, settings = {}, targets }) => {
    if (targets) settings.targets = Array.from({ length: targets }, (_, i) => ({ d: "minecraft:overworld", x: 40 + i, y: Y, z: 40, f: "up" }));
    pockets(player(name)).setItem(0, mod(kind, settings));
  },
  drop: ({ x, z, item }) => { lib.D.spawnItem(make(item), { x: x + 0.5, y: Y, z: z + 0.5 }); },
  hoppers: ({ x, z }) => {
    at(x + 1, z).setPermutation(BlockPermutation.resolve("minecraft:hopper", { facing_direction: 4 }));
    at(x, z, Y - 1).setPermutation(BlockPermutation.resolve("minecraft:hopper", { facing_direction: 0 }));
    for (let i = 0; i < 5; i++) inv(at(x + 1, z)).setItem(i, stack(i % 2 ? "diamond" : "dirt", 32));
  },
  hopped: ({ x, z }) => ({ feeding: dump(inv(at(x + 1, z))), draining: dump(inv(at(x, z, Y - 1))) }),
  slot: ({ x, z, slot, item }) => { inv(at(x, z)).setItem(slot, item ? make(item) : undefined); router(at(x, z))?.invalidate(); },
  give: ({ name, slots, clear }) => { const c = pockets(player(name)); if (clear) c.clearAll(); for (const s in slots) c.setItem(Number(s), make(slots[s])); },
  offhand: ({ name, item }) => player(name).getComponent("minecraft:equippable").setEquipment("Offhand", item ? make(item) : undefined),
  tp: ({ name, x, z }) => player(name).teleport({ x: x + 0.5, y: Y, z: z + 0.5 }),
  dump: ({ x, z }) => ({ box: inv(at(x, z)) && dump(inv(at(x, z))), state: state(at(x, z)) }),
  pockets: ({ name }) => { const c = player(name).getComponent("minecraft:cursor_inventory").item; return { inv: dump(pockets(player(name))), cursor: c && `${c.typeId.replace(/^\w+:/, "")}x${c.amount}` }; },
  left: ({ name }) => left[name],
  // everything a script can tell about one item in a player's inventory or a router
  item: ({ name, x, z, slot }) => {
    const i = (name ? pockets(player(name)) : inv(at(x, z))).getItem(slot);
    if (!i) return null;
    const id = i.typeId.replace(/^\w+:/, "");
    const data = {};
    if (i.maxAmount === 1) for (const k of i.getDynamicPropertyIds()) data[k.replace(/^\w+:/, "")] = i.getDynamicProperty(k);
    return { id, n: i.amount, data, settings: /_module(_|$)/.test(id) && !/test|blank/.test(id) ? readSettings(i) : undefined, filter: /_filter$/.test(id) ? readFilter(i) : undefined,
      lore: i.getLore().length };
  },
  enchant: ({ name, slot, ench, level }) => { const c = pockets(player(name)); const i = c.getItem(slot); i.getComponent("minecraft:enchantable").addEnchantment({ type: EnchantmentTypes.get(ench), level }); c.setItem(slot, i); },
  gone: ({ x, z }) => at(x, z).setType("minecraft:air"),
  block: ({ x, z, y }) => at(x, z, y).typeId.replace("minecraft:", ""),
  states: ({ x, z }) => at(x, z).permutation.getAllStates(),
  loose: () => items().map((e) => e.getComponent("minecraft:item").itemStack).map((s) => `${s.typeId.replace(/^\w+:/, "")}x${s.amount}`).sort(),
  clear: () => clearItems(),
  pump: ({ on }) => { pump.on = on; },
  cost: ({ n, fe }) => { cost[n] = fe; },
  run: ({ command }) => lib.D.runCommand(command).successCount,
  // Total of every item type: router, script stash, players (with cursor), loose items
  total: ({ x, z }) => {
    const t = {};
    const add = (s) => { if (s) { const k = s.typeId.replace(/^\w+:/, ""); t[k] = (t[k] ?? 0) + s.amount; } };
    const all = (c) => { for (let i = 0; i < c.size; i++) add(c.getItem(i)); };
    all(inv(at(x, z))); add(router(at(x, z)).stash);
    for (const b of [at(x + 1, z), at(x, z, Y - 1)]) if (b.typeId === "minecraft:hopper") all(inv(b)); // one feeds the router, one drains it
    for (const p of world.getAllPlayers()) { all(pockets(p)); add(p.getComponent("minecraft:cursor_inventory").item); }
    for (const e of items()) add(e.getComponent("minecraft:item").itemStack);
    return Object.fromEntries(Object.entries(t).filter(([k]) => !/^gui_(redstone|eco|configure|energy)/.test(k)).sort());
  },
};
runTests([{ name: "gui", run: async () => {
  let finished = false;
  world.setDefaultSpawnLocation({ x: 20, y: Y, z: 20 });
  system.afterEvents.scriptEventReceive.subscribe((e) => {
    if (e.id === "test:end") { finished = true; return; }
    if (e.id !== "test:ask") return;
    const { id, op, ...rest } = JSON.parse(e.message);
    let reply;
    try { reply = { value: actions[op](rest) ?? null }; } catch (x) { reply = { error: `${op}: ${x} ${x.stack}` }; }
    log("REPLY", JSON.stringify({ id, ...reply }));
  }, { namespaces: ["test"] });
  log("READY");
  while (!finished) await wait(10);
} }]);
