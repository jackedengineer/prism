// Draws every app icon from one shape: three answers that run together, then part.
// Run after changing it: node apps/mobile/scripts/icons.mjs (needs Playwright's Chromium).
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

const YELLOW = "#ffc629";
const INK = "#1b1b18";

/** The strands on a 64-unit square, `scale`d about its centre. */
const strands = (color, scale = 1) => `
  <g transform="translate(32 32) scale(${scale}) translate(-32 -32)" fill="none" stroke="${color}"
     stroke-width="6" stroke-linecap="butt" stroke-linejoin="round">
    <path d="M23 54V41C23 30 11 28 11 10"/>
    <path d="M32 54V10"/>
    <path d="M41 54V41C41 30 53 28 53 10"/>
  </g>`;

const svg = (body, attrs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" ${attrs}>${body}</svg>`;
const ground = (r = 0) => `<rect width="64" height="64" rx="${r}" fill="${YELLOW}"/>`;

const PNGS = [
  // iPhone and stores: square, the system rounds it.
  ["assets/images/icon.png", 1024, ground() + strands(INK, 0.72)],
  // Android cuts the outer third away in any shape, so the drawing stays inside it.
  ["assets/images/android-icon-foreground.png", 1024, strands(INK, 0.5)],
  ["assets/images/android-icon-monochrome.png", 1024, strands("#ffffff", 0.5)],
  ["assets/images/splash-icon.png", 512, strands(INK)],
  ["assets/images/splash-icon-dark.png", 512, strands(YELLOW)],
  ["store/icon-512.png", 512, ground() + strands(INK, 0.72)],
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
mkdirSync(at("store"), { recursive: true });
for (const [path, size, body] of PNGS) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>*{margin:0}svg{display:block}</style>${svg(body, `width="${size}" height="${size}"`)}`,
  );
  await page.screenshot({ path: at(path), omitBackground: true });
}
// Google Play's banner: the strands run in from the left, then part. No words, so it needs no
// translation and can't be cut off.
await page.setViewportSize({ width: 1024, height: 500 });
await page.setContent(`<style>*{margin:0}svg{display:block}</style>
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="0 0 1024 500">
  <rect width="1024" height="500" fill="${YELLOW}"/>
  <g fill="none" stroke="${INK}" stroke-width="44">
    <path d="M-30 184H400C590 184 610 72 1054 72"/>
    <path d="M-30 250H1054"/>
    <path d="M-30 316H400C590 316 610 428 1054 428"/>
  </g>
</svg>`);
await page.screenshot({ path: at("store/feature-1024x500.png") });
await browser.close();

writeFileSync(
  at("../web/public/icon.svg"),
  `${svg(`<title>Prism</title>${ground(14)}${strands(INK, 0.72)}`).replace(/\s*\n\s*/g, " ")}\n`,
);
rmSync(at("assets/images/android-icon-background.png"), { force: true });
