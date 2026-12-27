// Modern Industrialization Complete, unofficial Bedrock port by Daniel.
// Original mod (c) Azercoco & Technici4n, MIT License: see LICENSE and NOTICE.md.
import { system, world } from "@minecraft/server";
import { MACHINES, STORAGE } from "./data/machines.js";
import { PIPES } from "./data/pipes.js";
import { NS, FACE, short, absToRel, horizontalDirection, viewDirection, OPP, DIR_NAME } from "./core/util.js";
import { register, instAt, heartbeat, blockBroken, startLoop, lookup, BOXED } from "./core/world.js";
import { KINDS } from "./machines/registry.js";
import { Tank, Barrel, OPEN } from "./storage/storage.js";
import { startCamouflage } from "./pipes/camouflage.js";
import { PipeHost, BUNDLE, STATION } from "./pipes/host.js";
import { registerEvents, useEmptyHanded, clearCard, usedBlockJustNow } from "./player/interact.js";
import { registerOres } from "./player/ores.js";
import { registerGear, setGearForm, useGear } from "./player/gear.js";
import { registerProgress } from "./player/progress.js";
import { hireAt } from "./player/industrialist.js";
import { warmUp } from "./ui/jei.js";
import { gearForm } from "./ui/gear.js";
import { forgetReader } from "./ui/book.js";
import { startTablets, useBook } from "./ui/tablet.js";
import { toggleModule, REDSTONE_MODULE } from "./player/modules.js";
import { startForms } from "./ui/panel.js";
import { startMarks } from "./player/marks.js";
import { startGuide } from "./ui/multiblock.js";
import { startScreens } from "./ui/screen.js";
import { joinRecipes } from "./compat/join.js";
import { startEnergy } from "./compat/energy.js";
import { startMekanism } from "./compat/mekanism.js";
import { startPneumatic } from "./compat/pneumatic.js";
import { hoppersAtTrash } from "./core/hoppers.js";
import { startPipez } from "./compat/pipez.js";
import { startAe2, Tunnel } from "./compat/ae2.js";
import { TUNNEL } from "./data/ae2.js";
import { LIQUID, registerLiquids } from "./player/liquids.js";

for (const [id, d] of Object.entries(MACHINES)) for (const end of d.pz ? ["", BOXED] : [""]) register(NS + id + end, (b) => new KINDS[d.k](b));
for (const [id, d] of Object.entries(STORAGE)) if (d.k === "barrel" && !d.cr) register(NS + id + OPEN, (b) => new Barrel(b));
for (const [id, d] of Object.entries(STORAGE)) register(NS + id, d.k === "tank" ? (b) => new Tank(b) : (b) => new Barrel(b));
for (const id of Object.keys(PIPES)) register(NS + id, (b) => new PipeHost(b));
register(BUNDLE, (b) => new PipeHost(b));
register(STATION, (b) => new PipeHost(b));
register(TUNNEL, (b) => new Tunnel(b));

const common = {
  onTick: (e) => heartbeat(e.block),
  onPlace: (e) => { const i = instAt(e.block); i?.neighbourChanged?.(); i?.placedAgain?.(); },
  onBreak: (e) => blockBroken(e.block, e.entitySource?.typeId === "minecraft:player" ? e.entitySource : undefined),
};
const changed = (e) => { const i = lookup(e.block.dimension.id, e.block.x, e.block.y, e.block.z); if (i?.neighbourChanged) i.neighbourChanged(); else i?.forgetNeighbours(); };

system.beforeEvents.startup.subscribe(({ blockComponentRegistry, itemComponentRegistry }) => {
  blockComponentRegistry.registerCustomComponent(NS + "machine", {
    ...common,
    onNeighborChanged: changed,
    /** OrientationComponent.onPlaced: the front looks at the player, the output points away from them. */
    beforeOnPlayerPlace: (e) => {
      const d = MACHINES[short(e.permutationToPlace.type.id)];
      if (!d) return;
      const facing = d.face ? OPP[horizontalDirection(e.player)] : 2;
      let p = e.permutationToPlace;
      if (d.face) p = p.withState("minecraft:cardinal_direction", DIR_NAME[facing]);
      if (d.out) p = p.withState("mi:output", absToRel(viewDirection(e.player), facing));
      e.permutationToPlace = p;
    },
  });
  blockComponentRegistry.registerCustomComponent(NS + "redstone", { onRedstoneUpdate: (e) => { const i = instAt(e.block); if (i) i.power = e.powerLevel; } });
  blockComponentRegistry.registerCustomComponent(NS + "screen", { onPlayerInteract: (e) => { if (e.player) useEmptyHanded(e.player, e.block, FACE[e.face], e.faceLocation ?? { x: 0.5, y: 0.5, z: 0.5 }); } });
  blockComponentRegistry.registerCustomComponent(NS + "forge_hammer", { onTick: (e) => { hireAt(e.block); } });
  blockComponentRegistry.registerCustomComponent(NS + "pipe", { ...common, onNeighborChanged: changed });
  blockComponentRegistry.registerCustomComponent(NS + "liquid", LIQUID);
  blockComponentRegistry.registerCustomComponent(NS + "trash", { onTick: hoppersAtTrash });
  itemComponentRegistry.registerCustomComponent(NS + "tool", {
    onUse: ({ source, itemStack }) => {
      if (itemStack?.typeId === REDSTONE_MODULE) { if (!usedBlockJustNow(source)) toggleModule(source); }
      else if (itemStack?.typeId === NS + "config_card") clearCard(source);
      else if (itemStack?.typeId === NS + "guidebook") useBook(source);
      else if (!usedBlockJustNow(source)) useGear(source, itemStack);
    },
  });
});

world.afterEvents.worldLoad.subscribe(joinRecipes);
world.afterEvents.worldLoad.subscribe(registerLiquids);
world.afterEvents.worldLoad.subscribe(() => system.runTimeout(() => system.runJob(warmUp()), 100));      // the lists of the recipe viewer
startEnergy();
startMekanism();
startPneumatic();
startAe2();
startPipez();
registerEvents();
registerOres();
setGearForm(gearForm);
registerGear();
registerProgress();
startForms();
startTablets();
world.beforeEvents.playerLeave.subscribe(({ player }) => forgetReader(player.id));
startGuide();
startScreens();
startCamouflage();
startMarks();
startLoop();
