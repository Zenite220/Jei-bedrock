// Tanks and barrels. Their contents are script data; the dropped item carries the same data, and the engine hands it to the placed block.
import { ItemStack } from "@minecraft/server";
import { STORAGE } from "../data/machines.js";
import { FLUIDS } from "../data/fluids.js";
import { short, full, maxStack, spawn, num, tr, join, fluidName, isCreative } from "../core/util.js";
import { showEntity, hideEntity } from "../core/visual.js";
import { Inst, clock, swapType } from "../core/world.js";
import { isPlain, sameItem, keepItem, keptItem, dropItem, nameWithData } from "../core/itemstore.js";
import { here } from "../compat/join.js";
import { touched } from "../compat/ae2.js";
import { pipesAround } from "../compat/pipez.js";
import { hoppersAt } from "../core/hoppers.js";
import { TankLink, wantsLink } from "../compat/fluid.js";
import { updateComparator, fillSignal } from "../core/comparator.js";

/** Ending of the block that stands for a barrel while a bus of Applied Energistics 2 is attached: the same with a container. */
export const OPEN = "_with_bus";
class Storage extends Inst {
  constructor(block) {
    super(block);
    this.d = STORAGE[short(block.typeId).replace(OPEN, "")];
    this.res = "";
    this.amount = 0;
    this.locked = false;
    this.name = undefined;                       // given on an anvil
  }
  serialize() { return { ...(this.res ? { f: short(this.res), a: this.amount } : {}), ...(this.locked ? { l: 1 } : {}), ...(this.name ? { n: this.name } : {}) }; }
  deserialize(o) { this.res = o.f ? full(o.f) : ""; this.amount = o.a ?? 0; this.locked = !!o.l; this.name = o.n; }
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
    const stack = new ItemStack(this.id.replace(OPEN, ""), 1);
    const o = this.serialize();
    if (this.name) { stack.nameTag = this.name; delete o.n; }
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
  constructor(block) { super(block); this.dataKey = 0; this.open = this.id.endsWith(OPEN); this.box = undefined; this.shown = 0; this.had = []; this.nextSide = 0; }                   // key: where the item's own data is kept, see core/itemstore.js
  serialize() { return { ...super.serialize(), ...(this.dataKey ? { k: this.dataKey } : {}), ...(this.open && this.shown ? { w: this.shown } : {}) }; }
  deserialize(o) { super.deserialize(o); this.dataKey = o.k ?? 0; this.shown = o.w ?? 0; }
  get kept() { return this.dataKey ? keptItem(this.dataKey, this) : undefined; }
  capacity(res) { return this.d.cr ? Infinity : this.d.cap * (res || this.res ? maxStack(res || this.res) : 64); }
  resName() { return nameWithData(this.kept, this.res); }
  amountText() { return `${num(this.amount)} / ${num(this.capacity())}`; }
  changed() {
    super.changed();
    if (!this.res && this.dataKey) { dropItem(this.dataKey); this.dataKey = 0; }
    if (this.box) this.fill(false);
  }

  // ---- the container for the buses of Applied Energistics 2. It holds a part of the contents, never full and never empty: a bus takes from it and
  // adds to it, and this barrel evens it out again. What is in it is counted in `amount`; `shown` says how much that was at the last look.
  rebind() { if (this.open && !this.box?.isValid) this.box = this.block.getComponent("minecraft:inventory")?.container; }
  tick(t) {
    super.tick(t);
    if ((t + this.phase) % 8 === 0) hoppersAt(this);
    if ((!here.ae2 && !here.pipez && !this.open) || this.d.cr) return;
    if (t >= this.nextSide) {
      this.nextSide = t + 20;
      const open = touched(this) || pipesAround(this).near;
      if (open !== this.open) this.setOpen(open);
    }
    if (this.box && (t + this.phase) % 4 === 0) { this.count(); this.fill(true); }
  }
  setOpen(open) {
    if (!open) this.shut();
    this.open = open;
    this.shown = 0;
    swapType(this, open ? this.id + OPEN : this.id.replace(OPEN, ""));
    this.readers = this.shownReaders = undefined;
    this.rebind();
    if (this.box) { this.count(); this.fill(true); }
  }
  /** Empties the container before the block goes. What does not belong into the barrel falls out. */
  shut() {
    if (!this.box?.isValid) return;
    this.count();
    for (let i = 0; i < this.box.size; i++) {
      const s = this.had[i] < 0 && this.box.getItem(i);
      if (this.had[i]) this.box.setItem(i, undefined);
      if (s) spawn(this.dim, s, this.pos);
    }
    this.box = undefined;
    this.shown = 0;
  }
  count() {
    const c = this.box;
    if (!c?.isValid) return;
    let n = 0;
    for (let i = 0; i < c.size; i++) {
      const s = c.getItem(i);
      if (s && !this.res && !this.locked && !REFUSED.test(s.typeId)) this.choose(s);
      this.had[i] = !s ? 0 : this.holds(s) ? s.amount : -1;
      if (this.had[i] > 0) n += s.amount;
    }
    if (n === this.shown) return;
    this.amount = Math.max(0, this.amount + n - this.shown);
    this.shown = n;
    if (!this.amount && !this.locked) this.res = "";
    super.changed();
    if (!this.res && this.dataKey) { dropItem(this.dataKey); this.dataKey = 0; }
  }
  /** neat: also when what is there would do. */
  fill(neat) {
    const c = this.box;
    if (!c?.isValid) return;
    const own = [];
    for (let i = 0; i < c.size; i++) if (this.had[i] >= 0) own.push(i);
    const max = this.res ? maxStack(this.res) : 64, space = own.length * max, least = this.res ? Math.max(0, space - (this.capacity() - this.amount)) : 0;
    const want = Math.min(this.amount, Math.max(least, Math.min(own.length, this.amount), Math.floor(space * 0.75)));
    if (this.shown <= this.amount && this.shown >= Math.min(least, this.amount)) {
      if (this.shown === want || !neat) return;
      if (want < this.amount && Math.abs(this.shown - want) < want / 8 && space - this.shown >= Math.min(this.capacity() - this.amount, space / 8) && own.every((i) => this.had[i] || max === 1)) return;
    }
    const each = own.length ? Math.floor(want / own.length) : 0;
    let more = want - each * own.length;
    for (const i of own) {
      const n = each + (more-- > 0 ? 1 : 0);
      if (this.had[i] === n) continue;
      if (!n) c.setItem(i, undefined); else if (this.had[i]) c.getSlot(i).amount = n; else c.setItem(i, this.make(n));
      this.had[i] = n;
    }
    this.shown = want;
    this.dirty = true;
  }
  put(...a) { if (this.box && !a[2]) this.count(); return super.put(...a); }
  pull(...a) { if (this.box && !a[2]) this.count(); return super.pull(...a); }
  parked() { this.count(); this.box = undefined; }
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
      has: () => (this.d.cr ? 1e9 : this.amount),
      get: () => this.make(this.d.cr ? 64 : this.amount),
      take: (_i, n) => this.pull(this.res, n, false),
    });
  }
  removed(player, drops) {
    // the game has dropped what was in the container
    if (this.open) { this.amount -= Math.min(this.amount, this.shown); if (!this.amount && !this.locked) this.res = ""; this.shown = 0; this.open = false; this.id = this.id.replace(OPEN, ""); }
    super.removed(player, drops);
    if (this.dataKey && drops && player && isCreative(player)) dropItem(this.dataKey);      // nobody gets the barrel
  }
}
