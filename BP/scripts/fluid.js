// Fluid Modules Mk1 and Mk2, and the two modules that move energy.
import { ItemStack, LiquidType } from "@minecraft/server";
import { center, isRouter } from "./common.js";
import { CompiledModule, registerKind } from "./compiled.js";
import { particles } from "./effects.js";
import { fluidOf } from "./filters.js";
import { routerAt } from "./registry.js";
import { isFullCube, isReplaceable } from "./vanilla.js";

const BUCKET = 1000;
const FULL = { water: "minecraft:water_bucket", lava: "minecraft:lava_bucket", milk: "minecraft:milk_bucket" };
const NAMES = { Water: "water", Lava: "lava" };
const TYPES = { water: "Water", lava: "Lava" };

/**
 * Something that holds one bucket of fluid.
 * @typedef {{fluid: string|undefined, amount: number, fill: (fluid: string) => boolean, drain: () => boolean}} Tank
 */

/** The bucket in a router's buffer. As in Java, only a single one works: a stack of buckets does not. */
function bufferTank(router) {
  const item = router.buffer;
  if (item?.amount !== 1) return undefined;
  const fluid = fluidOf(item.typeId);
  if (!fluid && item.typeId !== "minecraft:bucket") return undefined;
  return {
    fluid, amount: fluid ? BUCKET : 0,
    fill: (f) => { router.setBuffer(new ItemStack(FULL[f])); return true; },
    drain: () => { router.setBuffer(new ItemStack("minecraft:bucket")); return true; },
  };
}

/** @returns {Tank|undefined} the block as a tank: a cauldron, or a router with a bucket. Bedrock has no other vanilla tanks. */
function tankAt(block) {
  if (isRouter(block.typeId)) return bufferTank(routerAt(block));
  const c = block.getComponent("minecraft:fluid_container");
  if (!c) return undefined;
  const type = c.fillLevel > 0 ? c.getFluidType() : undefined;
  if (type && !NAMES[type]) return { fluid: undefined, amount: 0, fill: () => false, drain: () => false }; // potion, powder snow
  return {
    fluid: NAMES[type], amount: Math.round((c.fillLevel / 6) * BUCKET),
    fill(f) {
      if (!TYPES[f]) return false;
      c.fillLevel = 6;
      c.setFluidType(TYPES[f]);
      return true;
    },
    drain() {
      c.fillLevel = 0;
      return true;
    },
  };
}
const isSource = (block) => block.isLiquid && block.permutation.getState("liquid_depth") === 0;

class FluidModule extends CompiledModule {
  execute(router) {
    const block = this.blockAt(this.target);
    const own = block && bufferTank(router);
    if (!own) return false;
    const intoRouter = this.settings.transfer === "to_router";
    const tank = tankAt(block);
    if (tank) return intoRouter ? this.transfer(router, tank, own, "in") : this.transfer(router, own, tank, "out");
    return intoRouter ? this.pickUp(router, own, block) : this.pour(router, own, block);
  }

  /** Java: doTransfer. Buckets and cauldrons move whole buckets only. */
  transfer(router, from, to, direction) {
    const limit = this.regulation;
    if (limit) {
      const tank = direction === "in" ? from : to;
      const level = this.settings.regulateAbsolute ? tank.amount : Math.floor((tank.amount * 100) / BUCKET);
      if (direction === "in" ? level <= limit : level >= limit) return false;
    }
    const amount = Math.min(this.settings.maxTransfer || BUCKET, router.fluidAllowance(direction));
    if (amount < BUCKET || from.amount < BUCKET || to.amount > 0 || !this.filter.testFluid(from.fluid)) return false;
    if (!to.fill(from.fluid)) return false;
    from.drain();
    router.usedFluid(BUCKET, direction);
    return true;
  }

  pickUp(router, own, block) {
    const wet = !block.isLiquid && block.isWaterlogged;
    const fluid = wet ? "water" : isSource(block) ? (/lava/.test(block.typeId) ? "lava" : "water") : undefined;
    if (!fluid || own.fluid || !this.filter.testFluid(fluid)) return false;
    if (wet) block.setWaterlogged(false);
    else block.setType("minecraft:air");
    own.fill(fluid);
    router.playSound(fluid === "lava" ? "bucket.fill_lava" : "bucket.fill_water", { volume: 1, pitch: 1 });
    return true;
  }

  pour(router, own, block) {
    const fluid = own.fluid;
    const holds = !block.isLiquid && !block.isAir && !block.isWaterlogged && block.permutation.canContainLiquid(LiquidType.Water);
    if (!this.settings.forceEmpty && !block.isAir && !holds) return false;
    if (!TYPES[fluid] || !this.filter.testFluid(fluid)) return false;
    const open = block.isAir || isReplaceable(block) || !(isFullCube(block.typeId) || holds || /slab|stairs|wall|fence|chest|door|glass_pane|bars/.test(block.typeId));
    if (!open && !(holds && fluid === "water")) return false;
    if (router.dimension.id === "minecraft:nether" && fluid === "water") {
      router.dimension.playSound("random.fizz", center(block.location), { volume: 1, pitch: 1 });
      particles(router.dimension, "minecraft:basic_smoke_particle", center(block.location), 8, 0.5);
    } else {
      if (holds && fluid === "water") block.setWaterlogged(true);
      else {
        if (!block.isAir && !block.isLiquid) {
          const { x, y, z } = block.location;
          router.dimension.runCommand(`setblock ${x} ${y} ${z} air destroy`); // drops what stood there
        }
        block.setType(fluid === "lava" ? "minecraft:flowing_lava" : "minecraft:flowing_water");
      }
      router.playSound(fluid === "lava" ? "bucket.empty_lava" : "bucket.empty_water", { volume: 1, pitch: 1 });
    }
    own.drain();
    return true;
  }
}

// ------------------------------------------------------------------ energy
const energyAt = (module, target) => {
  const block = module.blockAt(target);
  return block && isRouter(block.typeId) ? routerAt(block) : undefined;
};

class EnergyOutput extends CompiledModule {
  execute(router) {
    const other = energyAt(this, this.target);
    if (!other) return false;
    const sent = other.receiveEnergy(router.extractEnergy(router.energyRate, true));
    router.extractEnergy(sent);
    return sent > 0;
  }
}

class EnergyDistributor extends CompiledModule {
  execute(router) {
    const pull = this.settings.transfer === "to_router";
    const n = this.targets.length;
    const share = Math.floor((pull ? router.energyCapacity - router.energy : router.energy) / n);
    let total = 0;
    for (const target of this.targets) {
      const other = energyAt(this, target);
      if (!other || other === router) continue;
      const [from, to] = pull ? [other, router] : [router, other];
      const moved = to.receiveEnergy(from.extractEnergy(share, true));
      from.extractEnergy(moved);
      total += moved;
      if (moved > 0) this.beam(router, target, pull ? 0xc040a0 : 0xff4040, undefined, { reversed: pull });
    }
    return total > 0;
  }
}

export function registerFluidAndEnergy() {
  registerKind("fluid_module", FluidModule);
  registerKind("fluid_module_2", FluidModule);
  registerKind("energy_output_module", EnergyOutput);
  registerKind("energy_distributor_module", EnergyDistributor);
}
