// What every compiled module has in common. A port of CompiledModule.
import { world } from "@minecraft/server";
import { NS, OFFSETS, add, blockAt, faceIndex, withAmount } from "./common.js";
import { dimensionAllowed } from "./config.js";
import { itemBeam } from "./effects.js";
import { Filter } from "./filters.js";
import { FORMS } from "./generated.js";
import { countIn, extractFrom, handlerAt, sameItem } from "./handlers.js";
import { registerModule, withinRange } from "./modules.js";
import { MODULES, augmentCount, energyCostOf, kindOf, rangeOf, readSettings } from "./settings.js";

export const opposite = { down: "up", up: "down", north: "south", south: "north", west: "east", east: "west" };

/** @typedef {{d: string, x: number, y: number, z: number, f: string, n?: string}} Target f: the side of the block that is used */

export class CompiledModule {
  constructor(item, router, slot) {
    this.kind = kindOf(item.typeId);
    this.info = MODULES[this.kind];
    this.item = item;
    this.slot = slot;
    const s = this.settings = readSettings(item);
    this.energyCost = energyCostOf(this.kind, s);
    this.termination = s.termination;
    this.redstone = s.redstone;
    this.range = rangeOf(this.kind, s);
    this.filter = new Filter(s, augmentCount(s, "filter_round_robin") > 0, router.extra[`rr_${slot}`] ?? 0);
    /** World face the module works on, or undefined without a direction */
    this.facing = s.facing === "none" ? undefined : router.face(s.facing);
    this.lastMatch = new Map();
    /** @type {Target[]} */
    this.targets = this.findTargets(router);
  }

  augment(name) {
    return augmentCount(this.settings, name);
  }

  /** Java: setupTargets and isTargetValid */
  findTargets(router) {
    const here = { d: router.dimension.id, ...router.location };
    if (this.info.targets) {
      return this.settings.targets.slice(0, this.info.targets).filter((t) => (this.info.anyDimension
        ? dimensionAllowed(here.d) && (t.d === here.d || dimensionAllowed(t.d))
        : t.d === here.d && withinRange(here, t, this.range)));
    }
    if (this.info.directional === false) return [here];
    if (!this.facing) return [];
    return [{ d: here.d, ...add(router.location, OFFSETS[faceIndex(this.facing)]), f: opposite[this.facing] }];
  }

  shouldExecute() {
    return this.targets.length > 0;
  }

  /** Called after the module did something. */
  ran(router) {
    const counter = this.filter.cycle();
    if (counter !== undefined) router.setExtra(`rr_${this.slot}`, counter || undefined);
  }

  get target() {
    return this.targets[0];
  }

  itemsPerTick(router) {
    const n = this.augment("stack");
    return n > 0 ? Math.min(1 << n, 64) : router.itemsPerTick;
  }

  /** The regulator's number, when the augment is there. */
  get regulation() {
    return this.augment("regulator") > 0 ? this.settings.regulator : 0;
  }

  /** Java: isRegulationOK, for modules that compare with the router's own buffer. */
  regulationOK(router, inbound) {
    const amount = this.settings.regulator;
    const items = router.buffer?.amount ?? 0;
    return amount === 0 || (inbound ? amount > items : amount < items);
  }

  blockAt(target) {
    try {
      return blockAt(world.getDimension(target.d), target);
    } catch {
      return undefined; // a dimension that no longer exists
    }
  }
  handlerOf(target) {
    return handlerAt(this.blockAt(target), target.f);
  }

  // ---------------------------------------------------------------- taking items (Java: transferToRouter, findItemToPull)
  matchPos(key, offset, size) {
    return ((this.lastMatch.get(key) ?? 0) + offset) % size;
  }

  /** @returns {ItemStack|undefined} what came into the router */
  transferToRouter(handler, key, router) {
    const buffer = router.buffer;
    if (buffer && buffer.amount >= buffer.maxAmount) return undefined;
    const wanted = this.findItemToPull(handler, key, router, buffer);
    if (!wanted) return undefined;
    let left = Math.min(this.itemsPerTick(router), wanted.maxAmount - (buffer?.amount ?? 0));
    let moved = 0;
    for (let i = 0; i < handler.size && left > 0; i++) {
      const slot = this.matchPos(key, 0, handler.size);
      const there = extractFrom(handler, slot, left, true);
      if (!there) { // Java stops at an empty slot and goes on from the next one at the next run
        this.lastMatch.set(key, (slot + 1) % handler.size);
        break;
      }
      if (sameItem(there, wanted)) {
        extractFrom(handler, slot, there.amount);
        const rest = router.insertBuffer(there);
        if (rest) handler.set(slot, withAmount(rest, rest.amount + (handler.get(slot)?.amount ?? 0)));
        moved += there.amount - (rest?.amount ?? 0);
        left -= there.amount;
        if (left <= 0 && handler.get(slot)) break;
      }
      this.lastMatch.set(key, (slot + 1) % handler.size);
    }
    return moved ? withAmount(wanted, moved) : undefined;
  }

  findItemToPull(handler, key, router, buffer) {
    const regulation = this.regulation;
    const n = this.itemsPerTick(router);
    // Java counts every item of the inventory by type and components.
    const enough = (item) => {
      if (!regulation) return true;
      let count = 0;
      for (let i = 0; i < handler.size; i++) {
        const there = handler.get(i);
        if (there && sameItem(there, item)) count += there.amount;
      }
      return count - n >= regulation;
    };
    if (buffer) return this.filter.test(buffer) && enough(buffer) ? buffer : undefined;
    for (let i = 0; i < handler.size; i++) {
      const slot = this.matchPos(key, i, handler.size);
      const item = handler.gives(slot) ? handler.get(slot) : undefined;
      if (item && this.filter.test(item) && enough(item)) {
        this.lastMatch.set(key, slot);
        return item;
      }
    }
    return undefined;
  }

  // ---------------------------------------------------------------- giving items (Java: CompiledSenderModule1.execute)
  /** @returns how many items to send at most once the regulator had its say */
  sendAmount(router, handler, item) {
    const n = this.itemsPerTick(router);
    const regulation = this.regulation;
    // Java passes "ignore damage" where "compare damage" is expected; the result is kept the same.
    return regulation ? Math.min(n, regulation - countIn(handler, item, regulation, !this.settings.matchDamage)) : n;
  }

  beam(router, to, color, item, options) {
    itemBeam(router, to, color, item, options);
  }
}

/** Register one class for a kind of module and all its forms (pickaxe tiers, pulling variants). */
export function registerKind(kind, Class) {
  const compile = (item, router, slot) => new Class(item, router, slot);
  registerModule(`${NS}:${kind}`, compile);
  for (const [form, base] of Object.entries(FORMS)) if (base === `${NS}:${kind}`) registerModule(form, compile);
}
