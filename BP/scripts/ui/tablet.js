// The guidebook as one screen that stays open. An invisible entity with slots floats in front of a player who holds the book; opening it shows
// RP/ui/mi/book.json. Turning a page, a recipe or a letter of the search only changes the items in those slots, so nothing is closed or built again.
import { ItemStack, system, world } from "@minecraft/server";
import { ADVANCEMENTS, BOOK, CRAFT, STATIONS } from "../data/book.js";
import { PICTURES } from "../data/guide.js";
import { FLUIDS } from "../data/fluids.js";
import { BARS } from "../data/panels.js";
import { SHAPES } from "../data/shapes.js";
import { BODY_N, COLS, KEYS, LEFT_N, MARK, SLOT, SLOTS, TITLE } from "../data/tablet.js";
import { NS, SHOWN, UI, heldItem, inventoryOf, itemName, join, short, tr } from "../core/util.js";
import { hideFromPipes } from "../compat/pipez.js";
import { advancementTitle, done } from "../player/progress.js";
import { be } from "./panel.js";
import { openBook } from "./book.js";
import { BLOCK, after, goalOrder, infoOf, layers, materials, nameOf, pagesOf, recipesFor, search, stationIcon, stationName, title } from "./guide.js";
import { sweep } from "./screen.js";

const GUI = NS + "guide_gui", GUIDE = NS + "guidebook", NONE = UI + "none";
const AHEAD = 1.3, BELOW = 0.8, REACH = 6;                // where the entity floats: its box of 1.6 is under the crosshair, also while walking
export const tablets = new Map();                         // player id -> Tablet, for as long as the player is there

// ------------------------------------------------------------------ what lies in a slot: {id, n, name, lore, act}
const blank = [" "];
/** Text only: the item has no name, so the text is all there is. */
const text = (lines, marks = "", n = 1) => ({ id: NONE, n, name: marks, lore: lines });
const itemOf = (id) => (FLUIDS[id] ? `${UI}fluid_${id.split(":")[1]}` : id);
/** An item with its own name, as in a slot. */
const thing = (id, n, more, act) => ({ id: itemOf(id), n: Math.min(64, FLUIDS[id] || !Number.isInteger(n) ? 1 : n), lore: more, act });
/** A line with the picture of an item and other words. An empty line below them, like the one above, keeps them in the middle; items of the game get theirs from stack(). */
const line = (id, lines, marks, act) => ({ id: itemOf(id), name: marks, lore: itemOf(id).startsWith(UI) ? [...lines, " "] : lines, act });
const plain = (lines) => ({ id: NONE, name: MARK.text, lore: lines });

// ------------------------------------------------------------------ views: {mode, title, left, list, area, page}. left and page name what is shown, so that only something new starts at the top
const kids = (id) => Object.keys(BOOK).filter((k) => BOOK[k].up === id);
const rootOf = (id) => { while (BOOK[id].up) id = BOOK[id].up; return id; };
const outOf = new Map(Object.values(CRAFT).flat().map((r) => [r[0], r[2]]));
const pictured = (path, name, act) => { const m = /\/([ab])(\d+)$/.exec(path); return { id: NONE, n: Number(m[2]), name: MARK[m[1] === "a" ? "pic0" : "pic1"], lore: name ? [name] : blank, act }; };

/** Rows of a page. Words that follow each other share a slot. */
function body(rows) {
  const out = [];
  let words;
  for (const r of rows) {
    if (r.words) { if (words) words.push(" ", ...r.words); else out.push(plain(words = [...r.words])); } else { words = undefined; out.push(r); }
  }
  return new Map(out.slice(0, BODY_N).map((r, i) => [SLOT.body + i, r]));
}
export function guideView(t, id) {
  const go = (k) => () => t.go(() => guideView(t, k)), item = (i) => () => t.go(() => recipeView(t, i)), rows = [];
  BOOK[id].body.forEach((b, i) => {
    const words = { translate: `guide.mi.${id}.${i}` };
    if (b === 0) rows.push({ words: [words] });
    else if (b.h) rows.push({ words: [join(b.h === 1 ? "§l§f" : "§l§6", words)] });
    else if (b.r) rows.push(pictured(PICTURES.recipes[b.r], itemName(outOf.get(b.r)), item(outOf.get(b.r))));
    else if (b.i) rows.push(line(b.i, [itemName(b.i)], MARK.link, item(b.i)));
    else if (b.m) rows.push(pictured(PICTURES.multiblocks[b.m + (b.big ? "+" : "")], join({ translate: `tile.${NS}${b.m}.name` }, " - ", be("BuildList")), () => t.go(() => shapeView(t, b.m))));
    else if (b.img) rows.push(pictured(PICTURES.images[b.img]));
  });
  for (const k of kids(id)) rows.push(line(BOOK[k].icon, [title(k)], MARK.link, go(k)));
  const open = rootOf(id), list = [], nav = (k, colour) => list.push(line(BOOK[k].icon, [join(colour, title(k))], (k === id ? MARK.lit : ""), go(k)));
  for (const r of Object.keys(BOOK).filter((k) => !BOOK[k].up).sort((a, b) => (b === "index") - (a === "index"))) {
    nav(r, "§f");
    if (r === open) for (const k of kids(r)) nav(k, "§7");
  }
  return { mode: "page", title: title(id), left: "guide", list, page: `guide ${id}`, area: body(rows) };
}
/** The list of all advancements stays on the left; the one pressed is explained on the right. */
export function goalsView(t, chosen) {
  const have = done(t.player), order = goalOrder(have), id = chosen ?? order.find((k) => !have.has(k)) ?? order[0], a = ADVANCEMENTS[id];
  const go = (k) => () => t.go(() => goalsView(t, k)), colour = (k) => (have.has(k) ? "§a" : "§f");
  const list = order.map((k) => line(ADVANCEMENTS[k].icon ?? GUIDE, [join(colour(k), advancementTitle(k))], (k === id ? MARK.lit : ""), go(k)));
  const link = (k) => line(ADVANCEMENTS[k].icon ?? GUIDE, [join(colour(k), advancementTitle(k))], MARK.link, go(k));
  const rows = [{ words: [join("§l", colour(id), advancementTitle(id)), join(have.has(id) ? "§a" : "§7", be(have.has(id) ? "GoalDone" : "GoalOpen")), " ", { translate: a.d }] }];
  if (a.icon) rows.push(line(a.icon, [itemName(a.icon)], MARK.link, () => t.go(() => recipeView(t, a.icon))));
  if (a.p) rows.push({ words: [join("§7", be("GoalBefore"))] }, link(a.p));
  const next = after(id, have);
  if (next.length) rows.push({ words: [join("§7", be("GoalAfter"))] }, ...next.map(link));
  return { mode: "page", title: be("Advancements", have.size, Object.keys(ADVANCEMENTS).length), left: "goals", list, page: `goal ${id}`, area: body(rows) };
}
/** Letters to press on the right, what they find on the left. Before the first letter: what the player carries. */
export function searchView(t, query = "") {
  const type = (q) => () => t.change(() => searchView(t, q)), area = new Map([[SLOT.query, text([query ? `§f${query.toUpperCase()}§7_` : join("§8", be("SearchFor"))])]]);
  [...KEYS].forEach((k, i) => area.set(SLOT.keys + i, { id: NONE, act: type(k === "<" ? query.slice(0, -1) : k === "_" ? (query && !query.endsWith(" ") ? query + " " : query) : (query + k).slice(0, 20)) }));
  const found = query.trim() ? search(query) : mine(t.player);
  const list = found.slice(0, LEFT_N).map((id) => line(id, [nameOf(id)], "", () => t.go(() => recipeView(t, id))));
  if (!list.length) list.push(line(NONE, [be("NothingFound")], ""));
  return { mode: "keys", title: be("RecipeSearch"), left: `search ${query}`, list, page: "keys", area };
}
function mine(player) {
  const c = inventoryOf(player), out = new Set();
  for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s && (recipesFor(s.typeId).length || recipesFor(s.typeId, true).length)) out.add(s.typeId); }
  return [...out];
}
export function recipeView(t, id, use = false, tab = 0, page = 0) {
  const count = (u) => recipesFor(id, u).length, m = short(id), area = new Map();
  if (!use && !count(false) && count(true)) use = true;
  const types = [...new Set(recipesFor(id, use).map((r) => r.type))], type = types[tab], sheets = type ? pagesOf(id, use, type) : [[]], info = infoOf(id);
  const go = (u, k, p) => () => t.change(() => recipeView(t, id, u, k, p)), look = (x) => () => t.go(() => recipeView(t, x));
  for (const [r, top, l] of sheets[page] ?? []) {
    const put = (x, y, c) => area.set(SLOT.cells + (top + y) * COLS + x, c), [bx, by] = l.bar, station = STATIONS[r.type]?.[0] ?? BLOCK[r.type];
    for (const [x, y, ids, n] of l.cells) put(x, y, ids ? thing(ids[0], n, ids.length > 1 ? [join("§7", be("OrOthers", ids.length - 1))] : undefined, look(ids[0])) : { id: NONE });
    put(bx, by, { id: `${UI}${(BARS[r.type] ?? BARS[""]).replace(/.*bar_/, "")}_20`, name: MARK.bar, lore: [stationName(r.type)], act: look(station) });
    area.set(SLOT.side + top, text(l.lines));
  }
  if (!type) area.set(SLOT.info, text(info.length ? info : [be("NothingFound")]));
  if (count(false)) area.set(SLOT.ways, { id: NONE, name: !use && type ? MARK.lit : "", act: go(false, 0, 0) });
  if (count(true)) area.set(SLOT.ways + 1, { id: NONE, name: use && type ? MARK.lit : "", act: go(true, 0, 0) });
  const tabs = types.map((k, i) => ({ id: stationIcon(k), name: i === tab ? MARK.lit : "", lore: [stationName(k)], act: go(use, i, 0) }));
  if (SHAPES[m]) tabs.push({ id: itemOf(id), name: "", lore: [be("BuildList")], act: () => t.go(() => shapeView(t, m)) });
  if (info.length && type) tabs.push({ id: GUIDE, name: "", lore: info, act: go(use, types.length, 0) });
  tabs.slice(0, 9).forEach((c, k) => area.set(SLOT.tabs + k, c));
  if (page > 0) area.set(SLOT.turn, { id: NONE, act: go(use, tab, page - 1) });
  if (sheets.length > 1) area.set(SLOT.turn + 1, text([`${page + 1}/${sheets.length}`]));
  if (page < sheets.length - 1) area.set(SLOT.turn + 2, { id: NONE, act: go(use, tab, page + 1) });
  return { mode: "recipes", title: nameOf(id), under: type && join("§7", stationName(type)), page: "recipes", area };
}
export function shapeView(t, m) {
  const rows = [];
  if (PICTURES.multiblocks[m]) rows.push(pictured(PICTURES.multiblocks[m]));
  if (!SHAPES[m]?.[0]) rows.push({ words: [be("BuildInWorld")] });
  else {
    rows.push({ words: [join("§l§f", tr("MultiblockMaterials"))] });
    for (const [id, n] of materials(m)) rows.push(line(id, [join(`§e${n}x§r `, itemName(id))], MARK.link, () => t.go(() => recipeView(t, id))));
    rows.push({ words: [be("LayerLegend"), ...layers(m).flatMap(([name, plan]) => [" ", join("§f", name), ...plan])] });
  }
  return { mode: "page", title: { translate: `tile.${NS}${m}.name` }, page: `shape ${m}`, area: body(rows) };
}

// ------------------------------------------------------------------ the entity and its slots
export class Tablet {
  constructor(player) {
    this.player = player;
    this.trail = [];                                       // views the reader has been to: functions that make them
    this.at = -1;
    this.viewers = new Map();
    this.opened = -100;                                    // tick
    this.forget();
  }
  forget() { this.keys = []; this.acts = new Map(); this.filled = 0; this.left = this.page = undefined; }
  get live() { return !!this.entity?.isValid; }
  get home() { return () => guideView(this, "index"); }

  /** A new view, one the reader can come back from. */
  go(view) {
    this.trail.splice(this.at + 1, Infinity, view);
    if (this.trail.length > 50) this.trail.shift();
    this.at = this.trail.length - 1;
    this.draw();
  }
  /** The same view, changed: another tab, another letter. */
  change(view) { this.trail[this.at] = view; this.draw(); }
  step(d) { this.at = Math.max(0, Math.min(this.trail.length - 1, this.at + d)); this.draw(); }

  draw() {
    if (!this.live) return;
    if (this.at < 0) { this.trail = [this.home]; this.at = 0; }
    const v = this.view = this.trail[this.at](), want = new Map(v.area);
    want.set(SLOT.mode, { id: NONE, name: MARK[v.mode] });
    want.set(SLOT.title, line(NONE, [v.title, ...(v.under ? [v.under] : [])], ""));
    const tools = [() => this.go(this.home), this.at > 0 && (() => this.step(-1)), this.at < this.trail.length - 1 && (() => this.step(1)), () => this.go(() => searchView(this)), () => this.go(() => goalsView(this))];
    tools.forEach((act, i) => { if (act) want.set(SLOT.tools + i, { id: NONE, act }); });
    if (v.list) this.list = v.list;                         // a view without a list leaves the last one there
    this.list?.slice(0, LEFT_N).forEach((c, i) => want.set(SLOT.left + i, c));
    // A list keeps its place while its rows change. Something new shall start at the top: without any rows there is nothing to be scrolled to.
    const fresh = [];
    if (v.list && this.left !== undefined && this.left !== v.left) fresh.push([SLOT.left, SLOT.left + LEFT_N]);
    if (v.mode === "page" && this.page !== undefined && this.page !== v.page) fresh.push([SLOT.body, SLOT.body + BODY_N]);
    if (v.list) this.left = v.left;
    this.page = v.page;
    const late = (i) => fresh.some(([a, b]) => i >= a && i < b), turn = (this.turn = {});
    this.acts.clear();
    for (let i = 0; i < SLOTS; i++) this.put(i, late(i) ? undefined : want.get(i));
    if (fresh.length) system.runTimeout(() => { if (this.turn === turn && this.live) for (const [i, c] of want) if (late(i)) this.put(i, c); }, 2);
  }
  put(i, c) {
    const key = c && `${c.id}|${c.n ?? 1}|${c.name ?? "-"}|${c.lore ? JSON.stringify(c.lore) : ""}`;
    if (c?.act) this.acts.set(i, c.act);
    if (key === this.keys[i]) return;
    if (!c) this.box.setItem(i, undefined); else this.box.setItem(i, this.stack(c));
    this.filled += (c ? 1 : 0) - (this.keys[i] ? 1 : 0);
    this.keys[i] = key;
  }
  stack(c) {
    let s;
    try { s = new ItemStack(c.id, c.n ?? 1); } catch { s = new ItemStack(NONE, c.n ?? 1); }
    const ours = s.typeId.startsWith(UI);
    if (c.name !== undefined) s.nameTag = "§r" + c.name; else if (s.typeId === NONE) s.nameTag = "§r§8§9";     // nothing to say when it is pointed at
    if (c.lore || !ours) s.setLore([...(c.lore ?? []).map((l) => join("§r", l)), ...(ours ? [] : [SHOWN])]);
    return s;
  }
  /** Every tick while it is open: a pressed button has lost its item. */
  poll() {
    const n = this.box.size - this.box.emptySlotsCount;
    if (n === this.filled) return;
    const gone = [];
    for (let i = 0; i < SLOTS; i++) if (this.keys[i] && !this.box.getItem(i)) gone.push(i);
    for (const p of this.viewers.values()) sweep(p);
    for (const i of gone) { this.keys[i] = undefined; this.filled--; }
    if (n > this.filled) { this.box.clearAll(); this.forget(); }                             // somebody has put something in
    const act = gone.length < 4 && gone.map((i) => this.acts.get(i)).find(Boolean);
    if (act) { try { this.player.playSound("random.click"); } catch { /* left */ } act(); } else this.draw();
  }

  place() {
    const e = this.player.getHeadLocation(), v = this.player.getViewDirection();
    return { x: e.x + v.x * AHEAD, y: e.y + v.y * AHEAD - BELOW, z: e.z + v.z * AHEAD };
  }
  show() {
    const at = this.place();
    if (!this.live) {
      this.entity = this.player.dimension.spawnEntity(GUI, at);
      hideFromPipes(this.entity);
      this.entity.nameTag = TITLE;
      this.box = this.entity.getComponent("minecraft:inventory").container;
      this.spot = at;
      this.forget();
      this.draw();
      return;
    }
    const far = Math.hypot(at.x - this.spot.x, at.y - this.spot.y, at.z - this.spot.z);
    if (far > (this.viewers.size ? 1.5 : 0.1)) { this.entity.teleport(at); this.spot = at; }
  }
  hide() {
    for (const p of this.viewers.values()) sweep(p);
    this.viewers.clear();
    if (this.live) { this.box.clearAll(); this.entity.remove(); }
    this.entity = undefined;
    this.forget();
  }
}

// ------------------------------------------------------------------ when it is there
const USABLE = /chest|barrel|door|crafting|furnace|smoker|table|anvil|lever|button|shulker|hopper|dispenser|dropper|bed$|gate$|crafter|beacon|loom|stonecutter|grindstone|enchant|sign|lectern|cauldron|composter/;
/** A block one can use stays in reach, and somebody who sneaks can dig and build with the book in the hand. */
function wanted(player) {
  if (heldItem(player)?.typeId !== GUIDE || player.isSneaking) return false;
  let b;
  try { b = player.getBlockFromViewDirection({ maxDistance: REACH })?.block; } catch { return true; }
  return !b || !(USABLE.test(b.typeId) || b.typeId.startsWith(NS) && b.getComponent("minecraft:inventory") || b.hasComponent?.("minecraft:inventory"));
}
export function tendTablets() {
  const here = new Set();
  for (const p of world.getAllPlayers()) {
    here.add(p.id);
    let t = tablets.get(p.id);
    try {
      if (t?.live && t.player.dimension.id !== t.entity.dimension.id) t.hide();
      if (t?.live && t.viewers.size ? heldItem(p)?.typeId === GUIDE : wanted(p)) {
        if (!t) tablets.set(p.id, (t = new Tablet(p)));
        t.show();
      } else if (t?.live) t.hide();
    } catch (e) { if (!/Unloaded/.test(`${e?.name} ${e}`)) console.warn(`[MI] guidebook: ${e}\n${e?.stack}`); }      // a chunk that is still on its way
  }
  for (const [id, t] of tablets) if (!here.has(id)) { try { t.hide(); } catch { /* unloaded */ } tablets.delete(id); }
}
/** The book was used. On the entity the game has opened the screen itself; if the click went past it, a form does the same job more slowly. */
export function useBook(player) {
  const t = tablets.get(player.id), now = system.currentTick;
  system.runTimeout(() => { if (player.isValid && !(t && (t.viewers.size || t.opened >= now - 5))) openBook(player); }, 4);
}
const tabletOf = (entity) => { for (const t of tablets.values()) if (t.entity?.id === entity.id) return t; return undefined; };
export function startTablets() {
  system.runInterval(tendTablets, 2);
  system.runInterval(() => { for (const t of tablets.values()) if (t.viewers.size && t.live) try { t.poll(); } catch (e) { console.warn(`[MI] guidebook: ${e}\n${e?.stack}`); } }, 1);
  world.afterEvents.entityContainerOpened.subscribe(({ entity, openSource }) => {
    const t = entity.typeId === GUI && tabletOf(entity), p = openSource?.entity;
    if (t && p) { t.viewers.set(p.id, p); t.opened = system.currentTick; t.draw(); }
  });
  world.afterEvents.entityContainerClosed.subscribe(({ entity, closeSource }) => {
    const t = entity.isValid && entity.typeId === GUI && tabletOf(entity), p = closeSource?.entity;
    if (!t || !p) return;
    t.viewers.delete(p.id);
    if (p.isValid) { sweep(p); system.runTimeout(() => { if (p.isValid && !t.viewers.has(p.id)) sweep(p); }, 2); }
  });
  // touch: a tap on the entity hits it, the button of the game opens it
  world.afterEvents.entityHitEntity.subscribe(({ damagingEntity, hitEntity }) => {
    if (hitEntity?.isValid && hitEntity.typeId === GUI && damagingEntity?.typeId === "minecraft:player") damagingEntity.onScreenDisplay.setActionBar(be("BookHint"));
  });
  world.afterEvents.entityLoad.subscribe(({ entity }) => { if (entity.isValid && entity.typeId === GUI && !tabletOf(entity)) { entity.getComponent("minecraft:inventory")?.container?.clearAll(); entity.remove(); } });
}
