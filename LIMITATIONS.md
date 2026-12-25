# Bedrock compatibility and limitations

What Bedrock can and cannot do for this port, and what is built instead. Target: Bedrock **1.26.70 or newer**, stable Script API only (`@minecraft/server` 2.12.0, `@minecraft/server-ui` 2.4.0), no experiments.

Everything below describes version 1.1.0 as it works now.

## Verification

| Marked | Meaning |
|---|---|
| **Measured** | Tried on a real Bedrock Dedicated Server 1.26.71.1 |
| **Documented** | From the official schemas, typings or changelog for 1.26.70 |
| **Client check** | Can only be confirmed in the game client, which could not be run here |

## Engine facts that shape the port

| Fact | Source | Consequence |
|---|---|---|
| Custom blocks can have a real container of 1 to 54 slots (55 is rejected) | Measured | Machine inventories are native: real items, saved with the world, shared by all players. The largest machine needs 27 slots |
| Breaking a block drops its container contents | Measured | Items need no scripted drop, which avoids duplication bugs |
| A block stores at most 1 KB of script data per add-on (900 characters fit, 2,000 fail) | Measured | Fluids, energy, progress and settings must be stored compactly per block |
| Container and script data survive a change of block state | Measured | Switching active/inactive or rotating never loses contents |
| World script data accepts strings of 32,000 characters | Measured | Pipe networks can be cached per world and rebuilt from the blocks |
| Vanilla hoppers neither fill nor empty custom containers | Measured (same test with a chest worked) | Hopper transfer is scripted, for hoppers next to loaded machines |
| Block ticks every tick work | Measured | Machines can run at 20 ticks per second as in Java |
| The server warns above 65,536 custom block permutations; the total is shared by all add-ons in the world | Measured | See the budget below |
| A vanilla comparator reads a custom block behind it that is a redstone source | Measured | Comparators can read tanks, barrels and storage units, see below |
| No custom liquid blocks | Documented | Fluids are virtual, see below |
| The connection trait covers horizontal directions only | Documented | Pipe connections are block states set by script |
| Container screens cannot be redesigned by packs, and the old UI format is being phased out | Documented | Split interface, see below |
| All faces of a block must use the same render method | Documented | Machine overlays use cut-out transparency; the original overlays have practically no half-transparent pixels, so nothing visible is lost |

### Permutation budget

The behaviour pack registers **24,136** block permutations, 37 % of the server's warning limit. A hatch offers its own casing and the 11 casings that finished multiblocks give to hatches, instead of every casing of the mod, and has no facing (as in Java). That is what keeps the number low. Tanks, barrels and storage units have extra states for comparators (6,000 of the total).

## Features and their alternatives

### Interface

| Java | Bedrock alternative | Difference |
|---|---|---|
| One screen per machine with slots, gauges and buttons | Items: the native container screen. Gauges, fluids, progress, settings: a form with live values and the original artwork | Two screens instead of one; slots appear in the standard grid, not at their original positions |
| Side configuration, slot locking, capacity limits, pipe filters | Forms opened with the wrench or from the machine form | Buttons and sliders instead of clicking on slots |
| Nuclear reactor grid | Form with an 8x8 overview | Refreshes live, no hover tooltips |
| JEI/REI recipe pages | Recipe viewer in the guidebook: recipes and uses of every item and fluid, search by name | Finds items of the mod by their name in all 13 languages, with or without accents. Items of the base game are found by English id only, because scripts cannot read translated names. "The item in your hand" works for everything |
| Forge hammer screen with a slot for the material and one for the hammer | Form: choose the material, how often, and the result | Uses the hammer in your hand or the first one you carry; without a hammer only the plain recipes are listed, as in Java |
| GuideME guidebook | Forms with the original text, pictures and recipes | The 21 interactive 3D scenes become a block list with a plan of each layer. Some pages still name JEI; the viewer in the book does that job. A translated page whose sections differ from the English one can have a paragraph above the recipe instead of below it |
| Key binding that switches the flight device or 3x3 mining | Sneak twice quickly | Bedrock add-ons cannot register keys. It switches the steam drill in the hand, otherwise the device on the back |
| Shift tooltips | Shown in the recipe viewer. Fuel, water, energy and modes of tools are lines on the item itself | Plain items show no description in the inventory |

### Fluids, tanks and pipes

| Java | Bedrock alternative | Difference |
|---|---|---|
| 72 fluid blocks | Virtual fluids in machines, tanks, pipes and buckets | None in survival: the buckets of the Java mod cannot be poured out either. Commands cannot place the fluids |
| Tank shows its contents | Helper entity `geometry.mi.tank_fluid` with a stepped fill level | Level moves in steps |
| Fluid visible inside pipes | The arrows on fluid pipes take the colour of the fluid; with a wrench, configuration card or pipe in the hand, a coloured ring appears around the pipe as well | Particles near the player instead of a filled pipe. Looking at a pipe with the wrench shows the amount and flow |
| Up to 3 pipes in one block | Single pipes are normal blocks; mixed ones become a bundle block drawn by an entity | Bundles cost more to render; the centre piece uses one common shape |
| Pipes tinted at run time | 190 pre-tinted textures | None visible |
| Pipes disguised as any block | Sneak and use the configuration card on a block, then use the card on a pipe. Sneak and use the wrench to take it off. 719 full blocks of the base game and the plain blocks of the mod | The game holds the real block there and the pipe works behind it. So sand and gravel can fall, grass can turn to dirt (the pipe stays disguised), and a crafting table still opens. Java offers a key to make all disguises see-through; here a mark shows on them while you hold the wrench, the card or a pipe |
| Arrows on pipe ends show in, out or both | Same, drawn as particles that turn towards you | Shown for the pipes nearest to you: within 8 blocks, or 16 with a wrench, configuration card or pipe in the hand. At most about 48 or 128 marks at once |

### Machines and world

| Java | Bedrock alternative | Difference |
|---|---|---|
| Multiblock hologram in the world | See-through pictures of the missing blocks, red marks at wrong ones, the name of the block needed where you look, a material list, and a build button in creative mode | Flat pictures that face you instead of whole ghost blocks |
| Hatches take the look of the finished multiblock | Block state per casing | Same result |
| Machines work in loaded chunks | Same; script-made ticking areas are capped (300 chunks by server default) | No chunk loading beyond Bedrock's rules |
| Barrel holding thousands of items | Count stored as script data, one visible slot | Same capacity |
| Tanks and barrels keep their contents when picked up | Contents are written to the dropped item by script | Same result |
| Ore veins `uniform` and custom counts | Bedrock features and feature rules | Same sizes, counts and heights; exact positions differ from a Java seed |
| Villager profession "industrialist" with the forge hammer as workstation | A jobless adult villager within 12 blocks of a forge hammer turns into an industrialist, a trader entity with the same 5 levels and trades | Bedrock add-ons cannot add professions. The entity does not breed, does not lose its job when the hammer is broken, is not turned into a zombie villager and gives no Hero of the Village gifts |
| Tags in crafting recipes | One recipe file per item of the tag (2,671 files for 1,053 recipes with the forge hammer) | Same results. Nine recipes use two such tags at once, for example glass and a fluid pipe: there, only one of the two may differ from the plain item |
| Advancements | Scripted, announced in chat, shown as a tree in the guidebook | Not in the platform's achievement screen |

### Differences in the core systems

| Java | Bedrock alternative | Difference |
|---|---|---|
| Comparators read tanks, barrels, storage units and large tanks | Same signal strength from 0 to 15 | The comparator must touch the block; Java also reads through one solid block. With two comparators on neighbouring sides, redstone dust on the other sides sees the signal too. As in Java, transformers and machines give none |
| Hoppers use the block's inventory directly | Script moves 1 item every 8 ticks, the hopper's normal speed | Works only for vanilla hoppers directly next to the block |
| Machines look for a recipe as soon as their inventory changes | Idle machines read their inventory every 4 ticks | A recipe can start up to 0.2 s later |
| Automatic output and input every tick | Every 4 ticks | Same amounts in practice |
| Tank level drawn exactly | 32 steps | Visual only |
| Contents of tanks and barrels drawn on the block or shown by Jade | Text above the hotbar while looking at the block | Text only |
| Mining a block with the wrong tool takes 100 ticks per hardness point | 60 ticks, the only base Bedrock offers | Faster without the right tool; nothing drops, as in Java |
| Explosions drop blocks by the loot rules, with some loss | Every block of the mod drops itself, ore drops raw metal | No loss, no experience |
| `/setblock … destroy` drops the block | Blocks that need a pickaxe drop nothing | Bedrock gives the command no tool. Mining and explosions are not affected |
| The mod has the only copper nugget | Bedrock has its own by now, and its recipe wins: a copper ingot gives the vanilla nugget | The mod's recipes accept both kinds |

### Tools, armour and attributes

| Java | Bedrock alternative | Difference |
|---|---|---|
| Quantum armour cancels damage (25 % per worn part) | Scripted in the damage event | Same chance |
| Quantum sword, infinite damage | Scripted | Same |
| Jetpack | Scripted: hold jump to rise; sprint and hold jump to glide where you look | Replaces the elytra flight of the Java item |
| Creative flight of the gravichestplate and the quantum chestplate | Scripted: jump twice to start and stop, jump to rise, sneak to sink | Bedrock gives scripts no flight ability, so the server moves the player. With a slow connection this is less smooth than real creative flight |
| Digging speed and damage depend on the fuel in the tool | Hidden variants of the tool, one per fuel and mode; the item changes by itself | Holding a tool while it changes shows a short swap |
| Steam drill in 3x3 mode takes as long as the nine blocks | Takes as long as the block in the middle; burns fuel for all nine | Faster on mixed walls |
| Steam drill and storage unit are filled by clicking them in the inventory | Screen of the item, opened by using it | Forms instead of cursor clicks |
| Chainsaw shears anything that can be sheared | Sheep, snow golems and mooshrooms | Bogged cannot be sheared by script |
| Rubber boots and helmet absorb falls and wall hits | Scripted | Same |
| Singularity item animation | First frame only | Bedrock item icons cannot be animated |

### Multiplayer

All state lives on the server, so every player sees the same machine. Bedrock-specific details:

| Situation | What happens |
|---|---|
| Several players have one machine open and one puts an item where it does not belong | The item comes back at once, but to the player who opened the machine first: Bedrock does not tell scripts who moved it |
| A player moves items while a recipe finishes | Machines re-read their slots in the tick they take or give items, so nothing is lost or doubled |
| Two players change the same setting | The last change counts, and both screens show it |
| The player who placed a multiblock is offline when it forms | Nobody gets the advancement |

## Not portable

- Recipes and textures for AE2, Create and Mekanism: 232 recipes and 4 optional outputs. Those mods do not exist on Bedrock.
- One packer recipe for the furnace minecart, an item Bedrock does not have.
- Shaders.
- Animated item icons and entries in the controls menu: packs cannot add either.
- The `en_AU` translation; Bedrock has no such language.
- The nuke and industrial TNT are ordinary blocks in the original mod as well. They do not explode in either version.

## Small intentional differences

- Active machine faces are pre-composited: in Java the glowing layer is drawn over the idle one, here they are one texture (26 textures).
- Java does not rotate the active top overlay with the machine. The port rotates it.
- Generated furnace recipes follow the Java 1.21.1 smelting list. Smelting recipes that only Bedrock has are not added to the machines.
- Missing translations use English text. The texts this port adds are in English and Brazilian Portuguese.

## Still to be checked in the game client

No game client could run here, and the free client library for tests cannot use the connection type of this server version (NetherNet over HTTP signalling). So no player has joined over a real network either. The converted geometry was drawn with a small off-line renderer and looked right, but only the client can confirm:

1. Mirroring of machine and pipe models left to right, and orientation of the top and bottom faces.
2. Flicker between machine overlays and casing; the overlays sit 0.03 to 0.12 pixels above it.
3. Armour on the player (8 attachables).
4. Five vanilla sound names that could not be confirmed on the server (marked in the checklist).
5. Animation speed of the 111 animated block textures.
6. Machine and pipe screens. On the server, every screen was opened, its live values and buttons were driven by script and the results checked, but how it looks and feels on keyboard, touch and controller was not.
7. The entities that draw tank contents and blocks with two or three pipes: position, brightness and transparency.
8. The industrialist: it uses the model, animations and clothes of the game's own villager by name, and those names are only in the client's files.
9. How flying with the jetpack, gravichestplate and quantum chestplate feels, and the fuel bar on tools.
10. Guidebook pictures and long pages on small screens.
11. Container window titles and slot layout, and whether items pushed back out of an output slot feel right with real network delay.
12. Particles: arrows and rings on pipes (position, direction, size) and the pictures of missing multiblock blocks.
13. Pipes disguised as see-through blocks such as glass: the pipe is drawn by an entity inside the block.
14. Several real players over a real network connection: joining, downloading the resource pack, and two people at one machine.
