// Works together with the Mekanism add-on (by NYX77BR) when it is in the same world, and finds the machines of any add-on for energy.
// Java connects the two mods through common item tags, 4 recipes and Forge Energy. Bedrock add-ons cannot see each other's
// scripts, but they can use each other's entities, containers and scoreboards: that is what this file does.
import { ItemStack, ItemTypes, system, world } from "@minecraft/server";
import { NS, OPP } from "../core/util.js";
import { CableEnd, cableRate, startEnergy, storeOf } from "./energy.js";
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
  startEnergy();
  system.runInterval(() => { if (here) for (const p of world.getAllPlayers()) swapByHand(p); }, 10);
}

// ------------------------------------------------------------------ machines as neighbours of pipes, cables and machines
const ENERGY = "dorios:energy";                            // the tag of blocks with an entity that keeps energy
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

/** `inst` stands beside the block, which lies on its side `d`. -> undefined (not such a block) | {entity, energy, items, wait: its entity is not there yet} */
export function machineAt(block, inst, d) {
  const id = block.typeId;
  if (id.startsWith("minecraft:")) return undefined;
  const rate = cableRate(id);
  if (rate) return { energy: new CableEnd(inst, rate), items: null };
  const io = here ? slotsOf(id) : null, tagged = !!io || block.hasTag(ENERGY);
  let empty = true;
  for (const entity of block.dimension.getEntitiesAtBlockLocation(block.location)) {
    const at = entity.location;                            // machines are a little wider than a block, so the ones next door turn up too
    if (Math.floor(at.x) !== block.x || Math.floor(at.z) !== block.z || Math.floor(at.y + 0.01) !== block.y || entity.typeId === "minecraft:item" || entity.typeId === "minecraft:player" || entity.typeId.startsWith(NS)) continue;
    empty = false;
    const energy = storeOf(entity, block, OPP[d]);
    if (!energy) continue;
    const c = io && entity.getComponent("minecraft:inventory")?.container;
    return {
      entity,
      energy,
      items: c ? {
        c, done() {}, cap: (_slot, max) => max,
        as: (stack) => { const twin = twinFor(io, stack.typeId); return twin ? new ItemStack(twin, stack.amount) : stack; },
        ins: (item) => { const k = twinFor(io, item) ?? item; return io.in.flatMap(([l, ids]) => (ids.has(k) ? l : [])); },
        ext: () => io.out.filter((i) => { const s = c.getSlot(i); return s.hasItem() && !s.typeId.startsWith("mekanism:ui_"); }),
      } : null,
    };
  }
  return tagged ? { energy: empty ? WAIT : null, items: null, wait: true } : undefined;
}
/** Mekanism's transporters see a machine of this mod as a plain chest, whatever its slots are for. */
export const isTransporter = (id) => id.startsWith("mekanism:") && id.endsWith("_logistical_transporter");
