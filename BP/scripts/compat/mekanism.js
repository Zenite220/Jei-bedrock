// Works together with the Mekanism add-on (by NYX77BR) when it is in the same world; without it nothing here does anything.
// Java connects the two mods through common item tags, 4 recipes and Forge Energy. Bedrock add-ons cannot see each other's
// scripts, but they can use each other's entities, containers and scoreboards: that is what this file does.
import { ItemStack, ItemTypes, system, world } from "@minecraft/server";
import { NS, DX, DY, DZ } from "../core/util.js";
import { clock, instAt } from "../core/world.js";
import { ALIKE, TWINS, INPUTS, HAMMER, CRAFT_INPUTS, EXTRA, SLOTS } from "../data/mekanism.js";
import { RECIPES } from "../data/recipes.js";
import { HAMMER_RECIPES } from "../data/gear.js";
import { CRAFT } from "../data/book.js";

let asked = false, here = false;
export const present = () => here;
/** Adds the recipes and lets Mekanism's ingots, dusts... stand in for the mod's own wherever Java takes a common tag. */
export function joinRecipes() {
  if (asked) return;
  try { here = !!ItemTypes.get("mekanism:osmium_ingot"); } catch { return; }      // too early to ask
  asked = true;
  if (!here) return;
  const more = (l, k, tag) => { l[k] = [...new Set([l[k], ALIKE[tag]].flat())]; };
  for (const [type, rows] of Object.entries(INPUTS)) {
    const byId = new Map(RECIPES[type].map((r) => [r[0], r]));
    for (const [id, i, tag] of rows) more(byId.get(id)[3][i], 0, tag);
  }
  const hammer = new Map(HAMMER_RECIPES.map((r) => [r[0], r]));
  for (const [id, tag] of HAMMER) more(hammer.get(id), 1, tag);
  for (const [type, rows] of Object.entries(CRAFT_INPUTS)) {
    const byId = new Map(CRAFT[type].map((r) => [r[0], r]));
    for (const [id, i, tag] of rows) more(byId.get(id)[1][i], 0, tag);
  }
  for (const [type, rows] of Object.entries(EXTRA)) RECIPES[type].push(...rows);
}
export function startCompat() {
  world.afterEvents.worldLoad.subscribe(joinRecipes);
  system.runInterval(sweepLinks, 40);
  system.runInterval(() => { if (here) for (const p of world.getAllPlayers()) swapByHand(p); }, 10);
}

// ------------------------------------------------------------------ machines as neighbours of pipes, cables and machines
const ENERGY = "dorios:energy", FE_PER_EU = 10;            // the block tag; Java's forgeEnergyPerEu
const score = (name) => { try { return world.scoreboard.getObjective(name); } catch { return undefined; } };
const rests = new Map();                                   // entity id -> what is too little for its scoreboard: a large store counts in thousands or millions
const slots = new Map();                                   // machine -> {in: [[slots, Set of ids]], out: [slots]}
function slotsOf(id) {
  if (!id) return null;
  let s = slots.get(id);
  if (s === undefined) {
    const d = SLOTS[id];
    slots.set(id, (s = d ? { in: d[0].map(([l, ids]) => [l, new Set(typeof ids === "string" ? SLOTS[ids][0][0][1] : ids)]), out: d[1] } : null));
  }
  return s;
}

/** The energy of an entity that keeps it on the scoreboard, as Mekanism and other add-ons do: energy * 10^energyExp of energyCap * 10^energyCapExp. */
class Store {
  constructor(entity) { this.entity = entity; }
  get ins() { return true; }
  get ext() { return false; }                              // Java: energy flows from this mod into others, never back
  can() { return true; }                                   // EnergyApi.WrappedExternalStorage: every cable tier
  extract() { return 0; }
  receive(max, simulate) {
    const [en, ex, cap, capx] = ["energy", "energyExp", "energyCap", "energyCapExp"].map(score), id = this.entity.isValid && this.entity.scoreboardIdentity;
    if (!id || !en || !ex || !cap || !capx || max <= 0) return 0;
    const get = (o) => { try { return o.getScore(id) ?? 0; } catch { return 0; } };
    const v = get(en), x = get(ex), unit = 10 ** x, key = this.entity.id, rest = rests.get(key) ?? 0;
    const n = Math.floor(Math.min(max * FE_PER_EU, get(cap) * 10 ** get(capx) - v * unit - rest) / FE_PER_EU) * FE_PER_EU;
    if (n <= 0) return 0;
    if (!simulate) {
      const sum = v * unit + rest + n;
      let e = x;
      while (sum / 10 ** e > 1e9) e += 3;
      const s = Math.floor(sum / 10 ** e), left = Math.round(sum - s * 10 ** e);
      if (s !== v || e !== x) en.setScore(id, s);
      if (e !== x) ex.setScore(id, e);
      if (left) rests.set(key, left); else rests.delete(key);
    }
    return n / FE_PER_EU;
  }
}

// ------------------------------------------------------------------ its cables
// Their energy only exists inside that add-on. But they draw from any entity of another add-on that stands in a block next
// to them and has the scores be and beCap and the tag pipez:out. So the block of this mod that feeds one gets such an entity.
const LINK = NS + "energy_link", CABLES = { basic: 20000, advanced: 80000, elite: 320000, ultimate: 1280000 }, MAX_SCORE = 2147483647;
const cableRate = (id) => (id.startsWith("mekanism:") && id.endsWith("_universal_cable") ? CABLES[id.slice(9, -16)] : undefined);
const objective = (name) => score(name) ?? world.scoreboard.addObjective(name, name);
const linksAt = (dim, { x, y, z }) => dim.getEntities({ type: LINK, location: { x: x + 0.5, y, z: z + 0.5 }, maxDistance: 0.4 });
const stored = (e) => { try { return objective("be").getScore(e) ?? 0; } catch { return 0; } };
/** The entity in the block of `inst`. A new one waits a little: after loading a world an old one may still be on its way. */
function linkOf(inst) {
  if (inst.feeder?.isValid) return inst.feeder;
  const [first, ...more] = linksAt(inst.dim, inst);
  for (const e of more) { objective("be").setScore(first, stored(first) + stored(e)); e.remove(); }
  if (first) return (inst.feeder = first);
  if (clock.t - (inst.feederSince ??= clock.t) < 40) return undefined;
  const e = inst.dim.spawnEntity(LINK, { x: inst.x + 0.5, y: inst.y, z: inst.z + 0.5 });
  e.addTag("pipez:out");
  e.addTag("pipez:roles");
  objective("be").setScore(e, 0);
  objective("beCap").setScore(e, 1);
  return (inst.feeder = e);
}
class CableEnd {
  constructor(inst, rate) { this.inst = inst; this.rate = rate; }
  get ins() { return true; }
  get ext() { return false; }
  can() { return true; }
  extract() { return 0; }
  receive(max, simulate) {
    if (max <= 0) return 0;
    const e = linkOf(this.inst);
    if (!e) return 0;
    const now = stored(e), cap = Math.min(MAX_SCORE, this.rate * 40, max * FE_PER_EU * 20);        // the cables come every 10 ticks
    const n = Math.min(max, Math.floor((cap - now) / FE_PER_EU));
    if (n <= 0) return 0;
    if (!simulate) {
      objective("beCap").setScore(e, cap);
      objective("be").setScore(e, now + n * FE_PER_EU);
    }
    return n;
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
        const near = inst && [0, 1, 2, 3, 4, 5].some((d) => { const o = dim.getBlock({ x: b.x + DX[d], y: b.y + DY[d], z: b.z + DZ[d] }); return !o || cableRate(o.typeId); });
        if (near) continue;
        inst?.addEu?.(Math.floor(stored(e) / FE_PER_EU), false);
        e.remove();
      } catch { /* not loaded */ }
    }
  }
}

// ------------------------------------------------------------------ its machines
const WAIT = { can: () => true, ins: true, ext: false, receive: () => 0, extract: () => 0 };
/** What an item of this mod becomes in a machine that only knows Mekanism's: Java's common tags make them equal. */
const twinFor = (io, id) => { const twin = TWINS[id]; return twin && !io.in.some(([, ids]) => ids.has(id)) && io.in.some(([, ids]) => ids.has(twin)) ? twin : undefined; };
/** The same for items a player puts in. */
function swapByHand(p) {
  try {
    for (const e of p.dimension.getEntities({ families: ["mek_machine"], location: p.location, maxDistance: 8 })) {
      const io = slotsOf(p.dimension.getBlock({ x: e.location.x, y: e.location.y + 0.01, z: e.location.z })?.typeId), c = io && e.getComponent("minecraft:inventory")?.container;
      if (!c) continue;
      for (const [l] of io.in) for (const i of l) {
        const s = c.getSlot(i), twin = s.hasItem() && twinFor(io, s.typeId);
        if (twin) c.setItem(i, new ItemStack(twin, s.amount));
      }
    }
  } catch { /* the player left or the chunk is unloading */ }
}

/** `inst` stands beside the block. -> undefined (not such a block) | {entity, energy, items, wait: its entity is not there yet} */
export function machineAt(block, inst) {
  const id = block.typeId;
  if (id.startsWith("minecraft:")) return undefined;
  const rate = here ? cableRate(id) : undefined;
  if (rate) return { energy: new CableEnd(inst, rate), items: null };
  const io = here ? slotsOf(id) : null;
  if (!io && !block.hasTag(ENERGY)) return undefined;
  let empty = true;
  for (const entity of block.dimension.getEntitiesAtBlockLocation(block.location)) {
    const at = entity.location;                            // machines are a little wider than a block, so the ones next door turn up too
    if (Math.floor(at.x) !== block.x || Math.floor(at.z) !== block.z || Math.floor(at.y + 0.01) !== block.y || entity.typeId === "minecraft:item" || entity.typeId === "minecraft:player") continue;
    empty = false;
    const f = entity.getComponent("minecraft:type_family");
    if (!entity.scoreboardIdentity || !f?.hasTypeFamily("dorios:energy_container")) continue;
    const gives = entity.hasTag("if:generator") || entity.hasTag("pipez:out") || f.hasTypeFamily("dorios:generator");
    const c = io && entity.getComponent("minecraft:inventory")?.container;
    return {
      entity,
      energy: gives ? null : new Store(entity),
      items: c ? {
        c, done() {}, cap: (_slot, max) => max,
        as: (stack) => { const twin = twinFor(io, stack.typeId); return twin ? new ItemStack(twin, stack.amount) : stack; },
        ins: (item) => { const k = twinFor(io, item) ?? item; return io.in.flatMap(([l, ids]) => (ids.has(k) ? l : [])); },
        ext: () => io.out.filter((i) => { const s = c.getSlot(i); return s.hasItem() && !s.typeId.startsWith("mekanism:ui_"); }),
      } : null,
    };
  }
  return { energy: empty ? WAIT : null, items: null, wait: true };
}
/** Mekanism's transporters see a machine of this mod as a plain chest, whatever its slots are for. */
export const isTransporter = (id) => id.startsWith("mekanism:") && id.endsWith("_logistical_transporter");
