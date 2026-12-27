// Pipe networks. A network exists only in memory; every node saves its links, its connections, the network's
// fluid and its share of the contents, so networks are rebuilt from the loaded pipes.
import { TIERS, FLUID_NODE_MB, ITEM_BASE, ITEM_INTERVAL, PIPE_UPGRADES } from "../data/pipes.js";
import { DX, DY, DZ, OPP, shuffle } from "../core/util.js";
import { lookup, onNetworkPhase } from "../core/world.js";
import { energyHandler, fluidHandler, itemHandler } from "../core/neighbours.js";
import { entryMatches, isPlain } from "../core/itemstore.js";
import { insert, take } from "../core/items.js";

export const IN = 0, IN_OUT = 1, OUT = 2;          // BLOCK_IN: the pipe puts into the block
const inserts = (c) => c.m !== OUT, extracts = (c) => c.m !== IN;

export const networks = new Set();
const pending = new Set();
export const queue = (node) => pending.add(node);

/** The node of the same type in the neighbouring block, if that block is loaded. */
export function nodeBeside(node, d) {
  const h = node.host, o = lookup(h.dim.id, h.x + DX[d], h.y + DY[d], h.z + DZ[d]);
  return o?.live && o.nodes ? o.nodeOf(node.type) : undefined;
}

export class Net {
  constructor(node) {
    this.type = node.type;
    this.kind = node.kind;
    this.tier = node.tier;
    this.nodes = new Set();
    this.fluid = node.fluid;
    this.amount = 0;
    this.shared = -1;
    this.ends = null;
    this.wait = 0;
    this.moved = 0;
    this.window = 0;
    this.rate = 0;
    networks.add(this);
  }
  add(node) {
    this.nodes.add(node);
    node.net = this;
    this.amount += node.amount;
    this.ends = null;
    this.shared = -1;
    if (!this.fluid && node.fluid) this.fluid = node.fluid;
  }
  capacity() { return this.nodes.size * (this.kind === "electricity" ? TIERS[this.tier].max : FLUID_NODE_MB); }
  /** FluidNetwork.isEmpty */
  isEmpty(onlyFluid) {
    if (!this.fluid) return true;
    return !onlyFluid && this.amount === 0 && this.complete();
  }
  complete() {
    for (const n of this.nodes) for (let d = 0; d < 6; d++) if (n.links & (1 << d) && !nodeBeside(n, d)) return false;
    return true;
  }
  setFluid(fluid) {
    if (this.fluid === fluid) return true;
    if (!this.complete()) return false;
    this.amount = 0;
    this.fluid = fluid;
    this.share();
    for (const n of this.nodes) { n.fluid = fluid; n.host.touch(); }
    return true;
  }
  /** Spreads the contents evenly over the nodes, for saving. */
  share() {
    let left = this.amount, count = this.nodes.size;
    for (const n of this.nodes) {
      const k = Math.floor(left / count--);
      left -= k;
      if (n.fluid !== this.fluid) { n.fluid = this.fluid; n.host.touch(); }
      if (n.amount !== k) { n.amount = k; n.host.stale = true; }
    }
    this.shared = this.amount;
  }
  absorb(other) {
    for (const n of other.nodes) { n.net = this; this.nodes.add(n); }
    this.amount += other.amount;
    this.ends = null;
    this.shared = -1;
    networks.delete(other);
  }
  /** Splits into single nodes; the next network phase joins whatever still belongs together. */
  dissolve() {
    this.share();
    for (const n of this.nodes) { n.net = null; if (n.host.live && !n.host.gone) pending.add(n); }
    networks.delete(this);
  }
  endpoints() {
    if (!this.ends) {
      this.ends = [];
      for (const node of this.nodes) for (const d in node.conns) this.ends.push({ node, host: node.host, d: +d, c: node.conns[d] });
    }
    return this.ends;
  }
  tick(t) {
    if (this.kind === "electricity") this.tickElectricity();
    else if (this.kind === "fluid") this.tickFluid();
    else if (--this.wait <= 0) { this.wait = ITEM_INTERVAL; this.tickItems(); }
    if (t % 20 === 0) {
      this.rate = this.window / 20;
      this.window = 0;
      if (this.amount !== this.shared) this.share();
    }
  }

  // ------------------------------------------------------------ electricity
  tickElectricity() {
    const l = [];
    for (const e of this.endpoints()) {
      const h = energyHandler(e.host, e.d);
      if (h?.can(this.tier)) l.push(h);
    }
    if (!l.length) return;
    const max = TIERS[this.tier].max;
    const got = this.amount < this.capacity() ? spread(EXTRACT_EU, l, Math.min(max, this.capacity() - this.amount)) : 0;
    this.amount += got;
    const put = spread(RECEIVE_EU, l, Math.min(max, this.amount));
    this.amount -= put;
    this.window += Math.max(got, put);
  }

  // ------------------------------------------------------------ fluids
  tickFluid() {
    const targets = [];
    const tanks = [];
    for (const e of this.endpoints()) {
      const h = fluidHandler(e.host, e.d);
      if (!h) continue;
      if (!this.fluid && extracts(e.c)) this.fluid = h.peek();
      if (e.c.m === IN_OUT && h.tank) tanks.push(h.tank);
      else targets.push({ h, p: e.c.p, i: inserts(e.c), x: extracts(e.c) });
    }
    const f = this.fluid;
    if (!f || !(targets.length || tanks.length)) return;
    // tanks connected both ways join the network's capacity
    let capacity = this.capacity();
    const joined = [];
    for (const k of tanks) {
      if (k.claimed || k.d.cr || (k.amount && k.res !== f)) continue;
      k.claimed = true;
      joined.push(k);
      this.amount += k.amount;
      capacity += k.capacity(f);
    }
    let moved = 0;
    if (targets.length) {
      targets.sort((a, b) => b.p - a.p);
      moved = byPriority((g, m, s) => (g.x ? g.h.drain(f, m, s) : 0), targets, capacity - this.amount);
      this.amount += moved;
      const put = byPriority((g, m, s) => (g.i ? g.h.fill(f, m, s) : 0), targets, this.amount);
      this.amount -= put;
      moved = Math.max(moved, put);
    }
    joined.sort((a, b) => b.capacity(f) - a.capacity(f));
    let before = 0;
    for (const k of joined) {
      const cap = k.capacity(f), n = Math.min(this.amount, Math.ceil((this.amount * cap) / (capacity - before)));
      before += cap;
      this.amount -= n;
      k.claimed = false;
      if (n !== k.amount) { k.amount = n; k.res = n ? f : ""; k.changed(); }
    }
    this.window += moved;
  }

  // ------------------------------------------------------------ items
  tickItems() {
    const sources = [], targets = [];
    for (const e of this.endpoints()) {
      if (extracts(e.c)) { const h = itemHandler(e.host, e.d); if (h && !h.sink) sources.push({ e, h }); }
    }
    this.moved = 0;
    if (!sources.length) return;
    const buckets = new Map();
    for (const e of this.endpoints()) {
      if (!inserts(e.c)) continue;
      const h = itemHandler(e.host, e.d);
      if (!h) continue;
      let b = buckets.get(e.c.ip);
      if (!b) buckets.set(e.c.ip, (b = [[], []]));
      b[e.c.w ? 0 : 1].push({ e, h, refused: new Set() });
    }
    for (const [, [white, black]] of [...buckets].sort((a, b) => b[0] - a[0])) {
      shuffle(white);
      shuffle(black);
      const swap = white.length && black.length && Math.random() >= white.length / (white.length + black.length);
      targets.push(...(swap ? black : white), ...(swap ? white : black));
    }
    sources.sort((a, b) => a.e.c.ep - b.e.c.ep);
    for (const s of sources) {
      while (targets.length && s.e.c.ep > targets[targets.length - 1].e.c.ip) targets.pop();
      if (!targets.length) break;
      let left = ITEM_BASE + (s.e.c.u ? PIPE_UPGRADES[s.e.c.u[0]] * s.e.c.u[1] : 0);
      for (const i of s.h.ext()) {
        if (left <= 0) break;
        const stack = s.h.get ? s.h.get(i) : s.h.c.getItem(i);
        if (!stack || !passes(s.e, stack)) continue;
        const kind = isPlain(stack, s.e.host) ? stack.typeId : undefined;
        let have = Math.min(s.h.has?.(i) ?? stack.amount, left);
        for (const g of targets) {
          if (g.e.c === s.e.c || (kind && g.refused.has(kind)) || !passes(g.e, stack)) continue;
          const n = insert(g.h, stack, have);
          if (n < have && kind && stack.maxAmount > 1) g.refused.add(kind);   // full for this item: do not look again this round
          if (!n) continue;
          take(s.h, i, n);
          this.moved += n;
          left -= n;
          have -= n;
          if (!have) break;
        }
      }
    }
  }
}
const passes = ({ c, host }, stack) => c.f.some((e) => e && entryMatches(e, stack, host)) === c.w;

const EXTRACT_EU = (h, m, s) => h.extract(m, s), RECEIVE_EU = (h, m, s) => (h.ins ? h.receive(m, s) : 0);
/** transferForTargets: whoever can take least is served first, the rest is shared equally. */
function spread(op, targets, max) {
  if (max <= 0) return 0;
  if (targets.length === 1) return op(targets[0], max, false);
  let l = [], all = 0, moved = 0;
  for (const g of targets) { const n = op(g, max, true); if (n) { l.push({ g, n }); all += n; } }
  if (all <= max) { for (const x of l) moved += op(x.g, x.n, false); return moved; }        // enough for everybody: no need to share
  l = shuffle(l).sort((a, b) => a.n - b.n);
  for (let i = 0; i < l.length; i++) {
    const share = Math.floor((max - moved) / (l.length - i));
    if (share) moved += op(l[i].g, share, false);
  }
  return moved;
}
function byPriority(op, targets, max) {
  let moved = 0;
  for (let i = 0; i < targets.length; ) {
    let j = i + 1;
    while (j < targets.length && targets[j].p === targets[i].p) j++;
    moved += spread(op, targets.slice(i, j), max - moved);
    i = j;
  }
  return moved;
}

/** Joins loaded nodes that have no network yet. */
export function resolve() {
  if (!pending.size) return;
  for (const start of pending) {
    if (start.net || !start.host.live || start.host.gone) continue;
    let net = new Net(start);
    net.add(start);
    const stack = [start];
    while (stack.length) {
      const n = stack.pop();
      for (let d = 0; d < 6; d++) {
        if (!(n.links & (1 << d))) continue;
        const o = nodeBeside(n, d);
        if (!o || o.net === net) continue;
        const f = o.net ? o.net.fluid : o.fluid;
        if (!(o.links & (1 << OPP[d])) || (f && net.fluid && f !== net.fluid)) {   // the other side changed while this one was not loaded
          n.links &= ~(1 << d);
          o.links &= ~(1 << OPP[d]);
          n.host.connectionsChanged();
          o.host.connectionsChanged();
          continue;
        }
        if (!o.net) { net.add(o); stack.push(o); continue; }
        const [big, small] = o.net.nodes.size > net.nodes.size ? [o.net, net] : [net, o.net];
        const fluid = big.fluid || small.fluid;
        big.absorb(small);
        big.fluid = fluid;
        net = big;
      }
    }
  }
  pending.clear();
}

/** PipeNetworkManager.addLink. Without force only networks with the same fluid join. */
export function link(node, d, force) {
  if (node.links & (1 << d)) return false;
  const o = nodeBeside(node, d);
  if (!o) return false;
  resolve();
  const a = node.net, b = o.net;
  if (a !== b && a.fluid !== b.fluid) {
    if (!force) return false;
    const fluid = a.isEmpty(true) ? b.fluid : b.isEmpty(true) ? a.fluid : a.isEmpty(false) ? b.fluid : b.isEmpty(false) ? a.fluid : null;
    if (fluid === null) return false;
    a.fluid = b.fluid = fluid;
  }
  node.links |= 1 << d;
  o.links |= 1 << OPP[d];
  if (a !== b) { if (a.nodes.size >= b.nodes.size) a.absorb(b); else b.absorb(a); }
  o.host.connectionsChanged();
  node.host.connectionsChanged();
  return true;
}
export function unlink(node, d) {
  if (!(node.links & (1 << d))) return;
  node.links &= ~(1 << d);
  node.net?.dissolve();
  const o = nodeBeside(node, d);
  if (o) { o.links &= ~(1 << OPP[d]); o.net?.dissolve(); o.host.connectionsChanged(); }
  node.host.connectionsChanged();
}

onNetworkPhase((t) => {
  resolve();
  for (const n of networks) n.tick(t);
});
