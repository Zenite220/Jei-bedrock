// What Java draws on the pipes themselves: arrows at the ends (in, out, both) and the fluid inside. Here these are particles,
// sent only to the player who is close enough: a few blocks normally, further with a tool or pipe in the hand.
import { MolangVariableMap, system, world } from "@minecraft/server";
import { FLUIDS } from "../data/fluids.js";
import { PIPES } from "../data/pipes.js";
import { SHAPES } from "../data/pipe_shapes.js";
import { NS, short, DX, DY, DZ, heldItem } from "../core/util.js";
import { IN, IN_OUT } from "../pipes/network.js";
import { hosts } from "../pipes/host.js";
import { seeThrough } from "../pipes/camouflage.js";

const NEAR = 8, FAR = 16, MOST = 48, MOST_TOOL = 128;
const PLAIN = { red: 1, green: 1, blue: 1 }, HIDDEN = { red: 0.3, green: 0.9, blue: 1 };
const colors = new Map();
function colorOf(fluid) {
  let c = colors.get(fluid);
  if (!c) {
    const v = FLUIDS[fluid]?.c ?? 0xffffff;
    // dark fluids such as crude oil are lifted a little, or the mark would be black on black
    c = { red: 0.15 + 0.85 * (v >> 16) / 255, green: 0.15 + 0.85 * ((v >> 8) & 255) / 255, blue: 0.15 + 0.85 * (v & 255) / 255 };
    colors.set(fluid, c);
  }
  return c;
}
const looks = new Map();
/** The variables of a mark. There are only a few different ones, so each is made once. */
function lookOf(color, dir) {
  const k = `${color.red},${color.green},${color.blue}|${dir ? `${dir.x},${dir.y},${dir.z}` : ""}`;
  let v = looks.get(k);
  if (!v) {
    looks.set(k, (v = new MolangVariableMap()));
    v.setColorRGB("variable.color", color);
    if (dir) v.setVector3("variable.dir", dir);
  }
  return v;
}
const middle = (b) => [(b[0] + b[3]) / 32, (b[1] + b[4]) / 32, (b[2] + b[5]) / 32];

/** -> [particle, position, colour, direction?] for one block with pipes */
export function marksOf(host, eye, tool) {
  const l = [], o = [host.x, host.y, host.z], at = (p) => ({ x: o[0] + p[0], y: o[1] + p[1], z: o[2] + p[2] });
  if (host.cover && !seeThrough(host.cover)) {
    if (!tool) return l;
    // in front of the block, on the line to the eye
    const c = host.pos, v = [eye.x - c.x, eye.y - c.y, eye.z - c.z], k = 0.56 / Math.max(...v.map(Math.abs), 0.56);
    return [["pipe_fluid", { x: c.x + v[0] * k, y: c.y + v[1] * k, z: c.z + v[2] * k }, HIDDEN]];
  }
  host.nodes.forEach((n, slot) => {
    if (n.kind === "electricity") return;
    const fluid = n.kind === "fluid" && n.net?.amount > 0 ? n.net.fluid : "", color = fluid ? colorOf(fluid) : PLAIN;
    if (fluid && tool) l.push(["pipe_fluid", at(middle(SHAPES[slot][0][0])), color]);
    for (const k of Object.keys(n.conns)) {
      const d = +k, m = n.conns[d].m, c = middle(SHAPES[slot][1][d][1][0]), v = [DX[d], DY[d], DZ[d]], both = m === IN_OUT ? 0.1 : 0;
      const put = (s, off) => l.push(["pipe_arrow", at(c.map((x, i) => x + v[i] * off)), color, { x: v[0] * s, y: v[1] * s, z: v[2] * s }]);
      if (m === IN || both) put(1, both);                     // into the block
      if (m !== IN) put(-1, -both);                           // out of the block
    }
  });
  return l;
}
/** Pipe blocks a player gets marks for, nearest first. */
export function hostsNear(player, tool) {
  const p = player.location, r = tool ? FAR : NEAR, id = player.dimension.id, l = [];
  for (const h of hosts) {
    if (h.dim.id !== id) continue;
    const x = h.x + 0.5 - p.x, y = h.y - 0.5 - p.y, z = h.z + 0.5 - p.z, s = x * x + y * y + z * z;
    if (s <= r * r) l.push([s, h]);
  }
  return l.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}
export const isPipeTool = (id) => id === NS + "wrench" || id === NS + "config_card" || (!!id?.startsWith(NS) && !!PIPES[short(id)]);

export function drawMarks() {
  if (!hosts.size) return;
  for (const player of world.getAllPlayers()) {
    const tool = isPipeTool(heldItem(player)?.typeId), eye = player.getHeadLocation();
    let left = tool ? MOST_TOOL : MOST;
    for (const h of hostsNear(player, tool)) {
      for (const [name, pos, color, dir] of marksOf(h, eye, tool)) {
        try { player.spawnParticle(NS + name, pos, lookOf(color, dir)); } catch { /* chunk not loaded */ }
        left--;
      }
      if (left <= 0) break;
    }
  }
}
export const startMarks = () => void system.runInterval(drawMarks, 20);
