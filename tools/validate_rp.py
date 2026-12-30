#!/usr/bin/env python3
"""Static checks for the resource pack. It does not replace testing in the game.

Usage: python3 -I tools/validate_rp.py <repo root> <modular-routers.jar> <bedrock-samples/resource_pack> <bedrock-schemas/schemas>
Exits 1 when a check fails. The samples are Mojang/bedrock-samples, the schemas the npm package
@minecraft/bedrock-schemas; both are only read.
"""
import json
import re
import struct
import sys
import zipfile
from pathlib import Path

from jsonschema import Draft7Validator
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT7

if len(sys.argv) != 5:
    sys.exit(__doc__)
ROOT, JAR, VANILLA, SCHEMAS = Path(sys.argv[1]).resolve(), Path(sys.argv[2]), Path(sys.argv[3]), Path(sys.argv[4])
RP, NS = ROOT / "RP", "modularrouters"
errors, passed = [], []


def check(name, problems):
    problems = list(problems)
    (errors.extend(f"{name}: {p}" for p in problems) if problems else passed.append(name))


def load(p):
    """Bedrock JSON allows comments and trailing commas."""
    s = p.read_text(encoding="utf-8-sig")
    s = re.sub(r'("(?:\\.|[^"\\])*")|//[^\n]*|/\*.*?\*/', lambda m: m[1] or "", s, flags=re.S)
    return json.loads(re.sub(r",(\s*[}\]])", r"\1", s), strict=False)


def strict_dup(pairs):
    keys = [k for k, _ in pairs]
    if len(keys) != len(set(keys)):
        raise ValueError(f"duplicate keys {sorted({k for k in keys if keys.count(k) > 1})}")
    return dict(pairs)


docs = {}
bad = []
for f in sorted(RP.rglob("*.json")):
    try:
        docs[f.relative_to(RP).as_posix()] = json.loads(f.read_text(encoding="utf-8"), object_pairs_hook=strict_dup)
    except ValueError as e:
        bad.append(f"{f.relative_to(RP)}: {e}")
check(f"{len(docs)} JSON files parse, no duplicate keys", bad)


# ---- Mojang's schemas
def schema_errors(folder, names):
    base = SCHEMAS / folder
    reg = Registry(retrieve=lambda uri: Resource.from_contents(load(Path(uri.removeprefix("file://"))), DRAFT7))
    schema = {"$ref": (base / "index.schema.json").resolve().as_uri()}
    v = Draft7Validator(schema, registry=reg)
    for n in names:
        for e in v.iter_errors(docs[n]):
            yield f"{n} at {'/'.join(map(str, e.absolute_path))}: {e.message[:160]}"


# rp/manifest and rp/models are left out: in 1.26.70 they reject Mojang's own sample files (numbers typed as strings).
for folder, prefix in (("rp/particles", "particles/"), ("rp/entity", "entity/"),
                       ("rp/sounds", "sounds/sound_definitions.json")):
    names = [n for n in docs if n.startswith(prefix)]
    if not names:
        errors.append(f"schema {folder}: nothing to check")
    check(f"schema {folder} ({len(names)})", schema_errors(folder, names))

man = docs["manifest.json"]
uuids = [man["header"]["uuid"], *(m["uuid"] for m in man["modules"])]
version = lambda v: isinstance(v, list) and len(v) == 3 and all(isinstance(n, int) for n in v)
check("manifest", [w for w, ok in {
    "format_version": man["format_version"] == 2, "distinct uuids": len(set(uuids)) == len(uuids) and all(
        re.fullmatch(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", u) for u in uuids),
    "versions": all(map(version, (man["header"]["version"], man["header"]["min_engine_version"], man["modules"][0]["version"]))),
    "module type": man["modules"][0]["type"] == "resources"}.items() if not ok])


def geometry_problems():
    for n, d in docs.items():
        if not n.startswith("models/"):
            continue
        for g in d["minecraft:geometry"]:
            w, h = g["description"]["texture_width"], g["description"]["texture_height"]
            bones = {b["name"] for b in g["bones"]}
            for b in g["bones"]:
                if b.get("parent", b["name"]) not in bones:
                    yield f"{n}: parent of {b['name']}"
                for c in b.get("cubes", []):
                    # joined camouflage shapes leave out the faces inside the block
                    if set(c["uv"]) != {"north", "south", "east", "west", "up", "down"} and not re.search(r"look_(fence|pane|wall|inner|outer)_", g["description"]["identifier"]):
                        yield f"{n}: missing faces"
                    for f, u in c["uv"].items():
                        (x, y), (sx, sy) = u["uv"], u["uv_size"]
                        if not (0 <= min(x, x + sx) and max(x, x + sx) <= w and 0 <= min(y, y + sy) and max(y, y + sy) <= h):
                            yield f"{n}: {f} uv out of range"


check("geometry", geometry_problems())

# ---- textures and sounds
exists = lambda t, vanilla=True: any((RP / f"{t}{e}").exists() or (vanilla and (VANILLA / f"{t}{e}").exists())
                                     for e in (".png", ".tga", ".jpg"))


def strings(d):
    if isinstance(d, dict):
        for v in d.values():
            yield from strings(v)
    elif isinstance(d, list):
        for v in d:
            yield from strings(v)
    elif isinstance(d, str):
        yield d


port = {p.name: json.loads(p.read_text(encoding="utf-8")) for p in (ROOT / "port_data").glob("*.json")}
refs = {(n, s) for n, d in [*docs.items(), *port.items()] for s in strings(d) if re.fullmatch(r"textures/[\w/.-]*\w", s)}
check(f"{len(refs)} texture references resolve", (f"{n} -> {s}" for n, s in sorted(refs) if not exists(s)))
used = {s for _, s in refs}
check("every texture is referenced", (p.relative_to(RP).as_posix() for p in (RP / "textures").rglob("*.png")
                                      if p.relative_to(RP).as_posix()[:-4] not in used and not p.stem.startswith("button_disabled")))


def png_size(p):
    return struct.unpack(">II", p.read_bytes()[16:24])


ICON = "modular_router.png"  # the 3D block icon that Java draws itself, rendered at 64 x 64
check("item and block textures are 16 wide", (f"{p.name} {png_size(p)}" for d in ("items", "blocks")
      for p in (RP / f"textures/{NS}/{d}").glob("*.png") if png_size(p)[0] != (64 if p.name == ICON else 16)))
terrain = docs["textures/terrain_texture.json"]["texture_data"]
check("flipbooks", (f"{f['atlas_tile']}" for f in docs["textures/flipbook_textures.json"] if f["atlas_tile"] not in terrain
                    or png_size(RP / f"{f['flipbook_texture']}.png")[1] != 16 * len(f["frames"])))
defs = docs["sounds/sound_definitions.json"]["sound_definitions"]
check("sound files", (s["name"] for d in defs.values() for s in d["sounds"] if not (RP / f"{s['name']}.ogg").exists()))
mats = port["inventory.json"]["blocks"]
geo = {g["description"]["identifier"]: g for n, d in docs.items() if n.startswith("models/") for g in d["minecraft:geometry"]}
router_faces = {f["material_instance"] for f in geo[mats["modular_router"]["geometry"]]["bones"][0]["cubes"][0]["uv"].values()}
check("block materials", [f"{v}: {m}" for v, m in mats["modular_router"]["material_instances"].items()
                          if not router_faces <= set(m) or not set(m.values()) <= set(terrain)])


# ---- languages
def lang(p):
    out = {}
    for i, line in enumerate(p.read_text(encoding="utf-8").split("\n"), 1):
        if line:
            if "=" not in line or line.startswith("#") or "\t" in line:
                errors.append(f"{p.name}:{i}: malformed")
                continue
            k, v = line.split("=", 1)
            if k in out:
                errors.append(f"{p.name}:{i}: duplicate {k}")
            out[k] = v
    return out


langs = {l: lang(RP / f"texts/{l}.lang") for l in docs["texts/languages.json"]}
en = langs["en_US"]
check(f"{len(langs)} languages have the same {len(en)} keys", (f"{l}: {sorted(set(en) ^ set(d))[:5]}" for l, d in langs.items() if set(d) != set(en)))
spec = lambda v: sorted(re.findall(r"%(?:\d\$)?[sdf]", v))
bad_spec = [(l, k) for l, d in langs.items() for k in d if k in en and len(spec(d[k])) != len(spec(en[k]))]
check("only %s placeholders remain", (f"{l}: {k}" for l, d in langs.items() for k, v in d.items() if re.search(r"%(\d\$)?[df]", v)))
labels = {s for n, d in docs.items() if n.startswith("ui/") for s in strings(d) if re.match(rf"({NS}|tile)\.", s)
          and not re.match(rf"{NS}_", s)}
check("UI labels, manual, help and subtitles translated", ((labels | set(port["inventory.json"]["sounds"].values())) - set(en)))

# ---- JSON UI: every @reference, $scrolling_content and variable resolves against vanilla + this pack
ui = {}


def register(d, src):
    ns = d.get("namespace")
    for k in d:
        if k != "namespace" and ns:
            ui.setdefault(f"{ns}.{k.split('@')[0]}", src)


for f in (VANILLA / "ui").rglob("*.json"):
    try:
        register(load(f), "vanilla")
    except ValueError as e:
        errors.append(f"vanilla {f.name}: {e}")
ours = {n: d for n, d in docs.items() if n.startswith("ui/") and n != "ui/_ui_defs.json"}
for n, d in ours.items():
    register(d, n)


def ui_refs(d, ns):
    if isinstance(d, dict):
        for k, v in d.items():
            if "@" in k:
                yield k.split("@", 1)[1], ns
            if isinstance(v, str) and (v.startswith("@") or k in ("grid_item_template", "$scrolling_content", "$screen_content",
                    "$screen_bg_content", "$background_images", "$button_ref", "$custom_background", "$child_control", "$title_panel")):
                yield v.lstrip("@"), ns
            yield from ui_refs(v, ns)
    elif isinstance(d, list):
        for v in d:
            yield from ui_refs(v, ns)


rs = [(n, r if "." in r else f"{ns}.{r}") for n, d in ours.items() for r, ns in ui_refs(d, d["namespace"]) if not r.startswith("$")]
check(f"{len(rs)} UI references resolve", sorted({f"{n} -> {r}" for n, r in rs if r not in ui}))
check("UI files are registered", [n for n in ours if n.startswith(f"ui/{NS}/") and n not in docs["ui/_ui_defs.json"]["ui_defs"]])
src = "\n".join(json.dumps(d) for d in ours.values())
vanilla_vars = set(re.findall(r"\$\w+", "\n".join((VANILLA / "ui" / f).read_text(encoding="utf-8-sig") for f in (
    "ui_common.json", "_global_variables.json", "data_driven_container_screen.json", "ui_template_dialogs.json", "server_form.json"))))
check("$mr_ variables are declared", {v for v in re.findall(r"\$mr_\w+", src) if f'"{v}":' not in src and f'"{v}|default":' not in src})
check("other $variables exist in vanilla", {v for v in re.findall(r"\$\w+", src) if not v.startswith("$mr_")} - vanilla_vars)
check("form flags cannot collide", [a for a in port["ui_contract.json"]["forms"]["screens"]
                                    if a.startswith("module") and "mr:entry;" in f"mr:{a};"])
binds = set(re.findall(r"#\w+", "\n".join(p.read_text(encoding="utf-8-sig") for p in (VANILLA / "ui").rglob("*.json"))))
colours = {s for n in ours for s in strings(ours[n]) if re.fullmatch(r"#[0-9a-f]{6}", s)}
check("#bindings exist in vanilla", {b for b in re.findall(r"#[A-Za-z]\w+", src) if not b.startswith("#mr_")} - binds - colours)
check("expressions are balanced", (s for n in ours for s in strings(ours[n]) if s.count("(") != s.count(")")))

contract = port["ui_contract.json"]
bad = []
for name, s in contract["forms"]["screens"].items():
    idx = [e["index"] for e in s["elements"].values()]
    start = len(contract["forms"]["screens"][s["extends"]]["elements"]) if s["extends"] else 0
    if idx != list(range(start, start + len(idx))):
        bad.append(name)
if sorted(contract["router_container"]["slots"].values()) != list(range(contract["router_container"]["slot_count"])):
    bad.append("router")
check(f"{len(contract['forms']['screens'])} form screens have gapless indexes", bad)

# ---- parity with the jar
z = zipfile.ZipFile(JAR)
A = f"assets/{NS}/"
names = [n for n in z.namelist() if n.startswith(A) and not n.endswith("/")]
stems = lambda prefix, ext: {Path(n).stem for n in names if n.startswith(A + prefix) and n.endswith(ext)}
have = lambda d, ext: {p.stem for p in (RP / d).rglob(f"*{ext}")}
check("item models all have an icon", stems("models/item/", ".json") - {"modular_router"} - have(f"textures/{NS}/items", ".png"))
check("block textures", stems("textures/block/", ".png") - have(f"textures/{NS}/blocks", ".png"))
check("sounds", stems("sounds/", ".ogg") - have(f"sounds/{NS}", ".ogg"))
check("book images", stems("textures/patchouli/", ".png") - have(f"textures/{NS}/book", ".png"))
gui_map = {"module": "module/", "router": "router", "widgets": "widgets/", "energy_widget": "energy_full"}
check("GUI textures", (g for g in stems("textures/gui/", ".png") if not list((RP / f"textures/{NS}/gui").glob(gui_map.get(g, g) + "*"))
                       and not (RP / f"textures/{NS}/gui/{gui_map.get(g, g)}").is_dir()))
java_en = json.loads(z.read(f"{A}lang/en_us.json").decode("utf-8-sig"))
check(f"{len(java_en)} Java language keys kept", {k for k in java_en if not k.endswith("_comment")} - set(en))
pages = {k.split(".")[2] for k in en if re.fullmatch(rf"{NS}\.guide\.\w+\.0", k)}
ids_of_items = {k.split(".")[2] for k in java_en if k.startswith(f"item.{NS}.")} - {"range_upgrade", "rangedown_upgrade"}
check(f"the manual has a page for each item ({len(pages)} pages)", {i for i in ids_of_items if i not in (RP / "ui/modularrouters/manual.json").read_text(encoding="utf-8")})
recipes = [n for n in z.namelist() if n.startswith(f"data/{NS}/recipe/") and n.endswith(".json")]
check(f"{len(recipes)} recipes recorded", {Path(n).stem for n in recipes} ^ set(port["java_data.json"]["recipes"]))
icons = {k for k in docs["textures/item_texture.json"]["texture_data"]}
ids = {k.split(".")[2] for k in java_en if k.startswith(f"item.{NS}.")}
check("item names without an icon are the two Java leftovers", {i for i in ids if f"{NS}:{i}" not in icons} ^ {"range_upgrade", "rangedown_upgrade"})

for p in passed:
    print("ok  ", p)
for l, k in bad_spec:
    print(f"warn placeholders differ from English (already so in the jar): {l} {k}")
for e in errors:
    print("FAIL", e)
print(f"\n{len(passed)} checks passed, {len(errors)} problems")
sys.exit(bool(errors))
