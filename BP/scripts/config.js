// The Java config, with the same names, defaults and limits.
// Stored in the world and changed by operators with /modularrouters:config. The client options are stored per player.
import { world, system, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus } from "@minecraft/server";
import { NS } from "./common.js";

const atLeast1 = {
  baseTickRate: 20, ticksPerUpgrade: 2, hardMinTickRate: 2, ecoTimeout: 100, lowPowerTickRate: 100,
  fluidBaseTransferRate: 50, fluidMaxTransferRate: 400, mBperFluidUpgrade: 10, fePerEnergyUpgrade: 50000, feXferPerEnergyUpgrade: 1000,
  sender1BaseRange: 8, sender1MaxRange: 16, sender2BaseRange: 24, sender2MaxRange: 48, vacuumBaseRange: 6, vacuumMaxRange: 12,
  extruder1BaseRange: 16, extruder1MaxRange: 32, extruder2BaseRange: 32, extruder2MaxRange: 64, puller2BaseRange: 12, puller2MaxRange: 24,
  fluid2BaseRange: 12, fluid2MaxRange: 24,
};
const atLeast0 = {
  activatorModuleEnergyCost: 0, activatorModuleEnergyCostAttack: 150, breakerModuleEnergyCost: 0, detectorModuleEnergyCost: 0,
  distributorModuleEnergyCost: 0, dropperModuleEnergyCost: 0, energydistributorModuleEnergyCost: 0, energyoutputModuleEnergyCost: 0,
  extruderModule1EnergyCost: 0, extruderModule2EnergyCost: 0, flingerModuleEnergyCost: 0, fluidModuleEnergyCost: 0, fluidModule2EnergyCost: 0,
  placerModuleEnergyCost: 0, playerModuleEnergyCost: 0, pullerModule1EnergyCost: 0, pullerModule2EnergyCost: 0, senderModule1EnergyCost: 0,
  senderModule2EnergyCost: 0, senderModule3EnergyCost: 0, vacuumModuleEnergyCost: 0, voidModuleEnergyCost: 0,
};
const switches = {
  senderParticles: true, pullerParticles: true, placerParticles: true, breakerParticles: true, vacuumParticles: true, flingerEffects: true,
  extruderSound: true, extruderPushEntities: true, breakerHarvestLevelLimit: true, blockBreakXPDrops: true,
};
/** Client options: every player has their own. */
const OPTIONS = { alwaysShowSettings: true, moduleGuiBackgroundTint: true, renderFlyingItems: true, heldRouterShowsCamoRouters: true };
const DEFAULTS = { ...atLeast1, ...atLeast0, ...switches, bleepVolume: 0.5, dimensionBlacklist: [] };
const PROPERTY = `${NS}:config`;
const OPTION_PROPERTY = `${NS}:options`;
const MAX = 2147483647;

export const config = { ...DEFAULTS };
const listeners = [];
/** Run `callback` whenever a value changes. */
export const onConfigChange = (callback) => listeners.push(callback);

/** @returns what is wrong with a value, or undefined */
function problem(key, v) {
  if (key in atLeast1 || key in atLeast0) {
    const min = key in atLeast1 ? 1 : 0;
    return Number.isInteger(v) && v >= min && v <= MAX ? undefined : `${key} must be a whole number of at least ${min}`;
  }
  if (key === "bleepVolume") return Number.isFinite(v) && v >= 0 && v <= 2 ? undefined : `${key} must be a number from 0.0 to 2.0`;
  if (key === "dimensionBlacklist") {
    return Array.isArray(v) && v.every((d) => /^[\w.-]+:[\w./*-]+$/.test(d)) ? undefined : `${key} must be a list of dimension IDs`;
  }
  return typeof v === "boolean" ? undefined : `${key} must be true or false`;
}

export function loadConfig() {
  let saved = {};
  try {
    saved = JSON.parse(world.getDynamicProperty(PROPERTY) ?? "{}");
  } catch {
    console.warn("[Modular Routers] The saved config is damaged. Using the defaults.");
  }
  for (const key in DEFAULTS) config[key] = key in saved && !problem(key, saved[key]) ? saved[key] : DEFAULTS[key];
  for (const f of listeners) f();
}

export function setConfig(key, value) {
  if (!(key in DEFAULTS)) throw new Error(`unknown setting ${key}`);
  const wrong = problem(key, value);
  if (wrong) throw new Error(wrong);
  config[key] = value;
  const changed = Object.fromEntries(Object.entries(config).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(DEFAULTS[k])));
  world.setDynamicProperty(PROPERTY, JSON.stringify(changed));
  for (const f of listeners) f();
}

/** Java: ModuleHelper / BlockTargeting's dimension check. "*" in an entry stands for any text. */
export const dimensionAllowed = (id) => !config.dimensionBlacklist.some((d) => d === id
  || (d.includes("*") && new RegExp(`^${d.replace(/[.]/g, "\\.").replace(/\*/g, ".*")}$`).test(id)));

export function optionsOf(player) {
  try {
    return { ...OPTIONS, ...JSON.parse(player.getDynamicProperty(OPTION_PROPERTY) ?? "{}") };
  } catch {
    return { ...OPTIONS };
  }
}
export function setOption(player, key, value) {
  player.setDynamicProperty(OPTION_PROPERTY, JSON.stringify({ ...optionsOf(player), [key]: value }));
}

function parse(key, text) {
  if (key === "dimensionBlacklist") {
    return text === "none" || text === "[]" ? [] : text.split(",").map((d) => d.trim()).map((d) => (d.includes(":") ? d : `minecraft:${d}`));
  }
  if (text === "true" || text === "false") return text === "true";
  return text.trim() === "" ? NaN : Number(text);
}

export function registerConfigCommand(registry) {
  registry.registerEnum(`${NS}:setting`, Object.keys(DEFAULTS));
  registry.registerEnum(`${NS}:option`, Object.keys(OPTIONS));
  registry.registerCommand({
    name: `${NS}:config`,
    description: "Show or change a Modular Routers setting",
    permissionLevel: CommandPermissionLevel.GameDirectors,
    cheatsRequired: false,
    mandatoryParameters: [{ name: `${NS}:setting`, type: CustomCommandParamType.Enum }],
    optionalParameters: [{ name: "number", type: CustomCommandParamType.Float }],
  }, (origin, key, number) => change(key, number === undefined ? undefined : String(number)));
  registry.registerCommand({
    name: `${NS}:config_text`,
    description: "Change a Modular Routers setting that is not a number: true, false or a list of dimensions",
    permissionLevel: CommandPermissionLevel.GameDirectors,
    cheatsRequired: false,
    mandatoryParameters: [{ name: `${NS}:setting`, type: CustomCommandParamType.Enum }, { name: "value", type: CustomCommandParamType.String }],
  }, (_origin, key, text) => change(key, text));
  function change(key, text) {
    if (text === undefined) {
      return { status: CustomCommandStatus.Success, message: `${key} = ${JSON.stringify(config[key])} (default ${JSON.stringify(DEFAULTS[key])})` };
    }
    const value = parse(key, text);
    const wrong = problem(key, value);
    if (wrong) return { status: CustomCommandStatus.Failure, message: wrong };
    system.run(() => setConfig(key, value));
    return { status: CustomCommandStatus.Success, message: `${key} = ${JSON.stringify(value)}` };
  }
  registry.registerCommand({
    name: `${NS}:options`,
    description: "Show or change your own Modular Routers display options",
    permissionLevel: CommandPermissionLevel.Any,
    cheatsRequired: false,
    optionalParameters: [{ name: `${NS}:option`, type: CustomCommandParamType.Enum }, { name: "value", type: CustomCommandParamType.Boolean }],
  }, ({ sourceEntity: player }, key, value) => {
    if (player?.typeId !== "minecraft:player") return { status: CustomCommandStatus.Failure, message: "Only players have display options." };
    if (key !== undefined && value !== undefined) {
      system.run(() => { if (player.isValid) setOption(player, key, value); });
      return { status: CustomCommandStatus.Success, message: `${key} = ${value}` };
    }
    const now = Object.entries(optionsOf(player)).filter(([k]) => key === undefined || k === key);
    return { status: CustomCommandStatus.Success, message: now.map(([k, v]) => `${k} = ${v}`).join("\n") };
  });
}
