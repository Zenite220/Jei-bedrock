// Tester 7, second part: item tags of the mod, villager spawn eggs, creative mode, commands.
import { ItemStack } from "@minecraft/server";
import { test, wait, stack, click, layout } from "./kit.js";
import { NS } from "../core/util.js";
import { TRADER } from "../player/industrialist.js";
layout.W = 32; layout.COLS = 3;
const info = (...a) => console.warn("PROBE INFO " + a.join(" ")), inv = (p) => p.getComponent("minecraft:inventory").container;
const craft = async (t, x, grid) => {
  const l = Object.values(t.at(x, 0, 2)).join(" "); t.dim.runCommand(`setblock ${l} crafter ["orientation"="up_north"]`); await wait(2); grid.forEach((id, i) => { if (id) t.dim.runCommand(`replaceitem block ${l} slot.container ${i} ${id.includes(":") ? id : NS + id} 1`); });
  await wait(4); t.set(x + 1, 0, 2, "minecraft:redstone_block"); await wait(12); return t.drops(x, 0, 2, 2.5);
};
test("lignite coal is in minecraft:coals: campfire and torch in a crafter", async (t) => {
  const s = "minecraft:stick", l = "minecraft:oak_log", fire = (c) => ["", s, "", s, c, s, l, l, l];
  const a = await craft(t, 2, fire("minecraft:charcoal")), b = await craft(t, 10, fire("lignite_coal")), c = await craft(t, 18, ["lignite_coal", "", "", s, "", "", "", "", ""]);
  info("campfire of charcoal / lignite, torch", JSON.stringify([a, b, c]));
  t.eq(a["minecraft:campfire"], 1, "control"); t.eq(c["minecraft:torch"], 4, "torch"); t.eq(b["minecraft:campfire"], 1, "campfire of lignite coal");
});
test("creative mode: a broken machine gives its contents once and no block; fill and setblock", async (t) => {
  const p = t.player(4, 0, 6, "Creative"); await wait(5); inv(p).clearAll();
  const m = t.put(4, 0, 4, "configurable_chest"); m.cont.setItem(0, stack("minecraft:diamond", 5)); await wait(12);
  p.breakBlock(t.at(4, 0, 4), "South"); await wait(12); p.stopBreakingBlock(); const d = t.drops(4, 0, 4, 4); for (let i = 0; i < 36; i++) { const g = inv(p).getItem(i); if (g) d[g.typeId] = (d[g.typeId] ?? 0) + g.amount; } t.eq([t.block(4, 0, 4).isAir, d], [true, { "minecraft:diamond": 5 }], "creative");
  const n = t.put(12, 0, 4, "configurable_chest"), c = (t.set(16, 0, 4, "minecraft:chest"), t.box(16, 0, 4)); n.cont.setItem(0, stack("minecraft:diamond", 5)); c.setItem(0, stack("minecraft:diamond", 5)); await wait(12);
  for (const x of [12, 16]) t.dim.runCommand(`setblock ${Object.values(t.at(x, 0, 4)).join(" ")} stone replace`); await wait(6);
  info("setblock replace: machine", JSON.stringify(t.drops(12, 0, 4, 2)), "chest", JSON.stringify(t.drops(16, 0, 4, 2)));
});
test("an ore dug with a pickaxe of copper, and one buried under gravel", async (t) => {
  const p = t.player(2, 0, 4); await wait(5); inv(p).clearAll(); inv(p).setItem(0, new ItemStack("minecraft:copper_pickaxe", 1));
  t.set(2, 0, 2, "lead_ore"); t.set(2, 1, 2, "minecraft:gravel"); await wait(3); p.breakBlock(t.at(2, 0, 2), "South"); for (let i = 0; i < 80 && t.block(2, 0, 2).typeId === NS + "lead_ore"; i++) await wait(1); p.stopBreakingBlock(); await wait(12);
  const d = t.drops(2, 0, 2, 3), c = inv(p); for (let i = 1; i < 36; i++) { const s = c.getItem(i); if (s?.typeId === NS + "raw_lead") d.raw_lead = (d.raw_lead ?? 0) + s.amount; }
  t.eq([d.raw_lead, t.block(2, 0, 2).typeId], [1, "minecraft:gravel"], "raw lead");
});
