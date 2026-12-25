// The machine kinds of Phase 2. Each class mirrors the tick() of its Java block entity.
import { ItemStack } from "@minecraft/server";
import { FUELS, UPGRADES, STEAM_PER_WATER, LUBRICANT_MB, REPLICATOR_BLACKLIST } from "../data/misc.js";
import { FLUIDS } from "../data/fluids.js";
import { NS } from "../core/util.js";
import { neighbour } from "../core/neighbours.js";
import { Machine } from "./machine.js";
import { Crafter, consumeSteam } from "./crafter.js";

const STEAM = NS + "steam", WATER = "minecraft:water", UU = NS + "uu_matter";
const ALL_SIDES = [0, 1, 2, 3, 4, 5];

class CraftingMachine extends Machine {
  constructor(block) {
    super(block);
    this.crafter = new Crafter(this);
  }
  serialize() {
    const o = super.serialize(), c = this.crafter.save();
    if (Object.keys(c).length) o.R = c;
    return o;
  }
  deserialize(o) {
    super.deserialize(o);
    if (o.R) this.crafter.load(o.R);
    if (!this.crafter.recipe) this.crafter.clearLocks();
  }
  work() { this.setActive(this.crafter.tick()); }
  progress() { return this.crafter.progress(); }
}

export const GUNPOWDER_TICKS = 2400;
export class SteamMachine extends CraftingMachine {
  constructor(block) { super(block); this.boost = 0; }
  serialize() { const o = super.serialize(); if (this.boost) o.b = this.boost; return o; }
  deserialize(o) { super.deserialize(o); this.boost = o.b ?? 0; }
  consume(max, simulate) { return consumeSteam(this, max, simulate); }
  baseEu() { return this.d.base * (this.boost > 0 ? 2 : 1); }
  maxRecipeEu() { return this.d.max * (this.boost > 0 ? 2 : 1); }
  work(t) {
    super.work(t);
    if (this.boost > 0) {
      this.boost--;
      this.dirty = true;
      if (t % 10 === 0) this.dim.spawnParticle("minecraft:basic_smoke_particle", { x: this.x + 0.2 + Math.random() * 0.6, y: this.y + 1.05, z: this.z + 0.2 + Math.random() * 0.6 });
    }
  }
  addGunpowder() { this.boost += GUNPOWDER_TICKS; this.dirty = true; }
}

export class ElectricMachine extends CraftingMachine {
  consume(max, simulate) { return this.useEu(max, simulate); }
  baseEu() { return this.d.base; }
  maxRecipeEu() { return this.d.max + (this.upgrade ? UPGRADES[this.upgrade[0]] * this.upgrade[1] : 0); }
  overdriving() { return this.overdrive > 0; }
  /** LubricantHelper: room for lubricant in mB. */
  lubricantRoom() { const c = this.crafter; return c.recipe ? Math.max(0, c.maxEff - c.eff) * LUBRICANT_MB : 0; }
  lubricate(mb) { this.crafter.eff = Math.min(this.crafter.maxEff, this.crafter.eff + Math.floor(mb / LUBRICANT_MB)); this.dirty = true; }
}

/** SteamHeaterComponent + FuelBurningComponent */
export class Boiler extends Machine {
  constructor(block) { super(block); this.temp = 0; this.fuel = 0; this.fuelTotal = 0; this.steam = 0; }
  serialize() { const o = super.serialize(); if (this.temp) o.T = Math.round(this.temp * 100) / 100; if (this.fuel) { o.F = this.fuel; o.G = this.fuelTotal; } if (this.steam) o.S = this.steam; return o; }
  deserialize(o) { super.deserialize(o); this.temp = o.T ?? 0; this.fuel = o.F ?? 0; this.fuelTotal = o.G ?? 0; this.steam = o.S ?? 0; }
  work(t) {
    const h = this.d.heat;
    if (this.temp > 100) {
      const want = Math.floor(((this.temp - 100) / (h.tmax - 100)) * h.max);
      const room = this.fillTanks(STEAM, want, true, [1]);
      if (room > 0) {
        this.steam += this.drainTanks(WATER, Math.max(0, Math.ceil((room - this.steam) / STEAM_PER_WATER)), false, [0]) * STEAM_PER_WATER;
        const made = this.fillTanks(STEAM, Math.min(want, this.steam), false, [1]);
        this.steam -= made;
        this.temp = Math.max(0, this.temp - made / h.deg);
        this.dirty = true;
      }
    }
    const burn = Math.min(this.fuel, h.max, Math.max(0, Math.ceil(h.deg * (h.tmax - this.temp))));
    if (burn > 0) { this.fuel -= burn; this.temp = Math.min(h.tmax, this.temp + burn / h.deg); this.dirty = true; }
    else if (this.fuel === 0 && this.temp > 0) { this.temp = Math.max(0, this.temp - 1); this.dirty = true; }
    if (this.fuel < h.max) {
      if ((t + this.phase) % 4 === 0 || this.fuel === 0) this.scan();
      const id = this.counts[0] ? this.types[0] : "", ticks = FUELS[id];
      if (ticks && !(id.endsWith("lava_bucket") && this.counts[0] > 1)) {
        this.fuel += Math.floor(ticks * 20 * h.mul);
        this.fuelTotal = this.fuel;
        if (id === "minecraft:lava_bucket") { this.setSlot(0, id, 0); this.setSlot(0, "minecraft:bucket", 1); }
        else this.setSlot(0, id, this.counts[0] - 1);
        this.dirty = true;
      }
    }
    this.setActive(this.fuel > 0);
  }
  progress() { return this.fuelTotal ? this.fuel / this.fuelTotal : 0; }
}

export class Generator extends Machine {
  constructor(block) { super(block); this.buffer = 0; this.produced = 0; }
  serialize() { const o = super.serialize(); if (this.buffer) o.B = this.buffer; return o; }
  deserialize(o) { super.deserialize(o); this.buffer = o.B ?? 0; }
  produce(max) {
    if (max <= 0) return 0;
    if (this.buffer >= max) { this.buffer -= max; return max; }
    let made = this.buffer;
    this.buffer = 0;
    for (const t of this.fluids) {
      const eu = t.a ? this.fuelValue(t.f) : 0;
      if (!eu) continue;
      const use = Math.min(Math.ceil((max - made) / eu), t.a);
      made += use * eu;
      t.a -= use;
      if (!t.a) t.f = "";
      if (made >= max) { this.buffer += made - max; return max; }
    }
    return made;
  }
  fuelValue(f) { return this.d.fuel ? this.d.fuel[f] ?? 0 : FLUID_EU[f] ?? 0; }
  work() {
    let made = 0;
    if (this.running()) { made = this.produce(Math.min(this.capacity() - this.eu, this.d.prod)); this.addEu(made, false); }
    this.produced = made;
    this.setActive(made > 0);
    if (made) this.dirty = true;
    this.pushEnergy(this.out, this.d.tier);
  }
  givesTier(t) { return t === this.d.tier; }
  energyHandler(side) { return side === this.out ? this.output : null; }
}
const FLUID_EU = Object.fromEntries(Object.entries(FLUIDS).filter(([, v]) => v.eu).map(([k, v]) => [k, v.eu]));

const RING = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
export class Pump extends Machine {
  constructor(block) { super(block); this.pumped = 0; this.sources = 0; this.checked = -100; }
  serialize() { const o = super.serialize(); if (this.pumped) o.P = this.pumped; return o; }
  deserialize(o) { super.deserialize(o); this.pumped = o.P ?? 0; }
  consume(max, simulate) { return this.d.k === "steam_pump" ? consumeSteam(this, max, simulate) : this.useEu(max, simulate); }
  countSources() {
    const wet = RING.map(([x, z]) => {
      let b;
      try { b = this.dim.getBlock({ x: this.x + x, y: this.y, z: this.z + z }); } catch { return false; }
      return b?.typeId === WATER && b.permutation.getState("liquid_depth") === 0;
    });
    let n = 0;
    for (let i = 0; i < 8; i++) if (wet[i] && (i % 2 || wet[(i + 1) % 8] || wet[(i + 7) % 8])) n++;
    return n;
  }
  work(t) {
    const i = this.fluids.length - 1, water = this.fluids[i], free = this.tankCap(i) - water.a;
    if (free < 125 || !this.running()) this.setActive(false);
    else {
      const eu = this.consume(1, false);
      this.pumped += eu;
      this.setActive(eu > 0);
      if (eu) this.dirty = true;
      if (this.pumped >= 100) {
        this.sources = this.countSources();
        const n = Math.min(this.d.mul * this.sources * 125, free);
        if (n) { water.f = WATER; water.a += n; this.fluidChanged(); }
        this.pumped = 0;
      }
    }
    if (t - this.checked >= 100) { this.checked = t; this.sources = this.countSources(); }
  }
  progress() { return this.pumped / 100; }
}

/** AbstractStorageMachineBlockEntity: storage units and transformers. */
export class StorageUnit extends Machine {
  acceptsTier(t) { return t === this.d.frm; }
  givesTier(t) { return t === this.d.to && this.running(); }
  energyHandler(side) { return (side === this.out) !== !!this.d.rev ? this.output : this.input; }
  work() {
    if (!this.eu) return;
    if (!this.d.rev) this.pushEnergy(this.out, this.d.to);
    else for (const s of ALL_SIDES) if (s !== this.out) this.pushEnergy(s, this.d.to);
  }
}

export class Chest extends Machine {}

export class Replicator extends Machine {
  constructor(block) { super(block); this.steps = 0; }
  serialize() { const o = super.serialize(); if (this.steps) o.P = this.steps; return o; }
  deserialize(o) { super.deserialize(o); this.steps = o.P ?? 0; }
  canStep() {
    if (!this.counts[0] || this.fluids[0].a < 100 || BLACKLIST.has(this.types[0])) return false;
    const item = this.cont.getItem(0);
    const held = item.getComponent("minecraft:block_dynamic_properties")?.get("s");
    if (typeof held === "string" && held.includes("uu_matter")) return false;
    if (this.counts[1]) return item.maxAmount > this.counts[1] && this.counts[1] < this.capOf(1, item.maxAmount) && this.slots[1].isStackableWith(item);
    return this.allows(1, this.types[0]) && this.capOf(1, item.maxAmount) > 0;
  }
  work(t) {
    if ((t + this.phase) % 4 === 0 || this.steps === 19) this.scan();
    if (!this.running()) { this.setActive(false); return; }
    if (this.changes !== this.seen || this.steps === 19) { this.seen = this.changes; this.ok = this.canStep(); }
    if (!this.ok) { this.steps = 0; this.setActive(false); return; }
    this.setActive(true);
    this.dirty = true;
    if (++this.steps < 20) return;
    this.steps = 0;
    this.drainTanks(UU, 100, false, [0]);
    if (this.counts[1]) this.setSlot(1, this.types[1], this.counts[1] + 1);
    else {
      const id = this.types[0];
      const copy = id.includes("shulker_box") ? new ItemStack(id, 1) : this.cont.getItem(0);   // a script cannot see what a shulker box holds, so copies are empty
      copy.amount = 1;
      this.cont.setItem(1, copy);
      this.scan();
    }
  }
  progress() { return this.steps / 20; }
}
const BLACKLIST = new Set(REPLICATOR_BLACKLIST);

export class Hatch extends Machine {}

export class EnergyHatch extends Machine {
  acceptsTier(t) { return this.d.in === 1 && t === this.d.tier; }
  givesTier(t) { return this.d.in === 0 && t === this.d.tier; }
  energyHandler(side) { return this.d.in ? this.input : !this.d.out || side === this.out ? this.output : null; }
  work() {
    if (this.d.in || !this.eu) return;
    if (this.d.out) this.pushEnergy(this.out, this.d.tier);
    else for (const s of ALL_SIDES) this.pushEnergy(s, this.d.tier);
  }
}

/** Creative storage unit: endless EU of every tier. */
export class CreativeEnergy extends Machine {
  buildEnergySides() { this.output = { can: () => true, ins: false, ext: true, receive: () => 0, extract: (m) => m }; }
  energyHandler() { return this.output; }
  work() {
    for (const s of ALL_SIDES) {
      const h = neighbour(this, s)?.inst?.energyHandler?.(s ^ 1);
      if (h?.ins) h.receive(Number.MAX_SAFE_INTEGER, false);
    }
  }
}

export const KINDS = {
  steam: SteamMachine, electric: ElectricMachine, boiler: Boiler, generator: Generator, steam_pump: Pump, electric_pump: Pump, storage_unit: StorageUnit, transformer: StorageUnit,
  chest: Chest, fluid_chest: Chest, replicator: Replicator, item_hatch: Hatch, fluid_hatch: Hatch, energy_hatch: EnergyHatch, creative_eu: CreativeEnergy,
};
