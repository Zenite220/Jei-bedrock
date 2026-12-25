// Functions added in 1.1.0: comparators, disguised pipes, item data in barrels and filters, search in every language, marks on pipes.
import { test, wait, stack, held, count, click } from "./kit.js";
import { EnchantmentTypes, ItemStack, world } from "@minecraft/server";
import { covers, instAt, discard, lookup } from "../core/world.js";
import { entryOf } from "../core/itemstore.js";
import { marksOf, hostsNear } from "../player/marks.js";
import { search } from "../ui/guide.js";

const W = "minecraft:water";
const comparator = (t, x, y, z, rear) => t.set(x, y, z, "minecraft:unpowered_comparator", { "minecraft:cardinal_direction": rear });
const dust = (t, x, y, z) => t.block(x, y, z).permutation.getState("redstone_signal");

test("comparators read tanks and barrels", async (t) => {
  const a = t.put(1, 0, 2, "steel_tank"), b = t.put(1, 0, 6, "steel_barrel");
  comparator(t, 2, 0, 2, "west"); t.set(3, 0, 2, "minecraft:redstone_wire"); t.set(1, 0, 3, "minecraft:redstone_wire");
  comparator(t, 0, 0, 6, "east"); comparator(t, 1, 0, 5, "south"); comparator(t, 2, 0, 6, "east");
  t.set(1, 0, 4, "minecraft:redstone_wire");
  await wait(8);
  t.eq([dust(t, 3, 0, 2), a.readers], [0, 4], "empty");
  for (const [n, want] of [[1, 1], [1142, 1], [1143, 2], [8000, 8], [15999, 14], [16000, 15]]) {
    a.pull(W, 1e9); a.put(W, n);
    await wait(14);
    t.eq([dust(t, 3, 0, 2), dust(t, 1, 0, 3)], [want, 0], `${n} mB`);
  }
  b.put("minecraft:dirt", 128 * 64);
  await wait(8);
  t.eq([b.readers, dust(t, 1, 0, 4)], [7, 15], "two comparators with their back to the barrel, one looking away");
  t.set(2, 0, 2, "minecraft:air");
  await wait(4);
  t.eq([a.block.permutation.getState("mi:signal"), a.amount], [0, 16000], "no signal without a comparator, contents kept");
});

test("comparators read storage units, which still obey redstone", async (t) => {
  const u = t.put(1, 0, 2, "lv_storage_unit"), tr = t.put(1, 0, 6, "lv_mv_transformer");
  comparator(t, 2, 0, 2, "west"); t.set(3, 0, 2, "minecraft:redstone_wire");
  comparator(t, 2, 0, 6, "west"); t.set(3, 0, 6, "minecraft:redstone_wire");
  u.setOutput(1); u.eu = u.capacity() / 2; tr.eu = tr.capacity();
  await wait(8);
  t.eq([dust(t, 3, 0, 2), dust(t, 3, 0, 6)], [8, 0], "half full; Java gives transformers no comparator output");
  u.install("redstone", "modern_industrialization:redstone_control_module", 1);
  u.dirty = true;
  await wait(4);
  t.eq([u.redstone, u.running()], [1, false], "module: no signal, no output");
  t.set(0, 0, 2, "minecraft:lever", { open_bit: true });
  await wait(6);
  t.eq([u.power, u.running()], [15, true], "lever");
  t.set(0, 0, 2, "minecraft:redstone_wire"); t.set(0, 0, 1, "minecraft:redstone_wire"); t.set(0, 0, 0, "minecraft:redstone_block");
  await wait(6);
  t.eq(u.power, 0, "dust passing by");
  t.set(0, 0, 1, "minecraft:air"); t.set(0, 1, 2, "minecraft:air");
  t.set(0, 0, 2, "minecraft:powered_repeater", { "minecraft:cardinal_direction": "east" });
  await wait(6);
  t.eq(u.power, 0, "a repeater that leads away");
});

const card = (o) => { const s = stack("config_card"); if (o) s.setDynamicProperty("mi:config", JSON.stringify(o)); return s; };
test("a pipe is disguised, works on, and comes back", async (t) => {
  const a = t.put(0, 0, 2, "steel_tank"), b = t.put(4, 0, 2, "steel_tank");
  a.put(W, 9000);
  for (let x = 1; x < 4; x++) t.set(x, 0, 2, "fluid_pipe");
  t.set(2, 0, 6, "minecraft:oak_log", { pillar_axis: "x" });
  const p = t.player(2, 0, 4), c = p.getComponent("minecraft:inventory").container;
  await wait(3);
  c.setItem(0, card()); c.setItem(1, stack("minecraft:oak_log", 3)); c.setItem(2, stack("wrench")); c.setItem(3, stack("minecraft:stone", 2));
  p.selectedSlotIndex = 0;
  p.isSneaking = true;
  await click(p, t, [2, 0, 6], 2);
  const saved = JSON.parse(held(p).getDynamicProperty("mi:config"));
  t.eq([saved.k, saved.n, saved.s.pillar_axis], ["camo", "minecraft:oak_log", "x"], "card");
  p.isSneaking = false;
  await click(p, t, [2, 0, 2], 3);
  t.eq([t.block(2, 0, 2).typeId, t.block(2, 0, 2).permutation.getState("pillar_axis"), count(p, "minecraft:oak_log")], ["minecraft:oak_log", "x", 2], "log in the world");
  await click(p, t, [2, 0, 2], 3);
  t.eq(count(p, "minecraft:oak_log"), 2, "the same again costs nothing");
  const host = t.inst(2, 0, 2);
  t.inst(1, 0, 2).nodes[0].connect(4).m = 2; t.inst(3, 0, 2).nodes[0].connect(5);
  await wait(30);
  t.eq([host.live, host.nodes[0].net === t.inst(1, 0, 2).nodes[0].net, a.amount, b.amount], [true, true, 0, 9000], "fluid passes behind it");
  await wait(50);
  t.ok(host.live, "stays alive without a block tick");
  // another block: the old one comes back
  t.set(2, 0, 6, "minecraft:stone");
  p.isSneaking = true; await click(p, t, [2, 0, 6], 2); p.isSneaking = false;
  await click(p, t, [2, 0, 2], 3);
  t.eq([t.block(2, 0, 2).typeId, count(p, "minecraft:stone")], ["minecraft:stone", 1], "stone now");
  t.eq((t.drops(2, 0, 2)["minecraft:oak_log"] ?? 0) + count(p, "minecraft:oak_log"), 3, "log returned");
  // axe, hand and wrench do nothing; sneaking with the wrench uncovers
  p.selectedSlotIndex = 2;
  await click(p, t, [2, 0, 2], 3);
  t.eq(t.block(2, 0, 2).typeId, "minecraft:stone", "wrench alone");
  p.isSneaking = true; await click(p, t, [2, 0, 2], 3); p.isSneaking = false;
  t.eq([t.block(2, 0, 2).typeId, t.inst(2, 0, 2) === host, host.nodes[0].links], ["modern_industrialization:fluid_pipe", true, 48], "pipe again, still joined");
  t.eq((t.drops(2, 0, 2)["minecraft:stone"] ?? 0) + count(p, "minecraft:stone"), 2, "stone returned");
  await wait(2);
  t.eq(host.block.permutation.getState("mi:east"), true, "drawn with its arms");
});

test("disguised pipes: breaking, explosions, changes by the world", async (t) => {
  const cover = (x, z, n, s = {}) => { t.set(x, 0, z, "item_pipe"); const h = t.inst(x, 0, z); h.dress({ n, s }); return h; };
  const h = cover(1, 1, "minecraft:glass");
  h.add("lv_cable" in {} ? "" : "copper_cable"); h.add("fluid_pipe");
  t.eq([h.id, t.block(1, 0, 1).typeId, h.nodes.length], ["modern_industrialization:pipe_bundle", "minecraft:glass", 3], "pipes added behind glass");
  await wait(15);
  t.eq(t.dim.getEntities({ type: "modern_industrialization:pipe_bundle", location: h.pos, maxDistance: 1 }).length, 1, "drawn inside the glass");
  const p = t.player(1, 0, 3);
  await wait(2);
  p.breakBlock(t.at(1, 0, 1));
  await wait(25);
  p.stopBreakingBlock();
  const d = t.drops(1, 0, 1, 4);
  for (const k of ["item_pipe", "copper_cable", "fluid_pipe", "minecraft:glass"]) t.eq((d[k] ?? 0) + count(p, k), 1, k);
  t.eq([t.block(1, 0, 1).isAir, h.gone, t.dim.getEntities({ type: "modern_industrialization:pipe_bundle", location: h.pos, maxDistance: 1 }).length], [true, true, 0], "all gone");

  const dirt = cover(6, 1, "minecraft:grass_block");
  t.set(6, 0, 1, "minecraft:dirt");
  const taken = cover(6, 4, "minecraft:stone");
  t.set(6, 0, 4, "minecraft:air");
  const chest = cover(6, 7, "minecraft:stone");
  t.set(6, 0, 7, "minecraft:chest");
  const table = cover(9, 7, "minecraft:stone");
  t.set(9, 0, 7, "bronze_macerator");
  const own = cover(12, 7, "modern_industrialization:steel_block");
  await wait(45);
  t.eq(dirt.cover?.n, "minecraft:dirt", "grass died: the disguise is dirt now");
  t.eq([t.block(6, 0, 4).typeId, taken.live], ["modern_industrialization:item_pipe", true], "the block was carried off: the pipe shows again");
  t.eq([chest.gone, t.block(6, 0, 7).typeId, t.drops(6, 0, 7, 1.4).item_pipe], [true, "minecraft:chest", 1], "something else was put there");
  t.eq([table.gone, t.inst(9, 0, 7).d.k, t.drops(9, 0, 7, 1.4).item_pipe], [true, "steam", 1], "a machine was put there");
  t.eq([own.live, own.cover.n], [true, "modern_industrialization:steel_block"], "blocks of the mod work too");
  for (const e of t.dim.getEntities({ type: "minecraft:item", location: t.at(12, 0, 7), maxDistance: 9 })) e.remove();
  t.dim.createExplosion(t.at(12.5, 1.5, 7.5), 3, { breaksBlocks: true });
  await wait(5);
  t.eq([own.gone, t.drops(12, 0, 7, 8).item_pipe], [true, 1], "explosion");
  for (const x of [dirt]) { discard(x, undefined, false); x.block.setType("minecraft:air"); }
  t.eq([...covers.keys()].filter((k) => k.startsWith(`minecraft:overworld|${t.o.x + 6},`)).length, 0, "nothing left in the registry");
  t.eq(world.getDynamicPropertyIds().filter((k) => k.startsWith("mi:c:") && k.includes(`|${t.o.x + 6},`)).length, 0, "nor in the world");
});

const sword = (level, name) => { const s = new ItemStack("minecraft:diamond_sword"); if (level) s.getComponent("minecraft:enchantable").addEnchantment({ type: EnchantmentTypes.get("sharpness"), level }); if (name) s.nameTag = name; return s; };
const level = (s) => s?.getComponent("minecraft:enchantable")?.getEnchantment("sharpness")?.level;
test("barrels keep enchanted, renamed and other special items", async (t) => {
  const b = t.put(3, 0, 3, "steel_barrel"), p = t.player(3, 0, 5), inv = p.getComponent("minecraft:inventory").container;
  await wait(3);
  inv.setItem(0, sword(3)); inv.setItem(1, sword(3)); inv.setItem(2, sword(2)); inv.setItem(3, sword(0)); inv.setItem(4, sword(3, "Excalibur"));
  p.selectedSlotIndex = 0;
  p.isSneaking = true; await click(p, t, [3, 0, 3], 3); p.isSneaking = false;
  t.eq([b.amount, level(inv.getItem(0)), level(inv.getItem(2)), count(p, "minecraft:diamond_sword")], [2, undefined, 2, 3], "only the two that are equal go in");
  p.selectedSlotIndex = 2; await click(p, t, [3, 0, 3], 3);
  t.eq(b.amount, 2, "another level is refused");
  // the item form of the barrel carries it on
  p.selectedSlotIndex = 5; inv.setItem(5, stack("wrench"));
  p.isSneaking = true; await click(p, t, [3, 0, 3], 3); p.isSneaking = false;
  await wait(2);
  const box = t.dim.getEntities({ type: "minecraft:item", location: t.at(3.5, 0.5, 3.5), maxDistance: 3 }).map((e) => e.getComponent("minecraft:item").itemStack).concat(Array.from({ length: inv.size }, (_, i) => inv.getItem(i))).find((s) => s?.typeId.endsWith("steel_barrel"));
  const o = JSON.parse(box.getComponent("minecraft:block_dynamic_properties").get("s"));
  t.eq([o.f, o.a, o.k > 0], ["minecraft:diamond_sword", 2, true], "taken down");
  const c = t.put(9, 0, 3, "steel_barrel"); c.deserialize(o); c.changed();
  const got = c.itemHandler().get(0);
  t.eq([level(got), got.amount, c.putStack(sword(3), 1), c.putStack(sword(0), 1)], [3, 1, 1, 0], "the same swords come out, and only those go in");
  t.eq(c.pull(c.res, 3, false), 3, "emptied");
  t.eq([c.res, c.dataKey], ["", 0], "free again");
  // stackable items with a name, and things that are not plain by nature
  const named = stack("minecraft:dirt", 20); named.nameTag = "Soil";
  t.eq([c.putStack(named, 20), c.putStack(stack("minecraft:dirt", 5), 5), c.itemHandler().get(0).nameTag, c.itemHandler().get(0).amount], [20, 0, "Soil", 20], "renamed dirt");
  c.pull(c.res, 20, false);
  t.eq(c.putStack(stack("minecraft:undyed_shulker_box"), 1), 0, "no shulker boxes, as in Java");
  t.eq(c.putStack(stack("minecraft:potion"), 1), 1, "a water bottle is plain");
  t.eq(c.dataKey, 0, "and needs no store");
});

test("filters tell an enchanted sword from a plain one", async (t) => {
  t.set(1, 0, 1, "minecraft:chest"); t.set(3, 0, 1, "minecraft:chest"); t.set(2, 0, 2, "minecraft:chest"); t.set(2, 0, 1, "item_pipe");
  const h = t.inst(2, 0, 1), n = h.nodes[0];
  n.connect(4).m = 2; n.conns[4].w = false;
  Object.assign(n.connect(5), { f: [entryOf(sword(3), h)] });
  Object.assign(n.connect(3), { f: ["minecraft:diamond_sword", entryOf(stack("minecraft:dirt"), h)] });
  const src = t.box(1, 0, 1);
  const named = stack("minecraft:dirt", 3); named.nameTag = "Soil";
  [sword(0), sword(3), sword(2), named, stack("minecraft:dirt", 7)].forEach((s, i) => src.setItem(i, s));
  await wait(130);
  const list = (x, z) => { const l = [], c = t.box(x, 0, z); for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s) l.push(`${s.typeId.slice(10)}${level(s) ?? ""}${s.nameTag ?? ""}x${s.amount}`); } return l.sort(); };
  t.eq(list(3, 1), ["diamond_sword3x1"], "enchanted only");
  t.eq(list(2, 2), ["diamond_swordx1", "dirtx7"], "plain only");
  t.eq(list(1, 1), ["diamond_sword2x1", "dirtSoilx3"], "the rest stays");
  const again = JSON.parse(JSON.stringify(n.save()));
  const m = new n.constructor(h, "item_pipe"); m.load(again);
  t.eq(m.conns[5].f, n.conns[5].f, "saved with the pipe");
});

test("replicator: exact copies, but no filled containers", async (t) => {
  const r = t.put(1, 0, 1, "replicator"), c = t.box(1, 0, 1);
  const run = async (s) => { c.setItem(0, s); c.setItem(1, undefined); r.scan(); r.fluids[0].f = "modern_industrialization:uu_matter"; r.fluids[0].a = 1000; r.fluidChanged?.(); await wait(30); return c.getItem(1); };
  t.eq(level(await run(sword(3))), 3, "enchantment copied");
  t.set(4, 0, 1, "minecraft:undyed_shulker_box");
  const empty = t.block(4, 0, 1).getItemStack(1, true);
  t.eq((await run(empty))?.typeId, "minecraft:undyed_shulker_box", "empty box");
  t.box(4, 0, 1).setItem(0, stack("minecraft:diamond"));
  t.eq((await run(t.block(4, 0, 1).getItemStack(1, true)))?.typeId, undefined, "filled box");
});

test("marks on pipes: arrows show the direction, colour the fluid", async (t) => {
  t.put(1, 0, 1, "steel_tank").put("modern_industrialization:diesel", 9000); t.put(3, 0, 1, "steel_tank"); t.set(2, 0, 1, "fluid_pipe");
  const h = t.inst(2, 0, 1), n = h.nodes[0], eye = t.at(2, 5, 1);
  n.connect(4).m = 2; n.connect(5).m = 1;
  await wait(5);
  const far = marksOf(h, eye, false), tool = marksOf(h, eye, true);
  t.eq(far.map((x) => x[0]), ["pipe_arrow", "pipe_arrow", "pipe_arrow"], "one arrow at the exit, two at the end that does both");
  t.eq(far.map((x) => x[3].x), [1, 1, -1], "directions along the pipe");
  t.near(far[0][1].x, t.o.x + 2 + 3.5 / 16, 1e-3, "on the arm");
  t.ok(far[0][2].red !== 1 && tool.length === 4 && tool[0][0] === "pipe_fluid", "diesel colour, and the fluid ring with a tool");
  h.dress({ n: "minecraft:stone", s: {} });
  t.eq([marksOf(h, eye, false).length, marksOf(h, eye, true).length], [0, 1], "a hidden pipe is only marked for tools");
  t.near(marksOf(h, eye, true)[0][1].y, t.o.y + 1.06, 1e-3, "in front of the block, on the side of the player");
  const p = t.player(2, 0, 4);
  await wait(3);
  t.ok(hostsNear(p, false).includes(h), "found near a player");
  await wait(25);                                         // the loop draws them; an error would reach the log
});

test("recipe search in other languages", async (t) => {
  const NS = "modern_industrialization:";
  t.ok(search("Lingote de Plutônio").includes(NS + "plutonium_ingot"), "Portuguese");
  t.ok(search("po plutonio").includes(NS + "plutonium_tiny_dust"), "without accents, words in any order");
  t.ok(search("Плутони").some((x) => x.includes("plutonium")), "Russian");
  t.ok(search("steel plate").includes(NS + "steel_plate"), "English");
  t.eq(search("zzqq").length, 0, "nothing");
});

test("a storage block that was taken away leaves nothing behind for the next one", async (t) => {
  for (const [i, id] of ["steel_barrel", "steel_tank", "lv_storage_unit"].entries()) {
    const a = t.put(1 + 2 * i, 0, 2, id);
    if (a.putStack) a.put("minecraft:dirt", 500); else if (a.fluidHandler?.()) a.put("minecraft:water", 5000); else { a.eu = 500; a.dirty = true; }
    await wait(2);
    t.eq(lookup(a.dim.id, a.x, a.y, a.z) === a, true, id + " is known by its place");
    a.block.setType("minecraft:air");
    await wait(2);
    t.eq([a.gone, lookup(a.dim.id, a.x, a.y, a.z)], [true, undefined], id + " is forgotten");
    const b = t.put(1 + 2 * i, 0, 2, id);
    t.eq([b !== a, b.amount ?? b.eu], [true, 0], "a new " + id + " is empty");
  }
});
