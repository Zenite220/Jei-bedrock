// Camouflage: which look a block has, for the Camouflage Upgrade and the Extruder Mk2's template blocks.
// A Bedrock block cannot borrow another block's model at run time, so every look is a state of one of our blocks.
import { BlockPermutation } from "@minecraft/server";
import { FACES, FRAME, NS, ROUTER } from "./common.js";
import { EXTRA, LOOKS, SIMPLE } from "./data_looks.js";
import { LOOKS_PER_BLOCK } from "./generated.js";

/** On a Camouflage Upgrade: JSON { "block": "oak_log", "state": "y", "name": "tile.log.oak.name" } */
export const CAMOUFLAGE = `${NS}:camouflage`;

export function lookStates(look) {
  const n = look % LOOKS_PER_BLOCK;
  return { part: Math.floor(look / LOOKS_PER_BLOCK), states: { [`${NS}:look_a`]: n % 16, [`${NS}:look_b`]: n >> 4 } };
}

/** @returns {number|undefined} the look a camouflaged router has now */
export function lookOf(permutation) {
  const part = /_camo(?:_emitter)?_(\d+)$/.exec(permutation.type.id);
  return part && permutation.type.id.startsWith(ROUTER)
    ? Number(part[1]) * LOOKS_PER_BLOCK + permutation.getState(`${NS}:look_b`) * 16 + permutation.getState(`${NS}:look_a`) : undefined;
}

/** The same block without corners and arms: what an Extruder's block shows, and a router that gives power on one side. */
export const simpleLook = (look) => (look < EXTRA ? look : SIMPLE[look - EXTRA]);

/** Sides a fence, pane or wall reaches to, as the looks are named: "nesw" */
const ARMS = ["north", "east", "south", "west"];
function armsOf(block, permutation) {
  if (!block.endsWith("_wall")) return ARMS.filter((d) => permutation.getState(`minecraft:connection_${d}`)).map((d) => d[0]).join("");
  const kinds = ARMS.map((d) => permutation.getState(`wall_connection_type_${d}`) ?? "none");
  const arms = ARMS.filter((_, i) => kinds[i] !== "none").map((d) => d[0]).join("");
  // Java can mix high and low arms; one look has them all the same.
  return arms + (/^(ns|ew)$/.test(arms) && !permutation.getState("wall_post_bit") ? "_flat" : "") + (kinds.includes("tall") ? "_tall" : "");
}
/** Java: StairsShape. Which quarter of the high half is there (outer) or, seen from it, closed off (inner). */
const RIGHT = { north: "east", east: "south", south: "west", west: "north" };
function cornerOf(facing, corner) {
  const [kind, side] = corner.split("_");
  const other = side === "right" ? RIGHT[facing] : ARMS.find((d) => RIGHT[d] === facing);
  const [a, b] = facing === "north" || facing === "south" ? [facing, other] : [other, facing];
  return `${kind}_${a[0]}${b[0]}`;
}

const facingOf = (p) => p.getState("minecraft:cardinal_direction") ?? p.getState("minecraft:facing_direction") ?? FACES[p.getState("facing_direction")];

/** @returns {{block: string, state: string}|undefined} undefined: a shape without a look */
export function camouflageFrom(permutation) {
  const block = permutation.type.id.replace(/^minecraft:/, "");
  const looks = LOOKS[block];
  if (!looks || block === "frame") return undefined;
  const corner = permutation.getState("minecraft:corner") ?? "none";
  if (/stairs$/.test(block) && corner !== "none") {
    const facing = ["east", "west", "south", "north"][permutation.getState("weirdo_direction")];
    return { block, state: cornerOf(facing, corner) + (permutation.getState("upside_down_bit") ? "_top" : "") };
  }
  if (/(_fence|_wall|glass_pane|_bars)$/.test(block)) return { block, state: armsOf(block, permutation) };
  const half = permutation.getState("minecraft:vertical_half");
  const state = /stairs$/.test(block) ? `${["east", "west", "south", "north"][permutation.getState("weirdo_direction")]}${permutation.getState("upside_down_bit") ? "_top" : ""}`
    : "bottom" in looks ? half ?? "bottom" : "" in looks ? "" : "y" in looks ? permutation.getState("pillar_axis") ?? "y" : facingOf(permutation) ?? "north";
  return { block, state: state in looks ? state : Object.keys(looks)[0] };
}

/** @returns {number|undefined} the look stored on a Camouflage Upgrade */
export function camouflageOf(item) {
  const saved = item.getDynamicProperty(CAMOUFLAGE);
  if (!saved) return undefined;
  const { block, state } = JSON.parse(saved);
  return LOOKS[block]?.[state];
}

const AXIS = { up: "y", down: "y", north: "z", south: "z", west: "x", east: "x" };

/**
 * Java: TemplateFrameBlockEntity.setCamouflage: the block turned to where the Extruder points.
 * @returns {BlockPermutation}
 */
export function framePermutation(blockId, facing, routerFacing, mimic) {
  const looks = LOOKS[blockId.replace(/^minecraft:/, "")] ?? LOOKS.frame;
  const state = "" in looks ? "" : "y" in looks ? AXIS[facing] : facing in looks ? facing : routerFacing in looks ? routerFacing : Object.keys(looks)[0];
  const { part, states } = lookStates(looks[state]);
  return BlockPermutation.resolve(`${FRAME}_${part}`, { ...states, [`${NS}:mimic`]: mimic });
}
export const isFrame = (typeId) => typeId.startsWith(FRAME);
