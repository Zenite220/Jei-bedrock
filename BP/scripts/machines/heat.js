// SteamHeaterComponent and FuelBurningComponent, shared by the small boilers, the large boilers and the nuclear fluid hatch.
import { FUELS, STEAM_PER_WATER } from "../data/misc.js";
import { FLUIDS } from "../data/fluids.js";
import { NS } from "../core/util.js";
import { fillList, drainList } from "./machine.js";

const LOW = [["minecraft:water", NS + "steam", 1], [NS + "heavy_water", NS + "heavy_water_steam", 1]];
const HIGH = [[NS + "high_pressure_water", NS + "high_pressure_steam", 8], [NS + "high_pressure_heavy_water", NS + "high_pressure_heavy_water_steam", 8]];
export const FLUID_EU = Object.fromEntries(Object.entries(FLUIDS).filter(([, v]) => v.eu).map(([k, v]) => [k, v.eu]));

export class SteamHeater {
  /** h: {max EU/t, deg EU per degree, tmax, low, high, cont} */
  constructor(h) { this.h = h; this.temp = 0; this.buffer = {}; }
  save(o) {
    if (this.temp) o.T = Math.round(this.temp * 100) / 100;
    const b = Object.entries(this.buffer).filter(([, v]) => v);
    if (b.length) o.S = Object.fromEntries(b.map(([k, v]) => [k.slice(NS.length), v]));
  }
  load(o) {
    this.temp = o.T ?? 0;
    this.buffer = typeof o.S === "number" ? { [NS + "steam"]: o.S } : Object.fromEntries(Object.entries(o.S ?? {}).map(([k, v]) => [NS + k, v]));
  }
  setTemp(t) { this.temp = Math.max(0, Math.min(this.h.tmax, t)); }
  /** Boils water of the input tanks into the output tanks. Returns the EU carried away by the steam. */
  tick(inputs, outputs) {
    const { h } = this;
    let eu = 0;
    if (h.low) eu += this.boil(inputs, outputs, LOW[0]) || this.boil(inputs, outputs, LOW[1]);
    if (h.high) eu += this.boil(inputs, outputs, HIGH[0]) || this.boil(inputs, outputs, HIGH[1]);
    if (h.cont) this.setTemp(this.temp - (0.8 * (h.max - eu)) / h.deg);
    return eu;
  }
  tickDisabled() { this.setTemp(this.temp - (0.8 * this.h.max) / this.h.deg); }
  boil(inputs, outputs, [water, steam, perMb]) {
    const { h } = this;
    if (this.temp <= 100) return 0;
    const want = Math.floor((((this.temp - 100) / (h.tmax - 100)) * h.max) / perMb);
    const room = fillList(outputs, steam, want, true);
    if (room <= 0) return 0;
    const have = this.buffer[steam] ?? 0;
    const next = have + drainList(inputs, water, Math.max(0, Math.ceil((room - have) / STEAM_PER_WATER)), false) * STEAM_PER_WATER;
    const made = fillList(outputs, steam, Math.min(want, next), false);
    this.buffer[steam] = next - made;
    this.setTemp(this.temp - (made * perMb) / h.deg);
    return made * perMb;
  }
}

/** Burn time of the item in a slot, or 0. A lava bucket needs its slot alone, because an empty bucket stays behind. */
export function burnTime(m, i) {
  const id = m.counts[i] ? m.types[i] : "", ticks = FUELS[id] ?? 0;
  return id === "minecraft:lava_bucket" && m.counts[i] > 1 ? 0 : ticks;
}
export function burnOne(m, i) {
  const id = m.types[i];
  if (id === "minecraft:lava_bucket") { m.setSlot(i, id, 0); m.setSlot(i, "minecraft:bucket", 1); }
  else m.setSlot(i, id, m.counts[i] - 1);
}

export class FuelBurner {
  constructor(heater, multiplier) { this.heater = heater; this.mul = multiplier; this.eu = 0; this.total = 0; }
  save(o) { if (this.eu) { o.F = this.eu; if (this.total) o.G = this.total; } }
  load(o) { this.eu = o.F ?? 0; this.total = o.G ?? 0; }
  clear() { this.eu = 0; this.total = 0; }
  progress() { return Math.min(1, this.eu / (this.total || 100 * this.heater.h.max)); }
  /** `slots` is a view with `ni` input slots. */
  tick(slots, tanks, refuel) {
    this.lit = false;                             // took an item: to be saved at once, the item is gone from the container
    const { h } = this.heater;
    const burn = Math.min(this.eu, h.max, Math.max(0, Math.ceil(h.deg * (h.tmax - this.heater.temp))));
    if (burn > 0) { this.eu -= burn; this.heater.setTemp(this.heater.temp + burn / h.deg); }
    else if (this.eu === 0) this.heater.setTemp(this.heater.temp - 1);
    if (!refuel) return;
    items: while (this.eu < h.max) {
      for (let i = 0; i < slots.ni; i++) {
        const ticks = burnTime(slots, i);
        if (!ticks) continue;
        this.total = Math.floor(ticks * 20 * this.mul);
        this.eu += this.total;
        burnOne(slots, i);
        this.lit = true;
        continue items;
      }
      break;
    }
    fluids: while (this.eu < 100 * h.max) {
      for (const t of tanks) {
        const eu = t.a ? FLUID_EU[t.f] : 0, n = eu ? Math.min(Math.floor((100 * h.max - this.eu) / eu), t.a) : 0;
        if (n <= 0) continue;
        this.eu += n * eu;
        this.total = 0;
        drainList([t], t.f, n, false);
        continue fluids;
      }
      break;
    }
  }
}
