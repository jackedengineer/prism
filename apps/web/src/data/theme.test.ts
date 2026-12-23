import { describe, expect, it } from "vitest";
import { applyTheme, isDark, readTheme, saveTheme, THEME_KEY } from "./theme";

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
}
const root = () => ({ dataset: {} as Record<string, string | undefined> });

describe("the theme someone chose on this browser", () => {
  it("follows the device until one is chosen", () => {
    expect(readTheme(memory())).toBe("system");
  });

  it("is remembered, and following the device again removes the choice", () => {
    const s = memory();
    saveTheme(s, "dark");
    expect(readTheme(s)).toBe("dark");
    saveTheme(s, "system");
    expect(s.getItem(THEME_KEY)).toBeNull();
    expect(readTheme(s)).toBe("system");
  });

  it("ignores anything it didn't write", () => {
    const s = memory();
    s.setItem(THEME_KEY, "sepia");
    expect(readTheme(s)).toBe("system");
  });

  it("survives storage that can't be used", () => {
    const broken = {
      ...memory(),
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(readTheme(broken)).toBe("system");
    expect(() => saveTheme(broken, "dark")).not.toThrow();
  });

  it("marks the page for a chosen theme and unmarks it for the device's", () => {
    const el = root();
    applyTheme(el, "dark");
    expect(el.dataset.theme).toBe("dark");
    applyTheme(el, "light");
    expect(el.dataset.theme).toBe("light");
    applyTheme(el, "system");
    expect("theme" in el.dataset).toBe(false);
  });

  it("says whether the page is dark: the choice first, then the device", () => {
    const el = root();
    expect(isDark(el, true)).toBe(true);
    expect(isDark(el, false)).toBe(false);
    applyTheme(el, "light");
    expect(isDark(el, true)).toBe(false);
    applyTheme(el, "dark");
    expect(isDark(el, false)).toBe(true);
  });
});
