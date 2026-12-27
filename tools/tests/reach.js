// Pure data, no engine: which items can a survival player make, step by step, with machines and voltages that exist by then?
import { RECIPES } from "../data/recipes.js";
import { CRAFT } from "../data/book.js";
import { MACHINES } from "../data/machines.js";
import { SHAPES } from "../data/shapes.js";
import { HAMMER_RECIPES, HAMMERS } from "../data/gear.js";
import { ORES, UPGRADES } from "../data/misc.js";
import { FLUIDS } from "../data/fluids.js";
import { NUCLEAR_ITEMS, NUCLEAR_FLUIDS } from "../data/nuclear.js";
import { STATIONS } from "../data/book.js";
import { WORLD } from "./progress_world.js";

export const NS = "modern_industrialization:";
const list = (x) => (typeof x === "string" ? [x] : x);
const TIER = { lv: 0, mv: 1, hv: 2, ev: 3, superconductor: 4 };
/** -> { round of each thing made, how it is made, recipes that can never run } */
export function reach(vanilla) {
  const at = new Map(), how = new Map(), has = (i) => at.has(i) || (!i.startsWith(NS) && vanilla(i));
  const give = (i, r, by) => { if (!has(i)) { at.set(i, r); how.set(i, by); return true; } return false; };
  const machine = {};                                       // recipe type -> [max EU per tick, coil limit]
  const boost = () => { let b = 0; for (const [id, eu] of Object.entries(UPGRADES)) if (has(id)) b = Math.max(b, eu * 64); return b; };
  const built = (id) => { const s = SHAPES[id]; return !s ? [0] : s.flatMap((x, k) => (x.p.every((p) => p.some(has)) ? [k] : [])); };
  const power = () => {                                     // the highest voltage with a generator, a cable and an input hatch
    let v = -1;
    for (const [id, d] of Object.entries(MACHINES)) if (d.k === "generator" && has(NS + id)) v = Math.max(v, d.tier);
    return v;
  };
  const best = (type) => {
    let most = 0, ways = [];
    for (const s of STATIONS[type] ?? []) {
      const id = s.replace(NS, ""), d = MACHINES[id];
      if (!d || !has(s)) continue;
      const shapes = built(id); if (!shapes.length) continue;
      if (d.k === "steam") { if (has(NS + "bronze_boiler")) { most = Math.max(most, d.max); ways.push(id); } }
      else if (d.k === "mb_steam") { if (has(NS + "bronze_fluid_input_hatch")) { most = Math.max(most, 8); ways.push(id); } }
      else if (power() >= 0) { if (d.k === "mb_electric" && !Object.keys(TIER).some((t) => has(NS + t + "_energy_input_hatch"))) continue; const m = Math.min(d.max + boost(), d.coils ? Math.max(...shapes.map((k) => d.coils[k])) : Infinity); most = Math.max(most, m); ways.push(id); }
    }
    return most;
  };
  for (const id of [...WORLD, "minecraft:water", "minecraft:lava"]) give(id, 0, "world");
  const nuke = [...Object.entries(NUCLEAR_ITEMS).map(([k, v]) => [k, v.fuel?.product]), ...Object.entries(NUCLEAR_FLUIDS).map(([k, v]) => [k, v.product])].filter(([, p]) => typeof p === "string");
  for (let round = 1; round < 200; round++) {
    let more = false;
    const found = [], put = (i, by) => found.push([i, by]);
    for (const [ore, v] of Object.entries(ORES)) if (has(ore)) put(v[1], "mined");
    for (const [kind, rs] of Object.entries(CRAFT)) for (const r of rs) if (!has(r[2]) && r[1].every((x) => list(x[0]).some(has))) put(r[2], kind);
    if (has(NS + "forge_hammer")) for (const r of HAMMER_RECIPES) if (r[1].some(has) && (!r[3] || HAMMERS.some(has))) put(r[4], "forge_hammer");
    for (const [type, rs] of Object.entries(RECIPES)) {
      const max = best(type); if (!max) continue;
      for (const r of rs) if (r[1] <= max && r[3].every((x) => list(x[0]).some(has)) && r[5].every((x) => has(x[0]))) for (const o of [...r[4], ...r[6]]) put(o[0], `${type} ${r[1]} EU/t`);
    }
    if ((has(NS + "bronze_boiler") || has(NS + "steel_boiler"))) put(NS + "steam", "boiler");
    if (has(NS + "nuclear_reactor") && built("nuclear_reactor").length && has(NS + "nuclear_item_hatch") && has(NS + "nuclear_fluid_hatch")) for (const [a, b] of nuke) if (has(a)) put(b, "reactor");
    for (const [f, v] of Object.entries(FLUIDS)) if (v.b && has(f)) put(v.b, "bucket");
    for (const [i, by] of found) more = give(i, round, by) || more;
    if (!more) break;
  }
  const dead = [];
  for (const [type, rs] of Object.entries(RECIPES)) { const max = best(type); for (const r of rs) if (r[1] > max || !r[3].every((x) => list(x[0]).some(has)) || !r[5].every((x) => has(x[0]))) dead.push(`${type}/${r[0]} ${r[1]} of ${max}`); }
  for (const rs of Object.values(CRAFT)) for (const r of rs) if (!r[1].every((x) => list(x[0]).some(has))) dead.push("craft " + r[0]);
  return { at, how, dead, has };
}
