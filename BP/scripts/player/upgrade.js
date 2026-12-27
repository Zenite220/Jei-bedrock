// The steel upgrade (bronze machine -> steel machine, contents kept) and wax (used like a honeycomb).
import { BlockTypes, system } from "@minecraft/server";
import { MACHINES } from "../data/machines.js";
import { NS, short, takeHeld } from "../core/util.js";
import { discard, flush, instAt } from "../core/world.js";
import { grant } from "./progress.js";
import { closeScreen } from "../ui/host.js";

export function upgradeToSteel(player, m, simulate = false) {
  const now = short(m.id), to = now.replace("bronze_", "steel_");
  if (now === to || !["steam", "boiler", "steam_pump"].includes(m.d.k) || MACHINES[to]?.k !== m.d.k) return false;
  if (simulate) return true;
  if (!takeHeld(player, NS + "steel_upgrade")) return false;
  closeScreen(m);
  m.handOver(player);
  m.setBoxed(false);
  const { block } = m, states = block.permutation.getAllStates(), data = m.serialize(), items = [];
  for (let i = 0; i < m.n; i++) { items.push(m.cont.getItem(i)); m.cont.setItem(i, undefined); }
  m.modules = () => [];                            // they travel with the data
  discard(m, undefined, false);
  block.setType(NS + to);
  let p = block.permutation;
  for (const [k, v] of Object.entries(states)) try { p = p.withState(k, v); } catch { /* state the steel block lacks */ }
  block.setPermutation(p);
  const next = instAt(block);
  next.deserialize(data);
  next.readStates?.();
  items.forEach((s, i) => { if (s && i < next.n) next.cont.setItem(i, s); });
  next.settled = false;                            // its own items, also those in the outputs
  next.contentsChanged();
  next.settled = true;
  next.dirty = true;
  flush(next);
  block.dimension.playSound("place.metal", block.center());
  grant(player, "used_steel_upgrade");
  return true;
}

/** HoneycombItem: waxes copper and signs. */
export function wax(player, block) {
  const id = block.typeId, sign = block.getComponent("minecraft:sign");
  const to = /copper/.test(id) && !id.includes("waxed") ? (id === "minecraft:copper_block" ? "minecraft:waxed_copper" : id.replace("minecraft:", "minecraft:waxed_")) : undefined;
  if (sign ? sign.isWaxed : !to || !BlockTypes.get(to)) return undefined;
  return () => {
    if (!block.isValid || !takeHeld(player, NS + "wax")) return;
    if (sign) block.getComponent("minecraft:sign").setWaxed(true);
    else {
      const other = /copper_door$/.test(id) ? (block.permutation.getState("upper_block_bit") ? block.below() : block.above()) : undefined;
      for (const b of [block, other]) {
        if (b?.typeId !== id) continue;
        const states = b.permutation.getAllStates();
        let p;
        const box = b.getComponent("minecraft:inventory")?.container, items = box && Array.from({ length: box.size }, (_, i) => { const s = box.getItem(i); box.setItem(i, undefined); return s; });
        b.setType(to);
        p = b.permutation;
        for (const [k, v] of Object.entries(states)) try { p = p.withState(k, v); } catch { /* the waxed block lacks it */ }
        b.setPermutation(p);
        if (items) { const n = b.getComponent("minecraft:inventory").container; items.forEach((s, i) => n.setItem(i, s)); }
      }
    }
    block.dimension.playSound("copper.wax.on", block.center());
    system.run(() => { try { block.dimension.spawnParticle("minecraft:wax_particle", block.center()); } catch { /* not loaded */ } });
  };
}
