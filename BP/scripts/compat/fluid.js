// The liquid of a tank where other add-ons can reach it. Those that move liquids agree, as for energy, on scoreboards of the entity in a block:
//   fluid_0 * 10^fluidExp_0 / fluidCap_0 * 10^fluidCapExp_0   mB, and the tag fluid0Type:<name>, on blocks with the tag dorios:fluid
// The entity is the one that draws the contents. The port of Applied Energistics 2 reads and writes these (storage, import and export bus, tunnel).
import { world } from "@minecraft/server";
import { FLUIDS } from "../data/fluids.js";
import { NS, DX, DY, DZ, short } from "../core/util.js";
import { AE } from "./ae2.js";
import { here } from "./join.js";

const TYPE = "fluid0Type:", NONE = "empty", WINDOW = 5e8;     // a scoreboard ends at 2 147 483 647: of a larger tank, that much of the contents and of the free space is shown
const objective = (name) => world.scoreboard.getObjective(name) ?? world.scoreboard.addObjective(name, name);
const idOf = (name) => (name === "water" || name === "lava" ? "minecraft:" + name : FLUIDS[NS + name] ? NS + name : "");
const typeOf = (e) => e.getTags().find((t) => t.startsWith(TYPE))?.slice(TYPE.length) ?? NONE;

/** Whether a block that uses these scoreboards stands beside the tank. */
export function wantsLink(tank) {
  if (!here.ae2 || tank.d.cr) return false;
  for (let d = 0; d < 6; d++) {
    try { if (tank.dim.getBlock({ x: tank.x + DX[d], y: tank.y + DY[d], z: tank.z + DZ[d] })?.typeId.startsWith(AE)) return true; } catch { /* not loaded */ }
  }
  return false;
}
export class TankLink {
  constructor(tank, entity) {
    this.tank = tank;
    this.entity = entity;
    this.foreign = false;                                    // holds a liquid this mod does not have: it waits for being taken back
    const old = typeOf(entity);
    this.score = old === NONE ? 0 : undefined;
    // the scores of an entity from before are out of date: the tank knows better
    this.write();
  }
  get valid() { return this.entity.isValid; }
  /** What was brought or taken since the last look. */
  read() {
    const e = this.entity;
    if (!e.isValid) return;
    const now = objective("fluid_0").getScore(e) ?? 0, diff = now - this.score, t = this.tank;
    if (!diff) return;
    this.score = now;
    const name = typeOf(e), f = idOf(name);
    if (this.foreign || (diff > 0 && !f)) { this.foreign = now > 0; if (!now) this.write(); return; }
    if (diff > 0) { if (!t.amount) t.res = f; t.amount += diff; } else { t.amount = Math.max(0, t.amount + diff); if (!t.amount && !t.locked) t.res = ""; }
    t.changed();
  }
  write() {
    const e = this.entity, t = this.tank;
    if (!e.isValid || this.foreign) return;
    const n = Math.min(WINDOW, Math.floor(t.amount)), cap = n + Math.min(WINDOW, Math.floor(t.capacity(t.res) - t.amount)), name = t.res ? short(t.res).replace("minecraft:", "") : NONE;
    if (n !== this.score) objective("fluid_0").setScore(e, (this.score = n));
    if (cap !== this.cap) { objective("fluidCap_0").setScore(e, (this.cap = cap)); objective("fluidExp_0").setScore(e, 0); objective("fluidCapExp_0").setScore(e, 0); }
    if (typeOf(e) !== name) { for (const x of e.getTags()) if (x.startsWith(TYPE)) e.removeTag(x); e.addTag(TYPE + name); }
  }
  /** Nobody beside the tank asks any more. */
  end() {
    const e = this.entity;
    if (!e.isValid) return;
    this.read();
    for (const n of ["fluid_0", "fluidExp_0", "fluidCap_0", "fluidCapExp_0"]) try { objective(n).removeParticipant(e); } catch { /* it has none */ }
    for (const x of e.getTags()) if (x.startsWith(TYPE)) e.removeTag(x);
  }
}
