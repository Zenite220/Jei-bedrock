// Tanks and barrels. Their contents are script data; the dropped item carries the same data, and the engine hands it to the placed block.
import { ItemStack } from "@minecraft/server";
import { STORAGE } from "../data/machines.js";
import { FLUIDS } from "../data/fluids.js";
import { short, full, maxStack, spawn, num, tr, join, fluidName, isCreative } from "../core/util.js";
import { showEntity, hideEntity } from "../core/visual.js";
import { Inst, clock } from "../core/world.js";
import { isPlain, sameItem, keepItem, keptItem, dropItem, nameWithData } from "../core/itemstore.js";
import { TankLink, wantsLink } from "../compat/fluid.js";
import { updateComparator, fillSignal } from "../core/comparator.js";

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
  activated() { this.readers = this.shownReaders = undefined; }
  neighbourChanged() { this.forgetNeighbours(); this.readers = undefined; }
  tick(t) { if (!this.d.cr) updateComparator(this, t, this.signal ??= () => fillSignal(this.amount, this.capacity(this.res))); }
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
  constructor(block) { super(block); this.shown = undefined; this.nextLook = 0; this.nextSide = 0; this.link = undefined; }
  capacity() { return this.d.cr ? Infinity : this.d.cap; }
  resName() { return fluidName(this.res); }
  amountText() { return `${num(this.amount)} / ${num(this.d.cap)} mB`; }
  fluidHandler() {
    return (this.h ??= { tank: this, fill: (f, m, s) => (this.claimed ? 0 : this.put(f, m, s)), drain: (f, m, s) => (this.claimed ? 0 : this.pull(f, m, s)), peek: () => (this.isEmpty() ? "" : this.res) });
  }
  /** With a tank other add-ons can reach, what they did counts first. */
  put(f, max, simulate, ignoreLock) { this.link?.read(); return this.link?.foreign ? 0 : super.put(f, max, simulate, ignoreLock); }
  pull(f, max, simulate) { this.link?.read(); return super.pull(f, max, simulate); }
  changed() { super.changed(); this.link?.write(); }
  tick(t) {
    this.link?.read();
    super.tick(t);
    if (t < this.nextLook) return;
    if (t >= this.nextSide) { this.nextSide = t + 20; this.connect(wantsLink(this)); }
    this.nextLook = t + 5;
    const level = this.isEmpty() ? 0 : this.d.cr ? LEVELS : Math.max(1, Math.round((this.amount / this.d.cap) * LEVELS));
    const want = level ? FLUID_INDEX.get(this.res) * 64 + level : 0;
    if (want === this.shown && t % 100 >= 5) return;
    this.show(want, level);
  }
  connect(wanted) {
    if (this.link && (!wanted || !this.link.valid)) { this.link.end(); this.link = undefined; this.shown = undefined; }
    if (wanted && !this.link) this.link = new TankLink(this, showEntity(this, "tank_fluid", {}));
  }
  activated() { super.activated(); this.nextLook = clock.t + 10; this.nextSide = 0; this.shown = undefined; }
  parked() { if (this.link?.valid) this.link.read(); this.link = undefined; }   // entities load a little after their chunk
  show(want, level) {
    if (want || this.link) showEntity(this, "tank_fluid", { "mi:fluid": want ? FLUID_INDEX.get(this.res) : 0, "mi:level": level });
    else hideEntity(this, "tank_fluid");
    this.shown = want;
  }
  clearVisual() { hideEntity(this, "tank_fluid"); }
}

/** canFitInsideContainerItems */
const REFUSED = /shulker_box$/;
export class Barrel extends Storage {
  constructor(block) { super(block); this.dataKey = 0; }                   // key: where the item's own data is kept, see core/itemstore.js
  serialize() { return { ...super.serialize(), ...(this.dataKey ? { k: this.dataKey } : {}) }; }
  deserialize(o) { super.deserialize(o); this.dataKey = o.k ?? 0; }
  get kept() { return this.dataKey ? keptItem(this.dataKey, this) : undefined; }
  capacity(res) { return this.d.cr ? Infinity : this.d.cap * (res || this.res ? maxStack(res || this.res) : 64); }
  resName() { return nameWithData(this.kept, this.res); }
  amountText() { return `${num(this.amount)} / ${num(this.capacity())}`; }
  changed() {
    super.changed();
    if (!this.res && this.dataKey) { dropItem(this.dataKey); this.dataKey = 0; }
  }
  holds(stack) {
    if (this.res !== stack.typeId) return false;
    if (!this.dataKey) return isPlain(stack, this);
    const { kept } = this;
    return !!kept && sameItem(kept, stack, this);
  }
  /** Remembers what to store; for an empty barrel. */
  choose(stack) {
    const key = isPlain(stack, this) ? 0 : keepItem(stack, this);
    this.res = stack.typeId;
    this.dataKey = key;
  }
  putStack(stack, n, ignoreLock = false) {
    const id = stack.typeId;
    if (n <= 0 || REFUSED.test(id) || !this.accepts(id, ignoreLock) || (this.res && !this.holds(stack))) return 0;
    if (!this.res) this.choose(stack);
    return this.put(id, n, false, ignoreLock);
  }
  make(n) {
    const s = this.kept?.clone() ?? new ItemStack(this.res, 1);
    s.amount = Math.min(n, s.maxAmount);
    return s;
  }
  itemHandler() {
    return (this.h ??= {
      put: (stack, n) => this.putStack(stack, n),
      ext: () => (this.isEmpty() ? [] : [0]),
      get: () => this.make(this.d.cr ? 64 : this.amount),
      take: (_i, n) => this.pull(this.res, n, false),
    });
  }
  removed(player, drops) {
    super.removed(player, drops);
    if (this.dataKey && drops && player && isCreative(player)) dropItem(this.dataKey);      // nobody gets the barrel
  }
}
