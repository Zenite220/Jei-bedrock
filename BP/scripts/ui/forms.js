// Live screens. Machines with item slots open the engine's container on use; everything a container
// cannot show (tanks, energy, progress, locks, output side, modules) is on these forms.
import { ItemStack, system } from "@minecraft/server";
import { CustomForm, ObservableBoolean, ObservableNumber, ObservableString, ObservableUIRawMessage } from "@minecraft/server-ui";
import { FLUIDS } from "../data/fluids.js";
import { BUCKETS as PNEUMATIC } from "../data/pneumatic.js";
import { TIERS, PIPE_UPGRADES } from "../data/pipes.js";
import { UPGRADES } from "../data/misc.js";
import { RP_UUID } from "../data/pack.js";
import { NS, tr, text, join, num, energy, bar, fluidName, itemName, heldItem, inventoryOf, exchangeHeld, isCreative, give, takeHeld, relToAbs, absToRel, maxStack, actionBar } from "../core/util.js";
import { entryMatches, entryName, entryOf } from "../core/itemstore.js";
import { IO } from "../machines/crafter.js";
import { P_IN, P_OUT, P_LOCK } from "../machines/machine.js";
import { moduleStack } from "../player/modules.js";
import { multiblockForm } from "./multiblock.js";

export const be = (k, ...a) => tr("be." + k, ...a);
export const open = new Map();                          // player id -> {form, update, since}
const BUCKETS = new Map([...Object.entries(FLUIDS).map(([f, v]) => [v.b, f]), ...Object.entries(PNEUMATIC)]);     // both mods have some liquids
export const fluidInBucket = (id) => BUCKETS.get(id);
export const bucketOf = (fluid) => FLUIDS[fluid]?.b;
export const fluidIcon = (f) => (f ? `textures/ui/mi/fluid/${f.split(":")[1]}` : "textures/ui/mi/slot/fluid");

const close = (form) => { try { form?.close(); } catch { /* the player already closed it */ } };
/** Builds a screen whose lines follow the machine. `build(ui)` declares it once; the live lines are functions. */
export function show(player, title, valid, build) {
  close(open.get(player.id)?.form);
  const form = new CustomForm(player, title), live = [];
  const watch = (fn, make, set) => {
    let last = JSON.stringify(fn());
    const o = make(fn());
    live.push(() => { const v = fn(), s = JSON.stringify(v); if (s !== last) { last = s; set(o, v); } });
    return o;
  };
  const raw = (v) => (typeof v === "string" ? text(v) : v);
  const ui = {
    form,
    text: (fn) => (typeof fn === "function" ? watch(() => raw(fn()), (v) => new ObservableUIRawMessage(v), (o, v) => o.setData(v)) : raw(fn)),
    flag: (fn) => watch(fn, (v) => new ObservableBoolean(v), (o, v) => o.setData(v)),
    label: (fn, when) => form.label(ui.text(fn), when ? { visible: ui.flag(when) } : undefined),
    header: (v) => form.header(ui.text(v)),
    line: () => form.divider(),
    button: (label, act, when) => form.button(ui.text(label), guard(act), when ? { visible: ui.flag(when) } : undefined),
    toggle: (label, get, set) => {
      const o = new ObservableBoolean(get(), { clientWritable: true });
      o.subscribe((v) => { if (valid() && v !== get()) set(v); });
      live.push(() => { if (o.getData() !== get()) o.setData(get()); });
      form.toggle(ui.text(label), o);
    },
    choose: (label, names, get, set) => {
      const o = new ObservableNumber(get(), { clientWritable: true });
      o.subscribe((v) => { if (valid() && v !== get()) set(v); });
      live.push(() => { if (o.getData() !== get()) o.setData(get()); });
      form.dropdown(ui.text(label), o, names.map((n, value) => ({ label: raw(n), value })));
    },
    slide: (label, min, max, get, set) => {
      const o = new ObservableNumber(get(), { clientWritable: true });
      o.subscribe((v) => { v = Math.round(v); if (valid() && v !== get()) set(v); });
      live.push(() => { if (Math.round(o.getData()) !== get()) o.setData(get()); });
      form.slider(ui.text(label), o, min, max, { step: 1 });
    },
    /** A whole number of any size, typed in. */
    number: (label, get, set) => {
      let shown = get();
      const o = new ObservableString(String(shown), { clientWritable: true });
      o.subscribe((s) => {
        const v = Math.max(-2147483648, Math.min(2147483647, Math.round(Number(s.trim().replace(",", ".")))));
        if (s.trim() && Number.isFinite(v) && valid() && v !== get()) set((shown = v));
      });
      live.push(() => { const v = get(); if (v !== shown) o.setData(String((shown = v))); });          // changed by someone else
      form.textField(ui.text(label), o);
    },
    input: (label, get, set) => {
      const o = new ObservableString(get(), { clientWritable: true });
      o.subscribe((v) => { if (valid() && v !== get()) set(v); });
      form.textField(ui.text(label), o);
    },
    picture: (path, width) => form.image(path, RP_UUID, { width }),
    icon: (fn) => form.image(watch(fn, (v) => new ObservableString(v), (o, v) => o.setData(v)), RP_UUID, { width: 24 }),
  };
  // button callbacks may still arrive after the block was broken
  function guard(act) { return () => { if (valid()) system.run(() => { if (valid()) act(); }); else close(form); }; }
  build(ui);
  form.closeButton();
  open.set(player.id, { form, update: () => { if (!valid()) { close(form); return false; } for (const f of live) f(); return true; }, since: system.currentTick });
  form.show().catch((e) => { if (e?.name !== "PlayerLeftError" && !String(e).includes("player left")) console.warn(`[MI] form: ${e}`); }).finally(() => { if (open.get(player.id)?.form === form) open.delete(player.id); });
  return form;
}
/** Another kind of screen is about to open. */
export const closeForm = (player) => { close(open.get(player.id)?.form); open.delete(player.id); };
export const formOf = (player) => open.get(player.id)?.form;

export function startForms() {
  system.runInterval(() => {
    for (const [id, o] of open) {
      try { if (!o.update() || (system.currentTick - o.since > 40 && !o.form.isShowing())) open.delete(id); } catch { open.delete(id); }
    }
  }, 4);
}

export const near = (player, inst) => {
  if (!player.isValid || inst.gone || player.dimension.id !== inst.dim.id) return false;
  const p = player.location;
  return (p.x - inst.x - 0.5) ** 2 + (p.y - inst.y - 0.5) ** 2 + (p.z - inst.z - 0.5) ** 2 <= 100;
};

// ------------------------------------------------------------------ containers in hand
/** Empties the held bucket into the first tank that takes it, or fills the held empty bucket. */
export function useBucket(player, fill, drain, contents) {
  const held = heldItem(player);
  if (!held) return false;
  const f = fluidInBucket(held.typeId);
  if (f) {
    if (fill(f, 1000, true) < 1000 || !exchangeHeld(player, held.typeId, "minecraft:bucket")) return false;
    fill(f, 1000, false);
    player.playSound(f === "minecraft:lava" ? "bucket.empty_lava" : "bucket.empty_water");
    return true;
  }
  if (held.typeId === "minecraft:bucket") {
    for (const g of contents()) {
      const b = bucketOf(g);
      if (!b || drain(g, 1000, true) < 1000 || !exchangeHeld(player, held.typeId, b)) continue;
      drain(g, 1000, false);
      player.playSound(g === "minecraft:lava" ? "bucket.fill_lava" : "bucket.fill_water");
      return true;
    }
  }
  return false;
}
export function machineBucket(player, m, only) {
  const slots = m.fluids.map((_, i) => i).filter((i) => only === undefined || i === only);
  const ins = slots.filter((i) => m.fluidFlags(i) & P_IN), outs = slots.filter((i) => m.fluidFlags(i) & P_OUT);
  outs.sort((a, b) => (m.fluidFlags(a) & P_IN) - (m.fluidFlags(b) & P_IN));      // pure outputs first
  return useBucket(player, (f, n, s) => m.fillTanks(f, n, s, ins), (f, n, s) => m.drainTanks(f, n, s, outs), () => outs.map((i) => m.fluids[i].f).filter(Boolean));
}

// ------------------------------------------------------------------ machines
const sideNames = (m) => (m.d.face ? [0, 1, 2, 3, 4, 5].map((i) => be("Side" + i)) : [0, 1, 2, 3, 4, 5].map((i) => be("Dir" + relToAbs(i, 2))));

/** Progress, energy use and overclock of a machine that runs recipes. */
export function crafterLines(ui, m) {
  const c = m.crafter;
  ui.label(() => join(m.active ? "§a" : "§7", be(m.active ? "Working" : "Idle")));
  ui.label(() => (c.recipe ? be("Making", join(...outputs(c.recipe))) : ""));
  ui.label(() => join(tr("Progress", `${Math.floor(c.progress() * 100)} %`), "\n", bar(c.progress(), 1)));
  ui.label(() => tr("EfficiencyEu", energy(c.lastEu)));
  if (m.addGunpowder) ui.label(() => tr("GunpowderTime", `${Math.ceil(m.boost / 20)} s`), () => m.boost > 0);
  else ui.label(() => join(tr("EfficiencyTicks", c.eff, c.maxEff), "\n", tr("EfficiencyMaxOverclock", energy(m.maxRecipeEu()))));
  ui.label(() => join("§e", tr("MachineMultipleRecipes1"), "\n", tr("MachineMultipleRecipes2")), () => c.multiple);
}
export function boilerLines(ui, m) {
  ui.label(() => join(tr("Temperature", Math.round(m.temp)), "\n", bar(m.temp, m.d.heat.tmax)));
  if (m.burner) ui.label(() => join(be("Fuel", Math.round(m.progress() * 100)), "\n", bar(m.progress(), 1)));
}
export function moduleLines(ui, player, m) {
  const { d } = m;
  if (!d.rs && !d.cas && !d.up) return;
  ui.header(be("Modules"));
  if (d.rs) {
    ui.label(tr("AcceptsRedstoneControlModule"), () => !m.redstone);
    ui.toggle(() => tr("RedstoneControlModuleMachineRequires", tr(m.redstone === 2 ? "SignalLow" : "SignalHigh")), () => m.redstone === 2, (v) => { if (m.redstone) { m.redstone = v ? 2 : 1; m.dirty = true; } });
  }
  if (d.up) ui.label(tr("AcceptsUpgrades"), () => !m.upgrade);
  if (d.od) ui.label(tr("AcceptsOverdriveModule"), () => !m.overdrive);
  if (d.cas) ui.label(() => tr("MachineCasingVoltage", text(TIERS[m.casing].name)));
  for (const kind of ["redstone", "casing", "upgrade", "overdrive"]) {
    if (!{ redstone: d.rs, casing: d.cas, upgrade: d.up, overdrive: d.od }[kind]) continue;
    const has = () => (kind === "redstone" ? m.redstone > 0 : kind === "casing" ? m.casing > 0 : kind === "upgrade" ? !!m.upgrade : m.overdrive > 0);
    const name = () => (kind === "redstone" ? itemName(NS + "redstone_control_module") : kind === "casing" ? itemName(TIERS[m.casing].hull ?? NS + "basic_machine_hull") : kind === "upgrade" ? join(itemName(m.upgrade?.[0] ?? NS + "basic_upgrade"), ` x${m.upgrade?.[1] ?? 0} (+${energy(m.upgrade ? UPGRADES[m.upgrade[0]] * m.upgrade[1] : 0)} BE/t)`) : itemName(NS + "overdrive_module"));
    ui.button(() => be("TakeOut", name()), () => { const low = m.redstone === 2, r = m.uninstall(kind); if (r) for (const s of moduleStack(r[0], r[1], kind === "redstone" && low)) give(player, s); }, has);
  }
}

export function machineForm(player, m) {
  if (m.d.k === "large_tank_hatch") {
    if (m.ctrl) multiblockForm(player, m.ctrl);
    else actionBar(player, join("§c", tr("NoLargeTank")));
    return;
  }
  if (m.cells) { multiblockForm(player, m); return; }
  const d = m.d, valid = () => near(player, m);
  show(player, { translate: `tile.${m.id}.name` }, valid, (ui) => {
    if (m.crafter) crafterLines(ui, m);
    if (d.ht) ui.label(() => (m.ctrl ? be("PartOf", { translate: `tile.${m.ctrl.id}.name` }) : be("NotLinked")));
    if (d.k === "boiler" || m.history) boilerLines(ui, m);
    if (m.left !== undefined) ui.label(() => tr("RemAbsorption", num(m.left), num(m.component()?.max ?? 0)), () => m.left > 0);
    if (d.k === "generator") ui.label(() => tr("GeneratorCurrentEu", tr("EuT", energy(m.produced), "")));
    if (m.countSources) ui.label(() => join(be("WaterSources", m.sources), "\n", tr("Progress", `${m.pumped} %`)));
    if (d.k === "replicator") ui.label(() => join(tr("Progress", `${Math.floor(m.progress() * 100)} %`), "\n", bar(m.progress(), 1)));
    if (m.capacity() > 0) ui.label(() => join(tr("EnergyStored", tr("EuMaxed", energy(m.eu), energy(m.capacity()), "")), "\n", bar(m.eu, m.capacity())));

    m.fluids.forEach((_, i) => {
      ui.line();
      const t = () => m.fluids[i];
      ui.icon(() => fluidIcon(t().f || m.fluidLockOf(i)));
      ui.label(() => join(fluidName(t().f || m.fluidLockOf(i)), t().f || m.fluidLockOf(i) ? "" : "", `\n${num(t().a)} / ${num(m.tankCap(i))} mB\n`, bar(t().a, m.tankCap(i))));
      const f = m.fluidFlags(i);
      if (f & (P_IN | P_OUT)) ui.button(be("UseBucket"), () => machineBucket(player, m, i) || player.playSound("note.bass"));
      ui.button(be("EmptyTank"), () => { t().a = 0; t().f = ""; m.fluidChanged(); }, () => t().a > 0 && heldItem(player)?.typeId === NS + "trash_can");
      if (f & P_LOCK) {
        ui.label(() => join("§6", be("LockedTo", fluidName(m.fluidLocks[i]))), () => m.fluidLocks[i] !== undefined);
        ui.button(() => be(m.fluidLocks[i] !== undefined ? "Unlock" : t().f ? "LockContents" : "LockHeldFluid"), () => {
          if (m.fluidLocks[i] !== undefined) m.lockFluid(i, undefined);
          else m.lockFluid(i, t().f || (fluidInBucket(heldItem(player)?.typeId) ?? ""));
        });
      }
    });

    ui.line();
    if (d.out) ui.choose(be(d.in === 1 ? "InputSide" : "OutputSide"), sideNames(m), () => absToRel(m.out, m.facing), (v) => m.setOutput(relToAbs(v, m.facing)));
    if (d.xi) ui.toggle(() => (m.history ? be("ItemAutoBoth") : tr(`ItemAuto${d.in === 1 ? "Insert" : "Extract"}${m.autoItems ? "On" : "Off"}`)), () => m.autoItems, (v) => m.setAuto(true, v));
    if (d.xf) ui.toggle(() => (m.history ? be("FluidAutoBoth") : tr(`FluidAuto${d.in === 1 ? "Insert" : "Extract"}${m.autoFluids ? "On" : "Off"}`)), () => m.autoFluids, (v) => m.setAuto(false, v));
    if (d.it.length) ui.button(be("Slots"), () => slotsForm(player, m));
    moduleLines(ui, player, m);
  });
}
const outputs = (r) => r[IO].map((x) => join(itemName(x[0]), x[1] > 1 ? ` x${x[1]}` : "")).concat(r[6].map((x) => fluidName(x[0]))).flatMap((x, i) => (i ? [", ", x] : [x]));

const slotName = (m, i) => { const f = m.flagsOf(i); return be(f & P_IN ? (f & 16 ? "SlotAny" : "SlotIn") : "SlotOut", i + 1); };
export function slotsForm(player, m) {
  show(player, be("Slots"), () => near(player, m), (ui) => {
    ui.label(be("LocksItems"));
    ui.button(tr("ShiftClickToLockAll"), () => { m.scan(); m.types.forEach((t, i) => { if (m.locks[i] === undefined) m.lockItem(i, t); }); });
    ui.button(tr("ShiftClickToUnlockAll"), () => m.types.forEach((_, i) => m.lockItem(i, undefined)));
    for (let i = 0; i < m.n; i++) {
      ui.button(() => join(slotName(m, i), ": ", m.counts[i] ? itemName(m.types[i]) : tr("Empty"), m.counts[i] ? ` x${m.counts[i]}` : "", m.locks[i] !== undefined ? join("\n§6", be("LockedTo", itemName(m.locks[i]))) : "", m.caps[i] !== undefined ? join("\n§6", be("Capacity"), `: ${m.caps[i]}`) : ""), () => slotForm(player, m, i));
    }
    ui.button(be("Back"), () => machineForm(player, m));
  });
}
function slotForm(player, m, i) {
  show(player, slotName(m, i), () => near(player, m), (ui) => {
    ui.label(() => join(m.counts[i] ? itemName(m.types[i]) : tr("Empty"), m.counts[i] ? ` x${m.counts[i]}` : ""));
    if (m.flagsOf(i) & P_LOCK) {
      ui.label(() => join("§6", be("LockedTo", itemName(m.locks[i]))), () => m.locks[i] !== undefined);
      ui.button(be("LockContents"), () => m.lockItem(i, m.types[i]), () => m.counts[i] > 0);
      ui.button(be("LockHeld"), () => { const h = heldItem(player); if (!h || !m.lockItem(i, h.typeId)) player.playSound("note.bass"); });
      ui.button(be("KeepEmpty"), () => m.lockItem(i, ""), () => !m.counts[i]);
      ui.button(be("Unlock"), () => m.lockItem(i, undefined), () => m.locks[i] !== undefined);
    }
    ui.slide(be("Capacity"), 0, 64, () => m.caps[i] ?? 64, (v) => m.setCap(i, v));
    ui.button(be("Back"), () => slotsForm(player, m));
  });
}

// ------------------------------------------------------------------ pipes
export function pipeForm(player, host, node, dir) {
  const conn = () => node.conns[dir], c = conn();
  const valid = () => near(player, host) && host.nodes.includes(node) && conn() === c;
  const touch = () => { host.touch(); if (node.net) node.net.ends = null; };
  show(player, itemName(NS + node.type), valid, (ui) => {
    ui.choose(be("ConnectionType"), [join(tr("PipeConnectionIn"), " - ", tr("PipeConnectionTooltipInsertOnly")), join(tr("PipeConnectionIO"), " - ", tr("PipeConnectionTooltipInsertOrExtract")), join(tr("PipeConnectionOut"), " - ", tr("PipeConnectionTooltipExtractOnly"))], () => c.m, (v) => { c.m = v; touch(); });
    if (node.kind === "fluid") {
      ui.number(() => tr("PriorityTransfer", c.p), () => c.p, (v) => { c.p = v; touch(); });
      ui.label(tr("PriorityTransferHelp"));
      ui.line();
      const f = () => node.net?.fluid ?? "";
      ui.icon(() => fluidIcon(f()));
      ui.label(() => join(tr("NetworkFluid"), ": ", fluidName(f()), "\n", tr("NetworkAmount"), `: ${num(node.net?.amount ?? 0)} / ${num(node.net?.capacity() ?? 0)} mB\n`, tr("NetworkTransfer"), `: ${num(node.net?.rate ?? 0)} mB/t`));
      ui.button(be("SetFluidHeld"), () => { const h = fluidInBucket(heldItem(player)?.typeId); if (!h || !node.net?.setFluid(h)) player.playSound("note.bass"); });
      ui.button(be("ClearFluid"), () => node.net?.setFluid("") || player.playSound("note.bass"), () => f() !== "");
      return;
    }
    ui.number(() => tr("PriorityInsert", c.ip), () => c.ip, (v) => { c.ip = v; touch(); });
    ui.number(() => tr("PriorityExtract", c.ep), () => c.ep, (v) => { c.ep = v; touch(); });
    ui.label(tr("PriorityItemHelp", tr("PipeConnectionOut"), tr("PipeConnectionIn")));
    ui.line();
    ui.toggle(() => tr(c.w ? "Whitelist" : "Blacklist"), () => c.w, (v) => { c.w = v; touch(); });
    ui.label(() => join("§e", tr("EmptyWhitelistWarning")), () => c.w && !c.f.some(Boolean));
    ui.label(() => be("Filter", c.f.filter(Boolean).length, 21));
    ui.button(be("FilterAdd"), () => {
      const h = heldItem(player);
      if (!h || c.f.length >= 21 || c.f.some((e) => entryMatches(e, h, host))) { player.playSound("note.bass"); return; }
      c.f.push(entryOf(h, host));
      touch();
    }, () => c.f.length < 21);
    for (let i = 0; i < 21; i++) ui.button(() => (c.f[i] ? be("FilterRemove", entryName(c.f[i], host)) : ""), () => { c.f.splice(i, 1); touch(); }, () => !!c.f[i]);
    ui.line();
    ui.label(() => (c.u ? join(itemName(c.u[0]), ` x${c.u[1]}`) : tr("PutMotorToUpgrade")));
    ui.button(be("InsertUpgrade"), () => insertMotors(player, c) ? touch() : player.playSound("note.bass"));
    ui.button(() => be("TakeOut", itemName(c.u?.[0] ?? NS + "motor")), () => { if (!c.u) return; const u = c.u; c.u = null; giveMany(player, ...u); touch(); }, () => !!c.u);
    ui.label(() => join(tr("NetworkMovedItems"), `: ${node.net?.moved ?? 0}\n`, tr("NetworkDelay"), `: ${((node.net?.wait ?? 0) / 20).toFixed(1)} s`));
  });
}
function insertMotors(player, c) {
  const h = heldItem(player);
  if (!h || !PIPE_UPGRADES[h.typeId] || (c.u && c.u[0] !== h.typeId)) return false;
  const n = Math.min(h.amount, maxStack(h.typeId) - (c.u?.[1] ?? 0));
  if (n <= 0 || !takeHeld(player, h.typeId, n)) return false;
  c.u = [h.typeId, (c.u?.[1] ?? 0) + n];
  return true;
}
export function giveMany(player, id, n) {
  for (const max = maxStack(id); n > 0; n -= max) give(player, new ItemStack(id, Math.min(max, n)));
}
/** Takes up to n of an item from anywhere in the inventory. */
export function fetchItems(player, id, n) {
  if (isCreative(player)) return n;
  const c = inventoryOf(player);
  let left = n;
  for (let i = 0; i < c.size && left; i++) {
    const s = c.getSlot(i);
    if (!s.hasItem() || s.typeId !== id) continue;
    const k = Math.min(left, s.amount);
    if (k === s.amount) c.setItem(i, undefined); else s.amount -= k;
    left -= k;
  }
  return n - left;
}
