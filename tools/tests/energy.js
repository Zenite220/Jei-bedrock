// The shared energy of Bedrock add-ons, BE, with stand-ins for blocks of other add-ons: an armor stand with the same scoreboards and tags.
import { world } from "@minecraft/server";
import { test, wait } from "./kit.js";
import { BE, NS } from "../core/util.js";
import { storeOf } from "../compat/energy.js";

const score = (n) => world.scoreboard.getObjective(n) ?? world.scoreboard.addObjective(n, n);
/** A block of "another add-on" with an entity in it that keeps energy. */
function other(t, x, z, be, cap, ...tags) {
  t.set(x, 0, z, NS + "steel_block");
  const e = t.dim.spawnEntity("minecraft:armor_stand", t.at(x + 0.5, 0, z + 0.5));
  for (const n of tags) e.addTag(n);
  score("be").setScore(e, be); score("beCap").setScore(e, cap);
  return e;
}
const be = (e) => score("be").getScore(e);

test("stores: what gives and what takes", async (t) => {
  const e = other(t, 1, 1, 0, 1000), b = t.block(1, 0, 1), io = () => { const s = storeOf(e, b, 5); return [s.ext, s.ins]; };
  t.eq(io(), [false, true], "a machine takes");
  e.addTag("if:generator"); t.eq(io(), [true, false], "a generator gives"); e.removeTag("if:generator");
  e.addTag("pipez:out"); t.eq(io(), [true, false], "so does an output"); e.removeTag("pipez:out");
  e.addTag("if:both"); t.eq(io(), [false, true], "a battery only takes"); e.removeTag("if:both");
  const s = storeOf(e, b, 5);
  t.eq([s.receive(30, true), be(e), s.receive(30, false), be(e), s.receive(1e6, false), be(e), s.receive(5, false)], [30, 0, 30, 30 * BE, 70, 1000, 0], "fills up to its limit");
  t.eq(storeOf(t.dim.spawnEntity("minecraft:armor_stand", t.at(3.5, 0, 3.5)), b, 5), undefined, "others keep no energy");
});
test("a generator of another add-on runs a machine, with and without a cable", async (t) => {
  const g = other(t, 1, 1, 6400, 6400, "if:generator"), h = other(t, 1, 5, 3200, 6400, "pipez:out");
  const m = t.put(2, 0, 1, "electric_macerator"), a = t.put(4, 0, 5, "lv_storage_unit");
  m.eu = a.eu = 0;
  t.set(2, 0, 5, "copper_cable"); t.set(3, 0, 5, "copper_cable");
  await wait(3);
  const n = t.inst(2, 0, 5).nodes[0], o = t.inst(3, 0, 5).nodes[0];
  n.connect(4); o.connect(5); n.net.ends = null;
  await wait(60);
  t.eq(m.eu * BE + be(g), 6400, "the machine beside it"); t.ok(m.eu > 0, "works");
  t.eq((a.eu + n.net.amount) * BE + be(h), 3200, "through the cable"); t.ok(a.eu > 0, "arrives");
});
test("machines of another add-on are filled", async (t) => {
  const e = other(t, 3, 1, 0, 5000), u = t.put(2, 0, 1, "creative_storage_unit");
  await wait(40);
  t.ok(u.isValid !== false, "unit");
  t.eq(be(e), 5000, "by the creative unit");
});
