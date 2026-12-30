// Redstone input, output and comparator support.
import { BlockPermutation } from "@minecraft/server";
import { NS, FACES, OFFSETS, EMITTER, ROUTER, add, blockAt, inventoryOf } from "./common.js";
import { lookStates, simpleLook } from "./camo.js";
import { EMISSIONS } from "./generated.js";
import { isFullCube } from "./vanilla.js";

const CARDINAL = "minecraft:cardinal_direction";
const ALL = 63;

// ------------------------------------------------------------------ input
/**
 * The power the router receives, read from its neighbours one by one. Used where the engine's own answer,
 * block.getRedstonePower(), does not help: the emitter block reports its output there.
 * @param {number} ignored bit mask of faces that do not count (Java: faces covered by an Extruder)
 * @param {number} own bit mask of faces the router itself powers
 */
export function readInput(block, ignored = 0, own = 0) {
  let power = 0;
  for (let i = 0; i < 6 && power < 15; i++) {
    if (ignored & (1 << i)) continue;
    const neighbour = blockAt(block.dimension, add(block.location, OFFSETS[i]));
    if (neighbour) power = Math.max(power, powerFrom(neighbour, i, (own & (1 << i)) !== 0));
  }
  return power;
}

/** Power a neighbour gives to the router. `face` is the side of the router it touches. */
function powerFrom(neighbour, face, echoes) {
  const id = neighbour.typeId;
  if (id === "minecraft:air") return 0;
  const p = neighbour.permutation;
  switch (id) {
    case "minecraft:redstone_block": return 15;
    // Not the one standing on the router. The engine does count a torch that hangs on its side.
    case "minecraft:redstone_torch": return face === 1 && p.getState("torch_facing_direction") === "top" ? 0 : 15;
    case "minecraft:powered_repeater": return p.getState(CARDINAL) === FACES[face] ? 15 : 0;
    case "minecraft:powered_comparator":
    case "minecraft:unpowered_comparator": return p.getState(CARDINAL) === FACES[face] ? neighbour.getRedstonePower() ?? 0 : 0;
    case "minecraft:unpowered_repeater":
    case "minecraft:unlit_redstone_torch": return 0;
    case "minecraft:observer": return p.getState("powered_bit") && p.getState("minecraft:facing_direction") === FACES[face] ? 15 : 0;
    case "minecraft:redstone_wire": return wirePower(neighbour, face, echoes);
  }
  if (p.getState("open_bit") !== undefined && id === "minecraft:lever") return p.getState("open_bit") ? 15 : 0;
  // A plain block next to a face the router powers may only be passing the router's own signal back.
  if (echoes) return 0;
  return neighbour.getRedstonePower() ?? 0;
}

const faceTowards = (face) => FACES[face ^ 1];

/** Dust powers the block under it, and the block it runs into. Dust that runs past does not. */
function wirePower(wire, face, echoes) {
  const power = wire.permutation.getState("redstone_signal") ?? 0;
  if (power === 0 || echoes || face === 0) return 0;
  if (face === 1) return power;
  const links = [2, 3, 4, 5].filter((i) => i !== (face ^ 1) && wireLinks(wire, i));
  return links.every((i) => i >> 1 === face >> 1) ? power : 0;
}

function wireLinks(wire, i) {
  const at = add(wire.location, OFFSETS[i]);
  const side = blockAt(wire.dimension, at);
  if (!side) return false;
  const id = side.typeId;
  if (id === "minecraft:redstone_wire" || SOURCES.has(id) || SOURCE_NAME.test(id)) return true;
  if (/^minecraft:(un)?powered_(repeater|comparator)$/.test(id)) {
    const d = side.permutation.getState(CARDINAL);
    return id.endsWith("comparator") || FACES.indexOf(d) >> 1 === i >> 1;
  }
  if (id === "minecraft:observer") return side.permutation.getState("minecraft:facing_direction") === FACES[i];
  const isWire = (dy) => blockAt(wire.dimension, { ...at, y: at.y + dy })?.typeId === "minecraft:redstone_wire";
  if (side.isAir || !isFullCube(id)) return isWire(-1);
  return isWire(1) && !isFullCube(blockAt(wire.dimension, { ...wire.location, y: wire.location.y + 1 })?.typeId ?? "");
}
const SOURCES = new Set(["redstone_block", "redstone_torch", "unlit_redstone_torch", "lever", "target", "trapped_chest",
  "daylight_detector", "daylight_detector_inverted", "tripwire_hook", "sculk_sensor", "calibrated_sculk_sensor",
  "lightning_rod", "detector_rail"].map((n) => `minecraft:${n}`));
const SOURCE_NAME = /_(button|pressure_plate|lightning_rod)$/;

// ------------------------------------------------------------------ comparator
/**
 * The engine makes a comparator read 0 from an add-on's container, but it does read redstone power.
 * @returns {{face: number, strong: boolean}|undefined} the face a comparator reads this router from. strong: through a block,
 * as Java's comparators do too.
 */
export function findComparator(block) {
  for (const i of [2, 5, 3, 4]) {
    const n = blockAt(block.dimension, add(block.location, OFFSETS[i]));
    if (readsFrom(n, i)) return { face: i, strong: false };
    if (n && isFullCube(n.typeId) && !/glass|ice$|leaves/.test(n.typeId) && readsFrom(blockAt(block.dimension, add(n.location, OFFSETS[i])), i)) return { face: i, strong: true };
  }
  return undefined;
}

/** A comparator's direction is the side it reads from. */
const readsFrom = (n, i) => n?.typeId.endsWith("powered_comparator") && n.permutation.getState(CARDINAL) === faceTowards(i);

/** Java: ItemHandlerHelper.calcRedstoneFromInventory for the one buffer slot */
export function bufferSignal(block) {
  const item = inventoryOf(block)?.getItem(0);
  return item ? Math.floor(item.amount / item.maxAmount * 14) + 1 : 0;
}

// ------------------------------------------------------------------ output
/** @typedef {{level: number, strong: boolean}} Signal */

/** A block's output faces turn with its model, which faces north. World face index -> face index on the model. */
const TURN = { north: [0, 1, 2, 3, 4, 5], south: [0, 1, 3, 2, 5, 4], east: [0, 1, 4, 5, 3, 2], west: [0, 1, 5, 4, 2, 3] };

/**
 * Pick the block state for the wanted output.
 * @param {Signal[]} signals one per world face, in FACES order
 */
export function emissionFor(signals, facing) {
  let level = 0;
  let mask = 0;
  let strong = -1;
  let mixed = false;
  signals.forEach((s, world) => {
    if (s.level <= 0) return;
    const i = TURN[facing][world];
    mixed ||= level !== 0 && level !== s.level;
    level = Math.max(level, Math.min(15, s.level));
    mask |= 1 << i;
    if (s.strong) strong = strong === -1 ? i : -2;
  });
  if (level === 0) return 0;
  const several = (mask & (mask - 1)) !== 0;
  // Bedrock has one power level per block, so faces with different levels share the highest one, and a chosen
  // group of faces is always at full power.
  if (several && mask !== ALL) level = 15;
  return EMISSIONS[`${level}:${mask}:${!several && strong >= 0 ? strong : -1}`];
}

/** Outputs of a camouflaged router, whose model does not turn: none, all sides, one side, one side strongly. All at full power. */
const CAMO_FACES = [0, ALL, ...FACES.map((_, i) => 1 << i), ...FACES.map((_, i) => 1 << i)];
/** @returns {number} the `emit` state for this output, or -1 when a camouflaged router cannot show it */
export function camoEmission(signals) {
  const on = signals.map((s, i) => (s.level > 0 ? i : -1)).filter((i) => i >= 0);
  if (!on.length) return 0;
  if (signals.some((s) => s.level > 0 && s.level < 15) || (on.length > 1 && on.length < 6)) return -1;
  return on.length === 6 ? 1 : 2 + on[0] + (signals[on[0]].strong ? 6 : 0);
}

/** Bit mask of the world faces that an emitter block powers now */
export function emittedFaces(block) {
  const p = block.permutation;
  const camo = p.getState(`${NS}:emit`);
  if (camo !== undefined) return CAMO_FACES[camo];
  const onModel = EMISSION_FACES[emissionState(p)];
  return TURN[p.getState(CARDINAL)].reduce((mask, i, world) => (onModel & (1 << i) ? mask | (1 << world) : mask), 0);
}
const EMISSION_FACES = [];
for (const key in EMISSIONS) EMISSION_FACES[EMISSIONS[key]] = Number(key.split(":")[1]);

function emissionState(permutation) {
  return (permutation.getState(`${NS}:emit_a`) ?? 0) * 16 + (permutation.getState(`${NS}:emit_b`) ?? 0);
}

/**
 * The block a router should be now.
 * @param {{facing: string, emitter: boolean, active: boolean, signals: Signal[], look?: number}} want look: camouflage
 */
export function routerPermutation({ facing, emitter, active, signals, look }) {
  const camo = look === undefined ? -1 : camoEmission(signals);
  if (camo >= 0) {
    const { part, states } = lookStates(camo > 1 ? simpleLook(look) : look);
    return BlockPermutation.resolve(`${ROUTER}_camo${emitter ? "_emitter" : ""}_${part}`, emitter ? { ...states, [`${NS}:emit`]: camo } : states);
  }
  const states = { [CARDINAL]: facing, [`${NS}:active`]: active };
  if (!emitter) return BlockPermutation.resolve(ROUTER, states);
  const emission = emissionFor(signals, facing);
  return BlockPermutation.resolve(EMITTER, { ...states, [`${NS}:emit_a`]: emission >> 4, [`${NS}:emit_b`]: emission & 15 });
}
