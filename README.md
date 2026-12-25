# Modern Industrialization Complete (Bedrock)

Unofficial Bedrock port by Daniel of the Java mod Modern Industrialization 2.5.14 by Azercoco & Technici4n (MIT).
See [NOTICE.md](NOTICE.md) and [LICENSE](LICENSE).

## Status

| Phase | State |
|---|---|
| 1. Inventory and assets | done |
| 2. Core systems (machines, inventories, energy, fluids, pipes, saving, multiplayer) | not started |
| 3. Machines, multiblocks, recipes, progression | not started |
| 4. Testing and packaging of the `.mcaddon` | not started |

**There is nothing to install yet.** Phase 1 delivers converted assets and data only; no block or item is registered in game.

## Contents

| Path | What |
|---|---|
| [CHECKLIST.md](CHECKLIST.md) | Everything the mod contains, with progress per phase (generated) |
| [LIMITATIONS.md](LIMITATIONS.md) | What Bedrock cannot do and what is built instead |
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
python3 tools/validate.py        # consistency checks
python3 tools/build_checklist.py # -> CHECKLIST.md
```

`tools/decompile.sh` decompiles the mod for reading its logic. `tools/smoke_pack.py` writes a throw-away behaviour pack that
registers every block and item, to test the converted assets on a Bedrock server.
