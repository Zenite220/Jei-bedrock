// The guidebook: every row of every page, its marks, pictures, links and the way back. Logs some pages for tools/preview_guide.py.
import { test, wait, stack, log } from "./kit.js";
import { BOOK } from "../data/book.js";
import { MARKS, PICTURES } from "../data/guide.js";
import { openBook, openPage, rowsOf } from "../ui/book.js";
import { NS } from "../core/util.js";

const flat = (o) => (typeof o === "string" ? o : o.rawtext ? o.rawtext.map(flat).join("") : o.text ?? `<${o.translate}>`);
test("every page has its rows", async (t) => {
  const p = t.player(2, 0, 2); await wait(5);
  const seen = new Set();
  for (const id of Object.keys(BOOK)) {
    openPage(p, id);
    const rows = rowsOf(p, id), of = (m) => rows.filter((r) => flat(r[0]).startsWith(m));
    t.eq(of(MARKS.body).length + of(MARKS.nav).length + of(MARKS.tool).length, rows.length, `${id}: every row has a place`);
    t.eq(of(MARKS.body).length, BOOK[id].body.length + Object.values(BOOK).filter((b) => b.up === id).length, `${id}: body`);
    t.eq(of(MARKS.nav).filter((r) => flat(r[0]).includes(MARKS.now)).length, 1, `${id}: marked in the list`);
    t.ok(rows.length < 120 && rows.every((r) => typeof r[2] === "function"), `${id}: ${rows.length} rows`);
    const bare = of(MARKS.body).filter((r) => !r[1] && !["p", "h1", "h2"].some((k) => flat(r[0]).includes(MARKS[k])));
    t.eq(bare.map((r) => flat(r[0])), [], `${id}: pictures`);
    t.ok(of(MARKS.nav).every((r) => r[1]) && of(MARKS.tool).every((r) => r[1]), `${id}: icons`);
    for (const r of rows) if (r[1]) seen.add(r[1]);
  }
  t.eq(Object.values(PICTURES).flatMap((g) => Object.values(g)).filter((x) => !seen.has(x) && !x.endsWith("tool_held") && !x.endsWith("tool_next")), [], "no picture is left over");
});
test("links, back and forward", async (t) => {
  const p = t.player(2, 0, 2); await wait(5);
  const click = (id, text) => { const r = rowsOf(p, id).find((x) => flat(x[0]).endsWith(text)); if (!r) return false; r[2](); return true; };
  const has = (id, text) => rowsOf(p, id).some((x) => flat(x[0]).endsWith(text));
  openBook(p);
  t.ok(has("index", "<guide.mi.steam_age>") && !has("index", "Back>") && !has("index", "Forward>"), "starts at the introduction");
  t.ok(click("index", "<guide.mi.steam_age>") && has("steam_age", "<guide.mi.steam_age.steel>"), "a chapter shows its pages");
  t.ok(click("steam_age", "<guide.mi.steam_age.steel>") && has("steam_age.steel", "Back>"), "a page");
  t.ok(click("steam_age.steel", "Back>") && has("steam_age", "Forward>"), "back");
  t.ok(click("steam_age", "Forward>") && !has("steam_age.steel", "Forward>"), "forward");
  openBook(p); t.ok(has("steam_age.steel", "Back>"), "opens where it was closed");
  p.getComponent("minecraft:inventory").container.setItem(p.selectedSlotIndex, stack("steel_ingot"));
  t.ok(rowsOf(p, "index").some((r) => r[1] === PICTURES.tools.held), "recipes of the held item");
  t.ok(click("steam_age.steel", "BuildList>") && click("steam_age.steel", `${NS}steam_blast_furnace.name>`) && click("index", "RecipeSearch>"), "materials, recipe and search open");
  p.isSneaking = true; openBook(p); p.isSneaking = false;
});
test("pages for the preview", async (t) => {
  const p = t.player(2, 0, 2); await wait(5);
  for (const id of ["index", "steam_age", "steam_age.coke_oven", "midgame.nuclear_reactor", "steam_age.pipes", "electric_age.large_tank"]) {
    openPage(p, id);
    const s = JSON.stringify(rowsOf(p, id).map(([a, b]) => [a, b ?? ""]));
    for (let i = 0; i * 700 < s.length; i++) log("PAGE", id, i, "|" + s.slice(i * 700, i * 700 + 700) + "|");
  }
  t.checks++;
});
