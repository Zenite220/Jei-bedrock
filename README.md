# Modern Industrialization Complete (Bedrock)

Unofficial Bedrock port by Daniel of the Java mod Modern Industrialization 2.5.14 by Azercoco & Technici4n (MIT).
See [NOTICE.md](NOTICE.md) and [LICENSE](LICENSE).

## Install

1. Download [`dist/Modern_Industrialization_Complete.mcaddon`](dist/Modern_Industrialization_Complete.mcaddon) and open it with Minecraft Bedrock **1.26.70 or newer**. It imports a behaviour pack and a resource pack.
2. In the world's settings, activate the behaviour pack; the resource pack comes with it. **No experiments are needed.**
3. New ores generate in new chunks only. In an existing world, travel to land nobody has visited.

On a dedicated server, unpack the file (it is a zip archive), put `MI_BP` into `behavior_packs` and `MI_RP` into `resource_packs`, and list both in the world's `world_behavior_packs.json` and `world_resource_packs.json`. Set `texturepack-required=true`, or players without the resource pack see blocks without textures.

## Status

Version 1.1.0. All four phases are done: assets, core systems, machines and progression, final tests and release. Version 1.1.0 adds comparators, disguised pipes, items with data in barrels and filters, search in every language, marks on pipes and pictures of missing multiblock blocks. [REPORT.md](REPORT.md) lists what is implemented and what was tested.

Everything runs on a real Bedrock Dedicated Server 1.26.71.1 with simulated players. It has **not been seen in a game client yet**: how things look, sound and feel is unconfirmed. [LIMITATIONS.md](LIMITATIONS.md) has a short list of what to look at first.

## How to use it

| Action | Result |
|---|---|
| Use a machine | Opens its inventory (machines without item slots open their screen) |
| Sneak and use a machine with an empty hand | Screen with energy, tanks, progress, output side, automatic output, slot locks and modules |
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
| Use a multiblock controller | Its screen: shape, missing blocks, material list, contents. The wrench shows what to build where |
| Use a forge hammer | Choose a material and what to make of it |
| Use the guidebook (you get one on your first spawn) | Pages, advancements, and recipes and uses of every item |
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
| `data/` | Game data converted to Bedrock ids: machines, multiblocks, recipes, fluids, materials and more |
| `source/` | The original jar and the dump of its run-time registries |
| `tools/` | Scripts that produce and check all of the above |

## Rebuilding

Needs Python 3.11+ with Pillow (`jsonschema` optional), Node.js, curl and unzip.

```sh
tools/fetch_inputs.sh            # unpack the jar, download vanilla data into .work/
python3 tools/extract_data.py    # -> data/
python3 tools/convert_assets.py  # -> RP/, data/render.json, data/ui.json
python3 tools/build_bp.py        # -> BP/ definitions and BP/scripts/data/, RP/entity
python3 tools/validate.py        # consistency checks
python3 tools/build_checklist.py # -> CHECKLIST.md
python3 tools/package.py         # -> dist/Modern_Industrialization_Complete.mcaddon
```

The scripts in `BP/scripts/` outside `data/` are written by hand. Their tests run on a real Bedrock Dedicated Server with simulated players:

```sh
BDS=/path/to/bedrock-server python3 tools/tests/run_bds.py            # all suites, in parallel
BDS=/path/to/bedrock-server python3 tools/tests/run_bds.py perf.js    # load test, run it alone
```

`tools/decompile.sh` decompiles the mod for reading its logic. `tools/smoke_pack.py` writes a throw-away behaviour pack that
registers every block and item, to test the converted assets on a Bedrock server.
