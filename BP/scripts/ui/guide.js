// The recipe viewer that takes the place of JEI/REI, the advancement tree, and the guidebook as a plain list (ui/book.js is the book itself).
import { BOOK, ADVANCEMENTS, CRAFT, TOOLTIPS, NAMES, STATIONS } from "../data/book.js";
import { WORDS } from "../data/names.js";
import { PICTURES } from "../data/guide.js";
import { HAMMER_RECIPES } from "../data/gear.js";
import { RECIPES } from "../data/recipes.js";
import { SHAPES } from "../data/shapes.js";
import { NS, short, tr, join, num, energy, itemName, fluidName, heldItem } from "../core/util.js";
import { FLUIDS } from "../data/fluids.js";
import { joinRecipes } from "../compat/mekanism.js";
import { done, advancementTitle } from "../player/progress.js";
import { show, be, fluidIcon } from "./forms.js";

const PAGE = 24, always = (player) => () => player.isValid;
const comma = (l) => l.flatMap((x, i) => (i ? [", ", x] : [x]));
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
const amount = (id, a) => (FLUIDS[id] ? `${a} mB ` : `${a} x `);
const chance = (c) => (c === undefined || c === 1 ? "" : c === 0 ? join(" §8(", tr("NotConsumed"), ")§r") : ` §8(${num(c * 100) === "0" ? (c * 100).toFixed(1) : +(c * 100).toFixed(1)} %)§r`);
const one = ([ids, a, c]) => join(amount(ids[0], a), nameOf(ids[0]), ids.length > 1 ? be("OrOthers", ids.length - 1) : "", chance(c));
export const stationName = (type) => { const s = STATIONS[type]; return s ? join(...comma(s.map((i) => itemName(i)))) : be(`Craft_${type}`); };
function recipeText(r) {
  const l = ["§6", stationName(r.type), "§r\n"];
  if (r.grid) {
    const letters = r.in.map((_, i) => String.fromCharCode(65 + i));
    l.push(...r.grid.map((row) => "§7" + [...row].map((c) => (c === " " ? "§8·§7" : c)).join("  ") + "§r\n"));
    r.in.forEach((x, i) => l.push(`§7${letters[i]}§r = `, one([x[0], x[1], x[2]]), "\n"));
  } else r.in.forEach((x) => l.push("§c-§r ", one(x), "\n"));
  r.out.forEach(([id, a, c]) => l.push("§a+§r ", one([[id], a, c]), "\n"));
  if (r.eu) l.push(`§8${energy(r.eu)} BE/t, ${+(r.time / 20).toFixed(2)} s, ${energy(r.eu * r.time)} BE`);
  if (r.wear) l.push("§8", be("HammerWear", r.wear));
  return join(...l);
}

/** Everything about one item or fluid. */
export function itemForm(player, id, use = false, page = 0, back) {
  const list = recipesFor(id, use), count = Math.max(1, Math.ceil(list.length / 8)), go = (u, p) => itemForm(player, id, u, p, back);
  show(player, nameOf(id), always(player), (ui) => {
    if (FLUIDS[id]) ui.icon(() => fluidIcon(id));
    if (FLUIDS[id]?.eu) ui.label(tr("EuInDieselGenerator", energy(FLUIDS[id].eu)));
    for (const k of TOOLTIPS[short(id)] ?? []) ui.label(join("§7", { translate: k }));
    ui.button(() => join(use ? "" : "§l", be("MadeBy", recipesFor(id).length)), () => go(false, 0));
    ui.button(() => join(use ? "§l" : "", be("UsedFor", recipesFor(id, true).length)), () => go(true, 0));
    ui.line();
    for (const r of list.slice(page * 8, page * 8 + 8)) {
      ui.label(recipeText(r));
      const links = [...new Set([...r.in.flatMap((x) => x[0].slice(0, 3)), ...r.out.map((x) => x[0])])].filter((x) => x !== id).slice(0, 6);
      for (const x of links) ui.button(join("§7> ", nameOf(x)), () => itemForm(player, x, false, 0, () => go(use, page)));
      ui.line();
    }
    if (page > 0) ui.button(be("PageBack", page, count), () => go(use, page - 1));
    if (page < count - 1) ui.button(be("PageNext", page + 2, count), () => go(use, page + 1));
    ui.button(be("Back"), back ?? (() => searchForm(player)));
  });
}
const fold = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC");
/** Ids whose name (in any language of the mod) or id contains every word. Vanilla items are found by their id and their Portuguese name: scripts cannot read the translations of the game. */
export function search(query) {
  build();
  const words = fold(query).split(/[\s_]+/).filter(Boolean);
  const known = new Set([...makes.keys(), ...uses.keys()]);
  return [...known].filter((id) => { const s = `${WORDS[id] ?? ""} ${(NAMES[id] ?? id.split(":")[1]).toLowerCase()} ${id.replaceAll("_", " ")}`; return words.every((w) => s.includes(w)); }).sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
}
export function searchForm(player, query = "", page = 0, back = () => listForm(player)) {
  const list = query ? search(query) : [], held = heldItem(player)?.typeId;
  let typed = query;
  show(player, be("RecipeSearch"), always(player), (ui) => {
    ui.input(be("SearchFor"), () => typed, (v) => { typed = v; });
    ui.button(be("Search"), () => searchForm(player, typed, 0, back));
    if (held) ui.button(be("HeldItem", itemName(held)), () => itemForm(player, held, false, 0, () => searchForm(player, query, page, back)));
    ui.line();
    if (query && !list.length) ui.label(be("NothingFound"));
    for (const id of list.slice(page * PAGE, (page + 1) * PAGE)) ui.button(nameOf(id), () => itemForm(player, id, false, 0, () => searchForm(player, query, page, back)));
    if (page) ui.button(be("PageBack", page, Math.ceil(list.length / PAGE)), () => searchForm(player, query, page - 1, back));
    if (list.length > (page + 1) * PAGE) ui.button(be("PageNext", page + 2, Math.ceil(list.length / PAGE)), () => searchForm(player, query, page + 1, back));
    ui.button(be("Back"), back);
  });
}

// ------------------------------------------------------------------ pages
export const title = (id) => ({ translate: `guide.mi.${id}` });
export function listForm(player) {
  show(player, { translate: "text.modern_industrialization.ModernIndustrialization" }, always(player), (ui) => {
    ui.label(join("§7", tr("BookSubtitle")));
    ui.button(title("index"), () => pageForm(player, "index"));
    ui.button(be("RecipeSearch"), () => searchForm(player));
    ui.button(be("Advancements", done(player).size, Object.keys(ADVANCEMENTS).length), () => advancementForm(player));
    ui.line();
    for (const [id, p] of Object.entries(BOOK)) if (!p.up && id !== "index") ui.button(title(id), () => pageForm(player, id));
  });
}
export function pageForm(player, id) {
  const p = BOOK[id];
  show(player, title(id), always(player), (ui) => {
    p.body.forEach((b, i) => {
      if (b === 0) ui.label({ translate: `guide.mi.${id}.${i}` });
      else if (b.h) ui.header({ translate: `guide.mi.${id}.${i}` });
      else if (b.r) { const r = recipeById(b.r); if (r) { ui.label(recipeText(r)); ui.button(join("§7> ", nameOf(r.out[0][0])), () => itemForm(player, r.out[0][0], false, 0, () => pageForm(player, id))); } }
      else if (b.i) ui.button(join("§7> ", itemName(b.i)), () => itemForm(player, b.i, false, 0, () => pageForm(player, id)));
      else if (b.m) ui.button(join("§7> ", be("BuildList"), ": ", { translate: `tile.${NS}${b.m}.name` }), () => shapeForm(player, b.m, () => pageForm(player, id)));
      else if (b.img) ui.picture(PICTURES.images[b.img], 200);
    });
    for (const [k, c] of Object.entries(BOOK)) if (c.up === id) ui.button(title(k), () => pageForm(player, k));
    ui.button(be("Back"), () => (p.up ? pageForm(player, p.up) : listForm(player)));
  });
}
/** Blocks of the first shape of a multiblock, by layer. */
export function shapeForm(player, m, back) {
  const s = SHAPES[m]?.[0];
  show(player, { translate: `tile.${NS}${m}.name` }, always(player), (ui) => {
    if (!s) ui.label(be("BuildInWorld"));
    else {
      const n = new Map();
      for (const c of s.b) n.set(c[3], (n.get(c[3]) ?? 0) + 1);
      ui.label(join(...[...n].flatMap(([i, k]) => [`${k} x `, itemName(s.p[i][0]), "\n"])));
      const ys = [...new Set(s.b.map((c) => c[1]))].sort((a, b) => b - a), xs = s.b.map((c) => c[0]), zs = s.b.map((c) => c[2]);
      ui.label(be("LayerLegend"));
      for (const y of ys) {
        const rows = [];
        for (let z = Math.max(...zs); z >= Math.min(0, ...zs); z--) { let row = ""; for (let x = Math.max(...xs); x >= Math.min(...xs); x--) { const c = s.b.find((v) => v[0] === x && v[1] === y && v[2] === z); row += x === 0 && y === 0 && z === 0 ? "§e■" : c ? (c[4] >= 0 ? "§b■" : "§7■") : "§0■"; } rows.push(row); }
        ui.label(join(be("Layer", y), "\n", rows.join("\n")));
      }
    }
    ui.button(be("Back"), back);
  });
}

// ------------------------------------------------------------------ advancements
export function advancementForm(player, id = "guidebook", back = () => listForm(player)) {
  const have = done(player), a = ADVANCEMENTS[id], kids = Object.keys(ADVANCEMENTS).filter((k) => ADVANCEMENTS[k].p === id && (!ADVANCEMENTS[k].hidden || have.has(k)));
  show(player, advancementTitle(id), always(player), (ui) => {
    ui.label(join(have.has(id) ? "§a" : "§7", { translate: a.d }));
    if (a.icon) ui.button(join("§7> ", itemName(a.icon)), () => itemForm(player, a.icon, false, 0, () => advancementForm(player, id, back)));
    ui.line();
    for (const k of kids) ui.button(join(have.has(k) ? "§a✔ " : "§7", advancementTitle(k)), () => advancementForm(player, k, back));
    ui.button(be("Back"), () => (a.p ? advancementForm(player, a.p, back) : back()));
  });
}
