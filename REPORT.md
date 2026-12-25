# Final report

Modern Industrialization Complete 1.1.0 for Minecraft Bedrock 1.26.70 or newer, ported from the Java mod Modern Industrialization 2.5.14.

**Tested on** Bedrock Dedicated Server 1.26.71.1 with simulated players. **Not tested:** any real game client, and real players over a network. The list of what to look at there is at the end of [LIMITATIONS.md](LIMITATIONS.md).

Row-by-row detail is in [CHECKLIST.md](CHECKLIST.md).

## Implemented

| Area | Amount | Notes |
|---|--:|---|
| Single-block machines | 41 | steam, electric, boilers, turbines, generators, pumps, replicator, configurable chest and tank |
| Storage units and transformers | 13 | all five voltage tiers |
| Multiblocks | 21 controllers | 33 shapes, 33 hatches; nuclear reactor with neutron and heat simulation |
| Machine recipes | 2,386 | in 24 recipe types |
| Crafting, smelting, blasting, smithing, forge hammer | 1,053 | 763 + 56 + 52 + 1 + 181 |
| Pipes and cables | 44 | item, fluid and energy; up to three kinds share a block |
| Tanks and barrels | 16 | contents stay in the item when picked up |
| Blocks, items | 278, 850 | 850 counts every item, blocks and hidden tool variants included |
| Fluids | 72 | virtual: tanks, pipes, machines and buckets |
| Ores | 20 features | same vein sizes, counts and heights as in Java |
| Advancements | 72 | shown in the guidebook |
| Tools and armour | hammers, drills, chainsaw, wrench, jetpack, gravichestplate, rubber and quantum armour, quantum sword | |
| Villager | industrialist | 5 levels, 23 trades |
| Languages | 13 | texts the mod does not translate are in English |

**Assets:** all block, item, fluid and interface textures of the mod, 111 animated textures, pipe and machine models, armour, 108 machine backgrounds, progress bars. The mod has no sound files of its own; it plays vanilla sounds, mapped to Bedrock names.

**Interfaces:** machine contents use the native container screen. Forms cover energy, tanks, progress, output sides, slot locks, capacity limits, upgrades and modules, pipes, multiblock shapes and missing blocks, the reactor, the forge hammer, tools, the guidebook and the recipe viewer.

## New in 1.1.0

| Function | Before |
|---|---|
| Comparators read tanks, barrels, storage units and large tanks | not possible |
| Pipes can be disguised as other blocks | not possible |
| Barrels store items with their own data: enchanted, damaged and named items, potions | refused |
| Item pipe filters tell apart items by their data, as in Java | by type only |
| The replicator copies items with everything in their data; filled shulker boxes are refused, as in Java | contents were left out |
| Recipe search in the mod's 13 languages | English only |
| Pipe priorities over the whole range of Java | -128 to 128 |
| Arrows on pipe ends and the colour of the fluid | not drawn |
| Missing multiblock blocks appear as pictures of the block | plain marks |
| This port's own texts in Brazilian Portuguese | English only |

## Gameplay tests

124 tests with about 5,700 checks in 16 suites (including `multiplayer`, below), plus the finished packs loaded in a world without experiments: no error or warning in the log.

| Suite | What it does | Result |
|---|---|---|
| `recipes` | Runs **all 2,386 machine recipes** and checks inputs, outputs and chances | passed |
| `crafting` | Runs all 763 crafting recipes in crafters, all 108 smelting and blasting recipes in furnaces, all 181 hammer recipes | passed |
| `controllers` | Every recipe multiblock in its real structure with hatches, up to 3 recipes each; every boiler, generator and pump; every fuel rod and reactor part | passed |
| `multiblocks` | All 33 shapes in several directions, hatches, reactor meltdown, pausing and resuming | passed |
| `coverage` | Every item, block, explosion drop, steam machine, storage unit, transformer, hatch, pipe, tank, barrel, bucket and advancement | passed |
| `factory` | One line from cold coal, water and raw iron over boiler, turbine, cable, pipes and three machines to plates in a chest | passed |
| `machines`, `pipes`, `players`, `gear`, `world`, `terrain` | Energy costs, filters, wrench, screens, tools, flight, trades, ores in fresh chunks | passed |
| `extras` | The functions new in 1.1.0 | passed |
| `persist` | Everything is still there after a server restart | passed |
| `perf` | 200 running machines and 600 pipes: 4.6 ms per tick on average, 8 ms at worst, of 50 available. The same with 200 of the pipes disguised | passed |

A separate check (`tools/validate.py`, 56 checks) walks from vanilla items and ores through all recipes: everything can be reached in survival except the 3 creative-only blocks.

Not run by a test: the one smithing recipe (netherite hammer), because simulated players cannot use a smithing table. Multiblock recipes ran on a stand-in block without energy limits; in the real structures, up to three recipes per controller ran.

## Multiplayer tests

With up to six simulated players on one server (`multiplayer` suite, passed):

- Two players use a wrench on the same tank, barrel or pipe in the same tick, or press the same button: everything is given out once.
- One player empties a barrel while another takes it down.
- Three players use upgrades, buckets and hammers on one block at the same time.
- Six players move items at random through machines, barrels, chests and pipes: 384 items before, 384 after.
- Players leave with a screen open.
- Two players have one screen open: both follow the machine.
- The same coordinates in two dimensions stay separate, and advancements go to the player who placed the controller.

## Faults found and fixed by the tests

The first one existed only while 1.1.0 was being made, the others before 1.0.0.

| Fault | Effect |
|---|---|
| A barrel put where another had been taken away received its contents again | Items were doubled |
| Explosions destroyed machines, hatches, casings and metal blocks without a drop | A creeper could delete a machine. 189 block types were affected |
| Bedrock's own copper nugget replaced the mod's | Copper nuggets made by hand did not work in the mod's recipes, including the guidebook |
| Barrel emptied and taken down in the same tick | Items were lost |
| Two players taking the motors out of a pipe at once | The second press caused a script error; nothing was lost or doubled |

## Remaining limitations

[LIMITATIONS.md](LIMITATIONS.md) has the full list. The ones players notice most:

- A machine has two screens, the container and a form, because packs cannot redesign container screens.
- Creative flight is moved by the server and less smooth on a slow connection.
- The recipe search finds items of the base game by English id only.
- Recipes for AE2, Create and Mekanism are left out, because those mods do not exist on Bedrock.
