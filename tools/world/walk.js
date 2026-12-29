// Walks through the showcase world as a player in creative mode does, with nothing loaded but what the player's own simulation distance loads:
// every multiblock whole, a click on every button of every screen seen, pictures put back.
import { system, world } from "@minecraft/server";
import { spawnSimulatedPlayer } from "@minecraft/server-gametest";
import { liveControllers } from "../machines/multiblock.js";
import { hostAt, hostFor, closeScreen, GUI } from "../ui/host.js";
import { isShown, short } from "../core/util.js";
import { stats, liveCount } from "../core/world.js";
import { SCREENS } from "../data/screens.js";

const log = (...a) => console.warn("SHOW " + a.join(" ")), wait = (n) => system.waitTicks(n);
world.afterEvents.worldLoad.subscribe(async () => {
  try {
    const dim = world.getDimension("overworld"); await wait(10);
    log("areas", world.tickingAreaManager.getAllTickingAreas().length);
    const seen = new Map(), t0 = Date.now(), s0 = system.currentTick; let p;
    const watch = system.runInterval(() => { for (const c of liveControllers()) { const k = `${c.id.split(":")[1]}`, o = seen.get(k) ?? seen.set(k, { first: system.currentTick }).get(k); if (c.matched) o.ok ??= system.currentTick; else if (o.ok) o.lost = (o.lost ?? 0) + 1; o.c = c; } }, 1);
    // simulated players load next to nothing, so small areas that come and go stand for a player who walks around: some of the structures lie across their edges
    const area = (n, x0, x1) => world.tickingAreaManager.createTickingArea(n, { dimension: dim, from: { x: x0, y: 0, z: -48 }, to: { x: x1, y: 0, z: 15 } });
    p = spawnSimulatedPlayer({ dimension: dim, x: 0.5, y: -60, z: 0.5 }, "Walker", "Creative");
    await area("a", -64, -9); await wait(60); await area("b", -8, 24); await wait(60); world.tickingAreaManager.removeTickingArea("a"); await wait(80); await area("c", 25, 64); await wait(60); await area("d", -64, -9); await wait(100);
    for (const c of liveControllers()) {
      hostFor(c, p).opened(p); await wait(1);
      log(c.matched ? "screen" : "WRONG broken", short(c.id), (c.screen?.keys ?? []).filter((k) => /text/.test(k)).map((k) => k.slice(0, 40)).join(" ; "), c.matched ? "" : JSON.stringify(c.missing(3).map((q) => [q.x, q.y, q.z, q.want, dim.getBlock(q)?.typeId]))); closeScreen(c);
    }
    system.clearRun(watch); if (seen.size !== 21) log("WRONG number of multiblocks", seen.size);
    for (const [k, o] of seen) log(o.ok === undefined ? "WRONG walk" : "walk", k, "whole after", (o.ok ?? NaN) - o.first, "lost", o.lost ?? 0, o.ok === undefined ? JSON.stringify(o.c.missing(3).map((m) => [m.x, m.y, m.z, m.want, dim.getBlock(m)?.typeId])) : "");
    // a real click first: look, use the entity, drop a picture
    const all = [...liveControllers()], m = all[0];
    p.teleport({ x: m.x + 0.5, y: -60, z: m.z + 3.5 }, { facingLocation: m.pos }); await wait(12);
    log("ms per tick", ((Date.now() - t0) / (system.currentTick - s0)).toFixed(1), "script", (stats.ms / stats.ticks).toFixed(2), "worst", stats.worst, "blocks", liveCount());
    const h = hostAt(m); log(h ? "entity over" : "WRONG no entity over", m.id);
    if (h) { p.interactWithEntity(h.entity); await wait(5); p.stopInteracting(); log(h.open ? "opened" : "WRONG not opened", m.viewers.size); }
    const v = m.screen?.jei;
    if (v) {
      for (let k = 0; k < 6; k++) {
        const i = [0, 1, 0, 1, 0, 1][k], slot = v.at[i], was = h.box.getItem(slot); if (!was) { log("button", i, "empty"); continue; }
        h.box.setItem(slot, undefined); dim.spawnItem(was, { x: p.location.x, y: p.location.y + 1.3, z: p.location.z }); await wait(3);
        log(h.box.getItem(slot) ? "button" : "WRONG button", i, "open", v.open, "back", !!h.box.getItem(slot), "pictures lying", dim.getEntities({ type: "minecraft:item" }).filter((e) => isShown(e.getComponent("minecraft:item").itemStack)).length);
      }
    }
    closeScreen(m);
  } catch (e) { log("ERROR", e, e.stack); }
  log("END");
});
