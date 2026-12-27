// Comparators. A stable add-on cannot answer a comparator, but a block may be a redstone source, and a vanilla comparator
// reads any source behind it. So a tank, barrel or storage unit becomes a source of the right strength (mi:signal), and only
// on the faces where a comparator has its back (mi:read); nothing else next to the block sees a signal.
import { system } from "@minecraft/server";
import { DX, DY, DZ, DIR_NAME, OPP } from "./util.js";

const COMPARATOR = /^minecraft:(un)?powered_comparator$/, REPEATER = /^minecraft:(un)?powered_(repeater|comparator)$/;
/** Values of mi:read by the faces north 1, south 2, west 4, east 8; any other mix uses all four. */
const READ = { 0: 0, 1: 1, 2: 2, 4: 3, 8: 4, 3: 5, 12: 6 };
const at = (inst, d, x = 0, y = 0, z = 0) => { try { return inst.dim.getBlock({ x: inst.x + DX[d] + x, y: inst.y + DY[d] + y, z: inst.z + DZ[d] + z }); } catch { return undefined; } };
const rear = (b) => b.permutation.getState("minecraft:cardinal_direction");

/** StorageUtil.calculateComparatorOutput for a storage with one content. */
export const fillSignal = (amount, capacity) => (amount > 0 ? 1 + Math.floor(Math.min(1, amount / capacity) * 14) : 0);

/** Call often; looks for comparators only now and then, or when `inst.readers` is set to undefined. */
export function updateComparator(inst, t, level) {
  if (inst.readers === undefined || (t + inst.phase) % 100 === 0) {
    let mask = 0;
    for (let d = 2; d < 6; d++) {
      const b = at(inst, d);
      if (b && COMPARATOR.test(b.typeId) && rear(b) === DIR_NAME[OPP[d]]) mask |= 1 << (d - 2);
    }
    inst.readers = READ[mask] ?? 7;
  }
  const signal = inst.readers ? level() : 0;
  if (inst.shownReaders === inst.readers && inst.shownSignal === signal) return;
  const p = inst.block.permutation;
  if (p.getState("mi:read") !== inst.readers || p.getState("mi:signal") !== signal) { inst.block.setPermutation(p.withState("mi:read", inst.readers).withState("mi:signal", signal)); inst.beat = system.currentTick; }
  inst.shownReaders = inst.readers;
  inst.shownSignal = signal;
}

const JOINS = /redstone_(wire|torch|block)|repeater|comparator|lever|button|observer|target|pressure_plate|daylight_detector|sculk_sensor|tripwire_hook|trapped_chest|detector_rail|lightning_rod/;
/** Redstone power reaching a block. Blocks that are sources themselves (see above) cannot be told by the engine. */
export function powerAround(inst) {
  let most = 0;
  for (let d = 0; d < 6; d++) {
    const b = at(inst, d), id = b?.typeId;
    if (!b || b.isAir) continue;
    if (REPEATER.test(id)) { if (rear(b) !== DIR_NAME[d]) continue; }
    else if (id === "minecraft:redstone_wire") {
      if (d === 0) continue;                                          // dust does not power upwards
      if (d > 1) {
        // dust that leads elsewhere does not point at this block
        const side = d < 4 ? [[1, 0], [-1, 0]] : [[0, 1], [0, -1]];
        if (side.some(([x, z]) => [0, 1, -1].some((y) => { const o = at(inst, d, x, y, z)?.typeId ?? ""; return y ? o === "minecraft:redstone_wire" : JOINS.test(o); }))) continue;
      }
    }
    most = Math.max(most, b.getRedstonePower() ?? 0);
  }
  return most;
}
