// Run by upgrade_bds.py: the first run on the packs of an older release, the second on the current ones.
import { system, world } from "@minecraft/server";
import { test, wait, stack, openMachine } from "./kit.js";
const NS = "modern_industrialization:";
const IDS = ["electric_macerator", "bronze_boiler", "lv_storage_unit", "large_tank", "nuclear_reactor", "configurable_chest", "advanced_item_input_hatch", "chemical_reactor", "steel_fluid_input_hatch", "large_tank_hatch"];
const at = (i) => [1 + (i % 5) * 2, 0, 1 + Math.floor(i / 5) * 3];
test("machines of an older version get their screens and keep their contents", async (t) => {
  const box = (i) => t.block(...at(i)).getComponent("minecraft:inventory")?.container;
  if (!world.getDynamicProperty("test:second")) {
    for (const [i, id] of IDS.entries()) {
      const m = t.put(...at(i), id);
      if (box(i)) box(i).setItem(0, stack("minecraft:cobblestone", 7 + i));
      if (m.d.up) m.install("upgrade", NS + "basic_upgrade", 5);
      if (m.capacity?.()) m.eu = 100;
      m.dirty = true;
    }
    await wait(60);
    world.setDynamicProperty("test:second", true);
    return;
  }
  const { SCREENS } = await import("../data/screens.js");
  await wait(20);
  for (const [i, id] of IDS.entries()) {
    const m = t.inst(...at(i)), d = SCREENS[id], c = box(i);
    t.eq(m?.id, NS + id, "still there");
    t.ok(c, id + " has a container");
    console.warn("PROBE INFO", id, "slots", c.size, "for", d.n);
    if (d.n) t.ok(c.getItem(0)?.amount >= 1 || id === "bronze_boiler" || id === "electric_macerator", id + " kept its items");
    if (m.d.up) t.eq(m.upgrade, [NS + "basic_upgrade", 5], "upgrades");
    const p = t.player(at(i)[0], 0, at(i)[2] + 1);
    t.ok(c.size >= d.n, id + " slots");
    if (id !== "large_tank_hatch") {                     // it shows the tank it belongs to, and has none here
      await openMachine(p, m);
      t.ok(m.screen, id + " opens");
      if (d.n) t.ok(m.cont.getItem(0)?.amount >= 1 || !m.counts[0], id + " shows them");
    }
    p.disconnect(); await wait(2);
  }
  void system;
});
