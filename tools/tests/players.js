import { EnchantmentTypes, ItemStack, system } from "@minecraft/server";
import { test, wait, stack, held, count, click, formOf } from "./kit.js";
import { hitSide, useEmptyHanded } from "../player/interact.js";
import { machineForm, pipeForm, slotsForm } from "../ui/forms.js";
import { checkForms, open } from "../ui/panel.js";
import { AT } from "../data/panels.js";
import { recipeBook } from "../machines/crafter.js";

const NS = "modern_industrialization:", W = "minecraft:water";
const tool = (p, id, n = 1) => { p.setItem(stack(id, n), 0, true); };

test("wrench: facing, output side, corner click", async (t) => {
  t.eq([hitSide(2, { x: 0.5, y: 0.5, z: 0 }), hitSide(2, { x: 0.1, y: 0.5, z: 0 }), hitSide(2, { x: 0.5, y: 0.9, z: 0 }), hitSide(2, { x: 0.9, y: 0.9, z: 0 })], [2, 4, 1, 3], "3x3 zones");
  const m = t.put(3, 0, 3, "electric_macerator"), p = t.player(3, 0, 6, "Creative");
  tool(p, "wrench");
  await click(p, t, [3, 0, 3], "South", { x: 0.5, y: 0.5, z: 1 });
  t.eq([m.facing, t.block(3, 0, 3).permutation.getState("minecraft:cardinal_direction")], [3, "south"], "front turned to the clicked face");
  p.isSneaking = true;
  await click(p, t, [3, 0, 3], "South", { x: 0.9, y: 0.5, z: 1 });
  t.eq([m.out, t.block(3, 0, 3).permutation.getState("mi:output")], [5, 2], "output east = left of south");
  p.isSneaking = false;
  await click(p, t, [3, 0, 3], "South", { x: 0.1, y: 0.5, z: 1 });
  t.eq([m.facing, m.out, t.block(3, 0, 3).permutation.getState("mi:output")], [4, 5, 1], "output side stays east when the front turns west");
});

test("placing: front to the player, output away, pipes connect", async (t) => {
  const p = t.player(3, 0, 6, "Survival");
  tool(p, "electric_mixer", 2);
  await wait(5);
  p.lookAtBlock(t.at(3, -1, 3));
  await wait(3);
  p.useItemInSlotOnBlock(0, t.at(3, -1, 3), "Up", { x: 0.5, y: 1, z: 0.5 });
  await wait(3);
  const m = t.inst(3, 0, 3);
  t.eq(m?.id, NS + "electric_mixer", "placed");
  t.eq([m.facing], [3], "front");
  t.eq(count(p, "electric_mixer"), 1, "one used");
  t.ok(m.out === 0 || m.out === 2, "output away from the player: " + m.out);
});

test("modules by hand, taken out again, dropped when broken", async (t) => {
  const m = t.put(3, 0, 3, "electric_macerator"), p = t.player(3, 0, 6);
  const use = async (id, n = 1) => { tool(p, id, n); await click(p, t, [3, 0, 3], "South"); return held(p)?.amount ?? 0; };
  t.eq(await use("advanced_machine_hull", 3), 2, "one hull used");
  t.eq(await use("basic_upgrade", 40), 0, "whole stack of upgrades");
  t.eq(await use("basic_upgrade", 40), 16, "tops up to 64");
  t.eq(await use("turbo_upgrade", 1), 1, "other kinds wait");
  t.eq(await use("redstone_control_module", 1), 0, "redstone module");
  t.eq(await use("overdrive_module", 1), 0, "overdrive");
  t.eq([m.casing, m.capacity(), m.maxRecipeEu(), m.redstone], [1, 12800, 32 + 128, 1], "effects");
  t.eq(m.running(), false, "waits for a signal");
  t.eq(m.uninstall("overdrive"), [NS + "overdrive_module", 1], "taken out");
  tool(p, "minecraft:diamond_pickaxe");
  t.box(3, 0, 3).setItem(0, stack("minecraft:cobblestone", 7));
  p.breakBlock(t.at(3, 0, 3), "South");
  for (let i = 0; i < 100 && !t.block(3, 0, 3).isAir; i++) await wait(1);
  await wait(4);
  const d = t.drops(3, 0, 3, 2), all = (id) => (d[id] ?? 0) + count(p, id);
  t.eq([all("electric_macerator"), all("advanced_machine_hull"), all("basic_upgrade"), all("redstone_control_module"), all("minecraft:cobblestone")], [1, 1, 64, 1, 7], "drops " + JSON.stringify(d));
});

test("buckets, gunpowder, lubricant", async (t) => {
  const b = t.put(3, 0, 3, "bronze_boiler"), k = t.put(5, 0, 3, "bronze_tank"), m = t.put(1, 0, 3, "bronze_macerator"), p = t.player(3, 0, 6);
  tool(p, "minecraft:water_bucket");
  await click(p, t, [3, 0, 3], "South");
  t.eq([b.fluids[0].a, held(p).typeId], [1000, "minecraft:bucket"], "boiler water");
  tool(p, "diesel_bucket");
  await click(p, t, [5, 0, 3], "South");
  t.eq([k.res, k.amount, held(p).typeId], [NS + "diesel", 1000, "minecraft:bucket"], "tank filled");
  await click(p, t, [5, 0, 3], "South");
  t.eq([k.res, k.amount, held(p).typeId], ["", 0, NS + "diesel_bucket"], "and emptied");
  tool(p, "minecraft:gunpowder", 2);
  await click(p, t, [1, 0, 3], "South");
  t.ok(m.boost > 2300 && held(p).amount === 1, "gunpowder");
  const e = t.put(3, 0, 8, "electric_macerator"), r = recipeBook("macerator").all.find((x) => x[1] === 2 && x[2] >= 200 && typeof x[3][0][0] === "string");
  e.upgrade = [NS + "turbo_upgrade", 4];
  t.box(3, 0, 8).setItem(0, stack(r[3][0][0], 32));
  e.eu = 3200;
  await wait(6);
  const room = e.lubricantRoom();
  tool(p, "lubricant_bucket");
  await click(p, t, [3, 0, 8], "North", { x: 0.5, y: 0.5, z: 0 });
  t.ok(room >= 1000, "room for lubricant " + room);
  t.eq(held(p).typeId, "minecraft:bucket", "bucket emptied");
  t.near(e.crafter.eff, 40, 3, "40 efficiency ticks");
});

test("container rules while open: outputs, locks, capacity", async (t) => {
  const m = t.put(3, 0, 3, "electric_macerator"), p = t.player(3, 0, 5);
  await wait(5);
  p.lookAtBlock(t.at(3, 0, 3));
  await wait(2);
  p.interactWithBlock(t.at(3, 0, 3), "South");
  await wait(3);
  t.eq(m.viewers.size, 1, "container opened");
  for (const id of ["dirt", "stone", "cobblestone"]) m.screen.held.set("minecraft:" + id, 1e12);       // put down with the pointer, not by a shift click
  t.box(3, 0, 3).setItem(2, stack("minecraft:dirt", 5));
  await wait(4);
  t.eq([m.counts[2], count(p, "minecraft:dirt")], [0, 5], "nothing goes into an output slot");
  m.lockItem(0, "minecraft:cobblestone");
  t.box(3, 0, 3).setItem(0, stack("minecraft:stone", 5));
  await wait(4);
  t.eq([m.counts[0], count(p, "minecraft:stone")], [0, 5], "locked slot");
  m.setCap(0, 10);
  t.box(3, 0, 3).setItem(0, stack("minecraft:cobblestone", 25));
  await wait(4);
  t.eq([m.counts[0], count(p, "minecraft:cobblestone")], [10, 15], "capacity");
  m.setSlot(1, "minecraft:gravel", 3);
  await wait(4);
  t.eq(m.counts[1], 3, "machine output stays");
});

const show = (p, openIt) => { openIt(); return formOf(p); };
test("screens: every machine kind, locks, modules, sides, pipes", async (t) => {
  const m = t.put(3, 0, 3, "electric_macerator"), a = t.player(3, 0, 5), b = t.player(4, 0, 5);
  t.put(9, 0, 9, "lv_storage_unit"); const c = t.player(9, 0, 11);
  c.isSneaking = true;
  await wait(9);
  c.getComponent("minecraft:inventory").container.setItem(c.selectedSlotIndex, undefined);          // the guide every player starts with
  let shown = false;
  const spy = system.runInterval(() => { shown ||= open.get(c.id)?.kind === "list"; });
  useEmptyHanded(c, t.block(9, 0, 9), 3, { x: 0.5, y: 0.5, z: 0.5 });      // simulated players send no event for an empty hand on a container
  await wait(3);
  system.clearRun(spy);
  t.ok(shown, "a sneaking click with an empty hand opens the details");
  tool(a, "minecraft:stick");
  await click(a, t, [3, 0, 3], "South");
  t.eq(m.viewers.size, 1, "a click opens the container");

  m.install("upgrade", NS + "turbo_upgrade", 3); m.install("redstone", NS + "redstone_control_module", 1);
  t.box(3, 0, 3).setItem(0, stack("minecraft:gravel", 5));
  m.scan();
  let x = show(b, () => machineForm(b, m)); show(a, () => machineForm(a, m));
  t.eq([open.has(a.id), open.has(b.id)], [true, true], "two players at once");
  x = x.press("OutputSide");
  t.ok(m.out === [3, 2][m.facing === 2 ? 0 : 1] && x.has("Side1"), "output side: back, and the form shows it");
  x = x.press("ItemAutoExtract");
  t.ok(m.autoItems && x.has("ItemAutoExtractOn"), "automatic output");
  x = x.press("RedstoneControlModuleMachineRequires");
  t.ok(m.redstone === 2 && x.has("SignalLow"), "low signal");
  x = x.press("turbo");
  t.eq([m.upgrade, count(b, "turbo_upgrade"), x.has("turbo")], [null, 3, false], "upgrades handed out");
  let l = x.press("be.Slots").press("be.LockAll");
  t.eq([m.locks[0], m.locks[1]], ["minecraft:gravel", ""], "lock all");
  l = l.press("be.UnlockAll");
  t.eq(Object.keys(m.locks).filter((k) => m.locks[k] !== undefined), [], "unlock all");
  l = l.press("SlotIn:1").press(2 + 1).press(1 + 1);                      // the bar: back, -8, -1, +1, +8
  t.eq([m.caps[0], l.has("63§r / 64")], [63, true], "capacity: one more than 64 is 64, one less 63");
  l = l.press(1); t.eq(m.caps[0], 55, "eight less"); l = l.press(0); t.ok(l.has("Capacity>: 55"), "back to the slots"); m.setCap(0, 64);
  l = l.press("SlotIn:1").press("LockContents"); t.eq(m.locks[0], "minecraft:gravel", "one slot locked"); l.press("Unlock"); t.eq(m.locks[0], undefined, "and free again");
  for (const id of ["steel_boiler", "lv_diesel_generator", "replicator", "lv_storage_unit", "electric_water_pump", "configurable_tank", "bronze_macerator", "bronze_fluid_input_hatch", "lv_energy_output_hatch", "configurable_chest", "nuclear_reactor", "large_tank", "electric_blast_furnace"]) {
    const q = t.put(6, 0, 6, id), f = show(b, () => machineForm(b, q));
    t.ok(f.kind === "list" && f.s.valid() && f.texts.length > 1, "screen of " + id);
    if (id === "configurable_tank") {
      tool(b, "diesel_bucket");
      const g = f.press("UseBucket");
      t.eq([q.fluids[0].f, q.fluids[0].a, held(b).typeId], [NS + "diesel", 1000, "minecraft:bucket"], "bucket button");
      g.press("LockContents"); t.eq(q.fluidLocks[0], NS + "diesel", "tank locked");
    }
    await wait(1);
  }
  const y = show(a, () => slotsForm(a, m));
  t.set(3, 0, 3, "minecraft:air"); await wait(1); checkForms();
  t.eq([y.s.valid(), open.has(a.id)], [false, false], "closes after the block is gone");

  const h = t.put(8, 0, 6, "item_pipe");
  t.set(8, 0, 7, "minecraft:chest");
  await wait(2);
  const k = h.nodes[0].connect(3), at = (n, i = 0) => AT[n] + i;
  const box = b.getComponent("minecraft:inventory").container; for (let i = 0; i < 36; i++) box.setItem(i, undefined);
  tool(b, "minecraft:apple", 2); box.setItem(9, stack(NS + "motor", 9)); box.setItem(10, stack("minecraft:diamond_sword"));
  let g = show(b, () => pipeForm(b, h, h.nodes[0], 3));
  t.eq([g.kind, g.texts[27].includes("apple"), g.texts[0].includes("motor"), k.w && g.has("EmptyWhitelistWarning")], ["item_pipe", true, true, true], "the player's items as in Java, the hotbar below");
  g = g.press(27); t.eq([k.f, g.texts[at("item.filter")].includes("apple")], [["minecraft:apple"], true], "an item goes to the filter");
  g = g.press(27); t.eq(k.f.length, 1, "once");
  g = g.press(1).press(at("item.filter")); t.eq([k.f, box.getItem(10).typeId], [["minecraft:diamond_sword"], "minecraft:diamond_sword"], "and out of it, the item stays with the player");
  const type = k.m; g = g.press(at("item.type")).press(at("item.type")); t.eq(k.m, (type + 2) % 3, "connection type");
  g = g.press(at("item.list")); t.eq(k.w, false, "blacklist");
  k.m = 1; g = show(b, () => pipeForm(b, h, h.nodes[0], 3));
  k.ip = k.ep = 0; g = g.press(at("item.insert", 4)).press(at("item.insert", 4)).press(at("item.insert", 1)).press(at("item.extract", 0)).press(at("item.extract", 3));
  t.eq([k.ip, k.ep, g.texts[at("item.insert", 2)].endsWith("19"), g.texts[at("item.extract", 2)].endsWith("-9")], [19, -9, true, true], "priorities");
  k.m = 2; g = show(b, () => pipeForm(b, h, h.nodes[0], 3)); g = g.press(at("item.insert", 4)); t.eq(k.ip, 19, "no insert priority for a connection that only extracts"); 
  g = g.press(0); t.eq([k.u, count(b, "motor")], [[NS + "motor", 9], 0], "motors in");
  g.press(at("item.upgrade")); t.eq([k.u, count(b, "motor")], [null, 9], "motors out");
  const f = t.put(8, 0, 4, "fluid_pipe");
  t.set(8, 0, 3, "bronze_tank");
  await wait(2);
  f.nodes[0].connect(2);
  tool(b, "diesel_bucket");
  let v = show(b, () => pipeForm(b, f, f.nodes[0], 2)).press(27);
  t.eq([v.kind, f.nodes[0].net.fluid], ["fluid_pipe", NS + "diesel"], "network fluid from the bucket");
  v = v.press(at("fluid.priority", 3)); t.eq(f.nodes[0].conns[2].p, 1, "priority");
  v.press(at("fluid.fluid"));
  t.eq(f.nodes[0].net.fluid, "", "cleared");
});

test("pipes by hand: place, bundle, wrench, configuration card", async (t) => {
  t.set(4, 0, 3, "minecraft:chest");
  const p = t.player(3, 0, 6);
  tool(p, "item_pipe", 10);
  await wait(5);
  p.lookAtBlock(t.at(3, -1, 3));
  await wait(3);
  p.useItemInSlotOnBlock(0, t.at(3, -1, 3), "Up", { x: 0.5, y: 1, z: 0.5 });
  await wait(3);
  const h = t.inst(3, 0, 3);
  t.eq(h?.nodes.length, 1, "placed");
  tool(p, "copper_cable", 3);
  await click(p, t, [3, 0, 3], "South", { x: 0.5, y: 0.5, z: 0.57 });
  t.eq([h.nodes.length, held(p).amount], [2, 2], "second pipe joins the block");
  tool(p, "wrench");
  // the item pipe is now in slot 1 (cable first): its centre is at 5/16
  await click(p, t, [3, 0, 3], "South", { x: 5 / 16, y: 5 / 16, z: 6 / 16 });
  t.eq(Object.keys(h.nodeOf("item_pipe").conns), [], "no block to the south");
  h.nodeOf("item_pipe").connect(5);
  h.connectionsChanged();
  const c = h.nodeOf("item_pipe").conns[5];
  Object.assign(c, { m: 2, ip: 7, f: ["minecraft:dirt"], w: false });
  tool(p, "config_card");
  p.isSneaking = true;
  const arm = { x: 12 / 16, y: 5 / 16, z: 6 / 16 };
  await click(p, t, [3, 0, 3], "South", arm);
  t.ok(held(p)?.getDynamicProperty("mi:config")?.includes("dirt"), "copied to the card");
  p.isSneaking = false;
  Object.assign(c, { m: 0, ip: 0, f: [], w: true });
  await click(p, t, [3, 0, 3], "South", arm);
  t.eq([c.m, c.ip, c.f, c.w], [2, 7, ["minecraft:dirt"], false], "applied from the card");
  tool(p, "wrench");
  c.m = 0;
  await click(p, t, [3, 0, 3], "South", arm);
  t.eq(c.m, 1, "wrench: in -> in and out");
  await click(p, t, [3, 0, 3], "South", arm);
  await click(p, t, [3, 0, 3], "South", arm);
  t.eq(Object.keys(h.nodeOf("item_pipe").conns), [], "-> out -> gone");
  p.isSneaking = true;
  await click(p, t, [3, 0, 3], "South", { x: 0.5, y: 0.5, z: 9 / 16 });
  await wait(3);
  t.eq(h.nodes.map((n) => n.type), ["item_pipe"], "sneaking wrench takes the cable");
  t.eq((t.drops(3, 0, 3).copper_cable ?? 0) + count(p, "copper_cable"), 1, "as an item");
});

test("tank and barrel: contents travel with the item", async (t) => {
  const k = t.put(3, 0, 3, "steel_tank"), p = t.player(3, 0, 6);
  k.put(W, 12345);
  await wait(25);
  t.eq(t.dim.getEntities({ type: NS + "tank_fluid", location: t.at(3.5, 0, 3.5), maxDistance: 1 }).map((e) => [e.getProperty("mi:fluid"), e.getProperty("mi:level")]), [[0, 25]], "fluid is drawn");
  tool(p, "wrench");
  p.isSneaking = true;
  await click(p, t, [3, 0, 3], "South");
  t.ok(t.block(3, 0, 3).isAir, "picked up");
  t.eq(t.dim.getEntities({ type: NS + "tank_fluid", location: t.at(3.5, 0, 3.5), maxDistance: 1 }).length, 0, "drawing gone");
  let e = t.dim.getEntities({ type: "minecraft:item", location: t.at(3.5, 0.5, 4), maxDistance: 3 })[0], s = e?.getComponent("minecraft:item").itemStack;
  for (let i = 0; !s && i < p.getComponent("minecraft:inventory").container.size; i++) { const x = p.getComponent("minecraft:inventory").container.getItem(i); if (x?.typeId.endsWith("steel_tank")) s = x; }
  t.ok(s?.getRawLore().length, "tooltip shows the contents");
  e?.remove();
  p.isSneaking = false;
  p.setItem(s, 0, true);
  await wait(10);
  p.lookAtBlock(t.at(3, -1, 3));
  await wait(3);
  p.useItemInSlotOnBlock(0, t.at(3, -1, 3), "Up", { x: 0.5, y: 1, z: 0.5 });
  await wait(3);
  const n = t.inst(3, 0, 3);
  t.eq([n?.id, n?.res, n?.amount], [NS + "steel_tank", W, 12345], "placed again");
  // mined by hand
  const c = t.put(6, 0, 3, "bronze_barrel");
  c.put("minecraft:iron_ingot", 1000);
  c.locked = true; c.changed();
  t.dim.runCommand(`setblock ${t.o.x + 6} 100 ${t.o.z + 3} air destroy`);
  await wait(3);
  const d = t.dim.getEntities({ type: "minecraft:item", location: t.at(6.5, 0.5, 3.5), maxDistance: 1.5 }).map((x) => x.getComponent("minecraft:item").itemStack).find((x) => x.typeId.endsWith("bronze_barrel"));
  t.eq(JSON.parse(d.getComponent("minecraft:block_dynamic_properties").get("s")), { f: "minecraft:iron_ingot", a: 1000, l: 1 }, "barrel item data");
});

test("barrel by hand", async (t) => {
  const b = t.put(3, 0, 3, "iron_barrel"), p = t.player(3, 0, 5), inv = p.getComponent("minecraft:inventory").container;
  p.setItem(stack("minecraft:cobblestone", 40), 0, true);
  await click(p, t, [3, 0, 3], "South");
  t.eq([b.res, b.amount, count(p, "minecraft:cobblestone")], ["minecraft:cobblestone", 40, 0], "held stack goes in");
  inv.setItem(0, stack("minecraft:cobblestone", 30)); inv.setItem(5, stack("minecraft:cobblestone", 30));
  p.isSneaking = true;
  await click(p, t, [3, 0, 3], "South");
  t.eq([b.amount, count(p, "minecraft:cobblestone")], [64, 36], "sneaking puts in all, up to one stack");
  inv.setItem(0, undefined); inv.setItem(5, undefined);
  p.breakBlock(t.at(3, 0, 3), "South");
  await wait(3);
  p.stopBreakingBlock();
  t.eq([b.amount, count(p, "minecraft:cobblestone")], [63, 1], "sneak hit takes one");
  const q = t.player(3, 0, 1);                       // a simulated player only starts mining the same block once
  await wait(5);
  q.breakBlock(t.at(3, 0, 3), "North");
  await wait(3);
  q.stopBreakingBlock();
  p.isSneaking = false;
  t.eq([b.amount, b.res, count(q, "minecraft:cobblestone")], [0, "", 63], "hit takes a stack");
  const s = new ItemStack("minecraft:diamond_sword", 1);
  s.nameTag = "x";
  p.setItem(s, 0, true);
  await click(p, t, [3, 0, 3], "South");
  t.eq([b.amount, b.kept?.nameTag], [1, "x"], "a named item goes in with its name");
  await click(p, t, [3, 0, 3], "South");
  const k = t.put(6, 0, 3, "bronze_barrel");
  k.put("minecraft:dirt", 100);
  const h = t.player(6, 0, 5, "Creative");
  await wait(5);
  h.lookAtBlock(t.at(6, 0, 3));
  await wait(2);
  h.breakBlock(t.at(6, 0, 3), "South");
  await wait(5);
  h.stopBreakingBlock();
  t.eq(t.block(6, 0, 3).typeId, NS + "bronze_barrel", "a creative hit does not break a filled barrel");
  t.eq(k.amount, 36, "but takes one stack");
});

test("ore drops: pickaxe tier, raw metal, silk touch", async (t) => {
  const dig = async (x, id, item, ench) => {
    t.set(x, 0, 3, id);
    const p = t.player(x, 0, 5), s = stack(item, 1);
    if (ench) s.getComponent("minecraft:enchantable").addEnchantment({ type: ench, level: 1 });
    p.setItem(s, 0, true);
    await wait(5);
    p.breakBlock(t.at(x, 0, 3), "South");
    for (let i = 0; i < 160 && !t.block(x, 0, 3).isAir; i++) await wait(1);
    await wait(3);
    const d = t.drops(x, 0, 3, 1.4);
    for (const k of ["raw_tin", "tin_ore"]) if (count(p, k)) d[k] = (d[k] ?? 0) + count(p, k);
    return d;
  };
  const [a, b, c] = await Promise.all([dig(1, "tin_ore", "minecraft:iron_pickaxe"), dig(5, "tin_ore", "minecraft:iron_pickaxe", EnchantmentTypes.get("silk_touch")), dig(9, "tin_ore", "minecraft:wooden_pickaxe")]);
  t.eq([a, b, c], [{ raw_tin: 1 }, { tin_ore: 1 }, {}], "drops");
});

test("explosion and commands drop everything once", async (t) => {
  const m = t.put(3, 0, 3, "electric_macerator"), k = t.put(4, 0, 3, "bronze_tank"), h = t.put(5, 0, 3, "item_pipe");
  m.install("casing", NS + "advanced_machine_hull", 1);
  k.put(W, 1500);
  h.add("copper_cable");
  await wait(3);
  t.dim.createExplosion(t.at(4.5, 0.5, 4.6), 5, { breaksBlocks: true });
  await wait(5);
  const d = t.drops(4, 0, 3, 8), gone = [3, 4, 5].filter((x) => t.block(x, 0, 3).isAir);
  t.ok(gone.length === 3, "blocks destroyed: " + gone);
  t.eq([d.advanced_machine_hull, d.bronze_tank, d.item_pipe, d.copper_cable], [1, 1, 1, 1], "drops " + JSON.stringify(d));
});
