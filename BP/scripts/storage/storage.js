// Tanks and barrels. Their contents are script data; the dropped item carries the same data, and the engine hands it to the placed block.
import { ItemStack } from "@minecraft/server";
import { STORAGE } from "../data/machines.js";
import { FLUIDS } from "../data/fluids.js";
import { short, full, maxStack, spawn, num, tr, join, fluidName, itemName, isCreative } from "../core/util.js";
import { showEntity, hideEntity } from "../core/visual.js";
import { Inst, clock } from "../core/world.js";

const PLAIN_ONLY = /shulker_box|bundle|potion|banner$|_bed$|:bed$|goat_horn|filled_map|written_book|suspicious_stew|tipped_arrow|crossbow|spawner|:shield$/;
/** Barrels remember an item id and a count, so items with their own data are refused instead of being flattened. */
export function isPlain(stack) {
  if (PLAIN_ONLY.test(stack.typeId)) return false;
  if (stack.maxAmount > 1) return stack.isStackableWith(new ItemStack(stack.typeId, 1));
  if (stack.nameTag || stack.getLore().length || stack.getDynamicPropertyIds().length) return false;
  const d = stack.getComponent("minecraft:durability");
  if (d && d.damage > 0) return false;
  return !stack.getComponent("minecraft:enchantable")?.getEnchantments().length;
}

class Storage extends Inst {
  constructor(block) {
    super(block);
    this.d = STORAGE[short(block.typeId)];
    this.res = "";
    this.amount = 0;
    this.locked = false;
  }
  serialize() { return { ...(this.res ? { f: short(this.res), a: this.amount } : {}), ...(this.locked ? { l: 1 } : {}) }; }
  deserialize(o) { this.res = o.f ? full(o.f) : ""; this.amount = o.a ?? 0; this.locked = !!o.l; }
  accepts(res, ignoreLock) { return !this.d.cr && (this.res ? this.res === res : ignoreLock || !this.locked); }
  put(res, max, simulate, ignoreLock = false) {
    if (!this.accepts(res, ignoreLock)) return 0;
    const n = Math.max(0, Math.min(max, this.capacity(res) - this.amount));
    if (n && !simulate) { this.res = res; this.amount += n; this.changed(); }
    return n;
  }
  pull(res, max, simulate) {
    if (!res || this.res !== res) return 0;
    if (this.d.cr) return max;
    const n = Math.min(max, this.amount);
    if (n && !simulate) {
      this.amount -= n;
      if (!this.amount && !this.locked) this.res = "";
      this.changed();
    }
    return n;
  }
  changed() { this.dirty = true; }
  isEmpty() { return this.d.cr ? !this.res : !this.amount; }
  toStack() {
    const stack = new ItemStack(this.id, 1);
    const o = this.serialize();
    if (Object.keys(o).length) {
      stack.getComponent("minecraft:block_dynamic_properties").set("s", JSON.stringify(o));
      stack.setLore(this.lore());
    }
    return stack;
  }
  lore() {
    const l = this.res ? [join("§r§7", this.resName(), this.d.cr ? "" : `: ${this.amountText()}`)] : [];
    if (this.locked) l.push(join("§r§7", tr("Locked")));
    return l;
  }
  removed(player, drops = true) {
    this.clearVisual?.();
    if (drops && !(player && isCreative(player))) spawn(this.dim, this.toStack(), this.pos);
  }
}

const LEVELS = 32;
const FLUID_INDEX = new Map(Object.keys(FLUIDS).map((k, i) => [k, i]));
export class Tank extends Storage {
  constructor(block) { super(block); this.shown = undefined; this.nextLook = 0; }
  capacity() { return this.d.cr ? Infinity : this.d.cap; }
  resName() { return fluidName(this.res); }
  amountText() { return `${num(this.amount)} / ${num(this.d.cap)} mB`; }
  fluidHandler() {
    return (this.h ??= { tank: this, fill: (f, m, s) => (this.claimed ? 0 : this.put(f, m, s)), drain: (f, m, s) => (this.claimed ? 0 : this.pull(f, m, s)), peek: () => (this.isEmpty() ? "" : this.res) });
  }
  tick(t) {
    if (t < this.nextLook) return;
    this.nextLook = t + 5;
    const level = this.isEmpty() ? 0 : this.d.cr ? LEVELS : Math.max(1, Math.round((this.amount / this.d.cap) * LEVELS));
    const want = level ? FLUID_INDEX.get(this.res) * 64 + level : 0;
    if (want === this.shown && t % 100 >= 5) return;
    this.show(want, level);
  }
  activated() { this.nextLook = clock.t + 10; this.shown = undefined; }   // entities load a little after their chunk
  show(want, level) {
    if (want) showEntity(this, "tank_fluid", { "mi:fluid": FLUID_INDEX.get(this.res), "mi:level": level });
    else hideEntity(this, "tank_fluid");
    this.shown = want;
  }
  clearVisual() { hideEntity(this, "tank_fluid"); }
}

export class Barrel extends Storage {
  capacity(res) { return this.d.cr ? Infinity : this.d.cap * (res || this.res ? maxStack(res || this.res) : 64); }
  resName() { return itemName(this.res); }
  amountText() { return `${num(this.amount)} / ${num(this.capacity())}`; }
  itemHandler() {
    return (this.h ??= {
      put: (stack, n) => (isPlain(stack) ? this.put(stack.typeId, n, false) : 0),
      ext: () => (this.isEmpty() ? [] : [0]),
      get: () => new ItemStack(this.res, this.d.cr ? maxStack(this.res) : Math.min(maxStack(this.res), this.amount)),
      take: (_i, n) => this.pull(this.res, n, false),
    });
  }
}
