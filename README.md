# Jei-bedrock
Port do mod JEI para o bedrock

## Modular Routers Complete

Unofficial Minecraft Bedrock port, by Daniel, of [Modular Routers](https://github.com/desht/ModularRouters) by Des Herriott (MIT).

**Work in progress: Phase 2 of 4 is done.** The Modular Router block works (inventory, buttons, upgrades, energy, redstone, hoppers,
saving, several players at once), but its modules, filters, augments and recipes come in Phase 3, so it does nothing useful yet.
The logic was tested on a real Bedrock server. The look has not been seen in the game: `LIMITATIONS.md` lists what to check.

To try it, copy `BP` and `RP` into `development_behavior_packs` and `development_resource_packs`, add both to a world (1.26.70 or
newer, no experiments needed), and take the router and upgrades from the creative menu.

| Path | Content |
|---|---|
| `CHECKLIST.md` | every feature of the Java mod and its state |
| `LIMITATIONS.md` | what works differently on Bedrock, and what to test first |
| `BP/` | behavior pack: blocks, items and scripts |
| `RP/` | resource pack: textures, models, sounds, languages, screens |
| `port_data/` | data read from the jar, and the screen layout numbers the scripts will use |
| `docs/previews/` | drawings of the screen layouts |
| `tools/` | scripts that build and check the packs. `BP/scripts`, except `generated.js`, is written by hand |
| `tests/` | tests on a Bedrock Dedicated Server |
| `LICENSE`, `NOTICE.md` | licence and attribution |

To rebuild the packs (Python 3 with Pillow and jsonschema, and ffmpeg). `tools/validate_rp.py` lists where its last two inputs come from:

```
python3 -I tools/convert_assets.py <modular-routers.jar> .
python3 -I tools/build_ui.py . docs/previews
python3 -I tools/build_bp.py .
python3 -I tools/validate_bp.py .
python3 -I tools/validate_rp.py . <modular-routers.jar> <bedrock-samples>/resource_pack <bedrock-schemas>/schemas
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
| `players --players` | `--experiments` | placing, mining, the dropped router (simulated players) |
| `persist` | run again with `--keep` | a server restart |
| `gui` | `--client tests/client/gui.js` | the screen, with three real network clients. First run `npm install --ignore-scripts` in `tests/client` |
