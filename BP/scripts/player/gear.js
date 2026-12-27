// Items that carry fuel, water, energy or modes: diesel tools, steam drill, jetpack, gravichestplate, portable storage
// unit, and the quantum and rubber equipment. Bedrock fixes digging speed and damage per item type, so a tool changes
// between hidden variants of itself (data/gear.js) while its state travels along as JSON in a dynamic property.
import { BlockTypes, EnchantmentTypes, EquipmentSlot, InputButton, ButtonState, ItemStack, system, world } from "@minecraft/server";
import { GEAR, VARIANTS, BATTERIES, STRIP, PATHS } from "../data/gear.js";
import { FUELS, ORES } from "../data/misc.js";
import { BE, NS, FACE, tr, join, energy, fluidName, itemName, heldItem, inventoryOf, isCreative, actionBar, maxStack, give } from "../core/util.js";
import { FLUID_EU } from "../machines/heat.js";
import { fluidInBucket } from "../ui/forms.js";
import { oreDrops } from "./ores.js";
import { managedAt } from "../core/world.js";

const PROP = "mi:d";
/** Base id of a gear item or of one of its variants. */
export const baseOf = (id) => (GEAR[id] ? id : VARIANTS[id]);
export function read(stack) {
  const s = stack.getDynamicProperty(PROP);
  const o = typeof s === "string" ? JSON.parse(s) : {}, k = GEAR[baseOf(stack.typeId)]?.k;
  if (k === "gravi" || (k === "unit" && o.n)) {
    // chargers of other add-ons cannot reach the property: they raise the rounded number in the lore
    const l = stack.getLore().find((x) => typeof x === "string" && CHARGE.test(x)), now = l && beIn(l);
    if (now > beIn(charge(o.e ?? 0, 1))) o.e = Math.min(k === "gravi" ? GEAR[baseOf(stack.typeId)].eu : unitCapacity(o), Math.floor(now / BE));
  }
  return o;
}
const CHARGE = /^§r§7([\d.]+)([kMGTPE]?) BE \/ [\d.]+[kMGTPE]? BE$/;
const charge = (e, max) => `§r§7${energy(e)} BE / ${energy(max)} BE`;
const beIn = (l) => { const m = CHARGE.exec(l); return m ? Math.round(Number(m[1]) * 1000 ** " kMGTPE".indexOf(m[2] || " ")) : 0; };

// ------------------------------------------------------------------ state -> item
export const drillUsable = (o) => (o.w ?? 0) > 0 && ((o.b ?? 0) > 0 || (FUELS[o.r] ?? 0) > 0);
export const unitCapacity = (o) => (o.n ? BATTERIES[o.r] * o.n : 0);
/** [current, maximum] of the bar under the item */
function level(d, o) {
  switch (d.k) {
    case "drill": return [o.w ?? 0, d.water];
    case "unit": return o.n ? [o.e ?? 0, unitCapacity(o)] : [1, 1];
    case "gravi": return [o.e ?? 0, d.eu];
    default: return [o.a ?? 0, d.mb];
  }
}
export function variantOf(base, o, sneaking = false) {
  const d = GEAR[base];
  if (d.k === "diesel") return o.a > 0 ? `${base}_${FLUID_EU[o.f]}` : base;
  if (d.k === "drill") return drillUsable(o) ? base + (o.one || sneaking ? "_1x1" : "_3x3") : base;
  return base;
}
const grey = (...p) => join("§r§7", ...p);
const onOff = (v) => join(v ? "§a" : "§c", tr(v ? "Activated" : "Deactivated"));
function lore(d, o) {
  const fuel = () => (o.a ? [grey(fluidName(o.f)), `§r§7${o.a} / ${d.mb} mB`] : [grey(tr("Empty"))]);
  switch (d.k) {
    case "diesel": return [...fuel(), grey(tr("MiningMode", { translate: o.x ? "enchantment.lootBonusDigger" : "enchantment.untouching" }))];
    case "drill": return [
      join("§r§9", tr("WaterPercent", Math.floor((100 * (o.w ?? 0)) / d.water))),
      ...(o.n ? [grey(itemName(o.r), ` x${o.n}`)] : []),
      ...(o.b ? [grey(tr("SecondsLeft", Math.ceil(o.b / 100)))] : []),
      grey(tr("MiningArea", tr(o.one ? "MiningArea1x1" : "MiningArea3x3"))),
      grey(tr("SilkTouchState", onOff(!o.x)))];
    case "jetpack": return [...fuel(), onOff(o.on)].map((l) => (typeof l === "string" ? l : join("§r", l)));
    case "gravi": return [charge(o.e ?? 0, d.eu), join("§r", onOff(o.on))];
    default: return o.n ? [grey(itemName(o.r), ` x${o.n} / ${d.max}`), charge(o.e ?? 0, unitCapacity(o))] : [grey(tr("Empty"))];
  }
}
export function make(base, o, old, sneaking = false) {
  const d = GEAR[base], s = new ItemStack(variantOf(base, o, sneaking), 1);
  if (Object.keys(o).length) s.setDynamicProperty(PROP, JSON.stringify(o));
  s.setLore(lore(d, o));
  const [v, max] = level(d, o), bar = s.getComponent("minecraft:durability");
  if (bar) bar.damage = Math.min(bar.maxDurability - 1, Math.max(0, Math.round(bar.maxDurability * (1 - (max ? v / max : 0)))));
  // blows wear these items although their chance of damage is 0. Each blow sets the bar anew (wear, worn), so that only matters at its end: an empty
  // one would break. The game shows no bar on what cannot break
  if (bar && bar.maxDurability - bar.damage < 60) bar.unbreakable = true;
  const ench = (d.k === "diesel" && o.a > 0) || (d.k === "drill" && !o.x) ? s.getComponent("minecraft:enchantable") : undefined;
  if (ench) {
    if (d.k === "diesel" && o.x) ench.addEnchantment({ type: FORTUNE(), level: 3 });
    else ench.addEnchantment({ type: SILK(), level: 1 });
  }
  if (old?.nameTag) s.nameTag = old.nameTag;
  return s;
}
const SILK = () => EnchantmentTypes.get("silk_touch"), FORTUNE = () => EnchantmentTypes.get("fortune");
const same = (a, b) => a.typeId === b.typeId && a.getDynamicProperty(PROP) === b.getDynamicProperty(PROP) && a.getComponent("minecraft:durability")?.damage === b.getComponent("minecraft:durability")?.damage;

/** Changes the gear in the selected slot; fn edits the state and may return false to leave everything as it is. */
export function editHeld(player, fn) {
  const c = inventoryOf(player), i = player.selectedSlotIndex, s = c.getItem(i), base = s && baseOf(s.typeId);
  if (!base) return undefined;
  const o = read(s);
  if (fn(o, base) === false) return o;
  const n = make(base, o, s, player.isSneaking);
  if (!same(n, s)) c.setItem(i, n);
  return o;
}
const wornOf = (player, slot) => player.getComponent("minecraft:equippable")?.getEquipment(slot);
function editChest(player, fn) {
  const e = player.getComponent("minecraft:equippable"), s = e?.getEquipment(EquipmentSlot.Chest), base = s && baseOf(s.typeId);
  if (!base) return;
  const o = read(s);
  if (fn(o, base) !== false) e.setEquipment(EquipmentSlot.Chest, make(base, o, s));
}

// ------------------------------------------------------------------ fuel tools
const burnFuel = (o, n = 1) => { o.a = Math.max(0, (o.a ?? 0) - n); if (!o.a) { delete o.a; delete o.f; } };
const REMAINS = { "minecraft:lava_bucket": "minecraft:bucket" };
/** SteamDrillItem.useFuel */
function drillFuel(player, o) {
  if (!(o.w > 0) || o.b > 0) return false;
  const ticks = FUELS[o.r] ?? 0;
  if (!ticks) return false;
  if (--o.n <= 0) { const rest = REMAINS[o.r]; delete o.n; delete o.r; if (rest) { o.r = rest; o.n = 1; } }
  o.b = ticks;
  player.dimension.playSound("fire.fire", player.location);
  return true;
}
const waterIn = (s) => s && fluidInBucket(s.typeId) === "minecraft:water";
/** What is on the chest was hit. */
const worn = (player) => editChest(player, () => true);
/** Blocks without hardness: Java's tools break them for nothing. */
const INSTANT = /(?:torch|_tulip|_sapling|_mushroom|_fungus|_roots|_coral\w*|_grass|fern|dandelion|poppy|_orchid|allium|azure_bluet|_daisy|cornflower|lily_of_the_valley|wither_rose|torchflower|sunflower|lilac|_bush|peony|deadbush|wheat|carrots|potatoes|beetroot|sugar_cane|redstone_wire|(?:un)?powered_(?:repeater|comparator)|trip_?wire|tripwire_hook|tnt|slime|honey_block|scaffolding|end_rod|flower_pot|fire|kelp|seagrass|nether_wart|waterlily|frog_spawn|pink_petals|wildflowers|leaf_litter|sprouts|spore_blossom|decorated_pot|crop|stem)$/;
/** One mined block or one hit. */
export function wear(player) {
  if (isCreative(player)) return;
  editHeld(player, (o, base) => {
    const d = GEAR[base];
    if (d.k === "diesel") { if (!o.a) return false; burnFuel(o); }
    else if (d.k === "drill") return drillFuel(player, o);
    return true;
  });
}

/** Fills or empties gear at a tank; `tank` has fill(f, n, sim), drain(f, n, sim) and peek(). */
export function gearAtTank(player, tank) {
  editHeld(player, (o, base) => {
    const d = GEAR[base];
    if (d.k === "drill") {
      if (o.w === d.water || tank.drain("minecraft:water", 1000, true) < 1000) return false;
      o.w = d.water;                               // Java: any source of a bucket of water fills it completely, for free
      player.playSound("bucket.fill_water");
      return true;
    }
    if (!d.mb) return false;
    const f = tank.peek(), room = d.mb - (o.a ?? 0);
    if (f && FLUID_EU[f] && (!o.a || o.f === f) && room > 0) {
      const n = tank.drain(f, room, false);
      if (!n) return false;
      o.f = f;
      o.a = (o.a ?? 0) + n;
      player.playSound("bucket.fill_water");
      return true;
    }
    const n = o.a ? tank.fill(o.f, o.a, false) : 0;
    if (!n) return false;
    burnFuel(o, n);
    player.playSound("bucket.empty_water");
    return true;
  });
}
export const takesFluid = (id) => { const d = GEAR[baseOf(id)]; return !!d && (!!d.mb || d.k === "drill"); };
export const takesEnergy = (id) => { const k = GEAR[baseOf(id)]?.k; return k === "gravi" || k === "unit"; };
/** AbstractStorageMachineBlockEntity.useItemOn */
export function gearAtStorage(player, m) {
  editHeld(player, (o, base) => {
    const cap = GEAR[base].k === "unit" ? unitCapacity(o) : GEAR[base].eu, n = Math.min(m.eu, cap - (o.e ?? 0));
    if (n > 0) { o.e = (o.e ?? 0) + n; m.eu -= n; m.dirty = true; return true; }
    if (GEAR[base].k !== "unit" || !o.e) return false;
    const back = Math.min(o.e, m.capacity() - m.eu);
    if (back <= 0) return false;
    o.e -= back;
    m.eu += back;
    m.dirty = true;
    return true;
  });
}

// ------------------------------------------------------------------ mining
const pickaxe = (o) => {
  const s = new ItemStack("minecraft:diamond_pickaxe", 1);
  if (!o.x) s.getComponent("minecraft:enchantable").addEnchantment({ type: SILK(), level: 1 });
  return s;
};
const mineable = (b) => b && !b.isAir && !b.isLiquid && (b.hasTag("minecraft:is_pickaxe_item_destructible") || b.hasTag("minecraft:is_shovel_item_destructible")) && !managedAt(b) && !b.getComponent("minecraft:inventory");
/** Blocks with a block entity on Java and no inventory component here: the drill leaves them alone unless it is them it mines. */
const HAS_DATA = /^minecraft:(?:mob_spawner|trial_spawner|vault|bell|enchanting_table|ender_chest|conduit|crafter|beacon|end_gateway|end_portal|sculk_\w+|calibrated_sculk_sensor|creaking_heart|decorated_pot|jukebox|lectern|campfire|soul_campfire|beehive|bee_nest|skull|\w+_(?:head|skull)|daylight_detector\w*|\w*(?:standing|wall|hanging)_sign|(?:standing|wall)_banner|chiseled_bookshelf|lodestone|flower_pot|\w*shelf|\w*copper_golem_statue|suspicious_\w+|unpowered_comparator|powered_comparator|command_block|structure_block|jigsaw|\w*brewing_stand|frame|glow_frame|bed|border_block)$/;
/** Experience of blocks that Java lets drop some: [least, most] */
const XP = { coal: [0, 2], diamond: [3, 7], emerald: [3, 7], lapis: [2, 5], redstone: [1, 5], quartz: [2, 5], nether_gold: [0, 1] };
const xpOf = (id) => { const m = /^minecraft:(?:deepslate_|lit_|lit_deepslate_)?(\w+?)_ore$/.exec(id); return m && XP[m[1]]; };
const roll = ([a, b]) => a + Math.floor(Math.random() * (b - a + 1));
export function area(pos, face) {
  const a = face >> 1, out = [];
  for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) if (u || v) out.push(a === 0 ? { x: pos.x + u, y: pos.y, z: pos.z + v } : a === 1 ? { x: pos.x + u, y: pos.y + v, z: pos.z } : { x: pos.x, y: pos.y + v, z: pos.z + u });
  return out;
}
/** Breaks the block and the eight around it; everything goes to the player. */
export function mineArea(player, pos, face, o) {
  const { dimension } = player, tool = pickaxe(o), loot = world.getLootTableManager(), creative = isCreative(player), got = new Map(), other = [];
  let xp = 0, n = 0;
  for (const p of [pos, ...area(pos, face)]) {
    let b;
    try { b = dimension.getBlock(p); } catch { b = undefined; }
    if (!mineable(b) || (p !== pos && HAS_DATA.test(b.typeId))) continue;
    const id = b.typeId;
    if (!creative) {
      let drops;
      if (ORES[id]) { const r = oreDrops(id, tool); drops = r.items; xp += r.xp; }
      else {
        drops = loot.generateLootFromBlock(b, tool) ?? [];
        if (!drops.length && id.startsWith(NS)) drops = [new ItemStack(id, 1)];
        const x = o.x && xpOf(id);
        if (x) xp += roll(x);
      }
      for (const s of drops) if (s.isStackable && !s.nameTag && !s.getRawLore().length) got.set(s.typeId, (got.get(s.typeId) ?? 0) + s.amount); else other.push(s);
    }
    b.setType("minecraft:air");
    n++;
  }
  if (!n) return 0;
  dimension.playSound("dig.stone", { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 });
  for (const [id, k] of got) for (let left = k, max = maxStack(id); left > 0; left -= max) give(player, new ItemStack(id, Math.min(left, max)));
  for (const s of other) give(player, s);
  if (xp) player.addExperience(xp);
  // the drill burns once for every block, as each of them is mined in Java
  if (!creative) editHeld(player, (s) => { let any = false; for (let i = 0; i < n; i++) any = drillFuel(player, s) || any; return any; });
  return n;
}

// ------------------------------------------------------------------ clicking blocks and animals
/** What the tool in the hand does to this block: a function to run, or undefined. */
export function toolUse(player, block, item) {
  const base = baseOf(item.typeId), d = GEAR[base];
  if (d?.k !== "diesel" || !(read(item).a > 0)) return undefined;
  const to = d.saw ? STRIP[block.typeId] : PATHS.includes(block.typeId) && block.above()?.isAir ? "minecraft:grass_path" : undefined;
  if (!to || !BlockTypes.get(to)) return undefined;
  return () => {
    if (!block.isValid) return;
    let p = block.permutation;
    const states = p.getAllStates();
    block.setType(to);
    if (d.saw) { p = block.permutation; for (const [k, v] of Object.entries(states)) try { p = p.withState(k, v); } catch { /* not a state of the stripped log */ } block.setPermutation(p); }
    block.dimension.playSound(d.saw ? "use.wood" : "use.grass", block.center());
    editHeld(player, (o) => { if (isCreative(player)) return false; burnFuel(o); });
  };
}
const SHEAR = { "minecraft:sheep": ["minecraft:on_sheared", "entities/sheep_shear"], "minecraft:snow_golem": ["minecraft:on_sheared", "entities/snow_golem_shear"], "minecraft:mooshroom": ["become_cow", "entities/mooshroom_shear"] };
export function shear(player, target) {
  const t = SHEAR[target.typeId];
  if (!t || target.getComponent("minecraft:is_sheared") || target.getComponent("minecraft:is_baby")) return false;
  const loot = world.getLootTableManager(), pos = target.location, drops = loot.generateLootFromTable(loot.getLootTable(t[1])) ?? [];
  target.triggerEvent(t[0]);
  for (const s of drops) target.dimension.spawnItem(s, pos);
  target.dimension.playSound("mob.sheep.shear", pos);
  return true;
}

// ------------------------------------------------------------------ using gear in the air
let openForm = () => {};
export const setGearForm = (fn) => { openForm = fn; };
export function useGear(player, stack) {
  const base = baseOf(stack?.typeId ?? "");
  if (!base) return;
  const d = GEAR[base];
  if ((d.k === "diesel" || d.k === "drill") && player.isSneaking) {
    const o = editHeld(player, (s) => { if (s.x) delete s.x; else s.x = 1; });
    actionBar(player, tr(!o.x ? "ToolSwitchedSilkTouch" : d.k === "diesel" ? "ToolSwitchedFortune" : "ToolSwitchedNoSilkTouch"));
    return;
  }
  if (d.k === "drill") {
    const hit = player.getBlockFromViewDirection({ includeLiquidBlocks: true, maxDistance: 5 });
    if (hit && (/^minecraft:(flowing_)?water$/.test(hit.block.typeId) || hit.block.isWaterlogged)) { fillDrill(player); return; }
  }
  if (d.k === "drill" || d.k === "unit") openForm(player, base);
}
export const fillDrill = (player) => editHeld(player, (o, base) => { if (o.w === GEAR[base].water) return false; o.w = GEAR[base].water; player.playSound("bucket.fill_water"); });

/** Java's activation keys: sneaking twice quickly switches the drill in the hand, else the flight device on the back. */
export function toggleActive(player) {
  const held = heldItem(player);
  if (held && GEAR[baseOf(held.typeId)]?.k === "drill") {
    const o = editHeld(player, (s) => { if (s.one) delete s.one; else s.one = 1; });
    actionBar(player, tr(o.one ? "ToolSwitchedNo3x3" : "ToolSwitched3x3"));
    return;
  }
  editChest(player, (o) => {
    if (o.on) delete o.on; else o.on = 1;
    actionBar(player, onOff(o.on));
  });
  watch(player);
}

// ------------------------------------------------------------------ flight
const pilots = new Map();                                // player id -> state of the flight device worn
/** Looks at the chest slot and remembers what it can do. */
export function watch(player) {
  const s = wornOf(player, EquipmentSlot.Chest), old = pilots.get(player.id);
  if (!s || (s.typeId !== NS + "quantum_chestplate" && !["jetpack", "gravi"].includes(GEAR[baseOf(s.typeId)]?.k))) { if (old) { flushFlight(player, old); pilots.delete(player.id); } return undefined; }
  const base = s.typeId === NS + "quantum_chestplate" ? s.typeId : baseOf(s.typeId), k = GEAR[base]?.k ?? "quantum", o = read(s);
  if (old?.base === base && old.sum === s.getDynamicProperty(PROP)) return old;
  const p = { base, k, o, sum: s.getDynamicProperty(PROP), flying: old?.k === k && k !== "jetpack" ? old.flying : false, lift: old?.lift, used: 0, jumps: old?.jumps ?? -100 };
  pilots.set(player.id, p);
  return p;
}
export const pilotOf = (player) => pilots.get(player.id);
export const mayFly = (p) => p && (p.k === "quantum" || (p.k === "gravi" && p.o.on && (p.o.e ?? 0) > 0));
/** Fuel and energy are written to the item once a second; changing it more often would flicker. */
function flushFlight(player, p) {
  if (!p.used) return;
  const { used } = p;
  p.used = 0;
  if (isCreative(player)) return;
  const e = player.getComponent("minecraft:equippable"), s = e?.getEquipment(EquipmentSlot.Chest);
  if (!s || baseOf(s.typeId) !== p.base) return;
  const o = read(s);
  if (p.k === "gravi") o.e = Math.max(0, (o.e ?? 0) - used * GEAR[p.base].cost);
  else burnFuel(o, used);
  const n = make(p.base, o, s);
  p.o = o;
  p.sum = n.getDynamicProperty(PROP);
  e.setEquipment(EquipmentSlot.Chest, n);
}
const pressed = (player, b) => player.inputInfo.getButtonState(b) === ButtonState.Pressed;
export function flightTick(player, p, t) {
  if (p.k === "jetpack") {
    const left = (p.o.a ?? 0) - p.used;
    if (!p.o.on || left <= 0 || player.isOnGround || player.isFlying) { if (p.used && player.isOnGround) flushFlight(player, p); return; }
    p.used++;
    if (pressed(player, InputButton.Jump)) {
      p.used++;
      const top = Math.sqrt(FLUID_EU[p.o.f] / 200), v = player.getVelocity();
      if (player.isSprinting) {                          // the elytra flight of the Java item
        const look = player.getViewDirection();
        player.applyImpulse({ x: look.x * top - v.x * 0.5, y: look.y * top - v.y * 0.5, z: look.z * top - v.z * 0.5 });
      } else if (v.y < top) player.applyImpulse({ x: 0, y: Math.min(top, v.y + 0.25) - v.y, z: 0 });
      p.lift = player.location.y;
      if (t % 2 === 0) player.dimension.spawnParticle("minecraft:basic_smoke_particle", { ...player.location, y: player.location.y + 0.7 });
    }
    if (t % 5 === 0) actionBar(player, tr("JetpackFill", Math.floor((100 * Math.max(0, (p.o.a ?? 0) - p.used)) / GEAR[p.base].mb)));
  } else if (p.flying) {
    if (!mayFly(p) || player.isOnGround || isCreative(player)) { land(player, p); return; }
    const m = player.inputInfo.getMovementVector(), yaw = (player.getRotation().y * Math.PI) / 180, speed = player.isSprinting ? 1.0 : 0.5;
    const up = pressed(player, InputButton.Jump) ? 0.4 : pressed(player, InputButton.Sneak) ? -0.4 : 0;
    player.clearVelocity();
    player.applyImpulse({ x: (m.x * Math.cos(yaw) - m.y * Math.sin(yaw)) * speed, y: up, z: (m.x * Math.sin(yaw) + m.y * Math.cos(yaw)) * speed });
    if (t % 10 === 0) player.addEffect("slow_falling", 20, { showParticles: false });
    p.used++;
    if (p.k === "gravi" && p.used * GEAR[p.base].cost >= (p.o.e ?? 0)) flushFlight(player, p);
  }
}
function land(player, p) { p.flying = false; flushFlight(player, p); player.removeEffect("slow_falling"); }
/** Jumping twice starts and stops flying, as in creative mode. */
function jumped(player, t) {
  const p = pilots.get(player.id);
  if (!p || p.k === "jetpack" || isCreative(player)) return;
  if (t - p.jumps < 8) { p.jumps = -100; if (p.flying) land(player, p); else if (mayFly(p)) p.flying = true; } else p.jumps = t;
}

// ------------------------------------------------------------------ protection
const QUANTUM = ["helmet", "chestplate", "leggings", "boots"], SLOTS = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet];
/** Decides about damage to a player: true cancels it, a number replaces it. `rng` is given by tests. */
export function protect(player, cause, damage, rng = Math.random) {
  if (cause === "selfDestruct") return undefined;
  const worn = SLOTS.map((s) => wornOf(player, s)?.typeId), parts = worn.filter((id, i) => id === `${NS}quantum_${QUANTUM[i]}`).length;
  if (parts && rng() < parts / 4) return true;
  if (cause === "fall") {
    const p = pilots.get(player.id);
    if (mayFly(p)) return true;
    if (/_industrialization:(rubber|quantum)_boots$/.test(worn[3] ?? "")) { absorb(player, EquipmentSlot.Feet, damage); return true; }
    if (p?.lift !== undefined) { const left = p.lift - player.location.y - 3; p.lift = undefined; if (left < damage) return left <= 0 ? true : left; }
  }
  if (cause === "flyIntoWall" && /_industrialization:(rubber|quantum)_helmet$/.test(worn[0] ?? "")) { absorb(player, EquipmentSlot.Head, damage); return true; }
  return undefined;
}
const absorb = (player, slot, damage) => system.run(() => {
  if (!player.isValid || isCreative(player)) return;
  const e = player.getComponent("minecraft:equippable"), s = e.getEquipment(slot), d = s?.getComponent("minecraft:durability");
  if (!d) return;
  if (d.damage + Math.ceil(damage) >= d.maxDurability) { e.setEquipment(slot, undefined); player.playSound("random.break"); return; }
  d.damage += Math.ceil(damage);
  e.setEquipment(slot, s);
});

// ------------------------------------------------------------------ events
const faces = new Map(), busy = new Map(), sneaks = new Map();   // player id -> face being mined, tick mining started, tick of the last sneak
const carriers = new Set();                                       // players that carry a steam drill
/** Burning of drills, once a second (5 per tick), and items that come from crafting or the creative menu. */
export function inventoryTick(player, ticks = 20) {
  if (!player.isValid) return;
  const c = inventoryOf(player), mining = system.currentTick - (busy.get(player.id) ?? -1e9) < 100;
  let drills = 0, water;
  for (let i = 0; i < c.size; i++) {
    const slot = c.getSlot(i);
    if (!slot.hasItem()) continue;
    const base = baseOf(slot.typeId);
    if (!base) continue;
    const s = c.getItem(i), o = read(s), before = JSON.stringify(o);
    if (GEAR[base].k === "drill") {
      drills++;
      if (mining && i === player.selectedSlotIndex && drillUsable(o)) continue;         // a changed item would restart the mining; the time is made up afterwards
      const past = i === player.selectedSlotIndex ? ticks + (owed.get(player.id) ?? 0) : ticks;
      if (i === player.selectedSlotIndex) owed.delete(player.id);
      if (o.b > 0) { const n = past * 5; o.w = Math.max(0, (o.w ?? 0) - Math.min(n, o.b)); o.b = Math.max(0, o.b - n); if (!o.b) delete o.b; if (!o.w) delete o.w; }
      if (!o.w) {
        water ??= Array.from({ length: c.size }, (_, k) => c.getItem(k)).some(waterIn);
        if (water) { o.w = GEAR[base].water; player.playSound("bucket.fill_water"); }
      }
    }
    const fresh = s.getRawLore().length === 0;                         // crafted, traded or from the creative menu
    if (!fresh && JSON.stringify(o) === before) { if (variantOf(base, o, i === player.selectedSlotIndex && player.isSneaking) === s.typeId) continue; }
    c.setItem(i, make(base, o, s, i === player.selectedSlotIndex && player.isSneaking));
  }
  if (mining) owed.set(player.id, (owed.get(player.id) ?? 0) + ticks);
  if (drills) carriers.add(player.id); else { carriers.delete(player.id); owed.delete(player.id); }
}
const owed = new Map();

export function registerGear() {
  world.afterEvents.playerInventoryItemChange.subscribe(({ player, itemStack }) => {
    if (!itemStack || !baseOf(itemStack.typeId)) return;
    if (GEAR[baseOf(itemStack.typeId)].k === "drill") carriers.add(player.id);
    if (!itemStack.getRawLore().length) inventoryTick(player, 0);
  });
  world.afterEvents.playerStartBreakingBlock.subscribe((e) => { faces.set(e.player.id, FACE[e.face]); if (carriers.has(e.player.id)) busy.set(e.player.id, system.currentTick); });
  world.afterEvents.playerCancelBreakingBlock.subscribe((e) => busy.delete(e.player.id));
  world.beforeEvents.playerBreakBlock.subscribe((e) => {
    const { player, block, itemStack } = e, base = itemStack && baseOf(itemStack.typeId);
    if (!base || e.cancel) return;
    if (GEAR[base].k === "drill") {
      const o = read(itemStack);
      if (!drillUsable(o)) { if (!isCreative(player)) { e.cancel = true; system.run(() => actionBar(player, join("§c", tr("be.DrillEmpty")))); } return; }
      if (!o.one && !player.isSneaking && mineable(block)) {
        e.cancel = true;
        const pos = { x: block.x, y: block.y, z: block.z }, face = faces.get(player.id) ?? FACE[player.getBlockFromViewDirection({ maxDistance: 8 })?.face] ?? 1;
        busy.delete(player.id);
        system.run(() => { if (player.isValid) mineArea(player, pos, face, o); });
      }
    }
  });
  world.afterEvents.playerBreakBlock.subscribe(({ player, itemStackBeforeBreak: s, brokenBlockPermutation: p }) => { busy.delete(player.id); if (s && baseOf(s.typeId) && !(GEAR[baseOf(s.typeId)].k === "diesel" && INSTANT.test(p.type.id))) wear(player); });
  world.afterEvents.entityHurt.subscribe(({ hurtEntity: p }) => { if (p.isValid) worn(p); }, { entityTypes: ["minecraft:player"] });
  world.afterEvents.entityHitEntity.subscribe(({ damagingEntity: p, hitEntity }) => {
    if (p.typeId !== "minecraft:player") return;
    const s = heldItem(p);
    if (!s) return;
    if (s.typeId === NS + "quantum_sword") {
      // infinite damage: whatever armour, effects or health the target has
      if (hitEntity.isValid && !(hitEntity.typeId === "minecraft:player" && isCreative(hitEntity)) && (hitEntity.getComponent("minecraft:health")?.currentValue ?? 0) > 0) {
        try { hitEntity.applyDamage(1e9, { cause: "override", damagingEntity: p }); } catch { /* died of the first blow */ }
      }
    } else if (baseOf(s.typeId)) wear(p);
  });
  world.beforeEvents.playerInteractWithEntity.subscribe((e) => {
    const { player, target, itemStack: s } = e, d = s && GEAR[baseOf(s.typeId)];
    if (!d?.saw || !SHEAR[target.typeId]) return;
    const o = read(s);
    if (!(o.a > 0) || o.a < Math.floor(100 / (1 + FLUID_EU[o.f] / 8))) return;
    e.cancel = true;
    system.run(() => { if (player.isValid && target.isValid) shear(player, target); });
  });
  world.beforeEvents.entityHurt.subscribe((e) => {
    if (e.hurtEntity.typeId !== "minecraft:player" || !(e.damage > 0)) return;
    const r = protect(e.hurtEntity, e.damageSource.cause, e.damage);
    if (r === true) e.cancel = true;
    else if (r !== undefined) e.damage = r;
  });
  world.afterEvents.playerButtonInput.subscribe(({ player, button, newButtonState }) => {
    const t = system.currentTick, down = newButtonState === ButtonState.Pressed;
    if (button === InputButton.Jump) { if (down) jumped(player, t); return; }
    if (button !== InputButton.Sneak) return;
    if (down) {
      if (t - (sneaks.get(player.id) ?? -100) < 8) { sneaks.delete(player.id); toggleActive(player); } else sneaks.set(player.id, t);
    }
    // sneaking digs single blocks while it lasts
    if (GEAR[baseOf(heldItem(player)?.typeId ?? "")]?.k === "drill") editHeld(player, () => {});
  });
  system.runInterval(() => {
    const t = system.currentTick, players = world.getAllPlayers();
    for (const player of players) {
      if ((t + player.id.length) % 10 === 0) watch(player);
      const p = pilots.get(player.id);
      if (p) { flightTick(player, p, t); if (t % 20 === 0) flushFlight(player, p); }
      if (t % 20 === 0 && carriers.has(player.id)) inventoryTick(player);
    }
  }, 1);
  world.afterEvents.playerSpawn.subscribe(({ player }) => inventoryTick(player, 0));
  world.beforeEvents.playerLeave.subscribe(({ player }) => { for (const m of [pilots, faces, busy, sneaks, owed, carriers]) m.delete(player.id); });
}
