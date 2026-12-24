// Every router that has ticked since its chunk was loaded.
import { keyOf } from "./common.js";

/** @type {Map<string, import("./router.js").Router>} */
export const routers = new Map();

let create;
export const setRouterFactory = (factory) => { create = factory; };

export function routerAt(block) {
  const key = keyOf(block.dimension, block.location);
  let router = routers.get(key);
  if (!router) routers.set(key, router = create(block, key));
  return router;
}
