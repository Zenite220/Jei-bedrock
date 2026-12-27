// The add-ons this port knows: which are in the world, and what they add to the recipes.
import { ItemTypes } from "@minecraft/server";
import * as MEKANISM from "../data/mekanism.js";
import * as PNEUMATIC from "../data/pneumatic.js";
import * as AE2 from "../data/ae2.js";
import { RECIPES } from "../data/recipes.js";
import { HAMMER_RECIPES } from "../data/gear.js";
import { CRAFT } from "../data/book.js";

export const here = { mekanism: false, pneumatic: false, ae2: false, pipez: false };
let asked = false;
/** Adds the recipes and lets the ingots, dusts... of the other add-ons stand in for the mod's own wherever Java takes a common tag. */
export function joinRecipes() {
  if (asked) return;
  try {
    here.mekanism = !!ItemTypes.get("mekanism:osmium_ingot");
    here.pneumatic = !!ItemTypes.get("pneumaticcraft:ingot_iron_compressed");
    here.ae2 = !!ItemTypes.get("applied_energistics_2:fluix_crystal");
    here.pipez = !!ItemTypes.get("pipez:wrench");
  } catch { return; }                                      // too early to ask
  asked = true;
  if (here.mekanism) join(MEKANISM);
  if (here.pneumatic) join(PNEUMATIC);
  if (here.ae2) join(AE2);
  if (here.ae2 && ItemTypes.get("modern_industrialization:pack_for_ae2")) for (const [type, rows] of Object.entries(AE2.CRAFTS_PACK)) CRAFT[type].push(...rows);
}
function join({ ALIKE, INPUTS, HAMMER, CRAFT_INPUTS, EXTRA, CRAFTS = {} }) {
  const more = (l, k, tag) => { l[k] = [...new Set([l[k], ALIKE[tag]].flat())]; };
  for (const [type, rows] of Object.entries(INPUTS)) {
    const byId = new Map(RECIPES[type].map((r) => [r[0], r]));
    for (const [id, i, tag] of rows) more(byId.get(id)[3][i], 0, tag);
  }
  const hammer = new Map(HAMMER_RECIPES.map((r) => [r[0], r]));
  for (const [id, tag] of HAMMER) more(hammer.get(id), 1, tag);
  for (const [type, rows] of Object.entries(CRAFT_INPUTS)) {
    const byId = new Map(CRAFT[type].map((r) => [r[0], r]));
    for (const [id, i, tag] of rows) more(byId.get(id)[1][i], 0, tag);
  }
  for (const [type, rows] of Object.entries(EXTRA)) RECIPES[type].push(...rows);
  for (const [type, rows] of Object.entries(CRAFTS)) CRAFT[type].push(...rows);
}
