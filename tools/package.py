#!/usr/bin/env python3
"""Packs BP/ and RP/ with licence, attribution and guide into dist/Modern_Industrialization_Complete.mcaddon."""
import os
import zipfile

from common import ROOT, load

out = f"{ROOT}/dist/Modern_Industrialization_Complete.mcaddon"
os.makedirs(ROOT + "/dist", exist_ok=True)
STAMP = (2026, 1, 1, 0, 0, 0)                          # fixed, so the same files always give the same archive


def add(z, path, name):
    info = zipfile.ZipInfo(name, STAMP)
    info.compress_type, info.external_attr = zipfile.ZIP_DEFLATED, 0o644 << 16
    with open(path, "rb") as f:
        z.writestr(info, f.read(), compresslevel=9)


with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for p in ("BP", "RP"):
        for d, dirs, files in os.walk(f"{ROOT}/{p}"):
            dirs.sort()
            for f in sorted(files):
                full = os.path.join(d, f)
                add(z, full, "MI_" + os.path.relpath(full, ROOT).replace(os.sep, "/"))
        for f in ("LICENSE", "NOTICE.md"):
            add(z, f"{ROOT}/{f}", f"MI_{p}/{f}")
print(out, os.path.getsize(out), "bytes, version", ".".join(map(str, load(ROOT + "/BP/manifest.json")["header"]["version"])))
