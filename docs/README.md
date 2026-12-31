# WhenBoat docs

Read top-down; stop when you know enough. The same code also builds
**Woodstock by WhenBoat**, a slim app for the Oakland–Alameda Water
Shuttle: a variant with the same engine, fixtures and API, not a fork.

1. **[What WhenBoat is for](product.md)**: the why behind every spec.
   Ferry-first commuters, the moments the apps serve, principles, open
   decisions, coverage (SF Bay Ferry, Golden Gate Ferry, and the
   transcribed Angel Island Tiburon and Treasure Island ferries) and
   what's deliberately not built. Read it before any user-visible change.
   - [Current state](state.md): what's built per platform, what's shipped
     and deployed, what's in progress and the known gaps. Update it when
     you ship.
   - [Future feature ideas](ideas.md): a parking lot, nothing specified or
     promised (rider-life gotchas, live vessel awareness via AIS).
2. **[Architecture](architecture.md)**: the one-page picture. Offline-first
   clients, a data-only service, and shared fixtures.
   - [Downloads](architecture-downloads.md): how the apps get newer 3D
     models, travel times, words, settings and rules without an app release.
   - [Surface map](surfaces.md): every place an answer is shown or spoken
     (apps, widgets, watch, menu bar, Live Activity, Siri, tile, web,
     whenboat.com), what feeds it from the engine, its code and tests, and
     the cross-surface rules (where advisories, location, arrivals and the
     track may appear).
   - [Flows](flows/README.md): what the product does, one rider question
     per page (the answer, the trip, reminders, the live countdown …). Each
     step links to its rules and to its code on every platform, and the
     code links back.
   - [The code map](code-map/README.md): the guide in every sizeable code
     folder, how a file names its doc, and the check that keeps both true.
   - [Adding a feature on every surface](guides/add-a-feature.md): the
     recipe (spec → fixtures → three engines → surfaces → privacy →
     stores → verify), the parity checklist and the pitfalls.
     - [Adding a way of getting there](guides/travel-mode.md): a worked
       case for a new travel mode (bike, scooter): the three mode types,
       the hard-coded walk/drive branches and what older builds do with a
       new value.
   - [Building models for the 3D Bay](guides/building-models.md): add or fix
     a landmark: the pipeline, scale, night lights, the photo preview, limits
     and which landmarks need work.
   - [How agents work here](guides/agent-workflows.md): one worktree per
     branch, the build, review, fix and verify stages, running verify,
     integrating branches, recording decisions and the pitfalls.
     - [Integrating several feature branches](guides/integrate-branches.md):
       merging parallel features into one beta: merge order, files never
       hand-merged (pbxproj, fixture JSON, goldens), the cross-branch
       checks a clean merge hides, and the checks after each merge.
3. **Domain**
   - [Leave-time rules](domain/leave-time.md): states, exact strings,
     direction, reminders, estimates, offline boards.
   - [Travel time from where you are](domain/travel-time.md): the bundled
     travel-time table, the one-shot fix, bands and the hold.
   - [The router](domain/travel-router.md): routed walk, bike and drive
     times for a place a rider sets on a map, and for where they are with
     `More exact times` on.
   - [Arrive by](domain/arrive-by.md): the place a rider leaves from, a time to
     be there by, and what is asked about a pin; its
     [design](design/arrive-by.md).
   - [Address search](domain/address-search.md): addresses, streets and
     places while a rider types, from an index of our own; the service side
     only.
   - [Advisories](domain/advisories.md): owner-written outage banners per
     route (scope, one banner, dismissal, offline cache, authoring CLI).
     Built in the service, the CLI, the web board and both apps.
   - [Suspended boats](domain/suspensions.md): when the operator's alert says
     service is suspended, how its boats are marked.
   - [Content packs](domain/content-packs.md): what the apps bundle and can
     also download, and how to change it
   - [Commute model](domain/commute-model.md): the one ask for location, the
     trip picked for you (closest terminal, likely destination, trip memory),
     your pace and an arrive-early buffer, arrival times.
   - [Route alerts](domain/route-alerts.md): opt-in notifications about the
     routes a rider picks.
   - [Live Activity](domain/live-activity.md): the leave countdown on the
     Lock Screen and an "On my way" trip.
   - [Connections](domain/connections.md): highlighting water-shuttle trips
     that connect with the Oakland ferry.
   - [Siri, Shortcuts and Spotlight](domain/siri.md): every spoken answer
     from the engine, the one-terminal phrase, cancelling an alert by voice,
     terminals in Spotlight, Woodstock's next shuttle.
   - [Terminal parking](domain/parking.md): lot rules, how records and live
     counts are checked, what each source may say. Served in every deployment;
     no source gives live counts.
   - [Likely boat](flows/likely-boat.md): how the timetable guesses which
     boat runs each sailing
   - [Share links and the App Clip](domain/share-links.md): sharing a route
     or a sailing, the iOS App Clip, the web fallback.
   - [Localization](localization.md): the six languages (machine translated),
     the engine catalog, each platform's chrome and the glossary.
   - [Golden fixtures](../service/fixtures/README.md): the executable spec.
4. **Design**
   - [Design system](design/README.md): calm v3 "Sky panel": the screen,
     tokens, type, the mark, motion and the design history.
   - [Woodstock by WhenBoat](design/woodstock.md): the water-shuttle
     variant's spec (study D "Harbor night"): what differs from WhenBoat,
     its tokens, the direction switch, dock labels, widgets and icon.
   - [Surfaces beyond the main screen](design/surfaces.md): the layout of
     widgets, the Live Activity, the watch, the menu bar and Android's
     extras.
   - [Motion and boat progress](design/studies/motion/spec-draft.md): the track, the buoy, playful touches;
     [motion and accessibility](design/motion-accessibility.md).
   - [Plan ahead](design/studies/plan-ahead/spec-draft.md): keep
     going or wrap up; tomorrow's boats.
5. **Platforms**
   - [Apple](platforms/apple.md): targets, deployment targets, widgets,
     watch, menu bar, reminders; the
     [Woodstock targets](platforms/apple.md#woodstock-by-whenboat-iphone-and-ipad-variant).
   - [Android](platforms/android.md): modules, sync, reminders and channels,
     widget, backup; the
     [`woodstock` flavor](platforms/android.md#woodstock-by-whenboat-the-woodstock-flavor).
   - [Web](platforms/web.md): Astro board, offline cache, foreground alerts.
   - [Dashboard](platforms/admin.md): the operator's page over the admin API.
   - [Agents](platforms/agents.md): the `whenboat` CLI (npm), the agent
     skill and the hosted MCP server for AI assistants.
6. **Service**
   - [API reference](api.md): endpoints, caching, errors, curl.
     - [Downloads](api-downloads.md): the content endpoints, field by field.
   - [Data pipeline](data-pipeline.md): GTFS import, versioning, realtime
     polling budget, and several operators in one region (Golden Gate
     Ferry).
   - [Operations](operations.md): run, deploy, rollback, rotate, diagnose,
     costs, operators and standing schedules.
7. **Privacy and legal**
   - [Data inventory](privacy/inventory.md): every network call, store,
     permission and SDK.
   - [Telemetry](privacy/telemetry.md): none in v1; what the opt-in
     anonymous route count would be, and isn't.
   - The published pages live in `web/src/pages/{privacy,terms,licenses,support}`;
     only the owner changes the terms and privacy pages.
   - **No legal analysis in tracked files** (the repo is public): plain
     facts about data sources and attribution only
     ([root AGENTS.md](../AGENTS.md),
     [open-source.md, rule 7](release/open-source.md#keep-it-clean)).
8. **Release**
   - [Release runbook](release/runbook.md): start here. One version from
     merged features to live on every channel, in order, with a check of each
     at the end.
   - [Checklist and owner inputs](release/checklist.md): blockers only the
     owner can resolve, for WhenBoat and Woodstock.
   - [TestFlight beta](release/testflight.md): the public sign-up links to
     share, how the tester groups work and the build status table.
   - [Ship a build](release/ship-a-build.md): the commands and details for
     TestFlight, the App Store and Google Play, run with the
     `whenboat-release` skill's scripts.
   - [Mac direct download](release/mac-direct.md): the Developer ID
     build in a notarized DMG, its Sparkle updates, the appcast and where
     they are hosted.
   - [Releases from GitHub](release/ci-release.md): publishing a GitHub
     pre-release sends every app to testers, and a release promotes the
     same binaries to production; the workflow, tags and signing secrets.
   - [Private beta sign-up](marketing/beta-signup.md): whenboat.com's
     early-access form, the D1 list, the welcome and update emails
     (Cloudflare Email Service), and the owner's steps.
   - [npm package](release/npm.md): how `whenboat` goes to npm from GitHub
     and is approved on npmjs.com.
   - [Store worksheet](release/store-worksheet.md): App Store privacy, Play
     Data safety, reviewer notes, listings (Woodstock's listing is a draft
     at the end).
   - [Testing and verification matrix](testing.md): what ran where, and what
     still needs a device.
   - [Open-source readiness](release/open-source.md): what the public repo
     exposes and the rules for keeping the repo clean.
9. **Marketing**
   - [Pitch](marketing/pitch.md): claims, each with its source, and copy
     drafts for the site.
   - [whenboat.com](marketing/site.md): the marketing site's structure and
     its hero clock.
