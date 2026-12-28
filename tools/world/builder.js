// Builds the showcase world: everything of the add-on on flat ground. Runs once on the server, see build_world.py; the finished world does not contain it.
import { ItemStack, BlockTypes, EntityTypes, system, world } from "@minecraft/server";
import { instAt } from "../core/world.js";
import { NS } from "../core/util.js";
import { build } from "../ui/multiblock.js";
import { toWorld, shapeOf } from "../machines/multiblock.js";
import { simulate } from "../machines/nuclear.js";
import { SHAPES } from "../data/shapes.js";
import { MACHINES } from "../data/machines.js";
import { FLUIDS } from "../data/fluids.js";
import { LIQUIDS } from "../data/liquids.js";
import { PIPES } from "../data/pipes.js";
import { RECIPES } from "../data/recipes.js";
import { NAMES } from "../data/book.js";

const log = (...a) => console.warn("SHOW " + a.join(" ")), wait = (n) => system.waitTicks(n), full = (i) => (i.includes(":") ? i : NS + i), short = (i) => i.replace(NS, "");
const STEAM = NS + "steam", WATER = "minecraft:water", [DOWN, UP, NORTH, SOUTH] = [0, 1, 2, 3];
let dim; const placed = {};
let G;                                                       // the first free layer
const at = (x, y, z) => ({ x, y: G + y, z }), block = (x, y, z) => dim.getBlock(at(x, y, z));
function set(x, y, z, id, states) {
  const b = block(x, y, z); b.setType(full(id));
  if (states) { let p = b.permutation; for (const [k, v] of Object.entries(states)) p = p.withState(k, v); b.setPermutation(p); }
  if (full(id).startsWith(NS)) placed[short(id)] = [x, G + y, z];
  return b;
}
const inst = (x, y, z) => instAt(block(x, y, z));
const put = (x, y, z, id, states) => { set(x, y, z, id, states); const i = inst(x, y, z); i.readStates?.(); return i; };
const facing = { north: { "minecraft:cardinal_direction": "north" }, south: { "minecraft:cardinal_direction": "south" } };
const machine = (x, z, id, y = 0) => put(x, y, z, id, MACHINES[id].face ? facing.north : undefined);
const areas = [];                                            // what gets a path before it
function sign(x, z, text, toSouth = false) {
  const b = set(x, 0, z, "minecraft:standing_sign", { ground_sign_direction: toSouth ? 0 : 8 }), s = b.getComponent("minecraft:sign");
  s.setText(text); s.setWaxed(true);
}
function path(x0, x1, z0, z1, id = "minecraft:smooth_stone") { for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) block(x, -1, z).setType(id); }
const wide = (n, step) => -Math.floor(((n - 1) * step) / 2);

// ------------------------------------------------------------------ contents: ingredients of a recipe that starts by itself
const first = (l) => (Array.isArray(l) ? l[0] : l), stackOf = (id, n) => new ItemStack(id, Math.min(n, new ItemStack(id, 1).maxAmount));
const real = (id) => { try { new ItemStack(id, 1); return true; } catch { return false; } };
function put_(boxes, list) {
  if (list.length > boxes.length) return false;
  list.forEach(([ids, n, p], k) => { const id = first(ids), max = new ItemStack(id, 1).maxAmount; const [h, q] = boxes[k]; h.setSlot(q, id, p === 0 ? n : Math.max(n, Math.floor(Math.min(64, max) / n) * n)); });
  return true;
}
function empty(m) { for (const h of m.view?.hatches ?? [m]) { for (let i = 0; i < h.n; i++) h.setSlot(i, "", 0); for (const f of h.fluids) { f.f = ""; f.a = 0; } h.contentsChanged?.(); h.fluidChanged?.(); } }
const GOOD = {                                               // what looks best on a picture
  assembler: /electronic_circuit|motor|robot/, centrifuge: /uranium|redstone|salt/, chemical_reactor: /polyethylene|synthetic|sulfuric/, compressor: /iron|steel|bronze/, cutting_machine: /rod|bolt/, distillery: /crude_oil/,
  electrolyzer: /chromium|salt|water|bauxite/, furnace: /materials/, macerator: /ore|raw/, mixer: /bronze|cupronickel|electrum|steel/, packer: /materials|nugget|dust/, polarizer: /magnetic/, wiremill: /copper|tin|electrum/, unpacker: /materials/,
  blast_furnace: /steel|aluminum|silicon/, distillation_tower: /crude_oil/, fusion_reactor: /deuterium_tritium/, heat_exchanger: /lava/, implosion_compressor: /iridium/, quarry: /./, vacuum_freezer: /./,
};
function candidates(type, eu) {
  const good = GOOD[type] ?? /./, score = (r) => (good.test(r[0]) ? 100 : 0) + (r[2] >= 200 ? 20 : 0) + 3 * (r[3].length + r[4].length + r[5].length + r[6].length) - (/^(dyes|minecraft\/|compat)/.test(r[0]) ? 60 : 0);
  return RECIPES[type].filter((r) => r[1] <= eu && (r[2] >= 40 || type === "implosion_compressor") && [...r[3], ...r[4]].every((o) => real(first(o[0])))).sort((a, b) => score(b) - score(a));
}
/** Tries recipes until the machine runs. */
async function feed(m, type, eu, boxes, tanks, only) {
  let n = 0;
  for (const r of candidates(type, eu)) {
    if (only && !only(r)) continue;
    const list = tanks(r); if (!list || list.length < r[5].length || r[3].length > boxes().length) continue;
    if (++n > 14) break;
    empty(m); put_(boxes(), r[3]);
    r[5].forEach(([f], k) => { const x = list[k]; Object.assign(x, { f, a: x.h.tankCap(x.i ?? x.h.fluids.indexOf(x)) }); x.h.fluidChanged(); });
    for (const h of m.view?.hatches ?? [m]) h.contentsChanged?.();
    const steam = steamOf(m); if (steam) { Object.assign(steam, { f: STEAM, a: steam.h.tankCap(steam.h.fluids.indexOf(steam)) }); steam.h.fluidChanged(); }
    for (let k = 0; k < 40; k++) { await wait(1); if (m.crafter.recipe && m.crafter.used > 0) { log("runs", short(m.id), m.crafter.recipe[0]); m.shown_ = m.crafter.recipe; return r; } }
  }
  log("IDLE", short(m.id), type); return undefined;
}
const steamOf = (m) => (m.view && m.view !== m ? (/steam/.test(m.d.k) ? m.view.hatches.find((h) => h.steamy)?.fluids[0] : undefined) : m.fluids.find((_, k) => m.fluidLockOf(k) === STEAM));

// ------------------------------------------------------------------ the parts of the world
const jobs = [];
function steamMachines(z) {
  const ids = Object.keys(MACHINES).filter((i) => MACHINES[i].k === "steam"), x0 = wide(ids.length, 2);
  sign(x0 - 2, z, "Máquinas\na vapor\nSteam\nmachines");
  // one pipe behind all of them brings steam that never ends
  for (let x = x0; x <= x0 + (ids.length - 1) * 2; x++) set(x, 0, z + 1, "fluid_pipe");
  const t = put(x0 - 1, 0, z + 1, "creative_tank"); t.res = STEAM; t.amount = 1; t.changed();
  ids.forEach((id, k) => {
    const x = x0 + 2 * k, m = machine(x, z, id); m.setOutput(DOWN);
    jobs.push(async () => { inst(x, 0, z + 1).nodes[0].connect(NORTH); await feed(m, m.d.type, m.d.max, () => Array.from({ length: m.d.ni }, (_, q) => [m, q]), () => m.fluids.slice(0, m.d.nf).filter((_, q) => m.fluidLockOf(q) !== STEAM).map((f) => Object.assign(f, { h: m }))); });
  });
  jobs.push(async () => { const w = inst(x0, 0, z + 1).nodes[0].connect(4); w.m = 2; });
}
function electricMachines(z) {
  const ids = [...Object.keys(MACHINES).filter((i) => MACHINES[i].k === "electric"), "replicator"], x0 = wide(ids.length, 2);
  sign(x0 - 2, z, "Máquinas\nelétricas\nElectric\nmachines");
  ids.forEach((id, k) => {
    const x = x0 + 2 * k, m = machine(x, z, id); m.setOutput(DOWN); set(x, 0, z + 1, "creative_storage_unit");
    if (id === "replicator") jobs.push(async () => { Object.assign(m.fluids[0], { f: NS + "uu_matter", a: m.tankCap(0) }); m.fluidChanged(); m.setSlot(0, "minecraft:diamond", 1); m.contentsChanged(); });
    else jobs.push(() => feed(m, m.d.type, m.d.max, () => Array.from({ length: m.d.ni }, (_, q) => [m, q]), () => m.fluids.slice(0, m.d.nf).map((f) => Object.assign(f, { h: m }))));
  });
}
function power(z) {
  const of = (...k) => Object.keys(MACHINES).filter((i) => k.includes(MACHINES[i].k)), ids = [...of("boiler"), ...of("generator"), ...of("storage_unit"), "creative_storage_unit", ...of("transformer"), "configurable_chest", "configurable_tank"], x0 = wide(ids.length, 2);
  sign(x0 - 2, z, "Energia\n\nPower");
  ids.forEach((id, k) => {
    const m = machine(x0 + 2 * k, z, id);
    jobs.push(async () => {
      if (m.d.out) m.setOutput(UP);
      if (m.d.k === "boiler") { m.setSlot(0, "minecraft:coal", 64); Object.assign(m.fluids[0], { f: WATER, a: m.tankCap(0) }); }
      if (m.d.k === "generator") Object.assign(m.fluids[0], { f: /steam/.test(id) ? STEAM : NS + "diesel", a: m.tankCap(0) });
      if (/storage_unit|transformer/.test(m.d.k)) m.eu = Math.floor(m.capacity() * 0.75);
      if (m.d.k === "chest") ["iron_plate", "copper_plate", "steel_gear", "motor", "electronic_circuit", "tin_cable", "bronze_ingot", "titanium_ingot"].filter((i) => real(NS + i)).forEach((i, q) => m.setSlot(q, NS + i, 16 + 4 * q));
      if (m.d.k === "fluid_chest") Object.keys(FLUIDS).filter((_, q) => q % 6 === 0).slice(0, 9).forEach((f, q) => Object.assign(m.fluids[q], { f, a: 6000 + 1000 * q }));
      m.contentsChanged?.(); m.fluidChanged(); m.dirty = true;
    });
  });
}
function pumps(z) {
  const ids = ["bronze_water_pump", "steel_water_pump", "electric_water_pump"], x0 = wide(3, 6);
  sign(x0 - 4, z, "Bombas\nde água\nWater\npumps");
  ids.forEach((id, k) => {
    const x = x0 + 6 * k; path(x - 2, x + 2, z - 2, z + 2, "minecraft:stone_bricks");
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) block(x + a, -1, z + b).setType(WATER);
    const m = machine(x, z, id, -1); m.setOutput(UP);
    if (k === 2) { block(x, -2, z).setType(NS + "creative_storage_unit"); }
    else jobs.push(async () => { Object.assign(m.fluids[0], { f: STEAM, a: m.tankCap(0) }); m.fluidChanged(); });
  });
}
function hatches(z) {
  const ids = Object.keys(MACHINES).filter((i) => MACHINES[i].ht), half = Math.ceil(ids.length / 2);
  ids.forEach((id, k) => { const row = k < half ? 0 : 1, x = wide(half, 2) + 2 * (k % half); machine(x, z + 4 * row, id); });
  sign(wide(half, 2) - 2, z, "Escotilhas\n\nHatches");
}
function row(z, title, ids, step = 1, high = 1, fn) {
  const cols = Math.ceil(ids.length / high), x0 = wide(cols, step);
  if (title) sign(x0 - 2, z, title);
  ids.forEach((id, k) => { const x = x0 + step * Math.floor(k / high), y = k % high; set(x, y, z, id); fn?.(id, x, y, z, k); });
}

// ---------------- multiblocks
const DRY = new Set(["large_tank"]);
async function multiblock(id, x, z) {
  const s = shapeOf(id, 0), d = MACHINES[id], low = Math.min(0, ...s.b.map((c) => c[1])), c = put(x, -low, z, id, facing.south);
  const used = new Set(), key = (q) => q.slice(0, 3).join();
  const world_ = (q) => { const w = toWorld(SOUTH, q[0], q[1], q[2]); return [x + w[0], -low + w[1], z + w[2]]; };
  const taken = new Set(["0,0,0", ...s.b.map(key)]), SIDES = [[NORTH, 0, 0, 1], [4, -1, 0, 0], [5, 1, 0, 0], [UP, 0, 1, 0]];
  /** Where something can stand beside this cell and feed it. Behind the front the shape goes north. */
  const outside = (q) => SIDES.find(([, a, b, e]) => !taken.has([q[0] + a, q[1] + b, q[2] + e].join()));
  build(c);
  /** A hatch of this kind: at the back when something stands behind it, else as near to the front as it goes. */
  const hatch = (kind, back) => {
    const ht = MACHINES[kind].ht, l = s.b.filter((q) => q[4] >= 0 && s.h[q[4]].includes(ht) && !used.has(key(q)) && (!back || outside(q)));
    l.sort((a, b) => (back ? SIDES.indexOf(outside(a)) - SIDES.indexOf(outside(b)) : a[2] - b[2]) || Math.abs(a[1] + low) - Math.abs(b[1] + low) || a[0] - b[0]);
    const q = l[0]; if (!q) throw new Error(`${id}: no place for ${kind}`); used.add(key(q));
    const h = put(...world_(q), kind); if (back) { const [dir, a, b, e] = outside(q), n = [q[0] + a, q[1] + b, q[2] + e]; taken.add(n.join()); h.place = world_(n); h.from = dir; } return h;
  };
  /** A liquid that never ends: the hatch draws it out of a creative tank behind it. */
  const supply = (f, kind) => {
    const h = hatch(kind, true), [a, b, e] = h.place, t = put(a, b, e, "creative_tank"); t.res = f; t.amount = 1; t.changed();
    h.setOutput(h.from); h.setAuto(false, true); Object.assign(h.fluids[0], { f, a: h.tankCap(0) }); h.fluidChanged(); return h;
  };
  const power_ = (kind) => { const h = hatch(kind, true), [a, b, e] = h.place; set(a, b, e, "creative_storage_unit"); return h; };
  const ready = async () => { c.touchShape(); for (let i = 0; i < 40 && !c.matched; i++) await wait(1); if (!c.matched) log("BROKEN", id, JSON.stringify(c.missing(4).map((m) => [m.x - c.x, m.y - c.y, m.z - c.z, m.want]))); };
  if (id === "large_tank") {
    const h = hatch("large_tank_hatch"); void h; await ready();
    Object.assign(c.fluids[0], { f: NS + "diesel", a: Math.floor(c.volume * 0.8) }); c.fluidChanged();
  } else if (id === "nuclear_reactor") {
    const top = Math.max(...s.b.filter((q) => q[4] >= 0).map((q) => q[1])), LE = NS + "le_uranium_fuel_rod", C = NS + "carbon_large_plate", D = NS + "cadmium_control_rod", X = NS + "small_heat_exchanger", W = WATER;
    const PLANS = [
      { "0,2": LE + "_double", "1,2": W, "-1,2": W, "0,1": C, "0,3": C, "1,1": W, "-1,1": W, "1,3": W, "-1,3": W },
      { "0,2": LE, "1,2": C, "-1,2": C, "0,1": C, "0,3": C, "1,1": W, "-1,1": W, "1,3": W, "-1,3": W },
      { "0,2": LE + "_double", "1,2": C, "-1,2": X, "0,1": C, "0,3": D, "1,1": W, "-1,1": W, "1,3": W, "-1,3": W },
      { "0,2": LE, "1,2": W, "-1,2": W, "0,1": LE, "0,3": C, "1,1": W, "-1,1": W, "1,3": W, "-1,3": D },
    ];
    // which arrangement gets warm and still stays in one piece when nobody looks after it?
    let good; const load = (hs, plan) => { for (const [h, k] of hs) { const v = plan[k]; h.setSlot(0, "", 0); for (const f of h.fluids) { f.f = ""; f.a = 0; } if (FLUIDS[v]) Object.assign(h.fluids[0], { f: v, a: 64000 }); h.scan(); if (!FLUIDS[v]) { h.cont.setItem(0, stackOf(v, 1)); h.scan(); } h.contentsChanged(); h.fluidChanged(); h.heat = 0; } };
    for (const plan of PLANS) {
      const hs = Object.entries(plan).map(([k, v]) => { const [a, b] = k.split(",").map(Number); return [put(...world_([a, top, b]), FLUIDS[v] ? "nuclear_fluid_hatch" : "nuclear_item_hatch"), k]; });
      await ready(); load(hs, plan); await wait(2);
      let hot = 0; const l = []; for (let k = 0; k < 24000; k++) { simulate(c, c.efficiency, true); for (const [h] of hs) hot = Math.max(hot, h.temp ?? 0); if (k % 400 === 0) await wait(1); if (k % 6000 === 5999) l.push(hs.map(([h]) => Math.round(h.temp))); }
      const whole = hs.every(([h, k]) => FLUIDS[plan[k]] || h.types[0] === plan[k]); log("reactor", whole, Math.round(hot), JSON.stringify(l), JSON.stringify(hs.map(([h]) => h.fluids[0]?.a ?? h.types[0])));
      if (whole && hot > 150) { good = plan; load(hs, plan); break; }
    }
    if (!good) log("BROKEN reactor");
  } else if (d.k === "mb_boiler") {
    supply(/high_pressure/.test(id) ? NS + "high_pressure_water" : WATER, "advanced_fluid_input_hatch"); const i = hatch("advanced_item_input_hatch"); hatch("highly_advanced_fluid_output_hatch"); await ready();
    for (let q = 0; q < i.n; q++) i.setSlot(q, "minecraft:coal_block", 64); i.contentsChanged();
  } else if (d.k === "mb_generator") {
    supply(id === "large_steam_turbine" ? STEAM : id === "plasma_turbine" ? NS + "helium_plasma" : NS + "diesel", "highly_advanced_fluid_input_hatch"); hatch("superconductor_energy_output_hatch"); await ready();
  } else {
    const steamy = d.k === "mb_steam", eu = steamy ? 4 : id === "fusion_reactor" ? 1e9 : id === "electric_blast_furnace" ? 32 : 128;
    const can = (kind) => s.h.some((l) => l.includes(kind)), r = candidates(d.type, eu).find((q) => (!q[3].length || can("item_input")) && (!q[5].length || can("fluid_input")) && (id !== "steam_quarry" || /copper/.test(q[0])) && (id !== "electric_quarry" || /titanium|stainless/.test(q[0])) && (id !== "oil_drilling_rig" || /crude/.test(q[0])));
    log("recipe", id, r[0]);
    if (steamy) supply(STEAM, "advanced_fluid_input_hatch").steamy = true;
    else power_(id === "fusion_reactor" ? "superconductor_energy_input_hatch" : "hv_energy_input_hatch");
    const seen = []; for (const [f] of r[5]) { if (seen.includes(f)) { const h = supply(f, "advanced_fluid_input_hatch"); void h; } else { seen.push(f); supply(f, "advanced_fluid_input_hatch"); } }
    const items = r[3].length || can("item_input") ? hatch("highly_advanced_item_input_hatch") : undefined;
    if (can("item_output")) hatch("highly_advanced_item_output_hatch");
    const outs = id === "distillation_tower" ? 1 : r[6].length; for (let k = 0; k < outs; k++) hatch("turbo_fluid_output_hatch");
    await ready();
    if (items) { r[3].forEach(([ids, n, p], q) => { const i = first(ids), max = new ItemStack(i, 1).maxAmount; items.setSlot(q, i, p !== undefined ? Math.min(max, 16) : Math.floor(Math.min(64, max) / n) * n); }); if (id === "implosion_compressor") for (let q = r[3].length; q < items.n; q++) { const i = first(r[3][q % r[3].length][0]); items.setSlot(q, i, 64); } items.contentsChanged(); }
    for (let k = 0; k < 100 && !(c.crafter.recipe && c.crafter.used > 0); k++) await wait(1);
    log(c.crafter.recipe ? "runs" : "IDLE", id, c.crafter.recipe?.[0] ?? "");
  }
  log(c.matched ? "stands" : "BROKEN", id);
}

world.afterEvents.worldLoad.subscribe(async () => {
  try {
    dim = world.getDimension("overworld"); await wait(20);
    await world.tickingAreaManager.createTickingArea("show", { dimension: dim, from: { x: -72, y: 0, z: -48 }, to: { x: 71, y: 0, z: 111 } });
    { const col = []; for (let y = -64; y < 100; y++) { const b = dim.getBlock({ x: 0, y, z: 0 }); if (!b.isAir) col.push([y, b.typeId]); } log("column", JSON.stringify(col)); G = col.length ? col[col.length - 1][0] + 1 : undefined; }
    if (G === undefined) throw new Error("no ground");
    log("ground", G, dim.getBlock({ x: 0, y: G - 1, z: 0 }).typeId);
    Object.assign(world.gameRules, { doMobSpawning: false, doDayLightCycle: false, doWeatherCycle: false, doFireTick: false, mobGriefing: false, keepInventory: true, doTraderSpawning: false, doInsomnia: false, tntExplodes: false, spawnRadius: 0, randomTickSpeed: 0, showCoordinates: false, commandBlockOutput: false });
    world.setTimeOfDay(6000); dim.setWeather("Clear"); world.setDefaultSpawnLocation({ x: 0, y: G, z: 0 });
    for (const e of dim.getEntities()) if (e.typeId !== "minecraft:player") e.remove();
    path(-52, 52, -3, 3);
    // ---- to the north the multiblocks, each in its smallest size, front to the path
    const small = ["coke_oven", "steam_blast_furnace", "steam_quarry", "large_steam_boiler", "advanced_large_steam_boiler", "high_pressure_large_steam_boiler", "high_pressure_advanced_large_steam_boiler", "electric_blast_furnace", "electric_quarry", "vacuum_freezer", "distillation_tower", "pressurizer", "implosion_compressor"];
    const large = [["large_tank", -36], ["heat_exchanger", -29], ["large_diesel_generator", -22], ["large_steam_turbine", -15], ["plasma_turbine", -8], ["oil_drilling_rig", 1], ["nuclear_reactor", 12], ["fusion_reactor", 28]];
    const missing = Object.keys(SHAPES).filter((i) => !small.includes(i) && !large.some((l) => l[0] === i)); if (missing.length) log("ERROR no place for", missing);
    path(-52, 52, -22, -20);
    for (const [k, id] of small.entries()) await multiblock(id, (k - 6) * 7, -7);
    for (const [id, x] of large) await multiblock(id, x, -26);
    sign(-3, -5, "Multiblocos\n\nMultiblocks", true); sign(-3, -23, "Multiblocos\ngrandes\nLarge\nmultiblocks", true);
    // ---- to the south everything else
    const all = BlockTypes.getAll().map((b) => b.id).filter((i) => i.startsWith(NS)).map(short), hidden = /(_with_pipe|_with_bus)$|^pipe_(bundle|station)$/;
    const liquids = Object.keys(LIQUIDS).map(short), ores = all.filter((i) => /_ore$/.test(i) && !i.startsWith("deepslate_")).sort();
    const x0 = wide(ores.length, 1); sign(x0 - 2, 7, "Minérios\n\nOres");
    ores.forEach((id, k) => { set(x0 + k, 0, 7, id); set(x0 + k, 1, 7, all.includes("deepslate_" + id) ? "deepslate_" + id : id); });
    steamMachines(13); electricMachines(20); power(27); pumps(35); hatches(42);
    const STUFF = ["iron", "bronze", "steel", "aluminum", "stainless_steel", "titanium", "quantum", "creative"], IN = ["minecraft:iron_ingot", NS + "bronze_ingot", NS + "steel_ingot", NS + "aluminum_ingot", NS + "stainless_steel_ingot", NS + "titanium_ingot", "minecraft:diamond", "minecraft:gold_ingot"], FL = [WATER, "minecraft:lava", NS + "crude_oil", NS + "diesel", NS + "sulfuric_acid", NS + "steam", NS + "uu_matter", NS + "helium_plasma"];
    row(53, "Barris\ne tanques\nBarrels\nand tanks", [...STUFF.map((i) => i + "_barrel"), ...STUFF.map((i) => i + "_tank"), "trash_can", "forge_hammer", "industrial_tnt", "nuke", "energy_p2p_tunnel"], 2, 1, (id, x, y, z, k) => {
      if (k >= 16) return; const s = inst(x, y, z), res = k < 8 ? IN[k] : FL[k - 8];
      if (id.startsWith("creative")) { s.res = res; s.amount = 1; s.changed(); } else s.put(res, Math.max(1, Math.floor(Math.min(s.capacity(res), 1e12) * 0.7)));
    });
    const lines = Object.keys(PIPES).filter((i) => !/^(\w+_)?(item|fluid)_pipe$|me_wire$/.test(i)), colours = Object.keys(PIPES).filter((i) => !lines.includes(i));
    const wires = all.filter((i) => /me_wire$/.test(i)), three = (z, title, ids) => { const a = wide(ids.length, 2); sign(a - 2, z, title); ids.forEach((id, k) => { for (let q = 0; q < 3; q++) set(a + 2 * k, 0, z + q, id); }); };
    three(58, "Cabos\n\nCables", lines); three(64, "Canos\nde itens\n\nItem pipes", colours.filter((i) => /item_pipe$/.test(i))); three(70, "Canos\nde fluidos\n\nFluid pipes", colours.filter((i) => /fluid_pipe$/.test(i))); three(76, "Fios ME\n\nME wires", wires);
    const rest = () => all.filter((i) => !hidden.test(i) && !liquids.includes(i) && !placed[i]);
    const metal = rest().filter((i) => /_block$/.test(i)); row(82, "Blocos\n\nBlocks", metal, 1, 2); row(87, "Carcaças\ne bobinas\nCasings\nand coils", all.filter((i) => /casing|hull|coil|bricks|chamber|_pipe$/.test(i) && !hidden.test(i) && !PIPES[i]), 2);
    const left = rest(); if (left.length) { row(91, "Outros\n\nOthers", left, 2); log("others", left); }
    // ---- fluids: a tank for each, and those that can be poured out in the ground
    const fl = Object.keys(FLUIDS); row(96, "Todos\nos fluidos\n\nAll fluids", fl.map(() => "aluminum_tank"), 1, 3, (id, x, y, z, k) => inst(x, y, z).put(fl[k], 48000));
    const lx = wide(liquids.length, 2); sign(lx - 2, 101, "Líquidos\nno chão\n\nLiquids"); path(lx - 1, lx + 2 * liquids.length - 1, 100, 102, "minecraft:stone_bricks"); liquids.forEach((id, k) => { set(lx + 2 * k, -1, 101, id); });
    // ---- every item, in barrels
    const items = Object.keys(NAMES).filter(real), boxes = Math.ceil(items.length / 27), cols = Math.ceil(boxes / 3), bx = wide(cols, 1); sign(bx - 2, 106, "Todos\nos itens\n\nAll items"); log("items", items.length, "of", Object.keys(NAMES).length);
    for (let b = 0; b < boxes; b++) {
      const box = set(bx + Math.floor(b / 3), 2 - (b % 3), 106, "minecraft:barrel", { facing_direction: NORTH }).getComponent("minecraft:inventory").container;
      items.slice(b * 27, b * 27 + 27).forEach((i, q) => box.setItem(q, stackOf(i, 64)));
    }
    await wait(5);
    // the trader who works at the forge hammer, in a pen
    { const p = placed.forge_hammer, x = p[0] + 14, z = p[2]; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (a || b) set(x + a, 0, z + b, "minecraft:oak_fence");
      const e = dim.spawnEntity(NS + "industrialist", { x: x + 0.5, y: G, z: z + 0.5 }); e.setDynamicProperty("mi:hammer", p.join()); e.setRotation({ x: 0, y: 180 }); }
    await Promise.all(jobs.map((j) => j().catch((e) => log("ERROR", e, e.stack))));
    await wait(60);
    const no = all.filter((i) => !hidden.test(i) && dim.getBlock({ x: placed[i]?.[0] ?? 0, y: placed[i]?.[1] ?? 0, z: placed[i]?.[2] ?? 0 })?.typeId !== NS + i);
    log("MISSING", JSON.stringify(no), "of", all.length);
    for (const e of dim.getEntities({ type: "minecraft:item" })) e.remove();
    world.tickingAreaManager.removeTickingArea("show");
    dim = world.getDimension("overworld"); await wait(20);
  } catch (e) { log("ERROR", e, e.stack); }
  log("END");
});
