# Bedrock compatibility and limitations

What Bedrock can and cannot do for this port, and what is built instead. Target: Bedrock **1.26.70 or newer**, stable Script API only (`@minecraft/server` 2.12.0, `@minecraft/server-ui` 2.4.0), no experiments.

Everything below describes version 1.5.0 as it works now.

## Verification

| Marked | Meaning |
|---|---|
| **Measured** | Tried on a real Bedrock Dedicated Server 1.26.71.1 |
| **Documented** | From the official schemas, typings or changelog for 1.26.70 |
| **Client check** | Can only be confirmed in the game client, which could not be run here |

## Engine facts that shape the port

| Fact | Source | Consequence |
|---|---|---|
| Custom blocks can have a real container of 1 to 54 slots (55 is rejected) | Measured | Machine inventories are native: real items, saved with the world, shared by all players. The largest machine uses 27 of them for items; the others draw the screen, see below |
| Breaking a block drops its container contents | Measured | Items need no scripted drop, which avoids duplication bugs |
| A block stores at most 1 KB of script data per add-on (900 characters fit, 2,000 fail) | Measured | Fluids, energy, progress and settings must be stored compactly per block |
| Container and script data survive a change of block state | Measured | Switching active/inactive or rotating never loses contents |
| World script data accepts strings of 32,000 characters | Measured | Pipe networks can be cached per world and rebuilt from the blocks |
| Vanilla hoppers neither fill nor empty custom containers | Measured (same test with a chest worked) | Hopper transfer is scripted, for hoppers next to loaded machines |
| Block ticks every tick work | Measured | Machines can run at 20 ticks per second as in Java |
| The server warns above 65,536 custom block permutations; the total is shared by all add-ons in the world | Measured | See the budget below |
| A vanilla comparator reads a custom block behind it that is a redstone source | Measured | Comparators can read tanks, barrels and storage units, see below |
| No custom liquid blocks | Documented | Poured liquids are ordinary blocks moved by a script, see below |
| The connection trait covers horizontal directions only | Documented | Pipe connections are block states set by script |
| A resource pack can give the containers of its own blocks another screen with JSON UI, but such a screen only knows the title and the items in the slots | Read in the game's UI files; **client check** | Gauges, tanks and buttons are hidden items in extra slots, see below. Mojang does not promise that these files stay as they are |
| Scripts can neither open nor close a container, and do not see the pointer or clicks | Documented | A click on a button is noticed because its item is gone; it is put back in the same tick |
| All faces of a block must use the same render method | Documented | Machine overlays use cut-out transparency; the original overlays have practically no half-transparent pixels, so nothing visible is lost |

### Permutation budget

The behaviour pack registers **37,447** block permutations, 57 % of the server's warning limit. A hatch offers its own casing and the 11 casings that finished multiblocks give to hatches, instead of every casing of the mod, and has no facing (as in Java). That is what keeps the number low. Tanks, barrels and storage units have extra states for comparators (6,000 of the total), the liquids 2,700.

## Features and their alternatives

### Interface

| Java | Bedrock alternative | Difference |
|---|---|---|
| One screen per machine with slots, gauges and buttons | The same screen for 108 machines, in JSON UI: the mod's backgrounds, slot positions, gauges, side panels, buttons and tooltips, taken from the Java screen classes. Look at the machine and press "Open", or right-click | Since 1.13.0 the screen belongs to an invisible entity in front of the machine, because a block has at most 54 slots. See "Machine screens" below |
| (no counterpart) | A screen with details, by sneaking and using the machine with an empty hand: capacity limits, output side, missing blocks | Kept from the earlier versions; it also works if a game update breaks the screens |
| Capacity limits (mouse wheel on a slot) | Buttons for 1 and 8 more or less on the screen with details | Scripts do not see the mouse wheel. Slot locking works on the machine's screen itself |
| Screens of item and fluid pipes, with the player's inventory below | The same window, slots, buttons and inventory | Tapping one of your items puts it in the filter, a motor in its slot, and a bucket sets the fluid. Items are pictures: they cannot be dragged, and a tooltip with the name is not shown |
| Nuclear reactor map with six views | The same map, colours, buttons and tooltips, in all four sizes in one piece | None since 1.13.0 |
| JEI/REI recipe pages | Beside every machine screen, [like JEI](#the-recipe-viewer-beside-the-machines), and in the guidebook: recipes and uses of every item and fluid, search by name | A window with slots, arrows and tabs for the machines, as in JEI; tapping an item leads on to its recipes. Names and amounts stand beside the recipe because a phone shows no tooltips. The search has its own letters to press and finds items of the mod by their name in all 13 languages, with or without accents. Items of the base game are found by English id only, because scripts cannot read translated names. "The item in your hand" works for everything |
| Forge hammer screen with a slot for the material and one for the hammer | The same window: tap a material in your inventory, then the result | A button chooses 1, 8 or 64 times. Uses the hammer in your hand or the first one you carry; without a hammer only the plain recipes are listed, as in Java |
| GuideME guidebook | Pages with the original text, pictures and recipes | The 21 interactive 3D scenes become a block list with a plan of each layer. Some pages still name JEI; the viewer in the book does that job. A translated page whose sections differ from the English one can have a paragraph above the recipe instead of below it |
| Key binding that switches the flight device or 3x3 mining | Sneak twice quickly | Bedrock add-ons cannot register keys. It switches the steam drill in the hand, otherwise the device on the back |
| Shift tooltips | Shown in the recipe viewer. Fuel, water, energy and modes of tools are lines on the item itself | Plain items show no description in the inventory |

### Fluids, tanks and pipes

| Java | Bedrock alternative | Difference |
|---|---|---|
| 72 fluid blocks, invisible and only placed by commands; buckets cannot be poured out | The 54 liquids can be poured from their buckets and taken up again. On the ground they behave like the liquids of the PneumaticCraft add-on: seven blocks far and thinner with every block, towards the nearest hole, down as a column, gone when the source is gone; two sources make no third. A block takes 5 ticks, 20 for thick ones such as crude oil, 3 for thin ones such as ethanol or naphtha | An addition of this port. The 18 gases stay in their buckets |
| (liquids of other mods: smooth surface, swimming) | A liquid is a block with nine heights, without collision | The surface has steps instead of a slope. Players and animals fall through it like through air: no swimming, no slowing down, no drowning, and falling into it does not soften the fall. Liquids push nobody and do not burn |
| Water and lava next to them | Neither mixes with the other. A liquid that is poured above water sinks through it to the ground, like oil in Java | Water comes back when the liquid is gone, if there is water around |
| Liquids take away plants, torches, rails, redstone | The same, and the items drop. Doors, signs, ladders, sugar cane, machines and pipes stop them | Blocks of other add-ons decide it themselves |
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
| Advancements | Scripted, announced in chat; the guidebook lists them all, and tapping one shows what to do, what comes before it and what after | Not in the platform's achievement screen |

### Differences in the core systems

| Java | Bedrock alternative | Difference |
|---|---|---|
| Comparators read tanks, barrels, storage units and large tanks | Same signal strength from 0 to 15 | The comparator must touch the block; Java also reads through one solid block. With two comparators on neighbouring sides, redstone dust on the other sides sees the signal too. As in Java, transformers and machines give none |
| Hoppers use the block's inventory directly | Script moves 1 item every 8 ticks, the hopper's normal speed | For machines, barrels and the trash can. Works only for vanilla hoppers directly next to the block |
| Droppers push into any item handler | They keep their items | The game only lets them reach containers of its own. A hopper works |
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
| Steam drill and storage unit are filled by clicking them in the inventory | Screen of the item, opened by using it | Buttons instead of cursor clicks |
| Chainsaw shears anything that can be sheared | Sheep, snow golems and mooshrooms | Bogged cannot be sheared by script |
| Rubber boots and helmet absorb falls and wall hits | Scripted | Same |
| Singularity item animation | First frame only | Bedrock item icons cannot be animated |

### Machine screens

How it works: while a player looks at a machine, an invisible entity stands exactly over the block, a little larger than it. Its name (`mi:<machine>`) selects the screen. Its first slots are those of the machine; the ones behind them hold hidden items (`ui_...`) whose icons are the gauges, buttons and the recipe viewer, and the script changes them while somebody looks.

**Where the items are:** in the block, until somebody opens the screen. Then they move into the entity and exist only there; the machine, its hoppers and its pipes go on working with them. When the last player closes the screen they move back. So they are never in two places. Tested: closing, leaving the game, walking away, breaking and blowing up the machine, killing or removing the entity by command, unloading the chunk, stopping the server while a screen is open, and opening, moving and killing at random with the items counted all the time.

What follows from the entity:

- It is not there while you sneak, hold the wrench, or have hit the machine with a tool in the last 2 seconds, so that the block can be mined and turned. The first hit with a tool on a machine therefore only removes the entity; the second one mines.
- With a bucket, an upgrade or anything else that does something to the block, the click goes to the block as before.
- If a click reaches the block before the entity is there, the entity comes in front of your eyes for 2 seconds; press once more.
- `/kill @e` while a screen is open drops the machine's items and upgrades on the floor. Nothing is lost.
- Pipes of other add-ons see an empty block while the screen is open. What they put in is moved into the machine twice a second; what they would take out waits until the screen is closed.

Differences from Java that are known without a client:

| Java | Here |
|---|---|
| Texts in each player's language | The same, except short lines with a number in them, such as "80 BE/t" or "Temperature: 640": these use the language of the player who opened the machine first |
| Real buttons | One tap or click. Under each button lies a hidden item, because a container screen cannot tell the server about a click in any other way. The click drops that item; the script removes it at once, acts, and lays a new one under the button. Nothing goes through the inventory, so the buttons also work when it is full |
| Lock mode: one click on a slot | The same: while it is on, a button lies over every slot and tank that can be locked to its content or unlocked. Slots that are empty and not locked stay ordinary slots, so that an item can be put there to lock them to it |
| Machine blocks open their screen themselves | An entity in front of the block does |
| Shift click on a button: all slots, or the previous view | Shift click or the other mouse button; not with touch |
| The lock button is per player | It counts for everybody at that machine |
| Shift click: tank, matching slots, free slots, upgrade panel | The same order, but the game first drops the item somewhere and the script sorts it in the next tick. With touch the game does not tell a tap on a slot from a quick move, so there an item stays in the slot it was put in if it belongs there |
| Clicking a tank with an item from another mod that holds fluid | Items of this mod and buckets only |
| The mouse wheel over a slot changes its limit | The tooltip shows the limit; it is changed on the screen with details |
| Two buttons of the reactor use the game's own button picture | Drawn to look like it |
| Closed with the keyboard | The same; with touch there is a close button |

#### The recipe viewer beside the machines

It stands at the right edge of the screen, 6 columns by 10 rows, and stays there while a recipe is open.

| JEI in Java | Here |
|---|---|
| All items of the game in the list | All items that have a recipe or a use, those of this mod first: 27 pages of 60. Items without either are not listed |
| Typing in a text field shows all matches together | The field filters the page that is open, because the script never learns what is typed. The two arrows then lead to the next page with a match. The button with the keyboard opens a search with letters on the screen, which shows all matches together |
| Everybody has a viewer of their own | The page and the open recipe count for everybody at the same machine; the text field is your own |
| + of this mod locks the slots of the machine | + moves the items, as it does for other machines. While the lock mode is on, it locks the slots as in Java |
| + in crafting tables and other screens of the game | Only in the machines of this add-on, see below |
| Bookmarks, recipe trees, cheating items in | None |

Saved recipes (the bookmarks of JEI) stand at the left edge of the machine screens, up to 24 on a page and 240 for each player. JEI also saves single items and lets them be dragged and sorted; here recipes are saved, in the order they were tapped. If several players look into one machine, the list of the first one shows.

The game saves the slots of an entity with one byte for the number, and a click very likely names its slot the same way. So no machine screen has more than 256 slots since 1.16.0. Where a machine needs many for itself, the viewer has fewer: 15 saved recipes on a page in the Assembler, 6 in the nuclear reactor, where the arrows also jump only to matches on the first 14 pages of a text search.

#### The recipe viewer on the screens of the game

Inventory, chests, furnaces, crafting table and all other containers have the same list since 1.14.0. A script can neither see nor change these screens, so there the viewer is part of the interface alone:

| JEI in Java, and on the machines of this port | On the screens of the game |
|---|---|
| All items | The 901 of this mod, on 16 pages. Vanilla items are in the list of the machines |
| Recipes and uses are separate, every one is shown | One page to scroll: up to 6 recipes, then up to 24 things the item is used for. The machines show all of them |
| A click on an item in a recipe leads on | The recipes are pictures with places that show the names; look the item up in the list. A tap on the machine does lead on, to everything made in it |
| The machine's recipes: back to the item you came from | The arrow at the side of the window |
| Turning the page of the list keeps the recipe open | It closes the recipe: since 1.17.0 a page and its recipes exist only while they are shown |
| + puts the items into the grid | Not possible, a script would have to move them |
| Bookmarks | Not possible, the interface can store nothing and tells no script what was tapped. On the machines recipes can be saved |
| Search shows all matches | It searches all pages at once, by English and Portuguese names. Six columns fill up on their own, and only ten rows show, so very common words ("dust") do not show every match |
| Esc in a recipe goes back to the screen | The X does; Esc closes everything |

The viewer is not drawn on the machine screens of the PneumaticCraft and Mekanism add-ons, which have their own. Mekanism also has its own in the inventory and on the crafting table: both lists show there, because an interface cannot ask which add-ons are in the world. The small book in the corner hides this one; the optional resource pack `Modern_Industrialization_Mekanism_List.mcpack`, above the main one in the list, leaves those two screens to Mekanism for good. Screens of other add-ons that are based on a chest get it, unless their name starts with `entity.`. An add-on that replaces the same screens of the game and stands above this one in the list hides it. A plain chest that somebody renames to exactly the name of a PneumaticCraft machine ("Air Compressor") opens empty in a world without that add-on; its items stay.

If the screens look wrong after a game update, the machines still work: details, tanks and settings are on the screen with details, which uses other files.

### The other screens

Pipes, the forge hammer, details of machines and tools are forms of the game that `RP/ui/mi/panel.json` draws in the look of the mod; no form is shown in the game's own look. Three things follow from what a form is:

- It does not change while it is open. After every press it opens again with the new state, and a list then starts at the top. The guidebook is not a form any more, see [below](#guidebook).
- It is a picture of the moment: progress or energy on the screen with details do not move. They do on the machine's own screen.
- Items on it are flat pictures made for this port, so enchantment glint and damage bars are missing. Items of other add-ons have a question mark; their name is still used.

### Multiplayer

All state lives on the server, so every player sees the same machine. Bedrock-specific details:

| Situation | What happens |
|---|---|
| Several players have one machine open and one puts an item where it does not belong | The item comes back at once, but to the player who opened the machine first: Bedrock does not tell scripts who moved it |
| A player moves items while a recipe finishes | Machines re-read their slots in the tick they take or give items, so nothing is lost or doubled |
| Two players change the same setting | The last change counts, and both screens show it |
| The player who placed a multiblock is offline when it forms | Nobody gets the advancement |

## Energy

Java shows EU and changes them into the shared energy of its loader, 1 EU = 10 FE. Bedrock add-ons share BE instead, on scoreboards of the entity in a block. This port shows only BE and hands over the number it shows: 10 BE here are 10 BE in Mekanism (its screens write J for the same number), PneumaticCraft or Pipez.

| Java | Here |
|---|---|
| EU | BE, always ten times the number: a low voltage cable carries 2,560 BE/t instead of 256 EU/t. Costs, speeds and the ratio to other mods stay those of Java. Worlds of older versions keep their energy |
| Gives energy to other mods, never takes it | Takes it as well: cables and machines draw from generators, output sides of energy cubes and cables of other add-ons |
| Every block with the energy capability | Every block with an entity that uses the scoreboards `be` and `beCap`, or `energy`, `energyExp`, `energyCap` and `energyCapExp` with the family `dorios:energy_container`. Tags of the entity tell generators (`if:generator`, `pipez:out`) from machines |
| Batteries of other mods | Only take, unless a side is set to output, or energy would run in circles |
| A block between two cables of another mod | Either feeds them or takes from them, not both at once |

## Guidebook

| GuideME in Java | Here |
|---|---|
| Structures can be turned and looked into layer by layer | A picture; clicking it lists the materials and hatches, and the wrench shows the structure in the world |
| Recipes are drawn live, and tags change their item | Pictures with the first item that fits; clicking one shows the recipe with all its items |
| Links inside a sentence | In italics; the pages are in the list and below the text |
| Text search over the pages | The search finds items and recipes |
| Pages open where they were scrolled to | Pages open at the top |

The book is the screen of an invisible entity with 185 slots, drawn by `RP/ui/mi/book.json`. A script cannot open such a screen, only the player can, so the entity floats in front of whoever holds the book:

- With the book in the hand one cannot hit or use what is behind the entity. It moves away from chests, doors, machines and other blocks with a screen, and disappears while sneaking.
- Opened past the entity (sneaking, or in a click before it has followed), the book is a form with the same pages, which has to close and open for every page.
- Words are typed with the letters on the screen, because a text field in such a screen does not reach the script.
- Search shows at most 73 results, and an advancement tree is a list.

`RP/ui/chest_screen.json` and `RP/ui/server_form.json` change nothing about other chests and forms. Another add-on that changes the same file adds to it or takes its place; without `server_form.json` the forms are plain lists in the game's own look, without `chest_screen.json` the book shows items instead of pages.

## Guide in the pause menu

Java has no such thing; it was asked for in the Bedrock version. It is made of JSON UI alone, so it works without a script, in any world with the resource pack.

- It cannot react to the world: it does not know what the player has done or carries. The guidebook, the item, does the searching.
- Structures and machine screens are pictures. The hatches are shown at one possible place, and every structure in one size.
- The clocks of all structures run from the moment the menu opens, so a page opened later starts in the middle of the building; after 40 seconds it begins again.
- The prose is written in English and Portuguese. The other languages show the English text with the names of items, machines and recipes in their own language.
- Other add-ons that change the pause menu can cover the button. The place beside it is left free for the button of the PneumaticCraft add-on.

## Recipes with items of other add-ons

The scripts ask at the start of a world which add-ons are there, and add their machine recipes, energy and pipes only then. Recipes of the crafting table are files, which cannot ask. The port brings the 510 with items of Mekanism and Applied Energistics 2 anyway: the game leaves out every recipe whose items do not exist, so they are there exactly when the add-on is (tested: none works without its missing items). The price is about 1,000 lines in the content log of a world without these add-ons. That log is off unless somebody turns it on in the creator settings, and it changes nothing in the game.

## Together with the Mekanism add-on

Works with Mekanism for Bedrock 3.0.0 by NYX77BR in the same world, in any order; no file of Mekanism is changed. Without it nothing changes. Two add-ons cannot call each other's scripts, so the port uses what both can reach: items, containers, entities and scoreboards.

| Java | Here |
|---|---|
| 4 recipes for osmium and the digital miner | The same |
| Common tags: ingots, dusts, nuggets, raw ores, ores and blocks of both mods are equal | The same in all machines of this port, on the forge hammer and in the recipe viewer. The crafting table too, since 1.21.0 without an extra pack: see [Recipes with items of other add-ons](#recipes-with-items-of-other-add-ons) |
| Mekanism's machines take this mod's ingots, dusts, ores... | The same, though its item lists are fixed inside that add-on: the item becomes Mekanism's equal one when a pipe or machine of this port hands it over, or up to half a second after a player puts it in. Its 103 crafting recipes with such items take this port's too. The stonecutter swaps equal items one to one |
| Cables, generators and storage units push energy into Mekanism's machines, 1 EU = 10 FE, never the other way | Both ways, in BE, see [Energy](#energy). Into its machines, factories, energy cubes, induction ports and other devices that keep their energy in an entity |
| Cables, generators and storage units connect to universal cables | The same. An invisible entity in the block of this port holds the energy the cable is about to take, at most some seconds' worth. A universal cable at any other side of that block draws from it as well |
| Pipes and automatic output serve its machines | The same for the machines and factories: into the slot meant for the item, out of the output slot |
| Its transporters respect slot rules | They treat a machine of this port as a chest and fill any slot. The machine moves such items to its inputs or keeps them waiting in hidden slots, where the player who opens it gets them. It also carries items of this port only to chests and to machines that know them by name, and one set to pull can take inputs out; use an item pipe of this port for that, or pull from a chest |
| Fluids | Stay separate: that add-on keeps them where other add-ons cannot read them |

## Together with the PneumaticCraft add-on

Works with PneumaticCraft for Bedrock (tested with 0.9.89) in the same world; no file of it is changed. Without it nothing changes. Java has no recipes for the two together, only common tags, energy, items and fluids.

| Java | Here |
|---|---|
| Cables and generators of either mod feed the machines of the other | The same, see [Energy](#energy): flux compressor, electric compressor, pneumatic dynamo, pneumatic generator |
| Pipes and automatic output serve its blocks | The same for its chests, tanks, hopper, compressors, processing plant, fluid mixer, pressure chamber interface, light box, etching tank, charging station, turret, gas lift, air cannon, assembly controller, spawner and trap: into the slot meant for the item, out of the output slot. Left out: aerial interface, security station, sensors, display and tag tables |
| Slots closed and filters set in the smart chest are respected | They exist only inside its scripts. Pipes fill the slots from the first to the last and take from all of them |
| Its hopper puts into any block | It only knows blocks with a container of the base game. A pipe can take from it |
| Its crude oil, diesel, biodiesel, ethanol, lubricant and vegetable oil fit the tags of this mod's, which it accepts | The same liquids in both directions. Its buckets can be used on tanks, machines and tools of this mod. This mod's buckets become its own when a pipe hands them over; its machines do not take them from the hand |
| Liquids of both mods on the ground | They stop at each other, also when it is diesel on both sides |
| Its kerosene, gasoline, LPG, plastic and acid | Only its own pipes and tanks carry them; no machine of either version of this mod uses them |
| Liquid pipes reach every machine with a tank | Its tanks (4 sizes), liquid compressors and kerosene lamp. The contents exist only inside its scripts, so the pipe works through the bucket slots of the machine: up to one bucket every 4 ticks (250 mB/t), and a bucket marked "Modern Industrialization" can be seen in the slot. It belongs to the pipe; whoever takes it out loses it. For the refinery, processing plant, mixer or etching tank, put one of its tanks next to them, with a dispenser upgrade that points at the machine |
| Copper nuggets of both mods are equal | The same in machines and on the forge hammer. On the crafting table, 9 nuggets from an ingot can be of either mod, because both have that recipe |
| Its wrench works on this mod's blocks | It keeps the click for itself, so use the wrench of this mod |
| No recipes for its materials | Four small ones added by this port: 16 iron ingots or 4 iron blocks with industrial TNT to compressed iron (implosion compressor), compressed iron gear (assembler), 250 mB of polyethylene to plastic (vacuum freezer) |

## Together with Applied Energistics 2 (Project Energistics)

Works with Project Energistics for Bedrock by yuuki (tested with 1.0.388, "v86"), a port of Applied Energistics 2, in the same world; no file of it is changed. Without it nothing changes: the ME wires and the tunnel appear in no list and no recipe gives them.

| Java | Here |
|---|---|
| ME wires in 17 colours; the uncoloured one joins all | The same. That add-on's network consists of its own blocks only, so a placed ME wire is replaced by its glass cable of that colour. It joins the network, takes buses, terminals and covers, and gives back an ME wire however it is broken |
| Up to three pipes of any kind share a block | One ME wire and up to two other pipes or cables. Java allows several ME wires in one block; here its network knows one cable per block |
| Any part of a shared block can be clicked | Of the shared block only the small middle of its cable can be clicked. The pipe closest to that point is meant, those with a connection first. The wrench takes the pipes out first and the wire last, and the wire only when nothing is attached to it |
| Pipes in a block with a wire can be disguised | They cannot |
| 184 recipes | The same: 134 of machines, the dyeing of wires, and the wires from its items. Also the 17 crafting table recipes that need items of that add-on, since 1.21.0 without an extra pack |
| EU P2P tunnel: a part on a cable, attuned with a superconductor cable | A block beside the cable, made in the packer from its ME tunnel; the superconductor cable is not used up. Its memory card links them: sneak and use it on the way in, then use it on the ways out. Only superconductor cables and storage connect, as in Java. The ways out are looked for again every 5 seconds, not across quantum bridges. It uses no channel and no power of the network, because no other add-on can ask for either |
| Cables feed its energy acceptor | The same, and its controller, charger and inscriber, in BE |
| Its buses and pattern providers serve this mod's machines | The same for everything with slots. A bus sees every slot of a container, so while a bus, interface or provider is attached to a machine, this port keeps what lies in the input slots out of the container: an import bus gets the products only, with or without a filter. Three exceptions: items with data of their own (named, damaged) stay where they are; what does not fit into the inputs waits in the container and can be taken back; and a bus that appears without a player placing it can take items for up to a second |
| Its buses reach tanks | The same for the tanks, with storage, import and export bus, in both directions. Its liquid tunnel uses the same place (not tested). Of a very large tank they see at most 500,000 buckets of contents and as much free space at a time. Tanks inside machines and its own buckets for this mod's liquids are not possible: it has no way to be told about them |
| Its buses reach barrels | The same. While one is attached, the barrel is a block with a container of up to 27 stacks that holds a part of its contents and is refilled and emptied five times a second. The network therefore shows that part, not the whole amount, and moves at most that much at a time. Without a bus it is the ordinary block |
| Pipes put items into the ME interface | That block takes nothing from other add-ons. Instead a pipe joins a bus directly, no chest needed: set the pipe to insert towards an import or storage bus, and to extract towards an export bus, interface or pattern provider, which push into it. The block of the pipe then has 9 slots where both meet. Use a different pipe block for each direction. Not for pipes in one block with an ME wire or behind a disguise |

On the test server the game itself refuses eight of its blocks: the crafting unit, accelerator, monitor and the five crafting storages ("too many input elements" in `bone_visibility`). That is inside that add-on, happens without this port as well, and only concerns its automatic crafting.

## Together with Pipez

Works with Pipez for Bedrock by JakeF0xx (tested with "v2") in the same world; no file of it is changed and no extra pack is needed. Without it nothing changes.

| Pipez | With this port |
|---|---|
| Item and universal pipes at a machine | They put ingredients in and take only products out, with every upgrade level. Its pipes see every slot of a block with a container, also what they have just brought. So while one is joined to a machine with ingredients and products (27 machines), that machine is a block without a container, `<name>_with_pipe`, and keeps its items in an invisible entity whose tags tell the pipes which slots are which. It changes back a few seconds after the last pipe is gone. Nothing is lost on the way, and breaking it gives the ordinary machine |
| At hatches, boilers, generators, the configurable chest | Input hatches and fuel are not drained; the rest is as with any chest |
| At barrels and item pipes of this mod | They get a container while such a pipe is beside them, as with the buses of Applied Energistics 2 |
| Screens | While somebody has the screen of a machine open, those pipes wait. What they bring meanwhile stays in the waiting slots and moves in afterwards |
| Energy pipes | They take from generators and storage units and fill machines, in BE. The side at the generator has to be set to extraction with its wrench, as with any source |
| Fluid pipes | They only know water and lava, and as ends only cauldrons, source blocks and tanks of a few named add-ons; there is no way for another add-on to be one. A cauldron between one of its pipes and a fluid pipe of this mod joins both, a bucket at a time. Liquids of this mod cannot go through its pipes |
| Extraction after loading a world | Its pipes forget that a side was set to extract when the entity of a machine loads after the pipe. This port remembers it and sets it again |

A machine that touches a pipe of Pipez and an item pipe of Mekanism or PneumaticCraft at once is seen by Pipez only.

## Not portable

- Experience from smelting: furnace recipes of add-ons have no field for it. Java gives 0.7 or 0.08 per item for the dusts of this mod.
- Recipes and textures for Create: 44 recipes and 4 optional outputs. No add-on for it is known to this port yet.
- One packer recipe for the furnace minecart, an item Bedrock does not have.
- Industrialists out of spawn eggs: on Bedrock an egg gives a villager with a random profession, and nothing can take that away. Villagers without one, as in villages, are hired.
- Piglins do not pick up this mod's gold parts: Bedrock lists what they like inside the piglin, and replacing the piglin would break other add-ons that do the same.
- Shaders.
- Animated item icons and entries in the controls menu: packs cannot add either.
- The `en_AU` translation; Bedrock has no such language.
- The nuke and industrial TNT are ordinary blocks in the original mod as well. They do not explode in either version.

## Small intentional differences

- Active machine faces are pre-composited: in Java the glowing layer is drawn over the idle one, here they are one texture (26 textures).
- Java does not rotate the active top overlay with the machine. The port rotates it.
- Generated furnace recipes follow the Java 1.21.1 smelting list. Smelting recipes that only Bedrock has are not added to the machines.
- Missing translations use English text. English and Portuguese are complete, also where the mod itself left texts untranslated. Portugal gets the Brazilian texts.

## Still to be checked in the game client

Energy, steam and progress of a machine are saved every 3 seconds, items, settings and finished recipes within a second, and everything when the chunk unloads or the world is closed. Only after a crash or when the app is killed can a machine go on from up to 3 seconds before, and a barrel or tank from up to one second before.

No game client could run here, and the free client library for tests cannot use the connection type of this server version (NetherNet over HTTP signalling). So no player has joined over a real network either. The converted geometry was drawn with a small off-line renderer and looked right, but only the client can confirm:

1. Mirroring of machine and pipe models left to right, and orientation of the top and bottom faces.
2. Flicker between machine overlays and casing; the overlays sit 0.03 to 0.12 pixels above it.
3. Armour on the player (8 attachables).
4. Five vanilla sound names that could not be confirmed on the server (marked in the checklist).
5. Animation speed of the 165 animated block textures.
6. **Machine screens, the first thing to look at.** The contents of all 108 were checked on the server and some were drawn off-line from the same files, but whether the client accepts the JSON UI, how clicks feel, tooltips, touch and controller are unconfirmed, except that the screens open and are laid out as intended on a phone (a player's picture of the Assembler). Names of touched items show since 1.8.1 (a player's picture). The way buttons work since 1.3.2, by dropping the item under them, works for that player in another add-on; in this one it is unconfirmed. The same goes for the hints on empty slots and for telling a shift click from an item put down with the pointer. Pipes, hammer, recipes, search, advancements and details, new in 1.9.0: opened and driven on the server and drawn off-line, not seen in the game. The line to type in the search needs a look first, because it could not be drawn off-line.
   The list in the inventory and on the crafting table shows, and a recipe takes the place of the screen (a player's pictures of 1.14.1). New in 1.15.0 and the first thing to try: turning the pages of the list, whether the X brings the screen back, a tap on the machine beside a recipe and the arrows of its pages, the names on items in a recipe, whether the search field filters, and how fast the inventory opens. The viewer has about 51,000 parts now, 1.14.1 had 6,600; the one of the Mekanism add-on has 153,000.
   New in 1.17.0: the list, the recipes, the search, the guidebook and the manual in the pause menu are made by the interface only when they are shown (a `stack_panel` with a `factory` and `#collection_length`, as the Bedrock Wiki describes it; the game itself has no example with a binding of the kind used here). If one of them stays empty, that is the place to look, and 1.16.0 still has everything ready from the start.
   New in 1.16.0: whether + answers in the Assembler, whether Save and Remove answer, and whether the list at the left edge is free of the notch of a phone.
   New in 1.13.0: whether the button "Open" shows on touch, whether it opens at once, whether the list at the right edge is complete, and whether the text field filters.
7. The entities that draw tank contents and blocks with two or three pipes: position, brightness and transparency.
8. The industrialist: it uses the model, animations and clothes of the game's own villager by name, and those names are only in the client's files.
9. How flying with the jetpack, gravichestplate and quantum chestplate feels, and the fuel bar on tools.
10. The guidebook: since 1.10.0 it is the screen of an entity, after a player reported that the forms are slow. That it opens, scrolls and changes at once on a phone is unconfirmed.
11. Whether items pushed back out of an output slot feel right with real network delay.
12. Particles: arrows and rings on pipes (position, direction, size) and the pictures of missing multiblock blocks.
13. Pipes disguised as see-through blocks such as glass: the pipe is drawn by an entity inside the block.
14. Poured liquids: transparency, the direction in which the surface runs, and faces that show between two blocks of the same liquid.
15. Several real players over a real network connection: joining, downloading the resource pack, and two people at one machine.
16. The guide in the pause menu: that the button is at the right place, how long the menu takes to open with it, scrolling, and the animations of the structures. It uses the technique of the PneumaticCraft add-on's own guide, which works on a phone.
