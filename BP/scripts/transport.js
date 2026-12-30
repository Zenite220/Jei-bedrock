// Modules that move items: Sender, Puller, Distributor, Dropper, Flinger, Void, Vacuum, Player, Creative, and the Detector.
import { EquipmentSlot, ItemStack, world } from "@minecraft/server";
import { NS, OFFSETS, add, blockAt, center, faceIndex, withAmount } from "./common.js";
import { CompiledModule, registerKind } from "./compiled.js";
import { config, dimensionAllowed } from "./config.js";
import { particles } from "./effects.js";
import { rebuild } from "./filters.js";
import { containerHandler, handlerAt, insertInto } from "./handlers.js";
import { delayPickup, pickupDelayed } from "./pickup.js";
import { isFullCube } from "./vanilla.js";

const PULL = 0x6080ff;

// ------------------------------------------------------------------ senders
class Sender extends CompiledModule {
  color = 0xffc000;

  execute(router) {
    const item = router.buffer;
    if (!this.filter.test(item)) return false;
    const target = this.chooseTarget(router);
    const handler = target && this.handlerOf(target);
    if (!handler) return false;
    const sent = insertInto(handler, item, Math.min(item.amount, Math.max(0, this.sendAmount(router, handler, item))));
    if (!sent) return false;
    router.extractBuffer(sent);
    if (config.senderParticles) this.show(router, target, withAmount(item, sent));
    return true;
  }
  chooseTarget() {
    return this.target;
  }
  show(router, target, item) {
    this.beam(router, target, this.color, item);
  }
}

class Sender1 extends Sender {
  /** The first inventory in a straight line. Only a block that is solid and opaque stops the search. */
  chooseTarget(router) {
    const step = OFFSETS[faceIndex(this.facing)];
    let at = this.target;
    for (let i = 1; i <= this.range; i++) {
      const block = blockAt(router.dimension, at);
      if (!block) return undefined;
      if (handlerAt(block, at.f)) return at;
      if (isFullCube(block.typeId) && !/glass|leaves|ice$/.test(block.typeId)) return undefined;
      at = { ...at, ...add(at, step) };
    }
    return undefined;
  }
}
class Sender2 extends Sender {
  color = 0xff8000;
}
class Sender3 extends Sender {
  show(router, target, item) {
    this.beam(router, add(router.location, OFFSETS[faceIndex(router.facing)]), 0x800080, item, { fade: true });
  }
}

// ------------------------------------------------------------------ pullers
class Puller1 extends CompiledModule {
  execute(router) {
    return this.pull(router, this.target, "");
  }
  pull(router, target, key) {
    const handler = target && this.handlerOf(target);
    const taken = handler && this.transferToRouter(handler, key, router);
    if (!taken) return false;
    if (config.pullerParticles) this.show(router, target, taken);
    return true;
  }
  show() {}
}
class Puller2 extends Puller1 {
  show(router, target, item) {
    this.beam(router, target, PULL, item, { reversed: true });
  }
}

// ------------------------------------------------------------------ distributor
const far = (router, t) => (t.x - router.location.x) ** 2 + (t.y - router.location.y) ** 2 + (t.z - router.location.z) ** 2;

class Distributor extends Sender2 {
  constructor(item, router, slot) {
    super(item, router, slot);
    this.pulling = this.settings.transfer === "to_router";
    this.targets.sort((a, b) => far(router, a) - far(router, b));
    this.next = this.settings.strategy === "furthest_first" ? this.targets.length - 1 : 0;
  }

  execute(router) {
    if (!this.pulling) return super.execute(router);
    const buffer = router.buffer;
    if (buffer && (buffer.amount >= buffer.maxAmount || !this.filter.test(buffer))) return false;
    const target = this.chooseTarget(router);
    return target ? Puller2.prototype.pull.call(this, router, target, `${target.x},${target.y},${target.z}`) : false;
  }
  show(router, target, item) {
    this.beam(router, target, this.pulling ? PULL : this.color, item, { reversed: this.pulling });
  }

  /** Java: getEffectiveTarget */
  chooseTarget(router) {
    const n = this.targets.length;
    if (n === 1) return this.targets[0];
    const buffer = router.buffer;
    const stack = buffer && withAmount(buffer, Math.min(buffer.amount, this.itemsPerTick(router)));
    const ok = (t) => (this.pulling ? this.canTake(t, stack) : this.canGive(t, stack));
    switch (this.settings.strategy) {
      case "random": return this.targets[Math.floor(Math.random() * n)];
      case "nearest_first": return this.targets.find(ok);
      case "furthest_first": return [...this.targets].reverse().find(ok);
      default:
        for (let i = 0; i < n; i++) {
          this.next = (this.next + 1) % n;
          if (ok(this.targets[this.next])) return this.targets[this.next];
        }
        return undefined;
    }
  }
  canGive(target, stack) {
    const handler = this.handlerOf(target);
    return handler !== undefined && insertInto(handler, stack, stack.amount, true) === stack.amount;
  }
  canTake(target, stack) {
    const handler = this.handlerOf(target);
    if (!handler) return false;
    const key = `${target.x},${target.y},${target.z}`;
    for (let i = 0; i < handler.size; i++) {
      const slot = this.matchPos(key, i, handler.size);
      const item = handler.gives(slot) ? handler.get(slot) : undefined;
      if (item && this.filter.test(item) && (!stack || item.isStackableWith(stack))) {
        this.lastMatch.set(key, slot);
        return true;
      }
    }
    return false;
  }
}

// ------------------------------------------------------------------ dropper, flinger, void
class Dropper extends CompiledModule {
  execute(router) {
    const item = router.buffer;
    if (!this.filter.test(item) || !this.regulationOK(router, false)) return false;
    const n = Math.min(this.itemsPerTick(router), item.amount - this.regulation);
    if (n <= 0) return false;
    const { f, ...pos } = this.target;
    const step = OFFSETS[faceIndex(f)]; // towards the router
    const at = center(pos);
    const entity = router.dimension.spawnItem(withAmount(item, n), { x: at.x + 0.2 * step.x, y: at.y + 0.2 * step.y, z: at.z + 0.2 * step.z });
    router.extractBuffer(n);
    delayPickup(entity, this.augment("pickup_delay") * 10);
    entity.clearVelocity();
    this.launch(router, entity);
    return true;
  }
  launch() {}
}

const YAW = { east: 0, north: 90, west: 180, south: 270 };
class Flinger extends Dropper {
  launch(router, entity) {
    const { speed, pitch, yaw, facing } = this.settings;
    const base = { up: 90, down: -90 }[facing] ?? 0;
    const a = ((YAW[base ? router.facing : this.facing] + yaw) * Math.PI) / 180;
    const b = ((base + pitch) * Math.PI) / 180;
    if (speed > 0) entity.applyImpulse({ x: Math.cos(a) * Math.cos(b) * speed, y: Math.sin(b) * speed, z: -Math.sin(a) * Math.cos(b) * speed });
    if (!config.flingerEffects) return;
    const at = center(this.target);
    if (router.upgradeCount("muffler") < 2) particles(router.dimension, "minecraft:basic_smoke_particle", at, Math.min(20, Math.round(speed * 5)), 0.15);
    router.playSound(`${NS}.thud`, { volume: 0.5 + speed, pitch: 1 });
  }
}

class Void extends CompiledModule {
  execute(router) {
    const item = router.buffer;
    if (!this.filter.test(item)) return false;
    const n = Math.min(this.itemsPerTick(router), item.amount - this.regulation);
    return n > 0 && router.extractBuffer(n) !== undefined;
  }
}

class Creative extends CompiledModule {
  constructor(item, router, slot) {
    super(item, router, slot);
    this.at = 0;
  }
  execute(router) {
    const entries = this.filter.entries;
    for (let i = 0; i < entries.length; i++) {
      const item = rebuild(entries[this.at % entries.length], this.itemsPerTick(router));
      this.at = (this.at + 1) % entries.length;
      const left = router.insertBuffer(item);
      if ((left?.amount ?? 0) < item.amount) return true;
    }
    return false;
  }
}

// ------------------------------------------------------------------ vacuum
/** Scripts cannot read how much an orb holds. Two is what most orbs from animals and ores give. */
const XP_PER_ORB = 2;
const XP_PER_BOTTLE = 7;

class Vacuum extends CompiledModule {
  findTargets(router) {
    const offset = OFFSETS[faceIndex(this.facing ?? router.facing)];
    const n = this.facing ? this.range + 1 : 0;
    const l = router.location;
    return [{ d: router.dimension.id, x: l.x + offset.x * n, y: l.y + offset.y * n, z: l.z + offset.z * n }];
  }
  entities(router, type) {
    const { x, y, z } = this.target;
    const r = this.range;
    const box = { location: { x: x - r, y: y - r, z: z - r }, volume: { x: 2 * r + 1, y: 2 * r + 1, z: 2 * r + 1 } };
    return router.dimension.getEntities({ type, ...box });
  }
  execute(router) {
    return this.augment("xp_vacuum") ? this.collectXp(router) : this.collectItems(router);
  }

  collectItems(router) {
    const fast = this.augment("fast_pickup") > 0;
    const regulation = this.regulation;
    let left = this.itemsPerTick(router);
    let any = false;
    for (const entity of this.entities(router, "minecraft:item")) {
      if (left <= 0) break;
      if (!entity.isValid || (!fast && pickupDelayed(entity))) continue;
      const item = entity.getComponent("minecraft:item").itemStack;
      const buffer = router.buffer;
      if ((buffer && !buffer.isStackableWith(item)) || !this.filter.test(item)) continue;
      const max = regulation ? Math.min(item.maxAmount, regulation) : item.maxAmount;
      const n = Math.min(left, item.amount, max - (buffer?.amount ?? 0));
      if (n <= 0) continue;
      const at = entity.location;
      const velocity = entity.getVelocity();
      // An item entity's stack is read-only, so what stays behind is a new entity.
      entity.remove();
      if (n < item.amount) {
        const rest = router.dimension.spawnItem(withAmount(item, item.amount - n), at);
        delayPickup(rest, 0);
        rest.clearVelocity();
        rest.applyImpulse(velocity);
      }
      router.insertBuffer(withAmount(item, n));
      left -= n;
      any = true;
      if (config.vacuumParticles && router.upgradeCount("muffler") < 2) {
        particles(router.dimension, "minecraft:cauldron_explosion_emitter", { x: at.x, y: at.y + 0.25, z: at.z }, 1);
      }
    }
    return any;
  }

  collectXp(router) {
    const buffer = router.buffer;
    if (buffer && (buffer.typeId !== "minecraft:experience_bottle" || !buffer.isStackableWith(new ItemStack(buffer.typeId)))) return false;
    let space = (64 - (buffer?.amount ?? 0)) * XP_PER_BOTTLE;
    let held = router.extra.xp ?? 0;
    let any = false;
    for (const orb of space > 0 ? this.entities(router, "minecraft:xp_orb") : []) {
      if (space < XP_PER_ORB) break;
      orb.remove();
      space -= XP_PER_ORB;
      held += XP_PER_ORB;
      any = true;
    }
    if (held > XP_PER_BOTTLE) {
      const bottles = Math.floor(held / XP_PER_BOTTLE);
      held -= bottles * XP_PER_BOTTLE;
      const rest = router.insertBuffer(new ItemStack("minecraft:experience_bottle", Math.min(64, bottles)));
      if (rest) router.dimension.spawnItem(rest, center(router.location));
    }
    if (any) router.setExtra("xp", held || undefined);
    return any;
  }
}

// ------------------------------------------------------------------ player
const ARMOR = [EquipmentSlot.Feet, EquipmentSlot.Legs, EquipmentSlot.Chest, EquipmentSlot.Head];
export function armorSlot(typeId) {
  return /boots$/.test(typeId) ? 0 : /leggings$/.test(typeId) ? 1 : /chestplate$|elytra$/.test(typeId) ? 2
    : /helmet$|_head$|skull$|^minecraft:carved_pumpkin$/.test(typeId) ? 3 : -1;
}
function equipmentHandler(player, slots, accepts) {
  const e = player.getComponent("minecraft:equippable");
  return { size: slots.length, get: (i) => e.getEquipment(slots[i]), set: (i, item) => e.setEquipment(slots[i], item), accepts, gives: () => true };
}
const range = (from, to) => Array.from({ length: to - from }, (_, i) => from + i);

class PlayerModule extends CompiledModule {
  constructor(item, router, slot) {
    super(item, router, slot);
    this.owner = this.settings.owner?.id;
  }
  /** The owner, while online */
  get player() {
    return this.owner && world.getAllPlayers().find((p) => p.id === this.owner && p.isValid);
  }
  shouldExecute() {
    return Boolean(this.player);
  }
  handler(player) {
    const inventory = () => player.getComponent("minecraft:inventory").container;
    switch (this.settings.section) {
      case "main_no_hotbar": return containerHandler(inventory(), range(9, 36));
      case "armor": return equipmentHandler(player, ARMOR, (i, item) => armorSlot(item.typeId) === i);
      case "offhand": return equipmentHandler(player, [EquipmentSlot.Offhand], () => true);
      case "ender": return containerHandler(player.getComponent("minecraft:ender_inventory").container, range(0, 27));
      default: return containerHandler(inventory(), range(0, 36));
    }
  }
  execute(router) {
    const player = this.player;
    if (!dimensionAllowed(router.dimension.id) || !dimensionAllowed(player.dimension.id)) return false;
    const handler = this.handler(player);
    if (this.settings.transfer === "to_router") return this.transferToRouter(handler, "", router) !== undefined;
    const item = router.buffer;
    if (!this.filter.test(item)) return false;
    let n = this.sendAmount(router, handler, item);
    if (this.settings.section === "armor") {
      const slot = armorSlot(item.typeId);
      if (slot < 0 || handler.get(slot)) return false;
      n = 1;
    }
    const sent = n > 0 ? insertInto(handler, item, Math.min(n, item.amount)) : 0;
    if (sent) router.extractBuffer(sent);
    return sent > 0;
  }
}

// ------------------------------------------------------------------ detector
class Detector extends CompiledModule {
  shouldExecute() {
    return true;
  }
  onCompiled(router) {
    router.allowEmission();
  }
  execute(router) {
    if (!this.filter.test(router.buffer)) return false;
    const { facing, signalLevel, strongSignal } = this.settings;
    router.emitRedstone(facing === "none" ? undefined : facing, signalLevel, strongSignal);
    return true;
  }
}

export function registerTransport() {
  for (const [kind, Class] of Object.entries({
    sender_module_1: Sender1, sender_module_2: Sender2, sender_module_3: Sender3, puller_module_1: Puller1, puller_module_2: Puller2,
    distributor_module: Distributor, dropper_module: Dropper, flinger_module: Flinger, void_module: Void, creative_module: Creative,
    vacuum_module: Vacuum, player_module: PlayerModule, detector_module: Detector,
  })) registerKind(kind, Class);
}
