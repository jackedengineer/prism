/**
 * Light, dark, or whatever the device says (ADR 0006, decision 13). The choice belongs to
 * this browser, not the account: it is kept in local storage, applied before the first frame
 * by public/theme.js, and stays through signing out.
 */
export type Theme = "system" | "light" | "dark";

export const THEME_KEY = "prism.theme";
export const THEMES: readonly Theme[] = ["system", "light", "dark"];

type Marked = { dataset: Record<string, string | undefined> };

export function readTheme(storage: Pick<Storage, "getItem">): Theme {
  try {
    const v = storage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system"; // storage is off: the device decides
  }
}

export function saveTheme(storage: Pick<Storage, "setItem" | "removeItem">, theme: Theme): void {
  try {
    if (theme === "system") storage.removeItem(THEME_KEY);
    else storage.setItem(THEME_KEY, theme);
  } catch {
    // Not kept: it still applies to this page.
  }
}

/** tokens.css reads `data-theme` on the root; without it, the device's setting applies. */
export function applyTheme(root: Marked, theme: Theme): void {
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
}

/** Whether the page is dark right now. */
export function isDark(root: Marked, deviceIsDark: boolean): boolean {
  const chosen = root.dataset.theme;
  return chosen === "dark" || (chosen !== "light" && deviceIsDark);
}
