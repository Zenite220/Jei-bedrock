// What each module is, and the settings kept on a module item.
import { ItemStack } from "@minecraft/server";
import { NS } from "./common.js";
import { config } from "./config.js";
import { FORMS } from "./generated.js";
import { effectiveRange } from "./modules.js";
import { moduleLore } from "./lore.js";

export const SETTINGS = `${NS}:settings`;
export const FILTER_SIZE = 9;
export const AUGMENT_SLOTS = 4;
export const AUGMENT_NAMES = ["fast_pickup", "filter_round_robin", "mimic", "pickup_delay", "pushing", "range_down", "range_up", "redstone",
  "regulator", "stack", "xp_vacuum"];

/** Java: ModuleItem and its subclasses. targets: how many a module remembers. color: of the target highlight. tint: of its screen. */
export const MODULES = {
  activator_module: { tint: [255, 255, 195], range: () => [5, 10] },
  breaker_module: { tint: [240, 208, 208] },
  creative_module: { tint: [187, 38, 185], directional: false },
  detector_module: { tint: [255, 255, 195], omni: true },
  distributor_module: { tint: [240, 240, 60], targets: 8, color: 0xb0b010, range: () => [config.sender2BaseRange, config.sender2MaxRange] },
  dropper_module: { tint: [230, 204, 240] },
  energy_distributor_module: { tint: [79, 9, 90], targets: 8, color: 0xe06180, range: () => [8, 48] },
  energy_output_module: { tint: [106, 12, 120] },
  extruder_module_1: { tint: [227, 174, 27], range: () => [config.extruder1BaseRange, config.extruder1MaxRange] },
  extruder_module_2: { tint: [227, 174, 27], range: () => [config.extruder2BaseRange, config.extruder2MaxRange] },
  flinger_module: { tint: [230, 204, 240] },
  fluid_module: { tint: [79, 191, 255], fluid: true },
  fluid_module_2: { tint: [64, 224, 255], fluid: true, targets: 1, color: 0x40e0ff, range: () => [config.fluid2BaseRange, config.fluid2MaxRange] },
  placer_module: { tint: [240, 208, 208] },
  player_module: { tint: [255, 208, 144], directional: false },
  puller_module_1: { tint: [192, 192, 255] },
  puller_module_2: { tint: [128, 128, 255], targets: 1, color: 0x8080ff, range: () => [config.puller2BaseRange, config.puller2MaxRange] },
  sender_module_1: { tint: [221, 255, 163], range: () => [config.sender1BaseRange, config.sender1MaxRange] },
  sender_module_2: { tint: [149, 255, 93], targets: 1, color: 0x95ff5d, range: () => [config.sender2BaseRange, config.sender2MaxRange] },
  sender_module_3: { tint: [25, 255, 11], targets: 1, color: 0x19ff0b, anyDimension: true },
  vacuum_module: { tint: [120, 48, 191], omni: true, range: () => [config.vacuumBaseRange, config.vacuumMaxRange] },
  void_module: { tint: [255, 0, 0], directional: false },
};
const ENERGY_KEYS = {
  activator_module: "activatorModuleEnergyCost", breaker_module: "breakerModuleEnergyCost", detector_module: "detectorModuleEnergyCost",
  distributor_module: "distributorModuleEnergyCost", dropper_module: "dropperModuleEnergyCost",
  energy_distributor_module: "energydistributorModuleEnergyCost", energy_output_module: "energyoutputModuleEnergyCost",
  extruder_module_1: "extruderModule1EnergyCost", extruder_module_2: "extruderModule2EnergyCost", flinger_module: "flingerModuleEnergyCost",
  fluid_module: "fluidModuleEnergyCost", fluid_module_2: "fluidModule2EnergyCost", placer_module: "placerModuleEnergyCost",
  player_module: "playerModuleEnergyCost", puller_module_1: "pullerModule1EnergyCost", puller_module_2: "pullerModule2EnergyCost",
  sender_module_1: "senderModule1EnergyCost", sender_module_2: "senderModule2EnergyCost", sender_module_3: "senderModule3EnergyCost",
  vacuum_module: "vacuumModuleEnergyCost", void_module: "voidModuleEnergyCost",
};

const COMMON = {
  facing: "none", whitelist: false, matchDamage: true, matchComponents: false, matchItemTags: false, matchAll: false,
  termination: "none", redstone: "always", regulator: 0,
  /** Ghost items by slot number: { slot: descriptor }. See filters.js. */
  filter: {},
  /** [[name, count]] by augment slot */
  augments: [],
  /** [{ d: dimension, x, y, z, f: face, n: name of the block }] */
  targets: [],
};
const SPECIFIC = {
  activator_module: { action: "item_or_block", look: "level", entityMode: "nearest", sneaking: false },
  breaker_module: { matchType: "item" },
  detector_module: { signalLevel: 15, strongSignal: false },
  distributor_module: { strategy: "round_robin", transfer: "from_router" },
  energy_distributor_module: { transfer: "from_router" },
  extruder_module_2: { template: {} },
  flinger_module: { speed: 0, pitch: 0, yaw: 0 },
  fluid_module: { maxTransfer: 0, transfer: "to_router", forceEmpty: false, regulateAbsolute: false },
  fluid_module_2: { maxTransfer: 0, transfer: "to_router", forceEmpty: false, regulateAbsolute: false },
  player_module: { transfer: "to_router", section: "main", owner: null },
  vacuum_module: { autoEject: false, xpType: "experience_bottle" },
};

/** The module's name without namespace, tier or direction: "breaker_module" for modularrouters:breaker_module_iron */
export const kindOf = (typeId) => (FORMS[typeId] ?? typeId).slice(NS.length + 1);
export const infoOf = (typeId) => MODULES[kindOf(typeId)];
const defaultsFor = (kind) => ({ ...COMMON, ...SPECIFIC[kind] });

/** Pickaxe tier of a Breaker or Extruder Mk1. It is part of the item's ID; the plain one is stone, as in Java's creative menu. */
export function tierOf(typeId) {
  const kind = kindOf(typeId);
  return typeId.length > NS.length + 1 + kind.length ? typeId.slice(NS.length + 2 + kind.length) : "stone";
}

/** @returns all settings of a module item, defaults filled in. The caller may change the result. */
export function readSettings(item) {
  let saved = {};
  try {
    saved = JSON.parse(item.getDynamicProperty(SETTINGS) ?? "{}");
  } catch {
    // damaged data counts as a new module
  }
  return { ...structuredCopy(defaultsFor(kindOf(item.typeId))), ...saved };
}
const structuredCopy = (value) => JSON.parse(JSON.stringify(value));

/** Store settings on the item and bring its lore up to date. @returns the item, which is another one if its form changed */
export function writeSettings(item, settings) {
  const kind = kindOf(item.typeId);
  const pull = settings.transfer === "to_router" && (kind === "distributor_module" || kind === "energy_distributor_module");
  const form = kind === "distributor_module" || kind === "energy_distributor_module" ? `${NS}:${kind}${pull ? "_pull" : ""}` : item.typeId;
  if (form !== item.typeId) {
    const other = new ItemStack(form);
    other.nameTag = item.nameTag;
    for (const id of item.getDynamicPropertyIds()) other.setDynamicProperty(id, item.getDynamicProperty(id));
    item = other;
  }
  const defaults = defaultsFor(kind);
  const changed = Object.fromEntries(Object.entries(settings).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(defaults[k])));
  item.setDynamicProperty(SETTINGS, JSON.stringify(changed)); // "{}" too: it marks a module that is no longer fresh from crafting
  item.setLore(moduleLore(item, settings));
  return item;
}

export const isFresh = (item) => item.getDynamicProperty(SETTINGS) === undefined;

// ------------------------------------------------------------------ augments
export function augmentCount(settings, name) {
  return settings.augments.reduce((n, a) => n + (a?.[0] === name ? a[1] : 0), 0);
}

/** Java: AugmentItem.getMaxAugments */
export function maxAugments(name, kind) {
  const m = MODULES[kind];
  const range = m.range?.();
  switch (name) {
    case "fast_pickup": case "xp_vacuum": return kind === "vacuum_module" ? 1 : 0;
    case "filter_round_robin": return kind === "creative_module" ? 0 : 1;
    case "mimic": return kind === "extruder_module_2" ? 1 : 0;
    case "pickup_delay": return kind === "dropper_module" || kind === "flinger_module" ? 20 : 0;
    case "pushing": return kind.startsWith("extruder_module") ? 64 : 0;
    case "range_down": return range ? Math.min(64, range[0] - 1) : 0;
    case "range_up": return range ? Math.max(0, Math.min(64, range[1] - range[0])) : 0;
    case "redstone": return 1;
    case "regulator": return kind === "detector_module" || kind === "extruder_module_2" ? 0 : 1;
    case "stack": return kind === "detector_module" || kind.startsWith("extruder_module") || kind.startsWith("fluid_module")
      || kind === "breaker_module" || kind === "placer_module" ? 0 : 6;
    default: return 0;
  }
}

/** @returns {number} blocks, or 0 for modules without a range */
export function rangeOf(kind, settings) {
  const range = MODULES[kind].range?.();
  return range ? effectiveRange(range[0], range[1], augmentCount(settings, "range_up"), augmentCount(settings, "range_down")) : 0;
}

export function energyCostOf(kind, settings) {
  if (kind === "activator_module" && settings.action === "attack_entity") return config.activatorModuleEnergyCostAttack;
  return config[ENERGY_KEYS[kind]] ?? 0;
}
