// Works together with "Project Energistics", the Bedrock port of Applied Energistics 2, when it is in the same world.
//   ME wires    Its network consists of its own blocks only. So a cable of that add-on stands where an ME wire is placed, and this port remembers
//               that it is one, with up to two of its pipes in the same block. The machinery is that of pipes behind another block.
//   Energy      Its acceptor, controller, charger and inscriber take energy by a script event and answer how much they took.
//   EU tunnels  Blocks beside its cables; they look for each other along the cables.
// Items need nothing: its buses and pattern providers know the containers of the machines. For liquids see fluid.js.
import { ItemStack, system, world } from "@minecraft/server";
import { NS, BE, DX, DY, DZ, OPP, drop, heldItem, isCreative, inventoryOf, actionBar, tr } from "../core/util.js";
import { Inst, clock, covers, coverKey, discard, instAt, lookup, setCover } from "../core/world.js";
import { energyHandler } from "../core/neighbours.js";
import { here } from "./join.js";
import { CABLES, DEVICES, TAKERS, TUNNEL, TUNNEL_EU } from "../data/ae2.js";

export const AE = "applied_energistics_2:";
const SUPERCONDUCTOR = 4;
const wireOf = Object.fromEntries(Object.entries(CABLES).map(([w, c]) => [c, w]));
const devices = new Set(DEVICES), takers = new Set(TAKERS);
const CABLE = /^applied_energistics_2:(\w+?)_(?:glass|covered|smart|covered_dense|smart_dense)_cable$/;
const SIDE = ["cd", "cu", "cn", "cs", "cw", "ce"];          // states of its cables: 0 nothing, 1 connected, 2 a part sits there
const ACTS = new Set(["interface", "pattern_provider", "import_bus", "storage_bus", "export_bus", "cable_interface", "cable_pattern_provider", "item_p2p_tunnel"].map((x) => AE + x));
export const isWire = (id) => id in wireOf;

const GIVES = new Set(["interface", "pattern_provider", "export_bus", "cable_interface", "cable_pattern_provider"].map((x) => AE + x));
/** Whether something on the side `d` reaches into this block: a part on a cable that faces it, or an interface. */
export function touches(inst, d, wary = false) {
  if (!here.ae2) return false;
  let b;
  try { b = inst.dim.getBlock({ x: inst.x + DX[d], y: inst.y + DY[d], z: inst.z + DZ[d] }); } catch { /* not loaded */ }
  if (!b || !b.typeId.startsWith(AE)) return false;
  return ACTS.has(b.typeId) || (CABLE.test(b.typeId) && (wary || b.permutation.getState(AE + SIDE[OPP[d]]) === 2));
}
export function touched(inst, wary) { for (let d = 0; d < 6; d++) if (touches(inst, d, wary)) return true; return false; }
/** Somebody is about to put a bus here. The cable shows it a moment after the bus has begun to work, so the machines around are told now. */
export function expectBus(id, { dimension, x, y, z }) {
  if (!here.ae2 || !ACTS.has(id)) return;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
    const inst = lookup(dimension.id, x + i, y + j, z + k);
    if (inst) { inst.wary = clock.t + 60; inst.nextSide = 0; inst.calm = false; }
  }
}

// ------------------------------------------------------------------ ME wires
export const cableOf = (type) => ({ n: CABLES[type], s: {} });
export const wiresWork = () => here.ae2;
/** The sides on which the cable reaches out. */
export function wireArms(block) {
  let m = 0;
  try { for (let d = 0; d < 6; d++) if (block.permutation.getState(AE + SIDE[d])) m |= 1 << d; } catch { /* not a cable any more */ }
  return m;
}
/** Buses, terminals and covers belong to the other add-on; it only drops them when its cable is broken. */
export function wireHoldsParts(block) {
  try { return SIDE.some((s) => block.permutation.getState(AE + s) === 2) || block.permutation.getState(AE + "fc") === 1; } catch { return false; }
}
/** Whether the click was on the cable and not on something attached to it (selection box of its glass cable: the middle 4 pixels). */
export const ofCable = (at) => [at.x, at.y, at.z].every((c) => c > 0.37 && c < 0.63);
// However the cable is broken, an item of it falls out. That one goes: the ME wire falls in its place. Either can come first, and an explosion throws them about.
let gone = [], fallen = [];                                 // [{t, id: the cable, dim, x, y, z}] wires broken a moment ago; [{t, id, entity}] cables that fell a moment ago
const LATE = 40, REACH = 3;
const near = (w, e) => { const l = e.location; return e.dimension.id === w.dim && Math.hypot(l.x - w.x, l.y - w.y, l.z - w.z) < REACH; };
function takeOne(entity) {
  const stack = entity.getComponent("minecraft:item").itemStack;
  if (stack.amount > 1) { stack.amount--; entity.dimension.spawnItem(stack, entity.location); }
  entity.remove();
}
function broken(host, player) {
  const w = { t: clock.t, id: host.cover.n, dim: host.dim.id, ...host.pos };
  discard(host, player, true);
  if (player && isCreative(player)) return;
  const i = fallen.findIndex((f) => f.id === w.id && f.entity.isValid && near(w, f.entity));
  if (i >= 0) takeOne(fallen.splice(i, 1)[0].entity);
  else gone.push(w);
}
/** The block of a wire is not what it was. */
export function followWire(host, block) {
  const id = block.typeId;
  if (isWire(id)) {                                         // painted by a colour applicator
    const n = host.wire;
    n.type = wireOf[id];
    if (host.nodes.length === 1) host.id = NS + n.type;
    setCover(host, cableOf(n.type));
  } else if (here.ae2 && id !== "minecraft:moving_block") broken(host);
}
function wireAt(dimension, p) {
  if (!covers.has(coverKey(dimension.id, p.x, p.y, p.z))) return undefined;
  const h = lookup(dimension.id, p.x, p.y, p.z) ?? instAt(dimension.getBlock(p));
  return h?.wire && h.cover ? h : undefined;
}
function dropped({ entity }) {
  if ((!gone.length && !covers.size) || !entity.isValid || entity.typeId !== "minecraft:item") return;
  const id = entity.getComponent("minecraft:item")?.itemStack?.typeId;
  if (!isWire(id)) return;
  const i = gone.findIndex((w) => w.id === id && near(w, entity));
  if (i >= 0) { gone.splice(i, 1); takeOne(entity); } else fallen.push({ t: clock.t, id, entity });
}

// ------------------------------------------------------------------ energy
const REPLY = NS + "ae2_reply_", EVERY = 10, LEAST = 1000, WAIT = 60;
const feeds = new Map();                                    // block -> Feed
let asked = 0;
/** What cables of this mod bring to one block of the other add-on. It is sent in one go twice a second; what is not taken stays here. */
class Feed {
  constructor(block) { this.block = block; this.held = 0; this.sent = 0; this.room = LEAST; this.used = clock.t; this.at = 0; this.id = ""; }
  get ins() { return true; }
  get ext() { return false; }
  can() { return true; }
  extract() { return 0; }
  receive(max, simulate) {
    this.used = clock.t;
    const n = Math.min(max, Math.floor((this.room - this.held - this.sent) / BE));
    if (n <= 0) return 0;
    if (!simulate) this.held += n * BE;
    return n;
  }
  send() {
    if (this.sent) {
      if (clock.t - this.at > WAIT) { this.held += this.sent; this.sent = 0; }      // nobody answered
      return;
    }
    if (!this.held) return;
    const { x, y, z, dimension } = this.block;
    this.id = REPLY + (asked++).toString(36);
    this.sent = this.held;
    this.held = 0;
    this.at = clock.t;
    system.sendScriptEvent("ae2bridge:core_receive", `2${this.id} ${JSON.stringify({ blockLocation: { d: dimension.id, x, y, z }, receiveType: "energy", receiveAmount: this.sent })}`);
  }
  answer(got) {
    got = Math.max(0, Math.min(this.sent, Math.floor(got) || 0));
    this.room = got === this.sent ? Math.min(this.room * 4, 1e13) : Math.max(LEAST, got * 2);
    this.held += this.sent - got;
    this.sent = 0;
  }
}
function feedOf(block) {
  const key = coverKey(block.dimension.id, block.x, block.y, block.z);
  let f = feeds.get(key);
  if (!f) feeds.set(key, (f = new Feed(block)));
  f.block = block;
  return f;
}
/** See machineAt in neighbours.js. For a pipe, a bus or interface is a chest: the one in the block of the pipe, where both meet. */
export function ae2At(block, inst, d) {
  if (!here.ae2) return undefined;
  if (takers.has(block.typeId)) return { energy: feedOf(block), items: null };
  return inst.station && touches(inst, d) ? { items: GIVES.has(block.typeId) ? inst.fromNet : inst.station } : undefined;
}

// ------------------------------------------------------------------ EU P2P tunnel (EnergyP2PTunnelPart)
const MEMORY = AE + "memory_card", LINK = "mi:tunnel", LOOK = 100, FAR = 6000;
const tunnels = new Set();
export class Tunnel extends Inst {
  constructor(block) { super(block); this.f = 0; this.end = false; this.held = 0; this.outs = []; this.look = 0; }
  serialize() { return { f: this.f, ...(this.end ? { o: 1 } : {}), ...(this.held ? { e: this.held } : {}) }; }
  deserialize(o) { this.f = o.f ?? 0; this.end = !!o.o; this.held = o.e ?? 0; }
  activated() { tunnels.add(this); this.look = clock.t + 20 + (this.phase % 20); }
  parked() { tunnels.delete(this); }
  toStack() { return new ItemStack(TUNNEL, 1); }
  neighbourChanged() { this.forgetNeighbours(); }
  removed(player, drops = true) { if (drops && !(player && isCreative(player))) drop(this.dim, TUNNEL, 1, this.pos); }
  /** The tunnels at the other end that are there right now. */
  ends() { return this.outs.filter((o) => o.live && !o.gone && o.end && o.f === this.f); }
  energyHandler() {
    const me = this;
    return (this.h ??= {
      can: (tier) => tier === SUPERCONDUCTOR,
      get ins() { return !me.end; },
      get ext() { return me.end; },
      receive: (max, simulate) => (this.end ? 0 : this.pass(max, simulate)),
      extract: (max, simulate) => { const n = this.end ? Math.min(max, this.held) : 0; if (n && !simulate) { this.held -= n; this.stale = true; } return n; },
    });
  }
  pass(max, simulate) {
    const l = this.ends();
    if (!l.length || max <= 0) return 0;
    const each = Math.floor(max / l.length);
    let over = max - each * l.length, total = 0;
    for (const o of l) {
      const n = Math.max(0, Math.min(each + over, TUNNEL_EU - o.held));
      over += each - n;
      if (!simulate && n) { o.held += n; o.stale = true; }
      total += n;
    }
    return total;
  }
  tick(t) {
    this.calm = !this.held;
    if (this.end && this.held) for (let d = 0; d < 6 && this.held; d++) {      // cables fetch it themselves; everything else beside the way out gets it
      const h = energyHandler(this, d);
      if (h?.ins && h.can(SUPERCONDUCTOR)) this.held -= h.receive(this.held, false);
      this.stale = true;
    }
    if (t < this.look || this.end || !this.f || !here.ae2) return;
    this.look = t + LOOK;
    system.runJob(follow(this));
  }
}
const colour = (id) => CABLE.exec(id)?.[1];
const joins = (a, b) => { const x = colour(a), y = colour(b); return !x || !y || x === y || x === "fluix" || y === "fluix"; };
const inNet = (id) => id.startsWith(AE) && (CABLE.test(id) || devices.has(id));
/** Walks along the cables from one tunnel and finds the ends with its number. */
function* follow(from) {
  const { dim } = from, seen = new Set([from.key]), found = new Set(), queue = [[from.x, from.y, from.z, ""]];
  let whole = true;
  for (let i = 0; i < queue.length && i < FAR; i++) {
    const [x, y, z, id] = queue[i];
    for (let d = 0; d < 6; d++) {
      const p = { x: x + DX[d], y: y + DY[d], z: z + DZ[d] }, key = `${p.x},${p.y},${p.z}`;
      if (seen.has(key)) continue;
      let b;
      try { b = dim.getBlock(p); } catch { /* not loaded */ }
      if (!b) { whole = false; continue; }
      const next = b.typeId;
      if (next === TUNNEL && id) { seen.add(key); const o = instAt(b); if (o?.end && o.f === from.f) found.add(o); continue; }
      if (!inNet(next) || (id && !joins(id, next))) continue;
      seen.add(key);
      queue.push([p.x, p.y, p.z, next]);
    }
    if (i % 32 === 31) yield;
  }
  if (from.gone) return;
  if (!whole) for (const o of from.outs) found.add(o);       // part of the way is not loaded: what was joined stays joined
  from.outs = [...found];
}
/** Memory card: sneaking, it takes the number of a tunnel, which becomes the way in; on others it makes them the ways out. */
export function useMemoryCard(player, tunnel) {
  const card = heldItem(player);
  if (card?.typeId !== MEMORY || tunnel.gone) return;
  if (player.isSneaking) {
    if (!tunnel.f || tunnel.end) { tunnel.f = 1 + Math.floor(Math.random() * 0xffffff); tunnel.end = false; }
    card.setDynamicProperty(LINK, tunnel.f);
    inventoryOf(player).setItem(player.selectedSlotIndex, card);
    actionBar(player, tr("be.TunnelSaved", number(tunnel.f)));
  } else {
    const f = card.getDynamicProperty(LINK);
    if (!f) { actionBar(player, tr("be.TunnelEmpty")); return; }
    if (tunnel.f === f && !tunnel.end) { actionBar(player, tr("be.TunnelIn", number(f), String(tunnel.ends().length))); return; }
    tunnel.f = f;
    tunnel.end = true;
    for (const o of tunnels) if (o.f === f) o.look = 0;
    actionBar(player, tr("be.TunnelOut", number(f)));
  }
  tunnel.dirty = true;
  tunnel.calm = false;
}
const number = (f) => f.toString(16).toUpperCase().padStart(6, "0");
export const takesMemoryCard = (id, inst) => id === MEMORY && inst instanceof Tunnel;

export function startAe2() {
  world.afterEvents.worldLoad.subscribe(() => {
    if (!here.ae2) return;
    world.afterEvents.entitySpawn.subscribe((e) => { try { dropped(e); } catch (err) { console.error(`[MI] ME wire item: ${err}\n${err?.stack}`); } });
    world.afterEvents.playerBreakBlock.subscribe(({ block, dimension, player, brokenBlockPermutation }) => {
      if (!isWire(brokenBlockPermutation.type.id)) return;
      const h = wireAt(dimension, block);
      if (h && !isWire(block.typeId)) broken(h, player);
    });
    system.afterEvents.scriptEventReceive.subscribe(({ id, message }) => {
      if (!id.startsWith(REPLY)) return;
      for (const f of feeds.values()) if (f.sent && f.id === id) { let o; try { o = JSON.parse(message.slice(1)); } catch { /* nothing taken */ } f.answer(o?.amount); return; }
    }, { namespaces: [NS.slice(0, -1)] });
    system.runInterval(() => {
      for (const [key, f] of feeds) {
        if (f.block.isValid && takers.has(f.block.typeId)) f.send();
        else if (clock.t - f.used > 1200) feeds.delete(key);
      }
      if (gone.length) gone = gone.filter((w) => clock.t - w.t < LATE);
      if (fallen.length) fallen = fallen.filter((f) => clock.t - f.t < LATE);
    }, EVERY);
  });
}
