// Every crafting recipe in a real crafter, every smelting and blasting recipe in a real furnace, every forge hammer recipe by a player.
import { test, wait, stack, layout, count } from "./kit.js";
import { NS } from "../core/util.js";
import { CRAFT } from "../data/book.js";
import { HAMMER_RECIPES } from "../data/gear.js";
import { hammer } from "../ui/gear.js";

layout.W = 32; layout.COLS = 4;
const first = (v) => (typeof v === "string" ? v : v[0]);
const none = (t, bad, what) => t.eq([bad.length, bad.slice(0, 15)], [0, []], what);

test("every crafting recipe gives its result in a crafter", async (t) => {
  const bad = [], rows = CRAFT.crafting, N = 14;
  for (let from = 0; from < rows.length; from += N * N) {
    const part = rows.slice(from, from + N * N), at = (k) => [(k % N) * 2, 0, Math.floor(k / N) * 2];
    part.forEach(([, inputs, , , grid], k) => {
      const p = at(k); t.set(...p, "minecraft:crafter", { orientation: "up_north" });
      const c = t.at(...p), put = (i, id) => t.dim.runCommand(`replaceitem block ${c.x} ${c.y} ${c.z} slot.container ${i} ${id} 1`);
      if (grid) grid.forEach((row, r) => [...row].forEach((q, i) => { if (q !== " ") put(r * 3 + i, first(inputs[q.charCodeAt(0) - 65][0])); }));
      else { let i = 0; for (const [ids, a] of inputs) for (let j = 0; j < a; j++) put(i++, first(ids)); }
    });
    await wait(4);
    part.forEach((_, k) => { const [x, y, z] = at(k); t.set(x + 1, y, z, "minecraft:redstone_block"); });
    await wait(10);
    const seen = part.map(() => ({}));
    for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(14, 0, 14), maxDistance: 40 })) {
      const s = e.getComponent("minecraft:item").itemStack, x = Math.floor((e.location.x - t.o.x) / 2), z = Math.floor((e.location.z - t.o.z) / 2), o = seen[z * N + x];
      if (o) o[s.typeId] = (o[s.typeId] ?? 0) + s.amount;
      e.remove();
    }
    part.forEach(([id, , out, n], k) => { if (seen[k][out] !== n) bad.push(`${id}: ${JSON.stringify(seen[k])} not ${out} x${n}`); else t.checks++; const [x, y, z] = at(k); t.set(x + 1, y, z, "minecraft:air"); t.set(x, y, z, "minecraft:air"); });
    await wait(2);
    for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(14, 0, 14), maxDistance: 40 })) e.remove();
  }
  none(t, bad, `of ${rows.length}`);
});

test("every smelting and blasting recipe gives its result", async (t) => {
  const jobs = [...CRAFT.smelting.map((r) => ["furnace", r]), ...CRAFT.blasting.map((r) => ["blast_furnace", r])], bad = [], at = (k) => [(k % 14) * 2, 0, Math.floor(k / 14) * 2];
  jobs.forEach(([kind, [, [[i]]]], k) => { t.set(...at(k), "minecraft:" + kind); const b = t.box(...at(k)); b.setItem(0, stack(first(i))); b.setItem(1, stack("minecraft:coal")); });
  await wait(240);
  jobs.forEach(([kind, [id, , out, n]], k) => { const r = t.box(...at(k)).getItem(2); if (r?.typeId !== out || r.amount !== n) bad.push(`${kind}/${id}: ${r?.typeId} x${r?.amount} not ${out} x${n}`); else t.checks++; });
  none(t, bad, `of ${jobs.length}`);
});

test("every forge hammer recipe, with each of the four hammers", async (t) => {
  const p = t.player(1, 0, 1), c = p.getComponent("minecraft:inventory").container, bad = [], kinds = ["iron", "steel", "diamond", "netherite"].map((k) => NS + k + "_hammer");
  await wait(5);
  t.set(3, 0, 3, "forge_hammer");
  for (const [k, r] of HAMMER_RECIPES.entries()) {
    const [id, ids, need, wear, out, n] = r, from = ids[0];
    c.clearAll(); c.addItem(stack(from, need)); if (wear) c.addItem(stack(kinds[k % 4]));
    const did = hammer(p, from, r, 1), left = count(p, from);
    if (did !== 1 || count(p, out) !== n || left) bad.push(`${id}: ${did} times, ${count(p, out)} ${out}, ${left} left`); else t.checks++;
    if (wear) { const h = Array.from({ length: c.size }, (_, i) => c.getItem(i)).find((q) => q?.typeId === kinds[k % 4]); if (h?.getComponent("minecraft:durability").damage !== wear) bad.push(`${id}: hammer not worn by ${wear}`); }
  }
  none(t, bad, `of ${HAMMER_RECIPES.length}`);
});
