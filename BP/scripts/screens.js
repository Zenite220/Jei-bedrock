// The settings screen of a module and the screens of the smart filters.
import { ItemStack, world } from "@minecraft/server";
import { NS, blockAt, inventoryOf, isModule, isRouter, isUpgrade, signature, withAmount } from "./common.js";
import { config, optionsOf } from "./config.js";
import { bleep } from "./effects.js";
import { FILTER_LIMITS, INSPECTION_OPS, INSPECTION_SUBJECTS, describe, factsOf, isSmartFilter, readFilter, rebuild, validRegex, writeFilter } from "./filters.js";
import { EMPTY, askNumber, askText, emptyCell, ghostCell, itemCell, itemIcon, nameOf, show, widget } from "./forms.js";
import { handlerAt } from "./handlers.js";
import { comparisonText, t, usageOf } from "./lore.js";
import { REDSTONE_MODES, compilerFor } from "./modules.js";
import { routerAt } from "./registry.js";
import { SCREENS } from "./data_screens.js";
import { giveTo } from "./screen.js";
import { mayUse } from "./security.js";
import { AUGMENT_SLOTS, FILTER_SIZE, MODULES, augmentCount, kindOf, maxAugments, readSettings, writeSettings } from "./settings.js";

const text = (s) => ({ text: s });
const join = (...parts) => ({ rawtext: parts.map((p) => (typeof p === "string" ? text(p) : p)) });
const next = (list, value) => list[(list.indexOf(value) + 1) % list.length];
const pockets = (player) => player.getComponent("minecraft:inventory").container;
/** Screen element -> inventory slot */
const inventorySlot = (name) => {
  const m = /^(inv|hotbar)_(\d+)$/.exec(name);
  return m ? Number(m[2]) + (m[1] === "inv" ? 9 : 0) : undefined;
};

// ------------------------------------------------------------------ what is being edited
/**
 * An item that a screen changes, wherever it is. `read` gives the item as it is now, or undefined when it is gone or
 * may no longer be touched; `write` stores the changed one.
 * @typedef {{read: () => ItemStack|undefined, write: (item: ItemStack) => void, router?: object, slot?: number, parent?: object, module?: object}} Handle
 */
export function handHandle(player) {
  const slot = player.selectedSlotIndex;
  const type = pockets(player).getItem(slot)?.typeId;
  const read = () => {
    const item = player.isValid ? pockets(player).getItem(slot) : undefined;
    return item && (item.typeId === type || kindOf(item.typeId) === kindOf(type)) ? item : undefined;
  };
  return { read, write: (item) => pockets(player).setItem(slot, item), slot };
}

export function routerHandle(player, block, slot) {
  const { dimension, location } = block;
  const now = () => {
    const b = player.isValid && player.dimension.id === dimension.id ? blockAt(dimension, location) : undefined;
    const p = player.location;
    if (!b || !isRouter(b.typeId) || Math.hypot(p.x - location.x - 0.5, p.y - location.y - 0.5, p.z - location.z - 0.5) > 10) return undefined;
    const router = routerAt(b);
    return mayUse(router, player) ? { router, container: inventoryOf(b) } : undefined;
  };
  return {
    read: () => now()?.container.getItem(slot),
    write(item) {
      const n = now();
      if (!n) return;
      n.container.setItem(slot, item);
      n.router.invalidate();
    },
    get router() {
      return now()?.router;
    },
    routerSlot: slot,
  };
}

/** A smart filter in a module's filter slot: a ghost, so its data is part of the module. */
function filterHandle(module, slot) {
  const ghost = () => {
    const item = module.read();
    return item && isModule(item) ? readSettings(item).filter[slot] : undefined;
  };
  return {
    read: () => (isSmartFilter(ghost()?.t) ? rebuild(ghost()) : undefined),
    write(item) {
      const holder = module.read();
      const s = readSettings(holder);
      s.filter[slot] = describe(item);
      module.write(writeSettings(holder, s));
    },
    module,
    get router() {
      return module.router;
    },
  };
}

/**
 * Show a screen again and again until the player closes it.
 * Between showing and clicking others may have changed the item, for example in a router two players use.
 * Then the click does not count and the screen is shown with the new state.
 * @param {(item, state) => Promise<string|undefined>} draw
 * @param {(name, item, state) => any} click returns "back" to leave, or nothing
 * @returns {Promise<"back"|undefined>}
 */
async function loop(handle, state, draw, click) {
  for (;;) {
    const item = handle.read();
    if (!item) return undefined;
    const before = signature(item);
    const name = await draw(item, state);
    if (name === undefined) return undefined;
    const now = handle.read();
    if (!now) return undefined;
    if (signature(now) !== before) continue;
    if (await click(name, now, state) === "back") return "back";
  }
}
/** After a question that took time: is the item still the one we showed? */
const unchanged = (handle, item) => signature(handle.read()) === signature(item);

const inventoryParts = (player, selected, locked, help = false) => Object.fromEntries(Array.from({ length: 36 }, (_, i) => {
  const item = pockets(player).getItem(i);
  return [i < 9 ? `hotbar_${i}` : `inv_${i - 9}`, i === locked || !item ? EMPTY : itemCell(item, selected === i, help ? usageOf(item.typeId) : [])];
}));

// ------------------------------------------------------------------ modules
const VARIANT = { fluid_module_2: "fluid", extruder_module_2: "extruder_2" };
const variantOf = (kind) => {
  const v = VARIANT[kind] ?? kind.replace(/_module$/, "");
  return ["activator", "breaker", "detector", "distributor", "energy_distributor", "extruder_2", "flinger", "fluid", "player", "vacuum"].includes(v) ? v : "basic";
};
const DIRECTIONS = ["none", "up", "left", "front", "right", "down", "back"];
const TERMINATIONS = ["none", "ran", "not_ran"];
const ACTIONS = { item_or_block: "minecraft:flint_and_steel", use_item_on_entity: "minecraft:player_head", attack_entity: "minecraft:iron_sword" };
const LOOKS = ["level", "above", "below"];
const ENTITY_MODES = ["nearest", "random", "round_robin"];
const STRATEGIES = ["round_robin", "random", "nearest_first", "furthest_first"];
const SECTIONS = { main: "minecraft:chest", main_no_hotbar: "minecraft:barrel", armor: "minecraft:diamond_chestplate", offhand: "minecraft:shield", ender: "minecraft:ender_chest" };
const FLINGER = { speed: [0, 20], pitch: [-90, 90], yaw: [-60, 60] };
const TRANSFERS = ["to_router", "from_router"];
const field = (n) => ({ text: String(n) });
const numberHelp = () => t("guiText.tooltip.numberFieldTooltip");
const transferCell = (value) => ({ text: t(`itemText.transfer_direction.${value}`), icon: widget(`transfer_${value}`) });

/** The part of the screen that only one kind of module has. */
function specificParts(kind, s, handle, help) {
  const h = (name, key) => (help ? { [`help_${name}`]: { text: t(`guiText.popup.${key}`) } } : {});
  switch (variantOf(kind)) {
    case "activator": {
      const block = s.action === "item_or_block";
      return {
        action: { text: join(t("guiText.tooltip.activator.action"), ": ", t(`itemText.activator.action.${s.action}`)), icon: itemIcon(ACTIONS[s.action]) },
        sneak: { text: t("guiText.tooltip.activator.sneak"), icon: widget(s.sneaking ? "checked" : "delete") },
        look_or_entity_mode: block ? { text: t(`itemText.activator.direction.${s.look}`), icon: widget(`look_${s.look}`) }
          : { text: t(`itemText.activator.entityMode.${s.entityMode}`), icon: widget(`entity_${s.entityMode}`) },
        label_action: { text: t("guiText.tooltip.activator.action") }, label_sneak: { text: t("guiText.tooltip.activator.sneak") },
        label_look_or_entity_mode: { text: t(`guiText.tooltip.activator.${block ? "lookDirection" : "entityMode"}`) },
        ...h("action", "activator.action"), ...h("sneak", "activator.sneak"), ...h("look_or_entity_mode", `activator.${block ? "look" : "entity"}`),
      };
    }
    case "breaker": return { match_type: { text: t(`guiText.label.breakMatchType.${s.matchType}`), icon: itemIcon(`minecraft:iron_${s.matchType === "item" ? "ingot" : "block"}`) },
      ...h("match_type", "breaker.matchType") };
    case "detector": return { signal_icon: { text: join(t("guiText.tooltip.detectorTooltip"), "\n", numberHelp()), icon: itemIcon("minecraft:redstone") },
      signal_level: field(s.signalLevel), signal_type: { text: t(`itemText.misc.strongSignal.${s.strongSignal}`) },
      ...h("signal_level", "detector.signalLevel"), ...h("signal_type", "detector.weakStrong") };
    case "distributor": return { module_icon: { icon: itemIcon(`${NS}:distributor_module`) },
      strategy: { text: join(t("guiText.tooltip.distributor.strategy"), ": ", t(`itemText.distributor.strategy.${s.strategy}`)), icon: widget(`strategy_${s.strategy}`) },
      router_icon: { icon: itemIcon(`${NS}:modular_router`) }, transfer_direction: transferCell(s.transfer),
      ...h("strategy", "distributor.strategy"), ...h("transfer_direction", "distributor.direction") };
    case "energy_distributor": return { router_icon: { icon: itemIcon(`${NS}:modular_router`) }, transfer_direction: transferCell(s.transfer),
      ...h("transfer_direction", "distributor.direction") };
    case "extruder_2": return { ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`template_${i}`, s.template[i] ? ghostCell(s.template[i]) : emptyCell()])),
      info: { text: t("guiText.tooltip.extruder2.template"), icon: widget("info") }, ...h("template", "extruder2.template") };
    case "flinger": return Object.assign({}, ...Object.entries(FLINGER).map(([k, [min, max]]) => ({
      [`${k}_icon`]: { text: join(t(`guiText.tooltip.flinger.${k}`, min, max), "\n", numberHelp()), icon: widget(`flinger_${k}`) },
      [k]: field(s[k]), ...h(k, `flinger.${k}`) })));
    case "fluid": {
      const r = handle.router;
      const rate = r ? join("\n", t("guiText.tooltip.maxFluidPerOp", r.fluidRate * r.tickRate, r.tickRate, r.fluidRate)) : "";
      const pour = s.transfer === "from_router";
      const regulated = augmentCount(s, "regulator") > 0;
      return { transfer_icon: { text: join(t("guiText.tooltip.fluidTransferTooltip"), rate, "\n", numberHelp()), icon: itemIcon("minecraft:bucket") },
        max_transfer: field(s.maxTransfer), router_icon: { icon: itemIcon(`${NS}:modular_router`) }, transfer_direction: transferCell(s.transfer),
        water_icon: { icon: itemIcon("minecraft:water_bucket") },
        ...(pour ? { force_empty: { text: t(`guiText.tooltip.fluidForceEmpty.${s.forceEmpty}`), icon: widget(s.forceEmpty ? "checked" : "delete") },
          label_force_empty: { text: t("guiText.label.fluidForceEmpty") }, ...h("force_empty", "fluid.forceEmpty") } : {}),
        ...(regulated ? { fluid_regulator_icon: { text: t("guiText.tooltip.fluidRegulatorTooltip"), icon: widget("regulator") }, fluid_regulator: field(s.regulator),
          regulation_type: { text: s.regulateAbsolute ? "mB" : "%" } } : {}),
        ...h("max_transfer", "fluid.maxTransfer"), ...h("transfer_direction", "fluid.direction") };
    }
    case "player": return { router_icon: { icon: itemIcon(`${NS}:modular_router`) }, transfer_direction: transferCell(s.transfer),
      section: { text: t(`guiText.label.playerSect.${s.section}`), icon: itemIcon(SECTIONS[s.section]) }, ...h("player_control", "player.control") };
    case "vacuum": return augmentCount(s, "xp_vacuum") ? { label_xp_type: { text: t("guiText.label.xpVacuum") },
      xp_type: { text: { translate: "item.experience_bottle.name" }, icon: itemIcon("minecraft:experience_bottle") }, ...h("xp_type", "xpVacuum") } : {};
    default: return {};
  }
}

/** @returns {Promise<object|undefined>} changed settings, or undefined when the click was for something else */
async function specificClick(player, name, kind, s, title, selected) {
  const number = async (key, min, max, whole) => {
    const n = await askNumber(player, title, min, max, s[key], whole);
    return n === undefined ? undefined : { [key]: n };
  };
  const template = /^template_(\d)$/.exec(name);
  if (template) {
    const list = { ...s.template };
    const slot = Number(template[1]);
    const old = list[slot];
    if (selected) list[slot] = { ...describe(selected), n: selected.amount };
    else if (!old) return undefined;
    else {
      const n = await askNumber(player, title, 0, factsOf(old.t).max, old.n ?? 1);
      if (n === undefined) return undefined;
      if (n) list[slot] = { ...old, n };
      else delete list[slot];
    }
    return { template: list };
  }
  switch (name) {
    case "action": return { action: next(Object.keys(ACTIONS), s.action) };
    case "sneak": return { sneaking: !s.sneaking };
    case "look_or_entity_mode": return s.action === "item_or_block" ? { look: next(LOOKS, s.look) } : { entityMode: next(ENTITY_MODES, s.entityMode) };
    case "match_type": return { matchType: s.matchType === "item" ? "block" : "item" };
    case "signal_level": return number("signalLevel", 0, 15);
    case "signal_type": return { strongSignal: !s.strongSignal };
    case "strategy": return { strategy: next(STRATEGIES, s.strategy) };
    case "transfer_direction": return { transfer: next(TRANSFERS, s.transfer) };
    case "section": return { section: next(Object.keys(SECTIONS), s.section) };
    case "speed": case "pitch": case "yaw": return number(name, ...FLINGER[name], false);
    case "max_transfer": return number("maxTransfer", 0, config.baseTickRate * config.fluidMaxTransferRate);
    case "force_empty": return { forceEmpty: !s.forceEmpty };
    case "fluid_regulator": return number("regulator", 0, s.regulateAbsolute ? 2147483647 : 100);
    case "regulation_type": return { regulateAbsolute: !s.regulateAbsolute, ...(s.regulateAbsolute ? { regulator: Math.min(100, s.regulator) } : {}) };
    default: return undefined;
  }
}

/** @param {Handle} handle @param {boolean} canGoBack show the back button @returns "back" when it was used */
export async function moduleScreen(player, handle, canGoBack = false) {
  const kind = kindOf(handle.read().typeId);
  const variant = variantOf(kind);
  const locked = handle.routerSlot === undefined ? handle.slot : undefined;
  const titleOf = (item) => join(item.nameTag ? text(item.nameTag) : nameOf(item.typeId), ...(handle.routerSlot === undefined ? [] : [" ", t("guiText.label.installed")]));
  const draw = (item, state) => {
    const s = readSettings(item);
    const tip = (name) => ({ text: t(`guiText.tooltip.${name}.${s[{ match_damage: "matchDamage", match_components: "matchComponents", match_item_tag: "matchItemTags", match_all: "matchAll" }[name] ?? name]}`),
      icon: widget(`${name}_${s[{ match_damage: "matchDamage", match_components: "matchComponents", match_item_tag: "matchItemTags", match_all: "matchAll" }[name] ?? name]}`) });
    const parts = {
      background: { icon: `textures/modularrouters/gui/module${optionsOf(player).moduleGuiBackgroundTint ? "" : "_plain"}/${kind}` }, title: { text: titleOf(item) },
      help: { text: state.help ? join(t("guiText.tooltip.mouseOverHelp.true"), ...usageOf(item.typeId, handle.router).flatMap((l) => ["\n\n§r", l])) : t("guiText.tooltip.mouseOverHelp.false"), icon: widget(state.help ? "help_on" : "help_off") },
      whitelist: tip("whitelist"), match_damage: tip("match_damage"), match_components: tip("match_components"), match_item_tag: tip("match_item_tag"), match_all: tip("match_all"),
      termination: { text: join(t(`guiText.tooltip.terminate.${s.termination}.header`), "\n§7", t(`guiText.tooltip.terminate.${s.termination}`)), icon: widget(`terminate_${s.termination}`) },
      ...inventoryParts(player, state.selected, locked, state.help), ...specificParts(kind, s, handle, state.help),
    };
    if (canGoBack) parts.back = { icon: widget("back") };
    for (let i = 0; i < FILTER_SIZE; i++) {
      const d = s.filter[i];
      parts[`filter_${i}`] = d ? ghostCell(d, state.filter === i, isSmartFilter(d.t) ? [text("\n§7"), t("port.smartFilter")] : []) : emptyCell();
    }
    for (let i = 0; i < AUGMENT_SLOTS; i++) {
      const [name, n] = s.augments[i] ?? [];
      parts[`augment_${i}`] = name ? ghostCell({ t: `${NS}:${name}_augment`, n }, false, usageOf(`${NS}:${name}_augment`).flatMap((l) => [text("\n§7"), l])) : emptyCell();
    }
    if (MODULES[kind].directional !== false) {
      for (const d of DIRECTIONS) {
        parts[`direction_${d}`] = { text: t(d === "none" && MODULES[kind].omni ? "guiText.tooltip.allDirections" : `guiText.tooltip.relative_dir.${d}`),
          icon: widget(`direction_${d}${s.facing === d ? "_on" : ""}`) };
      }
    }
    if (augmentCount(s, "redstone")) parts.redstone = { text: join(t("guiText.tooltip.redstone.label"), ": ", t(`guiText.tooltip.redstone.${s.redstone}`)), icon: widget(`redstone_${s.redstone}`) };
    if (augmentCount(s, "regulator") && variant !== "fluid") {
      parts.regulator_icon = { text: join(t("guiText.tooltip.regulatorTooltip"), "\n", numberHelp()), icon: widget("regulator") };
      parts.regulator = field(s.regulator);
    }
    if (state.help) {
      parts.help_filter = { text: t("guiText.popup.filter") };
      parts.help_filter_control = { text: t("guiText.popup.filterControl") };
      parts.help_direction = { text: t(MODULES[kind].directional === false ? "guiText.popup.noDirection" : "guiText.popup.direction") };
      parts.help_augments = { text: t("guiText.popup.augments") };
    }
    return show(player, `module.${variant}`, parts);
  };

  const click = async (name, item, state) => {
    const s = readSettings(item);
    const save = (changes) => handle.write(writeSettings(item, { ...s, ...changes }));
    const selected = state.selected === undefined ? undefined : pockets(player).getItem(state.selected);
    if (name === "back") return "back";
    if (name === "help") {
      state.help = !state.help;
      return undefined;
    }

    const from = inventorySlot(name);
    if (from !== undefined) {
      if (state.filter !== undefined) { // a smart filter was picked up and is put away
        delete s.filter[state.filter];
        state.filter = undefined;
        save({});
        return undefined;
      }
      if (from === locked || !pockets(player).getItem(from)) state.selected = undefined;
      else if (from === state.selected) { // Java's shift-click
        state.selected = undefined;
        quickPlace(player, handle, item, s, from);
      } else state.selected = from;
      return undefined;
    }

    const filter = /^filter_(\d)$/.exec(name);
    if (filter) {
      const slot = Number(filter[1]);
      const old = s.filter[slot];
      if (state.filter !== undefined) {
        const picked = state.filter;
        state.filter = undefined;
        if (picked === slot) return await smartFilterScreen(player, filterHandle(handle, slot), true) === undefined ? "closed" : undefined;
        const moving = s.filter[picked];
        delete s.filter[picked];
        if (old) s.filter[picked] = old;
        s.filter[slot] = moving;
        save({});
      } else if (selected) {
        state.selected = undefined;
        if (putInFilter(s, slot, selected)) save({});
      } else if (old && isSmartFilter(old.t)) state.filter = slot;
      else if (old) {
        delete s.filter[slot];
        save({});
      }
      return undefined;
    }
    state.filter = undefined;

    const augment = /^augment_(\d)$/.exec(name);
    if (augment) {
      const slot = Number(augment[1]);
      if (selected) {
        insertAugment(player, handle, item, s, slot, state.selected);
        state.selected = undefined;
      } else if (s.augments[slot]) {
        const [type, n] = s.augments[slot];
        s.augments[slot] = null;
        save({ augments: s.augments });
        giveTo(player, new ItemStack(`${NS}:${type}_augment`, n));
      }
      return undefined;
    }
    const direction = /^direction_(\w+)$/.exec(name);
    if (direction) return void save({ facing: direction[1] });
    switch (name) {
      case "whitelist": return void save({ whitelist: !s.whitelist });
      case "match_damage": return void save({ matchDamage: !s.matchDamage });
      case "match_components": return void save({ matchComponents: !s.matchComponents });
      case "match_item_tag": return void save({ matchItemTags: !s.matchItemTags });
      case "match_all": return void save({ matchAll: !s.matchAll });
      case "termination": return void save({ termination: next(TERMINATIONS, s.termination) });
      case "redstone": return void save({ redstone: next(REDSTONE_MODES, s.redstone) });
    }
    const changes = name === "regulator" ? { regulator: await askNumber(player, titleOf(item), 0, 64, s.regulator) }
      : await specificClick(player, name, kind, s, titleOf(item), selected);
    if (name.startsWith("template_")) state.selected = undefined;
    if (changes && Object.values(changes).every((v) => v !== undefined) && unchanged(handle, item)) save(changes);
    return undefined;
  };
  return loop(handle, { help: false, selected: undefined, filter: undefined }, draw, async (...args) => {
    const answer = await click(...args);
    return answer === "closed" ? undefined : answer;
  });
}

/** Java: FilterHandler and ModuleMenu.slotClick: a copy of one item, each type once, except for smart filters. */
function putInFilter(s, slot, item) {
  const d = describe(item);
  if (!isSmartFilter(d.t) && Object.entries(s.filter).some(([k, x]) => Number(k) !== slot && JSON.stringify(x) === JSON.stringify(d))) return false;
  s.filter[slot] = d;
  return true;
}

function quickPlace(player, handle, item, s, from) {
  const stack = pockets(player).getItem(from);
  if (/_augment$/.test(stack.typeId) && stack.typeId.startsWith(`${NS}:`)) {
    const type = stack.typeId.slice(NS.length + 1, -"_augment".length);
    let slot = s.augments.findIndex((a) => a?.[0] === type);
    if (slot < 0) slot = Array.from({ length: AUGMENT_SLOTS }, (_, i) => i).find((i) => !s.augments[i]) ?? -1;
    if (slot >= 0) insertAugment(player, handle, item, s, slot, from);
    return;
  }
  const free = Array.from({ length: FILTER_SIZE }, (_, i) => i).find((i) => !s.filter[i]);
  if (free !== undefined && putInFilter(s, free, stack)) handle.write(writeSettings(item, s));
}

/** Augments are real items: they leave the inventory. */
function insertAugment(player, handle, item, s, slot, from) {
  const stack = pockets(player).getItem(from);
  const type = /^modularrouters:(\w+)_augment$/.exec(stack?.typeId ?? "")?.[1];
  const max = type ? maxAugments(type, kindOf(item.typeId)) : 0;
  const old = s.augments[slot];
  if (!max || s.augments.some((a, i) => i !== slot && a?.[0] === type)) {
    bleep(player, "error", 1);
    return;
  }
  const have = old?.[0] === type ? old[1] : 0;
  const n = Math.min(stack.amount, max - have);
  if (n <= 0) return;
  while (s.augments.length < slot) s.augments.push(null);
  s.augments[slot] = [type, have + n];
  s.aid ??= Math.random().toString(36).slice(2, 10); // see craft.js
  pockets(player).setItem(from, stack.amount > n ? withAmount(stack, stack.amount - n) : undefined);
  handle.write(writeSettings(item, s));
  if (old && old[0] !== type) giveTo(player, new ItemStack(`${NS}:${old[0]}_augment`, old[1]));
}

// ------------------------------------------------------------------ smart filters
/** @returns "back", or undefined when the player closed everything */
export async function smartFilterScreen(player, handle, canGoBack = false) {
  const kind = handle.read()?.typeId.slice(NS.length + 1);
  const run = { bulk_item_filter: bulkFilter, inspection_filter: inspectionFilter, mod_filter: modFilter, tag_filter: tagFilter, regex_filter: regexFilter }[kind];
  return run?.(player, handle, canGoBack ? { back: { icon: widget("back") } } : {});
}
const filterTitle = (item) => (item.nameTag ? text(item.nameTag) : nameOf(item.typeId));
const deletes = (items, show_) => Object.assign({}, ...items.slice(0, 6).map((x, i) => ({ [`delete_${i}`]: { icon: widget("delete") }, [`entry_${i}`]: { text: show_(x) } })));
const deleted = (name) => { const m = /^delete_(\d)$/.exec(name); return m ? Number(m[1]) : -1; };

/** Java: InventoryUtils / BulkItemFilter.mergeInventory. The items of an inventory that the filter does not have yet. */
export function mergeItems(items, handler, matchesDamage = false) {
  const key = (d) => JSON.stringify(matchesDamage ? d : { ...d, d: undefined });
  const have = new Set(items.map(key));
  const out = [...items];
  for (let i = 0; i < handler.size && out.length < FILTER_LIMITS.bulk_item_filter; i++) {
    const item = handler.get(i);
    const d = item && describe(item);
    if (!d || have.has(key(d))) continue;
    have.add(key(d));
    out.push(d);
  }
  return out;
}

/** The inventory that a module in a router points at */
function targetOf(handle) {
  const module = handle.module;
  const router = module?.router;
  const item = module?.routerSlot === undefined ? undefined : module.read();
  if (!router || !item) return undefined;
  const target = compilerFor(item.typeId)?.(item, router, module.routerSlot).targets[0];
  if (!target) return undefined;
  const block = blockAt(world.getDimension(target.d), target);
  const handler = block && handlerAt(block, target.f);
  return handler && { handler, name: { translate: block.localizationKey }, at: `${target.x}, ${target.y}, ${target.z}` };
}

function bulkFilter(player, handle, more) {
  const locked = handle.module ? handle.module.slot : handle.slot;
  return loop(handle, {}, (item, state) => {
    const { items } = readFilter(item);
    const parts = { title: { text: filterTitle(item) }, ...more, clear: { text: t("guiText.tooltip.clearFilter"), icon: widget("delete") }, ...inventoryParts(player, state.selected, locked) };
    for (let i = 0; i < FILTER_LIMITS.bulk_item_filter; i++) parts[`filter_${i}`] = items[i] ? ghostCell(items[i]) : emptyCell();
    const target = targetOf(handle);
    if (target) {
      const name = { rawtext: [text("§e"), target.name, text("§r")] };
      parts.merge = { text: t("guiText.tooltip.mergeFilter", name, target.at), icon: widget("add") };
      parts.load = { text: t("guiText.tooltip.loadFilter", name, target.at), icon: widget("load") };
    }
    return show(player, "bulk_item_filter", parts);
  }, (name, item, state) => {
    const data = readFilter(item);
    const save = (items) => handle.write(writeFilter(item, { items }));
    const addFrom = (slot) => {
      const stack = pockets(player).getItem(slot);
      const d = stack && describe(stack);
      if (d && data.items.length < FILTER_LIMITS.bulk_item_filter && !data.items.some((x) => JSON.stringify(x) === JSON.stringify(d))) save([...data.items, d]);
    };
    if (name === "back") return "back";
    const from = inventorySlot(name);
    if (from !== undefined) { // one click is enough: the only place an item can go is the filter
      if (from !== locked) addFrom(from);
    } else if (name === "clear") save([]);
    else if (name === "merge" || name === "load") {
      const target = targetOf(handle);
      if (target) save(mergeItems(name === "load" ? [] : data.items, target.handler));
    } else {
      const slot = Number(name.slice("filter_".length));
      if (data.items[slot]) save(data.items.filter((_, i) => i !== slot));
    }
    return undefined;
  });
}

function inspectionFilter(player, handle, more) {
  return loop(handle, { subject: "none", op: "NONE", value: 0 }, (item, state) => {
    const { items, matchAll } = readFilter(item);
    return show(player, "inspection_filter", { title: { text: filterTitle(item) }, ...more, subject: { text: t(`guiText.label.inspectionSubject.${state.subject}`) },
      operator: { text: t(`guiText.label.inspectionOp.${state.op}`) }, value: field(state.value), add: { icon: widget("add") },
      match: { text: t(`guiText.label.matchAll.${matchAll === true}`) }, ...deletes(items, comparisonText) });
  }, async (name, item, state) => {
    const data = readFilter(item);
    if (name === "back") return "back";
    if (name === "subject") state.subject = next(INSPECTION_SUBJECTS, state.subject);
    else if (name === "operator") state.op = next(INSPECTION_OPS, state.op);
    else if (name === "value") state.value = await askNumber(player, filterTitle(item), 0, 100, state.value) ?? state.value;
    else if (name === "match") handle.write(writeFilter(item, { ...data, matchAll: !data.matchAll }));
    else if (name === "add") {
      if (state.op === "NONE" || state.subject === "none" || data.items.length >= FILTER_LIMITS.inspection_filter) return undefined;
      const entry = [state.subject, state.op, state.value];
      if (!data.items.some((x) => String(x) === String(entry))) handle.write(writeFilter(item, { ...data, items: [...data.items, entry] }));
      state.value = 0;
    } else if (deleted(name) >= 0) handle.write(writeFilter(item, { ...data, items: data.items.filter((_, i) => i !== deleted(name)) }));
    return undefined;
  });
}

/** Mod names are not known to scripts, so the namespace is shown, in the way Java does for unknown mods. */
const modName = (id) => (id === "minecraft" ? "Minecraft" : id === NS ? "Modular Routers" : id);

function modFilter(player, handle, more) {
  const locked = handle.module ? handle.module.slot : handle.slot;
  return loop(handle, {}, (item, state) => show(player, "mod_filter", { title: { text: filterTitle(item) }, ...more,
    sample: state.sample ? ghostCell(state.sample) : emptyCell(), candidate: { text: state.sample ? modName(state.sample.t.split(":")[0]) : "" }, add: { icon: widget("add") },
    ...deletes(readFilter(item).items, modName), ...inventoryParts(player, undefined, locked) }),
  (name, item, state) => {
    const { items } = readFilter(item);
    if (name === "back") return "back";
    const from = inventorySlot(name);
    if (from !== undefined) state.sample = pickSample(player, from, locked);
    else if (name === "sample") state.sample = undefined;
    else if (name === "add" && state.sample) {
      const id = state.sample.t.split(":")[0];
      if (!items.includes(id) && items.length < FILTER_LIMITS.mod_filter) handle.write(writeFilter(item, { items: [...items, id] }));
      state.sample = undefined;
    } else if (deleted(name) >= 0) handle.write(writeFilter(item, { items: items.filter((_, i) => i !== deleted(name)) }));
    return undefined;
  });
}
function pickSample(player, slot, locked) {
  const item = slot === locked ? undefined : pockets(player).getItem(slot);
  return item && describe(item);
}

const PAGE = SCREENS.tag_filter.filter(([name]) => name.startsWith("option_")).length;
function tagFilter(player, handle, more) {
  const locked = handle.module ? handle.module.slot : handle.slot;
  const tagsOf = (state, items) => (state.sample ? factsOf(state.sample.t).tags.filter((tag) => !items.includes(tag)).sort() : []);
  return loop(handle, { page: 0 }, (item, state) => {
    const { items } = readFilter(item);
    const tags = tagsOf(state, items);
    state.tag = tags.includes(state.tag) ? state.tag : tags[0];
    const parts = { title: { text: filterTitle(item) }, ...more, sample: state.sample ? ghostCell(state.sample) : emptyCell(),
      candidate: { text: state.sample ? state.tag ?? t("guiText.label.noTags") : "" }, add: { icon: widget("add") }, ...inventoryParts(player, undefined, locked) };
    if (tags.length > 1) parts.select = { text: "▼" };
    // Java's drop-down list covers the entries while it is open.
    if (state.open) tags.slice(state.page * PAGE, (state.page + 1) * PAGE).forEach((tag, i) => { parts[`option_${i}`] = { text: tag }; });
    else Object.assign(parts, deletes(items, (tag) => tag));
    return show(player, "tag_filter", parts);
  }, (name, item, state) => {
    const { items } = readFilter(item);
    const tags = tagsOf(state, items);
    if (name === "back") return "back";
    const option = /^option_(\d)$/.exec(name);
    const from = inventorySlot(name);
    if (option) {
      state.tag = tags[state.page * PAGE + Number(option[1])];
      state.open = false;
    } else if (name === "select") { // more than one page of tags: each click shows the next
      state.page = state.open ? state.page + 1 : 0;
      state.open = state.page * PAGE < tags.length;
    } else if (from !== undefined || name === "sample") Object.assign(state, { sample: from === undefined ? undefined : pickSample(player, from, locked), open: false, tag: undefined });
    else if (name === "add" && state.tag) {
      if (items.length < FILTER_LIMITS.tag_filter) handle.write(writeFilter(item, { items: [...items, state.tag] }));
      state.open = false;
    } else if (deleted(name) >= 0) handle.write(writeFilter(item, { items: items.filter((_, i) => i !== deleted(name)) }));
    return undefined;
  });
}

function regexFilter(player, handle, more) {
  return loop(handle, { text: "" }, (item, state) => show(player, "regex_filter", { title: { text: filterTitle(item) }, ...more, regex: { text: state.text || " " },
    add: { icon: widget("add") }, ...deletes(readFilter(item).items, (r) => `/${r}/`), ...(state.error ? { error: { text: t("guiText.label.regexError") } } : {}) }),
  async (name, item, state) => {
    const { items } = readFilter(item);
    state.error = false;
    if (name === "back") return "back";
    if (name === "regex") state.text = (await askText(player, filterTitle(item), t("port.enterValue"), state.text))?.slice(0, 40) ?? state.text;
    else if (name === "add" && state.text) {
      if (!validRegex(state.text)) {
        state.error = true;
        bleep(player, "error", 1);
      } else if (items.length < FILTER_LIMITS.regex_filter) {
        handle.write(writeFilter(item, { items: [...items, state.text] }));
        state.text = "";
      }
    } else if (deleted(name) >= 0) handle.write(writeFilter(item, { items: items.filter((_, i) => i !== deleted(name)) }));
    return undefined;
  });
}

// ------------------------------------------------------------------ choosing an installed module (no Java counterpart: it uses a key)
export async function selectModuleScreen(player, block) {
  for (;;) {
    const router = routerHandle(player, block, 0).router;
    if (!router) return;
    const container = router.container;
    const parts = { title: { text: t("port.selectModule") }, label_buffer: { text: t("guiText.label.buffer") }, label_upgrades: { text: t("guiText.label.upgrades") },
      label_modules: { text: t("guiText.label.modules") }, buffer_0: itemCell(container.getItem(0)) };
    const cell = (item) => itemCell(item, false, item && !isModule(item) ? usageOf(item.typeId, router) : []);
    for (let i = 0; i < 9; i++) parts[`module_${i}`] = cell(container.getItem(1 + i));
    for (let i = 0; i < 5; i++) parts[`upgrade_${i}`] = cell(container.getItem(10 + i));
    const name = await show(player, "select_module", parts);
    if (name === undefined) return;
    const slot = name.startsWith("module_") ? 1 + Number(name.slice(7)) : name.startsWith("upgrade_") ? 10 + Number(name.slice(8)) : 0;
    const handle = routerHandle(player, block, slot);
    const item = handle.read();
    let answer;
    if (isModule(item)) answer = await moduleScreen(player, handle, true);
    else if (isUpgrade(item) && item.typeId === `${NS}:sync_upgrade`) answer = await syncScreen(player, handle);
    else continue;
    if (answer !== "back") return;
  }
}

// ------------------------------------------------------------------ Sync Upgrade
export const TUNING = `${NS}:tuning`;
export async function syncScreen(player, handle) {
  return loop(handle, {}, (item) => show(player, "sync_upgrade", { title: { text: filterTitle(item) }, tuning: field(item.getDynamicProperty(TUNING) ?? 1),
    tuning_icon: { text: join(t("guiText.tooltip.tunedValue", 0, config.baseTickRate - 1), "\n", numberHelp()), icon: itemIcon(`${NS}:sync_upgrade`) } }),
  async (name, item) => {
    const n = name === "tuning" ? await askNumber(player, filterTitle(item), 0, config.baseTickRate - 1, item.getDynamicProperty(TUNING) ?? 1) : undefined;
    if (n !== undefined && unchanged(handle, item)) handle.write(tuned(item, n));
    return undefined;
  });
}
export function tuned(item, n) {
  item.setDynamicProperty(TUNING, n);
  item.setLore([{ rawtext: [text("§r§e"), t("itemText.sync.tuning", `§b${n}`)] }]);
  return item;
}
