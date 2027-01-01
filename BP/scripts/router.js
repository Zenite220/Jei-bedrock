// One Modular Router: its settings, timing, energy and output. A port of ModularRouterBlockEntity.serverTick.
import { ItemStack, system } from "@minecraft/server";
import { NS, FACES, ROUTER, absoluteFace, center, faceIndex, inventoryOf, isEmitter, mergeInto, report, signature, withAmount } from "./common.js";
import { config } from "./config.js";
import { SLOTS, SLOT_COUNT } from "./generated.js";
import { ENERGY_DIRECTIONS, REDSTONE_MODES, compilerFor, shouldRun } from "./modules.js";
import { bufferSignal, emittedFaces, findComparator, readInput, routerPermutation } from "./redstone.js";
import { transferWithItem } from "./energy.js";
import { tickHoppers } from "./hoppers.js";
import { RouterScreen } from "./screen.js";
import { permittedPlayers } from "./security.js";
import { camouflageOf, lookOf } from "./camo.js";

export const BUFFER = SLOTS.buffer;
export const FIRST_MODULE = SLOTS.module_0;
export const MODULE_COUNT = 9;
export const FIRST_UPGRADE = SLOTS.upgrade_0;
export const UPGRADE_COUNT = 5;
/** How often the module and upgrade slots are compared with what was compiled, in case a command changed them. */
const RECHECK = 40;
const STATE = `${NS}:state`;
const sameStates = (a, b) => {
  const s = a.getAllStates();
  const other = b.getAllStates();
  return Object.keys(s).every((k) => s[k] === other[k]);
};
const quiet = () => FACES.map(() => ({ level: 0, strong: false }));

export class Router {
  constructor(block, key) {
    this.key = key;
    this.block = block;
    this.dimension = block.dimension;
    this.location = { ...block.location };
    this.screen = new RouterScreen(this);
    this.reset();
  }

  /** Forget everything and read the state stored in the block. */
  reset() {
    let s = {};
    const saved = this.block.getComponent("minecraft:dynamic_properties")?.get(STATE);
    try {
      if (saved) s = JSON.parse(saved);
    } catch {
      report(this.key, "damaged router data was reset");
    }
    this.redstoneMode = REDSTONE_MODES.includes(s.redstone) ? s.redstone : "always";
    this.ecoMode = s.eco === true;
    this.energyDirection = ENERGY_DIRECTIONS.includes(s.energyDirection) ? s.energyDirection : "from_router";
    this.energy = s.energy ?? 0;
    this.excess = s.excess ?? 0;
    this.active = s.active === true;
    this.activeTimer = s.activeTimer ?? 0;
    this.owner = s.owner;
    /** Data kept by modules between runs (Java: extension data). Set it through `setExtra`. */
    this.extra = s.extra ?? {};
    /** The camouflaged block has no direction of its own. */
    this.savedFacing = s.facing;
    this.look = s.look;
    this.savedState = saved;

    this.changedAt = system.currentTick;
    this.counter = -1; // a random start, so that routers do not all run in the same tick
    this.pulseCounter = 0;
    this.ecoCounter = config.ecoTimeout;
    this.redstonePower = this.lastPower = this.measurePower();
    this.modules = [];
    this.upgrades = {};
    this.energyCapacity = s.capacity ?? 0;
    this.energyRate = 0;
    this.tunedSync = -1;
    this.permitted = undefined;
    this.compiledSlots = [];
    this.recompile = true;
    this.fluidIn = this.fluidOut = 0;
    this.canEmit = this.hadEmitter = false;
    this.signals = quiet();
    this.nextSignals = quiet();
    this.comparator = undefined;
    this.guarded = 0; // until this tick, `kept` holds a copy of the contents
    this.lastTick = system.currentTick;
  }

  // ---------------------------------------------------------------- storage
  /** Write changed state to the block. Called at the end of each tick and after changes from outside. */
  save() {
    const s = {};
    if (this.redstoneMode !== "always") s.redstone = this.redstoneMode;
    if (this.ecoMode) s.eco = true;
    if (this.energyDirection !== "from_router") s.energyDirection = this.energyDirection;
    if (this.energy) s.energy = this.energy;
    if (this.excess) s.excess = this.excess;
    if (this.energyCapacity) s.capacity = this.energyCapacity;
    if (this.active) s.active = true;
    if (this.activeTimer) s.activeTimer = this.activeTimer;
    if (this.owner) s.owner = this.owner;
    if (this.look !== undefined) Object.assign(s, { look: this.look, facing: this.facing });
    if (Object.keys(this.extra).length) s.extra = this.extra;
    const text = JSON.stringify(s);
    if (text === this.savedState) return;
    this.block.getComponent("minecraft:dynamic_properties").set(STATE, text);
    this.savedState = text;
  }

  get container() {
    return inventoryOf(this.block);
  }

  // ---------------------------------------------------------------- ticking
  tick(block) {
    this.block = block;
    this.lastTick = system.currentTick;
    const container = this.container;
    if (!container) return;
    this.screen.applyPlayerChanges(container);
    if (this.recompile || (system.currentTick + this.location.x + this.location.z) % RECHECK === 0) this.compile(container);
    this.counter++;
    this.pulseCounter++;
    this.checkPower();

    if (this.redstoneMode === "pulse") {
      if (this.activeTimer > 0 && --this.activeTimer === 0) this.active = false;
    } else if (this.counter >= this.currentTickRate) {
      this.allocateFluid(this.counter);
      this.runModules(false);
      this.counter = 0;
    }
    if (this.ecoMode) {
      if (this.active) this.ecoCounter = config.ecoTimeout;
      else if (this.ecoCounter > 0) this.ecoCounter--;
    }
    transferWithItem(this, container);
    tickHoppers(this, container);
    this.updateBlock();
    this.screen.refresh();
    this.save();
    if (this.guarded > system.currentTick) {
      const now = this.container;
      this.kept = Array.from({ length: SLOT_COUNT }, (_, i) => now.getItem(i));
    } else this.kept = undefined;
  }

  get currentTickRate() {
    return this.ecoMode && this.ecoCounter === 0 ? config.lowPowerTickRate : this.tickRate;
  }

  /** Read the module and upgrade slots again. Does nothing when they hold what was compiled last. */
  compile(container) {
    const now = [];
    for (let i = FIRST_MODULE; i < FIRST_UPGRADE + UPGRADE_COUNT; i++) now[i] = signature(container.getItem(i));
    const changed = (from, count) => {
      for (let i = from; i < from + count; i++) if (now[i] !== this.compiledSlots[i]) return true;
      return this.recompile;
    };
    const upgrades = changed(FIRST_UPGRADE, UPGRADE_COUNT);
    const modules = changed(FIRST_MODULE, MODULE_COUNT);
    if (!upgrades && !modules) return;
    this.recompile = false;
    this.compiledSlots = now;
    if (upgrades) this.compileUpgrades(container);
    if (modules) this.compileModules(container);
    if (this.tunedSync >= 0) this.counter = this.syncCounter();
    else if (this.counter < 0) this.counter = Math.floor(Math.random() * this.tickRate);
  }

  compileUpgrades(container) {
    this.upgrades = {};
    this.tunedSync = -1;
    const facing = this.facing;
    this.look = undefined;
    const stacks = [];
    for (let i = FIRST_UPGRADE; i < FIRST_UPGRADE + UPGRADE_COUNT; i++) {
      const item = container.getItem(i);
      if (!item) continue;
      stacks.push(item);
      const name = item.typeId.slice(NS.length + 1).replace(/_upgrade$/, "");
      this.upgrades[name] = this.upgradeCount(name) + item.amount;
      if (name === "sync") this.tunedSync = item.getDynamicProperty(`${NS}:tuning`) ?? 1;
      if (name === "camouflage") this.look = camouflageOf(item);
    }
    this.savedFacing = facing;
    this.permitted = permittedPlayers(stacks);
    this.itemsPerTick = 1 << Math.min(6, this.upgradeCount("stack"));
    this.tickRate = Math.max(config.hardMinTickRate, config.baseTickRate - config.ticksPerUpgrade * this.upgradeCount("speed"));
    this.fluidRate = Math.min(config.fluidMaxTransferRate, config.fluidBaseTransferRate + config.mBperFluidUpgrade * this.upgradeCount("fluid"));
    this.energyCapacity = config.fePerEnergyUpgrade * this.upgradeCount("energy");
    this.energyRate = config.feXferPerEnergyUpgrade * this.upgradeCount("energy");
    // Energy above the capacity is set aside, not lost: it returns when the upgrades do.
    const total = this.energy + this.excess;
    this.energy = Math.min(this.energyCapacity, total);
    this.excess = total - this.energy;
  }

  compileModules(container) {
    for (const m of this.modules) m.cleanup?.(this);
    this.modules = [];
    this.canEmit = false;
    for (let i = 0; i < MODULE_COUNT; i++) {
      const item = container.getItem(FIRST_MODULE + i);
      const compile = item && compilerFor(item.typeId);
      if (!compile) continue;
      const compiled = compile(item, this, i);
      this.modules.push(compiled);
      compiled.onCompiled?.(this);
    }
  }

  upgradeCount(name) {
    return this.upgrades[name] ?? 0;
  }

  /** Java: calculateSyncCounter. Routers with the same tuning run in the same tick. */
  syncCounter() {
    let delta = this.tunedSync % this.tickRate - system.currentTick % this.tickRate;
    if (delta <= 0) delta += this.tickRate;
    return this.tickRate - delta;
  }

  // ---------------------------------------------------------------- running modules
  runModules(pulsed) {
    const powered = pulsed || this.redstonePower > 0;
    let active = false;
    if (shouldRun(this.redstoneMode, powered, pulsed)) {
      this.nextSignals = quiet();
      this.executing = true;
      for (const m of this.modules) {
        let ran = false;
        try {
          if ((m.shouldExecute?.() ?? true) && (m.energyCost ?? 0) <= this.energy && shouldRun(m.redstone ?? "always", powered, pulsed)) {
            ran = m.execute(this, { powered, pulsed });
          } else continue;
        } catch (e) {
          report(`module in router at ${this.key}`, e);
        }
        if (ran) {
          active = true;
          this.extractEnergy(m.energyCost ?? 0);
          m.ran?.(this);
          if (m.termination === "ran") break;
        } else if (m.termination === "not_ran") break;
      }
      this.executing = false;
      if (this.canEmit || this.hadEmitter) this.signals = this.canEmit ? this.nextSignals : quiet();
    }
    this.active = active;
    this.hadEmitter = this.canEmit;
  }

  // ---------------------------------------------------------------- redstone
  measurePower() {
    let covered = 0;
    FACES.forEach((f, i) => { if (this.extra?.[`extruded_${f}`] > 0) covered |= 1 << i; });
    if (isEmitter(this.block.typeId)) return readInput(this.block, covered, emittedFaces(this.block));
    if (covered) return readInput(this.block, covered);
    const power = this.block.getRedstonePower();
    // For two ticks after its own state changed, a block reads as unpowered. That is not a real change.
    return power || (system.currentTick - this.changedAt > 3 ? 0 : readInput(this.block));
  }

  /** Java: checkForRedstonePulse. Bedrock reports no neighbour updates here, so the power is compared every tick. */
  checkPower() {
    this.redstonePower = this.measurePower();
    const pulses = this.redstoneMode === "pulse" || (this.redstoneMode === "always" && this.modules.some((m) => m.redstone === "pulse"));
    if (!pulses) return;
    if (this.redstonePower > this.lastPower && this.pulseCounter >= this.tickRate) {
      this.allocateFluid(Math.min(this.pulseCounter, config.baseTickRate));
      this.runModules(true);
      this.pulseCounter = 0;
      if (this.active) this.activeTimer = this.tickRate;
    }
    this.lastPower = this.redstonePower;
  }

  redstoneAllows() {
    return shouldRun(this.redstoneMode, this.redstonePower > 0, false);
  }

  setRedstoneMode(mode) {
    this.redstoneMode = mode;
    this.lastPower = this.redstonePower;
  }

  setEcoMode(on) {
    this.ecoMode = on;
    this.ecoCounter = config.ecoTimeout;
  }

  /** For modules that emit: call from onCompiled, or the output stays off. */
  allowEmission() {
    this.canEmit = true;
  }

  /** @param {string|undefined} relative a side of the router, or undefined for all sides. Only valid while modules run. */
  emitRedstone(relative, level, strong = false) {
    const signal = { level, strong };
    if (relative) this.nextSignals[faceIndex(this.face(relative))] = signal;
    else this.nextSignals = FACES.map(() => signal);
  }

  /** Bring the block's look, output and variant in line with the router. */
  updateBlock() {
    if ((system.currentTick + this.location.x + this.location.y + this.location.z) % 4 === 0) this.comparator = findComparator(this.block);
    let signals = this.canEmit ? this.signals : quiet();
    if (this.comparator && signals.every((s) => s.level === 0)) {
      signals = quiet();
      signals[this.comparator.face] = { level: bufferSignal(this.block), strong: this.comparator.strong };
    }
    const showActive = this.active && this.upgradeCount("muffler") < 3;
    const current = this.block.permutation;
    let emitter = this.canEmit || !!this.comparator;
    let look = this.look;
    // Changing the variant closes the screen of anyone looking inside, so it waits until they are done.
    if (this.screen.isOpen) {
      emitter = isEmitter(current.type.id);
      look = lookOf(current);
    }
    const next = routerPermutation({ facing: this.facing, emitter, active: showActive, signals, look });
    if (next === current || (next.type.id === current.type.id && sameStates(next, current))) return;
    this.changedAt = system.currentTick;
    if (next.type.id === current.type.id) this.block.setPermutation(next);
    else this.changeVariant(next);
  }

  /**
   * Replace the block with its other variant. The engine empties a replaced block and drops its items, so the
   * contents are lifted out first and put back, all inside this tick.
   */
  changeVariant(next) {
    const before = this.block.permutation;
    const from = this.container;
    const items = [];
    for (let i = 0; i < SLOT_COUNT; i++) items.push(from.getItem(i));
    from.clearAll();
    try {
      this.block.setPermutation(next);
    } catch (e) {
      report(this.key, e);
      if (this.block.typeId !== before.type.id) this.block.setPermutation(before);
    }
    const to = this.container;
    items.forEach((item, i) => item && to.setItem(i, item));
    this.savedState = undefined;
    this.save();
  }

  /**
   * A Wither or the Ender Dragon broke the block. With a Blast Upgrade, Java does not let them (canEntityDestroy); here the
   * block comes back at once. Everything goes back from `kept`, because the boss's own explosions may already have
   * destroyed some of the loose items. What still lies there, perhaps joined with a neighbour's, is taken away: nothing is made twice.
   */
  putBack(block, permutation) {
    const kept = this.kept ?? [];
    const loose = block.dimension.getEntities({ type: "minecraft:item", location: center(block.location), maxDistance: 4 })
      .map((entity) => ({ entity, item: entity.getComponent("minecraft:item")?.itemStack })).filter((d) => d.item);
    const take = (item) => {
      let n = 0;
      const mark = signature(item);
      for (const d of loose) {
        if (n === item.amount || !d.item || d.item.typeId !== item.typeId || !(d.item.isStackableWith(item) || signature(d.item) === mark)) continue;
        const some = Math.min(d.item.amount, item.amount - n);
        n += some;
        d.changed = true;
        d.item = d.item.amount > some ? withAmount(d.item, d.item.amount - some) : undefined;
      }
    };
    block.setPermutation(permutation);
    this.block = block;
    const to = this.container;
    take(new ItemStack(ROUTER));
    kept.forEach((item, slot) => {
      if (!item) return;
      take(item);
      to.setItem(slot, item);
    });
    for (const d of loose.filter((x) => x.changed)) {
      const at = d.entity.location;
      d.entity.remove();
      if (d.item) block.dimension.spawnItem(d.item, at);
    }
    this.savedState = undefined;
    this.save();
  }

  // ---------------------------------------------------------------- energy
  receiveEnergy(amount, simulate = false) {
    if (!this.redstoneAllows()) return 0;
    const n = Math.max(0, Math.min(amount, this.energyRate, this.energyCapacity - this.energy));
    if (!simulate) this.energy += n;
    return n;
  }

  extractEnergy(amount, simulate = false) {
    if (amount <= 0 || !(this.executing || this.redstoneAllows())) return 0;
    const n = Math.min(amount, this.energyRate, this.energy);
    if (!simulate) this.energy -= n;
    return n;
  }

  // ---------------------------------------------------------------- fluid allowance
  allocateFluid(ticks) {
    const max = config.baseTickRate * this.fluidRate;
    this.fluidIn = Math.min(this.fluidIn + ticks * this.fluidRate, max);
    this.fluidOut = Math.min(this.fluidOut + ticks * this.fluidRate, max);
  }

  /** @param {"in"|"out"} direction @returns mB that may still move this way */
  fluidAllowance(direction) {
    return direction === "in" ? this.fluidIn : this.fluidOut;
  }

  usedFluid(amount, direction) {
    if (direction === "in") this.fluidIn = Math.max(0, this.fluidIn - amount);
    else this.fluidOut = Math.max(0, this.fluidOut - amount);
  }

  // ---------------------------------------------------------------- helpers for modules
  get facing() {
    return this.block.permutation.getState("minecraft:cardinal_direction") ?? this.savedFacing ?? "north";
  }

  /** World face for a side of the router: "front", "back", "left", "right", "up" or "down" */
  face(relative) {
    return absoluteFace(relative, this.facing);
  }

  get buffer() {
    return this.container.getItem(BUFFER);
  }

  setBuffer(item) {
    this.container.setItem(BUFFER, item);
  }

  /** @returns what did not fit, or undefined */
  insertBuffer(item) {
    return mergeInto(this.container, BUFFER, item);
  }

  /** @returns up to `amount` items taken out of the buffer, or undefined */
  extractBuffer(amount) {
    const container = this.container;
    const item = container.getItem(BUFFER);
    if (!item) return undefined;
    if (item.amount <= amount) {
      container.setItem(BUFFER, undefined);
      return item;
    }
    container.setItem(BUFFER, withAmount(item, item.amount - amount));
    return withAmount(item, amount);
  }

  setExtra(key, value) {
    if (value === undefined) delete this.extra[key];
    else this.extra[key] = value;
  }

  /** Muffler Upgrades silence routers. */
  playSound(id, options) {
    if (this.upgradeCount("muffler") === 0) this.dimension.playSound(id, center(this.location), options);
  }

  /** Call after changing the module or upgrade slots by script. */
  invalidate() {
    this.recompile = true;
  }
}
