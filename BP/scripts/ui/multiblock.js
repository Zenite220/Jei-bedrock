// Screens of the multiblock controllers, and the guide that shows where blocks are missing.
import { system, world, MolangVariableMap } from "@minecraft/server";
import { NS, short, tr, join, num, energy, BE, bar, fluidName, itemName, heldItem, isCreative, actionBar } from "../core/util.js";
import { MACHINES } from "../data/machines.js";
import { GHOSTS } from "../data/shapes.js";
import { liveControllers, shapeCount, TANK_SIZES } from "../machines/multiblock.js";
import { near, crafterLines, boilerLines, moduleLines } from "./forms.js";
import { itemForm } from "./guide.js";
import { be, show } from "./panel.js";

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
  return show(player, { translate: `tile.${m.id}.name` }, () => near(player, m) || (m.matched && player.isValid && !m.gone && inside(player, m)), (ui) => {
    ui.label(() => (m.matched ? join("§a", tr("MultiblockShapeValid"), "  ", tr("MultiblockStatusActive"), ...(m.d.act ? [" ", be(m.active ? "Working" : "Idle")] : [])) : join("§c", tr("MultiblockShapeInvalid"))));
    const miss = cached(() => (m.matched ? [] : m.missing()), 10);
    ui.label(() => { const l = miss(); return l.length ? join(be("MissingCount", l.length), "\n", ...summary(l)) : ""; }, () => !m.matched);
    if (m.crafter) crafterLines(ui, m);
    if (m.burner) boilerLines(ui, m);
    if (m.d.prod) ui.label(() => join(tr("GeneratorCurrentEu", euT(m.produced)), "\n", tr("GeneratorMaxEu", euT(m.d.prod))));
    if (m.storedEu) ui.label(() => { const [e, c] = m.storedEu(); return join(tr("EnergyStored", tr("EuMaxed", energy(e), energy(c), "")), "\n", bar(e, c)); }, () => m.matched);
    if (m.kind === "large_tank") {
      const t = m.fluids[0];
      ui.label(() => join(fluidName(t.f), `\n${num(t.a / 1000)} / ${num(m.volume / 1000)} `, be("Buckets"), "\n", bar(t.a, m.volume)));
    }
    ui.line();
    shapeLines(ui, m);
    ui.button(be("BuildList"), () => materialsForm(player, m));
    ui.button(be("ShowMissing"), () => { guide(player, m); return false; }, () => !m.matched);
    if (isCreative(player)) ui.button(be("BuildCreative"), () => { build(m); return false; }, () => !m.matched);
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
  const back = () => multiblockForm(player, m), here = () => materialsForm(player, m);
  return show(player, tr("MultiblockMaterials"), () => near(player, m) || inside(player, m), (ui) => {
    for (const [id, k] of [[m.id, 1], ...m.materials()]) ui.item(id, join(`§e${k}x§r `, blockName(id)), () => itemForm(player, id, false, 0, 0, here));
    const h = new Map();
    for (const c of m.cells) if (c.hatch) h.set(c.hatch.join(), (h.get(c.hatch.join()) ?? 0) + 1);
    ui.label(join(tr("AcceptsHatches"), ...[...h].flatMap(([k, n]) => [`\n${n}x `, ...comma(k.split(",").map(hatchName))])));
  }, { back });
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
