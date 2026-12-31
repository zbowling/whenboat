#!/usr/bin/env node
// Renders the WhenBoat icon and logo from the WhenBoat mark
// (web/brand/whenboat-wake.svg), the Woodstock by WhenBoat icons from
// web/brand/woodstock-harbor.svg, and copies the horn sound into every platform.
// Re-run after changing anything in web/brand/:
//
//   cd web && node brand/sync-assets.mjs
//
// Outputs are committed so contributors on one platform never need this tool.

import { Resvg } from "@resvg/resvg-js";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inFloats } from "./bay/floats.mjs";
import { nextIndex, packedFiles, writePack } from "./bay/pack.mjs";

const brand = dirname(fileURLToPath(import.meta.url));
const root = join(brand, "..", "..");

const PAPER = "#F4EFE4";
const INK = "#13223A";
const ACCENT = "#B33A26";
const NIGHT = "#0D1522";
const LAMP = "#F07A5F";
const IVORY = "#EFE8D8";

// ---- The mark (supplied, 100×100 design grid) ----------------------
// Parsed from whenboat-wake.svg so the source file stays the single truth.
const source = readFileSync(join(brand, "whenboat-wake.svg"), "utf8");
const paths = [...source.matchAll(/<path([^>]*)\sd="([^"]+)"/g)].map((m) => ({ attrs: m[1], d: m[2] }));
if (paths.length < 2) throw new Error("whenboat-wake.svg: expected the boat path and the funnel/dash path");
/** Hull + cabin with window cut-outs (evenodd) and the wake swoosh carved into it. */
const BOAT = paths[0].d;
// The second path holds two subpaths: the funnel and the speed dash. Split them
// so the dash can carry the accent.
const [FUNNEL, DASH] = paths[1].d.split(/(?=M)/).map((s) => s.trim());
// Visual bounds of the mark in its grid (measured): x 5…92, y 32…77.
const CX = 48.5;
const CY = 54.5;

/** The mark's paths in a 100-unit grid, centered on (50, 50) and scaled. */
function markGroup({ boat, dash, scale = 1 }) {
  const tx = 50 - CX * scale;
  const ty = 50 - CY * scale;
  return `<g transform="translate(${tx} ${ty}) scale(${scale})">
    <path fill="${boat}" fill-rule="evenodd" d="${BOAT}"/>
    <path fill="${boat}" d="${FUNNEL}"/>
    <path fill="${dash}" d="${DASH}"/>
  </g>`;
}

/** 1024² app icon (100-unit grid scaled up). */
function iconSVG({ bg, boat, dash, scale = 0.92, transparent = false }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  ${transparent ? "" : `<rect width="100" height="100" fill="${bg}"/>`}
  ${markGroup({ boat, dash, scale })}
</svg>`;
}

function png(svg, size) {
  return new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng();
}

/** An ICO file holding these PNG images (each at most 256 px square). */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach((img, i) => {
    const size = img.readUInt32BE(16); // the PNG's IHDR width
    const at = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, at);
    head.writeUInt8(size >= 256 ? 0 : size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(img.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += img.length;
  });
  return Buffer.concat([head, ...images]);
}

function write(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

const light = iconSVG({ bg: PAPER, boat: INK, dash: ACCENT });
const dark = iconSVG({ bg: NIGHT, boat: IVORY, dash: LAMP, transparent: true });
const tinted = iconSVG({ bg: "#000", boat: "#FFFFFF", dash: "#FFFFFF", transparent: true });

// Masters (store listings, docs).
write(join(brand, "icons", "icon.svg"), light);
write(join(brand, "icons", "icon-1024.png"), png(light, 1024));

// ---- Apple: iOS/iPadOS single-size (light, dark, tinted) + macOS sizes ----
const appleIcons = join(root, "apple", "WhenBoat", "Resources", "Assets.xcassets", "AppIcon.appiconset");
write(join(appleIcons, "icon-ios-1024.png"), png(light, 1024));
write(join(appleIcons, "icon-ios-1024-dark.png"), png(dark, 1024));
write(join(appleIcons, "icon-ios-1024-tinted.png"), png(tinted, 1024));
const macImages = [];
for (const pt of [16, 32, 128, 256, 512]) {
  for (const scale of [1, 2]) {
    const px = pt * scale;
    const name = `icon-mac-${pt}@${scale}x.png`;
    // macOS icons sit on the standard rounded-square plate with a margin.
    const mac = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="9.8" y="9.8" width="80.4" height="80.4" rx="18" fill="${PAPER}"/>${markGroup({ boat: INK, dash: ACCENT, scale: 0.8 })}</svg>`;
    write(join(appleIcons, name), png(mac, px));
    macImages.push({ idiom: "mac", scale: `${scale}x`, size: `${pt}x${pt}`, filename: name });
  }
}
write(
  join(appleIcons, "Contents.json"),
  JSON.stringify(
    {
      images: [
        { idiom: "universal", platform: "ios", size: "1024x1024", filename: "icon-ios-1024.png" },
        { idiom: "universal", platform: "ios", size: "1024x1024", filename: "icon-ios-1024-dark.png", appearances: [{ appearance: "luminosity", value: "dark" }] },
        { idiom: "universal", platform: "ios", size: "1024x1024", filename: "icon-ios-1024-tinted.png", appearances: [{ appearance: "luminosity", value: "tinted" }] },
        ...macImages,
      ],
      info: { author: "xcode", version: 1 },
    },
    null,
    2,
  ) + "\n",
);
// The watch masks to a circle: shrink so the dash and bow clear the edge.
const watchIcons = join(root, "apple", "WhenBoatWatch", "Assets.xcassets", "AppIcon.appiconset");
write(join(watchIcons, "icon-watch-1024.png"), png(iconSVG({ bg: PAPER, boat: INK, dash: ACCENT, scale: 0.84 }), 1024));
write(
  join(watchIcons, "Contents.json"),
  JSON.stringify({ images: [{ idiom: "universal", platform: "watchos", size: "1024x1024", filename: "icon-watch-1024.png" }], info: { author: "xcode", version: 1 } }, null, 2) + "\n",
);
for (const catalog of [join(root, "apple", "WhenBoat", "Resources", "Assets.xcassets"), join(root, "apple", "WhenBoatWatch", "Assets.xcassets")]) {
  write(join(catalog, "Contents.json"), JSON.stringify({ info: { author: "xcode", version: 1 } }, null, 2) + "\n");
}
// In-app mark as a template image (tinted by SwiftUI foregroundStyle).
const markSet = join(root, "apple", "WhenBoat", "Resources", "Assets.xcassets", "Mark.imageset");
write(join(markSet, "mark.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 30 100 50"><path fill-rule="evenodd" d="${BOAT}"/><path d="${FUNNEL}"/><path d="${DASH}"/></svg>\n`);
write(
  join(markSet, "Contents.json"),
  JSON.stringify({ images: [{ idiom: "universal", filename: "mark.svg" }], info: { author: "xcode", version: 1 }, properties: { "preserves-vector-representation": true, "template-rendering-intent": "template" } }, null, 2) + "\n",
);

// ---- Android: adaptive icon (foreground vector, background color, monochrome) ----
const res = join(root, "android", "app", "src", "main", "res");
// 108 dp canvas; keep the mark inside the 72 dp area that survives every mask.
const AS = 0.72;
const vectorGroup = (fill, dash) => `    <group android:translateX="${(54 - CX * AS).toFixed(2)}" android:translateY="${(54 - CY * AS).toFixed(2)}" android:scaleX="${AS}" android:scaleY="${AS}">
        <path android:fillColor="${fill}" android:fillType="evenOdd" android:pathData="${BOAT}" />
        <path android:fillColor="${fill}" android:pathData="${FUNNEL}" />
        <path android:fillColor="${dash}" android:pathData="${DASH}" />
    </group>`;
const vector = (body) => `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by web/brand/sync-assets.mjs from web/brand/whenboat-wake.svg. Do not edit by hand. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp"
    android:viewportWidth="108" android:viewportHeight="108">
${body}
</vector>
`;
write(join(res, "drawable", "ic_launcher_foreground.xml"), vector(vectorGroup(INK, ACCENT)));
write(join(res, "drawable", "ic_launcher_monochrome.xml"), vector(vectorGroup("#FF000000", "#FF000000")));
write(
  join(res, "drawable", "ic_launcher_background.xml"),
  `<?xml version="1.0" encoding="utf-8"?>\n<!-- Generated by web/brand/sync-assets.mjs. -->\n<shape xmlns:android="http://schemas.android.com/apk/res/android"><solid android:color="${PAPER}" /></shape>\n`,
);
const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by web/brand/sync-assets.mjs. -->
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
`;
write(join(res, "mipmap-anydpi-v26", "ic_launcher.xml"), adaptive);
write(join(res, "mipmap-anydpi-v26", "ic_launcher_round.xml"), adaptive);
write(join(root, "android", "store", "play-icon-512.png"), png(light, 512));
// Status-bar icon: white silhouette on a tight crop.
write(
  join(res, "drawable", "ic_stat_whenboat.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by web/brand/sync-assets.mjs. Status-bar icon: silhouette only. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp" android:height="24dp" android:viewportWidth="100" android:viewportHeight="100">
    <group android:translateX="${(50 - CX * 1.08).toFixed(2)}" android:translateY="${(50 - CY * 1.08).toFixed(2)}" android:scaleX="1.08" android:scaleY="1.08">
        <path android:fillColor="#FFFFFFFF" android:fillType="evenOdd" android:pathData="${BOAT}" />
        <path android:fillColor="#FFFFFFFF" android:pathData="${FUNNEL}" />
        <path android:fillColor="#FFFFFFFF" android:pathData="${DASH}" />
    </group>
</vector>
`,
);
// In-app mark for Compose (tinted at runtime).
write(
  join(res, "drawable", "whenboat_mark.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by web/brand/sync-assets.mjs. In-app logo mark; tint at use site. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="60dp" android:height="30dp" android:viewportWidth="100" android:viewportHeight="50">
    <group android:translateY="-30">
        <path android:fillColor="#FF13223A" android:fillType="evenOdd" android:pathData="${BOAT}" />
        <path android:fillColor="#FF13223A" android:pathData="${FUNNEL}" />
        <path android:fillColor="#FFB33A26" android:pathData="${DASH}" />
    </group>
</vector>
`,
);

// ---- Web ----
const pub = join(root, "web", "public");
write(
  join(pub, "favicon.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>.b{fill:${INK}}.d{fill:${ACCENT}}.p{fill:${PAPER}}@media (prefers-color-scheme:dark){.b{fill:${IVORY}}.d{fill:${LAMP}}.p{fill:${NIGHT}}}</style><rect class="p" width="100" height="100" rx="22"/><g transform="translate(${50 - CX * 1.05} ${50 - CY * 1.05}) scale(1.05)"><path class="b" fill-rule="evenodd" d="${BOAT}"/><path class="b" d="${FUNNEL}"/><path class="d" d="${DASH}"/></g></svg>\n`,
);
write(join(pub, "apple-touch-icon.png"), png(light, 180));
write(join(pub, "icon-192.png"), png(light, 192));
write(join(pub, "icon-512.png"), png(light, 512));
// Maskable: the launcher crops to its own shape, so the boat sits inside the
// central 80 % safe zone.
write(join(pub, "icon-maskable-512.png"), png(iconSVG({ bg: PAPER, boat: INK, dash: ACCENT, scale: 0.72 }), 512));
// favicon.ico for browsers and crawlers that ask for /favicon.ico: the
// favicon's plate and boat at 16, 32 and 48 px, PNG inside ICO.
const plate = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="${PAPER}"/>${markGroup({ boat: INK, dash: ACCENT, scale: 1.05 })}</svg>`;
write(join(pub, "favicon.ico"), ico([16, 32, 48].map((size) => png(plate, size))));
// The link preview card (og:image) for both sites: the boat on paper, 1200×630.
write(
  join(pub, "og-card.png"),
  png(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="${PAPER}"/><g transform="translate(300 15) scale(6)">${markGroup({ boat: INK, dash: ACCENT, scale: 1 })}</g></svg>`,
    1200,
  ),
);
// Inline-friendly mark: boat in currentColor, dash in the accent variable.
const markSVG = (extra) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 30 100 50" ${extra}><path fill="currentColor" fill-rule="evenodd" d="${BOAT}"/><path fill="currentColor" d="${FUNNEL}"/><path fill="var(--accent, ${ACCENT})" d="${DASH}"/></svg>\n`;
write(join(brand, "mark.svg"), markSVG('role="img" aria-label="WhenBoat"'));
write(join(pub, "mark.svg"), markSVG('aria-hidden="true"'));

// ---- Swift: the mark as path data for the WhenBoatUI `WhenBoatMark` shape ----
write(
  join(root, "apple", "WhenBoatKit", "Sources", "WhenBoatUI", "MarkPaths.swift"),
  `// swift-format-ignore-file
// The boat mark's outlines. Generated by web/brand/sync-assets.mjs from web/brand/whenboat-wake.svg: do not edit by hand.
// Looks: docs/design/tokens.md.
enum MarkPaths {
    /// Hull and cabin; window cut-outs use the even-odd rule.
    static let boat = "${BOAT}"
    static let funnel = "${FUNNEL}"
    /// The speed dash carries the accent color.
    static let dash = "${DASH}"
}
`,
);

// ---- Woodstock by WhenBoat: app icons (docs/design/woodstock.md#icon) ----
// Rendered from web/brand/woodstock-harbor.svg (study D "Harbor night"). These
// outputs are new paths only: nothing above reads the Woodstock source, so the
// WhenBoat outputs stay byte-identical. The Woodstock app reuses the WhenBoat
// mark (MarkPaths.swift, whenboat_mark.xml), status-bar icon and horn as they
// are, so none of those is copied again.
const woodstockSource = readFileSync(join(brand, "woodstock-harbor.svg"), "utf8");
/** The attributes of the element with this id in woodstock-harbor.svg. */
function woodstockPart(id) {
  const m = woodstockSource.match(new RegExp(`<\\w+\\s([^>]*\\bid="${id}"[^>]*?)\\/?>`));
  if (!m) throw new Error(`woodstock-harbor.svg: expected an element with id="${id}"`);
  return Object.fromEntries([...m[1].matchAll(/([\w:-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
}
const WS = {
  tile: woodstockPart("tile"),
  sea: woodstockPart("sea"),
  boat: woodstockPart("boat"),
  hull: woodstockPart("hull"),
  funnel: woodstockPart("funnel"),
  wake: woodstockPart("wake"),
};
// The Woodstock boat is the WhenBoat mark, never a redrawn copy.
for (const [part, d] of [
  ["hull", BOAT],
  ["funnel", FUNNEL],
  ["wake", DASH],
]) {
  if (WS[part].d !== d) throw new Error(`woodstock-harbor.svg: #${part} must be the WhenBoat mark from whenboat-wake.svg, verbatim`);
}
const wsPlace = WS.boat.transform.match(/^translate\(([-\d.]+)[\s,]+([-\d.]+)\)\s*scale\(([-\d.]+)\)$/);
if (!wsPlace) throw new Error('woodstock-harbor.svg: #boat needs transform="translate(x y) scale(s)"');
const [WS_TX, WS_TY, WS_SCALE] = wsPlace.slice(1).map(Number);
const WS_STROKE = Number(WS.sea["stroke-width"]);

/** The Woodstock icon in its 100-unit grid. `tile: null` leaves the background transparent. */
function woodstockSVG({ tile, sea, hull, funnel, wake }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  ${tile ? `<rect width="100" height="100" fill="${tile}"/>` : ""}
  <path fill="none" stroke="${sea}" stroke-width="${WS_STROKE}" stroke-linecap="round" d="${WS.sea.d}"/>
  <g transform="translate(${WS_TX} ${WS_TY}) scale(${WS_SCALE})">
    <path fill="${hull}" fill-rule="evenodd" d="${BOAT}"/>
    <path fill="${funnel}" d="${FUNNEL}"/>
    <path fill="${wake}" d="${DASH}"/>
  </g>
</svg>`;
}
const woodstock = woodstockSVG({ tile: WS.tile.fill, sea: WS.sea.stroke, hull: WS.hull.fill, funnel: WS.funnel.fill, wake: WS.wake.fill });
// Tinted (iOS 18+): grayscale on transparent; the system tints by luminance. The
// boat stays brightest, the sea quieter, as yellow and blue do in colour.
const WS_TINT_SEA = "#8C8C8C";
const woodstockTinted = woodstockSVG({ tile: null, sea: WS_TINT_SEA, hull: "#FFFFFF", funnel: "#FFFFFF", wake: WS_TINT_SEA });

// Master (store listings, docs).
write(join(brand, "icons", "woodstock-icon-1024.png"), png(woodstock, 1024));

// Apple: the Woodstock app target's own asset catalog, iPhone and iPad only (no
// Mac or watch in v1). Dark is the same navy tile, opaque on purpose: D is a
// dark-first design and the icon is identical on every wallpaper.
const woodstockCatalog = join(root, "apple", "Woodstock", "Resources", "Assets.xcassets");
const woodstockIcons = join(woodstockCatalog, "AppIcon.appiconset");
write(join(woodstockIcons, "icon-ios-1024.png"), png(woodstock, 1024));
write(join(woodstockIcons, "icon-ios-1024-dark.png"), png(woodstock, 1024));
write(join(woodstockIcons, "icon-ios-1024-tinted.png"), png(woodstockTinted, 1024));
write(
  join(woodstockIcons, "Contents.json"),
  JSON.stringify(
    {
      images: [
        { idiom: "universal", platform: "ios", size: "1024x1024", filename: "icon-ios-1024.png" },
        { idiom: "universal", platform: "ios", size: "1024x1024", filename: "icon-ios-1024-dark.png", appearances: [{ appearance: "luminosity", value: "dark" }] },
        { idiom: "universal", platform: "ios", size: "1024x1024", filename: "icon-ios-1024-tinted.png", appearances: [{ appearance: "luminosity", value: "tinted" }] },
      ],
      info: { author: "xcode", version: 1 },
    },
    null,
    2,
  ) + "\n",
);
write(join(woodstockCatalog, "Contents.json"), JSON.stringify({ info: { author: "xcode", version: 1 } }, null, 2) + "\n");

// Android: the `woodstock` product flavor's resources. Same resource names as
// src/main, so the flavor overrides the WhenBoat icon and the manifest's
// @mipmap/ic_launcher needs no change. 108 dp canvas: the 100-unit tile maps
// onto the 72 dp a mask shows (as the iOS tile does), and the wave runs past
// the canvas on both sides.
const woodstockRes = join(root, "android", "app", "src", "woodstock", "res");
const WS_AS = 0.72;
const argb = (hex) => `#FF${hex.replace("#", "").toUpperCase()}`;
const woodstockVector = ({ sea, hull, funnel, wake }) => `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by web/brand/sync-assets.mjs from web/brand/woodstock-harbor.svg. Do not edit by hand. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp"
    android:viewportWidth="108" android:viewportHeight="108">
    <group android:translateX="18" android:translateY="18" android:scaleX="${WS_AS}" android:scaleY="${WS_AS}">
        <path android:strokeColor="${sea}" android:strokeWidth="${WS_STROKE}" android:strokeLineCap="round" android:pathData="${WS.sea.d}" />
        <group android:translateX="${WS_TX}" android:translateY="${WS_TY}" android:scaleX="${WS_SCALE}" android:scaleY="${WS_SCALE}">
            <path android:fillColor="${hull}" android:fillType="evenOdd" android:pathData="${BOAT}" />
            <path android:fillColor="${funnel}" android:pathData="${FUNNEL}" />
            <path android:fillColor="${wake}" android:pathData="${DASH}" />
        </group>
    </group>
</vector>
`;
write(
  join(woodstockRes, "drawable", "ic_launcher_foreground.xml"),
  woodstockVector({ sea: argb(WS.sea.stroke), hull: argb(WS.hull.fill), funnel: argb(WS.funnel.fill), wake: argb(WS.wake.fill) }),
);
// Themed icon (Android 13+): the system reads only the alpha, so boat and wave in one colour.
write(join(woodstockRes, "drawable", "ic_launcher_monochrome.xml"), woodstockVector({ sea: "#FF000000", hull: "#FF000000", funnel: "#FF000000", wake: "#FF000000" }));
write(
  join(woodstockRes, "drawable", "ic_launcher_background.xml"),
  `<?xml version="1.0" encoding="utf-8"?>\n<!-- Generated by web/brand/sync-assets.mjs from web/brand/woodstock-harbor.svg. -->\n<shape xmlns:android="http://schemas.android.com/apk/res/android"><solid android:color="${WS.tile.fill}" /></shape>\n`,
);
write(join(woodstockRes, "mipmap-anydpi-v26", "ic_launcher.xml"), adaptive.replace("sync-assets.mjs.", "sync-assets.mjs (Woodstock flavor)."));
write(join(woodstockRes, "mipmap-anydpi-v26", "ic_launcher_round.xml"), adaptive.replace("sync-assets.mjs.", "sync-assets.mjs (Woodstock flavor)."));
write(join(root, "android", "store", "woodstock", "play-icon-512.png"), png(woodstock, 512));

// ---- Mac DMG window background (docs/release/mac-direct.md) ----
// 600×400 points, the window mac-direct.sh opens: the app at (165, 190), the
// Applications link at (435, 190), 128-point icons. Calm v3 sky colors, no
// words (the drag arrow reads in every language). @2x for Retina; the
// release script joins the two into one TIFF.
const SKY = { bg: "#FFFFFF", panel: "#F3F8FE", tint: "#E4EEFC", blue: "#1B6CD8" };
const dmgSVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${SKY.tint}"/>
      <stop offset="0.62" stop-color="${SKY.bg}"/>
    </linearGradient>
  </defs>
  <rect width="600" height="400" fill="url(#sky)"/>
  <path d="M0 338 C 90 322 170 350 270 338 S 450 322 600 336 V400 H0Z" fill="${SKY.panel}"/>
  <path d="M0 360 C 110 348 200 372 310 360 S 480 348 600 358 V400 H0Z" fill="${SKY.tint}" opacity="0.7"/>
  <g fill="none" stroke="${SKY.blue}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.55">
    <path d="M252 182 C 285 164 318 164 350 182"/>
    <path d="M336 170 L 351 183 L 333 189"/>
  </g>
</svg>`;
const dmgDir = join(root, "apple", "WhenBoatDirect", "dmg");
write(join(dmgDir, "background.png"), png(dmgSVG, 600));
write(join(dmgDir, "background@2x.png"), png(dmgSVG, 1200));

// ---- Sounds ----
const horn = join(brand, "horn");
const copy = (from, to) => {
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
};
copy(join(horn, "horn.caf"), join(root, "apple", "WhenBoat", "Resources", "horn.caf"));
// The watch plays it at its countdown's leave-by while the app is on screen.
copy(join(horn, "horn.caf"), join(root, "apple", "WhenBoatWatch", "Resources", "horn.caf"));
copy(join(horn, "horn.wav"), join(res, "raw", "whenboat_horn.wav"));
copy(join(horn, "horn.m4a"), join(pub, "sounds", "horn.m4a"));
copy(join(horn, "horn.wav"), join(pub, "sounds", "horn.wav"));
// The tap splash (motion spec §17.1): original, synthesized by brand/splash/synth.py.
copy(join(brand, "splash", "splash.caf"), join(root, "apple", "WhenBoat", "Resources", "splash.caf"));
copy(join(brand, "splash", "splash.wav"), join(res, "raw", "whenboat_splash.wav"));

console.log("icons, mark and sounds synced to apple/, android/, web/public/ from web/brand/whenboat-wake.svg");
console.log("Mac DMG background rendered to apple/WhenBoatDirect/dmg/");
console.log("Woodstock icons synced to apple/Woodstock/, android/app/src/woodstock/, android/store/woodstock/ from web/brand/woodstock-harbor.svg");

// A changed pack with an old revision stops here, while the apps' models are still whole.
nextIndex();

// The web board, the iPhone, iPad and Android apps and Quest use the same Blender exports.
const fleet = ["breeze", "delnorte", "dorado", "ferry", "gemini", "hydrus", "intintoli", "karl", "mendocino", "napa", "peralta", "pyxis", "spaulding", "woodstock"];
const androidModels = (flavor) => join(root, "android", "app", "src", flavor, "assets", "bay");
// Bundled for Quest only: the phone and tablet apps draw no dot.
copy(join(brand, "bay", "dot.glb"), join(androidModels("questDebug"), "dot.glb"));
const bundles = [androidModels("phone"), join(root, "apple", "WhenBoat", "Resources", "Bay")];
for (const to of bundles) rmSync(to, { recursive: true, force: true });
for (const from of packedFiles()) for (const to of bundles) copy(from, join(to, basename(from)));
// Quest draws the land as it was modelled.
for (const file of ["bay.glb", ...packedFiles().map((f) => basename(f)).filter((f) => f.endsWith(".glb"))])
  writeFileSync(join(androidModels("questDebug"), file), inFloats(readFileSync(join(brand, "bay", file))));
// The water's wave tile, which the pack leaves out.
for (const to of bundles) copy(join(brand, "bay", "waves.bin"), join(to, "waves.bin"));
// The ferry lots and their cars (docs/design/studies/bay/lots.md), which every platform puts together as it draws.
for (const file of ["lots.json", "cars.json"]) for (const to of bundles) copy(join(brand, "bay", file), join(to, file));
// The index the apps read them by, from bay/tables.json.
writePack();

// The lists size the transparent portraits in layout.
for (const hull of fleet) {
  const master = join(brand, "fleet", hull + ".png");
  const filename = "fleet_" + hull + ".png";
  copy(master, join(pub, "fleet", filename));
  copy(master, join(res, "drawable-nodpi", filename));
  // Woodstock's Live boats lists any boat on its route, so its catalog has them all too.
  for (const assets of [dirname(appleIcons), woodstockCatalog]) {
    const catalog = join(assets, "fleet_" + hull + ".imageset");
    copy(master, join(catalog, filename));
    const images = [{ idiom: "universal", filename }];
    write(join(catalog, "Contents.json"), JSON.stringify({ images, info: { version: 1, author: "xcode" } }, null, 2) + "\n");
  }
}
