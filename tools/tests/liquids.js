import { BlockTypes, ItemStack, system } from "@minecraft/server";
import { test, wait, stack, held, count } from "./kit.js";
import { FLUIDS } from "../data/fluids.js";
import { LIQUIDS } from "../data/liquids.js";
import { liquidAt } from "../player/liquids.js";

const NS = "modern_industrialization:", OIL = NS + "crude_oil", DIESEL = NS + "diesel";
const depth = (t, x, y, z) => { const b = t.block(x, y, z); return liquidAt(b) ? b.permutation.getState("mi:depth") : b.isAir ? "-" : b.typeId.split(":")[1]; };
const flow = (t, x, y, z) => t.block(x, y, z).permutation.getState("mi:flow");
const row = (t, y, z, x0, x1) => { const r = []; for (let x = x0; x <= x1; x++) r.push(depth(t, x, y, z)); return r.join(" "); };
const walls = (t, x0, x1, z0, z1, h = 1) => { for (let y = 0; y < h; y++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (x === x0 || x === x1 || z === z0 || z === z1) t.set(x, y, z, "minecraft:stone"); };
const until = async (f, max = 300) => { for (let i = 0; i < max; i++) { if (f()) return i; await wait(1); } return max; };

test("a trench: seven blocks far, thinner and thinner, and dry again", async (t) => {
  walls(t, 0, 11, 2, 4);
  t.set(1, 0, 3, DIESEL);
  await wait(60);
  t.eq(row(t, 0, 3, 1, 10), "0 1 2 3 4 5 6 7 - -", "depths");
  t.eq([1, 2, 5, 8].map((x) => flow(t, x, 0, 3)), [0, 4, 4, 4], "runs east");
  t.set(1, 0, 3, "minecraft:air");
  await wait(120);
  t.eq(row(t, 0, 3, 1, 10), "- - - - - - - - - -", "dried up");
});

test("open ground: a diamond around the source", async (t) => {
  t.set(6, 1, 6, "minecraft:stone"); t.set(6, 1, 6, "minecraft:air");
  walls(t, 1, 11, 1, 11);
  t.set(6, 0, 6, DIESEL);
  await wait(80);
  t.eq([depth(t, 6, 0, 6), depth(t, 8, 0, 6), depth(t, 8, 0, 8), depth(t, 9, 0, 8), depth(t, 9, 0, 9), depth(t, 10, 0, 10)], [0, 2, 4, 5, 6, "-"], "distance = depth");
  t.eq([flow(t, 6, 0, 8), flow(t, 4, 0, 6), flow(t, 6, 0, 4), flow(t, 8, 0, 6)], [1, 2, 3, 4], "away from the source");
});

test("it looks for the hole and falls", async (t) => {
  walls(t, 1, 11, 1, 11);
  t.set(9, -1, 6, "minecraft:air");
  t.set(9, -2, 6, "minecraft:stone");
  t.set(6, 0, 6, DIESEL);
  await wait(80);
  t.eq([depth(t, 7, 0, 6), depth(t, 5, 0, 6), depth(t, 6, 0, 5), depth(t, 9, -1, 6)], [1, "-", "-", 8], "only towards the hole");
});

test("a source in the air: a column, a puddle, and nothing left without it", async (t) => {
  walls(t, 3, 9, 3, 9, 1);
  t.set(6, 5, 6, NS + "ethanol");
  t.set(5, 5, 6, "minecraft:stone"); t.set(7, 5, 6, "minecraft:stone"); t.set(6, 5, 5, "minecraft:stone"); t.set(6, 5, 7, "minecraft:stone");
  await wait(80);
  t.eq([5, 4, 3, 2, 1, 0].map((y) => depth(t, 6, y, 6)), [0, 8, 8, 8, 8, 8], "column");
  t.eq([depth(t, 7, 0, 6), depth(t, 7, 2, 6), depth(t, 8, 0, 8)], [1, "-", 4], "puddle");
  t.set(6, 5, 6, "minecraft:air");
  await wait(100);
  let left = 0;
  for (let y = 0; y < 6; y++) for (let x = 3; x < 10; x++) for (let z = 3; z < 10; z++) if (liquidAt(t.block(x, y, z))) left++;
  t.eq(left, 0, "blocks left");
});

test("two sources make no third, stacked sources are covered", async (t) => {
  walls(t, 1, 5, 2, 4, 2);
  t.set(2, 0, 3, DIESEL); t.set(4, 0, 3, DIESEL);
  await wait(30);
  t.eq(row(t, 0, 3, 2, 4), "0 1 0", "not endless");
  t.set(2, 1, 3, DIESEL);
  await wait(30);
  t.eq([depth(t, 2, 0, 3), depth(t, 2, 1, 3)], [9, 0], "covered");
});

test("oils crawl, spirits run", async (t) => {
  walls(t, 0, 9, 2, 4); walls(t, 0, 9, 6, 8);
  t.set(1, 0, 3, OIL); t.set(1, 0, 7, NS + "ethanol");
  const s = system.currentTick;
  await until(() => depth(t, 5, 0, 7) === 4);
  const fast = system.currentTick - s;
  await until(() => depth(t, 5, 0, 3) === 4);
  const slow = system.currentTick - s;
  t.near(fast, 12, 4, "ethanol, 4 blocks");
  t.near(slow, 80, 6, "oil, 4 blocks");
});

test("plants give way and drop, walls, doors, water and other liquids stop it", async (t) => {
  walls(t, 0, 8, 2, 4); walls(t, 0, 8, 6, 8);
  t.set(3, 0, 3, "minecraft:torch"); t.set(2, 0, 3, "minecraft:lever"); t.dim.runCommand(`setblock ${t.o.x + 5} ${t.o.y} ${t.o.z + 3} wooden_door`);
  t.set(1, 0, 3, DIESEL);
  t.set(4, 0, 7, "minecraft:water"); t.set(5, 0, 7, "minecraft:stone"); t.set(3, 0, 7, "minecraft:stone");
  t.set(1, 0, 7, DIESEL);
  await wait(10);
  t.set(3, 0, 7, "minecraft:air");
  await wait(60);
  t.eq(depth(t, 3, 0, 3), 2, "over the torch");
  t.eq([t.drops(3, 0, 3)["minecraft:torch"], t.drops(3, 0, 3)["minecraft:lever"]], [1, 1], "dropped");
  t.eq([depth(t, 5, 0, 3), depth(t, 6, 0, 3)], ["wooden_door", "-"], "door");
  t.eq(depth(t, 4, 0, 7), "water", "water source stays");
  t.eq(depth(t, 1, 0, 7), 0, "and so does the diesel");
});

test("water does not wash it away", async (t) => {
  walls(t, 0, 6, 2, 4);
  t.set(1, 0, 3, DIESEL);
  t.set(4, 0, 3, "minecraft:stone");
  await wait(30);
  t.set(4, 0, 3, "minecraft:water");
  await wait(60);
  t.eq(row(t, 0, 3, 1, 4), "0 1 2 water", "side by side");
  t.set(5, 1, 3, "minecraft:air");
});

test("no block of the mod is washed away", async (t) => {
  t.eq(BlockTypes.getAll().filter((b) => b.id.startsWith(NS) && !LIQUIDS[b.id]).filter((b) => { const x = t.set(6, 4, 6, b.id); return !x.isLiquidBlocking("Water") || x.canBeDestroyedByLiquidSpread("Water"); }).map((b) => b.id), [], "every block stops liquids");
  t.set(6, 4, 6, "minecraft:air");
  walls(t, 0, 8, 2, 4);
  t.set(3, 0, 3, "fluid_pipe");
  t.set(1, 0, 3, DIESEL);
  await wait(50);
  t.eq(row(t, 0, 3, 1, 4), "0 1 fluid_pipe -", "stops at the pipe");
});

test("pouring and scooping with a bucket", async (t) => {
  walls(t, 1, 5, 1, 5);
  const p = t.player(3, 0, 8);
  p.setItem(stack("diesel_bucket"), 0, true);
  await wait(5);
  p.useItemInSlotOnBlock(0, t.at(3, -1, 3), "Up", { x: 0.5, y: 1, z: 0.5 });
  await wait(8);
  t.eq([depth(t, 3, 0, 3), held(p)?.typeId], [0, "minecraft:bucket"], "poured, empty bucket back");
  await wait(20);
  t.eq(depth(t, 2, 0, 3), 1, "spreads");
  p.setItem(new ItemStack("minecraft:bucket", 3), 0, true);
  await wait(3);
  p.useItemInSlotOnBlock(0, t.at(2, 0, 3), "Up", { x: 0.5, y: 0.5, z: 0.5 });
  await wait(5);
  t.eq(count(p, "diesel_bucket"), 0, "running liquid is no bucketful");
  await wait(8);
  p.useItemInSlotOnBlock(0, t.at(3, 0, 3), "Up", { x: 0.5, y: 0.5, z: 0.5 });
  await wait(5);
  t.eq([count(p, "diesel_bucket"), count(p, "minecraft:bucket")], [1, 2], "one bucket filled");
  await wait(60);
  t.eq([depth(t, 3, 0, 3), depth(t, 2, 0, 3)], ["-", "-"], "all gone");
});

test("creative keeps the bucket; a block can be put into the liquid", async (t) => {
  walls(t, 1, 5, 1, 5);
  const p = t.player(3, 0, 8, "Creative");
  p.setItem(stack("crude_oil_bucket"), 0, true);
  await wait(5);
  p.useItemInSlotOnBlock(0, t.at(3, -1, 3), "Up", { x: 0.5, y: 1, z: 0.5 });
  await wait(8);
  t.eq([depth(t, 3, 0, 3), held(p)?.typeId], [0, NS + "crude_oil_bucket"], "poured");
  p.setItem(new ItemStack("minecraft:dirt", 4), 0, true);
  await wait(7);
  p.useItemInSlotOnBlock(0, t.at(3, 0, 3), "Up", { x: 0.5, y: 0.5, z: 0.5 });
  await wait(5);
  t.eq(depth(t, 3, 0, 3), "dirt", "replaced");
});

test("a bucket still fills machines instead of being poured beside them", async (t) => {
  const p = t.player(3, 0, 8);
  t.set(3, 0, 3, "bronze_tank");
  const tank = t.inst(3, 0, 3);
  p.setItem(stack("diesel_bucket"), 0, true);
  await wait(7);
  p.useItemInSlotOnBlock(0, t.at(3, 0, 3), "South", { x: 0.5, y: 0.5, z: 1 });
  await wait(5);
  t.eq([tank.res, tank.amount, held(p)?.typeId, depth(t, 3, 0, 4)], [DIESEL, 1000, "minecraft:bucket", "-"], "in the tank");
});

test("every liquid has a block, no gas has one, explosions leave sources", async (t) => {
  const own = Object.entries(FLUIDS).filter(([id]) => id.startsWith(NS));
  t.eq(own.filter(([id, v]) => !v.g !== !!LIQUIDS[id]).map(([id]) => id), [], "liquid or gas");
  t.eq(Object.keys(LIQUIDS).length, 54, "liquids");
  let i = 0;
  for (const id of Object.keys(LIQUIDS)) { const b = t.set(3, 4, 3, id); if (!liquidAt(b)?.source) throw new Error(id); i++; }
  t.set(3, 4, 3, "minecraft:air");
  walls(t, 1, 5, 1, 5);
  t.set(3, 0, 3, DIESEL);
  await wait(20);
  t.dim.createExplosion(t.at(3, 1, 3), 2, { breaksBlocks: true });
  await wait(5);
  t.eq(depth(t, 3, 0, 3), 0, "still there");
});

test("it sinks through water, and the water comes back", async (t) => {
  walls(t, 1, 5, 1, 5, 3);
  for (let y = 0; y < 2; y++) for (let x = 2; x < 5; x++) for (let z = 2; z < 5; z++) t.set(x, y, z, "minecraft:water");
  t.set(3, 2, 3, DIESEL);
  await wait(60);
  t.eq([depth(t, 3, 1, 3), depth(t, 3, 0, 3), depth(t, 2, 0, 3), depth(t, 2, 0, 2)], [8, 8, 8, "water"], "a column to the ground");
  t.set(3, 2, 3, "minecraft:air");
  await wait(120);
  t.eq([depth(t, 3, 1, 3), depth(t, 3, 0, 3)].map((x) => /water/.test(x)), [true, true], "water again");
});

test("a pool in a corridor of forty sources settles", async (t) => {
  walls(t, 0, 11, 0, 11, 2);
  for (let x = 1; x < 11; x++) for (let z = 1; z < 5; z++) t.set(x, 0, z, OIL);
  await wait(170);
  const map = () => { let s = ""; for (let x = 1; x < 11; x++) for (let z = 1; z < 11; z++) s += depth(t, x, 0, z); return s; };
  const a = map();
  t.eq([depth(t, 5, 0, 4), depth(t, 5, 0, 5), depth(t, 5, 0, 10)], [0, 1, 6], "from the edge of the pool");
  await wait(40);
  t.eq(map(), a, "still");
});
