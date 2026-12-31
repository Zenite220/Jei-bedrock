// What players do to MI blocks: wrench, modules, buckets, screens, pipes, barrels, configuration card.
// Decisions are made in the before-event (nothing may change there); the action runs right after it.
import { EntityEquippableComponent, EquipmentSlot, ItemStack, system, world } from "@minecraft/server";
import { PIPES, TIERS } from "../data/pipes.js";
import { STORAGE } from "../data/machines.js";
import { ORES } from "../data/misc.js";
import { containerOf } from "./containers.js";
import { NS, short, FACE, DX, DY, DZ, OPP, spawn, tr, join, text, num, energy, fluidName, isCreative, heldItem, inventoryOf, takeHeld, exchangeHeld, give, actionBar, players } from "../core/util.js";
import { instAt, lookup, discard, isManaged, managedAt, clock } from "../core/world.js";
import { Machine } from "../machines/machine.js";
import { blockChanged } from "../machines/multiblock.js";
import { Tank, Barrel } from "../storage/storage.js";
import { PipeHost, FILTER_SLOTS } from "../pipes/host.js";
import { coverable, coverOf, pickCover, applyCover, stripCover, breakCovered } from "../pipes/camouflage.js";
import { sameItem } from "../core/itemstore.js";
import { IN, link, unlink } from "../pipes/network.js";
import { machineForm, pipeForm, machineBucket, useBucket, fluidInBucket, fetchItems, giveMany } from "../ui/forms.js";
import { wantsLow } from "./modules.js";
import { baseOf, gearAtStorage, gearAtTank, takesEnergy, takesFluid, toolUse } from "./gear.js";
import { hammerForm } from "../ui/gear.js";
import { beckon, hostOf, startHosts, GUI } from "../ui/host.js";
import { upgradeToSteel, wax } from "./upgrade.js";
import { expectBus, ofCable, takesMemoryCard, useMemoryCard, wireHoldsParts } from "../compat/ae2.js";
import { wrenched } from "../compat/pipez.js";
import { scoop } from "./liquids.js";

const WRENCH = NS + "wrench", CARD = NS + "config_card", LUBRICANT = NS + "lubricant", HAMMER = NS + "forge_hammer";
const lastUse = new Map();                       // player id -> tick of the last block interaction we handled
export const usedBlockJustNow = (player) => clock.t - (lastUse.get(player.id) ?? -10) <= 2;
const lastClick = new Map();
const sound = (inst, id, pitch = 1) => { try { inst.dim.playSound(id, inst.pos, { pitch, volume: 0.8 }); } catch { /* no listener */ } };

/** MachineOverlay.findHitSide: middle of the face, an edge, or a corner (= the far side). */
export function hitSide(face, at) {
  const c = [at.x, at.y, at.z], ax = face >> 1 === 0 ? 1 : face >> 1 === 1 ? 2 : 0, touching = [];
  for (let i = 0; i < 3; i++) {
    if (i === ax) continue;
    if (c[i] < 0.25) touching.push([4, 0, 2][i]);
    else if (c[i] > 0.75) touching.push([5, 1, 3][i]);
  }
  return touching.length === 0 ? face : touching.length === 1 ? touching[0] : OPP[face];
}

function plan(player, block, item, face, at) {
  const id = item?.typeId, sneak = player.isSneaking, managed = managedAt(block), pipe = id?.startsWith(NS) ? PIPES[short(id)] && short(id) : undefined;
  const eye = player.getHeadLocation(), point = { x: block.x + at.x, y: block.y + at.y, z: block.z + at.z };
  const act = (fn) => () => { const i = instAt(block); if (i) fn(i); };
  if (block.typeId === HAMMER && !(sneak && item)) return () => hammerForm(player, { x: block.x, y: block.y, z: block.z, dim: block.dimension.id });
  if (managed) {
    const inst = lookup(block.dimension.id, block.x, block.y, block.z);
    if (!inst) return () => { instAt(block); };                       // not announced yet: load it, the next click works
    if (inst.cover && !inst.wire) return coveredUse(player, inst, block, item, face, sneak, pipe, act);
    if (inst.wire && inst.cover && (!ofCable(at) || (id && !id.startsWith(NS)))) return undefined;      // buses, covers and items of the other add-on
    if (id === CARD && !sneak && inst instanceof PipeHost && !inst.wire && readCard(item)?.k === "camo") return act((i) => applyCover(player, i, readCard(item)));
    if (takesMemoryCard(id, inst)) return act((i) => useMemoryCard(player, i));
    if (id === WRENCH) return act((i) => wrench(player, i, face, at, i instanceof PipeHost ? i.hit(eye, point, face) : undefined, sneak, point));
    if (id && !sneak && baseOf(id)) {
      const tank = takesFluid(id) && tankOf(inst);
      if (tank) return act((i) => gearAtTank(player, tankOf(i)));
      if (takesEnergy(id) && (inst.d?.k === "storage_unit" || inst.d?.k === "transformer")) return act((i) => gearAtStorage(player, i));
    }
    if (id === NS + "steel_upgrade" && inst instanceof Machine && upgradeToSteel(player, inst, true)) return act((i) => upgradeToSteel(player, i));
    if (inst instanceof PipeHost) {
      const part = inst.hit(eye, point, face);
      if (part.n.kind === "me") return pipe ? placePipe(player, block, face, pipe) : undefined;      // the other add-on's cable: its parts, its tools
      const conn = part.d === undefined ? undefined : part.n.conns[part.d];
      const opens = conn && part.n.kind !== "electricity";
      if (opens && id === CARD) return act((i) => useCard(player, i, part.n, part.d, sneak));
      if (opens && !sneak) return act((i) => pipeForm(player, i, part.n, part.d));
      if (pipe) return placePipe(player, block, face, pipe);
      return id === undefined || id === CARD ? () => {} : undefined;
    }
    if (inst instanceof Barrel) return face > 1 ? barrelUse(player, inst, item, sneak) : undefined;
    if (inst instanceof Tank) {
      if (item && !sneak && (fluidInBucket(id) || id === "minecraft:bucket" || pourable(id))) return act((i) => tankUse(player, i));
    } else if (inst instanceof Machine && !(sneak && item)) {
      if (item) {
        const kind = inst.moduleFor(id);
        if (kind) return act((i) => installModule(player, i, kind, id));
        if (inst.addGunpowder && id === "minecraft:gunpowder") return act((i) => { if (takeHeld(player, id)) { i.addGunpowder(); sound(i, "random.fizz"); } });
        if (inst.lubricantRoom && fluidInBucket(id) === LUBRICANT && inst.lubricantRoom() >= 1000) return act((i) => { if (exchangeHeld(player, id, "minecraft:bucket")) i.lubricate(1000); });
        if ((fluidInBucket(id) || id === "minecraft:bucket") && bucketFits(inst, id)) return act((i) => machineBucket(player, i));
      }
      if (inst.d.k === "creative_eu") return undefined;
      if (sneak || (inst.d.k === "large_tank_hatch" && !inst.ctrl)) return act((i) => machineForm(player, i));
      return Object.assign(act((i) => beckon(player, i)), { opens: true });      // the entity over the block is what opens; it was not there yet
    }
  }
  if (id === "minecraft:bucket" && !managed) { const s = scoop(player, block); if (s) return s; }
  if (id === "minecraft:book" && !managed && block.typeId.startsWith(NS) && ORES[block.typeId]) return () => { if (takeHeld(player, id)) give(player, new ItemStack(NS + "guidebook", 1)); };
  if (id === CARD && sneak && coverable(block)) return () => pickCover(player, coverOf(block));
  if (item && !managed) {
    const use = id === NS + "wax" ? wax(player, block) : id && baseOf(id) ? toolUse(player, block, item) : undefined;
    if (use) return use;
  }
  if (pipe) {
    const beside = { x: block.x + DX[face], y: block.y + DY[face], z: block.z + DZ[face] };
    if (!sneak && !managed && block.getComponent("minecraft:inventory")) return undefined;       // chests and the like open first
    if (lookup(block.dimension.id, beside.x, beside.y, beside.z) instanceof PipeHost) return placePipe(player, block, face, pipe);
  }
  return undefined;
}

/** A click on the entity in front of a machine: whatever the item in the hand does to the block comes first. False: the screen stays closed. */
export function mayOpen(player, h, item) {
  if (!h || h.m.gone) return false;
  const hit = player.getBlockFromViewDirection({ maxDistance: 12 }), here = hit && hit.block.x === h.m.x && hit.block.y === h.m.y && hit.block.z === h.m.z;
  let action;
  try { action = plan(player, h.m.block, item, here ? FACE[hit.face] : 1, here ? hit.faceLocation : { x: 0.5, y: 0.5, z: 0.5 }); } catch (err) { console.error(`[MI] interaction: ${err}\n${err?.stack}`); }
  if (!action || action.opens) return true;
  const held = clock.t - (lastClick.get(player.id) ?? -100) < 7;
  lastClick.set(player.id, clock.t);
  if (held) return false;
  lastUse.set(player.id, clock.t);
  system.run(() => { if (player.isValid) action(); });
  return false;
}

/** A pipe behind another block: only the card, the wrench and further pipes reach it. */
function coveredUse(player, inst, block, item, face, sneak, pipe, act) {
  const id = item?.typeId, nothing = () => {};
  if (id === CARD) {
    if (sneak) return act((i) => i.cover && pickCover(player, i.cover));
    const o = readCard(item);
    return o?.k === "camo" ? act((i) => applyCover(player, i, o)) : nothing;
  }
  if (id === WRENCH) return sneak ? act(stripCover) : nothing;
  if (pipe) return placePipe(player, block, face, pipe);
  return !item || item.hasTag("minecraft:is_tool") || id === "minecraft:shears" || baseOf(id) ? nothing : undefined;       // no crafting table, no stripped logs; blocks can be placed against it
}

/** What gear fills up from: a tank, or the tanks of a machine (inputs take, outputs give). */
function tankOf(inst) {
  if (inst instanceof Tank) return { peek: () => inst.res, drain: (f, n, s) => inst.pull(f, n, s), fill: (f, n, s) => inst.put(f, n, s) };
  if (inst.d?.k === "large_tank_hatch") return inst.fluidHandler(0);
  if (!(inst instanceof Machine) || !inst.fluids.length) return undefined;
  const out = inst.tanksWith(2);
  return { peek: () => out.map((i) => inst.fluids[i]).find((x) => x.a)?.f, drain: (f, n, s) => inst.drainTanks(f, n, s, out), fill: (f, n, s) => inst.fillTanks(f, n, s, inst.tanksWith(1)) };
}

function bucketFits(m, id) {
  const f = fluidInBucket(id);
  if (f) return m.fillTanks(f, 1000, true, m.tanksWith(1)) === 1000;
  return m.tanksWith(2).some((i) => m.fluids[i].a >= 1000);
}

function installModule(player, m, kind, id) {
  const held = heldItem(player);
  if (held?.typeId !== id || m.moduleFor(id) !== kind) return;
  const low = kind === "redstone" && wantsLow(held);
  const used = m.install(kind, id, held.amount);
  if (low) { m.redstone = 2; m.dirty = true; }
  takeHeld(player, id, used);
  sound(m, kind === "casing" ? "place.metal" : "random.click");
}

// ------------------------------------------------------------------ wrench
function wrench(player, inst, face, at, part, sneak, point) {
  if (inst instanceof PipeHost) {
    if (part.n.kind === "me" && (!sneak || wireHoldsParts(inst.block))) { if (sneak) actionBar(player, tr("be.WireHoldsParts")); return; }
    if (sneak) {
      const last = inst.nodes.length === 1, dim = inst.dim;
      if (last) { inst.shut(); discard(inst, undefined, false); part.n.net?.dissolve(); dropUpgrades(part.n); inst.block.setType("minecraft:air"); }
      else inst.remove(part.n);
      spawn(dim, new ItemStack(NS + part.n.type, 1), point);
      dim.playSound("dig.metal", point);
    } else if (part.d === undefined) {
      addConnection(player, inst, part.n, face);
      sound(inst, "use.metal");
    } else {
      part.n.cycle(part.d);
      unlink(part.n, part.d);
      inst.connectionsChanged();
      sound(inst, "dig.metal");
      showArm(player, part.n, part.d);
    }
  } else if (inst instanceof Machine) {
    const side = hitSide(face, at);
    if (sneak ? inst.setOutput(side) : inst.setFacing(side)) sound(inst, "use.metal");
  } else if (sneak) {
    if (inst.open) inst.setOpen(false);
    const { dim } = inst, stack = inst.toStack();
    discard(inst, undefined, false);
    inst.block.setType("minecraft:air");
    spawn(dim, stack, point);
  } else if (!inst.d.cr) {
    inst.locked = !inst.locked;
    if (!inst.locked && !inst.amount) inst.res = "";
    inst.shown = inst instanceof Tank ? undefined : inst.shown;
    inst.changed();
    actionBar(player, tr(inst.locked ? "Locked" : "Unlocked"));
  }
}
function dropUpgrades(n) { for (let d = 0; d < 6; d++) n.disconnect(d); }
function showArm(player, n, d) {
  const c = n.conns[d];
  if (c && n.kind !== "electricity") actionBar(player, tr(["PipeConnectionTooltipInsertOnly", "PipeConnectionTooltipInsertOrExtract", "PipeConnectionTooltipExtractOnly"][c.m]));
}

// ------------------------------------------------------------------ pipes
/** PipeBlockEntity.addConnection */
export function addConnection(player, host, node, d) {
  const c = node.connect(d);
  if (c && node.kind !== "electricity") {
    const off = player?.getComponent(EntityEquippableComponent.componentId)?.getEquipment(EquipmentSlot.Offhand);
    if (off?.typeId === CARD) applyConfig(player, host, node, c, readCard(off));
    showArm(player, node, d);
  }
  link(node, d, true);
  host.updateConnections();
  host.connectionsChanged();
}
/** PipeItem.useOn, for the cases where a pipe block is already there. */
function placePipe(player, block, face, type) {
  const beside = { x: block.x + DX[face], y: block.y + DY[face], z: block.z + DZ[face] };
  const here = lookup(block.dimension.id, block.x, block.y, block.z), next = lookup(block.dimension.id, beside.x, beside.y, beside.z);
  const host = [here, next].find((h) => h instanceof PipeHost && h.canAdd(type));
  if (host) return () => { if (!host.gone && host.canAdd(type) && takeHeld(player, NS + type)) { host.add(type); sound(host, "use.metal"); } };
  if (next instanceof PipeHost) {
    const n = next.nodeOf(type);
    return () => { if (n && !next.gone && next.nodes.includes(n)) { addConnection(player, next, n, OPP[face]); sound(next, "use.metal"); } };
  }
  return undefined;                                                    // free space: the engine places a new pipe
}

const readCard = (stack) => { const s = stack?.getDynamicProperty("mi:config"); return typeof s === "string" ? JSON.parse(s) : undefined; };
function useCard(player, host, node, d, sneak) {
  const slot = player.selectedSlotIndex, card = heldItem(player), c = node.conns[d];
  if (card?.typeId !== CARD || !c) return;
  if (sneak) {
    const o = node.kind === "item" ? { k: "item", m: c.m, w: c.w, ip: c.ip, ep: c.ep, f: c.f, u: c.u } : { k: "fluid", m: c.m, p: c.p, l: node.net?.fluid ?? "" };
    card.setDynamicProperty("mi:config", JSON.stringify(o));
    card.setLore([join("§r§7", o.k === "fluid" ? (o.l ? tr("ConfigCardConfiguredFluid", fluidName(o.l)) : tr("ConfigCardConfiguredNoFluid")) : o.f.length ? tr("ConfigCardConfiguredItems", o.f.length) : tr("ConfigCardConfiguredNoItems"))]);
    inventoryOf(player).setItem(slot, card);
    actionBar(player, tr("ConfigCardSet"));
    return;
  }
  const o = readCard(card);
  if (!o) return;
  if (o.k !== node.kind) { actionBar(player, tr("ConfigCardWrongType")); return; }
  applyConfig(player, host, node, c, o);
  actionBar(player, tr("ConfigCardApplied"));
}
function applyConfig(player, host, node, c, o) {
  if (!o || o.k !== node.kind) return;
  c.m = o.m ?? IN;
  if (o.k === "fluid") {
    c.p = o.p;
    if (node.net?.isEmpty(false)) node.net.setFluid(o.l);
  } else {
    Object.assign(c, { w: o.w, ip: o.ip, ep: o.ep, f: o.f.slice(0, FILTER_SLOTS) });
    if (isCreative(player)) c.u = o.u ? [...o.u] : null;
    else {
      const have = c.u?.[0] === o.u?.[0] ? c.u?.[1] ?? 0 : 0, want = o.u?.[1] ?? 0;
      if (c.u && !have) giveMany(player, ...c.u);
      let n = have;
      if (want > have) n += fetchItems(player, o.u[0], want - have);
      else if (want < have) { giveMany(player, c.u[0], have - want); n = want; }
      c.u = n ? [(o.u ?? c.u)[0], n] : null;
    }
  }
  if (node.net) node.net.ends = null;
  host.connectionsChanged();
}
export function clearCard(player) {
  const card = heldItem(player);
  if (card?.typeId !== CARD || !player.isSneaking || usedBlockJustNow(player)) return;
  card.setDynamicProperty("mi:config", undefined);
  card.setLore([]);
  inventoryOf(player).setItem(player.selectedSlotIndex, card);
  actionBar(player, tr("ConfigCardCleared"));
}

// ------------------------------------------------------------------ tanks and barrels
/** Tanks as items and the trash can: Java lets them exchange fluid with a tank as a bucket does. */
const pourable = (id) => id === NS + "trash_can" || (id.startsWith(NS) && STORAGE[short(id)]?.k === "tank");
function tankUse(player, tank) {
  if (tank.d.cr) {
    const f = fluidInBucket(heldItem(player)?.typeId);
    if (f && !tank.res) { tank.res = f; tank.changed(); return; }
  }
  const held = heldItem(player);
  if (held && pourable(held.typeId)) { pourInto(player, tank, held); return; }
  useBucket(player, (f, n, s) => tank.put(f, n, s), (f, n, s) => tank.pull(f, n, s), () => (tank.res ? [tank.res] : []));
}
/** FluidUtil.interactWithFluidHandler: first out of the block into the item, else the other way. */
function pourInto(player, tank, held) {
  const c = containerOf(held);
  let to, n = 0;
  if (tank.res && (!c.fluid || c.fluid === tank.res)) { [n, to] = c.fill(tank.res, tank.pull(tank.res, Number.MAX_SAFE_INTEGER, true)); if (n) tank.pull(tank.res, n, false); }
  if (!n && c.fluid) { n = tank.put(c.fluid, Math.min(c.amount, Number.MAX_SAFE_INTEGER), true); if (n) { [n, to] = c.drain(n); tank.put(c.fluid, n, false); } }
  if (!n) return;
  if (!isCreative(player) && held.typeId !== NS + "trash_can") {
    const inv = inventoryOf(player), i = player.selectedSlotIndex;
    if (held.amount > 1) { held.amount--; inv.setItem(i, held); give(player, to); } else inv.setItem(i, to);
  }
  player.playSound("bucket.fill_water");
}
/** A barrel item in the hand exchanges its contents with the barrel block. */
function heldBarrel(player) {
  const s = heldItem(player), c = s?.amount === 1 && s.getComponent("minecraft:block_dynamic_properties");
  if (!c || !/_barrel$/.test(s.typeId) || !s.typeId.startsWith(NS) || s.typeId === NS + "creative_barrel") return undefined;
  const b = new Barrel({ typeId: s.typeId, dimension: player.dimension, x: Math.floor(player.location.x), y: 0, z: Math.floor(player.location.z) }), raw = c.get("s");
  if (typeof raw === "string") b.deserialize(JSON.parse(raw));
  return { b, store: () => {
    const o = b.serialize(), n = new ItemStack(s.typeId, 1);
    if (Object.keys(o).length) { n.getComponent("minecraft:block_dynamic_properties").set("s", JSON.stringify(o)); n.setLore(b.lore()); }
    if (s.nameTag) n.nameTag = s.nameTag;
    inventoryOf(player).setItem(player.selectedSlotIndex, n);
  } };
}
function pour(from, to) {
  if (!from.res || from.isEmpty()) return 0;
  const n = to.putStack(from.make(1), Math.min(from.amount || Number.MAX_SAFE_INTEGER, to.capacity(from.res)));
  if (n) from.pull(from.res, n, false);
  return n;
}
function barrelUse(player, barrel, item, sneak) {
  if (!item) return undefined;
  const id = item.typeId;
  if (barrel.d.cr) return barrel.res ? undefined : () => { if (barrel.gone) return; barrel.choose(item); barrel.changed(); };
  if (barrel.res ? barrel.res !== id && !/_barrel$/.test(id) : false) return undefined;
  return () => {
    if (barrel.gone) return;                               // taken down by someone else since the click
    const own = sneak ? undefined : heldBarrel(player);
    if (own?.b.res) { if (pour(own.b, barrel)) own.store(); return; }
    const c = inventoryOf(player), first = heldItem(player);
    if (!first) return;
    let moved = 0;
    for (let i = 0; i < c.size; i++) {
      if (!sneak && i !== player.selectedSlotIndex) continue;
      const s = c.getItem(i);
      if (!s || s.typeId !== id || !sameItem(first, s, barrel)) continue;
      const n = barrel.putStack(s, s.amount, true);
      if (!n) break;
      moved += n;
      if (n === s.amount) c.setItem(i, undefined);
      else { s.amount -= n; c.setItem(i, s); }
    }
    if (moved) player.playSound("random.pop");
  };
}
function barrelTake(player, barrel) {
  if (barrel.gone || barrel.isEmpty()) return;
  const own = heldBarrel(player);
  if (own && pour(barrel, own.b)) { own.store(); return; }
  const stack = barrel.make(64);
  const n = barrel.pull(barrel.res, player.isSneaking ? 1 : stack.maxAmount, false);
  if (n) { stack.amount = n; give(player, stack); player.playSound("random.pop"); }
}

function wearTool(player) {
  const s = heldItem(player), d = s?.getComponent("minecraft:durability");
  if (!d || isCreative(player) || Math.random() * 100 >= d.getDamageChance(s.getComponent("minecraft:enchantable")?.getEnchantment("unbreaking")?.level ?? 0)) return;
  if (d.damage >= d.maxDurability) { inventoryOf(player).setItem(player.selectedSlotIndex, undefined); player.playSound("random.break"); return; }
  d.damage++;
  inventoryOf(player).setItem(player.selectedSlotIndex, s);
}

// ------------------------------------------------------------------ events
const names = new Map();                                   // player -> name of the item they last used on a block
/** onPlayerInteract of blocks that open a screen: makes them clickable with an empty hand on every platform. */
export let useEmptyHanded = () => {};
export function registerEvents() {
  world.beforeEvents.playerInteractWithBlock.subscribe((e) => {
    let action;
    if (e.itemStack) { names.set(e.player.id, e.itemStack.nameTag); expectBus(e.itemStack.typeId, e.block); wrenched(e.itemStack.typeId, e.block); }
    try { action = plan(e.player, e.block, e.itemStack, FACE[e.blockFace], e.faceLocation); } catch (err) { console.error(`[MI] interaction: ${err}\n${err?.stack}`); }
    if (!action) return;
    e.cancel = true;
    const { player } = e, held = clock.t - (lastClick.get(player.id) ?? -100) < 7;    // a held button repeats every few ticks
    lastClick.set(player.id, clock.t);
    if (!e.isFirstEvent && held) return;
    lastUse.set(player.id, clock.t);
    system.run(() => { if (player.isValid) action(); });
  });

  useEmptyHanded = (player, block, face, at) => {
    if (heldItem(player) || clock.t - (lastClick.get(player.id) ?? -100) < 7) return;
    lastClick.set(player.id, clock.t);
    plan(player, block, undefined, face, at)?.();
  };
  const lastTake = new Map(), justTook = (player) => clock.t - (lastTake.get(player.id) ?? -100) < 8;
  const barrelAhead = (player, block) => {
    const inst = lookup(block.dimension.id, block.x, block.y, block.z);
    if (!(inst instanceof Barrel) || (inst.isEmpty() && !justTook(player))) return undefined;
    const hit = player.getBlockFromViewDirection({ maxDistance: 12 });
    return hit && FACE[hit.face] > 1 ? inst : undefined;
  };
  world.afterEvents.playerStartBreakingBlock.subscribe((e) => {
    const inst = instAt(e.block);                                      // loaded now, so the drops are complete
    if (inst instanceof Barrel && FACE[e.face] > 1 && !isCreative(e.player)) barrelTake(e.player, inst);
  });
  // Java never lets a player mine a filled barrel from the side: use the top, the bottom or a wrench
  world.beforeEvents.playerBreakBlock.subscribe((e) => {
    if (!isManaged(e.block.typeId) && managedAt(e.block)) {
      if (lookup(e.block.dimension.id, e.block.x, e.block.y, e.block.z)?.wire) return;      // broken like any cable of that add-on, see compat/ae2.js
      e.cancel = true;
      const { player, block } = e;
      system.run(() => { breakCovered(player, block); if (player.isValid) wearTool(player); });
      return;
    }
    const barrel = barrelAhead(e.player, e.block);
    if (!barrel) {
      // silk touch makes the engine drop a second, empty block next to the scripted drop, so such blocks are taken down by script
      const inst = lookup(e.block.dimension.id, e.block.x, e.block.y, e.block.z);
      if (!inst || inst instanceof Machine || (!inst.open && !e.itemStack?.getComponent("minecraft:enchantable")?.getEnchantment("silk_touch"))) return;
      e.cancel = true;
      const { player } = e;
      system.run(() => { if (inst.gone) return; if (inst.open) inst instanceof Barrel ? inst.setOpen(false) : inst.settle(false); discard(inst, player); inst.block.setType("minecraft:air"); wearTool(player); });
      return;
    }
    e.cancel = true;
    if (!isCreative(e.player) || justTook(e.player)) return;
    const { player } = e;
    lastTake.set(player.id, clock.t);
    system.run(() => barrelTake(player, barrel));
  });
  const touched = (e) => { const { x, y, z } = e.block; blockChanged(e.dimension.id, x, y, z); };
  world.afterEvents.playerPlaceBlock.subscribe(touched);
  world.afterEvents.playerPlaceBlock.subscribe(({ player, block }) => {
    const name = names.get(player.id), inst = name && managedAt(block) ? instAt(block) : undefined;
    if (inst instanceof Tank || inst instanceof Barrel) { inst.name = name; inst.dirty = true; }
  });
  // a machine put down beside pipes that are already there gets connected as if they had been put down after it
  world.afterEvents.playerPlaceBlock.subscribe(({ block }) => system.run(() => {
    if (!block.isValid || !managedAt(block) || !(instAt(block) instanceof Machine)) return;
    for (let d = 0; d < 6; d++) {
      const host = lookup(block.dimension.id, block.x + DX[d], block.y + DY[d], block.z + DZ[d]);
      if (!(host instanceof PipeHost)) continue;
      let changed = false;
      for (const n of host.nodes) if (n.autoConnect(OPP[d])) changed = true;
      if (changed) { host.updateConnections(); host.connectionsChanged(); }
    }
  }));
  world.afterEvents.playerBreakBlock.subscribe(touched);
  world.afterEvents.blockExplode.subscribe(touched);
  world.beforeEvents.explosion.subscribe((e) => {
    const blocks = e.getImpactedBlocks().filter((b) => isManaged(b.typeId) && !lookup(b.dimension.id, b.x, b.y, b.z));
    if (blocks.length) console.warn(`[MI] ${blocks.length} machines exploded before they were loaded`);
  });

  world.beforeEvents.playerInteractWithEntity.subscribe((e) => { if (e.target.typeId === GUI && !mayOpen(e.player, hostOf(e.target), e.itemStack)) e.cancel = true; });
  startHosts();
  world.beforeEvents.playerLeave.subscribe(({ player }) => { names.delete(player.id); lastUse.delete(player.id); lastClick.delete(player.id); });

  // Java draws the contents on tanks and barrels, and shows pipe data to players looking at them with a wrench
  system.runInterval(() => {
    for (const player of players()) {
      const hit = player.getBlockFromViewDirection({ maxDistance: 6 });
      if (!hit || !managedAt(hit.block)) continue;
      const inst = lookup(hit.block.dimension.id, hit.block.x, hit.block.y, hit.block.z);
      if (inst instanceof Tank || inst instanceof Barrel) actionBar(player, join(inst.res ? inst.resName() : tr("Empty"), inst.d.cr || !inst.res ? "" : `: ${inst.amountText()}`, inst.locked ? join(" - ", tr("Locked")) : ""));
      else if (inst instanceof PipeHost && heldItem(player)?.typeId === WRENCH) actionBar(player, netInfo(inst));
    }
  }, 10);
}
function netInfo(host) {
  return join(...host.nodes.flatMap((n, i) => {
    const net = n.net, l = [i ? "\n" : "", { translate: `tile.${NS}${n.type}.name` }, ": "];
    if (!net) return l;
    if (n.kind === "electricity") l.push(`${energy(net.amount)} / ${energy(net.capacity())} BE, ${energy(net.rate)} BE/t (`, text(TIERS[net.tier].name), ")");
    else if (n.kind === "fluid") l.push(fluidName(net.fluid), ` ${num(net.amount)} / ${num(net.capacity())} mB, ${num(net.rate)} mB/t`);
    else l.push(tr("NetworkMovedItems"), ` ${net.moved}`);
    return l;
  }));
}
