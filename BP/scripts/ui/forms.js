// Details of a machine, for a player who sneaks and uses it with an empty hand: what its own screen (ui/screen.js) has no room for.
// And the screens of the pipe connections, laid out as in PipeScreen.java.
import { ItemStack } from "@minecraft/server";
import { FLUIDS } from "../data/fluids.js";
import { BUCKETS as PNEUMATIC } from "../data/pneumatic.js";
import { TIERS, PIPE_UPGRADES } from "../data/pipes.js";
import { UPGRADES } from "../data/misc.js";
import { AT, PICS } from "../data/panels.js";
import { NS, tr, text, join, num, energy, bar, fluidName, itemName, heldItem, inventoryOf, exchangeHeld, isCreative, give, relToAbs, absToRel, maxStack, actionBar } from "../core/util.js";
import { entryId, entryMatches, entryName, entryOf } from "../core/itemstore.js";
import { IO } from "../machines/crafter.js";
import { P_IN, P_OUT, P_LOCK } from "../machines/machine.js";
import { moduleStack } from "../player/modules.js";
import { multiblockForm } from "./multiblock.js";
import { be, cell, fluidIcon, iconOf, inventoryCells, itemCell, present, show } from "./panel.js";

const BUCKETS = new Map([...Object.entries(FLUIDS).map(([f, v]) => [v.b, f]), ...Object.entries(PNEUMATIC)]);     // both mods have some liquids
export const fluidInBucket = (id) => BUCKETS.get(id);
export const bucketOf = (fluid) => FLUIDS[fluid]?.b;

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
      ui.label(() => join(fluidName(t().f || m.fluidLockOf(i)), `\n${num(t().a)} / ${num(m.tankCap(i))} mB\n`, bar(t().a, m.tankCap(i))));
      const f = m.fluidFlags(i);
      if (f & (P_IN | P_OUT)) ui.button(be("UseBucket"), () => machineBucket(player, m, i) || deny(player), undefined, fluidIcon(t().f || m.fluidLockOf(i)));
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

const deny = (player) => { player.playSound("note.bass"); };
const slotName = (m, i) => { const f = m.flagsOf(i); return be(f & P_IN ? (f & 16 ? "SlotAny" : "SlotIn") : "SlotOut", i + 1); };
export function slotsForm(player, m) {
  return show(player, be("Slots"), () => near(player, m), (ui) => {
    ui.label(be("LocksItems"));
    ui.button(be("LockAll"), () => { m.scan(); m.types.forEach((t, i) => { if (m.locks[i] === undefined) m.lockItem(i, t); }); });
    ui.button(be("UnlockAll"), () => m.types.forEach((_, i) => m.lockItem(i, undefined)));
    ui.line();
    m.scan();
    for (let i = 0; i < m.n; i++) {
      const more = [...(m.locks[i] !== undefined ? [be("LockedTo", itemName(m.locks[i]))] : []), ...(m.caps[i] !== undefined ? [be("Capacity"), `: ${m.caps[i]}`] : [])];
      ui.button(join(slotName(m, i), ": ", m.counts[i] ? itemName(m.types[i]) : tr("Empty"), m.counts[i] ? ` x${m.counts[i]}` : "", ...(more.length ? ["\n§6", ...more.flatMap((x, k) => (k && typeof x === "object" ? ["  ", x] : [x]))] : [])),
        () => slotForm(player, m, i), undefined, m.counts[i] || m.locks[i] ? iconOf(m.counts[i] ? m.types[i] : m.locks[i]) : "textures/ui/mi/slot/item");
    }
  }, { back: () => machineForm(player, m) });
}
export function slotForm(player, m, i) {
  const cap = () => m.caps[i] ?? 64, add = (n) => () => m.setCap(i, Math.max(0, Math.min(64, cap() + n)));
  return show(player, slotName(m, i), () => near(player, m), (ui) => {
    ui.label(() => join(m.counts[i] ? itemName(m.types[i]) : tr("Empty"), m.counts[i] ? ` x${m.counts[i]}` : ""));
    if (m.flagsOf(i) & P_LOCK) {
      ui.label(() => join("§6", be("LockedTo", itemName(m.locks[i]))), () => m.locks[i] !== undefined);
      ui.button(be("LockContents"), () => m.lockItem(i, m.types[i]), () => m.counts[i] > 0);
      ui.button(be("LockHeld"), () => { const h = heldItem(player); if (!h || !m.lockItem(i, h.typeId)) deny(player); });
      ui.button(be("KeepEmpty"), () => m.lockItem(i, ""), () => !m.counts[i]);
      ui.button(be("Unlock"), () => m.lockItem(i, undefined), () => m.locks[i] !== undefined);
    }
    ui.line();
    ui.label(() => join(be("Capacity"), `: §e${cap()}§r / 64`));
  }, { back: () => slotsForm(player, m), tools: [["minus8", add(-8)], ["minus", add(-1)], ["plus", add(1)], ["plus8", add(8)]] });
}

// ------------------------------------------------------------------ pipes
const TYPES = [tr("PipeConnectionIn"), tr("PipeConnectionIO"), tr("PipeConnectionOut")], LIMIT = 2147483647;
/** The connection of a pipe. Every button stands where PipeScreen.java and its panels have it. */
export function pipeForm(player, host, node, dir) {
  const c = node.conns[dir], valid = () => near(player, host) && host.nodes.includes(node) && node.conns[dir] === c;
  const touch = () => { host.touch(); if (node.net) node.net.ends = null; }, again = () => pipeForm(player, host, node, dir);
  const fluid = node.kind === "fluid", group = fluid ? "fluid." : "item.", rows = [], on = (k, n, r) => { rows[AT[group + k] + n] = r; };
  on("type", 0, cell(TYPES[c.m], PICS.square, () => { c.m = (c.m + 1) % 3; touch(); }));
  const priority = (k, name, usable) => {
    const step = (n, i, word, wide) => on(k, i, cell(join(usable ? "" : "§7", word), PICS[`step${wide}${usable ? "" : "_off"}`], () => { if (!usable) return; c[name] = Math.max(-LIMIT - 1, Math.min(LIMIT, c[name] + n)); touch(); }));
    step(-10, 0, "--", 20); step(-1, 1, "-", 12); step(1, 3, "+", 12); step(10, 4, "++", 20);
    on(k, 2, cell(c[name] < 0 ? "-" + num(-c[name]) : num(c[name]), undefined, again));
  };
  if (fluid) {
    const net = node.net, f = net?.fluid ?? "";
    priority("priority", "p", true);
    on("fluid", 0, cell(join(fluidName(f), "\n", f ? be("ClearFluid") : tr("NetworkFluidHelpSet")), fluidIcon(f), () => { if (!f || !net.setFluid("")) deny(player); }));
    on("text", 0, cell(join("§8", `${num(net?.amount ?? 0)} / ${num(net?.capacity() ?? 0)} mB  ${num(net?.rate ?? 0)} mB/t`), undefined, again));
    // a filled container from the inventory sets the fluid of the network
    Object.assign(rows, inventoryCells(player, (s) => { const h = s && fluidInBucket(s.typeId); if (!h || !node.net?.setFluid(h)) deny(player); }));
    return present(player, "fluid_pipe", itemName(NS + node.type), rows, { valid, again });
  }
  on("list", 0, cell("", PICS[c.w ? "whitelist" : "blacklist"], () => { c.w = !c.w; touch(); }));
  priority("insert", "ip", c.m !== 2);
  priority("extract", "ep", c.m !== 0);
  const help = tr("PutMotorToUpgrade");
  on("upgrade", 0, c.u ? itemCell(c.u[0], () => { const u = c.u; if (!u) return; c.u = null; giveMany(player, ...u); touch(); }, c.u[1]) : cell(help, undefined, again));
  on("text", 0, cell(join("§8", ...(c.w && !c.f.some(Boolean) ? ["§4", tr("EmptyWhitelistWarning")] : [tr("NetworkMovedItems"), `: ${node.net?.moved ?? 0}`])), undefined, again));
  c.f.forEach((e, i) => { if (e) on("filter", i, cell(entryName(e, host), iconOf(entryId(e)), () => { if (c.f[i] === e) { c.f.splice(i, 1); touch(); } })); });
  // as a shift click in Java: a motor goes to its slot, anything else into the filter
  Object.assign(rows, inventoryCells(player, (s, slot) => {
    if (!s) return;
    if (c.m && insertMotors(player, c, slot)) { touch(); return; }
    if (c.f.length >= 21 || c.f.some((e) => entryMatches(e, s, host))) { deny(player); return; }
    c.f.push(entryOf(s, host));
    touch();
  }));
  return present(player, "item_pipe", itemName(NS + node.type), rows, { valid, again });
}
/** Moves the motors of an inventory slot into the connection. */
function insertMotors(player, c, slot) {
  const inv = inventoryOf(player), h = inv.getItem(slot);
  if (!h || !PIPE_UPGRADES[h.typeId] || (c.u && c.u[0] !== h.typeId)) return false;
  const n = Math.min(h.amount, maxStack(h.typeId) - (c.u?.[1] ?? 0));
  if (n <= 0) return false;
  if (!isCreative(player)) {
    if (n === h.amount) inv.setItem(slot, undefined);
    else { h.amount -= n; inv.setItem(slot, h); }
  }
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
