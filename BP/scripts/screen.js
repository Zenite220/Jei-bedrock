// The router's screen. The container has 22 slots: 15 real ones, and 7 that hold "control" items which the resource
// pack draws as buttons and gauges. A container cannot refuse items or have buttons, so while someone is looking
// the script checks every slot each tick: a control that was taken is a click, an item in the wrong place goes back.
import { ItemStack, system } from "@minecraft/server";
import { NS, center, commify, isControl, isModule, isUpgrade, mergeInto, signature, withAmount } from "./common.js";
import { config } from "./config.js";
import { isEnergyItem } from "./energy.js";
import { GAUGE_STEPS, SLOTS, UPGRADE_LIMITS } from "./generated.js";
import { ENERGY_DIRECTIONS, REDSTONE_MODES } from "./modules.js";

const BUFFER = SLOTS.buffer;
const MODULES = Array.from({ length: 9 }, (_, i) => SLOTS.module_0 + i);
const UPGRADES = Array.from({ length: 5 }, (_, i) => SLOTS.upgrade_0 + i);
const CONTROLS = [SLOTS.redstone, SLOTS.eco, SLOTS.configure, SLOTS.energy_direction, SLOTS.energy_gauge,
  SLOTS.energy_warning_no_upgrade, SLOTS.energy_warning_low];
const next = (list, value) => list[(list.indexOf(value) + 1) % list.length];

// Events can still name a player who has just left.
const cursorOf = (player) => player.isValid ? player.getComponent("minecraft:cursor_inventory") : undefined;
const pocketsOf = (player) => player.isValid ? player.getComponent("minecraft:inventory")?.container : undefined;

export class RouterScreen {
  constructor(router) {
    this.router = router;
    /** @type {Map<string, {player, held: string[]}>} */
    this.viewers = new Map();
    this.shown = new Map(); // control slot -> description of the item placed there
    this.known = []; // contents of the real slots after the last tick
    this.bufferType = undefined;
    /** ID of the player who pressed the configure button. "" when that is not known: then it is whoever closes the screen first. */
    this.configuring = undefined;
  }

  get isOpen() {
    return this.viewers.size > 0;
  }

  open(player) {
    const container = this.router.container;
    if (!container) return;
    this.viewers.set(player.id, { player, held: [] });
    if (this.viewers.size === 1) {
      this.clearControls(container);
      this.remember(container);
    }
    this.refresh();
  }

  /** @returns {boolean} whether this player asked to configure a module */
  close(player) {
    const container = this.router.container;
    if (container) this.applyPlayerChanges(container);
    this.viewers.delete(player.id);
    const configure = this.configuring === player.id || this.configuring === "";
    if (configure || !this.isOpen) this.configuring = undefined;
    this.finish(container);
    return configure;
  }

  finish(container) {
    if (this.isOpen) return;
    if (container) this.clearControls(container);
    this.router.invalidate();
  }

  /** Someone left or changed without closing the screen in the normal way. */
  prune() {
    for (const [id, v] of this.viewers) if (!v.player.isValid) this.viewers.delete(id);
    if (this.configuring && !this.viewers.has(this.configuring)) this.configuring = undefined;
    this.finish(this.router.container);
  }

  /** Empty the control slots. Anything in them that is not a control belongs to a player. */
  clearControls(container) {
    for (const slot of CONTROLS) {
      const item = container.getItem(slot);
      if (!item) continue;
      container.setItem(slot, undefined);
      if (!isControl(item)) this.giveBack(item);
    }
    this.shown.clear();
  }

  // ---------------------------------------------------------------- what players did
  /** Runs before the router does anything, so that only player actions are seen as player actions. */
  applyPlayerChanges(container) {
    if (!this.isOpen) return;
    if ([...this.viewers.values()].some((v) => !v.player.isValid)) {
      this.prune();
      if (!this.isOpen) return;
    }
    // A button dropped on another slot is only a click. It must go before a hopper or a module can take it.
    for (const slot of [BUFFER, ...MODULES, ...UPGRADES]) if (isControl(container.getItem(slot))) container.setItem(slot, undefined);
    this.checkControls(container);
    this.checkBuffer(container);
    this.checkModules(container);
    this.checkUpgrades(container);
    if (this.changed) {
      this.changed = false;
      this.router.invalidate();
    }
  }

  checkControls(container) {
    let clicked = false;
    for (const slot of CONTROLS) {
      const item = container.getItem(slot);
      const expected = this.shown.get(slot);
      if (item?.typeId === expected?.type) continue;
      if (item) {
        container.setItem(slot, undefined);
        if (!isControl(item)) this.giveBack(item);
      }
      this.shown.delete(slot);
      if (!expected) continue;
      clicked = true;
      this.click(slot);
    }
    if (clicked) for (const { player } of this.viewers.values()) takeControls(player);
  }

  click(slot) {
    const r = this.router;
    switch (slot) {
      case SLOTS.redstone: r.setRedstoneMode(next(REDSTONE_MODES, r.redstoneMode)); break;
      case SLOTS.eco: r.setEcoMode(!r.ecoMode); break;
      case SLOTS.configure: this.configuring = this.configuring === undefined ? this.whoTook(`${NS}:gui_configure`) : undefined; break;
      case SLOTS.energy_direction: r.energyDirection = next(ENERGY_DIRECTIONS, r.energyDirection); break;
    }
  }

  /** The player who now has a button that was taken out of the screen */
  whoTook(type) {
    const ids = [...this.viewers.keys()];
    if (ids.length === 1) return ids[0];
    const has = ({ player }) => {
      const c = pocketsOf(player);
      return cursorOf(player)?.item?.typeId === type || (c && Array.from({ length: c.size }, (_, i) => c.getItem(i)).some((i) => i?.typeId === type));
    };
    return ids.find((id) => has(this.viewers.get(id))) ?? "";
  }

  /** Java's shift-click sends modules and upgrades to their own slots; Bedrock's fills the first free slot. */
  checkBuffer(container) {
    const item = container.getItem(BUFFER);
    if (!item || item.typeId === this.bufferType || !(isModule(item) || isUpgrade(item)) || this.wasHeld(item)) return;
    container.setItem(BUFFER, undefined);
    this.changed = true;
    const rest = this.install(container, item);
    if (rest) this.giveBack(rest);
  }

  checkModules(container) {
    for (const slot of MODULES) {
      const item = container.getItem(slot);
      const sig = signature(item);
      if (sig === this.known[slot]) continue;
      this.changed = true;
      if (!item || isModule(item)) continue;
      container.setItem(slot, undefined);
      // Put there by hand: Java would have refused it. Put there by a shift-click: it was meant for the buffer.
      const rest = isUpgrade(item) ? this.install(container, item)
        : this.wasHeld(item) ? item : mergeInto(container, BUFFER, item);
      if (rest) this.giveBack(rest);
    }
  }

  checkUpgrades(container) {
    const changed = UPGRADES.filter((slot) => signature(container.getItem(slot)) !== this.known[slot]);
    if (!changed.length) return;
    this.changed = true;
    for (const slot of changed) {
      const item = container.getItem(slot);
      if (!item) continue;
      const twin = UPGRADES.some((s) => s !== slot && !(changed.includes(s) && s > slot) && container.getItem(s)?.typeId === item.typeId);
      if (!isUpgrade(item) || twin) {
        container.setItem(slot, undefined);
        const rest = isUpgrade(item) || isModule(item) ? this.install(container, item)
          : this.wasHeld(item) ? item : mergeInto(container, BUFFER, item);
        if (rest) this.giveBack(rest);
        continue;
      }
      const limit = UPGRADE_LIMITS[item.typeId] ?? 1;
      if (item.amount > limit) {
        container.setItem(slot, withAmount(item, limit));
        this.giveBack(withAmount(item, item.amount - limit));
      }
    }
  }

  /** Put a module or upgrade in the slots made for it. @returns what does not fit */
  install(container, item) {
    if (isModule(item)) {
      const free = MODULES.find((slot) => !container.getItem(slot));
      if (free === undefined) return item;
      container.setItem(free, item);
      return undefined;
    }
    const limit = UPGRADE_LIMITS[item.typeId] ?? 1;
    const same = UPGRADES.find((slot) => container.getItem(slot)?.typeId === item.typeId);
    const slot = same ?? UPGRADES.find((s) => !container.getItem(s));
    return slot === undefined ? item : mergeInto(container, slot, item, limit);
  }

  // ---------------------------------------------------------------- what players see
  /** Runs after the router's own work. */
  refresh() {
    if (!this.isOpen) return;
    const container = this.router.container;
    if (!container) return;
    const wanted = this.controls(container);
    for (const slot of CONTROLS) {
      const w = wanted.get(slot);
      const have = this.shown.get(slot);
      if (w?.key === have?.key) continue;
      container.setItem(slot, w?.make());
      if (w) this.shown.set(slot, w);
      else this.shown.delete(slot);
    }
    this.remember(container);
    for (const v of this.viewers.values()) v.held = [v.held[1], cursorOf(v.player)?.item?.typeId];
  }

  controls(container) {
    const r = this.router;
    const out = new Map();
    const put = (slot, name, key, dress) => {
      const type = `${NS}:gui_${name}`;
      out.set(slot, { type, key: `${name} ${key}`, make: () => {
        const item = new ItemStack(type);
        dress?.(item);
        return item;
      } });
    };
    put(SLOTS.redstone, `redstone_${r.redstoneMode}`, "");
    const seconds = r.ecoMode ? [config.ecoTimeout / 20, config.lowPowerTickRate / 20].map(String) : [];
    put(SLOTS.eco, r.ecoMode ? "eco_on" : "eco_off", seconds,
      (i) => i.setLore([{ translate: `${NS}.port.eco.${r.ecoMode ? "on" : "off"}`, with: seconds }]));
    if (this.configuring !== undefined || MODULES.some((slot) => container.getItem(slot))) {
      put(SLOTS.configure, "configure", this.configuring !== undefined, (i) => {
        i.setLore([{ translate: `${NS}.port.configure.tooltip` }, ...(this.configuring !== undefined ? [{ text: "§a✔" }] : [])]);
      });
    }
    const cost = r.modules.reduce((sum, m) => sum + (m.energyCost ?? 0), 0);
    if (r.energyCapacity > 0) {
      const rate = [String(r.energyRate)];
      if (isEnergyItem(container.getItem(BUFFER))) {
        put(SLOTS.energy_direction, `energy_${r.energyDirection}`, rate,
          (i) => i.setLore([{ translate: `${NS}.guiText.tooltip.energy.rate`, with: rate }]));
      }
      // The gauge is drawn from the item's durability. Never quite full: an undamaged item reports no durability.
      const level = Math.floor(r.energy / r.energyCapacity * (GAUGE_STEPS - 1));
      put(SLOTS.energy_gauge, "energy_gauge", `${r.energy}/${r.energyCapacity}`, (i) => {
        i.nameTag = `§r§f${commify(r.energy)} / ${commify(r.energyCapacity)} FE`;
        i.getComponent("minecraft:durability").damage = GAUGE_STEPS - level;
      });
      if (cost > r.energy) put(SLOTS.energy_warning_low, "energy_warning_low", "");
    } else if (cost > 0) put(SLOTS.energy_warning_no_upgrade, "energy_warning_none", "");
    return out;
  }

  remember(container) {
    for (const slot of [...MODULES, ...UPGRADES]) this.known[slot] = signature(container.getItem(slot));
    this.bufferType = container.getItem(BUFFER)?.typeId;
  }

  // ---------------------------------------------------------------- players
  /** Did a viewer carry this item on the cursor just before? Then it was placed by hand, not by a shift-click. */
  wasHeld(item) {
    return [...this.viewers.values()].some((v) => v.held.includes(item.typeId));
  }

  /** Return an item to the viewer it most likely came from. */
  giveBack(item) {
    const viewers = [...this.viewers.values()].filter((v) => v.player.isValid);
    const from = viewers.find((v) => v.lost?.type === item.typeId && system.currentTick - v.lost.tick <= 2) ?? viewers.find((v) => v.held.includes(item.typeId)) ?? viewers[0];
    if (from) giveTo(from.player, item);
    else this.router.dimension.spawnItem(item, center({ ...this.router.location, y: this.router.location.y + 1 }));
  }

  /** From playerInventoryItemChange: this viewer's inventory just lost items of a type. */
  noteLoss(player, typeId) {
    const v = this.viewers.get(player.id);
    if (v) v.lost = { type: typeId, tick: system.currentTick };
  }
}

export function giveTo(player, item) {
  const pockets = pocketsOf(player);
  const rest = pockets ? pockets.addItem(item) : item; // addItem returns undefined when everything fitted
  if (rest) player.dimension.spawnItem(rest, player.location);
}

/** Remove every control item a player holds. They exist only inside a router's screen. */
export function takeControls(player) {
  if (!player.isValid) return;
  const cursor = cursorOf(player);
  if (isControl(cursor?.item)) cursor.clear();
  const pockets = pocketsOf(player);
  for (let i = 0; i < (pockets?.size ?? 0); i++) if (isControl(pockets.getItem(i))) pockets.setItem(i, undefined);
  const equipment = player.getComponent("minecraft:equippable");
  if (isControl(equipment?.getEquipment("Offhand"))) equipment.setEquipment("Offhand", undefined);
}
