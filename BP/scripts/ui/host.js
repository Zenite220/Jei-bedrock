// The entity whose screen is the screen of a machine. It exists only over the block somebody looks at, a little larger than the block, so a
// click or the button "Open" meets it. While the screen is open the machine's items lie in its container, and nowhere else; then they go back
// into the block. With a wrench in the hand, while sneaking and while somebody mines the block it is not there.
import { system, world } from "@minecraft/server";
import { NS, actionBar, heldItem, isCreative, isShown, short, spawn, tr, players } from "../core/util.js";
import { baseId, instAt, lookup } from "../core/world.js";
import { hideFromPipes } from "../compat/pipez.js";
import { Machine } from "../machines/machine.js";
import { Screen, hasScreen } from "./screen.js";
import { SCREENS } from "../data/screens.js";
import { forget } from "./jei.js";

export const GUI = NS + "machine_gui";
const WRENCH = NS + "wrench", AT = "mi:at";
const REACH = 12, FAR = 7.5, STAY = 4, NEAR = 1.3, CALLED = 40, HIT = 40, MINING = 200, TWICE = 12;            // REACH counts the blocks the ray passes, FAR is the distance
const hosts = new Map();                                    // machine -> its host
const mining = new Map();                                   // player -> {m, until}: whoever hits a machine wants to take it down
const tapped = new Map();                                   // creative player -> when they last tapped a machine
const now = () => system.currentTick;
/** Entities whose items are back in the machine although the entity may still be in a chunk that was only unloaded: the last few, also after a restart. */
const SAFE = "mi:emptied";
const emptied = () => { try { return JSON.parse(world.getDynamicProperty(SAFE) ?? "[]"); } catch { return []; } };

class Host {
  constructor(m, by) {
    this.m = m;
    this.by = by;
    this.born = this.seen = now();
    this.saved = undefined;                                 // what was in the slots of the machine, if the entity is gone already
    this.called = 0;                                        // until then it floats in front of a player whose click has met the block
    this.entity = m.dim.spawnEntity(GUI, this.place);
    this.id = this.entity.id;
    this.entity.nameTag = `mi:${short(m.id)}`;
    hideFromPipes(this.entity);
    this.entity.setDynamicProperty(AT, { x: m.x, y: m.y, z: m.z });
    this.box = this.entity.getComponent("minecraft:inventory").container;
    hosts.set(m, this);
  }
  get place() { const { m } = this; return { x: m.x + 0.5, y: m.y, z: m.z + 0.5 }; }
  get open() { return this.m.viewers.size > 0; }
  /** Draws the screen before anybody opens it. */
  warm(by = this.by) {
    if (this.screen) return;
    this.screen = new Screen(this.m, this.box, by);
    this.screen.draw();
  }
  opened(player) {
    const { m } = this, first = !this.open;
    if (first) { m.scan(); m.handOver(player); m.lodge(this.box); m.lodging = this.entity; }
    m.viewers.set(player.id, player);
    this.warm(player);
    if (first) this.screen.start(); else this.screen.draw();
  }
  closed(id) {
    if (!this.open) return;
    if (!this.m.gone) this.m.scan();
    this.m.viewers.delete(id);
    if (!this.open) this.end();
  }
  end() {
    const { m, saved: items } = this;
    hosts.delete(m);
    if (m.home || m.screen) {
      if (!m.gone && !items) m.scan();
      if (m.screen && !items) m.screen.handBack();
      m.screen?.stop();
      m.viewers.clear();
      if (!m.gone) {
        if (m.home?.isValid) { m.goHome(items); if (items) world.setDynamicProperty(SAFE, JSON.stringify([...emptied().slice(-20), this.id])); } else { m.home = m.cont = undefined; try { m.rebind(); } catch { /* unloaded with the entity, which keeps the items until recover() */ } }
        m.dirty = true;
      }
      m.lodging = undefined;
      for (const s of this.loose ?? []) spawn(m.dim, s, m.pos);
    }
    m.viewers.clear();
    if (this.entity.isValid) this.entity.remove();
  }
  /** In front of the eyes of a player whose click has met the block: the next one opens the screen. */
  call(player) {
    const e = player.getHeadLocation(), v = player.getViewDirection();
    this.called = now() + CALLED;
    this.entity.teleport({ x: e.x + v.x * NEAR, y: e.y + v.y * NEAR - 0.53, z: e.z + v.z * NEAR });
  }
}
export const hostOf = (entity) => { for (const h of hosts.values()) if (h.id === entity.id) return h; return undefined; };
export const hostAt = (m) => hosts.get(m);
export const hostFor = (m, by) => hosts.get(m) ?? new Host(m, by);
export const closeScreen = (m) => hosts.get(m)?.end();
const opens = (m) => m instanceof Machine && !m.gone && hasScreen(m.id) && !(m.d.k === "large_tank_hatch" && !m.ctrl);
/** The block itself was clicked, before the entity was there or out of its reach. */
export function beckon(player, m) {
  if (!opens(m)) return;
  mining.delete(player.id);
  const h = hostFor(m, player);
  h.warm(player);
  if (!h.open) h.call(player);
  if (touching(player)) actionBar(player, tr("be.OpenHint"));
}
const touching = (p) => { try { return p.inputInfo.lastInputModeUsed === "Touch"; } catch { return false; } };

/** The machine a player looks at, and whether they want the screen or the block. */
function aimOf(p) {
  const b = p.getBlockFromViewDirection({ maxDistance: REACH })?.block, m = b && hasScreen(b.typeId) ? lookup(b.dimension.id, b.x, b.y, b.z) ?? instAt(b) : undefined, dig = mining.get(p.id);
  if (dig && (dig.m !== m || dig.until < now())) mining.delete(p.id);
  if (!m || !opens(m)) return undefined;
  const e = p.getHeadLocation(), c = m.pos;
  if (Math.hypot(e.x - c.x, e.y - c.y, e.z - c.z) > FAR) return undefined;
  return [m, !(p.isSneaking || heldItem(p)?.typeId === WRENCH || mining.has(p.id))];
}
export function tendHosts() {
  const wanted = new Map(), refused = new Set(), t = now();
  for (const p of players()) {
    let a;
    try { a = aimOf(p); } catch { continue; }                 // a chunk that is only just loading
    if (!a) continue;
    if (a[1]) wanted.set(a[0], p); else refused.add(a[0]);
  }
  for (const [m, h] of hosts) {
    if (!h.entity.isValid || m.gone) { h.end(); continue; }
    for (const [id, p] of m.viewers) if (!p.isValid || p.dimension.id !== m.dim.id) { h.closed(id); if (!hosts.has(m)) break; }
    if (!hosts.has(m) || h.open) continue;
    if (m.home) { h.end(); continue; }
    if (h.called > t) continue;
    if (h.called) { h.called = 0; h.entity.teleport(h.place); }
    if (wanted.has(m)) h.seen = t;
    if (refused.has(m) || t - h.seen > STAY) h.end();
    else if (t - h.born > 3) h.warm();                        // not for a glance in passing
  }
  for (const [m, p] of wanted) if (!hosts.has(m) && !refused.has(m)) new Host(m, p);
}

/** An entity from before a stop of the server or a reload: what lies in it belongs to the machine. */
function recover(entity, tries = 0) {
  if (!entity.isValid || entity.typeId !== GUI || hostOf(entity)) return;
  const at = entity.getDynamicProperty(AT), box = entity.getComponent("minecraft:inventory")?.container, name = entity.nameTag.slice(3), n = SCREENS[name]?.n ?? 0, items = [];
  for (let i = 0; box && i < n && !emptied().includes(entity.id); i++) { const s = box.getItem(i); if (s && !isShown(s)) items.push([i, s]); }
  let block, m;
  if (items.length) {
    try { block = at && entity.dimension.getBlock(at); } catch { /* not loaded */ }
    if (at && !block && tries < 20) { system.runTimeout(() => recover(entity, tries + 1), 10); return; }
    m = block && baseId(block.typeId) === NS + name ? instAt(block) : undefined;
  }
  const where = at ? { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 } : entity.location;
  for (const [i, s] of items) if (!m?.takeBack(i, s)) spawn(entity.dimension, s, where);
  box?.clearAll();
  entity.remove();
}

export function startHosts() {
  const safe = (fn) => { try { fn(); } catch (e) { console.error(`[MI] machine screen: ${e} ${String(e?.stack).replace(/\n/g, " <")}`); } };
  system.runInterval(() => safe(tendHosts), 2);
  system.runInterval(() => { for (const [m, h] of hosts) if (h.open) safe(() => m.gather()); }, 8);
  world.afterEvents.entityContainerOpened.subscribe(({ entity, openSource }) => {
    const h = entity.typeId === GUI && hostOf(entity), p = openSource?.entity;
    if (h && p) safe(() => h.opened(p));
  });
  world.afterEvents.entityContainerClosed.subscribe(({ entity, closeSource }) => {
    const h = entity.isValid && entity.typeId === GUI && hostOf(entity), p = closeSource?.entity;
    if (h && p) safe(() => h.closed(p.id));
  });
  world.beforeEvents.playerLeave.subscribe(({ player }) => { const { id } = player; system.run(() => { forget(id); mining.delete(id); tapped.delete(id); for (const h of [...hosts.values()]) safe(() => h.m.viewers.has(id) && h.closed(id)); }); });
  // Whoever hits it means the block. On a touch screen a tap is also a hit; only a tool says that somebody wants to dig.
  world.afterEvents.entityHitEntity.subscribe(({ damagingEntity: p, hitEntity }) => {
    const h = hitEntity?.isValid && hitEntity.typeId === GUI && p?.typeId === "minecraft:player" && hostOf(hitEntity);
    if (!h) return;
    const tool = !!heldItem(p)?.hasTag("minecraft:is_tool");
    if (h.open && !tool) return;
    // in creative mode a second tap right after the first one takes the machine away; one alone must not, for the button "Open" would go with the entity
    if (!tool && touching(p)) { const again = isCreative(p) && now() - (tapped.get(p.id) ?? -99) < TWICE; tapped.set(p.id, now()); if (!again) { actionBar(p, tr("be.OpenHint")); return; } }
    mining.set(p.id, { m: h.m, until: now() + HIT });
    safe(() => h.end());
  });
  world.afterEvents.playerStartBreakingBlock.subscribe(({ player, block }) => {
    if (!hasScreen(block.typeId)) return;
    const m = lookup(block.dimension.id, block.x, block.y, block.z);
    if (m) mining.set(player.id, { m, until: now() + MINING });
  });
  // killed or removed by somebody else: the items go home
  world.afterEvents.entityDie.subscribe(({ deadEntity }) => { const h = deadEntity.isValid && deadEntity.typeId === GUI && hostOf(deadEntity); if (h) safe(() => h.end()); });
  world.beforeEvents.entityRemove.subscribe(({ removedEntity }) => {
    const h = removedEntity.typeId === GUI && hostOf(removedEntity);
    if (!h || !h.m.home) return;
    // nothing may be changed now, and afterwards the container is gone
    const { m, box } = h, mods = m.screen?.mod.length ?? 0;
    h.saved = Array.from({ length: m.n }, (_, i) => box.getItem(i));
    h.loose = [];                                           // put anywhere else within this tick
    for (let i = m.n; i < box.size; i++) {
      const s = box.getItem(i), known = i < m.n + mods && m.screen.modKeys[i - m.n];
      if (s && !isShown(s) && !known) h.loose.push(s);
    }
    system.run(() => safe(() => { if (hosts.get(h.m) === h) h.end(); }));
  });
  world.afterEvents.entityLoad.subscribe(({ entity }) => safe(() => recover(entity)));
  world.afterEvents.worldLoad.subscribe(() => { for (const d of ["overworld", "nether", "the_end"]) safe(() => world.getDimension(d).getEntities({ type: GUI }).forEach((e) => recover(e))); });
}
