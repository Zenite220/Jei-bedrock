# Checklist: Modular Routers Complete

Everything found in `modular-routers-13.2.7+mc1.21.1.jar`
(sha256 `3bb8ff7096c87920ecda1bc9d81a3ca5df6e7830b9dcfe1836be4e205ea02049`), and how far its Bedrock version has got.

This file is updated by hand from here on.

**Asset** is the converted file in `RP/`. **Function** is the behaviour in the game.

| Mark | Asset | Function |
|---|---|---|
| ✅ | Converted, and passes the static checks in `tools/validate_rp.py` | Implemented, and its logic tested on a real Bedrock server |
| 🟡 | Built and checked statically, but its look depends on the game engine and needs an in-game look | Works only partly like Java, or not tested, as noted |
| ⬜ | Not done | Not possible on Bedrock |

**State: 300 of 361 marks in the tables below are ✅ (83.1 %), 60 are 🟡 and 1 ⬜.** After Phase 2 it was 104 (28.8 %), 56 and 201.
Of the 🟡, most are screens and effects that work but whose look nobody has seen.

"Tested" means on Bedrock Dedicated Server 1.26.71, with test worlds, simulated players, and test players on real network
connections (`tests/`, results in `REPORT.md`). No game client was available, so **nothing has been seen on a screen yet**:
see `LIMITATIONS.md`.

## 1. Blocks

| ID | Java properties | Model and textures | Function |
|---|---|---|---|
| `modular_router` | metal; hardness 1.5, resistance 6.0 (20000 with Blast Upgrade); faster with a pickaxe, drops with any tool; states `facing`, `active`, `can_emit`; comparator output | ✅ geometry, 10 textures, 12-frame active animation | ✅ |
| `template_frame` | stands in for the Extruder Mk2 template blocks; no item, no drops | ✅ geometry, texture | ✅ |

## 2. Router systems

| System | Java behaviour to match | Function |
|---|---|---|
| Slots | 1 buffer, 9 modules, 5 upgrades; modules run in slot order | ✅ |
| Tick rate | 20 ticks, −2 per Speed Upgrade, minimum 2 | ✅ |
| Items per operation | 2^n for n Stack Upgrades, maximum 64 | ✅ value given to modules |
| Fluid rate | 50 mB/t + 10 per Fluid Upgrade, maximum 400 | ✅ allowance given to modules |
| Energy buffer | 50,000 FE capacity and 1,000 FE/t per Energy Upgrade; direction from router, to router or none | ✅ |
| Redstone modes | always, low, high, never, pulse | ✅ |
| Redstone output | per face, weak or strong, from Detector modules | ✅ alternative for mixed levels |
| Comparator output | from the buffer | ✅ alternative |
| Eco mode | after 100 idle ticks, runs every 100 ticks | ✅ |
| Active state | front animation while working, off with 3 Mufflers | ✅ state; look not seen |
| Persistence | settings, modules, upgrades and custom name kept on the dropped item; buffer contents drop | ✅ except the custom name, which Java does not keep either |
| Hopper and pipe access | buffer slot only | ✅ hoppers |
| Permissions | Security Upgrade list; Override Card bypasses it | ✅ access check; editing the list ✅ |
| Multiplayer | several players in one router, no item duplication or loss | ✅ |
| Range | base and maximum per module, changed by Range augments | ✅ calculation; used by modules ✅ |

## 3. Modules (22)

Each has an icon, a tinted GUI background and a screen variant. 🟡 is the screen.

| ID | Name | Range and specifics | Icon, background | Screen | Function |
|---|---|---|---|---|---|
| `activator_module` | Activator Module | range 5–10; attack costs 150 FE | ✅ | 🟡 `activator` | 🟡 a written list of vanilla uses, sampled by tests; items of other add-ons do nothing |
| `breaker_module` | Breaker Module | adjacent; uses the pickaxe it was crafted with | ✅ | 🟡 `breaker` | ✅ |
| `creative_module` | Creative Module | no recipe | ✅ | 🟡 `basic` | ✅ |
| `detector_module` | Detector Module | signal 0–15, weak or strong | ✅ | 🟡 `detector` | ✅ |
| `distributor_module` | Distributor Module | up to 8 targets, 24–48; 4 strategies; push or pull | ✅ | 🟡 `distributor` | ✅ |
| `dropper_module` | Dropper Module | – | ✅ | 🟡 `basic` | ✅ |
| `energy_distributor_module` | Energy Distributor Module | up to 8 targets, 8–48 | ✅ | 🟡 `energy_distributor` | ✅ |
| `energy_output_module` | Energy Output Module | – | ✅ | 🟡 `basic` | ✅ |
| `extruder_module_1` | Extruder Module Mk1 | 16–32 | ✅ | 🟡 `basic` | ✅ |
| `extruder_module_2` | Extruder Module Mk2 | 32–64; 9 template slots | ✅ | 🟡 `extruder_2` | ✅ |
| `flinger_module` | Flinger Module | speed 0–20, pitch ±90°, yaw ±60° | ✅ | 🟡 `flinger` | ✅ |
| `fluid_module` | Fluid Module Mk1 | adjacent; tanks or world | ✅ | 🟡 `fluid` | ✅ alternative: buckets, world and cauldrons; other add-ons have no tanks to reach |
| `fluid_module_2` | Fluid Module Mk2 | 12–24 | ✅ | 🟡 `fluid` | ✅ alternative: buckets, world and cauldrons; other add-ons have no tanks to reach |
| `placer_module` | Placer Module | – | ✅ | 🟡 `basic` | ✅ except banners with a pattern and pots with sherds, which are refused so that nothing is lost |
| `player_module` | Player Module | main, main without hotbar, armour, offhand or ender chest | ✅ | 🟡 `player` | ✅ |
| `puller_module_1` | Puller Module Mk1 | adjacent | ✅ | 🟡 `basic` | ✅ |
| `puller_module_2` | Puller Module Mk2 | 12–24 | ✅ | 🟡 `basic` | ✅ |
| `sender_module_1` | Sender Module Mk1 | 8–16, straight line, needs line of sight | ✅ | 🟡 `basic` | ✅ |
| `sender_module_2` | Sender Module Mk2 | 24–48 | ✅ | 🟡 `basic` | ✅ |
| `sender_module_3` | Sender Module Mk3 | any distance or dimension | ✅ | 🟡 `basic` | ✅ |
| `vacuum_module` | Vacuum Module | 6–12; XP with augment | ✅ | 🟡 `vacuum` | ✅ |
| `void_module` | Void Module | – | ✅ | 🟡 `basic` | ✅ |

Shared by all modules:

| Feature | Function |
|---|---|
| 9 filter slots | ✅ |
| whitelist / blacklist | ✅ |
| match damage | ✅ |
| match components | ✅ |
| match item tags | ✅ |
| match all / any | ✅ |
| terminate when run / not run | ✅ |
| 7 directions | ✅ |
| 4 augment slots | ✅ |
| target binding, with highlight boxes | ✅ |
| recipe that resets a module | ✅ |
| block highlight and settings in the item tooltip | ✅ |

## 4. Upgrades (9)

One slot per type.

| ID | Name | Limit | Effect | Icon | Function |
|---|---|---|---|---|---|
| `blast_upgrade` | Blast Upgrade | 1 | explosion-proof | ✅ | ✅ |
| `camouflage_upgrade` | Camouflage Upgrade | 1 | copies the look of a block | ✅ | 🟡 5185 looks: full blocks, slabs, stairs, fences, walls, panes and bars; other shapes are refused; look not seen |
| `energy_upgrade` | Energy Upgrade | 64 | +50,000 FE, +1,000 FE/t | ✅ | ✅ |
| `fluid_upgrade` | Fluid Transfer Upgrade | 35 | +10 mB/t | ✅ | ✅ allowance; used by the fluid modules ✅ |
| `muffler_upgrade` | Muffler Upgrade | 3 | 1 sounds, 2 particles, 3 animation | ✅ | ✅ sound and animation; particles ✅ |
| `security_upgrade` | Security Upgrade | 1 | owner plus 6 players | ✅ | ✅ access; adding players ✅ |
| `speed_upgrade` | Speed Upgrade | 9 | −2 ticks | ✅ | ✅ |
| `stack_upgrade` | Stack Upgrade | 6 | doubles items per operation | ✅ | ✅ |
| `sync_upgrade` | Sync Upgrade | 1 | tuning 0–19; has its own screen | ✅ | ✅ timing; tuning screen ✅ |

## 5. Augments (11)

| ID | Name | Allowed in, and limit | Icon | Function |
|---|---|---|---|---|
| `fast_pickup_augment` | Fast Pickup Augment | Vacuum: 1 | ✅ | ✅ |
| `filter_round_robin_augment` | Filter Round Robin Augment | all but Creative: 1 | ✅ | ✅ |
| `mimic_augment` | Mimic Augment | Extruder Mk2: 1 | ✅ | ✅ |
| `pickup_delay_augment` | Pickup Delay Augment | Dropper, Flinger: 20 | ✅ | ✅ |
| `pushing_augment` | Pushing Augment | Extruders: 64 | ✅ | ✅ |
| `range_down_augment` | Range Down Augment | ranged modules: down to range 1 | ✅ | ✅ |
| `range_up_augment` | Range Up Augment | ranged modules: up to maximum range | ✅ | ✅ |
| `redstone_augment` | Redstone Augment | all: 1 | ✅ | ✅ |
| `regulator_augment` | Regulator Augment | all but Detector, Extruder Mk2: 1 | ✅ | ✅ |
| `stack_augment` | Stack Augment | 6; not Detector, Extruders, Breaker, Placer, Fluid | ✅ | ✅ |
| `xp_vacuum_augment` | XP Vacuum Augment | Vacuum: 1 | ✅ | 🟡 works, but the value of an orb is estimated |

## 6. Smart filters (5)

| ID | Name | Does | Icon | Screen | Function |
|---|---|---|---|---|---|
| `bulk_item_filter` | Bulk Item Filter | 54 items; merge or load from an inventory | ✅ | 🟡 | ✅ |
| `inspection_filter` | Inspection Filter | 6 rules on durability, fluid, energy, enchantment level or food | ✅ | 🟡 | ✅ |
| `mod_filter` | Mod Filter | 6 mods | ✅ | 🟡 | ✅ |
| `regex_filter` | Regex Filter | 6 expressions on the item ID | ✅ | 🟡 | ✅ |
| `tag_filter` | Tag Filter | 6 tags | ✅ | 🟡 | ✅ |

## 7. Other items (5)

| ID | Name | Use | Icon | Function |
|---|---|---|---|---|
| `blank_module` | Blank Module | crafting part | ✅ | ✅ |
| `blank_upgrade` | Blank Upgrade | crafting part | ✅ | ✅ |
| `augment_core` | Augment Core | crafting part | ✅ | ✅ |
| `override_card` | Security Override Card | bypasses Security Upgrades; no recipe | ✅ | ✅ |
| `manual` | Guide book | guide book, 57 pages | ✅ | ✅ |

Creative tab "Modular Routers": 🟡 built, look not seen. `range_upgrade` and `rangedown_upgrade` still have names in the Java language files, but no such items exist.

## 8. Recipes (58)

`#` is a tag; tags starting `c:` are NeoForge's and need Bedrock item lists. Full data is in `port_data/java_data.json`.

| Recipe | Type | Ingredients | Makes | Function |
|---|---|---|---|---|
| `activator_module` | shaped | RLR / DMD / RQR; D = dispenser, L = lever, M = blank_module, Q = #c:gems/quartz, R = #c:dusts/redstone | 1 | ✅ |
| `augment_core` | shapeless | blank_module + blank_upgrade | 4 | ✅ |
| `blank_module` | shaped | ·R· / PPP / GGG; G = #c:nuggets/gold, P = paper, R = #c:dusts/redstone | 6 | ✅ |
| `blank_upgrade` | shaped | PPG / PLG / ·PG; G = #c:nuggets/gold, L = #c:gems/lapis, P = paper | 4 | ✅ |
| `blast_upgrade` | shaped | IOI / OBO / IOI; B = blank_upgrade, I = iron_bars, O = #c:obsidians | 1 | ✅ |
| `breaker_module` | special | Blank Module + undamaged pickaxe → Breaker Module holding it | 1 | ✅ |
| `bulk_item_filter` | shaped | IGI / MDM / IGI; D = #c:gems/diamond, G = #c:glass_blocks, I = #c:ingots/iron, M = blank_module | 1 | ✅ |
| `camouflage_upgrade` | shapeless | blank_upgrade + #c:dyes/red + #c:dyes/green + #c:dyes/blue | 1 | ✅ |
| `detector_module` | shapeless | blank_module + comparator | 1 | ✅ |
| `distributor_module` | shaped | ·S· / SMS; M = blank_module, S = sender_module_2 | 1 | ✅ |
| `dropper_module` | shapeless | blank_module + dropper | 1 | ✅ |
| `energy_distributor_module` | shapeless | energy_output_module + distributor_module | 1 | ✅ |
| `energy_output_module` | shaped | ·R· / GBG / ·Q·; B = blank_module, G = #c:ingots/gold, Q = #c:gems/quartz, R = #c:storage_blocks/redstone | 1 | ✅ |
| `energy_upgrade` | shaped | QRQ / ·B· / QGQ; B = blank_upgrade, G = #c:ingots/gold, Q = #c:gems/quartz, R = #c:storage_blocks/redstone | 1 | ✅ |
| `extruder_module_1` | special | Blank Module + Placer Module + Breaker Module → Extruder Mk1, keeps the pickaxe | 1 | ✅ |
| `extruder_module_2` | shapeless | blank_module + #c:chests/wooden | 1 | ✅ |
| `fast_pickup_augment` | shapeless | augment_core + fishing_rod | 1 | ✅ |
| `filter_round_robin_augment` | shapeless | augment_core + clock | 1 | ✅ |
| `flinger_module` | shapeless | dropper_module + gunpowder | 1 | ✅ |
| `fluid_module` | shaped | ·C· / GMG; C = cauldron, G = #c:glass_blocks, M = blank_module | 1 | ✅ |
| `fluid_module_2` | shapeless | fluid_module + prismarine_shard | 1 | ✅ |
| `fluid_module_2_x4` | shapeless | 4× fluid_module + prismarine_shard | 4 | ✅ |
| `fluid_upgrade` | shaped | ·U· / GBG; B = blank_upgrade, G = #c:glass_blocks, U = bucket | 3 | ✅ |
| `guide_book` | special | Book + Blank Module → manual | 1 | ✅ |
| `inspection_filter` | shaped | EBE / ·P·; B = bulk_item_filter, E = spider_eye, P = paper | 1 | ✅ |
| `mimic_augment` | shapeless | augment_core + #c:obsidians + #c:dusts/redstone + #c:dusts/glowstone | 1 | ✅ |
| `mod_filter` | shapeless | bulk_item_filter + repeater + redstone_torch | 1 | ✅ |
| `modular_router` | shaped | IBI / BMB / IBI; B = iron_bars, I = #c:ingots/iron, M = blank_module | 4 | ✅ |
| `muffler_upgrade` | shaped | ·W· / WBW / ·W·; B = blank_upgrade, W = #wool | 4 | ✅ |
| `pickup_delay_augment` | shapeless | augment_core + #c:slimeballs | 1 | ✅ |
| `placer_module` | shapeless | blank_module + dispenser + dirt | 1 | ✅ |
| `player_module` | shaped | ·H· / SZP / ·C·; C = diamond_chestplate, H = diamond_helmet, P = puller_module_2, S = sender_module_3, Z = wither_skeleton_skull | 1 | ✅ |
| `puller_module_1` | shapeless | blank_module + sticky_piston | 1 | ✅ |
| `puller_module_2` | shapeless | puller_module_1 + #c:ender_pearls | 1 | ✅ |
| `puller_module_2_x4` | shapeless | 4× puller_module_1 + #c:ender_pearls | 4 | ✅ |
| `pushing_augment` | shaped | PMP; M = augment_core, P = piston | 1 | ✅ |
| `range_down_augment` | shaped | ·S· / QMQ / ·Q·; M = augment_core, Q = #c:gems/quartz, S = #c:rods/wooden | 4 | ✅ |
| `range_down_from_up` | shapeless | range_up_augment | 1 | ✅ |
| `range_up_augment` | shaped | ·Q· / QMQ / ·S·; M = augment_core, Q = #c:gems/quartz, S = #c:rods/wooden | 4 | ✅ |
| `range_up_from_down` | shapeless | range_down_augment | 1 | ✅ |
| `redstone_augment` | shaped | ·T· / RMR / ·T·; M = augment_core, R = #c:dusts/redstone, T = redstone_torch | 1 | ✅ |
| `regex_filter` | shapeless | bulk_item_filter + comparator | 1 | ✅ |
| `regulator_augment` | shaped | ·Q· / CMC / ·Q·; C = comparator, M = augment_core, Q = #c:gems/quartz | 1 | ✅ |
| `reset_module` | special | configured module → same module, settings cleared | 1 | ✅ |
| `security_upgrade` | shaped | ·Q· / NBN / ·R·; B = blank_upgrade, N = #c:nuggets/gold, Q = #c:gems/quartz, R = #c:dusts/redstone | 1 | ✅ |
| `sender_module_1` | shapeless | blank_module + bow + #arrows | 1 | ✅ |
| `sender_module_1_alt` | shapeless | blank_module + piston | 1 | ✅ |
| `sender_module_2` | shapeless | sender_module_1 + #c:ender_pearls | 1 | ✅ |
| `sender_module_2_x4` | shapeless | 4× sender_module_1 + #c:ender_pearls | 4 | ✅ |
| `sender_module_3` | shapeless | sender_module_2 + end_stone + ender_chest | 1 | ✅ |
| `speed_upgrade` | shaped | RIR / NBN / GZG; B = blank_upgrade, G = #c:gunpowders, I = #c:ingots/gold, N = #c:nuggets/gold, R = #c:dusts/redstone, Z = #c:rods/blaze | 3 | ✅ |
| `stack_augment` | shapeless | augment_core + stack_upgrade | 1 | ✅ |
| `stack_upgrade` | shapeless | blank_upgrade + #stone_bricks + #c:bricks | 1 | ✅ |
| `sync_upgrade` | shaped | RST / RBR; B = blank_upgrade, R = #c:dusts/redstone, S = #c:stones, T = redstone_torch | 16 | ✅ |
| `tag_filter` | shapeless | bulk_item_filter + paper + #c:dyes/black | 1 | ✅ |
| `vacuum_module` | shapeless | blank_module + hopper + ender_eye | 1 | ✅ |
| `void_module` | shapeless | blank_module + lava_bucket | 1 | ✅ |
| `xp_vacuum_augment` | shapeless | augment_core + soul_sand | 1 | ✅ |

Also: 1 loot table ✅, 54 recipe-unlock advancements (recipe `unlock` rules here) ✅, and 11 tags 🟡 (fixed lists in the scripts and recipes; packs cannot extend them).

## 9. Sounds

| Sound | Played for | File, subtitle | Function |
|---|---|---|---|
| `error` | refused access, bad target or camouflage, bad regex | ✅ | ✅ refused access, others ✅ |
| `success` | target set, filter merged, upgrade configured | ✅ (stereo mixed to mono, so it can be positioned) | ✅ |
| `thud` | Flinger throw | ✅ | ✅ |

## 10. Models, animations and effects

| Asset | Source | Converted | Function |
|---|---|---|---|
| Router, template frame geometry | block models | ✅ | 🟡 router, 🟡 frame |
| Front face animation | `.mcmeta`, 12 frames, 2 ticks each | ✅ flipbook | 🟡 |
| Item beams, thick and thin | code only (`BeamRenderer`) | 🟡 particles, colour set by script | ✅ |
| Items flying along beams | code only | 🟡 client entity, model, animation | ✅ |
| Target and camouflage highlight boxes | code only | 🟡 particle | ✅ |
| Energy warning blink | code only | 🟡 UI animation | 🟡 |
| `particleblob.png` | not used by this version of the Java mod | ✅ kept | – |

The jar has no entity models and no animation files of its own.

## 11. Screens

Positions come from the decompiled Java screens. `port_data/ui_contract.json` holds the element numbers the scripts must use,
and `docs/previews/` holds a drawing of each layout. The previews are drawn by `tools/build_ui.py`, not by the game:
red marks a slot, blue a help area, purple an icon chosen at run time, and labels show element names.

| Screen | Size | Layout | Drawn | Function |
|---|---|---|---|---|
| Router | 176×186 | [router](docs/previews/router.png) | 🟡 | 🟡 logic tested, look not seen |
| Module (plain) | 192×198 | [module.basic](docs/previews/module.basic.png) | 🟡 | ✅ |
| Activator Module | 192×198 | [module.activator](docs/previews/module.activator.png) | 🟡 | ✅ |
| Breaker Module | 192×198 | [module.breaker](docs/previews/module.breaker.png) | 🟡 | ✅ |
| Detector Module | 192×198 | [module.detector](docs/previews/module.detector.png) | 🟡 | ✅ |
| Distributor Module | 192×198 | [module.distributor](docs/previews/module.distributor.png) | 🟡 | ✅ |
| Energy Distributor Module | 192×198 | [module.energy_distributor](docs/previews/module.energy_distributor.png) | 🟡 | ✅ |
| Extruder Module 2 | 192×198 | [module.extruder_2](docs/previews/module.extruder_2.png) | 🟡 | ✅ |
| Flinger Module | 192×198 | [module.flinger](docs/previews/module.flinger.png) | 🟡 | ✅ |
| Fluid Module | 192×198 | [module.fluid](docs/previews/module.fluid.png) | 🟡 | ✅ |
| Player Module | 192×198 | [module.player](docs/previews/module.player.png) | 🟡 | ✅ |
| Vacuum Module | 192×198 | [module.vacuum](docs/previews/module.vacuum.png) | 🟡 | ✅ |
| Bulk Item Filter | 176×233 | [bulk_item_filter](docs/previews/bulk_item_filter.png) | 🟡 | ✅ |
| Inspection Filter | 176×191 | [inspection_filter](docs/previews/inspection_filter.png) | 🟡 | ✅ |
| Mod Filter | 176×252 | [mod_filter](docs/previews/mod_filter.png) | 🟡 | ✅ |
| Tag Filter | 256×252 | [tag_filter](docs/previews/tag_filter.png) | 🟡 | ✅ |
| Regex Filter | 176×186 | [regex_filter](docs/previews/regex_filter.png) | 🟡 | ✅ |
| Sync Upgrade | 176×48 | [sync_upgrade](docs/previews/sync_upgrade.png) | 🟡 | ✅ |
| Module picker (port only) | 176×104 | [select_module](docs/previews/select_module.png) | 🟡 | ✅ |
| Manual (Patchouli in Java) | 300×206 | [manual](docs/previews/manual.png) | 🟡 | ✅ |

Number and text entry window (mod's frame around a Bedrock form): 🟡, function ✅.

## 12. Languages

| Language | Texts | Manual | Files |
|---|---|---|---|
| Brazilian Portuguese | not in the jar; written for this port | written for this port | `pt_BR.lang` |
| en_US | complete | original | ✅ |
| fr_FR | 28 lines missing in the jar, shown in English | not in the jar, shown in English | ✅ |
| ja_JP | complete | translated | ✅ |
| ko_KR | 28 lines missing in the jar, shown in English | not in the jar, shown in English | ✅ |
| ru_RU | 28 lines missing in the jar, shown in English | not in the jar, shown in English | ✅ |
| zh_CN | 28 lines missing in the jar, shown in English | not in the jar, shown in English | ✅ |

## 13. Config (62)

Names are as in the jar, except that its misspelling `mBperFluidUpgade` is `mBperFluidUpgrade` here. Operators change them with
`/modularrouters:config <key> [number]` or `/modularrouters:config_text <key> <true, false, or dimensions>`; they are stored in the world.
Players change the "Client" ones for themselves with `/modularrouters:options <key> <true or false>`.

| File | Key | Default | Allowed | Function |
|---|---|---|---|---|
| Common | `sender1BaseRange` | 8 | 1 or more | ✅ |
| Common | `sender1MaxRange` | 16 | 1 or more | ✅ |
| Common | `sender2BaseRange` | 24 | 1 or more | ✅ |
| Common | `sender2MaxRange` | 48 | 1 or more | ✅ |
| Common | `vacuumBaseRange` | 6 | 1 or more | ✅ |
| Common | `vacuumMaxRange` | 12 | 1 or more | ✅ |
| Common | `extruder1BaseRange` | 16 | 1 or more | ✅ |
| Common | `extruder1MaxRange` | 32 | 1 or more | ✅ |
| Common | `extruder2BaseRange` | 32 | 1 or more | ✅ |
| Common | `extruder2MaxRange` | 64 | 1 or more | ✅ |
| Common | `puller2BaseRange` | 12 | 1 or more | ✅ |
| Common | `puller2MaxRange` | 24 | 1 or more | ✅ |
| Common | `fluid2BaseRange` | 12 | 1 or more | ✅ |
| Common | `fluid2MaxRange` | 24 | 1 or more | ✅ |
| Common | `senderParticles` | true | on/off | ✅ |
| Common | `pullerParticles` | true | on/off | ✅ |
| Common | `placerParticles` | true | on/off | ✅ |
| Common | `breakerParticles` | true | on/off | ✅ |
| Common | `vacuumParticles` | true | on/off | ✅ |
| Common | `flingerEffects` | true | on/off | ✅ |
| Common | `extruderSound` | true | on/off | ✅ |
| Common | `extruderPushEntities` | true | on/off | ✅ |
| Common | `breakerHarvestLevelLimit` | true | on/off | ✅ |
| Common | `dimensionBlacklist` | [] | list | ✅ |
| Common | `baseTickRate` | 20 | 1 or more | ✅ |
| Common | `ticksPerUpgrade` | 2 | 1 or more | ✅ |
| Common | `hardMinTickRate` | 2 | 1 or more | ✅ |
| Common | `ecoTimeout` | 100 | 1 or more | ✅ |
| Common | `lowPowerTickRate` | 100 | 1 or more | ✅ |
| Common | `fluidBaseTransferRate` | 50 | 1 or more | ✅ |
| Common | `fluidMaxTransferRate` | 400 | 1 or more | ✅ |
| Common | `mBperFluidUpgade` | 10 | 1 or more | ✅ |
| Common | `fePerEnergyUpgrade` | 50000 | 1 or more | ✅ |
| Common | `feXferPerEnergyUpgrade` | 1000 | 1 or more | ✅ |
| Common | `blockBreakXPDrops` | true | on/off | ✅ |
| Common | `activatorModuleEnergyCost` | 0 | 0 or more | ✅ |
| Common | `activatorModuleEnergyCostAttack` | 150 | 0 or more | ✅ |
| Common | `breakerModuleEnergyCost` | 0 | 0 or more | ✅ |
| Common | `detectorModuleEnergyCost` | 0 | 0 or more | ✅ |
| Common | `distributorModuleEnergyCost` | 0 | 0 or more | ✅ |
| Common | `dropperModuleEnergyCost` | 0 | 0 or more | ✅ |
| Common | `energydistributorModuleEnergyCost` | 0 | 0 or more | ✅ |
| Common | `energyoutputModuleEnergyCost` | 0 | 0 or more | ✅ |
| Common | `extruderModule1EnergyCost` | 0 | 0 or more | ✅ |
| Common | `extruderModule2EnergyCost` | 0 | 0 or more | ✅ |
| Common | `flingerModuleEnergyCost` | 0 | 0 or more | ✅ |
| Common | `fluidModuleEnergyCost` | 0 | 0 or more | ✅ |
| Common | `fluidModule2EnergyCost` | 0 | 0 or more | ✅ |
| Common | `placerModuleEnergyCost` | 0 | 0 or more | ✅ |
| Common | `playerModuleEnergyCost` | 0 | 0 or more | ✅ |
| Common | `pullerModule1EnergyCost` | 0 | 0 or more | ✅ |
| Common | `pullerModule2EnergyCost` | 0 | 0 or more | ✅ |
| Common | `senderModule1EnergyCost` | 0 | 0 or more | ✅ |
| Common | `senderModule2EnergyCost` | 0 | 0 or more | ✅ |
| Common | `senderModule3EnergyCost` | 0 | 0 or more | ✅ |
| Common | `vacuumModuleEnergyCost` | 0 | 0 or more | ✅ |
| Common | `voidModuleEnergyCost` | 0 | 0 or more | ✅ |
| Common | `bleepVolume` | 0.5 | 0.0–2.0 | ✅ |
| Client | `alwaysShowSettings` | true | on/off | ⬜ not possible: the settings are always shown |
| Client | `moduleGuiBackgroundTint` | true | on/off | ✅ |
| Client | `renderFlyingItems` | true | on/off | ✅ |
| Client | `heldRouterShowsCamoRouters` | true | on/off | ✅ |

## 14. Manual

Since 1.3.0 the port has its own manual: 57 pages about every block, module, upgrade, augment and filter, with the recipes. The list below
is the jar's book, whose topics it covers.

6 categories, 55 entries: text and 5 images ✅, screen 🟡, function ✅.

| Category | Entries |
|---|---|
| Introduction | Augments, Smart Filters, Miscellaneous Stuff, Modular Router Overview, Modules, Overview, Upgrades |
| Modular Router | Modular Router, Termination |
| Modules | Activator Module, Breaker Module, Creative Module, Detector Module, Distributor Module, Dropper Module, Energy Distributor Module, Energy Output Module, Extruder Module Mk1, Extruder Module Mk2, Flinger Module, Fluid Module Mk1, Fluid Module Mk2, Placer Module, Player Module, Puller Module Mk1, Puller Module Mk2, Sender Module Mk1, Sender Module Mk2, Sender Module Mk3, Vacuum Module, Void Module |
| Upgrades | Blast Upgrade, Camouflage Upgrade, Energy Upgrade, Fluid Transfer Upgrade, Muffler Upgrade, Security Upgrade, Speed Upgrade, Stack Upgrade, Sync Upgrade |
| Augments | Fast Pickup Augment, Mimic Augment, Pickup Delay Augment, Pushing Augment, Range Down Augment, Range Up Augment, Redstone Augment, Regulator Augment, Stack Augment, XP Vacuum Augment |
| Smart Filters | Bulk Item Filter, FTB Filter System, Inspection Filter, Mod Filter, Regex Filter |

## 15. Integrations with other Java mods

JEI, Jade, The One Probe and FTB Filter System have no Bedrock version to connect to; see `LIMITATIONS.md`. Patchouli is replaced by the manual screen.

## 16. Delivery

| Item | State |
|---|---|
| `RP/` | 🟡 complete, not opened in the game |
| `BP/` with scripts | router ✅, modules ✅ |
| Licence and attribution | ✅ `LICENSE`, `NOTICE.md` |
| Gameplay and multiplayer tests, reports | ✅ `tests/`, `REPORT.md` |
| `dist/modular_routers.mcaddon`, loaded from the finished file on a server | ✅ |
