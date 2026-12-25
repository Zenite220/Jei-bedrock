"""Shared helpers for the Modern Industrialization Bedrock port tooling."""
import glob
import json
import os
import re

MI = "modern_industrialization"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.environ.get("MI_WORK", os.path.join(ROOT, ".work"))
JAR = os.path.join(WORK, "jar")
DUMP = os.path.join(WORK, "dump")
VANILLA = os.path.join(WORK, "vanilla")          # Java 1.21.1 + NeoForge tags/recipes
MCDATA = os.path.join(WORK, "mcdata")            # PrismarineJS minecraft-data subset
BEDROCK = os.path.join(WORK, "bedrock-vanilla-data", "lib")
SCHEMAS = os.path.join(WORK, "bedrock-schemas")
DATA = os.path.join(ROOT, "data")
RP = os.path.join(ROOT, "RP")
ASSETS = os.path.join(JAR, "assets", MI)


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


# Bedrock has a copper nugget of its own by now. Its recipe wins over the mod's, so the mod's recipes take and give that one too.
VANILLA_TWINS = {f"{MI}:copper_nugget": "minecraft:copper_nugget"}


def load_tags():
    """Item and block tags of the mod, with the vanilla twins of its items."""
    tags = load(os.path.join(DATA, "tags.json"))
    for name, ids in tags.items():
        ids += [t for i, t in VANILLA_TWINS.items() if i in ids and t not in ids]
    return tags


def rid(value, default="minecraft"):
    """Fully qualify a resource location (the jar contains a few bare ids)."""
    return value if ":" in value else f"{default}:{value}"


def short(value):
    return value.split(":", 1)[1] if value.startswith(MI + ":") else value


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def dump_pretty(path, obj):
    write(path, json.dumps(obj, indent=2, ensure_ascii=False) + "\n")


def dump_lines(path, obj):
    """One top-level entry per line: small files and readable diffs."""
    c = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    if isinstance(obj, dict):
        body = ",\n".join(f"{c(k)}:{c(v)}" for k, v in obj.items())
        write(path, "{\n" + body + "\n}\n")
    else:
        write(path, "[\n" + ",\n".join(c(v) for v in obj) + "\n]\n")


def bedrock_ids(kind):
    text = open(os.path.join(BEDROCK, f"mojang-{kind}.d.ts"), encoding="utf-8").read()
    return set(re.findall(r'"(minecraft:[a-z0-9_.]+)"', text))


def lang(code="en_us"):
    return load(os.path.join(ASSETS, "lang", code + ".json"))


def jar_json(pattern):
    """Yield (id-relative path, parsed json) for files in the MI data folder."""
    base = os.path.join(JAR, "data", MI)
    for f in sorted(glob.glob(os.path.join(base, pattern), recursive=True)):
        yield os.path.relpath(f, base)[:-5], load(f)
