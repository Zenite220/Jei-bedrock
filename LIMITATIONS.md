# Limitations and Bedrock compatibility

How each Java feature maps to Bedrock **1.26.70** (`@minecraft/server` 2.12.0, `@minecraft/server-ui` 2.4.0).

- **Same**: Bedrock has an equivalent.
- **Alternative**: the result is close, but works differently. The difference is described.
- **Not possible**: Bedrock offers no way to do it.

Everything below describes what is built. `CHECKLIST.md` says what was tested, and `REPORT.md` how.

## Not tested in the game

The behaviour was tested on a real server, but no game client was available. So nobody has yet seen how the game draws
anything. Check these first, with both packs in a world:

1. The router opens with its own GUI, and barrels, chests and other packs' containers still look normal.
2. Clicking the redstone, eco and energy buttons works with mouse, controller and touch. The server side was tested with the
   same inventory actions that these clicks should send.
3. The energy gauge follows the durability of its item.
4. Items show inside form screens when given a numeric ID, including blocks and items from other add-ons.
5. Forms of other add-ons still look normal.
6. Screens fit on a phone, with touch and with a controller.
7. Beam, highlight and flying item effects have the right position, size and colour.
8. The "?" beside the router, module and filter screens opens and closes, and the pages of the manual change when clicked.
9. Camouflaged routers and the Extruder Mk2's template blocks look like the block they copy, and turn the right way.

## Router

| Java | Bedrock | Mapping |
|---|---|---|
| Block, model, 4 facings, active state | custom block with geometry, states and permutations | Same |
| Buffer, module and upgrade slots | `minecraft:block_entity` container | Same. The engine keeps the slots in step for all players |
| Which items a slot accepts | block containers cannot restrict items | Alternative: the script moves a wrong item to the right slot or returns it. It is visible in the slot for a moment |
| Shift-click into a router | the engine fills the first free slot | Alternative: the script then moves modules and upgrades to their own slots |
| GUI buttons and gauge | containers have no buttons | Alternative: items in 7 extra slots act as controls. They exist only while someone is looking, and are removed anywhere else. The configure button appears when there is something to configure |
| Custom router name | – | Same: Java's router does not keep a name either. The title is always "Modular Router" |
| Router data | 1 KB of block dynamic properties per pack | Same: everything fits in the block |
| Redstone mode, modules and upgrades stay in the dropped router | item data only on items that do not stack | Alternative: a router with something to remember drops as a separate, unstackable item. In creative mode, where Java deletes them, modules and upgrades drop loose |
| Forge Energy | no energy system | Alternative: energy is a script value. Items tagged `modularrouters:energy_item` hold 100 FE per point of durability, and other add-ons can use the script event `modularrouters:energy`. **Without such an add-on nothing produces energy** |
| Energy use shown in the GUI | – | Alternative: counts all 9 modules. Java forgets the ninth |
| Redstone input | `redstone_consumer` | Same |
| Redstone output | `redstone_producer`; a block cannot be both consumer and producer | Alternative: the block changes to a second variant while it emits. All powered faces share one level, and only one face can power strongly. The change waits while someone has the screen open |
| Comparator output from the buffer | comparators ignore add-on containers | Alternative: the router sends the signal to a comparator that touches it or reads through one solid block. In the second case the block is powered, so dust beside it also lights up |
| Hoppers use only the buffer slot | hoppers, droppers and crafters ignore add-on containers | Alternative: the script moves the items: hoppers at the vanilla speed, hopper minecarts one item a tick. Items that droppers and crafters throw out are caught at the mouth; what does not fit goes back into the dropper |
| Pulse mode after a restart | – | Same, including Java's quirk that a signal which was already on does not count as a new pulse |
| Blast Upgrade | `ExplosionBeforeEvent` can change the affected blocks | Alternative: the script removes the router from an explosion's block list. When a Wither or the Ender Dragon breaks it, it comes back in the same moment with its contents (tested with a Wither) |
| Security Upgrade access | – | Alternative: owner and trusted players may open the router, as the manual says. Java's code checks only the trusted players, and lets everyone in when there are none |
| Camouflage Upgrade | a block cannot take another block's model at run time | Alternative: 5185 looks are built into the add-on: full blocks (turned logs, furnaces, glass, leaves), slabs, stairs with their corners, fences, walls, panes and bars with the sides they reach to, all with their real collision. High and low arms on one wall become all high. While it gives redstone power on one side only, a joined shape shows its simple form. The game pushes loose items off such stairs. Other shapes and blocks of other add-ons are refused with Java's message. The copied block's name is in the item's text only |
| Works while its chunk is loaded | scripts run only in ticking chunks | Same in practice; the ticking distance is the world's simulation distance |

## Screens

| Java | Bedrock | Mapping |
|---|---|---|
| Module, filter and Sync Upgrade screens | server forms redrawn with JSON UI | Alternative: same layout, but a click sends the form and opens the next one, so the screen may flicker |
| Dragging items into filter slots | forms cannot hold items | Alternative: click an item, then a slot. Augment slots work the same way |
| Two players editing one module | forms do not refresh by themselves | Alternative: the script checks that the module is unchanged before saving |
| Typing in a field, mouse wheel, arrow keys | forms with custom layouts have no text fields | Alternative: clicking the field opens a small entry window. Wheel and arrow keys do not work |
| Middle click or the C key to configure an installed module | add-ons cannot add keys or see middle clicks | Alternative: a "configure" button in the router opens a module picker for the player who clicked it |
| Tooltips and mouse-over help | no pointer on touch screens | Same with mouse; Not possible on touch, where only names are shown |
| Shift for more item information | item text cannot react to keys | Alternative: the settings are always listed, up to 20 lines of 50 characters. The usage texts are in the "?" help of the module screen, and in chat when an upgrade or augment is used in the air |
| Patchouli manual | no such mod | Alternative: a new manual written for this port, 57 pages in one screen, in English and Portuguese (Japanese keeps the jar's text). The client turns the pages by itself, so there is no wait for the server. It describes what this port does, so Java-only topics are left out |
| `moduleGuiBackgroundTint`, `renderFlyingItems`, `heldRouterShowsCamoRouters` | packs have no per-player client config | Alternative: each player sets them with `/modularrouters:options`. Items in flight can be hidden for one player only if everyone near the router hides them; the beam is always drawn |
| `alwaysShowSettings` | item text cannot react to keys | Not possible to switch off: the settings are always shown |

Two Minecraft UI files are overridden, `server_form.json` and `data_driven_container_screen.json`. Anything not marked as belonging
to this port is passed to Mojang's layout. Another pack that replaces the same controls can still conflict; the higher pack wins.
A container of another add-on with exactly 22 slots would also be drawn as a router.

## Modules, upgrades, augments and filters

| Java | Bedrock | Mapping |
|---|---|---|
| Item components with module settings | dynamic properties | Same, but only for items that do not stack: configured modules and filters have a stack size of 1 |
| Modules reach any block with an item handler | `minecraft:inventory` containers only | Alternative: vanilla and add-on containers work. The sided rules of furnaces, brewing stands and composters are written by hand |
| Activator acts as a fake player | simulated players exist only for GameTest | Alternative: the script reproduces a written list of vanilla uses: doors, levers, tools, buckets, bone meal (crops, trees, moss, flowers, huge mushrooms and fungi), shears, dyes, flower pots, thrown items with potions and ender pearls, frames, paintings (the 26 classic ones), feeding, breeding and more. Bows, crossbows and tridents do nothing, as in Java, where the fake player never lets go. Not on it: fishing rods (Java reels in before a fish can bite), eyes of ender, and items or blocks of other add-ons. Villagers are left out, as in Java |
| Breaker drops with enchantments | loot from `LootTableManager` with the tool | Same. The pickaxe's Fortune and Silk Touch apply |
| Placer | placing by script | Alternative: orientation and placing rules are written by hand, and were compared with a simulated player for all four directions. Coloured beds and banners come from small structures in the pack. Banners with a pattern and pots with sherds are refused, because a script cannot read either and they would be lost. Frames and paintings are refused as in Java |
| Extruder pushes entities | no block-push event | Alternative: the script pushes them with an impulse, stronger with Pushing Augments |
| Extruder Mk2 template blocks copy any block | same limit as camouflage | Alternative: the same looks in their simple form, since Java does not join them either. With the Mimic Augment, blocks that give light or redstone power do so here too |
| Player Module | inventory, equipment and `ender_inventory` components | Same, all five sections |
| Player Module while the player is offline | no access | Same: Java also needs the player online |
| Sender Mk3 to unloaded chunks or other dimensions | needs a loaded chunk | Same: Java also skips unloaded targets |
| Fluids in tanks by the millibucket | cauldrons and buckets only; no tank interface | Alternative: whole buckets between the router's bucket, the world, cauldrons and other routers. That is also what Java does with these. Tanks of other add-ons cannot be reached |
| XP Vacuum Augment | scripts cannot read the value of an orb or bottle, and there are no liquid XP mods | Alternative: an orb counts as 2 points and a bottle needs 7. Orbs always become Bottles o' Enchanting; Java's other forms and auto-eject into a tank need other mods' fluids and items |
| Energy modules | see Forge Energy above | Alternative: they move energy between routers. Other add-ons take part with the script event |
| Tags beginning with `c:` | Bedrock has fewer item tags | Alternative: explicit item lists |
| Mod Filter | an item's mod is its ID namespace | Same, but the list shows the namespace, not the mod's title |
| Tag Filter | uses Bedrock tags | Alternative: tags differ from Java, so filters cannot be copied across |
| Regex Filter | JavaScript expressions | Same, except Java-only syntax |
| Inspection Filter | durability and enchantments are readable; vanilla food values are not | Alternative: vanilla food values are a list in the script. Energy works for energy items, fluid for buckets |
| "Match components" | not all item data is readable | Alternative: compares name, lore, enchantments, durability and dynamic properties |
| Security Upgrade and claim mods | no claim mods | Same for access to the router; claims do not apply |
| Breaker and Extruder recipes keep the pickaxe | recipes cannot copy item data | Alternative: one item per pickaxe material, with its own recipe. The script watches the crafting player's items and copies the enchantments. If a crafter block makes the module, the enchantments are lost |
| Recipe that resets a module | a recipe gives a new item | Same: the settings are cleared, the augments come back, and the pickaxe stays |
| Recipe advancements | recipe `unlock` | Same |
| Server config file | none | Alternative: world settings, changed by an operator with `/modularrouters:config <key> [number]` and `/modularrouters:config_text <key> <true, false or dimensions>`. Two commands, because Bedrock does not accept a number where it expects text. `bleepVolume` is one value for everyone |

## Assets

| Java | Bedrock | Mapping |
|---|---|---|
| Beams, flying items, highlight boxes | drawn by code in Java | Alternative: particles and a client entity made for this port |
| Highlight boxes visible through walls | particles are hidden by blocks | Alternative: the box stands just outside the target block, and a coloured square in its middle is visible through walls |
| `success.ogg` is stereo | positioned sounds must be mono | Alternative: mixed to mono |
| Texts for French, Korean, Russian and Chinese | the jar has 28 lines missing in each, and the manual only in English and Japanese | Those are in English, as in Java |
| Brazilian Portuguese | not in the jar | Added, written for this port |
| Three outdated tooltips in those languages | their placeholders do not match the current mod | Corrected; `upgradeCount` uses the English line in some |
| `%d` and `%.02f` in texts | Bedrock fills in `%s` | Changed to `%s` and the script rounds the number |

## Other mods and the Marketplace

What the Java mod does with other mods, for anyone who wants to connect a Bedrock add-on. Nothing below is built yet, except the energy event.

| Java mod | What Modular Routers does with it | Needed on Bedrock |
|---|---|---|
| Any mod with Forge Energy | energy goes into and out of routers | works through the script event `modularrouters:energy`, if the other add-on uses it |
| Any mod with tanks | Fluid Modules fill and empty them | an add-on that lets scripts reach its tanks |
| JEI | drag items from the list into filters | a recipe viewer that other add-ons can talk to |
| Jade, The One Probe | shows a router's modules and upgrades when looked at | an overlay that other add-ons can add text to |
| FTB Filter System | its filters work in modules | the same filter add-on |
| Create, Actually Additions | XP Vacuum makes their solid experience items | their item IDs |
| PneumaticCraft, Cyclic, Industrial Foregoing, Sophisticated Core | XP Vacuum makes their liquid experience | their fluids, reachable by script |
| Patchouli | shows the manual | not needed: built in |

- JEI, Jade, The One Probe and FTB Filter System do not exist on Bedrock. Not possible. They are not counted in the checklist.
- Other add-ons cannot extend the port's lists (blacklists, camouflage looks) the way Java packs extend tags.
- Mojang's Creator Tools check for Marketplace add-ons rejects packs with custom UI. This port can be shared as a `.mcaddon`,
  but not sold or published as a Marketplace add-on.
