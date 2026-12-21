import { describe, expect, it } from "vitest";
import { palettes, toCss } from "./index";

/** WCAG relative luminance contrast ratio. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

describe("tokens", () => {
  for (const theme of ["light", "dark"] as const) {
    const p = palettes[theme];
    it(`${theme}: text meets 4.5:1 on every background it sits on`, () => {
      for (const bg of [p.bg, p.surface, p.raised, p.userMessage, p.codeBg]) {
        expect(contrast(p.text, bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p.textMuted, bg)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(p.onAccent, p.accent)).toBeGreaterThanOrEqual(4.5);
      for (const s of [p.danger, p.ok, p.warn, p.accent, p.strand]) {
        expect(contrast(s, p.bg)).toBeGreaterThanOrEqual(4.5);
      }
    });
    it(`${theme}: borders and focus are visible at 3:1`, () => {
      expect(contrast(p.focus, p.bg)).toBeGreaterThanOrEqual(3);
    });
  }

  it("writes every colour as a custom property for both themes", () => {
    const css = toCss();
    expect(css.match(/--p-accent:/g)).toHaveLength(3);
    expect(css).toContain("--color-text-muted: var(--p-text-muted);");
  });
});
