// Common part of every machine: slots with the Java slot flags, locks and capacities, fluid tanks, energy,
// orientation, casing tier, upgrades and modules, automatic output, hoppers.
import { ItemStack } from "@minecraft/server";
import { MACHINES } from "../data/machines.js";
import { FLUIDS } from "../data/fluids.js";
import { TIERS } from "../data/pipes.js";
import { UPGRADES } from "../data/misc.js";
import { NS, short, full, relToAbs, absToRel, maxStack, drop, give, spawn, isShown } from "../core/util.js";
import { Inst, flush, clock, standIn, BOXED } from "../core/world.js";
import { powerAround } from "../core/comparator.js";
import { neighbour, itemHandler, fluidHandler, energyHandler } from "../core/neighbours.js";
import { drawEnergy } from "../compat/energy.js";
import { insert, moveItems } from "../core/items.js";
import { hoppersAt } from "../core/hoppers.js";
import { here } from "../compat/join.js";
import { touched } from "../compat/ae2.js";
import { crateBox, crateOf, dropCrate, keepArms, labelCrate, pipesAround } from "../compat/pipez.js";
import { moduleStack } from "../player/modules.js";
import { Vault } from "./vault.js";

export const P_IN = 1, P_OUT = 2, P_LOCK = 4, PIPE_IN = 8, PIPE_OUT = 16;
const FACING = ["down", "up", "north", "south", "west", "east"];
const RECHECK = 4;

export class Machine extends Inst {
  constructor(block) {
    super(block);
    const d = (this.d = MACHINES[short(this.id)]);
    this.n = d.it.length;
    this.ni = d.ni ?? 0;                         // how many slots and tanks are recipe inputs
    this.nf = d.nf ?? 0;
    this.types = new Array(this.n).fill("");     // last known item per slot
    this.counts = new Array(this.n).fill(0);
    this.locks = {};                             // slot -> item id locked by a player ("" = kept empty)
    this.caps = {};                              // slot -> reduced capacity
    this.recipeLocks = {};                       // slot -> item id reserved by the running recipe
    this.fluids = d.fl.map((_, i) => ({ f: "", a: 0, h: this, i }));   // tanks know their owner, so lists may span several blocks
    this.fluidLocks = {};
    this.fluidRecipeLocks = {};
    this.viewers = new Map();                    // players with the container open
    this.home = undefined;                       // the container of the block, while the items lie in that of the screen (ui/host.js)
    this.screen = undefined;                     // ui/screen.js, while somebody looks at it
    this.changes = 0;
    this.panel = false;                          // data of versions before 1.13.0: the slots behind the own ones hold pictures and copies of modules
    this.settled = false;                        // the slots were read once: whatever turns up later came from outside
    this.waiting = 0;                            // how many slots behind the own ones hold items another add-on pushed in
    this.nextTidy = 0;
    this.waited = "";                            // what the last try to move them in saw
    this.eu = 0;
    this.active = false;
    this.idleTicks = 0;
    this.casing = 0;                             // cable tier of the hull, or the hatch casing index
    this.upgrade = null;                         // [item id, count]
    this.redstone = 0;                           // 0 no module, 1 runs on a high signal, 2 runs on a low signal
    this.power = 0;
    this.overdrive = 0;
    this.cont = undefined;
    this.vault = undefined;                      // vault.js, while a bus of another add-on is attached; what it held before the container was there
    this.nextSide = 0;
    this.boxed = block.typeId.endsWith(BOXED);   // the items lie in an entity, while pipes of Pipez are joined: compat/pipez.js
    this.crate = undefined;
    this.labels = "";
    this.apart = 0;                              // how often in a row no pipe was there any more
    this.slots = [];
    this.facing = 2;
    this.out = 2;
    this.autoItems = false;
    this.autoFluids = false;
    this.buildEnergySides();
  }

  // -------------------------------------------------------------- life cycle
  rebind() {
    if (this.home?.isValid) return;              // the container of the screen may be gone already; host.js brings the items back
    if (!this.cont?.isValid) {
      this.home = undefined;
      const late = this.bind();
      if (!this.cont) return;
      // display items a crash or a server stop left behind. Without a screen the slots behind the machine's own hold what other add-ons pushed in
      if (this.cont.emptySlotsCount !== this.cont.size) for (let i = 0; i < this.cont.size; i++) {
        const s = this.cont.getItem(i);
        if (s && ((this.panel && i >= this.n) || isShown(s))) this.cont.setItem(i, undefined);
      }
      if (this.panel) { this.panel = false; this.dirty = true; }
      if (this.vault) this.cont = this.vault = new Vault(this, this.cont, this.vault.held);
      this.use(this.cont);
      if (late) this.readAnew();
    }
  }
  /** Finds the container. -> true when it is an entity: that may come later than the block */
  bind() {
    this.boxed = this.block.typeId.endsWith(BOXED);
    if (!this.boxed) { this.cont = this.block.getComponent("minecraft:inventory")?.container; return false; }
    this.crate = this.crate?.isValid ? this.crate : crateOf(this);
    this.cont = this.crate && crateBox(this.crate);
    this.labels = "";
    return true;
  }
  /** What lies in the slots is the machine's own. */
  readAnew() { this.settled = false; this.scan(); this.settled = true; this.contentsChanged(); }
  /** With an entity instead of the container of the block, or back. */
  setBoxed(on) {
    if (on === this.boxed || this.home || this.viewers.size || !this.cont?.isValid) return;
    this.guard(false);
    const { cont } = this, items = [];
    for (let i = 0; i < cont.size; i++) { const s = cont.getItem(i); if (s) { items.push([i, s]); cont.setItem(i, undefined); } }
    dropCrate(this);
    standIn(this, on ? this.id + BOXED : this.id);
    if (on) this.crate = crateOf(this, true);
    this.bind();
    let k = this.n;
    for (const [i, s] of items) {
      const to = i < this.n ? i : k++;
      if (to < this.cont.size) this.cont.setItem(to, s); else spawn(this.dim, s, this.pos);
    }
    this.use(this.cont);
    this.waited = "";
    this.readAnew();
    if (on) this.label();
  }
  /** Pipes put items into a few slots behind the own ones, from where they move in. What the machine never takes, they may fetch again. */
  label() {
    keepArms(this, this.crate);
    const box = this.home ?? this.cont, ins = [], outs = [];
    let takes = 0;
    for (let i = 0; i < this.n; i++) { if (this.flagsOf(i) & PIPE_OUT) outs.push(i); if (this.flagsOf(i) & PIPE_IN) takes++; }
    for (let k = this.n; k < box.size; k++) {
      if (k < this.n + Math.max(2, takes)) ins.push(k);
      const s = box.getItem(k);
      if (s && !this.wants(s.typeId)) outs.push(k);
    }
    const now = `${ins}|${outs}`;
    if (now !== this.labels) labelCrate(this.crate, ins, outs);
    this.labels = now;
  }
  wants(id) { for (let i = 0; i < this.n; i++) if (this.welcome(i, id)) return true; return false; }
  /** What stands beside the machine decides where its items lie. */
  lookAround(t) {
    const bus = touched(this, t < this.wary), p = pipesAround(this), box = !!this.d.pz && !bus && p.joined;
    this.apart = box ? 0 : this.apart + 1;
    if (box !== this.boxed && (box || bus || this.apart > 2)) this.setBoxed(box);
    this.guard(!this.boxed && (bus || p.takes));
  }
  /** Whether what lies in the input slots is out of reach for buses, see vault.js. */
  guard(on) {
    if (on === !!this.vault) return;
    const at = this.home ? "home" : "cont", c = this[at];
    if (!c?.isValid) return;
    if (on) {
      this[at] = this.vault = new Vault(this, c);
      this.vault.gather();
    } else { this[at] = this.vault.empty(); this.vault = undefined; }
    if (at === "cont") this.use(this[at]);
    this.dirty = true;
  }
  use(cont) {
    this.cont = cont;
    this.slots = Array.from({ length: this.n }, (_, i) => cont.getSlot(i));
    this.handlers = undefined;
  }
  /** While somebody has the screen open the items are in its container and nowhere else, so nothing can be there twice. */
  lodge(box) {
    const { cont } = this;
    for (let i = 0; i < this.n; i++) { const s = cont.getItem(i); if (s) { box.setItem(i, s); cont.setItem(i, undefined); } }
    this.use(box);
    this.home = cont;
  }
  /** Back into the block. items: what was there, if the container of the screen is lost. */
  goHome(items) {
    const { cont, home } = this;
    if (!home) return;
    this.home = undefined;
    const pushed = [];                           // what other add-ons have put into the block meanwhile
    if (home.emptySlotsCount !== home.size) for (let i = 0; i < home.size; i++) { const s = home.getItem(i); if (s) { home.setItem(i, undefined); if (!isShown(s)) pushed.push(s); } }
    for (let i = 0; i < this.n; i++) {
      const s = items ? items[i] : cont.getItem(i);
      if (s && !isShown(s)) home.setItem(i, s);
      if (s && !items) cont.setItem(i, undefined);
    }
    this.use(home);
    pushed.forEach((s, k) => { if (this.n + k < home.size) home.setItem(this.n + k, s); else spawn(this.dim, s, this.pos); });
    this.waited = "";
  }
  /** An item from a screen that was open when the server stopped. */
  takeBack(i, s) {
    this.rebind();
    if (i >= this.n || !this.cont?.isValid || this.cont.getItem(i)) return false;
    this.cont.setItem(i, s);
    this.types[i] = s.typeId;
    this.counts[i] = s.amount;
    this.changes++;
    return true;
  }
  /** Pipes of other add-ons go on filling the block while the screen is open. */
  gather() {
    const { home } = this;
    if (!home?.isValid || home.emptySlotsCount === home.size) return;
    const into = this.n && { c: this.screen?.ghosts ? this.screen.transport : this.cont, cap: (i, max) => this.capOf(i, max), done() {}, ins: (id) => this.types.map((_, i) => i).filter((i) => this.welcome(i, id)) };
    for (let k = 0; k < home.size; k++) {
      const s = home.getItem(k), moved = s && into ? insert(into, s, s.amount) : 0;
      if (!moved) continue;
      if (moved < s.amount) { s.amount -= moved; home.setItem(k, s); } else home.setItem(k, undefined);
      this.contentsChanged();
    }
  }
  activated() {
    this.readStates();
    if (this.d.rs) this.power = (this.d.cmp ? powerAround(this) : this.block.getRedstonePower()) ?? 0;
    if (this.n) this.scan();
    this.settled = true;
  }
  readStates() {
    const p = this.block.permutation, d = this.d;
    if (d.face) this.facing = FACING.indexOf(p.getState("minecraft:cardinal_direction"));
    if (d.out) this.out = relToAbs(p.getState("mi:output"), this.facing);
    if (d.xi) this.autoItems = p.getState("mi:item_auto");
    if (d.xf) this.autoFluids = p.getState("mi:fluid_auto");
    if (d.act) this.active = p.getState("mi:active");
    if (d.cas || d.hc) {
      const c = p.getState("mi:casing");
      if (c !== this.casing) this.setState("mi:casing", this.casing);
    }
  }
  setState(name, value) {
    const p = this.block.permutation;
    if (p.getState(name) !== value) { this.block.setPermutation(p.withState(name, value)); this.beat = clock.t; }
  }
  serialize() {
    const o = {};
    if (this.eu) o.e = this.eu;
    if (this.fluids.some((x) => x.f)) o.f = this.fluids.map((x) => (x.f ? [short(x.f), x.a] : 0));
    if (this.casing) o.c = this.casing;
    if (this.upgrade) o.u = [short(this.upgrade[0]), this.upgrade[1]];
    if (this.redstone) o.r = this.redstone;
    if (this.overdrive) o.o = 1;
    if (this.owner) o.own = this.owner;
    const map = (m, key) => { const e = Object.entries(m); if (e.length) o[key] = Object.fromEntries(e.map(([k, v]) => [k, typeof v === "string" ? short(v) : v])); };
    if (this.vault && Object.keys(this.vault.held).length) o.v = Vault.save(this.vault.held);
    map(this.locks, "l"); map(this.fluidLocks, "k"); map(this.caps, "m"); map(this.recipeLocks, "rl"); map(this.fluidRecipeLocks, "rk");
    return o;
  }
  deserialize(o) {
    this.eu = o.e ?? 0;
    o.f?.forEach((x, i) => { if (x && this.fluids[i] && FLUIDS[full(x[0])]) { this.fluids[i].f = full(x[0]); this.fluids[i].a = x[1]; } });
    this.casing = o.c ?? 0;
    this.upgrade = o.u ? [full(o.u[0]), o.u[1]] : null;
    this.redstone = o.r ?? 0;
    this.overdrive = o.o ?? 0;
    this.owner = o.own;
    this.panel = !!o.s;
    if (o.v) this.vault = { held: Vault.load(o.v) };
    const map = (m) => Object.fromEntries(Object.entries(m ?? {}).map(([k, v]) => [k, typeof v === "string" ? full(v) : v]));
    this.locks = map(o.l); this.fluidLocks = map(o.k); this.caps = map(o.m); this.recipeLocks = map(o.rl); this.fluidRecipeLocks = map(o.rk);
  }
  removed() {
    // the engine drops the container contents itself; modules and hulls live in script data (MachineBlockEntity.dropExtra),
    // except while the screen is open: then its container holds everything, and nobody else drops that
    if (this.boxed) {
      const c = this.crate?.isValid && crateBox(this.crate);
      for (let i = 0; c && i < c.size; i++) { const s = c.getItem(i); if (s) { c.setItem(i, undefined); spawn(this.dim, s, this.pos); } }
      dropCrate(this);
    }
    if (this.home) {
      for (let i = 0; i < this.n + (this.screen?.mod.length ?? 0); i++) { const s = this.cont.isValid && this.cont.getItem(i); if (s) { this.cont.setItem(i, undefined); if (!isShown(s)) spawn(this.dim, s, this.pos); } }
      this.home = undefined;
      return;
    }
    if (this.vault instanceof Vault) this.vault.scatter();
    for (const [id, n, low] of this.modules()) if (low) for (const s of moduleStack(id, n, true)) spawn(this.dim, s, this.pos); else drop(this.dim, id, n, this.pos);
  }
  modules() {
    const l = [];
    if (this.d.cas && this.casing) l.push([TIERS[this.casing].hull, 1]);
    if (this.upgrade) l.push(this.upgrade);
    if (this.redstone) l.push([NS + "redstone_control_module", 1, this.redstone === 2]);
    if (this.overdrive) l.push([NS + "overdrive_module", 1]);
    return l;
  }

  // -------------------------------------------------------------- items
  save() { flush(this); }
  playerLock(i) { return this.locks[i]; }
  recipeLock(i) { return this.recipeLocks[i]; }
  reserve(i, id) { this.recipeLocks[i] = id; this.dirty = true; }
  playerFluidLock(i) { return this.fluidLocks[i]; }
  reserveTank(i, f) { this.fluidRecipeLocks[i] = f; this.dirty = true; }
  clearReserved() { this.recipeLocks = {}; this.fluidRecipeLocks = {}; this.dirty = true; }
  flagsOf(i) { return this.d.it[i][0]; }
  lockOf(i) { return this.recipeLocks[i] ?? this.locks[i] ?? this.d.it[i][2]; }
  allows(i, id) { const l = this.lockOf(i); return l === undefined || l === id; }
  capOf(i, max) { return Math.min(max, this.caps[i] ?? 64, this.d.it[i][1] || 64); }

  /** Reads the container. While a player has it open, items that break the slot rules are handed back. */
  scan() {
    let changed = false;
    if (this.n && (!this.slots.length || (this.boxed && !this.cont?.isValid))) return false;      // the entity with the items is not there yet
    if (this.vault && !this.home) this.vault.gather();
    const guard = this.viewers.size > 0;
    const editing = guard && this.screen?.lock;  // ui/screen.js watches these slots then
    if (guard && this.screen) this.screen.arrivals();
    for (let i = 0; i < this.n; i++) {
      if (editing && this.flagsOf(i) & P_LOCK) continue;
      const s = this.slots[i];
      let id = "", n = 0;
      if (s.hasItem() && !(this.screen && this.screen.isGhost(i))) { id = s.typeId; n = s.amount; }
      if (id === this.types[i] && n === this.counts[i]) continue;
      if (guard && id) n = this.enforce(i, id, n);
      else if (id && this.settled && !this.screen) n = this.redirect(i, id, n);
      if (!n) id = "";
      if (id !== this.types[i] || n !== this.counts[i]) {
        this.types[i] = id;
        this.counts[i] = n;
        changed = true;
      }
    }
    if (changed) this.changes++;
    if (clock.t >= this.nextTidy && !guard && !this.screen && this.cont?.isValid) { this.nextTidy = clock.t + 8; if (this.cont.size > this.n) this.tidy(); }
    return changed;
  }
  /** Whether an item may be put into slot i from outside. */
  welcome(i, id) { return !!(this.flagsOf(i) & (P_IN | PIPE_IN)) && this.allows(i, id) && this.acceptsItem(i, id); }
  /** Pipes of other add-ons take the machine for a chest and fill any slot. What does not belong there goes on to the waiting slots. Returns what stays. */
  redirect(i, id, n) {
    const before = this.types[i] === id ? this.counts[i] : 0;
    if (n <= before || this.welcome(i, id)) return n;
    const s = this.cont.getItem(i), more = n - before;
    s.amount = more;
    let left = more;
    for (let k = this.n; k < this.cont.size && left; k++) if (!this.cont.getSlot(k).hasItem()) { this.cont.setItem(k, s); left = 0; }
    if (left) spawn(this.dim, s, this.pos);
    if (before) this.slots[i].amount = before;
    else this.cont.setItem(i, undefined);
    return before;
  }
  /** Items in the waiting slots move in as soon as there is room. Until then they keep those slots busy, so the other pipe stops by itself. */
  tidy() {
    let used = this.cont.size - this.cont.emptySlotsCount - this.counts.reduce((k, c) => k + (c ? 1 : 0), 0);
    this.waiting = Math.max(0, used);
    if (this.waiting) for (let k = this.n; k < this.cont.size; k++) { const s = this.cont.getSlot(k); if (s.hasItem()) used += s.amount * 100; }
    if (!this.waiting || this.waited === `${this.changes} ${used}`) return;
    let into;
    for (let k = this.n; k < this.cont.size; k++) {
      const s = this.cont.getItem(k);
      if (!s) continue;
      if (isShown(s)) { this.cont.setItem(k, undefined); continue; }
      into ??= this.n && { c: this.cont, cap: (i, max) => this.capOf(i, max), done() {}, ins: (id) => this.types.map((_, i) => i).filter((i) => this.welcome(i, id)) };
      const moved = into ? insert(into, s, s.amount) : 0;
      if (!moved) continue;
      if (moved < s.amount) { s.amount -= moved; this.cont.setItem(k, s); } else this.cont.setItem(k, undefined);
      this.changes++;
    }
    for (let i = 0; i < this.n; i++) { const s = this.slots[i], has = s.hasItem(); this.types[i] = has ? s.typeId : ""; this.counts[i] = has ? s.amount : 0; }
    this.waited = `${this.changes} ${used}`;
  }
  /** What other add-ons left behind the own slots is on no screen, so it goes to the player who opens the machine. */
  handOver(player) {
    if (this.home || !this.cont?.isValid || this.cont.emptySlotsCount === this.cont.size) return;
    for (let k = this.n; k < this.cont.size; k++) {
      const s = this.cont.getItem(k);
      if (!s) continue;
      this.cont.setItem(k, undefined);
      if (isShown(s)) continue;
      if (this.boxed && this.wants(s.typeId)) { this.cont.setItem(k, s); continue; }
      try { give(player, s); } catch { spawn(this.dim, s, this.pos); }
    }
    this.waited = "";
  }
  enforce(i, id, n) {
    const before = this.types[i] === id ? this.counts[i] : 0;
    let allowed = n;
    if (!(this.flagsOf(i) & P_IN)) allowed = Math.min(n, before);
    else if (!this.allows(i, id) || !this.acceptsItem(i, id)) allowed = 0;
    else allowed = Math.min(n, Math.max(before, this.capOf(i, maxStack(id))));
    if (allowed >= n) return n;
    const back = this.cont.getItem(i);
    back.amount = n - allowed;
    if (allowed) this.slots[i].amount = allowed;
    else this.cont.setItem(i, undefined);
    const player = this.screen?.whose(id) ?? this.viewers.values().next().value;
    try { give(player, back); } catch { spawn(this.dim, back, this.pos); }
    return allowed;
  }
  acceptsItem(_slot, _id) { return true; }

  setSlot(i, id, n) {
    if (n <= 0) { if (this.counts[i]) this.cont.setItem(i, undefined); id = ""; n = 0; }
    else if (this.types[i] === id && this.counts[i]) this.slots[i].amount = n;
    else this.cont.setItem(i, new ItemStack(id, n));
    this.types[i] = id;
    this.counts[i] = n;
    this.changes++;
  }

  /** Items that still use an aux value on Bedrock (coloured beds): the API cannot create them, the replaceitem command can. */
  setSlotWithData(i, id, n, data) {
    if (this.counts[i]) { this.setSlot(i, id, n); return; }
    if (this.boxed && !this.home) this.crate.runCommand(`replaceitem entity @s slot.inventory ${i} ${id} ${n} ${data}`);
    else if (this.home) this.lodging.runCommand(`replaceitem entity @s slot.inventory ${i} ${id} ${n} ${data}`);
    else this.dim.runCommand(`replaceitem block ${this.x} ${this.y} ${this.z} slot.container ${i} ${id} ${n} ${data}`);
    const s = this.slots[i];
    if (!s.hasItem()) { this.setSlot(i, id, n); return; }
    this.types[i] = s.typeId;
    this.counts[i] = s.amount;
    this.changes++;
  }

  itemHandler() {
    if (!this.n || !this.cont?.isValid) return null;
    const h = (this.handlers ??= {
      c: this.cont,
      ins: (id) => { const l = []; for (let i = 0; i < this.n; i++) if (this.flagsOf(i) & PIPE_IN && this.allows(i, id) && this.acceptsItem(i, id)) l.push(i); return l; },
      ext: () => { const l = []; for (let i = 0; i < this.n; i++) if (this.flagsOf(i) & PIPE_OUT) l.push(i); return l; },
      cap: (i, max) => this.capOf(i, max),
      done: () => this.contentsChanged(),
    });
    return this.screen?.ghosts ? { ...h, c: this.screen.transport } : h;      // items the screen only shows are not there for pipes
  }
  /** Pipes or hoppers changed the container: take it as the new truth. */
  contentsChanged() {
    const v = this.viewers;
    this.viewers = new Map();
    this.scan();
    this.viewers = v;
  }

  // -------------------------------------------------------------- fluids
  fluidFlags(i) { return this.d.fl[i][0]; }
  tankCap(i) { return this.d.fl[i][1]; }
  fluidLockOf(i) { return this.fluidRecipeLocks[i] ?? this.fluidLocks[i] ?? this.d.fl[i][2]; }

  fillTanks(fluid, max, simulate, slots) { return fillList(slots.map((i) => this.fluids[i]), fluid, max, simulate); }
  drainTanks(fluid, max, simulate, slots) { return drainList(slots.map((i) => this.fluids[i]), fluid, max, simulate); }
  fluidChanged() { this.dirty = true; this.changes++; }
  tanksWith(flag) {
    this.tankLists ??= {};
    return (this.tankLists[flag] ??= this.d.fl.map((_, i) => i).filter((i) => this.fluidFlags(i) & flag));
  }
  fluidHandler() {
    if (!this.fluids.length) return null;
    return (this.fluidSide ??= {
      fill: (f, max, sim) => this.fillTanks(f, max, sim, this.tanksWith(PIPE_IN)),
      drain: (f, max, sim) => this.drainTanks(f, max, sim, this.tanksWith(PIPE_OUT)),
      peek: () => { for (const i of this.tanksWith(PIPE_OUT)) if (this.fluids[i].a > 0) return this.fluids[i].f; return ""; },
    });
  }

  // -------------------------------------------------------------- energy
  capacity() { return this.d.cas ? TIERS[this.casing].eu * 100 : this.d.eu ?? 0; }
  addEu(max, simulate) {
    const k = Math.max(0, Math.min(max, this.capacity() - this.eu));
    if (k && !simulate) { this.eu += k; this.stale = true; }
    return k;
  }
  useEu(max, simulate) {
    const k = Math.min(max, this.eu);
    if (k && !simulate) { this.eu -= k; this.stale = true; }
    return k;
  }
  running() { return this.redstone === 0 || (this.redstone === 2) !== this.power > 0; }
  buildEnergySides() {
    this.input = { can: (t) => this.acceptsTier(t), ins: true, ext: false, receive: (m, s) => this.addEu(m, s), extract: () => 0 };
    this.output = { can: (t) => this.givesTier(t), ins: false, ext: true, receive: () => 0, extract: (m, s) => this.useEu(m, s) };
  }
  acceptsTier(t) { return this.d.cas ? t === this.casing : false; }
  givesTier() { return false; }
  /** Whether any side takes energy in. */
  get takesEu() { const d = this.d; return !!d.cas || d.k === "storage_unit" || d.k === "transformer" || (d.k === "energy_hatch" && d.in === 1); }
  energyHandler() { return this.d.cas ? this.input : null; }
  /** EnergyHelper.autoOutput */
  pushEnergy(side, tier) {
    if (!this.eu || !this.givesTier(tier)) return;
    const h = energyHandler(this, side);
    if (!h || !h.ins || !h.can(tier)) return;
    const moved = h.receive(this.eu, false);
    if (moved) this.useEu(moved, false);
  }

  // -------------------------------------------------------------- automation
  autoTransfer(t) {
    if ((t + this.phase) % RECHECK) return;
    if (this.autoItems) this.transferItems(this.d.in === 1);
    if (this.autoFluids) this.transferFluids(this.d.in === 1);
    if (this.n && (t + this.phase) % 8 === 0) this.hoppers();
  }
  transferItems(pull) {
    const mine = this.itemHandler(), other = itemHandler(this, this.out);
    if (!mine || !other) return;
    if (pull) { if (!other.sink) moveItems(other, mine, Infinity); }
    else if (this.counts.some((n, i) => n && this.flagsOf(i) & PIPE_OUT)) moveItems(mine, other, Infinity);
  }
  transferFluids(pull) {
    const other = fluidHandler(this, this.out), mine = this.fluidHandler();
    if (!other || !mine) return;
    const [from, to] = pull ? [other, mine] : [mine, other];
    // each different fluid once, as TransferHelper does per tank
    if (from === mine) {
      for (const i of this.tanksWith(PIPE_OUT)) {
        const t = this.fluids[i];
        if (!t.a) continue;
        const f = t.f, n = to.fill(f, t.a, false);
        if (n) from.drain(f, n, false);
      }
    } else {
      const f = from.peek();
      if (!f) return;
      const n = to.fill(f, from.drain(f, Number.MAX_SAFE_INTEGER, true), false);
      if (n) from.drain(f, n, false);
    }
  }
  /** Vanilla hoppers ignore custom containers, so the machine does their work: one item every 8 ticks. */
  hoppers(only) { hoppersAt(this, only); }

  setActive(on) {
    if (on) { this.idleTicks = 0; if (!this.active) { this.active = true; this.setState("mi:active", true); } }
    else if (this.active && ++this.idleTicks >= 5) { this.active = false; this.setState("mi:active", false); }
  }

  tick(t) {
    if (this.boxed) {
      if (this.home) { if (!this.home.isValid) this.home = crateBox(this.crate = crateOf(this, true)); }      // somebody has killed the entity
      else if (!this.cont?.isValid) { this.rebind(); if (!this.cont?.isValid) return; }
      if ((t + this.phase) % 8 === 0) this.label();
    }
    if (this.n && this.viewers.size && t % 2 === 0) this.scan();
    if (this.n && (here.ae2 || here.pipez || this.vault || this.boxed) && t >= this.nextSide) { this.nextSide = t + 20; this.lookAround(t); }
    if (this.takesEu) drawEnergy(this, t, neighbour);
    this.work(t);
    this.autoTransfer(t);
  }
  work() {}
  progress() { return undefined; }

  // -------------------------------------------------------------- orientation
  setOutput(dir) {
    if (!this.d.out) return false;
    this.out = dir;
    this.setState("mi:output", absToRel(dir, this.facing));
    this.orientationChanged();
    return true;
  }
  setFacing(dir) {
    if (!this.d.face || dir < 2) return false;
    this.facing = dir;
    let p = this.block.permutation.withState("minecraft:cardinal_direction", FACING[dir]);
    if (this.d.out) p = p.withState("mi:output", absToRel(this.out, dir));   // the output side stays where it is
    this.block.setPermutation(p);
    this.beat = clock.t;
    this.orientationChanged();
    return true;
  }
  setAuto(items, on) {
    if (items) { this.autoItems = on; this.setState("mi:item_auto", on); }
    else { this.autoFluids = on; this.setState("mi:fluid_auto", on); }
  }
  orientationChanged() {
    this.forgetNeighbours();
    for (let d = 0; d < 6; d++) neighbour(this, d)?.inst?.neighbourChanged?.();
  }
  neighbourChanged() { this.forgetNeighbours(); }

  // -------------------------------------------------------------- modules
  /** What using this item on the machine would do, or undefined. Must not change anything. */
  moduleFor(id) {
    const d = this.d;
    if (d.rs && id === NS + "redstone_control_module" && !this.redstone) return "redstone";
    if (d.cas) { const t = id === NS + "basic_machine_hull" ? -1 : TIERS.findIndex((x) => x.hull === id); if (t > 0 && t !== this.casing) return "casing"; }
    if (d.up) {
      if (UPGRADES[id] && (!this.upgrade || (this.upgrade[0] === id && this.upgrade[1] < 64))) return "upgrade";
    }
    if (d.od && id === NS + "overdrive_module" && !this.overdrive) return "overdrive";
    return undefined;
  }
  /** Installs a module. Returns how many items were used. */
  install(kind, id, held) {
    let used = 1;
    if (kind === "redstone") this.redstone = 1;
    else if (kind === "overdrive") this.overdrive = 1;
    else if (kind === "upgrade") {
      const have = this.upgrade?.[1] ?? 0;
      used = Math.min(held, 64 - have);
      this.upgrade = [id, have + used];
    } else if (kind === "casing") {
      if (this.casing) drop(this.dim, TIERS[this.casing].hull, 1, this.pos);
      this.setCasing(TIERS.findIndex((x) => x.hull === id));
    }
    this.dirty = true;
    flush(this);
    return used;
  }
  setCasing(tier) {
    this.casing = tier;
    this.eu = Math.min(this.eu, this.capacity());
    this.setState("mi:casing", tier);
    this.orientationChanged();                   // cables of the old tier let go
  }
  /** Takes a module out and returns [item id, count]. */
  uninstall(kind) {
    let r;
    if (kind === "redstone" && this.redstone) { r = [NS + "redstone_control_module", 1]; this.redstone = 0; }
    else if (kind === "overdrive" && this.overdrive) { r = [NS + "overdrive_module", 1]; this.overdrive = 0; }
    else if (kind === "upgrade" && this.upgrade) { r = this.upgrade; this.upgrade = null; }
    else if (kind === "casing" && this.casing) { r = [TIERS[this.casing].hull, 1]; this.setCasing(0); }
    if (r) { this.dirty = true; flush(this); }
    return r;
  }
  // -------------------------------------------------------------- locks set by players
  lockItem(i, id) {
    if (!(this.flagsOf(i) & P_LOCK)) return false;
    if (id === undefined) delete this.locks[i];
    else if (this.counts[i] && this.types[i] !== id) return false;
    else this.locks[i] = id;
    this.changes++;
    this.dirty = true;
    return true;
  }
  lockFluid(i, id) {
    if (!(this.fluidFlags(i) & P_LOCK)) return false;
    if (id === undefined) delete this.fluidLocks[i];
    else if (this.fluids[i].a && this.fluids[i].f !== id) return false;
    else this.fluidLocks[i] = id;
    this.changes++;
    this.dirty = true;
    return true;
  }
  setCap(i, n) {
    if (n >= 64) delete this.caps[i];
    else this.caps[i] = Math.max(0, n);
    this.changes++;
    this.dirty = true;
  }
}

// ---------------------------------------------------------------- lists of tanks
/** MIStorage.insert with one slot per fluid. */
export function fillList(list, fluid, max, simulate) {
  let left = max, contains = false, touched;
  for (let iter = 0; iter < 2 && left > 0; iter++) {
    for (const t of list) {
      const lock = t.h.fluidLockOf(t.i);
      let can;
      if (t.a === 0 && lock === undefined) can = iter === 1 && !contains;
      else if (t.a === 0) can = lock === fluid;
      else can = t.f === fluid;
      if (can && (iter === 0 || t.a === 0 || !contains)) {
        const k = Math.min(left, t.h.tankCap(t.i) - t.a);
        if (k > 0) {
          if (!simulate) { t.f = fluid; t.a += k; if (touched !== t.h) (touched = t.h).fluidChanged(); }
          left -= k;
          if (iter === 1) contains = true;
        }
      }
      if (t.a > 0 && t.f === fluid) contains = true;
    }
  }
  return max - left;
}
export function drainList(list, fluid, max, simulate) {
  let left = max, touched;
  for (const t of list) {
    if (!(t.a > 0) || t.f !== fluid) continue;
    const k = Math.min(left, t.a);
    if (!simulate) { t.a -= k; if (!t.a) t.f = ""; if (touched !== t.h) (touched = t.h).fluidChanged(); }
    left -= k;
    if (!left) break;
  }
  return max - left;
}
