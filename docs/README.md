# WhenBoat docs

Read top-down; stop when you know enough. The same code also builds
**Woodstock by WhenBoat**, a slim app for the Oakland–Alameda Water
Shuttle: a variant with the same engine, fixtures and API, not a fork.

1. **[What WhenBoat is for](product.md)**: the why behind every spec.
   Ferry-first commuters, the moments the apps serve, principles, open
   decisions, coverage (SF Bay Ferry, Golden Gate Ferry, and the
   transcribed Angel Island Tiburon and Treasure Island ferries) and
   what's deliberately not built, with the owner's own words. Read it
   before any user-visible change.
   - [Current state](state.md): what's built per platform, what's shipped
     (TestFlight builds, Play testing) and deployed, what's in progress
     and the known gaps. Dated; update it when you ship.
   - [Future feature ideas](ideas.md): a parking lot, nothing specified or
     promised (rider-life gotchas, live vessel awareness via AIS).
2. **[Architecture](architecture.md)**: the one-page picture. Offline-first
   clients, a data-only service, and shared fixtures.
   - [Surface map](surfaces.md): every place an answer is shown or spoken
     (apps, widgets, watch, menu bar, Live Activity, Siri, tile, web,
     whenboat.com), what feeds it from the engine, its code and tests, and
     the cross-surface rules (where advisories, location, arrivals and the
     track may appear).
   - [Adding a feature on every surface](guides/add-a-feature.md): the
     recipe (spec → fixtures → three engines → surfaces → privacy →
     stores → verify), the parity checklist and the pitfalls.
     - [Adding a way of getting there](guides/travel-mode.md): a worked
       case for a new travel mode (bike, scooter): the three mode types,
       the hard-coded walk/drive branches and what older builds do with a
       new value.
   - [How agents work here](guides/agent-workflows.md): one worktree per
     branch, the build, review, fix and verify stages, running verify,
     integrating branches, recording owner decisions and the pitfalls.
     - [Integrating several feature branches](guides/integrate-branches.md):
       merging parallel features into one beta: merge order, files never
       hand-merged (pbxproj, fixture JSON, goldens), the cross-branch
       checks a clean merge hides, and the checks after each merge.
3. **Domain**
   - [Leave-time rules](domain/leave-time.md): states, exact strings,
     direction, reminders, estimates, offline boards.
   - [Travel time from where you are](domain/travel-time.md) (approved,
     built): the bundled travel-time table, the one-shot fix, bands and
     the hold.
   - [Advisories](domain/advisories.md): owner-written outage banners per
     route (scope, one banner, dismissal, offline cache, authoring CLI).
     Built in the service, the CLI, the web board and both apps.
   - [Commute model](domain/commute-model.md) (**draft spec, built** on
     its recommended options in every client; the owner's picks are still
     open): the one ask for location, the trip picked for you (closest
     terminal, likely destination, trip memory), your pace and an
     arrive-early buffer, arrival times.
   - [Live Activity](domain/live-activity.md) (**draft spec, built** on
     its recommended options): the leave countdown on the Lock Screen and
     an "On my way" trip.
   - [Connections](domain/connections.md) (**partly built**: fixtures,
     engines and the timetable labels in all three clients; the service
     rule and catalog field, the design study and the glyph (Q15) are
     not): highlighting water-shuttle trips that connect with the Oakland
     ferry.
   - [Siri, Shortcuts and Spotlight](domain/siri.md) (phase 1 built: engine,
     fixtures and the Apple intents): every spoken answer from the engine, the one-terminal
     phrase, cancelling an alert by voice, terminals in Spotlight, Woodstock's
     next shuttle.
   - [Share links and the App Clip](domain/share-links.md) (App Clip deferred; **draft
     spec**): sharing a route or a sailing, the iOS App Clip, the web
     fallback.
   - [Localization](localization.md): the six languages (machine
     translated; Spanish has had a first native review), the engine
     catalog, each platform's chrome and the glossary.
   - [Golden fixtures](../service/fixtures/README.md): the executable spec.
4. **Design**
   - [Design system](design/README.md): calm v3 "Sky panel": the screen,
     tokens, type, the owner's mark, motion and the design history.
   - [Woodstock by WhenBoat](design/woodstock.md): the water-shuttle
     variant's spec (study D "Harbor night"): what differs from WhenBoat,
     its tokens, the direction switch, dock labels, widgets and icon.
   - [Surfaces beyond the main screen](design/surfaces.md): the layout of
     widgets, the Live Activity, the watch, the menu bar and Android's
     extras.
   - [Motion and boat progress](design/studies/motion/spec-draft.md)
     (**draft spec, built**): the track, the buoy, playful touches;
     [motion and accessibility](design/motion-accessibility.md).
   - [Plan ahead](design/studies/plan-ahead/spec-draft.md) (**draft
     spec**): keep going or wrap up; tomorrow's boats.
5. **Platforms**
   - [Apple](platforms/apple.md): targets, deployment targets, widgets,
     watch, menu bar, reminders; the
     [Woodstock targets](platforms/apple.md#woodstock-by-whenboat-iphone-and-ipad-variant).
   - [Android](platforms/android.md): modules, sync, reminders and channels,
     widget, backup; the
     [`woodstock` flavor](platforms/android.md#woodstock-by-whenboat-the-woodstock-flavor).
   - [Web](platforms/web.md): Astro board, offline cache, foreground alerts.
6. **Service**
   - [API reference](api.md): endpoints, caching, errors, curl.
   - [Data pipeline](data-pipeline.md): GTFS import, versioning, realtime
     polling budget, and "Several operators in one region" (Golden Gate
     Ferry, live since 2026-12-07).
   - [Operations](operations.md): run, deploy, rollback, rotate, diagnose,
     costs, operators and standing schedules.
7. **Privacy and legal**
   - [Data inventory](privacy/inventory.md): every network call, store,
     permission and SDK.
   - [Telemetry](privacy/telemetry.md): none in v1; what the opt-in
     anonymous route count would be, and isn't.
   - The published pages live in `web/src/pages/{privacy,terms,licenses,support}`;
     terms and privacy are the owner's, and only the owner changes them.
   - **No legal analysis in tracked files** (the repo is public): plain
     facts about data sources and attribution only
     ([root AGENTS.md](../AGENTS.md),
     [open-source.md, rule 7](release/open-source.md#keep-it-clean)).
8. **Release**
   - [Checklist and owner inputs](release/checklist.md): blockers only the
     owner can resolve, for WhenBoat and Woodstock.
   - [TestFlight beta](release/testflight.md): the public sign-up links to
     share, how the tester groups work and the build status table.
   - [Ship a build](release/ship-a-build.md): the end-to-end runbook for
     TestFlight, the App Store and Google Play, run with the
     `whenboat-release` skill's scripts.
   - [Store releases from CI](release/ci-release.md): the manual release
     workflow for App Store Connect and Google Play, and the signing
     secrets it needs.
   - [Private beta sign-up](marketing/beta-signup.md): whenboat.com's
     early-access form, the D1 list, the welcome and update emails
     (Cloudflare Email Service), and the owner's steps.
   - [Store worksheet](release/store-worksheet.md): App Store privacy, Play
     Data safety, reviewer notes, listings (Woodstock's listing is a draft
     at the end).
   - [Testing and verification matrix](testing.md): what ran where, and what
     still needs a device.
   - [Open-source readiness](release/open-source.md) (public since
     2026-12-08): what the public repo exposes, the owner's decisions, and
     the rules for keeping the repo clean.
9. **Marketing**
   - [Pitch](marketing/pitch.md): claims, each with its source, and copy
     drafts for the site.
   - [whenboat.com](marketing/site.md): the marketing site's structure and
     its hero clock.
