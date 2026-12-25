# Bedrock compatibility and limitations

What Bedrock can and cannot do for this port, and what is built instead. Target: Bedrock **1.26.70 or newer**, stable Script API only (`@minecraft/server` 2.12.0, `@minecraft/server-ui` 2.4.0), no experiments.

Status: this is the Phase 1 design. "Alternative" describes what Phases 2 and 3 will build; none of it is in the game yet.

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
| No custom liquid blocks | Documented | Fluids are virtual, see below |
| The connection trait covers horizontal directions only | Documented | Pipe connections are block states set by script |
| Container screens cannot be redesigned by packs, and the old UI format is being phased out | Documented | Split interface, see below |
| All faces of a block must use the same render method | Documented | Machine overlays use cut-out transparency; the original overlays have practically no half-transparent pixels, so nothing visible is lost |

### Permutation budget

A test pack with every block of the mod, all facings, active states, output sides, auto-extract flags and casings registers **50,681** permutations and loads without errors or warnings. That is 77 % of the limit before any other add-on. 30,720 of them come from the item and fluid hatches alone, because each can copy 16 casings, so Phase 2 must reduce those first (for example, by offering a hatch only the casings its tier can appear in).

## Features and their alternatives

### Interface

| Java | Bedrock alternative | Difference |
|---|---|---|
| One screen per machine with slots, gauges and buttons | Items: the native container screen. Gauges, fluids, progress, settings: a form with live values and the original artwork | Two screens instead of one; slots appear in the standard grid, not at their original positions |
| Side configuration, slot locking, capacity limits, pipe filters | Forms opened with the wrench or from the machine form | Buttons and sliders instead of clicking on slots |
| Nuclear reactor grid | Form with an 8x8 overview | Refreshes live, no hover tooltips |
| JEI/REI recipe pages | Searchable recipe viewer in the guidebook | No click-through from the inventory |
| GuideME guidebook | Forms with the original text and pictures | The 21 interactive 3D scenes are left out |
| Key bindings (toggle flight, 3x3 mining) | Sneak-use of the item, or a form | Bedrock add-ons cannot register keys |
| Shift tooltips | Description lines on the item | Always visible |

### Fluids, tanks and pipes

| Java | Bedrock alternative | Difference |
|---|---|---|
| 72 fluid blocks | Virtual fluids in machines, tanks, pipes and buckets | Mod fluids cannot be poured into the world |
| Tank shows its contents | Helper entity `geometry.mi.tank_fluid` with a stepped fill level | Level moves in steps |
| Fluid visible inside pipes | Not shown; the wrench displays contents and flow | Visual only |
| Up to 3 pipes in one block | Single pipes are normal blocks; mixed ones become a bundle block drawn by an entity | Bundles cost more to render; the centre piece uses one common shape |
| Pipes tinted at run time | 190 pre-tinted textures | None visible |
| Pipes disguised as any block | Not possible | Feature dropped |

### Machines and world

| Java | Bedrock alternative | Difference |
|---|---|---|
| Multiblock hologram in the world | Particles or outline at missing blocks, plus a build list | Less detailed than ghost blocks |
| Hatches take the look of the finished multiblock | Block state per casing | Same result, limited by the budget above |
| Machines work in loaded chunks | Same; script-made ticking areas are capped (300 chunks by server default) | No chunk loading beyond Bedrock's rules |
| Barrel holding thousands of items | Count stored as script data, one visible slot | Same capacity |
| Block keeps contents when picked up | Block data copied to the item by loot function | Subject to the same 1 KB limit |
| Ore veins `uniform` and custom counts | Bedrock features and feature rules | Same sizes, counts and heights; exact positions differ from a Java seed |
| Villager profession "industrialist" | Trades through a separate trader entity | Bedrock add-ons cannot add villager professions |
| Advancements | Scripted, announced in chat, listed in the guidebook | Not in the platform's achievement screen |

### Tools, armour and attributes

| Java | Bedrock alternative | Difference |
|---|---|---|
| Quantum armour cancels damage (25 % per worn part) | Scripted in the damage event | Same chance |
| Quantum sword, infinite damage | Scripted | Same |
| Jetpack and gravichestplate flight | Scripted movement and flight ability | Hover feel differs slightly |
| Rubber boots and helmet absorb falls and wall hits | Scripted | Same |
| Singularity item animation | First frame only | Bedrock item icons cannot be animated |

## Not portable

- Recipes and textures for AE2, Create and Mekanism: 232 recipes and 4 optional outputs. Those mods do not exist on Bedrock.
- One packer recipe for the furnace minecart, an item Bedrock does not have.
- Shaders.
- The `en_AU` translation; Bedrock has no such language.
- The nuke and industrial TNT are ordinary blocks in the original mod as well. They do not explode in either version.

## Small intentional differences

- Active machine faces are pre-composited: in Java the glowing layer is drawn over the idle one, here they are one texture (26 textures).
- Java does not rotate the active top overlay with the machine. The port rotates it.
- Generated furnace recipes follow the Java 1.21.1 smelting list. Smelting recipes that only Bedrock has are not added to the machines.
- Missing translations use English text.

## Still to be checked in the game client

The converted geometry was drawn with a small off-line renderer and looked right, but only the client can confirm:

1. Mirroring of machine and pipe models left to right, and orientation of the top and bottom faces.
2. Flicker between machine overlays and casing; the overlays sit 0.03 to 0.12 pixels above it.
3. Armour on the player (8 attachables).
4. Five vanilla sound names that could not be confirmed on the server (marked in the checklist).
5. Animation speed of the 111 animated block textures.
6. Live forms on touch and controller.
