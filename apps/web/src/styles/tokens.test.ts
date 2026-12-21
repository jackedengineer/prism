import { readFileSync } from "node:fs";
import { toCss } from "@prism/tokens";
import { expect, it } from "vitest";

it("tokens.css matches @prism/tokens (run the dev server or build to update it)", () => {
  const file = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
  expect(file).toBe(toCss());
});
