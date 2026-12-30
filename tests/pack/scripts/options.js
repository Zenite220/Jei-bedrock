// Every number and switch of the config, and the augments that modules.js leaves out. The config is shared, so one test at a time.
import { BlockPermutation } from "@minecraft/server";
import { MR, Y, at, D, dump, inv, router, runTests, stack, wait } from "./lib.js";
import { mod } from "./modkit.js";
import { config, setConfig } from "../config.js";
import { MODULES, energyCostOf, maxAugments, rangeOf, readSettings } from "../settings.js";

const RUN = 22;
let col = 0;
const spot = () => { const n = col++; return [6 + (n % 6) * 15, 40 + Math.floor(n / 6) * 14]; };
const set = (x, z, id, states, y = Y) => { const b = at(x, z, y); b.setPermutation(BlockPermutation.resolve(id.includes(":") ? id : `minecraft:${id}`, states)); return b; };
async function place(x, z, buffer, modules, upgrades = []) {
  const b = set(x, z, `${MR}modular_router`, { "minecraft:cardinal_direction": "north" });
  await wait(2);
  const r = router(b);
  r.counter = 0;
  if (buffer) inv(b).setItem(0, buffer);
  modules.forEach((m, i) => inv(b).setItem(1 + i, m));
  upgrades.forEach((m, i) => inv(b).setItem(10 + i, m));
  r.invalidate();
  for (let i = 0; i < 40 && r.counter < 1; i++) await wait(1);
  return { r, get buffer() { return dump({ size: 1, getItem: () => inv(at(x, z)).getItem(0) })[0]; } };
}
const loose = (x, z, r = 3) => D.getEntities({ type: "minecraft:item", location: { x: x + 0.5, y: Y, z: z + 0.5 }, maxDistance: r });
async function withConfig(values, run) {
  const old = Object.fromEntries(Object.keys(values).map((k) => [k, config[k]]));
  for (const k in values) setConfig(k, values[k]);
  try { return await run(); } finally { for (const k in old) setConfig(k, old[k]); }
}

runTests([
  { name: "energy costs", run: async (t) => {
    const KEY = { activator_module: "activatorModule", breaker_module: "breakerModule", detector_module: "detectorModule", distributor_module: "distributorModule", dropper_module: "dropperModule",
      energy_distributor_module: "energydistributorModule", energy_output_module: "energyoutputModule", extruder_module_1: "extruderModule1", extruder_module_2: "extruderModule2", flinger_module: "flingerModule",
      fluid_module: "fluidModule", fluid_module_2: "fluidModule2", placer_module: "placerModule", player_module: "playerModule", puller_module_1: "pullerModule1", puller_module_2: "pullerModule2",
      sender_module_1: "senderModule1", sender_module_2: "senderModule2", sender_module_3: "senderModule3", vacuum_module: "vacuumModule", void_module: "voidModule" };
    let n = 7;
    for (const [kind, key] of Object.entries(KEY)) {
      n++;
      await withConfig({ [`${key}EnergyCost`]: n }, () => t.eq(key, [energyCostOf(kind, readSettings(mod(kind))), Object.keys(KEY).filter((k) => k !== kind).some((k) => energyCostOf(k, readSettings(mod(k))) === n)], [n, false]));
    }
    await withConfig({ activatorModuleEnergyCostAttack: 77 }, () => t.eq("attack", energyCostOf("activator_module", readSettings(mod("activator_module", { action: "attack_entity" }))), 77));
    t.eq("every module but the creative one", Object.keys(MODULES).filter((k) => !(k in KEY)), ["creative_module"]);
    const [x, z] = spot();
    await withConfig({ voidModuleEnergyCost: 300 }, async () => {
      const r = await place(x, z, stack("dirt", 9), [mod("void_module")], [stack(`${MR}energy_upgrade`)]);
      r.r.energy = 700;
      await wait(4 * RUN);
      t.eq("two runs, then the energy is not enough", [r.buffer, r.r.energy], ["dirtx7", 100]);
    });
  } },
  { name: "ranges", run: async (t) => {
    const KEY = { sender_module_1: "sender1", sender_module_2: "sender2", vacuum_module: "vacuum", extruder_module_1: "extruder1", extruder_module_2: "extruder2", puller_module_2: "puller2", fluid_module_2: "fluid2" };
    for (const [kind, key] of Object.entries(KEY)) {
      const range = (augments) => rangeOf(kind, readSettings(mod(kind, { augments })));
      await withConfig({ [`${key}BaseRange`]: 10, [`${key}MaxRange`]: 13 }, () => t.eq(key, [range({}), range({ range_down: 4 }), range({ range_up: 2 }), maxAugments("range_up", kind), maxAugments("range_down", kind)], [10, 6, 12, 3, 9]));
    }
  } },
  { name: "breaker switches", run: async (t) => {
    const [x, z] = spot();
    const br = async (dx, id) => { set(x + dx, z - 1, id); const r = await place(x + dx, z, undefined, [mod("breaker_module", { facing: "front" })]); await wait(RUN); return [r.buffer ?? null, at(x + dx, z - 1).typeId.slice(10), D.getEntities({ type: "minecraft:xp_orb", location: { x: x + dx + 0.5, y: Y, z: z - 0.5 }, maxDistance: 2.5 }).length > 0]; };
    t.eq("without the harvest limit: broken, nothing dropped", await withConfig({ breakerHarvestLevelLimit: false }, () => br(0, "diamond_ore")), [null, "air", false]);
    t.eq("lapis gives experience", await br(5, "lapis_ore").then(([, ...r]) => r), ["air", true]);
    t.eq("switched off", await withConfig({ blockBreakXPDrops: false }, () => br(10, "lapis_ore").then(([, ...r]) => r)), ["air", false]);
  } },
  { name: "pushing", run: async (t) => {
    const go = async (augments) => {
      const [x, z] = spot();
      set(x + 1, z, "redstone_block");
      const pig = D.spawnEntity("minecraft:pig", { x: x + 0.5, y: Y, z: z - 0.5 });
      pig.addEffect("slowness", 400, { amplifier: 10, showParticles: false });
      await place(x, z, stack("stone", 5), [mod("extruder_module_1", { facing: "front", augments: { range_down: 15, ...augments } })]);
      await wait(RUN + 12);
      const moved = z - 0.5 - pig.location.z;
      pig.remove();
      return moved;
    };
    const plain = await go({}), strong = await go({ pushing: 8 }), off = await withConfig({ extruderPushEntities: false }, () => go({ pushing: 8 }));
    t.ok(`pushed ${plain.toFixed(1)}, with 8 augments ${strong.toFixed(1)}, switched off ${off.toFixed(1)}`, plain > 0.4 && strong > plain + 1 && off < plain);
  } },
  { name: "dimension blacklist", run: async (t) => {
    const [x, z] = spot();
    const c = set(x + 3, z, "chest");
    const s3 = () => mod("sender_module_3", { targets: [{ d: "minecraft:overworld", x: x + 3, y: Y, z, f: "up" }] });
    const r = await place(x, z, stack("dirt", 9), [s3()]);
    await withConfig({ dimensionBlacklist: ["minecraft:over*"] }, async () => { await wait(2 * RUN); t.eq("blocked", [r.buffer, dump(inv(c))], ["dirtx9", {}]); });
    await wait(RUN);
    t.eq("allowed again", dump(inv(c))[0]?.startsWith("dirt"), true);
  } },
  { name: "mimic", run: async (t) => {
    const go = async (augments) => {
      const [x, z] = spot();
      set(x + 1, z, "redstone_block");
      set(x + 1, z - 1, "redstone_wire");
      await place(x, z, undefined, [mod("extruder_module_2", { facing: "front", augments, template: [["redstone_block", 1], ["glowstone", 1]] })], [stack(`${MR}speed_upgrade`, 9)]);
      await wait(30);
      const [a, b] = [at(x, z - 1), at(x, z - 2)];
      return [a.permutation.getState(`${MR}mimic`), at(x + 1, z - 1).permutation.getState("redstone_signal"), at(x, z - 3).getLightLevel?.() ?? null, b.typeId.includes("template_frame")];
    };
    const [plain, mimic] = [await go({}), await go({ mimic: 1 })];
    t.eq("without: only the look", [plain[0], plain[3]], [false, true]);
    t.eq("with: gives redstone power", [mimic[0], mimic[1], mimic[3]], [true, 15, true]);
    t.ok(`with: gives light: ${plain[2]} ${mimic[2]}`, mimic[2] === null || mimic[2] >= 14);
  } },
  { name: "pickup delays", run: async (t) => {
    const go = async (augments) => {
      const [x, z] = spot();
      const v = await place(x, z, undefined, [mod("vacuum_module", { augments: { stack: 6, ...augments } })], [stack(`${MR}speed_upgrade`, 9)]);
      await wait(4);
      D.spawnItem(stack("dirt", 5), { x: x + 2.5, y: Y + 0.3, z: z + 0.5 });
      await wait(6);
      const early = v.buffer;
      await wait(12);
      return [early ?? null, v.buffer];
    };
    t.eq("Java's 10 ticks for a dropped item", await go({}), [null, "dirtx5"]);
    t.eq("Fast Pickup: at once", await go({ fast_pickup: 1 }), ["dirtx5", "dirtx5"]);
  } },
  { name: "redstone augment", run: async (t) => {
    const [x, z] = spot();
    const r = await place(x, z, stack("dirt", 9), [mod("void_module", { redstone: "high", augments: { redstone: 1 } }), mod("dropper_module", { facing: "front", redstone: "low", augments: { redstone: 1 } })]);
    await wait(RUN);
    t.eq("no signal: only the dropper", [r.buffer, loose(x, z).length], ["dirtx8", 1]);
    loose(x, z).forEach((e) => e.remove());
    set(x + 1, z, "redstone_block");
    await wait(RUN + 4);
    t.eq("signal: only the void", [r.buffer, loose(x, z).length], ["dirtx7", 0]);
  } },
]);
