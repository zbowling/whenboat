# Store listings for 1.1, in every language

> **Draft, 2026-12-08. Nothing here has been sent to App Store Connect or
> Play Console.** The owner approves the English and applies it (or asks an
> agent to, with an explicit go-ahead for each store write). Every
> non-English file is a **machine translation** and needs a native speaker's
> pass before it's final: see [Native review](#native-review).

The listing text for version 1.1 of **WhenBoat** (iPhone, iPad, Apple Watch
and Mac) and **Woodstock by WhenBoat** (iPhone, iPad) on the App Store, and
of both apps on Google Play. 1.1 adds:

- the apps in Español, 繁體中文, 简体中文, Tagalog and Tiếng Việt, with a
  language setting ([../../localization.md](../../localization.md));
- **Getting there on the main screen**: a row of icons under the route
  (Walk, Bike, Drive, Bus or another way), shown while location is in use
  ([../../design/mode-picker.md](../../design/mode-picker.md)), and
  remembered for each departure terminal (drive to the boat on one side,
  walk on the other; Woodstock: for each dock). The copy lists those four
  in every language and never `Walk or drive` (removed in 1.1, on `main`
  since 2026-12-08; the check rejects it and its translations). The
  per-terminal sentence is in each WhenBoat and Woodstock description's
  Getting there bullet and in What's New and the Play release notes; the
  Mac copy has no Getting there (no location on the Mac);
- with location on, the trip the app opens on no longer heads back toward
  where you are (rule 5 of the trip engine: an automatic trip never heads
  towards where the rider plainly is, read from a fix on land at walking
  pace or slower);
- the Angel Island Tiburon Ferry and Treasure Island Ferry timetables, on
  `main` since 2026-12-08: every WhenBoat description's "Which ferries"
  names them after Golden Gate Ferry, in the lines the
  [store worksheet](../store-worksheet.md#rules-this-copy-follows) gives,
  and the not-affiliated line names all four operators (Woodstock's copy
  names San Francisco Bay Ferry only, the shuttle's operator);
- smaller fixes.

**On `main` and in 1.1 (2026-12-08):** the Getting there row (Apple,
Android, the web board), its four ways with `Walk or drive` gone, the way
remembered per departure terminal, and the open-where-you-are fix (rule 5)
are all on `main`. The row and rule 5 are in Apple 1.1.0 build 5 and
Android versionCode 5; the four ways and the per-terminal memory landed
after those builds, so the build that ships 1.1 must include them (check
the copy against it before applying).
The What's New and release-notes line says only what rule 5 does: the app
"no longer opens on a trip heading back toward where you are". It doesn't
promise the app opens on the terminal you're at (an earlier draft's "never
on a trip back to it" read as that, and the first fix can still be
pending). Check the copy against the build before applying. The rest
describes build 4 plus the translations, and says bike estimates (build 4
has them; the 1.0 copy said "walk or drive").

## Files

```
store-listing/
  apple/whenboat/<locale>.json    App Store: app info + iOS and macOS version text
  apple/woodstock/<locale>.json   App Store: app info + iOS version text
  play/whenboat/<locale>.json     Google Play: main store listing + release notes
  play/woodstock/<locale>.json
```

An Apple file:

```json
{
  "store": "app-store", "app": "whenboat", "locale": "es-MX", "version": "1.1",
  "review": { "status": "machine-translated", "nativeReview": "pending", "note": "..." },
  "appInfo": { "name": "WhenBoat", "subtitle": "...", "privacyPolicyUrl": "https://whenboat.com/privacy" },
  "versions": {
    "ios":   { "promotionalText": "...", "description": "...", "keywords": "...", "whatsNew": "...", "supportUrl": "https://whenboat.com/support" },
    "macos": { "...": "the same fields; the Mac copy leaves out location, the Live Activity and On my way" }
  }
}
```

`appInfo` is the app record's localization (shared by the iOS and macOS
versions); `versions.<platform>` is that platform's App Store version
localization. Woodstock has `ios` only.

A Play file: `listing.title`, `listing.shortDescription`,
`listing.fullDescription` and `releaseNotes`, with the same `store`, `app`,
`locale`, `version` and `review`.

Privacy policy and support stay on the English pages for every locale (the
legal and support pages aren't translated; the translated site says the
English text governs).

## Locales

| Language | App Store Connect | Google Play | Notes |
|---|---|---|---|
| English | `en-US` | `en-US` | The source. Owner approves. |
| Spanish, Latin American | `es-MX` | `es-419` | Same text; informal `tú`, the app's own Spanish. |
| Spanish, Spain | `es-ES` | `es-ES` | The same, with Spain's words in free text (`coche`, `aparcamiento`, `la cola para embarcar`, `Ajustes rápidos`, `el Mac`). Quoted app words stay as the app shows them (the app has one Spanish: `En auto`). |
| Chinese, Traditional | `zh-Hant` | `zh-TW` | |
| Chinese, Simplified | `zh-Hans` | `zh-CN` | |
| Vietnamese | `vi` | `vi` | |
| Tagalog / Filipino | **none** | `fil` | App Store Connect has no Filipino or Tagalog localization (Apple's [App Store localizations](https://developer.apple.com/help/app-store-connect/reference/app-store-localizations/) list, checked 2026-12-08), so there's no Apple file. The app itself is in Tagalog; on the App Store those riders see the English listing. |

Where they show (Apple's table, checked 2026-12-08): the **United States**
storefront shows English (US) and also Spanish (Mexico), Chinese
(Simplified), Chinese (Traditional) and Vietnamese, among others, so
`es-MX`, `zh-Hans`, `zh-Hant` and `vi` reach Bay Area riders. `es-ES` isn't
one of the US storefront's languages: it matters only where the app is
offered in a storefront that uses it (Spain, for example). Its keywords are
indexed only there. Play shows a translation by the device language in any
country the app is in (production is United States only).

## Limits and the check

| Store | Field | Limit |
|---|---|---|
| App Store | name, subtitle | 30 characters each |
| | promotional text | 170 |
| | description | 4000 |
| | keywords | **100 bytes** (UTF-8), comma-separated, no spaces after commas |
| | What's New | 4000 |
| Google Play | title | 30 |
| | short description | 80 |
| | full description | 4000 |
| | release notes | 500 per language |

```bash
node .agents/skills/whenboat-release/scripts/listing-check.mjs          # every file; exits 1 on any problem
node .agents/skills/whenboat-release/scripts/listing-check.mjs --play-notes whenboat   # Play release notes, tagged
```

The check counts characters as Unicode code points (`“`, `–`, `•`, `⌘` and
each CJK character are one) and Apple keywords in UTF-8 bytes, where a CJK
character costs 3 and a Vietnamese letter with marks 2 or 3. It also fails
on a missing locale or field, a name other than `WhenBoat` or `Woodstock by
WhenBoat`, `<` or `>`, spaces around keyword commas, a repeated keyword, or
a keyword with the app's name. And on the words, in every language: a
WhenBoat description (iOS, macOS, Play) that doesn't name all four
operators twice (Which ferries and the not-affiliated line), a Woodstock
field that names any operator but San Francisco Bay Ferry (or a Woodstock
description without it), `Walk or drive` or a translation of it
anywhere, and **a terminal the app doesn't have**: only terminals in the
bundled timetable's catalog (`apple/WhenBoat/Resources/Timetable`, the
same file as Android's) may be named. The check reads that catalog and the
region's curated list (`web/src/data/sfbay-terminals.json`) and fails on
any curated terminal the bundle lacks (Pier 41 and Pier 48: no boat calls
there), a few other bay landings it names by hand, any `Pier <n>`, and any
`<name> Ferry Terminal` or `Ferry Landing` not in the bundle. Play's
WhenBoat copy named Pier 41 until 2026-12-09; every listing now names the
Apple copy's terminals (the San Francisco Ferry Building, Main Street and
Seaplane Lagoon in Alameda, …). Run it after every edit. All files passed
on 2026-12-09; the tightest are the Spanish iOS descriptions (3999 and
3996/4000), the Filipino Play description (3993/4000) and the English iOS
one (3986/4000), so a reviewer who lengthens one has to cut elsewhere.
(Making room cut a few clauses from those files only: who picks you up,
the alarm, bad weather, the pace choices spelled out, the estimate's list
of ways; in Filipino the Quick Settings tile's `isang swipe lang`, so the
trips keep `sa phone mo`, the on-device qualifier, and in Vietnamese Play
the alarm again.)

## Rules the copy follows

The [store worksheet](../store-worksheet.md#rules-this-copy-follows) rules,
plus, for translations:

- **Never translated**: WhenBoat, Woodstock by WhenBoat, Woodstock;
  operator names (San Francisco Bay Ferry, Golden Gate Ferry, Angel
  Island Tiburon Ferry, Treasure Island Ferry); route,
  terminal, dock and place names as the timetable has them (San Francisco
  Ferry Building, Alameda Landing, Jack London Square, Oakland–Alameda
  Water Shuttle). The Chinese copy keeps them in Latin letters, as the app
  does (`往 Oakland`).
- **App words are the app's.** Answers come from the engine catalog
  (`service/fixtures/strings/<lang>.json`: `Sal en 12 min`, `時刻表已過期`,
  `Lịch phà đã hết hạn`, `Luma na ang iskedyul`), buttons and settings
  from each platform's strings (`apple/**/Localizable.xcstrings`,
  `android/app/src/*/res/values-*/strings.xml`). Where Apple and Android
  differ, each store quotes its own (Vietnamese `Đang đến` on Apple, `Tôi
  đang đến` on Android; `Về Oakland` and `Hướng Oakland`). Glossary:
  [../../localization.md](../../localization.md#glossary-use-these-words-on-every-surface).
- **Only what the app does** ([../../state.md](../../state.md)): timetable
  times only, no live boat positions, delays or cancellations; the
  not-affiliated, not-endorsed line in every language; no price words; no
  Android or web board in the App Store copy.
- **Siri.** The Siri example phrase is quoted only in languages Siri
  speaks (English, Spanish, Chinese). The Vietnamese copy says "Siri và
  Phím tắt" without a phrase.
- **Keywords** are written for how riders in that language search, not
  translated from English: local words for boat, ferry, schedule and
  commute, and place names. They don't repeat the app name or a word in
  the localized subtitle (Apple indexes those already). The Chinese
  keywords use the Chinese city names riders type (`舊金山`, `奧克蘭`,
  `阿拉米達`, `旧金山`, `奥克兰`, `阿拉米达`); the visible copy still keeps
  place names in English. **Owner decision:** the 1.1 brief suggested
  "Bay Ferry" as a keyword; the worksheet's rule is no operator names in
  keywords (another party's trademark), so none of these files has one.
  Add it only if the owner overrides that rule.
- `es-ES` free text uses Spain's vocabulary; quoted app words don't change.
- Spanish follows the first native speaker's review
  ([../../localization.md](../../localization.md)): the trip hint is
  `¿No es tu destino?` (the copy's `¿No es tu destino? Un toque lo
  cambia.`), an arrival is `llegada`, a sailing's label `inicio de viaje a
  las 5:20`, and a time takes its own article (`a la 1:00`, `a las 5:20`).
  The copy quotes no sailing label or arrival, so only the hint appears.

## Applying it

### App Store Connect (asc.mjs)

Store writes need the owner's explicit go-ahead
([../ship-a-build.md](../ship-a-build.md)). Do a dry run first:
`ASC_DRY_RUN=1` prints each write without sending it. These calls haven't
been run through `asc.mjs` yet (UNVERIFIED); the attribute names are App
Store Connect API's.

```bash
S=.agents/skills/whenboat-release/scripts
L=docs/release/store-listing
node $S/listing-check.mjs

# 1. The 1.1 versions (create 1.1 in App Store Connect first) and their locales
node $S/asc.mjs versions com.whenboat.app            # IOS and MAC_OS rows; com.whenboat.woodstock for Woodstock
node $S/asc.mjs localizations <versionId>            # id and locale of each existing localization

# 2a. A locale the version doesn't have yet: create it
body() { node -e 'const j=require(require("path").resolve(process.argv[1]));const v=j.versions[process.argv[2]];console.log(JSON.stringify({data:{type:"appStoreVersionLocalizations",attributes:{locale:j.locale,description:v.description,keywords:v.keywords,promotionalText:v.promotionalText,whatsNew:v.whatsNew,supportUrl:v.supportUrl},relationships:{appStoreVersion:{data:{type:"appStoreVersions",id:process.argv[3]}}}}}))' "$@"; }
ASC_DRY_RUN=1 node $S/asc.mjs POST /v1/appStoreVersionLocalizations "$(body $L/apple/whenboat/es-MX.json ios <versionId>)"

# 2b. A locale it has (en-US): update it
patch() { node -e 'const j=require(require("path").resolve(process.argv[1]));const v=j.versions[process.argv[2]];console.log(JSON.stringify({data:{type:"appStoreVersionLocalizations",id:process.argv[3],attributes:{description:v.description,keywords:v.keywords,promotionalText:v.promotionalText,whatsNew:v.whatsNew}}}))' "$@"; }
ASC_DRY_RUN=1 node $S/asc.mjs PATCH /v1/appStoreVersionLocalizations/<locId> "$(patch $L/apple/whenboat/en-US.json ios <locId>)"

# 3. Name and subtitle: the app info that's being edited, then its localizations
node $S/asc.mjs app com.whenboat.app                 # numeric app id
node $S/asc.mjs GET /v1/apps/<appId>/appInfos        # pick the one whose state is editable
node $S/asc.mjs GET /v1/appInfos/<appInfoId>/appInfoLocalizations
info() { node -e 'const j=require(require("path").resolve(process.argv[1]));console.log(JSON.stringify({data:{type:"appInfoLocalizations",attributes:{locale:j.locale,...j.appInfo},relationships:{appInfo:{data:{type:"appInfos",id:process.argv[2]}}}}}))' "$@"; }
ASC_DRY_RUN=1 node $S/asc.mjs POST /v1/appInfoLocalizations "$(info $L/apple/whenboat/es-MX.json <appInfoId>)"
```

Repeat 2 for `macos` against the MAC_OS version, and for Woodstock
(`apple/woodstock/*.json`, `ios`). Then drop `ASC_DRY_RUN=1` with the
owner's yes. Promotional text can change at any time without review; the
rest ships with the 1.1 version. Screenshots per locale are a separate
step (`asc.mjs screenshots <locId> ...`); until localized sets exist, a
locale falls back to the primary language's screenshots.

### Google Play Console

There's no Play API script in the repo. In Play Console, for each app:

1. **Store presence → Main store listing → Manage translations → Add
   your own translations** (under Grow users; the menu names may have
   moved): add `es-419`, `es-ES`,
   `zh-TW`, `zh-CN`, `vi` and `fil`, and paste each file's
   `listing.title`, `listing.shortDescription` and
   `listing.fullDescription`. Update `en-US` from its file too.
2. **The 1.1 release's notes**: paste the output of
   `node .agents/skills/whenboat-release/scripts/listing-check.mjs --play-notes whenboat`
   (or `woodstock`) into the release notes box. It prints each language
   between `<locale>` tags, the form Play Console takes.
3. Save; the listing changes go to review with the release (or alone, if
   sent from Publishing overview). Sending for review is the owner's step.

`android/store/listing.md` is the older English draft; these files
supersede it for 1.1.

## Native review

| Language | Files | Status |
|---|---|---|
| English | `en-US` | Source; owner to approve |
| Spanish (Latin America) | `es-MX`, `es-419` | Machine translation; native review pending |
| Spanish (Spain) | `es-ES` | Machine translation; native review pending |
| Chinese (Traditional) | `zh-Hant`, `zh-TW` | Machine translation; native review pending |
| Chinese (Simplified) | `zh-Hans`, `zh-CN` | Machine translation; native review pending |
| Vietnamese | `vi` | Machine translation; native review pending |
| Filipino / Tagalog | `fil` (Play only) | Machine translation; native review pending |

A reviewer edits the JSON, runs the check, and sets the file's
`review.status` to `native-reviewed` with `review.nativeReview` set to the
date (no names or contact details in the repo). Update this table at the
same time.
