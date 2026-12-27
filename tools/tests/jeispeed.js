// How long the recipe viewer of the machines takes for what a player does with it, in milliseconds of the server.
import { test, wait, log, layout, view, shut } from "./kit.js";
import { B } from "../data/jei.js";

layout.W = 24; layout.COLS = 4;
const took = (f) => { const a = Date.now(); f(); return Date.now() - a; };
const say = (o) => log("SPEED " + Object.entries(o).map(([k, l]) => { l.sort((a, b) => a - b); return `${k} ${l[l.length >> 1]} (max ${l[l.length - 1]})`; }).join(", "));

test("the viewer answers quickly", async (t) => {
  const p = t.player(5, 0, 7), m = t.put(5, 0, 5, "electric_compressor"), out = {}, note = (k, f) => (out[k] ??= []).push(took(f));
  const a = Date.now();
  await view(p, m);
  log(`SPEED first opening with its two ticks: ${Date.now() - a}`);
  await wait(40);
  const j = m.screen.jei;
  for (let k = 0; k < 20; k++) { note("turn a page", () => { j.press(B.next, { player: p }); m.screen.draw(); }); await wait(2); }
  for (let k = 0; k < 20; k++) { note("back a page", () => { j.press(B.prev, { player: p }); m.screen.draw(); }); await wait(2); }
  for (let k = 0; k < 20; k++) { note("a recipe", () => { j.press(B.items + k, { player: p }); m.screen.draw(); }); await wait(2); }
  note("close it", () => { j.close(); m.screen.draw(); });
  for (let k = 0; k < 20; k++) { note("nothing", () => { for (let n = 0; n < 20; n++) m.screen.poll(); }); await wait(1); }
  for (let k = 0; k < 6; k++) { await shut(m); await wait(2); note("open again", () => { m.home ?? 0; }); const b = Date.now(); await view(p, m); out["open again"].push(Date.now() - b); }
  say(out);
  const mid = (l) => l[l.length >> 1];
  t.ok(mid(out["turn a page"]) < 15 && mid(out["a recipe"]) < 20, "a click is done within a third of a tick");
});
