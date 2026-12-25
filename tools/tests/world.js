import { test, wait, stack, count, click } from "./kit.js";
import { NS } from "../core/util.js";
import { BOOK, CRAFT, ADVANCEMENTS } from "../data/book.js";
import { hireAt, TRADER } from "../player/industrialist.js";
import { grant, done, award } from "../player/progress.js";
import { bookForm, pageForm, searchForm, search, itemForm, recipesFor, recipeById, advancementForm } from "../ui/guide.js";
import { multiblockForm } from "../ui/multiblock.js";

test("ores are placed by their features", async (t) => {
  const rock = () => { for (let x = 0; x < 12; x++) for (let y = 0; y < 8; y++) for (let z = 0; z < 12; z++) t.set(x, y, z, y < 4 ? "minecraft:deepslate" : "minecraft:stone"); };
  const has = (id) => { let n = 0; for (let x = 0; x < 12; x++) for (let y = 0; y < 8; y++) for (let z = 0; z < 12; z++) if (t.block(x, y, z).typeId === NS + id) n++; return n; };
  for (const id of ["tin_ore", "lignite_coal_ore", "bauxite_ore"]) for (const [p, y] of [["", 7], ["deepslate_", 3]]) { rock(); for (let k = 0; k < 20 && !has(p + id); k++) try { t.dim.placeFeature(`${NS}${p}${id}_feature`, t.at(-2, y, -2), true); } catch { /* small veins may miss every block centre */ } t.ok(has(p + id) > 0, p + id); }
  const l = t.at(0, 0, 0); let rule = true; try { t.dim.placeFeatureRule(`${NS}tin_ore_rule`, { x: l.x, y: 0, z: l.z }); } catch (e) { rule = String(e); } t.eq(rule, true, "rule exists");
});
test("industrialist: hired once per hammer, trades load", async (t) => {
  const b = t.set(3, 0, 3, "forge_hammer"); for (const z of [5, 7]) t.dim.spawnEntity("minecraft:villager_v2", t.at(5, 0, z)); await wait(3);
  const list = t.dim.getEntities({ type: "minecraft:villager_v2", location: t.at(5, 0, 6), maxDistance: 6 }).filter((v) => !v.getComponent("minecraft:is_baby") && !(v.getComponent("minecraft:variant")?.value));
  const e = hireAt(b); if (list.length) { t.eq(e?.typeId, TRADER, "hired"); t.eq(hireAt(b), undefined, "one per hammer"); await wait(20); t.ok(e.isValid && e.getComponent("minecraft:health").currentValue === 20, "alive"); } else { const x = t.dim.spawnEntity(TRADER, t.at(5, 0, 5)); await wait(5); t.ok(x.isValid, "spawns"); }
});
test("guidebook, recipe viewer and advancements", async (t) => {
  const p = t.player(2, 0, 2); await wait(10);
  t.eq([count(p, "guidebook"), done(p).has("guidebook")], [1, true], "book on the first spawn");
  p.getComponent("minecraft:inventory").container.addItem(stack("steel_ingot")); await wait(3);
  t.ok([...done(p)].some((id) => ADVANCEMENTS[id].items?.includes(NS + "steel_ingot")) || !Object.values(ADVANCEMENTS).some((a) => a.items?.includes(NS + "steel_ingot")), "item advancement");
  t.eq([grant(p, "assembler"), grant(p, "assembler"), JSON.parse(p.getDynamicProperty("mi:adv")).includes("assembler")], [true, false, true], "granted once and saved"); award(p, "minecraft:dirt");
  for (const [id, pg] of Object.entries(BOOK)) { for (const b of pg.body) if (b.r) t.ok(recipeById(b.r), `${id}: ${b.r}`); pageForm(p, id); }
  for (const id of Object.keys(ADVANCEMENTS)) advancementForm(p, id);
  t.ok(search("steel plate").includes(NS + "steel_plate") && search("zzqq").length === 0, "search"); searchForm(p, "steel"); bookForm(p);
  t.ok(recipesFor(NS + "steel_plate").length > 1 && recipesFor(NS + "steel_plate", true).length > 3, "recipes"); for (const id of ["steel_plate", "steam", "guidebook", "tin_ingot", "forge_hammer"]) for (const u of [false, true]) itemForm(p, NS + id, u);
  const c = t.put(5, 1, 5, "electric_blast_furnace"); c.owner = p.id; multiblockForm(p, c); await wait(3); t.ok(c.missing().length > 20, "controller screen");
});
test("fuel blocks burn in a furnace and still place", async (t) => {
  t.set(1, 0, 1, "minecraft:furnace"); const b = t.box(1, 0, 1); b.setItem(0, stack("minecraft:sand")); b.setItem(1, stack("coke_block"));
  const p = t.player(5, 0, 3); await wait(5); p.getComponent("minecraft:inventory").container.setItem(0, stack("lignite_coal_block", 2)); p.selectedSlotIndex = 0; await click(p, t, [7, -1, 3], 1);
  t.eq(t.block(7, 0, 3).typeId, NS + "lignite_coal_block", "placed"); await wait(215); t.eq(b.getItem(2)?.typeId, "minecraft:glass", "burnt");
});
