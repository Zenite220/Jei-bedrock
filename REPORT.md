# Final report

Modern Industrialization Complete 1.20.0 for Minecraft Bedrock 1.26.70 or newer, ported from the Java mod Modern Industrialization 2.5.14.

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
| Blocks, items | 332, 850 | 54 of the blocks are liquids; 850 counts every item, blocks and hidden tool variants included |
| Fluids | 72 | in tanks, pipes, machines and buckets; the 54 liquids can also be poured on the ground |
| Ores | 20 features | same vein sizes, counts and heights as in Java |
| Advancements | 72 | shown in the guidebook |
| Tools and armour | hammers, drills, chainsaw, wrench, jetpack, gravichestplate, rubber and quantum armour, quantum sword | |
| Villager | industrialist | 5 levels, 23 trades |
| Languages | 14 | English and Portuguese complete (`pt_BR`, `pt_PT`); texts the mod does not translate into the others are in English |

**Assets:** all block, item, fluid and interface textures of the mod, 165 animated textures, pipe and machine models, armour, 108 machine backgrounds, progress bars. The mod has no sound files of its own; it plays vanilla sounds, mapped to Bedrock names.

**Interfaces:** 107 machine screens in JSON UI with the backgrounds, positions, gauges, buttons and tooltips of the Java mod. Machine details (output side, capacity limits, missing blocks), pipes, the forge hammer, tools, the guidebook, the recipe viewer, the search and the advancements have windows of their own in the look of the mod.

## New in 1.29.0

Fluid pipes did not move anything from one machine to another: they did not connect to machines without the wrench, and a new connection only put in. Now they connect to machines by themselves and take and give there; cables and fluid pipes also connect to a machine placed beside them later. This differs from the Java mod, on the wish of a player. Connections to tanks, and all item pipes, work as before. Pipes already in a world keep their settings.

## New in 1.28.0

The + button moved items that were not in the inventory. In creative mode it created what was missing, which let resources be farmed for free; it now works there as in survival, and moves only what the player carries.

## New in 1.25.0

A smaller download, 9.3 MB instead of 10.4, with the same files. The packager writes the pictures again without loss (checked pixel by pixel, also under transparent ones) and compresses the archive harder. Nothing turns grey, and blocks, items and entities keep their kind of colour.

## New in 1.24.0

A player reported that the recipe viewer in the machines and the button in the pause menu do nothing. Both had one thing in common since 1.17.0: what they open was made by a `factory` whose length the interface worked out itself, a use the game has no example of. This is the likely cause, not a proven one, because the interface can only be seen in the game.

- All parts of the screens stand there from the start again, as in 1.16.0, and only hide. `tools/validate.py` no longer lets such a factory in.
- A machine holds only the pages for its own recipes, so its screen stays under the limit of 3,000 parts set in 1.17.0. The guidebook (about 3,400) and the pause menu (about 6,700) are heavier than in 1.23.0, lighter than in 1.16.0.

## New in 1.23.0

Faults seen on a real device, and wishes of the author.

- **Purple and black squares after a click** in machine screens: the packager had left out pictures whose names the interface puts together from two parts (pressed buttons, heat bars, the zeros of numbers), since 1.17.0. They are back, and the packager now stops if a picture that is named is neither in the pack nor in the game.
- **The industrialist had no clothes texture**: the path of the game's picture for the plains was wrong.
- **Nothing of other add-ons is shown** while they are not there: the ME wires and the P2P tunnel have left the creative inventory, and the guide in the pause menu no longer has a chapter about other add-ons. The recipes were already hidden without them. Bedrock cannot add items to the creative inventory while a world runs, so with AE2 the wires are crafted; `/give` does not know them either.
- **+ in creative mode** fills the machine without the items in the inventory.
- **Touch, creative mode**: one tap on a machine no longer takes the button "Open" away; two quick taps do, to break the machine.
- Multiblocks keep their hatches awake themselves, so a device that is behind with its ticks cannot break up a structure (a precaution: the fault could not be reproduced on the server).
- A gap in the game's list of players, while somebody leaves, no longer causes errors.
- The showcase world (`tools/world/`) has packs with ids of their own, so an older installed version cannot get in between; joined cables and pipes; signs in Portuguese; no liquids as blocks in the barrels.

## New in 1.22.0

**The recipe viewer (JEI) is only in the machines, and each shows only its own recipes.** This was the wish of the author.

- It is gone from the inventory, the crafting table, chests, furnaces and all other screens of the game, which look like the game made them again. The download is a quarter smaller.
- The list beside a machine holds what that machine makes, or burns; recipes lead to nothing that other machines do. Saved recipes show in the machines that make them. + and Save work as before.
- Blocks without recipes (chests, tanks, hatches, boilers) have no list at all.
- With Mekanism there are no longer two lists in the inventory, so the last optional extra file is gone too.

## New in 1.21.0

**No extra packs for Mekanism and Applied Energistics 2 any more.** Their 221 and 289 crafting recipes are in the main pack and work by themselves when the other add-on is in the world. Without it the game leaves them out; a new test tries all of them in such a world. Only one optional file is left, a small resource pack for people who see the recipe lists of both add-ons in the inventory and want only the one of Mekanism.

## New in 1.20.0

**Works together with Pipez** for Bedrock by JakeF0xx: its item pipes put ingredients into machines and take only products out, and reach barrels, hatches and the item pipes of this mod; its energy pipes join generators, storage units and machines; a cauldron joins its fluid pipes with those of this mod. Nothing changes in a world without it.

**Ten new rounds of tests**, one for each area of the mod, found these faults, which are corrected:

- Closing the world could cost running machines the ingredients they were working on, and boilers and replicators the item just used.
- The same within the last second for barrels, tanks and settings. They are now also written when the world closes and when a chunk unloads at once.
- After loading a world, filters and barrels did not recognise undamaged tools, armour and bows as the same.
- Machines that switched on and off several times a second, or stood beside a comparator with a changing signal, stood still for about an eighth of the time.
- Empty drills, chainsaws, storage units, jetpacks and gravichestplates broke for good after a few blows.
- About 110 new pipes in one tick (`/fill`) stopped the server.
- Machine screens: with two players at a machine, items that did not fit went to the wrong one; an item put on a button or into the list right before closing was lost; two quick actions could overwrite an item; a picture could count as a real item.
- Crafting with a water or lava bucket did not give the bucket back.
- Hoppers did not work with barrels and the trash can.
- Item pipes took at most one stack at a time from barrels, whatever the motors.
- Tanks and the trash can as items did nothing on a tank; tanks could not be locked; two clicks with the wrench emptied a creative barrel; barrels and tanks forgot their name.
- The 3x3 drill destroyed spawners, bells and other blocks Java leaves alone.
- Crimson and warped wood burned as fuel.
- A redstone module set to a low signal forgot it when its machine was broken, and could not be swapped for one set to high.
- A multiblock rebuilt for another product could wait forever for room for the old one.
- A book used on an ore of this mod becomes the guidebook, and lignite coal makes campfires.
- Wrong facts and words in the guidebook, and names like "Minecraft:Stone Bricks" in the recipe list.

## New in 1.19.0

What was missing between this mod and Applied Energistics 2 (Project Energistics):

- An import bus without a filter takes only the products of a machine, never its ingredients.
- Its buses reach barrels.
- Item pipes join its import, storage and export buses, and take what interfaces and pattern providers push out, without a chest in between.
- An extra pack brings the 17 crafting table recipes for ME wires, with cables of every colour.

An ME interface itself still takes nothing from other add-ons, and the eight crafting blocks the game refuses are files of that add-on.

## New in 1.18.0

Works together with Project Energistics, the Bedrock port of Applied Energistics 2, in the same world. Nothing changes in a world without it.

- The 17 ME wires of the Java mod. A placed one becomes a cable of the ME network and can share its block with two pipes or cables.
- The EU P2P tunnel, linked with the memory card.
- Energy for its acceptor, controller, charger and inscriber.
- Its storage, import and export buses reach the tanks of this mod, and machines as before.
- 134 machine recipes and the dyeing of the wires.
- Its 27 screens keep their own look beside the recipe viewer.

## New in 1.17.0

Faster, with nothing taken away. A player reported that screens hang when they open. The reason was the interface, not the scripts: the game built every page and every recipe of the viewer at once, on each opening.

| Made by the game when a screen opens | 1.16.0 | 1.17.0 |
|---|--:|--:|
| Recipe viewer in the inventory, chests, crafting table... | 51,279 parts | about 650 |
| Recipe pictures loaded with it | about 1,118 (242 MB unpacked) | only those of the open recipe |
| Assembler screen | 9,403 parts | 3,135 (2,034 of them are the game's own chest screen) |
| Guidebook | 3,861 parts | 226, and what the page shows |
| Manual in the pause menu, before it is opened | 9,858 parts | one button |

- **Parts are made when they are shown:** pages, recipes, search results, keyboard, saved recipes, chapters. The parts are counted from the files, not timed in a game.
- **Machines and pipes take less time:** 200 running machines with 600 pipes 5.2 to 5.5 ms per tick instead of 7.0. Pipes at rest are looked at every fifth tick, cables share power without sorting when there is enough, and energy and progress are saved every 3 seconds instead of every second.
- A machine screen is only prepared for somebody who really looks at the machine, not at a glance in passing.
- **Left out of the pack because nothing uses it:** 607 pictures of the Java mod that this port shows in another way, 168 names of textures, 130 texts of functions that Bedrock has no place for, a few unused functions in the scripts. The JSON files are packed without blanks. 13.7 MB instead of 14.8, and 4 MB less to read for the blocks alone.
- New: an arrow beside the recipes of a machine leads back to the item. Changed: turning the page of the list closes an open recipe.
- All tests ran on the packs as they are shipped, not on the sources. `tools/validate.py` has two more checks: every part made on demand exists and asks only for what is there, and no screen grows heavy again.

Not seen in the game. In the guidebook one Russian word is cut off on the smallest screen (320 x 240), as before.

## New in 1.16.0

- **Saved recipes, as the bookmarks of JEI:** a button "Save" beside every recipe in the machines, a list "Saved" at the left edge. A tap there opens the usual window at that recipe, with + if this machine makes it; "Remove" takes it off. Kept with the player, in every machine.
- **Items could be lost since 1.13.0:** if the world was closed (or the chunk unloaded) while a recipe was open in the Assembler, the item in its second slot was gone. The entity had up to 297 slots, the game saves their numbers in one byte, and slot 257 fell on slot 1. Shown by a test with 1.15.0, that passes now: no screen has more than 256 slots, and a check watches over it.
- **The + of the Assembler probably did not answer in the game** for the same reason: it lay in slot 257. The tests on the server do not send clicks through the network, so they could not notice.
- On the screens of the game (inventory, crafting table and so on) neither + nor Save is possible, see LIMITATIONS.md.

Drawn off-line and tested on the server, not seen in the game.

## New in 1.15.0

- **The items of the recipe viewer disappeared when its page was turned** (reported by a player with a screenshot; inventory, crafting table and other screens of the game). Every page waited for a hidden switch with the same number as the arrow. In the game only the switch that is tapped goes on, others with its number do not follow. Now every page asks the arrows that lead to it, and the X is asked directly too.
- **A tap on the machine beside a recipe shows everything made in it:** 38 kinds of machines, 217 pages, with the name of the product above each recipe and arrows above the window.
- **Names:** a finger or the mouse on an item in a recipe, or on the machine, shows its name in the language of the player. The item itself is named at the top.
- The small picture of a grid before the uses, which nobody could read, is a line of text now: "Used to make:".
- The preview of these screens follows the rule above, and its check taps every arrow, all 1,897 machines in recipes and the X. It would have found the fault.

Drawn off-line and checked by the rules of the bindings, not seen in the game.

## New in 1.14.1

- **The recipe viewer of 1.14.0 did not show in the inventory, on the crafting table, furnaces and so on** (reported by a player with a screenshot). It hung on the one panel that all screens share, and in the game that had no effect. The reason is not proven; the likely one is that the switch was a default value on two levels. Now it hangs on each of the container screens by itself, in the way the machine screens already take the place of a chest in the game.
- The search field no longer shares its text with the field for a new name on the anvil.
- Chest-type screens of the PneumaticCraft and Mekanism add-ons keep what they show, whichever pack stands on top.

Not seen in the game yet.

## New in 1.14.0

- **The recipe viewer is in the inventory and on every container of the game too:** chests, furnaces, crafting table, anvil, hopper, brewing stand and all others, 6 by 10 items at the right edge, with pages and a search field. (It did not show in the game, see 1.14.1.)
- **An open recipe closes the screen below it,** as in Java; the X brings the screen back.
- **Light by design:** scripts cannot reach those screens, so the interface does everything itself. All recipes and uses of an item are one ready-made picture, and the list and the search are the same controls: about 6,500 parts for 901 items.
- **The viewer of the machines is lighter:** 19% fewer parts on every machine screen (assembler: 7,248 instead of 8,986). Items and search words are made once and kept, and are prepared after the world has loaded; going back to a page takes half as long.
- With Mekanism, whose own viewer sits at the same place in the inventory, the extra pack leaves the inventory to it.

Drawn off-line and checked by the rules of the bindings, not seen in the game. One timing check (`host`, under 1 ms per tick for an open screen) failed once with 1.56 ms while three test servers shared the computer; alone it passed twice, with 0.5 ms. The timing check of `jei` did the same in 1.14.1 and passed alone.

## New in 1.13.0

- **Machine screens open on an entity.** Look at the machine and press "Open". A block has at most 54 slots, the entity has as many as the screen needs. It is only there while somebody looks at the machine. Worlds of older versions change over by themselves.
- **The recipe viewer has the shape of JEI in Java:** 6 columns by 10 rows at the right edge of the screen, all items, page arrows above, a text field below. It stays while a recipe is open. A button limits it to what the machine makes. The page is remembered.
- Every button has a slot of its own: no more double buttons, where one half took one item and the other all.
- The configurable chest has the viewer too, the map of the Extreme reactor is in one piece, and reserved slots show their "0" on every machine.

Tested on the server and drawn off-line, not seen in the game.

## New in 1.12.0

- **A recipe viewer like JEI beside every machine screen** except the configurable chest. The list shows what the open machine makes. Recipes are laid out like the Java categories: 49 of them with their slot positions, moving arrows, energy, time, tabs, machines that can do it, uses, search, fuels, materials of multiblocks, and the neutron and heat pages of the reactor.
- **The + button** puts the ingredients the player carries into the machine or into the input hatches of a multiblock: one set for a tap, as many as possible with a shift click. Buckets and tanks are emptied into the machine's tanks. Locked slots, capacities and ingredients that are not used up are respected; with something missing nothing moves and it turns red. While the lock mode is on it locks the slots for the recipe, which is what it always does in Java.
- A click on the arrow of a machine shows its recipes, as in Java.
- A page about it in the guide of the pause menu.

Tested on the server and drawn off-line, not seen in the game.

## New in 1.11.0

- **A complete guide in the pause menu.** A button with the book opens 12 chapters with 193 pages: what everything is for, how it is used, tips, numbers and 455 recipes, for every item and block of the add-on. Pages of machines show the screen above and the block below; 21 multiblocks build themselves block by block in 30 seconds, with the materials of each layer and the screen that turns valid at the end. Texts in English and Portuguese, names in 14 languages.
- **Diesel generators give twice the energy,** as in Java, where they get double out of every fuel. Until now the four of them gave half of what they should. Found while the numbers of the guide were checked against the source.

Drawn off-line in 14 languages and 3 sizes of screen; one Russian name is cut on the smallest. Not seen in the game.

## New in 1.10.0

- **The guidebook stays open.** It was a form, which closes, asks the server and is built again for every press; since 1.9.0 every form also built the hidden window of the recipes. Now it is the screen of an invisible entity in front of the reader, the technique of the machine screens: pages, recipes, tabs, search and advancements only change what lies in its slots, on average in less than 1 ms on the server.
- **Advancements and pages have the list on the left and the text on the right,** so the list keeps its place while one after the other is read.
- **Search while typing,** with letters on the screen; it starts with what the player carries. Home, back, forward, search and advancements are always at the top.
- Pictures of items are the items themselves, with their names when pointed at, also for the base game and other add-ons.
- The remaining forms are lighter: the window with the recipe slots is no longer part of them.

Drawn off-line in 14 languages and 6 sizes of screen and driven on the server, not seen in the game.

## New in 1.9.0

- **No screen has the plain look of a script form any more.** Pipes and the forge hammer have the windows of the Java mod with the player's inventory below; recipes have slots, arrows and tabs; search, details, reactor and tools have a window with the mod's frame and buttons. `tools/validate.py` fails if a script opens any other form.
- **Advancements are a list to scroll,** one row each with picture, name and state. Tapping one shows what has to be done, the items it is about (which lead to their recipes), what comes before and what after.
- 1,282 pictures of items, blocks drawn as cubes as in an inventory.
- The space beside a recipe follows the longest name in any language: `tools/preview_guide.py check` measures all 3,427 recipe texts in 14 languages, besides overlaps on 66 pages and 6 sizes of screen.
- Fixed: an error in the log when a player left in the tick an advancement was given.

Drawn off-line and driven on the server, not seen in the game.

## New in 1.8.2

- The small empty box that still covered the first letter of an item's name in machines is gone. It was the tooltip of the hidden item behind the slot, whose name is only a colour code. A player's picture of 1.8.1 shows that the names themselves work.
- The X that closes a machine screen is white; the grey one could hardly be seen over grass.

## New in 1.8.1

Three faults a player found on a phone, with pictures of the screen:

- **Pages of the guidebook were drawn wrong.** The game keeps a plain colour square unless it is told not to, so every panel and bar became a square in the middle. `tools/preview_guide.py` now draws it the way the game does and `tools/validate.py` checks for it.
- **The guidebook was slow.** Every row of a page was built from some 90 hidden parts, and the game's own list was built behind it as well. A row now has 24, and only the list on the screen makes rows.
- **Names of items in machines did not show with touch.** An empty tooltip was drawn in their place. Empty tooltips are gone, and a touched item shows its name.

These follow from the pictures and from the game's own screen files; no client could run here, so they are still to be confirmed in the game.

## New in 1.8.0

The 54 liquids can be poured out of their buckets and taken up again, and behave on the ground like those of the PneumaticCraft add-on:

- They spread seven blocks, thinner with every block, run towards the nearest hole, fall as a column and dry up when the source is taken away. Two sources make no third.
- Thick ones (crude oil, heavy fuel, molten plastics and metal) crawl, thin ones (ethanol, naphtha, light fuel) run fast.
- Plants, torches and rails are washed away and drop; doors, machines and pipes stand. Beside water, lava and the liquids of PneumaticCraft they stop.
- The surface is animated and shows where the liquid runs.
- The 18 gases stay in their buckets. In the Java mod no bucket can be poured out; this is an addition.
- Water and other liquids no longer pass through pipes, as in Java.

## New in 1.7.0

Works together with the PneumaticCraft add-on for Bedrock (tested with 0.9.89), without changing it:

- Energy in both directions, in BE: its compressors run on this mod's cables, its generators feed this mod's machines and storage units.
- Item pipes and automatic output fill and empty 24 of its blocks, each item in the slot it belongs to.
- Liquid pipes, tanks and hatches fill and empty its tanks, and bring fuel to its liquid compressors and lamps. Crude oil, diesel, biodiesel, ethanol, lubricant and plant oil are the same liquids in both mods; its buckets work in this mod.
- Its copper nuggets count as copper nuggets, and four new recipes make compressed iron, its gear and plastic.
- The gravichestplate and the portable storage unit show their energy the way its aerial interface understands, so it can charge them.

## New in 1.6.1

The guidebook, read word by word in English and Portuguese:

- Mistakes of the translations are corrected: wrong names, missing sentences, a paragraph left in English, statements that said the opposite (twice the energy for half of it, left and right click of barrels swapped), and the typing errors of the English text. Names in the book are the names of the items.
- Item names, tooltips and goals in Portuguese are corrected too; three pairs of different items had the same name.
- Where the text described keys that only the Java game has, it says what to do here.
- Words and pictures cannot cover each other: rows have room for two lines, captions grow with their text. `tools/preview_guide.py check` draws all 39 pages in 14 languages on 6 sizes of screen and looks for overlaps and cut off text: none.
- The pictures of all recipes, structures and icons were compared with their names. The chains of the quarries and the drilling rig were almost invisible, and dark steel vanished on the dark page; both are fixed.
- The pipe configuration card can be held in the second hand, as the book says. Before, the game did not let it.

## New in 1.6.0

- **Energy is BE**, the unit Bedrock add-ons share, on every screen, tooltip and page. 10 BE stand for 1 EU of Java, the rate at which Java shares its energy, so the balance stays the same.
- Energy goes both ways: generators, energy cubes and cables of Mekanism and of other add-ons with the same scoreboards run the machines of this port.
- **The guidebook looks and works like the one of Java:** list of pages, back and forward, search, 79 recipes and 21 structures drawn on the pages, links to recipes and materials.
- **English and Portuguese are complete** and chosen by the language of the game, for each player. Texts the mod had left in English are translated. The recipe search finds vanilla items by their Portuguese names.
- Pipes and cables have their names in lists and in the inventory. Before, the game was only given a name for the item, not for the block.

## New in 1.5.0

Closer to how the two mods work together in Java, without changing Mekanism:

- Cables, generators and storage units feed Mekanism's universal cables directly.
- Mekanism's machines take this mod's ingots, dusts, nuggets, ores and blocks, from pipes and by hand.
- 103 crafting recipes of Mekanism take this mod's items (extra pack).
- After loading a world, a cable no longer loses its connection to a machine of another add-on whose entity loads later.

## New in 1.4.0

- Works together with the Mekanism add-on for Bedrock 3.0.0 by NYX77BR: the 4 Mekanism recipes of the jar, shared ingots, dusts, nuggets, ores and blocks, energy into its machines and cubes, item pipes and automatic output into and out of its machines.
- A second, optional pack with 32 crafting recipes and 86 stonecutter swaps between equal items of both.
- Pipes of other add-ons that fill a machine like a chest no longer block its outputs, and what they put into hidden slots is kept.

## New in 1.3.2

- The buttons of the machine screens drop their hidden item instead of sending it to the inventory. One tap or click is enough, and no free slot is needed.
- Lock mode takes one tap per slot or tank, also on touch.
- The hint on an empty upgrade, hull or module slot disappears when something is in it.

## New in 1.3.1

Buttons react to the first tap. Before, a tap on a touch screen only selected the item under the button, and it took a second tap or a drag to do something. A comparison in the tooltips that is said to crash some versions of the game was removed.

## New in 1.3.0

The machine screens behave more like the ones of Java:

| Function | Before |
|---|---|
| The hatch of a large tank opens the tank's screen | opened a form |
| The Extreme reactor is shown in two halves with an arrow button (in one piece since 1.13.0) | three steps of four rows |
| The configurable chest always shows what its slots are locked to, with a 0 | only while editing locks |
| Pipes and hoppers go on while somebody edits locks | they waited |
| Tanks take every item that holds fluid: filled tanks, diesel tools, jetpack, creative tank | buckets and trash can |
| Shift clicks are sorted in by the rules of Java | the game picked the slot |
| Empty slots have their tooltip: "Empty" with the limit, or what the upgrade panel accepts | no tooltip |
| Fixed texts follow each player's language | language of the first player |
| Bars move every tick | every second tick |

## New in 1.2.0

Every machine has one screen, laid out as in Java: item slots at their places, energy bar, progress, efficiency and temperature bars, tanks that take buckets, buttons for automatic output and slot locks, the panels for upgrades and multiblock shapes, the status display of multiblocks and the reactor map with its six views. Before, a machine had the game's plain container window and a separate form. Worlds made with 1.1.0 keep their machines, items and modules (tested).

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

612 tests with 45,552 checks in 50 suites (counted; suites that restart the world count once for each run) (including `multiplayer`, `mekanism` and `pneumatic`, below), plus the finished packs loaded in a world without experiments: no error or warning in the log.

| Suite | What it does | Result |
|---|---|---|
| `recipes` | Runs **all 2,386 machine recipes** and checks inputs, outputs and chances | passed |
| `crafting` | Runs all 763 crafting recipes in crafters, all 108 smelting and blasting recipes in furnaces, all 181 hammer recipes | passed |
| `controllers` | Every recipe multiblock in its real structure with hatches, up to 3 recipes each; every boiler, generator and pump; every fuel rod and reactor part | passed |
| `multiblocks` | All 33 shapes in several directions, hatches, reactor meltdown, pausing and resuming | passed |
| `coverage` | Every item, block, explosion drop, steam machine, storage unit, transformer, hatch, pipe, tank, barrel, bucket and advancement | passed |
| `factory` | One line from cold coal, water and raw iron over boiler, turbine, cable, pipes and three machines to plates in a chest | passed |
| `machines`, `pipes`, `players`, `gear`, `world`, `terrain` | Energy costs, filters, wrench, screens, tools, flight, trades, ores in fresh chunks | passed |
| `screens` | Every machine screen is opened; gauges, clicks, buckets, modules, lock editing, reactor views, two viewers; nothing of a screen stays behind when it is closed, broken or blown up | passed |
| `jei` | All 2,386 machine recipes and the others have a slot for everything; the viewer on 107 machine screens, only with recipes of that machine and on none without any; list, tabs, uses, search; + with items, fluids, shift, missing items, locks, hatches; the machine broken while it is open | passed |
| `host` | The entity in front of a machine: when it is there; closing, leaving, killing, removing, breaking, unloading while the screen is open; hoppers and foreign pipes meanwhile; two players at random with every item counted | passed |
| `mekanism` | Together with the Mekanism add-on, in a copy with its script error corrected: shared recipes, energy both ways, cables, pipes and transporters both ways, all crafting recipes with items of both | passed |
| `liquids` | Poured liquids: distance, holes, columns, speed, drying up, plants, water, pipes, buckets, explosions, a pool of forty sources | passed |
| `pneumatic` | Together with the PneumaticCraft add-on, unchanged: energy both ways, items into and out of its machines, liquids both ways with every mB counted, fuel, buckets, recipes, charging | passed |
| `energy` | Blocks that share energy the way other add-ons do: what gives, what takes, exact amounts | passed |
| `guide` | Every row, picture and link of the 39 pages, the way back and forward | passed |
| `tablet` | The guidebook on its entity: following, opening, leaving; every page, link, recipe page of 1,585 items, tab, letter of the search and advancement; nothing left behind | passed |
| `viewer` | Every recipe has its slots, text and pictures; the forms of items, search, structures, all 72 advancements | passed |
| `upgrade` | Worlds made with 1.21.0 and 1.22.0 opened with 1.24.0; earlier releases were tested the same way from 1.1.0 on (run by `upgrade_bds.py`) | passed |
| `absent` | The recipes for Mekanism and Applied Energistics 2 in a world without them: none works, none has become cheaper | passed |
| `ae2`, `ae2_crafting`, `ae2_persist` | Together with Project Energistics, unchanged but for a helper that sets its buses: products only, barrels and pipes at its buses with every item counted, all its recipes in crafters, wires in its network, sharing blocks, every way of breaking one, its buses with machines and tanks with every mB counted, energy, tunnels, memory card, recipes, a restart | passed |
| `pipez`, `pipez_persist` | Together with Pipez, unchanged: raw iron in and dust out with the slowest and fastest upgrades, every item counted; full machines, open screens, pipes taken away, broken machines, barrels, this mod's pipes, energy, cauldrons, restart | passed |
| `single`, `single_persist` | Every tick of single-block machines and boilers compared with the formulas of the Java code; output chances, redstone, sleep, restart in the middle of 60 recipes | passed |
| `multi`, `reactor`, `multi_persist` | Every controller in 4 directions, breaking and rebuilding while running, shared walls, exact energy and steam; reactors compared with a transcription of the Java code; restart, chunk border | passed |
| `pipework`, `pipefill` | Networks cut, joined and exploded at random with every item and mB counted; motors, priorities, cable tiers, disguises, unloaded chunks; hundreds of pipes in one tick | passed |
| `life`, `filter_persist` | 125 kinds of blocks with every setting, chunks unloading right after a change, three dimensions, four players at one machine, a restart; tools in filters and barrels after a restart | passed |
| `storage` | Every tank and barrel by hand, bucket, hopper, piston, explosion, comparator, two players at once | passed |
| `clicks`, `modules` | Machine screens with badly timed clicks, two players, death, 5,072 pairs of machine and recipe with +, random clicking with every item counted | passed |
| `tools` | Tools and armour: 3x3, fuels, blows, falls, death, refuelling with two players | passed |
| `blocks`, `blocks_more` | Drops with 7 tools, mining times, redstone, pistons, water and lava, hoppers, furnaces, fuels | passed |
| `texts` | Advancements, the search by English and Portuguese names of 827 items, names in the manual | passed |
| `progression` | From the first boiler to fusion: everything can be reached step by step, one real production chain for each age | passed |
| `extras` | The functions new in 1.1.0 | passed |
| `persist` | Everything is still there after a server restart | passed |
| `perf` | 200 running machines and 600 pipes: 3.5 ms per tick on average, 7 ms at worst, of 50 available, on the computer used for 1.20.0; 1.3.2 took 5.9 ms on another one. The same with 200 of the pipes disguised. A flood from 100 sources over thousands of blocks adds 2 to 3 ms per tick while it runs, never more than about 6; liquids at rest cost nothing | passed |

A separate check (`tools/validate.py`, 98 checks) walks from vanilla items and ores through all recipes: everything can be reached in survival except the 3 creative-only blocks.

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

The first existed only while 1.2.0 was being made. The second was in 1.0.0 and 1.1.0. The third existed only while 1.1.0 was being made, the others before 1.0.0.

| Fault | Effect |
|---|---|
| A machine broken while its screen was open dropped its modules twice | Items were doubled |
| A block whose state changes can miss its update for 20 to 30 ticks, and machines were paused after 25 | On a busy server a multiblock could show "Shape Invalid" for a moment. The limit is now 45 |
| A barrel put where another had been taken away received its contents again | Items were doubled |
| Explosions destroyed machines, hatches, casings and metal blocks without a drop | A creeper could delete a machine. 189 block types were affected |
| Bedrock's own copper nugget replaced the mod's | Copper nuggets made by hand did not work in the mod's recipes, including the guidebook |
| Barrel emptied and taken down in the same tick | Items were lost |
| Two players taking the motors out of a pipe at once | The second press caused a script error; nothing was lost or doubled |

## Remaining limitations

[LIMITATIONS.md](LIMITATIONS.md) has the full list. The ones players notice most:

- The machine screens rely on JSON UI, which Mojang may change. They have not been seen in a client. The Extreme reactor map scrolls.
- Creative flight is moved by the server and less smooth on a slow connection.
- The recipe search finds items of the base game by English id only.
- Recipes for Create are left out: no add-on for it is known to this port yet.
- With Applied Energistics 2, pipes reach the network through a bus and not through an interface, and the network sees up to 27 stacks of a barrel at a time.
- In PneumaticCraft, liquid pipes reach tanks, liquid compressors and lamps; its refinery and other processing machines need one of its tanks in between.
- Fluids and gases cannot pass between this port and Mekanism, and its transporters do not know which slots of a machine are inputs.
