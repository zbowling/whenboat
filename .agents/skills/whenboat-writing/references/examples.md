# Before and after

These are real lines from this repo, with their rewrites. Use them to tune
your eye, not as templates.

## Code comments

Review history in a test:

```kotlin
// Before
// Third review 2026-12-06: the stored commute keeps the id it was saved with.
// After
// The stored commute keeps the id it was saved with.
```

A finding number in a doc comment:

```swift
// Before
/// … nothing is withdrawn first, so a request the OS refuses leaves the
/// alert that was armed pending, unchanged (code review finding 6).
// After
/// … nothing is withdrawn first, so a request the OS refuses leaves the
/// alert that was armed pending, unchanged.
```

A decision date standing in for the reason:

```kotlin
// Before
/** Decision 2026-12-06: no telemetry in v1 (opt-in later). */
// After
/** v1 sends no telemetry (AGENTS.md, invariant 5). */
```

A field report as the test's story:

```kotlin
// Before
 * Field report 2026-12-08: a fresh launch in Alameda in the afternoon
 * showed `Towards Alameda`. Here the rider is indoors at …
// After
 * A fresh launch in Alameda in the afternoon must not show
 * `Towards Alameda`. The rider is indoors at …
```

A status marker in code:

```kotlin
// Before
/** A fix every 15 s on a trip (UNVERIFIED tuning, decision 18); the engine looks at most every 20 s. */
// After (the gap is a probe in live-activity.md, listed in docs/testing.md)
/** A fix every 15 s on a trip (tuning, probe A7); the engine looks at most every 20 s. */
```

Rounds and "for now":

```js
// Before
// What the engine does NOT have yet (proposed in spec-draft.md §4 and §10,
// revised by this study, round 2): the track …
// After
// Not in the engine (spec-draft.md §4 and §10): the track …
```

```swift
// Before
/// Only a terminal whose driver defaults were approved counts, which
/// for now reads as: it lists a boarding line (Alameda Seaplane alone).
// After
/// Only a terminal whose driver defaults list a boarding line counts
/// (Alameda Seaplane).
```

Legal reading replaced by the facts (from the service's source comments):

```ts
// Before
// UNVERIFIED: San Francisco Bay Ferry's GTFS licence (ODC-By per the Mobility
// Database). Golden Gate Ferry's feed publishes none. …
// After
// The same credits as the table's own attribution, joined: OpenStreetMap's, then
// "Terminal locations: <operator>" for each operator feed a point came from.
```

## Docs

A decision written as a story:

> Before: The owner asked to "keep this simple for this initial release".
> Five pieces:
>
> After: v1 has five pieces:

> Before: Labels: None on screen. The owner asked for icons; the words are
> Settings' …
>
> After: Labels: none on screen. The words are Settings' …

Status sprinkled into an agent guide:

> Before: The commute model (…; built 2026-12-07, UNVERIFIED on real
> devices): no saved commutes.
>
> After: The commute model (…): no saved commutes.
> (Device gaps belong in docs/testing.md, not in the guide.)

An overloaded sentence (from a build history row):

> Before: an automatic trip never heads toward where the rider clearly is
> (rule 5, owner reports 2026-12-08: a fresh launch showed a trip heading
> toward where the rider already was, in WhenBoat and Woodstock, because
> nothing was located yet; now, before any terminal is confirmed, the
> freshest fix's straight lines turn such a trip round, margin max(3 ×
> accuracy, 150 m), …)
>
> After: An automatic trip never heads toward where the rider plainly is
> ([rule 5](../../../../docs/domain/commute-model.md#never-towards-where-you-are-rule-5)).

## README

The README had a `## Status` section:

> Before: Deployed (first on 2026-12-06): the marketing site at
> whenboat.com (and www) and the web departure board at whenboat.app. The
> API and the timetable ingest have been live since 2026-12-06. … Build 4
> (version 1.0.0) is in TestFlight and Google Play closed testing, and in
> Play production review.
>
> After: the section is gone. Releases are in CHANGELOG.md, and the current
> state is in docs/state.md.

> Before: It is provided "as is", without warranties or conditions of any
> kind; see sections 7 and 8 of the license.
>
> After: (cut; the license says it.)

## Changelog

> Before: WhenBoat and Woodstock went live on the App Store on 2026-12-08
> (which build each listing carries isn't recorded in docs/state.md);
> version 1.0.0 (build 4) is in TestFlight, …, and `main` is 1.1.0 (build
> 5, not shipped). No release section has been cut yet, so everything so
> far is listed here.
>
> After:
>
> ```
> ## [1.0.0] - 2026-12-08
>
> On the App Store (WhenBoat and Woodstock by WhenBoat). TestFlight builds
> 1 to 4. On Android, build 4 went to Google Play closed testing.
> ```

> Before: Getting there as `terminals[id].gettingThere`, with the app-wide
> choice as the default (Apple settings schema 6, Android v10, web
> `wb:prefs` 9)
>
> After: Getting there is remembered for each terminal, so you can drive to
> one terminal and walk from another.
