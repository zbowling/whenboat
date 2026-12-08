# Trademarks and brand assets

The source code in this repository is licensed under the
[Apache License 2.0](LICENSE). That license does not grant rights to the
WhenBoat names or brand artwork (Apache-2.0 §6), and this page makes the
carve-out explicit for the artwork's copyright too.

## What is reserved

All rights reserved:

- The names **WhenBoat** and **Woodstock by WhenBoat**.
- The WhenBoat mark and its variants: `web/brand/whenboat-wake.svg`,
  `web/brand/mark.svg`, `web/brand/woodstock-harbor.svg` and
  `web/brand/icons/*`.
- Every app icon and mark generated from them: `web/public/favicon.svg`,
  `web/public/mark.svg`, `web/public/icon-*.png`,
  `web/public/apple-touch-icon.png`;
  `apple/**/Assets.xcassets/AppIcon.appiconset/*` and
  `apple/**/Mark.imageset/*`; Android `ic_launcher*` (main and woodstock
  source sets), `whenboat_mark.xml` and `ic_stat_whenboat.xml`;
  `android/store/**/play-icon-512.png`;
  `docs/design/icon-1024.png`.

## What you can do

- Say that your project is based on or forked from WhenBoat, and link here.
- Use the name to refer to this project accurately, for example in a blog
  post, review or bug report.
- Build and run unmodified copies for yourself, including the icons, for
  development and testing.

## What forks must change before distributing

If you publish a build (an app store listing, a website, a download), it
must:

1. Use a different product name that won't be confused with WhenBoat.
2. Replace the icons and mark: edit `web/brand/*` and run `make assets`.
3. Replace the horn sound (`web/brand/horn/*`) with one you have the
   rights to and run `make assets`, which copies it into the apps and the
   web board (or remove it and those copies). It is under the Pixabay
   Content License and isn't licensed for your build ([NOTICE](NOTICE)).
4. Change the bundle and application ids (`apple/project.yml`,
   `android/app/build.gradle.kts`) and the domains it talks to.
5. Not suggest that it is endorsed by WhenBoat or by any ferry operator.

Questions: hello@whenboat.com.
