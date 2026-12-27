# Modern Industrialization Complete (Bedrock)

Unofficial Bedrock port by Daniel of the Java mod Modern Industrialization 2.5.14 by Azercoco & Technici4n (MIT).
See [NOTICE.md](NOTICE.md) and [LICENSE](LICENSE).

## Install

1. Download [`dist/Modern_Industrialization_Complete.mcaddon`](dist/Modern_Industrialization_Complete.mcaddon) and open it with Minecraft Bedrock **1.26.70 or newer**. It imports a behaviour pack and a resource pack.
2. In the world's settings, activate the behaviour pack; the resource pack comes with it. **No experiments are needed.**
3. New ores generate in new chunks only. In an existing world, travel to land nobody has visited.

On a dedicated server, unpack the file (it is a zip archive), put `MI_BP` into `behavior_packs` and `MI_RP` into `resource_packs`, and list both in the world's `world_behavior_packs.json` and `world_resource_packs.json`. Set `texturepack-required=true`, or players without the resource pack see blocks without textures.

The extra packs `Modern_Industrialization_AE2` and `Modern_Industrialization_Mekanism` of versions before 1.21.0 are part of the main one now: take them out of the world.

**With Mekanism:** activate both add-ons; the recipes with items of both come by themselves. Both have a recipe list at the same place in the inventory: the small book in the corner hides this one, or activate the optional resource pack [`dist/Modern_Industrialization_Mekanism_List.mcpack`](dist/Modern_Industrialization_Mekanism_List.mcpack) above the main one, which leaves that place to Mekanism. [LIMITATIONS.md](LIMITATIONS.md) says what is shared. Mekanism 3.0.0 as published stops with a script error on current Minecraft versions: line 55 of its `scripts/liquids.js` uses the event `itemUseOn`, which no longer exists. Without a fixed version, its blocks do not work, with or without this port.

**With Applied Energistics 2 (Project Energistics):** activate both add-ons; nothing else is needed. [LIMITATIONS.md](LIMITATIONS.md#together-with-applied-energistics-2-project-energistics) says what is shared.

**With Pipez:** activate both add-ons; nothing else is needed. [LIMITATIONS.md](LIMITATIONS.md#together-with-pipez) says what is shared.

**With PneumaticCraft:** activate both add-ons; nothing else is needed. [LIMITATIONS.md](LIMITATIONS.md#together-with-the-pneumaticcraft-add-on) says what is shared.

## Status

Version 1.20.0. All four phases are done: assets, core systems, machines and progression, final tests and release. Version 1.6.0 counts energy in BE, the unit Bedrock add-ons share, and has the guidebook of the Java mod with its recipes and structures drawn on the pages; 1.6.1 corrects its words, pictures and layout. Version 1.7.0 works together with the PneumaticCraft add-on for Bedrock: energy, items, liquids and recipes. In version 1.8.0 the liquids can be poured on the ground, where they flow like those of that add-on. In version 1.9.0 every screen besides the machines has the look of the mod too: pipes, forge hammer, recipes, search, advancements. In version 1.10.0 the guidebook is a screen that stays open and changes at once. Version 1.11.0 adds a complete guide to the pause menu, 1.12.0 a recipe viewer like JEI beside every machine screen, 1.14.0 the same list in the inventory and on every container of the game. Since version 1.4.0 it works together with the Mekanism add-on for Bedrock by NYX77BR. Version 1.3.0 brings those screens closer to Java: locked items in the configurable chest, tanks that take every fluid container, shift clicks, hints, the screen of the large tank hatch. Version 1.2.0 gave the machines the screens of the Java mod, in one window with slots, gauges, tanks and buttons. Version 1.1.0 added comparators, disguised pipes, items with data in barrels and filters, search in every language, marks on pipes and pictures of missing multiblock blocks. [REPORT.md](REPORT.md) lists what is implemented and what was tested.

Everything runs on a real Bedrock Dedicated Server 1.26.71.1 with simulated players. It has **not been seen in a game client yet**: how things look, sound and feel is unconfirmed. [LIMITATIONS.md](LIMITATIONS.md) has a short list of what to look at first.

## How to use it

| Action | Result |
|---|---|
| Look at a machine and press **Open** (right-click) | Opens its screen: slots, energy, tanks, progress, automatic output, locks, upgrades, shapes of multiblocks. Point at something for its values |
| Tap an item in the list at the right edge of the inventory, a chest, furnace, crafting table... | Its recipes and what it is used for, in place of the screen; the X brings that back. Type in the field below to search. The small book in the corner hides the list |
| Tap an item in the list at the right edge of a machine screen (JEI) | Its recipes; right-click or shift-click: its uses. Type in the field below to filter the page, the arrows then jump to pages with matches. The keyboard searches everything, the funnel shows only what the machine makes, the book or the arrow of the machine shows all its recipes |
| Tap "Save" beside a recipe in a machine | It stands in the list "Saved" at the left edge, in every machine. Tap it there to open the recipe, with + in the right machine; "Remove" takes it off |
| Tap an item in the list in the inventory, on a chest and so on | Its recipes and what it is used for. Tap the machine beside a recipe: everything made in it, page by page. A finger or the mouse on an item of a recipe shows its name. X: back to the screen |
| Tap **+** beside a recipe | Puts the ingredients you carry into the machine, also into the hatches of a multiblock. Shift-click: as many as possible. If something is missing it turns red and nothing moves. While the lock is on, it locks the slots for the recipe |
| Click a tank on the screen with a bucket, a filled tank, a diesel tool or a jetpack | Empties the item into the tank, or fills it from there; the trash can empties the tank |
| Shift-click an item in your inventory | Goes where Java puts it: fluid into a tank, items into matching slots, then free slots, then the upgrade panel |
| Click the lock on the screen, then a slot | Locks the slot to its content or to the item on the pointer, or unlocks it. Right-click or shift-click on the lock: all slots |
| Sneak and use a machine with an empty hand | Details as a form: the same values, and output side, capacity limits, missing blocks of a multiblock |
| Use a bucket of a liquid on the ground | Pours it out; an empty bucket takes the source up again. Gases stay in the bucket |
| Use a machine with a bucket, upgrade, machine hull, redstone module or overdrive module | Inserts it |
| Wrench on a machine | Turns the front; sneaking sets the output side. The clicked zone (centre, edge, corner) chooses the direction |
| Sneak with the wrench on a pipe, tank or barrel | Takes it down; tanks and barrels keep their contents |
| Wrench on a pipe arm | Changes in / in and out / out / disconnected |
| Use a pipe arm at a machine, tank or chest with an empty hand | Pipe screen: direction, priority, filter, motors |
| New item pipe connection | Lets nothing through until you list items or switch it from whitelist to blacklist on the pipe screen, as in the Java mod |
| Use a pipe with another kind of pipe | Up to three kinds share one block |
| Sneak and use the configuration card on a pipe arm | Copies its settings; use without sneaking pastes them |
| Sneak and use the configuration card on a full block, then use it on a pipe | Disguises the pipe as that block (costs one). Sneak and use the wrench to take it off |
| Comparator next to a tank, barrel, storage unit or large tank | Signal from 0 to 15 by how full it is |
| Use a barrel, or hit it | Puts items in, takes a stack out (sneak: one) |
| Use a multiblock controller | Its screen: status, shape, upgrades. The details form lists the missing blocks and the materials, the wrench shows what to build where |
| Use a forge hammer | Choose a material and what to make of it |
| Tap the book at the top of the pause menu | A complete guide in 12 chapters: what everything is for, how it is made and used, with machine screens, and structures that build themselves block by block in 30 seconds. Tap the book again to close it |
| Use the guidebook (you get one on your first spawn) | The book of the Java mod: list of pages on the left, text, recipes and structures on the right. Click a recipe for its details, a structure for its materials, the loupe to search all recipes, the cup for the advancements. On a phone hold the book and press the button "Open". Sneak and use: the same as a form, which is slower |
| Play in English or Portuguese | Everything follows the language of the game by itself, for each player; 11 more languages are included |
| Use a drill or storage unit | Its screen: fuel, water, batteries, modes |
| Sneak and use a drill | Changes between silk touch and fortune (steam drill: no silk touch) |
| Sneak twice quickly | Switches 3x3 mining of the steam drill in your hand, else the jetpack or gravichestplate you wear |
| Use a tool, jetpack or drill on a tank | Fills or empties it |
| Hold jump with a jetpack; jump twice with a gravichestplate or quantum chestplate | Fly |

## Contents

| Path | What |
|---|---|
| [CHECKLIST.md](CHECKLIST.md) | Everything the mod contains, with progress per phase (generated) |
| [REPORT.md](REPORT.md) | Final report: what is implemented, what was tested, what is left |
| [LIMITATIONS.md](LIMITATIONS.md) | What Bedrock cannot do and what is built instead |
| `dist/` | The finished add-on |
| `BP/` | Behaviour pack: blocks, items and `scripts/` with all machine logic |
| `RP/` | Resource pack: textures, models, animations, interface artwork, translations |
| `compat/` | The optional resource pack that leaves the recipe list in the inventory to Mekanism |
| `data/` | Game data converted to Bedrock ids: machines, multiblocks, recipes, fluids, materials and more |
| `source/` | The original jar and the dump of its run-time registries |
| `tools/` | Scripts that produce and check all of the above |

## Rebuilding

Needs Python 3.11+ with Pillow (`jsonschema` optional), Node.js, curl and unzip.

```sh
tools/fetch_inputs.sh            # unpack the jar, download vanilla data into .work/
python3 tools/extract_data.py    # -> data/
# data/ae2.json comes from tools/extract_ae2.py, which reads the unpacked Project Energistics and the jar
python3 tools/convert_assets.py  # -> RP/, data/render.json, data/ui.json
python3 tools/build_ui.py        # -> RP/ui, pictures of the machine screens (always after convert_assets.py)
python3 tools/build_bp.py        # -> BP/ definitions and BP/scripts/data/, RP/entity
python3 tools/build_icons.py     # -> pictures of the items on the forms
python3 tools/build_guide.py     # -> pages, pictures and RP/ui of the guidebook
python3 tools/build_panels.py    # -> RP/ui of all other forms (always after build_guide.py)
python3 tools/build_tablet.py    # -> screen of the guidebook (always after build_guide.py)
python3 tools/build_jei.py       # -> recipe viewer on the screens of the game (always after build_tablet.py)
python3 tools/build_compat.py    # -> BP/recipes/with_mekanism, BP/recipes/with_ae2 and compat/Mekanism_RP (always after build_bp.py)
python3 tools/build_manual.py    # -> the guide in the pause menu, from data/manual/ and tools/manual_pages.py (always last)
python3 tools/validate.py        # consistency checks
python3 tools/build_checklist.py # -> CHECKLIST.md
python3 tools/package.py         # -> dist/
```

The scripts in `BP/scripts/` outside `data/` are written by hand. Their tests run on a real Bedrock Dedicated Server with simulated players:

```sh
BDS=/path/to/bedrock-server python3 tools/tests/run_bds.py            # all suites, in parallel
BDS=/path/to/bedrock-server python3 tools/tests/run_bds.py perf.js    # load test, run it alone
BDS=/path/to/bedrock-server PNEUMATIC=/path/to/unpacked/addon python3 tools/tests/run_bds.py pneumatic.js   # with another add-on; MEKANISM= for mekanism.js, AE2= for ae2.js, ae2_crafting.js and ae2_persist.js:2, PIPEZ= for pipez.js and pipez_persist.js:2
BDS=/path/to/bedrock-server python3 tools/tests/upgrade_bds.py OLD_BP OLD_RP   # a world made with an older release
BDS=/path/to/bedrock-server python3 tools/tests/run_bds.py preview.js; python3 tools/preview_ui.py   # pictures of some screens, drawn without the game
BDS=/path/to/bedrock-server python3 tools/tests/run_bds.py jei.js; python3 tools/preview_jei.py FONT.png 600x270 pt_BR   # the same for the recipe viewer beside the machines
python3 tools/preview_screen.py FONT.png inventory 480x270 item=motor   # and for the one on the screens of the game; check instead of a screen tests every item
BDS=/path/to/bedrock-server python3 tools/tests/run_bds.py tablet.js guide.js viewer.js; python3 tools/preview_guide.py FONT.png   # the same for the guidebook and all forms
python3 tools/preview_manual.py FONT.png 'coke_oven' 600x270 pt_BR 10 34   # a page of the guide in the pause menu, 10 and 34 seconds after it opened
BDS=/path/to/bedrock-server python3 tools/tests/run_bds.py manual.js; python3 tools/manual_screens.py   # -> data/manual_screens.json, what the machine screens of that guide show
```

`tools/decompile.sh` decompiles the mod for reading its logic. `tools/smoke_pack.py` writes a throw-away behaviour pack that
registers every block and item, to test the converted assets on a Bedrock server.
