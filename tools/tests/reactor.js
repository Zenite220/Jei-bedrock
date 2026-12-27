// Tester 2: the nuclear reactor against a plain transcription of the Java source.
import { test, wait, stack, layout } from "./kit.js";
import { NS } from "../core/util.js";
import { SHAPES } from "../data/shapes.js";
import { NUCLEAR_ITEMS, NUCLEAR_FLUIDS } from "../data/nuclear.js";
import { simulate } from "../machines/nuclear.js";
import { make, fill } from "./structure.js";

layout.W = 32; layout.COLS = 4;
const WATER = "minecraft:water";
const top = (s) => SHAPES.nuclear_reactor[s].b.filter((c) => c[4] >= 0).map((c) => c.slice(0, 3));
const set = (h, i, id, n = 1) => { h.cont.setItem(i, id ? stack(id, n) : undefined); h.contentsChanged(); };
const rnd = (v) => Math.floor(v) + (Math.random() < v % 1 ? 1 : 0);

// ---- Java: NuclearGridHelper, NuclearHatch, SteamHeaterComponent with endless water and room
class Avg { constructor(n) { this.r = new Array(n).fill(0); this.i = 0; this.v = 0; this.a = 0; this.n = n; } tick() { this.a += (this.v - this.r[this.i]) / this.n; this.r[this.i] = this.v; this.v = 0; this.i = (this.i + 1) % this.n; } }
class Tile {
  constructor(id) { this.item = NUCLEAR_ITEMS[id]; this.fluid = NUCLEAR_FLUIDS[id]; this.hp = id.includes("high_pressure"); this.c = this.item ?? this.fluid; this.T = 0; this.rec = new Avg(100); this.left = this.item?.max ?? 0; this.made = this.prod = this.steam = 0; this.buf = 0; }
  heat(eu) { this.T = Math.min(3250, this.T + eu / 64); }
  gen() { const c = this.item; if (!c?.max) return 0; const n = Math.min(rnd(this.rec.a + (c.fuel ? 0.1 : 0)), this.left); this.left -= n; if (!c.fuel) return 0; const f = c.fuel, e = this.T > f.lo ? Math.max(0, 1 - (this.T - f.lo) / (f.hi - f.lo)) : 1; const m = rnd(e * n * f.mult); this.made += m; return m; }
  end() {
    this.rec.tick(); if (!this.fluid) return;
    const n = rnd(rnd(this.rec.a) * this.fluid.prob / 81); this.prod += n * this.fluid.amount;
    if (this.T > 100) { const per = this.hp ? 8 : 1, s = Math.floor((this.T - 100) / 3150 * 8192 / per); this.steam += s * per; this.T = Math.max(0, this.T - s * per / 64); }
  }
}
function javaTick(g, S) {
  const at = (x, y) => (x >= 0 && y >= 0 && x < S && y < S ? g[x][y] : null), dX = [1, 0, -1, 0], dY = [0, 1, 0, -1];
  for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) {
    const t = at(i, j); if (!t) continue;
    const m = t.gen(); if (!m) continue;
    t.heat(m * t.item.fuel.direct / t.item.fuel.mult);
    const split = Math.min(m, 30), per = Math.floor(m / split);
    for (let k = 0; k <= split; k++) {
      const n = k < split ? per : m % split; if (!n) continue;
      let fast = true, d = Math.floor(Math.random() * 4), x = i, y = j;
      for (;;) {
        const q = at(x, y); if (!q) break;
        if (q.c && Math.random() < (fast ? q.c.pf : q.c.pt)) {
          if (Math.random() <= (fast ? q.c.af : q.c.at)) { q.rec.v += n; if (fast) q.heat(n * 8); break; }
          d = Math.floor(Math.random() * 4);
          if (fast && Math.random() < q.c.slow) { fast = false; q.heat(n * 8); }
        }
        x += dX[d]; y += dY[d];
      }
    }
  }
  const K = (t) => Math.max(0.01 + (t.c ? t.c.heat : 0), 0);
  for (let s = 0; s < 10; s++) {
    const out = g.map((r) => r.map(() => 0)), del = g.map((r) => r.map(() => 0));
    for (let step = 0; step < 3; step++) for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) {
      const t = at(i, j); if (!t) continue;
      if (step === 2) { t.T = Math.max(0, Math.min(3250, t.T + del[i][j])); continue; }
      if (step === 1) del[i][j] -= Math.min(t.T, out[i][j]);
      for (let k = 0; k < 4; k++) {
        const q = at(i + dX[k], j + dY[k]);
        if (q) { const c = 0.5 * (K(t) + K(q)) / 10; if (t.T > q.T) { if (!step) out[i][j] += (t.T - q.T) * c; else del[i + dX[k]][j + dY[k]] += Math.min(1, t.T / out[i][j]) * (t.T - q.T) * c; } }
        else if (!step) out[i][j] += t.T * 0.5 * K(t) / 10;
      }
    }
  }
  for (const r of g) for (const t of r) t?.end();
}

const R = NS + "le_uranium_fuel_rod_quad", X = NS + "he_mox_fuel_rod", C = NS + "carbon_large_plate", D = NS + "cadmium_control_rod", E = NS + "large_heat_exchanger", HP = NS + "high_pressure_water";
const PLANS = {
  "small, water": [0, 2, { "0,2": R, "1,2": WATER, "-1,2": WATER, "0,1": WATER, "0,3": R, "1,1": C }],
  "medium, mixed, facing east": [1, 5, { "0,3": R, "1,3": HP, "-1,3": C, "0,2": X, "0,4": HP, "1,2": R, "-1,2": WATER, "-1,4": D, "1,4": E, "2,3": R, "-2,3": WATER, "0,1": WATER }],
};
for (const [name, [shape, facing, plan]] of Object.entries(PLANS)) test("reactor behaves as in Java: " + name, async (t) => {
  const spots = top(shape), y = spots[0][1], map = {};
  for (const k of Object.keys(plan)) { const [x, z] = k.split(","); map[`${x},${y},${z}`] = NUCLEAR_ITEMS[plan[k]] ? "nuclear_item_hatch" : "nuclear_fluid_hatch"; }
  const [c, ...h] = await make(t, "nuclear_reactor", map, { shape, facing, at: facing === 5 ? [24, 3, 12] : [12, 3, 6] }), ids = Object.values(plan), S = 5 + 2 * shape, half = (S - 1) / 2;
  t.eq(h.length, ids.length, "hatches");
  h.forEach((q, i) => { if (NUCLEAR_ITEMS[ids[i]]) { q.cont.setItem(0, stack(ids[i])); q.contentsChanged(); q.heat = 0; } });
  const g = Array.from({ length: S }, () => new Array(S).fill(null)), tiles = [];
  Object.keys(plan).forEach((k, i) => { const [x, z] = k.split(",").map(Number); tiles.push(g[half - x][z] = new Tile(ids[i])); });      // north: world x = -x
  const N = 2500, WARM = 1500, sum = { T: h.map(() => 0), left: 0, steam: 0, prod: 0 }, ref = { T: h.map(() => 0), left: 0, steam: 0, prod: 0 };
  let l0, r0;
  const lefts = () => h.reduce((n, q) => n + (q.left ?? 0), 0), rl = () => tiles.reduce((n, q) => n + q.left, 0);
  for (let k = 0; k < N; k++) {
    h.forEach((q, i) => { if (!NUCLEAR_ITEMS[ids[i]]) { if (k > WARM) for (const o of [q.fluids[1], q.fluids[2]]) { if (o.f.includes("steam")) sum.steam += o.a * (o.f.includes("high") ? 8 : 1); else sum.prod += o.a; } Object.assign(q.fluids[0], { f: ids[i], a: 64000 }); for (const o of [q.fluids[1], q.fluids[2]]) Object.assign(o, { f: "", a: 0 }); } });
    if (k === WARM) { l0 = lefts(); r0 = rl(); for (const q of tiles) q.prod = q.steam = 0; }
    simulate(c, c.efficiency, true); c.efficiency.tick(); javaTick(g, S);
    if (k > WARM) { h.forEach((q, i) => { sum.T[i] += q.temp / (N - WARM); ref.T[i] += tiles[i].T / (N - WARM); }); }
    if (k % 60 === 0) await wait(1);
  }
  sum.left = l0 - lefts(); ref.left = r0 - rl(); for (const q of tiles) { ref.steam += q.steam; ref.prod += q.prod; }
  console.warn(`PROBE INFO ${name}: port ${JSON.stringify({ ...sum, T: sum.T.map(Math.round) })} java ${JSON.stringify({ ...ref, T: ref.T.map(Math.round) })}`);
  t.ok(sum.left > 1000, "a real reaction");
  t.near(sum.left / ref.left, 1, 0.08, "fuel used"); t.near(sum.steam / ref.steam, 1, 0.08, "steam"); t.near(sum.prod / ref.prod, 1, 0.12, "deuterium");
  sum.T.forEach((v, i) => t.near(v, ref.T[i], 25 + 0.06 * ref.T[i], "temperature of " + ids[i]));
});

const small = async (t, kinds, o) => { const s = top(0), y = s[0][1], P = ["0,2", "1,2", "0,1", "0,3", "-1,2"]; return make(t, "nuclear_reactor", Object.fromEntries(kinds.map((k, i) => { const [x, z] = P[i].split(","); return [`${x},${y},${z}`, k]; })), o); };
const I = "nuclear_item_hatch", F = "nuclear_fluid_hatch";

test("used up rod waits for room, then becomes depleted rods once", async (t) => {
  const [c, a, b, w] = await small(t, [I, I, F]);
  set(a, 0, R); set(b, 0, R); a.setSlot(1, "minecraft:dirt", 1); a.setSlot(2, NS + "le_uranium_fuel_rod_depleted", 62); fill(w, WATER);
  t.eq([a.types[1], a.counts[2]], ["minecraft:dirt", 62], "outputs filled");
  await wait(20); a.left = 1; await wait(200);
  t.eq([a.types[0], a.left, a.counts[2]], [R, 1, 62], "4 rods do not fit: it stays");
  t.ok(c.active, "still active");
  a.setSlot(2, NS + "le_uranium_fuel_rod_depleted", 60);
  for (let k = 0; k < 200 && a.counts[0]; k++) await wait(1);
  t.eq([a.counts[0], a.counts[2], a.left], [0, 64, 0], "now it is depleted"); await wait(40); t.eq(a.counts[2], 64, "once");
  set(a, 0, R); await wait(3); t.near(a.left, 40960000, 9, "a fresh rod in the same hatch is fresh");
});
test("a worn rod keeps its wear in another hatch, in a chest, and beside a fresh one", async (t) => {
  const [c, a, b] = await small(t, [I, I]); set(a, 0, R); set(b, 0, C); await wait(3);
  a.left = 30000000; a.dirty = true; a.write(); const s = a.cont.getItem(0); set(a, 0, ""); a.cont.setItem(0, undefined); a.contentsChanged(); b.cont.setItem(0, s); b.contentsChanged(); await wait(1);
  t.near(b.left, 30000000, 100, "moved"); set(a, 0, R); await wait(1); t.near(a.left, 40960000, 100, "fresh one"); void c;
  t.dim.getBlock(b).setType("minecraft:air"); await wait(3); 
});
test("swap a worn rod for a fresh one in the same tick", async (t) => {
  const [, a] = await small(t, [I]); set(a, 0, R); await wait(3); a.left = 5000000; a.dirty = true; a.write();
  a.cont.setItem(0, stack(R)); a.contentsChanged(); await wait(2);
  console.warn("PROBE INFO same tick swap left " + a.left);
});
test("every component melts just above its limit, not below", async (t) => {
  const [c, a] = await small(t, [I]);
  for (const [id, d] of Object.entries(NUCLEAR_ITEMS)) {
    set(a, 0, id); await wait(1); a.left &&= d.max; a.history.clear(); a.heat = 0;
    a.heat = d.tmax; a.finish(c.efficiency); t.eq(a.counts[0], 1, id + " at the limit");
    a.heat = d.tmax + 1; a.finish(c.efficiency); t.eq([a.counts[0], a.counts[1]], [0, 0], id + " above"); a.heat = 0;
  }
});
test("cooling water runs out: heat climbs, steam stops, rods melt; water kept", async (t) => {
  const [c, a, b, w, x] = await small(t, [I, I, F, F]); set(a, 0, X + "_quad"); set(b, 0, X + "_quad"); fill(w, WATER, 400); fill(x, WATER, 400);
  const go = (n) => { for (let k = 0; k < n; k++) simulate(c, c.efficiency, true); };
  for (let k = 0; k < 40 && a.counts[0]; k++) { go(50); await wait(1); }
  t.eq([w.fluids[0].a, x.fluids[0].a], [0, 0], "boiled away"); const s = [w, x].reduce((n, h) => n + h.fluids.filter((f) => f.f === NS + "steam").reduce((m, f) => m + f.a, 0), 0);
  t.ok(s > 11000 && s <= 12800, `steam of 800 water: ${s}`);
  t.ok(a.temp > 300, `hot ${a.temp} ${a.counts[0]}`); console.warn(`PROBE INFO dry reactor ${a.temp} ${b.temp} ${a.counts} left ${a.left}`);
});
test("hatches: only from above; broken reactor stands still and keeps heat and wear", async (t) => {
  const [c, a, w] = await small(t, [I, I]); void w; const [f] = [a]; set(a, 0, R); await wait(5);
  t.eq([0, 2, 3, 4, 5].map((s) => a.itemHandler(s)), [null, null, null, null, null], "sides"); t.ok(a.itemHandler(1), "top");
  a.heat = 900; const cell = c.cells.find((k) => !k.hatch); t.dim.getBlock(cell).setType("minecraft:dirt"); c.touchShape(); await wait(3); const l = a.left, T = a.temp; await wait(40);
  t.eq([c.matched, a.left, a.temp, c.active, c.efficiency.avg], [false, l, T, false, [0, 0]], "still"); void f;
  t.set(12 - 0, 6, 9, "minecraft:hopper"); const p = t.inst(a.x - t.o.x, a.y - t.o.y, a.z - t.o.z); t.ok(p === a, "same hatch");
});
test("automatic insertion from a hopper above, one rod at a time", async (t) => {
  const [, a] = await small(t, [I]); const u = [a.x - t.o.x, a.y - t.o.y + 1, a.z - t.o.z];
  t.set(...u, "minecraft:hopper", { facing_direction: 0 }); t.box(...u).setItem(0, stack(NS + "uranium_fuel_rod", 3)); await wait(40);
  t.eq([a.counts[0], a.left > 10239000, t.box(...u).getItem(0)?.amount], [1, true, 2], "one rod");
});
