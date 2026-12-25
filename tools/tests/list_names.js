// Not a test: prints the text key of every vanilla item the recipes know. `python3 tools/tests/save_names.py` then stores their Portuguese
// names in data/texts/vanilla_pt_BR.json for the recipe search, because scripts cannot read translations.
import { ItemStack } from "@minecraft/server";
import { test, wait } from "./kit.js";
import { search } from "../ui/guide.js";
test("list names", async (t) => {
  await wait(1);
  const l = search("minecraft").filter((i) => i.startsWith("minecraft:")).map((i) => { try { return `${i.slice(10)}=${new ItemStack(i).localizationKey}`; } catch { return ""; } }).filter(Boolean);
  for (let i = 0; i < l.length; i += 12) console.warn(`NAMES ${l.slice(i, i + 12).join(" ")};`);
  t.ok(l.length > 300, "names");
});
