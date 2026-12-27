// Run twice on one world, together with Project Energistics: wires and tunnels after a restart of the server.
import { world } from "@minecraft/server";
import { test, wait, stack } from "./kit.js";
import { TUNNEL } from "../data/ae2.js";

const NS = "modern_industrialization:", AE = "applied_energistics_2:";
let round;
const second = () => (round ??= world.getDynamicProperty("test:second") === true);

test("wires and tunnels survive a restart", async (t) => {
  const type = (x) => t.block(x, 0, 1).typeId;
  if (!second()) {
    t.set(1, 0, 1, NS + "blue_me_wire"); t.set(3, 0, 1, NS + "me_wire"); t.set(5, 0, 1, TUNNEL); t.set(7, 0, 1, NS + "steel_tank"); t.set(8, 0, 1, AE + "fluix_glass_cable"); await wait(15);
    const h = t.inst(3, 0, 1); h.add("item_pipe"); h.add("tin_cable");
    const k = t.inst(5, 0, 1); k.f = 99; k.end = true; k.held = 12345; k.dirty = true;
    t.inst(7, 0, 1).put("minecraft:water", 7777, false);
    await wait(80);
    t.ok(t.inst(7, 0, 1).link, "shared");
    world.setDynamicProperty("test:second", true);
  } else {
    await wait(20);
    t.eq([type(1), type(3), type(5)], [AE + "blue_glass_cable", AE + "fluix_glass_cable", TUNNEL], "blocks");
    t.eq(t.inst(1, 0, 1).nodes.map((n) => n.type), ["blue_me_wire"], "wire");
    t.eq(t.inst(3, 0, 1).nodes.map((n) => n.type), ["me_wire", "tin_cable", "item_pipe"], "wire with pipes");
    t.eq(t.dim.getEntities({ type: NS + "pipe_bundle", location: t.at(3.5, 0, 1.5), maxDistance: 0.6 }).length, 1, "drawn once");
    t.eq(t.inst(5, 0, 1).serialize(), { f: 99, o: 1, e: 12345 }, "tunnel");
    await wait(30);
    t.eq([t.inst(7, 0, 1).amount, t.inst(7, 0, 1).res], [7777, "minecraft:water"], "tank");
    t.dim.getBlock(t.at(3, 0, 1)).setType("minecraft:air"); await wait(45);
    const d = t.drops(3, 0, 1);
    t.eq([d.me_wire, d.item_pipe, d.tin_cable], [1, 1, 1], "drops");
  }
  void stack;
});
