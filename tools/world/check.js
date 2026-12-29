// Looks at the finished showcase world after it was opened again: is everything there, whole and working?
import { BlockTypes, ItemTypes, system, world } from "@minecraft/server";
import { instAt } from "../core/world.js";
import { NS, short } from "../core/util.js";
import { MACHINES } from "../data/machines.js";
import { SHAPES } from "../data/shapes.js";
import { FLUIDS } from "../data/fluids.js";
import { LIQUIDS } from "../data/liquids.js";
import { PIPES } from "../data/pipes.js";
import { NAMES } from "../data/book.js";

const log = (...a) => console.warn("SHOW " + a.join(" "));
world.afterEvents.worldLoad.subscribe(async () => {
  try {
    const dim = world.getDimension("overworld"); log("spawn", JSON.stringify(world.getDefaultSpawnLocation()), "time", world.getTimeOfDay(), "areas", world.tickingAreaManager.getAllTickingAreas().length);
    await world.tickingAreaManager.createTickingArea("check", { dimension: dim, from: { x: -72, y: 0, z: -48 }, to: { x: 71, y: 0, z: 111 } });
    await system.waitTicks(100);
    const seen = {}, items = new Set(), ctrl = [], works = [], still = [];
    for (let x = -60; x <= 60; x++) { for (let z = -46; z <= 108; z++) for (let y = -62; y < -44; y++) {
      const b = dim.getBlock({ x, y, z }), id = b?.typeId; if (!id || id === "minecraft:air") continue;
      if (id.startsWith(NS)) { (seen[short(id)] ??= []).push([x, y, z]); const m = MACHINES[short(id)] && instAt(b); if (m) { if (SHAPES[short(id)] || short(id) === "large_tank") ctrl.push(m); if (m.crafter) (m.crafter.recipe ? works : still).push(short(id)); } }
      if (id === "minecraft:barrel") { const c = b.getComponent("minecraft:inventory").container; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s) items.add(s.typeId); } }
    } await system.waitTicks(1); }
    const all = BlockTypes.getAll().map((b) => b.id).filter((i) => i.startsWith(NS)).map(short).filter((i) => !/(_with_pipe|_with_bus|me_wire|p2p_tunnel)$|^pipe_(bundle|station)$/.test(i)), no = all.filter((i) => !seen[i]);
    log(no.length ? "WRONG missing" : "blocks", no.length ? no : `${all.length} of ${all.length}`);
    log(ctrl.every((m) => m.matched) && ctrl.length === 21 ? "multiblocks" : "WRONG multiblocks", ctrl.length, ctrl.filter((m) => !m.matched).map((m) => m.id));
    log(still.length ? "WRONG idle" : "working", works.length, still);
const real = new Set(ItemTypes.getAll().map((x) => x.id)), no_ = (i) => LIQUIDS[i] || FLUIDS[i] || /(me_wire|p2p_tunnel)$/.test(i), gone = Object.keys(NAMES).filter((i) => real.has(i) && !items.has(i) && !no_(i)), odd = [...items].filter(no_); log(gone.length || odd.length ? "WRONG items" : "items", items.size, gone, odd);
    const cut = Object.keys(PIPES).filter((i) => !i.endsWith("me_wire") && !seen[i]?.some((p) => { const s = dim.getBlock({ x: p[0], y: p[1], z: p[2] }).permutation.getAllStates(); return s["mi:north"] && s["mi:south"]; }));
    log(cut.length ? "WRONG not joined" : "all pipes and cables joined", cut);
    const busy = {}; for (const [id, l] of Object.entries(seen)) if (MACHINES[id]) for (const p of l) { const m = instAt(dim.getBlock({ x: p[0], y: p[1], z: p[2] })); if (m.active) busy[id] = 1; }
    log("active", Object.keys(busy).join(" "));
    for (const c of ctrl) if (c.id.endsWith("nuclear_reactor")) log("reactor", JSON.stringify(c.view.hatches.map((h) => [h.types?.[0] ?? "", Math.round(h.temp), h.fluids[0]?.a])));
    for (const [id, l] of Object.entries(seen)) log("MAP", id, JSON.stringify(l));
    log("entities", JSON.stringify(dim.getEntities().reduce((o, e) => ({ ...o, [e.typeId]: (o[e.typeId] ?? 0) + 1 }), {})));
  } catch (e) { log("ERROR", e, e.stack); }
  log("END");
});
