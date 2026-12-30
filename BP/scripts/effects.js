// What routers show and play: item beams, flying items, particles and sounds.
import { MolangVariableMap, TextPrimitive, system, world } from "@minecraft/server";
import { FACES, NS, OFFSETS, center, report } from "./common.js";
import { config, optionsOf } from "./config.js";

const FLYING = `${NS}:flying_item`;
const VIEW = 48;
const MAX_FLYING = 48; // more would cost clients more than the effect is worth
const flying = new Set();

export const rgb = (color) => ({ red: ((color >> 16) & 255) / 255, green: ((color >> 8) & 255) / 255, blue: (color & 255) / 255 });

/** Java: BeamData.Builder. The item flies along a beam from the router, or towards it with `reversed`. */
export function itemBeam(router, to, color, item, { reversed = false, fade = false } = {}) {
  if (router.upgradeCount("muffler") >= 2) return;
  const dimension = router.dimension;
  const from = center(router.location);
  const viewers = dimension.getPlayers({ location: from, maxDistance: VIEW });
  if (!viewers.length) return;
  // Java stores the offset as bytes.
  const clamp = (n) => Math.max(-128, Math.min(127, n));
  const end = { x: from.x + clamp(to.x - router.location.x), y: from.y + clamp(to.y - router.location.y), z: from.z + clamp(to.z - router.location.z) };
  const seconds = router.tickRate / 20;
  beam(viewers, from, end, color, seconds, "beam_thick");
  if (item && viewers.some((p) => optionsOf(p).renderFlyingItems)) fly(dimension, reversed ? end : from, reversed ? from : end, item, router.tickRate, fade);
}

export function beam(viewers, from, to, color, seconds, particle = "beam_thin") {
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  const length = Math.hypot(d.x, d.y, d.z);
  if (length === 0) return;
  const vars = new MolangVariableMap();
  vars.setVector3("direction", { x: d.x / length, y: d.y / length, z: d.z / length });
  vars.setFloat("length", length);
  vars.setFloat("duration", seconds);
  vars.setColorRGB("color", rgb(color));
  for (const p of viewers) p.spawnParticle(`${NS}:${particle}`, from, vars);
}

function fly(dimension, from, to, item, ticks, fade) {
  if (flying.size >= MAX_FLYING || ticks < 3) return;
  let entity;
  try {
    entity = dimension.spawnEntity(FLYING, from);
    entity.setProperty(`${NS}:duration`, Math.min(60, ticks / 20));
    entity.setProperty(`${NS}:fade`, fade);
    entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${item.typeId}`);
  } catch (e) {
    entity?.remove();
    report("flying item", e);
    return;
  }
  flying.add({ entity, from, to, ticks, age: 0 });
}
system.runInterval(() => {
  for (const f of flying) {
    f.age++;
    if (!f.entity.isValid || f.age > f.ticks) {
      flying.delete(f);
      if (f.entity.isValid) f.entity.remove();
      continue;
    }
    const n = f.age / f.ticks;
    f.entity.teleport({ x: f.from.x + (f.to.x - f.from.x) * n, y: f.from.y + (f.to.y - f.from.y) * n, z: f.from.z + (f.to.z - f.from.z) * n });
  }
}, 1);

/** Particles that Java sends with ServerLevel.sendParticles. Shown up to the same distance, 32 blocks. */
export function particles(dimension, id, location, count = 1, spread = 0) {
  for (const p of dimension.getPlayers({ location, maxDistance: 32 })) {
    for (let i = 0; i < count; i++) {
      const off = () => (Math.random() - 0.5) * 2 * spread;
      p.spawnParticle(id, { x: location.x + off(), y: location.y + off(), z: location.z + off() });
    }
  }
}

/** Java's level event 2001: the crumbs of a broken block, and its sound. */
export function blockCrumbs(dimension, location, permutation) {
  const at = center(location);
  particles(dimension, "minecraft:basic_smoke_particle", at, 6, 0.4);
  dimension.playSound(blockSound(permutation.type.id, "dig"), at, { volume: 1, pitch: 0.8 });
}

/** Sound of a block, by what it is made of. Bedrock scripts cannot ask a block for its sound. */
export function blockSound(id, action = "dig") {
  const kind = /wool|carpet|bed$/.test(id) ? "cloth" : /glass|ice$|glowstone|sea_lantern|amethyst/.test(id) ? (action === "dig" ? "glass" : "stone")
    : /log|wood|plank|fence|chest|barrel|bookshelf|crafting|_door|sign|hyphae|stem|bamboo|pumpkin|melon/.test(id) ? "wood"
      : /grass|leaves|moss|hay|sponge|vine|sapling|flower|roots|azalea|kelp/.test(id) ? "grass" : /sand|concrete_powder|soul_soil/.test(id) ? "sand"
        : /gravel|dirt|clay|podzol|farmland|mycelium|mud$/.test(id) ? "gravel" : /snow/.test(id) ? "snow" : "stone";
  return kind === "glass" ? "random.glass" : `${action === "dig" ? "dig" : "use"}.${kind}`;
}

/** The mod's own beeps, heard by one player. */
export function bleep(player, sound, pitch) {
  player.playSound(`${NS}.${sound}`, { volume: sound === "error" ? 1 : config.bleepVolume, pitch });
}

/** Blocks hide particles, but not text: a square in the target's colour shows where it is, also behind a wall. */
const markers = new Map();
function marker(player, t, color, seconds) {
  const key = `${player.id} ${t.x},${t.y},${t.z}`;
  const until = system.currentTick + Math.ceil(seconds * 20);
  const old = markers.get(key);
  if (old) {
    old.until = Math.max(old.until, until);
    old.shape.color = { ...rgb(color), alpha: 1 };
    return;
  }
  const shape = new TextPrimitive(center(t), "■");
  shape.color = { ...rgb(color), alpha: 1 };
  shape.backgroundColorOverride = { red: 0, green: 0, blue: 0, alpha: 0 };
  shape.visibleTo = [player];
  shape.depthTest = false;
  shape.maximumRenderDistance = 96;
  try {
    world.primitiveShapesManager.addText(shape, player.dimension);
    markers.set(key, { shape, until, player: player.id });
  } catch {
    // the world has as many as it can hold
  }
}
/** An empty visibleTo means everyone, so a marker goes before its player does. */
const dropMarkers = (which) => {
  for (const [key, m] of markers) {
    if (!which(m)) continue;
    m.shape.remove();
    markers.delete(key);
  }
};
export function registerMarkers() {
  system.runInterval(() => dropMarkers((m) => m.until <= system.currentTick), 5);
  world.beforeEvents.playerLeave.subscribe(({ player }) => {
    const { id } = player;
    system.run(() => dropMarkers((m) => m.player === id));
  });
}

/** Java: ModuleTargetRenderer. A coloured half-size cube inside each target, stronger on the chosen face. */
export function highlight(player, targets, color, seconds) {
  const seen = new Map();
  for (const t of targets) {
    if (t.d !== player.dimension.id) continue;
    const key = `${t.x},${t.y},${t.z}`;
    if (!seen.has(key)) seen.set(key, { t, faces: new Set() });
    seen.get(key).faces.add(t.f);
  }
  for (const { t, faces } of seen.values()) {
    if (Math.abs(t.x - player.location.x) > 64 || Math.abs(t.z - player.location.z) > 64) continue;
    OFFSETS.forEach((normal, i) => {
      const vars = new MolangVariableMap();
      vars.setVector3("normal", normal);
      vars.setFloat("box", 1.02); // Java draws the cube through the block; here it stands just outside
      vars.setFloat("alpha", faces.has(FACES[i]) ? 0.63 : 0.16);
      vars.setFloat("duration", seconds);
      vars.setColorRGB("color", rgb(color));
      player.spawnParticle(`${NS}:highlight_face`, center(t), vars);
    });
    marker(player, t, color, seconds);
  }
}
