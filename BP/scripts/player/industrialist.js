// The industrialist: a jobless villager next to a forge hammer takes up the profession. Bedrock has no custom villager
// professions, so the villager is replaced by an entity with the same looks, behaviour and trade offers.
import { NS } from "../core/util.js";

const REACH = 12, HOME = "mi:hammer";
export const TRADER = NS + "industrialist";
/** Block tick of the forge hammer, every five seconds. */
export function hireAt(block) {
  const { dimension: dim } = block, here = `${block.x},${block.y},${block.z}`, at = block.center();
  const jobless = dim.getEntities({ type: "minecraft:villager_v2", location: at, maxDistance: REACH }).filter((v) => {
    if (v.getComponent("minecraft:is_baby")) return false;
    return (v.getComponent("minecraft:variant")?.value ?? 0) === 0;
  });
  if (!jobless.length) return undefined;
  if (dim.getEntities({ type: TRADER, location: at, maxDistance: 48 }).some((e) => e.getDynamicProperty(HOME) === here)) return undefined;     // one job per hammer
  const v = jobless[0], e = dim.spawnEntity(TRADER, v.location);
  e.setRotation(v.getRotation());
  if (v.nameTag) e.nameTag = v.nameTag;
  e.setDynamicProperty(HOME, here);
  v.remove();
  dim.playSound("block.smithing_table.use", at);
  dim.spawnParticle("minecraft:villager_happy", { ...e.location, y: e.location.y + 2 });
  return e;
}
