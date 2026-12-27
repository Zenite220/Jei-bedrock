// Run twice on one world, together with Project Energistics: wires and tunnels after a restart of the server.
import { system, world } from "@minecraft/server";
import { test, wait, stack } from "./kit.js";
import { expectBus } from "../compat/ae2.js";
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
});

const part = (t, x, y, z, face, name, cfg = {}) => { expectBus(AE + name, t.block(x, y, z)); system.sendScriptEvent("mitest:part", JSON.stringify([t.dim.id, ...Object.values(t.at(x, y, z)), face, name, cfg])); };
const inside = (c, id) => { let n = 0; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s?.typeId === id) n += s.amount; } return n; };
test("what lies beside buses survives a restart", async (t) => {
  // machine <- import bus; barrel <- storage bus; pipe <- interface
  if (!second()) {
    const m = t.put(0, 0, 1, "electric_macerator"), b = t.put(4, 0, 1, "steel_barrel"); t.set(1, 0, 1, NS + "me_wire"); t.set(3, 0, 1, NS + "me_wire"); t.set(1, 1, 1, NS + "item_pipe");
    b.putStack(stack("minecraft:cobblestone"), 3000, true); await wait(15);
    part(t, 1, 0, 1, "west", "import_bus"); part(t, 3, 0, 1, "east", "storage_bus"); part(t, 1, 0, 1, "up", "export_bus"); await wait(45);
    m.cont.setItem(0, stack("minecraft:raw_iron", 33)); const p = t.inst(1, 1, 1); p.nodes[0].connect(0).m = 2; p.connectionsChanged(); await wait(45);
    t.ok(m.vault && b.open && p.open && p.box, "all there"); p.box.setItem(4, stack("minecraft:stick", 9)); t.box(4, 0, 1).addItem(stack("minecraft:cobblestone", 50)); await wait(20); m.scan(); b.count();
    t.eq([m.counts[0], b.amount], [33, 3050], "amounts");
  } else {
    await wait(60);
    const m = t.inst(0, 0, 1), b = t.inst(4, 0, 1), p = t.inst(1, 1, 1); m.scan(); b.count();
    t.eq([!!m.vault, m.counts[0], inside(t.box(0, 0, 1), "minecraft:raw_iron")], [true, 33, 0], "machine");
    t.eq([b.open, b.amount, b.shown === inside(t.box(4, 0, 1), "minecraft:cobblestone")], [true, 3050, true], "barrel");
    t.eq([p.open, p.nodes[0].type, inside(p.box, "minecraft:stick")], [true, "item_pipe", 9], "pipe");
  }
});
