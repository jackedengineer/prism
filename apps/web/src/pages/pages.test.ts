// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { COMPANIES } from "@prism/models";
import { PAGES, SUPPORT_EMAIL } from "@prism/protocol";
import { describe, expect, it } from "vitest";

const html = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../..${path}.html`, import.meta.url)), "utf8");

describe("the public pages the stores link to", () => {
  it.each(Object.values(PAGES))("%s exists, names the app and says how to reach us", (path) => {
    const page = html(path);
    expect(page).toContain("· Prism</title>");
    expect(page).toContain(`mailto:${SUPPORT_EMAIL}`);
    for (const other of Object.values(PAGES)) expect(page).toContain(`href="${other}"`);
  });

  it("names every AI company that can receive messages in the privacy policy", () => {
    const page = html(PAGES.privacy);
    for (const c of Object.values(COMPANIES)) {
      expect(page).toContain(`${c.name} (answers)`);
      expect(page).toContain(c.termsUrl);
    }
  });
});
