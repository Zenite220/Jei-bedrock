// Modular Routers Complete: an unofficial Bedrock port of Modular Routers by Des Herriott (MIT).
import { system, world } from "@minecraft/server";
import { NS, isControl, isRouter, keyOf, report } from "./common.js";
import { loadConfig, onConfigChange, registerConfigCommand } from "./config.js";
import { beforePlayerPlace, onBreak, onPlace } from "./drops.js";
import { registerEnergyEvents } from "./energy.js";
import { routerAt, routers, setRouterFactory } from "./registry.js";
import { Router } from "./router.js";
import { takeControls } from "./screen.js";
import { session } from "./forms.js";
import { selectModuleScreen } from "./screens.js";
import { mayUse } from "./security.js";
import { registerActivator } from "./activator.js";
import { registerCrafting } from "./craft.js";
import { registerFluidAndEnergy } from "./fluid.js";
import { registerHoppers } from "./hoppers.js";
import { registerMarkers } from "./effects.js";
import { registerPickup } from "./pickup.js";
import { registerTransport } from "./transport.js";
import { registerItemUse, registerUseEvents } from "./use.js";
import { registerWorldModules } from "./world.js";

setRouterFactory((block, key) => new Router(block, key));

system.beforeEvents.startup.subscribe(({ blockComponentRegistry, itemComponentRegistry, customCommandRegistry }) => {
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
  registerItemUse(itemComponentRegistry);
  registerConfigCommand(customCommandRegistry);
});

world.afterEvents.worldLoad.subscribe(() => {
  loadConfig();
  onConfigChange(() => { for (const r of routers.values()) r.invalidate(); });
});
registerEnergyEvents();
registerTransport();
registerWorldModules();
registerActivator();
registerFluidAndEnergy();
registerPickup();
registerHoppers();
registerMarkers();
registerUseEvents();
registerCrafting();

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
  if (!player || !isRouter(block.typeId)) return;
  const { screen } = routerAt(block);
  if (screen.close(player) && player.isValid) session(player, () => selectModuleScreen(player, block)).catch((e) => report("screen", e));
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

// Withers and the Ender Dragon break blocks without an explosion. Protected routers near one keep a copy of their contents.
system.runInterval(() => {
  const strong = [...routers.values()].filter((r) => r.upgradeCount("blast"));
  if (!strong.length) return;
  const mobs = [...new Set(strong.map((r) => r.dimension))].flatMap((d) => ["wither", "ender_dragon"].flatMap((m) => d.getEntities({ type: `minecraft:${m}` })));
  for (const mob of mobs) {
    const { x, y, z } = mob.location;
    for (const r of strong) {
      const l = r.location;
      if (r.dimension.id === mob.dimension.id && Math.max(Math.abs(l.x - x), Math.abs(l.y - y), Math.abs(l.z - z)) < 32) r.guarded = system.currentTick + 15;
    }
  }
}, 5);

// Routers in unloaded chunks stop ticking. Their state is in the block, so the copy in memory can go.
system.runInterval(() => {
  for (const [key, r] of routers) if (system.currentTick - r.lastTick > 1200) routers.delete(key);
}, 600);
