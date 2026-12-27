// A cauldron as an end for fluid pipes, like the one NeoForge makes of it: a whole bucket goes in when it is empty and comes out when it is full.
const KINDS = { Water: "minecraft:water", Lava: "minecraft:lava" }, FULL = 6, BUCKET = 1000;
const NAME = Object.fromEntries(Object.entries(KINDS).map(([k, f]) => [f, k]));

export function cauldronAt(block) {
  if (block.typeId !== "minecraft:cauldron" && block.typeId !== "minecraft:lava_cauldron") return undefined;
  const look = () => block.getComponent("minecraft:fluid_container");
  const inside = () => { const c = look(); return c && c.fillLevel === FULL && !c.fluidColorSet ? KINDS[c.getFluidType()] ?? "" : ""; };
  return {
    items: null,
    fluids: {
      fill: (f, max, sim) => {
        const c = look();
        if (!NAME[f] || max < BUCKET || !c || c.fillLevel > 0) return 0;
        if (!sim) { c.setFluidType(NAME[f]); c.fillLevel = FULL; }
        return BUCKET;
      },
      drain: (f, max, sim) => {
        if (max < BUCKET || inside() !== f) return 0;
        if (!sim) { const c = look(); c.setFluidType(NAME["minecraft:water"]); c.fillLevel = 0; }
        return BUCKET;
      },
      peek: inside,
    },
  };
}
