// Machine screens. RP/ui draws them from the slots of the block: the machine's own slots, the module slots, and display
// slots that hold hidden items (gauges, tanks, buttons, texts). This file fills those while somebody looks at the
// screen, notices clicks (the item is gone or replaced) and takes everything out again when the last viewer leaves.
import { ItemStack, system, world } from "@minecraft/server";
import { SCREENS, SCREEN_TEXT } from "../data/screens.js";
import { TIERS } from "../data/pipes.js";
import { UPGRADES } from "../data/misc.js";
import { NUCLEAR, NUCLEAR_ITEMS } from "../data/nuclear.js";
import { NS, DX, DY, DZ, short, tr, join, give, itemName, inventoryOf, isShown, BE, SHOWN as MARK, UI } from "../core/util.js";
import { flush } from "../core/world.js";
import { EU } from "../machines/crafter.js";
import { P_IN, P_OUT, P_LOCK } from "../machines/machine.js";
import { TANK_SIZES, shapeCount } from "../machines/multiblock.js";
import { efficiencyFactor, FAST_IN, FAST_FLUX, SLOW_IN, SLOW_FLUX, MADE, HEAT } from "../machines/nuclear.js";
import { moduleStack, wantsLow, REDSTONE_MODULE as REDSTONE } from "../player/modules.js";
import { containerOf } from "../player/containers.js";
import { isTransporter } from "../compat/mekanism.js";
import { Viewer } from "./jei.js";

const TOGGLE = "§8§8";                                // in the name of a frame: the screen lays a button over its slot (tools/build_ui.py, MARK)
const LAVA = "minecraft:lava", NONE = UI + "none", FREE = UI + "slot", CHEST = NS + "configurable_chest", TANK_HATCH = NS + "large_tank_hatch";
const OVERDRIVE = NS + "overdrive_module";
export const screens = new Set();
export const hasScreen = (id) => !!SCREENS[short(id)];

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
const barOf = (px) => "bar_" + Math.max(0, Math.min(100, px));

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
    return { id: `energy_${f > 0.95 ? 18 : Math.floor(f * 18 * 0.9 + 1.8)}`, name: s.say("EuMaxed", ...maxed(m.eu * BE, max * BE)) };
  },
  progress: (m, _s, type, part) => {
    const p = Math.min(1, Math.max(0, (m.crafter ? m.crafter.progress() : m.progress()) ?? 0));
    const k = type === "furnace" ? Math.floor(p * 14) : Math.max(0, Math.min(20, Math.floor(p * (type === "long_arrow" ? 40 : 20) + 1e-6) - 20 * part));
    return { id: `${type}${part || ""}_${k}` };
  },
  gunpowder: (m, s) => m.boost > 0 && { id: "gunpowder", name: s.say("GunpowderTime", clockText(m.boost)) },
  efficiency: (m, s) => {
    const c = m.crafter, max = tr("EfficiencyMaxOverclock", m.maxRecipeEu() * BE);
    if (!c.recipe) return { id: "bar_none", lore: [max] };
    return { id: barOf(Math.floor((c.eff / (c.maxEff || 1)) * 100)), name: s.say("EfficiencyTicks", c.eff, c.maxEff),
      lore: [tr("EfficiencyFactor", String(Math.round((c.lastEu / c.recipe[EU]) * 10) / 10)), tr("EfficiencyEu", c.lastEu * BE), max] };
  },
  temperature: (m, s, max) => ({ id: barOf(Math.floor((m.temp / max) * 100)), name: s.say("Temperature", Math.floor(m.temp)) }),

  frame: (m, s, i) => {
    const name = !m.counts[i] && m.lockOf(i) ? "0" : "§r";
    if (s.lock && m.flagsOf(i) & P_LOCK && (m.counts[i] || m.locks[i] !== undefined)) return { id: m.locks[i] !== undefined ? "item_player" : "none", name: name + TOGGLE };
    const who = m.locks[i] !== undefined ? "player" : m.recipeLocks[i] !== undefined ? "machine" : undefined;
    return who ? { id: "item_" + who, name } : !m.counts[i] && m.lockOf(i) && { id: "none", name: "0" };
  },
  /** toggle: no slot is left for the frame, so the button of the lock mode lies on this one. */
  ghost: (m, s, i, toggle) => {
    const l = m.lockOf(i), on = toggle && s.lock && m.flagsOf(i) & P_LOCK && (m.counts[i] || m.locks[i] !== undefined);
    if (m.counts[i]) return on && { id: "none", name: "§r" + TOGGLE };
    const lore = [...capacity(m, i), ...(on ? [TOGGLE] : [])];
    return l ? { real: l, lore } : { id: "empty", lore };
  },
  /** The frames of three slots in one picture, two bits each: tools/build_ui.py. */
  trio: (m, _s, ...slots) => {
    let k = 0;
    slots.forEach((i, b) => { k |= (m.locks[i] !== undefined ? (m.locks[i] && !m.counts[i] ? 2 : 1) : m.recipeLocks[i] !== undefined ? 3 : 0) << (2 * b); });
    return { id: "none", n: 1 + k };
  },
  /** The stack size says where a "0" is drawn: on locked slots that show their item. */
  frames: (m, _s, i) => {
    let k = 0, zeros = 0;
    for (let b = 0; b < 3; b++) if (m.locks[i + b] !== undefined) { k |= 1 << b; if (m.locks[i + b] && !m.counts[i + b]) zeros |= 1 << b; }
    return k && { id: `frames_${k}`, n: 1 + zeros };
  },
  fluidframe: (m, s, i) => (s.lock && m.fluidFlags(i) & P_LOCK ? { id: m.fluidLocks[i] !== undefined ? "fluid_player" : "none", name: "§r" + TOGGLE }
    : m.fluidLocks[i] !== undefined ? { id: "fluid_player" } : m.fluidRecipeLocks[i] !== undefined && { id: "fluid_machine" }),
  fluid: (m, _s, i) => {
    const t = m.fluids[i], f = m.fluidLockOf(i) || t.f, g = m.fluidFlags(i);
    return { id: "fluid_" + (f ? f.split(":")[1] : "none"), lore: [`${t.a} / ${m.tankCap(i)} mB`, ...(g & P_IN ? [gray(g & P_OUT ? "FluidSlotIO" : "FluidSlotInput")] : g & P_OUT ? [gray("FluidSlotOutput")] : [])] };
  },

  lock: (m, s) => ({ id: s.lock ? "lock_on" : "lock_off", lore: [gray(s.lock ? "ClickToDisable" : "ClickToEnable"), gray(anyUnlocked(m) ? "ShiftClickToLockAll" : "ShiftClickToUnlockAll")] }),
  item_auto: (m, s, way) => auto("Item", m.autoItems, way),
  fluid_auto: (m, s, way) => auto("Fluid", m.autoFluids, way),

  info: (m) => {
    const valid = m.matched, c = m.crafter, l = [];
    if (valid) l.push(tr("MultiblockStatusActive"));
    if (!c && valid) l.push(" ", tr("GeneratorCurrentEu", tr("EuT", ...amount(m.produced * BE))), tr("GeneratorMaxEu", tr("EuT", ...amount(m.d.prod * BE))));
    if (c?.multiple) l.push(join("§c", tr("MachineMultipleRecipes1")));
    if (c && valid && c.recipe) {
      l.push(tr("Progress", `${one(c.progress() * 100)} %`));
      if (c.eff || c.maxEff) l.push(tr("EfficiencyTicks", c.eff, c.maxEff));
      l.push(tr("BaseEuRecipe", tr("EuT", ...amount(c.recipe[EU] * BE))), tr("CurrentEuRecipe", tr("EuT", ...amount(c.lastEu * BE))));
    }
    if (m.boost > 0) l.push(tr("GunpowderTime", clockText(m.boost)));
    return { id: valid ? "text_valid" : "text_invalid", lore: l };
  },
  shape: (m, _s, k, step, arrows) => { const [v, n] = shapePart(m, k); return { id: `${step < 0 ? (arrows ? "previous" : "minus") : arrows ? "next" : "plus"}_${v + step < 0 || v + step >= n ? "off" : "on"}` }; },
  /** Both arrows on one slot; the left one takes one item, the right one all of them. */
  shapes: (m, _s, k) => { const [v, n] = shapePart(m, k); return { id: "none", n: 61 + (v <= 0 ? 1 : 0) + (v + 1 >= n ? 2 : 0) }; },
  shapename: (m, _s, k) => ({ id: `text_${m.kind}_${k}_${shapePart(m, k)[0]}` }),
  volume: (m) => { const [x, y, z] = [0, 1, 2].map((k) => TANK_SIZES[k][shapePart(m, k)[0]]); return { id: "text", name: buckets(x * y * z * 64000) }; },
  tank: (m) => { const t = m.fluids[0]; return { id: "fluid_" + (t.f ? t.f.split(":")[1] : "none"), lore: [t.a > 100000 ? `${buckets(t.a)} / ${buckets(m.volume)}` : `${t.a} / ${m.volume} mB`] }; },
  tankempty: (m, _s, row) => {
    const t = m.fluids[0], f = Math.min(1, Math.max(0, (3 * t.a) / (m.volume || 1) - (2 - row))), k = Math.round(16 * (1 - f));
    return t.a > 0 && k > 0 && { id: `empty_${k}` };
  },

  // the recipe viewer: jei.js
  jflag: (_m, s) => s.jei.flag(),
  jpage: (_m, s) => s.jei.side[0],
  jitem: (_m, s, k) => s.jei.side[1 + k],
  over: (_m, s, k) => s.jei.over[k],
  none: () => undefined,
  cell: (m, s, c, r) => cell(m, s, c, r),
  mode: (m, s) => m.matched && { id: `mode_${s.mode}`, lore: [gray("ClickToSwitch", tr(MODES[(s.mode + 1) % 6])), gray("ShiftClickToSwitch", tr(MODES[(s.mode + 5) % 6]))] },
  neutrons: (m, s) => m.matched && (s.mode === 2 || s.mode === 3) && { id: `neutrons_${s.kind}`, lore: [gray("ClickToSwitch", tr(KINDS[(s.kind + 1) % 3])), gray("ShiftClickToSwitch", tr(KINDS[(s.kind + 2) % 3]))] },
  reactortext: (m, s) => {
    if (!m.matched) return { id: "text_broken" };
    const [made, used] = m.efficiency.avg;
    return s.mode === 5 && used > 0 && { id: "text", name: "§c" + s.say("EfficiencyNuclear", one((100 * made) / used)) };
  },
};
const auto = (what, on, way) => {
  const [, ...l] = [...(way === "extract" ? [] : ["Insert"]), ...(way === "insert" ? [] : ["Extract"])].map((w) => `${what}Auto${w}${on ? "On" : "Off"}`);
  return { id: `${what.toLowerCase()}_auto${way === "extract" ? "x" : ""}_${on ? "on" : "off"}`, lore: [...l.map((k) => tr(k)), gray(on ? "ClickToDisable" : "ClickToEnable")] };
};

/** Extreme has more cells than the container has slots: its rows 1-4 are shown in rows 3-6, or its rows 5-9 in rows 4-8 (tools/ui_layout.py). */
const pageKey = (s, c, r) => (c !== 5 ? undefined : s.low ? (r === 2 ? "page_up" : undefined) : r === 8 ? "page_down" : undefined);
/** NuclearReactorGuiClient: the hatch of a cell of the 9x9 area, its colour (stack size) and its tooltip. */
function cell(m, s, c, r) {
  if (!m.matched) return undefined;
  const size = m.size, off = (11 - size) / 2, i = c - off, big = size > 9, j = !big ? r - off : s.low ? r + 1 : r - 2;
  if (big && pageKey(s, c, r)) return { id: pageKey(s, c, r) };
  if (big && (s.low ? r < 4 || r > 8 : r < 3 || r > 6)) return undefined;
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
    case 5: return { id, n: heat(a[HEAT] / 16384), name: s.say("EuT", ...decimal(a[HEAT] * BE)) };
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
  shapes: (m, s, c, k) => PRESS.shape(m, s, c, k, c.one ? -1 : 1),
  progress: (_m, s) => s.jei?.all(),
  jflag: (_m, s, c) => s.jei.pressFlag(c.one),
  jpage: (_m, s, c) => s.jei.turn(c.one ? -1 : 1),
  jitem: (_m, s, c, k) => s.jei.pressSide(k, c.shift),
  over: (_m, s, c, k) => s.jei.press(k, c),
  ghost: (m, s, c, i) => PRESS.frame(m, s, c, i),
  mode: (m, s, c) => { if (!m.matched) return false; s.mode = step(s.mode, 6, c.shift); return true; },
  neutrons: (m, s, c) => { if (!m.matched || (s.mode !== 2 && s.mode !== 3)) return false; s.kind = step(s.kind, 3, c.shift); return true; },
  cell: (m, s, _c, x, y) => { if (!m.matched || m.size <= 9 || !pageKey(s, x, y)) return false; s.low = !s.low; return true; },
  /** ConfigurableFluidSlot.playerInteract: the container on the pointer is emptied or filled; in lock mode the tank is locked. */
  frame: (m, s, c, i) => {
    if (!s.lock) return false;
    const held = c.stack?.typeId ?? c.held, l = m.locks[i];                 // togglePlayerLock
    return m.lockItem(i, l === undefined ? m.types[i] : l === "" && !m.counts[i] ? held : undefined);
  },
  fluidframe: (m, s, _c, i) => s.lock && m.lockFluid(i, m.fluidLocks[i] === undefined ? m.fluids[i].f : undefined),
  fluid: (m, s, c, i) => {
    if (s.lock) return m.lockFluid(i, m.fluidLocks[i] === undefined ? m.fluids[i].f : undefined);
    if (c.stack) c.stack = pour(m, i, c.stack, c.player, true);
    return undefined;
  },
};

/** Empties one container of the stack into tank i, or else fills it from there. Returns what is left of the stack. */
function pour(m, i, stack, player, both) {
  const t = m.fluids[i], g = m.fluidFlags(i), box = containerOf(stack);
  if (!box) return stack;
  let n = 0, item, into = true, lava = box.fluid === LAVA;
  if (g & P_IN && box.amount) {
    const room = Math.min(box.amount, m.fillTanks(box.fluid, Math.min(box.amount, 1e9), true, [i]));
    if (room > 0) [n, item] = box.drain(room);
    if (n) m.fillTanks(box.fluid, n, false, [i]);
  }
  if (!n && both && g & P_OUT && t.a) {
    into = false;
    const f = t.f;
    lava = f === LAVA;
    [n, item] = box.fill(f, t.a);
    if (n) m.drainTanks(f, n, false, [i]);
  }
  if (!n) return stack;
  m.fluidChanged();
  try { player.playSound(`bucket.${into ? "empty" : "fill"}_${lava ? "lava" : "water"}`); } catch { /* left */ }
  if (stack.amount === 1) return item;
  stack.amount--;
  give(player, item);
  return stack;
}

// ------------------------------------------------------------------ module slots
const MODULE = {
  redstone: { get: (m) => m.redstone && [REDSTONE, 1, m.redstone === 2], ok: (id) => id === REDSTONE, max: 1, set: (m, s) => { m.redstone = s ? (wantsLow(s) ? 2 : 1) : 0; } },
  overdrive: { get: (m) => m.overdrive && [OVERDRIVE, 1], ok: (id) => id === OVERDRIVE, max: 1, set: (m, s) => { m.overdrive = s ? 1 : 0; } },
  upgrade: { get: (m) => m.upgrade && [m.upgrade[0], m.upgrade[1]], ok: (id) => !!UPGRADES[id], max: 64, set: (m, s) => { m.upgrade = s ? [s.typeId, s.amount] : null; } },
  casing: { get: (m) => m.casing && [TIERS[m.casing].hull, 1], ok: (id) => TIERS.findIndex((t) => t.hull === id) > 0, max: 1, set: (m, s) => m.setCasing(s ? TIERS.findIndex((t) => t.hull === s.typeId) : 0) },
};

/** Takes shown items off the pointer and out of the inventory, and says where they were: a click drops a button, a shift or right click puts it on the pointer. */
export function sweep(player) {
  let pointer = false, bag = false;
  try {
    const c = player.getComponent("minecraft:cursor_inventory");
    if (c?.item && isShown(c.item)) { c.clear(); pointer = true; }
    const inv = inventoryOf(player);
    for (let i = 0; i < inv.size; i++) { const s = inv.getItem(i); if (s && isShown(s)) { inv.setItem(i, undefined); bag = true; } }
  } catch { /* left or dead */ }
  return pointer ? "pointer" : bag ? "bag" : undefined;
}

/** A real item that is only a picture; its last line of lore says so. */
function shownItem(id, lore = [], n = 1) {
  const s = new ItemStack(id, n);
  s.setLore([...lore.map((l) => join("§r§f", l)), MARK]);
  return s;
}
/** ConfigurableItemStack: the limit of a slot, yellow if somebody has lowered it. */
const capacity = (m, i) => [join(m.caps[i] === undefined ? "§7" : "§7§e", tr("be.Capacity"), `: ${m.caps[i] ?? 64}`)];

const touching = (p) => { try { return p.inputInfo.lastInputModeUsed === "Touch"; } catch { return false; } };
const holds = (p, id) => { const c = inventoryOf(p); for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === id) return true; return false; };
const pointerOf = (p) => { try { const s = p.getComponent("minecraft:cursor_inventory")?.item; return s && !isShown(s) ? s.typeId : undefined; } catch { return undefined; } };
/** n items of a kind out of the inventory, if one stack there has enough. */
function takeBack(p, id, n) {
  const c = inventoryOf(p);
  for (let i = 0; i < c.size; i++) {
    const s = c.getItem(i);
    if (s?.typeId !== id || s.amount < n) continue;
    const rest = s.amount - n;
    if (rest) c.getSlot(i).amount = rest; else c.setItem(i, undefined);
    s.amount = n;
    return s;
  }
  return undefined;
}

let dropped;                                             // {t, player}: who dropped a shown item last
/** A click on a button drops its item in front of the player. */
function noteDrop(at, dim) {
  let near = 9, player;
  for (const s of screens) for (const p of s.m.viewers.values()) {
    try { const l = p.location, d = Math.hypot(l.x - at.x, l.y + 1.3 - at.y, l.z - at.z); if (p.dimension.id === dim.id && d < near) { near = d; player = p; } } catch { /* left */ }
  }
  if (player) dropped = { t: system.currentTick, player };
}
const watching = (id) => { for (const s of screens) if (s.m.viewers.has(id)) return true; return false; };

const EMPTY = { id: "none" };
class Screen {
  constructor(m, box) {
    const d = SCREENS[short(m.id)];
    this.m = m;
    this.src = m.id === TANK_HATCH ? m.ctrl : m;       // the hatch of a large tank opens the screen of the tank
    this.box = box;
    this.chest = m.id === CHEST;
    this.held = new Map();                             // item -> last tick somebody had it on the pointer
    this.mod = d.mod;
    this.spec = d.spec;
    this.first = d.n + d.mod.length;
    this.keys = [];                                    // what lies in the display slots
    this.now = [];
    this.modKeys = [];
    this.lock = false;                                 // lock editing
    this.mode = 0; this.kind = 2; this.low = false;    // reactor: view, neutrons, lower half of Extreme
    this.guests = new Map();                           // everybody who had it open, to search them once more after closing
    this.jei = d.jei && new Viewer(this);
    if (this.jei) {                                    // the same slots while recipes are open
      this.closed = d.spec;
      this.opened = d.spec.slice();
      d.jei[1].forEach((i, k) => { this.opened[i - this.first] = ["over", k]; });
    }
    this.slots = Array.from({ length: Math.max(0, Math.min(box.size, this.first + d.spec.length) - d.n) }, (_, i) => box.getSlot(d.n + i));
  }
  get viewers() { return [...this.m.viewers.values()]; }
  say(key, ...args) { return say(this.locale, key, ...args); }

  draw() {
    const { m, mod, jei } = this;
    if (m.id === TANK_HATCH && (!this.src || this.src.gone)) this.src = m.ctrl;
    const { src } = this;
    for (const [id, p] of m.viewers) this.guests.set(id, p);
    try { this.locale = this.viewers[0]?.clientSystemInfo.locale; } catch { this.locale = undefined; }
    if (jei) { this.spec = jei.open ? this.opened : this.closed; jei.refresh(); }
    const { spec } = this;
    for (let j = 0; j < spec.length; j++) {
      const [kind, ...args] = spec[j], at = mod.length + j;
      if (!this.slots[at]) return;
      if (kind === "inbox") {                             // empty, but an open recipe may have used the slot
        if (this.keys[j] !== undefined) { this.slots[at].setItem(undefined); this.keys[j] = this.now[j] = undefined; }
        continue;
      }
      const d = (src && !src.gone ? SHOW[kind](src, this, ...args) : kind === "volume" && { id: "text_alone" }) || EMPTY, key = d.key ??= `${d.real ?? d.id}|${d.n ?? 1}|${d.name ?? ""}|${d.lore?.length ? JSON.stringify(d.lore) : ""}`;
      if (key === this.keys[j]) continue;
      let s;
      if (d.real) { try { s = shownItem(d.real, d.lore, d.n); } catch { s = undefined; } }
      if (!d.real) try { s = new ItemStack(UI + d.id, d.n ?? 1); } catch { s = undefined; }          // a fluid of another add-on has no picture here
      s ??= new ItemStack(NONE, 1);
      if (d.name) s.nameTag = ("§r" + d.name).slice(0, 250);
      if (d.lore?.length && !d.real) s.setLore(d.lore.map((l) => join(d.plain ? "§r" : "§r§f", l)));
      this.slots[at].setItem(s);
      this.keys[j] = key;
      this.now[j] = [s.typeId, s.amount];
    }
  }

  /** Every tick: what did the viewers take or put? */
  poll() {
    const { m, mod, spec, slots } = this, now = system.currentTick;
    for (const p of m.viewers.values()) { try { const c = p.getComponent("minecraft:cursor_inventory")?.item; if (c) this.held.set(c.typeId, now); } catch { /* left */ } }
    let hits;
    for (let j = 0; j < spec.length; j++) {
      const s = slots[mod.length + j], want = this.now[j];
      if (spec[j][0] === "inbox") { if (s?.hasItem()) { const got = s.getItem(); s.setItem(undefined); if (!isShown(got)) this.sort(got); } continue; }
      if (!s || !want) break;
      if (s.hasItem() && s.typeId === want[0] && s.amount === want[1]) continue;
      (hits ??= []).push(j);
    }
    if (hits) this.clicked(hits);
    for (let j = 0; j < mod.length; j++) this.syncModule(j);
    if (this.lock) this.lockEditing();
    else if (this.chest) this.tendGhosts();
    this.draw();
  }
  clicked(hits) {
    const { m, mod, spec, slots, src } = this, viewers = this.viewers, clicks = hits.length < 4;       // more at once: something else emptied the container
    // a transporter of Mekanism may have pulled a button out: only a click leaves a dropped item or one on the pointer
    const piped = [0, 1, 2, 3, 4, 5].some((d) => { try { return isTransporter(m.dim.getBlock({ x: m.x + DX[d], y: m.y + DY[d], z: m.z + DZ[d] }).typeId); } catch { return false; } });
    const found = viewers.map((p) => [p, sweep(p)]), by = found.find((x) => x[1]) ?? [dropped && system.currentTick - dropped.t <= 2 && viewers.includes(dropped.player) ? dropped.player : viewers[viewers.length - 1]];
    for (const j of hits) {
      const s = slots[mod.length + j], stack = s.hasItem() ? s.getItem() : undefined, c = { player: by[0], shift: by[1] === "pointer", stack: stack && !isShown(stack) ? stack : undefined, held: pointerOf(by[0]), one: !!stack && isShown(stack) && stack.typeId === this.now[j]?.[0] };
      if (c.stack) s.setItem(undefined);
      this.keys[j] = undefined;
      const [kind, ...args] = spec[j], act = PRESS[kind];
      let done = false;
      try { done = c.player && act && clicks && !(piped && !c.stack && !by[1] && !(dropped && system.currentTick - dropped.t <= 2)) && src && !src.gone ? act(src, this, c, ...args) : false; } catch (e) { console.error(`[MI] screen ${m.id} ${kind}: ${e}\n${e?.stack}`); }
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
    const by = this.viewers[0], item = stack && s.getItem(), added = item ? (!have ? item.amount : item.typeId === have[0] ? item.amount - have[1] : 0) : 0;
    if (added > 0 && !isShown(item) && this.shifted(item.typeId, o.ok(item.typeId))) { write(); item.amount = added; this.sort(item); return; }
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
        m.lockItem(i, m.locks[i] === undefined || (m.locks[i] === "" && got) ? got?.typeId ?? "" : undefined);      // togglePlayerLock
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
        // Touch has no pointer: two taps move the items to the inventory, so they are fetched from there. With a shift click they stay, and the slot is kept empty.
        if (!s.hasItem()) {
          const p = this.viewers.find(touching);
          const back = p && takeBack(p, id, n);
          if (back) m.cont.setItem(i, back);
          else if (!p && this.viewers.some((v) => holds(v, id))) { m.types[i] = ""; m.counts[i] = 0; m.lockItem(i, ""); }
        }
      }
      const s2 = s.hasItem();                                   // what could not be put back was really taken
      if (s2 ? s.typeId !== id || s.amount !== n : n) { m.types[i] = s2 ? s.typeId : ""; m.counts[i] = s2 ? s.amount : 0; m.changes++; }
    }
  }
  putGhost(i) {
    const { m } = this, l = m.lockOf(i);
    let s;
    if (l) try { s = shownItem(l, capacity(m, i)); } catch { s = undefined; }
    if (!s) { s = new ItemStack(FREE, 1); s.setLore([join("§r§7", tr("be.LockHint"))]); }
    m.cont.setItem(i, s);
    this.ghosts[i] = l ?? "-";
  }
  /** The chest has no spare slots to show what its empty slots are locked to, so those items lie in the slots themselves. */
  tendGhosts() {
    const { m } = this, ghosts = (this.ghosts ??= {});
    for (const i of lockable(m)) {
      const want = m.counts[i] ? "" : m.lockOf(i) || "", have = ghosts[i], s = m.slots[i], id = s.hasItem() ? s.typeId : "";
      if (!want && have === undefined) continue;
      if (id && !this.isGhost(i)) { if (have !== undefined) { delete ghosts[i]; this.viewers.forEach(sweep); } continue; }    // somebody put something in
      if (!want) { if (id) m.cont.setItem(i, undefined); delete ghosts[i]; continue; }
      if (id && have === want) continue;
      if (!id && have !== undefined) this.viewers.forEach(sweep);
      this.putGhost(i);
    }
  }
  /** Does slot i hold an item that is only shown? */
  isGhost(i) {
    const g = this.ghosts?.[i], s = this.m.slots[i];
    if (g === undefined || !s.hasItem()) return false;
    return s.typeId.startsWith(UI) || (s.typeId === g && isShown(s.getItem()));
  }
  /** The container for pipes and hoppers: ghosts are empty slots. */
  get transport() {
    const c = this.m.cont, no = { hasItem: () => false };
    return (this.seen ??= { getSlot: (i) => (this.isGhost(i) ? no : c.getSlot(i)), getItem: (i) => (this.isGhost(i) ? undefined : c.getItem(i)), setItem: (i, s) => { c.setItem(i, s); if (this.ghosts) delete this.ghosts[i]; } });
  }

  /** Did this item come straight from the inventory, not from the pointer? Touch puts items straight into the slot that was tapped, so there only misfits are sorted. */
  shifted(id, fits) {
    if (system.currentTick - (this.held.get(id) ?? -100) <= 4) return false;
    if (!fits) return true;
    return !touching(this.viewers[0]);
  }
  /** Items a shift click has put into the machine's own slots: taken out and sorted in by Java's rules. */
  arrivals() {
    const { m } = this;
    for (let i = 0; i < m.n; i++) {
      const s = m.slots[i];
      if (!s.hasItem() || this.isGhost(i) || (this.lock && m.flagsOf(i) & P_LOCK)) continue;
      const id = s.typeId, n = s.amount, had = m.types[i] === id ? m.counts[i] : 0;
      if (n <= had || (m.counts[i] && !had) || !this.shifted(id, !!(m.flagsOf(i) & P_IN) && m.allows(i, id) && m.acceptsItem(i, id))) continue;
      const got = s.getItem();
      got.amount = n - had;
      if (had) s.amount = had; else m.cont.setItem(i, undefined);
      this.sort(got);
    }
  }
  /** ConfigurableScreenHandler.handleShiftClick: into a tank, or into the machine (equal stacks first), or into one slot of the side panel. The rest goes back. */
  sort(stack) {
    const { m } = this, by = this.viewers[0], id = stack.typeId, max = stack.maxAmount;
    if (!by) { m.dim.spawnItem(stack, m.pos); return; }
    for (const i of m.tanksWith(P_IN)) {
      const was = m.fluids[i].a;
      const rest = pour(m, i, stack, by, false);
      if (m.fluids[i].a !== was) { m.dirty = true; if (rest) give(by, rest); return; }
    }
    let left = stack.amount;
    for (const free of [false, true]) {
      for (let i = 0; i < m.n && left; i++) {
        if (!(m.flagsOf(i) & P_IN) || !m.allows(i, id) || !m.acceptsItem(i, id)) continue;
        const have = m.counts[i], k = Math.min(left, m.capOf(i, max) - have);
        if (k <= 0 || (free ? have : !have || m.types[i] !== id || !m.slots[i].isStackableWith(stack))) continue;
        if (have) m.slots[i].amount = have + k;
        else { const part = stack.clone(); part.amount = k; m.cont.setItem(i, part); if (this.ghosts) delete this.ghosts[i]; }
        m.types[i] = id; m.counts[i] = have + k; m.changes++;
        left -= k;
      }
    }
    for (const kind of ["upgrade", "casing", "redstone", "overdrive"]) {
      const j = this.mod.indexOf(kind), o = MODULE[kind], have = j >= 0 && (o.get(m) || undefined);
      if (left < stack.amount || j < 0 || !o.ok(id) || (have && have[0] !== id)) continue;
      const k = Math.min(left, o.max - (have ? have[1] : 0));
      if (k <= 0) continue;
      const part = stack.clone();
      part.amount = (have ? have[1] : 0) + k;
      o.set(m, part);
      left -= k;
      m.dirty = true;
      flush(m);
      this.syncModule(j);
    }
    if (left) { stack.amount = left; give(by, stack); }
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
    m.panel = false;
    m.dirty = true;
  }
}

export function openScreen(m) {
  if (m.screen || !hasScreen(m.id)) return;
  const box = m.block.getComponent("minecraft:inventory")?.container;
  if (!box) return;
  m.handOver(m.viewers.values().next().value);
  m.screen = new Screen(m, box);
  if (!m.panel) { m.panel = m.dirty = true; flush(m); }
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
      try { s.poll(); if (!s.lock && !s.chest) s.dropGhosts(); } catch (e) { console.error(`[MI] screen of ${m.id}: ${e}\n${e?.stack}`); }
    }
  }, 1);
  // Nothing of a screen may end up in the world or in an inventory, whatever happened to the block.
  world.afterEvents.entitySpawn.subscribe(({ entity }) => {
    if (!entity.isValid || entity.typeId !== "minecraft:item") return;
    const s = entity.getComponent("minecraft:item")?.itemStack;
    if (s && isShown(s)) { noteDrop(entity.location, entity.dimension); entity.remove(); }
  });
  world.afterEvents.playerInventoryItemChange.subscribe((e) => {
    if (e.itemStack && isShown(e.itemStack) && !watching(e.player.id)) inventoryOf(e.player).setItem(e.slot, undefined);
  });
}
