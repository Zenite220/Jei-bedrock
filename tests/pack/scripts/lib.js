// A tiny test runner for a real server. Every line that starts with "@@" is read by run_server.py.
import { ItemStack, system, world } from "@minecraft/server";
import { routers } from "../registry.js";
import { keyOf } from "../common.js";
import { PART } from "./part.js";

export const log = (...a) => console.warn("@@ " + a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
export const wait = (n) => new Promise((r) => system.runTimeout(r, n));
export const Y = 100;
export let D;
export const at = (x, z, y = Y) => D.getBlock({ x, y, z });
export const inv = (b) => b.getComponent("minecraft:inventory")?.container;
export const stack = (id, n = 1) => new ItemStack(id.includes(":") ? id : `minecraft:${id}`, n);
export const MR = "modularrouters:";
export const router = (b) => routers.get(keyOf(b.dimension, b.location));
export const items = () => D.getEntities({ type: "minecraft:item" });
export const clearItems = () => items().forEach((e) => e.remove());
export const dump = (c) => {
  const o = {};
  for (let i = 0; i < c.size; i++) {
    const s = c.getItem(i);
    if (s) o[i] = `${s.typeId.replace(/^minecraft:|^modularrouters:/, "")}x${s.amount}`;
  }
  return o;
};
/** Everything of one kind in the test area: containers, item entities and players. For finding lost or copied items. */
export const count = (id, containers) => {
  let n = 0;
  const each = (c) => { for (let i = 0; i < c.size; i++) if (c.getItem(i)?.typeId === id) n += c.getItem(i).amount; };
  for (const c of containers) if (c) each(c);
  for (const e of items()) { const s = e.getComponent("minecraft:item").itemStack; if (s.typeId === id) n += s.amount; }
  for (const p of world.getAllPlayers()) each(p.getComponent("minecraft:inventory").container);
  return n;
};

let passed = 0;
const failures = [];
const checker = (name) => {
  const eq = (what, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) passed++;
    else {
      failures.push(`${name}: ${what}`);
      log("FAIL", `${name}: ${what} | got ${JSON.stringify(got)} | want ${JSON.stringify(want)}`);
    }
    return ok;
  };
  return { eq, ok: (what, value) => eq(what, !!value, true) };
};

export function runTests(tests, setup) {
  world.afterEvents.worldLoad.subscribe(async () => {
    try {
      D = world.getDimension("overworld");
      D.runCommand("gamerule doMobSpawning false");
      D.runCommand("tickingarea add 0 0 0 95 0 95 test true");
      for (let i = 0; i < 300; i++) {
        await wait(2);
        try { if ([0, 16, 32, 48, 64, 80, 95].every((x, _, all) => all.every((z) => D.getBlock({ x, y: Y, z })))) break; } catch { /* not loaded yet */ }
      }
      if (!world.getDynamicProperty("floor")) {
        for (let x = 0; x < 96; x += 32) for (let z = 0; z < 96; z += 32) {
          D.runCommand(`fill ${x} 99 ${z} ${x + 31} 99 ${z + 31} stone`);
          D.runCommand(`fill ${x} 100 ${z} ${x + 31} 120 ${z + 31} air`);
        }
        world.setDynamicProperty("floor", true);
      }
      await setup?.();
      const share = /^(\d)of(\d)$/.exec(PART); // "2of3": every third test, for several servers side by side
      const chosen = share ? tests.filter((_, i) => i % Number(share[2]) === Number(share[1]) - 1) : tests.filter((t) => PART === "" || (PART === "1" ? t.parallel : PART === "2" ? !t.parallel : t.name.includes(PART)));
      await Promise.all(chosen.filter((t) => t.parallel).map(one));
      for (const t of chosen.filter((t) => !t.parallel)) await one(t);
    } catch (e) {
      failures.push("runner");
      log("FAIL runner", String(e), e.stack);
    }
    log(`RESULT ${passed} checks passed, ${failures.length} failed`);
    log("DONE");
  });
}
async function one({ name, run }) {
  try {
    await run(checker(name));
  } catch (e) {
    failures.push(name);
    log("FAIL", `${name} threw ${e}`, e.stack ?? "");
  }
}

/** Nine Distributor Modules, each with a full Bulk Item Filter and eight targets: about the most a router can hold. */
export async function fillUp(container) {
  const { readSettings, writeSettings } = await import("../settings.js");
  const { describe, writeFilter } = await import("../filters.js");
  const { ItemTypes } = await import("@minecraft/server");
  const types = ItemTypes.getAll().filter((i) => i.id.startsWith("minecraft:") && i.id.length > 20).slice(0, 54);
  const bulk = writeFilter(stack(`${MR}bulk_item_filter`), { items: types.map((i) => ({ t: i.id })) });
  for (let i = 1; i <= 9; i++) {
    const m = stack(`${MR}distributor_module`);
    m.nameTag = `Module number ${i}`;
    container.setItem(i, writeSettings(m, { ...readSettings(m), filter: { 0: describe(bulk) }, augments: [["stack", 6], ["range_up", 24]],
      targets: Array.from({ length: 8 }, (_, k) => ({ d: "minecraft:overworld", x: 10 + k, y: 100, z: 1000 + i, f: "north", n: "tile.chest.name" })) }));
  }
}
export const contents = (container) => Array.from({ length: container.size }, (_, i) => container.getItem(i)).map((i) => i && [i.typeId, i.amount, i.nameTag, i.maxAmount === 1 ? Object.fromEntries(i.getDynamicPropertyIds().sort().map((k) => [k, i.getDynamicProperty(k)])) : 0]).slice(0, 15);
