# Jei-bedrock
Port do mod JEI para o bedrock

## Modular Routers Complete

Unofficial Minecraft Bedrock port, by Daniel, of [Modular Routers](https://github.com/desht/ModularRouters) by Des Herriott (MIT).

The Modular Router with all its modules, upgrades, augments, filters, recipes, screens and the manual. The logic was tested on a
real Bedrock server (`REPORT.md`). **Nobody has seen it in the game yet**: `LIMITATIONS.md` lists what works differently and what
to look at first.

**Install:** open [`dist/modular_routers.mcaddon`](dist/modular_routers.mcaddon) with Minecraft 1.26.70 or newer, then add both
packs to a world. No experiments are needed. To start, craft a Blank Module, or a guide book from a book and a Blank Module.

| Command | Who | Does |
|---|---|---|
| `/modularrouters:config <setting> [number]` | operators | show a setting, or change a number |
| `/modularrouters:config_text <setting> <value>` | operators | change a setting to `true`, `false`, or a list of dimensions (`none` empties it) |
| `/modularrouters:options <option> <true or false>` | everyone | your own display options |

Add-ons with energy: see "Forge Energy" in `LIMITATIONS.md`. `BP/scripts/energy.js` describes the script event.

| Path | Content |
|---|---|
| `CHECKLIST.md` | every feature of the Java mod and its state |
| `LIMITATIONS.md` | what works differently on Bedrock, and what to test first |
| `REPORT.md` | what was built, test results, and the state before and after |
| `dist/` | the finished add-on |
| `BP/` | behavior pack: blocks, items and scripts |
| `RP/` | resource pack: textures, models, sounds, languages, screens |
| `port_data/` | data read from the jar, and the screen layout numbers the scripts use |
| `docs/previews/` | drawings of the screen layouts |
| `tools/` | scripts that build and check the packs. `BP/scripts`, except `generated.js` and `data_*.js`, is written by hand |
| `tests/` | tests on a Bedrock Dedicated Server |
| `LICENSE`, `NOTICE.md` | licence and attribution |

To rebuild the packs (Python 3 with Pillow and jsonschema, and ffmpeg). `tools/validate_rp.py` lists where its last two inputs come from:

```
python3 -I tools/convert_assets.py <modular-routers.jar> .
python3 -I tools/build_looks.py <bedrock-samples>/resource_pack .
python3 -I tools/build_ui.py . docs/previews
python3 -I tools/build_bp.py .
python3 -I tools/draw_ui.py . <bedrock-samples>/resource_pack <new folder>   # optional: pictures of the manual and the "?" help
python3 -I tools/build_structures.py .
python3 -I tools/validate_bp.py . <bedrock-samples>/resource_pack
python3 -I tools/validate_rp.py . <modular-routers.jar> <bedrock-samples>/resource_pack <bedrock-schemas>/schemas
python3 -I tools/package.py .
```

To run the tests, [download the server](https://www.minecraft.net/en-us/download/server/bedrock) (Mojang's EULA applies) and use a new
folder for `<work>`. Build a test pack, then run it:

```
python3 -I tests/build_test_pack.py . <work>/pack core
python3 -I tests/run_server.py <server> <work>/run <work>/pack
```

| Pack | Options | Tests |
|---|---|---|
| `core` | | tick rate, redstone, energy, hoppers, comparators, breaking, explosions, speed |
| `modules` | | every module except Activator and Player, filters, directions, camouflage |
| `activator` | | the Activator Module's uses |
| `options` | | every config setting, and the remaining augments |
| `players --players` | `--experiments` | placing, mining, the dropped router (simulated players) |
| `interplay --players` | `--experiments` | Player Module, Flinger, pickup delays, breaking a full router |
| `persist` | run again with `--keep` | a server restart |
| `gui` | `--client tests/client/gui.js` | the router's screen, with three real network clients |
| `gui` | `--client tests/client/screens.js` | every other screen, targets, crafting, the manual |
| `gui` | `--client tests/client/recipes.js` | crafts every recipe |
| `gui` | `--client tests/client/effects.js` | particles, sounds and flying items a client receives |

For the client tests, first run `npm install --ignore-scripts` in `tests/client`. The variable `ONLY` picks some of their groups.
The finished file is checked with `python3 -I tests/run_package.py <server> <work>/package dist/modular_routers.mcaddon`.
