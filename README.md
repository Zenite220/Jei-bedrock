# Modern Industrialization Complete (Bedrock)

Unofficial Bedrock port by Daniel of the Java mod Modern Industrialization 2.5.14 by Azercoco & Technici4n (MIT).
See [NOTICE.md](NOTICE.md) and [LICENSE](LICENSE).

## Status

| Phase | State |
|---|---|
| 1. Inventory and assets | done |
| 2. Core systems (machines, inventories, energy, fluids, pipes, saving, multiplayer) | done |
| 3. Machines, multiblocks, recipes, progression | not started |
| 4. Testing and packaging of the `.mcaddon` | not started |

The pack can be loaded for testing in a creative world. It is **not playable in survival yet**: crafting recipes, ore generation, multiblocks,
tools, armour and the guidebook come in Phase 3. Build a test add-on with `python3 tools/package.py`. No experiments are needed.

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
| Use a pipe with another kind of pipe | Up to three kinds share one block |
| Sneak and use the configuration card on a pipe arm | Copies its settings; use without sneaking pastes them |
| Use a barrel, or hit it | Puts items in, takes a stack out (sneak: one) |

## Contents

| Path | What |
|---|---|
| [CHECKLIST.md](CHECKLIST.md) | Everything the mod contains, with progress per phase (generated) |
| [LIMITATIONS.md](LIMITATIONS.md) | What Bedrock cannot do and what is built instead |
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
python3 tools/package.py         # -> build/*.mcaddon
```

The scripts in `BP/scripts/` outside `data/` are written by hand. Their tests run on a real Bedrock Dedicated Server with simulated players:

```sh
BDS=/path/to/bedrock-server python3 tools/tests/run_bds.py            # all suites, in parallel
BDS=/path/to/bedrock-server python3 tools/tests/run_bds.py perf.js    # load test, run it alone
```

`tools/decompile.sh` decompiles the mod for reading its logic. `tools/smoke_pack.py` writes a throw-away behaviour pack that
registers every block and item, to test the converted assets on a Bedrock server.
