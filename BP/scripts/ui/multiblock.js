// Screens of the multiblock controllers, and the guide that shows where blocks are missing.
import { system, world, MolangVariableMap } from "@minecraft/server";
import { NS, short, tr, text, join, num, energy, BE, bar, fluidName, itemName, heldItem, isCreative, actionBar } from "../core/util.js";
import { MACHINES } from "../data/machines.js";
import { NUCLEAR, NUCLEAR_ITEMS } from "../data/nuclear.js";
import { GHOSTS } from "../data/shapes.js";
import { liveControllers, shapeCount, TANK_SIZES } from "../machines/multiblock.js";
import { efficiencyFactor, FAST_IN, FAST_FLUX, SLOW_IN, SLOW_FLUX, MADE, HEAT } from "../machines/nuclear.js";
import { show, near, be, fluidIcon, crafterLines, boilerLines, moduleLines, machineForm } from "./forms.js";

const WRENCH = NS + "wrench";
const blockName = (id) => itemName(id);
const hatchName = (t) => be(`Hatch_${t}`);
const comma = (l) => l.flatMap((x, i) => (i ? [", ", x] : [x]));
const wanted = (c) => join(blockName(c.want[0]), ...(c.hatch ? [" / ", ...comma(c.hatch.map(hatchName))] : []));

const euT = (v) => tr("EuT", energy(v), "");

/** Names for the shapes: coils, heights, sizes. */
function shapeLines(ui, m) {
  const set = (i) => m.setShape(i);
  if (m.kind === "large_tank") {
    const part = () => { const s = m.shape; return [Math.floor(s / 25), Math.floor((s % 25) / 5), s % 5]; };
    ["Width", "Height", "Depth"].forEach((k, a) => ui.choose(tr("ShapeSelectionTitle"), TANK_SIZES[a].map((n) => tr(`ShapeText${k}`, n)), () => part()[a], (v) => { const p = part(); p[a] = v; set(p[0] * 25 + p[1] * 5 + p[2]); }));
    return;
  }
  const n = shapeCount(m.kind);
  if (n < 2) return;
  const names = m.kind === "electric_blast_furnace" ? ["cupronickel_coil", "kanthal_coil"].map((c, i) => join({ translate: `ebf_tier.modern_industrialization.${c}` }, " - ", tr("EbfMaxEu", m.d.coils[i] * BE)))
    : m.kind === "nuclear_reactor" ? ["Small", "Medium", "Large", "Extreme"].map((k) => tr(`ShapeText${k}`))
    : Array.from({ length: n }, (_, i) => tr("ShapeTextHeight", i + 1));
  ui.choose(tr("ShapeSelectionTitle"), names, () => m.shape, set);
}

export function multiblockForm(player, m) {
  show(player, { translate: `tile.${m.id}.name` }, () => near(player, m) || (m.matched && player.isValid && !m.gone && inside(player, m)), (ui) => {
    ui.label(() => (m.matched ? join("§a", tr("MultiblockShapeValid"), "  ", tr("MultiblockStatusActive"), ...(m.d.act ? [" ", be(m.active ? "Working" : "Idle")] : [])) : join("§c", tr("MultiblockShapeInvalid"))));
    const miss = cached(() => (m.matched ? [] : m.missing()), 10);
    ui.label(() => { const l = miss(); return l.length ? join(be("MissingCount", l.length), "\n", ...summary(l)) : ""; }, () => !m.matched);
    if (m.crafter) crafterLines(ui, m);
    if (m.burner) boilerLines(ui, m);
    if (m.d.prod) ui.label(() => join(tr("GeneratorCurrentEu", euT(m.produced)), "\n", tr("GeneratorMaxEu", euT(m.d.prod))));
    if (m.storedEu) ui.label(() => { const [e, c] = m.storedEu(); return join(tr("EnergyStored", tr("EuMaxed", energy(e), energy(c), "")), "\n", bar(e, c)); }, () => m.matched);
    if (m.kind === "large_tank") {
      const t = m.fluids[0];
      ui.icon(() => fluidIcon(t.f));
      ui.label(() => join(fluidName(t.f), `\n${num(t.a / 1000)} / ${num(m.volume / 1000)} `, be("Buckets"), "\n", bar(t.a, m.volume)));
    }
    if (m.efficiency) ui.button(be("ReactorOverview"), () => reactorForm(player, m), () => m.matched);
    ui.line();
    shapeLines(ui, m);
    ui.button(be("BuildList"), () => materialsForm(player, m));
    ui.button(be("ShowMissing"), () => guide(player, m), () => !m.matched);
    if (isCreative(player)) ui.button(be("BuildCreative"), () => build(m), () => !m.matched);
    moduleLines(ui, player, m);
  });
}
function inside(player, m) {
  const p = player.location;
  return player.dimension.id === m.dim.id && p.x > m.lo[0] - 8 && p.x < m.hi[0] + 9 && p.y > m.lo[1] - 8 && p.y < m.hi[1] + 9 && p.z > m.lo[2] - 8 && p.z < m.hi[2] + 9;
}
function cached(fn, ticks) {
  let v, t = -Infinity;
  return () => { const now = system.currentTick; if (now - t >= ticks) { t = now; v = fn(); } return v; };
}
function summary(l) {
  const n = new Map();
  for (const c of l) n.set(c.want[0], (n.get(c.want[0]) ?? 0) + 1);
  return [...n].flatMap(([id, k], i) => [i ? "\n" : "", `§7${k} x `, blockName(id)]).slice(0, 24);
}
function materialsForm(player, m) {
  show(player, tr("MultiblockMaterials"), () => near(player, m) || inside(player, m), (ui) => {
    ui.label(join({ translate: `tile.${m.id}.name` }, " x1\n", ...[...m.materials()].flatMap(([id, k], i) => [i ? "\n" : "", `${k} x `, blockName(id)])));
    const h = new Map();
    for (const c of m.cells) if (c.hatch) h.set(c.hatch.join(), (h.get(c.hatch.join()) ?? 0) + 1);
    ui.label(join(tr("AcceptsHatches"), ...[...h].flatMap(([k, n]) => [`\n${n} x `, ...comma(k.split(",").map(hatchName))])));
    ui.button(be("Back"), () => multiblockForm(player, m));
  });
}
/** Creative players may let the plain shape appear, as a help for trying things out. */
export function build(m, replace = false) {
  for (const c of m.missing(Infinity)) {
    if (!c.empty && !replace) continue;
    const b = m.dim.getBlock(c);
    b.setType(c.want[0]);
    if (c.state) for (const [k, v] of Object.entries(c.state)) b.setPermutation(b.permutation.withState(k, v));
  }
  m.touchShape();
}

// ------------------------------------------------------------------ where blocks are missing
const guides = new Map();                                 // player id -> {m, until}
const guide = (player, m) => guides.set(player.id, { m, until: system.currentTick + 600 });
const NEAR = 24;
/** Java draws the missing blocks as holograms while a wrench is held, and the places that accept the hatch in the hand. */
export function startGuide() {
  system.runInterval(() => {
    const all = liveControllers();
    if (!all.size) return;
    for (const player of world.getAllPlayers()) {
      const held = short(heldItem(player)?.typeId ?? ""), ht = MACHINES[held]?.ht, g = guides.get(player.id), p = player.location;
      if (g && (system.currentTick > g.until || g.m.matched || g.m.gone)) guides.delete(player.id);
      if (NS + held !== WRENCH && !ht && !g) continue;
      for (const m of all) {
        if (m.dim.id !== player.dimension.id || Math.abs(m.x - p.x) > NEAR || Math.abs(m.y - p.y) > NEAR || Math.abs(m.z - p.z) > NEAR) continue;
        if (ht) { for (const c of m.cells) if (c.hatch?.includes(ht)) mark(player, c, 0.3, 0.9, 1); }
        else if (!m.matched && (NS + held === WRENCH || g?.m === m)) {
          const l = m.missing(200);
          for (const c of l) if (!c.empty) mark(player, c, 1, 0.15, 0.1); else if (!ghost(player, c)) mark(player, c, 1, 0.8, 0.2);
          const at = aim(player, l);
          if (at) actionBar(player, join(at.empty ? "§e" : "§c", be("PutHere", wanted(at))));
        }
      }
    }
  }, 10);
  world.beforeEvents.playerLeave.subscribe(({ player }) => { guides.delete(player.id); });
}
function mark(player, c, r, g, b) {
  const v = new MolangVariableMap();
  v.setColorRGB("variable.color", { red: r, green: g, blue: b });
  try { player.spawnParticle(NS + "guide", { x: c.x + 0.5, y: c.y + 0.5, z: c.z + 0.5 }, v); } catch { /* chunk not loaded */ }
}
const GHOST = new Set(GHOSTS);
/** A see-through picture of the missing block. */
function ghost(player, c) {
  const id = c.want.find((x) => GHOST.has(x));
  if (!id) return false;
  try { player.spawnParticle(`${NS}ghost_${short(id.replace("minecraft:", ""))}`, { x: c.x + 0.5, y: c.y + 0.5, z: c.z + 0.5 }); } catch { /* chunk not loaded */ }
  return true;
}
/** The missing position the player looks at. */
export function aim(player, l) {
  const o = player.getHeadLocation(), d = player.getViewDirection();
  let best, bestT = 8;
  for (const c of l) {
    const v = [c.x + 0.5 - o.x, c.y + 0.5 - o.y, c.z + 0.5 - o.z], t = v[0] * d.x + v[1] * d.y + v[2] * d.z;
    if (t < 0 || t > bestT) continue;
    if ((v[0] - t * d.x) ** 2 + (v[1] - t * d.y) ** 2 + (v[2] - t * d.z) ** 2 < 0.3) { best = c; bestT = t; }
  }
  return best;
}

// ------------------------------------------------------------------ nuclear reactor
const MODES = ["NuclearFuelMode", "TemperatureMode", "NeutronAbsorptionMode", "NeutronFluxMode", "NeutronGenerationMode", "EuGenerationMode"];
const SCALE = ["§1", "§9", "§3", "§b", "§2", "§a", "§e", "§6", "§c", "§4"];
const shade = (f) => SCALE[Math.max(0, Math.min(SCALE.length - 1, Math.floor(f * SCALE.length)))];
const neutrons = (n) => Math.log(1 + 10 * Math.min(n, 8192)) / Math.log(81921);
function tileColor(h, mode) {
  const a = h.history.avg;
  switch (mode) {
    case 1: return shade(h.temp / NUCLEAR.maxTemp);
    case 2: return shade(neutrons(10 * (a[FAST_IN] + a[SLOW_IN])));
    case 3: return shade(neutrons(2 * (a[FAST_FLUX] + a[SLOW_FLUX])));
    case 4: return shade(neutrons(a[MADE]));
    case 5: return shade(Math.min(1, a[HEAT] / 16384));
    default: { const c = h.component(); return h.d.k === "nuclear_fluid_hatch" ? (c ? "§9" : "§3") : !c ? "§7" : c.fuel ? "§a" : c.max ? "§c" : "§6"; }
  }
}
const HOT = 100;
export function reactorForm(player, m) {
  let mode = 0, col = 0, row = Math.floor(m.size / 2);
  const size = m.size, tile = (i, j) => m.grid[(size - 1 - i) * size + (size - 1 - j)];
  const one = (v) => v.toFixed(1);
  show(player, be("ReactorOverview"), () => m.matched && m.size === size && !m.gone && player.isValid && inside(player, m), (ui) => {
    ui.choose(be("ReactorMode"), MODES.map((k) => tr(k)), () => mode, (v) => { mode = v; });
    ui.label(() => (mode === 0 ? be("ReactorLegend") : join(...SCALE.map((c) => c + "■"), "§r  ", be("LowToHigh"))));
    ui.label(() => {
      const l = [];
      for (let j = 0; j < size; j++) {
        let s = "";
        for (let i = 0; i < size; i++) { const h = tile(i, j); s += h ? (i === col && j === row ? "§f▣" : tileColor(h, mode) + "■") : i === col && j === row ? "§8▣" : "§0■"; }
        l.push(s);
      }
      return text(l.join("\n"));
    });
    const hot = cached(() => m.view.hatches.filter((h) => { const c = NUCLEAR_ITEMS[h.types[0]]; return h.n && h.counts[0] && c && h.temp + HOT > c.tmax; }).length, 10);
    ui.label(() => join("§c", be("TooHot", hot())), () => hot() > 0);
    ui.label(() => join(tr("EfficiencyNuclear", one((100 * m.efficiency.avg[0]) / (m.efficiency.avg[1] || 1))), "\n", tr("NuclearFuelEfficiencyTooltip", euT(m.efficiency.avg[0]), euT(m.efficiency.avg[1]))), () => m.efficiency.avg[1] > 0);
    ui.slide(be("Column"), 1, size, () => col + 1, (v) => { col = v - 1; });
    ui.slide(be("Row"), 1, size, () => row + 1, (v) => { row = v - 1; });
    ui.label(() => {
      const h = tile(col, row);
      if (!h) return be("NoHatchHere");
      const c = h.component(), a = h.history.avg, l = [h.n ? (h.counts[0] ? itemName(h.types[0]) : tr("Empty")) : join(fluidName(h.fluids[0].f), h.fluids[0].a ? ` ${num(h.fluids[0].a)} mB` : "")];
      if (h.left) l.push("\n", tr("RemAbsorption", num(h.left), num(c?.max ?? 0)));
      l.push("\n", tr("Temperature", Math.round(h.temp)));
      if (c?.tmax) l.push("\n§e", tr("MaxTemp", c.tmax), "§r");
      l.push("\n", tr("NeutronAbsorptionMode"), ": ", tr("NeutronsRate", one(a[FAST_IN] + a[SLOW_IN])), "\n", tr("NeutronFluxMode"), ": ", tr("NeutronsRate", one(a[FAST_FLUX] + a[SLOW_FLUX])), " (", tr("FastNeutron"), ` ${one(a[FAST_FLUX])}, `, tr("ThermalNeutron"), ` ${one(a[SLOW_FLUX])})`);
      if (c?.fuel) l.push("\n", tr("NeutronGenerationMode"), ": ", tr("NeutronsRate", one(a[MADE])), "\n§e", tr("ThermalEfficiency", one(efficiencyFactor(c.fuel, h.temp) * 100)), "§r");
      l.push("\n", tr("EuGenerationMode"), ": ", euT(a[HEAT]));
      return join(...l);
    });
    ui.button(be("OpenHatch"), () => { const h = tile(col, row); if (h) machineForm(player, h); }, () => !!tile(col, row));
    ui.button(be("Back"), () => multiblockForm(player, m));
  });
}
