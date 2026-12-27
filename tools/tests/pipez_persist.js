// Run twice on one world, together with Pipez: machines beside its pipes after a restart of the server.
import { world } from "@minecraft/server";
import { test, wait, stack } from "./kit.js";
import { CRATE } from "../compat/pipez.js";

const NS = "modern_industrialization:", PZ = "pipez:", RAW = "minecraft:raw_iron";
let round;
const second = () => (round ??= world.getDynamicProperty("test:second") === true);
const inBox = (c, id) => { let n = 0; for (let i = 0; i < c.size; i++) { const s = c.getItem(i); if (s?.typeId === id) n += s.amount; } return n; };
const arm = (t, x, side, v) => { const b = t.block(x, 0, 1); if (v !== undefined) b.setPermutation(b.permutation.withState(PZ + side, v)); return b.permutation.getState(PZ + side); };

test("machines, barrels and generators beside its pipes survive a restart", async (t) => {
  if (!second()) {
    const m = t.put(2, 0, 1, "electric_macerator"), s = t.put(8, 0, 1, "lv_storage_unit"); t.put(5, 0, 1, "steel_barrel").putStack(stack("minecraft:dirt"), 2000, true); s.eu = 5000; s.setOutput(5);
    t.set(1, 0, 1, PZ + "item_pipe"); t.set(3, 0, 1, PZ + "item_pipe"); t.set(9, 0, 1, PZ + "energy_pipe"); t.set(6, 0, 1, PZ + "item_pipe"); t.set(4, 0, 1, "minecraft:chest"); m.cont.setItem(0, stack(RAW, 30)); m.setSlot(1, NS + "iron_dust", 7);
    const p = t.player(4, 0, 4); await wait(5); p.runCommand("scriptevent pipez:scan"); await wait(60); p.runCommand("scriptevent pipez:scan"); await wait(5);
    t.ok(m.boxed && m.crate, "crate"); t.eq([arm(t, 3, "w"), arm(t, 9, "w")], [1, 1], "joined"); arm(t, 3, "e", 3); arm(t, 3, "w", 2); arm(t, 9, "w", 2); p.runCommand("scriptevent pipez:scan"); await wait(60);
    m.scan(); t.eq([m.counts[0], m.counts[1]], [30, 7], "contents");
    world.setDynamicProperty("test:second", true);
  } else {
    await wait(130);
    const m = t.inst(2, 0, 1), b = t.inst(5, 0, 1); m.scan(); b.count();
    t.eq([m.boxed, m.id, m.counts[0], m.counts[1], t.dim.getEntities({ type: CRATE }).length], [true, NS + "electric_macerator", 30, 7, 1], "machine");
    t.eq([arm(t, 3, "w"), arm(t, 9, "w")], [2, 2], "the pipes still take out");
    t.eq([b.open, b.amount], [true, 2000], "barrel");
    arm(t, 3, "e", 1); for (let i = 0; i < 60 && inBox(t.box(4, 0, 1), NS + "iron_dust") < 7; i++) await wait(5);
    t.eq([inBox(t.box(4, 0, 1), NS + "iron_dust"), inBox(t.box(4, 0, 1), RAW)], [7, 0], "and go on");
  }
});
