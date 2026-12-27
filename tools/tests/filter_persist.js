// Tester 8, run :2 — filters and barrels that keep an item with data, before and after a restart, against the same item from a chest and a new one.
import { EnchantmentType, ItemStack, system, world } from "@minecraft/server";
import { test, wait, stack, log } from "./kit.js";
import { entryMatches, entryOf, isPlain, keptItem, sameItem } from "../core/itemstore.js";
import { make } from "../player/gear.js";
import { NS } from "../core/util.js";
const again = () => world.getDynamicProperty("t:second") === true;
const kinds = { plainSword: () => stack("minecraft:diamond_sword"), plainPick: () => stack("minecraft:iron_pickaxe"), plainBow: () => stack("minecraft:bow"), plainHelmet: () => stack("minecraft:diamond_helmet"), plainShield: () => stack("minecraft:shield"), bookE: () => { const s = stack("minecraft:enchanted_book"); return s; }, saddle: () => stack("minecraft:saddle"), plainDrill: () => stack("diesel_mining_drill"), wrench: () => stack("wrench"), named: () => { const s = stack("minecraft:diamond_sword"); s.nameTag = "Kill"; return s; }, worn: () => { const s = stack("minecraft:iron_pickaxe"); s.getComponent("minecraft:durability").damage = 5; return s; },
  sharp: () => { const s = stack("minecraft:diamond_sword"); s.getComponent("minecraft:enchantable").addEnchantment({ type: new EnchantmentType("sharpness"), level: 3 }); return s; }, namedStick: () => { const s = stack("minecraft:stick", 3); s.nameTag = "Wand"; return s; },
  lore: () => { const s = stack("minecraft:stick", 3); s.setLore(["a"]); return s; }, gravi: () => make(NS + "gravichestplate", { e: 5000 }), namedTool: () => { const s = stack("wrench"); s.nameTag = "W"; return s; } };
test("filter entries", async (t) => {
  const two = again(), h = two ? t.inst(4, 0, 4) : t.put(4, 0, 4, "item_pipe"); if (!two) t.set(4, 0, 5, "minecraft:chest"); await wait(25);
  const c = t.box(4, 0, 5), keys = Object.keys(kinds), bad = [];
  if (!two) { h.nodes[0].connect(3); keys.forEach((k, i) => c.setItem(i, kinds[k]())); await wait(3); h.nodes[0].conns[3].f = keys.map((k, i) => entryOf(c.getItem(i), h)); h.connectionsChanged(); await wait(60); }
  const f = h.nodes[0].conns[3].f;
  keys.forEach((k, i) => { const chest = entryMatches(f[i], c.getItem(i), h), fresh = entryMatches(f[i], kinds[k](), h), both = sameItem(c.getItem(i), kinds[k](), h); log("INFO", two ? "after" : "before", k, f[i], "chest", chest, "new", fresh, "chest=new", both); if (!chest) bad.push(k); });
  if (two) { const norm = (x) => { const d = x.getComponent("minecraft:durability"); if (d) { d.damage = 1; d.damage = 0; } return x; }; log("INFO with damage set to 0 on both sides, chest=new:", ["plainSword", "plainPick", "plainBow", "plainHelmet", "named", "sharp"].map((k) => k + ":" + sameItem(norm(c.getItem(keys.indexOf(k))), norm(kinds[k]()), h)).join(" ")); }
  // a barrel of plain swords, and one more sword that lay in a chest; a hand-picked one and one from the chest into the same barrel
  if (!two) t.put(8, 0, 4, "steel_barrel").putStack(stack("minecraft:diamond_sword"), 1);
  const b = t.inst(8, 0, 4), took = [b.putStack(c.getItem(keys.indexOf("plainSword")), 1), b.putStack(stack("minecraft:diamond_sword"), 1)];
  log("INFO", two ? "after" : "before", "isPlain", keys.map((k, i) => `${k}:${isPlain(c.getItem(i), h)}`).join(" "), "barrel takes sword from chest, new sword:", took.join(" "));
  t.set(10, 0, 4, "minecraft:diamond_ore"); 
  if (!two) { world.setDynamicProperty("t:second", true); await wait(20); }
  t.eq(bad, [], "no longer matched"); t.eq(took, [1, 1], "swords into the barrel");
  void system; void keptItem; void ItemStack;
});
