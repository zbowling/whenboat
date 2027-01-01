# Localization

> The whole app and the marketing site, in Chinese, Spanish, Tagalog and
> Vietnamese (the most common languages in the Bay Area after English), with
> a language selector. Every translation here is a **machine translation**
> and is **unreviewed by native speakers**. Get a native-speaker pass per
> language before calling it final; until then each language is "beta".
>
> Spanish has had a first native speaker's review, from the screenshots: the arrival label is the noun (`llegada 5:45`, not
> `llega 5:45`), a sailing's label is `inicio de viaje a las 5:20` (not
> `ferry de las 5:20`), and the trip hint asks `¿No es tu destino?`. The
> glossary below has the three. Everything else in Spanish is
> machine-translated.

## Languages

| Id (catalog, web) | Language | Shown in the selector as | Platform folders |
|---|---|---|---|
| `en` | English (base, the spec) | English | Apple `en`, Android `values` |
| `es` | Spanish (Latin American, informal `tú`) | Español | Apple `es`, Android `values-es` |
| `zh-Hant` | Chinese, Traditional script | 繁體中文 | Apple `zh-Hant`, Android `values-b+zh+Hant` (Android resolves `zh-TW`, `zh-HK` and `zh-MO` to it) |
| `zh-Hans` | Chinese, Simplified script | 简体中文 | Apple `zh-Hans`, Android `values-zh` (every other `zh`, including `zh-CN` and `zh-SG`) |
| `tl` | Tagalog / Filipino | Tagalog | Apple `tl` and `fil` (same strings: iOS names the language Filipino, `fil`, and a `fil` preference doesn't match a `tl` bundle), Android `values-tl` + `values-fil` |
| `vi` | Vietnamese | Tiếng Việt | Apple `vi`, Android `values-vi` |

**Why both Chinese scripts.** Most of the Bay Area's Chinese-speaking
riders read Traditional (San Francisco's Language Access Ordinance, BART
and SFMTA publish Traditional), and a growing share reads Simplified.
Both are cheap once one exists: the wording is the same, only script and a
few words differ. Traditional is listed first.

**Matching.** A rider's preferred languages pick the first supported one:
`zh-TW`, `zh-HK`, `zh-MO`, `zh-Hant*` → `zh-Hant` unless the tag names
the `Hans` script (`zh-Hans-HK` → `zh-Hans`, as Android's resources pick); any other `zh*` →
`zh-Hans`; `fil*`, `tl*` → `tl`; `es*` → `es`; `vi*` → `vi`; else `en`.

## What is never translated

- Product names: **WhenBoat**, **Woodstock by WhenBoat**, **Woodstock**.
  Woodstock's masthead `by WhenBoat` is part of the name, so it stays in
  English too. On Android the strings that are the name (`app_name`,
  `woodstock_by`, `woodstock_full_name`) are `translatable="false"`, with
  no copy in any language folder; `LocalizationTest.theProductNameIsNeverTranslated`
  and `WoodstockSurfacesTest.theNameIsWoodstockByWhenBoatInEveryLanguage`
  guard it. Apple's masthead is a fixed string (`Woodstock.byline`).
- Store and platform names: **App Store**, **Google Play**, **TestFlight**,
  iPhone, iPad, Mac, Apple Watch, Android (whenboat.com's store lines and
  FAQ; `site/test/i18n.test.ts` checks the store names).
- Data from the timetable: operator, route, terminal and stop names.
- Owner-written advisory text (shown verbatim; only its label
  "WhenBoat advisory" is translated, [advisories.md](domain/advisories.md)).
- Legal pages (privacy, terms) stay English, with a one-line note in each
  language that the English text governs.
- Numbers use ASCII digits everywhere.

## Engine strings: one catalog, three engines

Invariant 2 still holds: the engine produces every rider-facing answer
string and UI code renders it verbatim. The engine's templates live in
one catalog per language, `service/fixtures/strings/<id>.json`
(English is the spec; the others must have exactly the same keys and
placeholders). `make fixtures` generates each engine's copy (TypeScript,
Swift, Kotlin), checked in, and `--check` fails if any is out of date.
Engines take the language as an input next to `clock`; `en` is the default
so every existing English fixture is unchanged. Localized fixture cases pin
a sample of answers per language, written by hand from the catalog.

Dates and times come from the catalog too, never from the platform's
locale data, so the three engines stay identical:

| | en | es | zh-Hant | zh-Hans | tl | vi |
|---|---|---|---|---|---|---|
| main-screen time, h12 | `5:20` | `5:20` | `5:20` | `5:20` | `5:20` | `5:20` |
| with day period, h12 | `5:20 PM` | `5:20 p. m.` | `下午5:20` | `下午5:20` | `5:20 PM` | `5:20 CH` (`SA` for AM) |
| h24 | `17:20` | `17:20` | `17:20` | `17:20` | `17:20` | `17:20` |
| today / tomorrow | `today` / `tomorrow` | `hoy` / `mañana` | `今天` / `明天` | `今天` / `明天` | `ngayon` / `bukas` | `hôm nay` / `ngày mai` |
| weekday | `Mon` | `lun` | `週一` | `周一` | `Lun` | `T2` (`CN` Sunday) |
| date | `Mon Dec 14` | `lun 14 dic` | `12月14日 週一` | `12月14日 周一` | `Lun, Dis 14` | `T2, 14/12` |

Templates are whole sentences per variant (no gluing English fragments
like `" tomorrow"` or `" on Mon"`), because word order differs per
language. Spanish needs `a la 1:20` but `a las 5:20`: the `art` form below.

### Catalog format

`service/fixtures/strings/<id>.json` (built):

```json
{
  "language": "es",
  "name": "Español",
  "strings": { "answer.leaveAt": "Sal a {time|art} {time}", "...": "..." },
  "forms": { "art": { "one": "la", "other": "las" }, "minuto": { "one": "minuto", "other": "minutos" } }
}
```

- Keys are stable dotted names (`answer.leaveInMin`, `row.spoken.leave`,
  `ferry.dayTomorrow`). A `spoken.` segment is the heard form of the key
  without it. `ferry.*` and `shuttle.*` (Woodstock) are separate because
  Spanish gender differs (`el ferry`, `la lancha`).
- `{name}` is replaced by the value given; `{name|form}` by the word
  `forms[form].one` when the value's first run of ASCII digits is exactly
  `1` and is not followed by `.digit` (`1`, `1:20`, `01:20`, `下午1:20`),
  else `forms[form].other` (`0`, `2`, `1.5`, `13:20`, no digits). Forms
  belong to their language (English has `minute`, `minutePossessive`,
  `hour`, ...; Spanish `art`, `minuto`, ...; Chinese, Tagalog and
  Vietnamese need none).
- The build (`node service/fixtures/build.mjs`, `make fixtures`) refuses a
  catalog whose keys differ from `en`'s, whose placeholder names differ per
  key, which uses a form it doesn't define, or a form without exactly
  `one` and `other`. It then writes, from the catalogs:
  - `web/src/lib/engine/catalog.ts`: `LANGUAGES`, `LANGUAGE_NAMES`, `CATALOG`;
  - `apple/WhenBoatKit/Sources/WhenBoatKit/EngineCatalog.swift`:
    `engineLanguages: [String]`, `engineLanguageNames: [String: String]`,
    `engineCatalog: [String: [String: String]]`;
  - `android/core/src/main/kotlin/dev/whenboat/core/engine/EngineCatalog.kt`:
    `engineLanguages: List<String>`, `engineLanguageNames: Map<String, String>`,
    `engineCatalog: Map<String, Map<String, String>>`.

  Each language's map holds its strings by key plus each form flattened as
  `@{form}.one` and `@{form}.other`. `--check` fails when any generated file
  is stale. The TypeScript, Swift and Kotlin engines read them
  (see Status).
- An [app pack](domain/content-packs.md#the-app-pack) can replace a template or
  add a key in the apps, without an app update.
- Engines throw on a missing key, placeholder or form: the build's check
  makes that a bug, never a rider's text. Swift's `L10n.tr` asserts instead
  (`assertionFailure`: tests and Debug builds stop) and in Release falls
  back to the `en` template, then to the key, so a rider never sees a
  crash; `L10n.lookup` throws like TypeScript's `tr`, for tests.

### What an engine does with `lang` (the TypeScript reference)

`web/src/lib/engine/i18n.ts`: `tr(lang, key, params)` fills a template;
`fill(lang, template, params)` fills one kept outside the catalog with the
same forms (the web board's own words); `matchLanguage(preferred)`
implements "Matching" above; `vehicle(lang, noun, form, time)` builds
`ferry.time` (the label inside a line), `ferry.timeStart` (the label
starting a line: Spanish `Inicio de viaje a las 5:20`), `ferry.timeSubject`
(the shown name as the subject that starts a note: `5:20 ferry skips this
stop`, Spanish `El ferry de las 5:20 no para aquí`), `ferry.theTime` /
`ferry.theTimeStart` (heard sentences) and the shuttle's. Spanish words
`timeStart` and `timeSubject` differently from `time`, and Vietnamese
capitalizes `Chuyến phà` / `Chuyến tàu đưa đón` for `timeStart` and
`timeSubject`; the other languages copy `time`;
`said(lang, s)` turns a shown ` · ` into `punct.spokenSeparator`;
`sentences(lang, parts)` joins with `punct.sentenceJoin` and ends with
`punct.sentenceEnd`, and a part that already ends with the mark takes no
second one;
`firstSentence(lang, spoken)` splits at the first join that is not inside a
day period (`p. m.`); `listOf(lang, items)` uses `list.separator` and
`list.and`. `time.ts` adds `dayKind`, `dayTime` (`dayTime.same`, `.today`,
`.tomorrow`, `.on`: the Spanish `a las` lives there) and `dayVehicle`.
Every function that words something takes a trailing `lang` (or `lang` in
its argument object) defaulting to `en`. English constants kept for old
callers (`ADVISORY_LABELS`, `CONNECTIONS_NOTE`, `PACES`, `GETTING_THERE`,
`TRIP_CAPTIONS`, `WAVE_MOTION_*`, the voice sentences) equal the `en`
catalog (`web/test/l10n.test.ts`).

## App and page chrome

- **Web board** (whenboat.app; built): its own words are a
  string table per language, `web/src/lib/client/ui-strings.ts` (pages,
  components, Settings, the reminder sheet, notices, 404, Get the apps,
  aria-labels, titles and meta descriptions). The language is the first
  supported one in `navigator.languages` ("Matching"), overridable in
  Settings → Display → Language (`Automatic (…)`, then each language named
  in itself). The pick is kept in `localStorage` `wb:lang` only (Automatic
  removes the key; Reset clears it with every `wb:` key), never in a URL or
  a request, and applies at once without a reload: `<html lang>`, the
  title, every `data-i18n` element (`client/i18n.ts` `applyStatic`) and a
  redraw that passes the language to every engine call. Another tab's pick
  and a `languagechange` (while Automatic) follow too. Static HTML is
  English until the script runs; `<noscript>` text stays English. The
  legal pages (privacy, terms, licenses, support) stay English and keep
  `lang="en"`. whenboat.com's hero clock imports the same view model and
  passes its page's language (`en` is every default).
- **whenboat.com** (built): static pages per language at `/`
  (English), `/es`, `/zh-hant`, `/zh-hans`, `/tl`, `/vi` (no trailing
  slash, like the rest of the site), each with `/<lang>/beta/{thanks,
  try-again,unsubscribe,unsubscribed}` and a `/<lang>/404.html` that Static
  Assets serves for unknown paths under the prefix. `hreflang` alternates
  plus `x-default` on the indexed home pages; the language menu (header,
  each language in its own name) links to the same page in each language.
  No automatic redirect. The words are `web/site/i18n/strings/<lang>.ts`
  (English is the source; `site/test/i18n.test.ts` checks keys, links and
  names). The beta form posts to `/api/beta?lang=<lang>` so the Worker's
  303 lands on that language's page; the language is never stored, and the
  emails stay English (each translated page says so). The legal and support
  pages stay English (the footer says the English text governs). The hero
  clock (built) speaks the page's language: `LeaveClock.astro`
  passes `engineLang(lang)` (`zh-hant` → `zh-Hant`) and the page's
  `clock` words (`site/i18n/strings/<lang>.ts`) into `serverProps`, which
  ride in `data-props`, so the server render and hydration use the same
  language. The answer, rows, footnote, clock label and spoken answer are
  the engine's (`computeAnswer`, `rowsFor`, `headlineLayout`, `operatorLine`
  and `footnotePlan` with `lang`), labels the board also shows (From, To,
  Switch direction, Full timetable, the steppers) are the board's
  `ui-strings.ts`, and the minutes said after a step are the engine's
  footnote words. The pinned weekday is still picked by its English
  `Leave here in 12 min`, the same instant in every language. Quoted app words
  in the copy follow the engine catalog (answer words) and Apple's chrome
  (button labels). Tests: `site/test/clock.test.ts`, `site/e2e/languages.spec.ts`
  (each language's first paint and running clock against the engine).
  **Store links** (built, [marketing/site.md](marketing/site.md#store-links)):
  the badges are Apple's and Google's own artwork in the page's language
  ([the table](marketing/site.md#store-badges)). Each language's `stores`
  section holds where each app runs (`whenboatOn` `For iPhone, iPad, Mac,
  Apple Watch and Android.`, `woodstockOn` `For iPhone, iPad and
  Android.`) and each badge's alt text (`heardAppStore` `{app} on the App
  Store`, `heardGooglePlay`); `{app}` is the product's name, and the store
  names stay as written. `home.woodCard` is the Woodstock card in the
  hero, and the FAQ's apps answer links both stores with `{appStore}` and
  `{googlePlay}`. `site.storeMarks` (the badges' owners) is English in
  every language. Tests: `site/test/stores.test.ts` (every language's
  badges and words) and `site/e2e/languages.spec.ts` (each home page's
  badges, FAQ and beta section).
- **A time's article in the apps' and pages' own words:** no translation hard-codes the article before a time
  (Spanish `la 1:00` but `las 5:20`, `las 13:00`). A string that needs one
  says `{time|art}` before its time (`Recordatorio para {time|art} %@`,
  `hacia {time|art} {time}`), and the engine's `fill` picks the word from
  the time shown, in the engine's language: the web board's `t` and
  whenboat.com's `pinLabel` fill every string; Apple calls `L10n.fill(lang,
  String(localized: …), ["time": time])` (the row's `Reminder set for`, the
  `Alert set for … sounds are off` notice, the remembered trips' `around`,
  `boat around` and `your choice at`); Android calls `timedString` /
  `withTimeArticle` (the reminder sheet's and answer panel's reminder lines,
  TalkBack's `reminder set for`, the remembered trips). Settings' line for an
  armed reminder on Apple is the engine's `reminder.line` (`reminderLine`).
  Pinned by `l10n/cases.json` `labels.fill` and `labels.reminderLines`, and
  guarded per platform so a hard-coded `las` can't come back: Android's
  `LocalizationTest` (no `values-es` string says `las %1$s`), WhenBoatKit's
  `StringCatalogArticleTests` (every `.xcstrings` under `apple/`: no
  Spanish `la/las %@`, each `{time|art}` right before its time and rendering
  `la 1:00` / `las 5:20`), and the web board's `ui-strings.test.ts` and
  whenboat.com's `i18n.test.ts` (no Spanish `la/las {`). The Apple and web
  guards also check that a `{x|form}` appears only in a language whose
  engine catalog has that form (today only Spanish has `@art`): filling one
  in another language asserts in Swift and throws in TypeScript (Android's
  `withTimeArticle` falls back).
- **Apple**: String Catalogs (`.xcstrings`) for app, widget, watch, Mac
  and Woodstock targets, `InfoPlist.xcstrings` for permission prompts, and
  `AppShortcuts.xcstrings` for Siri phrases. Language selector: a
  "Language" row in Settings that opens the system's per-app language page
  (iOS/iPadOS Settings → WhenBoat → Language), Apple's recommended way;
  on the Mac the row explains the system setting.
- **Android**: translated `strings.xml` per language, `locales_config.xml`
  for Android 13+'s per-app language, and a "Language" picker in Settings
  (Display): `LocaleManager` on Android 13+ (stored by the system), and on
  Android 10–12 one device-local preference applied to every context the
  app creates, so widgets and notifications follow it (no AppCompat in the
  app). Detail: [platforms/android.md](platforms/android.md#languages-app-chrome).

### Line breaks: only at a dot

A line whose parts are joined by ` · ` stays on one line when it fits. Otherwise
it breaks only at a dot, the dot at the break isn't drawn, and each line takes as
many parts as fit. Only a part wider than the line wraps inside itself. In a
narrow panel `Next: tomorrow 7:10 AM ferry · leave by 7:00 AM` reads:

```
Next: tomorrow 7:10 AM ferry
leave by 7:00 AM
```

A number keeps its unit (below), a gate's letter its word (`Gate G`) and
`arrives` its time. The words are the engine's, and a screen reader hears one
sentence however the lines fall. Apple and Android each draw these lines with a
`DotSeparatedText`.

### Line breaks: a number keeps its unit

A wrapped line never leaves a number apart from its unit or a time apart
from its period, in any language: `15 min`, `1 h`, `15 phút`, `1 giờ`,
`5 minuto`, `1 oras`, `0.6 mi`, `5:20 PM`, `5:20 p. m.`, `5:20 CH`, and
Chinese `31 分鐘` / `31 分钟` / `1 小時`, whose unit also holds together
inside (a word joiner, U+2060, since a line may break between any two
ideographs). The words stay the engine's or the catalog's: the layout only
swaps the space for a no-break space (Apple `DotSeparatedText.keepingTogether`,
used by the dot-separated lines, the reminder sheet's steppers and summary,
and Settings' Arrive early; Android `TextLayout.kt` `keepNumbersWhole`, used
by `forWrapping`, by `DotSeparatedText`, which draws both apps' footnotes and
the panel's detail, by the rows
and by every line that kept only times together before; the stepper value is
one line already). What VoiceOver and TalkBack read is unchanged. The
zh-Hant and zh-Hans Woodstock reminder sheet on iPhone never breaks `31` /
`分鐘`. Tests: Apple
`keepsANumberWithItsUnitInEveryLanguage` and
`everyStepperKeepsItsNumberWithItsUnit`, Android
`ModelTest.aNumberNeverSplitsFromItsUnitInAnyLanguage` and
`TextLayoutTest.theFootnotesAndTheDetailKeepANumberWithItsUnit`. Checked
as strings only: no zh-Hant or zh-Hans screenshot of the fixed sheet or
footer yet on either platform.

## Glossary (use these words on every surface)

| English | es | zh-Hant | zh-Hans | tl | vi |
|---|---|---|---|---|---|
| ferry | ferry (el) | 渡輪 | 渡轮 | ferry | phà |
| boat | barco | 船 | 船 | barko | phà / chuyến |
| sailing (one departure) | salida | 班次 | 班次 | biyahe | chuyến |
| Leave here in 12 min | Sal de aquí en 12 min | 12 分鐘後從這裡出發 | 12 分钟后从这里出发 | Umalis dito sa loob ng 12 min | Đi từ đây sau 12 phút |
| Leave now | Sal ahora | 現在出發 | 现在出发 | Umalis na ngayon | Đi ngay |
| leave by 5:20 | sal a más tardar a las 5:20 | 5:20 前出發 | 5:20 前出发 | umalis bago mag-5:20 | đi trước 5:20 |
| terminal | terminal (la) | 碼頭 | 码头 | terminal | bến phà |
| dock (Woodstock) | muelle | 碼頭 | 码头 | daungan | bến |
| timetable | horario | 時刻表 | 时刻表 | iskedyul | lịch phà |
| verified timetable | horario verificado | 已核實的時刻表 | 已核实的时刻表 | beripikadong iskedyul | lịch phà đã xác minh |
| reminder | recordatorio | 提醒 | 提醒 | paalala | lời nhắc |
| commute | trayecto | 通勤 | 通勤 | commute | đi làm |
| work / home | trabajo / casa | 公司 / 家 | 公司 / 家 | trabaho / bahay | chỗ làm / nhà |
| min / hr | min / h | 分鐘 / 小時 | 分钟 / 小时 | min / oras | phút / giờ |
| est. 5:28 | est. 5:28 | 預計 5:28 | 预计 5:28 | tantiya 5:28 | dự kiến 5:28 |
| arrives 5:45 (a label) | llegada 5:45 (reviewed; the verb `llega` only in a sentence: `…, que llega a las 5:45`) | 5:45 抵達 | 5:45 抵达 | darating 5:45 | đến 5:45 |
| 5:20 ferry (a label: `Leave by 5:00 · 5:20 ferry`, `Next: 6:05 ferry`) | inicio de viaje a las 5:20 (reviewed); starting a line `Inicio de viaje a las 5:20`; with a day `inicio de viaje mañana a las 5:20`, `inicio de viaje el lun a las 5:20` | 5:20 的渡輪 | 5:20 的渡轮 | 5:20 na ferry | chuyến phà 5:20 |
| the 5:20 ferry (in a sentence: `for the 5:20 ferry`, `The 5:20 ferry was cancelled`) | el ferry de las 5:20 | 5:20 的渡輪 | 5:20 的渡轮 | 5:20 na ferry | chuyến phà 5:20 |
| 5:20 ferry skips this stop (the boat as a note's subject; also `· no boarding here`, `departs in`) | El ferry de las 5:20 no para aquí (never the label: a boat you can't take starts no trip) | 5:20 的渡輪 … | 5:20 的渡轮 … | 5:20 na ferry … | Chuyến phà 5:20 … |
| 15 min travel (the reminder summary, beside the sailing's label) | 15 min para llegar (not `de viaje`, which would read as the trip's length) | 交通 15 分鐘 | 交通 15 分钟 | 15 min na biyahe | 15 phút di chuyển |
| Not your trip? Tap to change. | ¿No es tu destino? Toca para cambiarlo. (reviewed; the same on every platform) | 不是你的行程？點一下即可更改。 | 不是你的行程？轻点即可更改。（Android 点按 / Web 点击） | Hindi ito ang biyahe mo? I-tap para palitan. | Không phải chuyến của bạn? Chạm để đổi. (Android, web: Nhấn) |
| cancelled | cancelado | 已取消 | 已取消 | kanselado | đã hủy |
| walk / drive / bike | a pie / en auto / en bici | 步行 / 開車 / 騎車 | 步行 / 开车 / 骑车 | lakad / drive / bisikleta | đi bộ / lái xe / đạp xe |
| parking | estacionamiento | 停車 | 停车 | paradahan | đỗ xe |
| boarding line | fila para abordar | 登船排隊 | 登船排队 | pila sa pagsakay | hàng chờ lên phà |
| N min early (margin) | N min antes | 提前 N 分鐘 | 提前 N 分钟 | N min na mas maaga | sớm N phút |
| location / from here | ubicación / desde aquí | 位置 / 從這裡 | 位置 / 从这里 | lokasyon / mula rito | vị trí / từ đây |
| Settings | Ajustes | 設定 | 设置 | Mga Setting | Cài đặt |
| Language | Idioma | 語言 | 语言 | Wika | Ngôn ngữ |
| Demo (synthetic data) | Demo | 示範 | 演示 | Demo | Demo |
| WhenBoat advisory | Aviso de WhenBoat | WhenBoat 公告 | WhenBoat 公告 | Abiso ng WhenBoat | Thông báo của WhenBoat |
| water shuttle | lancha | 水上接駁船 | 水上接驳船 | water shuttle | tàu đưa đón |
| live countdown | cuenta regresiva en vivo | 即時倒數 | 实时倒计时 | live na countdown | đếm ngược trực tiếp |
| widget | widget | 小工具 | 小组件 | widget | tiện ích |
| private beta (no longer on whenboat.com) | beta privada | 私人測試版 | 私人测试版 | private beta | bản thử nghiệm riêng |
| beta (new versions first) | beta | 測試版 | 测试版 | beta | bản thử nghiệm |
| Get new versions first. | Recibe las nuevas versiones primero. | 搶先用到新版本。 | 抢先用上新版本。 | Mauna sa mga bagong bersyon. | Dùng phiên bản mới trước tiên. |
| coming soon to Google Play | pronto en Google Play | 即將上架 Google Play | 即将上架 Google Play | malapit na sa Google Play | sắp có trên Google Play |
| {app} on the App Store | {app} en el App Store | App Store 上的 {app} | App Store 上的 {app} | {app} sa App Store | {app} trên App Store |
| join the beta list | únete a la lista de la beta | 加入測試版名單 | 加入测试版名单 | sumali sa beta list | tham gia danh sách thử nghiệm |

Tone: short, calm and friendly, like the English. Imperatives to the rider
(`tú` in Spanish; no honorific particles in Tagalog beyond what reads
natural; Vietnamese without pronouns where possible).

## Status

| Surface | Languages | Review |
|---|---|---|
| Engine catalog (`service/fixtures/strings/`) and generated TS, Swift, Kotlin data | en, es, zh-Hant, zh-Hans, tl, vi | Machine translation, unreviewed, except Spanish's three reviewed terms (top of page). Hand-written localized fixtures: `service/fixtures/l10n/cases.json` |
| TypeScript engine (`web/src/lib/engine`): every string through the catalog, `lang` input | all six | Passes every English fixture unchanged and `l10n/cases.json` |
| Swift engine (`WhenBoatKit`, `I18n.swift` = i18n.ts): every string through the catalog, trailing `lang` (default `en`) on every function that words something; the apps pass `EngineLanguage.current` ([platforms/apple.md](platforms/apple.md#engine-language)) | all six | CI (`apple` build-and-test, PR #5) built it and passed every English fixture and `L10nFixtureTests` (`l10n/cases.json`). No device run in another language |
| Kotlin engine (`android/core`, `engine/I18n.kt`): every string through the catalog, `lang` input on every wording function (default `en`) | all six | Passes every English fixture unchanged and `l10n/cases.json` (JVM). |
| Web board (whenboat.app): chrome string table, Settings → Language, engine text | all six | Machine translation, unreviewed. Unit (`test/ui-strings.test.ts`, `test/l10n.test.ts`) and e2e (`e2e/language.spec.ts`). Not translated: legal pages, `<noscript>`, the store names and platform lists on Get the apps |
| whenboat.com (`web/site`): home, beta pages, 404, hero clock (engine `lang` + the page's clock words) | es, zh-Hant, zh-Hans, tl, vi | Machine translated, needs native review. Hero clock translated. Store lines, FAQ apps answer and the reworded beta section (machine, unreviewed). Not translated: legal and support pages, beta emails, the screenshots (English pictures, translated alt text) |
| Apple chrome: iPhone, iPad, Mac (+ menu bar), watch, widgets, Live Activity views, Siri phrases and intents, location prompt, Woodstock and its widgets ([platforms/apple.md](platforms/apple.md#language-and-localized-chrome)) | es, zh-Hant, zh-Hans, tl (+ `fil`, same strings), vi | Machine, unreviewed. CI built and tested it (PR #5); the remembered-trips list is localized (`TripMemoryWords`). The answer's headline splits in every language from the catalog (`HeadlineParts`). The store screenshots ran it on an iPhone simulator in es and zh-Hant; not run on a device in another language |
| Android app chrome, both flavors (app, widget, tile, shortcuts, channel names, Settings, TalkBack labels) + Language picker | es, zh-Hant, zh-Hans, tl, vi | Machine, unreviewed. Robolectric only, no device run |
| Android engine text: every `:core` call in both flavors (main screen, timetable, sheet, widget, tile, reminders, live countdown and On my way, trips, Settings) passes `currentEngineLanguage` ([platforms/android.md](platforms/android.md#languages-app-chrome)) | all six | CI (`android` build, PR #5) compiled it and ran the Robolectric suites, the re-recorded screenshot goldens and the a11y baseline. No device run in another language |
| Store listings: 1.3 on both stores (text, What's New, release notes; [release/store-listing/](release/store-listing/README.md)) | App Store: en-US, es-MX, es-ES, zh-Hant, zh-Hans, vi (no Filipino locale in App Store Connect); Play: also fil | Machine translation, unreviewed. Within every limit (`listing-check.mjs`) |

<!-- files -->

## Code that follows this page

- **Apple:** [EngineLanguage.swift](../apple/WhenBoatKit/Sources/WhenBoatKit/EngineLanguage.swift), [I18n.swift](../apple/WhenBoatKit/Sources/WhenBoatKit/I18n.swift), [LanguageSection.swift](../apple/WhenBoat/Views/LanguageSection.swift)
- **Android:** [AppLanguage.kt](../android/app/src/main/kotlin/dev/whenboat/app/locale/AppLanguage.kt), [ChromeWords.kt](../android/app/src/main/kotlin/dev/whenboat/app/ui/ChromeWords.kt), [DotSeparatedText.kt](../android/app/src/main/kotlin/dev/whenboat/app/ui/DotSeparatedText.kt), [Format.kt](../android/core/src/main/kotlin/dev/whenboat/core/engine/Format.kt), [I18n.kt](../android/core/src/main/kotlin/dev/whenboat/core/engine/I18n.kt), [TextLayout.kt](../android/app/src/main/kotlin/dev/whenboat/app/ui/TextLayout.kt), [TimeArticle.kt](../android/app/src/main/kotlin/dev/whenboat/app/ui/TimeArticle.kt)
- **Web:** [404.astro](../web/site/pages/[lang]/404.astro), [LangMenu.astro](../web/site/components/LangMenu.astro), [en.ts](../web/site/i18n/strings/en.ts), [es.ts](../web/site/i18n/strings/es.ts), [i18n.ts](../web/src/lib/client/i18n.ts), [i18n.ts](../web/src/lib/engine/i18n.ts), [index.astro](../web/site/pages/[lang]/index.astro), [index.ts](../web/site/i18n/index.ts), [lang-menu.ts](../web/site/lib/lang-menu.ts), [locales.ts](../web/site/i18n/locales.ts), [tl.ts](../web/site/i18n/strings/tl.ts), [ui-strings.ts](../web/src/lib/client/ui-strings.ts), [vi.ts](../web/site/i18n/strings/vi.ts), [zh-hans.ts](../web/site/i18n/strings/zh-hans.ts), [zh-hant.ts](../web/site/i18n/strings/zh-hant.ts)

<!-- /files -->
