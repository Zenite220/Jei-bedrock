// The guidebook as a screen of an entity: it follows the player, opens, and every page, recipe, letter and advancement only changes its slots.
import { test, wait, stack, log } from "./kit.js";
import { ADVANCEMENTS, BOOK } from "../data/book.js";
import { SHAPES } from "../data/shapes.js";
import { BODY_N, KEYS, LEFT_N, SLOT, SLOTS } from "../data/tablet.js";
import { goalsView, guideView, recipeView, searchView, shapeView, tablets, useBook } from "../ui/tablet.js";
import { recipesFor } from "../ui/guide.js";
import { open } from "../ui/panel.js";
import { goalOrder } from "../ui/guide.js";
import { done } from "../player/progress.js";
import { NS, isShown } from "../core/util.js";

async function reader(t) {
  const p = t.player(4, 0, 4); await wait(5);
  p.setItem(stack("guidebook"), 0, true); p.selectedSlotIndex = 0; p.lookAtLocation({ x: t.o.x + 4.5, y: t.o.y + 1.6, z: t.o.z + 9 });
  await wait(6);
  return [p, tablets.get(p.id)];
}
const slot = (b, i) => { const s = b.box.getItem(i); return s && { id: s.typeId.replace(NS, ""), n: s.amount, name: s.nameTag, lore: s.getRawLore ? s.getRawLore() : s.getLore() }; };
const all = (b) => Array.from({ length: SLOTS }, (_, i) => slot(b, i));
/** What a click leaves behind: an empty slot. */
const press = async (b, i) => { if (!b.box.getItem(i)) throw new Error(`nothing in slot ${i}`); b.box.setItem(i, undefined); await wait(1); };
const find = (b, from, n, word) => { for (let i = from; i < from + n; i++) if (b.box.getItem(i) && b.keys[i]?.includes(word)) return i; throw new Error(`no ${word}`); };

test("it floats in front of the reader, opens, and goes when it is not needed", async (t) => {
  const [p, b] = await reader(t);
  t.ok(b?.live && b.entity.nameTag === "mi:guide" && b.box.size === SLOTS, "there");
  const d = () => { const e = p.getHeadLocation(), l = b.entity.location; return Math.hypot(l.x - e.x, l.y + 0.8 - e.y, l.z - e.z); };
  t.near(d(), 1.3, 0.1, "in front of the eyes");
  p.teleport(t.at(7, 0, 4)); await wait(4); t.ok(d() < 1.6, "follows");
  t.ok(b.filled > 10 && b.view.page === "guide index", `is filled before it is opened: ${b.filled} ${b.view.page}`);
  t.ok(p.interactWithEntity(b.entity), "opens"); await wait(3);
  t.eq(b.viewers.size, 1, "somebody reads"); useBook(p); await wait(6); t.ok(!open.has(p.id), "and no form on top of it");
  t.block(7, 1, 6).setType("minecraft:chest"); await wait(4); t.ok(b.live, "stays while it is open");
  p.selectedSlotIndex = 3; await wait(4); t.ok(!b.live && !b.viewers.size, "gone with the book"); p.selectedSlotIndex = 0; await wait(4);
  p.lookAtLocation(t.at(7.5, 1.5, 6.5)); await wait(5); t.ok(!b.live, "a chest can be opened"); useBook(p); await wait(6); t.ok(open.has(p.id), "the form is there instead"); 
  p.lookAtLocation(t.at(7.5, 1.6, -3)); await wait(5); t.ok(b.live, "back"); p.isSneaking = true; await wait(4); t.ok(!b.live, "sneaking"); p.isSneaking = false; await wait(4); t.ok(b.live, "back again");
  const l = b.entity.location; p.disconnect(); await wait(6); t.eq([t.dim.getEntities({ type: NS + "guide_gui", location: l, maxDistance: 3 }).length, t.dim.getEntities({ type: "minecraft:item", location: l, maxDistance: 4 }).length], [0, 0], "nothing is left");
});
test("every page, picture and link", async (t) => {
  const [p, b] = await reader(t); p.interactWithEntity(b.entity); await wait(2);
  for (const id of Object.keys(BOOK)) {
    const v = guideView(b, id); t.ok(v.area.size <= BODY_N && v.area.size > 0 && v.list.length <= LEFT_N, `${id}: ${v.area.size} rows`);
    b.go(() => guideView(b, id)); await wait(3);
    t.eq([...v.area].filter(([i, c]) => { const s = slot(b, i); return !s || s.n !== (c.n ?? 1) || (c.id !== `minecraft:air` && s.id === "ui_none" && !c.id.endsWith("ui_none")); }).map(([, c]) => c.id), [], `${id}: slots`);
  }
  b.go(b.home); await wait(3);
  await press(b, find(b, SLOT.left, LEFT_N, "guide.mi.steam_age")); t.eq(b.view.page, "guide steam_age", "a chapter"); await wait(3);
  await press(b, find(b, SLOT.body, BODY_N, "guide.mi.steam_age.steel")); t.eq(b.view.page, "guide steam_age.steel", "a link"); await wait(3);
  await press(b, SLOT.tools + 1); t.eq(b.view.page, "guide steam_age", "back"); await press(b, SLOT.tools + 2); t.eq(b.view.page, "guide steam_age.steel", "forward"); await wait(3);
  let i = SLOT.body; while (b.view.area.get(i)?.name !== "§3§5") i++;
  await press(b, i); t.eq(b.view.mode, "recipes", "a picture leads to the recipe"); await press(b, SLOT.tools); t.eq(b.view.page, "guide index", "home");
  await wait(2); t.eq([...Array(36).keys()].filter((k) => { const s = p.getComponent("minecraft:inventory").container.getItem(k); return s && isShown(s); }), [], "nothing in the inventory");
});
test("recipes: every item of the game and of the mod", async (t) => {
  const [, b] = await reader(t);
  const ids = new Set(["minecraft:stick", NS + "steel_plate"]); let n = 0, worst = 0, sum = 0;
  for (const id of ids) for (const use of [false, true]) { const l = recipesFor(id, use); for (const r of l) for (const x of [...r.in.flatMap((o) => o[0]), ...r.out.map((o) => o[0])]) ids.add(x); }
  for (const id of ids) {
    const at = Date.now(); b.change(() => recipeView(b, id)); const d = Date.now() - at; worst = Math.max(worst, d); sum += d; n++;
    const bad = [...b.view.area].filter(([i, c]) => i >= SLOTS || (c.id !== NS + "ui_none" && b.box.getItem(i)?.typeId !== c.id)).map(([, c]) => c.id);
    if (bad.length) t.eq(bad, [], `${id}: pictures`);
    if (n % 25 === 0) await wait(1);
  }
  log("INFO", `${n} recipe pages, ${(sum / n).toFixed(2)} ms each, worst ${worst} ms`); t.ok(n > 1400 && sum / n < 8, `${n} pages, ${sum / n} ms`);
});
test("recipes: tabs, uses, pages, slots, multiblocks", async (t) => {
  const [p, b] = await reader(t); p.interactWithEntity(b.entity); await wait(2);
  b.go(() => recipeView(b, NS + "steel_plate")); await press(b, SLOT.ways + 1); t.ok(b.keys[SLOT.ways + 1].includes("§3§1"), "uses");
  await press(b, SLOT.tabs + 1); t.ok(b.keys[SLOT.tabs + 1].includes("§3§1") && !b.keys[SLOT.tabs].includes("§3§1"), "another machine"); await press(b, SLOT.ways);
  await press(b, find(b, SLOT.cells, 81, "steel_ingot")); t.ok(JSON.stringify(b.view.title).includes("steel_ingot"), "a slot leads on"); await press(b, SLOT.tools + 1); t.ok(JSON.stringify(b.view.title).includes("steel_plate"), "and back");
  b.go(() => recipeView(b, NS + "lubricant", true)); await press(b, SLOT.turn + 2); t.ok(b.keys[SLOT.turn + 1].includes("2/"), "next page"); await press(b, SLOT.turn); t.ok(b.keys[SLOT.turn + 1].includes("1/"), "page before");
  for (const m of Object.keys(SHAPES)) { b.go(() => shapeView(b, m)); t.ok(b.view.area.size > 2 && b.view.area.size < BODY_N, `${m}: ${b.view.area.size}`); await wait(3); }
});
test("search by letters, and advancements", async (t) => {
  const [p, b] = await reader(t); p.interactWithEntity(b.entity); await wait(2);
  p.getComponent("minecraft:inventory").container.setItem(5, stack("motor"));
  await press(b, SLOT.tools + 3); t.ok(b.view.mode === "keys" && b.view.list.some((c) => c.id === NS + "motor") && b.view.list.length < 4, "starts with what the player has");
  for (const c of "steel_pla") await press(b, SLOT.keys + KEYS.indexOf(c)); await wait(3);
  t.ok(b.keys[SLOT.query].includes("STEEL PLA") && b.view.list.some((c) => c.id === NS + "steel_plate"), "found"); await press(b, SLOT.keys + KEYS.indexOf("<")); t.ok(b.keys[SLOT.query].includes("STEEL PL§"), "one letter less"); await wait(3);
  await press(b, find(b, SLOT.left, LEFT_N, "steel_plate")); t.eq(b.view.mode, "recipes", "its recipes"); await press(b, SLOT.tools + 1); t.ok(b.view.mode === "keys" && b.keys[SLOT.left], "the list is still there");
  for (const c of "zzz") await press(b, SLOT.keys + KEYS.indexOf(c)); await wait(3); t.eq(b.view.list.length, 1, "nothing found");
  await press(b, SLOT.tools + 4); await wait(3); const order = goalOrder(done(p)); t.eq([b.view.left, b.view.list.length], ["goals", order.length], "all advancements");
  for (const [i, k] of order.entries()) { await press(b, SLOT.left + i); t.ok(b.view.page === `goal ${k}` && JSON.stringify([...b.view.area.values()]).includes(ADVANCEMENTS[k].d), `${k}: what to do`); }
  t.eq(b.keys.slice(SLOT.left, SLOT.left + LEFT_N).filter(Boolean).length, order.length, "the list stays"); await wait(3);
  b.go(() => shapeView(b, "electric_blast_furnace")); await wait(3); await press(b, SLOT.left + 3); t.eq(b.view.page, `goal ${order[3]}`, "a list that stayed still works");
});
test("slots for the preview", async (t) => {
  const [p, b] = await reader(t); const inv = p.getComponent("minecraft:inventory").container; ["motor", "minecraft:oak_log", "steel_ingot", "minecraft:diamond"].forEach((x, i) => inv.setItem(3 + i, stack(x, 2)));
  const page = async (name, view) => { b.go(view); await wait(4); const s = JSON.stringify(all(b)); for (let i = 0; i * 700 < s.length; i++) log("SLOTS", name, i, "|" + s.slice(i * 700, i * 700 + 700) + "|"); t.checks++; };
  for (const id of Object.keys(BOOK)) await page("page_" + id, () => guideView(b, id));
  await page("goals", () => goalsView(b)); await page("goal", () => goalsView(b, "analog_circuit")); await page("search", () => searchView(b, "")); await page("found", () => searchView(b, "steel"));
  for (const [n, id, use, tab, sheet] of [["plate", "steel_plate"], ["crafting", "electric_macerator"], ["processor", "processing_unit"], ["chem", "sulfuric_acid", true, 0, 1], ["lubricant", "lubricant", true], ["ebf", "electric_blast_furnace"]]) await page("recipe_" + n, () => recipeView(b, NS + id, use, tab, sheet));
  await page("shape", () => shapeView(b, "electric_blast_furnace")); await page("shape_big", () => shapeView(b, "fusion_reactor"));
});
