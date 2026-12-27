# Store listings, in every language

Every non-English file is a machine translation that needs a native
speaker's pass: see [Native review](#native-review). Each store write needs
the owner's go-ahead.

These files hold the listing text for **WhenBoat** (iPhone, iPad, Apple
Watch and Mac) and **Woodstock by WhenBoat** (iPhone, iPad): 1.3 on the App
Store, 1.2 on Google Play. Each file's `version` says which.

The App Store text names what 1.3 adds:

- **the 3D map**: dawn, daylight, dusk and night, and a map that follows
  the picked boat. The Mac copy says it needs Apple silicon;
- **Live boats** for Golden Gate Ferry as well as San Francisco Bay Ferry,
  and **sharing a boat** (Woodstock: the shuttle);
- **route alerts**, turned on per route;
- **suspended service**: the countdown stops and those boats are marked;
- **opt-in sharing**: crash reports, usage counts and, in WhenBoat with a
  location, a rough distance to the terminal. So the copy says "Nothing
  shared unless you choose to", and no longer "no analytics".

The Google Play text names what 1.2 adds:

- **Live boats**: where San Francisco Bay Ferry's boats are now, on a 3D map
  and in a list (Woodstock: the shuttle and its two docks). The copy says
  the positions never change a leave time, and that the app doesn't know
  about delays;
- **the headline**: `Leave here in 12 min`, in each language's own words;
- **the timetable as a table**, and a later ferry shown in the main panel;
- **On my way** under the countdown (WhenBoat on iPhone, iPad and Android);
- **Custom time** in place of a bus icon in the ways of getting there. The
  copy never says `Walk or drive`: the check rejects it in every language;
- **leave alerts** that ring 5 minutes before the leave time;
- the watch countdown, and Settings as a tab.

Every WhenBoat description's "Which ferries" names all four operators, and
so does the not-affiliated line. Woodstock's copy names San Francisco Bay
Ferry only, the shuttle's operator. The Mac copy has no Getting there and no
On my way, since the Mac has no location.

Check the copy against the build that ships before applying it.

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
  "store": "app-store", "app": "whenboat", "locale": "es-MX", "version": "1.3",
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
`<name> Ferry Terminal` or `Ferry Landing` not in the bundle.

Run the check after every edit. The tightest fields are the long
descriptions: WhenBoat's iOS description in English and Spanish
and its Play description in Spanish, Filipino and Vietnamese all sit
within about 40 characters of 4000, and the Spanish and Filipino
Play release notes within about 15 of 500. A reviewer who lengthens one of
those has to cut elsewhere.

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
  differ, each store quotes its own (Quiet is Vietnamese `Im lặng` on
  Apple and `Nhắc im lặng` on Android, Chinese `静音` and `静音提醒`).
  Glossary:
  [../../localization.md](../../localization.md#glossary-use-these-words-on-every-surface).
- **Only what the app does** ([../../state.md](../../state.md)): leave times
  from the timetable, Live boats for San Francisco Bay Ferry and Golden
  Gate Ferry only, no delays or cancellations; the
  not-affiliated, not-endorsed line in every language; no price words; no
  Android or web board in the App Store copy.
- **Siri.** The Siri example phrase is quoted only in languages Siri
  speaks (English, Spanish, Chinese). The Vietnamese copy says "Siri và
  Phím tắt" without a phrase.
- **Every operator.** Text about the ferries as a whole covers all four
  operators, by name where there's room. "SF ferries" is the short form;
  "the SF ferry" reads as San Francisco Bay Ferry alone. Live boats names
  the operators it shows: San Francisco Bay Ferry and, from 1.3, Golden
  Gate Ferry.
- **Search words.** Google Play has no keyword field, so its short
  description holds `when` and `boat` as separate words, for riders who
  type the app's name as two.
- **Keywords** are written for how riders in that language search, not
  translated from English: local words for boat, ferry, schedule and
  commute, and place names. They don't repeat the app name or a word in
  the localized subtitle (Apple indexes those already). The Chinese
  keywords use the Chinese city names riders type (`舊金山`, `奧克蘭`,
  `阿拉米達`, `旧金山`, `奥克兰`, `阿拉米达`); the visible copy keeps
  place names in English. No keyword names an operator, as the
  worksheet's rules say.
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
`ASC_DRY_RUN=1` prints each write without sending it. These calls have
not been made through `asc.mjs`; the attribute names are the App Store
Connect API's.

```bash
S=.agents/skills/whenboat-release/scripts
L=docs/release/store-listing
node $S/listing-check.mjs

# 1. The 1.3 versions (create 1.3.0 in App Store Connect first) and their locales
node $S/asc.mjs versions com.whenboat.app            # IOS and MAC_OS rows; com.whenboat.woodstock for Woodstock
node $S/asc.mjs localizations <versionId>            # id and locale of each existing localization

# 2a. A locale the version doesn't have: create it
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
rest ships with the version. Screenshots per locale are a separate
step (`asc.mjs screenshots <locId> ...`). A locale without its own set
shows the primary language's screenshots.

### Google Play Console

`play-upload.mjs` sends the release notes with a bundle. The listing text
goes in through Play Console, for each app:

1. **Store presence → Main store listing → Manage translations → Add
   your own translations** (under Grow users; the menu names may have
   moved): add `es-419`, `es-ES`,
   `zh-TW`, `zh-CN`, `vi` and `fil`, and paste each file's
   `listing.title`, `listing.shortDescription` and
   `listing.fullDescription`. Update `en-US` from its file too.
2. **The release's notes**: paste the output of
   `node .agents/skills/whenboat-release/scripts/listing-check.mjs --play-notes whenboat`
   (or `woodstock`) into the release notes box. It prints each language
   between `<locale>` tags, the form Play Console takes.
3. Save; the listing changes go to review with the release (or alone, if
   sent from Publishing overview). Sending for review is the owner's step.

`android/store/listing.md` is the older English draft; these files
supersede it.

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
