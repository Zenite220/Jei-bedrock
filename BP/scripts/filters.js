// Ghost copies of items, the five smart filters, and how a module's filter decides. A port of Filter and its matchers.
import { EnchantmentTypes, ItemStack, Potions } from "@minecraft/server";
import { NS, itemToJson } from "./common.js";
import { filterLore } from "./lore.js";

export const FILTER_DATA = `${NS}:filter`;
/** How many entries each smart filter holds (Java: SmartFilterItem.getSize and the screens). */
export const FILTER_LIMITS = { bulk_item_filter: 54, inspection_filter: 6, mod_filter: 6, regex_filter: 6, tag_filter: 6 };
export const INSPECTION_SUBJECTS = ["none", "durability", "fluid", "energy", "enchant", "food"];
export const INSPECTION_OPS = ["NONE", "GT", "LT", "LE", "GE", "EQ", "NE"];

export const isSmartFilter = (typeId) => typeId?.startsWith(`${NS}:`) && typeId.slice(NS.length + 1) in FILTER_LIMITS;

// ------------------------------------------------------------------ descriptors
/**
 * A ghost copy of one item as plain data: t type, d damage, c custom name, l lore, e enchantments, q potion, p our own item's data.
 * What other packs store on an item cannot be read by a script, so it is not part of the copy.
 */
export function describe(item) {
  const out = { t: item.typeId };
  const damage = item.getComponent("minecraft:durability")?.damage;
  if (damage) out.d = damage;
  const own = item.typeId.startsWith(`${NS}:`) ? itemToJson(item) : undefined;
  if (own?.p) out.p = own.p; // its lore is made from this
  if (item.nameTag) out.c = item.nameTag;
  if (!own) {
    const lore = item.getRawLore();
    if (lore.length) out.l = lore;
  }
  const enchants = item.getComponent("minecraft:enchantable")?.getEnchantments();
  if (enchants?.length) out.e = enchants.map((e) => [e.type.id, e.level]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const potion = item.getComponent("minecraft:potion");
  if (potion) out.q = [potion.potionEffectType.id, potion.potionDeliveryType.id];
  return out;
}

/** @returns an ItemStack like the one described */
export function rebuild(d, amount = 1) {
  let item;
  if (d.q) item = Potions.resolve(d.q[0], d.q[1]);
  item ??= new ItemStack(d.t);
  item.amount = Math.min(amount, item.maxAmount);
  if (d.c) item.nameTag = d.c;
  if (d.l) item.setLore(d.l);
  if (d.d) item.getComponent("minecraft:durability").damage = d.d;
  for (const [id, level] of d.e ?? []) {
    try {
      item.getComponent("minecraft:enchantable").addEnchantment({ type: EnchantmentTypes.get(id), level });
    } catch {
      // from a command, beyond what this item can have
    }
  }
  for (const id in d.p ?? {}) item.setDynamicProperty(id, d.p[id]);
  if (d.p?.[FILTER_DATA]) writeFilter(item, JSON.parse(d.p[FILTER_DATA]));
  return item;
}

const facts = new Map();
/** Name, tags and stack size of an item type, looked up once. */
export function factsOf(typeId) {
  let f = facts.get(typeId);
  if (!f) {
    try {
      const item = new ItemStack(typeId);
      f = { key: item.localizationKey, tags: item.getTags(), max: item.maxAmount };
    } catch {
      f = { key: typeId, tags: [], max: 64 }; // from a pack that is no longer there
    }
    facts.set(typeId, f);
  }
  return f;
}
export const descName = (d) => (d.c ? { text: d.c } : { translate: factsOf(d.t).key });

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const parts = ({ c, l, e, p, q }) => ({ c, l, e, p, q });

// ------------------------------------------------------------------ smart filter items
export function readFilter(itemOrProps) {
  const saved = typeof itemOrProps.getDynamicProperty === "function" ? itemOrProps.getDynamicProperty(FILTER_DATA) : itemOrProps[FILTER_DATA];
  try {
    return { items: [], ...JSON.parse(saved ?? "{}") };
  } catch {
    return { items: [] };
  }
}
export function writeFilter(item, data) {
  item.setDynamicProperty(FILTER_DATA, JSON.stringify(data));
  item.setLore(filterLore(item.typeId.slice(NS.length + 1), data));
  return item;
}
/** @returns {number|undefined} entries of a smart filter, undefined for other items */
export const filterSize = (d) => (isSmartFilter(d.t) ? readFilter(d.p ?? {}).items.length : undefined);

// ------------------------------------------------------------------ matching
/** The fluid inside an item. Bedrock's only fluid items are buckets. */
const BUCKETS = { "minecraft:water_bucket": "water", "minecraft:lava_bucket": "lava", "minecraft:milk_bucket": "milk" };
export const fluidOf = (typeId) => BUCKETS[typeId];

// Java asks the item. Bedrock has no script access to vanilla food values, so they are listed here.
const FOOD = {
  apple: 4, baked_potato: 5, beef: 3, beetroot: 1, beetroot_soup: 6, bread: 5, carrot: 3, chicken: 2, chorus_fruit: 4, cod: 2, cooked_beef: 8,
  cooked_chicken: 6, cooked_cod: 5, cooked_mutton: 6, cooked_porkchop: 8, cooked_rabbit: 5, cooked_salmon: 6, cookie: 2, dried_kelp: 1,
  enchanted_golden_apple: 4, glow_berries: 2, golden_apple: 4, golden_carrot: 6, honey_bottle: 6, melon_slice: 2, mushroom_stew: 6, mutton: 2,
  poisonous_potato: 2, porkchop: 3, potato: 1, pufferfish: 1, pumpkin_pie: 8, rabbit: 3, rabbit_stew: 10, rotten_flesh: 4, salmon: 2,
  spider_eye: 2, suspicious_stew: 6, sweet_berries: 2, tropical_fish: 1,
};
const percent = (n, max) => (max === 0 ? 0 : Math.trunc((n / max) * 100));

/** Java: InspectionSubject. Undefined when the item has no such value. */
function inspect(item, subject) {
  switch (subject) {
    case "durability": {
      const d = item.getComponent("minecraft:durability");
      return d ? percent(d.maxDurability - d.damage, d.maxDurability) : undefined;
    }
    case "energy": {
      const d = item.hasTag(`${NS}:energy_item`) ? item.getComponent("minecraft:durability") : undefined;
      return d ? percent(d.maxDurability - d.damage, d.maxDurability) : undefined;
    }
    case "fluid": return fluidOf(item.typeId) ? 100 : item.typeId === "minecraft:bucket" ? 0 : undefined;
    case "enchant": {
      const levels = item.getComponent("minecraft:enchantable")?.getEnchantments().map((e) => e.level) ?? [];
      return levels.length ? Math.max(...levels) : undefined;
    }
    case "food": return item.typeId.startsWith("minecraft:") ? FOOD[item.typeId.slice(10)] : item.getComponent("minecraft:food")?.nutrition;
    default: return undefined;
  }
}
const COMPARE = {
  NONE: () => false, GT: (a, b) => a > b, LT: (a, b) => a < b, LE: (a, b) => a <= b, GE: (a, b) => a >= b, EQ: (a, b) => a === b, NE: (a, b) => a !== b,
};

export function validRegex(text) {
  try {
    new RegExp(text, "i");
    return true;
  } catch {
    return false;
  }
}

/** One stack in the filter. @returns {(item, flags) => boolean} */
function simpleMatcher(d) {
  return (item, flags) => {
    if (item.typeId !== d.t) return flags.matchItemTags && factsOf(d.t).tags.some((tag) => item.hasTag(tag));
    if (!flags.matchDamage && !flags.matchComponents) return true;
    const there = describe(item);
    // Java's component match covers the damage too.
    return (!flags.matchDamage || (there.d ?? 0) === (d.d ?? 0))
      && (!flags.matchComponents || ((there.d ?? 0) === (d.d ?? 0) && same(parts(there), parts(d))));
  };
}

function smartMatcher(d) {
  const { items, matchAll } = readFilter(d.p ?? {});
  switch (d.t.slice(NS.length + 1)) {
    case "bulk_item_filter": {
      const byType = new Map();
      for (const x of items) byType.set(x.t, [...(byType.get(x.t) ?? []), simpleMatcher(x)]);
      const tags = [...new Set(items.flatMap((x) => factsOf(x.t).tags))];
      return (item, flags) => (byType.get(item.typeId)?.some((m) => m(item, flags)) ?? false)
        || (flags.matchItemTags && tags.some((tag) => item.hasTag(tag)));
    }
    case "mod_filter": return (item) => items.includes(item.typeId.split(":")[0]);
    case "regex_filter": {
      const patterns = items.filter(validRegex).map((r) => new RegExp(r, "i"));
      return (item) => patterns.some((p) => p.test(item.typeId.split(":")[1]));
    }
    case "tag_filter": return (item) => items.some((tag) => item.hasTag(tag));
    default: return (item) => {
      if (!items.length) return false;
      const test = ([subject, op, n]) => COMPARE[op](inspect(item, subject) ?? -1, n);
      return matchAll ? items.every(test) : items.some(test);
    };
  }
}

/** Fluid Modules compare the fluid inside the bucket in the filter. Java's smart filters never match a fluid. */
const fluidMatcher = (d) => (fluid) => !isSmartFilter(d.t) && fluid === fluidOf(d.t);

export class Filter {
  /** @param s the module's settings @param {boolean} roundRobin whether it has a Filter Round Robin Augment @param {number} counter where that was */
  constructor(s, roundRobin = false, counter = 0) {
    this.flags = s;
    this.entries = Object.keys(s.filter).map(Number).sort((a, b) => a - b).map((slot) => s.filter[slot]);
    this.matchers = this.entries.map((d) => (isSmartFilter(d.t) ? smartMatcher(d) : simpleMatcher(d)));
    this.fluids = this.entries.map(fluidMatcher);
    this.roundRobin = roundRobin;
    this.counter = counter < this.matchers.length ? counter : 0;
  }

  get isEmpty() {
    return this.matchers.length === 0;
  }

  test(item) {
    if (!item) return false;
    const { whitelist, matchAll } = this.flags;
    if (this.roundRobin && !this.isEmpty) return this.matchers[this.counter](item, this.flags) === whitelist;
    for (const matches of this.matchers) if (matches(item, this.flags) !== matchAll) return matchAll !== whitelist;
    return matchAll === whitelist;
  }

  testFluid(fluid) {
    return this.fluids.some((matches) => matches(fluid)) === this.flags.whitelist;
  }

  /** After the module did something. @returns the new counter, or undefined without the augment */
  cycle() {
    if (!this.roundRobin) return undefined;
    if (++this.counter >= this.matchers.length) this.counter = 0;
    return this.counter;
  }
}
