# Report: Modular Routers Complete 1.3.1

Port of Modular Routers 13.2.7 (Minecraft Java 1.21.1) to Bedrock 1.26.70 and newer. File: `dist/modular_routers.mcaddon`.

## Before and after

Counted from the marks in the tables of `CHECKLIST.md`, the same way both times. The same 361 marks exist in both versions.

| | Before (commit `5d19e80`) | After |
|---|---|---|
| ✅ done and tested | 104 (**28.8 %**) | 300 (**83.1 %**) |
| 🟡 partly like Java, or never seen or tested | 56 | 60 |
| ⬜ missing | 201 | 1 |
| Counting 🟡 as half | 36.6 % | 91.4 % |

What keeps it from 100 %:

- 57 of the 🟡 are looks: screens, models and effects that are built and pass the static checks, but nobody has seen them in the game.
- 3 are functions. The Activator reproduces a written list of vanilla uses. Camouflage offers full blocks,
  slabs, stairs, fences, walls and panes, but no other shapes. The value of experience orbs is estimated.
- The ⬜ is `alwaysShowSettings`: item text cannot react to keys, so the settings are always shown.

JEI, Jade, The One Probe and FTB Filter System are not in the count. They have no Bedrock version.

## What is in it

| | |
|---|---|
| Blocks | Modular Router (inventory, energy, redstone in and out, comparator, hoppers, eco mode, saving), template frame |
| Modules | all 22 |
| Upgrades, augments, smart filters | all 9, 11 and 5 |
| Other items | Blank Module, Blank Upgrade, Augment Core, Override Card, guide book |
| Recipes | all 58. They take 175 Bedrock files, because Bedrock has fewer item tags and one item per pickaxe material |
| Screens | router, 11 module screens, 5 filters, Sync Upgrade, module picker, manual with all 55 entries |
| Assets | textures, models, front animation, 3 sounds, 6 languages, beams, flying items, highlight boxes |
| Config | all 62 settings by command; one has no effect (above) |

`LIMITATIONS.md` describes everything that works differently from Java.

## Tests

On Bedrock Dedicated Server 1.26.71. Expected results come from Java's decompiled code.

| Test | What | Checks passed |
|---|---|---|
| `core` | tick rate, redstone, energy, hoppers, comparators, explosions, 50 µs per idle router and tick | 90 |
| `modules` | module behaviour, 33 filter cases, all directions, beds, banners and signs, camouflage shapes, chains of routers without loss or duplication | 95 |
| `activator` | block, item, entity and attack uses, potions, pots, paintings, huge mushrooms | 54 |
| `blocks` | droppers, crafters, hopper minecarts, comparators behind a block, a Wither against 25 protected routers | 18 |
| `options` | every range, energy cost and switch; remaining augments | 44 |
| `players`, `interplay` | simulated players: placing, mining, Player Module, breaking a full router | 44 |
| `persist` | server restart with nine fully configured modules | 6 |
| `gui.js` | three network clients in one router: buttons, slots, security, lost connection, 929 random actions without loss | 83 |
| `screens.js` | every other screen, targets, crafting with enchantments, resetting, manual | 113 |
| `recipes.js` | crafted at a table: every recipe file except the glass colours; all were unlocked by their ingredients | 127 recipes |
| `effects.js` | particles, sounds and flying items a client is told to show, and the options that hide them | 25 |
| `run_package.py` | the finished file, both packs, in a plain world: no errors or warnings | loads and works |
| `validate_bp.py`, `validate_rp.py` | static checks | 47, no problems |

In the last full run four checks failed at first. All four were faults of the tests (an expectation from the old version, one test
clearing another's place, chickens that hop, a zombie's armour); corrected, they passed.

Fixed in 1.3.1: a Wither could still destroy a router with a Blast Upgrade, or some of its contents, when its own explosion removed
the loose items first (seen in 3 of 6 repeated tests). The contents now come back from the saved copy.

New in 1.3.0: a "?" tab outside the router, module and filter screens that explains how to use them; a new manual with 57 pages that
turns its pages without the server; Brazilian Portuguese for the whole add-on. A form now builds only the screens it shows, where before
every form built all 18. The speed was **not measured**, because no game client was available. Drawn from the real UI files, every "?"
text fits its screen in English and Portuguese.

Reported by a player with 1.2.0: the router opened as a plain chest-like container. 1.2.1 recognises its screen by the number of
slots as well as by the title. **Not confirmed yet**: no game client was available here.

New in 1.2.0: camouflage as corners of stairs, fences, walls, panes and bars; droppers, crafters and hopper minecarts; comparators
through a block; the Blast Upgrade against Withers and the dragon; target marks through walls; and for the Activator flower pots,
splash and lingering potions, ender pearls, paintings, huge mushrooms and fungi. Fixed: dust that climbs a block was read wrongly.

New in 1.1.0: the Placer places beds, banners, hanging and wall signs and pots, and adds to slabs, candles, snow and the like; torches and
signs prefer the floor as in Java; camouflage as slabs and stairs; more Activator uses.

Bugs found by comparing with Java for 1.0.0, all fixed: composters did not finish, some placed blocks faced the wrong way, axes did
not strip logs, enchantments were lost or went to the wrong module when crafting, the configure button opened for the wrong player,
the config command refused numbers, the Tag Filter showed the wrong page size, and new items ignored Java's pickup delay for a moment.

## Not tested

- **The look of anything**: no game client was available. Start with the list at the top of `LIMITATIONS.md`.
- Touch and controller, consoles, and the download of the resource pack by a real client. The server offers it to players.
- Other add-ons that replace the same two Minecraft UI files.
