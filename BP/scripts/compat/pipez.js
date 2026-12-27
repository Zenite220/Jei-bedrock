// Works together with Pipez for Bedrock (by JakeF0xx) when it is in the same world.
//   Energy   Its pipes read and fill the scoreboards of energy.js.
//   Items    Its pipes see the container of a block and take from every slot, also what they have just brought. But where a block has no container they look
//            for an entity with one, and its tags say which slots are for putting in and which for taking out: pz:in:<slots> and pz:out:<slots>. So a machine
//            becomes, while one of these pipes is joined to it, a block without a container and keeps its items in such an entity, the crate (machine.js).
//            Barrels and pipes of this mod get a container then, as they do for the buses of ae2.js.
//   Liquids  Those pipes only know water and lava, and only cauldrons and tanks of their own. A cauldron between them and a pipe of this mod joins both.
import { system, world } from "@minecraft/server";
import { NS, DX, DY, DZ, OPP, isShown } from "../core/util.js";
import { BOXED, clock, instAt, lookup } from "../core/world.js";
import { here } from "./join.js";

export const PIPEZ = "pipez:";
export const CRATE = NS + "machine_crate";
const SIDE = ["d", "u", "n", "s", "w", "e"];                // states of its pipes: 0 nothing, 1 joined, 2 takes out of the block there, 3 switched off
const ITEMS = new Set([PIPEZ + "item_pipe", PIPEZ + "universal_pipe"]), ALL = new Set([...ITEMS, PIPEZ + "energy_pipe", PIPEZ + "fluid_pipe"]);
const at = (inst, d) => { try { return inst.dim.getBlock({ x: inst.x + DX[d], y: inst.y + DY[d], z: inst.z + DZ[d] }); } catch { return undefined; } };
const armOf = (b, d) => b.permutation.getState(PIPEZ + SIDE[OPP[d]]);
export const isItemPipe = (id) => ITEMS.has(id);

/** The item pipes around a block. -> {near: not switched off, joined, takes} */
export function pipesAround(inst) {
  const r = { near: false, joined: false, takes: false };
  if (here.pipez) for (let d = 0; d < 6; d++) {
    const b = at(inst, d);
    if (!b || !ITEMS.has(b.typeId)) continue;
    const a = armOf(b, d);
    if (a !== 3) r.near = true;
    if (a === 1 || a === 2) r.joined = true;
    if (a === 2) r.takes = true;
  }
  return r;
}
export function pipeAt(inst, d) { const b = here.pipez ? at(inst, d) : undefined; return !!b && ITEMS.has(b.typeId) && armOf(b, d) !== 3; }

/** Its wrench was used on a pipe: what is around looks at once, and not only within the next second. */
export function wrenched(id, { dimension, x, y, z, typeId }) {
  if (id !== PIPEZ + "wrench" || !ITEMS.has(typeId)) return;
  for (const wait of [1, 2, 3]) system.runTimeout(() => {
    for (let d = 0; d < 6; d++) { const inst = lookup(dimension.id, x + DX[d], y + DY[d], z + DZ[d]); if (inst) { inst.nextSide = 0; inst.calm = false; } }
  }, wait);
}

// A pipe that finds nothing beside it forgets that it was set to take out. After loading a world the entity in a block comes later than the block, so
// the entity remembers which pipes were set that way.
const ARMS = "mi:arms";
export function keepArms(inst, entity) {
  if (!here.pipez || clock.t < (inst.armsAt ?? 0)) return;
  inst.armsAt = clock.t + 10;
  const first = inst.armsOf !== entity.id, old = entity.getDynamicProperty(ARMS) ?? 0;
  inst.armsOf = entity.id;
  let now = 0;
  for (let d = 0; d < 6; d++) {
    const b = at(inst, d);
    if (!b) { now |= old & (1 << d); continue; }
    if (!ALL.has(b.typeId)) continue;
    const a = armOf(b, d);
    if (a === 2) now |= 1 << d;
    else if (first && old & (1 << d) && a !== 3) { b.setPermutation(b.permutation.withState(PIPEZ + SIDE[OPP[d]], 2)); now |= 1 << d; }
  }
  if (now !== old) entity.setDynamicProperty(ARMS, now || undefined);
}

// ------------------------------------------------------------------ the crate
const boxOf = (e) => e.getComponent("minecraft:inventory").container;
const place = (m) => ({ x: m.x + 0.5, y: m.y, z: m.z + 0.5 });
const cratesAt = (m) => m.dim.getEntities({ type: CRATE, location: place(m), maxDistance: 0.4 });
/** The entity with the items of `m`. A missing one may still be on its way: `fresh` says that there cannot be one yet. */
export function crateOf(m, fresh) {
  const [first, ...more] = fresh ? [] : cratesAt(m);
  let e = first;
  if (!e) {
    if (!fresh && clock.t - (m.crateSince ??= clock.t) < 100) return undefined;
    e = m.dim.spawnEntity(CRATE, place(m));
  }
  m.crateSince = undefined;
  for (const o of more) {
    const c = boxOf(o);
    for (let i = 0; i < c.size; i++) { const s = c.getItem(i), left = s && boxOf(e).addItem(s); c.setItem(i, undefined); if (left) m.dim.spawnItem(left, m.pos); }
    o.remove();
  }
  return e;
}
export const crateBox = (e) => { const c = e.getComponent("minecraft:inventory")?.container; return c?.isValid ? c : undefined; };
export function dropCrate(m) {
  const e = m.crate;
  m.crate = undefined;
  if (e?.isValid) e.remove();
}
const list = (l) => l.join(",") || "x";                    // "x" is no slot: an empty list would mean slot 0
/** Tells the pipes which slots are which. */
export function labelCrate(e, ins, outs) {
  for (const [head, l] of [["pz:in:", ins], ["pz:out:", outs]]) {
    const tag = head + list(l);
    let there = false;
    for (const x of e.getTags()) if (x === tag) there = true; else if (x.startsWith(head)) e.removeTag(x);
    if (!there) e.addTag(tag);
  }
}
/** On the entities of screens: they are in the same block, and nothing in them is for pipes. */
export const hideFromPipes = (e) => labelCrate(e, [], []);

/** Crates whose machine is gone. */
function sweep() {
  for (const name of ["overworld", "nether", "the_end"]) {
    const dim = world.getDimension(name);
    for (const e of dim.getEntities({ type: CRATE })) {
      try {
        const b = dim.getBlock(e.location);
        if (!b || (b.typeId.startsWith(NS) && b.typeId.endsWith(BOXED) && instAt(b))) continue;
        const c = boxOf(e);
        for (let i = 0; i < c.size; i++) { const s = c.getItem(i); c.setItem(i, undefined); if (s && !isShown(s)) dim.spawnItem(s, e.location); }
        e.remove();
      } catch { /* not loaded */ }
    }
  }
}
export function startPipez() {
  system.runInterval(sweep, 100);
}
