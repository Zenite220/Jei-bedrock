// Machine kind (field `k` of data/machines.js) -> class.
import { Machine } from "./machine.js";
import { KINDS as BASIC, PlainEnergyHatch } from "./kinds.js";
import { linked, LargeTankHatch, SteamMultiblock, ElectricMultiblock, LargeBoiler, LargeGenerator, LargeTank } from "./multiblock.js";
import { NuclearItemHatch, NuclearFluidHatch, NuclearReactor } from "./nuclear.js";

const Hatch = linked(Machine);
export const KINDS = {
  ...BASIC, item_hatch: Hatch, fluid_hatch: Hatch, energy_hatch: linked(PlainEnergyHatch), large_tank_hatch: LargeTankHatch,
  nuclear_item_hatch: NuclearItemHatch, nuclear_fluid_hatch: NuclearFluidHatch,
  mb_steam: SteamMultiblock, mb_electric: ElectricMultiblock, mb_boiler: LargeBoiler, mb_generator: LargeGenerator, mb_tank: LargeTank, mb_reactor: NuclearReactor,
};
