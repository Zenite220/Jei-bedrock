// What happens when a player uses an item of the mod: module targets, module and filter screens, upgrades, the manual.
import { EquipmentSlot, system, world } from "@minecraft/server";
import { NS, isRouter } from "./common.js";
import { CAMOUFLAGE, camouflageFrom, lookOf } from "./camo.js";
import { config, dimensionAllowed, optionsOf } from "./config.js";
import { bleep, highlight } from "./effects.js";
import { readFilter, writeFilter } from "./filters.js";
import { isBusy, session } from "./forms.js";
import { guideScreen } from "./guide.js";
import { handlerAt } from "./handlers.js";
import { camouflageLore, securityLore, t, targetText, usageOf } from "./lore.js";
import { withinRange } from "./modules.js";
import { routers } from "./registry.js";
import { handHandle, mergeItems, moduleScreen, smartFilterScreen, syncScreen, tuned } from "./screens.js";
import { SECURITY } from "./security.js";
import { MODULES, infoOf, kindOf, rangeOf, readSettings, writeSettings } from "./settings.js";

const held = (player) => player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand);
const hold = (player, item) => player.getComponent("minecraft:equippable").setEquipment(EquipmentSlot.Mainhand, item);
const colored = (color, ...parts) => ({ rawtext: [{ text: color }, ...parts] });
const actionBar = (player, message) => player.onScreenDisplay.setActionBar(message);

// ------------------------------------------------------------------ targets of modules
const sameTarget = (a, b) => a.x === b.x && a.y === b.y && a.z === b.z && a.f === b.f && a.d === b.d;

function canTarget(kind, block, face) {
  if (kind === "energy_distributor_module") return isRouter(block.typeId); // the only energy blocks Bedrock scripts can fill
  if (kind === "fluid_module_2") return !block.isAir;
  return handlerAt(block, face) !== undefined;
}

/** Java: TargetedModuleAdapter.useOn and SingleTargetAdapter / MultiTargetAdapter */
function setTarget(player, item, block, face) {
  const kind = kindOf(item.typeId);
  const { targets: max } = MODULES[kind];
  const s = readSettings(item);
  if (!canTarget(kind, block, face)) return clearTargets(player, item);
  const target = { d: block.dimension.id, ...block.location, f: face, n: block.localizationKey };
  if (max === 1) {
    s.targets = [target];
    actionBar(player, colored("§e", t("chatText.misc.targetSet"), targetText(target)));
    bleep(player, "success", 1.3);
  } else {
    const i = s.targets.findIndex((x) => sameTarget(x, target));
    if (i < 0 && s.targets.length >= max) {
      actionBar(player, colored("§c", t("chatText.misc.tooManyTargets", max)));
      bleep(player, "error", 1.3);
      return undefined;
    }
    if (i < 0) s.targets.push(target);
    else s.targets.splice(i, 1);
    actionBar(player, colored("§e", t(`chatText.misc.target${i < 0 ? "Added" : "Removed"}`, s.targets.length, max), targetText(target)));
    bleep(player, "success", i < 0 ? 1.3 : 1.1);
  }
  hold(player, writeSettings(item, s));
  return undefined;
}

function clearTargets(player, item) {
  const s = readSettings(item);
  if (!s.targets.length) return;
  hold(player, writeSettings(item, { ...s, targets: [] }));
  actionBar(player, colored("§e", t("chatText.misc.targetCleared")));
  bleep(player, "success", 1.1);
}

/** Java: ModuleTarget validation. Order matters: a target too far away is not looked at any further. */
function validate(player, kind, s, target) {
  const info = MODULES[kind];
  const here = { ...player.location, d: player.dimension.id };
  if (info.anyDimension ? !dimensionAllowed(here.d) || !dimensionAllowed(target.d) : false) return "bad_dimension";
  if (!info.anyDimension && (target.d !== here.d || !withinRange({ x: Math.floor(here.x), y: Math.floor(here.y), z: Math.floor(here.z) }, target, rangeOf(kind, s)))) return "out_of_range";
  let block;
  try {
    block = world.getDimension(target.d).getBlock(target);
  } catch {
    // outside the loaded area
  }
  if (!block) return "not_loaded";
  return canTarget(kind, block, target.f) ? "ok" : "not_inventory";
}
/** Left click in the air with a targeted module: does the module reach its targets from here? */
function checkTargets(player, item) {
  const s = readSettings(item);
  for (const target of s.targets) {
    const result = validate(player, kindOf(item.typeId), s, target);
    player.sendMessage({ rawtext: [targetText(target), { text: result === "ok" ? " §a" : " §c" }, t(`chatText.targetValidation.${result}`)] });
  }
}

// ------------------------------------------------------------------ one use
/** Clicking can raise two events: one for the block, one for the item. The first one counts. */
const lastUse = new Map();
function firstOfTwo(player) {
  const now = system.currentTick;
  if (now - (lastUse.get(player.id) ?? -9) <= 2) return false;
  lastUse.set(player.id, now);
  return true;
}

const say = (player, message, ...sound) => {
  player.sendMessage(message);
  if (sound.length) bleep(player, ...sound);
};

/** @param {Block} [block] undefined when the player clicked in the air */
function use(player, block, face) {
  const item = held(player);
  if (!item?.typeId.startsWith(`${NS}:`) || isBusy(player)) return undefined;
  const name = item.typeId.slice(NS.length + 1);
  const sneaking = player.isSneaking;
  if (name === "manual") return session(player, () => guideScreen(player));
  if (infoOf(item.typeId)) {
    if (!sneaking) return session(player, () => moduleScreen(player, handHandle(player)));
    if (infoOf(item.typeId).targets) return block ? setTarget(player, item, block, face) : clearTargets(player, item);
    if (kindOf(item.typeId) === "player_module" && block) {
      const owner = { id: player.id, name: player.name };
      hold(player, writeSettings(item, { ...readSettings(item), owner }));
      say(player, t("itemText.security.owner", player.name));
    }
    return undefined;
  }
  if (name.endsWith("_filter")) {
    if (name === "bulk_item_filter" && sneaking && block) {
      const handler = handlerAt(block, face);
      if (handler) {
        const { items } = readFilter(item);
        const merged = mergeItems(items, handler);
        hold(player, writeFilter(item, { items: merged }));
        say(player, t("chatText.misc.inventoryMerged", merged.length - items.length, { translate: item.localizationKey }), "success", 1);
        return undefined;
      }
    }
    return session(player, () => smartFilterScreen(player, handHandle(player)));
  }
  switch (name) {
    case "sync_upgrade": {
      if (!sneaking) return session(player, () => syncScreen(player, handHandle(player)));
      const n = Math.floor(Math.random() * config.baseTickRate);
      hold(player, tuned(item, n));
      actionBar(player, t("itemText.sync.tuning", n));
      bleep(player, "success", 1.5);
      return undefined;
    }
    case "security_upgrade": {
      if (!sneaking) return undefined;
      const data = securityOf(item);
      data.owner = { id: player.id, name: player.name };
      saveSecurity(player, item, data);
      return say(player, t("itemText.security.owner", player.name));
    }
    case "camouflage_upgrade": {
      if (!block) return undefined;
      const look = camouflageFrom(block.permutation);
      if (!look) {
        actionBar(player, colored("§c", t("chatText.misc.badCamoBlock")));
        bleep(player, "error", 1);
        return undefined;
      }
      const label = { translate: block.localizationKey };
      item.setDynamicProperty(CAMOUFLAGE, JSON.stringify(look));
      item.setLore(camouflageLore(label));
      hold(player, item);
      actionBar(player, colored("§e", t("itemText.camouflage.held"), { text: "§b" }, label));
      bleep(player, "success", 1.5);
      return undefined;
    }
    default: {
      if (block) return undefined;
      for (const message of usageOf(item.typeId, undefined, true)) player.sendMessage(message);
      return undefined;
    }
  }
}

// ------------------------------------------------------------------ Security Upgrade on another player
const MAX_TRUSTED = 6;
const securityOf = (item) => ({ trusted: [], ...JSON.parse(item.getDynamicProperty(SECURITY) ?? "{}") });
function saveSecurity(player, item, data) {
  item.setDynamicProperty(SECURITY, JSON.stringify(data));
  item.setLore(securityLore(data));
  hold(player, item);
}
function trust(player, other) {
  const item = held(player);
  if (item?.typeId !== `${NS}:security_upgrade`) return;
  const data = securityOf(item);
  const known = data.trusted.some((p) => p.id === other.id);
  let result;
  if (player.isSneaking) {
    result = known ? "removed" : "not_present";
    data.trusted = data.trusted.filter((p) => p.id !== other.id);
  } else if (known) result = "already_added";
  else if (data.trusted.length >= MAX_TRUSTED) result = "full";
  else {
    result = "added";
    data.trusted.push({ id: other.id, name: other.name });
  }
  const good = result === "added" || result === "removed";
  if (good) saveSecurity(player, item, data);
  say(player, t(`chatText.security.${result}`, other.name), good ? "success" : "error", 1);
}

// ------------------------------------------------------------------
export function registerItemUse(itemComponentRegistry) {
  const safely = (f) => { f?.catch?.((e) => console.error("[Modular Routers] screen:", e, e?.stack ?? "")); };
  itemComponentRegistry.registerCustomComponent(`${NS}:usable`, {
    onUse({ source }) {
      if (source?.typeId === "minecraft:player" && firstOfTwo(source)) safely(use(source));
    },
    onUseOn({ source, block, blockFace }) {
      if (source?.typeId === "minecraft:player" && firstOfTwo(source)) safely(use(source, block, blockFace.toLowerCase()));
    },
  });
}

export function registerUseEvents() {
  world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
    const { player, target, itemStack } = event;
    if (target.typeId !== "minecraft:player" || itemStack?.typeId !== `${NS}:security_upgrade`) return;
    event.cancel = true;
    system.run(() => { if (player.isValid && target.isValid && firstOfTwo(player)) trust(player, target); });
  });
  world.afterEvents.playerSwingStart.subscribe(({ player, heldItemStack, swingSource }) => {
    if (!heldItemStack || !infoOf(heldItemStack.typeId)?.targets || !/^(Attack|Mine)$/.test(swingSource)) return;
    const now = system.currentTick;
    if (now - (lastCheck.get(player.id) ?? -99) < 10) return; // holding the button swings on and on
    lastCheck.set(player.id, now);
    checkTargets(player, heldItemStack);
  });
  world.afterEvents.playerLeave.subscribe(({ playerId }) => { lastUse.delete(playerId); lastCheck.delete(playerId); });
  // Java draws these while the item is held; here each round of particles lasts until the next.
  system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
      const item = held(player);
      if (!item?.typeId.startsWith(`${NS}:`)) continue;
      const info = infoOf(item.typeId);
      if (info?.targets) highlight(player, readSettings(item).targets, info.color, 0.55);
      else if (isRouter(item.typeId) && optionsOf(player).heldRouterShowsCamoRouters) {
        const p = player.location;
        const near = [...routers.values()].filter((r) => r.dimension.id === player.dimension.id && lookOf(r.block.permutation) !== undefined
          && Math.hypot(r.location.x - p.x, r.location.y - p.y, r.location.z - p.z) <= 16);
        highlight(player, near.map((r) => ({ d: r.dimension.id, ...r.location })), 0x8080ff, 0.55);
      }
    }
  }, 10);
}
const lastCheck = new Map();
