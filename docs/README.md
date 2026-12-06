# WhenBoat docs

Read top-down; stop when you know enough. The same code also builds
**Woodstock by WhenBoat**, a slim app for the Oakland–Alameda Water
Shuttle: a variant with the same engine, fixtures and API, not a fork.

1. **[Architecture](architecture.md)**: the one-page picture. Offline-first
   clients, a data-only service, and shared fixtures.
2. **Domain**
   - [Leave-time rules](domain/leave-time.md): states, exact strings,
     direction, reminders, estimates, offline boards.
   - [Advisories](domain/advisories.md): owner-written outage banners per
     route (scope, one banner, dismissal, offline cache, authoring CLI).
     Built in the service, the CLI, the web board and both apps.
   - [Golden fixtures](../service/fixtures/README.md): the executable spec.
3. **Design**
   - [Design system](design/README.md): Study A, tokens, type, the owner's
     mark, motion.
   - [Woodstock by WhenBoat](design/woodstock.md): the water-shuttle
     variant's spec (study D "Harbor night"): what differs from WhenBoat,
     its tokens, the direction switch, dock labels, widgets and icon.
4. **Platforms**
   - [Apple](platforms/apple.md): targets, deployment targets, widgets,
     watch, menu bar, reminders; the
     [Woodstock targets](platforms/apple.md#woodstock-by-whenboat-iphone-and-ipad-variant).
   - [Android](platforms/android.md): modules, sync, reminders and channels,
     widget, backup; the
     [`woodstock` flavor](platforms/android.md#woodstock-by-whenboat-the-woodstock-flavor).
   - [Web](platforms/web.md): Astro board, offline cache, foreground alerts.
5. **Service**
   - [API reference](api.md): endpoints, caching, errors, curl.
   - [Data pipeline](data-pipeline.md): GTFS import, versioning, realtime
     polling budget.
   - [Operations](operations.md): run, deploy, rollback, rotate, diagnose,
     costs.
6. **Privacy and legal**
   - [Data inventory](privacy/inventory.md): every network call, store,
     permission and SDK.
   - [Telemetry](privacy/telemetry.md): none in v1; what the opt-in
     anonymous route count would be, and isn't.
   - Public drafts live in `web/src/pages/{privacy,terms,licenses,support}`.
7. **Release**
   - [Checklist and owner inputs](release/checklist.md): blockers only the
     owner can resolve, for WhenBoat and Woodstock.
   - [Store worksheet](release/store-worksheet.md): App Store privacy, Play
     Data safety, reviewer notes, listings (Woodstock's listing is a draft
     at the end).
   - [Testing and verification matrix](testing.md): what ran where, and what
     still needs a device.
