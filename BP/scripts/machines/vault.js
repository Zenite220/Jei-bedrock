// Buses of the port of Applied Energistics 2 see the container of a block and take from every slot. In Java they reach the output slots only.
// So while something of that add-on is attached to a machine, what lies in its input slots is not in the container of the block but here,
// as an id and a number per slot, saved with the machine. This class puts both together: the machine goes on as if nothing had changed.
import { ItemStack } from "@minecraft/server";
import { full, short, spawn } from "../core/util.js";
import { insert } from "../core/items.js";
import { isPlain } from "../core/itemstore.js";
import { PIPE_OUT } from "./machine.js";

const plain = new Map();
const plainOf = (id) => { let s = plain.get(id); if (!s) plain.set(id, (s = new ItemStack(id, 1))); return s; };

class VaultSlot {
  constructor(v, i) { this.v = v; this.i = i; }
  get x() { return this.v.held[this.i]; }
  get real() { return this.v.real.getSlot(this.i); }
  get isValid() { return this.v.isValid; }
  hasItem() { return !!this.x || this.real.hasItem(); }
  get typeId() { return this.x ? this.x.id : this.real.typeId; }
  get maxAmount() { return this.x ? plainOf(this.x.id).maxAmount : this.real.maxAmount; }
  get amount() { return this.x ? this.x.n : this.real.amount; }
  set amount(n) { if (!this.x) this.real.amount = n; else if (n > 0) { this.x.n = n; this.v.m.dirty = true; } else this.v.setItem(this.i, undefined); }
  getItem() { return this.v.getItem(this.i); }
  setItem(s) { this.v.setItem(this.i, s); }
  isStackableWith(s) { return this.x ? plainOf(this.x.id).isStackableWith(s) : this.real.isStackableWith(s); }
}

export class Vault {
  constructor(m, real, held = {}) {
    this.m = m;
    this.real = real;
    this.held = held;                                        // slot -> {id, n}
    this.mine = m.types.map((_, i) => !(m.flagsOf(i) & PIPE_OUT));
  }
  get isValid() { return this.real.isValid; }
  get size() { return this.real.size; }
  get emptySlotsCount() { return this.real.emptySlotsCount - Object.keys(this.held).length; }
  getSlot(i) { return this.mine[i] ? new VaultSlot(this, i) : this.real.getSlot(i); }
  getItem(i) {
    const x = this.held[i];
    if (!x) return this.real.getItem(i);
    const s = plainOf(x.id).clone();
    s.amount = x.n;
    return s;
  }
  setItem(i, s) {
    if (!this.mine[i]) { this.real.setItem(i, s); return; }
    // items with data of their own stay in the container: few recipes take one
    if (s && isPlain(s, this.m)) { this.held[i] = { id: s.typeId, n: s.amount }; this.real.setItem(i, undefined); } else { delete this.held[i]; this.real.setItem(i, s); }
    this.m.dirty = true;
  }
  /** What was put into the container from outside moves here, as far as there is room. The rest waits where it is. */
  gather() {
    const { m, real } = this;
    if (real.emptySlotsCount === real.size) return;
    let into;
    for (let i = 0; i < m.n; i++) {
      if (!this.mine[i]) continue;
      const s = real.getItem(i);
      if (!s) continue;
      if (!this.held[i]) { if (m.welcome(i, s.typeId) && s.amount <= m.capOf(i, s.maxAmount)) this.setItem(i, s); continue; }
      into ??= { c: this, cap: (k, max) => m.capOf(k, max), done() {}, ins: (id) => m.types.map((_, k) => k).filter((k) => m.welcome(k, id)) };
      const moved = insert({ ...into, ins: (id) => into.ins(id).filter((k) => k !== i || this.held[i]) }, s, s.amount);
      if (!moved) continue;
      if (moved < s.amount) { s.amount -= moved; real.setItem(i, s); } else real.setItem(i, undefined);
    }
  }
  /** Everything goes back into the container. */
  empty() {
    const { m, real } = this;
    for (const k of Object.keys(this.held)) {
      const s = this.getItem(+k);
      let at = real.getItem(+k) ? m.n : +k;
      while (at < real.size && real.getItem(at)) at++;
      if (at < real.size) real.setItem(at, s); else spawn(m.dim, s, m.pos);
      delete this.held[k];
    }
    m.dirty = true;
    return real;
  }
  /** The block is gone; the game dropped only what was in the container. */
  scatter() { for (const k of Object.keys(this.held)) { spawn(this.m.dim, this.getItem(+k), this.m.pos); delete this.held[k]; } }
  static save(held) { return Object.entries(held).map(([i, x]) => [+i, short(x.id), x.n]); }
  static load(l) { return Object.fromEntries(l.map(([i, id, n]) => [i, { id: full(id), n }])); }
}
