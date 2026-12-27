// Every crafting recipe of the extra pack for worlds with Applied Energistics 2, in crafters. Needs AE2=/path/to/unpacked/addon.
import { ItemTypes } from "@minecraft/server";
import { test, wait, layout } from "./kit.js";
import { COMPAT } from "./compat_recipes.js";

layout.W = 34; layout.COLS = 1;
const TAGS = { "minecraft:planks": "minecraft:oak_planks", "minecraft:wool": "minecraft:white_wool" }, N = 15;
const idOf = (x) => x.item ?? TAGS[x.tag];

test("every crafting recipe in a crafter", async (t) => {
  const rows = COMPAT.filter((r) => r.tags[0] === "crafting_table"), bad = [], at = (k) => [(k % N) * 2, 0, Math.floor(k / N) * 2];
  rows.forEach((r, k) => {
    const c = t.at(...at(k));
    t.set(...at(k), "minecraft:crafter", { orientation: "up_north" });
    const put = (i, id) => { if (!ItemTypes.get(id)) bad.push(`${r.description.identifier}: no item ${id}`); else t.dim.runCommand(`replaceitem block ${c.x} ${c.y} ${c.z} slot.container ${i} ${id} 1`); };
    if (r.pattern) r.pattern.forEach((row, y) => [...row].forEach((q, i) => { if (q !== " ") put(y * 3 + i, idOf(r.key[q])); }));
    else { let i = 0; for (const x of r.ingredients) for (let j = 0; j < (x.count ?? 1); j++) put(i++, idOf(x)); }
  });
  await wait(4);
  rows.forEach((_, k) => { const [x, y, z] = at(k); t.set(x + 1, y, z, "minecraft:redstone_block"); });
  await wait(10);
  const seen = rows.map(() => ({}));
  for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(15, 0, 12), maxDistance: 90 })) {
    const s = e.getComponent("minecraft:item").itemStack, o = seen[Math.floor((e.location.z - t.o.z) / 2) * N + Math.floor((e.location.x - t.o.x) / 2)];
    if (o) o[s.typeId] = (o[s.typeId] ?? 0) + s.amount;
  }
  rows.forEach((r, k) => { if (seen[k][r.result.item] !== r.result.count) bad.push(`${r.description.identifier}: ${JSON.stringify(seen[k])}`); else t.checks++; });
  t.eq([bad.length, bad.slice(0, 20)], [0, []], `of ${rows.length}`);
});
