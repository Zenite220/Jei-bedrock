// The recipe viewer that takes the place of JEI/REI, the search, the blocks of the multiblocks and the advancements.
import { ADVANCEMENTS, CRAFT, TOOLTIPS, NAMES, STATIONS } from "../data/book.js";
import { WORDS } from "../data/names.js";
import { PICTURES } from "../data/guide.js";
import { AT, BARS, CATEGORY, COLS, PICS, ROWS, WIDE } from "../data/panels.js";
import { HAMMER_RECIPES } from "../data/gear.js";
import { RECIPES } from "../data/recipes.js";
import { SHAPES } from "../data/shapes.js";
import { NS, short, tr, join, num, energy, itemName, fluidName } from "../core/util.js";
import { FLUIDS } from "../data/fluids.js";
import { joinRecipes } from "../compat/join.js";
import { done, advancementTitle } from "../player/progress.js";
import { ask, be, button, cell, iconOf, present, show, tool, words } from "./panel.js";

const PAGE = 40, always = (player) => () => player.isValid;
export const nameOf = (id) => (FLUIDS[id] ? fluidName(id) : itemName(id));

// ------------------------------------------------------------------ all recipes in one form
// {id, type, in: [[ids, amount, chance]], out: [[id, amount, chance]], grid, eu, time}
let all, byId, makes, uses;
function build() {
  if (all) return;
  joinRecipes();
  all = [];
  byId = new Map();
  makes = new Map();
  uses = new Map();
  const list = (x) => (Array.isArray(x) ? x : [x]);
  const add = (r) => {
    all.push(r);
    if (r.id) byId.set(r.id, r);
    for (const [ids] of r.in) for (const i of ids) { if (!uses.has(i)) uses.set(i, []); if (uses.get(i).at(-1) !== r) uses.get(i).push(r); }
    for (const [i] of r.out) { if (!makes.has(i)) makes.set(i, []); if (makes.get(i).at(-1) !== r) makes.get(i).push(r); }
  };
  for (const [type, rows] of Object.entries(CRAFT)) for (const [id, inputs, out, n, grid] of rows) add({ id, type, in: inputs.map(([x, a]) => [list(x), a]), out: [[out, n]], grid });
  for (const [id, inputs, n, wear, out, amount] of HAMMER_RECIPES) add({ id, type: "forge_hammer", in: [[inputs, n]], out: [[out, amount]], wear });
  for (const [type, rows] of Object.entries(RECIPES)) for (const r of rows) add({ id: r[0], type, eu: r[1], time: r[2], in: [...r[3], ...r[5]].map(([x, a, c]) => [list(x), a, c]), out: [...r[4], ...r[6]].map(([x, a, c]) => [x, a, c]) });
}
export function recipesFor(id, use = false) { build(); return (use ? uses : makes).get(id) ?? []; }
export function recipeById(id) { build(); return byId.get(id); }

// ------------------------------------------------------------------ the page of an item
const BLOCK = { crafting: "minecraft:crafting_table", smelting: "minecraft:furnace", blasting: "minecraft:blast_furnace", smithing: "minecraft:smithing_table", forge_hammer: NS + "forge_hammer" };
export const stationName = (type) => (CATEGORY[type] ? { translate: CATEGORY[type] } : be(`Craft_${type}`));
const stationIcon = (type) => iconOf(BLOCK[type] ?? STATIONS[type][0]);
const percent = (c) => (c === undefined || c === 1 ? "" : c === 0 ? join(" §8(", tr("NotConsumed"), ")§r") : ` §8(${num(c * 100) === "0" ? (c * 100).toFixed(1) : +(c * 100).toFixed(1)} %)§r`);
/** Letters of a name in the language where it is longest. */
const letters = (id) => WIDE[id] ?? (NAMES[id] ?? id.split(":")[1]).length * (id.startsWith(NS) ? 1.25 : 2);
const many = (id, n) => (FLUIDS[id] ? `${n} mB ` : `${n}x `);

/** Where a recipe has its slots and what stands beside it: {rows, cells: [[column, row, ids, amount]], bar: [column, row], lines} */
export function layout(r) {
  const cells = [], put = (x, y, w, list) => { list.forEach((o, i) => cells.push([x + (i % w), y + Math.floor(i / w), o[0], o[1]])); return [w, Math.ceil(list.length / w)]; };
  const fluid = (o) => !!FLUIDS[Array.isArray(o[0]) ? o[0][0] : o[0]], split = (l) => [l.filter((o) => !fluid(o)), l.filter(fluid)];
  let wide = 0, high = 1;
  const side = (list) => {
    const [items, fluids] = split(list);
    for (const [l, w] of [[items, Math.min(3, items.length)], [fluids, items.length ? Math.ceil(fluids.length / 3) : Math.min(3, fluids.length)]]) if (l.length) { const [a, b] = put(wide, 0, w, l); wide += a; high = Math.max(high, b); }
  };
  if (r.type === "crafting") {
    if (r.grid) r.grid.forEach((row, y) => [...row].forEach((c, x) => { if (c !== " ") { const o = r.in[c.charCodeAt(0) - 65]; cells.push([x, y, o[0], 1]); } }));
    else put(0, 0, 3, r.in.flatMap((o) => Array.from({ length: o[1] }, () => [o[0], 1])));
    for (let i = 0; i < 9; i++) if (!cells.some((c) => c[0] === i % 3 && c[1] === Math.floor(i / 3))) cells.push([i % 3, Math.floor(i / 3)]);
    wide = high = 3;
  } else side(r.in);
  const bar = wide++, from = cells.length;
  side(r.out.map(([id, a]) => [[id], a]));
  const middle = Math.floor((high - 1) / 2), below = Math.max(...cells.slice(from).map((c) => c[1]));
  if (!below) for (const c of cells.slice(from)) c[1] = middle;
  const head = r.eu ? `§1${energy(r.eu)} BE/t  ${+(r.time / 20).toFixed(2)} s§r` : r.wear ? join("§1", be("HammerWear", r.wear), "§r") : undefined;
  const text = (o, mark) => join(mark, many(o[0][0], o[1]), nameOf(o[0][0]), o[0].length > 1 ? be("OrOthers", o[0].length - 1) : "", percent(o[2]));
  const ins = r.in.map((o) => text(o, "")), outs = r.out.map(([id, a, c]) => text([[id], a, c], "")), long = ins.length + outs.length > 6;
  const chars = [...r.in.map((o) => [o[0][0], o[0].length > 1 ? 16 : 4]), ...r.out.map((o) => [o[0], o[2] < 1 ? 11 : 4])].map(([id, more]) => letters(id) + more);
  const count = (head ? 1 : 0) + (long ? Math.ceil(chars.reduce((a, b) => a + b, 0) / 21) + 1 : chars.reduce((n, c) => n + Math.ceil(c / 24), 0));
  const parts = (l, mark) => (long ? [mark, ...l.flatMap((x, i) => (i ? [", ", x] : [x]))] : l.flatMap((x, i) => [i ? "\n" : "", mark, x]));
  return { rows: Math.min(ROWS, Math.max(high, Math.ceil((count * 9 + 5) / 18))), cells, bar: [bar, middle], text: join(...(head ? [head, "\n"] : []), ...parts(ins, ""), "\n", ...parts(outs, "§2> ")) };
}
const pages = new Map();
/** The recipes of one kind, as many on a page as fit. */
function pagesOf(id, use, type) {
  const k = `${id} ${use} ${type}`;
  if (!pages.has(k)) {
    const out = [[]];
    let at = 0;
    for (const r of recipesFor(id, use)) {
      if (r.type !== type) continue;
      const l = layout(r);
      if (at + l.rows > ROWS) { out.push([]); at = 0; }
      out.at(-1).push([r, at, l]);
      at += l.rows + (l.rows === Math.max(...l.cells.map((c) => c[1])) + 1 && at + l.rows < ROWS ? 1 : 0);
    }
    if (pages.size > 200) pages.clear();
    pages.set(k, out);
  }
  return pages.get(k);
}
/** Everything about one item or fluid, as JEI shows it: a tab for every machine, its recipes with their slots. A slot leads to the page of what is in it. */
export function itemForm(player, id, use = false, tab = 0, page = 0, back) {
  const count = (u) => recipesFor(id, u).length, m = short(id);
  if (!use && !count(false) && count(true)) use = true;
  const types = [...new Set(recipesFor(id, use).map((r) => r.type))], info = [...(FLUIDS[id]?.eu ? [tr("EuInDieselGenerator", energy(FLUIDS[id].eu))] : []), ...(TOOLTIPS[m] ?? []).map((translate) => ({ translate }))];
  const here = () => itemForm(player, id, use, tab, page, back), go = (u, t, p) => () => itemForm(player, id, u, t, p, back), look = (x) => () => itemForm(player, x, false, 0, 0, here);
  const type = types[tab], rows = [], sheets = type ? pagesOf(id, use, type) : [[]], on = (group, k, r) => { rows[AT["recipes." + group] + k] = r; };
  for (const [r, top, l] of sheets[page] ?? []) {
    for (const [x, y, ids, n] of l.cells) rows[(top + y) * COLS + x] = ids ? cell(join(nameOf(ids[0]), ids.length > 1 ? be("OrOthers", ids.length - 1) : ""), iconOf(ids[0]), look(ids[0]), FLUIDS[ids[0]] ? "" : n) : cell("", undefined, here);
    const [x, y] = l.bar, bar = (top + y) * COLS + x;
    rows[bar] = cell(stationName(r.type), BARS[r.type] ?? BARS[""], look(STATIONS[r.type]?.[0] ?? BLOCK[r.type]), "", true);
    on("side", top, cell(l.text, undefined, here));
  }
  if (!type) on("info", 0, cell(info.length ? join(...info.flatMap((x, i) => (i ? ["\n", x] : [x]))) : be("NothingFound"), undefined, here));
  on("tools", 0, cell(be("Back"), PICS.back, back ?? (() => searchForm(player))));
  on("tools", 1, cell(be("RecipeSearch"), PICS.search, () => searchForm(player, here)));
  if (count(false)) on("tools", 2, cell(be("MadeBy", count(false)), PICS.makes, go(false, 0, 0), "", !use && !!type));
  if (count(true)) on("tools", 3, cell(be("UsedFor", count(true)), PICS.uses, go(true, 0, 0), "", use && !!type));
  const tabs = types.map((t, k) => cell(stationName(t), stationIcon(t), go(use, k, 0), "", k === tab));
  if (SHAPES[m]) tabs.push(cell(be("BuildList"), iconOf(id), () => shapeForm(player, m, here)));
  if (info.length) tabs.push(cell(join(...info.flatMap((x, i) => (i ? ["\n", x] : [x]))), PICS.info, go(use, types.length, 0), "", !type));
  tabs.slice(0, 9).forEach((t, k) => on("tabs", k, t));
  if (page > 0) on("previous", 0, cell(be("PageBack", page, sheets.length), PICS.previous, go(use, tab, page - 1)));
  if (sheets.length > 1) on("page", 0, cell(`${page + 1}/${sheets.length}`, undefined, here));
  if (page < sheets.length - 1) on("next", 0, cell(be("PageNext", page + 2, sheets.length), PICS.next, go(use, tab, page + 1)));
  return present(player, "recipes", type ? join(nameOf(id), " - ", stationName(type)) : nameOf(id), rows, { again: here });
}

// ------------------------------------------------------------------ search
const fold = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC");
/** Ids whose name (in any language of the mod) or id contains every word. Vanilla items are found by their id and their Portuguese name: scripts cannot read the translations of the game. */
export function search(query) {
  build();
  const words = fold(query).split(/[\s_]+/).filter(Boolean);
  const known = new Set([...makes.keys(), ...uses.keys()]);
  return [...known].filter((id) => { const s = `${WORDS[id] ?? ""} ${(NAMES[id] ?? id.split(":")[1]).toLowerCase()} ${id.replaceAll("_", " ")}`; return words.every((w) => s.includes(w)); }).sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
}
/** Asks for a word and lists what it finds. */
export function searchForm(player, back, query = "") {
  return ask(player, be("RecipeSearch"), be("SearchFor"), query, (typed) => { if (typed.trim()) foundForm(player, typed.trim(), 0, back); else back?.(); });
}
export function foundForm(player, query, page = 0, back) {
  const list = search(query), here = () => foundForm(player, query, page, back), last = Math.ceil(list.length / PAGE) - 1;
  const turn = (d) => () => foundForm(player, query, page + d, back);
  return show(player, join(be("RecipeSearch"), `: ${query}${last > 0 ? ` (${page + 1}/${last + 1})` : ""}`), always(player), (ui) => {
    if (!list.length) ui.label(be("NothingFound"));
    for (const id of list.slice(page * PAGE, (page + 1) * PAGE)) ui.item(id, nameOf(id), () => itemForm(player, id, false, 0, 0, here));
    if (page < last) ui.button(be("PageNext", page + 2, last + 1), turn(1));
  }, { back, tools: [["search", () => searchForm(player, back, query)], ...(page ? [["previous", turn(-1)]] : []), ...(page < last ? [["next", turn(1)]] : [])] });
}

// ------------------------------------------------------------------ multiblocks
export const title = (id) => ({ translate: `guide.mi.${id}` });
/** The picture, the blocks and the layers of a multiblock. */
export function shapeForm(player, m, back) {
  const s = SHAPES[m]?.[0], here = () => shapeForm(player, m, back);
  return show(player, { translate: `tile.${NS}${m}.name` }, always(player), (ui) => {
    if (PICTURES.multiblocks[m]) ui.picture(PICTURES.multiblocks[m], here);
    if (!s) { ui.label(be("BuildInWorld")); return; }
    ui.header(tr("MultiblockMaterials"));
    const n = new Map([[NS + m, 1]]);
    for (const c of s.b) n.set(s.p[c[3]][0], (n.get(s.p[c[3]][0]) ?? 0) + 1);
    for (const [id, k] of n) ui.item(id, join(`§e${k}x§r `, itemName(id)), () => itemForm(player, id, false, 0, 0, here));
    const ys = [...new Set(s.b.map((c) => c[1]))].sort((a, b) => b - a), xs = s.b.map((c) => c[0]), zs = s.b.map((c) => c[2]);
    ui.line();
    ui.label(be("LayerLegend"));
    for (const y of ys) {
      const rows = [];
      for (let z = Math.max(...zs); z >= Math.min(0, ...zs); z--) { let row = ""; for (let x = Math.max(...xs); x >= Math.min(...xs); x--) { const c = s.b.find((v) => v[0] === x && v[1] === y && v[2] === z); row += x === 0 && y === 0 && z === 0 ? "§e■" : c ? (c[4] >= 0 ? "§b■" : "§7■") : "§0■"; } rows.push(row); }
      ui.label(join("§f", be("Layer", y), "\n", rows.join("\n")));
    }
  }, { back });
}

// ------------------------------------------------------------------ advancements
const after = (id, have) => Object.keys(ADVANCEMENTS).filter((k) => ADVANCEMENTS[k].p === id && (!ADVANCEMENTS[k].hidden || have.has(k)));
/** All of them in the order of the tree: what follows from an advancement stands below it. */
export function goalOrder(have) {
  const out = [], walk = (id) => { out.push(id); after(id, have).forEach(walk); };
  walk("guidebook");
  return out;
}
const goalRow = (player, id, have, act) => button(join(have.has(id) ? "§a" : "", advancementTitle(id), "\n", have.has(id) ? "§a" : "§7", be(have.has(id) ? "GoalDone" : "GoalOpen")), `textures/ui/mi/panel/goal_${id}_${have.has(id) ? 1 : 0}`, act);
/** The list of all advancements. It starts at `from`, where the player left it; a button brings back those above. */
export function goalsForm(player, back, from = 0) {
  const have = done(player), order = goalOrder(have), rows = [];
  if (from > 0) rows.push(button(be("GoalsAbove", from), PICS.up, () => goalsForm(player, back, Math.max(0, from - 10))));
  for (let i = from; i < order.length; i++) rows.push(goalRow(player, order[i], have, () => goalForm(player, order[i], () => goalsForm(player, back, i))));
  return listing(player, be("Advancements", have.size, Object.keys(ADVANCEMENTS).length), rows, back);
}
/** One advancement: what has to be done, what comes before and after it. */
export function goalForm(player, id, back) {
  const have = done(player), a = ADVANCEMENTS[id], here = () => goalForm(player, id, back), go = (k) => () => goalForm(player, k, here);
  const rows = [goalRow(player, id, have, here), words(join("§f", { translate: a.d }), undefined, here)];
  if (a.icon) rows.push(button(itemName(a.icon), iconOf(a.icon), () => itemForm(player, a.icon, false, 0, 0, here)));
  if (a.p) rows.push(words(join("§7", be("GoalBefore")), undefined, here), goalRow(player, a.p, have, go(a.p)));
  const next = after(id, have);
  if (next.length) rows.push(words(join("§7", be("GoalAfter")), undefined, here), ...next.map((k) => goalRow(player, k, have, go(k))));
  return listing(player, advancementTitle(id), rows, back);
}
const listing = (player, name, rows, back) => present(player, "goals", name, [...(back ? [tool("back", back)] : []), ...rows]);
