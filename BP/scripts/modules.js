// Where module items plug into the router core. The modules themselves come in Phase 3.

/**
 * What a module does once it is installed. `compile` returns an object with any of these members.
 * @typedef {object} CompiledModule
 * @property {(router, context: {powered: boolean, pulsed: boolean}) => boolean} execute  true when it did something
 * @property {number} [energyCost]  FE used per run
 * @property {"none"|"ran"|"not_ran"} [termination]  stop the later modules when this one ran, or did not run
 * @property {string} [redstone]  this module's own redstone mode (Redstone Augment); default "always"
 * @property {() => boolean} [shouldExecute]
 * @property {(router) => void} [onCompiled]  called after it is installed or changed
 * @property {(router) => void} [cleanup]  called before it is removed or changed
 */

const registry = new Map();

/** @param {(item, router, slot: number) => CompiledModule} compile */
export function registerModule(typeId, compile) {
  registry.set(typeId, compile);
}

export const compilerFor = (typeId) => registry.get(typeId);

/** Java: IRangedModule.getCurrentRange. Range Up and Range Down augments add and subtract one block each. */
export function effectiveRange(base, hardMax, rangeUp = 0, rangeDown = 0) {
  return Math.max(1, Math.min(hardMax, base + rangeUp - rangeDown));
}
export const withinRange = (a, b, range) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 <= range * range;

/** Java: RedstoneBehaviour.shouldRun */
export function shouldRun(mode, powered, pulsed) {
  switch (mode) {
    case "low": return !powered;
    case "high": return powered;
    case "never": return false;
    case "pulse": return pulsed;
    default: return true;
  }
}
export const REDSTONE_MODES = ["always", "low", "high", "never", "pulse"];
export const ENERGY_DIRECTIONS = ["from_router", "to_router", "none"];
