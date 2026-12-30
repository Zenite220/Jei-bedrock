// Makes configured modules for tests.
import { MR, stack } from "./lib.js";
import { readSettings, writeSettings } from "../settings.js";
import { describe } from "../filters.js";

/** A module with settings. filter: item IDs or stacks */
export function mod(kind, { filter = [], augments = {}, template = [], ...s } = {}, form = kind) {
  const item = stack(MR + form);
  const all = { ...readSettings(item), whitelist: filter.length > 0, ...s };
  filter.forEach((f, i) => { all.filter[i] = describe(typeof f === "string" ? stack(f) : f); });
  template.forEach(([id, n], i) => { if (id) all.template[i] = { ...describe(stack(id)), n }; });
  all.augments = Object.entries(augments);
  return writeSettings(item, all);
}
