// Works together with the Mekanism add-on (by NYX77BR) when it is in the same world; without it nothing here does anything.
// Java connects the two mods through common item tags, 4 recipes and Forge Energy. Bedrock add-ons cannot see each other's
// scripts, but they can use each other's entities, containers and scoreboards: that is what this file does.
import { ItemTypes, world } from "@minecraft/server";
import { ALIKE, INPUTS, HAMMER, CRAFT_INPUTS, EXTRA, SLOTS } from "../data/mekanism.js";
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
export function startCompat() { world.afterEvents.worldLoad.subscribe(joinRecipes); }

// ------------------------------------------------------------------ machines as neighbours of pipes, cables and machines
const ENERGY = "dorios:energy", FE_PER_EU = 10;            // the block tag; Java's forgeEnergyPerEu
const score = (name) => { try { return world.scoreboard.getObjective(name); } catch { return undefined; } };
const rests = new Map();                                   // entity id -> what is too little for its scoreboard: a large store counts in thousands or millions
const slots = new Map();                                   // machine -> {in: [[slots, Set of ids]], out: [slots]}
function slotsOf(id) {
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

/** -> undefined (not such a block) | null (its entity is not there yet) | {entity, energy, items} */
export function machineAt(block) {
  const id = block.typeId;
  if (id.startsWith("minecraft:")) return undefined;
  const io = here ? slotsOf(id) : null;
  if (!io && !block.hasTag(ENERGY)) return undefined;
  for (const entity of block.dimension.getEntitiesAtBlockLocation(block.location)) {
    const at = entity.location;                            // machines are a little wider than a block, so the ones next door turn up too
    if (Math.floor(at.x) !== block.x || Math.floor(at.z) !== block.z || Math.floor(at.y + 0.01) !== block.y) continue;
    const f = entity.getComponent("minecraft:type_family");
    if (!entity.scoreboardIdentity || !f?.hasTypeFamily("dorios:energy_container")) continue;
    const gives = entity.hasTag("if:generator") || entity.hasTag("pipez:out") || f.hasTypeFamily("dorios:generator");
    const c = io && entity.getComponent("minecraft:inventory")?.container;
    return {
      entity,
      energy: gives ? null : new Store(entity),
      items: c ? {
        c, done() {}, cap: (_slot, max) => max,
        ins: (item) => io.in.flatMap(([l, ids]) => (ids.has(item) ? l : [])),
        ext: () => io.out.filter((i) => { const s = c.getSlot(i); return s.hasItem() && !s.typeId.startsWith("mekanism:ui_"); }),
      } : null,
    };
  }
  return null;
}
/** Mekanism's transporters see a machine of this mod as a plain chest, whatever its slots are for. */
export const isTransporter = (id) => id.startsWith("mekanism:") && id.endsWith("_logistical_transporter");
