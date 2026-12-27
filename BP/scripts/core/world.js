// Registry of loaded MI blocks, the 20 Hz main loop and persistence.
//
// A block announces itself through its block tick (a heartbeat every 10 or 20 ticks). The main loop then runs it
// every tick. When the heartbeat stops, its chunk no longer ticks: the instance is parked, keeping any state that
// could not be written, and continues when the chunk returns. State lives in the block's own dynamic property,
// so it is saved in the same chunk record as the block's inventory.
import { BlockPermutation, system, world } from "@minecraft/server";

const dims = new Map();
const types = new Map();
const live = new Set();
const afterMachines = [];
export const clock = { t: 0 };
export const stats = { ticks: 0, ms: 0, worst: 0 };
/** Ending of the block that stands for a machine while its items lie in an entity, see compat/pipez.js. For everybody else it is the same machine. */
export const BOXED = "_with_pipe";
export const baseId = (id) => (id.endsWith(BOXED) ? id.slice(0, -BOXED.length) : id);
const MAX_BLOCK_DATA = 900; // measured limit is 1 KB per block and pack
let seq = 0;

// Pipes hidden behind another block: the game holds the real block there, so the pipe lives in a world property instead of
// a block property, and this map is its heartbeat. Key -> {i: hidden block id, n: covering block id, s: its states, d: pipe data}
export const covers = new Map();
export const COVER = "mi:c:";
export const coverKey = (dimId, x, y, z) => `${dimId}|${x},${y},${z}`;
const keyOfCover = (inst) => coverKey(inst.dim.id, inst.x, inst.y, inst.z);
const saveCover = (inst) => {
  const rec = { i: inst.id, ...inst.cover, d: inst.serialize() }, s = JSON.stringify(rec);
  covers.set(keyOfCover(inst), rec);
  if (s !== inst.saved) world.setDynamicProperty(COVER + keyOfCover(inst), (inst.saved = s));
};
/** Puts `cover` ({n, s}) in front of the block, or takes it away (undefined). The caller changes the block itself. */
export function setCover(inst, cover) {
  if (inst.overflow) world.setDynamicProperty(overflowKey(inst), undefined);
  inst.overflow = false;
  inst.saved = undefined;
  inst.cover = cover;
  if (cover) saveCover(inst);
  else { covers.delete(keyOfCover(inst)); world.setDynamicProperty(COVER + keyOfCover(inst), undefined); }
}
let coversLoaded = false;
/** Must be known before the first pipe looks at its neighbours. */
export function loadCovers() {
  if (coversLoaded) return;
  coversLoaded = true;
  for (const id of world.getDynamicPropertyIds()) {
    if (!id.startsWith(COVER)) continue;
    try { covers.set(id.slice(COVER.length), JSON.parse(world.getDynamicProperty(id))); } catch (e) { console.error(`[MI] unreadable ${id}: ${e}`); }
  }
}

export const keyOf = (x, y, z) => x + "," + y + "," + z;
export const register = (id, make) => types.set(id, make);
export const isManaged = (id) => types.has(id);
/** Like isManaged, but also true for a pipe hidden behind another block. */
export const managedAt = (block) => types.has(block.typeId) || (covers.size > 0 && covers.has(coverKey(block.dimension.id, block.x, block.y, block.z)));
export const onNetworkPhase = (fn) => afterMachines.push(fn);
export const liveCount = () => live.size;

function dimMap(id) {
  let m = dims.get(id);
  if (!m) dims.set(id, (m = new Map()));
  return m;
}
export const lookup = (dimId, x, y, z) => dims.get(dimId)?.get(keyOf(x, y, z));

export class Inst {
  constructor(block) {
    this.block = block;
    this.id = baseId(block.typeId);
    this.dim = block.dimension;
    this.x = block.x;
    this.y = block.y;
    this.z = block.z;
    this.key = keyOf(this.x, this.y, this.z);
    this.phase = seq++;
    this.beat = clock.t;
    this.limit = 45;                             // ticks without a heartbeat until it is parked. Each change of the block state starts the wait for the next one anew, so it counts as one
    this.calm = false;                           // has nothing to do right now: the main loop comes by every fifth tick only
    this.live = false;
    this.gone = false;
    this.dirty = false;                          // something to save within a second
    this.stale = false;                          // only energy or progress moved on: saved every few seconds
    this.saved = undefined;
    this.overflow = false;
    this.cover = undefined;                      // {n, s}: the block standing in front of this one
    this.wary = 0;                               // until then a bus of another add-on may appear beside it, see compat/ae2.js
    this.nb = [undefined, undefined, undefined, undefined, undefined, undefined];
    this.nbT = [0, 0, 0, 0, 0, 0];
  }
  get pos() { return { x: this.x + 0.5, y: this.y + 0.5, z: this.z + 0.5 }; }
  touch() { this.dirty = true; }
  forgetNeighbours() { for (let i = 0; i < 6; i++) this.nbT[i] = 0; }
  serialize() { return {}; }
  deserialize(_data) {}
  rebind() {}
  activated() {}
  parked() {}
  tick() {}
  /** Called once when the block is gone. `player` is set when a player broke it. */
  removed(_player) {}
}

const overflowKey = (inst) => `mi:o:${inst.dim.id}:${inst.key}`;
const storeOf = (inst) => inst.block.getComponent("minecraft:dynamic_properties");

// When the world closes, or a chunk goes before its blocks were saved, the data can no longer be written to the blocks. The world still takes it.
const LATE = "mi:late:", lateKey = (inst) => `${LATE}${inst.dim.id}:${inst.key}`;
let lates;                                      // which there are
const lateOnes = () => (lates ??= new Set(world.getDynamicPropertyIds().filter((k) => k.startsWith(LATE))));
function saveLate(inst) {
  if (!inst.dirty && !inst.stale) return;
  if (inst.cover) { flush(inst); return; }
  const k = lateKey(inst);
  world.setDynamicProperty(k, `${inst.id}\n${JSON.stringify(inst.serialize())}`);
  lateOnes().add(k);
}
function dropLate(inst) {
  const k = lateKey(inst);
  if (lateOnes().delete(k)) world.setDynamicProperty(k, undefined);
}
system.beforeEvents.shutdown.subscribe(() => {
  for (const inst of live) try { saveLate(inst); } catch (e) { console.warn(`[MI] ${inst.id} at ${inst.key} was not saved: ${e}`); }
});

export function flush(inst) {
  if (!inst.dirty && !inst.stale) return;
  if (lates?.size) dropLate(inst);
  if (inst.cover) { saveCover(inst); inst.dirty = inst.stale = false; return; }
  const s = JSON.stringify(inst.serialize());
  if (s !== inst.saved) {
    if (s.length > MAX_BLOCK_DATA) {
      world.setDynamicProperty(overflowKey(inst), s);
      if (!inst.overflow) storeOf(inst).set("s", "@");
      inst.overflow = true;
    } else {
      storeOf(inst).set("s", s);
      if (inst.overflow) world.setDynamicProperty(overflowKey(inst), undefined);
      inst.overflow = false;
    }
    inst.saved = s;
  }
  inst.dirty = inst.stale = false;
}

function load(inst) {
  let s = storeOf(inst)?.get("s");
  if (s === "@") {
    inst.overflow = true;
    s = world.getDynamicProperty(overflowKey(inst));
  }
  inst.saved = s;
  if (lateOnes().has(lateKey(inst))) {
    const [id, ...rest] = (world.getDynamicProperty(lateKey(inst)) ?? "").split("\n");
    if (id === inst.id) { s = rest.join("\n"); inst.dirty = true; } else dropLate(inst);
  }
  if (typeof s !== "string") return;
  try { inst.deserialize(JSON.parse(s)); } catch (e) { console.error(`[MI] unreadable data in ${inst.id} at ${inst.key}: ${e}`); }
}

/** The instance for a block, created on first contact. */
export function instAt(block) {
  if (!block) return undefined;
  loadCovers();
  const { typeId } = block, hidden = covers.size ? covers.get(coverKey(block.dimension.id, block.x, block.y, block.z)) : undefined;
  if (!hidden && !types.has(typeId)) return undefined;
  const m = dimMap(block.dimension.id);
  const key = keyOf(block.x, block.y, block.z);
  let inst = m.get(key);
  if (inst) {
    if (inst.cover ? !types.has(typeId) : inst.id === baseId(typeId)) return inst;
    discard(inst, undefined, !!inst.cover);
  } else if (hidden && !types.has(typeId)) {
    inst = types.get(hidden.i)(block);
    inst.id = hidden.i;
    inst.cover = { n: hidden.n, s: hidden.s };
    m.set(key, inst);
    try { inst.deserialize(hidden.d); } catch (e) { console.error(`[MI] unreadable data behind ${typeId} at ${key}: ${e}`); }
    activate(inst, block);
    return inst;
  }
  inst = types.get(typeId)(block);
  m.set(key, inst);
  load(inst);
  activate(inst, block);
  return inst;
}

function activate(inst, block) {
  inst.block = block;
  inst.beat = clock.t;
  inst.live = true;
  live.add(inst);
  inst.forgetNeighbours();
  inst.rebind();
  inst.activated();
}

export function heartbeat(block) {
  const inst = instAt(block);
  if (!inst) return;
  inst.beat = clock.t;
  inst.block = block;
  if (!inst.live) activate(inst, block);
  else inst.rebind();
}

function park(inst) {
  // still readable when only the simulation distance moved away; otherwise the state waits in memory
  inst.live = false;
  live.delete(inst);
  inst.parked();
  try { if ((inst.dirty || inst.stale) && (inst.cover || (inst.block.isValid && baseId(inst.block.typeId) === inst.id))) flush(inst); else if (!inst.block.isValid) saveLate(inst); } catch { /* kept dirty */ }
}

export function discard(inst, player, drops = true) {
  if (inst.gone) return;
  if (inst.live) park(inst);
  inst.gone = true;
  const m = dims.get(inst.dim.id);
  if (m?.get(inst.key) === inst) m.delete(inst.key);
  if (inst.overflow) world.setDynamicProperty(overflowKey(inst), undefined);
  if (lates?.size) dropLate(inst);
  if (inst.cover) setCover(inst, undefined);
  inst.removed(player, drops);
}

/** onBreak also fires (later) when a script swaps one MI block for another; then the instance already matches the new block. */
export function blockBroken(block, player) {
  const inst = lookup(block.dimension.id, block.x, block.y, block.z);
  if (!inst || inst.cover) return;                 // the hidden pipe's own block just made room for the cover
  let now;
  try { now = baseId(block.typeId); } catch { now = undefined; }
  if (now !== inst.id) discard(inst, player);
}

/** Changes the block type while keeping the instance and its data. */
export function swapType(inst, id) {
  inst.id = id;
  if (inst.cover) { inst.dirty = true; flush(inst); return; }
  inst.block.setType(id);
  if (inst.overflow) world.setDynamicProperty(overflowKey(inst), undefined);
  inst.overflow = false;
  inst.saved = undefined;
  inst.dirty = true;
  inst.beat = clock.t;
  flush(inst);
}

/** Another block for the same instance; its id, states and data stay. */
export function standIn(inst, id) {
  inst.block.setPermutation(BlockPermutation.resolve(id, inst.block.permutation.getAllStates()));
  if (inst.overflow) world.setDynamicProperty(overflowKey(inst), undefined);
  inst.overflow = false;
  inst.saved = undefined;
  inst.dirty = true;
  inst.beat = clock.t;
  flush(inst);
}

const failures = new Map();
function report(inst, where, e) {
  const n = (failures.get(inst.id) ?? 0) + 1;
  failures.set(inst.id, n);
  if (n <= 3) console.error(`[MI] ${inst.id} at ${inst.key} failed in ${where}: ${e}\n${e?.stack ?? ""}`);
}

const FLUSH = 20, SLOW = 60;
function mainLoop() {
  const t = (clock.t = system.currentTick);
  const start = Date.now();
  for (const inst of live) {
    if (inst.calm && (t + inst.phase) % 5) continue;
    if (t - inst.beat > inst.limit || !inst.block.isValid) { park(inst); continue; }
    try {
      inst.tick(t);
      if ((inst.dirty && (t + inst.phase) % FLUSH === 0) || (inst.stale && (t + inst.phase) % SLOW === 0)) flush(inst);
    } catch (e) {
      let id;
      try { id = baseId(inst.block.typeId); } catch { /* unloaded this very tick */ }
      if (id === inst.id || inst.cover) report(inst, "tick", e);          // otherwise the block was just replaced; onBreak follows
    }
  }
  for (const fn of afterMachines) {
    try { fn(t); } catch (e) { console.error(`[MI] network phase: ${e}\n${e?.stack ?? ""}`); }
  }
  const ms = Date.now() - start;
  stats.ticks++;
  stats.ms += ms;
  if (ms > stats.worst) stats.worst = ms;
}
export function startLoop() { system.runInterval(mainLoop, 1); }
