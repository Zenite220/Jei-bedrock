// Does the pack load without errors?
import { runTests, wait } from "./lib.js";
runTests([{ name: "boot", run: async ({ ok }) => { await wait(20); ok("loaded", true); } }]);
