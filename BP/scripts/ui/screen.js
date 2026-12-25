// Machine screens. RP/ui draws them from the slots of the block: the machine's own slots, the module slots, and display
// slots that hold hidden items (gauges, tanks, buttons, texts). This file fills those while somebody looks at the
// screen, notices clicks (the item is gone or replaced) and takes everything out again when the last viewer leaves.
import { ItemStack, system, world } from "@minecraft/server";
import { SCREENS, SCREEN_TEXT } from "../data/screens.js";
import { TIERS } from "../data/pipes.js";
import { UPGRADES } from "../data/misc.js";
import { NUCLEAR, NUCLEAR_ITEMS } from "../data/nuclear.js";
import { NS, short, tr, join, give, itemName, inventoryOf } from "../core/util.js";
import { flush } from "../core/world.js";
import { EU } from "../machines/crafter.js";
import { P_IN, P_OUT, P_LOCK } from "../machines/machine.js";
import { TANK_SIZES, shapeCount } from "../machines/multiblock.js";
import { efficiencyFactor, FAST_IN, FAST_FLUX, SLOW_IN, SLOW_FLUX, MADE, HEAT } from "../machines/nuclear.js";
import { moduleStack, wantsLow, REDSTONE_MODULE as REDSTONE } from "../player/modules.js";
import { fluidInBucket, bucketOf } from "./forms.js";

const UI = NS + "ui_", NONE = UI + "none", FREE = UI + "slot";
const OVERDRIVE = NS + "overdrive_module";
const MARK = "§m§i§r";                                  // last lore line of real items that are only shown
export const screens = new Set();
export const hasScreen = (id) => !!SCREENS[short(id)];
export const isShown = (stack) => stack.typeId.startsWith(UI) || stack.getLore().includes(MARK);

// ------------------------------------------------------------------ texts and numbers, formatted as in TextHelper
const NUMS = [1e3, 1e6, 1e9, 1e12, 1e15, 1e18], UNITS = ["k", "M", "G", "T", "P", "E"];
const digits = (v) => (v < 10 ? v.toFixed(3) : v < 100 ? v.toFixed(2) : v.toFixed(1));
const unitOf = (v) => { let i = 0; while (i < 5 && v / NUMS[i] >= 1000) i++; return i; };
export function amount(v) {
  if (v < 100000) return [String(Math.floor(v)), ""];
  const i = unitOf(v);
  return [digits(v / NUMS[i]), UNITS[i]];
}
export function maxed(v, max) {
  if (max < 100000) return [String(Math.floor(v)), String(max), ""];
  const i = unitOf(max);
  return [digits(v / NUMS[i]), digits(max / NUMS[i]), UNITS[i]];
}
const decimal = (v) => (v < 100000 ? [digits(v), ""] : amount(v));
const buckets = (mb) => { const [n, u] = decimal(mb / 1000); return `${n} ${u}B`; };
const one = (v) => v.toFixed(1);
/** The name of an item cannot be translated by the client, so the first line of a tooltip follows the viewer's language. */
function say(locale, key, ...args) {
  let i = 0;
  const t = SCREEN_TEXT[locale] ?? SCREEN_TEXT.en_US;
  return (t[key] ?? SCREEN_TEXT.en_US[key] ?? key).replace(/%s|%%/g, (x) => (x === "%%" ? "%" : String(args[i++])));
}
const gray = (...a) => join("§7", tr(...a));

// ------------------------------------------------------------------ what each display slot shows: {id, n, name, lore} or undefined
const neutrons = (n) => Math.log(1 + 10 * Math.min(n, 8192)) / Math.log(81921);
const MODES = ["NuclearFuelMode", "TemperatureMode", "NeutronAbsorptionMode", "NeutronFluxMode", "NeutronGenerationMode", "EuGenerationMode"], KINDS = ["FastNeutron", "ThermalNeutron", "Both"];
const clockText = (t) => { const s = Math.floor(t / 20), m = Math.floor((s % 3600) / 60), h = Math.floor(s / 3600), two = (v) => String(v).padStart(2, "0"); return h ? `${h}:${two(m)}:${two(s % 60)}` : m ? `${m}:${two(s % 60)}` : String(s); };
const segment = (part, px) => UI + "bar_" + Math.max(0, Math.min(25, px - 25 * part));

/** Part `k` of the selected shape: [value, how many]. */
function shapePart(m, k) {
  if (m.kind !== "large_tank") return [m.shape, shapeCount(m.kind)];
  return [[Math.floor(m.shape / 25), Math.floor((m.shape % 25) / 5), m.shape % 5][k], TANK_SIZES[k].length];
}
function setPart(m, k, v) { m.setShape(m.kind === "large_tank" ? m.shape + (v - shapePart(m, k)[0]) * [25, 5, 1][k] : v); }

const SHOW = {
  problem: (m) => m.crafter?.multiple && { id: "problem" },
  energy: (m, s) => {
    const max = m.capacity(), f = max ? m.eu / max : 0;
    return { id: `energy_${f > 0.95 ? 18 : Math.floor(f * 18 * 0.9 + 1.8)}`, name: s.say("EuMaxed", ...maxed(m.eu, max)) };
  },
  progress: (m, _s, type, part) => {
    const p = Math.min(1, Math.max(0, (m.crafter ? m.crafter.progress() : m.progress()) ?? 0));
    const k = type === "furnace" ? Math.floor(p * 14) : Math.max(0, Math.min(20, Math.floor(p * (type === "long_arrow" ? 40 : 20) + 1e-6) - 20 * part));
    return { id: `${type}${part || ""}_${k}` };
  },
  gunpowder: (m, s) => m.boost > 0 && { id: "gunpowder", name: s.say("GunpowderTime", clockText(m.boost)) },
  efficiency: (m, s, part) => {
    const c = m.crafter, max = tr("EfficiencyMaxOverclock", m.maxRecipeEu());
    if (!c.recipe) return { id: "bar_0", name: s.say("EfficiencyDefaultMessage"), lore: [max] };
    return { id: segment(part, Math.floor((c.eff / (c.maxEff || 1)) * 100)).slice(UI.length), name: s.say("EfficiencyTicks", c.eff, c.maxEff),
      lore: [tr("EfficiencyFactor", String(Math.round((c.lastEu / c.recipe[EU]) * 10) / 10)), tr("EfficiencyEu", c.lastEu), max] };
  },
  temperature: (m, s, part, max) => ({ id: segment(part, Math.floor((m.temp / max) * 100)).slice(UI.length), name: s.say("Temperature", Math.floor(m.temp)) }),

  frame: (m, _s, i) => {
    const who = m.locks[i] !== undefined ? "player" : m.recipeLocks[i] !== undefined ? "machine" : undefined;
    return who ? { id: "item_" + who, name: !m.counts[i] && m.lockOf(i) ? "0" : "§r" } : !m.counts[i] && m.lockOf(i) && { id: "none", name: "0" };
  },
  ghost: (m, _s, i) => { const l = m.lockOf(i); return l && !m.counts[i] && { real: l }; },
  frames: (m, _s, i) => { let k = 0; for (let b = 0; b < 3; b++) if (m.locks[i + b] !== undefined) k |= 1 << b; return k && { id: `frames_${k}` }; },
  fluidframe: (m, _s, i) => (m.fluidLocks[i] !== undefined ? { id: "fluid_player" } : m.fluidRecipeLocks[i] !== undefined && { id: "fluid_machine" }),
  fluid: (m, _s, i) => {
    const t = m.fluids[i], f = m.fluidLockOf(i) || t.f, g = m.fluidFlags(i);
    return { id: "fluid_" + (f ? f.split(":")[1] : "none"), lore: [`${t.a} / ${m.tankCap(i)} mB`, ...(g & P_IN ? [gray(g & P_OUT ? "FluidSlotIO" : "FluidSlotInput")] : g & P_OUT ? [gray("FluidSlotOutput")] : [])] };
  },

  lock: (m, s) => ({ id: s.lock ? "lock_on" : "lock_off", name: s.say(s.lock ? "LockingModeOn" : "LockingModeOff"), lore: [gray(s.lock ? "ClickToDisable" : "ClickToEnable"), gray(anyUnlocked(m) ? "ShiftClickToLockAll" : "ShiftClickToUnlockAll")] }),
  item_auto: (m, s, way) => auto(s, "Item", m.autoItems, way),
  fluid_auto: (m, s, way) => auto(s, "Fluid", m.autoFluids, way),

  info: (m, s) => {
    const valid = m.matched, c = m.crafter, l = [];
    if (valid) l.push(tr("MultiblockStatusActive"));
    if (!c && valid) l.push(" ", tr("GeneratorCurrentEu", tr("EuT", ...amount(m.produced))), tr("GeneratorMaxEu", tr("EuT", ...amount(m.d.prod))));
    if (c?.multiple) l.push(join("§c", tr("MachineMultipleRecipes1")));
    if (c && valid && c.recipe) {
      l.push(tr("Progress", `${one(c.progress() * 100)} %`));
      if (c.eff || c.maxEff) l.push(tr("EfficiencyTicks", c.eff, c.maxEff));
      l.push(tr("BaseEuRecipe", tr("EuT", ...amount(c.recipe[EU]))), tr("CurrentEuRecipe", tr("EuT", ...amount(c.lastEu))));
    }
    if (m.boost > 0) l.push(tr("GunpowderTime", clockText(m.boost)));
    return { id: "text", name: (valid ? "" : "§c") + s.say(valid ? "MultiblockShapeValid" : "MultiblockShapeInvalid"), lore: l };
  },
  shape: (m, _s, k, step, arrows) => { const [v, n] = shapePart(m, k); return { id: `${step < 0 ? (arrows ? "previous" : "minus") : arrows ? "next" : "plus"}_${v + step < 0 || v + step >= n ? "off" : "on"}` }; },
  shapename: (m, s, k, keys) => {
    const [v] = shapePart(m, k), key = keys[v].replace("text.modern_industrialization.", "");
    return { id: "text", name: "§j" + s.say(key, m.kind === "large_tank" ? TANK_SIZES[k][v] : v + 1) };
  },
  volume: (m) => { const [x, y, z] = [0, 1, 2].map((k) => TANK_SIZES[k][shapePart(m, k)[0]]); return { id: "text", name: "§j" + buckets(x * y * z * 64000) }; },
  tank: (m) => { const t = m.fluids[0]; return { id: "fluid_" + (t.f ? t.f.split(":")[1] : "none"), lore: [t.a > 100000 ? `${buckets(t.a)} / ${buckets(m.volume)}` : `${t.a} / ${m.volume} mB`] }; },
  tankempty: (m, _s, row) => {
    const t = m.fluids[0], f = Math.min(1, Math.max(0, (3 * t.a) / (m.volume || 1) - (2 - row))), k = Math.round(16 * (1 - f));
    return t.a > 0 && k > 0 && { id: `empty_${k}` };
  },

  cell: (m, s, c, r) => cell(m, s, c, r),
  mode: (m, s) => m.matched && { id: `mode_${s.mode}`, name: s.say(MODES[s.mode]), lore: [gray("ClickToSwitch", tr(MODES[(s.mode + 1) % 6])), gray("ShiftClickToSwitch", tr(MODES[(s.mode + 5) % 6]))] },
  neutrons: (m, s) => m.matched && (s.mode === 2 || s.mode === 3) && { id: `neutrons_${s.kind}`, name: s.say(KINDS[s.kind]), lore: [gray("ClickToSwitch", tr(KINDS[(s.kind + 1) % 3])), gray("ShiftClickToSwitch", tr(KINDS[(s.kind + 2) % 3]))] },
  reactortext: (m, s) => {
    if (!m.matched) return { id: "text", name: "§c§l" + s.say("MultiblockShapeInvalid") };
    const l = [], [made, used] = m.efficiency.avg;
    if (m.size > 9) l.push("§j" + s.say("be.ReactorRows", s.row + 1, s.row + 4));
    if (s.mode === 5 && used > 0) l.push("§c" + s.say("EfficiencyNuclear", one((100 * made) / used)));
    return l.length && { id: "text", name: l.join("\n") };
  },
};
const auto = (s, what, on, way) => {
  const [a, ...l] = [...(way === "extract" ? [] : ["Insert"]), ...(way === "insert" ? [] : ["Extract"])].map((w) => `${what}Auto${w}${on ? "On" : "Off"}`);
  return { id: `${what.toLowerCase()}_auto_${on ? "on" : "off"}`, name: s.say(a), lore: [...l.map((k) => tr(k)), gray(on ? "ClickToDisable" : "ClickToEnable")] };
};

/** NuclearReactorGuiClient: the hatch of a cell of the 9x9 area, its colour (stack size) and its tooltip. */
function cell(m, s, c, r) {
  if (!m.matched) return undefined;
  const size = m.size, off = (11 - size) / 2, i = c - off, j = size > 9 ? r - 3 + s.row + 1 : r - off;
  if (size > 9 && (r < 3 || r > 6)) return undefined;
  const h = i >= 0 && j >= 0 && i < size && j < size && m.grid[(size - 1 - i) * size + (size - 1 - j)];
  if (!h) return undefined;
  const fluid = !h.n, t = fluid ? h.fluids[0] : undefined, what = fluid ? (t.a ? t.f : "") : h.counts[0] ? h.types[0] : "", part = NUCLEAR_ITEMS[what], a = h.history.avg;
  const id = "cell_" + (what && (part || fluid) ? what.split(":")[1] : fluid ? "fluid" : "item");
  const say_ = (k, ...x) => s.say(k, ...x), heat = (f) => 2 + Math.floor(30 * Math.max(0, Math.min(1, f)));
  const rate = (fast, slow, scale) => {
    const both = fast + slow, v = s.kind === 0 ? fast : s.kind === 1 ? slow : both, lore = [];
    if (s.kind === 2 && v > 0 && s.mode !== 4) for (const [k, x] of [["FastNeutron", fast], ["ThermalNeutron", slow]]) if (x > 0) lore.push(join("§7", tr(k), " : ", tr("NeutronsRate", one(x)), ` (${one((100 * x) / both)} %)`));
    return { id, n: 33 + Math.floor(30 * neutrons(scale * v)), name: say_("NeutronsRate", one(v)), lore };
  };
  switch (s.mode) {
    case 1: {
      const hot = part?.tmax && h.temp + 100 > part.tmax && system.currentTick % 20 >= 10;
      return { id, n: hot ? 64 : heat(h.temp / NUCLEAR.maxTemp), name: say_("Temperature", Math.floor(h.temp)), lore: part?.tmax ? [join("§e", tr("MaxTemp", part.tmax))] : [] };
    }
    case 2: return rate(a[FAST_IN], a[SLOW_IN], s.kind === 2 ? 10 : 5);
    case 3: return rate(a[FAST_FLUX], a[SLOW_FLUX], s.kind === 2 ? 2 : 1);
    case 4: {
      const d = rate(a[MADE], 0, 1);
      if (s.kind === 1) d.n = 33;
      if (part?.fuel) d.lore.push(join("§e", tr("ThermalEfficiency", one(efficiencyFactor(part.fuel, h.temp) * 100))));
      return d;
    }
    case 5: return { id, n: heat(a[HEAT] / 16384), name: s.say("EuT", ...decimal(a[HEAT])) };
    default: return { id, lore: fluid ? [`${t.a} / ${h.tankCap(0)} mB`] : what && !part ? [itemName(what)] : h.left ? [join("§7", tr("RemAbsorption", h.left, part?.max ?? 0))] : [] };
  }
}

// ------------------------------------------------------------------ clicks
const lockable = (m) => { const l = []; for (let i = 0; i < m.n; i++) if (m.flagsOf(i) & P_LOCK) l.push(i); return l; };
const lockableTanks = (m) => m.fluids.map((_, i) => i).filter((i) => m.fluidFlags(i) & P_LOCK);
const anyUnlocked = (m) => lockable(m).some((i) => m.locks[i] === undefined) || lockableTanks(m).some((i) => m.fluidLocks[i] === undefined);
const step = (v, n, back) => (v + (back ? n - 1 : 1)) % n;

const PRESS = {
  lock: (m, s, c) => {
    if (!c.shift) { s.lock = !s.lock; return; }
    const lock = anyUnlocked(m);
    for (const i of lockable(m)) if (!lock) m.lockItem(i, undefined); else if (m.locks[i] === undefined) m.lockItem(i, m.types[i]);
    for (const i of lockableTanks(m)) if (!lock) m.lockFluid(i, undefined); else if (m.fluidLocks[i] === undefined) m.lockFluid(i, m.fluids[i].f);
  },
  item_auto: (m) => m.setAuto(true, !m.autoItems),
  fluid_auto: (m) => m.setAuto(false, !m.autoFluids),
  shape: (m, _s, _c, k, by) => { const [v, n] = shapePart(m, k); if (v + by < 0 || v + by >= n) return false; setPart(m, k, v + by); return true; },
  mode: (m, s, c) => { if (!m.matched) return false; s.mode = step(s.mode, 6, c.shift); return true; },
  neutrons: (m, s, c) => { if (!m.matched || (s.mode !== 2 && s.mode !== 3)) return false; s.kind = step(s.kind, 3, c.shift); return true; },
  reactortext: (m, s) => { if (!m.matched || m.size <= 9) return false; s.row = s.row === 0 ? 3 : s.row === 3 ? 5 : 0; return true; },
  /** ConfigurableFluidSlot.playerInteract: the container on the pointer is filled or emptied; in lock mode the tank is locked. */
  fluid: (m, s, c, i) => {
    const t = m.fluids[i], g = m.fluidFlags(i);
    if (s.lock) return m.lockFluid(i, m.fluidLocks[i] === undefined ? t.f : undefined);
    if (!c.stack) return false;
    const id = c.stack.typeId, f = fluidInBucket(id);
    let got;
    if (id === NS + "trash_can") { t.a = 0; t.f = ""; m.fluidChanged(); return true; }
    if (f) { if (!(g & P_IN) || m.fillTanks(f, 1000, true, [i]) < 1000) return false; m.fillTanks(f, 1000, false, [i]); got = "minecraft:bucket"; }
    else if (id === "minecraft:bucket") {
      const b = bucketOf(t.f), was = t.f;
      if (!(g & P_OUT) || !b || t.a < 1000) return false;
      m.drainTanks(was, 1000, false, [i]);
      got = b;
    } else return false;
    m.dirty = true;
    if (c.stack.amount > 1) c.stack.amount--; else c.stack = undefined;
    c.player.playSound(f ? (f === "minecraft:lava" ? "bucket.empty_lava" : "bucket.empty_water") : got.includes("lava") ? "bucket.fill_lava" : "bucket.fill_water");
    give(c.player, new ItemStack(got, 1));
    return undefined;
  },
};

// ------------------------------------------------------------------ module slots
const MODULE = {
  redstone: { get: (m) => m.redstone && [REDSTONE, 1, m.redstone === 2], ok: (id) => id === REDSTONE, max: 1, set: (m, s) => { m.redstone = s ? (wantsLow(s) ? 2 : 1) : 0; } },
  overdrive: { get: (m) => m.overdrive && [OVERDRIVE, 1], ok: (id) => id === OVERDRIVE, max: 1, set: (m, s) => { m.overdrive = s ? 1 : 0; } },
  upgrade: { get: (m) => m.upgrade && [m.upgrade[0], m.upgrade[1]], ok: (id) => !!UPGRADES[id], max: 64, set: (m, s) => { m.upgrade = s ? [s.typeId, s.amount] : null; } },
  casing: { get: (m) => m.casing && [TIERS[m.casing].hull, 1], ok: (id) => TIERS.findIndex((t) => t.hull === id) > 0, max: 1, set: (m, s) => m.setCasing(s ? TIERS.findIndex((t) => t.hull === s.typeId) : 0) },
};

/** Takes shown items off the pointer and out of the inventory. True: one lay in the inventory (a shift click puts it there). */
function sweep(player) {
  let pointer = false, bag = false;
  try {
    const c = player.getComponent("minecraft:cursor_inventory");
    if (c?.item && isShown(c.item)) { c.clear(); pointer = true; }
    const inv = inventoryOf(player);
    for (let i = 0; i < inv.size; i++) { const s = inv.getItem(i); if (s && isShown(s)) { inv.setItem(i, undefined); bag = true; } }
  } catch { /* left or dead */ }
  return pointer ? "pointer" : bag ? "bag" : undefined;
}

const watching = (id) => { for (const s of screens) if (s.m.viewers.has(id)) return true; return false; };

class Screen {
  constructor(m, box) {
    const d = SCREENS[short(m.id)];
    this.m = m;
    this.box = box;
    this.mod = d.mod;
    this.spec = d.spec;
    this.first = d.n + d.mod.length;
    this.keys = [];                                    // what lies in the display slots
    this.now = [];
    this.modKeys = [];
    this.lock = false;                                 // lock editing
    this.mode = 0; this.kind = 2; this.row = 3;        // reactor: view, neutrons, first row
    this.t = 0;
    this.guests = new Map();                           // everybody who had it open, to search them once more after closing
    this.slots = Array.from({ length: Math.max(0, Math.min(box.size, this.first + d.spec.length) - d.n) }, (_, i) => box.getSlot(d.n + i));
  }
  get viewers() { return [...this.m.viewers.values()]; }
  say(key, ...args) { return say(this.locale, key, ...args); }

  draw() {
    const { m, spec, mod } = this;
    for (const [id, p] of m.viewers) this.guests.set(id, p);
    try { this.locale = this.viewers[0]?.clientSystemInfo.locale; } catch { this.locale = undefined; }
    for (let j = 0; j < spec.length; j++) {
      const [kind, ...args] = spec[j], at = mod.length + j;
      if (!this.slots[at]) return;
      const d = SHOW[kind](m, this, ...args) || { id: "none" }, key = d.real ?? `${d.id}|${d.n ?? 1}|${d.name ?? ""}|${d.lore?.length ? JSON.stringify(d.lore) : ""}`;
      if (key === this.keys[j]) continue;
      let s;
      if (d.real) { try { s = new ItemStack(d.real, 1); s.setLore([MARK]); } catch { s = undefined; } }
      s ??= new ItemStack(d.real ? NONE : UI + d.id, d.n ?? 1);
      if (d.name) s.nameTag = ("§r" + d.name).slice(0, 250);
      if (d.lore?.length) s.setLore(d.lore.map((l) => join("§r§f", l)));
      this.slots[at].setItem(s);
      this.keys[j] = key;
      this.now[j] = [s.typeId, s.amount];
    }
  }

  /** Every tick: what did the viewers take or put? */
  poll() {
    const { mod, spec, slots } = this;
    let hits;
    for (let j = 0; j < spec.length; j++) {
      const s = slots[mod.length + j], want = this.now[j];
      if (!s || !want) break;
      if (s.hasItem() && s.typeId === want[0] && s.amount === want[1]) continue;
      (hits ??= []).push(j);
    }
    if (hits) this.clicked(hits);
    for (let j = 0; j < mod.length; j++) this.syncModule(j);
    if (this.lock) this.lockEditing();
    if (hits || ++this.t % 2 === 0) this.draw();
  }
  clicked(hits) {
    const { m, mod, spec, slots } = this, viewers = this.viewers, clicks = hits.length < 4;       // more at once: something else emptied the container
    const found = viewers.map((p) => [p, sweep(p)]), by = found.find((x) => x[1]) ?? [viewers[viewers.length - 1]];
    for (const j of hits) {
      const s = slots[mod.length + j], stack = s.hasItem() ? s.getItem() : undefined, c = { player: by[0], shift: by[1] === "bag", stack: stack && !isShown(stack) ? stack : undefined };
      if (c.stack) s.setItem(undefined);
      this.keys[j] = undefined;
      const [kind, ...args] = spec[j], act = PRESS[kind];
      let done = false;
      try { done = c.player && act && clicks ? act(m, this, c, ...args) : false; } catch (e) { console.error(`[MI] screen ${m.id} ${kind}: ${e}\n${e?.stack}`); }
      if (c.stack && c.player) give(c.player, c.stack);
      if (act && done !== false && kind !== "fluid") try { c.player.playSound("random.click"); } catch { /* left */ }
    }
  }

  /** The slots of the side panel and the machine's data follow each other. */
  syncModule(j) {
    const { m } = this, s = this.slots[j], o = MODULE[this.mod[j]];
    if (!s) return;
    const have = o.get(m) || undefined, key = have ? have.join() : "";
    const write = () => { const now = o.get(m) || undefined; s.setItem(now ? moduleStack(now[0], now[1], now[2])[0] : undefined); this.modKeys[j] = now ? now.join() : ""; };
    if (this.modKeys[j] !== key) { write(); return; }           // installed by hand, taken out on the form
    const stack = s.hasItem() ? s : undefined;
    if (stack ? have && stack.typeId === have[0] && stack.amount === have[1] : !have) return;
    const by = this.viewers[0], item = stack && s.getItem();
    if (item && !o.ok(item.typeId)) {
      s.setItem(undefined);
      if (!isShown(item) && by) give(by, item);
      if (have) {                                               // swapped: the module is on the pointer now
        o.set(m, undefined);
      }
    } else {
      if (item && item.amount > o.max) { const rest = item.clone(); rest.amount = item.amount - o.max; item.amount = o.max; if (by) give(by, rest); s.setItem(item); }
      o.set(m, item);
    }
    const now = o.get(m) || undefined;
    this.modKeys[j] = now ? now.join() : "";
    m.dirty = true;
    flush(m);
  }

  /** ConfigurableScreenHandler.clicked in lock mode: a click locks or unlocks the slot instead of moving items. */
  lockEditing() {
    const { m } = this;
    this.ghosts ??= {};
    for (const i of lockable(m)) {
      const s = m.slots[i], id = m.types[i], n = m.counts[i], got = s.hasItem() ? s.getItem() : undefined;
      if (!n) {
        if (got?.typeId === FREE || (got && isShown(got))) { if (this.ghosts[i] !== (m.lockOf(i) ?? "-")) this.putGhost(i); continue; }
        if (this.ghosts[i] === undefined) { this.putGhost(i); if (got) for (const p of this.viewers.slice(0, 1)) give(p, got); continue; }
        this.viewers.forEach(sweep);
        m.lockItem(i, m.locks[i] === undefined ? got?.typeId ?? "" : undefined);
        if (got && this.viewers[0]) give(this.viewers[0], got);
        this.putGhost(i);
        continue;
      }
      delete this.ghosts[i];
      if (!got || got.typeId !== id || got.amount < n) {
        m.lockItem(i, m.locks[i] === undefined ? id : undefined);
        const other = got && got.typeId !== id ? got : undefined, missing = other || !got ? n : n - got.amount;
        for (const p of this.viewers) {
          const c = p.getComponent("minecraft:cursor_inventory"), held = c?.item;
          if (held?.typeId !== id || held.amount !== missing) continue;
          c.clear();
          held.amount = n;
          m.cont.setItem(i, held);
          if (other) give(p, other);
          break;
        }
      }
      const s2 = s.hasItem();                                   // what could not be put back was really taken
      if (s2 ? s.typeId !== id || s.amount !== n : n) { m.types[i] = s2 ? s.typeId : ""; m.counts[i] = s2 ? s.amount : 0; m.changes++; }
    }
  }
  putGhost(i) {
    const { m } = this, l = m.lockOf(i);
    let s;
    if (l) try { s = new ItemStack(l, 1); s.setLore([MARK]); } catch { s = undefined; }
    if (!s) { s = new ItemStack(FREE, 1); s.setLore([join("§r§7", tr("be.LockHint"))]); }
    m.cont.setItem(i, s);
    this.ghosts[i] = l ?? "-";
  }
  dropGhosts() {
    if (!this.ghosts) return;
    const { m } = this;
    for (const i of Object.keys(this.ghosts)) if (!m.counts[i]) { const s = m.cont.getItem(+i); if (s && isShown(s)) m.cont.setItem(+i, undefined); }
    this.ghosts = undefined;
  }
  /** Takes shown items from everybody who had the screen open, also next tick, when the engine has emptied their pointer. */
  search() {
    const all = () => this.guests.forEach((p) => { if (!watching(p.id)) sweep(p); });
    this.viewers.forEach(sweep);
    all();
    system.runTimeout(all, 2);
  }
  close() {
    screens.delete(this);
    this.m.screen = undefined;
    this.search();
    const { m } = this;
    if (!this.box.isValid) {                             // the block is gone and the engine has already dropped what lay in it, or it is only unloaded
      try { m.spilled = m.block.typeId !== m.id; } catch { /* unloaded */ }
      return;
    }
    for (let j = 0; j < this.mod.length; j++) this.syncModule(j);
    this.dropGhosts();
    for (const s of this.slots) if (s.hasItem()) s.setItem(undefined);
  }
}

export function openScreen(m) {
  if (m.screen || !hasScreen(m.id)) return;
  const box = m.block.getComponent("minecraft:inventory")?.container;
  if (!box) return;
  m.screen = new Screen(m, box);
  screens.add(m.screen);
  for (let j = 0; j < m.screen.mod.length; j++) m.screen.syncModule(j);
  m.screen.draw();
}
export const closeScreen = (m) => m.screen?.close();

export function startScreens() {
  system.runInterval(() => {
    for (const s of screens) {
      const m = s.m;
      if (m.gone) { screens.delete(s); s.search(); continue; }
      for (const [id, p] of m.viewers) if (!p.isValid || p.dimension.id !== m.dim.id) m.viewers.delete(id);
      if (!m.viewers.size) { s.close(); continue; }
      if (!s.box.isValid) { s.close(); if (!m.spilled && m.block.isValid) openScreen(m); continue; }
      try { s.poll(); if (!s.lock) s.dropGhosts(); } catch (e) { console.error(`[MI] screen of ${m.id}: ${e}\n${e?.stack}`); }
    }
  }, 1);
  // Nothing of a screen may end up in the world or in an inventory, whatever happened to the block.
  world.afterEvents.entitySpawn.subscribe(({ entity }) => {
    if (!entity.isValid || entity.typeId !== "minecraft:item") return;
    const s = entity.getComponent("minecraft:item")?.itemStack;
    if (s && isShown(s)) entity.remove();
  });
  world.afterEvents.playerInventoryItemChange.subscribe((e) => {
    if (e.itemStack && isShown(e.itemStack) && !watching(e.player.id)) inventoryOf(e.player).setItem(e.slot, undefined);
  });
}
