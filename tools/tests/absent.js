// The crafting recipes for Mekanism and Applied Energistics 2 in a world without them: the game has to leave them out, not make them cheaper.
import { ItemTypes } from "@minecraft/server";
import { test, wait, layout } from "./kit.js";
import { RECIPES } from "../data/recipes.js";
import { CRAFT } from "../data/book.js";
import { search } from "../ui/guide.js";
import { COMPAT } from "./compat_recipes.js";

layout.W = 34; layout.COLS = 1;
const TAGS = { "minecraft:planks": "minecraft:oak_planks", "minecraft:wool": "minecraft:white_wool" }, N = 15;
const idOf = (x) => x.item ?? TAGS[x.tag];

test("no recipe works without the items it is missing", async (t) => {
  const rows = COMPAT.filter((r) => r.tags[0] === "crafting_table"), bad = [], at = (k) => [(k % N) * 2, 0, Math.floor(k / N) * 2];
  const put_ = [];
  rows.forEach((r, k) => {
    const c = t.at(...at(k));
    t.set(...at(k), "minecraft:crafter", { orientation: "up_north" });
    const put = (i, id) => { if (ItemTypes.get(id)) (put_[k] ??= {})[id] = (put_[k][id] ?? 0) + 1, t.dim.runCommand(`replaceitem block ${c.x} ${c.y} ${c.z} slot.container ${i} ${id} 1`); };
    if (r.pattern) r.pattern.forEach((row, y) => [...row].forEach((q, i) => { if (q !== " ") put(y * 3 + i, idOf(r.key[q])); }));
    else { let i = 0; for (const x of r.ingredients) for (let j = 0; j < (x.count ?? 1); j++) put(i++, idOf(x)); }
  });
  t.ok(rows.length > 400, "recipes"); await wait(4);
  rows.forEach((_, k) => { const [x, y, z] = at(k); t.set(x + 1, y, z, "minecraft:redstone_block"); });
  await wait(10);
  const look = () => {
    const seen = rows.map(() => ({}));
    for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(15, 0, 36), maxDistance: 90 })) {
      const s = e.getComponent("minecraft:item").itemStack, o = seen[Math.floor((e.location.z - t.o.z) / 2) * N + Math.floor((e.location.x - t.o.x) / 2)] ?? (seen.aside ??= {});            // broken crafters throw their items about
      if (o) o[s.typeId] = (o[s.typeId] ?? 0) + s.amount;
    }
    return seen;
  };
  const made = look();
  // and nothing is swallowed: what went in is still there when the crafter is broken
  rows.forEach((_, k) => { const c = t.at(...at(k)); t.dim.runCommand(`setblock ${c.x} ${c.y} ${c.z} air destroy`); }); await wait(6);
  const sum = (l) => l.reduce((a, o) => { for (const [id, n] of Object.entries(o)) if (id !== "minecraft:crafter") a[id] = (a[id] ?? 0) + n; return a; }, {});
  rows.forEach((r, k) => { if (made[k][r.result.item]) bad.push(`${r.description.identifier}: ${JSON.stringify(made[k])}`); else t.checks++; });
  const other = rows.map((_, k) => k).filter((k) => Object.keys(made[k]).length);            // one ingot, the rest missing: nine nuggets, an ordinary recipe of this port
  t.eq([bad.length, bad.slice(0, 20)], [0, []], `of ${rows.length}`);
  const left = sum(((l) => [...l, l.aside ?? {}])(look())), want = sum([...put_.filter((x, k) => x && !other.includes(k)), ...other.map((k) => made[k])]);
  t.eq(Object.keys({ ...left, ...want }).filter((id) => left[id] !== want[id]).map((id) => [id, left[id], want[id]]), [], "what went in is still there");
  t.ok(other.length < 30, `others ${other.length}`);
});

test("nothing of the other add-ons can be found", async (t) => {
  const secret = /me_wire|p2p_tunnel/, bad = [];
  for (const [type, rows] of Object.entries(RECIPES)) for (const r of rows) for (const o of [...r[3], ...r[4]]) { const l = [o[0]].flat(); t.checks++; if (secret.test(l[0]) || !l.some((i) => ItemTypes.get(i))) bad.push([type, r[0], l[0]]); }
  for (const [type, rows] of Object.entries(CRAFT)) for (const r of rows) { t.checks++; if (secret.test(r[2]) || r[1].some((o) => secret.test(o[0]))) bad.push([type, r[0]]); }
  for (const word of ["me wire", "fio me", "p2p", "mekanism", "pneumatic", "applied", "pipez"]) bad.push(...search(word).filter((i) => secret.test(i) || !/^(modern_industrialization|minecraft):/.test(i)));
  t.eq(bad.slice(0, 10), [], "recipes and search");
  let known = true; try { t.dim.runCommand("give @a modern_industrialization:me_wire 4"); } catch (e) { known = /No targets/.test(`${e}`); }
  t.eq(known, false, "commands do not know the wires");
});
