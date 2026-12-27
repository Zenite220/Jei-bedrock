// The energy other add-ons can reach, BE. Add-ons cannot see each other's scripts, but they agree on scoreboards of the entity in a block:
//   be / beCap                                   and the tags pipez:in, pipez:out, pipez:both (if:generator, if:both)
//   energy * 10^energyExp / energyCap * 10^energyCapExp   on entities of the family dorios:energy_container
// Mekanism, PneumaticCraft and Pipez read or write one of the two or both. Inside this mod the unit is the EU of the Java recipes, 1 EU = 10 BE.
import { system, world } from "@minecraft/server";
import { NS, BE, DX, DY, DZ } from "../core/util.js";
import { clock, instAt } from "../core/world.js";
import { keepArms } from "./pipez.js";

const score = (name) => { try { return world.scoreboard.getObjective(name); } catch { return undefined; } };
const read = (objective, id) => { try { return objective?.getScore(id); } catch { return undefined; } };
const rests = new Map();                                   // entity id -> what is too little for its scoreboard: a large store counts in thousands or millions

/** The energy of an entity of another add-on. */
class Store {
  constructor(entity, gives, takes) { this.entity = entity; this.ext = gives; this.ins = takes; }
  can() { return true; }                                   // EnergyApi.WrappedExternalStorage: every cable tier
  /** -> {id, v: score, x: exponent, cap, en, ex} | undefined */
  state() {
    const id = this.entity.isValid && this.entity.scoreboardIdentity;
    if (!id) return undefined;
    const en = score("energy"), ex = score("energyExp"), cap = read(score("energyCap"), id);
    if (cap !== undefined && en && ex) return { id, en, ex, v: read(en, id) ?? 0, x: read(ex, id) ?? 0, cap: cap * 10 ** (read(score("energyCapExp"), id) ?? 0) };
    const be = score("be"), most = read(score("beCap"), id);
    return most === undefined || !be ? undefined : { id, en: be, v: read(be, id) ?? 0, x: 0, cap: most };
  }
  put(s, sum) {
    let e = s.x;
    if (s.ex) while (sum / 10 ** e > 1e9) e += 3;
    const v = Math.floor(sum / 10 ** e), left = Math.round(sum - v * 10 ** e), key = this.entity.id;
    if (v !== s.v || e !== s.x) s.en.setScore(s.id, v);
    if (e !== s.x) s.ex.setScore(s.id, e);
    if (left) rests.set(key, left); else rests.delete(key);
  }
  receive(max, simulate) {
    const s = this.ins && max > 0 && this.state();
    if (!s) return 0;
    const now = s.v * 10 ** s.x + (rests.get(this.entity.id) ?? 0), n = Math.floor(Math.min(max, (s.cap - now) / BE));
    if (n <= 0) return 0;
    if (!simulate) this.put(s, now + n * BE);
    return n;
  }
  extract(max, simulate) {
    const s = this.ext && max > 0 && this.state();
    if (!s) return 0;
    const now = s.v * 10 ** s.x + (rests.get(this.entity.id) ?? 0), n = Math.floor(Math.min(max, now / BE));
    if (n <= 0) return 0;
    if (!simulate) this.put(s, now - n * BE);
    return n;
  }
  draw(max) { return this.extract(max, false); }
}

const FACE = ["pd", "pu", "pn", "ps", "pw", "pe"];         // block states of Mekanism's energy cubes: none, in or out
/** The energy of the entity in a block; `d` is the side of the block that is asked. -> Store | null (keeps energy, but not for this side) | undefined (keeps none) */
export function storeOf(entity, block, d) {
  const id = entity.scoreboardIdentity;
  if (!id) return undefined;
  const f = entity.getComponent("minecraft:type_family"), family = (n) => !!f?.hasTypeFamily(n), tag = (n) => entity.hasTag(n);
  if (!family("dorios:energy_container") && read(score("beCap"), id) === undefined) return undefined;
  let gives, takes;
  if (block.typeId.endsWith("_energy_cube") && block.typeId.startsWith("mekanism:")) {
    const mode = block.permutation.getState("mekanism:" + FACE[d]);
    gives = mode === "out";
    takes = !gives;
  } else {
    // a battery could do both; without a side to tell them apart it only takes, or energy would run in circles
    const both = tag("if:both") || tag("pipez:both") || family("dorios:battery");
    gives = !both && (tag("if:generator") || tag("pipez:out") || family("dorios:generator") || family("mek_gen"));
    takes = !gives;
  }
  return new Store(entity, gives, takes);
}

// ------------------------------------------------------------------ cables of other add-ons
// What they hold only exists inside their add-on. But they draw from and fill any entity of another add-on that stands in a block next to them
// and has the scores be and beCap. So a block of this mod beside one gets such an entity: out if the block feeds the cable, in if it wants energy.
const LINK = NS + "energy_link", MAX_SCORE = 2147483647, STEP = 10;
const RATES = { "mekanism:basic_universal_cable": 20000, "mekanism:advanced_universal_cable": 80000, "mekanism:elite_universal_cable": 320000, "mekanism:ultimate_universal_cable": 1280000,
  "pipez:energy_pipe": 80000, "pipez:universal_pipe": 80000 };
export const cableRate = (id) => RATES[id];
const objective = (name) => score(name) ?? world.scoreboard.addObjective(name, name);
const linksAt = (dim, { x, y, z }) => dim.getEntities({ type: LINK, location: { x: x + 0.5, y, z: z + 0.5 }, maxDistance: 0.4 });
const stored = (e) => read(objective("be"), e) ?? 0;
/** The entity in the block of `inst`. A new one waits a little: after loading a world an old one may still be on its way. */
function linkOf(inst, role) {
  let e = inst.feeder?.isValid ? inst.feeder : undefined;
  if (!e) {
    const [first, ...more] = linksAt(inst.dim, inst);
    for (const o of more) { objective("be").setScore(first, stored(first) + stored(o)); o.remove(); }
    e = first;
    if (!e) {
      if (clock.t - (inst.feederSince ??= clock.t) < 40) return undefined;
      e = inst.dim.spawnEntity(LINK, { x: inst.x + 0.5, y: inst.y, z: inst.z + 0.5 });
      e.addTag("pipez:roles");
      objective("be").setScore(e, 0);
      objective("beCap").setScore(e, 1);
    }
    inst.feeder = e;
    inst.linkRole = undefined;
  }
  keepArms(inst, e);
  if (inst.linkRole !== role) {
    for (const r of ["pipez:in", "pipez:out"]) if (r === role) e.addTag(r); else e.removeTag(r);
    inst.linkRole = role;
  }
  return e;
}
const cableAt = (inst, d) => { try { const b = inst.dim.getBlock({ x: inst.x + DX[d], y: inst.y + DY[d], z: inst.z + DZ[d] }); return b && cableRate(b.typeId); } catch { return undefined; } };
const SIDES = [0, 1, 2, 3, 4, 5];
/** One entity can only have one direction: a block that feeds a cable on one side does not take from one on another. */
const feeds = (inst) => SIDES.some((d) => inst.energyHandler?.(d)?.ext && cableAt(inst, d));

export class CableEnd {
  constructor(inst, rate) { this.inst = inst; this.rate = rate; }
  get ins() { return true; }
  get ext() { return false; }                              // cables of this mod feed the others; blocks take with draw()
  can() { return true; }
  extract() { return 0; }
  receive(max, simulate) {
    if (max <= 0) return 0;
    const e = linkOf(this.inst, "pipez:out");
    if (!e) return 0;
    const now = stored(e), cap = Math.min(MAX_SCORE, this.rate * 40, max * BE * 20);        // the cables come every 10 ticks
    const n = Math.min(max, Math.floor((cap - now) / BE));
    if (n <= 0) return 0;
    if (!simulate) {
      objective("beCap").setScore(e, cap);
      objective("be").setScore(e, now + n * BE);
    }
    return n;
  }
  /** Takes what the cable has brought and tells it how much more fits. */
  draw(max) {
    if (feeds(this.inst)) return 0;
    const e = linkOf(this.inst, "pipez:in");
    if (!e) return 0;
    const now = stored(e), n = Math.min(max, Math.floor(now / BE)), rest = now - n * BE;
    if (n) objective("be").setScore(e, rest);
    const cap = Math.min(MAX_SCORE, this.rate * 2 * STEP, Math.max(rest, (max - n) * BE));
    if (read(objective("beCap"), e) !== cap) objective("beCap").setScore(e, cap);
    return n;
  }
}

/** Blocks that take energy fetch it from generators and cables of other add-ons: those cannot push into them. */
export function drawEnergy(inst, t, neighbour) {
  if ((t + inst.phase) % STEP) return;
  for (const d of SIDES) {
    const h = inst.energyHandler(d);
    if (!h?.ins) continue;
    const other = neighbour(inst, d)?.machine?.energy;
    if (other?.draw) inst.addEu(other.draw(Math.max(0, inst.capacity() - inst.eu)), false);
  }
}

/** Takes the entities away where the block or the last cable beside it is gone; what they still held goes back. */
function sweepLinks() {
  for (const name of ["overworld", "nether", "the_end"]) {
    const dim = world.getDimension(name);
    for (const e of dim.getEntities({ type: LINK })) {
      try {
        const b = dim.getBlock(e.location), inst = b && instAt(b);
        if (!b) continue;
        const near = inst && SIDES.some((d) => { const o = dim.getBlock({ x: b.x + DX[d], y: b.y + DY[d], z: b.z + DZ[d] }); return !o || cableRate(o.typeId); });
        if (near) continue;
        inst?.addEu?.(Math.floor(stored(e) / BE), false);
        e.remove();
      } catch { /* not loaded */ }
    }
  }
}
export const startEnergy = () => system.runInterval(sweepLinks, 40);
