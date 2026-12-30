// The text under an item's name. Java builds it when the mouse is over the item; here it is written on the item.
import { NS } from "./common.js";
import { config } from "./config.js";
import { augmentCount, energyCostOf, infoOf, kindOf, rangeOf, tierOf } from "./settings.js";
import { descName, filterSize } from "./filters.js";

const MAX_LINES = 20; // of an item's lore in Bedrock
export const t = (key, ...args) => ({ translate: key.startsWith("%") ? key.slice(1) : `${NS}.${key}`,
  ...(args.length ? { with: { rawtext: args.map((a) => (typeof a === "object" ? a : { text: String(a) })) } } : {}) });
const text = (s) => ({ text: s });
const line = (...parts) => ({ rawtext: [text("§r"), ...parts.map((p) => (typeof p === "string" ? text(p) : p))] });
const yes = "§e";
const value = "§b";

// A pickaxe has no other enchantments.
const ENCHANTMENTS = { vanishing: "curse.vanishing", efficiency: "digging", fortune: "lootBonusDigger", unbreaking: "durability",
  silk_touch: "untouching" };
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

export function targetText(target) {
  return { rawtext: [target.n?.startsWith("tile.") || target.n?.includes(".name") ? { translate: target.n } : text(target.n ?? "?"),
    text(` @ ${target.x}, ${target.y}, ${target.z} ${target.f}`)] };
}

export function moduleLore(item, s) {
  const kind = kindOf(item.typeId);
  const info = infoOf(item.typeId);
  const out = [];
  if (info.directional !== false) {
    out.push(line(yes, t("guiText.label.direction"), `: ${value}`,
      t(info.omni && s.facing === "none" ? "guiText.tooltip.allDirections" : `guiText.tooltip.relative_dir.${s.facing}`)));
  }
  const filter = Object.keys(s.filter).sort().map((k) => s.filter[k]);
  const list = t(`itemText.misc.${s.whitelist ? "whitelist" : "blacklist"}`);
  if (!filter.length) out.push(line(yes, list, `: ${value}§o`, t("itemText.misc.noItems")));
  else out.push(line(yes, list, ":"));
  const filterAt = out.length;
  for (const d of filter) {
    const n = filterSize(d);
    out.push(line(` • ${value}`, ...(n === undefined ? [descName(d)] : ["§o", descName(d), n > 0 ? ` [${n}]` : ""])));
  }
  const flag = (name, on) => [on ? "§a" : "§8", t(`itemText.misc.${name}`), "§r"];
  out.push(line(yes, t("itemText.misc.flags"), ": ", ...flag("match_damage", s.matchDamage), " | ", ...flag("match_components", s.matchComponents), " | ",
    ...flag("match_item_tags", s.matchItemTags)));
  out.push(line(yes, t("itemText.misc.match"), `: ${value}`, t(`itemText.misc.${s.matchAll ? "matchAll" : "matchAny"}`)));
  if (info.range) {
    const [base, max] = info.range();
    const now = rangeOf(kind, s);
    out.push(line(yes, t("itemText.misc.rangeInfo", `${now > base ? "§a" : now < base ? "§c" : value}${now}${yes}`, `${value}${base}${yes}`, `${value}${max}${yes}`)));
  }
  if (s.termination !== "none") out.push(line(yes, t(`guiText.tooltip.terminate.${s.termination}.header`)));
  if (kind === "breaker_module" || kind === "extruder_module_1") {
    out.push(line(yes, t("itemText.misc.breakerPick"), value, t(`%item.${tierOf(item.typeId)}_pickaxe.name`)));
    for (const [id, level] of s.enchants ?? []) {
      out.push(line(`${yes}▶ ${value}`, t(`%enchantment.${ENCHANTMENTS[id] ?? id}`), level > 1 || ["efficiency", "fortune", "unbreaking"].includes(id) ? ` ${ROMAN[level] ?? level}` : ""));
    }
  }
  const energy = energyCostOf(kind, s);
  if (energy) out.push(line(yes, t("itemText.misc.energyUsage", `${value}${energy}${yes}`)));
  for (const target of s.targets) out.push(line("▶ ", targetText(target)));
  out.push(...specific(kind, s));

  const augments = s.augments.filter(Boolean);
  if (augments.length) {
    out.push(line("§a", t("itemText.augments")));
    for (const [name, n] of augments) {
      const extra = name === "pickup_delay" ? [" - ", t("itemText.augments.pickupDelay", n * 10, n / 2)]
        : name === "stack" ? [" - ", t("itemText.augments.stackInfo", Math.min(64, 1 << n))] : [];
      out.push(line(` • §2${n > 1 ? `${n} x ` : ""}`, t(`%item.${NS}:${name}_augment.name`), "§3", ...extra));
    }
  }
  // Too long for Bedrock: shorten the list of filter items first.
  const over = out.length - MAX_LINES;
  if (over > 0 && filter.length > 1) {
    const hide = Math.min(filter.length, over + 1);
    out.splice(filterAt + filter.length - hide, hide, line(` • ${value}... +${hide}`));
  }
  return out.slice(0, MAX_LINES);
}

function specific(kind, s) {
  switch (kind) {
    case "activator_module": return [
      line(yes, t("guiText.tooltip.activator.action"), `: ${value}`, t(`itemText.activator.action.${s.action}`)),
      s.action === "item_or_block"
        ? line(yes, t("guiText.tooltip.activator.lookDirection"), `: ${value}`, t(`itemText.activator.direction.${s.look}`))
        : line(yes, t("guiText.tooltip.activator.entityMode"), `: ${value}`, t(`itemText.activator.entityMode.${s.entityMode}`)),
      ...(s.sneaking ? [line(yes, t("guiText.tooltip.activator.sneak"))] : [])];
    case "breaker_module": return [line(yes, t(`guiText.label.breakMatchType.${s.matchType}`))];
    case "detector_module": return [line(yes, t("itemText.misc.redstoneLevel", s.signalLevel, { rawtext: [text(value), t(`itemText.misc.strongSignal.${s.strongSignal}`), text(yes)] }))];
    case "distributor_module": return [line(yes, t("guiText.tooltip.distributor.strategy"), `: ${value}`, t(`itemText.distributor.strategy.${s.strategy}`)),
      line(yes, t(`itemText.transfer_direction.${s.transfer}`))];
    case "energy_distributor_module": return [line(yes, t(`itemText.transfer_direction.${s.transfer}`))];
    case "extruder_module_1": return [line(yes, t(`itemText.extruder.mode.${s.redstone}`))];
    case "extruder_module_2": {
      const blocks = Object.keys(s.template).sort().map((k) => s.template[k]);
      return [line(yes, t("itemText.extruder.mode." + s.redstone)), blocks.length ? line(yes, t("itemText.extruder2.template"))
        : line(yes, t("itemText.extruder2.template"), ` ${value}§o`, t("itemText.misc.noItems")),
      ...blocks.map((d) => line(` • ${value}${d.n ?? 1} x `, descName(d)))];
    }
    case "flinger_module": return [line(yes, t("itemText.misc.flingerDetails", ...["speed", "pitch", "yaw"].map((k) => `${value}${s[k]}${yes}`)))];
    case "fluid_module": case "fluid_module_2": return [
      line(yes, t("itemText.transfer_direction", { rawtext: [text(value), t(`itemText.transfer_direction.${s.transfer}`)] })),
      line(yes, t("itemText.fluid.maxTransfer", `${value}${s.maxTransfer}${yes}`))];
    case "player_module": return [line(yes, t("itemText.security.owner", `${value}${s.owner?.name ?? "-"}`)),
      line(yes, t("itemText.misc.operation"), `: ${value}`, t(`%tile.${NS}:modular_router.name`), s.transfer === "to_router" ? " ⟸ " : " ⟹ ",
        t(`guiText.label.playerSect.${s.section}`))];
    case "vacuum_module": return augmentCount(s, "xp_vacuum") ? [line(yes, t("guiText.label.xpVacuum"), `: ${value}`,
      t("%item.experience_bottle.name"), " - §9Minecraft")] : [];
    default: return [];
  }
}

// ------------------------------------------------------------------ what an item does
/**
 * Java shows this under an item while a key is held.
 * @param {string} typeId @param {object} [router] the router it is in, for the numbers in some texts
 * @param {boolean} chat chat breaks long lines itself, tooltips do not
 * @returns {RawMessage[]} lines; none for items without a description
 */
export function usageOf(typeId, router, chat = false) {
  if (!typeId.startsWith(`${NS}:`)) return [];
  const kind = infoOf(typeId) ? kindOf(typeId) : typeId.slice(NS.length + 1);
  if (!/_(module(_\d)?|upgrade|augment|filter)$/.test(kind) || /^blank/.test(kind)) return [];
  const key = (name) => (chat ? `itemText.${/^targeting/.test(name) ? "" : "usage.item."}${name}` : `port.usage.${name}`);
  const rate = router?.tickRate ?? config.baseTickRate;
  const args = { energy_upgrade: [config.fePerEnergyUpgrade, config.feXferPerEnergyUpgrade], fluid_upgrade: [config.mBperFluidUpgrade],
    speed_upgrade: [(rate / 20).toFixed(2), rate, Math.ceil((config.baseTickRate - config.hardMinTickRate) / config.ticksPerUpgrade)],
    stack_upgrade: [router?.itemsPerTick ?? 1, 6] }[kind] ?? [];
  const out = [t(key(kind), ...args)];
  if (router && kind === "energy_upgrade") out.push(t(`itemText.usage.item.energyUpgradeRouter`, router.energyCapacity, router.energyRate));
  if (router && kind === "fluid_upgrade") out.push(t(`itemText.usage.item.fluidUpgradeRouter`, router.fluidRate));
  const targets = infoOf(typeId)?.targets;
  if (targets) out.push({ rawtext: [text("§e"), t(key(`targetingHint${targets > 1 ? "Multi" : ""}`))] });
  return out;
}

// ------------------------------------------------------------------ upgrades and filters
export function securityLore({ owner, trusted = [] }) {
  const out = [line("§7", t("itemText.security.owner", `${value}${owner?.name ?? "-"}`))];
  if (trusted.length) {
    out.push(line("§7", t("itemText.security.count", trusted.length, 6)));
    for (const p of [...trusted].sort((a, b) => (a.name < b.name ? -1 : 1))) out.push(line(` • ${yes}${p.name}`));
  }
  return out;
}
export const syncLore = (tuning) => [line(yes, t("itemText.sync.tuning", `${value}${tuning}`))];
export const camouflageLore = (name) => [line(yes, t("itemText.camouflage.held"), value, name)];

export function filterLore(kind, data) {
  const items = data.items ?? [];
  if (kind === "bulk_item_filter") return [line(yes, t("itemText.misc.bulkItemFilter.count", items.length))];
  const out = [line(yes, t("itemText.misc.filter.count", items.length))];
  if (kind === "inspection_filter") {
    if (items.length) out[0] = line(yes, t(`guiText.label.matchAll.${data.matchAll === true}`), ":");
    for (const c of items) out.push(line(` • ${value}`, comparisonText(c)));
  } else for (const s of items) out.push(line(` • ${value}${s.length > 45 ? `${s.slice(0, 44)}…` : s}`));
  return out.slice(0, MAX_LINES);
}
export const comparisonText = ([subject, op, n]) => ({ rawtext: [t(`guiText.label.inspectionSubject.${subject}`), text(" "),
  t(`guiText.label.inspectionOp.${op}`), text(` ${n}${["durability", "fluid", "energy"].includes(subject) ? "%" : ""}`)] });
