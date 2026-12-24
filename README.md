# Jei-bedrock
Port do mod JEI para o bedrock

## Modular Routers Complete

Unofficial Minecraft Bedrock port, by Daniel, of [Modular Routers](https://github.com/desht/ModularRouters) by Des Herriott (MIT).

**Not playable yet.** Phase 1 of 4 is done: the resource pack exists, but there is no behavior pack, so no block or item appears in the game.

| Path | Content |
|---|---|
| `CHECKLIST.md` | every feature of the Java mod and its state |
| `LIMITATIONS.md` | what works differently on Bedrock, and what to test first |
| `RP/` | resource pack: textures, models, sounds, languages, screens |
| `port_data/` | data read from the jar, and the screen layout numbers the scripts will use |
| `docs/previews/` | drawings of the screen layouts |
| `tools/` | scripts that build and check `RP/` |
| `LICENSE`, `NOTICE.md` | licence and attribution |

To rebuild `RP/` (Python 3 with Pillow and jsonschema, and ffmpeg). `tools/validate_rp.py` lists where its last two inputs come from:

```
python3 -I tools/convert_assets.py <modular-routers.jar> .
python3 -I tools/build_ui.py . docs/previews
python3 -I tools/validate_rp.py . <modular-routers.jar> <bedrock-samples>/resource_pack <bedrock-schemas>/schemas
```
