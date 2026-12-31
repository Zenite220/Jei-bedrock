// A block with one to three pipes (PipeBlockEntity). One pipe is an ordinary block with a state per side;
// two or three pipes share the invisible block pipe_bundle and are drawn by an entity.
import { BlockPermutation } from "@minecraft/server";
import { PIPES } from "../data/pipes.js";
import { SHAPES } from "../data/pipe_shapes.js";
import { NS, short, full, DX, DY, DZ, OPP, drop, spawn, isCreative } from "../core/util.js";
import { Inst, clock, swapType, instAt, isManaged, managedAt, setCover, flush } from "../core/world.js";
import { neighbour, energyHandler, fluidHandler, itemHandler } from "../core/neighbours.js";
import { showEntity, hideEntity } from "../core/visual.js";
import { seeThrough } from "./camouflage.js";
import { pipeAt } from "../compat/pipez.js";
import { cableOf, wiresWork, wireArms, touches } from "../compat/ae2.js";
import { here } from "../compat/join.js";
import { IN, IN_OUT, OUT, queue, link, unlink, resolve } from "./network.js";

const ORDER = new Map(Object.keys(PIPES).map((k, i) => [k, i]));
/** An ME wire comes first: the cable that stands for it lies in the middle of the block. */
const first = (a, b) => (b.kind === "me") - (a.kind === "me") || ORDER.get(a.type) - ORDER.get(b.type);
const STATES = ["mi:down", "mi:up", "mi:north", "mi:south", "mi:west", "mi:east"];
export const BUNDLE = NS + "pipe_bundle";
/** The same with a small container, for pipes joined to a bus or interface of Applied Energistics 2. That add-on reaches containers only. */
export const STATION = NS + "pipe_station";
const isBundle = (id) => id === BUNDLE || id === STATION;
const CLOSED = { isValid: true, size: 0 }, BOX = Array.from({ length: 9 }, (_, i) => i);
export const FILTER_SLOTS = 21;
/** All pipe blocks at work. */
export const hosts = new Set();

export class Node {
  constructor(host, type) {
    this.host = host;
    this.type = type;
    this.kind = PIPES[type].k;
    this.tier = PIPES[type].tier;
    this.links = 0;
    this.conns = {};       // direction -> connection
    this.amount = 0;
    this.fluid = "";
    this.net = null;
  }
  canConnect(d) {
    if (this.kind === "me") return false;                    // the cable that stands for it does that
    const h = this.kind === "electricity" ? energyHandler(this.host, d) : this.kind === "fluid" ? fluidHandler(this.host, d) : itemHandler(this.host, d);
    return !!h && (this.kind !== "electricity" || h.can(this.tier));
  }
  /** A fluid pipe at a machine takes and gives from the start; a tank is only filled until the wrench says otherwise, as before. */
  atTank(d) { return !!fluidHandler(this.host, d)?.tank; }
  /** What connects without a wrench: cables, and fluid pipes to machines. */
  autoConnect(d) { if (this.kind === "electricity" || (this.kind === "fluid" && !this.atTank(d))) return this.connect(d); }
  connect(d) {
    if (this.conns[d] || !this.canConnect(d)) return undefined;
    const c = this.kind === "electricity" ? {} : this.kind === "fluid" ? { m: this.atTank(d) ? IN : IN_OUT, p: 0 } : { m: IN, w: true, ip: 0, ep: -10, f: [], u: null };
    this.conns[d] = c;
    if (this.net) this.net.ends = null;
    return c;
  }
  disconnect(d) {
    const c = this.conns[d];
    if (!c) return;
    delete this.conns[d];
    if (this.net) this.net.ends = null;
    if (c.u) drop(this.host.dim, c.u[0], c.u[1], this.host.pos);
  }
  /** What a wrench does to an arm: in, in and out, out, gone. */
  cycle(d) {
    const c = this.conns[d];
    if (!c) return;
    const order = this.kind === "fluid" && !this.atTank(d) ? [IN_OUT, IN, OUT] : [IN, IN_OUT, OUT];
    if (this.kind !== "electricity" && order.indexOf(c.m) < 2) c.m = order[order.indexOf(c.m) + 1];
    else this.disconnect(d);
  }
  save() {
    const c = {};
    for (const [d, x] of Object.entries(this.conns)) {
      c[d] = this.kind === "electricity" ? 1 : this.kind === "fluid" ? [x.m, x.p] : [x.m, x.w ? 1 : 0, x.ip, x.ep, x.f.map((i) => (i ? short(i) : 0)), ...(x.u ? [short(x.u[0]), x.u[1]] : [])];
    }
    return [this.type, this.links, c, this.amount, short(this.fluid)];
  }
  load([, links, conns, amount, fluid]) {
    this.links = links;
    this.amount = amount;
    this.fluid = full(fluid);
    for (const [d, x] of Object.entries(conns)) {
      this.conns[d] = this.kind === "electricity" ? {} : this.kind === "fluid" ? { m: x[0], p: x[1] } : { m: x[0], w: !!x[1], ip: x[2], ep: x[3], f: x[4].map((i) => (i ? full(i) : "")), u: x[5] ? [full(x[5]), x[6]] : null };
    }
  }
}

const placed = [];                                          // new pipes that still have to look around
export class PipeHost extends Inst {
  constructor(block) {
    super(block);
    this.limit = 45;
    const t = short(block.typeId);
    this.nodes = PIPES[t] ? [new Node(this, t)] : [];
    this.fresh = true;
    this.shown = undefined;
    this.nextLook = 0;
    this.open = block.typeId === STATION;
    this.box = undefined;
    this.nextSide = 0;
    const me = this;
    /** The side of a pipe towards a bus or interface, see ae2At. */
    this.station = { get c() { return me.box?.isValid ? me.box : CLOSED; }, cap: (_i, max) => max, done() {}, ins: () => (me.box?.isValid ? BOX : []), ext: () => (me.box?.isValid ? BOX : []) };
    this.fromNet = { get c() { return me.station.c; }, cap: () => 0, done() {}, ins: () => [], ext: this.station.ext };      // an interface or export bus takes nothing back
  }
  rebind() { if (this.open && !this.cover && !this.box?.isValid) this.box = this.block.getComponent("minecraft:inventory")?.container; }
  /** The block that suits what is in it. */
  settle(open = this.open) {
    if (!this.nodes.length) return;
    const id = open ? STATION : this.nodes.length > 1 ? BUNDLE : NS + this.nodes[0].type;
    if (id === this.id) return;
    this.shut();
    this.open = open;
    if (!this.byEntity()) hideEntity(this, "pipe_bundle");
    swapType(this, id);
    this.rebind();
    this.shown = undefined;
    this.nextLook = 0;
    this.refresh();
  }
  /** Before the block goes: what waits in its container falls out. */
  shut() {
    if (!this.box?.isValid) return;
    for (const i of BOX) { const s = this.box.getItem(i); if (s) { this.box.setItem(i, undefined); spawn(this.dim, s, this.pos); } }
    this.box = undefined;
  }
  /** The ME wire in this block, if there is one. */
  get wire() { return this.nodes[0]?.kind === "me" ? this.nodes[0] : undefined; }
  nodeOf(type) { return this.nodes.find((n) => n.type === type); }
  serialize() { return { p: this.nodes.map((n) => n.save()) }; }
  deserialize(o) {
    this.fresh = false;
    this.nodes = o.p.filter((x) => PIPES[x[0]]).map((x) => { const n = new Node(this, x[0]); n.load(x); return n; });
  }
  activated() {
    hosts.add(this);
    for (const n of this.nodes) if (n.kind !== "me") queue(n);
    if (this.fresh) {
      this.fresh = false;
      this.dirty = true;
      // one after the other: each brings the pipes beside it here, and a long row placed in one tick would go too deep
      placed.push(this);
      if (placed.length === 1) for (let i = 0; i < placed.length; i++) {
        const h = placed[i];
        try { for (const n of h.nodes) h.initNode(n); h.updateConnections(); h.refresh(); } catch (e) { console.error(`[MI] new pipe at ${h.key}: ${e}\n${e?.stack}`); }
        if (i === placed.length - 1) placed.length = 0;
      }
    } else {
      for (const n of this.nodes) for (let d = 0; d < 6; d++) {
        if (!(n.links & (1 << d))) continue;
        const b = this.blockAt(d);
        if (b && !(isManaged(b.typeId) ? PIPES[short(b.typeId)] || isBundle(b.typeId) : managedAt(b))) { n.links &= ~(1 << d); this.dirty = true; }
      }
    }
    this.nextLook = clock.t + 10;
    this.shown = undefined;
    this.refresh();
  }
  parked() { hosts.delete(this); for (const n of this.nodes) n.net?.dissolve(); }
  blockAt(d) { try { return this.dim.getBlock({ x: this.x + DX[d], y: this.y + DY[d], z: this.z + DZ[d] }); } catch { return undefined; } }
  initNode(n) {
    if (n.kind === "me") return;
    for (let d = 0; d < 6; d++) {
      const b = this.blockAt(d);
      if (b && managedAt(b)) instAt(b);           // a pipe placed in the same tick may not have announced itself yet
      link(n, d, false);
      n.autoConnect(d);
    }
  }

  // ------------------------------------------------------------ changes
  canAdd(type) { return this.nodes.length < 3 && !this.nodeOf(type) && !(PIPES[type].k === "me" && (this.wire || this.cover)); }
  add(type) {
    const n = new Node(this, type);
    this.nodes.push(n);
    this.nodes.sort(first);
    this.settle();
    if (n.kind !== "me") queue(n);
    this.initNode(n);
    this.updateConnections();
    this.connectionsChanged();
    this.calm = false;
  }
  /** Removes one pipe with its upgrades; the caller hands out the pipe item. */
  remove(n) {
    for (let d = 0; d < 6; d++) { unlink(n, d); n.disconnect(d); }
    n.net?.dissolve();
    this.nodes.splice(this.nodes.indexOf(n), 1);
    if (this.nodes.length) this.settle();
    if (n.kind === "me" && this.cover) this.dress(undefined);
    if (this.nodes.length) this.connectionsChanged();
    resolve();
  }
  /** updateConnections of the three node classes. */
  updateConnections() {
    let linked = 0;
    for (const n of this.nodes) linked |= n.links;
    let changed = false;
    for (const n of this.nodes) for (const k of Object.keys(n.conns)) {
      const d = +k;
      if (n.kind === "electricity") {
        const b = this.blockAt(d);
        if (!b || n.canConnect(d) || (managedAt(b) && !instAt(b)?.live)) continue;
      } else if (!(linked & (1 << d))) continue;
      n.disconnect(d);
      changed = true;
    }
    if (changed) this.connectionsChanged();
  }
  connectionsChanged() { this.dirty = true; if (this.live) this.refresh(); }
  neighbourChanged() { this.forgetNeighbours(); this.updateConnections(); }
  removed(player, drops = true) {
    hideEntity(this, "pipe_bundle");
    for (const n of this.nodes) {
      for (let d = 0; d < 6; d++) {
        const o = n.links & (1 << d) ? neighbourNode(this, n.type, d) : undefined;
        if (o) { o.links &= ~(1 << OPP[d]); o.net?.dissolve(); o.host.connectionsChanged(); }
        if (drops) n.disconnect(d);
      }
      if (drops && !(player && isCreative(player))) drop(this.dim, NS + n.type, 1, this.pos);
    }
  }

  // ------------------------------------------------------------ appearance
  /** Hides the pipes behind another block, or shows them again (undefined). */
  dress(cover) {
    if (cover && this.open) this.settle(false);
    if (cover ? !seeThrough(cover) : this.nodes.length < 2) hideEntity(this, "pipe_bundle");
    setCover(this, cover);
    if (cover) this.block.setPermutation(BlockPermutation.resolve(cover.n, cover.s));
    else { this.block.setType(this.id); this.dirty = true; flush(this); }
    this.shown = undefined;
    this.refresh();
  }
  /** Bundles and pipes behind glass are drawn by an entity. */
  byEntity() { return this.open ? true : this.wire ? this.nodes.length > 1 : this.cover ? seeThrough(this.cover) : this.nodes.length > 1; }
  mask(n) { let m = n.kind === "me" ? this.arms ?? 0 : n.links; for (const d in n.conns) m |= 1 << d; return m; }
  /** PipePartBuilder.getRenderType */
  renderType(slot, d) {
    const n = this.nodes[slot];
    if (n.kind === "me") return 0;
    if (n.conns[d]) return 1;
    if (!(n.links & (1 << d))) return 0;
    let before = 0;
    for (let i = 0; i < slot; i++) if (this.mask(this.nodes[i]) & (1 << d)) before++;
    if (slot === 1 && before === 0) return 2;
    if (slot === 2 && before === 0) return d % 2 === 0 ? 3 : 2;
    if (slot === 2 && before === 1) return 4;
    return 1;
  }
  /** Taken away and placed again by a script within one tick: the same pipe for us, but its new block shows no arms. */
  placedAgain() {
    if (this.byEntity() || this.cover || this.block.typeId !== this.id) return;
    const p = this.block.permutation;
    if (this.shown !== undefined && STATES.every((s, d) => p.getState(s) === ((this.shown & (1 << d)) !== 0))) return;
    this.shown = undefined;
    this.refresh();
  }
  refresh() {
    if (!this.cover && this.block.typeId !== this.id) { this.shown = undefined; return; }      // replaced within this tick
    if (this.wire && this.nodes.length === 1) return;
    if (!this.byEntity()) {
      if (this.cover || !this.nodes.length) return;
      const m = this.mask(this.nodes[0]);
      if (m === this.shown) return;
      let p = this.block.permutation;
      for (let d = 0; d < 6; d++) p = p.withState(STATES[d], (m & (1 << d)) !== 0);
      this.block.setPermutation(p);
      this.beat = clock.t;
      this.shown = m;
    } else { this.nextLook = Math.min(this.nextLook, clock.t + 1); this.calm = false; }
  }
  tick(t) {
    this.calm = true;
    if (this.wire && !this.cover && wiresWork()) this.dress(cableOf(this.wire.type));
    if ((here.ae2 || here.pipez || this.open) && t >= this.nextSide && !this.cover) {
      this.nextSide = t + 20;
      const open = this.nodes.some((n) => n.kind === "item" && Object.keys(n.conns).some((d) => touches(this, +d) || pipeAt(this, +d)));
      if (open !== this.open) this.settle(open);
    }
    if (t < this.nextLook) { this.calm = this.nextLook - t > 5; return; }
    if (!this.byEntity()) return;
    this.nextLook = t + (this.wire ? 20 : 100);
    if (this.wire) this.arms = wireArms(this.block);
    const p = {};
    for (let i = 0; i < 3; i++) {
      const n = this.nodes[i];
      let a = 0;
      for (let d = 5; n && d >= 0; d--) a = a * 5 + this.renderType(i, d);
      p["mi:t" + i] = n && n.kind !== "me" ? ORDER.get(n.type) + 1 : 0;
      p["mi:a" + i] = a;
    }
    showEntity(this, "pipe_bundle", p);
  }

  // ------------------------------------------------------------ which part was clicked
  parts() {
    const l = [];
    this.nodes.forEach((n, slot) => {
      const [centre, arms] = SHAPES[slot];
      l.push({ n, d: undefined, boxes: centre });
      for (let d = 0; d < 6; d++) { const r = this.renderType(slot, d); if (r) l.push({ n, d, boxes: arms[d][r] }); }
    });
    return l;
  }
  /** The first pipe part on the line from the player's eyes through the clicked point. */
  hit(eye, point, face) {
    const o = [(eye.x - this.x) * 16, (eye.y - this.y) * 16, (eye.z - this.z) * 16];
    const v = [(point.x - this.x) * 16 - o[0], (point.y - this.y) * 16 - o[1], (point.z - this.z) * 16 - o[2]];
    let best, near = Infinity;
    let parts = this.parts();
    if (this.wire && this.nodes.length > 1) {                // only the small middle of the cable can be clicked: the pipe closest to that line is meant, never the wire
      parts = parts.filter((p) => p.n.kind !== "me");
      const len = Math.hypot(...v), away = (b) => { const c = [0, 1, 2].map((i) => (b[i] + b[i + 3]) / 2 - o[i]), k = c.reduce((s, x, i) => s + x * v[i], 0) / len; return Math.sqrt(Math.max(0, c.reduce((s, x) => s + x * x, 0) - k * k)); };
      for (const p of parts) p.far = Math.min(...p.boxes.map(away));
      parts.sort((a, b) => (b.d !== undefined && !!b.n.conns[b.d]) - (a.d !== undefined && !!a.n.conns[a.d]) || a.far - b.far);
      face = -1;
    }
    for (const p of parts) for (const b of p.boxes) {
      let lo = 0, hi = Infinity;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(v[i]) < 1e-9) { if (o[i] < b[i] || o[i] > b[i + 3]) hi = -1; continue; }
        const a = (b[i] - o[i]) / v[i], c = (b[i + 3] - o[i]) / v[i];
        lo = Math.max(lo, Math.min(a, c));
        hi = Math.min(hi, Math.max(a, c));
      }
      if (lo <= hi && lo < near) { near = lo; best = p; }
    }
    // the outline is a little wider than the pipe: a near miss counts for the arm on the clicked side, else for the centre
    return best ?? parts.find((p) => p.d === face) ?? parts[0];
  }
}
const neighbourNode = (host, type, d) => { const n = neighbour(host, d)?.inst; return n?.nodes ? n.nodeOf(type) : undefined; };
