import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { colorRoles, palettes, strands, toCss, type } from "./index";

/** WCAG relative luminance contrast ratio of two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

describe("strands.json", () => {
  it("is the designer's tokens.json, unchanged (copy prism-design/tokens.json again)", () => {
    const design = JSON.parse(
      readFileSync(new URL("../../../prism-design/tokens.json", import.meta.url), "utf8"),
    );
    expect(strands).toEqual(design);
  });

  it("gives every colour role in both themes, and no others", () => {
    for (const theme of ["light", "dark"] as const) {
      expect(Object.keys(strands.theme[theme].color).sort()).toEqual([...colorRoles].sort());
    }
  });
});

describe("contrast, as the colours are used", () => {
  for (const theme of ["light", "dark"] as const) {
    const p = palettes[theme];
    const pair = (fg: keyof typeof p, bg: keyof typeof p) =>
      `${fg} on ${bg}: ${contrast(p[fg], p[bg]).toFixed(2)}`;

    it(`${theme}: text, textSoft and textMuted reach 4.5:1 on page, surface and raised`, () => {
      for (const fg of ["text", "textSoft", "textMuted"] as const) {
        for (const bg of ["page", "surface", "raised"] as const) {
          expect(contrast(p[fg], p[bg]), pair(fg, bg)).toBeGreaterThanOrEqual(4.5);
        }
      }
    });

    it(`${theme}: onAccent reaches 4.5:1 on the accent fill`, () => {
      expect(contrast(p.onAccent, p.accent), pair("onAccent", "accent")).toBeGreaterThanOrEqual(
        4.5,
      );
    });

    it(`${theme}: status and strand colours reach 4.5:1 as text on page`, () => {
      for (const fg of ["danger", "caution", "done", "strand"] as const) {
        expect(contrast(p[fg], p.page), pair(fg, "page")).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`${theme}: focus rings and control outlines reach 3:1 on page`, () => {
      for (const fg of ["focus", "lineStrong"] as const) {
        expect(contrast(p[fg], p.page), pair(fg, "page")).toBeGreaterThanOrEqual(3);
      }
    });
  }
});

describe("toCss", () => {
  const css = toCss();

  it("writes every colour role for the light theme, system dark and data-theme dark", () => {
    for (const role of colorRoles) {
      const name = role.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      expect(css.match(new RegExp(`--${name}: `, "g")), name).toHaveLength(3);
      expect(css).toContain(`--color-${name}: var(--${name});`);
    }
    expect(css).toContain(':root:not([data-theme="light"])');
    expect(css).toContain(':root[data-theme="dark"]');
  });

  it("sizes reading text in rem and display text half rem, half px", () => {
    expect(type.body.scales).toBe("full");
    expect(css).toContain("--type-body-size: 1.0625rem;");
    expect(css).toContain("--type-lead-size: calc(0.71875rem + 11.5px);");
    expect(css).toContain("--space-page: 20px;");
    expect(css).toContain("--measure: 40.5rem;");
    expect(css).toContain("--sidebar-width: 16.75rem;");
  });

  it("gives a mouse smaller targets on wide screens", () => {
    expect(css).toMatch(/@media \(min-width: 47\.5em\) and \(pointer: fine\) \{[^}]*--tap: 36px;/);
  });
});
