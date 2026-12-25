// Screens of the steam drill, the portable storage unit and the forge hammer.
import { GEAR, BATTERIES, HAMMERS, HAMMER_RECIPES } from "../data/gear.js";
import { FUELS } from "../data/misc.js";
import { joinRecipes } from "../compat/mekanism.js";
import { tr, join, energy, bar, itemName, heldItem, inventoryOf, isCreative, maxStack } from "../core/util.js";
import { baseOf, read, editHeld, unitCapacity } from "../player/gear.js";
import { award } from "../player/progress.js";
import { show, be, fetchItems, giveMany } from "./forms.js";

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
    gearForm(player, base);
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
    gearForm(player, base);
  };
  show(player, { translate: `item.${base}.name` }, holds, (ui) => {
    if (drill) {
      ui.label(() => { const w = get().w ?? 0; return join(tr("WaterPercent", Math.floor((100 * w) / d.water)), "\n", bar(w, d.water)); });
      ui.label(() => tr("SecondsLeft", Math.ceil((get().b ?? 0) / 100)), () => get().b > 0);
      ui.toggle(tr("MiningArea", tr("MiningArea3x3")), () => !get().one, (v) => editHeld(player, (o) => { if (v) delete o.one; else o.one = 1; }));
      ui.toggle(tr("ToolSwitchedSilkTouch"), () => !get().x, (v) => editHeld(player, (o) => { if (v) delete o.x; else o.x = 1; }));
    } else ui.label(() => { const o = get(); return join(tr("EnergyStored", tr("EuMaxed", energy(o.e ?? 0), energy(unitCapacity(o)), "")), "\n", bar(o.e ?? 0, unitCapacity(o))); });
    ui.label(() => { const o = get(); return o.n ? join(itemName(o.r), `  ${o.n} / ${max(o.r)}`) : tr("Empty"); });
    ui.button(be("TakeOutStack"), take, () => get().n > 0);
    const o = get(), list = isCreative(player) && !drill ? new Map(Object.keys(BATTERIES).map((k) => [k, d.max])) : owned(player, fits);
    for (const [id, n] of list) if (!o.n || o.r === id) ui.button(be("PutIn", itemName(id), n), () => put(id));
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
export function hammerForm(player, at, input) {
  const have = owned(player, (id) => byInput.has(id)), tool = hammerSlot(player) >= 0, valid = reach(player, at);
  input ??= byInput.has(heldItem(player)?.typeId) ? heldItem(player).typeId : have.size === 1 ? [...have.keys()][0] : undefined;
  if (input && !have.has(input)) input = undefined;
  let times = 1;
  show(player, { translate: `tile.modern_industrialization:forge_hammer.name` }, valid, (ui) => {
    ui.label(() => { const i = hammerSlot(player); if (i < 0) return be("NoHammer"); const s = inventoryOf(player).getItem(i), b = s.getComponent("minecraft:durability"); return join(itemName(s.typeId), `  ${b.maxDurability - b.damage} / ${b.maxDurability}`); });
    if (!input) {
      if (!have.size) ui.label(be("NothingToHammer"));
      for (const [id, n] of have) ui.button(join(itemName(id), ` x${n}`), () => { player.playSound("block.stonecutter.use"); hammerForm(player, at, id); });
      return;
    }
    const left = () => owned(player, (id) => id === input).get(input) ?? 0;
    ui.header(() => join(itemName(input), ` x${left()}`));
    ui.slide(be("Repeat"), 1, 64, () => times, (v) => { times = v; });
    for (const r of hammerRecipes(input, tool)) ui.button(join(itemName(r[4]), ` x${r[5]}`, r[2] > 1 ? ` §8(-${r[2]})` : "", r[3] ? join(" §8", be("HammerWear", r[3])) : ""), () => { hammer(player, input, r, times); if (!left() || (hammerSlot(player) >= 0) !== tool) hammerForm(player, at); }, () => left() >= r[2]);
    if (have.size > 1) ui.button(be("Back"), () => hammerForm(player, at, ""));
  });
}
