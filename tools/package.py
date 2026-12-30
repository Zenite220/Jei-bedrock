#!/usr/bin/env python3
"""Zip both packs into one add-on file that Minecraft imports with a double click.

Usage: python3 -I tools/package.py <repo> [<file>]     (default: <repo>/dist/modular_routers.mcaddon)
The same input always gives the same bytes. Each pack carries the licence and the attribution.
"""
import json
import sys
import zipfile
from pathlib import Path

if len(sys.argv) not in (2, 3):
    sys.exit(__doc__)
root = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2]) if len(sys.argv) == 3 else root / "dist/modular_routers.mcaddon"
out.parent.mkdir(parents=True, exist_ok=True)

files = {}
for pack, folder in (("BP", "Modular_Routers_BP"), ("RP", "Modular_Routers_RP")):
    for path in sorted((root / pack).rglob("*")):
        if path.is_file():
            files[f"{folder}/{path.relative_to(root / pack).as_posix()}"] = path
    for name in ("LICENSE", "NOTICE.md"):
        files[f"{folder}/{name}"] = root / name
for name, path in files.items():
    if path.suffix in (".json", ".material"):
        json.loads(path.read_text(encoding="utf-8"))
    if len(name) > 100:  # Minecraft refuses longer paths on consoles
        sys.exit(f"path too long: {name}")
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for name, path in sorted(files.items()):
        info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        z.writestr(info, path.read_bytes())
print(f"{out}: {len(files)} files, {out.stat().st_size / 1e6:.2f} MB")
