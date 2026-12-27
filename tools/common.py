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


BE = 10                                                # Java gives 10 units of its shared energy for 1 EU; BE is what Bedrock add-ons share
ALIASES = {"pt_PT": "pt_BR"}                           # languages of the game the mod has no texts for, and the closest one it has
AND = r"(?:\s*(?:and|or|e|et|ve|і|и|та|~|-|あるいは|和|및)\s*)"


def energy_text(v):
    """Java texts count in EU. This port shows BE: the numbers grow with the unit."""
    def times(n):
        d = re.sub(r"\D", "", n)
        out = str(int(d) * BE)
        m = re.search(r"\d([.,\u00a0 ])\d{3}$", n)      # 16.384 -> 163.840
        return re.sub(r"(?<=\d)(?=(\d{3})+$)", m[1], out) if m else out
    num = r"\d+(?:[.,]\d{3})*"
    v = v.replace("Energy Units per Tick", "EU per tick").replace("Unidades de Energia por Tick", "EU por tick")
    v = re.sub(rf"({num})(?={AND}{num}\s?[kM]?EU(?![A-Za-z]))", lambda m: times(m[1]), v)
    v = re.sub(rf"({num})(\s?[kM]?)EU(?![A-Za-z])", lambda m: times(m[1]) + m[2] + "BE", v)
    return re.sub(r"((?<![A-Za-z])|(?<=%s)|(?<=\$s))([kM]?)EU(?![A-Za-z])", r"\2BE", v)


# mistakes and mixed terms of the Portuguese translation; single texts are corrected in data/texts/mod/pt_BR.json and guide_pt_BR.json
PT_FIX = (("Baçde", "Balde"), ("Lâmoma", "Lâmina"), ("Capa de Carbono", "Chapa de Carbono"), ("Lingote Dupla", "Lingote Duplo"), ("Barril Aço", "Barril de Aço"), (r"\bElectro\b", "Electrum"),
          ("Niquel", "Níquel"), ("Árgon", "Argônio"), ("(Mox|Urânio) (HE|LE) Quadrupla$|Urânio Quadrupla$", lambda m: m[0].replace("Quadrupla", "Quádrupla")), ("Bloco de Sulfur$", "Bloco de Enxofre"),
          (r"\bItems\b", "Itens"), ("(Haste de Combustível.*) Vazia$", r"\1 Esgotada"), ("Combustível Mox", "Combustível de Mox"), (r"\bVA$", "HV"), (r"\bVB$", "LV"), (r"\bAV$", "HV"), (r"^(Escotilha .*) em (Aço|Bronze)$", r"\1 de \2"),
          (r"(Entrada|Saída) de Fluido\b", r"\1 de Fluidos"), (r"(Entrada|Saída) de Item\b", r"\1 de Itens"), ("Lubricante", "Lubrificante"), ("Diesel Biológico", "Biodiesel"), ("Engrenagem Invar", "Engrenagem de Invar"),
          ("Balde Hidróxido", "Balde de Hidróxido"), ("Óleo Bruto", "Petróleo Bruto"), ("Óleo Sulfúrico Bruto", "Petróleo Sulfúrico Bruto"), ("Hidroclorídric", "Clorídric"), ("Cloridrato de Cromo", "Solução Clorídrica de Cromo"),
          (r"\bà (Diesel|Vácuo|Vapor)", r"a \1"), ("Toques? (de )?Suave", "Toque de Seda"), ("Distilação", "Destilação"), ("Furnalha", "Fornalha"), ("[Aa]lto-[Ff]orno (de|a) Vapor", "Alto-forno a Vapor"), ("Alto-Forno", "Alto-forno"),
          ("Resistência de Cuproníquel", "Bobina de Cuproníquel"), ("Chande", "Chance"), ("(Bronze|Aço) Quebrado", r"\1 com Tijolos"), ("fluído", "fluido"), (r"etpack (des)?ativada", r"etpack \1ativado"), ("uma Jetpack", "um Jetpack"),
          ("C°", "°C"), (r"(\S) :( |$)", r"\1:\2"), ("Transformador de (EV|SV)", r"Transformador \1"), ("Armazenamento de SV", "Armazenamento SV"), ("Azul Claro", "Azul-Claro"), ("Cinza Claro", "Cinza-Claro"),
          ("Revestidos com Bronze", "Revestidos de Bronze"), (r"\b([Mm])ilibuckets|\b([Mm])ilibaldos", lambda m: (m[1] or m[2]) + "ilibaldes"), ("milibucket", "milibalde"), (r"\b([Nn])uggetes", lambda m: "Pepitas" if m[1] == "N" else "pepitas"))


def port_text(v, code):
    """What a text of the Java mod says here: BE for EU, and the guidebook's search where Java sends the player to a recipe viewer mod."""
    v = energy_text(v)
    if code.startswith("en"):
        v = v.replace("every REI recipe", "every recipe")
        v = re.sub(r"\b[RJ]EI\b", "the recipe search", v)
        v = re.sub(r"(^|[.!?(] ?|\\n)the recipe search", lambda m: m[1] + "The recipe search", v)
    elif code.startswith("pt"):
        for a, b in (("no", "na"), ("do", "da"), ("o", "a"), ("ao", "à")):
            v = re.sub(rf"\b{a} [RJ]EI\b", b + " busca de receitas", v)
        for a, b in PT_FIX:
            v = re.sub(a, b, v)
        v = v.replace("todas as receitas na busca de receitas", "todas as receitas na busca do livro")
    elif code.startswith("tr"):
        v = re.sub(r"%(\d\d)", r"yüzde \1", v)            # "%25" would be read as a place for a word
    return v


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


# where the texts of the game have another name for an item than its id
BEDROCK_KEYS = {"brick_block": "tile.brick_block", "cobblestone": "tile.cobblestone", "coal": "item.coal", "paper": "item.paper", "stone": "tile.stone.stone", "lapis_lazuli": "item.dye.blue", "bone_meal": "item.dye.white",
                "oak_planks": "tile.planks.oak", "white_wool": "tile.wool.white", "water_bucket": "item.bucketWater", "lava_bucket": "item.bucketLava", "acacia_leaves": "tile.leaves.acacia", "acacia_planks": "tile.planks.acacia", "acacia_log": "tile.log.acacia",
                "allium": "tile.red_flower.allium", "red_sand": "tile.sand.red", "nether_star": "item.netherStar", "netherite_upgrade_smithing_template": "upgrade.netherite_upgrade", "black_dye": "item.dye.black", "sea_lantern": "tile.seaLantern", "iron_chain": "item.chain", "enchanted_golden_apple": "item.appleEnchanted", **{x: f"tile.stone.{x}" for x in ("andesite", "diorite", "granite")},
                **{f"{x}_coral{s}": t.format(c) for x, c in (("tube", "blue"), ("brain", "pink"), ("bubble", "purple"), ("fire", "red"), ("horn", "yellow")) for s, t in (("", "tile.coral.{}"), ("_block", "tile.coral_block.{}"), ("_fan", "tile.coral_fan.{}_fan"))}}


def game_key(i, texts):
    """The text of the game that names an item of the game, or None."""
    n = i.split(":")[1]
    dye = re.match(r"(.*)_(dye|wool|carpet|concrete|terracotta|stained_glass|stained_glass_pane)$", n)
    return next((k + ".name" for k in (BEDROCK_KEYS.get(n, ""), f"item.{n}", f"tile.{n}", f"tile.{n}.default", *((f"{'item' if dye[2] == 'dye' else 'tile'}.{dye[2]}.{dye[1]}",) if dye else ())) if k + ".name" in texts), None)


def lazy(ref, bindings, test, **more):
    """A part of a screen that the game makes only once the test comes true, and throws away when it no longer is: a factory whose length the bindings work out.
    Whatever hangs on a screen without this is made each time the screen opens, seen or not, and all its pictures are loaded. (wiki.bedrock.dev, "Dynamic Content Generation")
    What is inside can ask controls outside by name, and its own, but nothing outside can ask what is inside; and variables ($...) from outside do not reach it."""
    view = lambda e, t: {"binding_type": "view", "source_property_name": e, "target_property_name": t}
    open_, whole = 0, test[0] == "("                      # in brackets as a whole? then no more of them
    for n, c in enumerate(test):
        open_ += (c == "(") - (c == ")")
        whole &= open_ > 0 or n == len(test) - 1
    t = test if whole else f"({test})"
    return {"type": "stack_panel", "size": ["100%", "100%"], **more, "factory": makes(ref), "bindings": [*bindings, view(t, "#visible"), view(f"(0 + {t})", "#collection_length")]}


makes = lambda ref: {"name": ref.replace(".", "_"), "control_name": ref, "max_children_size": 1}


def opened(o):
    """For the previews: a control with what its factory makes standing in it."""
    f = o.get("factory", {}).get("control_name")
    return {**o, "controls": [{"made@" + f: {}}]} if f else o
