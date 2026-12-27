#!/usr/bin/env python3
"""Packs BP/ and RP/ with licence, attribution and guide into dist/Modern_Industrialization_Complete.mcaddon, and
compat/Mekanism_* into dist/Modern_Industrialization_Mekanism.mcaddon."""
import os
import zipfile

from common import ROOT, load

os.makedirs(ROOT + "/dist", exist_ok=True)
STAMP = (2026, 1, 1, 0, 0, 0)                          # fixed, so the same files always give the same archive


def add(z, path, name):
    info = zipfile.ZipInfo(name, STAMP)
    info.compress_type, info.external_attr = zipfile.ZIP_DEFLATED, 0o644 << 16
    with open(path, "rb") as f:
        z.writestr(info, f.read(), compresslevel=9)


def pack(name, folders):
    out = f"{ROOT}/dist/{name}.mcaddon"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for src, to in folders.items():
            for d, dirs, files in os.walk(f"{ROOT}/{src}"):
                dirs.sort()
                for f in sorted(files):
                    full = os.path.join(d, f)
                    add(z, full, f"{to}/" + os.path.relpath(full, f"{ROOT}/{src}").replace(os.sep, "/"))
            for f in ("LICENSE", "NOTICE.md"):
                add(z, f"{ROOT}/{f}", f"{to}/{f}")
    print(out, os.path.getsize(out), "bytes, version", ".".join(map(str, load(f"{ROOT}/{next(iter(folders))}/manifest.json")["header"]["version"])))


pack("Modern_Industrialization_Complete", {"BP": "MI_BP", "RP": "MI_RP"})
pack("Modern_Industrialization_Mekanism", {"compat/Mekanism_BP": "MI_Mekanism_BP", "compat/Mekanism_RP": "MI_Mekanism_RP"})
