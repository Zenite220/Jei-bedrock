// Screens of the steam drill, the portable storage unit and the forge hammer.
import { GEAR, BATTERIES, HAMMERS, HAMMER_RECIPES } from "../data/gear.js";
import { FUELS } from "../data/misc.js";
import { joinRecipes } from "../compat/join.js";
import { tr, join, energy, bar, itemName, heldItem, inventoryOf, isCreative, maxStack } from "../core/util.js";
import { baseOf, read, editHeld, unitCapacity } from "../player/gear.js";
import { award } from "../player/progress.js";
import { AT, PICS } from "../data/panels.js";
import { fetchItems, giveMany } from "./forms.js";
import { be, cell, iconOf, inventoryCells, itemCell, present, show } from "./panel.js";

/** Item id -> amount in the inventory, for the ids that pass the test; items with their own data are left alone. */
export function owned(player, test) {
  const c = inventoryOf(player), n = new Map();
  for (let i = 0; i < c.size; i++) { const s = c.getSlot(i); if (s.hasItem() && test(s.typeId)) n.set(s.typeId, (n.get(s.typeId) ?? 0) + s.amount); }
  return n;
}

export function gearForm(player, base) {
  const d = GEAR[base], drill = d.k === "drill", max = drill ? (id) => maxStack(id) : () => d.max;
  const holds = () => { const s = heldItem(player); return player.isValid && !!s && baseOf(s.typeId) === base; };
  const get = () => read(heldItem(player));
  const fits = (id) => (drill ? (FUELS[id] ?? 0) > 0 : BATTERIES[id] !== undefined);
  const put = (id) => {
    let left = 0;
    editHeld(player, (o) => {
      if (o.n && o.r !== id) return false;
      const n = fetchItems(player, id, Math.min(max(id) - (o.n ?? 0), isCreative(player) ? max(id) : owned(player, (x) => x === id).get(id) ?? 0));
      if (!n) return false;
      o.r = id;
      o.n = (o.n ?? 0) + n;
      left = n;
    });
    return left;
  };
  const take = () => {
    let out;
    editHeld(player, (o) => {
      if (!o.n) return false;
      const n = Math.min(o.n, maxStack(o.r));
      out = [o.r, n];
      o.n -= n;
      if (!o.n) { delete o.n; delete o.r; }
      if (!drill) { o.e = Math.min(o.e ?? 0, unitCapacity(o)); if (!o.e) delete o.e; }
    });
    if (out) giveMany(player, ...out);
  };
  return show(player, { translate: `item.${base}.name` }, holds, (ui) => {
    if (drill) {
      ui.label(() => { const w = get().w ?? 0; return join(tr("WaterPercent", Math.floor((100 * w) / d.water)), "\n", bar(w, d.water)); });
      ui.label(() => tr("SecondsLeft", Math.ceil((get().b ?? 0) / 100)), () => get().b > 0);
      ui.toggle(tr("MiningArea", tr("MiningArea3x3")), () => !get().one, (v) => editHeld(player, (o) => { if (v) delete o.one; else o.one = 1; }));
      ui.toggle(tr("ToolSwitchedSilkTouch"), () => !get().x, (v) => editHeld(player, (o) => { if (v) delete o.x; else o.x = 1; }));
    } else ui.label(() => { const o = get(); return join(tr("EnergyStored", tr("EuMaxed", energy(o.e ?? 0), energy(unitCapacity(o)), "")), "\n", bar(o.e ?? 0, unitCapacity(o))); });
    ui.line();
    if (get().n) ui.item(get().r, join(itemName(get().r), `  ${get().n} / ${max(get().r)}`, "\n§7", be("TakeOutStack")), take);
    else ui.label(tr("Empty"));
    const o = get(), list = isCreative(player) && !drill ? new Map(Object.keys(BATTERIES).map((k) => [k, d.max])) : owned(player, fits);
    for (const [id, n] of list) if (!o.n || o.r === id) ui.item(id, be("PutIn", itemName(id), n), () => put(id));
    if (!list.size) ui.label(be(drill ? "NoFuelCarried" : "NoBatteriesCarried"));
  });
}

// ------------------------------------------------------------------ forge hammer
let byInput;
function index() {
  if (byInput) return byInput;
  joinRecipes();
  byInput = new Map();
  for (const r of HAMMER_RECIPES) for (const id of r[1]) { if (!byInput.has(id)) byInput.set(id, []); byInput.get(id).push(r); }
  return byInput;
}
/** The hammer that gets used: the one in the hand, else the first one carried. */
function hammerSlot(player) {
  const c = inventoryOf(player);
  if (HAMMERS.includes(heldItem(player)?.typeId)) return player.selectedSlotIndex;
  for (let i = 0; i < c.size; i++) { const s = c.getSlot(i); if (s.hasItem() && HAMMERS.includes(s.typeId)) return i; }
  return -1;
}
/** ForgeHammerScreenHandler: recipes that need a tool replace the plain ones with the same result. */
export function hammerRecipes(input, hasTool) {
  const all = (index().get(input) ?? []).filter((r) => hasTool || !r[3]), better = new Set(all.filter((r) => r[3]).map((r) => r[4]));
  return all.filter((r) => r[3] || !better.has(r[4])).sort((a, b) => (a[0] < b[0] ? -1 : 1));
}
/** Crafts up to `times`; returns how often it worked. */
export function hammer(player, input, r, times = 1) {
  const c = inventoryOf(player), free = isCreative(player);
  let done = 0;
  for (; done < times; done++) {
    if (!free && (owned(player, (id) => id === input).get(input) ?? 0) < r[2]) break;
    if (r[3]) {
      const i = hammerSlot(player);
      if (i < 0) break;
      const s = c.getItem(i), bar = s.getComponent("minecraft:durability");
      if (!free) {
        if (bar.damage + r[3] >= bar.maxDurability) { c.setItem(i, undefined); player.playSound("random.break"); }
        else { bar.damage += r[3]; c.setItem(i, s); }
      }
    }
    fetchItems(player, input, r[2]);
    giveMany(player, r[4], r[5]);
  }
  if (done) { player.playSound("smithing_table.use"); award(player, r[4]); }
  return done;
}
const reach = (player, at) => () => { const p = player.isValid && player.location; return p && player.dimension.id === at.dim && Math.abs(p.x - at.x) < 8 && Math.abs(p.y - at.y) < 8 && Math.abs(p.z - at.z) < 8; };
const TIMES = [1, 8, 64];                                                         // how often a press on a recipe crafts
/**
 * ForgeHammerScreen.java: material, hammer and result above the player's items, the recipes between them. Items cannot be dragged
 * on a form: a press on one of the player's items makes it the material, and results go to the inventory.
 */
export function hammerForm(player, at, input, last, times = 1) {
  const know = index(), have = owned(player, (id) => know.has(id)), i = hammerSlot(player), c = inventoryOf(player), held = heldItem(player)?.typeId;
  input ??= know.has(held) ? held : have.size === 1 ? [...have.keys()][0] : undefined;
  if (input && !have.has(input)) input = undefined;
  const again = () => hammerForm(player, at, input, last, times), rows = inventoryCells(player, (s) => { if (s && know.has(s.typeId)) { player.playSound("block.stonecutter.use"); hammerForm(player, at, s.typeId, undefined, times); } else player.playSound("note.bass"); });
  const on = (k, r) => { rows[AT["hammer." + k]] = r; };
  if (input) on("input", itemCell(input, () => { hammerForm(player, at, "", undefined, times); }, have.get(input)));
  if (i >= 0) { const s = c.getItem(i), b = s.getComponent("minecraft:durability"); on("tool", cell(join(itemName(s.typeId), `\n§7${b.maxDurability - b.damage} / ${b.maxDurability}`), iconOf(s.typeId), again)); } else on("tool", cell(be("NoHammer"), undefined, again));
  if (last) on("output", itemCell(last[0], again, last[1]));
  on("times", cell(`x${times}`, PICS.square, () => { hammerForm(player, at, input, last, TIMES[(TIMES.indexOf(times) + 1) % TIMES.length]); }));
  hammerRecipes(input, i >= 0).forEach((r, k) => {
    rows[AT["hammer.recipes"] + k] = cell(join(itemName(r[4]), ` x${r[5]}\n§7-${r[2]}x `, itemName(input), r[3] ? join(", ", be("HammerWear", r[3])) : ""), iconOf(r[4]), () => {
      const n = hammer(player, input, r, times);
      hammerForm(player, at, input, n ? [r[4], n * r[5]] : last, times);
    }, r[5]);
  });
  if (!input) on("text", cell(join("§f", be(have.size ? "ChooseMaterial" : "NothingToHammer")), undefined, again));
  return present(player, "hammer", { translate: "tile.modern_industrialization:forge_hammer.name" }, rows, { valid: reach(player, at), again });
}
