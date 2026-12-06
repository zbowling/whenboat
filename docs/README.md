# WhenBoat docs

Read top-down; stop when you know enough.

1. **[Architecture](architecture.md)**: the one-page picture. Offline-first
   clients, a data-only service, and shared fixtures.
2. **Domain**
   - [Leave-time rules](domain/leave-time.md): states, exact strings,
     direction, reminders, estimates, offline boards.
   - [Advisories](domain/advisories.md): owner-written outage banners per
     route (scope, one banner, dismissal, offline cache, authoring CLI).
     Specified, not built yet.
   - [Golden fixtures](../service/fixtures/README.md): the executable spec.
3. **Design**
   - [Design system](design/README.md): Study A, tokens, type, the owner's
     mark, motion.
4. **Platforms**
   - [Apple](platforms/apple.md): targets, deployment targets, widgets,
     watch, menu bar, reminders.
   - [Android](platforms/android.md): modules, sync, reminders and channels,
     widget, backup.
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
   - [Telemetry](privacy/telemetry.md): what the anonymous route count is
     and isn't.
   - Public drafts live in `web/src/pages/{privacy,terms,licenses,support}`.
7. **Release**
   - [Checklist and owner inputs](release/checklist.md): blockers only the
     owner can resolve.
   - [Store worksheet](release/store-worksheet.md): App Store privacy, Play
     Data safety, reviewer notes, listings.
   - [Testing and verification matrix](testing.md): what ran where, and what
     still needs a device.
