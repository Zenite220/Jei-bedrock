// Modular Routers Complete: an unofficial Bedrock port of Modular Routers by Des Herriott (MIT).
import { system, world } from "@minecraft/server";
import { NS, isControl, isRouter, keyOf, report } from "./common.js";
import { loadConfig, onConfigChange, registerConfigCommand } from "./config.js";
import { beforePlayerPlace, onBreak, onPlace } from "./drops.js";
import { registerEnergyEvents } from "./energy.js";
import { routerAt, routers, setRouterFactory } from "./registry.js";
import { Router } from "./router.js";
import { takeControls } from "./screen.js";
import { mayUse } from "./security.js";

setRouterFactory((block, key) => new Router(block, key));

system.beforeEvents.startup.subscribe(({ blockComponentRegistry, customCommandRegistry }) => {
  blockComponentRegistry.registerCustomComponent(`${NS}:router`, {
    onTick({ block }) {
      const router = routerAt(block);
      try {
        router.tick(block);
      } catch (e) {
        report(`router at ${router.key}`, e);
      }
    },
    beforeOnPlayerPlace: beforePlayerPlace,
    onPlace,
    onBreak,
  });
  registerConfigCommand(customCommandRegistry);
});

world.afterEvents.worldLoad.subscribe(() => {
  loadConfig();
  onConfigChange(() => { for (const r of routers.values()) r.invalidate(); });
});
registerEnergyEvents();

// ------------------------------------------------------------------ using a router
world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
  const { block, player } = event;
  if (!isRouter(block.typeId)) return;
  const router = routers.get(keyOf(block.dimension, block.location));
  // Sneaking with an item in hand is not "using" the router: it places a block against it, for example.
  if (!router || mayUse(router, player) || (player.isSneaking && event.itemStack)) return;
  event.cancel = true;
  if (!event.isFirstEvent) return;
  system.run(() => {
    if (!player.isValid) return;
    player.sendMessage({ rawtext: [{ text: "§c" }, { translate: `${NS}.chatText.security.accessDenied` }] });
    player.playSound(`${NS}.error`);
  });
});
world.afterEvents.blockContainerOpened.subscribe(({ block, openSource }) => {
  const player = openSource.entity;
  if (player?.typeId === "minecraft:player" && isRouter(block.typeId)) routerAt(block).screen.open(player);
});
world.afterEvents.blockContainerClosed.subscribe(({ block, closeSource }) => {
  const player = closeSource.entity;
  if (player && isRouter(block.typeId)) routerAt(block).screen.close(player);
});

// ------------------------------------------------------------------ control items never leave the screen
world.afterEvents.playerInventoryItemChange.subscribe(({ player, itemStack, beforeItemStack }) => {
  if (isControl(itemStack)) takeControls(player);
  if (beforeItemStack) for (const r of routers.values()) if (r.screen.isOpen) r.screen.noteLoss(player, beforeItemStack.typeId);
});
world.afterEvents.entitySpawn.subscribe(({ entity }) => {
  if (entity.isValid && entity.typeId === "minecraft:item" && isControl(entity.getComponent("minecraft:item")?.itemStack)) entity.remove();
});
world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  if (initialSpawn) takeControls(player);
});

// ------------------------------------------------------------------ Blast Upgrade
world.beforeEvents.explosion.subscribe((event) => {
  const blocks = event.getImpactedBlocks();
  const kept = blocks.filter((b) => !(isRouter(b.typeId) && routers.get(keyOf(b.dimension, b.location))?.upgradeCount("blast")));
  if (kept.length !== blocks.length) event.setImpactedBlocks(kept);
});

// Routers in unloaded chunks stop ticking. Their state is in the block, so the copy in memory can go.
system.runInterval(() => {
  for (const [key, r] of routers) if (system.currentTick - r.lastTick > 1200) routers.delete(key);
}, 600);
