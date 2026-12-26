// The forms of the mod. RP/ui/mi/panel.json draws them: the title says which screen it is, and marks in front of the texts say how
// a row looks. Lists grow with their rows; on the other screens every row has a fixed place (AT in data/panels.js).
import { system } from "@minecraft/server";
import { ActionFormData, ModalFormData, uiManager } from "@minecraft/server-ui";
import { FLUIDS } from "../data/fluids.js";
import { DRAWN, FLAT, PLAIN } from "../data/icons.js";
import { SCREEN, LOOK, COUNT, PICS } from "../data/panels.js";
import { inventoryOf, itemName, join, num, tr } from "../core/util.js";

export const be = (k, ...a) => tr("be." + k, ...a);
export const open = new Map();                          // player id -> {kind, title, rows, valid}: what the player looks at

// ------------------------------------------------------------------ pictures
const icons = new Map();
const key = (id) => (id.startsWith("minecraft:") ? "v_" + id.slice(10) : id.slice(id.indexOf(":") + 1));
for (const k of DRAWN.split("|")) icons.set(k, "textures/ui/mi/item/" + k);
for (const [k, v] of Object.entries(FLAT)) icons.set(k, "textures/" + v);
for (const k of PLAIN.split("|")) icons.set("v_" + k, "textures/items/" + k);
export const fluidIcon = (f) => (f ? `textures/ui/mi/fluid/${f.split(":")[1]}` : "textures/ui/mi/slot/fluid");
const OURS = /^(minecraft|modern_industrialization):/;
/** The picture of an item or fluid; items of other add-ons have a question mark, their name is the text of the slot. */
export const iconOf = (id) => (FLUIDS[id] ? fluidIcon(id) : (OURS.test(id) && icons.get(key(id))) || "textures/ui/mi/item/unknown");

// ------------------------------------------------------------------ rows
const NOTHING = () => {};
const small = (n) => (n === undefined || n === 1 || n === "" ? "" : typeof n === "number" ? num(n) : n);
/** Something with a fixed place: the first characters are the number on it, the rest is its name. */
export const cell = (name, icon, act, n, on) => [join(small(n).slice(0, COUNT).padStart(COUNT), LOOK.cell, on ? LOOK.on : "", name), icon ?? "textures/ui/mi/button/none", act];
export const itemCell = (id, act, n) => cell(itemName(id), iconOf(id), act, n);
const EMPTY = ["", undefined, NOTHING];
const row = (kind) => (text, icon, act) => [join(LOOK[kind], text), icon, act];
export const line = () => row("line")("");
export const words = row("text"), button = row("button"), picture = row("picture"), tool = (name, act) => [LOOK.tool, PICS[name], act];

/** The player's items in the places 0 to 35, as below every screen in Java: the 27 slots, then the hotbar. */
export function inventoryCells(player, act) {
  const c = inventoryOf(player), cells = [];
  for (let k = 0; k < 36; k++) {
    const i = k < 27 ? k + 9 : k - 27, s = c.getItem(i);
    if (s) cells[k] = cell(s.nameTag ?? itemName(s.typeId), iconOf(s.typeId), () => act(c.getItem(i), i), s.amount);
  }
  return cells;
}

// ------------------------------------------------------------------ showing
/** Forms cannot change while they are open: a click acts and shows the screen again, unless it led to another one or returned false. */
export function present(player, kind, title, rows, { valid = () => player.isValid, again } = {}) {
  if (!player.isValid) return undefined;
  const form = new ActionFormData().title(join(SCREEN[kind], title)).body(""), list = Array.from(rows, (r) => r ?? EMPTY);
  for (const [text, icon] of list) form.button(text, icon);
  const s = { kind, title, rows: list, valid, press: (i) => {
    const act = list[i]?.[2];
    if (!act || !valid()) return;
    const stay = act() !== false;
    if (stay && again && open.get(player.id) === s && valid()) again();
  } };
  return run(player, s, form.show(player), (r) => s.press(r.selection));
}
function run(player, s, shown, act) {
  s.player = player;
  open.set(player.id, s);
  shown.then((r) => {
    if (r.canceled) { if (open.get(player.id) === s) open.delete(player.id); return; }
    if (player.isValid) act(r);
    if (open.get(player.id) === s) open.delete(player.id);
  }).catch((e) => {
    if (open.get(player.id) === s) open.delete(player.id);
    if (player.isValid && !/quit|left/i.test(String(e))) console.warn(`[MI] form: ${e}\n${e?.stack}`);
  });
  return s;
}
/** One line to type. */
export function ask(player, title, label, value, act) {
  const form = new ModalFormData().title(join(SCREEN.ask, title)).textField(label, "", { defaultValue: value }).submitButton(title);
  const s = { kind: "ask", title, rows: [], valid: () => player.isValid, answer: (v) => act(v) };
  return run(player, s, form.show(player), (r) => s.answer(String(r.formValues?.[0] ?? "")));
}
/** Closes the screens whose block is gone or out of reach. */
export function startForms() {
  system.runInterval(() => { checkForms(); }, 5);
}
export function checkForms() {
  for (const [id, s] of open) {
    if (s.valid()) continue;
    open.delete(id);
    if (s.player?.isValid) try { uiManager.closeAllForms(s.player); } catch { /* already closed */ }
  }
}

/**
 * A list: `build(ui)` adds its rows. Labels may be functions, and `when` leaves a row out.
 * back: a button in the bar above; tools: more of them, [[name of the picture, what it does]]
 */
export function show(player, title, valid, build, { back, tools = [], kind = "list" } = {}) {
  const rows = [], get = (v) => (typeof v === "function" ? v() : v), add = (r, when) => { if (!when || when()) rows.push(r); };
  const again = () => show(player, title, valid, build, { back, tools, kind });
  for (const [n, act] of [...(back ? [["back", back]] : []), ...tools]) rows.push(tool(n, act));
  const ui = {
    label: (text, when) => { if (!when || when()) { const t = get(text); if (t !== "") rows.push(words(t, undefined, NOTHING)); } },
    header: (text) => rows.push(words(join("§l§f", get(text), "§r"), undefined, NOTHING)),
    line: () => rows.push(line()),
    button: (text, act, when, icon) => add(button(get(text), icon ?? PICS.next, act), when),
    item: (id, text, act) => rows.push(button(text, iconOf(id), act)),
    picture: (path, act = NOTHING) => rows.push(picture("", path, act)),
    toggle: (text, value, set) => rows.push(button(get(text), PICS[value() ? "on" : "off"], () => set(!value()))),
    /** One of several: every press takes the next. */
    choose: (text, names, value, set) => rows.push(button(join(get(text), ": §e", names[value()] ?? ""), PICS.next, () => set((value() + 1) % names.length))),
  };
  build(ui);
  return present(player, kind, title, rows, { valid, again });
}
