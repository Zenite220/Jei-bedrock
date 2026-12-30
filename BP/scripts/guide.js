// The manual. Java shows it with the Patchouli mod; this shows the same pages in the mod's own form screen.
import { itemCell, itemIcon, nameOf, show } from "./forms.js";
import { BOOK, GRIDS } from "./data_book.js";
import { t } from "./lore.js";
import { ItemStack } from "@minecraft/server";

const ENTRIES = 24;
const tr = (key) => ({ translate: key });
const find = (link) => {
  const [category, entry] = link.split("#")[0].split("/");
  const c = BOOK.categories.find((x) => x.id === category);
  const e = c?.entries.find((x) => x.id === entry);
  return e && { category: c, entry: e };
};
const button = (x) => ({ text: tr(x.name), icon: itemIcon(x.icon) });
/** Lines of text next to a picture or crafting grid start below it. */
const below = (text) => ({ rawtext: [{ text: "\n".repeat(13) }, text] });

/** A page of the jar's book can hold two recipes; here each gets a page. The words that link to other entries are listed at the end. */
function pagesOf({ entry }) {
  const pages = entry.pages.flatMap((p) => (p.type === "crafting" ? [p.recipe, p.recipe2].filter(Boolean).map((recipe) => ({ type: "crafting", recipe })) : [p]));
  const links = [...new Set(entry.pages.flatMap((p) => p.links ?? []).map((l) => l.split("#")[0]))].map(find).filter((l) => l && l.entry !== entry);
  if (links.length) pages.push({ type: "links", links: links.slice(0, ENTRIES) });
  return pages;
}

export async function guideScreen(player) {
  /** Where the reader is: [] contents, [category], [category, entry]; and what the back button returns to */
  const history = [];
  let at = {};
  let page = 0;
  const go = (to) => {
    history.push({ at, page });
    at = to;
    page = 0;
  };
  for (;;) {
    const parts = {};
    let body;
    const clicks = [];
    const list = (things) => things.forEach((x, i) => { parts[`entry_${i}`] = button(x.entry ?? x); clicks[i] = x; });
    if (at.entry) {
      const pages = pagesOf(at);
      const p = pages[page];
      parts.title = { text: { rawtext: [tr(at.entry.name), ...(p.title ? [{ text: ": " }, tr(p.title)] : [])] } };
      parts.page = { text: `${page + 1} / ${pages.length}` };
      if (page > 0) parts.prev = { text: t("port.prev") };
      if (page < pages.length - 1) parts.next = { text: t("port.next") };
      if (p.type === "text") body = tr(p.text);
      else if (p.type === "image") {
        parts.picture = { icon: p.images[0] };
        body = below(tr(p.text));
      } else if (p.type === "spotlight") {
        parts.result = itemCell(new ItemStack(p.item));
        body = { rawtext: [{ text: "§l" }, nameOf(p.item), { text: "§r\n\n" }, tr(p.text)] };
      } else if (p.type === "crafting") {
        const [cells, result, n] = GRIDS[p.recipe];
        cells.forEach((id, i) => { if (id) parts[`recipe_${i}`] = itemCell(new ItemStack(id)); });
        const item = new ItemStack(result);
        parts.result = { ...itemCell(item), text: { rawtext: [{ text: `c:${n > 1 ? String(n).padStart(2) : "  "};` }, nameOf(result)] } };
        body = { rawtext: [{ text: "§l" }, nameOf(result), { text: n > 1 ? ` §rx${n}` : "§r" }] };
      } else list(p.links);
    } else if (at.category) {
      parts.title = button(at.category);
      delete parts.title.icon;
      const entries = at.category.entries.map((entry) => ({ category: at.category, entry }));
      list(entries);
    } else {
      parts.title = { text: tr(BOOK.name) };
      body = below(tr(BOOK.landing_text));
      list(BOOK.categories.map((category) => ({ category, name: category.name, icon: category.icon })));
    }
    if (history.length) parts.back = { icon: "textures/modularrouters/gui/widgets/back" };
    const name = await show(player, "book", parts, body);
    if (name === undefined) return;
    const entry = /^entry_(\d+)$/.exec(name);
    if (name === "back") ({ at, page } = history.pop());
    else if (name === "prev") page--;
    else if (name === "next") page++;
    else if (entry) {
      const to = clicks[Number(entry[1])];
      go(to.entry ? { category: to.category, entry: to.entry } : { category: to.category });
    }
  }
}
