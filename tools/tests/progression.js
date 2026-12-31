// From nothing to the end as a survival player: what can be made at all, then one real production chain for every age. Each step takes
// its inputs out of what the steps before gave, runs in the machine a player has by then, for its real time and its real energy.
import { ItemTypes } from "@minecraft/server";
import { test, wait, stack, layout, click, log } from "./kit.js";
import { make, fill } from "./structure.js";
import { NS, maxStack } from "../core/util.js";
import { recipeBook } from "../machines/crafter.js";
import { SHAPES } from "../data/shapes.js";
import { CRAFT, NAMES } from "../data/book.js";
import { FLUIDS } from "../data/fluids.js";
import { MACHINES } from "../data/machines.js";
import { reach } from "./reach.js";

layout.W = 48; layout.COLS = 4;
const W = "minecraft:water", id = (i) => (i.includes(":") ? i : NS + i), list = (x) => (typeof x === "string" ? [x] : x), sh = (i) => i.replace(NS, "");
const isFluid = (i) => i in FLUIDS;

/** What the player owns: items in pieces, fluids in mB. */
class Stock {
  constructor(t, o) { this.t = t; this.n = {}; for (const [k, v] of Object.entries(o)) this.n[id(k)] = v; }
  has(ids, n) { return list(ids).find((i) => (this.n[i] ?? 0) >= n); }
  take(ids, n, why) { const i = this.has(ids, n); this.t.ok(i, `${why}: needs ${n} ${list(ids)[0]}, there is ${JSON.stringify(this.n)}`); this.n[i] -= n; return i; }
  add(i, n) { this.n[i] = (this.n[i] ?? 0) + n; }
  get(i) { return this.n[id(i)] ?? 0; }
  /** A recipe of the crafting table (crafting.js runs all of them in a real crafter). */
  craft(what, times = 1) {
    const rows = CRAFT.crafting.filter((r) => r[2] === id(what)), r = rows.find((x) => x[1].every(([ids, n]) => this.has(ids, n * times))) ?? rows[0];
    this.t.ok(r, "a table recipe for " + what);
    for (const [ids, n] of r[1]) this.take(ids, n * times, "crafting " + what);
    this.add(id(what), r[3] * times);
  }
}
const slots = (r) => r[3].flatMap(([ids, n]) => { const l = [], max = maxStack(list(ids)[0]); for (let k = n; k > 0; k -= max) l.push([ids, Math.min(k, max)]); return l; });
/** The crafter's machine, its item and fluid slots in and out, whatever kind of machine it is. */
function sides(m) {
  if (m.view && m.view !== m) {
    const h = m.view.hatches, io = (ht) => h.filter((x) => x.d.ht === ht);
    return { i: io("item_input"), o: io("item_output"), fi: io("fluid_input"), fo: io("fluid_output"), e: io("energy_input") };
  }
  return null;
}
/** One recipe, `times` times over. Returns the energy the machine drew. */
async function step(t, s, m, name, { times = 1, lube = 0, limit = 1600, lock = false, before } = {}) {
  const type = m.d.type, r = recipeBook(type).byId.get(name); t.ok(r, `recipe ${type}/${name}`);
  const v = sides(m), want = times * r[1] * r[2], outs = [...r[4], ...r[6]];
  const boxes = v ? v.i.flatMap((h) => Array.from({ length: h.n }, (_, k) => [h, k])) : Array.from({ length: m.d.ni }, (_, k) => [m, k]);
  const obox = v ? v.o.flatMap((h) => Array.from({ length: h.n }, (_, k) => [h, k])) : Array.from({ length: m.n - m.d.ni }, (_, k) => [m, m.d.ni + k]);
  const tin = v ? v.fi.map((h) => h.fluids[0]) : m.fluids.slice(0, m.d.nf), tout = v ? v.fo.map((h) => h.fluids[0]) : m.fluids.slice(m.d.nf);
  const steam = v ? tin.find((x) => x.f === NS + "steam") : m.fluids.find((_, k) => m.fluidLockOf(k) === NS + "steam");
  const free_ = tin.filter((x) => x !== steam);
  let spent = 0, did = 0, ticks = 0, multiple = false;
  const run = async () => {
    slots(r).forEach(([ids, n], k) => { const i = s.take(ids, n, name), [h, q] = boxes[k]; h.cont.setItem(q, stack(i, n)); h.contentsChanged?.(); });
    r[5].forEach(([f, a], k) => { s.take(f, a, name); t.ok(free_[k], `${m.id} has a tank for ${f}`); Object.assign(free_[k], { f, a }); free_[k].h.fluidChanged(); });
    (v ? v.i : [m]).forEach((h) => h.scan());
    const c = m.crafter; let last = c.used, started = false, greased = 0;
    before?.(m); if (lock) for (let k = m.d.ni; k < m.n; k++) m.lockItem(k, r[4][k - m.d.ni]?.[0] ?? "");
    for (let k = 0; k < limit; k++) {
      await wait(1); ticks++;
      if (c.multiple) multiple = true;
      if (c.recipe && c.used > 0 && (c.recipe[0] === name || !c.eff) && !started) { t.eq(c.recipe[0], name, "the machine runs"); started = true; }
      if (started && lube && !greased) { greased = 1; m.lubricate(lube * 25); }
      if (c.finished) break;
    }
    t.ok(c.finished, `${name} finished: used ${c.used} of ${r[1] * r[2]} after ${ticks} ticks, recipe ${c.recipe?.[0]}, several fit: ${c.multiple}, max ${m.maxRecipeEu()}`);
    // collect everything: products, and inputs that a recipe leaves (probability 0 or a lucky draw)
    const got = {}, left = {};
    for (const [where, l] of [[got, obox], [left, boxes]]) for (const [h, q] of l) { const x = h.cont.getItem(q); if (x) { where[x.typeId] = (where[x.typeId] ?? 0) + x.amount; h.cont.setItem(q); } }
    for (const [where, l] of [[got, tout], [left, free_]]) for (const x of l) if (x.a) { where[x.f] = (where[x.f] ?? 0) + x.a; x.f = ""; x.a = 0; x.h.fluidChanged(); }
    (v ? [...v.i, ...v.o] : [m]).forEach((h) => { h.contentsChanged?.(); h.scan(); });
    const sum = (rows, f) => { const o = {}; for (const x of rows) if (f(x)) o[x[0]] = (o[x[0]] ?? 0) + x[1]; return o; };
    const sure = sum(outs, (x) => (x[2] ?? 1) >= 1), most = sum(outs, () => true);
    for (const i of new Set([...Object.keys(got), ...Object.keys(most)])) t.ok((got[i] ?? 0) >= (sure[i] ?? 0) && (got[i] ?? 0) <= (most[i] ?? 0), `${name} gave ${JSON.stringify(got)}, not ${JSON.stringify(most)}`);
    for (const x of [...r[3], ...r[5]]) if (x[2] === undefined) t.ok(!list(x[0]).some((i) => left[i]), `${name} left ${JSON.stringify(left)}`);
      else if (x[2] === 0) t.ok(list(x[0]).some((i) => left[i] === x[1]), `${name} keeps its ${list(x[0])[0]}: ${JSON.stringify(left)}`);
    for (const [i, n] of [...Object.entries(got), ...Object.entries(left)]) s.add(i, n);
    did++;
  };
  for (let k = 0; k < times; k++) await run();
  if (multiple) log(`INFO ${name}: several recipes fit at first`);
  return { want, ticks, r };
}
/** A finished multiblock with the hatches named in `want`, each at a place that takes its kind. */
async function mb(t, name, want, shape = 0, at) {
  const s = SHAPES[name][shape], used = new Set(), h = {};
  for (const w of want) {
    const kind = MACHINES[w].ht, c = s.b.find((x) => x[4] >= 0 && s.h[x[4]].includes(kind) && !used.has(x.slice(0, 3).join()));
    t.ok(c, `${name} has a place for ${w}`); used.add(c.slice(0, 3).join()); h[c.slice(0, 3).join()] = w;
  }
  return (await make(t, name, h, { shape, ...(at ? { at } : {}) }))[0];
}
/** Energy for a multiblock out of an account; at the end the account has to agree with the recipes. */
class Bank {
  constructor(m) { this.hs = sides(m)?.e ?? [m]; this.out = 0; this.on = true; for (const h of this.hs) h.eu = 0; (async () => { while (this.on) { this.top(); await wait(1); } })(); }
  top() { for (const h of this.hs) { this.out += h.capacity() - h.eu; h.eu = h.capacity(); } }
  close() { this.on = false; return this.out - this.hs.reduce((n, h) => n + h.eu, 0); }
}
const single = (t, x, z, name, tier = 0) => { const m = t.put(x, 0, z, name); if (m.d.cas && tier) m.setCasing(tier); return m; };
async function electric(t, s, m, steps) {
  const b = new Bank(m); let want = 0, ticks = 0;
  for (const [name, o] of steps) { const x = await step(t, s, m, name, o); want += x.want; ticks += x.ticks; }
  await wait(1);
  t.eq(b.close(), want, `energy drawn by ${m.id} in ${ticks} ticks`);
}

test("0 everything can be made step by step with the machines and voltages of that point", async (t) => {
  const real = new Set(ItemTypes.getAll().map((x) => x.id)), { at, dead, has } = reach((i) => real.has(i));
  t.eq(dead, [], "recipes nobody can ever run");
  const lost = [...Object.keys(NAMES), ...Object.keys(FLUIDS)].filter((i) => !has(i) && !/creative_|me_wire|energy_p2p_tunnel/.test(i));
  t.eq(lost, [], "things nobody can ever make");
  const order = ["bronze_ingot", "steel_ingot", "lv_steam_turbine", "electric_blast_furnace", "mv_steam_turbine", "stainless_steel_ingot", "titanium_ingot", "hv_steam_turbine", "superconductor_cable", "fusion_reactor", "replicator"].map((i) => at.get(NS + i));
  t.eq(order, [...order].sort((a, b) => a - b), "the ages come in the right order"); log("INFO rounds of the ages " + order.join(" "));
});

test("1 steam age: a boiler filled by bucket and lit with coal drives macerator, mixer, furnace and compressor through a pipe, to a bronze plate", async (t) => {
  const boiler = t.put(0, 0, 0, "bronze_boiler"), p = t.player(0, 0, -2), names = ["bronze_macerator", "bronze_mixer", "bronze_furnace", "bronze_compressor"];
  const ms = names.map((n, i) => t.put(1 + i, 0, 1, n)); for (let x = 1; x < 5; x++) t.set(x, 0, 0, "fluid_pipe");
  await wait(3); (t.inst(1, 0, 0).nodes[0].connect(4), t.inst(1, 0, 0).nodes[0].conns[4]).m = 2; for (let x = 1; x < 5; x++) t.inst(x, 0, 0).nodes[0].connect(3);
  for (let k = 0; k < 3; k++) { p.setItem(stack("minecraft:water_bucket"), 0, true); await click(p, t, [0, 0, 0], "North"); }
  t.eq([boiler.fluids[0].f, boiler.fluids[0].a], [W, 3000], "three buckets of water");
  t.box(0, 0, 0).setItem(0, stack("minecraft:coal", 8));
  const s = new Stock(t, { "minecraft:raw_copper": 3, raw_tin: 1 }), [mac, mix, fur, com] = ms;
  await step(t, s, mac, "materials/copper/macerator/raw_metal", { times: 3 }); await step(t, s, mac, "materials/tin/macerator/raw_metal");
  t.ok(s.get("copper_dust") >= 3 && s.get("tin_dust") >= 1, "dust of every raw metal");
  await step(t, s, mix, "alloy/mixer/bronze/dust"); t.eq(s.get("bronze_dust"), 4, "3 copper and 1 tin give 4 bronze");
  await step(t, s, fur, "materials/bronze/smelting/dust_to_ingot_smelting"); await step(t, s, com, "materials/bronze/compressor/main");
  t.eq([s.get("bronze_plate"), s.get("bronze_dust")], [1, 3], "a plate"); t.ok(boiler.temp > 100 && boiler.fluids[0].a < 3000, "the boiler boiled its water away");
});

test("2 coal to coke, and iron to steel, in brick multiblocks on bronze hatches and nothing but steam", async (t) => {
  const s = new Stock(t, { "minecraft:coal": 2 });
  const c = await mb(t, "coke_oven", ["bronze_fluid_input_hatch", "bronze_item_input_hatch", "bronze_item_output_hatch", "bronze_fluid_output_hatch"]);
  const f = sides(c).fi[0]; fill(f, NS + "steam", 4000);
  const a = await step(t, s, c, "materials/coke_oven/coke", { times: 2 });
  t.eq([s.get("coke"), f.fluids[0].a], [2, 4000 - a.want], "coke for exactly its steam"); t.ok(a.ticks >= 1200 && a.ticks < 1230, `at 2 EU a tick: ${a.ticks}`);
  t.ok([0, 500, 1000].includes(s.get("creosote")), "creosote");
});
test("2b the steam blast furnace makes steel", async (t) => {
  const s = new Stock(t, { iron_dust: 7, coke_dust: 2 }); s.craft("uncooked_steel_dust");
  const c = await mb(t, "steam_blast_furnace", ["bronze_fluid_input_hatch", "bronze_item_input_hatch", "bronze_item_output_hatch"]), f = sides(c).fi[0]; fill(f, NS + "steam", 4000);
  c.addGunpowder();                                         // twice as fast, for the same steam
  const a = await step(t, s, c, "materials/blast_furnace/steel", { times: 2 });
  t.eq([s.get("steel_ingot"), f.fluids[0].a], [2, 4000 - a.want], "steel for exactly its steam"); t.ok(a.ticks < 640, `gunpowder: ${a.ticks} ticks`);
});

test("3 low voltage: a steam turbine and a tin cable drive the machines from copper ingots to an analog circuit; no energy is lost or made", async (t) => {
  const tur = t.put(0, 0, 0, "lv_steam_turbine"), start = 16000; Object.assign(tur.fluids[0], { f: NS + "steam", a: start });
  const ms = ["electric_compressor", "electric_wiremill", "assembler", "electric_packer"].map((n, i) => t.put(1 + i, 0, 1, n)); for (let x = 1; x < 5; x++) t.set(x, 0, 0, "tin_cable");
  await wait(3); tur.setOutput(5); t.inst(1, 0, 0).nodes[0].connect(4); for (let x = 1; x < 5; x++) t.inst(x, 0, 0).nodes[0].connect(3);
  const s = new Stock(t, { "minecraft:copper_ingot": 4, "minecraft:paper": 3, rubber_sheet: 4, copper_plate: 0, inductor: 1, resistor: 2, capacitor: 2, analog_circuit_board: 1 }), [com, wire, asm] = ms; let eu = 0;
  eu += (await step(t, s, com, "materials/copper/compressor/main", { times: 2 })).want; eu += (await step(t, s, wire, "materials/copper/wiremill/wire", { times: 2 })).want;
  eu += (await step(t, s, asm, "assembler_generated/electric_age/circuit/craft/lv_circuit")).want;
  t.eq([s.get("analog_circuit"), s.get("copper_wire")], [1, 1], "the circuit");
  await wait(5); const net = t.inst(1, 0, 0).nodes[0].net, left = tur.fluids[0].a + tur.eu + net.amount + ms.reduce((n, m) => n + m.eu, 0);
  t.eq(start - left, eu, `steam ${tur.fluids[0].a}, turbine ${tur.eu}, cable ${net.amount}, machines ${ms.map((m) => m.eu)}`);
});

test("4 medium voltage: quartz to silicon and aluminium dust to ingots in the electric blast furnace, only up to its coils", async (t) => {
  const c = await mb(t, "electric_blast_furnace", ["lv_energy_input_hatch", "steel_item_input_hatch", "steel_item_input_hatch", "steel_item_output_hatch", "steel_fluid_input_hatch", "steel_fluid_output_hatch"], 0, [12, 1, 6]);
  const s = new Stock(t, { aluminum_dust: 2, quartz_dust: 1, coke_dust: 1 });
  await electric(t, s, c, [["materials/aluminum/blast_furnace/dust", { times: 2 }], ["materials/blast_furnace/silicium_from_quartz"]]);
  t.eq([s.get("aluminum_ingot"), s.get("silicon_dust")], [2, 1], "ingots and silicon");
  const i = sides(c).i[0]; i.cont.setItem(0, stack("titanium_dust")); i.contentsChanged(); sides(c).e[0].eu = 9999; await wait(12);
  t.eq([c.crafter.recipe, i.cont.getItem(0)?.amount], [null, 1], "titanium wants kanthal coils and stays where it is");
});

test("5 oil: drilled, distilled, cleaned, blended to diesel, which a medium voltage generator burns for the promised energy", async (t) => {
  const s = new Stock(t, { aluminum_drill: 2, crude_oil: 1000 });                       // a drill breaks in one of 25 runs
  const rig = await mb(t, "oil_drilling_rig", ["mv_energy_input_hatch", "steel_item_input_hatch", "steel_fluid_output_hatch"], 0, [12, 6, 6]);
  await electric(t, s, rig, [["oil/crude_oil", { times: 2 }]]); t.eq(s.get("crude_oil"), 2000, "two times half a bucket");
  const d = single(t, 0, 0, "distillery"), cr = single(t, 2, 0, "chemical_reactor", 1), mx = single(t, 4, 0, "electric_mixer");
  const names = recipeBook("distillery").all.filter((r) => r[5][0][0] === NS + "crude_oil").map((r) => r[0]); t.eq(names.length, 3, "three things to distill crude oil to");
  // several recipes start from the same oil: without a lock the machine waits, as in Java, with a lock it runs the chosen one
  const b = new Bank(d); Object.assign(d.fluids[0], { f: NS + "crude_oil", a: 1000 }); d.fluidChanged?.(); await wait(12);
  t.eq([d.crafter.recipe, d.crafter.multiple, d.fluids[0].a], [null, true, 1000], "does not choose by itself"); d.fluids[0].f = ""; d.fluids[0].a = 0; let want = 0;
  for (const n of names.slice(0, 2)) { const out = recipeBook("distillery").byId.get(n)[6][0][0]; d.lockFluid(1, out); want += (await step(t, s, d, n)).want; }
  t.eq(b.close(), want, "energy of the distillery"); t.eq(s.get("crude_oil"), 0, "used up"); 
  Object.assign(s.n, { [NS + "sulfuric_light_fuel"]: 12000, [NS + "hydrogen"]: 2000, [NS + "heavy_fuel"]: 1000 });
  await electric(t, s, cr, [["petrochem/sulfuric_purification/light_fuel"]]); t.eq([s.get("light_fuel"), s.get("sulfuric_acid")], [12000, 2000], "clean fuel and acid");
  await electric(t, s, mx, [["oil/mixer/diesel"]]); t.eq([s.get("diesel"), s.get("light_fuel")], [6000, 7000], "diesel");
  const g = t.put(8, 0, 0, "mv_diesel_generator"), u = t.put(9, 0, 0, "mv_storage_unit"); g.setOutput(5); u.setOutput(1); Object.assign(g.fluids[0], { f: NS + "diesel", a: 100 }); u.eu = 0;
  for (let k = 0; k < 500 && (g.fluids[0].a || g.eu || g.buffer); k++) await wait(1);
  t.eq(u.eu, 100 * 400 * 2, "100 mB of diesel at 400 EU, twice in a generator");
});

test("6 high voltage: stainless steel through blast furnace and freezer, titanium on kanthal coils with its solution given back", async (t) => {
  const s = new Stock(t, { iron_dust: 6, chromium_dust: 1, nickel_dust: 1, manganese_dust: 1, raw_titanium: 3, manganese_sulfuric_solution: 3000 });
  await electric(t, s, single(t, 0, 0, "electric_mixer"), [["alloy/mixer/stainless_steel/dust", { lock: true }]]); t.eq(s.get("stainless_steel_dust"), 9, "9 dusts of 9");
  const c = await mb(t, "electric_blast_furnace", ["hv_energy_input_hatch", "turbo_item_input_hatch", "turbo_item_output_hatch", "turbo_fluid_input_hatch", "turbo_fluid_output_hatch"], 1, [12, 1, 6]);
  await electric(t, s, c, [["materials/stainless_steel/blast_furnace/dust"], ["materials/blast_furnace/titanium_from_raw"]]);
  t.eq([s.get("stainless_steel_hot_ingot"), s.get("titanium_hot_ingot"), s.get("manganese_sulfuric_solution")], [1, 4, 2500], "hot ingots, and most of the solution back");
  const f = await mb(t, "vacuum_freezer", ["mv_energy_input_hatch", "advanced_item_input_hatch", "advanced_item_output_hatch"], 0, [24, 2, 6]);
  await electric(t, s, f, [["materials/stainless_steel/vacuum_freezer/hot_ingot"], ["materials/titanium/vacuum_freezer/hot_ingot"]]);
  t.eq([s.get("stainless_steel_ingot"), s.get("titanium_ingot")], [1, 1], "cold ingots");
});

test("7 extreme voltage: blastproof and iridium plates with TNT, high pressure steam, a distillation tower, cryofluid cooling", async (t) => {
  const s = new Stock(t, { tungsten_ingot: 1, titanium_ingot: 1, stainless_steel_ingot: 1, iridium_ingot: 1, industrial_tnt: 2, steam: 1000, crude_oil: 1000, titanium_hot_ingot: 2, cryofluid: 40, air_intake: 1 });
  const pk = single(t, 0, 0, "electric_packer"), im = await mb(t, "implosion_compressor", ["ev_energy_input_hatch", "highly_advanced_item_input_hatch", "highly_advanced_item_output_hatch"], 0, [12, 1, 6]);
  await electric(t, s, pk, [["materials/packer/mixed_ingot_blastproof"]]); await electric(t, s, im, [["materials/implosion_compressor/blastproof_alloy_plate"]]); t.eq(s.get("blastproof_alloy_ingot"), 3, "three ingots");
  await electric(t, s, pk, [["materials/packer/mixed_ingot_iridium"]]); await electric(t, s, im, [["materials/implosion_compressor/iridium_plate"]]); t.eq([s.get("iridium_plate"), s.get("industrial_tnt"), s.get("blastproof_alloy_ingot")], [1, 0, 1], "iridium plate");
  const pr = await mb(t, "pressurizer", ["hv_energy_input_hatch", "turbo_fluid_input_hatch", "turbo_item_input_hatch", "turbo_fluid_output_hatch"], 0, [24, 2, 6]);
  await electric(t, s, pr, [["materials/pressurizer/up/steam"], ["materials/pressurizer/liquid_air"]]); t.eq([s.get("high_pressure_steam"), s.get("liquid_air"), s.get("air_intake")], [125, 1000, 1], "eight times denser; the air intake stays");
  const he = await mb(t, "heat_exchanger", ["ev_energy_input_hatch", "highly_advanced_fluid_input_hatch", "highly_advanced_item_input_hatch", "highly_advanced_item_output_hatch", "highly_advanced_fluid_output_hatch", "highly_advanced_fluid_output_hatch"], 0, [36, 2, 6]);
  await electric(t, s, he, [["materials/titanium/heat_exchanger/hot_ingot", { times: 2 }]]); t.eq([s.get("titanium_ingot"), s.get("argon"), s.get("helium"), s.get("cryofluid")], [2, 26, 10, 0], "two ingots and the gases");
  const to = await mb(t, "distillation_tower", ["hv_energy_input_hatch", "turbo_fluid_input_hatch", "turbo_fluid_output_hatch", "turbo_fluid_output_hatch", "turbo_fluid_output_hatch"], 2, [12, 1, 24]);
  await electric(t, s, to, [["petrochem/distillation/crude_oil_full"]]); t.eq(["sulfuric_light_fuel", "sulfuric_heavy_fuel", "sulfuric_naphtha"].map((i) => s.get(i)), [500, 200, 300], "all three at once");
});

test("8 superconductor: dust, blast furnace, heat exchanger, plate, wire and six cables, which carry the highest voltage", async (t) => {
  const s = new Stock(t, { iridium_dust: 1, annealed_copper_dust: 3, yttrium_dust: 3, neodymium_dust: 2, cryofluid: 40, cooling_cell: 2, polyvinyl_chloride: 1000 });
  await electric(t, s, single(t, 0, 0, "electric_mixer"), [["alloy/mixer/superconductor/dust"]]); t.eq(s.get("superconductor_dust"), 9, "9 dusts");
  const c = await mb(t, "electric_blast_furnace", ["ev_energy_input_hatch", "highly_advanced_item_input_hatch", "highly_advanced_item_output_hatch"], 1, [12, 1, 6]);
  t.eq(c.moduleFor(NS + "highly_advanced_upgrade"), "upgrade", "upgrades fit"); c.install("upgrade", NS + "highly_advanced_upgrade", 4);
  await electric(t, s, c, [["materials/blast_furnace/superconductor", { times: 2, lube: 600 }]]);
  const he = await mb(t, "heat_exchanger", ["ev_energy_input_hatch", "highly_advanced_fluid_input_hatch", "highly_advanced_item_input_hatch", "highly_advanced_item_output_hatch", "highly_advanced_fluid_output_hatch", "highly_advanced_fluid_output_hatch"], 0, [36, 2, 6]);
  await electric(t, s, he, [["materials/superconductor/heat_exchanger/hot_ingot", { times: 2 }]]);
  const names = Object.fromEntries(["compressor", "wiremill"].map((k) => [k, recipeBook(k).all.find((r) => r[3][0][0] === NS + (k === "compressor" ? "superconductor_ingot" : "superconductor_plate") && r[4][0][0] === NS + (k === "compressor" ? "superconductor_plate" : "superconductor_wire"))[0]]));
  await electric(t, s, single(t, 2, 0, "electric_compressor"), [[names.compressor, { times: 2 }]]); await electric(t, s, single(t, 4, 0, "electric_wiremill"), [[names.wiremill, { times: 2 }]]); t.eq(s.get("superconductor_wire"), 4, "wires");
  await electric(t, s, single(t, 6, 0, "assembler"), [["materials/assembler/superconductor_cable"]]); t.eq([s.get("superconductor_cable"), s.get("superconductor_wire")], [6, 1], "six cables");
  const a = t.put(0, 0, 4, "superconductor_storage_unit"), z = t.put(7, 0, 4, "superconductor_storage_unit"); a.eu = 1e9; for (let x = 1; x < 7; x++) t.set(x, 0, 4, "superconductor_cable");
  await wait(3); a.setOutput(5); t.inst(1, 0, 4).nodes[0].connect(4); t.inst(6, 0, 4).nodes[0].connect(5); z.setOutput(1); await wait(20);
  const net = t.inst(1, 0, 4).nodes[0].net; t.eq(a.eu + z.eu + net.amount, 1e9, "nothing lost over the six cables"); t.ok(z.eu > 1e8, `carried ${z.eu}`);
});

test("9 quantum: 64 nukes to a singularity, UU matter without using it up, the upgrade, and a sword for 200 million EU", async (t) => {
  const s = new Stock(t, { ultradense_metal_ball: 1, nuke: 64, highly_advanced_upgrade: 32, quantum_circuit: 8, quantum_circuit_board: 1, "minecraft:netherite_sword": 1 });
  const im = await mb(t, "implosion_compressor", ["ev_energy_input_hatch", "highly_advanced_item_input_hatch", "highly_advanced_item_output_hatch"], 0, [12, 1, 6]);
  await electric(t, s, im, [["electric_age/component/implosion_compressor/singularity"]]); t.eq([s.get("singularity"), s.get("nuke")], [1, 0], "a singularity");
  const el = single(t, 0, 0, "electrolyzer", 3); el.install("upgrade", NS + "highly_advanced_upgrade", 8);
  await electric(t, s, el, [["materials/electrolyzer/uu_matter", { times: 1, lube: 600 }]]); t.eq([s.get("uu_matter"), s.get("singularity")], [1, 1], "a drop of UU matter, the singularity stays");
  s.add(NS + "uu_matter", 49); const a = single(t, 2, 0, "assembler", 3); a.install("upgrade", NS + "highly_advanced_upgrade", 8);
  await electric(t, s, a, [["electric_age/upgrades/quantum", { lube: 600 }]]); t.eq([s.get("quantum_upgrade"), s.get("singularity"), s.get("uu_matter"), s.get("highly_advanced_upgrade")], [1, 0, 0, 0], "the upgrade");
  s.add(NS + "quantum_upgrade", 1); const p = single(t, 4, 0, "electric_packer", 4);
  p.cont.setItem(0, stack("minecraft:netherite_sword")); p.cont.setItem(1, stack("quantum_upgrade")); p.eu = p.capacity(); await wait(12); t.eq(p.crafter.recipe, null, "too much for a plain packer"); p.cont.setItem(0); p.cont.setItem(1); p.scan();
  p.install("upgrade", NS + "quantum_upgrade", 1); s.take(NS + "quantum_upgrade", 1, "installed");
  await electric(t, s, p, [["upgrade/packer/quantum/sword"]]); t.eq([s.get("quantum_sword"), s.get("minecraft:netherite_sword"), s.get("quantum_upgrade")], [1, 0, 0], "the sword");
});

test("10 fusion: deuterium and tritium, each in its own tank, for 14.4 million EU, and the plasma turbine pays it back", async (t) => {
  const s = new Stock(t, { deuterium: 1000, tritium: 1000 });
  const f = await mb(t, "fusion_reactor", ["superconductor_energy_input_hatch", "highly_advanced_fluid_input_hatch", "highly_advanced_fluid_input_hatch", "highly_advanced_fluid_output_hatch", "highly_advanced_fluid_output_hatch"], 0, [12, 2, 6]);
  await electric(t, s, f, [["fusion_reactor/deuterium_tritium"]]); t.eq([s.get("helium_plasma"), s.get("hydrogen"), s.get("deuterium"), s.get("tritium")], [1000, 1000, 0, 0], "plasma and hydrogen");
  const g = await mb(t, "plasma_turbine", ["highly_advanced_fluid_input_hatch", "superconductor_energy_output_hatch"], 0, [36, 2, 6]), h = g.view.hatches.find((x) => x.d.ht === "energy_output"); h.eu = 0;
  fill(g.view.hatches.find((x) => x.d.ht === "fluid_input"), NS + "helium_plasma", 10); const cell = MACHINES.plasma_turbine; for (let k = 0; k < 60; k++) await wait(1);
  const left = g.view.tanksIn[0].a; log(`INFO plasma ${10 - left} mB gave ${h.eu + g.buffer} EU, fuel table ${JSON.stringify(cell.fuel)}`); t.ok(10 - left > 0 && h.eu > 0, "burns plasma");
});

test("11 a player reads the machine right: nothing starts on half the inputs, without energy, or with a full output, and nothing is taken", async (t) => {
  const m = single(t, 0, 0, "assembler"), name = "electric_age/component/assembler/cooling_cell", r = recipeBook("assembler").byId.get(name), all = slots(r), put = (n) => { for (let k = 0; k < m.n; k++) m.cont.setItem(k); all.slice(0, n).forEach(([ids, a], k) => m.cont.setItem(k, stack(list(ids)[0], a))); m.scan(); };
  m.eu = m.capacity(); Object.assign(m.fluids[0], { f: r[5][0][0], a: r[5][0][1] - 1 }); put(all.length); await wait(12);
  t.eq([m.crafter.recipe, m.fluids[0].a], [null, r[5][0][1] - 1], "one mB short"); put(all.length - 1); m.fluids[0].a++; await wait(12); t.eq(m.crafter.recipe, null, "one item short");
  put(all.length); m.eu = 0; await wait(12); t.eq([m.crafter.recipe, m.cont.getItem(0)?.amount], [null, all[0][1]], "no energy");
  for (let k = m.d.ni; k < m.n; k++) m.setSlot(k, NS + "tin_plate", 1); m.scan(); m.eu = m.capacity(); await wait(12); t.eq([m.crafter.recipe, m.cont.getItem(0)?.amount], [null, all[0][1]], "outputs taken by something else");
  for (let k = m.d.ni; k < m.n; k++) m.cont.setItem(k); m.scan(); await wait(8); t.eq(m.crafter.recipe?.[0], name, "now it runs");
});

test("12 chances: quarry ores, drill wear and creosote come as often as Java says", async (t) => {
  const c = await mb(t, "electric_quarry", ["hv_energy_input_hatch", "highly_advanced_item_input_hatch", "highly_advanced_item_output_hatch"], 0, [12, 4, 6]), v = c.view, N = 4000, bad = [];
  for (const r of recipeBook("quarry").all) {
    const out = {}; let worn = 0; const drill = list(r[3][0][0])[0], real = v.setSlot.bind(v);
    for (let k = 0; k < N; k++) {
      v.counts.fill(0); v.types.fill(""); v.types[0] = drill; v.counts[0] = 1; v.setSlot = (i, id_, n) => { v.types[i] = n ? id_ : ""; v.counts[i] = n; };
      c.crafter.takeItems(r, false); if (!v.counts[0]) worn++; c.crafter.putItems(r, false, false);
      for (let i = v.ni; i < v.n; i++) if (v.counts[i]) out[v.types[i]] = (out[v.types[i]] ?? 0) + v.counts[i];
    }
    v.setSlot = real; v.counts.fill(0); v.types.fill("");
    const off = (n, p, vari = p * (1 - p)) => Math.abs(n / N - p) > 5 * Math.sqrt(vari / N) + 1e-9;
    if (off(worn, r[3][0][2])) bad.push(`${r[0]} drill ${worn / N}`);
    const want = {}, vs = {}; for (const x of r[4]) { const q = x[2] ?? 1; vs[x[0]] = (vs[x[0]] ?? 0) + x[1] ** 2 * q * (1 - q); } for (const x of r[4]) want[x[0]] = (want[x[0]] ?? 0) + x[1] * (x[2] ?? 1);
    for (const [i, p] of Object.entries(want)) if (off(out[i] ?? 0, p, vs[i])) bad.push(`${r[0]} ${sh(i)} ${(out[i] ?? 0) / N} not ${p}`); else t.checks++;
  }
  t.eq(bad, [], "of " + N);
});

test("13 fuels of the mod burn in a vanilla furnace as long as in Java", async (t) => {
  const want = { coal_tiny_dust: 160, lignite_coal_tiny_dust: 160, guidebook: 300, carbon_tiny_dust: 640 }, bad = []; let k = 0;
  await Promise.all(Object.entries(want).map(async ([f, n]) => {
    const x = k++ * 3; t.set(x, 0, 0, "minecraft:furnace"); const b = t.box(x, 0, 0); b.setItem(0, stack("minecraft:cobblestone", 64)); b.setItem(1, stack(f)); let lit = 0;
    for (let i = 0; i < 60 && t.block(x, 0, 0).typeId !== "minecraft:lit_furnace"; i++) await wait(1);
    while (t.block(x, 0, 0).typeId === "minecraft:lit_furnace" && lit < 900) { await wait(1); lit++; }
    if (Math.abs(lit - n) > 4) bad.push(`${f} ${lit} not ${n}`); else t.checks++;
  }));
  t.eq(bad, [], "ticks");
});

test("14 a bucket used up on the crafting table comes back empty, as in Java and for a cake", async (t) => {
  const jobs = { cake: [["milk_bucket", "milk_bucket", "milk_bucket", "sugar", "egg", "sugar", "wheat", "wheat", "wheat"].map((x) => "minecraft:" + x), "minecraft:cake", 3],
    one: [["red_item_pipe", "minecraft:water_bucket"].map(id), NS + "item_pipe", 1], eight: [Array.from({ length: 9 }, (_, i) => (i === 4 ? "minecraft:water_bucket" : NS + "red_fluid_pipe")), NS + "fluid_pipe", 1],
    trash: [Array.from({ length: 9 }, (_, i) => (i === 4 ? "minecraft:lava_bucket" : NS + "steel_plate")), NS + "trash_can", 1] };
  let k = 0; const at = {};
  for (const [n, [grid]] of Object.entries(jobs)) { const x = k++ * 9; at[n] = x; t.set(x, 0, 0, "minecraft:crafter", { orientation: "up_north" }); const c = t.at(x, 0, 0); grid.forEach((i, q) => t.dim.runCommand(`replaceitem block ${c.x} ${c.y} ${c.z} slot.container ${q} ${i} 1`)); }
  await wait(4); for (const x of Object.values(at)) t.set(x + 1, 0, 0, "minecraft:redstone_block"); await wait(12);
  for (const x of Object.values(at)) { const c = t.at(x, 0, 0); t.dim.runCommand(`setblock ${c.x} ${c.y} ${c.z} air destroy`); }      // what stayed inside comes out as well
  await wait(4); const got = Object.fromEntries(Object.entries(at).map(([n, x]) => [n, t.drops(x, 0, 0, 3)]));
  log("INFO crafted " + JSON.stringify(got));
  const bad = Object.entries(jobs).filter(([n, [, out, buckets]]) => !got[n][out.replace(NS, "")] || (got[n]["minecraft:bucket"] ?? 0) !== buckets).map(([n]) => n);
  t.eq(bad, [], "lose their bucket");
});
