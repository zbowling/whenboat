#!/usr/bin/env node
// Renders the WhenBoat icon and logo from the owner's mark
// (web/brand/whenboat-wake.svg) and copies the horn sound into every platform.
// Re-run after changing anything in web/brand/:
//
//   cd web && node brand/sync-assets.mjs
//
// Outputs are committed so contributors on one platform never need this tool.

import { Resvg } from "@resvg/resvg-js";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const brand = dirname(fileURLToPath(import.meta.url));
const root = join(brand, "..", "..");

const PAPER = "#F4EFE4";
const INK = "#13223A";
const ACCENT = "#B33A26";
const NIGHT = "#0D1522";
const LAMP = "#F07A5F";
const IVORY = "#EFE8D8";

// ---- The mark (owner-supplied, 100×100 design grid) ----------------------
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
// Inline-friendly mark: boat in currentColor, dash in the accent variable.
const markSVG = (extra) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 30 100 50" ${extra}><path fill="currentColor" fill-rule="evenodd" d="${BOAT}"/><path fill="currentColor" d="${FUNNEL}"/><path fill="var(--accent, ${ACCENT})" d="${DASH}"/></svg>\n`;
write(join(brand, "mark.svg"), markSVG('role="img" aria-label="WhenBoat"'));
write(join(pub, "mark.svg"), markSVG('aria-hidden="true"'));

// ---- Swift: the mark as path data for the WhenBoatUI `WhenBoatMark` shape ----
write(
  join(root, "apple", "WhenBoatKit", "Sources", "WhenBoatUI", "MarkPaths.swift"),
  `// swift-format-ignore-file
// Generated by web/brand/sync-assets.mjs from web/brand/whenboat-wake.svg. Do not edit by hand.
enum MarkPaths {
    /// Hull and cabin; window cut-outs use the even-odd rule.
    static let boat = "${BOAT}"
    static let funnel = "${FUNNEL}"
    /// The speed dash carries the accent color.
    static let dash = "${DASH}"
}
`,
);

// ---- Sounds ----
const horn = join(brand, "horn");
const copy = (from, to) => {
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
};
copy(join(horn, "horn.caf"), join(root, "apple", "WhenBoat", "Resources", "horn.caf"));
copy(join(horn, "horn.wav"), join(res, "raw", "whenboat_horn.wav"));
copy(join(horn, "horn.m4a"), join(pub, "sounds", "horn.m4a"));
copy(join(horn, "horn.wav"), join(pub, "sounds", "horn.wav"));

console.log("icons, mark and sounds synced to apple/, android/, web/public/ from web/brand/whenboat-wake.svg");
