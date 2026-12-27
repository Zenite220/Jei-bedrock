// Runs inside the test copy of Project Energistics (see run_bds.py) and does there what a player's hand would: puts a part on a cable and sets it.
import { system, world } from "@minecraft/server";
import { addPart, getParts, saveParts } from "./parts.js";
import { getNet, invalidateNets } from "./grid.js";
import { dimId } from "./util.js";

system.afterEvents.scriptEventReceive.subscribe(({ id, message }) => {
  const [dim, x, y, z, face, name, cfg] = JSON.parse(message);
  const block = world.getDimension(dim).getBlock({ x, y, z });
  if (id === "mitest:part") {
    addPart(block, face, name);
    Object.assign(getParts(dimId(block.dimension), x, y, z)[face].cfg, cfg);
    saveParts(dimId(block.dimension), x, y, z);
    invalidateNets();
  } else if (id === "mitest:list") {
    const net = getNet(block);
    system.sendScriptEvent("mianswer:list", JSON.stringify({ online: net.online, items: [...net.storage().list()] }));
  }
}, { namespaces: ["mitest"] });
