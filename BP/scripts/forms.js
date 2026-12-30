// Shows the mod's own form screens. The resource pack draws a form by its title; every element is one button of the form.
import { ActionFormData, FormCancelationReason, ModalFormData } from "@minecraft/server-ui";
import { BlockTypes, ItemTypes, system } from "@minecraft/server";
import { ITEM_IDS, TEXTURES } from "./data_icons.js";
import { SCREENS } from "./data_screens.js";
import { descName, factsOf, filterSize } from "./filters.js";
import { t } from "./lore.js";
import { bleep } from "./effects.js";

export const WIDGETS = "textures/modularrouters/gui/widgets/";
export const widget = (name) => `${WIDGETS}${name}`;

// ------------------------------------------------------------------ item pictures
let shift;
/**
 * The client looks up an item's picture by number. Vanilla numbers are fixed, except for the newest items: they come
 * after the items of the packs in this world.
 */
export function itemIcon(typeId) {
  if (typeId in TEXTURES) return TEXTURES[typeId];
  const id = typeId.startsWith("minecraft:") ? ITEM_IDS[typeId.slice(10)] : undefined;
  if (id === undefined) return widget("info");
  shift ??= ItemTypes.getAll().filter((i) => !i.id.startsWith("minecraft:") && !BlockTypes.get(i.id)).length;
  return String((id >= 854 ? id + shift : id) * 65536);
}

/** Names have to fit "c:NN;tooltip", see ui_contract.json. */
const cell = (n, tooltip, selected) => ({ rawtext: [{ text: `${selected ? "s" : "c"}:${n > 1 ? String(n).padStart(2) : "  "};` }, ...tooltip] });
export const EMPTY = { text: "" };

/** @param {ItemStack|undefined} item @param {object[]} more extra tooltip lines */
export function itemCell(item, selected, more = []) {
  if (!item) return EMPTY;
  const lore = item.getRawLore?.() ?? [];
  const name = item.nameTag ? { text: item.nameTag } : { translate: item.localizationKey };
  return { text: cell(item.amount, [name, ...lore.flatMap((l) => [{ text: "\n§7" }, typeof l === "string" ? { text: l } : l]), ...more.flatMap((l) => [{ text: "\n§7" }, l])], selected), icon: itemIcon(item.typeId) };
}
/** @param d a descriptor from filters.js @param {object[]} more extra tooltip lines */
export function ghostCell(d, selected, more = []) {
  if (!d) return { text: cell(1, more, selected), icon: undefined };
  const n = filterSize(d);
  return { text: cell(d.n ?? 1, [descName(d), ...(n === undefined ? [] : [{ text: ` [${n}]` }]), ...more], selected), icon: itemIcon(d.t) };
}
/** An empty slot that still can be clicked */
export const emptyCell = (selected, tooltip = []) => ({ text: cell(1, tooltip, selected) });
export const nameOf = (typeId) => ({ translate: factsOf(typeId).key });

// ------------------------------------------------------------------ showing
/** Forms cannot open while the player has another screen, such as the inventory or chat. */
async function untilShown(player, form) {
  for (let i = 0; i < 40; i++) {
    const answer = await form.show(player);
    if (answer.cancelationReason !== FormCancelationReason.UserBusy) return answer;
    await system.waitTicks(3);
    if (!player.isValid) break;
  }
  return { canceled: true };
}

/** Players with one of our forms open, so that one click does not open two */
const busy = new Set();
export const isBusy = (player) => busy.has(player.id);
/** Run a chain of screens for a player. */
export async function session(player, run) {
  if (busy.has(player.id)) return;
  busy.add(player.id);
  try {
    await run();
  } finally {
    busy.delete(player.id);
  }
}

/**
 * @param {string} screen name in ui_contract.json
 * @param {Object<string, {text?: string|RawMessage, icon?: string}>} parts by element; elements without an entry stay hidden
 * @returns {Promise<string|undefined>} name of the clicked element, undefined when the player closed the screen
 */
export async function show(player, screen, parts, body) {
  const base = screen.startsWith("module.") ? "module" : undefined;
  const elements = [...(base ? SCREENS[base] : []), ...SCREENS[screen]];
  for (const name in parts) if (!elements.some(([e]) => e === name)) throw new Error(`screen ${screen} has no ${name}`);
  const form = new ActionFormData().title(`mr:${screen};`);
  if (body) form.body(body);
  for (const [name] of elements) {
    const { text = parts[name] ? " " : "", icon } = parts[name] ?? {};
    if (icon) form.button(text, icon);
    else form.button(text);
  }
  // Tells the client which screens to build, see "built" in RP/ui/modularrouters/forms.json. Last, so the buttons keep their numbers.
  if (screen === "book") form.divider();
  else form.header(" ");
  const answer = await untilShown(player, form);
  return answer.canceled || !player.isValid ? undefined : elements[answer.selection][0];
}

/** Ask for a text. @returns {Promise<string|undefined>} */
export async function askText(player, title, label, value) {
  const form = new ModalFormData().title({ rawtext: [{ text: "mr:entry;" }, title]}).textField(label, "", { defaultValue: String(value) });
  const answer = await untilShown(player, form);
  return answer.canceled ? undefined : String(answer.formValues[0]);
}
/** Ask for a whole number. Java's number fields do not take anything out of range; here it is refused with the mod's error sound. */
export async function askNumber(player, title, min, max, value, whole = true) {
  const text = await askText(player, title, { rawtext: [t("port.enterValue"), { text: ` (${min} → ${max})` }] }, value);
  if (text === undefined) return undefined;
  const n = text.trim() === "" ? (min > 0 ? min : 0) : Number(text.replace(",", "."));
  if (Number.isFinite(n) && n >= min && n <= max && (!whole || Number.isInteger(n))) return n;
  bleep(player, "error", 1);
  return undefined;
}

