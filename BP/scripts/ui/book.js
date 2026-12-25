// The guidebook as in Java: the list of pages on the left, the page with its recipes and multiblocks on the right.
// It is an action form that RP/ui/mi/guide.json draws; the marks in front of the texts tell it how (tools/build_guide.py).
import { ActionFormData } from "@minecraft/server-ui";
import { BOOK, CRAFT } from "../data/book.js";
import { MARKS, PICTURES } from "../data/guide.js";
import { NS, heldItem, itemName, join } from "../core/util.js";
import { be, closeForm } from "./forms.js";
import { advancementForm, itemForm, listForm, searchForm, shapeForm, title } from "./guide.js";

const outOf = new Map(Object.values(CRAFT).flat().map((r) => [r[0], r[2]]));
const trails = new Map();                                  // player id -> {pages, at}: where the reader has been
const kids = (id) => Object.keys(BOOK).filter((k) => BOOK[k].up === id);
const rootOf = (id) => { while (BOOK[id].up) id = BOOK[id].up; return id; };
const blockName = (m) => ({ translate: `tile.${NS}${m}.name` });

/** The rows of a page: [text, picture, what a click does]. */
export function rowsOf(player, id) {
  const trail = trails.get(player.id), rows = [], again = () => show(player, id), go = (k) => () => openPage(player, k);
  const body = (kind, text, icon, act = again) => rows.push([join(MARKS.body, MARKS[kind], text), icon, act]);
  BOOK[id].body.forEach((b, i) => {
    const words = { translate: `guide.mi.${id}.${i}` };
    if (b === 0) body("p", words);
    else if (b.h) body(b.h === 1 ? "h1" : "h2", words);
    else if (b.r) body("recipe", itemName(outOf.get(b.r)), PICTURES.recipes[b.r], () => itemForm(player, outOf.get(b.r), false, 0, again));
    else if (b.i) body("item", itemName(b.i), PICTURES.icons[b.i], () => itemForm(player, b.i, false, 0, again));
    else if (b.m) body("scene", join(blockName(b.m), " - ", be("BuildList")), PICTURES.multiblocks[b.m + (b.big ? "+" : "")], () => shapeForm(player, b.m, again));
    else if (b.img) body(b.img === "coke_oven" ? "square" : "wide", "", PICTURES.images[b.img]);
  });
  for (const k of kids(id)) body("page", title(k), PICTURES.icons[BOOK[k].icon], go(k));
  const tool = (name, text, act) => rows.push([join(MARKS.tool, text), PICTURES.tools[name], act]);
  const step = (d) => () => { trail.at += d; show(player, trail.pages[trail.at]); };
  if (id !== "index") tool("home", title("index"), go("index"));
  if (trail.at > 0) tool("back", be("Back"), step(-1));
  if (trail.at < trail.pages.length - 1) tool("next", be("Forward"), step(1));
  tool("search", be("RecipeSearch"), () => searchForm(player, "", 0, again));
  const held = heldItem(player)?.typeId;
  if (held && held !== NS + "guidebook") tool("held", be("HeldItem", itemName(held)), () => itemForm(player, held, false, 0, again));
  tool("goals", be("Goals"), () => advancementForm(player, undefined, again));
  const open = rootOf(id), nav = (k, kind) => rows.push([join(MARKS.nav, MARKS[kind], k === id ? MARKS.now : "", title(k)), PICTURES.icons[BOOK[k].icon], go(k)]);
  for (const r of Object.keys(BOOK).filter((k) => !BOOK[k].up).sort((a, b) => (b === "index") - (a === "index"))) {
    nav(r, "root");
    if (r === open) for (const k of kids(r)) nav(k, "child");
  }
  return rows;
}

function show(player, id) {
  if (!player.isValid) return;
  closeForm(player);
  const rows = rowsOf(player, id), form = new ActionFormData().title(join(MARKS.title, title(id))).body("");
  for (const [text, icon] of rows) form.button(text, icon);
  form.show(player).then((r) => { if (r.selection !== undefined && player.isValid) rows[r.selection]?.[2](); }, (e) => { if (player.isValid) console.warn(`[MI] guidebook: ${e}`); });
}
/** Turns to a page and remembers the way back. */
export function openPage(player, id) {
  let t = trails.get(player.id);
  if (!t) trails.set(player.id, (t = { pages: [], at: -1 }));
  if (t.pages[t.at] !== id) {
    t.pages.splice(t.at + 1, Infinity, id);
    if (t.pages.length > 50) t.pages.shift();
    t.at = t.pages.length - 1;
  }
  show(player, id);
}
/** Using the book opens it where it was closed. Sneaking opens the plain list, which needs no JSON UI. */
export function openBook(player) {
  if (player.isSneaking) { listForm(player); return; }
  const t = trails.get(player.id);
  openPage(player, t ? t.pages[t.at] : "index");
}
export const forgetReader = (playerId) => trails.delete(playerId);
