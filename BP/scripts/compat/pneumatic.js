// Works together with the PneumaticCraft add-on when it is in the same world.
// Energy needs nothing of its own: its compressors and generators have the scores of energy.js. Items lie in an entity in the block, which
// this file finds or, before the first item, places: the add-on takes over one that is there. Liquids exist only inside its scripts, but its
// tanks, liquid compressors and lamps have a slot where buckets are emptied and filled. A pipe uses that slot with buckets of its own.
import { ItemStack, system, world } from "@minecraft/server";
import { OPP } from "../core/util.js";
import { clock } from "../core/world.js";
import { storeOf } from "./energy.js";
import { here } from "./join.js";
import { BUCKETS, POWER, SLOTS, TWINS } from "../data/pneumatic.js";

const VAULT = "pneumaticcraft:machine_inventory", EMPTY = "minecraft:bucket", REST = "mi:pipe";
const MARK = "§r§8Modern Industrialization";               // on the buckets pipes work with; nobody can keep one
const BUCKET_MB = 1000, PAGE = 54;
const FLUID_OF = { "minecraft:water_bucket": "minecraft:water", "minecraft:lava_bucket": "minecraft:lava", ...BUCKETS };
const BUCKET_OF = Object.fromEntries(Object.entries(FLUID_OF).map(([b, f]) => [f, b]));
const power = new Set(POWER);

// ------------------------------------------------------------------ the entity with the items
const vaultsAt = ({ dimension, x, y, z }) => dimension.getEntities({ type: VAULT, location: { x: x + 0.5, y: y + 0.25, z: z + 0.5 }, maxDistance: 0.3 });
const containerOf = (e) => e.getComponent("minecraft:inventory").container;
/** The items of one block: a container over one entity, or over two for the smart chest. */
class Vault {
  constructor(block) { this.block = block; this.all = []; this.until = 0; }
  look() {
    if (this.all.length && this.all.every((c) => c.isValid) && clock.t < this.until) return this.all;
    this.until = clock.t + 20;
    this.entities = vaultsAt(this.block);
    return (this.all = this.entities.map(containerOf));
  }
  /** Before the first item there is none; the machine adopts what stands in its block. */
  need() {
    if (this.look().length) return true;
    try { this.block.dimension.spawnEntity(VAULT, { x: this.block.x + 0.5, y: this.block.y + 0.25, z: this.block.z + 0.5 }); } catch { return false; }
    this.until = 0;
    return this.look().length > 0;
  }
  get isValid() { return this.block.isValid; }
  getSlot(i) { return this.all[Math.floor(i / PAGE)].getSlot(i % PAGE); }
  getItem(i) { return this.all[Math.floor(i / PAGE)].getItem(i % PAGE); }
  setItem(i, s) { this.all[Math.floor(i / PAGE)].setItem(i % PAGE, s); }
}

// ------------------------------------------------------------------ items
const parsed = new Map();
function slotsOf(id) {
  let s = parsed.get(id);
  if (s === undefined) {
    const d = SLOTS[id];
    parsed.set(id, (s = d ? { ...d, in: d.in.map(([l, ids, cap]) => ({ l, ids: ids && new Set(ids), cap: cap ?? 64 })), no: new Set(d.no) } : null));
  }
  return s;
}
const marked = (s) => s?.getLore()[0] === MARK;
/** How far a circuit board is: the add-on writes it in the lore. */
const progress = (stack, key) => stack.getRawLore().some((l) => typeof l !== "string" && l?.translate?.endsWith("uvLightBox." + key));
function itemsOf(io, vault, side) {
  const out = (side === 0 && io.down) || (side === 1 && io.up) || io.out;
  const twin = (id) => (TWINS[id] && io.in.some((g) => g.ids?.has(TWINS[id])) ? TWINS[id] : undefined);
  return {
    c: vault,
    done() {},
    cap: (slot, max) => Math.min(max, io.in.find((g) => g.l.includes(slot))?.cap ?? 64),
    as: (stack) => { const t = twin(stack.typeId); return t ? new ItemStack(t, stack.amount) : stack; },
    /** The light box takes blank boards only, the etching tank only those that have been in the light. */
    takes: (stack) => !io.pcb || progress(stack, "successChance") === (io.pcb === "successChance"),
    ins: (id) => {
      const k = twin(id) ?? id;
      if (io.no.has(k) || k.endsWith("shulker_box")) return [];
      const l = io.in.flatMap((g) => (!g.ids || g.ids.has(k) ? g.l : []));
      return l.length && vault.need() ? (l.length > PAGE ? l.filter((i) => i < vault.all.length * PAGE && (vault.all.length < 2 || i % PAGE < io.in[0].l.length - PAGE)) : l) : [];
    },
    ext: () => {
      const n = vault.look().length * PAGE;
      const l = out.length > PAGE ? Array.from({ length: n }, (_, i) => i) : out;
      return l.filter((i) => i < n && vault.getSlot(i).hasItem() && !(io.tank !== undefined && marked(vault.getItem(i))));
    },
  };
}

// ------------------------------------------------------------------ liquids
const lines = new Map();                                   // block -> Line
const nothing = () => ({ f: "", a: 0 });
/** What pipes bring to and take from one tank. Slot 0 is where the machine works on buckets, slot 1 is where it puts them. */
class Line {
  constructor(key, block, accepts) {
    this.key = key; this.vault = new Vault(block); this.accepts = accepts && new Set(accepts);
    this.in = nothing(); this.out = nothing(); this.read = undefined; this.used = clock.t; this.since = 0;
    this.owes = 0;                                         // our buckets the machine has not given back yet: 1 full ones emptied, 2 empty ones filled
  }
  /** What a bucket leaves over is kept with the entity. */
  ready(need) {
    this.used = clock.t;
    if (!(need ? this.vault.need() : this.vault.look().length)) return false;
    const e = this.vault.entities[0];
    if (this.read !== e.id) {
      this.read = e.id;
      try { const o = JSON.parse(e.getDynamicProperty(REST) ?? "{}"); this.in = o.i ?? nothing(); this.out = o.o ?? nothing(); } catch { /* start with nothing */ }
      const s = this.vault.getItem(0);
      if (marked(s)) this.owes = s.typeId === EMPTY ? 2 : 1;
      this.saved = JSON.stringify({ i: this.in, o: this.out });
    }
    this.settle();
    return true;
  }
  save() {
    const e = this.vault.entities?.[0], s = JSON.stringify({ i: this.in, o: this.out });
    if (!e?.isValid || this.read !== e.id || s === this.saved) return;
    e.setDynamicProperty(REST, s);
    this.saved = s;
  }
  put(id, owes) {
    const s = new ItemStack(id, 1);
    s.setLore([MARK]);
    this.vault.setItem(0, s);
    this.owes = owes;
    this.since = clock.t;
  }
  /** Takes back what the machine has done with our bucket. */
  settle() {
    if (!this.owes) return;
    const c = this.vault, now = c.getItem(0);
    if (marked(now)) return;
    const done = c.getItem(1), f = done && FLUID_OF[done.typeId];
    if (this.owes === 1 && done?.typeId === EMPTY) {
      if (done.amount > 1) { done.amount--; c.setItem(1, done); } else c.setItem(1, undefined);
    } else if (this.owes === 2 && f && (!this.out.a || this.out.f === f)) {
      c.setItem(1, undefined);
      this.out = { f, a: this.out.a + BUCKET_MB };
    } else if (this.owes === 2 && f) return;               // no room yet
    this.owes = 0;                                         // or a player took it
  }
  /** Whether slot 0 is free for a bucket of ours that comes back as `result`. */
  free(result) {
    const a = this.vault.getItem(0), b = this.vault.getItem(1);
    return (!a || (marked(a) && a.typeId === EMPTY)) && (!b || (result === EMPTY && b.typeId === EMPTY && b.amount < b.maxAmount));
  }
  push() { if (this.in.a >= BUCKET_MB && this.free(EMPTY)) { this.put(BUCKET_OF[this.in.f], 1); this.in = nothing(); } }
  fill(f, max, simulate) {
    if (!BUCKET_OF[f] || (this.accepts && !this.accepts.has(f)) || max <= 0 || !this.ready(true)) return 0;
    this.push();
    if (this.in.a && this.in.f !== f && this.in.a < BUCKET_MB) this.in = nothing();       // the pipe carries something else now
    if (this.in.a && this.in.f !== f) return 0;
    const n = Math.min(max, BUCKET_MB - this.in.a);
    if (!simulate && n > 0) { this.in = { f, a: this.in.a + n }; this.push(); }
    return n;
  }
  /** Asks the machine to fill a bucket, so that the next call finds something. */
  ask() {
    if (!this.ready(true)) return;
    if (this.out.a < BUCKET_MB && !this.owes && this.free("") && !this.vault.getItem(0)) this.put(EMPTY, 2);
  }
  peek() { this.ask(); return this.out.a ? this.out.f : ""; }
  drain(f, max, simulate) {
    if (max <= 0) return 0;
    this.ask();
    if (!this.out.a) {                                     // the tank is full and a bucket for it waits in the slot: hand that on
      const s = this.owes === 1 && clock.t - this.since > 8 ? this.vault.getItem(0) : undefined;
      if (marked(s) && FLUID_OF[s.typeId] === f) { this.vault.setItem(0, undefined); this.owes = 0; this.out = { f, a: BUCKET_MB }; }
    }
    if (!this.out.a || this.out.f !== f) return 0;
    const n = Math.min(max, this.out.a);
    if (!simulate) { this.out.a -= n; if (!this.out.a) this.out = nothing(); }
    return n;
  }
}
function lineAt(block, accepts) {
  const key = `${block.dimension.id}:${block.x},${block.y},${block.z}:${block.typeId}`;
  let l = lines.get(key);
  if (!l) lines.set(key, (l = new Line(key, block, accepts)));
  return l;
}

/** See machineAt in neighbours.js. */
export function pneumaticAt(block, d) {
  if (!here.pneumatic) return undefined;
  const io = slotsOf(block.typeId);
  if (power.has(block.typeId)) {
    for (const entity of block.dimension.getEntitiesAtBlockLocation(block.location)) {
      const energy = entity.typeId === "pneumaticcraft:energy_port" && storeOf(entity, block, OPP[d]);
      if (energy) return { entity, energy, items: null };
    }
    return { energy: null, items: null, wait: true };
  }
  if (!io) return undefined;
  const vault = new Vault(block);
  return { energy: null, items: itemsOf(io, vault, OPP[d]), fluids: io.tank !== undefined ? lineAt(block, io.tank) : null };
}

export function startPneumatic() {
  system.runInterval(() => {
    for (const [key, l] of lines) {
      try {
        if (l.owes && l.vault.look().length) l.settle();
        if (clock.t % 20 < 4 || clock.t - l.used > 40) l.save();
      } catch { l.used = 0; }                              // its chunk is gone
      if (clock.t - l.used > 200 && (!l.owes || clock.t - l.used > 1200)) lines.delete(key);
    }
  }, 4);
  // a bucket of a pipe that somebody took out of the machine
  world.afterEvents.playerInventoryItemChange.subscribe(({ player, itemStack, slot }) => {
    if (!itemStack || (itemStack.typeId !== EMPTY && !FLUID_OF[itemStack.typeId]) || !marked(itemStack)) return;
    try { player.getComponent("minecraft:inventory").container.setItem(slot, undefined); } catch { /* it is gone already */ }
  });
}
