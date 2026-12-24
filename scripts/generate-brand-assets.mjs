// Renders the brand artwork from the mark in public/icon.svg: the PNG icons, the README logo
// (light and dark) and the social preview banner. public/icon.svg is the only drawing; every
// other picture is a render of it. Run from anywhere:
//
//   bun scripts/generate-brand-assets.mjs
//
// It needs the Playwright browser (`bun x playwright install chromium`).

import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The mark's colours, as in public/icon.svg.
const NAVY = "#011034";
const ORANGE = "#FE9703";
// Wordmark gradient: the two stops of BRAND_GRADIENT in src/theme.ts as hex. The dark README
// variant lifts the blue so it keeps contrast on a dark background.
const WORD_BLUE = "#168CF3";
const WORD_BLUE_DARK = "#5AADF6";
const WORD_ORANGE = "#F6821E";
const XMLNS = 'xmlns="http://www.w3.org/2000/svg"';

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = join(root, "public");
const assetsDir = join(root, ".github/assets");
mkdirSync(assetsDir, { recursive: true });

const tile = readFileSync(join(publicDir, "icon.svg"), "utf8").trim();
if (!tile.startsWith("<svg") || !tile.includes('viewBox="0 0 512 512"')) {
  throw new Error("public/icon.svg is no longer drawn on the 512 grid; the lockup and the banner assume it.");
}
// The tile and its drawing, without the <svg> wrapper and the comment.
const art = tile
  .replace(/^<svg[^>]*>/, "")
  .replace(/<\/svg>$/, "")
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/\s*\n\s*/g, " ")
  .replace(/> </g, "><")
  .trim();

// "WrenchIO" in Outfit Bold as outlines on the lockup grid: font size 300, baseline 362, ink from
// x 572 (a gap of 60 after the 512-wide tile) to x 1949. Outlines, because GitHub has no Outfit
// font and would draw live text in a fallback face.
const WORDMARK = readFileSync(new URL("./wrenchio-wordmark-path.txt", import.meta.url), "utf8").trim();

// Tile plus wordmark on the 1957 x 512 lockup grid.
const lockupArt = (blue) =>
  `${art}<defs>` +
  `<linearGradient id="word" gradientUnits="userSpaceOnUse" x1="572" y1="236" x2="1949" y2="276">` +
  `<stop offset="0" stop-color="${blue}"/><stop offset="1" stop-color="${WORD_ORANGE}"/>` +
  `</linearGradient></defs><path d="${WORDMARK}" fill="url(#word)"/>`;
const logo = (blue) =>
  `<svg ${XMLNS} viewBox="0 0 1957 512" role="img" aria-label="WrenchIO">${lockupArt(blue)}</svg>`;

// 1600 x 800 banner, the GitHub social preview: the generated scene shows on the right and a
// scrim in the page surface colour keeps the left clear for the lockup and the headline. The
// scene is .github/assets/wrenchio-banner-scene.webp, made with gpt-image-2 from the prompt beside
// it. It is 3:2, so a sixth of its height is cropped: mostly from the bottom, to keep the head.
// The typeface is the app's own, from node_modules, so the render needs no network.
const SURFACE = "#F5F7FB";
const scene = readFileSync(join(assetsDir, "wrenchio-banner-scene.webp")).toString("base64");
const outfit = readFileSync(
  join(root, "node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2"),
).toString("base64");
const banner = `<!doctype html><html><head><meta charset="utf-8">
<style>
  @font-face { font-family: "Outfit"; font-weight: 100 900; src: url(data:font/woff2;base64,${outfit}) format("woff2"); }
  html, body { margin: 0; }
  body { width: 1600px; height: 800px; position: relative; overflow: hidden; }
  img, svg { position: absolute; left: 0; top: 0; width: 1600px; height: 800px; }
  img { object-fit: cover; object-position: 50% 12%; }
</style></head><body>
<img src="data:image/webp;base64,${scene}" alt="">
<svg ${XMLNS} viewBox="0 0 1600 800" font-family="Outfit, sans-serif">
  <defs>
    <linearGradient id="scrim" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1600" y2="0">
      <stop offset="0.46" stop-color="${SURFACE}"/>
      <stop offset="0.62" stop-color="${SURFACE}" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="1600" height="800" fill="url(#scrim)"/>
  <g transform="translate(110 166) scale(0.31)">${lockupArt(WORD_BLUE)}</g>
  <rect x="110" y="372" width="96" height="6" rx="3" fill="${ORANGE}"/>
  <g font-size="56" font-weight="700" fill="${NAVY}">
    <text x="110" y="456">Maintenance</text>
    <text x="110" y="522">management on</text>
    <text x="110" y="588">your own servers.</text>
  </g>
  <g font-size="26" fill="#475569">
    <text x="110" y="664">Work orders, preventive maintenance,</text>
    <text x="110" y="700">assets, parts and requests. Open source.</text>
  </g>
</svg></body></html>`;

const written = (file) => console.log("  ✓", file);
const write = (file, text) => {
  writeFileSync(file, `${text}\n`);
  written(file);
};
write(join(assetsDir, "wrenchio-logo.svg"), logo(WORD_BLUE));
write(join(assetsDir, "wrenchio-logo-dark.svg"), logo(WORD_BLUE_DARK));

// The page a reverse proxy shows while the app is down: one file, nothing to fetch, no script.
const maintenance = `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>WrenchIO</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #fff; color: ${NAVY}; text-align: center; }
  main { max-width: 26rem; padding: 1.5rem; }
  svg { width: 72px; height: 72px; }
  h1 { font-size: 1.5rem; margin: 1rem 0; }
  p { margin: 0 0 0.75rem; color: #475569; }
  a { display: inline-block; margin-top: 0.75rem; padding: 0.7rem 1.25rem; border-radius: 8px; background: #1971c2; color: #fff; font-weight: 600; line-height: 1.4; text-decoration: none; }
  @media (prefers-color-scheme: dark) { body { background: #242424; color: #fff; } p { color: #c9c9c9; } }
</style>
</head>
<body>
<main>
<svg ${XMLNS} viewBox="0 0 512 512" aria-hidden="true">${art}</svg>
<h1>WrenchIO</h1>
<p lang="en-CA"><strong>Down for maintenance.</strong> We will be back shortly. Try again in a few minutes.</p>
<p lang="fr-CA"><strong>Maintenance en cours.</strong> Nous serons de retour sous peu. Réessayez dans quelques minutes.</p>
<p lang="es-419"><strong>En mantenimiento.</strong> Volveremos en breve. Vuelve a intentarlo en unos minutos.</p>
<a href="">Try again · Réessayer · Reintentar</a>
</main>
</body>
</html>`;
write(join(publicDir, "maintenance.html"), maintenance);

const browser = await chromium.launch();
try {
  const page = await browser.newPage();

  // The tile at `size` px. With no background the corners stay transparent. On navy the picture
  // is a full square, for platforms that cut their own shape; `scale` then keeps the drawing
  // inside the part they never cut.
  const icon = async (size, file, { background = "transparent", scale = 1 } = {}) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<style>html,body{margin:0;height:100%;background:${background}}body{display:grid;place-items:center}` +
        `svg{display:block;width:${size * scale}px;height:${size * scale}px}</style>${tile}`,
    );
    await page.screenshot({ path: file, omitBackground: background === "transparent" });
    written(file);
  };
  await icon(192, join(publicDir, "icon-192.png"));
  // Repo tools such as Orca only detect .png/.webp icons.
  await icon(192, join(publicDir, "favicon.png"));
  await icon(512, join(publicDir, "icon-512.png"));
  await icon(512, join(publicDir, "maskable-512.png"), { background: NAVY, scale: 0.8 });
  await icon(180, join(publicDir, "apple-touch-icon.png"), { background: NAVY });

  await page.setViewportSize({ width: 1600, height: 800 });
  await page.setContent(banner, { waitUntil: "load" });
  const loaded = await page.evaluate(async () => {
    await Promise.all([document.fonts.load("700 56px Outfit"), document.fonts.load("400 26px Outfit")]);
    return document.fonts.check("700 56px Outfit") && document.fonts.check("400 26px Outfit");
  });
  if (!loaded) {
    throw new Error("Outfit did not load; the banner text would use a fallback face.");
  }
  const bannerFile = join(assetsDir, "wrenchio-banner.jpg");
  await page.screenshot({ path: bannerFile, type: "jpeg", quality: 90 });
  written(bannerFile);
} finally {
  await browser.close();
}
console.log("Brand assets regenerated.");
