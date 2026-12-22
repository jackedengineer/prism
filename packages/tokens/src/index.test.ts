import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type ColorRole, colorRoles, motion, palettes, source, toCss, type } from "./index";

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

/** The prototype's custom properties, and the role each one became. */
const PROTOTYPE: Record<string, ColorRole> = {
  "--t-page": "page",
  "--t-ink": "text",
  "--t-soft": "textMuted",
  "--t-line": "line",
  "--t-bubble": "surface",
  "--t-card": "raised",
  "--t-code": "codeFill",
  "--t-wash": "wash",
  "--t-tray": "tray",
  "--t-tray-ink": "onTray",
  "--t-tray-soft": "traySoft",
  "--t-raised": "trayRaised",
  "--t-raised-2": "trayRaisedStrong",
  "--t-grab": "trayGrab",
};

describe("tray.json", () => {
  const prototype = readFileSync(
    new URL("../../../prism-design/directions/tray.css", import.meta.url),
    "utf8",
  );

  for (const theme of ["light", "dark"] as const) {
    it(`${theme}: has the prototype's colours (change both, or neither)`, () => {
      const block = prototype.match(new RegExp(`\\[data-theme="${theme}"\\] \\{([^}]*)\\}`));
      expect(block, `the prototype's ${theme} theme`).not.toBeNull();
      for (const [name, role] of Object.entries(PROTOTYPE)) {
        const value = block?.[1]?.match(new RegExp(`${name}: (#[0-9a-fA-F]{6})`))?.[1];
        expect(value?.toLowerCase(), `${name} → ${role}`).toBe(palettes[theme][role]);
      }
    });
  }

  it("has the prototype's accent in both themes", () => {
    expect(prototype).toContain("--t-sun: #FFD23F;");
    expect(palettes.light.accent).toBe("#ffd23f");
    expect(palettes.dark.accent).toBe("#ffd23f");
  });

  it("gives every colour role in both themes, and no others", () => {
    for (const theme of ["light", "dark"] as const) {
      expect(Object.keys(source.theme[theme].color).sort()).toEqual([...colorRoles].sort());
    }
  });

  it("gives each spring the Reanimated numbers that match its duration and bounce", () => {
    for (const [name, s] of Object.entries(motion.spring)) {
      const w = (2 * Math.PI) / s.duration;
      expect(s.reanimated.stiffness, name).toBeCloseTo(w * w, 0);
      expect(s.reanimated.damping, name).toBeCloseTo(2 * (1 - s.bounce) * w, 0);
      expect(s.reanimated.mass, name).toBe(1);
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

    it(`${theme}: the tray's text reaches 4.5:1 on the tray and on what is raised from it`, () => {
      for (const fg of ["onTray", "traySoft"] as const) {
        for (const bg of ["tray", "trayRaised", "trayRaisedStrong"] as const) {
          expect(contrast(p[fg], p[bg]), pair(fg, bg)).toBeGreaterThanOrEqual(4.5);
        }
      }
    });

    it(`${theme}: reading text reaches 4.5:1 behind a selected answer and on code`, () => {
      for (const fg of ["text", "textMuted"] as const) {
        for (const bg of ["wash", "codeFill"] as const) {
          expect(contrast(p[fg], p[bg]), pair(fg, bg)).toBeGreaterThanOrEqual(4.5);
        }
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
    expect(css).toContain("--type-display-size: calc(1.0625rem + 17px);");
    expect(css).toContain("--space-page: 20px;");
    expect(css).toContain("--measure: 40.5rem;");
    expect(css).toContain("--sidebar-width: 16.75rem;");
  });

  it("names the three faces and the tray's sizes", () => {
    expect(css).toContain('--font-text: "Figtree", "IBM Plex Sans Arabic", system-ui, sans-serif;');
    expect(css).toContain(
      '--font-display: "Bricolage Grotesque", "Figtree", system-ui, sans-serif;',
    );
    expect(css).toContain('--font-code: "Geist Mono", ui-monospace, monospace;');
    expect(css).toContain("--tray-edge: 10px;");
    expect(css).toContain("--radius-tray: 28px;");
  });

  it("gives a mouse smaller targets on wide screens", () => {
    expect(css).toMatch(/@media \(min-width: 47\.5em\) and \(pointer: fine\) \{[^}]*--tap: 36px;/);
  });
});
