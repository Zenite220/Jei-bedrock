"""Which chapters and pages the manual in the pause menu has, and what each page shows. The words are in data/manual/*.txt.

id        of the texts; an item id gives the page the item's name as its title unless the texts have one
icon      small picture in the list        show     pictures on the left        gui   machine whose screen is shown over them
mb        multiblock that builds itself on the left         make    items whose recipes are shown, `ways` for each
examples  recipes of a machine: (kind, id)      facts    machines whose numbers are listed      uses    items to list uses of      covers    what else the page is about"""
from common import *

WORDS_IN = ("en_US", "pt_BR")
MATS = load(f"{DATA}/materials.json")
P = lambda id, **k: {"id": id, **k}
tiers = lambda n, l="bronze steel electric": [f"{t}_{n}" for t in l.split()]
SIZES = ("bronze", "steel", "advanced", "turbo", "highly_advanced")
VOLTS = ("lv", "mv", "hv", "ev", "superconductor")
COLORS = "white light_gray gray black brown red orange yellow lime green cyan light_blue blue purple magenta pink".split()

# the hatches a structure is shown with: (kind, block)
_st = [("item_input", "bronze_item_input_hatch"), ("item_output", "bronze_item_output_hatch"), ("fluid_input", "bronze_fluid_input_hatch")]
_boiler = [("item_input", "steel_item_input_hatch"), ("fluid_input", "steel_fluid_input_hatch"), ("fluid_output", "steel_fluid_output_hatch")]
_el = [("item_input", "steel_item_input_hatch"), ("item_output", "steel_item_output_hatch"), ("energy_input", "lv_energy_input_hatch")]
_gen = [("fluid_input", "advanced_fluid_input_hatch"), ("energy_output", "ev_energy_output_hatch")]
HATCHES = {
    "coke_oven": _st + [("fluid_output", "bronze_fluid_output_hatch")], "steam_blast_furnace": _st, "electric_blast_furnace": _el, "large_steam_boiler": _boiler, "advanced_large_steam_boiler": _boiler,
    "high_pressure_large_steam_boiler": _boiler, "high_pressure_advanced_large_steam_boiler": _boiler, "steam_quarry": _st, "electric_quarry": _el,
    "oil_drilling_rig": [("item_input", "steel_item_input_hatch"), ("fluid_output", "steel_fluid_output_hatch"), ("energy_input", "lv_energy_input_hatch")], "vacuum_freezer": _el,
    "distillation_tower": [("fluid_input", "steel_fluid_input_hatch"), ("energy_input", "mv_energy_input_hatch")] + [("fluid_output", "steel_fluid_output_hatch")] * 4,
    "large_diesel_generator": _gen, "large_steam_turbine": _gen, "plasma_turbine": [("fluid_input", "highly_advanced_fluid_input_hatch"), ("energy_output", "superconductor_energy_output_hatch")],
    "heat_exchanger": [("fluid_input", "advanced_fluid_input_hatch")] * 2 + [("fluid_output", "advanced_fluid_output_hatch")] * 2 + [("energy_input", "lv_energy_input_hatch")],
    "pressurizer": [("fluid_input", "advanced_fluid_input_hatch"), ("fluid_output", "advanced_fluid_output_hatch"), ("energy_input", "mv_energy_input_hatch")],
    "implosion_compressor": _el, "nuclear_reactor": [("nuclear_item", "nuclear_item_hatch"), ("nuclear_fluid", "nuclear_fluid_hatch")] * 4 + [("nuclear_item", "nuclear_item_hatch")], "large_tank": [("large_tank", "large_tank_hatch")],
    "fusion_reactor": [("fluid_input", "highly_advanced_fluid_input_hatch")] * 2 + [("fluid_output", "highly_advanced_fluid_output_hatch"), ("energy_input", "ev_energy_input_hatch")],
}
SHAPE_OF = {"distillation_tower": 3}

machine = lambda n, l, examples: P(n, icon=tiers(n, l)[-1], show=tiers(n, l), gui=tiers(n, l)[-1], make=tiers(n, l), facts=tiers(n, l), examples=[(n, e) for e in examples])
single = lambda n, examples, kind=None: P(n, gui=n, make=[n], facts=[n], examples=[(kind or n, e) for e in examples])
mb = lambda n, examples=(), kind=None, **k: P(n, mb=n, gui=n, make=[n], facts=[n], examples=[(kind or n, e) for e in examples], **k)
material = lambda n: P(f"mat.{n}", icon=main_part(n), show=[i.split(":")[1] if i.startswith(MI) else i for i in MATS[n]["parts"].values()], make=[x for x in dict.fromkeys(MATS[n]["parts"].get(q) for q in ("dust", "ingot", "gem", "hot_ingot")) if x], ways=2,
                       uses=[i.split(":")[1] if i.startswith(MI) else i for q, i in MATS[n]["parts"].items() if q not in ("ore", "ore_deepslate")])


def main_part(n):
    p = MATS[n]["parts"]
    return next((p[k] for k in ("ingot", "gem", "dust", "plate") if k in p), next(iter(p.values())))


def fluids(id, *l, **k):
    return P(id, icon=f"fluid|{MI}:{l[0]}", show=[f"fluid|{MI}:{i}" for i in l], make=[f"fluid|{MI}:{i}" for i in l], covers=[f"{i}{s}" for i in l for s in ("", "_bucket")], **k)


CHAPTERS = [
    {"id": "start", "icon": "guidebook", "pages": [
        P("welcome", icon="guidebook", show=["guidebook"]),
        P("progress", icon="basic_machine_hull", show=["bronze_boiler", "coke_oven", "assembler", "electric_blast_furnace", "distillation_tower", "nuclear_reactor"]),
        P("energy", icon="tin_cable", show=["fluid|modern_industrialization:steam", "tin_cable", "lv_steam_turbine", "redstone_battery"]),
        P("screens", icon="electric_macerator", show=["electric_macerator"], gui="electric_macerator"),
        P("jei", icon="assembler", show=["assembler"], gui="assembler"),
        P("forge_hammer", show=["forge_hammer", "iron_hammer", "steel_hammer", "diamond_hammer", "netherite_hammer"], make=["forge_hammer", "iron_hammer", "steel_hammer", "diamond_hammer", "netherite_hammer"]),
        P("wrench", make=["wrench"]),
        P("guidebook", make=["guidebook"]),
        P("trouble", icon="redstone_control_module", show=["wrench", "config_card", "redstone_control_module"]),
    ]},
    {"id": "steam", "icon": "bronze_boiler", "pages": [
        P("bronze", icon="bronze_ingot", show=["bronze_dust", "bronze_ingot", "bronze_plate", "bronze_gear"], make=["bronze_dust", "bronze_ingot", "bronze_plate", "bronze_gear"], ways=2),
        P("fire_clay", icon="fire_clay_brick", show=["brick_dust", "fire_clay_dust", "fire_clay_brick", "fire_clay_bricks"], make=["brick_dust", "fire_clay_dust", "fire_clay_brick", "fire_clay_bricks"]),
        P("boiler", icon="bronze_boiler", show=tiers("boiler", "bronze steel"), gui="bronze_boiler", make=tiers("boiler", "bronze steel"), facts=tiers("boiler", "bronze steel")),
        P("water_pump", icon="bronze_water_pump", show=tiers("water_pump"), gui="bronze_water_pump", make=tiers("water_pump"), facts=tiers("water_pump")),
        P("steam_machines", icon="bronze_compressor", show=tiers("compressor", "bronze steel") + tiers("macerator", "bronze steel") + tiers("mixer", "bronze steel"), gui="bronze_compressor"),
        P("steel", icon="steel_ingot", show=["coke", "coke_dust", "uncooked_steel_dust", "steel_ingot"], make=["coke", "coke_dust", "uncooked_steel_dust", "steel_ingot"]),
        P("steel_upgrade", make=["steel_upgrade"]),
        P("rubber", icon="rubber_sheet", show=["fluid|modern_industrialization:synthetic_oil", "wood_pulp", "rubber_sheet", "copper_cable"], make=["fluid|modern_industrialization:raw_synthetic_oil", "fluid|modern_industrialization:synthetic_oil", "wood_pulp", "rubber_sheet", "copper_cable"], ways=2),
    ]},
    {"id": "machines", "icon": "electric_macerator", "pages": [
        P("overclock", icon="fluid|modern_industrialization:lubricant", show=["fluid|modern_industrialization:lubricant", "basic_upgrade", "overdrive_module"], gui="electric_compressor", make=["fluid|modern_industrialization:lubricant"], ways=2),
        machine("macerator", "bronze steel electric", ["materials/iron/macerator/raw_metal", "materials/iron/macerator/ingot"]),
        machine("compressor", "bronze steel electric", ["materials/iron/compressor/main"]),
        machine("cutting_machine", "bronze steel electric", ["materials/iron/cutting_machine/main", "materials/bronze/cutting_machine/rod"]),
        machine("mixer", "bronze steel electric", ["alloy/mixer/bronze/dust"]),
        machine("furnace", "bronze steel electric", []),
        machine("packer", "steel electric", ["materials/iron/packer/double_ingot", "materials/iron/packer/block"]),
        machine("unpacker", "steel electric", ["materials/iron/unpacker/ingot"]),
        machine("wiremill", "steel electric", ["materials/copper/wiremill/wire", "materials/copper/wiremill/fine_wire"]),
        single("polarizer", ["materials/steel/polarizer/rod_magnetic"]),
        single("assembler", ["assembler_generated/electric_age/component/craft/motor"]),
        single("centrifuge", ["materials/centrifuge/carbon"]),
        single("electrolyzer", ["materials/electrolyzer/water", "materials/electrolyzer/bauxite", "materials/electrolyzer/salt_electrolysis"]),
        single("chemical_reactor", ["materials/chemical_reactor/sulfuric_acid", "petrochem/polymerization/ethylene_chromium", "petrochem/sulfuric_purification/crude_oil"]),
        single("distillery", ["petrochem/distillation/crude_oil_0"]),
        P("configurable_chest", gui="configurable_chest", make=["configurable_chest"]),
        P("configurable_tank", gui="configurable_tank", make=["configurable_tank"]),
        P("trash_can", make=["trash_can"]),
        P("replicator", gui="replicator", make=["replicator"], facts=["replicator"]),
    ]},
    {"id": "multiblocks", "icon": "electric_blast_furnace", "pages": [
        P("how_multiblocks", icon="coke_oven", show=["coke_oven", "bronze_item_input_hatch", "bronze_fluid_input_hatch", "wrench"], gui="coke_oven"),
        P("item_hatches", icon="bronze_item_input_hatch", show=[f"{t}_item_{d}_hatch" for t in SIZES for d in ("input", "output")], gui="steel_item_input_hatch", make=[f"{t}_item_input_hatch" for t in SIZES] + ["bronze_item_output_hatch"], facts=[f"{t}_item_input_hatch" for t in SIZES]),
        P("fluid_hatches", icon="bronze_fluid_input_hatch", show=[f"{t}_fluid_{d}_hatch" for t in SIZES for d in ("input", "output")], gui="steel_fluid_input_hatch", make=[f"{t}_fluid_input_hatch" for t in SIZES] + ["bronze_fluid_output_hatch"], facts=[f"{t}_fluid_input_hatch" for t in SIZES]),
        P("energy_hatches", icon="lv_energy_input_hatch", show=[f"{t}_energy_{d}_hatch" for t in VOLTS for d in ("input", "output")], gui="lv_energy_input_hatch", make=[f"{t}_energy_input_hatch" for t in VOLTS] + ["lv_energy_output_hatch"], facts=[f"{t}_energy_input_hatch" for t in VOLTS]),
        mb("coke_oven", ["materials/coke_oven/coke"]),
        mb("steam_blast_furnace", ["materials/blast_furnace/steel", "materials/blast_furnace/raw_oil_to_oil"], "blast_furnace"),
        mb("steam_quarry", ["quarry/copper", "quarry/bronze"], "quarry"),
        mb("electric_blast_furnace", ["materials/blast_furnace/bauxite_to_aluminum_nugget", "materials/blast_furnace/steel_with_carbon", "materials/stainless_steel/blast_furnace/dust"], "blast_furnace"),
        mb("large_steam_boiler"), mb("advanced_large_steam_boiler"),
        mb("electric_quarry", ["quarry/gold", "quarry/steel", "quarry/stainless_steel", "quarry/titanium"], "quarry"),
        mb("oil_drilling_rig", ["oil/crude_oil", "oil/shale_oil", "oil/water"]),
        mb("large_tank", covers=["large_tank_hatch"]),
        mb("vacuum_freezer", ["materials/stainless_steel/vacuum_freezer/hot_ingot", "materials/vacuum_freezer/liquid_air", "materials/vacuum_freezer/cryofluid"]), mb("distillation_tower", ["petrochem/distillation/crude_oil_full", "petrochem/distillation/steam_cracked_naphtha_full"]), mb("pressurizer", ["materials/pressurizer/up/water", "materials/pressurizer/up/steam", "materials/pressurizer/liquid_air"]), mb("heat_exchanger", ["heat_exchanger/high_pressure_steam_with_water", "heat_exchanger/high_pressure_heavy_water_steam_with_high_pressure_water"]),
        mb("high_pressure_large_steam_boiler"), mb("high_pressure_advanced_large_steam_boiler"), mb("large_steam_turbine"), mb("large_diesel_generator"),
        mb("implosion_compressor", ["materials/implosion_compressor/diamond", "materials/implosion_compressor/tungsten", "materials/implosion_compressor/blastproof_alloy_plate"]), mb("nuclear_reactor"), mb("fusion_reactor", ["fusion_reactor/deuterium_deuterium", "fusion_reactor/deuterium_tritium", "fusion_reactor/helium_helium", "fusion_reactor/helium_tritium"]), mb("plasma_turbine"),
        P("casings", icon="steel_machine_casing", show=[], make=[]),
    ]},
    {"id": "power", "icon": "lv_steam_turbine", "pages": [
        P("cables", icon="tin_cable", show=["tin_cable", "copper_cable", "silver_cable", "cupronickel_cable", "electrum_cable", "aluminum_cable", "kanthal_cable", "annealed_copper_cable", "platinum_cable", "superconductor_cable"], make=["tin_cable", "electrum_cable", "aluminum_cable", "annealed_copper_cable", "superconductor_cable"]),
        P("steam_turbine", icon="lv_steam_turbine", show=tiers("steam_turbine", "lv mv hv"), gui="lv_steam_turbine", make=tiers("steam_turbine", "lv mv hv"), facts=tiers("steam_turbine", "lv mv hv")),
        P("diesel_generator", icon="lv_diesel_generator", show=tiers("diesel_generator", "lv mv hv"), gui="lv_diesel_generator", make=tiers("diesel_generator", "lv mv hv"), facts=tiers("diesel_generator", "lv mv hv")),
        P("fuels", icon="fluid|modern_industrialization:diesel", show=["fluid|modern_industrialization:" + x for x in ("creosote", "light_fuel", "heavy_fuel", "naphtha", "biodiesel", "diesel", "boosted_diesel", "steam", "helium_plasma")]),
        P("transformers", icon="lv_mv_transformer", show=["lv_mv_transformer", "mv_lv_transformer", "mv_hv_transformer", "hv_mv_transformer", "hv_ev_transformer", "ev_hv_transformer", "ev_superconductor_transformer", "superconductor_ev_transformer"],
          make=["lv_mv_transformer", "mv_lv_transformer", "mv_hv_transformer", "hv_ev_transformer", "ev_superconductor_transformer"]),
        P("storage_units", icon="lv_storage_unit", show=[f"{t}_storage_unit" for t in VOLTS], gui="lv_storage_unit", make=[f"{t}_storage_unit" for t in VOLTS], facts=[f"{t}_storage_unit" for t in VOLTS], covers=["creative_storage_unit"]),
    ]},
    {"id": "pipes", "icon": "fluid_pipe", "pages": [
        P("fluid_pipe", show=["fluid_pipe"] + [f"{c}_fluid_pipe" for c in COLORS], make=["fluid_pipe"]),
        P("item_pipe", show=["item_pipe"] + [f"{c}_item_pipe" for c in COLORS], make=["item_pipe"]),
        P("config_card", make=["config_card"]),
        P("barrels", icon="bronze_barrel", show=[f"{t}_barrel" for t in ("iron", "bronze", "steel", "aluminum", "stainless_steel", "titanium", "quantum")], make=[f"{t}_barrel" for t in ("iron", "bronze", "quantum")], facts=[f"{t}_barrel" for t in ("iron", "bronze", "steel", "aluminum", "stainless_steel", "titanium", "quantum")], covers=["creative_barrel"]),
        P("tanks", icon="bronze_tank", show=[f"{t}_tank" for t in ("iron", "bronze", "steel", "aluminum", "stainless_steel", "titanium", "quantum")], make=[f"{t}_tank" for t in ("iron", "bronze", "quantum")], facts=[f"{t}_tank" for t in ("iron", "bronze", "steel", "aluminum", "stainless_steel", "titanium", "quantum")], covers=["creative_tank"]),
        P("ground", icon="crude_oil_bucket", show=["crude_oil_bucket", "diesel_bucket", "lubricant_bucket", "minecraft:bucket"]),
    ]},
    {"id": "materials", "icon": "tin_ore", "pages": [
        P("ores", icon="tin_ore", show=["tin_ore", "lead_ore", "nickel_ore", "bauxite_ore", "antimony_ore", "salt_ore", "lignite_coal_ore", "monazite_ore", "tungsten_ore", "uranium_ore"]),
        P("ore_processing", icon="iron_crushed_dust" if False else "raw_tin", show=["tin_ore", "raw_tin", "tin_dust", "tin_ingot"], examples=[("macerator", "materials/tin/macerator/raw_metal")]),
        P("part_types", icon="iron_plate", show=["iron_plate", "iron_rod", "iron_bolt", "iron_ring", "iron_gear", "iron_large_plate", "iron_double_ingot", "copper_wire", "copper_rotor"], make=["iron_plate", "iron_rod", "iron_bolt", "iron_ring", "iron_gear", "iron_large_plate", "iron_double_ingot", "copper_wire", "copper_fine_wire", "copper_blade", "copper_rotor", "copper_curved_plate", "steel_drill_head", "steel_drill"], ways=1),
        *[material(n) for n in MATS],
    ]},
    {"id": "parts", "icon": "analog_circuit", "pages": [
        *[P(i, show=l, make=l, uses=l) for i, l in (
            ("analog_circuit", ["analog_circuit", "analog_circuit_board", "resistor", "capacitor", "inductor"]), ("electronic_circuit", ["electronic_circuit", "electronic_circuit_board", "diode", "transistor", "silicon_wafer"]),
            ("digital_circuit", ["digital_circuit", "digital_circuit_board", "op_amp", "and_gate", "or_gate", "not_gate"]), ("processing_unit", ["processing_unit", "processing_unit_board", "arithmetic_logic_unit", "random_access_memory", "memory_management_unit"]),
            ("quantum_circuit", ["quantum_circuit", "quantum_circuit_board", "qubit"]), ("monocrystalline_silicon", ["monocrystalline_silicon"]), ("motor", ["motor", "large_motor", "advanced_motor", "large_advanced_motor"]),
            ("pump", ["pump", "large_pump", "advanced_pump", "large_advanced_pump"]), ("piston", ["piston", "conveyor", "robot_arm"]))],
        P("machine_hulls", icon="basic_machine_hull", show=[f"{t}_machine_hull" for t in ("basic", "advanced", "turbo", "highly_advanced", "quantum")], make=[f"{t}_machine_hull" for t in ("basic", "advanced", "turbo", "highly_advanced", "quantum")], covers=["quantum_machine_casing"]),
        P("upgrades", icon="basic_upgrade", show=[f"{t}_upgrade" for t in ("basic", "advanced", "turbo", "highly_advanced", "quantum")], make=[f"{t}_upgrade" for t in ("basic", "advanced", "turbo", "highly_advanced", "quantum")], facts=[f"{t}_upgrade" for t in ("basic", "advanced", "turbo", "highly_advanced", "quantum")]),
        P("overdrive_module", make=["overdrive_module"]), P("redstone_control_module", make=["redstone_control_module"]),
        P("coils", icon="cupronickel_coil", show=["cupronickel_coil", "kanthal_coil"], make=["cupronickel_coil", "kanthal_coil"]),
        P("air_intake", make=["air_intake"], uses=["air_intake"]), P("cooling_cell", make=["cooling_cell"], uses=["cooling_cell"]),
        P("invar_rotary_blade", make=["invar_rotary_blade"], uses=["invar_rotary_blade"]),
        P("packer_templates", icon="packer_block_template", show=["packer_block_template", "packer_double_ingot_template"], make=["packer_block_template", "packer_double_ingot_template"]),
        P("mixed_ingots", icon="mixed_ingot_blastproof", show=["mixed_ingot_blastproof", "mixed_ingot_iridium", "mixed_plate_nuclear"], make=["mixed_ingot_blastproof", "mixed_ingot_iridium", "mixed_plate_nuclear", "blastproof_alloy_ingot", "nuclear_alloy_plate"]),
        P("wax", make=["wax"], uses=["wax"]),
    ]},
    {"id": "fluids", "icon": "crude_oil_bucket", "pages": [
        fluids("f.water", "steam", "high_pressure_water", "high_pressure_steam", "heavy_water", "heavy_water_steam", "high_pressure_heavy_water", "high_pressure_heavy_water_steam"),
        fluids("f.synthetic", "creosote", "raw_synthetic_oil", "synthetic_oil", "synthetic_rubber"), fluids("f.lubricant", "lubricant"),
        fluids("f.oil", "crude_oil", "shale_oil"), fluids("f.sulfuric", "sulfuric_crude_oil", "sulfuric_light_fuel", "sulfuric_heavy_fuel", "sulfuric_naphtha"), fluids("f.fuels", "light_fuel", "heavy_fuel", "naphtha", "diesel", "boosted_diesel"),
        fluids("f.cracking", "steam_cracked_naphtha", "steam_cracked_light_fuel", "steam_cracked_heavy_fuel"), fluids("f.petrochemicals", "methane", "acetylene", "ethylene", "propene", "butadiene", "benzene", "toluene", "ethylbenzene", "styrene"),
        fluids("f.plastics", "vinyl_chloride", "polyvinyl_chloride", "polyethylene", "caprolactam", "nylon", "acrylic_acid", "acrylic_glue"), fluids("f.rubber", "styrene_butadiene", "styrene_butadiene_rubber"),
        fluids("f.bio", "plant_oil", "sugar_solution", "ethanol", "raw_biodiesel", "biodiesel", "diethyl_ether"), fluids("f.acids", "sulfuric_acid", "hydrochloric_acid", "sodium_hydroxide", "chlorine"),
        fluids("f.gases", "hydrogen", "oxygen", "nitrogen", "argon", "helium", "liquid_air"), fluids("f.cryofluid", "cryofluid"), fluids("f.molten", "molten_redstone", "soldering_alloy"),
        fluids("f.solutions", "chromium_hydrochloric_solution", "manganese_sulfuric_solution", "platinum_sulfuric_solution", "purified_platinum_sulfuric_solution"),
        fluids("f.fusion", "deuterium", "tritium", "helium_3", "helium_plasma"), fluids("f.uu", "uu_matter"),
    ]},
    {"id": "nuclear", "icon": "uranium_fuel_rod", "pages": [
        P("reactor_basics", icon="nuclear_reactor", show=["nuclear_reactor", "nuclear_item_hatch", "nuclear_fluid_hatch", "uranium_fuel_rod"], gui="nuclear_reactor", make=["nuclear_item_hatch", "nuclear_fluid_hatch"], covers=["nuclear_casing"]),
        P("fuel_rods", icon="uranium_fuel_rod", show=[f"{m}_fuel_rod{s}" for m in ("uranium", "le_uranium", "he_uranium", "le_mox", "he_mox") for s in ("", "_double", "_quad", "_depleted")], make=["uranium_fuel_rod", "le_uranium_fuel_rod", "le_mox_fuel_rod", "uranium_fuel_rod_double", "uranium_fuel_rod_quad"], examples=[("centrifuge", "materials/centrifuge/nuclear_recycling/uranium_fuel_rod")]),
        P("reactor_parts", icon="small_heat_exchanger", show=["small_heat_exchanger", "large_heat_exchanger", "cadmium_control_rod", "invar_large_plate", "carbon_large_plate"], make=["small_heat_exchanger", "large_heat_exchanger", "cadmium_control_rod", "invar_large_plate", "carbon_large_plate"]),
        P("reactor_design", icon="fluid|modern_industrialization:deuterium", show=["fluid|modern_industrialization:heavy_water", "fluid|modern_industrialization:deuterium", "fluid|modern_industrialization:tritium", "plutonium_dust"], gui="nuclear_fluid_hatch"),
        P("singularity", show=["ultradense_metal_ball", "nuke", "singularity"], make=["ultradense_metal_ball", "singularity"], uses=["singularity"]),
        P("end", icon="quantum_upgrade", show=["singularity", "quantum_upgrade", "fluid|modern_industrialization:uu_matter", "quantum_chestplate"]),
    ]},
    {"id": "gear", "icon": "steam_mining_drill", "pages": [
        P("steam_mining_drill", make=["steam_mining_drill"]), P("diesel_mining_drill", make=["diesel_mining_drill"]), P("diesel_chainsaw", make=["diesel_chainsaw"]), P("diesel_jetpack", make=["diesel_jetpack"]),
        P("rubber_armor", icon="rubber_helmet", show=["rubber_helmet", "rubber_boots"], make=["rubber_helmet", "rubber_boots"]), P("portable_storage_unit", make=["portable_storage_unit"]),
        P("batteries", icon="redstone_battery", show=[f"{t}_battery" for t in ("redstone", "silicon", "sodium", "cadmium", "plutonium")], make=[f"{t}_battery" for t in ("redstone", "silicon", "sodium", "cadmium", "plutonium")], facts=[f"{t}_battery" for t in ("redstone", "silicon", "sodium", "cadmium", "plutonium")]),
        P("gravichestplate", make=["gravichestplate"]),
        P("quantum_armor", icon="quantum_chestplate", show=["quantum_helmet", "quantum_chestplate", "quantum_leggings", "quantum_boots"], make=["quantum_helmet", "quantum_chestplate", "quantum_leggings", "quantum_boots"]),
        P("quantum_sword", make=["quantum_sword"]), P("explosives", icon="industrial_tnt", show=["industrial_tnt", "nuke"], make=["industrial_tnt", "nuke"]),
        P("villager", icon="minecraft:emerald", show=["minecraft:emerald", "forge_hammer", "minecraft:villager_spawn_egg"]),
    ]},
    {"id": "addons", "icon": "transistor", "pages": [
        P("addons", icon="and_gate", show=["tin_cable", "fluid_pipe", "steel_ingot"]), P("mekanism", icon="steel_dust", show=["steel_ingot", "bronze_ingot", "lv_steam_turbine"]), P("ae2", icon="electronic_circuit", show=["lv_storage_unit", "tin_cable", "bronze_tank"]), P("pipez", icon="item_pipe", show=["item_pipe", "electric_macerator", "bronze_barrel", "lv_storage_unit"]), P("pneumaticcraft", icon="diesel_bucket", show=["diesel_bucket", "crude_oil_bucket", "lubricant_bucket", "copper_nugget"]),
    ]},
]
_all = load(f"{DATA}/items.json") | load(f"{DATA}/blocks.json")
for c in CHAPTERS:
    for p in c["pages"]:
        if p["id"] == "casings":
            l = [i for i in _all if re.search(r"machine_casing|casing_pipe|_casing$|plated_bricks|fusion_chamber", i) and "hull" not in i]
            p["show"], p["make"] = l[:36], l
        if p["id"] == "ore_processing":
            p["icon"] = "raw_tin"

# Pages whose recipes are chosen by hand: the best ones by rule would be odd by-products. "station id"; what a rule finds for an item is "@item".
_c, _e, _r, _p = "centrifuge materials/centrifuge/", "electrolyzer materials/electrolyzer/", "chemical_reactor materials/chemical_reactor/", "chemical_reactor petrochem/"
_o, _t, _f, _x = "chemical_reactor oil/chemical_reactor/", "distillation_tower petrochem/distillation/", "blast_furnace materials/blast_furnace/", "mixer materials/mixer/"
RECIPES_OF = {
    "steel": ["coke_oven materials/coke_oven/coke", "macerator materials/coke/macerator/gem", _x + "uncooked_steel_dust", "@steel_ingot"],
    "rubber": [_x + "coke_to_raw_oil", _f + "raw_oil_to_oil", "@wood_pulp", "@minecraft:paper", _x + "oil_to_rubber_sheet", "@copper_wire", "@copper_cable"],
    "mat.steel": [_x + "uncooked_steel_dust", "@steel_ingot"],
    "mat.coke": ["coke_oven materials/coke_oven/coke", "@coke_dust"],
    "mat.aluminum": [_e + "bauxite", _f + "bauxite_to_aluminum_nugget", "@aluminum_ingot"],
    "mat.annealed_copper": ["@annealed_copper_hot_ingot", "@annealed_copper_ingot"],
    "mat.chromium": [_c + "chromium_crushed_dust", _r + "chromium_hydrochloric_solution", _e + "chromium_tiny_dust", "@chromium_hot_ingot", "@chromium_ingot"],
    "mat.manganese": [_c + "manganese_crushed_dust", _r + "manganese_sulfuric_solution", _e + "manganese_tiny_dust"],
    "mat.platinum": [_r + "platinum_sulfuric_solution", _c + "purified_platinum_sulfuric_solution", _e + "platinum_tiny_dust", "@platinum_hot_ingot", "@platinum_ingot"],
    "mat.titanium": [_e + "bauxite", _f + "titanium_from_raw", "@titanium_ingot"],
    "mat.stainless_steel": ["@stainless_steel_dust", "@stainless_steel_hot_ingot", "@stainless_steel_ingot"],
    "mat.kanthal": ["@kanthal_dust", "@kanthal_hot_ingot", "@kanthal_ingot"],
    "mat.superconductor": ["@superconductor_dust", "@superconductor_hot_ingot", "@superconductor_ingot"],
    "mat.sodium": [_e + "salt_electrolysis"],
    "mat.silicon": [_f + "silicium_from_quartz", _f + "silicium_from_quartz_with_carbon", "@silicon_ingot"],
    "mat.silver": ["macerator materials/macerator/lead_crushed_to_dust", "@silver_dust", "@silver_ingot"],
    "mat.sulfur": ["macerator materials/macerator/lignite_coal_crushed_to_dust", _e + "sulfuric_acid"],
    "mat.gold": ["@gold_dust", "@minecraft:gold_ingot"],
    "mat.nuclear_alloy": ["@mixed_plate_nuclear", "@nuclear_alloy_plate"],
    "mat.blastproof_alloy": ["@mixed_ingot_blastproof", "@blastproof_alloy_plate"],
    "mat.redstone": ["@minecraft:redstone", _c + "ruby_dust"],
    "mat.plutonium": [_c + "nuclear_recycling/uranium_fuel_rod", "@plutonium_ingot"],
    "mat.uranium": ["@uranium_dust", "@uranium_ingot", _c + "uranium"],
    "mat.uranium_235": [_c + "uranium", "@uranium_235_ingot"], "mat.uranium_238": [_c + "uranium", "@uranium_238_ingot"],
    "f.water": ["pressurizer materials/pressurizer/up/water", "pressurizer materials/pressurizer/up/steam", _c + "heavy_water", _r + "heavy_water", "heat_exchanger heat_exchanger/high_pressure_steam_with_water"],
    "f.synthetic": ["coke_oven materials/coke_oven/coke", _x + "coke_to_raw_oil", _f + "raw_oil_to_oil", _x + "oil_to_rubber"],
    "f.lubricant": [_x + "lubricant", _x + "lubricant_oil", "mixer oil/mixer/lubricant_from_plant_oil"],
    "f.oil": ["oil_drilling_rig oil/crude_oil", "oil_drilling_rig oil/shale_oil", _t + "crude_oil_full", _t + "shale_oil_full"],
    "f.sulfuric": [_t + "crude_oil_full", _p + "sulfuric_purification/light_fuel", _p + "sulfuric_purification/heavy_fuel", _p + "sulfuric_purification/naphtha", _p + "sulfuric_purification/crude_oil"],
    "f.fuels": ["mixer oil/mixer/diesel", _o + "ethanol_to_diethyl_ether", "mixer oil/mixer/diethyl_ether_diesel_boost", "mixer oil/mixer/diethyl_ether_biodiesel_boost"],
    "f.cracking": [_p + "steam_cracking/naphtha", _p + "steam_cracking/light_fuel", _p + "steam_cracking/heavy_fuel", _t + "steam_cracked_naphtha_full", _t + "steam_cracked_light_fuel_full", _t + "steam_cracked_heavy_fuel_full"],
    "f.petrochemicals": [_t + "steam_cracked_naphtha_full", _t + "steam_cracked_light_fuel_full", "blast_furnace oil/blast_furnace/methane_to_acetylene", _o + "ethanol_to_ethylene", _o + "ethanol_to_butadiene", _o + "benzene_ethylene_to_ethylbenzene", _o + "ethylbenzene_to_styrene"],
    "f.plastics": [_p + "polymerization/ethylene_chromium", _o + "vinyl_chloride", _p + "polymerization/vinyl_chloride_chromium", _o + "caprolactam", _p + "polymerization/caprolactam_chromium", _o + "propene_to_acrylic_acid", _p + "polymerization/acrylic_acid_chromium"],
    "f.rubber": [_o + "styrene_butadiene", _p + "polymerization/styrene_butadiene_chromium", "@rubber_sheet"],
    "f.bio": ["@fluid|modern_industrialization:plant_oil", "mixer oil/mixer/sugar_solution", "distillery oil/distillation/ethanol_from_sugar", _o + "plant_oil_to_raw_biodiesel", _o + "raw_biodiesel_to_biodiesel"],
    "f.acids": [_r + "sulfuric_acid", _e + "salt_electrolysis", _r + "hydrochloric_acid", _r + "sodium_hydroxide"],
    "f.gases": [_e + "water", "vacuum_freezer materials/vacuum_freezer/liquid_air", _c + "liquid_air", _t + "shale_oil_full", _c + "mozanite_dust"],
    "f.solutions": [_r + "chromium_hydrochloric_solution", _e + "chromium_tiny_dust", _r + "manganese_sulfuric_solution", _e + "manganese_tiny_dust", _r + "platinum_sulfuric_solution", _c + "purified_platinum_sulfuric_solution", _e + "platinum_tiny_dust"],
    "f.fusion": [_c + "heavy_water", _e + "heavy_water", _c + "helium_3", "fusion_reactor fusion_reactor/deuterium_deuterium", "fusion_reactor fusion_reactor/helium_tritium"],
}
