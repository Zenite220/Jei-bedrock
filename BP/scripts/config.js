// The "router" section of the Java config, with the same names, defaults and minimum of 1.
// Stored in the world and changed by operators with /modularrouters:config.
import { world, system, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus } from "@minecraft/server";
import { NS } from "./common.js";

const DEFAULTS = {
  baseTickRate: 20,
  ticksPerUpgrade: 2,
  hardMinTickRate: 2,
  ecoTimeout: 100,
  lowPowerTickRate: 100,
  fluidBaseTransferRate: 50,
  fluidMaxTransferRate: 400,
  mBperFluidUpgrade: 10,
  fePerEnergyUpgrade: 50000,
  feXferPerEnergyUpgrade: 1000,
};
const PROPERTY = `${NS}:config`;
const MAX = 2147483647;

export const config = { ...DEFAULTS };
const listeners = [];
/** Run `callback` whenever a value changes. */
export const onConfigChange = (callback) => listeners.push(callback);

export function loadConfig() {
  let saved = {};
  try {
    saved = JSON.parse(world.getDynamicProperty(PROPERTY) ?? "{}");
  } catch {
    console.warn("[Modular Routers] The saved config is damaged. Using the defaults.");
  }
  for (const key in DEFAULTS) {
    const v = saved[key];
    config[key] = Number.isInteger(v) && v >= 1 && v <= MAX ? v : DEFAULTS[key];
  }
  for (const f of listeners) f();
}

export function setConfig(key, value) {
  if (!(key in DEFAULTS)) throw new Error(`unknown setting ${key}`);
  if (!Number.isInteger(value) || value < 1 || value > MAX) throw new Error(`${key} must be a whole number from 1 to ${MAX}`);
  config[key] = value;
  const changed = Object.fromEntries(Object.entries(config).filter(([k, v]) => v !== DEFAULTS[k]));
  world.setDynamicProperty(PROPERTY, JSON.stringify(changed));
  for (const f of listeners) f();
}

export function registerConfigCommand(registry) {
  registry.registerEnum(`${NS}:setting`, Object.keys(DEFAULTS));
  registry.registerCommand({
    name: `${NS}:config`,
    description: "Show or change a Modular Routers setting",
    permissionLevel: CommandPermissionLevel.GameDirectors,
    cheatsRequired: false,
    mandatoryParameters: [{ name: `${NS}:setting`, type: CustomCommandParamType.Enum }],
    optionalParameters: [{ name: "value", type: CustomCommandParamType.Integer }],
  }, (_origin, key, value) => {
    if (value === undefined) return { status: CustomCommandStatus.Success, message: `${key} = ${config[key]} (default ${DEFAULTS[key]})` };
    if (value < 1) return { status: CustomCommandStatus.Failure, message: `${key} must be at least 1` };
    system.run(() => setConfig(key, value));
    return { status: CustomCommandStatus.Success, message: `${key} = ${value}` };
  });
}
