// Before the first frame: the theme chosen on this browser (src/data/theme.ts), so the page
// never shows the other one first. Without a choice, the device's setting applies.
try {
  const t = localStorage.getItem("prism.theme");
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
} catch {
  // Storage is off: the device's setting applies.
}
