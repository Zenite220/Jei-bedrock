#!/usr/bin/env python3
"""Packs BP/ and RP/ with the licence into build/Modern_Industrialization_Complete-<version>-test.mcaddon."""
import os
import zipfile

from common import ROOT, load

v = ".".join(map(str, load(ROOT + "/BP/manifest.json")["header"]["version"]))
out = f"{ROOT}/build/Modern_Industrialization_Complete-{v}-test.mcaddon"
os.makedirs(ROOT + "/build", exist_ok=True)
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for p in ("BP", "RP"):
        for d, dirs, files in os.walk(f"{ROOT}/{p}"):
            dirs.sort()
            for f in sorted(files):
                full = os.path.join(d, f)
                z.write(full, "MI_" + os.path.relpath(full, ROOT))
        for f in ("LICENSE", "NOTICE.md"):
            z.write(f"{ROOT}/{f}", f"MI_{p}/{f}")
print(out, os.path.getsize(out))
