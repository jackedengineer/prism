/**
 * Tests run the API and the Run object in one Worker, so a whole answer can be followed
 * without a second process. Deployed, the Run object lives in apps/runner.
 */
export * from "../src/index";
export { default } from "../src/index";
export { RunObject } from "../src/run/index";
